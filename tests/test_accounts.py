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
        self.directory.admin_get_user.return_value = {"UserStatus": "UNCONFIRMED"}
        self.enterContext(patch.object(accounts, "client", side_effect=lambda role: (role, "client", "test")))
        self.apply_limit = accounts.limit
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

    def test_residents_stay_signed_in_on_each_device_until_logout_or_expiry(self):
        phone = self.login()
        laptop = self.login()
        self.assertEqual(self.call("session", cookie=phone)["statusCode"], 200)
        self.assertEqual(self.call("logout", {}, laptop)["statusCode"], 200)
        self.assertEqual(self.call("session", cookie=laptop)["statusCode"], 401)
        self.assertEqual(self.call("session", cookie=phone)["statusCode"], 200)
        with patch.object(accounts.time, "time", return_value=9999999999):
            self.assertEqual(self.call("session", cookie=phone)["statusCode"], 401)

    def test_officers_sharing_the_council_account_do_not_sign_each_other_out(self):
        first = self.login("officer@example.test", "officer")
        second = self.login("officer@example.test", "officer")
        for cookie in (first, second):
            self.assertEqual(self.call("session", cookie=cookie)["statusCode"], 200)

    def test_council_sign_in_never_mentions_email_verification(self):
        class ClientError(Exception):
            def __init__(self, error, operation):
                super().__init__(f"An error occurred ({error['Error']['Code']}): {error['Error']['Message']}")
                self.response = error

        login = {"email": "officer@example.test", "password": "pw"}
        wrong = ClientError({"Error": {"Code": "NotAuthorizedException", "Message": "Incorrect username or password."}}, "AdminInitiateAuth")
        self.directory.admin_initiate_auth.side_effect = wrong
        response = self.call("officer", login)
        self.assertEqual(response["statusCode"], 401)
        self.assertEqual(json.loads(response["body"])["error"], accounts.OFFICER_LOGIN)
        self.assertNotIn("verif", accounts.OFFICER_LOGIN)

        locked = ClientError({"Error": {"Code": "NotAuthorizedException", "Message": "Password attempts exceeded"}}, "AdminInitiateAuth")
        self.directory.admin_initiate_auth.side_effect = locked
        response = self.call("officer", login)
        self.assertEqual(response["statusCode"], 429)
        self.assertEqual(json.loads(response["body"])["error"], accounts.LOCKED)

        self.directory.admin_initiate_auth.side_effect = None
        self.directory.admin_initiate_auth.return_value = {"AuthenticationResult": {"AccessToken": "token"}}
        self.directory.get_user.return_value = {"UserAttributes": [{"Name": "email", "Value": "officer@example.test"}]}
        response = self.call("officer", login)
        self.assertEqual(response["statusCode"], 200)
        self.assertIn("__Host-suaraplan=", response["headers"]["Set-Cookie"])

    def test_only_wrong_passwords_count_towards_the_account_lock(self):
        login = {"email": "officer@example.test", "password": "pw"}
        with patch.object(accounts, "login", return_value=({"role": "officer"}, None)):
            for _ in range(20):
                self.assertEqual(self.call("officer", login)["statusCode"], 200)
        self.assertFalse([c for c in self.limits.call_args_list if c.args[0] == "failed-officer"])

        with patch.object(accounts, "login", side_effect=accounts.Denied(401, accounts.GENERIC_LOGIN)):
            self.assertEqual(self.call("officer", login)["statusCode"], 401)
        self.assertTrue([c for c in self.limits.call_args_list if c.args[0] == "failed-officer"])

        window = int(accounts.time.time()) // 900
        key = f"limit:failed-officer:{window}:{accounts.digest('officer@example.test')}"
        self.db.items[key] = {"id": key, "attempts": 10}
        with patch.object(accounts, "login", return_value=({"role": "officer"}, None)):
            response = self.call("officer", login)
        self.assertEqual(response["statusCode"], 429)
        self.assertIn("Wait 15 minutes", json.loads(response["body"])["error"])

    def test_password_reset_signs_out_every_device(self):
        phone, laptop = self.login(), self.login()
        self.call("recover", {"email": "resident@example.test", "code": "123456", "password": "a-long-new-password"})
        for cookie in (phone, laptop):
            self.assertEqual(self.call("session", cookie=cookie)["statusCode"], 401)
        with patch.object(accounts.time, "time", return_value=accounts.time.time() + 1):
            self.assertEqual(self.call("session", cookie=self.login())["statusCode"], 200)

    def test_demo_route_and_legacy_session_are_disabled(self):
        self.assertEqual(self.call("demo", {})["statusCode"], 404)
        cookie = self.login()
        record = self.db.items[accounts.cookie_key({"cookie": cookie})]
        del record["owner"]
        record["profile"]["role"] = "demo"
        self.assertEqual(self.call("session", cookie=cookie)["statusCode"], 401)

    def test_refresh_preserves_sessions_without_exposing_tokens(self):
        for role, lifetime in (("resident", 30 * 86400), ("officer", 12 * 3600)):
            _, cookie = accounts.start_session({}, {"role": role}, "person@example.test")
            for flag in ("__Host-", "Secure", "SameSite=Strict", "HttpOnly", "Path=/", f"Max-Age={lifetime}"):
                self.assertIn(flag, cookie)
            pair = cookie.split(";")[0]
            self.assertNotIn(pair.split("=")[1], str(self.db.items))
            for _ in range(2):
                response = self.call("session", cookie=pair)
                self.assertEqual(json.loads(response["body"]), {"role": role})

    def test_review_grant_requires_private_enrollment_and_same_session(self):
        import hashlib
        key = accounts.digest("test enrollment")
        pin = "098123"
        expected = hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(key), 300000).hex()
        self.enterContext(patch.dict(os.environ, REVIEW_KEY_HASH=key, REVIEW_PIN_HASH=expected))
        officer = self.login(role="officer")
        self.assertEqual(self.call("unlock", {"pin": pin}, officer)["statusCode"], 403)
        credentials = {"pin": pin, "reviewKey": "test enrollment"}
        result = self.call("unlock", credentials, officer)
        device = result["headers"]["Set-Cookie"].split(";")[0]
        grant = json.loads(result["body"])
        both = officer + "; " + device
        self.assertEqual(self.call("unlock", {"pin": "000000"}, both)["statusCode"], 403)
        self.assertEqual(self.call("unlock", {"pin": pin}, both)["statusCode"], 200)
        with patch.object(entry.mykad, "pending", return_value=[]):
            self.assertEqual(self.call("reviews", grant, both)["statusCode"], 200)
            self.assertEqual(self.call("reviews", grant, officer)["statusCode"], 403)
            self.assertEqual(self.call("reviews", credentials, both)["statusCode"], 403)
            new = self.login(role="officer") + "; " + device
            self.assertEqual(self.call("reviews", grant, new)["statusCode"], 403)
            self.assertEqual(self.call("reviews", grant, self.login() + "; " + device)["statusCode"], 403)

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
        self.assertNotEqual(self.directory.sign_up.call_args.kwargs["Password"], data["password"])

    def test_joining_again_with_a_registered_email_sends_a_code_that_works(self):
        class Exists(Exception):
            response = {"Error": {"Code": "UsernameExistsException"}}
        self.directory.admin_get_user.return_value = {"UserStatus": "CONFIRMED"}
        self.directory.sign_up.side_effect = Exists()
        join = {"email": "resident@example.test", "name": "Aisyah", "section": "Seksyen 19", "phone": "0123456789"}
        result = self.call("signup", join)
        self.assertEqual((result["statusCode"], json.loads(result["body"])), (200, {"ok": True}))
        self.assertEqual(self.call("resend", {"email": "resident@example.test"})["statusCode"], 200)
        self.assertEqual(self.directory.forgot_password.call_count, 2)
        self.directory.resend_confirmation_code.assert_not_called()

        phone = self.login()
        details = {"email": "resident@example.test", "password": "test-password-only", "code": "283854"}
        self.assertEqual(self.call("confirm", details)["statusCode"], 200)
        self.directory.confirm_forgot_password.assert_called_once()
        self.assertEqual(self.directory.confirm_forgot_password.call_args.kwargs["ConfirmationCode"], "283854")
        self.directory.confirm_sign_up.assert_not_called()
        self.assertEqual(self.call("session", cookie=phone)["statusCode"], 401)

    def test_unfinished_and_unknown_emails_get_a_sign_up_code(self):
        class Missing(Exception):
            response = {"Error": {"Code": "UserNotFoundException"}}
        self.assertEqual(self.call("resend", {"email": "new@example.test"})["statusCode"], 200)
        self.directory.admin_get_user.side_effect = Missing()
        self.assertEqual(self.call("resend", {"email": "nobody@example.test"})["statusCode"], 200)
        self.assertEqual(self.directory.resend_confirmation_code.call_count, 2)
        self.directory.forgot_password.assert_not_called()

    def test_only_email_confirmation_sets_the_resident_password(self):
        details = {"email": "resident@example.test", "password": "test-password-only", "code": "123456"}
        result = self.call("confirm", {**details, "role": "officer"})
        self.assertEqual(result["statusCode"], 200)
        self.directory.confirm_sign_up.assert_called_once()
        self.directory.admin_set_user_password.assert_called_once_with(
            UserPoolId="resident", Username=details["email"], Password=details["password"], Permanent=True,
        )
        self.assertNotIn("Set-Cookie", result["headers"])

    def test_failed_confirmation_never_changes_password(self):
        details = {"email": "resident@example.test", "code": "123456"}
        self.assertEqual(self.call("confirm", details)["statusCode"], 400)
        self.directory.confirm_sign_up.assert_not_called()
        for reason in ("CodeMismatchException", "NotAuthorizedException", "ExpiredCodeException"):
            error = Exception()
            error.response = {"Error": {"Code": reason}}
            self.directory.confirm_sign_up.side_effect = error
            self.assertEqual(self.call("confirm", {**details, "password": "test-password-only"})["statusCode"], 400)
        self.directory.admin_set_user_password.assert_not_called()

    def test_password_setup_failure_after_confirmation_points_to_recovery(self):
        self.directory.admin_set_user_password.side_effect = Exception()
        response = self.call("confirm", {"email": "resident@example.test", "password": "test-password-only", "code": "123456"})
        self.assertEqual(response["statusCode"], 503)
        self.assertIn("Forgot password", response["body"])
        self.assertNotIn("Set-Cookie", response["headers"])

    def test_mail_allowance_resets_at_nine_utc(self):
        db = Mock()
        reset = 10 * 86400 + 9 * 3600
        self.limits.side_effect = self.apply_limit
        with patch.object(accounts, "table", return_value=db):
            for now, expiry in [(reset - 1, reset), (reset, reset + 86400)]:
                with patch.object(accounts.time, "time", return_value=now):
                    self.assertEqual(self.call("resend", {"email": "resident@example.test"})["statusCode"], 200)
                    last = db.update_item.call_args.kwargs
                    self.assertTrue(last["Key"]["id"].startswith("limit:delivery-day:"))
                    self.assertEqual(last["ExpressionAttributeValues"], {":one": 1, ":cap": 45, ":ttl": expiry})

    def test_csrf_and_content_type(self):
        for key, val, status in [("Origin", "https://other.test", 403), ("Sec-Fetch-Site", "cross-site", 403),
                                 ("Content-Type", "text/plain", 415)]:
            self.assertEqual(self.call("login", {}, headers={key: val})["statusCode"], status)
        self.assertEqual(self.call("signup", {"name": "a" * 5000})["statusCode"], 413)

    def test_rate_limit_fails_closed(self):
        self.limits.side_effect = accounts.Denied(429, "Slow down")
        self.assertEqual(self.call("login", {"email": "a@b.test"})["statusCode"], 429)
        self.directory.admin_initiate_auth.assert_not_called()
