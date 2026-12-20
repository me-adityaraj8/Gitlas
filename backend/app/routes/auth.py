"""Accounts: sign up, sign in, sign out, and "who am I"."""

from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.deps import BearerToken, CurrentUser, DbSession
from app.models import User
from app.rate_limit import RateLimiter, client_ip
from app.schemas import AuthOut, LoginIn, RegisterIn, UserOut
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
