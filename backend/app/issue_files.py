"""Guesses which files an issue is about, from the words in it. No AI.

Three things point to a file, strongest first:
  - the issue names it ("src/flask/sessions.py", or a line of an error trace);
  - the issue names a function or class that is defined in it ("save_session");
  - a word of the title is the file's name ("CLI ignores --debug" and cli.py).
A name in the title counts more than one in the text, and one in the text more than one in a
pasted code block, where most names only happen to be used. Every guess says what it rests on,
so a reader can judge it. Issues are written by strangers: their text is only ever searched.
"""

import re
from collections import defaultdict
from dataclasses import dataclass, field

from app.code_graph import is_example_path, is_test_path
from app.search import STOP_WORDS, code_names, stem

MAX_CHARS = 20_000  # of an issue's text; the rest is usually a pasted log
MAX_FILES = 3
NAMED_FILE = 10
TITLE_WORD = 2
# Points for a function or class, by where in the issue it was named.
IN_TITLE, IN_TEXT, IN_CODE = 6, 3, 1
# Named in issue templates, whatever the issue is about.
BOILERPLATE = {"readme.md", "contributing.md", "code_of_conduct.md", "changelog.md", "package.json"}

_COMMENT = re.compile(r"<!--.*?-->", re.DOTALL)
_CODE_BLOCK = re.compile(r"```.*?(?:```|$)", re.DOTALL)
_BACKTICKS = re.compile(r"`([^`\n]{1,120})`")
_NAME = re.compile(r"[A-Za-z_$][\w$]*")
# "res.redirect" or "send_file(": written like code, even without backticks. The pattern takes
# any word; _used_names keeps these two kinds. One regex for both is very slow on a long word.
_WORD = re.compile(r"[A-Za-z_$][\w$.]*\(?")
_SEPARATORS = re.compile(r"[\s`'\"()\[\]<>,;|=]+")


@dataclass
class IssueText:
    """An issue's words, split by how much they say about where the problem is."""

    title: str
    text: str
    code: str
    names: dict[str, int] = field(default_factory=dict)  # function or class name -> points


# Issue ko title, text aur code block mein baantta hai aur usme likhe function/class naam nikaalta
# hai, har naam ke points ke saath. Template ke chhupe comments (<!-- -->) hata deta hai, kyunki
# woh issue ke baare mein kuch nahi batate.
def read_issue(title: str, body: str | None) -> IssueText:
    body = _COMMENT.sub(" ", (body or "")[:MAX_CHARS])
    code = "\n".join(_CODE_BLOCK.findall(body))
    text = _CODE_BLOCK.sub(" ", body)
    issue = IssueText(title, text, code)
    for part, points in ((title, IN_TITLE), (text, IN_TEXT), (code, IN_CODE)):
        quoted = [name for span in _BACKTICKS.findall(part) for name in _NAME.findall(span)]
        for name in [*_used_names(part), *code_names(part), *quoted]:
            if len(name) >= 3 and name.lower() not in STOP_WORDS:
                issue.names.setdefault(name, points)  # the strongest place comes first
    return issue


# Bina backticks ke bhi code jaise likhe naam nikaalta hai: "res.redirect" (poora aur aakhri hissa
# dono) aur "send_file(".
def _used_names(text: str) -> list[str]:
    names = []
    for word in _WORD.findall(text):
        name = word.rstrip("(").strip(".")
        if "." in name:
            names += [name, name.rsplit(".", 1)[-1]]
        elif word.endswith("("):
            names.append(name)
    return names


# Issue mein likhe file names ko repo ki asli files se milata hai. Error trace mein path lamba hota
# hai (".../site-packages/flask/app.py"), isliye peeche se dekhte hain ki kitne folders milte hain.
# Do se zyada files barabar milein (jaise __init__.py) toh pata nahi chalta, isliye chhod dete hain.
def _named_files(text: str, by_name: dict[str, list[str]]) -> set[str]:
    found: set[str] = set()
    for word in set(_SEPARATORS.split(text)):
        mention = re.sub(r":\d+.*$", "", word.split("#")[0].split("?")[0]).rstrip(".:")
        parts = mention.replace("\\", "/").split("/")
        candidates = by_name.get(parts[-1], [])
        if not candidates or parts[-1].lower() in BOILERPLATE:
            continue
        shared = {path: _shared_ending(path.split("/"), parts) for path in candidates}
        best = [path for path in candidates if shared[path] == max(shared.values())]
        if len(best) <= 2:
            found.update(best)
    return found


# Do paths ke aakhir se kitne hisse ek jaise hain: "src/flask/app.py" aur "lib/flask/app.py" mein 2.
def _shared_ending(path: list[str], other: list[str]) -> int:
    count = 0
    for mine, theirs in zip(reversed(path), reversed(other), strict=False):
        if mine != theirs:
            break
        count += 1
    return count


# Ek issue ke liye sabse sambhav files chunta hai (zyada se zyada 3), wajah ke saath. `definitions`
# batata hai kaunsa function ya class kis file mein bana hai. Teen se zyada files mein bana naam
# (jaise "get") kuch nahi batata, isliye nahi ginte.
def guess_files(
    issue: IssueText, paths: list[str], definitions: dict[str, set[str]]
) -> list[dict[str, str]]:
    """The likeliest files, best first, each with the reason it was picked."""
    by_name: dict[str, list[str]] = defaultdict(list)
    for path in paths:
        by_name[path.rsplit("/", 1)[-1]].append(path)
    clues: dict[str, list[tuple[int, str]]] = defaultdict(list)

    for path in _named_files(f"{issue.title}\n{issue.text}\n{issue.code}", by_name):
        clues[path].append((NAMED_FILE, "named in the issue"))
    for name, points in issue.names.items():
        where = definitions.get(name, set())
        if len(where) <= 3:
            for path in where:
                clues[path].append((points, f"defines {name}"))
    title_words = {stem(word) for word in re.findall(r"[a-z]{3,}", issue.title.lower())}
    title_words -= {stem(word) for word in STOP_WORDS}
    for path in paths:
        name = path.rsplit("/", 1)[-1].split(".")[0].lower()
        if len(name) >= 3 and stem(name) in title_words and not is_support_path(path):
            clues[path].append((TITLE_WORD, f"the title says {name}"))

    totals = {path: sum(points for points, _ in found) for path, found in clues.items()}
    ranked = sorted(totals, key=lambda path: (-totals[path], path.count("/"), path))
    return [
        {"path": path, "reason": max(clues[path], key=lambda clue: clue[0])[1]}
        for path in ranked[:MAX_FILES]
        if totals[path] >= max(TITLE_WORD, totals[ranked[0]] / 3)
    ]


# Tests aur examples: issue ka code snippet inse mil sakta hai, par badlaav wahan nahi hota.
def is_support_path(path: str) -> bool:
    return is_test_path(path) or is_example_path(path)
