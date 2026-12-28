"""The import graph: which files in a repository import which.

Imports are found by parsing (Python's `ast`) or pattern matching (JavaScript,
TypeScript, Java, C and C++); no code is run. Each import is resolved to a file in
the same repository when possible. Anything else is an external package, unless
it belongs to the language's standard library, which we leave out.
"""

import ast
import posixpath
import re
import sys
import warnings
from collections import Counter
from dataclasses import dataclass, field
from itertools import takewhile


@dataclass
class FileImports:
    internal: list[str] = field(default_factory=list)  # files in this repository
    packages: list[str] = field(default_factory=list)  # third-party packages


class PathIndex:
    """Lookups over all file paths in a repository, built once per indexing run."""

    # Repo ke saare paths se lookup tables banata hai (Python module naam se file, file ke naam se
    # paths, waghera). Indexing mein ek baar banta hai, phir har file ke imports jaldi resolve hote
    # hain.
    def __init__(self, paths: set[str]) -> None:
        self.paths = paths
        # Python module name -> files that could be it, e.g. "app.config" ->
        # ["backend/app/config.py"]. Every suffix is indexed because we don't know
        # which folder a project treats as its import root.
        self.python_modules: dict[str, list[str]] = {}
        # Folder names that hold Python files. An import of one of these that we
        # can't pin to a file (e.g. its __init__.py is empty and wasn't indexed) is
        # still the project's own code, not an external package.
        self.python_folders: set[str] = set()
        # File name -> paths, e.g. "strbuf.h" -> ["strbuf.h"]. Java and C name the end of a path.
        self.by_name: dict[str, list[str]] = {}
        # Folders above Java files, alone and in pairs ("android", "com.android"): how a package
        # of this repository can start.
        self.java_roots: set[str] = set()
        for path in paths:
            folders, _, name = path.rpartition("/")
            self.by_name.setdefault(name, []).append(path)
            if name.endswith(".java"):
                parts = folders.split("/")
                self.java_roots.update(parts)
                self.java_roots.update(map(".".join, zip(parts, parts[1:], strict=False)))
            if not path.endswith(".py"):
                continue
            self.python_folders.update(path.split("/")[:-1])
            parts = path[:-3].split("/")
            if parts[-1] == "__init__":
                parts = parts[:-1]
            for start in range(len(parts)):
                name = ".".join(parts[start:])
                if name:
                    self.python_modules.setdefault(name, []).append(path)

    # Path ke aakhri hisse ("linux/kernel.h") se poori file dhoondhta hai. Same naam ki kai files
    # hon toh importer ke sabse paas wali, phir sabse upar wali. Phir bhi barabari ho toh None:
    # galat link dikhane se achha hai link na dikhana.
    def ending_with(self, tail: str, importer: str) -> str | None:
        """The file whose path ends with `tail`, nearest to `importer`; None if it's a tie."""
        name = tail.rpartition("/")[2]
        found = [
            path for path in self.by_name.get(name, []) if path == tail or path.endswith(f"/{tail}")
        ]
        if len(found) < 2:
            return found[0] if found else None
        ranked = sorted((-_shared_folders(path, importer), path.count("/"), path) for path in found)
        return ranked[0][2] if ranked[0][:2] != ranked[1][:2] else None


# Do files ke kitne shuru ke folders same hain. Zyada same matlab files ek doosre ke paas hain.
def _shared_folders(one: str, other: str) -> int:
    pairs = zip(one.split("/")[:-1], other.split("/")[:-1], strict=False)
    return sum(1 for _ in takewhile(lambda pair: pair[0] == pair[1], pairs))


# Languages whose imports we can read; the map shows files in these only.
IMPORT_LANGUAGES = ("python", "javascript", "typescript", "java", "c", "cpp")


# Ek file ke imports nikaalta hai aur unhe do hisson mein baantta hai: repo ki apni files aur bahar
# ke packages. Architecture view aur "most imported files" isi data se bante hain.
def extract_imports(path: str, text: str, language: str, index: PathIndex) -> FileImports:
    if language == "python":
        found = _python_imports(path, text, index)
    elif language in ("javascript", "typescript"):
        found = _js_imports(path, text, index)
    elif language == "java":
        found = _java_imports(path, text, index)
    elif language in ("c", "cpp"):
        found = _c_includes(path, text, index)
    else:
        return FileImports()
    internal = sorted({target for target in found.internal if target != path})
    return FileImports(internal=internal, packages=sorted(set(found.packages)))


# ---------------------------------------------------------------- Python


# Python file ko `ast` se parse karke saare import aur from-import dhoondhta hai, relative imports
# (from . import x) bhi. Code run nahi hota, sirf padha jaata hai.
def _python_imports(path: str, text: str, index: PathIndex) -> FileImports:
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            tree = ast.parse(text)
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        return FileImports()

    result = FileImports()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                _add_python_module(result, alias.name, path, index)
        elif isinstance(node, ast.ImportFrom):
            if node.level:  # relative: "from . import x", "from ..models import User"
                base = posixpath.dirname(path)
                for _ in range(node.level - 1):
                    base = posixpath.dirname(base)
                module_path = "/".join(filter(None, [base, *(node.module or "").split(".")]))
                # Prefer submodules ("from . import config"); else the package itself.
                found = [
                    _first_existing(index, [f"{target}.py", f"{target}/__init__.py"])
                    for target in [f"{module_path}/{alias.name}" for alias in node.names]
                ]
                found = [target for target in found if target] or [
                    _first_existing(index, [f"{module_path}.py", f"{module_path}/__init__.py"])
                ]
                result.internal.extend(target for target in found if target)
            elif node.module:
                # "from a.b import c" may import the module a.b.c or a name inside a.b.
                names = [f"{node.module}.{alias.name}" for alias in node.names]
                if not any(_resolve_python(name, path, index) for name in names):
                    _add_python_module(result, node.module, path, index)
                else:
                    for name in names:
                        resolved = _resolve_python(name, path, index)
                        if resolved:
                            result.internal.append(resolved)
    return result


# Ek import kiye gaye module ko repo ki file se match karne ki koshish karta hai. Standard library
# ho toh chhod deta hai, file na mile toh use bahar ka package maanta hai.
def _add_python_module(result: FileImports, module: str, path: str, index: PathIndex) -> None:
    top = module.split(".")[0]
    if top in sys.stdlib_module_names:
        return
    # Try the full name, then its parents: "a.b.c" might be the attribute c of module a.b.
    parts = module.split(".")
    for end in range(len(parts), 0, -1):
        resolved = _resolve_python(".".join(parts[:end]), path, index)
        if resolved:
            result.internal.append(resolved)
            return
    if top not in index.python_folders:
        result.packages.append(top)


# Ek module naam ke liye sahi file chunta hai, kyunki same naam ki kai files ho sakti hain. Import
# root (repo root, importer ka folder, ya src/) dekh ke sabse paas wali file jeetti hai.
def _resolve_python(module: str, importer: str, index: PathIndex) -> str | None:
    """Pick the file for `module` whose import root makes sense for `importer`.

    The root (the folder left after removing the module's own folders) must be
    the repository root, a folder containing the importer, or a `src/` folder.
    The closest such root wins.
    """
    best: tuple[int, str] | None = None
    for candidate in index.python_modules.get(module, []):
        module_parts = len(module.split("."))
        candidate_parts = candidate.removesuffix(".py").split("/")
        if candidate_parts[-1] == "__init__":
            candidate_parts = candidate_parts[:-1]
        root = "/".join(candidate_parts[: len(candidate_parts) - module_parts])
        root_prefix = f"{root}/" if root else ""
        if root and not importer.startswith(root_prefix) and not root.endswith("src"):
            continue
        if best is None or len(root) > best[0]:
            best = (len(root), candidate)
    return best[1] if best else None


# ---------------------------------------------------------------- JavaScript / TypeScript

_JS_SPECIFIERS = [
    re.compile(r"""\bfrom\s*['"]([^'"\n]+)['"]"""),  # import x from '...'; export * from '...'
    re.compile(r"""^\s*import\s*['"]([^'"\n]+)['"]""", re.MULTILINE),  # import './styles.css'
    re.compile(r"""\brequire\(\s*['"]([^'"\n]+)['"]\s*\)"""),  # require('...')
    re.compile(r"""\bimport\(\s*['"]([^'"\n]+)['"]\s*\)"""),  # import('...')
]
_JS_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts", ".json", ".vue"]
_NODE_BUILTINS = {
    "assert", "async_hooks", "buffer", "child_process", "cluster", "console", "constants",
    "crypto", "dgram", "diagnostics_channel", "dns", "domain", "events", "fs", "http", "http2",
    "https", "inspector", "module", "net", "os", "path", "perf_hooks", "process", "punycode",
    "querystring", "readline", "repl", "stream", "string_decoder", "test", "timers", "tls",
    "trace_events", "tty", "url", "util", "v8", "vm", "wasi", "worker_threads", "zlib",
}  # fmt: skip


# JS/TS file mein import, require aur dynamic import() ke paths regex se dhoondhta hai. "./" wale
# paths repo ki file se jodta hai, baaki ko npm package maanta hai.
def _js_imports(path: str, text: str, index: PathIndex) -> FileImports:
    result = FileImports()
    specifiers = {match for pattern in _JS_SPECIFIERS for match in pattern.findall(text)}
    for specifier in specifiers:
        specifier = specifier.split("?")[0]  # Vite-style "./icon.svg?react"
        if specifier.startswith((".", "/")):
            base = posixpath.normpath(posixpath.join(posixpath.dirname(path), specifier))
            if base.startswith(".."):
                continue  # points outside the repository
            resolved = _resolve_js(base, index)
        elif specifier.startswith(("@/", "~/")):  # common alias for the project's source folder
            resolved = _resolve_js_alias(path, specifier[2:], index)
        else:
            package = _package_name(specifier)
            if package:
                result.packages.append(package)
            continue
        if resolved:
            result.internal.append(resolved)
    return result


# "./utils" jaise path ke liye asli file dhoondhta hai: .ts, .js, index.ts waghera try karke, jaise
# Node aur bundlers karte hain.
def _resolve_js(base: str, index: PathIndex) -> str | None:
    candidates = [base] + [base + extension for extension in _JS_EXTENSIONS]
    candidates += [f"{base}/index{extension}" for extension in _JS_EXTENSIONS]
    # TypeScript lets "./util.js" refer to "./util.ts".
    stem, extension = posixpath.splitext(base)
    if extension in (".js", ".jsx", ".mjs", ".cjs"):
        candidates += [stem + ".ts", stem + ".tsx", stem + ".mts", stem + ".cts"]
    return _first_existing(index, candidates)


# "@/components/X" jaise alias ko resolve karta hai: importer ke folder se upar jaate hue src/ ya us
# folder mein file dhoondhta hai.
def _resolve_js_alias(importer: str, rest: str, index: PathIndex) -> str | None:
    folder = posixpath.dirname(importer)
    while True:
        for base in (posixpath.join(folder, "src", rest), posixpath.join(folder, rest)):
            resolved = _resolve_js(posixpath.normpath(base), index)
            if resolved:
                return resolved
        if not folder:
            return None
        folder = posixpath.dirname(folder)


# Import path se npm package ka naam nikaalta hai ("@scope/pkg/x" se "@scope/pkg"). Node ke built-in
# modules (fs, path...) ko package nahi ginta.
def _package_name(specifier: str) -> str | None:
    if specifier.startswith("node:") or not specifier:
        return None
    parts = specifier.split("/")
    name = "/".join(parts[:2]) if specifier.startswith("@") else parts[0]
    if name in _NODE_BUILTINS or not re.match(r"^(@[\w.-]+/)?[\w.-]+$", name):
        return None
    return name


# ---------------------------------------------------------------- Java

_JAVA_NOISE = re.compile(r'/\*.*?\*/|//[^\n]*|"(?:\\.|[^"\\\n])*"', re.DOTALL)  # comments, strings
_JAVA_PACKAGE = re.compile(r"^\s*package\s+([\w.]+)\s*;", re.MULTILINE)
_JAVA_IMPORT = re.compile(r"^\s*import\s+(?:static\s+)?([\w.]+?)(\.\*)?\s*;", re.MULTILINE)
_JAVA_CLASS_NAME = re.compile(r"\b[A-Z]\w*")


# Java file ke imports. Java mein apne hi package ki class bina import ke chalti hai, isliye code
# mein aaye class naamon ko bhi apne package (aur "import x.*" wale packages) mein dhoondhte hain,
# warna aadhe rishte map pe dikhte hi nahi.
def _java_imports(path: str, text: str, index: PathIndex) -> FileImports:
    code = _JAVA_NOISE.sub(" ", text)
    result = FileImports()
    own = _JAVA_PACKAGE.search(code)
    packages = [own.group(1)] if own else []
    imported = set()
    for name, star in _JAVA_IMPORT.findall(code):
        resolved = _resolve_java(name, path, index)
        if resolved:
            result.internal.append(resolved)
            imported.add(name.rpartition(".")[2])
        elif star:
            packages.append(name)
        parts = [part for part in name.split(".") if part.islower()]
        if not resolved and parts and parts[0] not in ("java", "javax"):
            if ".".join(parts[:2]) not in index.java_roots:
                result.packages.append(".".join(parts[:3]))

    for name in set(_JAVA_CLASS_NAME.findall(code)) - imported:
        if f"{name}.java" in index.by_name:
            found = (_resolve_java(f"{package}.{name}", path, index) for package in packages)
            result.internal.extend(target for target in found if target)
    return result


# "android.view.View.OnClickListener" jaise naam ki file dhoondhta hai. Andar wali class ya static
# method ki apni file nahi hoti, isliye peeche se ek ek hissa hata ke dekhte hain.
def _resolve_java(name: str, importer: str, index: PathIndex) -> str | None:
    parts = name.split(".")
    while len(parts) > 1 and any(part[:1].isupper() for part in parts):
        resolved = index.ending_with("/".join(parts) + ".java", importer)
        if resolved:
            return resolved
        parts.pop()
    return None


# ---------------------------------------------------------------- C and C++

_C_INCLUDE = re.compile(
    r"""^[ \t]*#[ \t]*(?:include|import)[ \t]*(["<])([^">\n]+)[">]""", re.MULTILINE
)
_C_SYSTEM_FOLDERS = ("sys/", "net/", "netinet/", "arpa/")  # <sys/types.h> is the system's own


# C/C++ file ke #include padhta hai. "strbuf.h" pehle apne folder mein, phir poore repo mein
# dhoondhte hain, kyunki include folders build ki settings mein hote hain jo hum nahi padhte.
# <stdio.h> jaise system ke headers chhod dete hain.
def _c_includes(path: str, text: str, index: PathIndex) -> FileImports:
    result = FileImports()
    for quote, name in _C_INCLUDE.findall(text):
        if quote == "<" and ("/" not in name or name.startswith(_C_SYSTEM_FOLDERS)):
            continue
        beside = posixpath.normpath(posixpath.join(posixpath.dirname(path), name))
        if quote == '"' and beside in index.paths:
            result.internal.append(beside)
            continue
        while name.startswith("../"):  # "../strbuf.h", from an include folder
            name = name[3:]
        resolved = index.ending_with(name, path)
        if resolved:
            result.internal.append(resolved)
    return result


# ---------------------------------------------------------------- shared


# Candidate paths mein se pehla wahi deta hai jo repo mein sach mein maujood hai.
def _first_existing(index: PathIndex, candidates: list[str]) -> str | None:
    for candidate in candidates:
        if candidate in index.paths:
            return candidate
    return None


# ---------------------------------------------------------------- summaries


# Architecture page ke facts banata hai: sabse zyada import hone wali files, kaunsa folder kis
# folder ko use karta hai, aur kaunse packages kitni files mein hain.
def graph_summary(imports_by_file: dict[str, list[str]], packages_by_file: dict[str, list[str]]):
    """Facts for the Architecture view, computed from the stored imports."""
    # Test helpers are imported by every test; leave them out of "most imported".
    imported_by = Counter(
        target
        for targets in imports_by_file.values()
        for target in targets
        if not is_test_path(target)
    )
    depth = folder_depth(list(imports_by_file))

    folder_links: Counter[tuple[str, str]] = Counter()
    for source, targets in imports_by_file.items():
        for target in targets:
            pair = (folder_of(source, depth), folder_of(target, depth))
            if pair[0] != pair[1]:
                folder_links[pair] += 1

    package_use = Counter(name for names in packages_by_file.values() for name in set(names))
    return {
        "most_imported": [
            {"path": path, "imported_by": count} for path, count in imported_by.most_common(15)
        ],
        "folder_links": [
            {"source": source, "target": target, "imports": count}
            for (source, target), count in folder_links.most_common(40)
        ],
        "packages": [{"name": name, "files": count} for name, count in package_use.most_common(40)],
        "edges": sum(len(targets) for targets in imports_by_file.values()),
    }


# "Is file ko badla toh kahan tak asar jaayega?": imports ko ulti disha mein follow karta hai (BFS),
# har file kitne kadam door hai aur kiske zariye judi hai. Browser mein yahi kaam lib/graph.ts karta
# hai; yeh wala MCP server ke liye hai, jahan browser nahi hota.
def files_reached(imports_by_file: dict[str, list[str]], start: str) -> list[tuple[str, int, str]]:
    """Files that import `start`, directly or through others, nearest first:
    (path, steps away, the file it was reached through)."""
    importers: dict[str, list[str]] = {}
    for source, targets in imports_by_file.items():
        for target in targets:
            importers.setdefault(target, []).append(source)

    seen = {start}
    found: list[tuple[str, int, str]] = []
    layer = [start]
    steps = 0
    while layer:
        steps += 1
        next_layer = []
        for via in layer:
            for path in sorted(importers.get(via, [])):
                if path not in seen:
                    seen.add(path)
                    found.append((path, steps, via))
                    next_layer.append(path)
        layer = next_layer
    return found


# Path dekh ke batata hai ki file test hai ya nahi. Tests ko "most imported" aur wiki sources se
# alag rakhne mein kaam aata hai.
def is_test_path(path: str) -> bool:
    name = path.rsplit("/", 1)[-1]
    folders = path.split("/")[:-1]
    return (
        any(part in ("test", "tests", "__tests__", "spec", "specs") for part in folders)
        or name.startswith("test_")
        or bool(re.search(r"(_test\.(py|go|cc|cpp)|Tests?\.java|\.(test|spec)\.[jt]sx?)$", name))
    )


EXAMPLE_FOLDERS = {
    *("example", "examples", "demo", "demos", "sample", "samples"),
    *("doc", "docs", "documentation"),
}


# Batata hai ki file examples, demos ya docs folder mein hai, taaki unhe asli project code se alag
# treat kar sakein.
def is_example_path(path: str) -> bool:
    return any(part.lower() in EXAMPLE_FOLDERS for part in path.split("/")[:-1])


# Map page ke liye file ka role batata hai (tests, examples, routes, components, config ya
# library), taaki explorer mein files Storm jaise groups mein dikhein. Sirf path dekhta hai, file
# kholta nahi.
def file_role(path: str) -> str:
    """Group a file for the map, from its path alone."""
    if is_test_path(path):
        return "tests"
    if is_example_path(path):
        return "examples"
    name = path.rsplit("/", 1)[-1].lower()
    stem = name.split(".", 1)[0]
    folders = [part.lower() for part in path.split("/")[:-1]]
    if stem in ("page", "layout", "route") or any(part in ROUTE_FOLDERS for part in folders):
        return "routes"
    if any(part in ("components", "widgets") for part in folders) or name.endswith(
        (".tsx", ".jsx", ".vue", ".svelte")
    ):
        return "components"
    if ".config." in name or stem in CONFIG_NAMES:
        return "config"
    return "library"


ROUTE_FOLDERS = {"pages", "routes", "views", "controllers", "handlers", "endpoints", "api"}
CONFIG_NAMES = {"config", "settings", "setup", "conftest", "constants", "env"}


# File ka folder deta hai, utni depth tak jitni grouping chahiye. Folder-to-folder links isi se
# bante hain.
def folder_of(path: str, depth: int) -> str:
    parts = path.split("/")[:-1]
    return "/".join(parts[:depth]) if parts else "(root)"


# Decide karta hai ki folders ko top level pe group karein ya ek level neeche. Jab ek hi folder
# (jaise src) mein zyada files hon, toh ek level neeche jaana zyada kaam ka hai.
def folder_depth(paths: list[str]) -> int:
    """Group by top-level folders, or one level deeper when one folder holds most files."""
    if not paths:
        return 1
    top = Counter(path.split("/")[0] for path in paths if "/" in path)
    if top and top.most_common(1)[0][1] > 0.7 * len(paths):
        return 2
    return 1
