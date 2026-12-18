from textwrap import dedent

from app.chunking import MAX_CHUNK_LINES, chunk_file


def lines_of(chunk):
    return chunk.start_line, chunk.end_line


def test_python_functions_and_classes_become_chunks_with_exact_lines():
    source = dedent(
        '''\
        import os
        import sys


        @decorator
        def first(a, b):
            """Add two numbers."""
            total = a + b
            print(total)
            return total


        class Greeter:
            def __init__(self, name):
                self.name = name

            def greet(self):
                return f"Hello {self.name}"
        '''
    )

    chunks = chunk_file(source, "python")

    first = next(chunk for chunk in chunks if chunk.symbol == "first")
    greeter = next(chunk for chunk in chunks if chunk.symbol == "Greeter")
    assert first.kind == "function"
    assert first.start_line == 1  # the short import block merges into the next chunk
    assert first.end_line == 10
    assert "@decorator" in first.content
    assert lines_of(greeter) == (13, 18)
    assert greeter.kind == "class"


def test_long_python_classes_are_split_into_methods():
    body = "\n".join(f"        x{i} = {i}" for i in range(70))
    source = f"class Big:\n    def one(self):\n{body}\n\n    def two(self):\n{body}\n"

    chunks = chunk_file(source, "python")

    symbols = [chunk.symbol for chunk in chunks]
    assert "Big.one" in symbols
    assert "Big.two" in symbols
    assert all(chunk.end_line - chunk.start_line < MAX_CHUNK_LINES for chunk in chunks)


def test_invalid_python_falls_back_to_line_windows():
    chunks = chunk_file("print 'python 2'\n" * 10, "python")

    assert len(chunks) == 1
    assert lines_of(chunks[0]) == (1, 10)


def test_javascript_top_level_declarations_with_their_comments():
    source = dedent(
        """\
        'use strict';
        const path = require('path');

        /**
         * Create a router.
         */
        function createRouter(options) {
          const router = {};
          router.stack = [];
          router.options = options;
          return router;
        }

        class Layer {
          constructor(path) {
            this.path = path;
            this.keys = [];
            this.regexp = null;
          }
        }

        module.exports = createRouter;
        """
    )

    chunks = chunk_file(source, "javascript")

    router = next(chunk for chunk in chunks if chunk.symbol == "createRouter")
    assert router.kind == "function"
    assert "Create a router." in router.content  # the JSDoc stays with its function
    assert router.end_line == 12
    layer = next(chunk for chunk in chunks if chunk.symbol == "Layer")
    assert layer.kind == "class"
    # The one-line export is too small to stand alone, so it joins the class chunk.
    assert layer.end_line == 22


def test_typescript_exports_and_commonjs_methods():
    source = "\n".join(
        [
            "export default function App() {",
            *["  doThing();"] * 6,
            "}",
            "",
            "proto.handle = function handle(req, res) {",
            *["  next();"] * 6,
            "};",
        ]
    )

    symbols = [chunk.symbol for chunk in chunk_file(source, "typescript")]

    assert symbols == ["App", "proto.handle"]


def test_markdown_splits_on_headings_but_not_inside_code_blocks():
    source = dedent(
        """\
        # Project

        Intro text that explains the project in a few lines.
        More text.
        Even more text.

        ## Install

        ```bash
        # not a heading
        npm install
        ```
        Then run it.
        """
    )

    chunks = chunk_file(source, "markdown")

    assert [chunk.symbol for chunk in chunks] == ["# Project", "## Install"]
    assert lines_of(chunks[1]) == (7, 13)


def test_long_files_become_overlapping_windows():
    source = "\n".join(f"line {i}" for i in range(1, 201))

    chunks = chunk_file(source, "go")

    assert [lines_of(chunk) for chunk in chunks] == [(1, 60), (51, 110), (101, 160), (151, 200)]


def test_small_json_is_one_chunk_and_empty_files_have_none():
    assert [lines_of(c) for c in chunk_file('{\n  "a": 1\n}\n', "json")] == [(1, 3)]
    assert chunk_file("\n\n  \n", "python") == []
