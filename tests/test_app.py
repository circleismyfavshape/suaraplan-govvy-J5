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
        self.assertIn("18 peta cadangan", body["intro"][0])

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
            {"outcome": "MATCH", "proposal_id": "B9.9", "language": "en"},
            {"outcome": "MATCH", "proposal_id": "NONE", "language": "en"},
            {"outcome": "MATCH", "language": "en"},
        ]
        for raw in invalid:
            status, body = post(user("jalan baru"), raw)
            self.assertEqual(status, 200)
            self.assertEqual(body["outcome"], "RETRY", raw)
            self.assertEqual(body["proposals"], [])
            self.assertEqual(len(body["options"]), 3)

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
                self.assertTrue(os.path.exists(os.path.join(ROOT, "frontend", card[key])), card[key])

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

    def test_clarify_between_other_maps_names_no_map(self):
        _, body = post(user("Ada wifi awam ke?"),
                       {"outcome": "CLARIFY", "proposal_id": "NONE", "candidates": ["C1.3", "C1.1", "C1.1", "Z9.9"], "language": "ms"})
        self.assertEqual(body["outcome"], "CLARIFY")
        self.assertEqual(body["proposals"], [])
        self.assertEqual(len(body["options"]), 3)  # two maps plus "not sure"
        self.assertNotIn("Rajah", json.dumps(body, ensure_ascii=False))

    def test_clarify_with_one_candidate_becomes_a_match(self):
        _, body = post(user("playground on Jalan 19/9"), {"outcome": "CLARIFY", "proposal_id": "NONE", "candidates": ["E1.3"], "language": "en"})
        self.assertEqual(body["outcome"], "MATCH")
        self.assertEqual([c["id"] for c in body["proposals"]], ["E1.3"])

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
        self.assertEqual(body["proposals"], [])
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
        self.assertEqual(body["explain"]["points"], ["The estimated cost is RM 68,000,000."])
