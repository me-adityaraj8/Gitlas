"""Beginner issues: open issues marked for newcomers, each with the files it is probably about.

GitHub is asked each time and nothing is stored. How much depends on those files is worked out
in the browser, which already has the import graph.
"""

from collections import defaultdict

from fastapi import APIRouter, HTTPException
from sqlalchemy import func, or_, select

from app.deps import CurrentUser, DbSession
from app.github_client import GitHubError, RepoRef
from app.issue_files import IssueText, guess_files, is_support_path, read_issue
from app.models import Chunk, RepoFile
from app.routes.repositories import GitHub, get_owned_repository
from app.schemas import FirstIssuesOut, IssueOut

router = APIRouter(prefix="/repositories/{repository_id}/first-issues", tags=["issues"])

# What projects call them. GitHub ignores upper and lower case in labels.
BEGINNER_LABELS = (
    "good first issue",
    "good-first-issue",
    "good first bug",
    "first timers only",
    "first-timers-only",
    "beginner friendly",
    "beginner",
    "easy",
    "starter",
)
HELP_LABELS = ("help wanted", "help-wanted")


# In issues mein likhe function aur class kis file mein bane hain, yeh index se dhoondhta hai. Saare
# issues ke naam ek hi query mein, warna 30 issues pe 30 queries lagti. Symbol "Flask.route" jaisa
# ho sakta hai, isliye poora naam aur aakhri hissa dono dekhte hain.
def find_definitions(
    db: DbSession, repository_id: int, issues: list[IssueText]
) -> dict[str, set[str]]:
    names = {name for issue in issues for name in issue.names}
    last_part = func.split_part(Chunk.symbol, ".", -1)
    rows = db.execute(
        select(Chunk.path, Chunk.symbol)
        .where(
            Chunk.repository_id == repository_id,
            Chunk.kind.in_(["function", "class", "declaration"]),
            or_(Chunk.symbol.in_(names), last_part.in_(names)),
        )
        .distinct()
    )
    found: dict[str, set[str]] = defaultdict(set)
    for path, symbol in rows:
        if not is_support_path(path):
            found[symbol].add(path)
            found[symbol.rsplit(".", 1)[-1]].add(path)
    return found


# GET /api/repositories/{id}/first-issues: naye logon ke liye khule issues, har ek ke saath andaaza
# ki kaunsi files badalni padengi. "Good first issue" jaisa koi na mile toh "help wanted" wale deta
# hai aur saaf batata hai ki woh beginners ke liye nahi chune gaye.
@router.get("", response_model=FirstIssuesOut)
def first_issues(repository_id: int, db: DbSession, user: CurrentUser, github: GitHub):
    repo = get_owned_repository(db, user, repository_id)
    ref = RepoRef(repo.owner, repo.name)
    try:
        found = github.search_issues(ref, BEGINNER_LABELS)
        for_beginners = bool(found)
        if not found:
            found = github.search_issues(ref, HELP_LABELS)
    except GitHubError as exc:
        raise HTTPException(exc.status_code, exc.message) from None
    finally:
        github.close()

    texts = [read_issue(item["title"], item.get("body")) for item in found]
    definitions = find_definitions(db, repository_id, texts)
    paths = list(db.scalars(select(RepoFile.path).where(RepoFile.repository_id == repository_id)))
    issues = [
        IssueOut(
            number=item["number"],
            title=item["title"],
            author=(item.get("user") or {}).get("login", "ghost"),
            html_url=item["html_url"],
            labels=[label["name"] for label in item["labels"]],
            comments=item["comments"],
            created_at=item["created_at"],
            files=guess_files(text, paths, definitions),
        )
        for item, text in zip(found, texts, strict=True)
    ]
    return FirstIssuesOut(for_beginners=for_beginners, issues=issues)
