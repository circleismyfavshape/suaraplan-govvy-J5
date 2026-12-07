"""Local checks for the Lambda's validation and catalogue loading.

Bedrock is stubbed, so these tests say nothing about how the model classifies.
Run: py -3.13 -m unittest discover -s tests -v
"""
import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backend", "chat"))

import app  # noqa: E402

B13_LINK = "https://www.mbpj.gov.my/sites/default/files/laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf#page=68"
B15_LINK = "https://www.mbpj.gov.my/sites/default/files/laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf#page=72"
B13_CAPTION = "Rajah B1.3| Cadangan Penambahbaikan Jalan dan Simpang dengan rizab 20 meter serta 30 meter di Seksyen 51A"
B15_CAPTION = "Rajah B1.5| Cadangan Laluan Baru Di Seksyen 51A"


def post(messages, model_output):
    app.call_model = lambda _messages: model_output
    event = {"httpMethod": "POST", "body": json.dumps({"messages": messages})}
    response = app.handler(event, None)
    return response["statusCode"], json.loads(response["body"])


def user(text):
    return [{"role": "user", "content": text}]


class CatalogueTests(unittest.TestCase):
    def test_backend_catalogue_is_identical_to_the_evidence_file(self):
        with open(os.path.join(ROOT, "AWS cendi", "suaraplan", "proposals.json"), "rb") as f:
            original = f.read()
        with open(os.path.join(ROOT, "backend", "chat", "proposals.json"), "rb") as f:
            self.assertEqual(f.read(), original)

    def test_map_files_exist_in_frontend(self):
        for pid in app.ALLOWED_IDS:
            card = app._card(pid, "en")
            for key in ("image", "image_preview"):
                self.assertTrue(os.path.isfile(os.path.join(ROOT, "frontend", card[key])), card[key])


class MatchTests(unittest.TestCase):
    def test_b13_references_come_from_catalogue(self):
        status, body = post(
            user("Saya nak tengok cadangan naik taraf simpang sedia ada di Seksyen 51A."),
            {"outcome": "MATCH", "proposal_id": "B1.3", "language": "ms", "reason": "Anda menyebut simpang sedia ada."},
        )
        self.assertEqual(status, 200)
        self.assertEqual(body["outcome"], "MATCH")
        self.assertEqual(len(body["proposals"]), 1)
        card = body["proposals"][0]
        self.assertEqual(card["caption"], B13_CAPTION)
        self.assertEqual(card["printed_page_label"], "D-23")
        self.assertEqual(card["pdf_page"], 68)
        self.assertEqual(card["page_link"], B13_LINK)
        self.assertEqual(card["image"], "images/B1-3_pdfpage68_150dpi.png")
        self.assertEqual(card["reason"], "Anda menyebut simpang sedia ada.")
        self.assertIn("27 Okt 2025", body["historical"])

    def test_b15_english(self):
        _, body = post(
            user("Are they proposing a completely new route in Section 51A?"),
            {"outcome": "MATCH", "proposal_id": "B1.5", "language": "en", "reason": "You asked about a new route."},
        )
        card = body["proposals"][0]
        self.assertEqual(card["caption"], B15_CAPTION)
        self.assertEqual((card["printed_page_label"], card["pdf_page"], card["page_link"]), ("D-27", 72, B15_LINK))
        self.assertEqual(card["summary"], "Proposed NEW routes in Section 51A.")
        self.assertIn(B15_CAPTION, body["text"])
        self.assertIn(B15_LINK, body["text"])

    def test_model_supplied_references_are_ignored(self):
        _, body = post(
            user("new road?"),
            {
                "outcome": "MATCH",
                "proposal_id": "B1.5",
                "language": "en",
                "reason": "ok",
                "page_link": "https://evil.example/plan.pdf#page=1",
                "caption": "Rajah B9.9| Invented",
                "pdf_page": 999,
            },
        )
        card = body["proposals"][0]
        self.assertEqual(card["page_link"], B15_LINK)
        self.assertEqual(card["caption"], B15_CAPTION)
        self.assertNotIn("evil.example", json.dumps(body))
        self.assertNotIn("B9.9", json.dumps(body))

    def test_reason_with_invented_reference_is_dropped(self):
        bad_reasons = [
            "See https://example.com/map for details.",
            "This is on page 99 of the plan.",
            "This is on printed page D-40.",
            "It matches Rajah B2.1 as well.",
            "It matches PJ15, which is being widened.",  # PJ15 belongs to B1.3, not B1.5
            "It will cost RM 5 million.",
            "Construction starts in 2027.",
        ]
        for reason in bad_reasons:
            _, body = post(
                user("new road?"),
                {"outcome": "MATCH", "proposal_id": "B1.5", "language": "en", "reason": reason},
            )
            self.assertNotIn("reason", body["proposals"][0], reason)

    def test_reason_may_name_item_codes_of_its_own_proposal(self):
        _, body = post(
            user("ramp to Federal Highway?"),
            {"outcome": "MATCH", "proposal_id": "B1.5", "language": "en", "reason": "This matches LB06, the ramp towards Klang."},
        )
        self.assertEqual(body["proposals"][0]["reason"], "This matches LB06, the ramp towards Klang.")


class ClarifyTests(unittest.TestCase):
    def test_clarify_selects_nothing(self):
        _, body = post(
            user("Saya dengar jalan dekat Seksyen 51A akan berubah."),
            {"outcome": "CLARIFY", "proposal_id": "B1.5", "language": "ms"},
        )
        self.assertEqual(body["outcome"], "CLARIFY")
        self.assertEqual(body["proposals"], [])
        self.assertEqual(len(body["options"]), 3)
        self.assertIsNone(body["historical"])
        for forbidden in ("Rajah", "mbpj.gov.my", "D-23", "D-27"):
            self.assertNotIn(forbidden, json.dumps(body, ensure_ascii=False))

    def test_road_in_both_proposals_without_a_kind_of_change_is_never_preselected(self):
        _, body = post(
            user("What is happening to Jalan 51A/223?"),
            {"outcome": "MATCH", "proposal_id": "B1.3", "language": "en", "reason": "It is listed as PJ13."},
        )
        self.assertEqual(body["outcome"], "CLARIFY")
        self.assertEqual(body["proposals"], [])
        self.assertEqual(len(body["options"]), 3)

    def test_shared_road_with_a_kind_of_change_still_matches(self):
        for text, pid in [
            ("Is the council planning to widen Jalan 51A/225 and change the traffic lights there?", "B1.3"),
            ("Ada jalan baru dari Jalan 51A/223 ke?", "B1.5"),
            ("Will Jalan 51A/224 be widened?", "B1.3"),  # listed in B1.3 only, so no clarification needed
        ]:
            _, body = post(user(text), {"outcome": "MATCH", "proposal_id": pid, "language": "en"})
            self.assertEqual((body["outcome"], body["proposals"][0]["id"]), ("MATCH", pid), text)

    def test_both_shows_b13_then_b15_with_difference(self):
        messages = [
            {"role": "user", "content": "Saya dengar jalan dekat Seksyen 51A akan berubah."},
            {"role": "assistant", "content": app.TEXT["ms"]["question"]},
            {"role": "user", "content": "Tak pasti."},
        ]
        _, body = post(
            messages,
            {"outcome": "BOTH", "proposal_id": "NONE", "language": "ms", "concern_summary": "jalan di Seksyen 51A yang akan berubah"},
        )
        self.assertEqual([c["id"] for c in body["proposals"]], ["B1.3", "B1.5"])
        self.assertTrue(all(c["difference"] for c in body["proposals"]))
        self.assertIn("jalan di Seksyen 51A yang akan berubah", body["intro"][0])


class ScopeTests(unittest.TestCase):
    def test_out_of_scope_shows_no_proposal(self):
        _, body = post(user("Bila lori sampah datang minggu ini?"), {"outcome": "OUT_OF_SCOPE", "proposal_id": "NONE", "language": "ms"})
        self.assertEqual(body["proposals"], [])
        self.assertIn("dua cadangan jalan di Seksyen 51A", body["intro"][0])

    def test_too_specific_without_location_asks_where(self):
        _, body = post(
            user("Will the pedestrian crossing outside my house be removed?"),
            {"outcome": "TOO_SPECIFIC", "proposal_id": "B1.3", "language": "en"},
        )
        self.assertEqual(body["proposals"], [])
        self.assertIn("cannot establish", body["intro"][0])
        self.assertEqual(body["question"], "Which road or junction in Seksyen 51A is it near?")

    def test_too_specific_with_listed_road_shows_that_proposal_only(self):
        _, body = post(
            user("Will the crossing on Jalan 51A/224 be removed?"),
            {"outcome": "TOO_SPECIFIC", "proposal_id": "NONE", "language": "en"},
        )
        self.assertEqual([c["id"] for c in body["proposals"]], ["B1.3"])
        self.assertIsNone(body["question"])

    def test_too_specific_with_road_in_both_shows_both(self):
        _, body = post(
            user("Will the bus stop on Jalan 51a/223 move?"),
            {"outcome": "TOO_SPECIFIC", "proposal_id": "NONE", "language": "en"},
        )
        self.assertEqual([c["id"] for c in body["proposals"]], ["B1.3", "B1.5"])

    def test_tunnel_uses_fixed_statement(self):
        expected = "The 2025 draft used in this demo does not mention a Smart Tunnel."
        _, body = post(user("Is the Smart Tunnel still in the plan?"), {"outcome": "TUNNEL_NOT_MENTIONED", "proposal_id": "NONE", "language": "en"})
        self.assertEqual(body["intro"][0], expected)
        self.assertEqual([c["id"] for c in body["proposals"]], ["B1.5"])
        # A plain MATCH for a tunnel question is converted to the same statement.
        _, body = post(user("Is the Smart Tunnel still in the plan?"), {"outcome": "MATCH", "proposal_id": "B1.5", "language": "en", "reason": "It is a tunnel."})
        self.assertEqual(body["outcome"], "TUNNEL_NOT_MENTIONED")
        self.assertEqual(body["intro"][0], expected)
        self.assertNotIn("reason", body["proposals"][0])


class InvalidOutputTests(unittest.TestCase):
    def test_invalid_model_output_offers_retry(self):
        invalid = [
            None,
            "B1.3",
            {},
            {"outcome": "APPROVED", "proposal_id": "B1.3", "language": "en"},
            {"outcome": "MATCH", "proposal_id": "B1.4", "language": "en"},
            {"outcome": "MATCH", "proposal_id": "NONE", "language": "en"},
            {"outcome": "MATCH", "language": "en"},
        ]
        for raw in invalid:
            status, body = post(user("jalan baru"), raw)
            self.assertEqual(status, 200)
            self.assertEqual(body["outcome"], "RETRY", raw)
            self.assertEqual(body["proposals"], [])
            self.assertEqual(len(body["options"]), 3)

    def test_unknown_language_defaults_to_malay(self):
        _, body = post(user("51A?"), {"outcome": "CLARIFY", "proposal_id": "NONE", "language": "fr"})
        self.assertEqual(body["language"], "ms")


class LanguageTests(unittest.TestCase):
    def test_language_follows_the_residents_words_not_the_model(self):
        cases = [
            ("What is happening to Jalan 51A/223?", "ms", "en"),  # a road name does not make it Malay
            ("Are they proposing a completely new route in Section 51A?", "ms", "en"),
            ("Ada plan nak buat new road dari Seksyen 51A terus masuk Federal Highway ke?", "en", "ms"),
            ("Maksud saya jalan baru.", "en", "ms"),
            ("Tak pasti.", "en", "ms"),
            ("I'm not sure.", "ms", "en"),
            ("2", "en", "en"),  # no evidence either way: keep the model's answer
        ]
        for text, model_language, expected in cases:
            self.assertEqual(app.detect_language(text, model_language), expected, text)

    def test_reason_not_written_to_the_resident_is_dropped(self):
        bad = [
            ("ms", "The resident asks about a new road, which matches this proposal."),
            ("en", "The resident asks about a new road."),
            ("en", "You asked about a new route (NEW_ROUTES)."),
            ("ms", "You asked about a new road, which matches this."),
        ]
        for language, reason in bad:
            self.assertIsNone(app.clean_reason(reason, "B1.5", language), reason)
        good = 'Anda menyebut "new road" ke Federal Highway, dan ini sepadan dengan LB06.'
        self.assertEqual(app.clean_reason(good, "B1.5", "ms"), good)


class RequestTests(unittest.TestCase):
    def call(self, body):
        app.call_model = lambda _m: self.fail("model must not be called for a bad request")
        response = app.handler({"httpMethod": "POST", "body": body}, None)
        return response["statusCode"]

    def test_bad_requests_return_400(self):
        self.assertEqual(self.call("not json"), 400)
        self.assertEqual(self.call(json.dumps({"messages": []})), 400)
        self.assertEqual(self.call(json.dumps({"messages": user("x" * 4001)})), 400)
        self.assertEqual(self.call(json.dumps({"messages": user("hi") * 11})), 400)
        self.assertEqual(self.call(json.dumps({"messages": [{"role": "system", "content": "hi"}]})), 400)
        self.assertEqual(self.call(json.dumps({"messages": [{"role": "assistant", "content": "hi"}]})), 400)

    def test_history_is_passed_to_the_model_in_order(self):
        seen = {}

        def fake(messages):
            seen["messages"] = messages
            return {"outcome": "MATCH", "proposal_id": "B1.5", "language": "ms"}

        app.call_model = fake
        messages = [
            {"role": "assistant", "content": "opening message"},
            {"role": "user", "content": "Saya dengar jalan dekat Seksyen 51A akan berubah."},
            {"role": "assistant", "content": "question"},
            {"role": "user", "content": "Maksud saya jalan baru."},
        ]
        response = app.handler({"httpMethod": "POST", "body": json.dumps({"messages": messages})}, None)
        self.assertEqual(response["statusCode"], 200)
        self.assertEqual([m["role"] for m in seen["messages"]], ["user", "assistant", "user"])
        self.assertEqual(seen["messages"][0]["content"], "Saya dengar jalan dekat Seksyen 51A akan berubah.")

    def test_model_failure_returns_short_error(self):
        def boom(_messages):
            raise RuntimeError("secret internal detail")

        app.call_model = boom
        response = app.handler({"httpMethod": "POST", "body": json.dumps({"messages": user("jalan baru")})}, None)
        self.assertEqual(response["statusCode"], 502)
        self.assertNotIn("secret internal detail", response["body"])


if __name__ == "__main__":
    unittest.main()
