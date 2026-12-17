"""Cognito owns passwords and verified attributes. The browser gets only a random session ID."""
import base64
import hashlib
import hmac
import os
import re
import secrets
import time
from functools import lru_cache
from http.cookies import SimpleCookie

COOKIE = "__Host-suaraplan"
SESSION_SECONDS = {"applicant": 900, "resident": 30 * 86400, "officer": 12 * 3600}
SECTIONS = ("Seksyen 19", "Seksyen 51", "Seksyen 51A", "Other")
GENERIC_LOGIN = "Check your email and password, or finish verifying your email."
# Council accounts are created ready to use. There is nothing to verify, so only the password can be wrong.
OFFICER_LOGIN = "Wrong email or password. Check for a missing or mistyped character."
LOCKED = "Too many wrong passwords for this account. Wait 15 minutes and try again."
INVALID_CODE = "The code is invalid or expired. Request a new code and try again."


class Denied(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


@lru_cache
def directory():
    import boto3
    return boto3.client("cognito-idp")


@lru_cache
def table():
    import boto3
    return boto3.resource("dynamodb").Table(os.environ["SESSION_TABLE"])


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def error_code(exc):
    return getattr(exc, "response", {}).get("Error", {}).get("Code", "")


def limit(scope, key, count, seconds, offset=0):
    """Atomic fixed windows. Store a digest in place of an IP or an email address."""
    now = int(time.time())
    window = (now - offset) // seconds
    try:
        table().update_item(
            Key={"id": f"limit:{scope}:{window}:{digest(key)}"},
            UpdateExpression="SET expires = :ttl ADD attempts :one",
            ConditionExpression="attribute_not_exists(attempts) OR attempts < :cap",
            ExpressionAttributeValues={":one": 1, ":cap": count, ":ttl": (window + 1) * seconds + offset},
        )
    except Exception as exc:
        if error_code(exc) == "ConditionalCheckFailedException":
            raise Denied(429, "Too many attempts. Wait a while before trying again.") from None
        raise


def blocked(scope, key, count, seconds):
    """Refuse when a fixed window already holds `count` recorded failures. Reading never adds to the count."""
    window = int(time.time()) // seconds
    item = table().get_item(Key={"id": f"limit:{scope}:{window}:{digest(key)}"}, ConsistentRead=True).get("Item", {})
    if item.get("attempts", 0) >= count:
        raise Denied(429, LOCKED)


def cookie_key(headers, name=COOKIE):
    jar = SimpleCookie()
    jar.load(headers.get("cookie", ""))
    item = jar.get(name)
    if item and re.fullmatch(r"[A-Za-z0-9_-]{43}", item.value):
        prefix = "session:" if name == COOKIE else "device:"
        return prefix + digest(item.value)
    return None


def cookie(value, age, name=COOKIE):
    return f"{name}={value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age={age}"


def logout(headers):
    key = cookie_key(headers)
    if key:
        table().delete_item(Key={"id": key})
    return cookie("", 0)


def account_key(role, email):
    return "current:" + digest(role + ":" + email)


def revoked_key(owner):
    return "revoked:" + owner.removeprefix("current:")


def start_session(headers, profile, email):
    logout(headers)
    token = secrets.token_urlsafe(32)
    role = profile["role"]
    lifetime = SESSION_SECONDS[role]
    now = time.time()
    expires = int(now) + lifetime
    key = "session:" + digest(token)
    owner = account_key("resident" if role == "applicant" else role, email)
    item = {"id": key, "profile": profile, "expires": expires, "owner": owner, "issued": int(now * 1000)}
    if role == "applicant":
        # A limited registration login stays single. A new login revokes the old cookie.
        table().put_item(Item={"id": owner, "current": key, "expires": expires})
    table().put_item(Item=item)
    return profile, cookie(token, lifetime)


def revoke_all(owner):
    """End every login for an account on every device. Used after a password reset."""
    now = time.time()
    table().put_item(Item={"id": revoked_key(owner), "revoked": int(now * 1000),
                           "expires": int(now) + max(SESSION_SECONDS.values())})
    table().delete_item(Key={"id": owner})


def session(headers):
    key = cookie_key(headers)
    if key:
        item = table().get_item(Key={"id": key}, ConsistentRead=True).get("Item", {})
        owner = item.get("owner")
        if owner and item.get("expires", 0) > time.time():
            if item["profile"].get("role") in ("resident", "officer"):
                # Residents and officers stay signed in on each device until sign-out, expiry or a password reset.
                # Several officers can share the council account without signing each other out.
                revoked = table().get_item(Key={"id": revoked_key(owner)}, ConsistentRead=True).get("Item", {})
                if item.get("issued", 0) > revoked.get("revoked", -1):
                    return item["profile"], owner
            else:
                current = table().get_item(Key={"id": owner}, ConsistentRead=True).get("Item", {})
                if current.get("current") == key:
                    return item["profile"], owner
    raise Denied(401, "Please sign in again.")


@lru_cache
def client(role):
    pool = os.environ[role.upper() + "_POOL"]
    client_id = os.environ[role.upper() + "_CLIENT"]
    info = directory().describe_user_pool_client(UserPoolId=pool, ClientId=client_id)
    return pool, client_id, info["UserPoolClient"]["ClientSecret"]


def client_args(role, email):
    pool, client_id, secret = client(role)
    mac = hmac.digest(secret.encode(), (email + client_id).encode(), "sha256")
    return pool, {"ClientId": client_id, "Username": email, "SecretHash": base64.b64encode(mac).decode()}


def login(role, email, password, headers):
    pool, args = client_args(role, email)
    result = directory().admin_initiate_auth(
        UserPoolId=pool, ClientId=args["ClientId"], AuthFlow="ADMIN_USER_PASSWORD_AUTH",
        AuthParameters={"USERNAME": email, "PASSWORD": password, "SECRET_HASH": args["SecretHash"]},
    )
    failed = OFFICER_LOGIN if role == "officer" else GENERIC_LOGIN
    token = result.get("AuthenticationResult", {}).get("AccessToken")
    if not token:
        raise Denied(401, failed)
    attributes = directory().get_user(AccessToken=token)["UserAttributes"]
    user = {attr["Name"]: attr["Value"] for attr in attributes}
    if user["email"].lower() != email:
        raise Denied(401, failed)
    profile = {"role": role}
    if role == "resident":
        if user.get("email_verified") != "true":
            raise Denied(401, GENERIC_LOGIN)
        import mykad
        profile.update(firstName=user["given_name"], section=user["custom:section"])
        return mykad.begin(user, email, profile, headers)
    return start_session(headers, profile, email)


def registration(data):
    name = data.get("name", "").strip()
    section = data.get("section")
    phone = re.sub(r"[ ()-]", "", data.get("phone", ""))
    if phone.startswith("0"):
        phone = "+60" + phone[1:]
    if not re.fullmatch(r"\+[1-9][0-9]{7,14}", phone):
        raise Denied(400, "Enter a valid mobile number with its country code.")
    if not 1 <= len(name) <= 60 or not name.isprintable() or section not in SECTIONS:
        raise Denied(400, "Check your name and section.")
    return [{"Name": "given_name", "Value": name}, {"Name": "phone_number", "Value": phone},
            {"Name": "custom:section", "Value": section}]


def registered(pool, email):
    """True when the address already finished sign-up. Unknown and unfinished addresses are False."""
    try:
        return directory().admin_get_user(UserPoolId=pool, Username=email)["UserStatus"] != "UNCONFIRMED"
    except Exception as exc:
        if error_code(exc) == "UserNotFoundException":
            return False
        raise


def send_join_code(pool, args, email):
    """Send the one code that can finish joining. Cognito sends a sign-up code even to a finished account,
    and that code can never be used, so a finished account gets a password reset code instead."""
    if registered(pool, email):
        directory().forgot_password(**args)
    else:
        directory().resend_confirmation_code(**args)


def delivery_limit(email, approval=False):
    # An officer may approve within a minute of registration. Both flows share hourly and daily caps.
    limit("approval-address" if approval else "delivery-address", email, 1, 60)
    limit("delivery-hour", email, 4, 3600)
    # Cognito's built-in mail allowance resets at 09:00 UTC.
    limit("delivery-day", "all", 45, 86400, offset=9 * 3600)


def authenticate(action, data, ip, headers):
    if not isinstance(data, dict) or any(not isinstance(v, str) for v in data.values()):
        raise Denied(400, "Check your account details.")
    if action == "logout":
        return {}, logout(headers)

    email = data.get("email", "").strip().lower()
    password = data.get("password", "")
    code = data.get("code", "")
    if len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise Denied(400, "Enter a valid email address.")
    if action in ("confirm", "recover") and not re.fullmatch(r"\S{15,128}", password):
        raise Denied(400, "Use 15 to 128 characters without spaces for your password.")
    if action in ("confirm", "recover") and not re.fullmatch(r"[0-9]{6}", code):
        raise Denied(400, INVALID_CODE)

    # Many people can share one public address (a venue's Wi-Fi, a mobile carrier), so per-IP caps stay generous.
    limit("auth", ip, 200, 900)
    if action in ("signup", "resend", "forgot"):
        limit("delivery-ip", ip, 40, 3600)
        delivery_limit(email)
    elif action in ("login", "officer"):
        # Only wrong passwords count, so a shared account isn't locked by people signing in correctly.
        blocked("failed-" + action, email, 10, 900)
    else:
        limit("attempt-" + action, email, 8, 900)

    try:
        if action in ("login", "officer"):
            role = "officer" if action == "officer" else "resident"
            try:
                return login(role, email, password, headers)
            except Exception as exc:
                wrong = exc.status == 401 if isinstance(exc, Denied) else error_code(exc) in (
                    "NotAuthorizedException", "UserNotFoundException")
                if wrong:
                    limit("failed-" + action, email, 1000, 900)
                raise

        pool, args = client_args("resident", email)
        if action == "signup":
            # Anyone can start registration. Only the mailbox owner may choose a usable password.
            try:
                directory().sign_up(**args, Password=secrets.token_urlsafe(32), UserAttributes=registration(data))
            except Exception as exc:
                if error_code(exc) != "UsernameExistsException":
                    raise
                # Joining again with a registered address still sends a code that works. The reply doesn't change.
                send_join_code(pool, args, email)
        elif action == "resend":
            send_join_code(pool, args, email)
        elif action == "confirm" and registered(pool, email):
            # The address already finished sign-up: its code is a reset code, so the inbox owner sets the password.
            directory().confirm_forgot_password(**args, ConfirmationCode=code, Password=password)
            revoke_all(account_key("resident", email))
        elif action == "confirm":
            directory().confirm_sign_up(**args, ConfirmationCode=code, ForceAliasCreation=False)
            try:
                directory().admin_set_user_password(
                    UserPoolId=pool, Username=email, Password=password, Permanent=True,
                )
            except Exception:
                # The single-use code has already been consumed. Recovery still requires the inbox.
                raise Denied(503, "Email verified. Use Forgot password on the sign-in page to finish setup.") from None
        elif action == "forgot":
            directory().forgot_password(**args)
        elif action == "recover":
            directory().confirm_forgot_password(**args, ConfirmationCode=code, Password=password)
            revoke_all(account_key("resident", email))
        else:
            raise Denied(404, "Unknown account action.")
    except Denied:
        raise
    except Exception as exc:
        reason = error_code(exc)
        if reason == "NotAuthorizedException" and "attempts exceeded" in str(exc).lower():
            # Cognito's own lock after repeated wrong passwords. It clears by itself.
            raise Denied(429, LOCKED) from None
        if reason in ("LimitExceededException", "TooManyRequestsException", "TooManyFailedAttemptsException"):
            raise Denied(429, "Too many requests. Please try again later.") from None
        if reason in ("UsernameExistsException", "UserNotFoundException", "NotAuthorizedException",
                      "UserNotConfirmedException", "PasswordResetRequiredException", "InvalidParameterException",
                      "CodeMismatchException", "ExpiredCodeException", "AliasExistsException"):
            if action in ("signup", "resend", "forgot"):
                return {"ok": True}, None
            if action in ("confirm", "recover"):
                raise Denied(400, INVALID_CODE) from None
            raise Denied(401, OFFICER_LOGIN if action == "officer" else GENERIC_LOGIN) from None
        if reason == "InvalidPasswordException":
            raise Denied(400, "Use a longer, unique password.") from None
        raise
    return {"ok": True}, None
