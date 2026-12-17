"""Defensive access tests with local substitutes for DynamoDB and Cognito."""
import json
import os
import sys
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(__file__)), "backend", "chat"))
import accounts
import entry


class Records:
    def __init__(self):
        self.items = {}

    def get_item(self, Key, ConsistentRead):
        return {"Item": self.items.get(Key["id"], {})}

    def put_item(self, Item):
        self.items[Item["id"]] = Item

    def delete_item(self, Key):
        self.items.pop(Key["id"], None)


class Accounts(unittest.TestCase):
    def setUp(self):
        self.db = Records()
        self.directory = Mock()
        self.origin = "https://site.test"
        self.enterContext(patch.dict(os.environ, ALLOWED_ORIGIN=self.origin))
        self.enterContext(patch.object(accounts, "table", return_value=self.db))
        self.enterContext(patch.object(accounts, "directory", return_value=self.directory))
        self.enterContext(patch.object(accounts, "client", side_effect=lambda role: (role, "client", "test")))
        self.limits = self.enterContext(patch.object(accounts, "limit"))

    def call(self, route, post=None, cookie="", headers=None):
        event = {
            "path": "/api/" + route, "httpMethod": "GET" if post is None else "POST",
            "headers": {"Cookie": cookie, "Content-Type": "application/json", "Origin": self.origin, **(headers or {})},
            "requestContext": {"identity": {"sourceIp": "192.0.2.1"}},
            "body": json.dumps(post),
        }
        return entry.handler(event, None)

    def login(self, email="resident@example.test", role="resident"):
        profile = {"role": role, "firstName": "Resident", "section": "Seksyen 19"}
        _, cookie = accounts.start_session({}, profile, email)
        return cookie.split(";")[0]

    def test_private_endpoints_check_session_and_role(self):
        self.assertEqual(self.call("briefing")["statusCode"], 401)
        self.assertEqual(self.call("session", cookie="__Host-suaraplan=invalid")["statusCode"], 401)
        resident = self.login()
        self.assertEqual(self.call("briefing", cookie=resident)["statusCode"], 403)
        self.assertEqual(self.call("reset", {}, resident)["statusCode"], 404)
        with patch.object(entry.app, "briefing", return_value={"ok": True}):
            self.assertEqual(self.call("briefing", cookie=self.login(role="officer"))["statusCode"], 200)

    def test_only_own_profile_is_returned(self):
        own = self.login()
        self.login("someone-else@example.test")
        result = self.call("session", cookie=own)
        self.assertEqual(json.loads(result["body"])["firstName"], "Resident")
        self.assertNotIn("owner", result["body"])
        self.assertEqual(self.call("session/other", cookie=own)["statusCode"], 404)

    def test_rotation_expiry_and_logout_revoke_sessions(self):
        first = self.login()
        current = self.login()
        self.assertEqual(self.call("session", cookie=first)["statusCode"], 401)
        self.assertEqual(self.call("logout", {}, current)["statusCode"], 200)
        self.assertEqual(self.call("session", cookie=current)["statusCode"], 401)
        third = self.login()
        with patch.object(accounts.time, "time", return_value=9999999999):
            self.assertEqual(self.call("session", cookie=third)["statusCode"], 401)

    def test_demo_does_not_grant_real_access(self):
        result = self.call("demo", {"role": "officer"})
        self.assertEqual(json.loads(result["body"])["role"], "demo")
        cookie = result["headers"]["Set-Cookie"]
        for flag in ("__Host-", "Secure", "SameSite=Strict", "HttpOnly", "Path=/"):
            self.assertIn(flag, cookie)
        self.assertNotIn(cookie.split(";")[0].split("=")[1], str(self.db.items))
        self.assertEqual(self.call("feedback", {}, cookie)["statusCode"], 403)
        self.assertEqual(self.call("briefing", cookie=cookie)["statusCode"], 403)
        self.assertEqual(self.call("voice", cookie=cookie)["statusCode"], 403)

    def test_resident_pulse_never_includes_free_text(self):
        with patch.object(entry.app, "pulse", return_value={"forms": [{"statement": "private"}], "matched": 8}):
            result = self.call("pulse", cookie=self.login())
        self.assertEqual(json.loads(result["body"]), {"matched": 8})

    def test_feedback_gets_section_from_session(self):
        with patch.object(entry.app, "record_feedback", return_value={"recorded": True}) as record:
            data = {"proposal_id": "B1.3", "stance": "concern", "language": "en", "section": "Seksyen 51", "statement": "Traffic"}
            result = self.call("feedback", data, self.login(), {"x-suaraplan-test": "1"})
        self.assertEqual(result["statusCode"], 200)
        self.assertEqual(record.call_args.args[0]["section"], "Seksyen 19")
        self.assertFalse(record.call_args.args[1])

    def test_signup_never_issues_officer_accounts_or_sessions(self):
        data = {"role": "officer", "email": "test@example.test", "name": "Amin", "section": "Other",
                "phone": "0123456789", "password": "a-long-test-password"}
        result = self.call("signup", data)
        self.assertEqual(result["statusCode"], 200)
        accounts.client.assert_called_once_with("resident")
        self.assertNotIn("Set-Cookie", result["headers"])
        self.assertNotIn("role", str(self.directory.sign_up.call_args.kwargs["UserAttributes"]))

    def test_csrf_and_content_type(self):
        for key, val, status in [("Origin", "https://other.test", 403), ("Sec-Fetch-Site", "cross-site", 403),
                                 ("Content-Type", "text/plain", 415)]:
            self.assertEqual(self.call("demo", {}, headers={key: val})["statusCode"], status)
        self.assertEqual(self.call("signup", {"name": "a" * 5000})["statusCode"], 413)

    def test_rate_limit_fails_closed(self):
        self.limits.side_effect = accounts.Denied(429, "Slow down")
        self.assertEqual(self.call("login", {"email": "a@b.test"})["statusCode"], 429)
        self.directory.admin_initiate_auth.assert_not_called()
