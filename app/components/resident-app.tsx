"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronDown, Plus } from "lucide-react";
import type { StickToBottomContext } from "use-stick-to-bottom";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Button } from "@/components/arc/button/button";
import { ResidentMenu, ResidentSidebar, type ResidentView } from "@/components/suaraplan/resident/resident-shell";
import { ask, getPulse } from "../lib/api";
import {
  cardFromPlan,
  concernBehind,
  plan,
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

export function ResidentApp() {
  const [view, setView] = useState<ResidentView>("ask");
  const [confirmReset, setConfirmReset] = useState(false);
  const [composerKey, setComposerKey] = useState(0);
  const workspace = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [text, setText] = useState("");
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
    const viewport = window.visualViewport;
    const shell = workspace.current;
    if (!viewport || !shell) return;
    // Mobile keyboards can shrink the visual viewport without changing CSS viewport units.
    const fit = () => {
      if (viewport.scale === 1) {
        shell.style.setProperty("--workspace-height", `${viewport.height}px`);
        shell.style.setProperty("--workspace-top", `${viewport.offsetTop}px`);
      } else {
        shell.style.removeProperty("--workspace-height");
        shell.style.removeProperty("--workspace-top");
      }
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
    };
  }, []);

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
    setView("ask");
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
    navigate("ask");
    void conversation.current?.scrollToBottom("instant");
    void request();
  };
  function navigate(next: ResidentView) {
    if (view === next) return;
    setView(next);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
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
    setConfirmReset(false);
    setText("");
    setComposerKey((key) => key + 1);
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
  const navigation = { view, navigate };
  return (
    <div className="resident-workspace" ref={workspace}>
      <ResidentSidebar {...navigation} />
      <main className="workspace-main">
        <header className="workspace-header">
          <ResidentMenu {...navigation} />
          <div className="workspace-title">
            <h1 id="workspace-title" ref={heading} tabIndex={-1}>
              {view === "ask" ? "Ask SuaraPlan" : "Explore the plan"}
            </h1>
            <details className="plan-context">
              <summary>
                <span>Historical draft · Consultation closed</span>
                <ChevronDown size={15} aria-hidden="true" />
              </summary>
              <dl>
                <div><dt>Plan</dt><dd lang="ms">{plan.document_title}</dd></div>
                <div><dt>Draft date</dt><dd><time dateTime="2025-09">September 2025</time></dd></div>
                <div><dt>Consultation closed</dt><dd><time dateTime="2025-10-27">27 October 2025</time></dd></div>
              </dl>
            </details>
          </div>
          {view === "ask" && (
            <Button id="reset" className="new-question" variant="secondary" size="sm" type="button"
              aria-label="New question" disabled={busy}
              onClick={() => {
                if (turns.length || text.trim()) setConfirmReset(true);
                else reset();
              }}
            >
              <Plus size={18} aria-hidden="true" /><span>New question</span>
            </Button>
          )}
        </header>
        <section className="chat" id="ask" hidden={view !== "ask"} aria-labelledby="workspace-title">
          <Conversation contextRef={conversation} aria-label="Conversation">
            <ConversationContent id="thread" tabIndex={turns.length ? 0 : undefined}>
              {!turns.length && (
                <ConversationEmptyState
                  title="What would you like to know about your area?"
                  description="Ask in English, Bahasa Malaysia, or a mix of both."
                >
                  <Examples select={(question) => {
                    setText(question);
                    input.current?.focus({ preventScroll: true });
                  }} />
                </ConversationEmptyState>
              )}
              {turns.map((turn, i) => (
                <Fragment key={i}>
                  {renderTurn(turn, i)}
                  {draft?.after === i + 1 && (
                    <Feedback key={draft.value.card.id + draft.value.concern} {...draft.value} />
                  )}
                </Fragment>
              ))}
              {busy && <div className="msg bot waiting">Finding the relevant proposal…</div>}
              {error && (
                <div className="chat-error">
                  <p>{error}</p>
                  <Button variant="secondary" size="sm" onClick={request}>Try again</Button>
                </div>
              )}
            </ConversationContent>
            {turns.length > 0 && <ConversationScrollButton />}
          </Conversation>
          <Composer key={composerKey} {...{ busy, send, input, text, setText }} active={view === "ask"} />
        </section>
        <div className="exploration" hidden={view !== "explore"}>
          <ResidentIntro />
          <div className="wrap plan-sidebar">
            <Waveform {...{ cards, pulse, browse, busy }} />
            <a className="button plan-maps-link" href="#proposal-maps">Browse proposal maps</a>
            <PlanNotes />
          </div>
          <LocalMaps browse={browse} />
          <Tour
            browse={browse}
            send={send}
            focus={() => {
              setView("ask");
              requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
            }}
          />
          <footer>
            <div className="wrap">
              <p>SuaraPlan by Govvy is an independent service. Maps, captions and page numbers come from checked records of MBPJ&apos;s draft plan.</p>
              <p lang="ms">SuaraPlan oleh Govvy ialah perkhidmatan bebas. Peta dan rujukan datang daripada rekod MBPJ yang telah disemak.</p>
            </div>
          </footer>
        </div>
      </main>
      <Dialog.Root open={confirmReset} onOpenChange={setConfirmReset}>
        <Dialog.Portal>
          <Dialog.Overlay className="reset-overlay" />
          <Dialog.Content className="reset-dialog" onCloseAutoFocus={(event) => {
            event.preventDefault();
            document.getElementById("reset")?.focus();
          }}>
            <Dialog.Title>Start a new question?</Dialog.Title>
            <Dialog.Description>This clears the current conversation and any text or feedback draft.</Dialog.Description>
            <div>
              <Dialog.Close asChild><Button variant="secondary" type="button">Cancel</Button></Dialog.Close>
              <Button type="button" onClick={reset}>Start new</Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {viewer && <Viewer card={viewer} close={() => setViewer(undefined)} />}
    </div>
  );
}
