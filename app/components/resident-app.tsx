"use client";

import { Fragment, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronDown, Plus, X } from "lucide-react";
import type { StickToBottomContext } from "use-stick-to-bottom";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Button } from "@/components/arc/button/button";
import { ResidentMenu, ResidentSidebar, type ResidentView } from "@/components/suaraplan/resident/resident-shell";
import { useProfile } from "@/components/suaraplan/resident/profile";
import { ask, getPulse, mapInContext, NETWORK_ERROR_MESSAGE, selectedMapContext } from "../lib/api";
import {
  DELAYED_COPY,
  DELAYED_MS,
  PENDING_COPY,
  createConversationState,
  inferPendingOperation,
  transitionConversation,
  type Turn,
} from "../lib/conversation";
import {
  cardFromPlan,
  concernBehind,
  plan,
  type Card,
  type Language,
  type Message,
  type Draft,
  type PendingOperation,
  type Pulse,
  type Figure,
  type Send,
  type AskAbout,
} from "../lib/plan";
import { adaptBrowse, adaptReply, resolveCardSource, type SourceReference } from "../lib/citations";
import {
  activeArtifact,
  artifactEntries,
  createArtifactState,
  transitionArtifacts,
  type ArtifactEntry,
} from "../lib/artifacts";
import { ResidentIntro, LocalMaps, Examples, defaultMapSection, type MapSection } from "./questions";
import { Tour } from "./tour";
import { PlanNotes, Waveform } from "./plan-view";
import { Answer, Feedback, Sheet, Viewer } from "./answers";
import { SourcePanel, restoreFocusToOpener, type SourcePanelTab } from "./source-panel";
import { Composer } from "./composer";

export function ResidentApp() {
  const [view, setView] = useState<ResidentView>("ask");
  const profile = useProfile();
  const [mapSection, setMapSection] = useState<MapSection>(() => defaultMapSection(profile?.section));
  // The proposal the resident opened from Explore. It goes with their next typed question until they remove or replace it.
  const [selected, setSelected] = useState<Figure>();
  const selectionNew = useRef(false);
  const askScroll = useRef<{ top: number; atBottom: boolean } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [composerKey, setComposerKey] = useState(0);
  const workspace = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [text, setText] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState<{ value: Draft; after: number }>();
  const [viewer, setViewer] = useState<Card>();
  const [artifacts, dispatchArtifact] = useReducer(transitionArtifacts, undefined, createArtifactState);
  const sourcePanel = activeArtifact(artifacts);
  // Every map the conversation has referenced, for the panel's artifact selector.
  const availableArtifacts = useMemo(
    () =>
      artifactEntries(
        turns.flatMap((turn): ArtifactEntry[] => {
          if (turn.kind === "browse") {
            const proposal = adaptBrowse(turn.card, `browse-${turn.card.id}`, "en").proposal;
            return proposal ? [{ source: proposal.source, card: proposal.card, language: "en", concern: "" }] : [];
          }
          if (turn.kind !== "answer") return [];
          const adapted = adaptReply(turn.reply, `msg-${turn.id}`);
          const language = turn.reply.language;
          return [
            ...(adapted.explain
              ? [{ source: adapted.explain.source, card: adapted.explain.card, language, fromExplain: true, concern: turn.concern }]
              : []),
            ...adapted.proposals.map((p) => ({ source: p.source, card: p.card, language, concern: turn.concern })),
          ];
        }),
      ),
    [turns],
  );
  const sourceOpener = useRef<HTMLElement | null>(null);
  const [pulse, setPulse] = useState<Pulse | null>();
  const [convState, dispatch] = useReducer(transitionConversation, undefined, createConversationState);
  const history = useRef<Message[]>([]);
  const answerRequests = useRef<
    Map<
      number,
      {
        messages: Message[];
        operation: PendingOperation;
        userTurnId: number;
        assistantHistoryIndex: number;
      }
    >
  >(new Map());
  const failedRetryTarget = useRef<{
    replaceAnswerId?: number;
    requestMessages?: Message[];
  } | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const resetButton = useRef<HTMLButtonElement>(null);
  const conversation = useRef<StickToBottomContext>(null);
  const prevDraft = useRef(draft);
  const nextTurnId = useRef(1);
  const nextRequestId = useRef(1);
  const activeRequest = useRef<{ id: number; controller: AbortController } | null>(null);
  const delayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resetConfirmed = useRef(false);
  const hasTrailingFailedUser = useRef(false);
  const [revision, setRevision] = useState(0);
  const busy = convState.request.phase === "pending";

  const clearDelayTimer = useCallback(() => {
    if (delayTimer.current) {
      clearTimeout(delayTimer.current);
      delayTimer.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearDelayTimer();
      activeRequest.current?.controller.abort();
      activeRequest.current = null;
    };
  }, [clearDelayTimer]);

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
    const draftChanged = prevDraft.current !== draft;
    prevDraft.current = draft;
    const context = conversation.current;
    const viewport = context?.scrollRef.current;
    const item = context?.contentRef.current?.lastElementChild;
    const turn = turns.at(-1);
    if (!context || !viewport || !(item instanceof HTMLElement) || !turn || turn.kind === "user") return;

    const openedByResident = turn.kind === "browse" || (draftChanged && item.id === "draft");
    // Long replies and maps should be readable from the start, even when their actions are below the fold.
    if ((openedByResident || context.isAtBottom) && item.offsetHeight > viewport.clientHeight) {
      const top = viewport.scrollTop + item.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
      context.stopScroll();
      viewport.scrollTop = top;
    }
    if (turn.kind === "browse" && item.id !== "draft") item.focus({ preventScroll: true });
  }, [turns, draft]);

  useEffect(() => {
    // Some browsers drop a hidden scroll container's offset, so the reading position is put back on return.
    const context = conversation.current;
    const viewport = context?.scrollRef.current;
    const saved = askScroll.current;
    if (view !== "ask" || !saved || !context || !viewport) return;
    askScroll.current = null;
    if (saved.atBottom) return;
    // Becoming visible resizes the list; without this, stick-to-bottom would jump past the turn being read.
    context.stopScroll();
    viewport.scrollTop = saved.top;
  }, [view]);

  const dropAbandonedFailedUser = useCallback(() => {
    if (hasTrailingFailedUser.current && history.current.at(-1)?.role === "user") {
      history.current.pop();
    }
    hasTrailingFailedUser.current = false;
  }, []);

  const browse = useCallback((figure: Figure) => {
    if (activeRequest.current) return;
    dropAbandonedFailedUser();
    const card = cardFromPlan(figure);
    dispatch({ type: "clearError" });
    const id = nextTurnId.current++;
    setTurns((old) => [...old, { id, kind: "browse", card }]);
    setSelected(figure);
    selectionNew.current = true;
    openAsk();
    void conversation.current?.scrollToBottom("instant");
  }, [dropAbandonedFailedUser]);

  async function startRequest(
    turnId: number,
    operation: PendingOperation,
    replaceAnswerId?: number,
    requestMessages?: Message[],
  ) {
    if (activeRequest.current) return;
    const requestId = nextRequestId.current++;
    const controller = new AbortController();
    const snapshot = (requestMessages ?? history.current).map((message) => ({ ...message }));
    activeRequest.current = { id: requestId, controller };
    failedRetryTarget.current = null;
    dispatch({ type: "start", requestId, turnId, operation });
    clearDelayTimer();
    delayTimer.current = setTimeout(() => {
      if (activeRequest.current?.id === requestId) {
        dispatch({ type: "delay", requestId });
      }
    }, DELAYED_MS);
    input.current?.focus({ preventScroll: true });
    try {
      const reply = await ask(snapshot, controller.signal);
      if (activeRequest.current?.id !== requestId) return;
      clearDelayTimer();
      activeRequest.current = null;
      if (reply.outcome === "EXPLAIN" && snapshot.length) {
        snapshot.at(-1)!.followUp = true;
        if (replaceAnswerId === undefined && history.current.length) {
          history.current.at(-1)!.followUp = true;
        }
      }
      const concern = concernBehind(snapshot);
      const assistantMessage: Message = {
        role: "assistant",
        content: reply.text,
        asked: !!reply.question || reply.proposals.length > 1,
      };
      if (replaceAnswerId !== undefined) {
        const existing = answerRequests.current.get(replaceAnswerId);
        let assistantHistoryIndex = existing?.assistantHistoryIndex ?? -1;
        if (
          assistantHistoryIndex >= 0 &&
          assistantHistoryIndex < history.current.length &&
          history.current[assistantHistoryIndex].role === "assistant"
        ) {
          history.current[assistantHistoryIndex] = assistantMessage;
        } else {
          assistantHistoryIndex = history.current.push(assistantMessage) - 1;
        }
        answerRequests.current.set(replaceAnswerId, {
          messages: snapshot,
          operation,
          userTurnId: turnId,
          assistantHistoryIndex,
        });
        setTurns((old) =>
          old.map((turn) =>
            turn.id === replaceAnswerId ? { id: replaceAnswerId, kind: "answer", reply, concern } : turn,
          ),
        );
      } else {
        hasTrailingFailedUser.current = false;
        const assistantHistoryIndex = history.current.push(assistantMessage) - 1;
        const answerId = nextTurnId.current++;
        answerRequests.current.set(answerId, {
          messages: snapshot,
          operation,
          userTurnId: turnId,
          assistantHistoryIndex,
        });
        setTurns((old) => [...old, { id: answerId, kind: "answer", reply, concern }]);
      }
      // A reply about other maps means the resident's question moved on from the selected one.
      const replyMaps = reply.explain ? [reply.explain.source.id] : reply.proposals.map((card) => card.id);
      if (replyMaps.length) setSelected((current) => (current && !replyMaps.includes(current.id) ? undefined : current));
      dispatch({ type: "complete", requestId });
      setRevision((value) => value + 1);
    } catch (error) {
      if (activeRequest.current?.id !== requestId) return;
      clearDelayTimer();
      activeRequest.current = null;
      if (replaceAnswerId === undefined) hasTrailingFailedUser.current = true;
      failedRetryTarget.current =
        replaceAnswerId !== undefined ? { replaceAnswerId, requestMessages: snapshot } : null;
      const message =
        error instanceof Error && !(error instanceof TypeError)
          ? error.message
          : NETWORK_ERROR_MESSAGE;
      dispatch({ type: "fail", requestId, message });
    }
  }

  function retry() {
    if (activeRequest.current || convState.request.phase !== "failed") return;
    const target = failedRetryTarget.current;
    void startRequest(
      convState.request.turnId,
      convState.request.operation,
      target?.replaceAnswerId,
      target?.requestMessages,
    );
  }

  function retryAnswer(answerTurnId: number) {
    if (activeRequest.current) return;
    const saved = answerRequests.current.get(answerTurnId);
    if (!saved) return;
    void startRequest(saved.userTurnId, saved.operation, answerTurnId, saved.messages);
  }

  const inspectSource = useCallback(
    (
      source: SourceReference,
      card: Card,
      language: Language,
      tab: SourcePanelTab,
      trigger: HTMLElement | null,
      options?: { fromExplain?: boolean; concern?: string },
    ) => {
      sourceOpener.current = trigger;
      dispatchArtifact({
        type: "open",
        source,
        card,
        language,
        view: tab,
        fromExplain: options?.fromExplain,
        concern: options?.concern,
      });
    },
    [],
  );

  const closeSourcePanel = useCallback(() => {
    dispatchArtifact({ type: "close" });
    if (!window.matchMedia("(max-width: 1023px)").matches) {
      restoreFocusToOpener(sourceOpener.current);
    }
  }, []);

  const send: Send = (raw, shown, auto, explicitOperation, choice) => {
    const cleaned = raw.trim();
    if (!cleaned || activeRequest.current) return false;
    dropAbandonedFailedUser();
    const operation = inferPendingOperation(history.current, cleaned, explicitOperation);
    const turnId = nextTurnId.current++;
    // After the first message, buttons the page writes (follow-ups, choices) carry their own map or answer SuaraPlan's question.
    if (!auto || selectionNew.current) {
      history.current.push(...selectedMapContext(history.current, selected, selectionNew.current));
      selectionNew.current = false;
    }
    history.current.push({ role: "user", content: cleaned, auto, ...(choice ? { choice } : {}) });
    setTurns((old) => [...old, { id: turnId, kind: "user", text: shown || cleaned }]);
    navigate("ask");
    void conversation.current?.scrollToBottom("instant");
    void startRequest(turnId, operation);
    return true;
  };
  /** Opens Ask from Explore at the latest message, optionally with the composer focused. */
  function openAsk(focusInput = false) {
    askScroll.current = null;
    setView("ask");
    if (focusInput) requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
  }
  const askAbout: AskAbout = (figure, question) => {
    setSelected(figure);
    selectionNew.current = Boolean(figure);
    // Words the resident already typed are theirs; the stop's question only fills an empty composer.
    if (!text.trim()) setText(question);
    openAsk(true);
  };
  function clearSelection() {
    setSelected(undefined);
    input.current?.focus({ preventScroll: true });
  }
  function navigate(next: ResidentView) {
    if (view === next) return;
    const context = conversation.current;
    if (view === "ask" && context?.scrollRef.current) {
      askScroll.current = { top: context.scrollRef.current.scrollTop, atBottom: context.isAtBottom };
    }
    if (next !== "ask") {
      dispatchArtifact({ type: "close" });
      sourceOpener.current = null;
    }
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
    inspectSource,
    activeSourceKey: sourcePanel?.source.key,
  };
  const latest = turns.findLast((t) => t.kind !== "user");
  const mapContext = mapInContext(history.current);
  const contextLanguage = turns.findLast((t) => t.kind === "answer")?.reply.language;
  const rawCards =
    latest?.kind === "browse"
      ? [latest.card]
      : latest?.kind === "answer"
        ? latest.reply.explain
          ? [latest.reply.explain.source]
          : latest.reply.proposals
        : [];
  const cards = rawCards.flatMap((candidate) => {
    const resolved = resolveCardSource(
      candidate,
      latest?.kind === "answer" ? latest.reply.language : "en",
    );
    return resolved.ok ? [resolved.card] : [];
  });
  function reset() {
    resetConfirmed.current = true;
    clearDelayTimer();
    activeRequest.current?.controller.abort();
    activeRequest.current = null;
    failedRetryTarget.current = null;
    setConfirmReset(false);
    setText("");
    setComposerKey((key) => key + 1);
    history.current = [];
    hasTrailingFailedUser.current = false;
    answerRequests.current.clear();
    dispatch({ type: "reset" });
    setDraft(undefined);
    setViewer(undefined);
    setSelected(undefined);
    dispatchArtifact({ type: "reset" });
    sourceOpener.current = null;
    setTurns([]);
    void conversation.current?.scrollToBottom("instant");
  }

  function renderTurn(turn: Turn, i: number) {
    switch (turn.kind) {
      case "user":
        return <div className="msg user">{turn.text}</div>;
      case "browse":
        return (
          <div className="msg bot browse" tabIndex={-1}>
            <p className="note">You opened page {turn.card.pdf_page} of the plan.</p>
            <Sheet card={turn.card} language="en" concern="" actions={actions} busy={busy} />
          </div>
        );
      case "answer":
        return (
          <Answer
            messageId={`msg-${turn.id}`}
            reply={turn.reply}
            concern={turn.concern}
            actions={actions}
            active={i === turns.length - 1}
            busy={busy}
            onRetry={() => retryAnswer(turn.id)}
          />
        );
    }
  }
  const hasStateToClear =
    turns.length > 0 ||
    text.trim().length > 0 ||
    Boolean(draft) ||
    Boolean(viewer) ||
    Boolean(sourcePanel) ||
    Boolean(selected) ||
    busy;
  const navigation = { view, navigate };
  const panelVisible = Boolean(sourcePanel && view === "ask");
  return (
    <div
      className="resident-workspace"
      data-panel-open={panelVisible ? "true" : undefined}
      ref={workspace}
    >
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
            <Button ref={resetButton} id="reset" className="new-question" variant="secondary" size="sm" type="button"
              aria-label="New question"
              onClick={() => {
                if (hasStateToClear) {
                  resetConfirmed.current = false;
                  setConfirmReset(true);
                } else {
                  reset();
                }
              }}
            >
              <Plus size={18} aria-hidden="true" /><span>New question</span>
            </Button>
          )}
        </header>
        <section className="chat" id="ask" hidden={view !== "ask"} aria-labelledby="workspace-title">
          <div
            className="visually-hidden"
            id="conversation-status"
            role="status"
            aria-label="Conversation status"
            aria-live="polite"
            aria-atomic="true"
            data-announcement-seq={convState.announcementSeq}
          >
            {convState.announcement}
          </div>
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
                <Fragment key={turn.id}>
                  {renderTurn(turn, i)}
                  {convState.request.phase === "failed" && convState.request.turnId === turn.id && (
                    <div className="chat-error">
                      <p>{convState.request.message}</p>
                      <Button variant="secondary" size="sm" type="button" onClick={retry}>Retry</Button>
                    </div>
                  )}
                  {draft?.after === i + 1 && (
                    <Feedback key={draft.value.card.id + draft.value.concern} {...draft.value} />
                  )}
                </Fragment>
              ))}
              {convState.request.phase === "pending" && (
                <div className="msg bot waiting" data-operation={convState.request.operation}>
                  <p className="waiting-text">{PENDING_COPY[convState.request.operation]}</p>
                  {convState.request.delayed && <p className="waiting-delayed">{DELAYED_COPY}</p>}
                </div>
              )}
            </ConversationContent>
            {turns.length > 0 && <ConversationScrollButton />}
          </Conversation>
          {selected ? (
            <div className="context-chip" role="group" aria-label="Selected proposal">
              <span className="context-chip-text">
                <small>{contextLanguage === "ms" ? "Menyoal tentang" : "Asking about"}</small>
                <span className="context-chip-title" lang={contextLanguage === "ms" ? "ms" : undefined}>
                  {contextLanguage === "ms" ? selected.summary_ms : selected.summary_en}
                </span>
                <b>Rajah {selected.id}</b>
              </span>
              <Button className="context-chip-remove" variant="ghost" size="sm" type="button"
                aria-label={contextLanguage === "ms" ? `Buang Rajah ${selected.id} daripada soalan seterusnya` : `Remove Rajah ${selected.id} from the next question`}
                title={contextLanguage === "ms" ? "Buang" : "Remove"} onClick={clearSelection}>
                <X size={16} aria-hidden="true" />
              </Button>
            </div>
          ) : mapContext?.outsideWindow && (
            <p className="map-context" role="note">
              {contextLanguage === "ms"
                ? `Menyoal tentang peta ${mapContext.id} dari awal perbualan ini.`
                : `Asking about map ${mapContext.id} from earlier in this conversation.`}
            </p>
          )}
          <Composer key={composerKey} {...{ busy, send, input, text, setText }} active={view === "ask"} />
        </section>
        <div className="exploration" hidden={view !== "explore"}>
          <ResidentIntro />
          <div className="wrap plan-sidebar">
            <Waveform {...{ cards, pulse, browse, busy }} />
            <a className="button plan-maps-link" href="#proposal-maps">Browse proposal maps</a>
            <PlanNotes />
          </div>
          <LocalMaps browse={browse} section={mapSection} setSection={setMapSection} />
          <Tour
            browse={browse}
            askAbout={askAbout}
            focus={() => openAsk(true)}
          />
          <footer>
            <div className="wrap">
              <p>SuaraPlan by Govvy is an independent service. Maps, captions and page numbers come from checked records of MBPJ&apos;s draft plan.</p>
              <p lang="ms">SuaraPlan oleh Govvy ialah perkhidmatan bebas. Peta dan rujukan datang daripada rekod MBPJ yang telah disemak.</p>
            </div>
          </footer>
        </div>
      </main>
      {sourcePanel && view === "ask" && (
        <SourcePanel
          state={sourcePanel}
          entries={availableArtifacts}
          onSwitch={(entry) => dispatchArtifact({ type: "switch", entry })}
          openerRef={sourceOpener}
          onTabChange={(view) => dispatchArtifact({ type: "view", view })}
          onZoomChange={(zoom) => dispatchArtifact({ type: "zoom", zoom })}
          onClose={closeSourcePanel}
          onDraft={(value) => {
            if (window.matchMedia("(max-width: 1023px)").matches) {
              sourceOpener.current = null;
              dispatchArtifact({ type: "close" });
            }
            actions.draft(value);
          }}
        />
      )}
      <Dialog.Root open={confirmReset} onOpenChange={setConfirmReset}>
        <Dialog.Portal>
          <Dialog.Overlay className="reset-overlay" />
          <Dialog.Content className="reset-dialog" onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (resetConfirmed.current) {
              resetConfirmed.current = false;
              input.current?.focus({ preventScroll: true });
            } else {
              resetButton.current?.focus();
            }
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
