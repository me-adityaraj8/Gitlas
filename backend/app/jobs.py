"""Keeping background jobs (indexing, wikis, time travel) honest on a host that limits their time.

On your computer one server stays on, so a job can take as long as it needs. On
Vercel several copies of the server come and go, and each may work for at most
JOB_SECONDS. So a job stops waiting for busy models before that, and a job that
was cut off anyway is noticed by its age.
"""

import math
import time

from sqlalchemy.orm import Session

from app.config import settings
from app.indexing import recover_interrupted_jobs
from app.timeline import recover_interrupted_timelines
from app.wiki import recover_interrupted_wikis

SPARE_SECONDS = 60  # left for the model call that is already running, and for saving


# Batata hai ki background job ko kab tak apna kaam samet lena chahiye. Host time poora hote hi job
# ko beech mein kaat deta hai, isliye hum usse thoda pehle ruk jaate hain.
def job_deadline() -> float:
    """When a job that starts now must stop starting new work (a time.monotonic() value)."""
    if not settings.job_seconds:
        return math.inf
    return time.monotonic() + settings.job_seconds - SPARE_SECONDS


# Jo jobs host ne beech mein kaat di, unhe "failed" mark karta hai, warna woh hamesha "chal raha
# hai" dikhte aur user naya repo add nahi kar paata. Apne computer pe kuch nahi karta: wahan yeh
# kaam server start hote waqt hota hai.
def fail_cut_off_jobs(db: Session) -> None:
    """Mark jobs that ran out of time as failed. Does nothing when there is no time limit."""
    if settings.job_seconds:
        recover_interrupted_jobs(db, idle_seconds=settings.job_seconds)
        recover_interrupted_wikis(db, idle_seconds=settings.job_seconds)
        recover_interrupted_timelines(db, idle_seconds=settings.job_seconds)
