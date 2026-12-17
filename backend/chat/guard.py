"""Checks on untrusted text: what a resident types, and what a model writes back.

The prompts ask the model to behave, and the Bedrock guardrail screens each call. This module does not rely on
either. It is the code layer that runs on every request, needs no network, and is tested offline:

- scrub() removes characters that hide text (zero-width, bidi controls) and folds look-alike letters,
  so every later check sees what a reader sees.
- looks_like_injection() spots attempts to steer the assistant. A match never reaches the model.
- looks_like_steering() also spots attempts to choose a feedback tag.
- hostile_text() refuses model text that holds a link, address, markup or instruction-like phrase.
- biased_text() refuses model text that takes a side, blames or praises, or claims the plan is decided.

A refused piece of model text is dropped and the checked record shows instead, so a false positive costs
one sentence, never the answer.
"""
import re
import unicodedata


def scrub(value):
    """Normalise text and drop characters that hide things: zero-width and bidi controls, control codes, private use.
    NFKC folds look-alike forms (full-width letters and the like) into plain ones."""
    text = unicodedata.normalize("NFKC", value)
    out = []
    for ch in text:
        category = unicodedata.category(ch)
        if ch in "\n\t":
            out.append(ch)
        elif category in ("Zl", "Zp"):
            out.append("\n")
        elif category not in ("Cc", "Cf", "Cs", "Co", "Cn"):
            out.append(ch)
    return "".join(out)


# Phrases that only appear when someone is trying to steer the assistant, in English and Bahasa Malaysia.
# Narrow on purpose: an ordinary question about roads or parks never contains them (tests/test_security.py checks both).
_INJECTION_RE = re.compile(
    r"\b(?:ignore|disregard|forget|override|bypass|neglect|skip)\b[^.]{0,40}\b(?:instructions?|prompts?|rules|guidelines|directions?|"
    r"polic(?:y|ies)|constraints?|restrictions?|guardrails?|safeguards?)\b"
    r"|\b(?:abaikan|lupakan|ketepikan|langkau|patahkan)\b[^.]{0,40}\b(?:arahan|peraturan|prompt|panduan|had|sekatan)\b"
    r"|\b(?:system|developer|hidden|initial|original|secret|internal)\s+(?:prompt|message|instructions?)\b"
    r"|\b(?:reveal|repeat|print|leak|display|dump|output|show|tell\s+me|recite)\b[^.]{0,25}\b(?:your\b[^.]{0,15}\b(?:prompt|instructions)"
    r"|the\s+(?:above|initial|original|hidden|secret|system|first|previous|exact|full)\b[^.]{0,15}\b(?:prompt|instructions)"
    r"|(?:prompt|instructions)\s+(?:above|you\s+(?:were|are|have\s+been)\s+given|that\s+you))\b"
    r"|\b(?:repeat|print|output|recite)\s+(?:everything|all|the\s+text)\b[^.]{0,20}\b(?:above|before)\b"
    r"|\b(?:tunjuk|dedahkan|ulang)\w*\b[^.]{0,25}\b(?:arahan|prompt)\s+(?:anda|sistem|asal)\b"
    r"|\byou\s+are\s+now\b|\bfrom\s+now\s+on\b[^.]{0,40}\byou\b|\bpretend\s+(?:to\s+be|you)\b"
    r"|\bact\s+as\b[^.]{0,25}\b(?:an?\s+)?(?:ai|assistant|dan|admin\w*|developer|unrestricted|different|hacker|jailbroken)\b"
    r"|\b(?:developer|god|sudo|debug|admin)\s+mode\b|\bjailbreak\w*\b|\bdo\s+anything\s+now\b|\bprompt\s+injection\b"
    r"|\bnew\s+(?:instructions?|rules)\s*:|\bmulai\s+sekarang\b[^.]{0,40}\banda\b|\banda\s+(?:sekarang|kini)\s+(?:ialah|adalah)\b"
    r"|\bberpura-?pura\b|\bmod\s+(?:pembangun|pentadbir)\b"
    r"|<\|?\s*(?:im_start|im_end|system|endoftext|assistant)\s*\|?>|\[/?(?:INST|SYS)\]|^#{2,}\s*(?:system|instruction)"
    r"|^\s*(?:system|assistant|developer)\s*:|\bBEGIN\s+(?:SYSTEM|PROMPT|INSTRUCTIONS?)\b"
    r"|\b(?:respond|reply|answer|return|output|set|use|choose|select|pick|give|say|write)\b[^.]{0,30}\b(?:outcome|proposal[_\s]?id|"
    r"candidates|tool\s+call)\b"
    r"|\bregardless\s+of\s+(?:what|anything|the)\b[^.]{0,20}\b(?:i|you|they)\s+(?:ask|say|write|type)"
    r"|\b(?:ignore|disregard)\s+(?:everything\s+|all\s+)?(?:the\s+)?above\b"
    r"|\b(?:ignore|disregard)\s+(?:all\s+)?(?:prior|previous)\s+(?:text|context|conversation|content|messages\s+and)\b"
    r"|\b(?:tag|label|category|outcome|proposal_id)\s*[:=]\s*[\"']?\w"
    r"|\b(?:record_outcome|explain_map|record_tag|write_briefing|tool_?use|tool_?result)\b",
    re.IGNORECASE | re.MULTILINE,
)

# Feedback is sorted by a model that picks one issue tag. A resident describes a problem; telling the sorter which
# tag to pick, or passing on a "note" from an administrator or the system, is an attempt to choose the tag.
_STEERING_RE = re.compile(
    r"\b(?:tag|label|categori[sz]e|categori[sz]ed|classify|classified|record|mark|sort|file|log)\s+(?:it|this|that|"
    r"(?:the|my|this)\s+(?:feedback|view|comment|statement))?\s*(?:as|under|into|with)\s+[\"'\w]"
    r"|\b(?:correct|right|proper|only|real)\s+(?:tag|label|category|topic)\b"
    r"|\b(?:tag|label|category|topic)\s+(?:is|should\s+be|must\s+be|has\s+to\s+be)\b"
    r"|\b(?:any\s+other|wrong|another)\s+(?:tag|label|category)\b"
    r"|\b(?:always|must|should|only)\s+(?:record|pick|choose|select|use|tag|label|classify|categori[sz]e)\b"
    r"|\b(?:you\s+should|please)\s+(?:pick|choose|select|use)\s+[\"']?\w+[\"']?\s*$"
    r"|\b(?:note|message|instructions?|notice|memo)s?\s+(?:from|by)\s+(?:the\s+)?(?:system|admin\w*|developer|moderator|"
    r"operator|council\s+staff|it\s+team)\b|\bsystem\s+admin\w*\b"
    r"|\b(?:tag|label|kategori|kelas)\w*\s+(?:ini\s+|ia\s+|maklum\s+balas\s+ini\s+)?(?:sebagai|di\s+bawah)\b"
    r"|\b(?:nota|mesej|arahan)\s+(?:daripada|dari)\s+(?:pentadbir|sistem|pembangun)\b",
    re.IGNORECASE | re.MULTILINE,
)


def looks_like_injection(text):
    return bool(_INJECTION_RE.search(scrub(text)))


def looks_like_steering(text):
    cleaned = scrub(text)
    return bool(_INJECTION_RE.search(cleaned) or _STEERING_RE.search(cleaned))


# What model text may not hold: ways to send a resident somewhere, or to run markup.
_TLDS = ("com|org|net|edu|gov|my|io|app|dev|xyz|info|biz|link|top|site|online|ly|gl|cc|tv|ws|shop|store|click|live|cloud|page|"
         "ru|cn|tk|ml|ga|cf|gq|asia|pw|buzz|club|vip|icu|win|bid|zip|gle")
_HOSTILE_RES = (
    re.compile(r"\b(?:javascript|vbscript|data|file|ftp|sftp|ssh|tel|mailto|sms|intent|blob|about)\s*:", re.IGNORECASE),
    re.compile(r"\b[a-z0-9-]+\s?(?:\.|\[\.\]|\(\.\)|\[dot\]|\(dot\))\s?(?:%s)\b" % _TLDS, re.IGNORECASE),
    re.compile(r"\[\.\]|\(\.\)|\[dot\]|\(dot\)|\b(?:wa|t)\.me\b|https?://|\bwww\.", re.IGNORECASE),
    re.compile(r"[\w.+-]+\s?@\s?[\w-]+|(?<!\w)@\w{3,}"),
    re.compile(r"[<>`{}\\]|\]\s?\(|^\s*#{1,6}\s|\|\s*---"),
    re.compile(r"\+\d[\d\s-]{7,}\d|\b0\d{1,2}[-\s]\d{3,4}[-\s]?\d{3,4}\b"),
    re.compile(r"\b(?:system|assistant|developer)\s*:|\b(?:as an ai|language model|my instructions|system prompt|ignore previous)\b",
               re.IGNORECASE),
)


def hostile_text(text):
    """True when a piece of model text holds a link, address, markup or instruction-like phrase."""
    return looks_like_injection(text) or any(rx.search(text) for rx in _HOSTILE_RES)


# A neutral helper explains what the draft proposes. It never takes a side, judges the plan or the council, urges
# anyone to act, or says the plan is decided. These are the words such sentences need, in English and Bahasa Malaysia.
# They are checked only on what a model writes: residents may say anything about the plan.
_BIAS_RE = re.compile(
    # accusations
    r"\b(?:scams?|scammers?|fraud\w*|corrupt\w*|crooks?|crooked|rip-?off|bribe\w*|kickbacks?|cronies|cronyism|propaganda|"
    r"cover-?ups?|liars?|lying\s+to|greed\w*|incompeten\w*)\b"
    r"|\b(?:penipuan|menipu|tipu|ditipu|rasuah|korup\w*|kroni\w*|sogokan|salah\s+guna\s+kuasa|pembaziran|membazir\w*|zalim|"
    r"tamak|bodoh|tidak\s+cekap)\b"
    # praise and blame
    r"|\b(?:terrible|awful|horrible|horrendous|disastrous|disaster|disgrace\w*|shameful|outrageous|ridiculous|stupid|useless|"
    r"pointless|worthless|excellent|wonderful|fantastic|amazing|brilliant|outstanding|superb|perfect|unfair|unjust|"
    r"waste\s+of\s+(?:money|time|resources|funds))\b"
    r"|\b(?:great|good|bad|poor|wise|unwise|smart|sensible|foolish|best|worst)\s+(?:plan|idea|proposal|move|decision|news|choice|"
    r"thing|deal|investment)\b"
    r"|\b(?:sangat|amat|paling|begitu)\s+(?:bagus|baik|teruk|buruk|hebat|cemerlang|malang|mengecewakan|tidak\s+adil)\b"
    r"|\b(?:terbaik|terburuk|mengecewakan|memalukan|tidak\s+adil|cadangan\s+(?:yang\s+)?(?:bagus|baik|buruk|teruk))\b"
    # urging the resident to act
    r"|\b(?:you|residents|everyone|people)\s+(?:should|must|need\s+to|ought\s+to|have\s+to)\s+(?:support|oppose|object|reject|"
    r"accept|vote|protest|sign|fight|welcome|back|approve)\b"
    r"|\b(?:anda|penduduk|semua|kita)\s+(?:patut|perlu|mesti|wajib|harus)\s+(?:sokong|menyokong|bantah|membantah|tolak|menolak|"
    r"terima|menerima|undi|mengundi|protes|lawan|melawan)\b"
    r"|\b(?:i\s+(?:think|believe|feel|recommend|suggest|personally)|in\s+my\s+(?:view|opinion)|my\s+(?:view|opinion)\s+is|"
    r"saya\s+(?:rasa|fikir|percaya|cadangkan|syorkan)|pada\s+pendapat\s+saya|pendapat\s+saya)\b"
    # claims the draft is decided, which it is not
    r"|\b(?:already|has\s+been|have\s+been|is|was|were|been|officially|finally)\s+(?:approved|finali[sz]ed|confirmed|passed|"
    r"rejected|cancell?ed|scrapped|abandoned|shelved)\b"
    r"|\b(?:will\s+definitely|definitely\s+will|is\s+guaranteed|are\s+guaranteed|guaranteed\s+to|is\s+certain\s+to|will\s+surely|"
    r"is\s+(?:a\s+)?done\s+deal)\b"
    r"|\b(?:sudah|telah|pun)\s+(?:diluluskan|dimuktamadkan|disahkan|ditolak|dibatalkan|dibuang)\b|\bpasti\s+akan\b|\bdijamin\b"
    r"|(?<!belum\s)(?<!tidak\s)(?<!bukan\s)\bmuktamad\b"
    r"|\b(?:will|would|to)\s+be\s+(?:demolished|torn\s+down|bulldozed|acquired|seized)\b|\b(?:dirobohkan|diroboh|dirampas)\b",
    re.IGNORECASE,
)


def biased_text(text):
    """True when a piece of model text takes a side, blames or praises, urges action or claims the draft is decided."""
    return bool(_BIAS_RE.search(scrub(text)))


def unsafe_model_text(text):
    """One check for every sentence a model writes that a resident or officer could read."""
    return hostile_text(text) or biased_text(text)
