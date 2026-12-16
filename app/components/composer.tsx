/// <reference types="dom-speech-recognition" />
import { useEffect, useRef, useState, type RefObject } from "react";
import type { Send } from "../lib/plan";

const LISTENING = "Listening. Speak now.";
const VOICE_ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access is blocked. Allow it in the address bar, or type instead.",
  "service-not-allowed":
    "This browser won't allow voice input here. Type instead, or try Chrome, Edge or Safari.",
  "no-speech": "Didn't hear anything. Check your microphone is on, tap Speak and try again.",
  "audio-capture": "No microphone was found. Connect one, or type instead.",
  network:
    "This browser can't reach its speech service. Try Chrome, Edge or Safari, or type instead.",
  "language-not-supported":
    "This browser can't recognise that language. Try the other one, or type instead.",
};
function autosize(box: HTMLTextAreaElement) {
  box.style.height = "auto";
  box.style.height = Math.min(box.scrollHeight, 180) + "px";
}

export function Composer({
  input,
  busy,
  started,
  send,
  reset,
}: {
  input: RefObject<HTMLTextAreaElement | null>;
  busy: boolean;
  started: boolean;
  send: Send;
  reset: () => void;
}) {
  const [supported, setSupported] = useState(false);
  const [language, setLanguage] = useState("en-US");
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState("");
  const recognition = useRef<SpeechRecognition | null>(null);
  useEffect(() => {
    setSupported(!!(window.SpeechRecognition || window.webkitSpeechRecognition));
    return () => {
      recognition.current?.abort();
      recognition.current = null;
    };
  }, []);
  useEffect(() => {
    if (busy) recognition.current?.stop();
  }, [busy]);

  function toggle() {
    if (recognition.current) {
      recognition.current.stop();
      return;
    }
    const box = input.current!;
    const before = box.value.trim();
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const speech = new Recognition();
    recognition.current = speech;
    speech.lang = language;
    speech.interimResults = true;
    speech.onresult = (e) => {
      if (recognition.current !== speech) return;
      const heard = Array.from(e.results, (r) => r[0].transcript).join("");
      box.value = (before ? before + " " : "") + heard;
      autosize(box);
    };
    // Only speech recognition uses the microphone. Sound events drive the visual meter.
    const wave = document.getElementById("wave");
    speech.onsoundstart = () => wave?.classList.add("hearing");
    speech.onsoundend = () => wave?.classList.remove("hearing");
    speech.onerror = (e) =>
      setStatus(
        e.error === "aborted"
          ? ""
          : VOICE_ERRORS[e.error] || "Voice input stopped. Type instead, or try again.",
      );
    function finish() {
      wave?.classList.remove("hearing");
      if (recognition.current !== speech) return;
      recognition.current = null;
      setListening(false);
      setStatus((previous) =>
        previous !== LISTENING
          ? previous
          : box.value.trim()
            ? "Check the text, then press Send."
            : "",
      );
      box.focus({ preventScroll: true });
    }
    speech.onend = finish;
    setListening(true);
    setStatus(LISTENING);
    try {
      speech.start();
    } catch {
      finish();
      setStatus("Voice input couldn't start. Try again, or type instead.");
    }
  }

  return (
    <form
      className="composer"
      id="form"
      onSubmit={(e) => {
        e.preventDefault();
        const box = input.current!;
        if (busy || !box.value.trim()) return;
        send(box.value);
        box.value = "";
        autosize(box);
      }}
    >
      <div className="composer-box">
        <label className="visually-hidden" htmlFor="input">
          Your concern
        </label>
        <textarea
          id="input"
          ref={input}
          rows={1}
          maxLength={4000}
          placeholder={
            started ? "Ask a follow-up or a new question" : "Type your concern in English or BM"
          }
          onInput={(e) => autosize(e.currentTarget)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing &&
              e.keyCode !== 229
            ) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        {supported && (
          <button
            className={listening ? "mic listening" : "mic"}
            id="mic"
            type="button"
            aria-pressed={listening}
            onClick={toggle}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
            </svg>
            <span id="mic-label">{listening ? "Stop" : "Speak"}</span>
          </button>
        )}
        <button className="send" id="send" type="submit" disabled={busy}>
          Send
        </button>
      </div>
      <div className="composer-foot">
        {supported && (
          <span className="voice-lang" id="voice-lang">
            Voice language
            {["en-US", "ms-MY"].map((lang) => (
              <button
                type="button"
                key={lang}
                data-lang={lang}
                aria-pressed={language === lang}
                onClick={() => {
                  recognition.current?.stop();
                  setLanguage(lang);
                }}
              >
                {lang === "en-US" ? "English" : "BM"}
              </button>
            ))}
          </span>
        )}
        <span id="voice-status" role="status">
          {status}
        </span>
        <button
          className="link-button"
          id="reset"
          type="button"
          disabled={busy}
          onClick={() => {
            recognition.current?.abort();
            recognition.current = null;
            setListening(false);
            setStatus("");
            const box = input.current!;
            box.value = "";
            autosize(box);
            reset();
            box.focus();
          }}
        >
          Start over with a new topic
        </button>
      </div>
    </form>
  );
}
