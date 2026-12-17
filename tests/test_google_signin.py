"""Google sign-in for residents, with local substitutes for DynamoDB, Cognito and Google's token endpoint.

No request leaves the machine: google_signin.exchange is replaced in every test that reaches it.
"""
import base64
import hashlib
import json
import os
import sys
import time
import unittest
import urllib.parse
from unittest.mock import Mock, patch

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(__file__)), "backend", "chat"))
import accounts
import entry
import google_signin
import mykad

CLIENT_ID = "1234-test.apps.googleusercontent.com"
EMAIL = "resident@gmail.com"
DETAILS = {"mode": "join", "name": "Amin", "phone": "0123456789", "section": "Seksyen 19"}


class Missing(Exception):
    response = {"Error": {"Code": "UserNotFoundException"}}


class Consumed(Exception):
    response = {"Error": {"Code": "ConditionalCheckFailedException"}}


class Records:
    def __init__(self):
        self.items = {}

    def get_item(self, Key, ConsistentRead):
        return {"Item": self.items.get(Key["id"], {})}

    def put_item(self, Item, **_conditions):
        self.items[Item["id"]] = Item

    def delete_item(self, Key, ConditionExpression=None, ExpressionAttributeValues=None, **_names):
        item = self.items.get(Key["id"], {})
        if ConditionExpression:
            values = ExpressionAttributeValues
            if item.get("browser") != values[":browser"] or item.get("expires", 0) <= values[":now"]:
                raise Consumed()
        self.items.pop(Key["id"], None)


class Pool:
    """The resident pool: just enough of Cognito's admin calls for these tests."""

    def __init__(self):
        self.users, self.calls = {}, []

    def add(self, email, status="CONFIRMED", verified="true", name="Old Name", section="Seksyen 51"):
        self.users[email] = {"UserStatus": status, "Enabled": True, "attributes": {
            "sub": "sub-" + email, "email": email, "email_verified": verified, "given_name": name,
            "custom:section": section, "phone_number": "+60111111111"}}

    def admin_get_user(self, UserPoolId, Username):
        self.calls.append(("get", UserPoolId))
        user = self.users.get(Username)
        if not user:
            raise Missing()
        return {"UserStatus": user["UserStatus"], "Enabled": user["Enabled"],
                "UserAttributes": [{"Name": k, "Value": v} for k, v in user["attributes"].items()]}

    def admin_create_user(self, UserPoolId, Username, MessageAction, UserAttributes):
        self.calls.append(("create", UserPoolId, MessageAction))
        self.users[Username] = {"UserStatus": "FORCE_CHANGE_PASSWORD", "Enabled": True,
                                "attributes": {"sub": "sub-" + Username, **{a["Name"]: a["Value"] for a in UserAttributes}}}

    def admin_update_user_attributes(self, UserPoolId, Username, UserAttributes):
        self.calls.append(("update", UserPoolId))
        self.users[Username]["attributes"].update({a["Name"]: a["Value"] for a in UserAttributes})

    def admin_confirm_sign_up(self, UserPoolId, Username):
        self.calls.append(("confirm", UserPoolId))
        self.users[Username]["UserStatus"] = "CONFIRMED"

    def admin_set_user_password(self, UserPoolId, Username, Password, Permanent):
        self.calls.append(("password", UserPoolId, len(Password) >= 15 and Permanent))
        self.users[Username]["UserStatus"] = "CONFIRMED"


class GoogleSignIn(unittest.TestCase):
    def setUp(self):
        self.db, self.reviews, self.pool = Records(), Records(), Pool()
        self.origin = "https://site.test"
        self.enterContext(patch.dict(os.environ, ALLOWED_ORIGIN=self.origin, RESIDENT_POOL="residents",
                                     GOOGLE_CLIENT_ID=CLIENT_ID, GOOGLE_CLIENT_SECRET="test-secret-not-real"))
        self.enterContext(patch.object(accounts, "table", return_value=self.db))
        self.enterContext(patch.object(accounts, "directory", return_value=self.pool))
        self.enterContext(patch.object(mykad, "records", return_value=self.reviews))
        self.limits = self.enterContext(patch.object(accounts, "limit"))
        self.exchange = self.enterContext(patch.object(google_signin, "exchange"))

    # ------------------------------------------------------------ helpers

    def start(self, body=None, headers=None):
        event = {"path": "/api/auth/google/start", "httpMethod": "POST", "body": json.dumps(body or {"mode": "signin"}),
                 "headers": {"Content-Type": "application/json", "Origin": self.origin, **(headers or {})},
                 "requestContext": {"identity": {"sourceIp": "192.0.2.1"}}}
        response = entry.handler(event, None)
        if response["statusCode"] != 200:
            return response, None, None
        query = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(json.loads(response["body"])["url"]).query))
        return response, query, response["headers"]["Set-Cookie"].split(";")[0]

    def callback(self, query, cookie=""):
        # Google's redirect is a cross-site navigation: no Origin header, and Sec-Fetch-Site says so.
        event = {"path": "/api/auth/google/callback", "httpMethod": "GET", "queryStringParameters": query,
                 "headers": {"Cookie": cookie, "Sec-Fetch-Site": "cross-site"},
                 "requestContext": {"identity": {"sourceIp": "192.0.2.1"}}}
        response = entry.handler(event, None)
        self.assertEqual(response["statusCode"], 302)
        self.assertEqual(response["body"], "")
        return response["headers"]["Location"].removeprefix(self.origin), response["multiValueHeaders"]["Set-Cookie"]

    def claims(self, query, **changes):
        return {"iss": "https://accounts.google.com", "aud": CLIENT_ID, "exp": time.time() + 300,
                "nonce": query["nonce"], "email": EMAIL, "email_verified": True, **changes}

    def sign_in(self, body=None, **claim_changes):
        _, query, cookie = self.start(body)
        self.exchange.return_value = self.claims(query, **claim_changes)
        return self.callback({"code": "one-time-code", "state": query["state"]}, cookie)

    def session_role(self, cookies):
        session = [c for c in cookies if c.startswith("__Host-suaraplan=")]
        if not session or session[0].startswith("__Host-suaraplan=;"):
            return None
        event = {"path": "/api/session", "httpMethod": "GET", "headers": {"Cookie": session[0].split(";")[0]},
                 "requestContext": {"identity": {"sourceIp": "192.0.2.1"}}, "body": None}
        response = entry.handler(event, None)
        return json.loads(response["body"]).get("role") if response["statusCode"] == 200 else response["statusCode"]

    def approve(self, email, state="active"):
        identity = accounts.digest("sub-" + email)
        self.reviews.items[identity] = {"id": identity, "state": state}

    # -------------------------------------------------------------- start

    def test_start_sends_the_browser_to_google_with_state_nonce_and_pkce(self):
        response, query, cookie = self.start()
        url = json.loads(response["body"])["url"]
        self.assertTrue(url.startswith("https://accounts.google.com/o/oauth2/v2/auth?"))
        self.assertEqual(query["client_id"], CLIENT_ID)
        self.assertEqual(query["redirect_uri"], self.origin + "/api/auth/google/callback")
        self.assertEqual((query["response_type"], query["scope"], query["code_challenge_method"]), ("code", "openid email", "S256"))
        for flag in ("__Host-suaraplan-google=", "Secure", "HttpOnly", "SameSite=Lax", "Path=/", "Max-Age=600"):
            self.assertIn(flag, response["headers"]["Set-Cookie"])
        # The challenge is the hash of a verifier that only this browser's cookie can rebuild.
        verifier = accounts.digest("verifier:" + cookie.split("=", 1)[1])
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
        self.assertEqual(query["code_challenge"], challenge)
        # Nothing the browser holds is stored as is, and the client secret never leaves the server.
        stored = json.dumps(self.db.items)
        for secret in (query["state"], cookie.split("=", 1)[1], query["nonce"], verifier, "test-secret-not-real"):
            self.assertNotIn(secret, stored)
        self.assertNotIn("test-secret-not-real", url)

    def test_start_is_refused_when_google_is_not_configured_or_the_request_is_not_from_the_site(self):
        with patch.dict(os.environ, GOOGLE_CLIENT_SECRET=""):
            response, _, _ = self.start()
            self.assertEqual(response["statusCode"], 503)
            self.assertEqual(self.callback({"code": "c", "state": "s"})[0], "/sign-in?google=unavailable")
        self.assertEqual(self.start(headers={"Origin": "https://evil.test"})[0]["statusCode"], 403)
        self.assertEqual(self.start(headers={"Sec-Fetch-Site": "cross-site"})[0]["statusCode"], 403)
        self.assertEqual(self.start({"mode": "officer"})[0]["statusCode"], 400)
        self.assertEqual(self.start({**DETAILS, "phone": "12"})[0]["statusCode"], 400)
        self.assertEqual(self.db.items, {})

    # ------------------------------------------------------------ sign-in

    def test_an_approved_password_resident_signs_in_to_the_same_account(self):
        self.pool.add(EMAIL)
        self.approve(EMAIL)
        page, cookies = self.sign_in()
        self.assertEqual(page, "/ask")
        self.assertEqual(self.session_role(cookies), "resident")
        session = [c for c in cookies if c.startswith("__Host-suaraplan=")][0]
        for flag in ("Secure", "HttpOnly", "SameSite=Strict", "Path=/"):
            self.assertIn(flag, session)
        self.assertIn("__Host-suaraplan-google=; ", cookies[0])
        # The account is found, never changed: the password and the profile a resident chose stay as they were.
        self.assertEqual({call[0] for call in self.pool.calls}, {"get"})
        self.assertEqual(self.pool.users[EMAIL]["attributes"]["given_name"], "Old Name")

    def test_mykad_approval_stays_mandatory(self):
        self.pool.add(EMAIL)
        for state, page, role in ((None, "/sign-in?google=upload", "applicant"), ("retry", "/sign-in?google=retry", "applicant"),
                                  ("pending", "/sign-in?google=pending", None), ("approved", "/sign-in?google=activate", "applicant")):
            self.reviews.items.clear()
            if state:
                self.approve(EMAIL, state)
            got, cookies = self.sign_in()
            self.assertEqual(got, page, state)
            # An applicant session can only upload or activate. It never reaches the resident app.
            self.assertEqual(self.session_role(cookies), 403 if role == "applicant" else None, state)

    def test_no_account_without_the_join_details_creates_nothing(self):
        page, cookies = self.sign_in()
        self.assertEqual(page, "/join?google=new")
        self.assertEqual(self.session_role(cookies), None)
        self.assertEqual(self.pool.users, {})

    def test_join_creates_a_verified_resident_without_sending_an_email(self):
        page, cookies = self.sign_in(DETAILS)
        self.assertEqual(page, "/sign-in?google=upload")
        user = self.pool.users[EMAIL]
        self.assertEqual(user["UserStatus"], "CONFIRMED")
        self.assertEqual(user["attributes"] | {"sub": ""}, {
            "sub": "", "email": EMAIL, "email_verified": "true", "given_name": "Amin",
            "phone_number": "+60123456789", "custom:section": "Seksyen 19"})
        self.assertIn(("create", "residents", "SUPPRESS"), self.pool.calls)
        self.assertIn(("password", "residents", True), self.pool.calls)
        self.assertEqual(self.session_role(cookies), 403)  # applicant: MyKad upload comes next
        self.assertFalse([item for item in self.db.items if item.startswith("google:")])

    def test_join_with_an_existing_account_signs_in_and_keeps_its_profile(self):
        self.pool.add(EMAIL)
        self.approve(EMAIL)
        page, _ = self.sign_in(DETAILS)
        self.assertEqual(page, "/ask")
        self.assertEqual(self.pool.users[EMAIL]["attributes"]["given_name"], "Old Name")
        self.assertEqual({call[0] for call in self.pool.calls}, {"get"})

    def test_an_unconfirmed_registration_is_replaced_by_the_verified_owner(self):
        # Someone began registering this address and never proved it. Their details must not survive.
        self.pool.add(EMAIL, status="UNCONFIRMED", verified="false", name="Stranger", section="Other")
        self.assertEqual(self.sign_in()[0], "/join?google=new")
        self.assertEqual(self.pool.users[EMAIL]["UserStatus"], "UNCONFIRMED")
        page, _ = self.sign_in(DETAILS)
        self.assertEqual(page, "/sign-in?google=upload")
        user = self.pool.users[EMAIL]
        self.assertEqual((user["UserStatus"], user["attributes"]["given_name"], user["attributes"]["custom:section"],
                          user["attributes"]["email_verified"]), ("CONFIRMED", "Amin", "Seksyen 19", "true"))
        self.assertLess(self.pool.calls.index(("update", "residents")), self.pool.calls.index(("confirm", "residents")))

    def test_officers_have_no_google_path(self):
        self.pool.add(EMAIL)
        self.approve(EMAIL)
        _, cookies = self.sign_in()
        self.assertEqual(self.session_role(cookies), "resident")
        # Only the resident pool is ever read or written, and no session other than resident or applicant is made.
        self.assertEqual({call[1] for call in self.pool.calls}, {"residents"})
        roles = {item["profile"]["role"] for item in self.db.items.values() if "profile" in item}
        self.assertEqual(roles, {"resident"})
        # An officer cookie is not something this route can hand out, whatever mode is asked for.
        self.assertEqual(self.start({"mode": "officer"})[0]["statusCode"], 400)

    # ------------------------------------------------- what must be refused

    def test_the_state_only_works_once_and_only_in_the_browser_that_started_it(self):
        self.pool.add(EMAIL)
        self.approve(EMAIL)
        _, query, cookie = self.start()
        _, _, other_browser = self.start()
        self.exchange.return_value = self.claims(query)
        answer = {"code": "one-time-code", "state": query["state"]}
        for wrong in ("", other_browser, "__Host-suaraplan-google=short"):
            self.assertEqual(self.callback(answer, wrong)[0], "/sign-in?google=expired")
        self.assertEqual(self.callback({"code": "c", "state": "x" * 43}, cookie)[0], "/sign-in?google=expired")
        self.exchange.assert_not_called()
        self.assertEqual(self.callback(answer, cookie)[0], "/ask")
        self.assertEqual(self.callback(answer, cookie)[0], "/sign-in?google=expired")
        self.assertEqual(self.exchange.call_count, 1)

    def test_callback_that_loses_the_state_claim_does_not_exchange(self):
        _, query, cookie = self.start()
        with patch.object(self.db, "delete_item", side_effect=Consumed()):
            page, _ = self.callback({"code": "valid-code", "state": query["state"]}, cookie)
        self.assertEqual(page, "/sign-in?google=expired")
        self.exchange.assert_not_called()

    def test_an_expired_state_is_refused(self):
        _, query, cookie = self.start()
        with patch.object(google_signin.time, "time", return_value=time.time() + 601):
            self.assertEqual(self.callback({"code": "c", "state": query["state"]}, cookie)[0], "/sign-in?google=expired")
        self.exchange.assert_not_called()

    def test_cancelling_at_google_or_a_refused_code_signs_nobody_in(self):
        _, query, cookie = self.start()
        page, cookies = self.callback({"error": "access_denied", "state": query["state"]}, cookie)
        self.assertEqual((page, self.session_role(cookies)), ("/sign-in?google=cancelled", None))
        _, query, cookie = self.start()
        self.exchange.return_value = None
        self.assertEqual(self.callback({"code": "used", "state": query["state"]}, cookie)[0], "/sign-in?google=expired")

    def test_tokens_that_fail_a_claim_are_refused(self):
        self.pool.add(EMAIL)
        self.approve(EMAIL)
        for change in ({"aud": "someone-else.apps.googleusercontent.com"}, {"iss": "https://evil.test"},
                       {"exp": time.time() - 1}, {"nonce": "wrong"}, {"nonce": None}):
            page, cookies = self.sign_in(**change)
            self.assertEqual((page, self.session_role(cookies)), ("/sign-in?google=failed", None), change)

    def test_only_an_email_google_hosts_and_has_verified_is_trusted(self):
        self.pool.add("someone@yahoo.com")
        self.approve("someone@yahoo.com")
        for change in ({"email_verified": False}, {"email_verified": "true"}, {"email": None},
                       {"email": "someone@yahoo.com"}, {"email": "not-an-email"}):
            page, cookies = self.sign_in(**change)
            self.assertEqual((page, self.session_role(cookies)), ("/sign-in?google=unverified", None), change)
        # A Workspace address is hosted by Google, so it counts. The email is matched without regard to case.
        self.pool.add("amin@council.example")
        self.approve("amin@council.example")
        self.assertEqual(self.sign_in(email="Amin@Council.example", hd="council.example")[0], "/ask")

    def test_a_disabled_or_unverified_account_is_refused(self):
        self.pool.add(EMAIL)
        self.approve(EMAIL)
        self.pool.users[EMAIL]["Enabled"] = False
        self.assertEqual(self.sign_in()[0], "/sign-in?google=failed")
        self.pool.add(EMAIL, verified="false")
        self.assertEqual(self.sign_in()[0], "/sign-in?google=failed")
        self.pool.add(EMAIL, status="RESET_REQUIRED")
        self.assertEqual(self.sign_in()[0], "/sign-in?google=failed")

    def test_failures_redirect_without_leaking_and_log_only_a_code(self):
        _, query, cookie = self.start()
        self.exchange.side_effect = RuntimeError("token body with resident@gmail.com and one-time-code")
        with self.assertLogs(level="ERROR") as captured:
            page, _ = self.callback({"code": "one-time-code", "state": query["state"]}, cookie)
        self.assertEqual(page, "/sign-in?google=failed")
        self.assertEqual(captured.output, ["ERROR:root:Google sign-in error: RuntimeError"])
        self.limits.side_effect = accounts.Denied(429, "Too many attempts.")
        self.assertEqual(self.callback({"code": "c", "state": query["state"]}, cookie)[0], "/sign-in?google=busy")

    def test_the_callback_only_answers_get_and_other_paths_stay_unknown(self):
        for method, path in (("POST", "/api/auth/google/callback"), ("GET", "/api/auth/google/start"),
                             ("GET", "/api/auth/google"), ("GET", "/api/auth/google/callback/x")):
            event = {"path": path, "httpMethod": method, "body": "{}", "queryStringParameters": None,
                     "headers": {"Content-Type": "application/json", "Origin": self.origin},
                     "requestContext": {"identity": {"sourceIp": "192.0.2.1"}}}
            self.assertEqual(entry.handler(event, None)["statusCode"], 404, (method, path))


class TokenExchange(unittest.TestCase):
    """exchange() itself, with urlopen replaced: what is sent to Google and how its replies are read."""

    CONFIG = (CLIENT_ID, "test-secret-not-real", "https://site.test/api/auth/google/callback")

    def reply(self, claims):
        payload = base64.urlsafe_b64encode(json.dumps(claims).encode()).rstrip(b"=").decode()
        body = Mock()
        body.read.return_value = json.dumps({"id_token": "header." + payload + ".signature"}).encode()
        opened = Mock()
        opened.__enter__ = lambda _self: body
        opened.__exit__ = lambda *_args: False
        return opened

    def test_posts_the_code_with_the_verifier_and_reads_the_claims(self):
        with patch.object(google_signin.urllib.request, "urlopen", return_value=self.reply({"email": EMAIL})) as urlopen:
            claims = google_signin.exchange("one-time-code", "the-verifier", self.CONFIG)
        self.assertEqual(claims, {"email": EMAIL})
        request = urlopen.call_args.args[0]
        self.assertEqual((request.full_url, request.get_method()), ("https://oauth2.googleapis.com/token", "POST"))
        self.assertEqual(dict(urllib.parse.parse_qsl(request.data.decode())), {
            "grant_type": "authorization_code", "code": "one-time-code", "code_verifier": "the-verifier",
            "client_id": CLIENT_ID, "client_secret": "test-secret-not-real", "redirect_uri": self.CONFIG[2]})
        self.assertLessEqual(urlopen.call_args.kwargs["timeout"], 10)

    def test_a_refused_code_is_none_and_a_google_outage_is_an_error(self):
        def error(code):
            return google_signin.urllib.error.HTTPError(google_signin.TOKEN, code, "x", {}, None)

        with patch.object(google_signin.urllib.request, "urlopen", side_effect=error(400)):
            self.assertIsNone(google_signin.exchange("used", "v", self.CONFIG))
        with patch.object(google_signin.urllib.request, "urlopen", side_effect=error(503)):
            with self.assertRaises(google_signin.urllib.error.HTTPError):
                google_signin.exchange("code", "v", self.CONFIG)


if __name__ == "__main__":
    unittest.main()
