"""Everything ReadTheRepo asks GitHub for.

Security rule: we never fetch the URL a user typed. We pull the owner and
repository name out of it, validate them, and build GitHub API URLs ourselves.

API calls used per indexing run (5 in total, well inside the 60/hour limit
for unauthenticated requests):
  GET /repos/{owner}/{repo}                       metadata and default branch
  GET /repos/{owner}/{repo}/languages             language breakdown
  GET /repos/{owner}/{repo}/branches/{branch}     the commit to index
  GET /repos/{owner}/{repo}/git/trees/{sha}       every file path and size
  GET /repos/{owner}/{repo}/tarball/{sha}         the whole snapshot, one download
"""

import io
import re
import tarfile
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


@dataclass(frozen=True)
class RepoRef:
    owner: str
    name: str

    @property
    def full_name(self) -> str:
        return f"{self.owner}/{self.name}"


@dataclass(frozen=True)
class TreeEntry:
    path: str
    size: int


class InvalidRepoUrl(ValueError):
    """The text the user entered isn't a usable GitHub repository reference."""


class GitHubError(Exception):
    """GitHub refused or failed. `status_code` is what our API should answer with."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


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
    def __init__(self, token: str | None = None, transport: httpx.BaseTransport | None = None):
        # The token goes only to api.github.com requests (see _request), never to the
        # download host.
        self._auth = {"Authorization": f"Bearer {token}"} if token else {}
        # `transport` lets tests swap the network for canned responses.
        self._http = httpx.Client(
            base_url=API_URL,
            headers={"User-Agent": "ReadTheRepo"},
            timeout=httpx.Timeout(30.0, connect=10.0),
            transport=transport,
        )

    def close(self) -> None:
        self._http.close()

    # ---------------------------------------------------------------- requests

    def _request(self, path: str, expected: tuple[int, ...] = (200,), **kwargs) -> httpx.Response:
        headers = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            **self._auth,
        }
        try:
            response = self._http.get(path, headers=headers, **kwargs)
        except httpx.HTTPError as exc:
            raise GitHubError("Couldn't reach GitHub. Try again in a moment.") from exc
        if response.status_code not in expected:
            raise _error_for(response)
        return response

    def get_repo(self, ref: RepoRef) -> dict:
        data = self._request(f"/repos/{ref.owner}/{ref.name}").json()
        # A server token might be able to see private repositories. ReadTheRepo only
        # indexes public ones, and answers exactly as if the repository didn't exist.
        if data.get("private") or data.get("visibility", "public") != "public":
            raise _not_found()
        return data

    def get_languages(self, ref: RepoRef) -> dict[str, int]:
        return self._request(f"/repos/{ref.owner}/{ref.name}/languages").json()

    def get_branch_head(self, ref: RepoRef, branch: str) -> str:
        """The commit SHA the branch currently points to."""
        data = self._request(f"/repos/{ref.owner}/{ref.name}/branches/{quote(branch, safe='/')}")
        return data.json()["commit"]["sha"]

    def get_tree(self, ref: RepoRef, commit_sha: str) -> tuple[list[TreeEntry], bool]:
        """All regular files at a commit, and whether GitHub truncated the list (huge repos)."""
        data = self._request(
            f"/repos/{ref.owner}/{ref.name}/git/trees/{commit_sha}", params={"recursive": "1"}
        ).json()
        entries = [
            TreeEntry(item["path"], item.get("size", 0))
            for item in data.get("tree", [])
            # "blob" means a file; mode 120000 marks a symbolic link, which we skip.
            if item.get("type") == "blob" and item.get("mode") != "120000"
        ]
        return entries, bool(data.get("truncated"))

    def download_tarball(self, ref: RepoRef, commit_sha: str, max_bytes: int) -> bytes:
        """Download the snapshot at `commit_sha` as a .tar.gz, refusing anything over max_bytes."""
        redirect = self._request(
            f"/repos/{ref.owner}/{ref.name}/tarball/{commit_sha}",
            expected=(302,),
            follow_redirects=False,
        )
        location = redirect.headers.get("location", "")
        # Only follow the redirect to GitHub's own download host.
        if urlparse(location).hostname != DOWNLOAD_HOST:
            raise GitHubError("GitHub sent an unexpected download location.")

        too_large = GitHubError(
            f"The repository download is larger than {max_bytes // 1_000_000} MB, "
            "which is over ReadTheRepo's limit.",
            status_code=413,
        )
        try:
            with self._http.stream("GET", location) as response:
                if response.status_code != 200:
                    raise _error_for(response)
                if int(response.headers.get("content-length") or 0) > max_bytes:
                    raise too_large
                received = bytearray()
                for chunk in response.iter_bytes():
                    received.extend(chunk)
                    if len(received) > max_bytes:
                        raise too_large
        except httpx.HTTPError as exc:
            raise GitHubError("The download from GitHub failed. Try again in a moment.") from exc
        return bytes(received)


def _error_for(response: httpx.Response) -> GitHubError:
    """Translate a GitHub error response into a message a user can act on."""
    status = response.status_code
    out_of_quota = response.headers.get("x-ratelimit-remaining") == "0"
    if status == 429 or (status == 403 and out_of_quota):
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
    if status == 403 and response.headers.get("retry-after"):
        return GitHubError("GitHub is limiting requests right now. Try again in a minute.", 429)
    if status == 403:
        return GitHubError("GitHub refused access to this repository.", 403)
    if status == 451:
        return GitHubError("This repository is unavailable for legal reasons.", 404)
    if status == 409:  # what GitHub returns for the tree of an empty repository
        return GitHubError("This repository is empty.", 422)
    if status == 401:
        return GitHubError("GitHub rejected the server's token. Check GITHUB_TOKEN.", 502)
    return GitHubError(f"GitHub returned an unexpected error ({status}). Try again later.", 502)


def _not_found() -> GitHubError:
    return GitHubError(
        "Repository not found. Check the URL; private repositories aren't supported.", 404
    )


def read_tarball(data: bytes, wanted: set[str], max_file_bytes: int) -> dict[str, bytes]:
    """Read the `wanted` files out of a GitHub tarball, in memory.

    Nothing is extracted to disk and nothing is executed. Directories, symbolic
    links and hard links are skipped; only regular files are read.
    """
    files: dict[str, bytes] = {}
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
        for member in archive:
            if not member.isfile() or member.size > max_file_bytes:
                continue
            # GitHub wraps everything in one top-level folder, "owner-repo-<sha>/".
            _, _, path = member.name.partition("/")
            if path in wanted:
                extracted = archive.extractfile(member)
                if extracted is not None:
                    files[path] = extracted.read()
    return files
