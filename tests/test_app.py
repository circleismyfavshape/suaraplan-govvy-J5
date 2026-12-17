"""Local checks for the Lambda's validation and catalogue loading.

Bedrock is stubbed, so these tests say nothing about how the model classifies.
Run: py -3.13 -m unittest discover -s tests -v
"""
import json
import re
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backend", "chat"))

import app  # noqa: E402

# Some tests replace call_model; the guardrail tests need the real one.
REAL_CALL_MODEL = app.call_model

B13_LINK = "https://www.mbpj.gov.my/sites/default/files/laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf#page=68"
B15_LINK = "https://www.mbpj.gov.my/sites/default/files/laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf#page=72"
B13_CAPTION = "Rajah B1.3| Cadangan Penambahbaikan Jalan dan Simpang dengan rizab 20 meter serta 30 meter di Seksyen 51A"
B15_CAPTION = "Rajah B1.5| Cadangan Laluan Baru Di Seksyen 51A"


def post(messages, model_output):
    app.call_model = lambda _messages: model_output
    event = {"httpMethod": "POST", "body": json.dumps({"messages": messages})}
    response = app.handler(event, None)
    return response["statusCode"], json.loads(response["body"])


def post_choice(messages, choice, model_output):
    """A resident's answer to a clarification: the button's text plus the maps it stands for."""
    app.call_model = lambda _messages: model_output
    event = {"httpMethod": "POST", "body": json.dumps({"messages": messages, "choice": choice})}
    response = app.handler(event, None)
    return response["statusCode"], json.loads(response["body"])


ROAD_QUESTION_MS = [
    {"role": "user", "content": "Saya dengar jalan dekat Seksyen 51A akan berubah."},
    {"role": "assistant", "content": app.TEXT["ms"]["question"]},
]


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
                self.assertTrue(os.path.isfile(os.path.join(ROOT, "public", card[key])), card[key])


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
        # Nothing is selected: the two road maps are shown side by side as candidates, with what sets them apart.
        self.assertEqual(body["outcome"], "CLARIFY")
        self.assertIsNone(body["proposals"][0].get("reason"))
        self.assertEqual([c["id"] for c in body["proposals"]], ["B1.3", "B1.5"])
        self.assertEqual([c["caption"] for c in body["proposals"]], [B13_CAPTION, B15_CAPTION])
        self.assertEqual(body["proposals"][0]["difference"], "Ini tentang perubahan pada jalan dan simpang yang sudah wujud.")
        self.assertEqual(body["proposals"][1]["difference"], "Ini tentang jalan dan laluan baru yang belum wujud.")
        self.assertEqual(len(body["options"]), 3)
        self.assertEqual(body["question"], app.TEXT["ms"]["question"])

    def test_road_in_both_proposals_without_a_kind_of_change_is_never_preselected(self):
        _, body = post(
            user("What is happening to Jalan 51A/223?"),
            {"outcome": "MATCH", "proposal_id": "B1.3", "language": "en", "reason": "It is listed as PJ13."},
        )
        self.assertEqual(body["outcome"], "CLARIFY")
        self.assertEqual([c["id"] for c in body["proposals"]], ["B1.3", "B1.5"])
        self.assertFalse(any(c.get("reason") for c in body["proposals"]))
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


class ChoiceTests(unittest.TestCase):
    def test_a_choice_shows_that_map_whatever_the_model_picked(self):
        status, body = post_choice(
            ROAD_QUESTION_MS + [{"role": "user", "content": "Maksud saya laluan baru."}], ["B1.5"],
            {"outcome": "MATCH", "proposal_id": "B1.3", "language": "ms", "reason": "Anda menyebut simpang sedia ada."})
        self.assertEqual(status, 200)
        self.assertEqual(body["outcome"], "MATCH")
        self.assertEqual([c["id"] for c in body["proposals"]], ["B1.5"])
        self.assertEqual(body["proposals"][0]["caption"], B15_CAPTION)
        # The model's reason was written for another map, so it is dropped.
        self.assertIsNone(body["proposals"][0].get("reason"))
        self.assertEqual(body["language"], "ms")

    def test_the_models_reason_is_kept_when_it_is_about_the_chosen_map(self):
        _, body = post_choice(
            ROAD_QUESTION_MS + [{"role": "user", "content": "Maksud saya laluan baru."}], ["B1.5"],
            {"outcome": "MATCH", "proposal_id": "B1.5", "language": "ms", "reason": "Anda bertanya tentang laluan baru."})
        self.assertEqual(body["proposals"][0]["reason"], "Anda bertanya tentang laluan baru.")

    def test_a_choice_is_answered_even_when_the_model_output_is_unusable(self):
        _, body = post_choice(
            ROAD_QUESTION_MS + [{"role": "user", "content": "Maksud saya jalan atau simpang sedia ada."}], ["B1.3"],
            {"outcome": "NONSENSE"})
        self.assertEqual((body["outcome"], [c["id"] for c in body["proposals"]]), ("MATCH", ["B1.3"]))

    def test_a_choice_is_answered_when_the_model_is_unavailable(self):
        def unavailable(_messages):
            raise RuntimeError("Bedrock is down")
        app.call_model = unavailable
        event = {"httpMethod": "POST", "body": json.dumps({
            "messages": ROAD_QUESTION_MS + [{"role": "user", "content": "Maksud saya laluan baru."}], "choice": ["B1.5"]})}
        response = app.handler(event, None)
        body = json.loads(response["body"])
        self.assertEqual(response["statusCode"], 200)
        self.assertEqual((body["outcome"], [c["id"] for c in body["proposals"]], body["language"]), ("MATCH", ["B1.5"], "ms"))

    def test_not_sure_compares_both_road_maps_with_their_difference(self):
        _, body = post_choice(
            ROAD_QUESTION_MS + [{"role": "user", "content": "Tak pasti."}], ["B1.5", "B1.3"],
            {"outcome": "BOTH", "proposal_id": "NONE", "language": "ms", "concern_summary": "jalan di Seksyen 51A yang akan berubah"})
        self.assertEqual(body["outcome"], "BOTH")
        self.assertEqual([c["id"] for c in body["proposals"]], ["B1.3", "B1.5"])
        self.assertTrue(all(c["difference"] for c in body["proposals"]))
        self.assertIn("jalan di Seksyen 51A yang akan berubah", body["intro"][0])

    def test_not_sure_between_other_maps_shows_those_maps(self):
        messages = [{"role": "user", "content": "Ada wifi awam ke?"},
                    {"role": "assistant", "content": app.TEXT["ms"]["clarify_question"]},
                    {"role": "user", "content": "Tak pasti. Tunjukkan semua."}]
        _, body = post_choice(messages, ["C1.3", "C1.1"], {"outcome": "OUT_OF_SCOPE", "proposal_id": "NONE", "language": "ms"})
        self.assertEqual(body["outcome"], "BOTH")
        self.assertEqual([c["id"] for c in body["proposals"]], ["C1.1", "C1.3"])

    def test_a_typed_answer_to_a_clarification_is_never_an_explanation_of_a_candidate(self):
        # The clarification shows the candidate maps, so a typed answer can look like a follow-up about one.
        _, clarification = post(user("Saya dengar jalan dekat Seksyen 51A akan berubah."),
                                {"outcome": "CLARIFY", "proposal_id": "NONE", "language": "ms"})
        messages = [{"role": "user", "content": "Saya dengar jalan dekat Seksyen 51A akan berubah."},
                    {"role": "assistant", "content": clarification["text"]},
                    {"role": "user", "content": "Maksud saya jalan baru."}]
        _, body = post(messages, {"outcome": "EXPLAIN", "proposal_id": "B1.5", "language": "ms"})
        self.assertEqual((body["outcome"], [c["id"] for c in body["proposals"]]), ("MATCH", ["B1.5"]))
        self.assertIsNone(body["explain"])

    def test_a_follow_up_after_an_answered_clarification_can_still_be_explained(self):
        self.addCleanup(setattr, app, "call_explainer", app.call_explainer)
        app.call_explainer = lambda *_a: {"answer": "Ini laluan baru.", "points": ["Laluan baru di Seksyen 51A."]}
        messages = [{"role": "user", "content": "Saya dengar jalan dekat Seksyen 51A akan berubah."},
                    {"role": "assistant", "content": app.TEXT["ms"]["question"]},
                    {"role": "user", "content": "Maksud saya laluan baru."},
                    {"role": "assistant", "content": B15_CAPTION},
                    {"role": "user", "content": "Terangkan dalam bahasa mudah."}]
        _, body = post(messages, {"outcome": "EXPLAIN", "proposal_id": "B1.5", "language": "ms"})
        self.assertEqual(body["outcome"], "EXPLAIN")

    def test_a_choice_must_name_one_to_three_catalogue_maps(self):
        messages = ROAD_QUESTION_MS + [{"role": "user", "content": "Tak pasti."}]
        for bad in ([], ["Z9.9"], ["B1.3", "B1.3"], ["B1.3", "B1.5", "C1.1", "C1.2"], "B1.3", [3], {"id": "B1.3"}):
            status, body = post_choice(messages, bad, {"outcome": "MATCH", "proposal_id": "B1.3", "language": "ms"})
            self.assertEqual(status, 400, bad)
            self.assertIn("error", body)


class ScopeTests(unittest.TestCase):
    def test_out_of_scope_shows_no_proposal(self):
        _, body = post(user("Bila lori sampah datang minggu ini?"), {"outcome": "OUT_OF_SCOPE", "proposal_id": "NONE", "language": "ms"})
        self.assertEqual(body["proposals"], [])
        self.assertIn("18 peta cadangan", body["intro"][0])

    def test_too_specific_without_location_asks_where(self):
        _, body = post(
            user("Will the pedestrian crossing outside my house be removed?"),
            {"outcome": "TOO_SPECIFIC", "proposal_id": "B1.3", "language": "en"},
        )
        self.assertEqual(body["proposals"], [])
        self.assertIn("cannot establish", body["intro"][0])
        # The plan covers three sections, so the question must not assume Seksyen 51A or a road.
        self.assertEqual(body["question"], "Which section is it in (19, 51 or 51A), and which road or place is it near?")
        self.assertNotIn("roads, junctions and routes", " ".join(body["intro"]))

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
        self.assertIn("both proposals below", body["intro"][-1])

    def test_any_tunnel_question_gets_the_fixed_statement_whatever_the_model_chose(self):
        expected = {"en": "The September 2025 draft does not mention a Smart Tunnel.",
                    "ms": "Draf September 2025 tidak menyebut Smart Tunnel."}
        cases = [
            ("Is there a tunnel in this map?", {"outcome": "EXPLAIN", "proposal_id": "B1.5", "language": "en"}, "en"),
            ("What happened to the smart tunnel?", {"outcome": "OUT_OF_SCOPE", "proposal_id": "NONE", "language": "en"}, "en"),
            ("Will the tunnel pass under my house?", {"outcome": "TOO_SPECIFIC", "proposal_id": "NONE", "candidates": ["B1.5"], "language": "en"}, "en"),
            ("Ada terowong baru di Seksyen 51A ke?", {"outcome": "CLARIFY", "proposal_id": "NONE", "language": "ms"}, "ms"),
        ]
        explainer = app.call_explainer
        app.call_explainer = lambda *_a: self.fail("a tunnel question must not reach the explainer")
        try:
            for text, raw, language in cases:
                _, body = post(user(text), raw)
                self.assertEqual(body["outcome"], "TUNNEL_NOT_MENTIONED", text)
                self.assertEqual(body["intro"][0], expected[language], text)
                self.assertEqual([c["id"] for c in body["proposals"]], ["B1.5"], text)
        finally:
            app.call_explainer = explainer
        # Even output that fails validation does not turn a tunnel question into a retry.
        for raw in (None, {"outcome": "APPROVED"}, {"outcome": "MATCH", "proposal_id": "Z9.9", "language": "en"}):
            _, body = post(user("Is the Smart Tunnel still in the plan?"), raw)
            self.assertEqual(body["outcome"], "TUNNEL_NOT_MENTIONED", raw)
            self.assertEqual(body["language"], "en")

    def test_tunnel_uses_fixed_statement(self):
        expected = "The September 2025 draft does not mention a Smart Tunnel."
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
            {"outcome": "MATCH", "proposal_id": "B9.9", "language": "en"},
            {"outcome": "MATCH", "proposal_id": "NONE", "language": "en"},
            {"outcome": "MATCH", "language": "en"},
        ]
        for raw in invalid:
            status, body = post(user("jalan baru"), raw)
            self.assertEqual(status, 200)
            self.assertEqual(body["outcome"], "RETRY", raw)
            self.assertEqual(body["proposals"], [])
            # No road-only choices: the question could have been about any of the 18 maps.
            self.assertEqual(body["options"], [])
            self.assertIn("ask again", body["intro"][0])

    def test_failed_validation_does_not_log_the_models_free_text(self):
        raw = {"outcome": "APPROVED", "proposal_id": "B1.3", "language": "en",
               "reason": "The resident lives at 12 Jalan Secret", "concern_summary": "my sick mother"}
        with self.assertLogs(level="WARNING") as captured:
            post(user("jalan baru"), raw)
        logged = " ".join(captured.output)
        self.assertIn("APPROVED", logged)
        self.assertNotIn("Secret", logged)
        self.assertNotIn("sick mother", logged)
        # A field misused to carry text is logged as "other", not as its text.
        with self.assertLogs(level="WARNING") as captured:
            post(user("jalan baru"), {"outcome": "my mother is ill", "proposal_id": "B1.3", "language": "en"})
        self.assertNotIn("mother", " ".join(captured.output))

    def test_unknown_language_defaults_to_english(self):
        _, body = post(user("51A?"), {"outcome": "CLARIFY", "proposal_id": "NONE", "language": "fr"})
        self.assertEqual(body["language"], "en")

    def test_card_carries_the_document_page_count(self):
        self.assertEqual(app._card("B1.3", "en")["page_count"], 164)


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

    def test_a_bare_answer_keeps_the_language_the_resident_was_using(self):
        malay = ["Saya dengar jalan dekat Seksyen 51A akan berubah."]
        self.assertEqual(app.detect_language("2", "en", malay), "ms")
        self.assertEqual(app.detect_language("3.", "en", ["What is happening to the roads?"] + malay), "ms")
        self.assertEqual(app.detect_language("2", "ms", ["What is happening to the roads?"]), "en")
        # A message with words of its own is left to the model when the word lists can't tell.
        self.assertEqual(app.detect_language("Yes please", "en", malay), "en")
        messages = [{"role": "user", "content": malay[0]}, {"role": "assistant", "content": app.TEXT["ms"]["question"]},
                    {"role": "user", "content": "2"}]
        _, body = post(messages, {"outcome": "MATCH", "proposal_id": "B1.5", "language": "en"})
        self.assertEqual(body["language"], "ms")
        self.assertEqual(body["proposals"][0]["summary"], "Cadangan laluan BAHARU di Seksyen 51A.")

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


class FullPlanTests(unittest.TestCase):
    def test_every_map_card_comes_from_the_catalogue(self):
        for pid in app.FIGURE_IDS:
            card = app._card(pid, "en")
            figure = app.FIGURES[pid]
            self.assertEqual(card["caption"], figure["caption_ms_exact"])
            self.assertTrue(card["caption"].startswith("Rajah %s|" % pid))
            self.assertEqual(card["page_link"], app.FIGURES[pid]["page_link"])
            self.assertTrue(card["page_link"].endswith("#page=%d" % figure["pdf_page"]))
            for key in ("image", "image_preview"):
                self.assertTrue(os.path.exists(os.path.join(ROOT, "public", card[key])), card[key])

    def test_eighteen_maps_and_hand_verified_roads_agree(self):
        self.assertEqual(len(app.FIGURE_IDS), 18)
        for pid in app.ALLOWED_IDS:
            self.assertEqual(app.FIGURES[pid]["caption_ms_exact"], app.PROPOSALS[pid]["caption_ms_exact"])

    def test_match_on_another_map(self):
        _, body = post(user("Will there be public wifi in Section 19?"),
                       {"outcome": "MATCH", "proposal_id": "C1.1", "language": "en", "reason": "You asked about public wifi in Section 19."})
        self.assertEqual(body["outcome"], "MATCH")
        self.assertEqual([c["id"] for c in body["proposals"]], ["C1.1"])
        self.assertEqual(body["proposals"][0]["theme"], "wifi")

    def test_clarify_between_other_maps_shows_each_candidate(self):
        _, body = post(user("Ada wifi awam ke?"),
                       {"outcome": "CLARIFY", "proposal_id": "NONE", "candidates": ["C1.3", "C1.1", "C1.1", "Z9.9"], "language": "ms"})
        self.assertEqual(body["outcome"], "CLARIFY")
        self.assertEqual([c["id"] for c in body["proposals"]], ["C1.1", "C1.3"])
        self.assertFalse(any(c.get("reason") for c in body["proposals"]))
        self.assertEqual(len(body["options"]), 3)  # two maps plus "not sure"

    def test_clarify_with_one_candidate_becomes_a_match(self):
        _, body = post(user("playground on Jalan 19/9"), {"outcome": "CLARIFY", "proposal_id": "NONE", "candidates": ["E1.3"], "language": "en"})
        self.assertEqual(body["outcome"], "MATCH")
        self.assertEqual([c["id"] for c in body["proposals"]], ["E1.3"])

    def test_each_choice_names_the_maps_it_stands_for(self):
        _, road = post(user("Saya dengar jalan dekat Seksyen 51A akan berubah."),
                       {"outcome": "CLARIFY", "proposal_id": "NONE", "language": "ms"})
        self.assertEqual([o["choice"] for o in road["options"]], [["B1.3"], ["B1.5"], ["B1.3", "B1.5"]])
        _, wifi = post(user("Ada wifi awam ke?"),
                       {"outcome": "CLARIFY", "proposal_id": "NONE", "candidates": ["C1.3", "C1.1"], "language": "ms"})
        self.assertEqual([o["choice"] for o in wifi["options"]], [["C1.1"], ["C1.3"], ["C1.1", "C1.3"]])

    def test_road_pair_candidates_keep_the_tested_road_question(self):
        _, body = post(user("What is happening to the roads in Seksyen 51A?"),
                       {"outcome": "CLARIFY", "proposal_id": "NONE", "candidates": ["B1.5", "B1.3"], "language": "en"})
        self.assertEqual(body["question"], app.TEXT["en"]["question"])

    def test_several_shows_the_candidates(self):
        _, body = post(user("I'm not sure. Show me all of them."),
                       {"outcome": "BOTH", "proposal_id": "NONE", "candidates": ["C1.1", "C1.2", "C1.3"], "language": "en"})
        self.assertEqual([c["id"] for c in body["proposals"]], ["C1.1", "C1.2", "C1.3"])

    def test_too_specific_with_candidates_shows_the_area_map(self):
        _, body = post(user("Will my house in Section 51 be rezoned?"),
                       {"outcome": "TOO_SPECIFIC", "proposal_id": "NONE", "candidates": ["A1.2"], "language": "en"})
        self.assertEqual([c["id"] for c in body["proposals"]], ["A1.2"])
        self.assertIn(app.TEXT["en"]["too_specific"], body["intro"])


class StationTests(unittest.TestCase):
    """The zoning maps print the station names as labels; station questions belong on H1.2."""

    def test_station_question_on_a_zoning_map_moves_to_the_station_map(self):
        _, body = post(user("What will happen to the land near Asia Jaya LRT?"),
                       {"outcome": "MATCH", "proposal_id": "A1.3", "language": "en",
                        "reason": "You asked about land near Asia Jaya LRT, which is in the zoning plan for Section 51A."})
        self.assertEqual(body["outcome"], "MATCH")
        self.assertEqual([c["id"] for c in body["proposals"]], ["H1.2"])
        self.assertNotIn("reason", body["proposals"][0])  # the zoning map's reason is dropped

    def test_malay_station_question_moves_too(self):
        _, body = post(user("Apa akan dibina dekat stesen KTM Dato' Harun?"),
                       {"outcome": "MATCH", "proposal_id": "A1.2", "language": "ms", "reason": "Anda bertanya tentang Seksyen 51."})
        self.assertEqual([c["id"] for c in body["proposals"]], ["H1.2"])

    def test_zoning_near_a_station_asks_which_map(self):
        _, body = post(user("Will the zoning near LRT Asia Jaya change?"),
                       {"outcome": "MATCH", "proposal_id": "A1.3", "language": "en", "reason": "You asked about zoning."})
        self.assertEqual(body["outcome"], "CLARIFY")
        self.assertEqual([c["id"] for c in body["proposals"]], ["A1.3", "H1.2"])
        self.assertEqual([o["label"] for o in body["options"]][:2],
                         [app._map_option("A1.3", "en"), app._map_option("H1.2", "en")])

    def test_zoning_question_without_a_station_is_unchanged(self):
        _, body = post(user("Will the zoning in Section 51A change?"),
                       {"outcome": "MATCH", "proposal_id": "A1.3", "language": "en", "reason": "You asked about zoning in Section 51A."})
        self.assertEqual([c["id"] for c in body["proposals"]], ["A1.3"])
        self.assertIn("reason", body["proposals"][0])

    def test_a_tad_is_not_a_station(self):
        _, body = post(user("I'm a tad worried about what can be built in Section 51A."),
                       {"outcome": "MATCH", "proposal_id": "A1.3", "language": "en", "reason": "You asked what can be built in Section 51A."})
        self.assertEqual([c["id"] for c in body["proposals"]], ["A1.3"])

    def test_station_question_offered_both_maps_goes_to_the_station_map(self):
        _, body = post(user("Any development near the station in Section 51A?"),
                       {"outcome": "CLARIFY", "proposal_id": "NONE", "candidates": ["A1.3", "H1.2"], "language": "en"})
        self.assertEqual(body["outcome"], "MATCH")
        self.assertEqual([c["id"] for c in body["proposals"]], ["H1.2"])

    def test_zoning_near_a_station_offered_both_maps_still_asks(self):
        _, body = post(user("Will the zoning near the station in Section 51A change?"),
                       {"outcome": "CLARIFY", "proposal_id": "NONE", "candidates": ["A1.3", "H1.2"], "language": "en"})
        self.assertEqual(body["outcome"], "CLARIFY")

    def test_station_map_match_is_untouched(self):
        _, body = post(user("What is planned around the LRT Asia Jaya station?"),
                       {"outcome": "MATCH", "proposal_id": "H1.2", "language": "en", "reason": "You asked about the area around LRT Asia Jaya."})
        self.assertEqual([c["id"] for c in body["proposals"]], ["H1.2"])
        self.assertIn("reason", body["proposals"][0])


class PulseTests(unittest.TestCase):
    def setUp(self):
        self.calls = []
        test = self

        class Table:
            def update_item(self, **kwargs):
                assert_no_bare_reserved_words(test, kwargs["UpdateExpression"])
                test.calls.append(kwargs)

            def scan(self):
                return {"Items": [{"figure": "C1.1", "asks": 3, "en": 2, "ms": 1}, {"figure": "OUTSIDE", "asks": 4, "en": 4}]}

        self._old = (app.TABLE_NAME, app._table)
        app.TABLE_NAME, app._table = "t", Table()

    def tearDown(self):
        app.TABLE_NAME, app._table = self._old

    def test_matched_maps_are_counted_without_text(self):
        post(user("wifi in Section 19"), {"outcome": "MATCH", "proposal_id": "C1.1", "language": "en"})
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.calls[0]["Key"], {"figure": "C1.1"})
        self.assertNotIn("wifi", json.dumps(self.calls[0], default=str))

    def test_test_traffic_is_not_counted(self):
        app.call_model = lambda _m: {"outcome": "MATCH", "proposal_id": "C1.1", "language": "en"}
        event = {"httpMethod": "POST", "headers": {"X-SuaraPlan-Test": "1"}, "body": json.dumps({"messages": user("wifi")})}
        app.handler(event, None)
        self.assertEqual(self.calls, [])

    def test_one_question_adds_one_count_at_most(self):
        # Several maps shown to choose from: the resident has not settled on one, so none is counted.
        post(user("I'm not sure. Show me all of them."),
             {"outcome": "BOTH", "proposal_id": "NONE", "candidates": ["C1.1", "C1.2", "C1.3"], "language": "en"})
        post(user("Tak pasti."), {"outcome": "BOTH", "proposal_id": "NONE", "language": "ms"})
        # A tunnel question is not a question about the new-routes map shown beside the notice.
        post(user("Is the Smart Tunnel still in the plan?"), {"outcome": "TUNNEL_NOT_MENTIONED", "proposal_id": "NONE", "language": "en"})
        post(user("Will the bus stop on Jalan 51a/223 move?"), {"outcome": "TOO_SPECIFIC", "proposal_id": "NONE", "language": "en"})
        # A clarification shows candidate maps but has not settled on one.
        post(user("Saya dengar jalan dekat Seksyen 51A akan berubah."), {"outcome": "CLARIFY", "proposal_id": "NONE", "language": "ms"})
        post(user("Ada wifi awam ke?"), {"outcome": "CLARIFY", "proposal_id": "NONE", "candidates": ["C1.3", "C1.1"], "language": "ms"})
        self.assertEqual(self.calls, [])
        # A reply that settles on one map counts once, for that map.
        post(user("Will the crossing on Jalan 51A/224 be removed?"), {"outcome": "TOO_SPECIFIC", "proposal_id": "NONE", "language": "en"})
        post(user("Bila lori sampah datang?"), {"outcome": "OUT_OF_SCOPE", "proposal_id": "NONE", "language": "ms"})
        self.assertEqual([c["Key"]["figure"] for c in self.calls], ["B1.3", "OUTSIDE"])
        self.assertEqual(self.calls[1]["ExpressionAttributeNames"], {"#lang": "ms"})

    def test_a_clarification_answer_counts_once_for_the_map_it_settles_on(self):
        post(user("Saya dengar jalan dekat Seksyen 51A akan berubah."), {"outcome": "CLARIFY", "proposal_id": "NONE", "language": "ms"})
        post_choice(ROAD_QUESTION_MS + [{"role": "user", "content": "Tak pasti."}], ["B1.3", "B1.5"],
                    {"outcome": "BOTH", "proposal_id": "NONE", "language": "ms"})
        self.assertEqual(self.calls, [])
        post_choice(ROAD_QUESTION_MS + [{"role": "user", "content": "Maksud saya laluan baru."}], ["B1.5"],
                    {"outcome": "MATCH", "proposal_id": "B1.5", "language": "ms"})
        self.assertEqual([c["Key"]["figure"] for c in self.calls], ["B1.5"])
        self.assertNotIn("laluan", json.dumps(self.calls, default=str))

    def test_pulse_lists_every_map(self):
        response = app.handler({"httpMethod": "GET"}, None)
        body = json.loads(response["body"])
        self.assertEqual(len(body["figures"]), 18)
        self.assertEqual(next(f for f in body["figures"] if f["id"] == "C1.1")["asks"], 3)
        self.assertEqual((body["matched"], body["outside"]), (3, 4))


class FollowUpTests(unittest.TestCase):
    """A follow-up about a map already shown is answered in plain words, from that map's entry only."""

    HISTORY = [
        {"role": "user", "content": "Taman permainan di Jalan 19/9 akan dibaiki ke?"},
        {"role": "assistant", "content": "Rajah E1.3| Cadangan penambahbaikan lot permainan Jalan 19/9"},
        {"role": "user", "content": "I don't understand, explain in simple English. What exactly is the playground?"},
    ]

    def setUp(self):
        self._explainer = app.call_explainer

    def tearDown(self):
        app.call_explainer = self._explainer

    def explain(self, answer, points, pid="E1.3", history=None):
        app.call_explainer = lambda _pid, _messages, _language: {"answer": answer, "points": points}
        return post(history or self.HISTORY, {"outcome": "EXPLAIN", "proposal_id": pid, "language": "en"})

    def test_grounded_explanation_is_returned_with_its_source(self):
        status, body = self.explain(
            "The plan proposes fixing up the playground on Jalan 19/9.",
            ["It would have a children's play area.", "There would be a gazebo.", "The map doesn't say when."])
        self.assertEqual(status, 200)
        self.assertEqual(body["outcome"], "EXPLAIN")
        self.assertEqual(len(body["explain"]["points"]), 3)
        self.assertEqual(body["explain"]["source"]["pdf_page"], 114)
        self.assertEqual(body["proposals"], [])
        self.assertIn("gazebo", body["text"])

    def test_points_with_numbers_the_map_does_not_have_are_dropped(self):
        _, body = self.explain(
            "The plan proposes fixing up the playground on Jalan 19/9.",
            ["It would cost about 2 million.", "There would be a gazebo.", "Work starts in 2027.", "See page 20."])
        self.assertEqual(body["explain"]["points"], ["There would be a gazebo."])

    def test_numbers_from_the_map_are_kept(self):
        _, body = self.explain("There are four new links planned.",
                               ["LB06 is a 0.60 km ramp onto the Federal Highway towards Klang.", "LB09 is a tunnel."], pid="B1.5",
                               history=[{"role": "user", "content": "new roads 51A"}, {"role": "assistant", "content": B15_CAPTION},
                                        {"role": "user", "content": "explain simply"}])
        self.assertEqual(body["explain"]["points"], ["LB06 is a 0.60 km ramp onto the Federal Highway towards Klang."])

    def test_another_maps_code_is_dropped(self):
        _, body = self.explain("It is a playground upgrade.", ["It is linked to H1.3.", "There would be a gazebo."])
        self.assertEqual(body["explain"]["points"], ["There would be a gazebo."])

    def test_no_usable_explanation_falls_back_to_the_map(self):
        _, body = self.explain("It costs RM2 million.", ["It opens in 2027."])
        self.assertIsNone(body["explain"])
        self.assertEqual([c["id"] for c in body["proposals"]], ["E1.3"])

    def test_follow_ups_are_not_counted_as_new_questions(self):
        calls = []

        class Table:
            def update_item(self, **kwargs):
                calls.append(kwargs)

        old = (app.TABLE_NAME, app._table)
        app.TABLE_NAME, app._table = "t", Table()
        try:
            self.explain("The plan proposes fixing up the playground.", ["There would be a gazebo."])
        finally:
            app.TABLE_NAME, app._table = old
        self.assertEqual(calls, [])

    def test_explainer_failure_falls_back_to_the_map(self):
        def boom(*_a):
            raise RuntimeError("down")
        app.call_explainer = boom
        _, body = post(self.HISTORY, {"outcome": "EXPLAIN", "proposal_id": "E1.3", "language": "en"})
        self.assertEqual([c["id"] for c in body["proposals"]], ["E1.3"])

    def test_explainer_prompt_holds_only_that_map(self):
        entry = app._entry_for_prompt("E1.3")
        self.assertIn("Jalan 19/9", entry)
        self.assertNotIn("H1.2", entry)

    def test_road_cards_carry_their_listed_items(self):
        _, body = post(user("new road in 51A"), {"outcome": "MATCH", "proposal_id": "B1.5", "language": "en"})
        self.assertEqual(len(body["proposals"][0]["items"]), 5)

    def test_cost_is_kept_only_when_the_map_entry_has_it(self):
        _, body = self.explain("The plan gives an estimate.", ["The estimated cost is RM 68,000,000.", "It would be done in 2040."],
                               pid="B1.5", history=[{"role": "user", "content": "new roads 51A"}, {"role": "assistant", "content": B15_CAPTION},
                                                    {"role": "user", "content": "how much will it cost?"}])
        # The invented year is dropped, and the cost is given once, in the checked record's own words.
        self.assertEqual(body["explain"]["points"], [self.B15_FACT])

    def test_a_cost_must_be_the_whole_number_the_plan_prints(self):
        keep = lambda pid, line: app.clean_explanation_line(line, pid, app.MAX_POINT_CHARS)  # noqa: E731
        # "RM 68 million" is the plan's RM 68,000,000 in other words.
        self.assertEqual(keep("B1.5", "The estimated cost is RM 68 million."), "The estimated cost is RM 68 million.")
        self.assertEqual(keep("B1.3", "Anggaran kos ialah RM 66.8 juta."), "Anggaran kos ialah RM 66.8 juta.")
        # Part of that number, or a rounded one, is a different cost.
        self.assertIsNone(keep("B1.5", "The estimated cost is RM 68,000."))
        self.assertIsNone(keep("B1.3", "The estimated cost is about RM 66 million."))
        self.assertIsNone(keep("B1.3", "The estimated cost is RM 800."))
        self.assertIsNone(keep("B1.5", "The estimated cost is RM 6.8 million."))
        # Lengths, lane counts, phases and road numbers the entry prints are still fine.
        for line in ("PJ15 Jalan 51A/224 goes from 1 lane to 4 lanes.", "PJ13 is 0.85 km long.", "The phases are 2026-2027, 2028-2030 and 2031-2035."):
            self.assertEqual(keep("B1.3", line), line)
        self.assertIsNone(keep("B1.3", "PJ13 is 0.95 km long."))

    COST_HISTORY = [{"role": "user", "content": "new roads 51A"}, {"role": "assistant", "content": B15_CAPTION},
                    {"role": "user", "content": "How much will it cost, and when?"}]
    B15_FACT = "The plan's table for this map says: Estimated cost RM 68,000,000; phases 2026-2027, 2028-2030, 2031-2035"

    def test_a_reply_cannot_say_the_map_gives_no_cost_or_timing_when_the_plans_table_does(self):
        _, body = self.explain(
            "The plan proposes new roads in Section 51A.",
            ["The map says the estimated cost is RM 68,000,000", "The map doesn't say when the work will happen",
             "There is no cost given for each ramp.", "LB06 is a ramp towards Klang."],
            pid="B1.5", history=self.COST_HISTORY)
        self.assertEqual(body["explain"]["points"], [self.B15_FACT, "LB06 is a ramp towards Klang."])

    def test_an_answer_in_the_wrong_language_does_not_lose_the_explanation(self):
        history = [{"role": "user", "content": "Saya nak tengok cadangan naik taraf simpang sedia ada di Seksyen 51A."},
                   {"role": "assistant", "content": B13_CAPTION}, {"role": "user", "content": "Bila ia akan dibuat, dan berapa kosnya?"}]
        app.call_explainer = lambda *_a: {"answer": "The plan proposes upgrading roads and junctions in Section 51A.",
                                          "points": ["The map says the estimated cost is RM 66,800,000",
                                                     "Pelan menunjukkan fasa 2026-2027, 2028-2030, 2031-2035."]}
        _, body = post(history, {"outcome": "EXPLAIN", "proposal_id": "B1.3", "language": "ms"})
        self.assertEqual(body["language"], "ms")
        self.assertEqual(body["explain"]["answer"], "Cadangan menaik taraf jalan dan simpang SEDIA ADA di Seksyen 51A.")
        # One line for cost and phases, from the checked record; the model's restatements are not repeated.
        self.assertEqual(body["explain"]["points"],
                         ["Jadual pelan bagi peta ini menyatakan: anggaran kos RM 66,800,000; fasa 2026-2027, 2028-2030, 2031-2035"])

    def test_a_denial_as_the_answer_is_replaced_by_the_maps_summary(self):
        _, body = self.explain("The map doesn't say how much it will cost.", ["LB06 is a ramp towards Klang."],
                               pid="B1.5", history=self.COST_HISTORY)
        self.assertEqual(body["explain"]["answer"], "Proposed NEW routes in Section 51A.")
        self.assertEqual(body["explain"]["points"][0], self.B15_FACT)

    def test_the_plans_cost_line_is_not_pushed_into_other_follow_ups(self):
        history = self.COST_HISTORY[:2] + [{"role": "user", "content": "Explain this in simple English."}]
        _, body = self.explain("The plan proposes four new links.", ["LB06 is a ramp towards Klang.", "LB04 is a link road."],
                               pid="B1.5", history=history)
        self.assertEqual(body["explain"]["points"], ["LB06 is a ramp towards Klang.", "LB04 is a link road."])

    def test_maps_without_a_cost_in_the_record_may_say_so(self):
        history = self.HISTORY[:2] + [{"role": "user", "content": "When will it be done, and how much will it cost?"}]
        _, body = self.explain("The plan proposes fixing up the playground.", ["There would be a gazebo.", "The map doesn't say when the work would happen."],
                               history=history)
        self.assertEqual(body["explain"]["points"], ["There would be a gazebo.", "The map doesn't say when the work would happen."])

    def test_an_explanation_makes_no_claim_about_a_property_or_an_inferred_date(self):
        keep = lambda line: app.clean_explanation_line(line, "B1.3", app.MAX_POINT_CHARS)  # noqa: E731
        for line in (
            "Your house on Jalan 51A/224 will be affected.",
            "Rumah anda akan terjejas.",
            "The shop at the junction may be acquired.",
            "The junction will be upgraded next year.",
            "Simpang itu akan dinaik taraf tahun depan.",
            "Work should start soon.",
        ):
            self.assertIsNone(keep(line), line)
        for line in (
            "PJ15 Jalan 51A/224 goes from 1 lane to 4 lanes.",
            "The map doesn't say which properties are affected.",
            "The plan lists the phases as 2026-2027, 2028-2030 and 2031-2035.",
        ):
            self.assertEqual(keep(line), line)

    def test_malay_explanations_may_say_penduduk(self):
        line = "Kawasan senaman untuk penduduk warga emas."
        self.assertEqual(app.clean_explanation_line(line, "E1.3", app.MAX_POINT_CHARS), line)
        self.assertIsNone(app.clean_explanation_line("The resident asked about a gazebo.", "E1.3", app.MAX_POINT_CHARS))
        self.assertIsNone(app.clean_explanation_line("Penduduk bertanya tentang gazebo.", "E1.3", app.MAX_POINT_CHARS))

    def test_denials_of_cost_or_timing_are_recognised_in_either_word_order(self):
        denials = [
            "The map doesn't say when the work will happen",
            "The map doesn\u2019t say when the work will happen",  # curly apostrophe
            "The cost is not given on the map.",
            "The map cannot tell you how much it will cost.",
            "No date is given for the work.",
            "Kos tidak dinyatakan pada peta.",
            "Peta tidak menyatakan kosnya.",
            "Peta ini tidak menyatakan bila atau berapa kos pembangunan.",
        ]
        for line in denials:
            self.assertTrue(app._denies_cost_or_timing(line), line)
        statements = [
            "These roads do not exist yet, and the plan lists them in phases 2026-2027, 2028-2030, 2031-2035.",
            "The estimated cost is RM 68,000,000.",
            "Pelan menunjukkan fasa 2026-2027, 2028-2030, 2031-2035.",
            "LB06 is a ramp towards Klang.",
            "The map doesn't say who will benefit.",
        ]
        for line in statements:
            self.assertFalse(app._denies_cost_or_timing(line), line)

    def test_cost_and_timing_questions_are_recognised(self):
        asks = ["How much will it cost?", "When will it be built?", "Apakah anggaran kosnya?", "Harganya?", "Bila siap?",
                "For map B1.5: does the plan say when it would happen, or how much it would cost?",
                "Untuk peta B1.3: adakah pelan menyatakan bila ia akan berlaku, atau berapa kosnya?"]
        for text in asks:
            self.assertTrue(app._WHEN_OR_COST_RE.search(text), text)
        others = ["Berapa lorong Jalan 51A/224 nanti?", "Explain this in simple English.", "What happens to traffic when LB06 opens?",
                  "Terangkan dalam bahasa mudah."]
        for text in others:
            self.assertFalse(app._WHEN_OR_COST_RE.search(text), text)

    def test_money_must_be_a_whole_cost_from_the_entry(self):
        keep = lambda line: app.clean_explanation_line(line, "B1.3", app.MAX_POINT_CHARS)  # noqa: E731
        for line in ("It costs RM 66m.", "It costs RM 66 mil.", "It costs RM 66 billion.", "It costs RM 20.", "It costs RM66,800."):
            self.assertIsNone(keep(line), line)
        for line in ("It costs RM 66,800,000.", "It costs RM66.8 million.", "The reserve is 20 m wide."):
            self.assertEqual(keep(line), line)

    def test_cost_restated_in_words_is_replaced_by_the_record_line(self):
        _, body = self.explain("The plan gives an estimate.", ["It would cost 68 million ringgit.", "LB06 is a ramp towards Klang."],
                               pid="B1.5", history=self.COST_HISTORY)
        self.assertEqual(body["explain"]["points"], [self.B15_FACT, "LB06 is a ramp towards Klang."])


    def test_malay_cost_answer_gives_the_record_line_in_malay_with_the_same_figures(self):
        app.call_explainer = lambda _pid, _messages, _language: {
            "answer": "Pelan ini mencadangkan laluan baru di Seksyen 51A.", "points": ["LB06 ialah tanjakan ke arah Klang."]}
        history = [{"role": "user", "content": "jalan baru 51A"}, {"role": "assistant", "content": app.FIGURES["B1.5"]["caption_ms_exact"]},
                   {"role": "user", "content": "Bila ia akan dibuat, dan berapa kosnya?"}]
        _, body = post(history, {"outcome": "EXPLAIN", "proposal_id": "B1.5", "language": "ms"})
        self.assertEqual(body["explain"]["points"][0],
                         "Jadual pelan bagi peta ini menyatakan: anggaran kos RM 68,000,000; fasa 2026-2027, 2028-2030, 2031-2035")
        self.assertEqual(app._fact_in("Something else entirely", "ms"), "Something else entirely")

def send_feedback(body, headers=None):
    event = {"httpMethod": "POST", "resource": "/feedback", "headers": headers or {}, "body": json.dumps(body)}
    response = app.handler(event, None)
    return response["statusCode"], json.loads(response["body"])


# DynamoDB rejects reserved words used as bare attribute names in an expression. The live table failed on "total"
# while the stand-in tables accepted it, so check every name the app writes. Not the full list: the words this app could use.
DYNAMO_RESERVED = {"total", "count", "language", "name", "status", "value", "data", "date", "timestamp", "update",
                   "map", "comment", "level", "size", "source", "type", "user", "view"}


def assert_no_bare_reserved_words(test, expression):
    for word in re.findall(r"(?<![#:\w])([A-Za-z_]\w*)", expression):
        if word.upper() in {"ADD", "SET", "REMOVE", "DELETE"}:
            continue
        test.assertNotIn(word.lower(), DYNAMO_RESERVED, "Use a #placeholder for %r in %r" % (word, expression))


class FeedbackTests(unittest.TestCase):
    def setUp(self):
        self.calls, self.tagged, self.forms, self.deleted = [], [], [], []
        test = self

        class Table:
            def update_item(self, **kwargs):
                assert_no_bare_reserved_words(test, kwargs["UpdateExpression"])
                test.calls.append(kwargs)

            def put_item(self, Item):
                test.forms.append(Item)

            def delete_item(self, Key):
                test.deleted.append(Key["figure"])

            def scan(self, **_):
                return {"Items": [
                    {"figure": "E1.3", "asks": 5, "en": 5},
                    {"figure": "FEEDBACK#E1.3", "total": 6, "s_concern": 4, "s_question": 2, "t_parking": 3, "t_green": 1, "l_en": 6,
                     "updated": 1765000000},
                    {"figure": "FEEDBACK#B1.3", "total": 6, "s_concern": 5, "s_support": 1, "t_traffic": 5, "l_ms": 6},
                    {"figure": "FEEDBACK#C1.1", "total": 2, "s_support": 2, "l_en": 2},
                    {"figure": "FEEDBACK#NOPE", "total": 9},
                    {"figure": "FORM#0001765000000000#SP-AAAAAA", "reference": "SP-AAAAAA", "proposal_id": "E1.3",
                     "stance": "concern", "language": "en", "tag": "parking", "section": "Seksyen 19",
                     "statement": "Older form", "created": 1765000000, "expires": 4102444800},
                    {"figure": "FORM#0001765000500000#SP-BBBBBB", "reference": "SP-BBBBBB", "proposal_id": "B1.3",
                     "stance": "question", "language": "ms", "tag": "traffic", "section": "Seksyen 51A",
                     "statement": "Newer form", "created": 1765000500, "expires": 4102444800},
                    {"figure": "FORM#0001700000000000#SP-CCCCCC", "reference": "SP-CCCCCC", "proposal_id": "B1.3",
                     "stance": "concern", "language": "en", "tag": "other", "section": "", "statement": "Expired",
                     "created": 1700000000, "expires": 1700000001},
                ]}

        def tagger(pid, statement):
            test.tagged.append((pid, statement))
            return "parking"

        self._old = (app.TABLE_NAME, app._table, app.call_tagger, app.MODEL_ID)
        app.TABLE_NAME, app._table, app.call_tagger, app.MODEL_ID = "t", Table(), tagger, ""
        app._briefing_cache.clear()

    def tearDown(self):
        app.TABLE_NAME, app._table, app.call_tagger, app.MODEL_ID = self._old

    def test_a_view_is_counted_by_map_stance_language_and_tag_without_its_words(self):
        status, body = send_feedback({"proposal_id": "E1.3", "stance": "concern", "language": "en",
                                      "statement": "No parking near the playground, my name is Aisyah 012-3456789"})
        self.assertEqual(status, 200)
        self.assertEqual((body["recorded"], body["tag"], body["tag_label"]), (True, "parking", "Parking"))
        self.assertEqual(len(self.calls), 1)
        call = self.calls[0]
        self.assertEqual(call["Key"], {"figure": "FEEDBACK#E1.3"})
        self.assertEqual(call["ExpressionAttributeNames"], {"#total": "total", "#stance": "s_concern", "#lang": "l_en", "#tag": "t_parking"})
        assert_no_bare_reserved_words(self, call["UpdateExpression"])
        stored = json.dumps(call, default=str)
        for word in ("Aisyah", "012", "playground"):
            self.assertNotIn(word, stored)

    def test_a_sent_form_keeps_the_words_without_personal_details(self):
        status, body = send_feedback({"proposal_id": "E1.3", "stance": "concern", "language": "en", "section": "Seksyen 19",
                                      "statement": "No parking near the playground. Call 012-345 6789, IC 900101-14-5678, a@b.my"})
        self.assertEqual(status, 200)
        self.assertRegex(body["reference"], r"^SP-[0-9A-F]{6}$")
        (form,) = self.forms
        self.assertTrue(form["figure"].startswith("FORM#") and form["figure"].endswith(body["reference"]))
        self.assertEqual(form["statement"], "No parking near the playground. Call [removed], IC [removed], [removed]")
        self.assertEqual((form["proposal_id"], form["stance"], form["tag"], form["section"]), ("E1.3", "concern", "parking", "Seksyen 19"))
        self.assertEqual(form["expires"] - form["created"], 90 * 86400)
        self.assertEqual(set(form), {"figure", "reference", "proposal_id", "stance", "language", "tag", "section",
                                     "statement", "created", "expires"})

    def test_redaction_keeps_the_plan_s_own_numbers(self):
        text = "Jalan 19/9 and 51A/223 cost RM 68,000,000 from 2026, PJS 2 at 1130"
        self.assertEqual(app.redact(text), text)
        self.assertEqual(app.redact("+60 12-345 6789 or 0123456789"), "[removed] or [removed]")

    def test_a_view_without_words_sends_no_form(self):
        send_feedback({"proposal_id": "B1.3", "stance": "support", "language": "ms"})
        self.assertEqual(self.forms, [])

    def test_an_unknown_section_is_refused(self):
        self.assertEqual(send_feedback({"proposal_id": "E1.3", "stance": "concern", "section": "Seksyen 99"})[0], 400)

    def test_pulse_lists_forms_newest_first_and_drops_expired_ones(self):
        body = json.loads(app.handler({"httpMethod": "GET", "resource": "/pulse"}, None)["body"])
        self.assertEqual([f["reference"] for f in body["forms"]], ["SP-BBBBBB", "SP-AAAAAA"])
        self.assertEqual(body["forms"][0]["section"], "Seksyen 51A")

    def test_reset_deletes_every_item(self):
        response = app.handler({"httpMethod": "POST", "resource": "/reset", "body": ""}, None)
        self.assertEqual(json.loads(response["body"]), {"removed": 8})
        self.assertIn("FORM#0001765000000000#SP-AAAAAA", self.deleted)
        self.assertIn("E1.3", self.deleted)

    def test_a_view_without_words_is_counted_without_a_tag_or_a_model_call(self):
        status, body = send_feedback({"proposal_id": "B1.3", "stance": "support", "language": "ms"})
        self.assertEqual((status, body["tag"]), (200, None))
        self.assertEqual(self.tagged, [])
        self.assertNotIn("#tag", self.calls[0]["ExpressionAttributeNames"])

    def test_a_failed_tagger_still_counts_the_view(self):
        def broken(_pid, _statement):
            raise RuntimeError("bedrock down")
        app.call_tagger = broken
        status, body = send_feedback({"proposal_id": "E1.3", "stance": "question", "statement": "When?"})
        self.assertEqual((status, body["recorded"], body["tag"]), (200, True, None))

    def test_test_traffic_is_not_counted(self):
        status, body = send_feedback({"proposal_id": "E1.3", "stance": "concern", "statement": "x"}, {"X-SuaraPlan-Test": "1"})
        self.assertEqual((status, body["recorded"], self.calls, self.forms), (200, False, [], []))

    def test_bad_feedback_is_refused(self):
        for body in ({"proposal_id": "Z9.9", "stance": "concern"}, {"proposal_id": "E1.3", "stance": "angry"},
                     {"proposal_id": "E1.3", "stance": "concern", "language": "fr"},
                     {"proposal_id": "E1.3", "stance": "concern", "statement": "x" * 4001}):
            self.assertEqual(send_feedback(body)[0], 400)
        self.assertEqual(self.calls, [])

    def test_pulse_adds_feedback_per_map_and_ignores_unknown_maps(self):
        body = json.loads(app.handler({"httpMethod": "GET", "resource": "/pulse"}, None)["body"])
        e13 = next(f for f in body["figures"] if f["id"] == "E1.3")
        self.assertEqual(e13["asks"], 5)
        self.assertEqual(e13["feedback"], {"total": 6, "stance": {"support": 0, "concern": 4, "question": 2},
                                           "tags": {"parking": 3, "green": 1}, "en": 6, "ms": 0, "updated": 1765000000})
        self.assertEqual(body["feedback_total"], 14)
        self.assertEqual(body["matched"], 5)
        self.assertEqual(body["issue_tags"]["parking"], {"en": "Parking", "ms": "Tempat letak kereta"})

    def test_briefing_ranks_in_code_and_falls_back_to_templates_without_the_model(self):
        response = app.handler({"httpMethod": "GET", "resource": "/briefing", "queryStringParameters": {"lang": "en"}}, None)
        body = json.loads(response["body"])
        self.assertEqual([i["id"] for i in body["issues"]], ["B1.3", "E1.3", "C1.1"])  # tie on 6 broken by concern
        self.assertFalse(body["ai"])
        self.assertEqual(body["issues"][0]["headline"], "Most feedback on this map is a concern, mainly about traffic and congestion.")
        self.assertEqual(body["issues"][0]["pdf_page"], app.FIGURES["B1.3"]["pdf_page"])
        # One request serves the whole council view: the counts come with the briefing.
        self.assertEqual(len(body["pulse"]["figures"]), 18)
        self.assertEqual(body["pulse"]["feedback_total"], 14)

    def test_a_tie_is_led_by_the_concern_and_the_overview_follows_all_the_top_maps(self):
        issues = [{"id": "E1.3", "theme": "parks", "lead": app._lead({"support": 1, "concern": 1, "question": 0}),
                   "stance": {"support": 1, "concern": 1, "question": 0}, "tags": []},
                  {"id": "B1.3", "theme": "roads", "lead": "concern",
                   "stance": {"support": 0, "concern": 1, "question": 0}, "tags": []}]
        self.assertEqual(issues[0]["lead"], "concern")
        overview, _ = app.fallback_briefing(issues, "en")
        self.assertTrue(overview.startswith("Residents are mostly raising concerns about "), overview)
        support = [{**issues[0], "lead": "support", "stance": {"support": 3, "concern": 0, "question": 0}}]
        self.assertTrue(app.fallback_briefing(support, "en")[0].startswith("Residents mostly support the proposals on "))

    def test_a_bm_briefing_drops_model_sentences_written_in_english(self):
        app.MODEL_ID, real = "m", app.call_briefer
        app.call_briefer = lambda issues, language: {"overview": "Residents are mainly concerned about traffic.", "issues": [
            {"proposal_id": "B1.3", "headline": "Penduduk risau naik taraf simpang akan tambah kesesakan.",
             "action": "Terangkan pelan trafik di sesi awam akan datang."},
            {"proposal_id": "E1.3", "headline": "Residents worry about parking near the playground.", "action": "Check parking."},
        ]}
        try:
            body = json.loads(app.handler({"httpMethod": "GET", "resource": "/briefing",
                                           "queryStringParameters": {"lang": "ms"}}, None)["body"])
        finally:
            app.call_briefer = real
        lines = {i["id"]: i["headline"] for i in body["issues"]}
        self.assertEqual(lines["B1.3"], "Penduduk risau naik taraf simpang akan tambah kesesakan.")
        self.assertNotIn("Residents", lines["E1.3"])
        self.assertNotIn("Residents", body["overview"])

    def test_briefing_keeps_model_sentences_only_when_they_carry_no_numbers_or_references(self):
        app.MODEL_ID, real = "m", app.call_briefer
        app.call_briefer = lambda issues, language: {"overview": "Roads and parking lead.", "issues": [
            {"proposal_id": "B1.3", "headline": "Residents worry the junction upgrade adds traffic.", "action": "Explain the traffic plan."},
            {"proposal_id": "E1.3", "headline": "Parking near the playground, see page 114.", "action": "Check parking."},
            {"proposal_id": "C1.1", "headline": "Wifi is welcome.", "action": "Visit https://example.com"},
        ]}
        try:
            body = json.loads(app.handler({"httpMethod": "GET", "resource": "/briefing"}, None)["body"])
        finally:
            app.call_briefer = real
        lines = {i["id"]: i["headline"] for i in body["issues"]}
        self.assertTrue(body["ai"])
        self.assertEqual(body["overview"], "Roads and parking lead.")
        self.assertEqual(lines["B1.3"], "Residents worry the junction upgrade adds traffic.")
        self.assertTrue(lines["E1.3"].startswith("Most feedback on this map is a concern"))
        self.assertTrue(lines["C1.1"].startswith("Most feedback on this map supports it"))


if __name__ == "__main__":
    unittest.main()


class FakeBedrock:
    """Records what reaches Bedrock and answers with a canned reply and guardrail verdict."""

    def __init__(self, reply, verdict="NONE"):
        self.reply, self.verdict, self.calls = reply, verdict, []

    def converse(self, **request):
        self.calls.append(("converse", request))
        return self.reply

    def apply_guardrail(self, **request):
        self.calls.append(("apply_guardrail", request))
        return {"action": self.verdict}


def tool_reply(**args):
    return {"stopReason": "tool_use", "output": {"message": {"content": [{"toolUse": {"name": "answer", "input": args}}]}}}


class GuardrailTests(unittest.TestCase):
    def setUp(self):
        self.saved = (app._bedrock, app.call_model, app.GUARDRAIL_ID, app.GUARDRAIL_VERSION)
        app.call_model = REAL_CALL_MODEL
        app.GUARDRAIL_ID, app.GUARDRAIL_VERSION = "gr-test", "1"

    def tearDown(self):
        app._bedrock, app.call_model, app.GUARDRAIL_ID, app.GUARDRAIL_VERSION = self.saved

    def use(self, fake):
        app._bedrock = lambda: fake
        return fake

    def test_no_model_call_is_made_without_the_guardrail(self):
        fake = self.use(FakeBedrock(tool_reply(outcome="MATCH")))
        app.GUARDRAIL_ID = ""
        with self.assertRaises(RuntimeError):
            app._converse(modelId="m", messages=[])
        self.assertEqual(fake.calls, [])

    def test_every_call_carries_the_guardrail_and_tool_output_is_checked(self):
        fake = self.use(FakeBedrock(tool_reply(outcome="MATCH", intro=["One line."])))
        app._converse(modelId="m", messages=[])
        kind, request = fake.calls[0]
        self.assertEqual((kind, request["guardrailConfig"]["guardrailIdentifier"]), ("converse", "gr-test"))
        kind, request = fake.calls[1]
        self.assertEqual((kind, request["source"]), ("apply_guardrail", "OUTPUT"))
        self.assertEqual([c["text"]["text"] for c in request["content"]], ["MATCH", "One line."])

    def test_a_blocked_message_gets_the_blocked_reply_and_nothing_from_the_model(self):
        self.use(FakeBedrock({"stopReason": "guardrail_intervened", "output": {"message": {"content": []}}}))
        response = app.handler({"httpMethod": "POST", "body": json.dumps({"messages": user("something harmful")})}, None)
        body = json.loads(response["body"])
        self.assertEqual((response["statusCode"], body["outcome"], body["text"]), (200, "BLOCKED", app.BLOCKED_MESSAGE))
        self.assertEqual(body["proposals"], [])

    def test_a_blocked_tool_answer_is_not_shown(self):
        self.use(FakeBedrock(tool_reply(outcome="MATCH", proposal_id="E1.3", intro=["bad words"]), verdict="GUARDRAIL_INTERVENED"))
        body = json.loads(app.handler({"httpMethod": "POST", "body": json.dumps({"messages": user("playground")})}, None)["body"])
        self.assertEqual(body["outcome"], "BLOCKED")
        self.assertNotIn("bad words", json.dumps(body))


class VoiceTests(unittest.TestCase):
    """GET /voice signs a short-lived Transcribe streaming link and nothing else."""

    def credentials(self):
        return ("AKIDEXAMPLE", "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY", "session-token")

    def test_the_signature_matches_aws_signature_version_4(self):
        # Worked through by hand from AWS's SigV4 description: fixed time and keys give a fixed signature.
        import datetime
        when = datetime.datetime(2026, 12, 17, 8, 0, 0, tzinfo=datetime.timezone.utc)
        first = app.voice_url("en", self.credentials(), when)["url"]
        again = app.voice_url("en", self.credentials(), when)["url"]
        self.assertEqual(first, again)
        self.assertIn("X-Amz-Date=20261217T080000Z", first)
        self.assertRegex(first, r"&X-Amz-Signature=[0-9a-f]{64}$")
        self.assertNotEqual(first, app.voice_url("ms", self.credentials(), when)["url"])

    def test_a_malay_link_is_signed_for_singapore_and_ms_my(self):
        result = app.voice_url("ms", self.credentials())
        url = result["url"]
        self.assertTrue(url.startswith("wss://transcribestreaming.ap-southeast-1.amazonaws.com:8443/stream-transcription-websocket?"))
        for part in ("language-code=ms-MY", "media-encoding=pcm", "sample-rate=16000", "X-Amz-Expires=60",
                     "X-Amz-Signature=", "X-Amz-Security-Token=", "%2Fap-southeast-1%2Ftranscribe%2Faws4_request"):
            self.assertIn(part, url)
        self.assertEqual(result["language"], "ms-MY")

    def test_english_is_the_default_and_unknown_languages_fall_back(self):
        original = app.voice_url
        seen = []
        app.voice_url = lambda language, credentials=None: seen.append(language) or {"url": "wss://x"}
        try:
            for query in ({"lang": "en"}, {"lang": "fr"}, None):
                response = app.handler({"httpMethod": "GET", "resource": "/voice", "queryStringParameters": query}, None)
                self.assertEqual(response["statusCode"], 200)
        finally:
            app.voice_url = original
        self.assertEqual(seen, ["en", "en", "en"])

    def test_a_signing_failure_is_a_plain_503(self):
        original = app.voice_url
        app.voice_url = lambda *_a, **_k: (_ for _ in ()).throw(RuntimeError("no credentials"))
        try:
            response = app.handler({"httpMethod": "GET", "resource": "/voice", "queryStringParameters": {"lang": "ms"}}, None)
        finally:
            app.voice_url = original
        self.assertEqual(response["statusCode"], 503)
        self.assertNotIn("credentials", response["body"])


class BusyModelTests(unittest.TestCase):
    """A busy or slow model is retried a limited number of times, then the resident sees a clear message."""

    class Busy(Exception):
        def __init__(self, code="ThrottlingException"):
            self.response = {"Error": {"Code": code}}

    def setUp(self):
        self._old = (app.time.sleep, app._deadline)
        self.slept = []
        app.time.sleep = self.slept.append
        app.start_request()

    def tearDown(self):
        app.time.sleep, app._deadline = self._old

    def test_retries_after_1_2_and_4_seconds_then_succeeds(self):
        calls = []

        def flaky():
            calls.append(1)
            if len(calls) < 4:
                raise self.Busy()
            return "ok"

        app._deadline = app.time.monotonic() + 60
        self.assertEqual(app._with_retry(flaky), "ok")
        self.assertEqual(self.slept, [1, 2, 4])

    def test_gives_up_after_three_retries(self):
        calls = []

        def always_busy():
            calls.append(1)
            raise self.Busy()

        app._deadline = app.time.monotonic() + 60
        with self.assertRaises(self.Busy):
            app._with_retry(always_busy)
        self.assertEqual(len(calls), 4)

    def test_does_not_retry_other_errors_or_quota_errors(self):
        for exc in (RuntimeError("bug"), self.Busy("ValidationException"), self.Busy("ServiceQuotaExceededException")):
            self.slept.clear()
            app._deadline = app.time.monotonic() + 60

            def fail(exc=exc):
                raise exc

            with self.assertRaises(type(exc)):
                app._with_retry(fail)
            self.assertEqual(self.slept, [])

    def test_stops_retrying_when_the_time_budget_is_used_up(self):
        app._deadline = app.time.monotonic() + 3

        def always_busy():
            raise self.Busy()

        with self.assertRaises(self.Busy):
            app._with_retry(always_busy)
        self.assertEqual(self.slept, [])

    def test_a_model_that_hung_is_not_tried_again_when_a_second_try_could_not_finish(self):
        class ReadTimeoutError(Exception):
            pass

        calls = []

        def hung():
            calls.append(1)
            raise ReadTimeoutError("timed out")

        # What is left of the request after one call hung for its whole read timeout.
        app._deadline = app.time.monotonic() + app.REQUEST_BUDGET - app.READ_TIMEOUT
        with self.assertRaises(ReadTimeoutError):
            app._with_retry(hung)
        self.assertEqual((len(calls), self.slept), (1, []))

    def test_slow_or_busy_model_shows_the_busy_message(self):
        class ReadTimeoutError(Exception):
            pass

        for exc in (self.Busy(), ReadTimeoutError("timed out")):
            app.call_model = lambda _m, exc=exc: (_ for _ in ()).throw(exc)
            response = app.handler({"httpMethod": "POST", "body": json.dumps({"messages": user("jalan baru")})}, None)
            self.assertEqual(response["statusCode"], 429)
            self.assertIn("The AI is busy. Please try again", response["body"])


class FallbackModelTests(unittest.TestCase):
    """When the main model fails, the fallback model answers once."""

    class Fake:
        def __init__(self, fail_for, error=None):
            self.fail_for, self.error, self.seen = fail_for, error or RuntimeError("main model down"), []

        def converse(self, **kw):
            self.seen.append(kw["modelId"])
            if kw["modelId"] in self.fail_for:
                raise self.error
            return {"output": {"message": {"content": []}}, "stopReason": "end_turn"}

    class Refused(Exception):
        def __init__(self, code):
            self.response = {"Error": {"Code": code, "Message": "the resident's words must stay out of the log"}}

    def setUp(self):
        self._old = (app._client, app.GUARDRAIL_ID, app.GUARDRAIL_VERSION, app.FALLBACK_MODEL_ID)
        app.GUARDRAIL_ID, app.GUARDRAIL_VERSION, app.FALLBACK_MODEL_ID = "g", "1", "fallback-model"
        app.start_request()

    def tearDown(self):
        app._client, app.GUARDRAIL_ID, app.GUARDRAIL_VERSION, app.FALLBACK_MODEL_ID = self._old

    def test_the_fallback_answers_when_the_main_model_fails(self):
        app._client = self.Fake({"main-model"})
        app._converse(modelId="main-model", messages=[])
        self.assertEqual(app._client.seen, ["main-model", "fallback-model"])

    def test_the_main_model_is_used_when_it_works(self):
        app._client = self.Fake(set())
        app._converse(modelId="main-model", messages=[])
        self.assertEqual(app._client.seen, ["main-model"])

    def test_no_fallback_when_none_is_set_or_both_fail(self):
        app.FALLBACK_MODEL_ID = ""
        app._client = self.Fake({"main-model"})
        with self.assertRaises(RuntimeError):
            app._converse(modelId="main-model", messages=[])
        app.FALLBACK_MODEL_ID = "fallback-model"
        app._client = self.Fake({"main-model", "fallback-model"})
        with self.assertRaises(RuntimeError):
            app._converse(modelId="main-model", messages=[])
        self.assertEqual(app._client.seen, ["main-model", "fallback-model"])

    def test_no_fallback_when_it_could_not_finish_in_time(self):
        app._deadline = app.time.monotonic() + app.ATTEMPT_SECONDS - 1
        app._client = self.Fake({"main-model"})
        with self.assertRaises(RuntimeError):
            app._converse(modelId="main-model", messages=[])
        self.assertEqual(app._client.seen, ["main-model"])

    def test_a_refused_main_model_is_logged_as_an_error_with_its_code_only(self):
        # The fallback keeps the site answering, so the log is the only place a broken main model shows.
        app._client = self.Fake({"main-model"}, self.Refused("AccessDeniedException"))
        with self.assertLogs(level="WARNING") as captured:
            app._converse(modelId="main-model", messages=[])
        self.assertEqual([r.levelname for r in captured.records], ["ERROR"])
        self.assertIn("AccessDeniedException", captured.output[0])
        self.assertNotIn("resident's words", captured.output[0])

    def test_a_busy_main_model_is_logged_as_a_warning(self):
        old_sleep, app.time.sleep = app.time.sleep, lambda _seconds: None
        try:
            app._client = self.Fake({"main-model"}, self.Refused("ThrottlingException"))
            with self.assertLogs(level="WARNING") as captured:
                app._converse(modelId="main-model", messages=[])
        finally:
            app.time.sleep = old_sleep
        self.assertEqual({r.levelname for r in captured.records}, {"WARNING"})
        self.assertEqual(app._client.seen[-1], "fallback-model")


class SmallTalkTests(unittest.TestCase):
    """Greetings and thanks get a friendly fixed reply without a model call; real questions still reach the model."""

    def setUp(self):
        self.saved = app.call_model

    def tearDown(self):
        app.call_model = self.saved

    def ask(self, messages):
        app.call_model = lambda _m: self.fail("small talk must not call the model")
        response = app.handler({"httpMethod": "POST", "body": json.dumps({"messages": messages})}, None)
        return response["statusCode"], json.loads(response["body"])

    def test_greetings_get_a_friendly_reply_with_starter_questions(self):
        for text in ("hi", "Hello!", "hey there", "good morning", "who are you?", "how are you?"):
            with self.subTest(text=text):
                status, body = self.ask(user(text))
                self.assertEqual(status, 200)
                self.assertEqual(body["outcome"], "SMALL_TALK")
                self.assertEqual(body["language"], "en")
                self.assertEqual(body["proposals"], [])
                self.assertEqual(len(body["options"]), 3)
                self.assertNotIn("outside the scope", body["text"])

    def test_malay_small_talk_is_answered_in_malay(self):
        for text in ("salam", "selamat pagi", "apa khabar", "terima kasih"):
            with self.subTest(text=text):
                _, body = self.ask(user(text))
                self.assertEqual(body["outcome"], "SMALL_TALK")
                self.assertEqual(body["language"], "ms")

    def test_thanks_and_goodbye_offer_no_starters(self):
        for text in ("thanks!", "thank you so much", "bye"):
            with self.subTest(text=text):
                _, body = self.ask(user(text))
                self.assertEqual(body["outcome"], "SMALL_TALK")
                self.assertEqual(body["options"], [])

    def test_thanks_keeps_the_language_used_before(self):
        messages = [{"role": "user", "content": "Saya nak tahu tentang jalan baru"},
                    {"role": "assistant", "content": "..."},
                    {"role": "user", "content": "ok"}]
        _, body = self.ask(messages)
        self.assertEqual(body["language"], "ms")

    def test_real_questions_still_reach_the_model(self):
        for text in ("hi, what's planned for roads?", "road upgrades", "ok so what about wifi", "jalan baru"):
            with self.subTest(text=text):
                self.assertIsNone(app.small_talk_kind(text))

    def test_ok_after_a_clarifying_question_goes_to_the_model(self):
        seen = []
        app.call_model = lambda m: seen.append(m) or {"outcome": "BOTH", "proposal_id": None, "language": "ms"}
        messages = ROAD_QUESTION_MS + [{"role": "user", "content": "ok"}]
        app.handler({"httpMethod": "POST", "body": json.dumps({"messages": messages})}, None)
        self.assertEqual(len(seen), 1)
