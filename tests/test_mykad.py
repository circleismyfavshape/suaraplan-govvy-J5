"""Application state, document isolation, and activation use local substitutes only."""
import base64
import json
import os
import struct
import sys
import time
import unittest
import zlib
from unittest.mock import Mock, patch

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(__file__)), "backend", "chat"))
import accounts
import entry
import mykad


def photo():
    header = struct.pack(">IIBBBBB", 960, 600, 8, 2, 0, 0, 0)
    pixels = zlib.compress(bytes((960 * 3 + 1) * 600))
    return (mykad.PNG + mykad.png_chunk(b"IHDR", header) + mykad.png_chunk(b"tEXt", b"private metadata")
            + mykad.png_chunk(b"IDAT", pixels) + mykad.png_chunk(b"IEND", b""))


class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.identity = accounts.digest("user-id")
        self.row = {"id": self.identity, "email": "sample@example.test", "version": "one",
                    "state": "pending", "name": "Sample", "submitted": 100, "expires": time.time() + 600}
        self.auth = {"grant": "g" * 43, "id": self.identity, "version": "one"}
        self.profile = {"role": "applicant", "id": self.identity, "firstName": "Sample",
                        "section": "Other", "email": self.row["email"]}
        self.enterContext(patch.dict(os.environ, DOCUMENT_BUCKET="example", ACTIVATION_POOL="activation", ALLOWED_ORIGIN="https://site.test",
                                     REVIEW_KEY_HASH=accounts.digest("private test key"), REVIEW_PIN_HASH="a" * 64))
        self.enterContext(patch.object(mykad, "trusted", return_value=True))
        sessions = self.enterContext(patch.object(accounts, "table")).return_value
        sessions.get_item.return_value = {"Item": {"expires": time.time() + 300, "session": "session:test"}}
        self.enterContext(patch.object(accounts, "cookie_key", return_value="session:test"))
        self.enterContext(patch.object(accounts, "limit"))
        self.db = self.enterContext(patch.object(mykad, "records")).return_value
        self.db.get_item.return_value = {"Item": self.row}
        self.files = self.enterContext(patch.object(mykad, "storage")).return_value
        self.issue = mykad.send_code
        self.send = self.enterContext(patch.object(mykad, "send_code"))
        self.directory = self.enterContext(patch.object(accounts, "directory")).return_value
        self.enterContext(patch.object(accounts, "client_args", return_value=("activation", {"ClientId": "test", "Username": "approval-user", "SecretHash": "test"})))

    def post(self, role, route, data):
        payload = {"httpMethod": "POST", "path": "/api/" + route, "body": json.dumps(data),
                   "headers": {"Origin": "https://site.test", "Content-Type": "application/json"},
                   "requestContext": {"identity": {"sourceIp": "192.0.2.10"}}}
        with patch.object(accounts, "session", return_value=({**self.profile, "role": role}, "owner")):
            return entry.handler(payload, None)["statusCode"]

    def test_only_officers_with_review_grant_can_open_documents(self):
        for role in ("demo", "applicant", "resident"):
            for route in ("reviews", "document", "decision"):
                self.assertEqual(self.post(role, route, self.auth), 403)
        self.assertEqual(self.post("officer", "document", {}), 403)
        self.files.get_object.assert_not_called()

    def test_applicant_has_no_resident_access(self):
        for route in ("feedback", "chat", "reviews"):
            self.assertEqual(self.post("applicant", route, {}), 403)
        with patch.object(accounts, "start_session") as start:
            result, _ = mykad.begin({"sub": "user-id"}, self.row["email"], {}, {})
            self.assertEqual(result, {"next": "pending"})
            start.assert_not_called()

    def test_only_valid_photos_with_consent_enter_the_queue(self):
        self.db.get_item.return_value = {}
        content = base64.b64encode(photo()).decode()
        self.assertEqual(self.post("applicant", "upload", {"photo": content}), 400)
        self.assertEqual(self.post("demo", "upload", {"consent": True, "photo": content}), 403)
        self.assertEqual(self.post("applicant", "upload", {"consent": True, "photo": "<svg>"}), 400)
        self.files.put_object.assert_not_called()
        self.assertEqual(self.post("applicant", "upload", {"consent": True, "photo": content, "id": "other"}), 200)
        image = self.files.put_object.call_args.kwargs
        self.assertNotIn(b"private metadata", image["Body"])
        self.assertEqual(image["ServerSideEncryption"], "AES256")
        record = self.db.put_item.call_args.kwargs["Item"]
        self.assertEqual(record["id"], self.identity)
        self.assertEqual(record["state"], "pending")
        self.assertNotIn("photo", record)

    def test_only_current_application_can_be_approved(self):
        decision = {**self.auth, "decision": "approved"}
        self.assertEqual(self.post("officer", "decision", decision), 400)
        self.assertEqual(self.post("officer", "decision", {**decision, "checked": True, "version": "old"}), 409)
        self.row["expires"] = 1
        self.assertEqual(self.post("officer", "decision", {**decision, "checked": True}), 409)
        self.send.assert_not_called()
        self.db.put_item.assert_not_called()

    def test_approval_erases_photo_and_requests_a_code_for_the_verified_address(self):
        data = {**self.auth, "decision": "approved", "checked": True, "email": "different@example.test"}
        self.assertEqual(self.post("officer", "decision", data), 200)
        self.files.delete_object.assert_called_once_with(Bucket="example", Key="review/one")
        self.send.assert_called_once_with(self.row["email"])
        outcome = self.db.put_item.call_args.kwargs["Item"]
        self.assertEqual(outcome["state"], "approved")
        self.assertFalse({"email", "name", "version"} & outcome.keys())

    def test_requesting_a_new_photo_grants_no_access(self):
        self.assertEqual(self.post("officer", "decision", {**self.auth, "decision": "retry"}), 200)
        self.assertEqual(self.db.put_item.call_args.kwargs["Item"]["state"], "retry")
        self.send.assert_not_called()
        self.files.delete_object.assert_called_once()

    def test_approval_and_resend_use_exactly_six_digits(self):
        exists = Exception()
        exists.response = {"Error": {"Code": "UsernameExistsException"}}
        self.directory.admin_create_user.side_effect = [{}, exists, {}]
        with patch.object(mykad.secrets, "randbelow", side_effect=[7, 999999]) as random:
            self.issue(self.row["email"])
            self.issue(self.row["email"])
        random.assert_called_with(1_000_000)
        first, _, resend = self.directory.admin_create_user.call_args_list
        self.assertEqual(first.kwargs["TemporaryPassword"], "000007")
        self.assertEqual(resend.kwargs["TemporaryPassword"], "999999")
        self.assertEqual(resend.kwargs["MessageAction"], "RESEND")
        self.assertEqual(first.kwargs["DesiredDeliveryMediums"], ["EMAIL"])
        self.assertEqual(first.kwargs["UserPoolId"], "activation")
        self.assertEqual(first.kwargs["Username"], self.row["email"])
        self.assertEqual(first.kwargs["Username"], resend.kwargs["Username"])

    def test_only_a_six_digit_temporary_credential_can_activate(self):
        self.row["state"] = "approved"
        for invalid in ("123abc", "12345", "1234567", "12 345", "１２３４５６", 123456, None):
            self.assertEqual(self.post("applicant", "activate", {"code": invalid}), 400)
        self.directory.admin_initiate_auth.assert_not_called()
        self.directory.admin_initiate_auth.return_value = {"AuthenticationResult": {}}
        self.assertEqual(self.post("applicant", "activate", {"code": "000007"}), 400)
        self.assertEqual(self.directory.admin_initiate_auth.call_args.kwargs["AuthParameters"]["PASSWORD"], "000007")
        self.db.put_item.assert_not_called()

    def test_activation_needs_approval_and_cognito_confirmation(self):
        self.assertEqual(self.post("applicant", "activate", {"code": "123456"}), 403)
        self.directory.admin_initiate_auth.assert_not_called()
        self.row["state"] = "approved"
        failure = Exception()
        failure.response = {"Error": {"Code": "NotAuthorizedException"}}
        self.directory.admin_initiate_auth.side_effect = failure
        self.assertEqual(self.post("applicant", "activate", {"code": "123456"}), 400)
        self.db.put_item.assert_not_called()
        self.directory.admin_initiate_auth.side_effect = None
        self.directory.admin_initiate_auth.return_value = {"ChallengeName": "NEW_PASSWORD_REQUIRED"}
        with patch.object(accounts, "start_session", return_value=({"role": "resident"}, "cookie")) as start:
            self.assertEqual(self.post("applicant", "activate", {"code": "123456"}), 200)
            self.assertEqual(start.call_args.args[1]["role"], "resident")
            self.assertNotIn("email", start.call_args.args[1])
        self.assertEqual(self.db.put_item.call_args.kwargs["Item"], {"id": self.identity, "state": "active"})
