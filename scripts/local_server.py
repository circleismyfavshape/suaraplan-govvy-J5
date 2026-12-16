"""Local dev server for SuaraPlan: serves frontend/ and runs backend/chat/app.handler for POST /chat.

Real model (needs a signed-in AWS session: aws sso login --profile sandbox):
    $env:AWS_PROFILE = "sandbox"; python scripts/local_server.py . 8765
UI testing without AWS (a keyword stand-in replaces only the Bedrock call):
    python scripts/local_server.py . 8766 mock
Then open http://localhost:<port>. Needs boto3 for the real model: pip install boto3
"""
import http.server
import json
import re
import os
import sys

REPO = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else int(os.environ.get("LOCAL_SERVER_PORT", "8765"))
if "mock" in sys.argv[3:]:
    os.environ["MOCK"] = "1"
os.environ.setdefault("MODEL_ID", "global.amazon.nova-2-lite-v1:0")
os.environ.setdefault("AWS_DEFAULT_REGION", "ap-southeast-5")
os.environ.setdefault("ALLOWED_ORIGIN", "http://localhost:%d" % PORT)
sys.path.insert(0, os.path.join(REPO, "backend", "chat"))
import app  # noqa: E402

FRONTEND = os.path.join(REPO, "frontend")

if os.environ.get("MOCK") == "1":
    # UI testing only: a keyword stand-in for Bedrock. Validation and replies still run through app.py.
    def _mock(messages):
        last = messages[-1]["content"].lower()
        prev = messages[-2]["content"] if len(messages) > 1 else ""
        ms = app.detect_language(last, "en") == "ms"
        def match(pid, en, bm):
            return {"outcome": "MATCH", "proposal_id": pid, "language": "ms" if ms else "en", "reason": bm if ms else en}
        shown = [m["content"] for m in messages[:-1] if m["role"] == "assistant"]
        followup = any(w in last for w in ("explain", "simple", "understand", "what exactly", "what are they", "terangkan", "maksud", "faham", "how much", "bila"))
        shown_ids = [i for text in shown for i in re.findall(r"Rajah ([A-H]\d\.\d)\|", text)]
        shown_ids += [i.upper() for i in re.findall(r"peta ([a-h]\d\.\d)|map ([a-h]\d\.\d)", last) for i in i if i]
        if followup and shown_ids:
            pid = shown_ids[-1]
            f = app.FIGURES[pid]
            if pid == "E1.3":
                points = ["The plan proposes improving the playground on Jalan 19/9 in Seksyen 19.",
                          "The council's map labels these parts: open space and grassy open space.",
                          "A children's play area, and an exercise area and a reflexology area for older residents.",
                          "A gazebo.",
                          "The map doesn't say when the work would happen or what it would cost."]
            else:
                points = [f["summary_en"], "The map doesn't say when this would happen or what it would cost."]
            return {"outcome": "EXPLAIN", "proposal_id": pid, "language": "ms" if ms else "en",
                    "answer": "In short: " + f["summary_en"][0].lower() + f["summary_en"][1:], "points": points}
        if "tunnel" in last or "terowong" in last:
            return {"outcome": "TUNNEL_NOT_MENTIONED", "proposal_id": "NONE", "language": "en"}
        if any(w in last for w in ("sampah", "rubbish", "hello", "weather")):
            return {"outcome": "OUT_OF_SCOPE", "proposal_id": "NONE", "language": "ms" if ms else "en"}
        if any(w in last for w in ("crossing", "house", "rumah", "lintasan", "bus stop")):
            return {"outcome": "TOO_SPECIFIC", "proposal_id": "NONE", "language": "ms" if ms else "en"}
        if prev in (app.TEXT["en"]["question"], app.TEXT["ms"]["question"]) and any(w in last for w in ("not sure", "tak pasti", "both")):
            return {"outcome": "BOTH", "proposal_id": "NONE", "language": "ms" if ms else "en",
                    "concern_summary": "jalan di Seksyen 51A" if ms else "roads changing in Seksyen 51A"}
        def section():
            for sec in ("51a", "51", "19"):
                if sec in last:
                    return sec.upper()
            return None
        by_section = {"19": 0, "51": 1, "51A": 2}
        topics = [(("wifi",), ["C1.1", "C1.2", "C1.3"]), (("zon", "land use", "guna tanah"), ["A1.1", "A1.2", "A1.3"]),
                  (("playground", "taman", "park"), ["E1.1", None, "E1.2"])]
        if "19/9" in last:
            return match("E1.3", "You asked about the playground on Jalan 19/9.", "Anda bertanya tentang lot permainan di Jalan 19/9.")
        if "lrt" in last or "station" in last or "stesen" in last:
            return match("H1.2", "You asked about plans around a train station.", "Anda bertanya tentang rancangan di sekitar stesen.")
        if "semiconductor" in last or "factor" in last or "kilang" in last:
            return match("H1.1", "You asked about factories and industry.", "Anda bertanya tentang kilang dan industri.")
        if "hospital" in last or "health" in last or "klinik" in last:
            return match("H1.3", "You asked about health services.", "Anda bertanya tentang perkhidmatan kesihatan.")
        for words, ids in topics:
            if any(w in last for w in words):
                sec = section()
                if sec and ids[by_section[sec]]:
                    return match(ids[by_section[sec]], "You asked about this in Section %s." % sec, "Anda bertanya tentang perkara ini di Seksyen %s." % sec)
                return {"outcome": "CLARIFY", "proposal_id": "NONE", "candidates": [i for i in ids if i], "language": "ms" if ms else "en"}
        if any(w in last for w in ("new", "baru", "ramp")):
            return match("B1.5", "You asked about a new route, and this is the proposal for new routes in Seksyen 51A.",
                         "Anda bertanya tentang laluan baru, dan ini ialah cadangan laluan baharu di Seksyen 51A.")
        if any(w in last for w in ("junction", "simpang", "widen", "lebar", "upgrade", "traffic light", "existing")):
            return match("B1.3", "You asked about changes to an existing road or junction, which is what this proposal covers.",
                         "Anda bertanya tentang perubahan pada jalan atau simpang sedia ada, iaitu kandungan cadangan ini.")
        return {"outcome": "CLARIFY", "proposal_id": "NONE", "language": "ms" if ms else "en"}
    app.call_model = _mock
    app.call_explainer = lambda _pid, messages, _language: _mock(messages)

    class _MemoryTable:
        """In-memory stand-in for the DynamoDB counts table."""
        def __init__(self):
            self.items = {}

        def update_item(self, Key, ExpressionAttributeNames, **_):
            item = self.items.setdefault(Key["figure"], {"figure": Key["figure"], "asks": 0, "en": 0, "ms": 0})
            item["asks"] += 1
            item[ExpressionAttributeNames["#lang"]] += 1

        def scan(self):
            return {"Items": list(self.items.values())}

    app.TABLE_NAME, app._table = "mock", _MemoryTable()


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=FRONTEND, **kw)

    def do_GET(self):
        if self.path.split("?")[0] == "/config.js":
            # Same-origin API; the page appends "/chat".
            body = b'window.APP_CONFIG = { apiUrl: window.location.origin, apiKey: "" };'
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path.split("?")[0] == "/pulse":
            self._reply(app.handler({"httpMethod": "GET"}, None))
            return
        super().do_GET()

    def _reply(self, result):
        out = result["body"].encode("utf-8")
        self.send_response(result["statusCode"])
        for k, v in result["headers"].items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)

    def do_POST(self):
        if self.path.split("?")[0] != "/chat":
            self.send_error(404)
            return
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length).decode("utf-8")
        self._reply(app.handler({"httpMethod": "POST", "body": body, "headers": dict(self.headers)}, None))


print("SuaraPlan local: http://localhost:%d  (%s)" % (
    PORT, "MOCK model, UI testing only" if os.environ.get("MOCK") == "1"
    else "Bedrock %s, profile %s" % (os.environ["MODEL_ID"], os.environ.get("AWS_PROFILE", "-"))), flush=True)
http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
