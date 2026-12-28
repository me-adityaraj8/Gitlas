"""Repository insights: facts about a repository computed while indexing.

Everything here comes from file paths and file contents we already have
(languages, folders, likely entry points, manifests, tests/CI/Docker signals).
No AI is involved, so these facts are exact and free to show.
"""

import json
import re
import tomllib
from collections import Counter
from dataclasses import dataclass
from pathlib import PurePosixPath

from app.code_graph import folder_depth, folder_of, is_example_path, is_test_path


@dataclass
class IndexedFile:
    path: str
    language: str
    line_count: int
    content: str


# Indexing ke time repo ke saare facts ek dictionary mein banata hai: languages, folders, entry
# points, manifests, CI/Docker/tests. Overview page yahi dikhata hai, aur isme AI nahi lagta, isliye
# yeh facts bilkul sahi aur free hain.
def compute_insights(
    tree_paths: list[str], files: list[IndexedFile], skipped: Counter[str]
) -> dict:
    by_path = {file.path: file for file in files}
    return {
        "totals": {
            "files_in_repository": len(tree_paths),
            "files_indexed": len(files),
            "lines_indexed": sum(file.line_count for file in files),
        },
        "languages": _languages(files),
        "folders": _folders(files),
        "entry_points": _entry_points(files),
        "manifests": _manifests(by_path),
        "signals": _signals(tree_paths),
        "largest_files": [
            {"path": file.path, "lines": file.line_count}
            for file in sorted(files, key=lambda f: f.line_count, reverse=True)[:5]
        ],
        "skipped": {reason: count for reason, count in skipped.most_common() if count},
    }


# GitHub se mili jaankari (stars, license, tareekhein, contributors) ko chhota karke insights mein
# rakhne layak banata hai. Yeh cheezein code mein nahi hoti, par log sabse pehle yahi poochte hain.
def github_details(metadata: dict, contributors: list[dict]) -> dict:
    """What only GitHub knows about a repository, as it was when it was indexed."""
    return {
        "stars": metadata.get("stargazers_count", 0),
        "forks": metadata.get("forks_count", 0),
        "created_at": (metadata.get("created_at") or "")[:10],
        "pushed_at": (metadata.get("pushed_at") or "")[:10],
        "license": (metadata.get("license") or {}).get("spdx_id"),
        "topics": metadata.get("topics") or [],
        "contributors": contributors,
    }


# Har language ki files aur lines ginta hai, sabse zyada lines wali pehle. Overview ka language
# breakdown isi se banta hai.
def _languages(files: list[IndexedFile]) -> list[dict]:
    counts: dict[str, dict] = {}
    for file in files:
        entry = counts.setdefault(
            file.language, {"language": file.language, "files": 0, "lines": 0}
        )
        entry["files"] += 1
        entry["lines"] += file.line_count
    return sorted(counts.values(), key=lambda entry: entry["lines"], reverse=True)


# Files ko folders mein group karke har folder ki files aur lines ginta hai (top 12). Isse naye
# reader ko pata chalta hai ki code ka bada hissa kahan hai.
def _folders(files: list[IndexedFile]) -> list[dict]:
    depth = folder_depth([file.path for file in files])
    counts: dict[str, dict] = {}
    for file in files:
        name = folder_of(file.path, depth)
        entry = counts.setdefault(name, {"path": name, "files": 0, "lines": 0})
        entry["files"] += 1
        entry["lines"] += file.line_count
    return sorted(counts.values(), key=lambda entry: entry["files"], reverse=True)[:12]


# (pattern found in the file, what it tells a reader)
_ENTRY_SIGNALS = [
    (re.compile(r"^if __name__ == ['\"]__main__['\"]:", re.MULTILINE), "runs as a script"),
    (re.compile(r"\bFastAPI\("), "creates the FastAPI app"),
    (re.compile(r"\bFlask\(__name__"), "creates the Flask app"),
    (re.compile(r"\bexecute_from_command_line\("), "Django management entry point"),
    (re.compile(r"\bexpress\(\)"), "creates the Express app"),
    (re.compile(r"\.listen\(\s*[\w.]*(?:port|PORT|\d{2,5})"), "starts an HTTP server"),
    (re.compile(r"\bcreateRoot\(|ReactDOM\.render\("), "mounts the React app"),
    (re.compile(r"\bcreateApp\("), "creates the Vue app"),
    (re.compile(r"^func main\(\)", re.MULTILINE), "Go program entry point"),
    (re.compile(r"^fn main\(\)", re.MULTILINE), "Rust program entry point"),
    (re.compile(r"public static void main\("), "Java program entry point"),
    (re.compile(r"^(?:int|void)\s+main\(", re.MULTILINE), "C or C++ program entry point"),
]
_CODE_LANGUAGES = {
    "python", "javascript", "typescript", "go", "rust", "java", "kotlin", "csharp", "c", "cpp",
}  # fmt: skip
_ENTRY_NAMES = {
    "main.py", "app.py", "manage.py", "wsgi.py", "asgi.py", "__main__.py", "server.py",
    "index.js", "index.ts", "server.js", "server.ts", "app.js", "app.ts", "main.js", "main.ts",
    "main.tsx", "main.jsx", "main.go", "main.rs",
}  # fmt: skip


# Woh files dhoondhta hai jahan se app shuru hota hai (FastAPI(), express(), main() waghera). Naya
# repo padhne waale ke liye yahi pehli files hoti hain, isliye tests aur examples ko neeche rakhta
# hai.
def _entry_points(files: list[IndexedFile]) -> list[dict]:
    found = []
    for file in files:
        if file.language not in _CODE_LANGUAGES:
            continue  # a README that mentions express() isn't an entry point
        reasons = [reason for pattern, reason in _ENTRY_SIGNALS if pattern.search(file.content)]
        name = PurePosixPath(file.path).name
        if not reasons and name in _ENTRY_NAMES and file.path.count("/") <= 2:
            reasons = ["conventional entry file name"]
        if reasons:
            found.append({"path": file.path, "reason": reasons[0]})
    # Shallow files first: a root-level main file matters more than a test helper.
    # Application code first, then examples, then tests; shallow files before deep ones.
    found.sort(
        key=lambda entry: (
            is_test_path(entry["path"]),
            is_example_path(entry["path"]),
            entry["path"].count("/"),
            entry["path"],
        )
    )

    return found[:8]


# package.json, pyproject.toml aur requirements.txt dhoondh ke padhta hai, taaki project ka naam,
# scripts aur dependencies dikh sakein.
def _manifests(by_path: dict[str, IndexedFile]) -> list[dict]:
    manifests = []
    for path in sorted(by_path, key=lambda p: (p.count("/"), p)):
        name = PurePosixPath(path).name
        content = by_path[path].content
        if name == "package.json":
            manifest = _package_json(path, content)
        elif name == "pyproject.toml":
            manifest = _pyproject(path, content)
        elif re.fullmatch(r"requirements[\w.-]*\.txt", name):
            manifest = _requirements(path, content)
        else:
            continue
        if manifest:
            manifests.append(manifest)
    return manifests[:6]


# package.json se naam, description, scripts aur dependencies nikaalta hai. Galat JSON ho toh None,
# crash nahi.
def _package_json(path: str, content: str) -> dict | None:
    try:
        data = json.loads(content)
    except ValueError:
        return None
    if not isinstance(data, dict):
        return None
    scripts = data.get("scripts") if isinstance(data.get("scripts"), dict) else {}
    return {
        "path": path,
        "kind": "npm",
        "name": data.get("name") if isinstance(data.get("name"), str) else None,
        "description": data.get("description")
        if isinstance(data.get("description"), str)
        else None,
        "scripts": {key: str(value)[:200] for key, value in list(scripts.items())[:12]},
        "dependencies": sorted(_names(data.get("dependencies")))[:40],
        "dev_dependencies": sorted(_names(data.get("devDependencies")))[:40],
    }


# pyproject.toml (PEP 621 ya Poetry) se naam, description, scripts aur dependencies nikaalta hai.
def _pyproject(path: str, content: str) -> dict | None:
    try:
        data = tomllib.loads(content)
    except tomllib.TOMLDecodeError:
        return None
    project = data.get("project", {}) if isinstance(data.get("project"), dict) else {}
    poetry = data.get("tool", {}).get("poetry", {}) if isinstance(data.get("tool"), dict) else {}
    dependencies = [_requirement_name(item) for item in project.get("dependencies", []) or []]
    dependencies += [name for name in _names(poetry.get("dependencies")) if name != "python"]
    scripts = project.get("scripts") if isinstance(project.get("scripts"), dict) else {}
    return {
        "path": path,
        "kind": "python",
        "name": project.get("name") or poetry.get("name"),
        "description": project.get("description") or poetry.get("description"),
        "scripts": {key: str(value)[:200] for key, value in list(scripts.items())[:12]},
        "dependencies": sorted({name for name in dependencies if name})[:40],
        "dev_dependencies": [],
    }


# requirements.txt ki har line se sirf package ka naam nikaalta hai; comments, flags aur git/URL
# wali lines chhod deta hai.
def _requirements(path: str, content: str) -> dict:
    names = []
    for line in content.splitlines():
        line = line.split("#")[0].strip()
        if line and not line.startswith(("-", "git+", "http://", "https://")):
            names.append(_requirement_name(line))
    return {
        "path": path,
        "kind": "pip",
        "name": None,
        "description": None,
        "scripts": {},
        "dependencies": sorted({name for name in names if name})[:40],
        "dev_dependencies": [],
    }


# Value string ho tabhi lautata hai, warna None. Dhyan do: abhi yeh function kahin call nahi
# hota, _package_json ne yahi check seedha likh diya hai.
def _text(value) -> str | None:
    return value if isinstance(value, str) else None


# Dependencies wali dictionary ke keys (package naam) ki list deta hai; dictionary na ho toh khaali
# list.
def _names(value) -> list[str]:
    return [str(key) for key in value] if isinstance(value, dict) else []


# "fastapi>=0.1" ya "uvicorn[standard]" jaisi line se sirf package ka naam ("fastapi", "uvicorn")
# nikaalta hai.
def _requirement_name(requirement: str) -> str:
    return re.split(r"[\s<>=!~;\[(@]", requirement.strip(), maxsplit=1)[0]


# Poori file list dekh ke project ki aadatein batata hai: kitne tests hain, kaunsa CI hai, Docker
# hai ya nahi, README aur LICENSE file kaunsi hai.
def _signals(tree_paths: list[str]) -> dict:
    names = {PurePosixPath(path).name for path in tree_paths}
    root_files = [path for path in tree_paths if "/" not in path]
    readme = next((p for p in root_files if p.lower().startswith("readme")), None)
    license_file = next(
        (p for p in root_files if p.upper().startswith(("LICENSE", "LICENCE", "COPYING"))), None
    )
    ci = sorted(
        {
            "GitHub Actions"
            if path.startswith(".github/workflows/")
            else "GitLab CI"
            if path == ".gitlab-ci.yml"
            else "CircleCI"
            for path in tree_paths
            if path.startswith((".github/workflows/", ".circleci/")) or path == ".gitlab-ci.yml"
        }
    )
    return {
        "test_files": sum(1 for path in tree_paths if is_test_path(path)),
        "ci": ci,
        "docker": "Dockerfile" in names
        or bool(names & {"docker-compose.yml", "docker-compose.yaml", "compose.yaml"}),
        "readme": readme,
        "license": license_file,
    }
