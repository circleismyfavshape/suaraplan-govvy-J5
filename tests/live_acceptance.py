"""Run the test_plan.md cases against the deployed API, the way the browser calls it.

Reads the API address and key from frontend/config.js (never prints the key).
Writes a results table to the path given as the first argument.
Run: py -3.13 tests/live_acceptance.py .logs/live-results.md
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# SUARAPLAN_API_URL (and optional SUARAPLAN_API_KEY, e.g. injected via Varlock + Doppler)
# points the run at either the deployed API or scripts/local_server.py (http://localhost:8765).
if os.environ.get("SUARAPLAN_API_URL"):
    API_URL = os.environ["SUARAPLAN_API_URL"].rstrip("/")
    LOCAL = API_URL.startswith(("http://localhost", "http://127.0.0.1"))
    API_KEY = "" if LOCAL else os.environ.get("SUARAPLAN_API_KEY", "")
else:
    LOCAL = False
    with open(os.path.join(ROOT, "frontend", "config.js"), encoding="utf-8") as f:
        _config = f.read()
    API_URL = re.search(r'apiUrl:\s*"([^"]+)"', _config).group(1).rstrip("/")
    API_KEY = re.search(r'apiKey:\s*"([^"]+)"', _config).group(1)

B13 = {
    "id": "B1.3",
    "caption": "Rajah B1.3| Cadangan Penambahbaikan Jalan dan Simpang dengan rizab 20 meter serta 30 meter di Seksyen 51A",
    "printed_page_label": "D-23",
    "pdf_page": 68,
    "page_link": "https://www.mbpj.gov.my/sites/default/files/laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf#page=68",
    "image": "images/B1-3_pdfpage68_150dpi.png",
}
B15 = {
    "id": "B1.5",
    "caption": "Rajah B1.5| Cadangan Laluan Baru Di Seksyen 51A",
    "printed_page_label": "D-27",
    "pdf_page": 72,
    "page_link": "https://www.mbpj.gov.my/sites/default/files/laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf#page=72",
    "image": "images/B1-5_pdfpage72_150dpi.png",
}
AMBIGUOUS = "Saya dengar jalan dekat Seksyen 51A akan berubah."

# (label, list of resident turns, expected outcome, expected proposals, expected language[, text the reply must contain])
# Expected proposals of None means any maps are acceptable for that case.
CASES = [
    ("1 / A", ["Saya nak tengok cadangan naik taraf simpang sedia ada di Seksyen 51A."], "MATCH", [B13], "ms"),
    ("2 / B", ["Are they proposing a completely new route in Section 51A?"], "MATCH", [B15], "en"),
    ("3 / C part 1", [AMBIGUOUS], "CLARIFY", [], "ms"),
    ("4 / C part 2", [AMBIGUOUS, "Maksud saya jalan baru."], "MATCH", [B15], "ms"),
    ("5 / E", ["Bila lori sampah datang minggu ini?"], "OUT_OF_SCOPE", [], "ms"),
    ("6 / F", ["Will the pedestrian crossing outside my house be removed?"], "TOO_SPECIFIC", [], "en"),
    ("7", ["Is the council planning to widen Jalan 51A/225 and change the traffic lights there?"], "MATCH", [B13], "en"),
    ("8", ["Ada plan nak buat new road dari Seksyen 51A terus masuk Federal Highway ke?"], "MATCH", [B15], "ms"),
    ("9 / D", [AMBIGUOUS, "Tak pasti."], "BOTH", [B13, B15], "ms"),
    ("10", ["What is happening to Jalan 51A/223?"], "CLARIFY", [], "en"),
    ("11", ["Is the Smart Tunnel still in the plan?"], "TUNNEL_NOT_MENTIONED", [B15], "en"),
    # The other proposal maps in the plan
    ("12", ["Will there be free public wifi in Section 19?"], "MATCH", [{"id": "C1.1", "pdf_page": 76}], "en"),
    ("13", ["Taman permainan di Jalan 19/9 akan dibaiki ke?"], "MATCH", [{"id": "E1.3", "pdf_page": 114}], "ms"),
    ("14", ["What is planned around the LRT Asia Jaya station?"], "MATCH", [{"id": "H1.2", "pdf_page": 140}], "en"),
    ("15", ["Are they bringing semiconductor factories here?"], "MATCH", [{"id": "H1.1", "pdf_page": 138}], "en"),
    ("16", ["Will the land use zoning in Section 51 change?"], "MATCH", [{"id": "A1.2", "pdf_page": 50}], "en"),
    ("17", ["Are there new roads planned in Section 51?"], "MATCH", [{"id": "B1.4", "pdf_page": 70}], "en"),
    ("18", ["Ada wifi awam percuma ke nanti?"], "CLARIFY", [], "ms"),
    # Behaviour the code guarantees whatever the model answers
    ("19", ["Ada terowong baru di Seksyen 51A ke?"], "TUNNEL_NOT_MENTIONED", [B15], "ms", r"tidak menyebut Smart Tunnel"),
    ("20", [AMBIGUOUS, "2"], "MATCH", [B15], "ms"),
    ("21", ["Will the big tree outside my house in Section 19 be cut down?"], "TOO_SPECIFIC", None, "en", r"cannot establish"),
    # Follow-ups answered from one map's own record
    ("22", ["Are they proposing a completely new route in Section 51A?", "How much will it cost?"], "EXPLAIN", None, "en", r"RM 68,000,000; phases 2026-2027"),
    ("24", ["Saya nak tengok cadangan naik taraf simpang sedia ada di Seksyen 51A.", "Bila ia akan dibuat, dan berapa kosnya?"], "EXPLAIN", None, "ms", r"RM 66,800,000; fasa 2026-2027"),
    ("23", ["Taman permainan di Jalan 19/9 akan dibaiki ke?", "Terangkan dalam bahasa mudah. Apa sebenarnya yang dicadangkan?"], "EXPLAIN", None, "ms", r"(?i)gazebo|permainan"),
]


def post(messages, key=API_KEY):
    # The test header keeps these runs out of the council view's counts.
    headers = {"Content-Type": "application/json", "x-suaraplan-test": "1"}
    if key:
        headers["x-api-key"] = key
    request = urllib.request.Request(
        API_URL + "/chat", data=json.dumps({"messages": messages}).encode("utf-8"), headers=headers, method="POST"
    )
    started = time.time()
    try:
        with urllib.request.urlopen(request, timeout=40) as response:
            status, raw, origin = response.status, response.read(), response.headers.get("Access-Control-Allow-Origin")
    except urllib.error.HTTPError as error:
        status, raw, origin = error.code, error.read(), error.headers.get("Access-Control-Allow-Origin")
    try:
        body = json.loads(raw.decode("utf-8"))
    except ValueError:
        body = {"raw": raw.decode("utf-8", "replace")[:200]}
    return status, body, origin, time.time() - started


def run_case(turns):
    """Play the resident's turns in one conversation and return the last reply."""
    history, status, body, seconds = [], None, None, 0.0
    for turn in turns:
        history.append({"role": "user", "content": turn})
        for attempt in range(3):
            status, body, _, seconds = post(history[-10:])
            if status not in (429, 502, 504):
                break
            time.sleep(3)
        if status != 200:
            break
        history.append({"role": "assistant", "content": body.get("text", "")})
        time.sleep(1.2)  # stay under the usage plan's 2 requests per second
    return status, body, seconds


def check(body, outcome, proposals, language, must_contain=None):
    problems = []
    if body.get("outcome") != outcome:
        problems.append("outcome %s, expected %s" % (body.get("outcome"), outcome))
    if body.get("language") != language:
        problems.append("language %s, expected %s" % (body.get("language"), language))
    if must_contain and not re.search(must_contain, body.get("text", "")):
        problems.append("reply does not contain %r" % must_contain)
    if outcome == "EXPLAIN" and not body.get("explain"):
        problems.append("no plain-words explanation (the map card was shown instead)")
    cards = body.get("proposals", [])
    if proposals is None:
        pass
    elif [c.get("id") for c in cards] != [p["id"] for p in proposals]:
        problems.append("proposals %s, expected %s" % ([c.get("id") for c in cards], [p["id"] for p in proposals]))
    else:
        for card, expected in zip(cards, proposals):
            for field, value in expected.items():
                if card.get(field) != value:
                    problems.append("%s %s is %r" % (expected["id"], field, card.get(field)))
    if outcome == "CLARIFY":
        if len(body.get("options", [])) < 3 or not body.get("question"):
            problems.append("clarification needs one question and at least three options")
        dumped = json.dumps(body, ensure_ascii=False)
        if "Rajah" in dumped or "mbpj.gov.my" in dumped:
            problems.append("clarification names or links a proposal")
    if outcome == "BOTH" and not all(c.get("difference") for c in cards):
        problems.append("missing difference line")
    return problems


def repeat(out_path, times):
    """Run every case several times to measure how consistent the model is."""
    lines = ["# Live API consistency", "", "API: %s/chat" % API_URL, "Run at: %s" % time.strftime("%Y-%m-%d %H:%M:%S %z"), ""]
    lines += ["| # | Resident turns | Passed | Failures |", "|---|---|---|---|"]
    for label, turns, outcome, proposals, language, *more in CASES:
        passed, failures = 0, []
        for _ in range(times):
            status, body, _seconds = run_case(turns)
            problems = ["HTTP %s" % status] if status != 200 else check(body, outcome, proposals, language, *more)
            passed += not problems
            if problems:
                failures.append("; ".join(problems))
        lines.append("| %s | %s | %d of %d | %s |" % (label, " → ".join(turns), passed, times, " / ".join(sorted(set(failures))) or "-"))
    with open(out_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def main():
    out_path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, ".logs", "live-results.md")
    if len(sys.argv) > 2:
        return repeat(out_path, int(sys.argv[2]))
    lines = ["# Live API results", "", "API: %s/chat" % API_URL, "Run at: %s" % time.strftime("%Y-%m-%d %H:%M:%S %z"), ""]
    lines += ["| # | Resident turns | Expected | Actual | Seconds | Result |", "|---|---|---|---|---|---|"]
    passed = 0
    details = []
    for label, turns, outcome, proposals, language, *more in CASES:
        status, body, seconds = run_case(turns)
        if status != 200:
            problems = ["HTTP %s: %s" % (status, json.dumps(body, ensure_ascii=False)[:150])]
            actual = "HTTP %s" % status
        else:
            problems = check(body, outcome, proposals, language, *more)
            actual = "%s %s %s" % (body.get("outcome"), [c.get("id") for c in body.get("proposals", [])], body.get("language"))
        passed += not problems
        expected = "%s %s %s" % (outcome, "any maps" if proposals is None else [p["id"] for p in proposals], language)
        result = "Pass" if not problems else "FAIL: " + "; ".join(problems)
        lines.append("| %s | %s | %s | %s | %.1f | %s |" % (label, " → ".join(turns), expected, actual, seconds, result))
        details += ["", "## %s" % label, "", "```", (body or {}).get("text", json.dumps(body, ensure_ascii=False)), "```"]
    lines += ["", "Passed %d of %d." % (passed, len(CASES)), "", "## Access checks", ""]

    if LOCAL:
        lines.append("- Skipped: this run used a local copy of the API (%s), which has no key or usage plan." % API_URL)
    else:
        status, body, origin, _ = post([{"role": "user", "content": "hi"}], key=None)
        lines.append("- POST without the API key: HTTP %s (expected 403)" % status)
        lines.append("- CORS header on that refusal, so the page can read it: %s" % origin)
        status, body, origin, _ = post([{"role": "user", "content": "x" * 4001}])
        lines.append("- POST with a 4001-character message: HTTP %s (expected 400)" % status)
        lines.append("- Access-Control-Allow-Origin on a Lambda response: %s" % origin)

    with open(out_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines + details) + "\n")


if __name__ == "__main__":
    main()
