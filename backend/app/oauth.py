"""Signing in with GitHub or Google (OAuth 2.0, authorization code flow with PKCE).

1. `start()` makes the provider's address to send the browser to, plus two random
   values the browser keeps: `state` and `verifier`.
2. The user approves there, and the provider sends the browser back to our
   /sign-in/<provider> page with a one-time `code` and the same `state`.
3. The browser checks `state`, and `identify()` swaps the code for the user's id
   at the provider and their verified email.

`state` stops another site from finishing a sign-in in your browser. PKCE stops
anyone who sees the code from using it: the provider got only a hash of `verifier`,
and wants the original with the code. The client secret never leaves this server,
and the provider's access token is used once and then forgotten.

`OAuthClient` holds what the providers share; each subclass adds its addresses and
how to read who the user is.
"""

import base64
import hashlib
import logging
import secrets
from dataclasses import dataclass
from urllib.parse import urlencode

import httpx

logger = logging.getLogger("gitlas.oauth")


class OAuthError(Exception):
    """Sign-in with a provider didn't work. The message is safe to show to the user."""

    # Message ke saath HTTP status rakhta hai: 400 matlab user dobara try kare, 502 matlab
    # provider ki taraf se dikkat hai.
    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


@dataclass(frozen=True)
class SignInStart:
    url: str
    state: str
    verifier: str


@dataclass(frozen=True)
class Identity:
    id: int | str  # the account's id at the provider: a number at GitHub, text at Google
    email: str  # verified by the provider


class OAuthClient:
    label: str
    authorize_url: str
    token_url: str
    scope: str

    # OAuth app ki id, secret aur wapas aane ka page yaad rakhta hai. `transport` tests ke liye
    # hai, taaki asli GitHub ya Google ko call na jaaye.
    def __init__(
        self,
        client_id: str,
        client_secret: str,
        redirect_uri: str,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._client_id = client_id
        self._client_secret = client_secret
        self._redirect_uri = redirect_uri
        self._transport = transport

    # Pehla kadam: provider ka link aur do random values banata hai. Provider ko verifier ka sirf
    # hash jaata hai, asli verifier browser ke paas rehta hai (yahi PKCE hai).
    def start(self) -> SignInStart:
        state = secrets.token_urlsafe(32)
        verifier = secrets.token_urlsafe(48)
        digest = hashlib.sha256(verifier.encode()).digest()
        query = urlencode(
            {
                "response_type": "code",
                "client_id": self._client_id,
                "redirect_uri": self._redirect_uri,
                "scope": self.scope,
                "state": state,
                "code_challenge": base64.urlsafe_b64encode(digest).decode().rstrip("="),
                "code_challenge_method": "S256",
            }
        )
        return SignInStart(url=f"{self.authorize_url}?{query}", state=state, verifier=verifier)

    # Aakhri kadam: code ko access token se badalta hai aur us token se user ki id aur email padhta
    # hai. Token kahin save nahi hota. Network ya provider fail ho toh asli wajah log mein jaati
    # hai, user ko saaf message milta hai.
    def identify(self, code: str, verifier: str) -> Identity:
        try:
            with httpx.Client(timeout=15.0, transport=self._transport) as http:
                http.headers["Authorization"] = f"Bearer {self._exchange(http, code, verifier)}"
                return self._read_identity(http)
        except (httpx.HTTPError, ValueError) as exc:
            logger.warning("Sign-in with %s failed: %s", self.label, exc)
            raise OAuthError(f"{self.label} didn't respond as expected. Try again.", 502) from exc

    # One-time code + secret + verifier dekar access token leta hai. Purane code pe Google 400
    # bhejta hai aur GitHub 200 ke saath "error", isliye dono dekhne padte hain.
    def _exchange(self, http: httpx.Client, code: str, verifier: str) -> str:
        response = http.post(
            self.token_url,
            headers={"Accept": "application/json"},
            data={
                "grant_type": "authorization_code",
                "client_id": self._client_id,
                "client_secret": self._client_secret,
                "code": code,
                "redirect_uri": self._redirect_uri,
                "code_verifier": verifier,
            },
        )
        if response.status_code != 400:
            response.raise_for_status()
        body = response.json()
        if "access_token" not in body:
            logger.warning("%s refused a sign-in code: %s", self.label, body.get("error"))
            raise OAuthError(f"That {self.label} sign-in has expired. Try again.")
        return body["access_token"]

    # Access token se user ki id aur verified email padhna. Har provider ka jawab alag hota hai,
    # isliye har subclass ise khud likhti hai.
    def _read_identity(self, http: httpx.Client) -> Identity:
        raise NotImplementedError

    # Provider ki id aur email se Identity banata hai. Verified email na ho toh rok deta hai, kyunki
    # sirf verified email hi saabit karta hai ki woh isi insaan ka hai.
    def _identity(self, id: int | str, email: str | None) -> Identity:
        if email is None:
            raise OAuthError(
                f"Your {self.label} account has no verified email. Verify it there, then try again."
            )
        return Identity(id=id, email=email.strip().lower())


class GitHubOAuth(OAuthClient):
    label = "GitHub"
    authorize_url = "https://github.com/login/oauth/authorize"
    token_url = "https://github.com/login/oauth/access_token"
    scope = "user:email"  # read email addresses, nothing else

    # GitHub pe id aur emails alag requests se milte hain. Profile wala email khaali ho sakta hai,
    # isliye emails ki list se primary aur verified wala chunte hain.
    def _read_identity(self, http: httpx.Client) -> Identity:
        user = http.get("https://api.github.com/user").raise_for_status().json()
        emails = http.get("https://api.github.com/user/emails").raise_for_status().json()
        email = next((e["email"] for e in emails if e["primary"] and e["verified"]), None)
        return self._identity(user["id"], email)


class GoogleOAuth(OAuthClient):
    label = "Google"
    authorize_url = "https://accounts.google.com/o/oauth2/v2/auth"
    token_url = "https://oauth2.googleapis.com/token"
    scope = "openid email"  # the account id and email address, nothing else

    # Google ek hi request mein id (`sub`) aur email de deta hai.
    def _read_identity(self, http: httpx.Client) -> Identity:
        url = "https://openidconnect.googleapis.com/v1/userinfo"
        user = http.get(url).raise_for_status().json()
        return self._identity(
            user["sub"], user.get("email") if user.get("email_verified") else None
        )
