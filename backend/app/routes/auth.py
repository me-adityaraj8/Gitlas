"""Accounts: sign up, sign in (by password, GitHub or Google), sign out, and "who am I"."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.deps import BearerToken, CurrentUser, DbSession
from app.models import User
from app.oauth import Identity, OAuthClient, OAuthError
from app.providers import get_oauth_clients
from app.rate_limit import RateLimiter, client_ip
from app.schemas import AuthOut, LoginIn, OAuthSignInIn, OAuthStartOut, RegisterIn, UserOut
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


# URL mein likhe provider ("github" ya "google") ka client deta hai; server pe set na ho toh 404.
# Dono OAuth routes isi dependency se guzarte hain.
def _oauth_client(
    provider: Literal["github", "google"],
    clients: Annotated[dict[str, OAuthClient], Depends(get_oauth_clients)],
) -> OAuthClient:
    if provider not in clients:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, f"Sign-in with {provider} isn't set up on this server."
        )
    return clients[provider]


ProviderClient = Annotated[OAuthClient, Depends(_oauth_client)]


# GET /api/auth/oauth/github (ya google): provider ka link aur do random values deta hai. Browser
# values ko sambhal ke rakhta hai aur phir us link pe chala jaata hai.
@router.get("/oauth/{provider}", response_model=OAuthStartOut)
def start_oauth(client: ProviderClient) -> OAuthStartOut:
    start = client.start()
    return OAuthStartOut(url=start.url, state=start.state, verifier=start.verifier)


# POST /api/auth/oauth/github (ya google): wahan se laaye code ko account mein badalta hai aur wahi
# session token deta hai jo email sign in deta hai.
@router.post("/oauth/{provider}", response_model=AuthOut)
def finish_oauth(
    provider: Literal["github", "google"],
    body: OAuthSignInIn,
    request: Request,
    db: DbSession,
    client: ProviderClient,
) -> AuthOut:
    _check_attempts(request)
    try:
        identity = client.identify(body.code, body.verifier)
    except OAuthError as exc:
        raise HTTPException(exc.status_code, str(exc)) from exc
    user = _user_for_identity(db, provider, identity)
    token = create_session(db, user)
    return AuthOut(token=token, user=UserOut.model_validate(user))


# GitHub ya Google wale insaan ka Gitlas account dhoondhta hai, ya naya banata hai. Pehle provider
# ki id se dekhta hai (email badal sakta hai, id nahi). Phir same email wala account jodta hai, par
# sirf tab jab usmein password na ho: aise account ka email doosre provider ne verify kiya hota hai.
def _user_for_identity(db: Session, provider: str, identity: Identity) -> User:
    id_column = f"{provider}_id"  # User.github_id or User.google_id
    user = db.scalar(select(User).where(getattr(User, id_column) == identity.id))
    if user:
        return user

    user = db.scalar(select(User).where(User.email == identity.email))
    # We never check who owns a password account's email, so joining one could hand this person's
    # work to whoever signed up with their address first.
    can_join = user and user.password_hash is None and getattr(user, id_column) is None
    if user is None:
        user = User(email=identity.email)
        db.add(user)
    elif not can_join:
        raise _email_taken()
    setattr(user, id_column, identity.id)
    try:
        db.commit()
    except IntegrityError:  # the same person or email got there a moment earlier
        db.rollback()
        raise _email_taken() from None
    return user


# Jab email kisi aur account ka ho tab wala 409 error. Do jagah chahiye, isliye alag function.
def _email_taken() -> HTTPException:
    return HTTPException(
        status.HTTP_409_CONFLICT,
        "An account with this email already exists. Sign in the way you did before.",
    )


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
