"""Trying the next model when one can't answer."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest

from app.fallback import FallbackLLM
from app.llm import LLMError
from tests.fakes import FakeLLM


class Clock:
    """Time that passes only when the code sleeps."""

    def __init__(self) -> None:
        self.now = 100.0
        self.sleeps: list[float] = []

    def __call__(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.sleeps.append(seconds)
        self.now += seconds


def busy(seconds: float) -> FakeLLM:
    return FakeLLM(error=LLMError("busy", retry_after=seconds))


def ask(llm: FallbackLLM) -> str:
    return llm.complete("rules", [{"role": "user", "content": "question"}]).text


def test_the_next_model_answers_and_the_busy_one_rests():
    clock = Clock()
    first, second = busy(60), FakeLLM("From the second")
    llm = FallbackLLM([first, second], sleep=clock.sleep, clock=clock)

    assert ask(llm) == "From the second"
    assert ask(llm) == "From the second"
    assert len(first.calls) == 1  # still resting, so it wasn't asked again
    assert clock.sleeps == []

    clock.now += 60
    first.error, first.text = None, "From the first"
    assert ask(llm) == "From the first"


def test_a_model_that_failed_on_one_question_is_asked_the_next():
    picky, other = busy(0), FakeLLM("Other")
    llm = FallbackLLM([picky, other])

    ask(llm)
    ask(llm)

    assert len(picky.calls) == 2


def test_a_short_wait_is_worth_it_when_every_model_is_busy():
    clock = Clock()
    models = [busy(50), busy(4)]
    llm = FallbackLLM(models, sleep=clock.sleep, clock=clock)
    with pytest.raises(LLMError) as error:
        ask(llm)

    assert clock.sleeps == [4]
    assert [len(model.calls) for model in models] == [1, 2]
    assert error.value.retry_after == 4  # when to come back
    assert "busy right now" in str(error.value)


def test_a_long_wait_fails_at_once():
    clock = Clock()
    with pytest.raises(LLMError):
        ask(FallbackLLM([busy(300), busy(60)], sleep=clock.sleep, clock=clock))
    assert clock.sleeps == []


def test_prompts_fit_the_smallest_model():
    small, large = FakeLLM(), FakeLLM()
    small.context_chars = 10_000

    assert FallbackLLM([large, small]).context_chars == 10_000


def test_requests_sent_together_go_to_different_models():
    both_running = Barrier(2, timeout=5)  # passes only once two models work at the same time

    class Slow(FakeLLM):
        def complete(self, *args, **kwargs):
            both_running.wait()
            return super().complete(*args, **kwargs)

    models = [Slow("First"), Slow("Second")]
    llm = FallbackLLM(models)

    assert llm.max_parallel == 2
    with ThreadPoolExecutor() as pool:
        answers = list(pool.map(lambda _: ask(llm), range(2)))

    assert sorted(answers) == ["First", "Second"]
    assert [len(model.calls) for model in models] == [1, 1]
