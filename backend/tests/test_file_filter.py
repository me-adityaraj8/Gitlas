import pytest

from app.file_filter import classify_path, decode_source, redact_secrets

LIMIT = 200_000


@pytest.mark.parametrize(
    ("path", "language"),
    [
        ("src/app.py", "python"),
        ("web/src/App.tsx", "typescript"),
        ("lib/router/index.js", "javascript"),
        ("README.md", "markdown"),
        ("package.json", "json"),
        ("Dockerfile", "dockerfile"),
        (".github/workflows/ci.yml", "yaml"),
    ],
)
def test_supported_files_are_eligible(path, language):
    decision = classify_path(path, size=1_000, max_file_bytes=LIMIT)

    assert decision.eligible
    assert decision.language == language


@pytest.mark.parametrize(
    ("path", "size", "reason"),
    [
        ("node_modules/express/index.js", 100, "dependency or build folder"),
        ("frontend/dist/assets/index.js", 100, "dependency or build folder"),
        ("backend/.venv/lib/site.py", 100, "dependency or build folder"),
        (".env", 100, "may contain secrets"),
        ("config/.env.production", 100, "may contain secrets"),
        ("certs/server.pem", 100, "may contain secrets"),
        ("deploy/id_rsa", 100, "may contain secrets"),
        ("package-lock.json", 100, "generated file"),
        ("public/vendor.min.js", 100, "generated file"),
        ("assets/logo.png", 100, "unsupported file type"),
        ("src/empty.py", 0, "empty file"),
        ("src/huge.py", LIMIT + 1, "file too large"),
        ("data/fixtures.json", 60_000, "file too large"),
    ],
)
def test_ineligible_files_are_skipped_with_a_reason(path, size, reason):
    decision = classify_path(path, size=size, max_file_bytes=LIMIT)

    assert not decision.eligible
    assert decision.reason == reason


def test_decode_source_normalizes_text():
    assert decode_source(b"\xef\xbb\xbfa = 1\r\nb = 2\r\n") == "a = 1\nb = 2\n"


@pytest.mark.parametrize(
    "data",
    [
        b"\x89PNG\r\n\x1a\n\x00\x00",  # binary
        "café".encode("latin-1"),  # not UTF-8
        b"var a=1;" * 1_000,  # one enormous minified line
    ],
)
def test_decode_source_rejects_binary_and_minified_files(data):
    assert decode_source(data) is None


def test_redacts_known_token_formats():
    text = 'aws = "AKIAABCDEFGHIJKLMNOP"\ngh = "ghp_' + "a" * 36 + '"\n'

    redacted, count = redact_secrets(text)

    assert "AKIA" not in redacted
    assert "ghp_" not in redacted
    assert count == 2


def test_redacts_private_keys_without_shifting_line_numbers():
    text = (
        "line 1\n-----BEGIN RSA PRIVATE KEY-----\nabc\ndef\n-----END RSA PRIVATE KEY-----\nline 6\n"
    )

    redacted, count = redact_secrets(text)

    assert count == 1
    assert "abc" not in redacted
    assert redacted.split("\n")[5] == "line 6"  # still on line 6


def test_redacts_secret_looking_assignments_but_keeps_ordinary_code():
    text = (
        'API_KEY = "x8Fj2kQ9vLm3Np7Rt5Wz"\n'
        "TOKEN_KEY = 'readtherepo.token'\n"
        'password = "correct horse battery"\n'
    )

    redacted, count = redact_secrets(text)

    assert count == 1
    assert 'API_KEY = "[REDACTED]"' in redacted
    assert "readtherepo.token" in redacted
    assert "correct horse battery" in redacted
