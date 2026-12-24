import json

import pytest

from app.evaluation import (
    QUESTIONS_FILE,
    first_relevant_rank,
    ranked_files,
    retrieval_metrics,
)
from app.evaluation_issues import score


def test_chunk_paths_collapse_into_ranked_files():
    assert ranked_files(["a.py", "b.py", "a.py", "c.py"]) == ["a.py", "b.py", "c.py"]


def test_first_relevant_rank():
    assert first_relevant_rank(["a.py", "b.py", "c.py"], {"c.py", "b.py"}) == 2
    assert first_relevant_rank(["a.py"], {"z.py"}) is None


def test_hit_rate_and_mrr():
    # Ranks of the first relevant file for four questions; None means not found.
    metrics = retrieval_metrics([1, 3, None, 12])

    assert metrics["hit@1"] == 0.25
    assert metrics["hit@3"] == 0.5
    assert metrics["hit@10"] == 0.5
    assert metrics["mrr"] == pytest.approx((1 + 1 / 3 + 1 / 12) / 4)


def test_guessed_files_are_scored_against_the_files_a_fix_changed():
    rows = [
        {"guessed": ["a.py", "b.py"], "changed": ["a.py"]},
        {"guessed": ["a.py", "b.py"], "changed": ["b.py", "c.py"]},
        {"guessed": ["a.py"], "changed": ["c.py"]},
        {"guessed": [], "changed": ["c.py"]},
    ]

    assert score(rows) == {
        "issues": 4,
        "first_guess_right": 1,
        "one_of_three_right": 2,
        "no_guess": 1,
    }


def test_question_set_is_well_formed():
    spec = json.loads(QUESTIONS_FILE.read_text())
    ids = [item["id"] for item in spec["questions"]]

    assert len(ids) == len(set(ids)) >= 20
    for item in spec["questions"]:
        assert item["question"].endswith("?")
        assert item["relevant"] and all("/" in path for path in item["relevant"])
