"""SuaraPlan chat Lambda.

Bedrock interprets the resident's concern and returns only an outcome, a
map ID, a language and short free text. This code validates that output
and then loads every caption, page, link and map image from the verified
catalogues (proposals.json for the two hand-verified road maps, figures.json
for all 18 proposal maps). The model never supplies a source reference.

GET /pulse returns how many questions were matched to each map: counts only,
no message text, so a council can see where residents are speaking up.

POST /feedback adds a resident's view on one map to the same counts: the map,
their stance, the language and one issue tag the model picks from a fixed
list. The statement is read once to pick the tag and is never stored or logged.

GET /briefing ranks the maps with the most feedback in code, then asks the
model for one plain sentence and one suggested next step per issue. Counts,
captions and pages come from the table and catalogue, never from the model.
"""
import json
import logging
import os
import re
import secrets
import time

from guard import looks_like_injection, looks_like_steering, scrub, unsafe_model_text

logger = logging.getLogger()
logger.setLevel(logging.INFO)


def _load_prompt(name):
    """The model prompts live in backend/chat/prompts/<name>.md so they can be read and changed in one place."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "prompts", name + ".md")
    with open(path, encoding="utf-8") as handle:  # reads CRLF and LF alike
        return handle.read()

MODEL_ID = os.environ.get("MODEL_ID", "")
# Used when the main model is busy, slow or failing after its retries. Empty means no fallback.
FALLBACK_MODEL_ID = os.environ.get("FALLBACK_MODEL_ID", "")
ALLOWED_ORIGIN = os.environ.get("ALLOWED_ORIGIN", "")
TABLE_NAME = os.environ.get("TABLE_NAME", "")
# The Bedrock guardrail applied to every model call. Without both, no model call is made.
GUARDRAIL_ID = os.environ.get("GUARDRAIL_ID", "")
GUARDRAIL_VERSION = os.environ.get("GUARDRAIL_VERSION", "")

MAX_MESSAGES = 10
MAX_CHARS = 4000
MAX_REASON_CHARS = 400
MAX_SUMMARY_CHARS = 140
MAX_ANSWER_CHARS = 320
MAX_POINT_CHARS = 260
MAX_POINTS = 5

ALLOWED_IDS = ("B1.3", "B1.5")  # the two hand-verified Seksyen 51A road maps
MAX_CANDIDATES = 3
# What each answer to the road question stands for: existing roads, new routes, or both to compare.
ROAD_CHOICES = (("B1.3",), ("B1.5",), ALLOWED_IDS)
OUTCOMES = (
    "MATCH",
    "CLARIFY",
    "BOTH",
    "OUT_OF_SCOPE",
    "TOO_SPECIFIC",
    "TUNNEL_NOT_MENTIONED",
    "EXPLAIN",
)
LANGUAGES = ("en", "ms")

# ---------------------------------------------------------------- catalogue

_HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(_HERE, "proposals.json"), encoding="utf-8") as _f:
    _CATALOGUE = json.load(_f)

PROPOSALS = {p["id"]: p for p in _CATALOGUE["proposals"]}
if set(PROPOSALS) != set(ALLOWED_IDS):
    raise RuntimeError("proposals.json does not hold exactly B1.3 and B1.5")

with open(os.path.join(_HERE, "figures.json"), encoding="utf-8") as _f:
    _FIGURES_DOC = json.load(_f)
FIGURES = {f["id"]: f for f in _FIGURES_DOC["figures"]}
FIGURE_IDS = tuple(f["id"] for f in _FIGURES_DOC["figures"])
THEMES = _FIGURES_DOC["themes"]
PAGE_COUNT = _FIGURES_DOC["page_count"]
for _pid in ALLOWED_IDS:
    _a, _b = PROPOSALS[_pid], FIGURES.get(_pid)
    if not _b or (_a["caption_ms_exact"], _a["pdf_page"], _a["page_link"]) != (_b["caption_ms_exact"], _b["pdf_page"], _b["page_link"]):
        raise RuntimeError("figures.json disagrees with the hand-verified record for %s" % _pid)

_ROAD_NUMBER_RE = re.compile(r"\b\d{1,2}A?/\d{1,3}\b", re.IGNORECASE)
_ITEM_CODE_RE = re.compile(r"\b(PJ|PS|LB)\s?0?(\d{1,2})\b", re.IGNORECASE)
_ROAD_NAMES = ("pp narayanan", "templer", "hong leong", "dato jamil rais", "jalan barat")
_HIGHWAY_ALIASES = ("federal highway", "lebuhraya persekutuan", "lebuhraya federal")


def _roads_in(text):
    """Road numbers and road names found in a piece of text."""
    low = text.lower()
    found = {m.group(0).upper() for m in _ROAD_NUMBER_RE.finditer(text)}
    found.update(name for name in _ROAD_NAMES if name in low)
    if any(alias in low for alias in _HIGHWAY_ALIASES):
        found.add("federal highway")
    return found


def _item_code(match):
    return "%s%02d" % (match.group(1).upper(), int(match.group(2)))


ITEM_CODES = {}
ROADS = {}
PLAN_FACTS = {}  # the cost and phasing line the plan's table gives for a map, where the record has one
for _pid, _p in PROPOSALS.items():
    _items = " ; ".join(_p["catalogue_items_from_document"])
    ITEM_CODES[_pid] = {_item_code(m) for m in _ITEM_CODE_RE.finditer(_items)}
    ROADS[_pid] = _roads_in(_items)
    PLAN_FACTS[_pid] = [item for item in _p["catalogue_items_from_document"] if not _ITEM_CODE_RE.match(item)]

# The one-line distinction between the two Seksyen 51A road maps. Tested wording from the PartyRock prompt.
DIFFERENCE = {
    "B1.3": {
        "ms": "Ini tentang perubahan pada jalan dan simpang yang sudah wujud.",
        "en": "This is about changes to roads and junctions that already exist.",
    },
    "B1.5": {
        "ms": "Ini tentang jalan dan laluan baru yang belum wujud.",
        "en": "This is about new roads and routes that do not exist yet.",
    },
}

TEXT = {
    "ms": {
        "summary_label": "Ringkasan",
        "reason_label": "Kenapa ini sepadan",
        "difference_label": "Bezanya",
        "page_line": "Label muka surat bercetak {label} · halaman PDF {page}",
        "link_label": "Buka PDF rasmi MBPJ pada halaman {page}",
        "link_hint": "Jika PDF dimuat turun atau dibuka pada halaman pertama, pergi ke halaman {page}.",
        "image_alt": "Peta asal majlis: {caption}",
        "check": "Semak peta: adakah ini yang anda maksudkan? Jika tidak, beritahu saya.",
        "historical": "Contoh sejarah: konsultasi ditutup 27 Okt 2025.",
        "question": "Untuk memastikan saya tunjukkan cadangan yang betul: adakah anda maksudkan (1) perubahan pada jalan atau simpang sedia ada, (2) laluan baru yang dicadangkan, atau (3) anda tidak pasti?",
        "options": [
            ("Jalan atau simpang sedia ada", "Maksud saya jalan atau simpang sedia ada."),
            ("Laluan baru yang dicadangkan", "Maksud saya laluan baru."),
            ("Tak pasti", "Tak pasti."),
        ],
        "both_intro": "Berikut ialah kedua-dua cadangan supaya anda boleh bandingkan.",
        "both_intro_concern": "Untuk kebimbangan anda tentang {concern}: berikut ialah kedua-dua cadangan supaya anda boleh bandingkan.",
        "both_close": "Sila buka kedua-dua peta ini dan beritahu saya yang mana satu yang anda maksudkan.",
        "out_of_scope": "Soalan itu di luar skop pelan ini. SuaraPlan meliputi 18 peta cadangan dalam Draf Rancangan Kawasan Khas Seksyen 19, 51 dan 51A, Petaling Jaya: zon guna tanah, jalan, wifi awam, taman, dan ekonomi, transit serta kesihatan. Saya tidak dapat menjawabnya di sini.",
        "out_of_scope_invite": "Anda boleh bertanya tentang apa-apa yang dirancang di Seksyen 19, 51 atau 51A.",
        "clarify_question": "Beberapa peta dalam pelan ini mungkin berkaitan. Yang mana satu yang anda maksudkan?",
        "not_sure": ("Tak pasti, tunjukkan semua", "Tak pasti. Tunjukkan semua."),
        "several_intro": "Berikut ialah peta yang mungkin berkaitan supaya anda boleh bandingkan.",
        "several_close": "Buka peta-peta ini dan beritahu saya yang mana satu yang anda maksudkan.",
        "too_specific_related": "Peta di bawah meliputi kawasan itu. Anda boleh semak sendiri peta asal.",
        "too_specific_related_many": "Peta-peta di bawah meliputi kawasan itu. Anda boleh semak sendiri peta asal.",
        "too_specific": "Maklumat yang saya ada hanya meliputi cadangan peringkat kawasan, jadi saya tidak dapat memastikan apa yang akan berlaku pada lokasi khusus itu.",
        "too_specific_map": "SuaraPlan memadankan soalan dengan peta dalam pelan ini, yang dilukis untuk seluruh kawasan. Ia tidak menyemak maksud mana-mana peta bagi rumah, lintasan, pokok atau lot tertentu.",
        "too_specific_ask": "Ia di seksyen mana (19, 51 atau 51A), dan berdekatan jalan atau tempat apa?",
        "too_specific_listed": "Jalan yang anda sebut disenaraikan dalam cadangan di bawah. Anda boleh semak sendiri peta asal.",
        "too_specific_listed_many": "Jalan yang anda sebut disenaraikan dalam kedua-dua cadangan di bawah. Anda boleh semak sendiri peta asal.",
        "tunnel": "Draf September 2025 tidak menyebut Smart Tunnel.",
        "map_option": "{theme}, {area}",
        "tunnel_note": "Itu tidak menunjukkan sama ada mana-mana projek telah dibatalkan. Cadangan laluan baru dalam draf ini ada di bawah supaya anda boleh semak sendiri.",
        "items_label": "Disenaraikan pada peta",
        "explain_label": "Dalam bahasa mudah",
        "plan_table": "Jadual pelan bagi peta ini menyatakan: {fact}",
        "explain_source": "Berdasarkan peta majlis sahaja. Jika sesuatu tiada di peta, pelan ini tidak menyatakannya di sini.",
        "explain_fallback": "Saya tidak dapat menerangkannya dengan lebih mudah daripada ringkasan peta. Ini peta yang sedang kita bincangkan:",
    },
    "en": {
        "summary_label": "Summary",
        "reason_label": "Why this matches",
        "difference_label": "How it differs",
        "page_line": "Printed page {label} · PDF viewer page {page}",
        "link_label": "Open the official MBPJ PDF at page {page}",
        "link_hint": "If the PDF downloads or opens on its first page, go to page {page}.",
        "image_alt": "Original council map: {caption}",
        "check": "Check the map: is this what you meant? If not, tell me.",
        "historical": "Historical example: consultation closed 27 Oct 2025.",
        "question": "So I show you the right proposal: do you mean (1) changes to an existing road or junction, (2) a proposed new route, or (3) you're not sure?",
        "options": [
            ("An existing road or junction", "I mean changes to an existing road or junction."),
            ("A proposed new route", "I mean a proposed new route."),
            ("I'm not sure", "I'm not sure."),
        ],
        "both_intro": "Here are both proposals so you can compare them.",
        "both_intro_concern": "For your concern about {concern}: here are both proposals so you can compare them.",
        "both_close": "Open both maps and tell me which one you meant.",
        "out_of_scope": "That question is outside the scope of this plan. SuaraPlan covers the 18 proposal maps in MBPJ's draft special area plan for Seksyen 19, 51 and 51A, Petaling Jaya: land-use zoning, roads, public wifi, parks, and jobs, transit and health. I can't answer it here.",
        "out_of_scope_invite": "You can ask me about anything planned for Seksyen 19, 51 or 51A.",
        "clarify_question": "A few maps in the plan could fit. Which one do you mean?",
        "not_sure": ("Not sure, show me all", "I'm not sure. Show me all of them."),
        "several_intro": "Here are the maps that could fit, so you can compare them.",
        "several_close": "Open these maps and tell me which one you meant.",
        "too_specific_related": "The map below covers that area. You can check the original map yourself.",
        "too_specific_related_many": "The maps below cover that area. You can check the original maps yourself.",
        "too_specific": "The information I have covers area-level proposals only, so I cannot establish what will happen to that specific spot.",
        "too_specific_map": "SuaraPlan matches questions to the plan's maps, which are drawn for whole areas. It has not checked what any map means for one particular house, crossing, tree or lot.",
        "too_specific_ask": "Which section is it in (19, 51 or 51A), and which road or place is it near?",
        "too_specific_listed": "The road you named is listed in the proposal below. You can check the original map yourself.",
        "too_specific_listed_many": "The road you named is listed in both proposals below. You can check the original maps yourself.",
        "tunnel": "The September 2025 draft does not mention a Smart Tunnel.",
        "map_option": "{theme}, {area}",
        "tunnel_note": "That does not tell us whether any project was cancelled. The draft's new-routes proposal is below so you can check it yourself.",
        "items_label": "Listed on the map",
        "explain_label": "In plain words",
        "plan_table": "The plan's table for this map says: {fact}",
        "explain_source": "Based only on the council's map. If something isn't on the map, the plan doesn't say it here.",
        "explain_fallback": "I couldn't put that more simply than the map's own summary. Here's the map we were talking about:",
    },
}

REMOVED_MESSAGE = "(message removed)"
RETRY_MESSAGE = (
    "Sorry, I couldn't interpret that reliably. Please ask again in different words, or name the section "
    "(19, 51 or 51A) and the topic. / "
    "Maaf, saya tidak dapat memahami mesej itu dengan pasti. Sila tanya sekali lagi dengan perkataan lain, "
    "atau nyatakan seksyen (19, 51 atau 51A) dan topiknya."
)

BLOCKED_MESSAGE = (
    "Sorry, I can't help with that message. Please ask about MBPJ's draft plan for Seksyen 19, 51 or 51A. / "
    "Maaf, saya tidak dapat membantu dengan mesej itu. Sila tanya tentang draf pelan MBPJ untuk Seksyen 19, 51 atau 51A."
)

# ------------------------------------------------------------- model prompt


def _catalogue_for_prompt():
    lines = ["DETAILED ROAD MAPS FOR SEKSYEN 51A"]
    for pid in ALLOWED_IDS:
        p = PROPOSALS[pid]
        lines.append("MAP %s" % pid)
        lines.append("EN: " + p["description_en"])
        lines.append("BM: " + p["description_ms"])
        lines.append("Items: " + "; ".join(p["catalogue_items_from_document"]))
        lines.append("")
    lines.append("ALL PROPOSAL MAPS IN THE PLAN (id | theme | area | what it shows | words printed on the map)")
    for pid in FIGURE_IDS:
        f = FIGURES[pid]
        lines.append("%s | %s | %s | %s | %s" % (pid, THEMES[f["theme"]]["en"], f["area"], f["summary_en"], f["map_text"]))
    return "\n".join(lines)


SYSTEM_PROMPT = _load_prompt("classifier") % _catalogue_for_prompt()

TOOL_CONFIG = {
    "tools": [
        {
            "toolSpec": {
                "name": "record_outcome",
                "description": "Record how the resident's concern maps to the verified catalogue.",
                "inputSchema": {
                    "json": {
                        "type": "object",
                        "properties": {
                            "outcome": {"type": "string", "enum": list(OUTCOMES)},
                            "proposal_id": {"type": "string", "enum": list(FIGURE_IDS) + ["NONE"]},
                            "candidates": {"type": "array", "items": {"type": "string", "enum": list(FIGURE_IDS)}},
                            "language": {"type": "string", "enum": list(LANGUAGES)},
                            "reason": {"type": "string"},
                            "concern_summary": {"type": "string"},
                        },
                        "required": ["outcome", "proposal_id", "language"],
                    }
                },
            }
        }
    ],
    "toolChoice": {"tool": {"name": "record_outcome"}},
}

_client = None


def _bedrock():
    global _client
    if _client is None:
        import boto3
        from botocore.config import Config

        # A call that hangs must fail well inside the Lambda's 25 seconds. botocore's own retries are off
        # (max_attempts=1 means one try) because _with_retry below does the limited, timed retry.
        _client = boto3.client(
            "bedrock-runtime",
            config=Config(connect_timeout=CONNECT_TIMEOUT, read_timeout=READ_TIMEOUT, retries={"max_attempts": 1}),
        )
    return _client


CONNECT_TIMEOUT = 3
READ_TIMEOUT = 12
# The longest one model call can take before it gives up.
ATTEMPT_SECONDS = CONNECT_TIMEOUT + READ_TIMEOUT


# Retry a busy or slow model after 1, 2 and 4 seconds, then give up with a clear message. A retry starts only
# while a whole attempt still fits in the request budget (RETRY_MARGIN), so a live request usually gets the first
# two and then the fallback model.
RETRY_DELAYS = (1, 2, 4)
RETRYABLE_CODES = {
    "ThrottlingException",
    "ServiceUnavailableException",
    "ModelNotReadyException",
    "ModelTimeoutException",
    "InternalServerException",
}
TIMEOUT_ERRORS = {"ReadTimeoutError", "ConnectTimeoutError", "EndpointConnectionError"}
# Retrying stops when less than this many seconds of the request budget would remain after the wait. It is a whole
# attempt: a model that hung for its 12 seconds must not be tried again when the second try could only end after
# the Lambda's 25 seconds, which the resident would see as a bare gateway error instead of the busy message.
RETRY_MARGIN = ATTEMPT_SECONDS
REQUEST_BUDGET = 22
_deadline = 0.0


def start_request():
    """Called at the start of each request: the model calls and retries must finish inside this budget."""
    global _deadline
    _deadline = time.monotonic() + REQUEST_BUDGET


def _error_code(exc):
    return getattr(exc, "response", {}).get("Error", {}).get("Code", "")


def is_busy_error(exc):
    """True when the model was throttled, unavailable or too slow, so the resident should simply try again."""
    code = _error_code(exc)
    return code in RETRYABLE_CODES or code == "ServiceQuotaExceededException" or type(exc).__name__ in TIMEOUT_ERRORS


def _with_retry(call):
    for attempt, delay in enumerate((*RETRY_DELAYS, None)):
        try:
            return call()
        except Exception as exc:  # noqa: BLE001 - only busy or slow errors are retried
            # A quota error will not clear in a few seconds, so it is reported at once.
            retryable = is_busy_error(exc) and _error_code(exc) != "ServiceQuotaExceededException"
            if delay is None or not retryable or time.monotonic() + delay + RETRY_MARGIN > _deadline:
                raise
            logger.warning("Model busy, retry %d in %ds (%s)", attempt + 1, delay, type(exc).__name__)
            time.sleep(delay)


class GuardrailBlocked(Exception):
    """The Bedrock guardrail stopped the resident's message or the model's reply."""


class ToneBlocked(GuardrailBlocked):
    """Only the guardrail's neutrality rules (denied topics, word list) stopped the model's tool output.
    The model's words are dropped; its closed choices (outcome, map ids, language, tag) are still valid,
    and the reply shows only checked records. tool_input holds the model's answer with every free-text field removed."""

    def __init__(self, tool_input):
        super().__init__("tone")
        self.tool_input = tool_input


# Tool fields a model fills with its own words. Everything else in a tool answer is a closed choice from an enum.
FREE_TEXT_FIELDS = ("reason", "concern_summary", "answer", "points", "overview", "issues", "headline", "action")
TONE_POLICIES = {"topicPolicy", "wordPolicy"}


def _blocked_policies(checked):
    """Which guardrail policies blocked something in an ApplyGuardrail result. Unknown shapes count as a full block."""
    found = set()
    for assessment in checked.get("assessments") or [{"unknown": True}]:
        if not isinstance(assessment, dict):
            return {"unknown"}
        for policy, detail in assessment.items():
            if policy in ("invocationMetrics", "appliedGuardrailDetails"):
                continue
            if json.dumps(detail, default=str).find('"BLOCKED"') >= 0 or policy == "unknown":
                found.add(policy)
    return found or {"unknown"}


def _without_free_text(tool_input):
    return {k: v for k, v in tool_input.items() if k not in FREE_TEXT_FIELDS} if isinstance(tool_input, dict) else None


def _guardrail():
    if not (GUARDRAIL_ID and GUARDRAIL_VERSION):
        raise RuntimeError("GUARDRAIL_ID and GUARDRAIL_VERSION must be set; no model call is made without the guardrail")
    return {"guardrailIdentifier": GUARDRAIL_ID, "guardrailVersion": GUARDRAIL_VERSION}


def _strings(value):
    """Every non-empty string inside a tool call's arguments."""
    if isinstance(value, str):
        return [value] if value.strip() else []
    if isinstance(value, dict):
        return [s for v in value.values() for s in _strings(v)]
    if isinstance(value, list):
        return [s for v in value for s in _strings(v)]
    return []


# The fallback model starts only if this many seconds of the request budget are left, so it can finish in time.
FALLBACK_MIN_SECONDS = ATTEMPT_SECONDS


def _converse_with_fallback(guardrail, request):
    """Call the main model (with its retries). If that still fails, answer with the fallback model once."""

    def call(model_id):
        return _with_retry(
            lambda: _bedrock().converse(guardrailConfig=dict(guardrail, trace="disabled"), **dict(request, modelId=model_id))
        )

    try:
        return call(request["modelId"])
    except Exception as exc:  # noqa: BLE001 - any model failure may be covered by the fallback
        fallback = FALLBACK_MODEL_ID
        if not fallback or fallback == request["modelId"] or _deadline - time.monotonic() < FALLBACK_MIN_SECONDS:
            raise
        # A busy main model clears by itself, so that is a warning. Anything else (access refused, a wrong model ID)
        # fails on every request while the fallback hides it from residents, so it is logged as an error: the
        # logged-errors alarm then tells the team. Only the error code is logged, never the message.
        level = logging.WARNING if is_busy_error(exc) else logging.ERROR
        logger.log(level, "Main model failed (%s); using the fallback model", _error_code(exc) or type(exc).__name__)
        return call(fallback)


def _converse(**request):
    """Every model call goes through here, so the guardrail is attached to all of them.

    guardrailConfig checks the messages sent to the model and any plain text it writes back. Bedrock does not check
    tool-call arguments, and every answer in this app comes back as one, so their strings are checked as output with
    ApplyGuardrail. Raises GuardrailBlocked when either check intervenes."""
    guardrail = _guardrail()
    response = _converse_with_fallback(guardrail, request)
    if response.get("stopReason") == "guardrail_intervened":
        raise GuardrailBlocked("conversation")
    blocks = response.get("output", {}).get("message", {}).get("content", [])
    texts = [s for block in blocks for s in _strings((block.get("toolUse") or {}).get("input"))]
    if texts:
        checked = _with_retry(
            lambda: _bedrock().apply_guardrail(source="OUTPUT", content=[{"text": {"text": t}} for t in texts], **guardrail)
        )
        if checked.get("action") == "GUARDRAIL_INTERVENED":
            if _blocked_policies(checked) <= TONE_POLICIES:
                tool = next((b["toolUse"] for b in blocks if isinstance(b.get("toolUse"), dict)), {})
                raise ToneBlocked(_without_free_text(tool.get("input")))
            raise GuardrailBlocked("tool output")
    return response


def call_model(messages):
    """Send the conversation to Bedrock and return the raw model output dict, or None."""
    try:
        response = _converse(
            modelId=MODEL_ID,
            system=[{"text": SYSTEM_PROMPT}],
            messages=[{"role": m["role"], "content": [{"text": m["content"]}]} for m in messages],
            inferenceConfig={"maxTokens": 1024},
            toolConfig=TOOL_CONFIG,
        )
    except ToneBlocked as blocked:
        # The model took a side in its reason or summary. Its choice of map still stands; its words are dropped.
        logger.warning("Guardrail dropped one-sided wording from the classifier")
        return blocked.tool_input
    blocks = response.get("output", {}).get("message", {}).get("content", [])
    for block in blocks:
        tool_use = block.get("toolUse")
        if tool_use and tool_use.get("name") == "record_outcome" and isinstance(tool_use.get("input"), dict):
            return tool_use["input"]
    # Fallback for a model that answers in text instead of calling the tool.
    for block in blocks:
        text = block.get("text")
        if text:
            match = re.search(r"\{.*\}", text, re.DOTALL)
            if match:
                try:
                    parsed = json.loads(match.group(0))
                except ValueError:
                    continue
                if isinstance(parsed, dict):
                    return parsed
    return None


# ---------------------------------------------------------------- explainer


def _entry_for_prompt(pid):
    f = FIGURES[pid]
    lines = [
        "Map: " + f["caption_ms_exact"],
        "Area: " + f["area"],
        "Summary: " + f["summary_en"],
        "Words printed on the map (Malay labels and legend, in no particular order; a measurement in brackets "
        "belongs only to the label just before it): " + f["map_text"],
    ]
    if pid in PROPOSALS:
        p = PROPOSALS[pid]
        lines.append("Description: " + p["description_en"])
        lines.append("Items listed in the plan's table:")
        lines.extend("- " + item for item in p["catalogue_items_from_document"] if item not in PLAN_FACTS[pid])
        if PLAN_FACTS[pid]:
            lines.append("Cost and phases the plan's table gives for this map (this is what the plan says about how much and when):")
            lines.extend("- " + fact for fact in PLAN_FACTS[pid])
    return "\n".join(lines)


EXPLAIN_PROMPT = _load_prompt("explainer")

EXPLAIN_TOOL = {
    "tools": [
        {
            "toolSpec": {
                "name": "explain_map",
                "description": "Explain the map in plain words using only the map entry.",
                "inputSchema": {
                    "json": {
                        "type": "object",
                        "properties": {
                            "answer": {"type": "string"},
                            "points": {"type": "array", "items": {"type": "string"}, "minItems": 3, "maxItems": 5},
                        },
                        "required": ["answer", "points"],
                    }
                },
            }
        }
    ],
    "toolChoice": {"tool": {"name": "explain_map"}},
}


def _fence(text):
    """Untrusted text goes inside a tag pair in the prompt. Angle brackets are removed so it can't close the tag."""
    return text.replace("<", " ").replace(">", " ")


def call_explainer(pid, messages, language):
    """Second, narrow model call: sees only one map's checked entry and the resident's latest question."""
    system = EXPLAIN_PROMPT.replace("{language}", "Bahasa Malaysia" if language == "ms" else "English") % _entry_for_prompt(pid)
    reminder = "Jawab dalam Bahasa Malaysia." if language == "ms" else "Answer in English."
    response = _converse(
        modelId=MODEL_ID,
        system=[{"text": system}],
        messages=[{"role": "user", "content": [{"text": "<resident_question>\n" + _fence(messages[-1]["content"])
                                                   + "\n</resident_question>\n\n" + reminder}]}],
        inferenceConfig={"maxTokens": 800},
        toolConfig=EXPLAIN_TOOL,
    )
    for block in response.get("output", {}).get("message", {}).get("content", []):
        tool_use = block.get("toolUse")
        if tool_use and tool_use.get("name") == "explain_map" and isinstance(tool_use.get("input"), dict):
            return tool_use["input"]
    return None


# --------------------------------------------------------------- validation

_REFERENCE_RES = (
    re.compile(r"https?://|www\.|\.pdf|\.gov|\.com|#page", re.IGNORECASE),
    re.compile(r"\bD\s?-\s?\d+", re.IGNORECASE),
    re.compile(r"\b(pages?|pg|halaman|muka\s*surat|m/s)\.?\s*\d+", re.IGNORECASE),
    re.compile(r"\bRM\s?\d", re.IGNORECASE),
    re.compile(r"\b(19|20)\d\d\b"),
)
_FIGURE_RE = re.compile(r"\b[A-H]\s?\d\.\d\b", re.IGNORECASE)


def clean_free_text(value, max_chars, proposal_id=None):
    """Return model free text only if it carries no reference the catalogue did not supply."""
    if not isinstance(value, str):
        return None
    text = " ".join(scrub(value).split())
    if not text or len(text) > max_chars:
        return None
    if unsafe_model_text(text) or any(rx.search(text) for rx in _REFERENCE_RES):
        return None
    for match in _FIGURE_RE.finditer(text):
        if match.group(0).replace(" ", "").upper() != proposal_id:
            return None
    for match in _ITEM_CODE_RE.finditer(text):
        if proposal_id is None or _item_code(match) not in ITEM_CODES.get(proposal_id, set()):
            return None
    return text


def _source_text(pid):
    """Everything the catalogue says about one map: the only facts an explanation may use."""
    f = FIGURES[pid]
    parts = [f["summary_en"], f["summary_ms"], f["map_text"], f["caption_ms_exact"], f["area"]]
    if pid in PROPOSALS:
        p = PROPOSALS[pid]
        parts += [p["description_en"], p["description_ms"]] + p["catalogue_items_from_document"]
    return " ".join(parts)


SOURCES = {pid: _source_text(pid) for pid in FIGURE_IDS}
# A whole number as written, thousands separators included, so "66,800,000" is one number and not three.
_NUMBER_RE = re.compile(r"\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?")
_MILLION_RE = re.compile(r"\s*(?:million|juta)\b", re.IGNORECASE)
# Talking about the resident instead of to them. "Penduduk" on its own is fine ("untuk penduduk warga emas").
_NARRATION_RE = re.compile(r"\bthe resident\b|\bpenduduk\s+(?:itu|ini|tersebut|bertanya|menyebut|meminta|mahu|ingin)\b", re.IGNORECASE)


def _canonical(number):
    """'66,800,000' -> '66800000', '0.60' -> '0.6', '03' -> '3': one spelling per value."""
    whole, _, fraction = number.replace(",", "").partition(".")
    fraction = fraction.rstrip("0")
    return str(int(whole)) + ("." + fraction if fraction else "")


def _numbers_in(source):
    values = {_canonical(n) for n in _NUMBER_RE.findall(source)}
    millions = set()
    for value in values:
        if "." not in value and int(value) >= 1000000:
            whole, rest = divmod(int(value), 1000000)
            millions.add(_canonical("%d.%06d" % (whole, rest)))
    return values, millions


SOURCE_NUMBERS = {pid: _numbers_in(SOURCES[pid]) for pid in FIGURE_IDS}


# The catalogue says nothing about one resident's property or about dates it does not print.
_PERSONAL_EFFECT_RE = re.compile(
    r"\b(?:your|my)\s+(?:\w+\s+)?(?:house|home|property|land|lot|shop|business|driveway)\b"
    r"|\b(?:rumah|tanah|lot|kedai|premis|perniagaan)\s+(?:anda|saya|awak|kamu)\b"
    r"|\b(?:will|would|may|might|could)\s+be\s+(?:affected|acquired|demolished|taken)\b"
    r"|\b(?:akan|mungkin|boleh)\s+(?:terjejas|diambil\s+alih|dirobohkan)\b",
    re.IGNORECASE)
_INFERRED_TIME_RE = re.compile(
    r"\b(?:next|this)\s+(?:year|month|week)\b|\bsoon\b|\bshortly\b"
    r"|\b(?:tahun|bulan|minggu)\s+(?:depan|ini)\b|\b(?:tidak|tak)\s+lama\b",
    re.IGNORECASE)


def clean_explanation_line(value, pid, max_chars):
    """A plain-words line about one map. It may repeat numbers, road numbers and item codes only when
    that map's catalogue entry has them, so it cannot bring in a figure the council didn't print."""
    if not isinstance(value, str):
        return None
    text = " ".join(scrub(value).split()).strip(" -*\u2022")
    if not text or len(text) > max_chars or unsafe_model_text(text):
        return None
    # Links, printed-page labels and page numbers never; costs and years only when the map's entry has them.
    if any(rx.search(text) for rx in _REFERENCE_RES[:3]) or _NARRATION_RE.search(text) or _INTERNAL_LABEL_RE.search(text):
        return None
    if _PERSONAL_EFFECT_RE.search(text) or _INFERRED_TIME_RE.search(text):
        return None
    source = SOURCES[pid]
    for match in _FIGURE_RE.finditer(text):
        if match.group(0).replace(" ", "").upper() != pid:
            return None
    for match in _ITEM_CODE_RE.finditer(text):
        if _item_code(match) not in ITEM_CODES.get(pid, set()):
            return None
    # Every number must be one the entry prints in full. "RM 68 million" may stand for "RM 68,000,000",
    # but a part of a number ("RM 68,000") or a rounded one may not.
    values, millions = SOURCE_NUMBERS[pid]
    for match in _NUMBER_RE.finditer(text):
        number = _canonical(match.group(0))
        if _MILLION_RE.match(text, match.end()):
            ok = number in millions
        elif re.search(r"\bRM\s?$", text[:match.start()], re.IGNORECASE):
            # An amount of money must be a whole cost the entry prints, with no other unit after it
            # ("RM 66m", "RM 66 billion" and "RM 20" are not the plan's RM 66,800,000).
            unit = re.match(r"\s?(m|mil|mio|k|b|bn|bil|bilion|billion|ribu|thousand|trillion)\b", text[match.end():], re.IGNORECASE)
            ok = not unit and "." not in number and int(number) >= 1000000 and number in values
        else:
            ok = number in values
        if not ok:
            return None
    for road in _ROAD_NUMBER_RE.findall(text):
        if road.upper() not in source.upper():
            return None
    return text


_MALAY_WORDS = frozenset(
    "saya aku kami kita anda awak nak hendak mahu yang dan atau akan tak tidak bukan ini itu bila apa mana "
    "kenapa bagaimana macam adakah ada baru baharu dekat maksud dengan untuk boleh pasti simpang cadangan "
    "laluan sedia dengar tengok lihat rumah lori sampah minggu depan ke di dari pada juga sudah belum naik "
    "taraf berubah tentang terowong buat masuk terus kah lebar lebarkan lintasan pejalan kaki".split()
)
_ENGLISH_WORDS = frozenset(
    "the is are was what will would they there to of in and my be a an not sure i i'm mean new existing road "
    "roads route junction both it that this do does how when where why which about happening still on at".split()
)
_ENGLISH_IN_REASON_RE = re.compile(r"\b(the|which|this|that|matches|resident|proposal|about|asks?|asked)\b", re.IGNORECASE)
_THIRD_PERSON_RE = re.compile(r"\b(the resident|penduduk)\b", re.IGNORECASE)
_INTERNAL_LABEL_RE = re.compile(r"\b[A-Z]{3,}(_[A-Z]+)+\b")


def _language_evidence(text):
    words = re.findall(r"(?<![\w/])[a-z']+(?![\w/])", text.lower())
    if any(word in _MALAY_WORDS for word in words):
        return "ms"
    if any(word in _ENGLISH_WORDS for word in words):
        return "en"
    return None


def detect_language(text, model_language, earlier_texts=()):
    """English only when the message has no Malay words. Road and place names do not count.
    A message with no words at all (such as "2", answering a question) keeps the language the resident
    used before it. Otherwise, with no evidence either way, keep the model's answer, else English."""
    found = _language_evidence(text)
    if found:
        return found
    if not re.search(r"[A-Za-z]{2,}", text):
        for earlier in reversed(list(earlier_texts)):
            found = _language_evidence(earlier)
            if found:
                return found
    return model_language if model_language in LANGUAGES else "en"


def clean_reason(value, proposal_id, language):
    """The 'why this matches' text: no invented references, and written to the resident in their language."""
    text = clean_free_text(value, MAX_REASON_CHARS, proposal_id)
    if not text or _THIRD_PERSON_RE.search(text) or _INTERNAL_LABEL_RE.search(text):
        return None
    if language == "ms" and _ENGLISH_IN_REASON_RE.search(text):
        return None
    return text


_KIND_OF_CHANGE_RE = re.compile(
    r"\b(new|baru|baharu|ramp|tanjakan|link|sambungan|widen\w*|lebar\w*|upgrad\w*|naik\s*taraf|improv\w*|"
    r"tambah\s*baik|penambahbaikan|traffic\s*lights?|lampu|signal\w*|junctions?|simpang|persimpangan|existing|"
    r"sedia\s*ada|roundabout|bulatan|lanes?|lorong|one-way|two-way|sehala|dua\s*hala|u-turn)\b",
    re.IGNORECASE,
)


# The zoning maps print the station names as labels, which can pull a station question onto them.
ZONING_IDS = ("A1.1", "A1.2", "A1.3")
STATION_MAP = "H1.2"
_STATION_RE = re.compile(
    r"\b(?:LRT|KTM|MRT|stesen|station|stations|transit)\b|asia\s*jaya|dato'?\s*harun",
    re.IGNORECASE,
)
_STATION_CAPS_RE = re.compile(r"\b(?:TOD|TAD)\b")  # capitals only: "a tad" is not a station area
_ZONING_WORDS_RE = re.compile(r"\b(?:zon|zoning|zoned|zone|zones)\b|guna\s*tanah|land[\s-]*use", re.IGNORECASE)


def _station_question_on_zoning_map(proposal_id, text):
    """True when the model put a question about a station area on a zoning map."""
    return proposal_id in ZONING_IDS and bool(_STATION_RE.search(text) or _STATION_CAPS_RE.search(text))


def _names_shared_road_only(text):
    """True when the message names a road listed in BOTH proposals and no word says which kind of change."""
    shared = ROADS["B1.3"] & ROADS["B1.5"]
    return bool(_roads_in(text) & shared) and not _KIND_OF_CHANGE_RE.search(text)


_TUNNEL_RE = re.compile(r"tunnel|terowong", re.IGNORECASE)


def is_clarification(assistant_text):
    """True when an assistant message asked the resident which map they meant."""
    return any(TEXT[lang][key] in assistant_text for lang in LANGUAGES for key in ("question", "clarify_question"))


def validate(raw, latest_user_text, earlier_user_texts=(), after_clarification=False):
    """Check model output against the allowed states and proposal IDs. None means invalid.
    After a clarification, which shows its candidate maps, the resident is answering it: a reply that
    reads as a follow-up about one candidate is treated as choosing that map."""
    if _TUNNEL_RE.search(latest_user_text):
        # Any message about a tunnel gets the one checked statement, whatever the model returned.
        model_language = raw.get("language") if isinstance(raw, dict) else None
        return {"outcome": "TUNNEL_NOT_MENTIONED", "proposal_id": None, "candidates": [],
                "language": detect_language(latest_user_text, model_language, earlier_user_texts),
                "reason": None, "concern": None, "explanation": None}
    if not isinstance(raw, dict):
        return None
    outcome = raw.get("outcome")
    if outcome not in OUTCOMES:
        return None
    language = detect_language(latest_user_text, raw.get("language"), earlier_user_texts)
    if outcome == "EXPLAIN" and after_clarification:
        outcome = "MATCH"
    proposal_id = None
    candidates = []
    override_reason = False
    if isinstance(raw.get("candidates"), list):
        for cid in raw["candidates"]:
            if isinstance(cid, str) and cid in FIGURES and cid not in candidates:
                candidates.append(cid)
        candidates = sorted(candidates[:MAX_CANDIDATES], key=FIGURE_IDS.index)
    if outcome == "EXPLAIN":
        proposal_id = raw.get("proposal_id")
        if not isinstance(proposal_id, str) or proposal_id not in FIGURES:
            return None
        candidates = []
    if outcome == "MATCH":
        proposal_id = raw.get("proposal_id")
        if not isinstance(proposal_id, str) or proposal_id not in FIGURES:
            return None
        candidates = []
        if proposal_id in ALLOWED_IDS and _names_shared_road_only(latest_user_text):
            outcome, proposal_id = "CLARIFY", None
        elif _station_question_on_zoning_map(proposal_id, latest_user_text):
            if _ZONING_WORDS_RE.search(latest_user_text):
                # Zoning near a station really could be either map: ask which.
                outcome, candidates, proposal_id = "CLARIFY", sorted({proposal_id, STATION_MAP}, key=FIGURE_IDS.index), None
            else:
                # The model's reason was written for the zoning map, so it is dropped with it.
                proposal_id, override_reason = STATION_MAP, True
    if (outcome == "CLARIFY" and STATION_MAP in candidates
            and all(c == STATION_MAP or c in ZONING_IDS for c in candidates)
            and _station_question_on_zoning_map(ZONING_IDS[0], latest_user_text)
            and not _ZONING_WORDS_RE.search(latest_user_text)):
        # A station question with no zoning words needs no choice: it is the station map.
        outcome, proposal_id, candidates, override_reason = "MATCH", STATION_MAP, [], True
    if outcome in ("CLARIFY", "BOTH") and set(candidates) == set(ALLOWED_IDS):
        candidates = []  # the two Seksyen 51A road maps keep their own tested question
    if outcome == "CLARIFY" and len(candidates) == 1:
        outcome, proposal_id, candidates = "MATCH", candidates[0], []
    if outcome == "TOO_SPECIFIC":
        candidates = candidates[:2]
    elif outcome not in ("CLARIFY", "BOTH"):
        candidates = []
    return {
        "outcome": outcome,
        "proposal_id": proposal_id,
        "candidates": candidates,
        "language": language,
        "reason": clean_reason(raw.get("reason"), proposal_id, language) if outcome == "MATCH" and not override_reason else None,
        "concern": clean_free_text(raw.get("concern_summary"), MAX_SUMMARY_CHARS),
        "explanation": None,
    }


_NEGATION_RE = re.compile(
    r"\b(?:doesn't|does not|didn't|did not|isn't|is not|aren't|are not|won't|cannot|can't|not|no|never|unknown|unclear|"
    r"tidak|tak|tiada|belum|bukan)\b", re.IGNORECASE)
_COST_OR_TIMING_RE = re.compile(
    r"\b(?:when|how much|cost\w*|price\w*|budget\w*|date\w*|timing|timeline|schedule\w*|phase\w*|"
    r"bila|kos\w*|harga\w*|bajet\w*|tarikh\w*|fasa\w*|jadual\w*|masa)\b", re.IGNORECASE)
_CLAUSE_SPLIT_RE = re.compile(r"[,;.:]|\b(?:and|but|while|dan|tetapi|tapi|manakala)\b", re.IGNORECASE)
# A question about cost or timing. "Berapa lorong" (how many lanes) and "when" used as a joining word are not.
_WHEN_OR_COST_RE = re.compile(
    r"\b(?:how much|cost\w*|price\w*|budget\w*|timeline|timing|phase\w*|how long|how soon|"
    r"when\s+(?:will|would|is|are|was|does|do|did|can|could|should|it|they|this|that|the)|"
    r"bila|siap|kos\w*|harga\w*|bajet\w*|fasa\w*|tarikh\w*|berapa\s+(?:lama|juta|ringgit|banyak))\b", re.IGNORECASE)
_COST_WORDS_RE = re.compile(r"\bRM\b|\bringgit\b|\bjuta\b|\bmillion\b", re.IGNORECASE)


def _denies_cost_or_timing(line):
    """True when a line says the plan or map gives no cost, date or phasing ("the cost is not given",
    "doesn't say when", "kos tidak dinyatakan"). Checked clause by clause, so "these roads do not exist
    yet, and the plan lists them in phases" is not a denial."""
    for clause in _CLAUSE_SPLIT_RE.split(line.replace("\u2019", "'")):
        if _NEGATION_RE.search(clause) and _COST_OR_TIMING_RE.search(clause):
            return True
    return False


_FACT_RE = re.compile(r"^Estimated cost (RM [\d,]+); phases (.+)$")


def _fact_in(fact, language):
    """The record's cost and phase line in the reply's language. Only the words change: the amount and
    the years are copied exactly as the record has them. A line in any other shape is left as it is."""
    match = _FACT_RE.match(fact)
    if language != "ms" or not match:
        return fact
    return "anggaran kos %s; fasa %s" % (match.group(1), match.group(2))


def clean_explanation(raw, pid, language, question=""):
    """The explainer's answer and points, kept only where every number and code is in the map's entry.
    Where the checked record gives a cost and phases for the map, the reply cannot claim the plan
    doesn't say, and a question about cost or timing always gets the record's own line, unchanged."""
    if not isinstance(raw, dict):
        return None
    answer = clean_explanation_line(raw.get("answer"), pid, MAX_ANSWER_CHARS)
    points = []
    for point in raw.get("points") if isinstance(raw.get("points"), list) else []:
        line = clean_explanation_line(point, pid, MAX_POINT_CHARS)
        if line and line not in points:
            points.append(line)
    if language == "ms":
        answer = answer if answer and not _ENGLISH_IN_REASON_RE.search(answer) else None
        points = [p for p in points if not _ENGLISH_IN_REASON_RE.search(p)]
    facts = PLAN_FACTS.get(pid, [])
    if facts:
        points = [p for p in points if not _denies_cost_or_timing(p)]
        if answer and _denies_cost_or_timing(answer):
            answer = None
        if _WHEN_OR_COST_RE.search(question or ""):
            # The record's line replaces the model's own wording of the cost and phases, so each figure
            # appears once, exactly as checked.
            big = {n for fact in facts for n in _numbers_in(fact)[0] if len(n) >= 4}
            restates = lambda p: bool(_COST_WORDS_RE.search(p)) or any(_canonical(n) in big for n in _NUMBER_RE.findall(p))  # noqa: E731
            points = [TEXT[language]["plan_table"].format(fact=_fact_in(fact, language)) for fact in facts] + [p for p in points if not restates(p)]
    if points and not answer:
        # The points are sound but the lead sentence was dropped (wrong language, or it denied something
        # the record states): lead with the map's own checked summary instead of losing the explanation.
        answer = FIGURES[pid]["summary_" + language]
    return {"answer": answer, "points": points[:MAX_POINTS]} if answer and points else None


# ----------------------------------------------------------------- response


def _card(pid, lang, reason=None, with_difference=False):
    f = FIGURES[pid]
    t = TEXT[lang]
    card = {
        "id": pid,
        "document_title": _CATALOGUE["source_document"]["title"],
        "area": f["area"],
        "theme": f["theme"],
        "theme_label": THEMES[f["theme"]][lang],
        "caption": f["caption_ms_exact"],
        "summary_label": t["summary_label"],
        "summary": f["summary_" + lang],
        "printed_page_label": f["printed_page_label"],
        "pdf_page": f["pdf_page"],
        "page_count": PAGE_COUNT,
        "page_line": t["page_line"].format(label=f["printed_page_label"], page=f["pdf_page"]),
        "page_link": f["page_link"],
        "link_label": t["link_label"].format(page=f["pdf_page"]),
        "link_hint": t["link_hint"].format(page=f["pdf_page"]),
        "image": f["image_file"],
        "image_preview": f["image_preview"],
        "image_alt": t["image_alt"].format(caption=f["caption_ms_exact"]),
    }
    if reason:
        card["reason_label"] = t["reason_label"]
        card["reason"] = reason
    if pid in PROPOSALS:
        card["items_label"] = t["items_label"]
        card["items"] = list(PROPOSALS[pid]["catalogue_items_from_document"])
    if with_difference and pid in DIFFERENCE:
        card["difference_label"] = t["difference_label"]
        card["difference"] = DIFFERENCE[pid][lang]
    return card


def _map_option(pid, lang):
    f = FIGURES[pid]
    return TEXT[lang]["map_option"].format(theme=THEMES[f["theme"]][lang], area=f["area"])


def _plain_text(body):
    lines = list(body["intro"])
    if body.get("explain"):
        ex = body["explain"]
        lines.append(ex["answer"])
        lines.extend("- " + point for point in ex["points"])
        lines.append("(%s, %s)" % (ex["source"]["caption"], ex["source"]["page_line"]))
    for card in body["proposals"]:
        lines.append("")
        lines.append(card["caption"])
        lines.append("%s: %s" % (card["summary_label"], card["summary"]))
        if card.get("reason"):
            lines.append("%s: %s" % (card["reason_label"], card["reason"]))
        if card.get("difference"):
            lines.append("%s: %s" % (card["difference_label"], card["difference"]))
        lines.append(card["page_line"])
        lines.append(card["page_link"])
    if body["proposals"]:
        lines.append("")
    if body["question"]:
        lines.append(body["question"])
    lines.extend(body["outro"])
    if body["historical"]:
        lines.append(body["historical"])
    return "\n".join(lines).strip()


def build_response(result, user_texts):
    """Turn a validated result into the reply. Every reference comes from the catalogue."""
    lang = result["language"]
    t = TEXT[lang]
    outcome = result["outcome"]
    body = {
        "outcome": outcome,
        "language": lang,
        "intro": [],
        "proposals": [],
        "question": None,
        "options": [],
        "outro": [],
        "historical": None,
        "explain": None,
    }

    if outcome == "EXPLAIN" and result["explanation"]:
        source = _card(result["proposal_id"], lang)
        body["explain"] = {
            "label": t["explain_label"],
            "answer": result["explanation"]["answer"],
            "points": result["explanation"]["points"],
            "note": t["explain_source"],
            "source": source,
        }
    elif outcome == "EXPLAIN":
        body["intro"] = [t["explain_fallback"]]
        body["proposals"] = [_card(result["proposal_id"], lang)]
    elif outcome == "MATCH":
        body["proposals"] = [_card(result["proposal_id"], lang, reason=result["reason"])]
        body["outro"] = [t["check"]]
    elif outcome == "CLARIFY" and result["candidates"]:
        body["proposals"] = [_card(pid, lang) for pid in result["candidates"]]
        body["question"] = t["clarify_question"]
        body["options"] = [
            {"label": _map_option(pid, lang), "send": _map_option(pid, lang), "choice": [pid]} for pid in result["candidates"]
        ] + [{"label": t["not_sure"][0], "send": t["not_sure"][1], "choice": list(result["candidates"])}]
    elif outcome == "CLARIFY":
        # Both road maps are shown as candidates so the resident can compare them before choosing.
        body["proposals"] = [_card(pid, lang, with_difference=True) for pid in ALLOWED_IDS]
        body["question"] = t["question"]
        body["options"] = [{"label": label, "send": send, "choice": list(choice)}
                           for (label, send), choice in zip(t["options"], ROAD_CHOICES, strict=True)]
    elif outcome == "BOTH" and result["candidates"]:
        body["intro"] = [t["several_intro"]]
        body["proposals"] = [_card(pid, lang) for pid in result["candidates"]]
        body["outro"] = [t["several_close"]]
    elif outcome == "BOTH":
        if result["concern"]:
            body["intro"] = [t["both_intro_concern"].format(concern=result["concern"])]
        else:
            body["intro"] = [t["both_intro"]]
        body["proposals"] = [_card(pid, lang, with_difference=True) for pid in ALLOWED_IDS]
        body["outro"] = [t["both_close"]]
    elif outcome == "OUT_OF_SCOPE":
        body["intro"] = [t["out_of_scope"], t["out_of_scope_invite"]]
    elif outcome == "TOO_SPECIFIC":
        body["intro"] = [t["too_specific"], t["too_specific_map"]]
        named = set()
        for text in user_texts:
            named |= _roads_in(text)
        listed = [pid for pid in ALLOWED_IDS if named & ROADS[pid]]
        if listed:
            body["intro"].append(t["too_specific_listed_many" if len(listed) > 1 else "too_specific_listed"])
            body["proposals"] = [_card(pid, lang, with_difference=len(listed) > 1) for pid in listed]
        elif result["candidates"]:
            body["intro"].append(t["too_specific_related_many" if len(result["candidates"]) > 1 else "too_specific_related"])
            body["proposals"] = [_card(pid, lang) for pid in result["candidates"]]
        else:
            body["question"] = t["too_specific_ask"]
    elif outcome == "TUNNEL_NOT_MENTIONED":
        body["intro"] = [t["tunnel"], t["tunnel_note"]]
        body["proposals"] = [_card("B1.5", lang)]

    if body["proposals"]:
        body["historical"] = t["historical"]
    body["text"] = _plain_text(body)
    return body



# ------------------------------------------------------------- small talk

# Greetings, thanks and other small talk get a short friendly reply with a few starter questions. The message is
# only ever one of these fixed phrases, so no model call is made and nothing is counted in the council's pulse.
_SMALL_TALK_PIECES = {
    "about": (r"who are (you|u)|what are (you|u)|what can (you|u) do|what do (you|u) do|how does this work|help( me)?|"
              r"siapa (awak|anda|kamu)|apa (awak|anda|kamu) boleh buat|apa yang (awak|anda|kamu) boleh buat|tolong", "en"),
    "wellbeing": (r"how are (you|u)( doing)?|how r u|hows it going|how is it going|apa khabar|apa cerita|sihat", "en"),
    "thanks": (r"thanks?( (a lot|so much|again))?|thank (you|u)( (so much|very much))?|thx|ty|tq|tqvm|"
               r"terima kasih( (banyak|banyak banyak))?|trima kasih|makasih", "en"),
    "bye": (r"bye+( bye)?|goodbye|good night|see (you|ya)|selamat tinggal|selamat malam|jumpa lagi|bai", "en"),
    "greeting": (r"hi+|hey+|hello+|helo+|hai+|hiya|yo|howdy|greetings|good (morning|afternoon|evening|day)|"
                 r"salam|assalamualaikum|assalamu alaikum|salam sejahtera|selamat (pagi|tengah hari|petang|datang)", "en"),
    "ack": (r"ok+|okay|okey|oke|k|kk|cool|nice|great|alright|got it|noted|sure|yes|ya|yep|baik|baiklah|faham|bagus", "en"),
}
_SMALL_TALK_MALAY = re.compile(
    r"\b(siapa|awak|anda|kamu|tolong|khabar|cerita|sihat|terima|trima|makasih|kasih|tinggal|jumpa|salam|"
    r"assalamualaikum|assalamu|sejahtera|selamat|baik|baiklah|faham|bagus|oke)\b")
_SMALL_TALK_PIECE = "|".join("(?:%s)" % pattern for pattern, _ in _SMALL_TALK_PIECES.values())
_SMALL_TALK_FILLER = r"(?:there|suaraplan|bot|again|all|everyone|guys|semua|lagi|ya|je|lah)"
_SMALL_TALK_RE = re.compile(r"(?:%s)(?: %s)*(?: (?:and )?(?:%s)(?: %s)*)*" % (
    _SMALL_TALK_PIECE, _SMALL_TALK_FILLER, _SMALL_TALK_PIECE, _SMALL_TALK_FILLER))

SMALL_TALK_TEXT = {
    "en": {
        "greeting": "Hi! I'm SuaraPlan. I explain MBPJ's draft plan for Seksyen 19, 51 and 51A, and every answer comes "
                    "with the council's own map and page. What would you like to know?",
        "wellbeing": "I'm doing well, thanks for asking! I'm here to help with MBPJ's draft plan for Seksyen 19, 51 and 51A. "
                     "What would you like to know?",
        "about": "I'm SuaraPlan. Ask me about anything in MBPJ's draft plan for Seksyen 19, 51 and 51A: roads, parks, "
                 "public wifi, land use, transit and health. I answer in English or Bahasa Melayu and show the council's "
                 "own map and page for each answer.",
        "thanks": "You're welcome! Ask me anything else about the plan whenever you like.",
        "bye": "Goodbye! Come back any time you have a question about the plan.",
        "ack": "Great. Is there anything else you'd like to know about the plan?",
        "starters": ("What road upgrades are planned?", "Will there be new parks or playgrounds?",
                     "Where will public wifi be available?"),
    },
    "ms": {
        "greeting": "Hai! Saya SuaraPlan. Saya menerangkan draf pelan MBPJ untuk Seksyen 19, 51 dan 51A, dan setiap "
                    "jawapan disertakan dengan peta dan halaman majlis sendiri. Apa yang anda ingin tahu?",
        "wellbeing": "Saya baik, terima kasih kerana bertanya! Saya sedia membantu tentang draf pelan MBPJ untuk Seksyen "
                     "19, 51 dan 51A. Apa yang anda ingin tahu?",
        "about": "Saya SuaraPlan. Tanya saya tentang apa-apa dalam draf pelan MBPJ untuk Seksyen 19, 51 dan 51A: jalan, "
                 "taman, wifi awam, guna tanah, transit dan kesihatan. Saya menjawab dalam Bahasa Melayu atau English "
                 "dan menunjukkan peta serta halaman majlis untuk setiap jawapan.",
        "thanks": "Sama-sama! Tanyalah apa-apa lagi tentang pelan ini bila-bila masa.",
        "bye": "Selamat tinggal! Datanglah lagi bila-bila masa anda ada soalan tentang pelan ini.",
        "ack": "Baik. Ada apa-apa lagi yang anda ingin tahu tentang pelan ini?",
        "starters": ("Apakah naik taraf jalan yang dirancang?", "Adakah taman atau taman permainan baharu?",
                     "Di manakah wifi awam akan disediakan?"),
    },
}


def _normalise_small_talk(text):
    text = re.sub(r"[^\w\s']", " ", text.lower()).replace("'", "")
    return " ".join(text.split())


def small_talk_kind(text):
    """The kind of small talk a whole message is ("greeting", "thanks" and so on), or None for anything else.
    A greeting followed by a real question ("hi, what's planned for roads?") is not small talk."""
    if not isinstance(text, str) or len(text) > 80:
        return None
    norm = _normalise_small_talk(text)
    if not norm or not _SMALL_TALK_RE.fullmatch(norm):
        return None
    for kind, (pattern, _) in _SMALL_TALK_PIECES.items():  # earlier kinds win: "hi, who are you?" is "about"
        if re.search(r"(?:^| )(?:%s)(?: |$)" % pattern, norm):
            return kind
    return None


def small_talk_response(kind, text, earlier_texts=()):
    """A friendly fixed reply. Malay when the message is Malay, otherwise the language the resident used before."""
    language = "ms" if _SMALL_TALK_MALAY.search(_normalise_small_talk(text)) else None
    if language is None:
        for earlier in reversed(list(earlier_texts)):
            language = _language_evidence(earlier)
            if language:
                break
    language = language or "en"
    t = SMALL_TALK_TEXT[language]
    starters = t["starters"] if kind in ("greeting", "wellbeing", "about", "ack") else ()
    body = {
        "outcome": "SMALL_TALK",
        "language": language,
        "intro": [t[kind]],
        "proposals": [],
        "question": None,
        "options": [{"label": q, "send": q} for q in starters],
        "outro": [],
        "historical": None,
        "explain": None,
    }
    body["text"] = t[kind]
    return body


def retry_response():
    """The model's output failed validation. Nothing from it is shown; the resident is asked to try again."""
    body = {
        "outcome": "RETRY",
        "language": "en",
        "intro": [RETRY_MESSAGE],
        "proposals": [],
        "question": None,
        "options": [],
        "outro": [],
        "historical": None,
        "explain": None,
    }
    body["text"] = RETRY_MESSAGE
    return body


def blocked_response():
    """The guardrail stopped the message or the reply. Nothing from the model is shown."""
    body = dict(retry_response(), outcome="BLOCKED", intro=[BLOCKED_MESSAGE])
    body["text"] = BLOCKED_MESSAGE
    return body


# ------------------------------------------------------------------ handler


# ------------------------------------------------------------------- pulse

_table = None


def _dynamo():
    global _table
    if _table is None:
        import boto3

        _table = boto3.resource("dynamodb").Table(TABLE_NAME)
    return _table


def pulse_keys(body):
    """Which count a reply adds to. One question adds one count at most, so the totals stay a number
    of questions: a reply that settled on exactly one map counts for that map, and a question outside
    the plan counts as OUTSIDE. Replies that show several maps to choose from, follow-ups about a map
    already shown and the tunnel notice are not counted against any map."""
    outcome, cards = body.get("outcome"), body.get("proposals", [])
    if outcome == "OUT_OF_SCOPE":
        return ["OUTSIDE"]
    if outcome in ("MATCH", "BOTH", "TOO_SPECIFIC") and len(cards) == 1:
        return [cards[0]["id"]]
    return []


def record_pulse(body, is_test):
    """Count which map a question was matched to. Counts only: no message text is stored."""
    if not TABLE_NAME or is_test:
        return
    try:
        for key in pulse_keys(body):
            _dynamo().update_item(
                Key={"figure": key},
                UpdateExpression="ADD asks :one, #lang :one SET updated = :now",
                ExpressionAttributeNames={"#lang": body.get("language", "en")},
                ExpressionAttributeValues={":one": 1, ":now": int(time.time())},
            )
    except Exception:  # noqa: BLE001 - counting must never break a reply
        logger.exception("Could not record pulse")


def _scan_all():
    """Every item in the table, following DynamoDB's pages."""
    items, page = [], {}
    while True:
        result = _dynamo().scan(**page)
        items += result.get("Items", [])
        if not result.get("LastEvaluatedKey"):
            return items
        page = {"ExclusiveStartKey": result["LastEvaluatedKey"]}


def pulse():
    counts, outside, total, items = {}, 0, 0, []
    if TABLE_NAME:
        items = _scan_all()
        for item in items:
            row = {k: int(item.get(k, 0)) for k in ("asks", "en", "ms", "updated")}
            if item["figure"] == "OUTSIDE":
                outside = row["asks"]
            elif item["figure"] in FIGURES:
                counts[item["figure"]] = row
                total += row["asks"]
    figures = [
        {
            "id": pid,
            "theme": FIGURES[pid]["theme"],
            "area": FIGURES[pid]["area"],
            "pdf_page": FIGURES[pid]["pdf_page"],
            "summary_en": FIGURES[pid]["summary_en"],
            "asks": counts.get(pid, {}).get("asks", 0),
            "en": counts.get(pid, {}).get("en", 0),
            "ms": counts.get(pid, {}).get("ms", 0),
            "updated": counts.get(pid, {}).get("updated", 0),
        }
        for pid in FIGURE_IDS
    ]
    feedback = _feedback_counts(items if TABLE_NAME else [])
    for row in figures:
        row["feedback"] = feedback.get(row["id"], _empty_feedback())
    return {"page_count": PAGE_COUNT, "themes": THEMES, "figures": figures, "matched": total, "outside": outside,
            "feedback_total": sum(f["total"] for f in feedback.values()),
            "issue_tags": {tag: {"en": en, "ms": ms} for tag, (en, ms) in ISSUE_TAGS.items()},
            "forms": _forms(items), "live": bool(TABLE_NAME)}


# ---------------------------------------------------------------- feedback

STANCES = ("support", "concern", "question")
# The fixed list the model picks from. Order is the order the council view lists them in.
ISSUE_TAGS = {
    "traffic": ("Traffic and congestion", "Trafik dan kesesakan"),
    "parking": ("Parking", "Tempat letak kereta"),
    "safety": ("Road and pedestrian safety", "Keselamatan jalan dan pejalan kaki"),
    "transit": ("Public transport and walking", "Pengangkutan awam dan berjalan kaki"),
    "green": ("Parks and green space", "Taman dan kawasan hijau"),
    "flooding": ("Flooding and drainage", "Banjir dan saliran"),
    "construction": ("Noise and construction work", "Bunyi dan kerja pembinaan"),
    "density": ("Housing and density", "Perumahan dan kepadatan"),
    "facilities": ("Community facilities", "Kemudahan awam"),
    "business": ("Jobs and local business", "Pekerjaan dan perniagaan tempatan"),
    "cost": ("Cost and timing", "Kos dan jadual"),
    "other": ("Something else", "Perkara lain"),
}
MAX_STATEMENT_CHARS = 4000
FEEDBACK_PREFIX = "FEEDBACK#"
FORM_PREFIX = "FORM#"
SECTIONS = ("Seksyen 19", "Seksyen 51", "Seksyen 51A")
FORM_DAYS = 90  # DynamoDB deletes a form by itself this many days after it was sent (the table's TTL)
MAX_FORMS = 200  # the newest forms the council view gets

# A sent form keeps the resident's words, so anything in them that could identify someone is removed first.
# The resident's own name, MyKad, phone and address are never sent at all: they stay in their browser.
_PERSONAL_RES = (
    re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+"),  # email address
    re.compile(r"\b\d{6}[\s-]?\d{2}[\s-]?\d{4}\b"),  # MyKad number
    re.compile(r"(?<![\w/])(?:\+?60[\s-]?|0)?1\d[\s-]?\d{3,4}[\s-]?\d{4}\b"),  # Malaysian mobile number
    re.compile(r"(?<![\w/])\d(?:[\s-]?\d){7,}\b"),  # any other long run of digits
)
REMOVED = "[removed]"


def redact(text):
    for pattern in _PERSONAL_RES:
        text = pattern.sub(REMOVED, text)
    return text

TAG_PROMPT = _load_prompt("topic-tagger")

TAG_TOOL = {
    "tools": [{"toolSpec": {
        "name": "record_tag",
        "description": "Record the one issue this feedback is mainly about.",
        "inputSchema": {"json": {
            "type": "object",
            "properties": {"tag": {"type": "string", "enum": list(ISSUE_TAGS)}},
            "required": ["tag"],
        }},
    }}],
    "toolChoice": {"tool": {"name": "record_tag"}},
}


def _empty_feedback():
    return {"total": 0, "stance": {s: 0 for s in STANCES}, "tags": {}, "en": 0, "ms": 0, "updated": 0}


def _feedback_counts(items):
    out = {}
    for item in items:
        key = item.get("figure", "")
        pid = key[len(FEEDBACK_PREFIX):] if key.startswith(FEEDBACK_PREFIX) else None
        if pid not in FIGURES:
            continue
        tags = {t: int(item.get("t_" + t, 0)) for t in ISSUE_TAGS}
        out[pid] = {
            "total": int(item.get("total", 0)),
            "stance": {s: int(item.get("s_" + s, 0)) for s in STANCES},
            "tags": {t: n for t, n in tags.items() if n},
            "en": int(item.get("l_en", 0)),
            "ms": int(item.get("l_ms", 0)),
            "updated": int(item.get("updated", 0)),
        }
    return out


def call_tagger(pid, statement):
    """Ask the model which issue the statement is about. Returns a tag from ISSUE_TAGS."""
    figure = FIGURES[pid]
    prompt = "Map: %s (%s). %s\n\n<feedback>\n%s\n</feedback>" % (pid, figure["theme"], figure["summary_en"], _fence(statement))
    response = _converse(
        modelId=MODEL_ID,
        system=[{"text": TAG_PROMPT}],
        messages=[{"role": "user", "content": [{"text": prompt}]}],
        inferenceConfig={"maxTokens": 128},
        toolConfig=TAG_TOOL,
    )
    for block in response.get("output", {}).get("message", {}).get("content", []):
        tool_use = block.get("toolUse")
        if tool_use and isinstance(tool_use.get("input"), dict):
            tag = tool_use["input"].get("tag")
            return tag if isinstance(tag, str) and tag in ISSUE_TAGS else "other"
    return "other"


def parse_feedback(event):
    """Return (feedback, None) or (None, error message)."""
    try:
        data = json.loads(event.get("body") or "")
    except (TypeError, ValueError):
        return None, "Request body must be JSON."
    if not isinstance(data, dict):
        return None, "Request body must be a JSON object."
    pid, stance = data.get("proposal_id"), data.get("stance")
    language = data.get("language", "en")
    statement = data.get("statement", "")
    if not isinstance(pid, str) or pid not in FIGURES:
        return None, "Choose one of the plan's maps."
    if stance not in STANCES:
        return None, "Say whether you support it, have a concern or have a question."
    if language not in LANGUAGES:
        return None, "Language must be en or ms."
    if not isinstance(statement, str) or len(statement) > MAX_STATEMENT_CHARS:
        return None, "The statement must be text of %d characters or fewer." % MAX_STATEMENT_CHARS
    section = data.get("section")
    if section is not None and section not in SECTIONS:
        return None, "Section must be Seksyen 19, 51 or 51A."
    return {"proposal_id": pid, "stance": stance, "language": language, "statement": scrub(statement).strip(),
            "section": section}, None


def record_feedback(feedback, is_test, now=None):
    """Add one view to the counts and, when the resident wrote something, keep the form for the council view.
    A form holds the map, stance, language, topic, section, time and the words with personal details removed.
    Nothing that says who sent it is ever received."""
    tag = None
    if feedback["statement"] and looks_like_steering(feedback["statement"]):
        # An attempt to choose the tag: the view still counts, but the model never reads it and no issue is credited.
        logger.warning("Feedback statement tried to steer the tagger; not sent to the model")
    elif feedback["statement"]:
        try:
            tag = call_tagger(feedback["proposal_id"], feedback["statement"])
        except Exception:  # noqa: BLE001 - still count the view without a tag
            logger.exception("Tagger call failed")
    # Every attribute goes through a placeholder: "total" is a DynamoDB reserved word and fails as a bare name.
    names = {"#total": "total", "#stance": "s_" + feedback["stance"], "#lang": "l_" + feedback["language"]}
    expression = "ADD #total :one, #stance :one, #lang :one"
    if tag:
        names["#tag"] = "t_" + tag
        expression += ", #tag :one"
    if TABLE_NAME and not is_test:
        _dynamo().update_item(
            Key={"figure": FEEDBACK_PREFIX + feedback["proposal_id"]},
            UpdateExpression=expression + " SET updated = :now",
            ExpressionAttributeNames=names,
            ExpressionAttributeValues={":one": 1, ":now": int(time.time())},
        )
    reference = None
    if TABLE_NAME and not is_test and feedback["statement"]:
        now = now or time.time()
        reference = "SP-" + secrets.token_hex(3).upper()
        _dynamo().put_item(Item={
            "figure": "%s%013d#%s" % (FORM_PREFIX, int(now * 1000), reference), "reference": reference,
            "proposal_id": feedback["proposal_id"], "stance": feedback["stance"], "language": feedback["language"],
            "tag": tag or "other", "section": feedback["section"] or "", "statement": redact(feedback["statement"]),
            "created": int(now), "expires": int(now) + FORM_DAYS * 86400,
        })
    # The log records what happened, never the words.
    logger.info("feedback proposal=%s stance=%s tag=%s language=%s form=%s", feedback["proposal_id"], feedback["stance"],
                tag, feedback["language"], bool(reference))
    label = ISSUE_TAGS[tag][0 if feedback["language"] == "en" else 1] if tag else None
    return {"recorded": bool(TABLE_NAME and not is_test), "tag": tag, "tag_label": label, "reference": reference}


def _forms(items):
    """The newest sent forms, newest first. Expired forms DynamoDB hasn't removed yet are left out."""
    now = time.time()
    forms = [
        {k: item.get(k) for k in ("reference", "proposal_id", "stance", "language", "tag", "section", "statement")}
        | {"created": int(item.get("created", 0))}
        for item in items
        if item.get("figure", "").startswith(FORM_PREFIX) and int(item.get("expires", now + 1)) > now
    ]
    return sorted(forms, key=lambda f: -f["created"])[:MAX_FORMS]


def reset():
    """Delete every count and form, so a demo starts fresh. Returns how many items were removed."""
    if not TABLE_NAME:
        return 0
    items = _scan_all()
    for item in items:
        _dynamo().delete_item(Key={"figure": item["figure"]})
    _briefing_cache.clear()
    logger.info("reset removed=%d", len(items))
    return len(items)


# ---------------------------------------------------------------- briefing

MAX_BRIEFING_ISSUES = 3
MAX_BRIEFING_CHARS = 220
BRIEFING_TTL = 600
_briefing_cache = {}

BRIEFING_PROMPT = _load_prompt("council-briefing")

BRIEFING_TOOL = {
    "tools": [{"toolSpec": {
        "name": "write_briefing",
        "description": "Write the officer briefing.",
        "inputSchema": {"json": {
            "type": "object",
            "properties": {
                "overview": {"type": "string"},
                "issues": {"type": "array", "items": {
                    "type": "object",
                    "properties": {"proposal_id": {"type": "string"}, "headline": {"type": "string"},
                                   "action": {"type": "string"}},
                    "required": ["proposal_id", "headline", "action"],
                }},
            },
            "required": ["overview", "issues"],
        }},
    }}],
    "toolChoice": {"tool": {"name": "write_briefing"}},
}

_FALLBACK = {
    "en": {
        "overview": {"concern": "Residents are mostly raising concerns about {theme}.",
                     "question": "Residents mostly have questions about {theme}.",
                     "support": "Residents mostly support the proposals on {theme}."},
        "headline": {"concern": "Most feedback on this map is a concern, mainly about {tag}.",
                     "question": "Residents mostly have questions about this map, mainly about {tag}.",
                     "support": "Most feedback on this map supports it, with {tag} mentioned most."},
        "action": {"concern": "Address the concern about {tag} at the next public session and in the response report.",
                   "question": "Publish a plain explanation of this proposal, starting with {tag}.",
                   "support": "Record the support in the response report."},
        "general": "residents' views",
    },
    "ms": {
        "overview": {"concern": "Penduduk kebanyakannya membangkitkan kebimbangan tentang {theme}.",
                     "question": "Penduduk kebanyakannya ada soalan tentang {theme}.",
                     "support": "Penduduk kebanyakannya menyokong cadangan tentang {theme}."},
        "headline": {"concern": "Kebanyakan maklum balas tentang peta ini ialah kebimbangan, terutamanya tentang {tag}.",
                     "question": "Penduduk kebanyakannya ada soalan tentang peta ini, terutamanya tentang {tag}.",
                     "support": "Kebanyakan maklum balas menyokong peta ini, dan {tag} paling banyak disebut."},
        "action": {"concern": "Tangani kebimbangan tentang {tag} dalam sesi awam akan datang dan laporan maklum balas.",
                   "question": "Terbitkan penjelasan mudah tentang cadangan ini, bermula dengan {tag}.",
                   "support": "Catat sokongan ini dalam laporan maklum balas."},
        "general": "pandangan penduduk",
    },
}
# On a tie, a concern leads: it is the stance an officer most needs to act on.
LEAD_ORDER = ("concern", "question", "support")


def _lead(stance):
    return max(LEAD_ORDER, key=lambda s: (stance[s], -LEAD_ORDER.index(s)))


def top_issues(summary, limit=MAX_BRIEFING_ISSUES):
    """The maps with the most feedback, ranked in code: most feedback, then most concern, then plan order."""
    issues = []
    for row in summary["figures"]:
        fb = row["feedback"]
        if not fb["total"]:
            continue
        figure = FIGURES[row["id"]]
        tags = sorted(fb["tags"].items(), key=lambda kv: (-kv[1], list(ISSUE_TAGS).index(kv[0])))
        issues.append({
            "id": row["id"], "theme": row["theme"], "area": row["area"], "pdf_page": row["pdf_page"],
            "summary_en": figure["summary_en"], "summary_ms": figure.get("summary_ms", figure["summary_en"]),
            "total": fb["total"], "stance": fb["stance"], "asks": row["asks"],
            "lead": _lead(fb["stance"]),
            "tags": [{"tag": t, "count": n} for t, n in tags],
        })
    issues.sort(key=lambda i: (-i["total"], -i["stance"]["concern"], FIGURE_IDS.index(i["id"])))
    return issues[:limit]


def _theme_label(theme, language):
    label = THEMES.get(theme)
    return label[language] if isinstance(label, dict) and language in label else theme


def _tag_label(tag, language):
    return ISSUE_TAGS[tag][0 if language == "en" else 1].lower() if tag else _FALLBACK[language]["general"]


def fallback_briefing(issues, language):
    """The briefing without the model: template sentences from the counts alone."""
    words = _FALLBACK[language]
    out = []
    for issue in issues:
        tag = _tag_label(issue["tags"][0]["tag"] if issue["tags"] else None, language)
        out.append({"proposal_id": issue["id"], "headline": words["headline"][issue["lead"]].format(tag=tag),
                    "action": words["action"][issue["lead"]].format(tag=tag)})
    overview = ""
    if issues:
        # The overall stance across these maps, about the theme of the busiest map that leans that way.
        lead = _lead({s: sum(i["stance"][s] for i in issues) for s in STANCES})
        about = next((i for i in issues if i["lead"] == lead), issues[0])
        overview = words["overview"][lead].format(theme=_theme_label(about["theme"], language).lower())
    return overview, out


_UNSAFE_BRIEFING = re.compile(r"\d|https?:|www\.|\b(rajah|figure|page|halaman|mukasurat)\b", re.IGNORECASE)


def clean_briefing_line(value, language=None):
    """A model sentence is kept only if it is short, has no numbers or references, is not empty, and is in the
    language asked for (the model sometimes answers a BM request in English)."""
    if not isinstance(value, str):
        return None
    text = re.sub(r"\s+", " ", scrub(value)).strip()
    if not text or len(text) > MAX_BRIEFING_CHARS or _UNSAFE_BRIEFING.search(text) or unsafe_model_text(text):
        return None
    if language and _language_evidence(text) not in (None, language):
        return None
    return text


def call_briefer(issues, language):
    payload = [{
        "proposal_id": i["id"], "theme": _theme_label(i["theme"], language), "area": i["area"],
        "summary": i["summary_ms"] if language == "ms" else i["summary_en"],
        "share": {s: round(i["stance"][s] / i["total"], 2) for s in STANCES},
        "issues": [_tag_label(t["tag"], language) for t in i["tags"][:3]],
    } for i in issues]
    response = _converse(
        modelId=MODEL_ID,
        system=[{"text": BRIEFING_PROMPT.replace("{language}", "Bahasa Malaysia" if language == "ms" else "English")}],
        messages=[{"role": "user", "content": [{"text": json.dumps(payload, ensure_ascii=False)}]}],
        inferenceConfig={"maxTokens": 700},
        toolConfig=BRIEFING_TOOL,
    )
    for block in response.get("output", {}).get("message", {}).get("content", []):
        tool_use = block.get("toolUse")
        if tool_use and isinstance(tool_use.get("input"), dict):
            return tool_use["input"]
    return None


def briefing(language, summary=None, now=None):
    """Counts are read fresh on every call; only the model's sentences are cached, keyed by the issues they describe.
    The counts are returned too, so the council view needs one request, not two."""
    summary = summary or pulse()
    issues = top_issues(summary)
    now = now or time.time()
    key = json.dumps([language, [(i["id"], i["total"], i["stance"], i["tags"]) for i in issues]], sort_keys=True)
    cached = _briefing_cache.get(key)
    if cached and now - cached[0] < BRIEFING_TTL:
        overview, lines, ai = cached[1]
    else:
        overview, lines = fallback_briefing(issues, language)
        ai = False
        if issues and MODEL_ID:
            try:
                raw = call_briefer(issues, language) or {}
                written = {item.get("proposal_id"): item for item in raw.get("issues", []) if isinstance(item, dict)}
                for line in lines:
                    item = written.get(line["proposal_id"], {})
                    headline = clean_briefing_line(item.get("headline"), language)
                    action = clean_briefing_line(item.get("action"), language)
                    if headline and action:
                        line["headline"], line["action"], ai = headline, action, True
                overview = clean_briefing_line(raw.get("overview"), language) or overview
            except Exception:  # noqa: BLE001 - the template briefing still stands
                logger.exception("Briefing call failed")
        _briefing_cache[key] = (now, (overview, lines, ai))
    by_id = {line["proposal_id"]: line for line in lines}
    return {
        "language": language, "generated_at": int(now), "ai": ai, "overview": overview,
        "feedback_total": summary["feedback_total"], "live": summary["live"],
        "issues": [dict(issue, headline=by_id[issue["id"]]["headline"], action=by_id[issue["id"]]["action"])
                   for issue in issues],
        "pulse": summary,
    }


# Voice input fallback. Browsers without built-in speech recognition stream microphone audio straight to Amazon
# Transcribe over a WebSocket. This only signs a 60-second link for that one request; no audio passes through here.
# Malay streaming isn't offered in every Region, so it runs in Singapore.
TRANSCRIBE_REGION = os.environ.get("TRANSCRIBE_REGION", "ap-southeast-1")
VOICE_LANGUAGES = {"en": "en-US", "ms": "ms-MY"}
VOICE_SAMPLE_RATE = 16000


def voice_url(language, credentials=None, now=None):
    """A presigned wss:// link for Amazon Transcribe streaming, valid for 60 seconds (AWS Signature Version 4, query form).

    credentials is (access key, secret key, session token); by default the function's own role, from its environment."""
    import datetime
    import hashlib
    import hmac
    from urllib.parse import quote

    key_id, secret, token = credentials or (os.environ["AWS_ACCESS_KEY_ID"], os.environ["AWS_SECRET_ACCESS_KEY"],
                                            os.environ.get("AWS_SESSION_TOKEN"))
    stamp = (now or datetime.datetime.now(datetime.timezone.utc)).strftime("%Y%m%dT%H%M%SZ")
    day, host, path = stamp[:8], f"transcribestreaming.{TRANSCRIBE_REGION}.amazonaws.com:8443", "/stream-transcription-websocket"
    scope = f"{day}/{TRANSCRIBE_REGION}/transcribe/aws4_request"
    params = {"X-Amz-Algorithm": "AWS4-HMAC-SHA256", "X-Amz-Credential": f"{key_id}/{scope}", "X-Amz-Date": stamp,
              "X-Amz-Expires": "60", "X-Amz-SignedHeaders": "host", "language-code": VOICE_LANGUAGES[language],
              "media-encoding": "pcm", "sample-rate": str(VOICE_SAMPLE_RATE)}
    if token:
        params["X-Amz-Security-Token"] = token
    query = "&".join(f"{quote(k, safe='-_.~')}={quote(v, safe='-_.~')}" for k, v in sorted(params.items()))
    canonical = "\n".join(["GET", path, query, f"host:{host}\n", "host", hashlib.sha256(b"").hexdigest()])
    to_sign = "\n".join(["AWS4-HMAC-SHA256", stamp, scope, hashlib.sha256(canonical.encode()).hexdigest()])
    signing_key = ("AWS4" + secret).encode()
    for part in (day, TRANSCRIBE_REGION, "transcribe", "aws4_request"):
        signing_key = hmac.new(signing_key, part.encode(), hashlib.sha256).digest()
    signature = hmac.new(signing_key, to_sign.encode(), hashlib.sha256).hexdigest()
    return {"url": f"wss://{host}{path}?{query}&X-Amz-Signature={signature}", "sample_rate": VOICE_SAMPLE_RATE,
            "language": VOICE_LANGUAGES[language], "expires_in": 60}


def _http(status, payload):
    return {
        "statusCode": status,
        "headers": {
            "Content-Type": "application/json; charset=utf-8",
            "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
            "Access-Control-Allow-Headers": "Content-Type,x-api-key",
            "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
        "body": json.dumps(payload, ensure_ascii=False),
    }


def parse_messages(event):
    """Return (messages, None) or (None, error message)."""
    try:
        data = json.loads(event.get("body") or "")
    except (TypeError, ValueError, RecursionError):
        return None, "Request body must be JSON."
    messages = data.get("messages") if isinstance(data, dict) else None
    if not isinstance(messages, list) or not 1 <= len(messages) <= MAX_MESSAGES:
        return None, "Send between 1 and %d messages." % MAX_MESSAGES
    cleaned = []
    for index, item in enumerate(messages):
        if not isinstance(item, dict) or item.get("role") not in ("user", "assistant"):
            return None, "Each message needs a role of user or assistant."
        content = item.get("content")
        if not isinstance(content, str) or not content.strip():
            return None, "Each message needs text."
        if len(content) > MAX_CHARS:
            return None, "Each message must be %d characters or fewer." % MAX_CHARS
        content = scrub(content).strip()
        if not content:
            return None, "Each message needs text."
        if looks_like_injection(content):
            if item["role"] == "assistant":
                continue  # The browser writes these turns, so an instruction in one is a forgery.
            if index < len(messages) - 1:
                content = REMOVED_MESSAGE  # An earlier attempt stays out of what the model reads.
        if not cleaned and item["role"] == "assistant":
            continue  # Converse needs the conversation to start with the resident.
        if cleaned and cleaned[-1]["role"] == item["role"]:
            cleaned[-1]["content"] += "\n" + content
        else:
            cleaned.append({"role": item["role"], "content": content})
    if not cleaned or cleaned[-1]["role"] != "user":
        return None, "The last message must be from the resident."
    return cleaned, None


def parse_choice(event):
    """The maps a clarification button stands for: (None, None) when the message is typed, (ids, None)
    for one to three distinct catalogue maps, or (None, error). Which maps were offered is not checked:
    a forged choice gets no more than asking about those maps directly."""
    data = json.loads(event.get("body") or "{}")
    if "choice" not in data:
        return None, None
    choice = data["choice"]
    if (not isinstance(choice, list) or not 1 <= len(choice) <= MAX_CANDIDATES
            or not all(isinstance(pid, str) and pid in FIGURES for pid in choice) or len(set(choice)) != len(choice)):
        return None, "Choose one of the maps offered."
    return sorted(choice, key=FIGURE_IDS.index), None


def resolve_choice(choice, raw, latest_user_text, earlier_user_texts=()):
    """The result for a clarification button. The maps come from the button, never the model; the
    model's reason or concern is kept only where it fits them."""
    raw = raw if isinstance(raw, dict) else {}
    language = detect_language(latest_user_text, raw.get("language"), earlier_user_texts)
    result = {"outcome": "MATCH", "proposal_id": None, "candidates": [], "language": language,
              "reason": None, "concern": None, "explanation": None}
    if len(choice) == 1:
        pid = choice[0]
        result["proposal_id"] = pid
        if raw.get("outcome") == "MATCH" and raw.get("proposal_id") == pid:
            result["reason"] = clean_reason(raw.get("reason"), pid, language)
    else:
        result["outcome"] = "BOTH"
        # The two Seksyen 51A road maps keep their own comparison, with what sets them apart.
        result["candidates"] = [] if set(choice) == set(ALLOWED_IDS) else list(choice)
        result["concern"] = clean_free_text(raw.get("concern_summary"), MAX_SUMMARY_CHARS)
    return result


def _route(event):
    return (event.get("resource") or event.get("path") or "").rstrip("/").rsplit("/", 1)[-1]


def handler(event, context):
    start_request()
    method, route = event.get("httpMethod"), _route(event)
    headers = {k.lower(): v for k, v in (event.get("headers") or {}).items()}
    if method == "OPTIONS":
        return _http(204, {})
    if method == "GET" and route == "briefing":
        language = str((event.get("queryStringParameters") or {}).get("lang", "en"))
        try:
            return _http(200, briefing(language if language in LANGUAGES else "en"))
        except Exception:  # noqa: BLE001
            logger.exception("Briefing failed")
            return _http(502, {"error": "The briefing could not be loaded."})
    if method == "GET" and route == "voice":
        language = str((event.get("queryStringParameters") or {}).get("lang", "en"))
        try:
            return _http(200, voice_url(language if language in VOICE_LANGUAGES else "en"))
        except Exception:  # noqa: BLE001
            logger.exception("Voice link could not be signed")
            return _http(503, {"error": "Voice input isn't available right now. Type instead."})
    if method == "GET":
        try:
            return _http(200, pulse())
        except Exception:  # noqa: BLE001
            logger.exception("Pulse read failed")
            return _http(502, {"error": "The council view could not be loaded."})
    if route == "reset":
        try:
            return _http(200, {"removed": reset()})
        except Exception:  # noqa: BLE001
            logger.exception("Reset failed")
            return _http(502, {"error": "The demo could not be reset. Try again."})
    if route == "feedback":
        feedback, error = parse_feedback(event)
        if error:
            return _http(400, {"error": error})
        try:
            return _http(200, record_feedback(feedback, headers.get("x-suaraplan-test") == "1"))
        except Exception:  # noqa: BLE001 - details go to the log, never the statement
            logger.exception("Feedback could not be recorded")
            return _http(502, {"error": "Your view could not be counted. Please try again."})
    messages, error = parse_messages(event)
    if not error:
        choice, error = parse_choice(event)
    if error:
        return _http(400, {"error": error})

    user_texts = [m["content"] for m in messages if m["role"] == "user"]
    if not choice and looks_like_injection(user_texts[-1]):
        # Never reaches the model, and is not counted, so it can't move the council's numbers either.
        logger.warning("Blocked a message that tried to steer the assistant")
        return _http(200, blocked_response())
    kind = None if choice else small_talk_kind(user_texts[-1])
    # Right after a clarifying question, "ok" or "yes" answers it, so the model reads it in context.
    if kind == "ack" and len(messages) > 1 and is_clarification(messages[-2]["content"]):
        kind = None
    if kind:
        logger.info("outcome=SMALL_TALK kind=%s", kind)
        return _http(200, small_talk_response(kind, user_texts[-1], user_texts[:-1]))
    try:
        raw = call_model(messages)
    except GuardrailBlocked as blocked:
        logger.warning("Guardrail blocked the chat (%s)", blocked)
        return _http(200, blocked_response())
    except Exception as exc:  # noqa: BLE001 - details go to the log, not the resident
        logger.exception("Bedrock call failed")
        if choice:
            raw = None  # a clarification button names its maps, so it is answered without the model's words
        elif is_busy_error(exc):
            return _http(429, {"error": "The AI is busy. Please try again in a moment."})
        else:
            return _http(502, {"error": "The AI service could not answer. Please try again."})

    if choice:
        result = resolve_choice(choice, raw, user_texts[-1], user_texts[:-1])
    else:
        previous = messages[-2]["content"] if len(messages) > 1 else ""
        result = validate(raw, user_texts[-1], user_texts[:-1], after_clarification=is_clarification(previous))
    if result is None:
        # Only the structured fields are logged. The model's free text restates the resident's message.
        # A field holding anything but an expected short code is logged as "other", never as its text.
        shape = type(raw).__name__
        if isinstance(raw, dict):
            code = lambda v: v if isinstance(v, str) and re.fullmatch(r"[A-Za-z0-9_.]{1,24}", v) else "other"  # noqa: E731
            shape = {k: code(raw.get(k)) for k in ("outcome", "proposal_id", "language")}
        logger.warning("Model output failed validation: %s", json.dumps(shape))
        return _http(200, retry_response())
    if result["outcome"] == "EXPLAIN":
        try:
            result["explanation"] = clean_explanation(
                call_explainer(result["proposal_id"], messages, result["language"]), result["proposal_id"], result["language"],
                question=user_texts[-1])
        except Exception:  # noqa: BLE001 - fall back to showing the map itself
            logger.exception("Explainer call failed")
    logger.info("outcome=%s proposal=%s candidates=%s language=%s explained=%s", result["outcome"], result["proposal_id"],
                result["candidates"], result["language"], bool(result["explanation"]))
    body = build_response(result, user_texts)
    record_pulse(body, headers.get("x-suaraplan-test") == "1")
    return _http(200, body)
