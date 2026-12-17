"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import type { StickToBottomContext } from "use-stick-to-bottom";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Button } from "@/components/arc/button/button";
import { BrandMark } from "@/components/suaraplan/brand-mark";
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
import { ResidentIntro, LocalMaps, Examples } from "./questions";
import { Tour } from "./tour";
import { PlanNotes, Waveform } from "./plan-view";
import { Answer, Feedback, Sheet, Viewer } from "./answers";
import { Composer } from "./composer";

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
  const conversation = useRef<StickToBottomContext>(null);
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
    const context = conversation.current;
    const viewport = context?.scrollRef.current;
    const item = context?.contentRef.current?.lastElementChild;
    const turn = turns.at(-1);
    if (!context || !viewport || !(item instanceof HTMLElement) || !turn || turn.kind === "user") return;

    const openedByResident = turn.kind === "browse" || item.id === "draft";
    // Long replies and maps should be readable from the start, even when their actions are below the fold.
    if ((openedByResident || context.isAtBottom) && item.offsetHeight > viewport.clientHeight) {
      const top = viewport.scrollTop + item.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
      context.stopScroll();
      viewport.scrollTop = top;
    }
    if (turn.kind === "browse" && item.id !== "draft") item.focus({ preventScroll: true });
  }, [turns, draft]);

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
    scrollToAsk();
    void conversation.current?.scrollToBottom("instant");
  }, []);

  async function request() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    input.current?.focus({ preventScroll: true });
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
    if (!turns.length) scrollToAsk();
    void conversation.current?.scrollToBottom("instant");
    void request();
  };
  function askFromMap(text: string) {
    if (!text.trim() || pending.current) return;
    if (turns.length) scrollToAsk();
    send(text);
  }
  const actions = {
    send,
    view: setViewer,
    draft: (value: Draft) => {
      setDraft({ value, after: turns.length });
      void conversation.current?.scrollToBottom("instant");
    },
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
          <div className="msg bot browse" tabIndex={-1}>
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
    <main>
      <ResidentIntro />
      <section className="ask" id="ask" aria-labelledby="ask-title">
        <div className="wrap">
          <div className="layout">
            <div className="chat">
              <header className="chat-header">
                <span className="chat-brand"><BrandMark size={22} /></span>
                <h2 id="ask-title">Ask in your words</h2>
              </header>
              <Conversation contextRef={conversation} aria-label="Conversation" data-active={turns.length > 0}>
                <ConversationContent id="thread" tabIndex={turns.length ? 0 : undefined}>
                  {!turns.length && (
                    <ConversationEmptyState
                      title="What would you like to know?"
                      description="Ask in English, Bahasa Melayu, or a mix of both."
                    />
                  )}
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
                    <div className="chat-error">
                      <p>{error}</p>
                      <Button variant="secondary" size="sm" onClick={request}>Try again</Button>
                    </div>
                  )}
                </ConversationContent>
                {turns.length > 0 && <ConversationScrollButton />}
              </Conversation>
              <Composer {...{ busy, send, input, reset }} started={!!turns.length} />
              {!turns.length && <Examples send={send} />}
            </div>
            <aside className="plan-sidebar" aria-labelledby="browse-title">
              <h2 id="browse-title">Explore the draft plan</h2>
              <Waveform {...{ cards, pulse, browse, busy }} />
              <a className="button plan-maps-link" href="#proposal-maps">Browse proposal maps</a>
              <PlanNotes />
            </aside>
          </div>
        </div>
      </section>
      <LocalMaps browse={browse} />
      <Tour
        browse={browse}
        send={askFromMap}
        focus={() => {
          scrollToAsk();
          input.current?.focus({ preventScroll: true });
        }}
      />
      {viewer && <Viewer card={viewer} close={() => setViewer(undefined)} />}
    </main>
  );
}
