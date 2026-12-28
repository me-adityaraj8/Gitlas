"""Everything Gitlas asks GitHub for.

Security rule: we never fetch the URL a user typed. We pull the owner and
repository name out of it, validate them, and build GitHub API URLs ourselves.

API calls used per indexing run (5 in total; without a token GitHub allows 60 an hour):
  GET /repos/{owner}/{repo}                       metadata and default branch
  GET /repos/{owner}/{repo}/languages             language breakdown
  GET /repos/{owner}/{repo}/contributors          who wrote it, most commits first
  GET /repos/{owner}/{repo}/commits               the commit to index
  GET /repos/{owner}/{repo}/tarball/{sha}         the whole snapshot, one download

Asked for when someone opens the page that needs it:
  GET /repos/{owner}/{repo}/pulls                 open pull requests, newest first
  GET /repos/{owner}/{repo}/pulls/{n}             one pull request
  GET /repos/{owner}/{repo}/pulls/{n}/files       the files it changes, 100 at a time
  GET /search/issues                              open issues with given labels
  GET /repos/{owner}/{repo}/releases              published versions, 100 at a time
  GET /repos/{owner}/{repo}/commits               the last commit before a date
"""

import base64
import re
import tarfile
import time
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime
from urllib.parse import quote, urlparse

import httpx

API_URL = "https://api.github.com"
DOWNLOAD_HOST = "codeload.github.com"

# GitHub's naming rules: owners are 1-39 letters, digits or hyphens (not starting
# with a hyphen); repository names are 1-100 letters, digits, '.', '_' or '-'.
_OWNER = re.compile(r"^[A-Za-z0-9][A-Za-z0-9-]{0,38}$")
_REPO = re.compile(r"^[A-Za-z0-9._-]{1,100}$")

PULL_FILE_PAGES = 3  # at most 300 files of one pull request
RELEASE_PAGES = 5  # at most the 500 newest releases
BUSY_PAUSES = (3, 12)  # seconds to wait before asking for a download again
PIECE = 65_536  # bytes of a download read at a time


@dataclass(frozen=True)
class RepoRef:
    owner: str
    name: str

    # "owner/name" format mein repo ka naam deta hai, jaise "expressjs/express".
    @property
    def full_name(self) -> str:
        return f"{self.owner}/{self.name}"


@dataclass(frozen=True)
class SnapshotFile:
    path: str
    size: int


class InvalidRepoUrl(ValueError):
    """The text the user entered isn't a usable GitHub repository reference."""


class GitHubError(Exception):
    """GitHub refused or failed. `status_code` is what our API should answer with."""

    # GitHub ki error ke saath HTTP status bhi rakhta hai, taaki route wahi status (404, 429...)
    # user ko bhej sake.
    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class OutOfTime(Exception):
    """A download reached its deadline. The files before that point were read."""


# User ke likhe URL ya "owner/repo" se owner aur naam nikaalta aur validate karta hai. Security: hum
# user ka URL kabhi fetch nahi karte, sirf yeh do values lete hain aur GitHub URL khud banate hain.
def parse_repo_url(value: str) -> RepoRef:
    """Read the owner and name from a GitHub URL or from the "owner/repo" shorthand."""
    text = value.strip()
    if not text:
        raise InvalidRepoUrl("Enter a GitHub repository URL, like https://github.com/owner/repo.")

    if "://" in text or text.lower().startswith(("github.com", "www.github.com")):
        parsed = urlparse(text if "://" in text else f"https://{text}")
        if parsed.scheme not in ("http", "https") or parsed.hostname not in (
            "github.com",
            "www.github.com",
        ):
            raise InvalidRepoUrl("Only repositories on github.com are supported.")
        path = parsed.path
    elif text.count("/") == 1 and " " not in text:
        path = text  # "owner/repo" shorthand
    else:
        raise InvalidRepoUrl("Enter a GitHub repository URL, like https://github.com/owner/repo.")

    parts = [part for part in path.split("/") if part]
    if len(parts) < 2:
        raise InvalidRepoUrl(
            "That URL doesn't point to a repository. Use https://github.com/owner/repo."
        )
    owner, name = parts[0], parts[1].removesuffix(".git")
    if not _OWNER.match(owner) or not _REPO.match(name) or name in (".", ".."):
        raise InvalidRepoUrl("That isn't a valid GitHub owner and repository name.")
    return RepoRef(owner, name)


class GitHubClient:
    # GitHub API ke liye HTTP client banata hai. Token na ho toh sign-in wale OAuth app ki id aur
    # secret (`app`) se kaam chalta hai: bina pehchaan ke GitHub ek ghante mein sirf 60 requests
    # deta hai, aur Vercel pe woh 60 bhi doosri websites ke saath baantni padti hain.
    def __init__(
        self,
        token: str | None = None,
        app: tuple[str, str] | None = None,
        transport: httpx.BaseTransport | None = None,
    ):
        """`token` or `app` (an OAuth app's id and secret) raises GitHub's limit from 60 to
        5,000 requests an hour. Tests pass `transport` to fake the network."""
        # These go only to api.github.com requests (see _request), never to the download host.
        self._auth: dict[str, str] = {}
        if token:
            self._auth["Authorization"] = f"Bearer {token}"
        elif app:
            pair = base64.b64encode(":".join(app).encode()).decode()
            self._auth["Authorization"] = f"Basic {pair}"
        self._http = httpx.Client(
            base_url=API_URL,
            headers={"User-Agent": "Gitlas"},
            timeout=httpx.Timeout(30.0, connect=10.0),
            transport=transport,
        )

    # HTTP client ke khule connections band karta hai.
    def close(self) -> None:
        self._http.close()

    # ---------------------------------------------------------------- requests

    # Har GitHub API call isi se hoti hai: zaroori headers aur token lagata hai, aur galat status
    # aane par _error_for se samajhne layak error banata hai. Repo ka naam badal gaya ho toh GitHub
    # 301 ke saath naya pata deta hai; hum wahan jaate hain, par sirf GitHub ke apne API pe.
    def _request(self, path: str, expected: tuple[int, ...] = (200,), **kwargs) -> httpx.Response:
        headers = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            **self._auth,
        }
        try:
            response = self._http.get(path, headers=headers, **kwargs)
            if response.status_code == 301:  # the repository was renamed or moved
                location = response.headers.get("location", "")
                if location.startswith(f"{API_URL}/"):
                    response = self._http.get(location, headers=headers)
        except httpx.HTTPError as exc:
            raise GitHubError("Couldn't reach GitHub. Try again in a moment.") from exc
        if response.status_code not in expected:
            raise _error_for(response)
        return response

    # Repo ki details laata hai (default branch, stars, description). Private repo ho toh "not
    # found" jaisa hi jawab deta hai, kyunki Gitlas sirf public repos index karta hai.
    def get_repo(self, ref: RepoRef) -> dict:
        data = self._request(f"/repos/{ref.owner}/{ref.name}").json()
        # A server token might be able to see private repositories. Gitlas only
        # indexes public ones, and answers exactly as if the repository didn't exist.
        if data.get("private") or data.get("visibility", "public") != "public":
            raise _not_found()
        return data

    # Repo mein kaunsi language kitni hai (bytes mein), woh laata hai. Overview page ka language bar
    # isi se banta hai.
    def get_languages(self, ref: RepoRef) -> dict[str, int]:
        return self._request(f"/repos/{ref.owner}/{ref.name}/languages").json()

    # Repo ke contributors (naam aur commits ki ginti) laata hai, sabse zyada commits wale pehle.
    # "Yeh kisne banaya?" ka jawab code mein nahi hota, sirf GitHub ke paas hota hai.
    def get_contributors(self, ref: RepoRef) -> list[dict]:
        """Up to 100 contributors, most commits first. Empty for a repository without commits."""
        response = self._request(
            f"/repos/{ref.owner}/{ref.name}/contributors",
            expected=(200, 204),  # 204: nothing to list
            params={"per_page": "100"},
        )
        people = response.json() if response.status_code == 200 else []
        return [{"login": item["login"], "commits": item["contributions"]} for item in people]

    # Branch abhi kis commit pe hai, uska SHA deta hai. Indexing hamesha ek fixed commit ki hoti
    # hai, taaki citations ki line numbers badal na jaayein. Commits ki list isliye maangte hain ki
    # khaali repo pe GitHub yahan 409 deta hai. Repo ka "size" naye repo mein kaafi der 0 rehta hai.
    def get_branch_head(self, ref: RepoRef, branch: str) -> str:
        """The commit SHA the branch currently points to."""
        commits = self._request(
            f"/repos/{ref.owner}/{ref.name}/commits", params={"sha": branch, "per_page": 1}
        )
        return commits.json()[0]["sha"]

    # Poora repo ek hi .tar.gz download mein aata hai aur files aate aate ek ek karke milti hain,
    # isliye bade repo se bhi memory nahi bharti. GitHub kabhi thodi der ke liye mana (429) kar de
    # toh ruk ke dobara maangte hain. Har file alag se laate toh GitHub ki limit khatam ho jaati.
    def stream_files(
        self,
        ref: RepoRef,
        commit_sha: str,
        wanted: Callable[[SnapshotFile], bool],
        deadline: float,
    ) -> Iterator[tuple[SnapshotFile, bytes | None]]:
        """Every regular file at a commit or tag as it arrives, with its contents if `wanted`.

        Raises OutOfTime at `deadline` (a time.monotonic() value).
        """
        redirect = self._request(
            f"/repos/{ref.owner}/{ref.name}/tarball/{quote(commit_sha, safe='')}",
            expected=(302,),
            follow_redirects=False,
        )
        location = redirect.headers.get("location", "")
        # Only follow the redirect to GitHub's own download host.
        if urlparse(location).hostname != DOWNLOAD_HOST:
            raise GitHubError("GitHub sent an unexpected download location.")

        try:
            for pause in (*BUSY_PAUSES, None):
                with self._http.stream("GET", location) as response:
                    if response.status_code == 200:
                        yield from _regular_files(response, wanted, deadline)
                        return
                    if response.status_code != 429 or pause is None:
                        raise _error_for(response)
                time.sleep(pause)
        except (httpx.HTTPError, tarfile.TarError) as exc:
            raise GitHubError("The download from GitHub failed. Try again in a moment.") from exc

    # ---------------------------------------------------------------- pull requests

    # Repo ke khule pull requests laata hai, naye pehle, taaki user link paste kiye bina hi list se
    # chun sake.
    def list_pulls(self, ref: RepoRef, limit: int = 20) -> list[dict]:
        """The newest open pull requests."""
        return self._request(
            f"/repos/{ref.owner}/{ref.name}/pulls",
            params={"state": "open", "sort": "created", "direction": "desc", "per_page": limit},
        ).json()

    # Ek pull request laata hai: title, kisne khola, khula hai ya merge ho gaya, kitni files badli.
    def get_pull(self, ref: RepoRef, number: int) -> dict:
        return self._request(f"/repos/{ref.owner}/{ref.name}/pulls/{number}").json()

    # Pull request ne kaunsi files badli, unki list. GitHub ek baar mein 100 deta hai, isliye pages
    # mein laate hain, par 300 pe ruk jaate hain: usse bada PR map pe padha hi nahi jaata.
    def get_pull_files(self, ref: RepoRef, number: int) -> list[dict]:
        """The changed files, up to PULL_FILE_PAGES * 100 of them."""
        files: list[dict] = []
        for page in range(1, PULL_FILE_PAGES + 1):
            batch = self._request(
                f"/repos/{ref.owner}/{ref.name}/pulls/{number}/files",
                params={"per_page": 100, "page": page},
            ).json()
            files += batch
            if len(batch) < 100:
                break
        return files

    # ---------------------------------------------------------------- issues

    # Khule issues laata hai jinpe in labels mein se koi ek laga ho aur jo kisi ko assign na hue
    # hon. Issues wala seedha API "saare labels hon" maangta hai; "koi bhi ek" sirf search deta hai.
    # Search ki apni limit hai: ek minute mein 30.
    def search_issues(self, ref: RepoRef, labels: tuple[str, ...], limit: int = 30) -> list[dict]:
        """Open, unassigned issues with any of `labels`, newest first."""
        any_label = ",".join(f'"{label}"' for label in labels)
        query = f"repo:{ref.full_name} is:issue is:open no:assignee label:{any_label}"
        data = self._request(
            "/search/issues",
            params={"q": query, "sort": "created", "order": "desc", "per_page": limit},
        ).json()
        return data["items"]

    # ---------------------------------------------------------------- the past

    # Repo ke releases laata hai, naye pehle, 500 tak. Pehla page bhara hua ho tabhi aage ke pages
    # maangta hai, sab ek saath: lambe release notes wale repos mein ek ek karke 20 second lagte.
    def list_releases(self, ref: RepoRef) -> list[dict]:
        """The newest releases, up to RELEASE_PAGES * 100 of them."""

        # Releases ka ek page (100 tak).
        def page(number: int) -> list[dict]:
            return self._request(
                f"/repos/{ref.owner}/{ref.name}/releases", params={"per_page": 100, "page": number}
            ).json()

        releases = page(1)
        if len(releases) == 100:
            with ThreadPoolExecutor() as pool:
                for batch in pool.map(page, range(2, RELEASE_PAGES + 1)):
                    releases += batch
        return releases

    # Kisi tareekh pe branch kis commit pe thi, uska SHA. Jis repo ne kabhi release nahi kiya, uska
    # purana roop isi se milta hai. Us tareekh se pehle koi commit na ho toh None.
    def get_commit_at(self, ref: RepoRef, branch: str, when: datetime) -> str | None:
        """The last commit on `branch` at that time, or None if there was none yet."""
        commits = self._request(
            f"/repos/{ref.owner}/{ref.name}/commits",
            params={"sha": branch, "until": when.strftime("%Y-%m-%dT%H:%M:%SZ"), "per_page": 1},
        ).json()
        return commits[0]["sha"] if commits else None


# GitHub ke error status ko aise message mein badalta hai jis pe user kuch kar sake: rate limit kab
# reset hogi, repo nahi mila, repo khaali hai, waghera.
def _error_for(response: httpx.Response) -> GitHubError:
    """Translate a GitHub error response into a message a user can act on."""
    status = response.status_code
    out_of_quota = response.headers.get("x-ratelimit-remaining") == "0"
    if status in (403, 429) and out_of_quota:
        reset = response.headers.get("x-ratelimit-reset", "")
        when = (
            datetime.fromtimestamp(int(reset), UTC).strftime("%H:%M UTC")
            if reset.isdigit()
            else "later"
        )
        return GitHubError(
            f"GitHub's rate limit was reached; it resets at {when}. "
            "Setting GITHUB_TOKEN on the server raises the limit.",
            status_code=429,
        )
    if status == 404:
        return _not_found()
    if status == 429 or (status == 403 and response.headers.get("retry-after")):
        return GitHubError("GitHub is limiting requests right now. Try again in a minute.", 429)
    if status == 403:
        return GitHubError("GitHub refused access to this repository.", 403)
    if status == 451:
        return GitHubError("This repository is unavailable for legal reasons.", 404)
    if status == 409:  # what GitHub returns for the commits of an empty repository
        return GitHubError("This repository is empty.", 422)
    if status == 401:
        return GitHubError("GitHub rejected the server's token. Check GITHUB_TOKEN.", 502)
    return GitHubError(f"GitHub returned an unexpected error ({status}). Try again later.", 502)


# "Repo nahi mila" wali error ek jagah banata hai, taaki private aur na-maujood repo ka jawab bilkul
# ek jaisa rahe.
def _not_found() -> GitHubError:
    return GitHubError(
        "Repository not found. Check the URL; private repositories aren't supported.", 404
    )


class _Arriving:
    """A download that tarfile can read from, up to a deadline."""

    # Download ke tukde aur deadline yaad rakhta hai.
    def __init__(self, response: httpx.Response, deadline: float) -> None:
        self._pieces = response.iter_bytes(PIECE)
        self._deadline = deadline

    # tarfile isi se agla tukda maangta hai. Time poora ho gaya ho toh yahin ruk jaate hain, chahe
    # kisi badi file ke beech mein hi kyun na hon.
    def read(self, size: int) -> bytes:
        if time.monotonic() > self._deadline:
            raise OutOfTime()
        return next(self._pieces, b"")  # at most PIECE bytes, which is what tarfile asks for


# Aati hui tarball ki files ek ek karke deta hai. Disk pe kuch extract nahi hota, kuch run nahi
# hota, aur links skip hote hain, isliye yeh safe hai.
def _regular_files(
    response: httpx.Response, wanted: Callable[[SnapshotFile], bool], deadline: float
) -> Iterator[tuple[SnapshotFile, bytes | None]]:
    """The files of a tarball while it downloads.

    Nothing is extracted to disk and nothing is executed. Directories, symbolic
    links and hard links are skipped; only regular files are read.
    """
    # "r|gz" reads front to back only, and stream=True forgets each file once it has passed.
    with tarfile.open(
        fileobj=_Arriving(response, deadline), mode="r|gz", bufsize=PIECE, stream=True
    ) as archive:
        for member in archive:
            if member.isfile():
                # GitHub wraps everything in one top-level folder, "owner-repo-<sha>/".
                file = SnapshotFile(member.name.partition("/")[2], member.size)
                yield file, archive.extractfile(member).read() if wanted(file) else None
