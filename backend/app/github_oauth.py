"""Signing in with GitHub (OAuth 2.0, authorization code flow with PKCE).

1. `start()` makes the GitHub address to send the browser to, plus two random
   values the browser keeps: `state` and `verifier`.
2. The user approves on GitHub, which sends the browser back to our
   /sign-in/github page with a one-time `code` and the same `state`.
3. The browser checks `state`, and `identify()` swaps the code for the user's
   GitHub id and verified email.

`state` stops another site from finishing a sign-in in your browser. PKCE stops
anyone who sees the code from using it: GitHub got only a hash of `verifier`, and
wants the original with the code. The client secret never leaves this server, and
GitHub's access token is used once and then forgotten.
"""

import base64
import hashlib
import secrets
from dataclasses import dataclass
from urllib.parse import urlencode

import httpx

AUTHORIZE_URL = "https://github.com/login/oauth/authorize"
TOKEN_URL = "https://github.com/login/oauth/access_token"
API_URL = "https://api.github.com"


class GitHubSignInError(Exception):
    """Sign-in with GitHub didn't work. The message is safe to show to the user."""

    # Message ke saath HTTP status rakhta hai: 400 matlab user dobara try kare, 502 matlab GitHub
    # ki taraf se dikkat hai.
    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


@dataclass(frozen=True)
class SignInStart:
    url: str
    state: str
    verifier: str


@dataclass(frozen=True)
class GitHubIdentity:
    id: int
    email: str


class GitHubOAuth:
    # OAuth app ki id, secret aur wapas aane ka page yaad rakhta hai. http_client tests ke liye hai,
    # taaki asli GitHub ko call na jaaye.
    def __init__(
        self,
        client_id: str,
        client_secret: str,
        redirect_uri: str,
        http_client: httpx.Client | None = None,
    ) -> None:
        self._client_id = client_id
        self._client_secret = client_secret
        self._redirect_uri = redirect_uri
        self._client = http_client or httpx.Client(timeout=15.0)

    # Pehla kadam: GitHub ka link aur do random values banata hai. GitHub ko verifier ka sirf hash
    # jaata hai, asli verifier browser ke paas rehta hai (yahi PKCE hai).
    def start(self) -> SignInStart:
        state = secrets.token_urlsafe(32)
        verifier = secrets.token_urlsafe(48)
        digest = hashlib.sha256(verifier.encode()).digest()
        query = urlencode(
            {
                "client_id": self._client_id,
                "redirect_uri": self._redirect_uri,
                "scope": "user:email",  # read email addresses, nothing else
                "state": state,
                "code_challenge": base64.urlsafe_b64encode(digest).decode().rstrip("="),
                "code_challenge_method": "S256",
            }
        )
        return SignInStart(url=f"{AUTHORIZE_URL}?{query}", state=state, verifier=verifier)

    # Aakhri kadam: code ko access token se badalta hai, us token se user ki id aur email padhta
    # hai, aur token ko kahin save nahi karta.
    def identify(self, code: str, verifier: str) -> GitHubIdentity:
        token = self._exchange(code, verifier)
        headers = {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"}
        user = self._request("GET", f"{API_URL}/user", headers=headers)
        emails = self._request("GET", f"{API_URL}/user/emails", headers=headers)
        # Only a verified address proves the person owns it.
        email = next((e["email"] for e in emails if e["primary"] and e["verified"]), None)
        if email is None:
            raise GitHubSignInError(
                "Your GitHub account has no verified primary email. Verify it on GitHub, "
                "then try again."
            )
        return GitHubIdentity(id=user["id"], email=email.strip().lower())

    # One-time code + secret + verifier dekar access token leta hai. GitHub galat code pe bhi 200
    # bhejta hai, bas body mein "error" hota hai, isliye token hai ya nahi yeh dekhna padta hai.
    def _exchange(self, code: str, verifier: str) -> str:
        body = self._request(
            "POST",
            TOKEN_URL,
            headers={"Accept": "application/json"},
            data={
                "client_id": self._client_id,
                "client_secret": self._client_secret,
                "code": code,
                "redirect_uri": self._redirect_uri,
                "code_verifier": verifier,
            },
        )
        if "access_token" not in body:
            raise GitHubSignInError("That GitHub sign-in has expired. Try again.")
        return body["access_token"]

    # GitHub ko ek request bhejta hai aur JSON lautata hai. Network ya GitHub fail ho toh saaf
    # message wala error deta hai, asli wajah user ko nahi dikhata.
    def _request(self, method: str, url: str, **options):
        try:
            response = self._client.request(method, url, **options)
            response.raise_for_status()
            return response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise GitHubSignInError("GitHub didn't respond as expected. Try again.", 502) from exc
