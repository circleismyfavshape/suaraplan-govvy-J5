/// <reference types="dom-speech-recognition" />
import { useEffect, useRef, useState, type RefObject } from "react";
import { ArrowUp, Mic, Square } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import type { Send } from "../lib/plan";
import { getVoiceUrl } from "../lib/api";
import { startTranscribe, type VoiceSession } from "../lib/transcribe";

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
// When the browser's own speech service refuses, the same tap is retried through Amazon Transcribe instead.
const USE_FALLBACK = new Set(["network", "service-not-allowed", "language-not-supported"]);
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
  const cloud = useRef<VoiceSession | null>(null);
  // Set once the browser's speech service has refused: later taps go straight to Transcribe.
  const useCloud = useRef(false);
  useEffect(() => {
    const builtIn = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
    useCloud.current = !builtIn;
    setSupported(builtIn || (!!navigator.mediaDevices?.getUserMedia && typeof WebSocket !== "undefined"));
    return () => {
      recognition.current?.abort();
      recognition.current = null;
      cloud.current?.stop();
      cloud.current = null;
    };
  }, []);
  useEffect(() => {
    if (busy) {
      recognition.current?.stop();
      cloud.current?.stop();
    }
  }, [busy]);

  /** Listens through Amazon Transcribe (Singapore). Used when the browser can't recognise speech itself. */
  async function listenInCloud() {
    const box = input.current!;
    const before = box.value.trim();
    const wave = document.getElementById("wave");
    setListening(true);
    setStatus(LISTENING);
    let over = false;
    const session = await startTranscribe(
      language === "ms-MY" ? "ms" : "en",
      getVoiceUrl,
      (heard) => {
        box.value = (before ? before + " " : "") + heard;
        autosize(box);
      },
      (error) => {
        wave?.classList.remove("hearing");
        over = true;
        cloud.current = null;
        setListening(false);
        setStatus(error ?? (box.value.trim() !== before ? "Check the text, then press Send." : "Didn't hear anything. Tap Speak and try again."));
        box.focus({ preventScroll: true });
      },
      (hearing) => wave?.classList.toggle("hearing", hearing),
    );
    if (!over) cloud.current = session;
  }

  function toggle() {
    if (recognition.current) {
      recognition.current.stop();
      return;
    }
    if (cloud.current) {
      cloud.current.stop();
      return;
    }
    if (listening) return; // a cloud session is still starting
    if (useCloud.current) {
      void listenInCloud();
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
    let switching = false;
    speech.onerror = (e) => {
      if (USE_FALLBACK.has(e.error)) {
        // The browser's speech service can't help (offline service, blocked, or no Malay): use Transcribe instead.
        useCloud.current = true;
        switching = true;
        return;
      }
      setStatus(
        e.error === "aborted"
          ? ""
          : VOICE_ERRORS[e.error] || "Voice input stopped. Type instead, or try again.",
      );
    };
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
      if (switching) {
        void listenInCloud();
        return;
      }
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
            started ? "Ask a follow-up or a new question" : "Ask about a street, park, or proposal"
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
        <div className="composer-controls">
          {supported && (
            <Button
              id="mic"
              variant={listening ? "danger" : "ghost"}
              size="sm"
              type="button"
              disabled={busy}
              aria-pressed={listening}
              onClick={toggle}
            >
              {listening ? <Square size={15} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
              <span id="mic-label">{listening ? "Stop" : "Speak"}</span>
            </Button>
          )}
          <Button className="send" id="send" size="sm" type="submit" disabled={busy}>
            Send <ArrowUp size={16} aria-hidden="true" />
          </Button>
        </div>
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
                  cloud.current?.stop();
                  setLanguage(lang);
                }}
              >
                {lang === "en-US" ? "English" : "BM"}
              </button>
            ))}
          </span>
        )}
        {started && <button
          className="link-button"
          id="reset"
          type="button"
          disabled={busy}
          onClick={() => {
            recognition.current?.abort();
            recognition.current = null;
            cloud.current?.stop();
            cloud.current = null;
            setListening(false);
            setStatus("");
            const box = input.current!;
            box.value = "";
            autosize(box);
            reset();
            box.focus();
          }}
        >
          Start over
        </button>}
      </div>
      <div id="voice-status" role="status">{status}</div>
    </form>
  );
}
