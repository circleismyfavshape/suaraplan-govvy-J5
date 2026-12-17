/// <reference types="dom-speech-recognition" />
import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { ArrowUp, Mic, Square } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import type { Send } from "../lib/plan";
import { getVoiceUrl } from "../lib/api";
import { exceedsInputLimit } from "../lib/input-limit";
import { startTranscribe, type VoiceSession } from "../lib/transcribe";

const LISTENING = "Listening. Speak now.";
const STOPPED = "Voice input stopped. Review the text or keep typing.";
const UNAVAILABLE = "Voice input is unavailable in this browser. You can type your question instead.";
const VOICE_ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access is blocked. Allow it in the address bar, or type instead.",
  "no-speech": "No speech was detected. Try again, or type instead.",
  "audio-capture": "No microphone was found. Connect one, or type instead.",
};
const USE_FALLBACK = new Set(["network", "service-not-allowed", "language-not-supported"]);
const VOICE_LANGUAGES = [
  { value: "en-US", label: "English" },
  { value: "ms-MY", label: "BM" },
];

export function Composer({
  input, active, busy, send, text, setText,
}: {
  input: RefObject<HTMLTextAreaElement | null>;
  active: boolean;
  busy: boolean;
  send: Send;
  text: string;
  setText: Dispatch<SetStateAction<string>>;
}) {
  const [language, setLanguage] = useState("en-US");
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState("");
  const [attempted, setAttempted] = useState(false);
  const tooLong = exceedsInputLimit(text);
  const empty = !text.trim();
  const invalid = tooLong || (attempted && empty);
  const composing = useRef(false);
  const recording = useRef<VoiceSession | null>(null);

  function cancelVoice() {
    const session = recording.current;
    recording.current = null;
    session?.cancel();
  }

  useLayoutEffect(() => {
    const box = input.current;
    if (!box || !active) return;
    const autosize = () => {
      box.style.height = "auto";
      box.style.height = box.scrollHeight + "px";
    };
    autosize();
    window.addEventListener("resize", autosize);
    return () => window.removeEventListener("resize", autosize);
  }, [active, input, text]);

  useEffect(() => cancelVoice, []);
  useEffect(() => {
    if ((!active || busy) && recording.current) {
      cancelVoice();
      setListening(false);
      setStatus(STOPPED);
    }
  }, [active, busy]);

  function toggleVoice() {
    if (recording.current) {
      recording.current.stop();
      return;
    }
    const box = input.current;
    if (!box) return;
    const canUseCloud = !!navigator.mediaDevices?.getUserMedia && typeof WebSocket !== "undefined";
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const before = text.trimEnd();
    let lastText = text;

    function applyTranscript(heard: string) {
      const previous = lastText;
      lastText = before ? before + " " + heard : heard;
      const next = lastText;
      setText((current) => current === previous ? next : current);
    }

    function finish(message = STOPPED) {
      recording.current = null;
      setListening(false);
      setStatus(message);
      box?.focus({ preventScroll: true });
    }

    function listenInCloud() {
      if (!canUseCloud) {
        finish(UNAVAILABLE);
        return;
      }
      recording.current = startTranscribe(
        language === "ms-MY" ? "ms" : "en",
        getVoiceUrl,
        applyTranscript,
        finish,
      );
    }

    setListening(true);
    setStatus(LISTENING);
    if (!Recognition) {
      listenInCloud();
      return;
    }

    const speech = new Recognition();
    const session: VoiceSession = { stop: () => speech.stop(), cancel: () => speech.abort() };
    recording.current = session;
    speech.lang = language;
    speech.interimResults = true;
    speech.onresult = (event) => {
      if (recording.current === session) {
        applyTranscript(Array.from(event.results, (result) => result[0].transcript).join(""));
      }
    };
    speech.onerror = (event) => {
      if (recording.current !== session) return;
      if (USE_FALLBACK.has(event.error)) {
        listenInCloud();
        return;
      }
      finish(VOICE_ERRORS[event.error] ?? STOPPED);
    };
    speech.onend = () => {
      if (recording.current === session) finish();
    };
    try {
      speech.start();
    } catch {
      finish("Voice input couldn't start. Try again, or type instead.");
    }
  }

  return (
    <form
      className="composer"
      id="form"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy || composing.current) return;
        if (empty || tooLong) {
          setAttempted(true);
          input.current?.focus({ preventScroll: true });
          return;
        }
        setAttempted(false);
        if (send(text) !== false) setText("");
      }}
    >
      <div className="composer-box">
        <label className="visually-hidden" htmlFor="input">Your concern</label>
        <textarea
          id="input"
          ref={input}
          rows={1}
          enterKeyHint="enter"
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? "question-error" : undefined}
          placeholder="Ask about roads, parks, zoning, or another proposal…"
          value={text}
          onChange={(event) => {
            if (recording.current) {
              cancelVoice();
              setListening(false);
              setStatus(STOPPED);
            }
            setText(event.currentTarget.value);
          }}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={() => { composing.current = false; }}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !composing.current &&
              !event.nativeEvent.isComposing &&
              event.keyCode !== 229 &&
              !window.matchMedia("(pointer: coarse)").matches
            ) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div className="composer-controls">
          <Button
            id="mic"
            variant={listening ? "danger" : "ghost"}
            size="sm"
            type="button"
            disabled={busy}
            aria-label={listening ? "Stop voice input" : "Speak"}
            aria-pressed={listening}
            onClick={toggleVoice}
          >
            {listening ? <Square size={15} aria-hidden="true" /> : <Mic size={17} aria-hidden="true" />}
          </Button>
          <SegmentedControl
            className="voice-language"
            label="Voice language (English or Bahasa Malaysia)"
            options={VOICE_LANGUAGES}
            value={language}
            onValueChange={(next) => {
              if (next === language) return;
              recording.current?.stop();
              setLanguage(next);
            }}
          />
          <Button className="send" id="send" size="sm" type="submit" disabled={busy}>
            Send <ArrowUp size={16} aria-hidden="true" />
          </Button>
        </div>
      </div>
      {invalid && (
        <div className="input-warning" id="question-error" role="alert">
          {tooLong ? "Shorten your question to 4,000 characters or fewer." : "Enter a question before sending."}{" "}
          <span lang="ms">{tooLong ? "Pendekkan soalan kepada 4,000 aksara atau kurang." : "Masukkan soalan sebelum menghantar."}</span>
        </div>
      )}
      <div id="voice-status" role="status">{status}</div>
      <p className="hint ai-notice">
        An AI picks the map; it can be wrong. Check the page numbers in the council's draft plan.
        <span lang="ms">
          {" "}
          AI memilih peta dan boleh tersilap. Semak nombor halaman dalam draf rancangan majlis.
        </span>
      </p>
    </form>
  );
}
