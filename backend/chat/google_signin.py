"""Google sign-in for residents.

Google only proves that the person controls an email address. The account, its profile and the MyKad review stay in
the resident pool, and every sign-in ends in mykad.begin(), exactly as a password sign-in does. A resident who
registered with a password reaches the same account. Officers never use this path.

The flow is the OpenID Connect authorization-code flow with PKCE:
  POST /api/auth/google/start     same-origin JSON. Returns Google's address and sets a ten-minute browser cookie.
  GET  /api/auth/google/callback  Google redirects the browser here. Answers with a redirect, never with JSON.
"""
import base64
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request
from http.cookies import SimpleCookie

import accounts
import mykad
from accounts import Denied

START = "auth/google/start"
CALLBACK = "auth/google/callback"
COOKIE = "__Host-suaraplan-google"
LIFETIME = 600
AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN = "https://oauth2.googleapis.com/token"
ISSUERS = ("https://accounts.google.com", "accounts.google.com")
UNAVAILABLE = "Google sign-in is unavailable. Use your email and password."
# Where each outcome sends the browser. The page shows fixed wording for the code, so no text from Google or from
# the address bar is ever displayed.
PAGES = {"ok": "/ask", "new": "/join?google=new"}
_TOKEN_RE = re.compile(r"[A-Za-z0-9_-]{43}")
_EMAIL_RE = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")


def settings():
    """(client ID, client secret, redirect address), or None when Google sign-in is switched off."""
    client_id, secret = os.environ.get("GOOGLE_CLIENT_ID", ""), os.environ.get("GOOGLE_CLIENT_SECRET", "")
    if not client_id or not secret:
        return None
    return client_id, secret, os.environ["ALLOWED_ORIGIN"] + "/api/" + CALLBACK


def _cookie(value, age):
    # Lax, where the session cookie is Strict: Google returns the resident by a cross-site redirect, and a Strict
    # cookie would not come back with it.
    return f"{COOKIE}={value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age={age}"


def _browser(headers):
    jar = SimpleCookie()
    jar.load(headers.get("cookie", ""))
    item = jar.get(COOKIE)
    return item.value if item and _TOKEN_RE.fullmatch(item.value) else None


def _derive(purpose, browser):
    """The nonce and the PKCE verifier come from the browser's cookie, so neither is stored anywhere."""
    return accounts.digest(purpose + ":" + browser)


def start(data, ip, headers):
    config = settings()
    if not config:
        raise Denied(503, UNAVAILABLE)
    if not isinstance(data, dict) or any(not isinstance(value, str) for value in data.values()):
        raise Denied(400, "Check your account details.")
    mode = data.get("mode")
    if mode not in ("signin", "join"):
        raise Denied(400, "Check your account details.")
    accounts.limit("auth", ip, 200, 900)
    state, browser = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    record = {"id": "google:" + accounts.digest(state), "browser": accounts.digest(browser),
              "expires": int(time.time()) + LIFETIME}
    if mode == "join":
        # The details typed on the join form wait here until Google confirms the email. They expire with the record.
        record["registration"] = accounts.registration(data)
    accounts.table().put_item(Item=record)
    client_id, _, redirect_uri = config
    challenge = base64.urlsafe_b64encode(hashlib.sha256(_derive("verifier", browser).encode()).digest())
    query = urllib.parse.urlencode({
        "client_id": client_id, "redirect_uri": redirect_uri, "response_type": "code", "scope": "openid email",
        "state": state, "nonce": _derive("nonce", browser), "code_challenge": challenge.rstrip(b"=").decode(),
        "code_challenge_method": "S256", "prompt": "select_account",
    })
    return {"url": AUTHORIZE + "?" + query}, _cookie(browser, LIFETIME)


def exchange(code, verifier, config):
    """Swap the one-time code for Google's ID token and return its claims, or None when Google refuses the code."""
    client_id, secret, redirect_uri = config
    body = urllib.parse.urlencode({
        "grant_type": "authorization_code", "code": code, "code_verifier": verifier,
        "client_id": client_id, "client_secret": secret, "redirect_uri": redirect_uri,
    }).encode()
    request = urllib.request.Request(TOKEN, data=body, headers={"Content-Type": "application/x-www-form-urlencoded"})
    try:
        with urllib.request.urlopen(request, timeout=6) as response:  # noqa: S310 - fixed https address
            tokens = json.loads(response.read(65536))
    except urllib.error.HTTPError as exc:
        if 400 <= exc.code < 500:
            return None  # a used, expired or foreign code. Google's reply is never logged.
        raise
    payload = tokens["id_token"].split(".")[1]
    return json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))


def verified_email(claims, client_id, nonce):
    """The email Google vouches for, or None when this Google account cannot stand in for an email check.

    The token came straight from Google's token endpoint over TLS, which OpenID Connect accepts in place of checking
    its signature (Core 3.1.3.7). Every claim is still checked. A token that fails them raises Denied."""
    if (not isinstance(claims, dict) or claims.get("iss") not in ISSUERS or claims.get("aud") != client_id
            or not isinstance(claims.get("exp"), (int, float)) or claims["exp"] <= time.time()
            or not isinstance(claims.get("nonce"), str) or not hmac.compare_digest(claims["nonce"], nonce)):
        raise Denied(400, "Invalid sign-in.")
    email = claims.get("email")
    if claims.get("email_verified") is not True or not isinstance(email, str):
        return None
    email = email.strip().lower()
    if len(email) > 254 or not _EMAIL_RE.fullmatch(email):
        return None
    # Google is the authority for an address only when it hosts the mailbox: Gmail, or a Workspace domain ("hd").
    # A Google account opened with another provider's address was checked once, when it was opened, so it must not
    # open an account that someone else may hold with that address now.
    if not (email.endswith(("@gmail.com", "@googlemail.com")) or claims.get("hd")):
        return None
    return email


def _find(pool, email):
    try:
        found = accounts.directory().admin_get_user(UserPoolId=pool, Username=email)
    except Exception as exc:
        if accounts.error_code(exc) == "UserNotFoundException":
            return None
        raise
    return {"status": found.get("UserStatus"), "enabled": found.get("Enabled", True),
            "attributes": {item["Name"]: item["Value"] for item in found.get("UserAttributes", [])}}


def _register(pool, email, registration, unconfirmed):
    """Create the resident, or finish a registration that never confirmed its email. Google has confirmed it now.

    The password is random and discarded, as in password sign-up: only the mailbox owner can set a usable one,
    through Forgot password. No email is sent, so this uses none of the daily email allowance."""
    directory = accounts.directory()
    verified = {"Name": "email_verified", "Value": "true"}
    if unconfirmed:
        # Someone started this registration without proving the address. Their details are replaced by the ones
        # the verified owner just typed, before the account becomes usable.
        directory.admin_update_user_attributes(UserPoolId=pool, Username=email, UserAttributes=[verified, *registration])
        directory.admin_confirm_sign_up(UserPoolId=pool, Username=email)
    else:
        directory.admin_create_user(UserPoolId=pool, Username=email, MessageAction="SUPPRESS",
                                    UserAttributes=[{"Name": "email", "Value": email}, verified, *registration])
    directory.admin_set_user_password(UserPoolId=pool, Username=email, Password=secrets.token_urlsafe(32), Permanent=True)


def enter(email, registration, headers):
    """Open the resident's session, or the limited MyKad session, for a Google-verified email."""
    pool = os.environ["RESIDENT_POOL"]
    user = _find(pool, email)
    if user is None or user["status"] == "UNCONFIRMED":
        if not registration:
            return "new", None
        _register(pool, email, registration, unconfirmed=user is not None)
        user = _find(pool, email)
    attributes = (user or {}).get("attributes", {})
    if (not user or not user["enabled"] or user["status"] != "CONFIRMED" or attributes.get("email_verified") != "true"
            or attributes.get("email", "").lower() != email):
        return "failed", None
    profile = {"role": "resident", "firstName": attributes["given_name"], "section": attributes["custom:section"]}
    # The same gate as a password sign-in: only an approved and activated MyKad review gives resident access.
    payload, cookie = mykad.begin(attributes, email, profile, headers)
    step = payload.get("next")
    return ("retry" if step == "upload" and payload.get("retry") else step or "ok"), cookie


def finish(query, headers, ip):
    config = settings()
    if not config:
        return "unavailable", None
    accounts.limit("auth", ip, 200, 900)
    state, browser = query.get("state"), _browser(headers)
    if not isinstance(state, str) or not _TOKEN_RE.fullmatch(state) or not browser:
        return "expired", None
    key = "google:" + accounts.digest(state)
    record = accounts.table().get_item(Key={"id": key}, ConsistentRead=True).get("Item", {})
    # The state only counts in the browser that started it. That stops a link built by someone else from signing
    # this browser in to their account.
    if record.get("expires", 0) <= time.time() or not hmac.compare_digest(record.get("browser", ""), accounts.digest(browser)):
        return "expired", None
    # Consume state atomically so simultaneous callbacks cannot both exchange an authorization code.
    try:
        accounts.table().delete_item(
            Key={"id": key},
            ConditionExpression="attribute_exists(#id) AND #browser = :browser AND #expires > :now",
            ExpressionAttributeNames={"#id": "id", "#browser": "browser", "#expires": "expires"},
            ExpressionAttributeValues={":browser": accounts.digest(browser), ":now": int(time.time())},
        )
    except Exception as exc:
        if accounts.error_code(exc) == "ConditionalCheckFailedException":
            return "expired", None
        raise
    code = query.get("code")
    if query.get("error") or not isinstance(code, str) or not 1 <= len(code) <= 2048:
        return "cancelled", None
    claims = exchange(code, _derive("verifier", browser), config)
    if claims is None:
        return "expired", None
    email = verified_email(claims, config[0], _derive("nonce", browser))
    if not email:
        return "unverified", None
    return enter(email, record.get("registration"), headers)


def callback(query, headers, ip):
    """Always a redirect to a page of the site. The outcome travels as a short code, never as text."""
    try:
        outcome, session = finish(query, headers, ip)
    except Denied as exc:
        outcome, session = ("busy" if exc.status == 429 else "failed"), None
    except Exception as exc:  # noqa: BLE001 - never log the code, the token, the email or Google's reply
        logging.error("Google sign-in error: %s", accounts.error_code(exc) or type(exc).__name__)
        outcome, session = "failed", None
    page = PAGES.get(outcome, "/sign-in?google=" + outcome)
    return {
        "statusCode": 302,
        "headers": {"Location": os.environ["ALLOWED_ORIGIN"] + page, "Cache-Control": "no-store"},
        "multiValueHeaders": {"Set-Cookie": [_cookie("", 0)] + ([session] if session else [])},
        "body": "",
    }
