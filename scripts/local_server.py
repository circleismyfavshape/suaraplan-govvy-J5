"""Loopback-only adapter for the Lambda. scripts/local.mjs starts it alongside Next.js."""
import http.server
import json
import re
import os
import sys
import time
import urllib.parse

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("MODEL_ID", "global.amazon.nova-2-lite-v1:0")
os.environ.setdefault("AWS_DEFAULT_REGION", "ap-southeast-5")

sys.path.insert(0, os.path.join(REPO, "backend", "chat"))
import app  # noqa: E402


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
        if followup and shown_ids and shown_ids[-1] in app.FIGURES:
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

        def update_item(self, Key, UpdateExpression, ExpressionAttributeNames=None, ExpressionAttributeValues=None, **_):
            # Like DynamoDB, refuse reserved words used as bare names, so a mistake shows up here and not only live.
            for word in ("total", "count", "language", "name", "status", "value", "timestamp"):
                if re.search(r"(?<![#:\w])%s\b" % word, UpdateExpression):
                    raise ValueError("Invalid UpdateExpression: Attribute name is a reserved keyword; reserved keyword: " + word)
            item = self.items.setdefault(Key["figure"], {"figure": Key["figure"]})
            for part in UpdateExpression.split("ADD", 1)[1].split(" SET")[0].split(","):
                name = part.split()[0]
                name = (ExpressionAttributeNames or {}).get(name, name)
                item[name] = item.get(name, 0) + 1
            if "SET updated" in UpdateExpression:
                item["updated"] = (ExpressionAttributeValues or {}).get(":now", int(time.time()))

        def scan(self):
            return {"Items": list(self.items.values())}

    app.TABLE_NAME, app._table = "mock", _MemoryTable()

    _TAG_WORDS = {"traffic": ("traffic", "jam", "sesak", "kesesakan"), "parking": ("parking", "letak kereta", "park my"),
                  "safety": ("safe", "selamat", "crossing", "lintasan"), "flooding": ("flood", "banjir", "drain"),
                  "construction": ("noise", "bising", "construction", "pembinaan"), "green": ("tree", "pokok", "park", "taman"),
                  "cost": ("cost", "kos", "when", "bila"), "transit": ("bus", "lrt", "walk", "jalan kaki")}
    app.call_tagger = lambda _pid, text: next((t for t, ws in _TAG_WORDS.items() if any(w in text.lower() for w in ws)), "other")
    app.call_briefer = lambda _issues, _language: None  # the template briefing stands in for the model

    # A few views so the council view has something to show. Mock mode only; the real table starts empty.
    # The last number is how many hours ago the latest of those views came in.
    for pid, stance, lang, tag, n, hours in (("B1.3", "concern", "ms", "traffic", 7, 3), ("B1.3", "concern", "en", "safety", 3, 2),
                                             ("B1.3", "support", "en", "traffic", 2, 9), ("E1.3", "concern", "en", "parking", 4, 5),
                                             ("E1.3", "support", "ms", "green", 3, 30), ("E1.3", "question", "en", "cost", 2, 48),
                                             ("H1.2", "question", "ms", "transit", 4, 26), ("H1.2", "concern", "en", "construction", 2, 70),
                                             ("C1.1", "support", "en", "other", 3, 50), ("A1.3", "question", "ms", "density", 2, 96)):
        for _ in range(n):
            item = app._table.items.get(app.FEEDBACK_PREFIX + pid, {})
            app._table.update_item(Key={"figure": app.FEEDBACK_PREFIX + pid},
                                   UpdateExpression="ADD #total :one, #s :one, #l :one, #t :one SET updated = :now",
                                   ExpressionAttributeNames={"#total": "total", "#s": "s_" + stance, "#l": "l_" + lang, "#t": "t_" + tag},
                                   ExpressionAttributeValues={":now": max(item.get("updated", 0), int(time.time()) - hours * 3600)})


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        path, _, query = self.path.partition("?")
        if path in ("/pulse", "/briefing", "/voice"):
            params = dict(urllib.parse.parse_qsl(query))
            self._reply(app.handler({"httpMethod": "GET", "resource": path, "queryStringParameters": params}, None))
            return
        self.send_error(404)

    def _reply(self, result):
        out = result["body"].encode("utf-8")
        self.send_response(result["statusCode"])
        for k, v in result["headers"].items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)

    def do_POST(self):
        path = self.path.split("?")[0]
        if path not in ("/chat", "/feedback"):
            self.send_error(404)
            return
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length).decode("utf-8")
        self._reply(app.handler({"httpMethod": "POST", "resource": path, "body": body, "headers": dict(self.headers)}, None))


with http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
    print(server.server_port, flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
