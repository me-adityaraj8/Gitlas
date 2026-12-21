from collections import Counter

from app.code_graph import PathIndex, extract_imports, graph_summary
from app.insights import IndexedFile, compute_insights

PATHS = {
    "backend/app/__init__.py",
    "backend/app/main.py",
    "backend/app/config.py",
    "backend/app/routes/__init__.py",
    "backend/app/routes/auth.py",
    "backend/tests/test_auth.py",
    "src/mylib/core.py",
    "frontend/src/main.tsx",
    "frontend/src/App.tsx",
    "frontend/src/lib/api.ts",
    "frontend/src/components/Button/index.tsx",
    "lib/router.js",
    "lib/utils.js",
}
INDEX = PathIndex(PATHS)


def test_python_imports_resolve_to_files_and_packages():
    source = (
        "import os\n"
        "from typing import Any\n"
        "import fastapi\n"
        "from sqlalchemy.orm import Session\n"
        "from app.config import settings\n"
        "from app.routes import auth\n"
        "from . import config\n"
    )

    found = extract_imports("backend/app/main.py", source, "python", INDEX)

    assert found.internal == ["backend/app/config.py", "backend/app/routes/auth.py"]
    assert found.packages == ["fastapi", "sqlalchemy"]  # os and typing are standard library


def test_python_relative_imports_and_src_layout():
    from_routes = extract_imports(
        "backend/app/routes/auth.py", "from ..config import settings\n", "python", INDEX
    )
    from_tests = extract_imports(
        "backend/tests/test_auth.py", "import mylib.core\n", "python", INDEX
    )

    assert from_routes.internal == ["backend/app/config.py"]
    assert from_tests.internal == ["src/mylib/core.py"]


def test_javascript_imports_resolve_extensions_index_files_and_aliases():
    source = (
        "import React from 'react'\n"
        "import { useQuery } from '@tanstack/react-query'\n"
        "import App from './App'\n"
        "import { api } from '@/lib/api'\n"
        "import Button from './components/Button'\n"
        "import './index.css'\n"
        "import fs from 'node:fs'\n"
        "const path = require('path')\n"
    )

    found = extract_imports("frontend/src/main.tsx", source, "typescript", INDEX)

    assert found.internal == [
        "frontend/src/App.tsx",
        "frontend/src/components/Button/index.tsx",
        "frontend/src/lib/api.ts",
    ]
    assert found.packages == ["@tanstack/react-query", "react"]


def test_commonjs_requires_and_paths_outside_the_repository():
    source = "var utils = require('./utils')\nvar secret = require('../../etc/passwd')\n"

    found = extract_imports("lib/router.js", source, "javascript", INDEX)

    assert found.internal == ["lib/utils.js"]
    assert found.packages == []


def test_graph_summary_counts_most_imported_files_and_folder_links():
    summary = graph_summary(
        {
            "frontend/src/main.tsx": ["frontend/src/App.tsx", "frontend/src/lib/api.ts"],
            "frontend/src/App.tsx": ["frontend/src/lib/api.ts"],
            "frontend/src/lib/api.ts": [],
        },
        {"frontend/src/main.tsx": ["react"], "frontend/src/App.tsx": ["react", "react"]},
    )

    assert summary["most_imported"][0] == {"path": "frontend/src/lib/api.ts", "imported_by": 2}
    assert summary["packages"] == [{"name": "react", "files": 2}]
    assert summary["edges"] == 3


def test_insights_find_languages_entry_points_manifests_and_signals():
    files = [
        IndexedFile(
            "backend/app/main.py", "python", 20, "from fastapi import FastAPI\napp = FastAPI()\n"
        ),
        IndexedFile("backend/tests/test_main.py", "python", 10, "def test_ok():\n    pass\n"),
        IndexedFile(
            "package.json",
            "json",
            8,
            '{"name": "demo", "scripts": {"dev": "vite"}, "dependencies": {"react": "^19"}}',
        ),
        IndexedFile("requirements.txt", "text", 2, "fastapi>=0.100\nhttpx[http2]==0.28 # http\n"),
    ]
    tree = [file.path for file in files] + [
        "README.md",
        "LICENSE",
        "Dockerfile",
        ".github/workflows/ci.yml",
    ]

    insights = compute_insights(tree, files, Counter({"unsupported file type": 3}))

    assert insights["languages"][0] == {"language": "python", "files": 2, "lines": 30}
    assert insights["entry_points"][0] == {
        "path": "backend/app/main.py",
        "reason": "creates the FastAPI app",
    }
    npm = next(m for m in insights["manifests"] if m["kind"] == "npm")
    assert npm["scripts"] == {"dev": "vite"}
    assert npm["dependencies"] == ["react"]
    pip = next(m for m in insights["manifests"] if m["kind"] == "pip")
    assert pip["dependencies"] == ["fastapi", "httpx"]
    assert insights["signals"] == {
        "test_files": 1,
        "ci": ["GitHub Actions"],
        "docker": True,
        "readme": "README.md",
        "license": "LICENSE",
    }
    assert insights["skipped"] == {"unsupported file type": 3}


def test_file_roles_group_files_for_the_map():
    from app.code_graph import file_role

    assert file_role("tests/test_auth.py") == "tests"
    assert file_role("src/cart.test.ts") == "tests"
    assert file_role("examples/hello/index.js") == "examples"
    assert file_role("app/checkout/page.tsx") == "routes"
    assert file_role("backend/app/routes/auth.py") == "routes"
    assert file_role("src/components/ProductCard.tsx") == "components"
    assert file_role("vite.config.ts") == "config"
    assert file_role("backend/app/config.py") == "config"
    assert file_role("lib/router.js") == "library"
