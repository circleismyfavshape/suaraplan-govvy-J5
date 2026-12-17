"""Private, short-lived ID review. Only approved and activated accounts get resident access."""
import base64
import hashlib
import hmac
import os
import re
import secrets
import struct
import time
import zlib
from functools import lru_cache

import accounts
from accounts import Denied

WEEK = 7 * 86400
PNG = b"\x89PNG\r\n\x1a\n"
STALE = "This application has changed or expired. Refresh the queue."


@lru_cache
def records():
    import boto3
    return boto3.resource("dynamodb").Table(os.environ["REVIEW_TABLE"])


@lru_cache
def storage():
    import boto3
    return boto3.client("s3")


def find(identity):
    result = records().get_item(Key={"id": identity}, ConsistentRead=True).get("Item", {})
    if "expires" in result and result["expires"] <= time.time():
        return {}
    return result


def save(item, condition, **values):
    try:
        records().put_item(Item=item, ConditionExpression=condition,
                           ExpressionAttributeNames={k: k[1:] for k in ("#state", "#version") if k in condition},
                           ExpressionAttributeValues={":" + k: v for k, v in values.items()})
    except Exception as exc:
        if accounts.error_code(exc) == "ConditionalCheckFailedException":
            raise Denied(409, STALE) from None
        raise


def begin(user, email, profile, headers):
    identity = accounts.digest(user["sub"])
    status = find(identity).get("state")
    if status == "active":
        return accounts.start_session(headers, profile, email)
    if status == "pending":
        return {"next": "pending"}, accounts.logout(headers)
    # The limited cookie can only submit an ID or finish the approval challenge.
    private = {**profile, "role": "applicant", "id": identity, "email": email}
    _, cookie = accounts.start_session(headers, private, email)
    return {"next": "activate" if status == "approved" else "upload", "retry": status == "retry"}, cookie


def png_chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def clean_photo(value):
    """Accept only the canvas's fixed-size RGB/RGBA PNG. Discard metadata and limit inflation."""
    try:
        raw = base64.b64decode(value, validate=True)
        if not raw.startswith(PNG) or raw[8:16] != b"\0\0\0\rIHDR":
            raise ValueError
        header = raw[16:29]
        width, height, depth, color, compression, filtering, interlace = struct.unpack(">IIBBBBB", header)
        if (width, height, depth, compression, filtering, interlace) != (960, 600, 8, 0, 0, 0) or color not in (2, 6):
            raise ValueError
        offset = 33
        compressed = bytearray()
        while offset + 12 <= len(raw):
            size, kind = struct.unpack(">I4s", raw[offset:offset + 8])
            if kind == b"IEND":
                break
            if kind == b"IDAT":
                compressed.extend(raw[offset + 8:offset + 8 + size])
            offset += size + 12
        else:
            raise ValueError
        stride = width * (4 if color == 6 else 3) + 1
        decoder = zlib.decompressobj()
        pixels = decoder.decompress(compressed, stride * height + 1)
        if len(pixels) != stride * height or not decoder.eof or max(pixels[::stride]) > 4:
            raise ValueError
        return PNG + png_chunk(b"IHDR", header) + png_chunk(b"IDAT", zlib.compress(pixels, 3)) + png_chunk(b"IEND", b"")
    except (ValueError, TypeError, struct.error, zlib.error):
        raise Denied(400, "Choose a clear JPEG or PNG photo and try again.") from None


def remove_photo(version):
    storage().delete_object(Bucket=os.environ["DOCUMENT_BUCKET"], Key="review/" + version)


def upload(profile, data):
    if not os.environ.get("REVIEW_KEY_HASH") or not os.environ.get("REVIEW_PIN_HASH"):
        raise Denied(503, "MyKad review is currently unavailable.")
    if data.get("consent") is not True:
        raise Denied(400, "Confirm that you agree to the review.")
    accounts.limit("upload", profile["id"], 4, 86400)
    if find(profile["id"]).get("state") not in (None, "retry"):
        raise Denied(409, "Your application is already on file.")
    photo = clean_photo(data.get("photo"))
    now = int(time.time())
    version = secrets.token_hex(24)
    storage().put_object(Bucket=os.environ["DOCUMENT_BUCKET"], Key="review/" + version, Body=photo,
                         ServerSideEncryption="AES256", ContentType="image/png", CacheControl="no-store")
    try:
        save({"id": profile["id"], "version": version, "state": "pending", "submitted": now,
              "expires": now + WEEK, "name": profile["firstName"], "section": profile["section"],
              "email": profile["email"]},
             "attribute_not_exists(id) OR #state = :retry OR expires <= :now",
             retry="retry", now=now)
    except Denied:
        remove_photo(version)
        raise


def send_code(email):
    accounts.delivery_limit(email, approval=True)
    # Only the isolated activation pool uses this temporary credential. Never log or return it.
    invitation = {
        "UserPoolId": os.environ["ACTIVATION_POOL"],
        "Username": email,
        "TemporaryPassword": f"{secrets.randbelow(1_000_000):06d}",
        "DesiredDeliveryMediums": ["EMAIL"],
        "UserAttributes": [{"Name": "email", "Value": email}],
    }
    try:
        accounts.directory().admin_create_user(**invitation)
    except Exception as exc:
        if accounts.error_code(exc) != "UsernameExistsException":
            raise
        accounts.directory().admin_create_user(**invitation, MessageAction="RESEND")


def activate(profile, code):
    identity = profile["id"]
    if find(identity).get("state") != "approved":
        raise Denied(403, "Your application has not been approved.")
    if not isinstance(code, str) or not re.fullmatch(r"[0-9]{6}", code):
        raise Denied(400, accounts.INVALID_CODE)
    accounts.limit("activation", identity, 8, 900)
    pool, args = accounts.client_args("activation", profile["email"])
    try:
        result = accounts.directory().admin_initiate_auth(
            UserPoolId=pool, ClientId=args["ClientId"], AuthFlow="ADMIN_USER_PASSWORD_AUTH",
            AuthParameters={"USERNAME": args["Username"], "PASSWORD": code, "SECRET_HASH": args["SecretHash"]},
        )
    except Exception as exc:
        if accounts.error_code(exc) in ("NotAuthorizedException", "UserNotFoundException", "PasswordResetRequiredException"):
            raise Denied(400, accounts.INVALID_CODE) from None
        if accounts.error_code(exc) in ("TooManyRequestsException", "TooManyFailedAttemptsException"):
            raise Denied(429, "Too many attempts. Wait a few minutes before trying again.") from None
        raise
    # Cognito only issues this challenge for a valid temporary password. Discard the
    # challenge session. The conditional state transition consumes the approval exactly once.
    if result.get("ChallengeName") != "NEW_PASSWORD_REQUIRED":
        raise Denied(400, accounts.INVALID_CODE)
    save({"id": identity, "state": "active"}, "#state = :approved", approved="approved")


def applicant(action, profile, data, headers, ip):
    accounts.limit("application-ip", ip, 100, 900)
    if action == "upload":
        upload(profile, data)
        return {"next": "pending"}, accounts.logout(headers)
    if action == "reissue":
        if find(profile["id"]).get("state") != "approved":
            raise Denied(403, "Approval is required first.")
        accounts.limit("delivery-ip", ip, 40, 3600)
        send_code(profile["email"])
        return {"ok": True}, None
    activate(profile, data.get("code"))
    resident = {"role": "resident", "firstName": profile["firstName"], "section": profile["section"]}
    return accounts.start_session(headers, resident, profile["email"])


def pending():
    result = []
    options = {"ConsistentRead": True, "Limit": 50}
    while True:
        page = records().scan(**options)
        for row in page["Items"]:
            if row["state"] == "pending" and row["expires"] > time.time():
                public = {key: row[key] for key in ("id", "version", "name", "section")}
                result.append({**public, "submitted": int(row["submitted"])})
        if "LastEvaluatedKey" not in page:
            return sorted(result, key=lambda item: item["submitted"])
        options["ExclusiveStartKey"] = page["LastEvaluatedKey"]


DEVICE = "__Host-suaraplan-review"
DEVICE_LIFETIME = 30 * 86400


def trusted(headers, owner):
    key = accounts.cookie_key(headers, DEVICE)
    if not key:
        return False
    item = accounts.table().get_item(Key={"id": key}, ConsistentRead=True).get("Item", {})
    return item.get("owner") == owner and item.get("expires", 0) > time.time()


def unlock(data, owner, ip, headers):
    # Require the private enrollment key on a new browser. A PIN alone cannot enroll one.
    accounts.limit("review-unlock-ip", ip, 40, 900)
    accounts.limit("review-unlock", owner, 40, 900)
    expected = os.environ.get("REVIEW_KEY_HASH", "")
    expected_pin = os.environ.get("REVIEW_PIN_HASH", "")
    if not expected or not expected_pin:
        raise Denied(503, "Private review is unavailable.")
    enrolled = trusted(headers, owner)
    key, pin = data.get("reviewKey"), data.get("pin")
    if not enrolled and (not isinstance(key, str) or not hmac.compare_digest(accounts.digest(key), expected)):
        raise Denied(403, "This browser needs the private review key.")
    if not isinstance(pin, str) or not re.fullmatch("[0-9]{6,16}", pin):
        raise Denied(403, "Check the review PIN.")
    actual = hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(expected), 300000).hex()
    if not hmac.compare_digest(actual, expected_pin):
        raise Denied(403, "Check the review PIN.")

    now = int(time.time())
    cookie = None
    if not enrolled:
        token = secrets.token_urlsafe(32)
        accounts.table().put_item(Item={"id": "device:" + accounts.digest(token), "owner": owner,
                                       "expires": now + DEVICE_LIFETIME})
        cookie = accounts.cookie(token, DEVICE_LIFETIME, DEVICE)

    grant = secrets.token_urlsafe(32)
    accounts.table().put_item(Item={"id": "review:" + accounts.digest(grant), "session": accounts.cookie_key(headers),
                                   "expires": now + 300})
    return {"grant": grant}, cookie


def require_grant(grant, headers, owner):
    session = accounts.cookie_key(headers)
    if session and isinstance(grant, str) and len(grant) == 43 and trusted(headers, owner):
        record = accounts.table().get_item(Key={"id": "review:" + accounts.digest(grant)},
                                           ConsistentRead=True).get("Item", {})
        if record.get("expires", 0) > time.time() and record.get("session") == session:
            return
    raise Denied(403, "Unlock the private queue again.")


def officer(action, data, owner):
    accounts.limit("review", owner, 300, 600)
    if action == "reviews":
        return {"items": pending()}
    identity = data.get("id")
    if not isinstance(identity, str) or not re.fullmatch("[a-f0-9]{64}", identity):
        raise Denied(400, STALE)
    row = find(identity)
    if row.get("state") != "pending" or data.get("version") != row["version"]:
        raise Denied(409, STALE)
    version = row["version"]
    if action == "document":
        image = storage().get_object(Bucket=os.environ["DOCUMENT_BUCKET"], Key="review/" + version)
        return {"photo": "data:image/png;base64," + base64.b64encode(image["Body"].read()).decode()}
    decision = data.get("decision")
    if decision == "approved" and data.get("checked") is not True:
        raise Denied(400, "Confirm the name on the card before approving.")
    if decision not in ("approved", "retry"):
        raise Denied(400, "Choose a decision.")
    now = int(time.time())
    outcome = {"id": identity, "state": decision, "reviewed": now, "reviewer": owner}
    if decision == "retry":
        outcome["expires"] = now + WEEK
    save(outcome, "#state = :pending AND #version = :version AND expires > :now",
         pending="pending", version=version, now=now)
    try:
        remove_photo(version)
    except Exception:
        # The decision already removed API access. The bucket lifecycle is the deletion backstop.
        import logging
        logging.error("Review photo deletion failed. S3 expiration is still enabled.")
    if decision == "retry":
        return {"message": "The photo is no longer available. The resident can upload another when they sign in."}
    try:
        send_code(row["email"])
    except Exception:
        return {"message": "Approved. The email could not be sent. The resident can request a code at sign-in."}
    return {"message": "Approved. Cognito accepted the activation email."}
