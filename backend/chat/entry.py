"""Public HTTP boundary. All routes are denied unless explicitly allowed here."""
import ipaddress
import json
import logging
import os
from http.cookies import CookieError

import accounts
import google_signin
import mykad
import app

AUTH = {"signup", "confirm", "resend", "login", "officer", "forgot", "recover", "logout"}
PUBLIC_POST = AUTH | {google_signin.START}
APPLICANT = {"upload", "activate", "reissue"}
REVIEW = {"unlock", "reviews", "document", "decision"}
ACCESS = {
    **{("POST", action): {"applicant"} for action in APPLICANT},
    **{("POST", action): {"officer"} for action in REVIEW},
    ("GET", "review-access"): {"officer"},
    ("GET", "session"): {"resident", "officer"},
    ("GET", "pulse"): {"resident", "officer"},
    ("GET", "briefing"): {"officer"},
    ("GET", "voice"): {"resident"},
    ("POST", "chat"): {"resident"},
    ("POST", "feedback"): {"resident"},
}


def reply(status, data, cookie=None):
    response = app._http(status, data)
    if cookie:
        response["headers"]["Set-Cookie"] = cookie
    return response


def source_ip(event, headers):
    # CloudFront replaces this header at the edge. Never take the first user-supplied X-Forwarded-For.
    address = headers.get("cloudfront-viewer-address", "").rsplit(":", 1)[0].strip("[]")
    if not address:
        address = event["requestContext"]["identity"]["sourceIp"]
    ip = ipaddress.ip_address(address)
    return str(ip) if ip.version == 4 else str(ipaddress.ip_network(f"{ip}/64", strict=False))


def handle(event):
    method = event["httpMethod"]
    path = event.get("path", "")
    route = path.removeprefix("/api/")
    headers = {key.lower(): value for key, value in (event.get("headers") or {}).items()}
    if method == "GET" and path == "/api/" + google_signin.CALLBACK:
        # Google sends the resident back by a cross-site redirect, so the same-origin checks below cannot apply.
        # A single-use state, bound to a cookie in the browser that started the sign-in, takes their place.
        return google_signin.callback(event.get("queryStringParameters") or {}, headers, source_ip(event, headers))
    if not path.startswith("/api/") or (method, route) not in ACCESS and not (method == "POST" and route in PUBLIC_POST):
        raise accounts.Denied(404, "Unknown endpoint.")
    if headers.get("sec-fetch-site", "same-origin") != "same-origin":
        raise accounts.Denied(403, "Use the SuaraPlan website.")
    if method == "POST":
        if headers.get("origin") != os.environ["ALLOWED_ORIGIN"]:
            raise accounts.Denied(403, "Use the SuaraPlan website.")
        if headers.get("content-type", "").split(";")[0].lower() != "application/json":
            raise accounts.Denied(415, "Expected JSON.")
        max_size = {"upload": 3200000, "chat": 40000, "feedback": 40000}.get(route, 4096)
        if event.get("isBase64Encoded") or len(event.get("body") or "") > max_size:
            raise accounts.Denied(413, "Request too large.")
    ip = source_ip(event, headers)
    if route == google_signin.START:
        payload, cookie = google_signin.start(json.loads(event.get("body") or "{}"), ip, headers)
        return reply(200, payload, cookie)
    if route in AUTH:
        payload, cookie = accounts.authenticate(route, json.loads(event.get("body") or "{}"), ip, headers)
        return reply(200, payload, cookie)

    profile, owner = accounts.session(headers)
    role = profile["role"]
    if role not in ACCESS[method, route]:
        raise accounts.Denied(403, "This account cannot perform that action.")
    if route == "review-access":
        return reply(200, {"trusted": mykad.trusted(headers, owner)})
    if route in APPLICANT or route in REVIEW:
        data = json.loads(event.get("body") or "{}")
        if not isinstance(data, dict):
            raise accounts.Denied(400, "Invalid application.")
        if route == "unlock":
            payload, cookie = mykad.unlock(data, owner, ip, headers)
            return reply(200, payload, cookie)
        if route in REVIEW:
            mykad.require_grant(data.get("grant"), headers, owner)
            return reply(200, mykad.officer(route, data, owner))
        payload, cookie = mykad.applicant(route, profile, data, headers, ip)
        return reply(200, payload, cookie)
    if route == "session":
        return reply(200, profile)

    if route in ("chat", "voice", "feedback"):
        accounts.limit("requests", ip, 150, 60)
        accounts.limit(route, owner, {"chat": 20, "feedback": 5, "voice": 10}[route], 600)
    if route == "feedback":
        data = json.loads(event.get("body") or "{}")
        if not isinstance(data, dict):
            raise accounts.Denied(400, "Invalid feedback.")
        # The saved section overrides any value in a form. Account identifiers never enter the form table.
        data["section"] = profile["section"] if profile["section"] in app.SECTIONS else None
        statement = data.get("statement")
        if isinstance(statement, str) and statement.strip():
            normalized = " ".join(statement.lower().split())
            accounts.limit("duplicate", owner + str(data.get("proposal_id")) + normalized, 1, 120)
        event = {**event, "body": json.dumps(data)}
    if route == "pulse" and role != "officer":
        counts = app.pulse()
        counts.pop("forms", None)
        return reply(200, counts)

    # Only the server decides whether to record activity.
    return app.handler({**event, "resource": "/" + route, "headers": {}}, None)


def handler(event, context):
    try:
        return handle(event)
    except accounts.Denied as exc:
        return reply(exc.status, {"error": str(exc)})
    except (json.JSONDecodeError, CookieError):
        return reply(400, {"error": "Invalid request."})
    except Exception as exc:
        # Never log request bodies, cookies, attributes or provider error text.
        logging.error("Service error: %s", accounts.error_code(exc) or type(exc).__name__)
        return reply(503, {"error": "The service is temporarily unavailable. Try again shortly."})
