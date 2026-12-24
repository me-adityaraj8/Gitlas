"""Measure how often First issues points at the right file, on issues that are already fixed.

Usage, from backend/ (the repository must be indexed in the local database, and GitHub's
command line tool `gh` must be signed in):

    uv run python -m app.evaluation_issues pallets/flask

GitHub knows which pull request fixed a closed issue, and so which files had to change. The
files are guessed from the issue's words alone, as on the page, and compared with those. Only
code files count: nearly every fix also edits a changelog or a test.
"""

import argparse
import json
import subprocess
from datetime import UTC, datetime

from sqlalchemy import select

from app.code_graph import IMPORT_LANGUAGES
from app.db import SessionLocal
from app.evaluation import RESULTS_DIR, find_indexed
from app.issue_files import guess_files, is_support_path, read_issue
from app.models import RepoFile
from app.routes.issues import find_definitions

QUERY = """
query($search: String!) {
  search(query: $search, type: ISSUE, first: 100) {
    nodes { ... on Issue {
      number title body
      closedByPullRequestsReferences(first: 3) {
        nodes { merged files(first: 50) { nodes { path } } }
      }
    } }
  }
}
"""


# GitHub se sabse naye 100 fix ho chuke issues laata hai, har ek ke saath woh files jo fix mein
# badli thi. Yahi "sahi jawab" hai jisse andaaze ko milate hain.
def fetch_fixed_issues(full_name: str) -> list[dict]:
    """The latest 100 issues closed by a merged pull request, with the files it changed."""
    search = f"repo:{full_name} is:issue is:closed reason:completed linked:pr sort:created-desc"
    reply = subprocess.run(
        ["gh", "api", "graphql", "-f", f"query={QUERY}", "-f", f"search={search}"],
        capture_output=True,
        check=True,
    )
    issues = []
    for node in filter(None, json.loads(reply.stdout)["data"]["search"]["nodes"]):
        fixes = [pull for pull in node["closedByPullRequestsReferences"]["nodes"] if pull["merged"]]
        changed = {file["path"] for pull in fixes for file in pull["files"]["nodes"]}
        issues.append({**node, "changed": changed})
    return issues


# Ginta hai ki kitni baar pehla andaaza sahi tha, kitni baar teen mein se koi ek, aur kitni baar
# andaaza hi nahi lagaya.
def score(rows: list[dict]) -> dict:
    """How often the guesses were right. Each row has `guessed` (best first) and `changed`."""

    # Kitne issues mein pehle `count` andaazon mein se koi sahi nikla.
    def right(count: int) -> int:
        return sum(bool(set(row["guessed"][:count]) & set(row["changed"])) for row in rows)

    return {
        "issues": len(rows),
        "first_guess_right": right(1),
        "one_of_three_right": right(3),
        "no_guess": sum(not row["guessed"] for row in rows),
    }


# Command line se chalne wala hissa: issues laao, andaaza lagao, asli files se milao, aur poora
# natija eval/results mein save karo.
def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("repository", help="owner/name of an indexed repository")
    full_name = parser.parse_args().repository

    with SessionLocal() as db:
        repo = find_indexed(db, full_name)
        files = db.execute(
            select(RepoFile.path, RepoFile.language).where(RepoFile.repository_id == repo.id)
        ).all()
        paths = [file.path for file in files]
        code = {
            file.path
            for file in files
            if file.language in IMPORT_LANGUAGES and not is_support_path(file.path)
        }
        rows = []
        for issue in fetch_fixed_issues(full_name):
            changed = sorted(issue["changed"] & code)
            if not changed:
                continue  # fixed in the docs or the tests, or in files that are gone now
            text = read_issue(issue["title"], issue["body"])
            guesses = guess_files(text, paths, find_definitions(db, repo.id, [text]))
            guessed = [guess["path"] for guess in guesses]
            rows.append({"number": issue["number"], "guessed": guessed, "changed": changed})
        commit = repo.commit_sha

    now = datetime.now(UTC)
    results = {
        "repository": full_name,
        "commit": commit,
        "ran_at": now.isoformat(timespec="seconds"),
        **score(rows),
        "details": rows,
    }
    path = RESULTS_DIR / f"{now:%Y-%m-%d-%H%M%S}-issues-{full_name.replace('/', '-')}.json"
    path.write_text(json.dumps(results, indent=2))
    print(full_name, score(rows))
    print(f"Full results: {path}")


if __name__ == "__main__":
    main()
