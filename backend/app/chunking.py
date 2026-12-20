"""Split a file into chunks: pieces small enough to search and to quote to the model.

Each chunk records where it came from (start and end line, 1-based, inclusive)
and, when we can tell, the function, class or heading it belongs to.

Strategy per language:
- Python: the standard library's `ast` parser finds top-level functions and
  classes exactly (decorators included).
- JavaScript/TypeScript: a top-level declaration starts at column 0 with a
  keyword such as `function`, `class`, `const` or `export`. This simple rule
  matches how most code is formatted; tree-sitter would be the exact upgrade.
- Markdown: one chunk per heading section.
- JSON: the whole file (only small JSON files are indexed).
- Anything else, and any oversized piece: fixed windows of lines that overlap.
"""

import ast
import re
import warnings
from dataclasses import dataclass

WINDOW_LINES = 60  # size of a line window
WINDOW_OVERLAP = 10  # lines shared by neighbouring windows, so nothing is cut in half
MAX_CHUNK_LINES = 120  # longer pieces are split into windows
MIN_CHUNK_LINES = 5  # tiny neighbouring pieces are merged


@dataclass
class Chunk:
    start_line: int
    end_line: int
    content: str
    symbol: str | None = None  # e.g. "Router.handle" or "## Installation"
    kind: str = "code"  # function | class | declaration | section | module | file | code


# File ko chhote chunks mein todta hai (function, class, heading ya line windows). Search aur
# assistant pura file nahi, yahi chunks dhoondhte aur model ko dikhate hain, isliye yeh indexing ka
# dil hai.
def chunk_file(text: str, language: str) -> list[Chunk]:
    lines = text.split("\n")
    if lines and lines[-1] == "":
        lines.pop()  # a trailing newline doesn't make an extra line
    if not any(line.strip() for line in lines):
        return []

    if language == "python":
        pieces = _python_pieces(text, len(lines))
    elif language in ("javascript", "typescript"):
        pieces = _js_pieces(lines)
    elif language == "markdown":
        pieces = _markdown_pieces(lines)
    elif language == "json" and len(lines) <= MAX_CHUNK_LINES * 4:
        pieces = [(1, len(lines), None, "file")]
    else:
        pieces = None

    if not pieces:
        pieces = [(1, len(lines), None, "code")]
    # Blank stretches between declarations aren't worth a chunk of their own.
    pieces = [p for p in pieces if any(line.strip() for line in lines[p[0] - 1 : p[1]])]

    chunks: list[Chunk] = []
    for start, end, symbol, kind in _merge_small(pieces):
        allowed = MAX_CHUNK_LINES * 4 if kind == "file" else MAX_CHUNK_LINES
        if end - start + 1 > allowed:
            chunks.extend(_windows(lines, start, end, symbol))
        else:
            while start < end and not lines[start - 1].strip():
                start += 1  # trim blank lines at either end
            while end > start and not lines[end - 1].strip():
                end -= 1
            chunks.append(Chunk(start, end, "\n".join(lines[start - 1 : end]), symbol, kind))
    return chunks


# A piece is (start_line, end_line, symbol, kind). Pieces cover the file in order.
Piece = tuple[int, int, str | None, str]


# Do declarations ke beech ki lines (imports, setup code) ke liye "module" pieces jodta hai, taaki
# file ki koi bhi line kisi chunk se chhoot na jaaye.
def _fill_gaps(spans: list[Piece], total: int) -> list[Piece]:
    """Add "module" pieces for the lines between declarations (imports, setup code)."""
    pieces: list[Piece] = []
    line = 1
    for start, end, symbol, kind in spans:
        if start > line:
            pieces.append((line, start - 1, None, "module"))
        pieces.append((start, end, symbol, kind))
        line = end + 1
    if line <= total:
        pieces.append((line, total, None, "module"))
    return pieces


# Python ke `ast` parser se top-level functions aur classes ki exact lines nikaalta hai. Sirf parse
# karta hai, code run nahi karta; parse na ho paaye toh None aur line windows use hoti hain.
def _python_pieces(text: str, total: int) -> list[Piece] | None:
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")  # e.g. invalid escape sequences in old code
            tree = ast.parse(text)  # parses only; nothing in the file is executed
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        return None  # e.g. Python 2 code; fall back to line windows

    spans: list[Piece] = []
    for node in tree.body:
        if not isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef):
            continue
        start = min([node.lineno] + [d.lineno for d in node.decorator_list])
        end = node.end_lineno or node.lineno
        kind = "class" if isinstance(node, ast.ClassDef) else "function"
        if kind == "class" and end - start + 1 > MAX_CHUNK_LINES:
            spans.extend(_python_class_methods(node, start, end))
        else:
            spans.append((start, end, node.name, kind))
    return _fill_gaps(spans, total)


# Bahut lambi class ko header aur har method ke alag piece mein todta hai, taaki ek chunk zarurat se
# bada na ho.
def _python_class_methods(node: ast.ClassDef, start: int, end: int) -> list[Piece]:
    """Split a long class into its header and one piece per method."""
    spans: list[Piece] = []
    line = start
    for child in node.body:
        if not isinstance(child, ast.FunctionDef | ast.AsyncFunctionDef):
            continue
        child_start = min([child.lineno] + [d.lineno for d in child.decorator_list])
        child_end = child.end_lineno or child.lineno
        if child_start > line:
            spans.append((line, child_start - 1, node.name, "class"))
        spans.append((child_start, child_end, f"{node.name}.{child.name}", "function"))
        line = child_end + 1
    if line <= end:
        spans.append((line, end, node.name, "class"))
    return spans


_JS_DECLARATION = re.compile(
    r"^(?:export\s+(?:default\s+)?)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?"
    r"(function\*?|class|const|let|var|interface|type|enum|namespace)\s+([A-Za-z_$][\w$]*)"
)
# `module.exports = ...`, `exports.name = ...`
_JS_EXPORTS = re.compile(r"^(?:module\.)?exports(?:\.([A-Za-z_$][\w$]*))?\s*=")
# `Router.prototype.handle = function ...`, `proto.handle = function ...` (older CommonJS style)
_JS_MEMBER_FUNCTION = re.compile(
    r"^([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+)\s*=\s*(?:async\s+)?function\b"
)
_JS_DEFAULT_EXPORT = re.compile(r"^export\s+default\b")


# Batata hai ki JS/TS ki yeh line kisi top-level declaration (function, class, const, exports...) se
# shuru hoti hai ya nahi, aur uska naam kya hai.
def _js_declaration(line: str) -> tuple[str | None, str] | None:
    """If `line` starts a top-level declaration, return (name, kind)."""
    match = _JS_DECLARATION.match(line)
    if match:
        keyword, name = match.groups()
        if keyword.startswith("function"):
            return name, "function"
        if keyword == "class":
            return name, "class"
        return name, "declaration"
    match = _JS_EXPORTS.match(line)
    if match:
        return (match.group(1) or "module.exports"), "declaration"
    match = _JS_MEMBER_FUNCTION.match(line)
    if match:
        return match.group(1), "function"
    if _JS_DEFAULT_EXPORT.match(line):
        return "default export", "declaration"
    return None


# JS/TS file ko declarations ke hisaab se pieces mein todta hai, aur upar likhe JSDoc comments ko
# usi function ke saath rakhta hai.
def _js_pieces(lines: list[str]) -> list[Piece] | None:
    starts: list[tuple[int, str | None, str]] = []
    for number, line in enumerate(lines, start=1):
        found = _js_declaration(line)
        if found:
            # Attach the comment block (e.g. JSDoc) and decorators written just above.
            start = number
            while start > 1 and _is_leading_comment(lines[start - 2]):
                start -= 1
            if starts and start <= starts[-1][0]:
                start = number
            starts.append((start, found[0], found[1]))
    if not starts:
        return None

    spans: list[Piece] = []
    for index, (start, name, kind) in enumerate(starts):
        end = starts[index + 1][0] - 1 if index + 1 < len(starts) else len(lines)
        while end > start and not lines[end - 1].strip():
            end -= 1  # don't end a chunk with blank lines
        spans.append((start, end, name, kind))
    return _fill_gaps(spans, len(lines))


# Check karta hai ki line declaration ke upar wala comment ya decorator hai, taaki woh apne function
# ke chunk mein hi jaaye.
def _is_leading_comment(line: str) -> bool:
    stripped = line.strip()
    return stripped.startswith(("/**", "*", "*/", "//", "/*", "@")) and not line.startswith(" " * 8)


_MARKDOWN_HEADING = re.compile(r"^(#{1,6})\s+(.+?)\s*#*\s*$")


# Markdown ko headings ke hisaab se sections mein todta hai. Code block ke andar ka "#" heading nahi
# maana jaata.
def _markdown_pieces(lines: list[str]) -> list[Piece] | None:
    starts: list[tuple[int, str]] = []
    in_code_block = False
    for number, line in enumerate(lines, start=1):
        if line.lstrip().startswith(("```", "~~~")):
            in_code_block = not in_code_block  # a "#" inside a code block isn't a heading
            continue
        match = None if in_code_block else _MARKDOWN_HEADING.match(line)
        if match:
            starts.append((number, f"{match.group(1)} {match.group(2)}"))
    if not starts:
        return None

    spans: list[Piece] = []
    for index, (start, heading) in enumerate(starts):
        end = starts[index + 1][0] - 1 if index + 1 < len(starts) else len(lines)
        spans.append((start, end, heading, "section"))
    return _fill_gaps(spans, len(lines))


# Bahut chhote pieces (ek line ke constants, chhote imports) ko padosi piece mein mila deta hai,
# taaki search mein bekaar ke chhote chunks na aayein.
def _merge_small(pieces: list[Piece]) -> list[Piece]:
    """Merge runs of tiny pieces (one-line constants, short imports) into their neighbours."""
    merged: list[Piece] = []
    for start, end, symbol, kind in pieces:
        if merged:
            prev_start, prev_end, prev_symbol, prev_kind = merged[-1]
            prev_small = prev_end - prev_start + 1 < MIN_CHUNK_LINES
            this_small = end - start + 1 < MIN_CHUNK_LINES
            fits = end - prev_start + 1 <= MAX_CHUNK_LINES
            if (prev_small or this_small) and fits and "file" not in (kind, prev_kind):
                # Name the merged chunk after the bigger piece that has a name.
                prev_rank = (prev_symbol is not None, prev_end - prev_start)
                this_rank = (symbol is not None, end - start)
                keep_symbol, keep_kind = (
                    (prev_symbol, prev_kind) if prev_rank >= this_rank else (symbol, kind)
                )
                merged[-1] = (prev_start, end, keep_symbol, keep_kind)
                continue
        merged.append((start, end, symbol, kind))
    return merged


# Bade piece ko 60 lines ki windows mein todta hai jo 10 lines overlap karti hain, taaki koi
# function beech se kat ke dono taraf se gum na ho.
def _windows(lines: list[str], start: int, end: int, symbol: str | None) -> list[Chunk]:
    chunks: list[Chunk] = []
    window_start = start
    while window_start <= end:
        window_end = min(window_start + WINDOW_LINES - 1, end)
        content = "\n".join(lines[window_start - 1 : window_end])
        if content.strip():
            chunks.append(Chunk(window_start, window_end, content, symbol, "code"))
        if window_end == end:
            break
        window_start = window_end - WINDOW_OVERLAP + 1
    return chunks
