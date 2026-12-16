"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { ask, getPulse } from "../lib/api";
import {
  cardFromPlan,
  concernBehind,
  type Card,
  type Message,
  type Draft,
  type Pulse,
  type Reply,
  type Figure,
  type Send,
} from "../lib/plan";
import { Hero, Examples } from "./questions";
import { Tour } from "./tour";
import { Council, Waveform } from "./plan-view";
import { Answer, Feedback, Sheet, Viewer } from "./answers";
import { Composer } from "./composer";
import { StreetCheckPrototype } from "./street-check.prototype";

type Turn =
  | { kind: "user"; text: string }
  | { kind: "browse"; card: Card }
  | { kind: "answer"; reply: Reply; concern: string };

function scrollToAsk() {
  document.getElementById("ask")?.scrollIntoView({ block: "start" });
}

export function ResidentApp() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState<{ value: Draft; after: number }>();
  const [viewer, setViewer] = useState<Card>();
  const [pulse, setPulse] = useState<Pulse | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const history = useRef<Message[]>([]);
  const input = useRef<HTMLTextAreaElement>(null);
  const thread = useRef<HTMLElement>(null);
  const pending = useRef(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        getPulse(controller.signal).then(setPulse, () => {
          if (!controller.signal.aborted) setPulse(null);
        });
      },
      revision ? 400 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [revision]);

  useEffect(() => {
    if (turns.length)
      thread.current?.lastElementChild?.scrollIntoView({
        block:
          draft?.after === turns.length || turns.at(-1)?.kind === "browse" ? "start" : "nearest",
      });
  }, [turns, draft, busy]);

  const browse = useCallback((figure: Figure) => {
    if (pending.current) return;
    const card = cardFromPlan(figure);
    history.current.push(
      {
        role: "user",
        content: `Show me map ${figure.id} (page ${figure.pdf_page}).`,
        auto: true,
        opened: true,
      },
      { role: "assistant", content: figure.caption_ms_exact + "\n" + figure.summary_en },
    );
    setError("");
    setTurns((old) => [...old, { kind: "browse", card }]);
  }, []);

  async function request() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const reply = await ask(history.current);
      if (reply.outcome === "EXPLAIN") history.current.at(-1)!.followUp = true;
      const concern = concernBehind(history.current);
      history.current.push({
        role: "assistant",
        content: reply.text,
        asked: !!reply.question || reply.proposals.length > 1,
      });
      setTurns((old) => [...old, { kind: "answer", reply, concern }]);
      setRevision((value) => value + 1);
      input.current?.focus({ preventScroll: true });
    } catch (e) {
      setError(
        e instanceof Error && !(e instanceof TypeError)
          ? e.message
          : "The request didn't go through. Check your connection and try again.",
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const send: Send = (text, shown, auto) => {
    text = text.trim();
    if (!text || pending.current) return;
    history.current.push({ role: "user", content: text, auto });
    setTurns((old) => [...old, { kind: "user", text: shown || text }]);
    void request();
  };
  function askFromTop(text: string) {
    if (!text.trim() || pending.current) return;
    scrollToAsk();
    send(text);
  }
  const actions = {
    send,
    view: setViewer,
    draft: (value: Draft) => setDraft({ value, after: turns.length }),
  };
  const latest = turns.findLast((t) => t.kind !== "user");
  const cards =
    latest?.kind === "browse"
      ? [latest.card]
      : latest?.kind === "answer"
        ? latest.reply.explain
          ? [latest.reply.explain.source]
          : latest.reply.proposals
        : [];
  function reset() {
    history.current = [];
    setError("");
    setDraft(undefined);
    setTurns([]);
  }

  function renderTurn(turn: Turn, i: number) {
    switch (turn.kind) {
      case "user":
        return <div className="msg user">{turn.text}</div>;
      case "browse":
        return (
          <div className="msg bot browse">
            <p className="note">You opened page {turn.card.pdf_page} of the plan.</p>
            <Sheet card={turn.card} language="en" concern="" actions={actions} />
          </div>
        );
      case "answer":
        return (
          <Answer
            reply={turn.reply}
            concern={turn.concern}
            actions={actions}
            active={i === turns.length - 1}
          />
        );
    }
  }
  return (
    <>
      <Hero send={askFromTop} />
      {process.env.NODE_ENV !== "production" && <StreetCheckPrototype browse={browse} />}
      <Tour
        browse={browse}
        send={askFromTop}
        focus={() => {
          scrollToAsk();
          input.current?.focus({ preventScroll: true });
        }}
      />
      <section className="ask" id="ask" aria-labelledby="ask-title">
        <div className="wrap">
          <h2 className="section-title" id="ask-title">
            Ask in your words
          </h2>
          <p className="section-lede">
            SuaraPlan matches your concern to one of the plan's 18 proposal maps and shows you the
            council's own map and page. The AI only picks the map. It never writes a reference.
          </p>
          <div className="layout">
            <main className={turns.length ? "chat chatting" : "chat"}>
              <Waveform {...{ cards, pulse, browse, busy }} />
              <section ref={thread} id="thread" aria-live="polite" aria-label="Conversation">
                <div className="msg bot opening">
                  What concerns you about the roads in Seksyen 51A? You can write in BM or English.
                </div>
                <p className="note">
                  Or ask about anything else in the plan for Seksyen 19, 51 and 51A: zoning, wifi,
                  parks, jobs, transit or health.
                </p>
                {turns.map((turn, i) => (
                  <Fragment key={i}>
                    {renderTurn(turn, i)}
                    {draft?.after === i + 1 && (
                      <Feedback key={draft.value.card.id + draft.value.concern} {...draft.value} />
                    )}
                  </Fragment>
                ))}

                {busy && <div className="msg bot waiting">Finding the right page in the plan</div>}
                {error && (
                  <div className="msg bot">
                    <p className="error">{error}</p>
                    <button className="button" onClick={request}>
                      Try again
                    </button>
                  </div>
                )}
              </section>
              {!turns.length && <Examples send={send} />}
              <Composer {...{ busy, send, input, reset }} started={!!turns.length} />
            </main>
            <Council pulse={pulse} browse={browse} />
          </div>
        </div>
      </section>
      {viewer && <Viewer card={viewer} close={() => setViewer(undefined)} />}
    </>
  );
}
