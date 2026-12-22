"""Accounts: sign up, sign in (by password or with GitHub), sign out, and "who am I"."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.deps import BearerToken, CurrentUser, DbSession
from app.github_oauth import GitHubOAuth, GitHubSignInError
from app.models import User
from app.providers import get_github_oauth
from app.rate_limit import RateLimiter, client_ip
from app.schemas import AuthOut, GitHubSignInIn, GitHubStartOut, LoginIn, RegisterIn, UserOut
from app.security import create_session, delete_session, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])

# Slows down password guessing: 10 attempts per IP address every 5 minutes.
_attempts = RateLimiter(limit=10, window_seconds=300)


# Ek IP se 5 minute mein 10 se zyada sign in/sign up koshishein rok deta hai. Isse koi password
# guess karte rehne ka attack nahi chala sakta.
def _check_attempts(request: Request) -> None:
    if not _attempts.allow(client_ip(request)):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Too many attempts. Wait a few minutes and try again.",
        )


# POST /api/auth/register: naya account banata hai (password hash karke) aur turant session token
# deta hai. Email pehle se ho toh DB ka unique constraint pakadta hai aur 409 bhejta hai.
@router.post("/register", response_model=AuthOut, status_code=status.HTTP_201_CREATED)
def register(body: RegisterIn, request: Request, db: DbSession) -> AuthOut:
    _check_attempts(request)
    user = User(email=body.email, password_hash=hash_password(body.password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:  # the email is already taken (unique constraint)
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT, "An account with this email already exists. Sign in instead."
        ) from None
    token = create_session(db, user)
    return AuthOut(token=token, user=UserOut.model_validate(user))


# POST /api/auth/login: email aur password check karke naya session token deta hai. Galat email ho
# ya galat password, message ek hi rehta hai, taaki koi pata na laga sake ki email registered hai.
@router.post("/login", response_model=AuthOut)
def login(body: LoginIn, request: Request, db: DbSession) -> AuthOut:
    _check_attempts(request)
    user = db.scalar(select(User).where(User.email == body.email))
    if not verify_password(user.password_hash if user else None, body.password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email or password is incorrect.")
    assert user is not None
    token = create_session(db, user)
    return AuthOut(token=token, user=UserOut.model_validate(user))


# GitHub sign-in ka client deta hai; server pe OAuth app set na ho toh 503. Dono GitHub routes isi
# dependency se guzarte hain.
def _require_github(
    oauth: Annotated[GitHubOAuth | None, Depends(get_github_oauth)],
) -> GitHubOAuth:
    if oauth is None:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "Sign-in with GitHub isn't set up on this server."
        )
    return oauth


GitHubSignIn = Annotated[GitHubOAuth, Depends(_require_github)]


# GET /api/auth/github: GitHub ka link aur do random values deta hai. Browser values ko sambhal ke
# rakhta hai aur phir us link pe chala jaata hai.
@router.get("/github", response_model=GitHubStartOut)
def start_github(oauth: GitHubSignIn) -> GitHubStartOut:
    start = oauth.start()
    return GitHubStartOut(url=start.url, state=start.state, verifier=start.verifier)


# POST /api/auth/github: GitHub se laaye code ko account mein badalta hai aur wahi session token
# deta hai jo email sign in deta hai. User ko email se nahi, GitHub id se pehchaante hain, kyunki
# GitHub pe email badal sakta hai par id nahi.
@router.post("/github", response_model=AuthOut)
def finish_github(
    body: GitHubSignInIn, request: Request, db: DbSession, oauth: GitHubSignIn
) -> AuthOut:
    _check_attempts(request)
    try:
        identity = oauth.identify(body.code, body.verifier)
    except GitHubSignInError as exc:
        raise HTTPException(exc.status_code, str(exc)) from exc

    user = db.scalar(select(User).where(User.github_id == identity.id))
    if user is None:
        user = User(email=identity.email, github_id=identity.id)
        db.add(user)
        try:
            db.commit()
        except IntegrityError:
            # A password account has this email. We never checked who owns that address, so joining
            # the two could hand this person's work to whoever signed up with it first.
            db.rollback()
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "An account with your GitHub email already exists. Sign in with its password.",
            ) from None
    token = create_session(db, user)
    return AuthOut(token=token, user=UserOut.model_validate(user))


# POST /api/auth/logout: is request ka token wala session DB se mita deta hai, taaki woh token phir
# kaam na kare.
@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(user: CurrentUser, credentials: BearerToken, db: DbSession) -> None:
    assert credentials is not None  # CurrentUser already rejected requests without a token
    delete_session(db, credentials.credentials)


# GET /api/auth/me: token wala user lautata hai. Frontend page load pe isi se check karta hai ki
# user abhi bhi signed in hai.
@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> User:
    return user
