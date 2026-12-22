"""Several models behind one: when a model can't answer, the next one does.

Free tiers have small limits, but every model has its own. FallbackLLM tries its
models in order and returns the first answer. A model that fails rests for a while
(as long as its provider asks), so later questions skip it instead of waiting for
it to fail again. Requests that arrive together go to different models, so the pages
of a wiki are written side by side. If every model is resting, it waits once for the first to come
back, when that is only a few seconds away.
"""

import logging
import time
from collections.abc import Callable

from app.llm import LLM, LLMError, LLMResult

logger = logging.getLogger("gitlas.llm")

MAX_WAIT_SECONDS = 10.0  # a person is waiting for the answer
MAX_PARALLEL = 4  # leaves models free for questions while a wiki is written
ALL_BUSY = "All the AI models are busy right now. Try again in a minute."


class FallbackLLM:
    # Models ki list leta hai, sabse accha pehle. Context sabse chhote model jitna rakhta hai, taaki
    # ek hi prompt kisi bhi model ko bheja ja sake. `sleep` aur `clock` tests ke liye hain.
    def __init__(
        self,
        models: list[LLM],
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.models = models
        self.context_chars = min(model.context_chars for model in models)
        self.max_parallel = min(len(models), MAX_PARALLEL)
        self._running = [0] * len(models)  # requests each model is working on now
        self._ready_at = [0.0] * len(models)  # when each model may be tried again
        self._sleep = sleep
        self._clock = clock

    # Models ko baari baari try karta hai aur pehla jawab lautata hai. Sab busy hon toh ek baar
    # thoda rukta hai, phir bhi na chale toh LLMError deta hai.
    def complete(self, system: str, messages: list[dict], max_tokens: int = 16_000) -> LLMResult:
        result = self._first_answer(system, messages, max_tokens)
        wait = self._seconds_until_ready()
        if result is None and 0 < wait <= MAX_WAIT_SECONDS:
            self._sleep(wait)
            result = self._first_answer(system, messages, max_tokens)
        if result is None:
            raise LLMError(ALL_BUSY, retry_after=self._seconds_until_ready())
        return result

    # Ek round: jo model aaram nahi kar raha use poochta hai, khaali baithe model pehle. Fail hone
    # wale ko utni der ke liye chhutti deta hai jitni uski error ne batayi.
    def _first_answer(self, system: str, messages: list[dict], max_tokens: int) -> LLMResult | None:
        # Sorting keeps the preferred order among models that are equally busy.
        for index in sorted(range(len(self.models)), key=lambda i: self._running[i]):
            if self._ready_at[index] > self._clock():
                continue
            self._running[index] += 1
            try:
                return self.models[index].complete(system, messages, max_tokens)
            except LLMError as exc:
                self._ready_at[index] = self._clock() + exc.retry_after
                logger.warning("Trying the next model (%.0f s rest): %s", exc.retry_after, exc)
            finally:
                self._running[index] -= 1
        return None

    # Sabse pehle free hone wala model kitne second mein ready hoga. Wiki isi se jaanti hai ki
    # kitna rukna hai.
    def _seconds_until_ready(self) -> float:
        return max(0.0, min(self._ready_at) - self._clock())
