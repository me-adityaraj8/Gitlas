"""The plans and what each one allows. Change a limit here and the whole API follows.

The pricing page shows the same numbers from frontend/src/lib/plans.ts, so change both.
"""

from dataclasses import dataclass

from app.models import User

# What each piece of AI work costs on a plan that is counted in credits.
QUESTION_CREDITS = 1
WIKI_CREDITS = 10


@dataclass(frozen=True)
class Plan:
    name: str
    # A plan counts AI work either per question and wiki, or in credits. None: not counted so.
    questions_per_day: int | None
    wikis_per_month: int | None
    credits_per_month: int | None
    repositories: int
    files_per_repository: int  # a larger repository is indexed in part
    bytes_per_repository: int
    bytes_stored: int  # code of all the user's repositories together


PLANS = {
    "free": Plan(
        name="free",
        questions_per_day=10,
        wikis_per_month=5,
        credits_per_month=None,
        repositories=5,
        files_per_repository=5_000,
        bytes_per_repository=30_000_000,
        bytes_stored=100_000_000,
    ),
    # Not on sale yet: nothing in the app can put an account on this plan.
    "pro": Plan(
        name="pro",
        questions_per_day=None,
        wikis_per_month=None,
        credits_per_month=1_000,
        repositories=25,
        files_per_repository=15_000,
        bytes_per_repository=100_000_000,
        bytes_stored=500_000_000,
    ),
}


# User ke plan ki saari limits deta hai. Har route limit yahin se poochta hai, isliye number badalna
# ho toh sirf PLANS mein badlo.
def plan_of(user: User) -> Plan:
    return PLANS[user.plan]
