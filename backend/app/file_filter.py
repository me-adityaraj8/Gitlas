"""Decide which files are worth indexing, and clean their text before storage.

Two passes:
1. `classify_path` looks only at the path and size from GitHub's file list, so
   ineligible files are never downloaded into our database.
2. `decode_source` and `redact_secrets` look at the content of what's left.
"""

import re
from dataclasses import dataclass
from pathlib import PurePosixPath

# Python, JavaScript, TypeScript, JSON and Markdown are split by structure
# (see chunking.py). The other languages are indexed with plain line windows.
LANGUAGE_BY_EXTENSION = {
    ".py": "python",
    ".pyi": "python",
    ".js": "javascript",
    ".jsx": "javascript",
    ".mjs": "javascript",
    ".cjs": "javascript",
    ".ts": "typescript",
    ".tsx": "typescript",
    ".mts": "typescript",
    ".cts": "typescript",
    ".json": "json",
    ".md": "markdown",
    ".mdx": "markdown",
    ".markdown": "markdown",
    ".go": "go",
    ".java": "java",
    ".kt": "kotlin",
    ".scala": "scala",
    ".rb": "ruby",
    ".rs": "rust",
    ".php": "php",
    ".swift": "swift",
    ".cs": "csharp",
    ".c": "c",
    ".h": "c",
    ".cc": "cpp",
    ".cpp": "cpp",
    ".hpp": "cpp",
    ".sh": "shell",
    ".bash": "shell",
    ".sql": "sql",
    ".html": "html",
    ".css": "css",
    ".scss": "scss",
    ".vue": "vue",
    ".svelte": "svelte",
    ".yml": "yaml",
    ".yaml": "yaml",
    ".toml": "toml",
    ".graphql": "graphql",
    ".proto": "protobuf",
    ".rst": "text",
    ".txt": "text",
}
LANGUAGE_BY_FILENAME = {
    "Dockerfile": "dockerfile",
    "Makefile": "makefile",
    "Gemfile": "ruby",
    "Rakefile": "ruby",
    # These list a project's dependencies.
    "go.mod": "text",
    "Pipfile": "toml",
    "pom.xml": "text",
    "build.gradle": "text",
    "build.gradle.kts": "text",
}

# Folders that hold dependencies, build output, caches or editor settings.
SKIPPED_FOLDERS = {
    "node_modules",
    "bower_components",
    "jspm_packages",
    "vendor",
    "third_party",
    "site-packages",
    ".venv",
    "venv",
    "__pycache__",
    ".tox",
    ".mypy_cache",
    ".pytest_cache",
    ".ruff_cache",
    "dist",
    "build",
    "out",
    "target",
    "coverage",
    ".next",
    ".nuxt",
    ".svelte-kit",
    ".turbo",
    ".cache",
    ".gradle",
    "Pods",
    ".yarn",
    ".git",
    ".idea",
    ".vscode",
    "__snapshots__",
}
# Generated files that add noise without explaining anything.
SKIPPED_FILES = {
    "package-lock.json",
    "npm-shrinkwrap.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "bun.lockb",
    "poetry.lock",
    "Pipfile.lock",
    "uv.lock",
    "Cargo.lock",
    "composer.lock",
    "Gemfile.lock",
    "go.sum",
    "Podfile.lock",
    "pubspec.lock",
    "flake.lock",
}
SKIPPED_SUFFIXES = (".min.js", ".min.css", ".bundle.js", ".map", ".snap")

# Files that commonly hold credentials. We never read them.
SECRET_FILES = {
    ".npmrc",
    ".pypirc",
    ".netrc",
    "id_rsa",
    "id_dsa",
    "id_ecdsa",
    "id_ed25519",
    "credentials.json",
    "secrets.json",
    "secrets.yml",
    "secrets.yaml",
    "service-account.json",
}
SECRET_SUFFIXES = (".pem", ".key", ".p12", ".pfx", ".keystore", ".jks", ".kdbx", ".ppk")

# Data-like files get a tighter size limit than source code.
DATA_LANGUAGES = {"json", "text", "yaml"}
DATA_FILE_LIMIT = 50_000


@dataclass(frozen=True)
class FileDecision:
    eligible: bool
    language: str | None = None
    reason: str | None = None  # why a file was skipped


# Sirf path aur size dekh ke decide karta hai ki file index karni hai ya nahi: node_modules, lock
# files, secrets wali files, bahut badi ya anjaan type ki files skip. Isse bekaar files kabhi
# download hi nahi hoti.
def classify_path(path: str, size: int, max_file_bytes: int) -> FileDecision:
    parts = PurePosixPath(path).parts
    name = parts[-1]

    if any(folder in SKIPPED_FOLDERS for folder in parts[:-1]):
        return FileDecision(False, reason="dependency or build folder")
    if name.startswith(".env") or name in SECRET_FILES or name.endswith(SECRET_SUFFIXES):
        return FileDecision(False, reason="may contain secrets")
    if name in SKIPPED_FILES or name.endswith(SKIPPED_SUFFIXES):
        return FileDecision(False, reason="generated file")

    language = LANGUAGE_BY_FILENAME.get(name) or LANGUAGE_BY_EXTENSION.get(
        PurePosixPath(name).suffix.lower()
    )
    if language is None:
        return FileDecision(False, reason="unsupported file type")
    if size == 0:
        return FileDecision(False, reason="empty file")
    limit = DATA_FILE_LIMIT if language in DATA_LANGUAGES else max_file_bytes
    if size > limit:
        return FileDecision(False, reason="file too large")
    return FileDecision(True, language)


# File ke bytes ko text mein badalta hai. Binary, non-UTF-8 ya minified file ho toh None deta hai,
# kyunki unse search ya answers mein koi madad nahi milti.
def decode_source(data: bytes) -> str | None:
    """The file's text, or None if it is binary, not UTF-8, or looks minified."""
    if b"\x00" in data[:8192]:
        return None
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        return None
    text = text.removeprefix("﻿").replace("\r\n", "\n").replace("\r", "\n")
    lines = text.split("\n")
    longest = max((len(line) for line in lines), default=0)
    if longest > 3_000 or len(text) / max(len(lines), 1) > 250:
        return None  # minified bundles and generated data are one enormous line
    return text


# Well-known credential formats. Matches are replaced before anything is stored
# or sent to an AI service.
_SECRET_PATTERNS = [
    re.compile(r"AKIA[0-9A-Z]{16}"),  # AWS access key ID
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{36,}"),  # GitHub tokens
    re.compile(r"\bgithub_pat_[A-Za-z0-9_]{60,}"),
    re.compile(r"\bsk-ant-[A-Za-z0-9_-]{20,}"),  # Anthropic
    re.compile(r"\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}"),  # OpenAI-style keys
    re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}"),  # Slack
    re.compile(r"\bAIza[0-9A-Za-z_-]{35}"),  # Google API key
]
# `api_key = "x8Fj2..."`: keep the name, hide a long random-looking quoted value.
_SECRET_ASSIGNMENT = re.compile(
    r"(?i)\b(\w*(?:secret|token|passw(?:or)?d|api_?key|access_?key)\w*[\"']?\s*[:=]\s*)"
    r"([\"'])(?=[^\"']*\d)([A-Za-z0-9_\-+/=]{16,})\2"
)
_PRIVATE_KEY = re.compile(
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?-----END [A-Z ]*PRIVATE KEY-----", re.DOTALL
)


# Code mein dikhne wali keys, tokens aur private keys ko [REDACTED] se badal deta hai, DB mein save
# karne ya model ko bhejne se pehle. Line numbers same rehte hain, taaki citations sahi line pe hi
# point karein.
def redact_secrets(text: str) -> tuple[str, int]:
    """Replace likely credentials with [REDACTED]. Returns the text and how many were found.

    Line numbers are preserved, so citations still point at the right lines.
    """

    # Private key ko hata ke utni hi khaali lines rakhta hai jitni key mein thi, taaki neeche ki
    # line numbers na khiskein.
    def blank_key(match: re.Match[str]) -> str:
        return "[REDACTED PRIVATE KEY]" + "\n" * match.group(0).count("\n")

    text, count = _PRIVATE_KEY.subn(blank_key, text)
    for pattern in _SECRET_PATTERNS:
        text, found = pattern.subn("[REDACTED]", text)
        count += found
    text, found = _SECRET_ASSIGNMENT.subn(r"\1\2[REDACTED]\2", text)
    return text, count + found
