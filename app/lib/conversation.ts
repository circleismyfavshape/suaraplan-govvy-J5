import type { Card, Message, PendingOperation, Reply } from "./plan";

export const DELAYED_MS = 15_000;

export const PENDING_COPY: Record<PendingOperation, string> = {
  match: "Finding the relevant proposal…",
  explain: "Preparing an explanation…",
};

export const DELAYED_COPY = "This is taking longer than usual.";
export const COMPLETED_ANNOUNCEMENT = "Reply ready.";

export type Turn =
  | { id: number; kind: "user"; text: string }
  | { id: number; kind: "browse"; card: Card }
  | { id: number; kind: "answer"; reply: Reply; concern: string };

export type RequestState =
  | { phase: "idle" }
  | {
      phase: "pending";
      requestId: number;
      turnId: number;
      operation: PendingOperation;
      delayed: boolean;
      replaceAnswerId?: number;
    }
  | {
      phase: "failed";
      turnId: number;
      operation: PendingOperation;
      message: string;
      replaceAnswerId?: number;
    };

export type ConversationStatusState = {
  request: RequestState;
  announcement: string;
  announcementSeq: number;
};

export type ConversationEvent =
  | {
      type: "start";
      requestId: number;
      turnId: number;
      operation: PendingOperation;
      replaceAnswerId?: number;
    }
  | { type: "delay"; requestId: number }
  | { type: "complete"; requestId: number }
  | { type: "fail"; requestId: number; message: string }
  | { type: "clearError" }
  | { type: "reset" };

export function createConversationState(): ConversationStatusState {
  return {
    request: { phase: "idle" },
    announcement: "",
    announcementSeq: 0,
  };
}

export function transitionConversation(
  state: ConversationStatusState,
  event: ConversationEvent,
): ConversationStatusState {
  switch (event.type) {
    case "start":
      return {
        request: {
          phase: "pending",
          requestId: event.requestId,
          turnId: event.turnId,
          operation: event.operation,
          delayed: false,
          replaceAnswerId: event.replaceAnswerId,
        },
        announcement: PENDING_COPY[event.operation],
        announcementSeq: state.announcementSeq + 1,
      };
    case "delay":
      if (
        state.request.phase !== "pending" ||
        state.request.requestId !== event.requestId ||
        state.request.delayed
      ) {
        return state;
      }
      return {
        request: { ...state.request, delayed: true },
        announcement: DELAYED_COPY,
        announcementSeq: state.announcementSeq + 1,
      };
    case "complete":
      if (state.request.phase !== "pending" || state.request.requestId !== event.requestId) {
        return state;
      }
      return {
        request: { phase: "idle" },
        announcement: COMPLETED_ANNOUNCEMENT,
        announcementSeq: state.announcementSeq + 1,
      };
    case "fail":
      if (state.request.phase !== "pending" || state.request.requestId !== event.requestId) {
        return state;
      }
      return {
        request: {
          phase: "failed",
          turnId: state.request.turnId,
          operation: state.request.operation,
          message: event.message,
          replaceAnswerId: state.request.replaceAnswerId,
        },
        announcement: event.message,
        announcementSeq: state.announcementSeq + 1,
      };
    case "clearError":
      if (state.request.phase !== "failed") return state;
      return {
        request: { phase: "idle" },
        announcement: "",
        announcementSeq: state.announcementSeq,
      };
    case "reset":
      return {
        request: { phase: "idle" },
        announcement: "",
        announcementSeq: state.announcementSeq,
      };
  }
}

const EXPLAIN_CUES =
  /\b(explain|simply|simple|mean|meaning|cost|much|when|timeline|date|phase|phasing|budget|detail|details|terangkan|mudah|maksud|maksudnya|kos|berapa|bila|tarikh|fasa)\b/i;
const MAP_ID_RE = /\b[A-H]\d\.\d\b/i;

/**
 * Infers truthful pending copy for a resident's request:
 * - explicit follow-up actions pass "explain" or "match"
 * - typed follow-ups about a map already shown in the conversation use "explain"
 * - new questions and clarification answers use "match"
 */
export function inferPendingOperation(
  history: Message[],
  text: string,
  explicit?: PendingOperation,
): PendingOperation {
  if (explicit) return explicit;
  const lastAssistant = history.findLast((m) => m.role === "assistant");
  if (!lastAssistant || lastAssistant.asked) return "match";
  if (!/Rajah\s+[A-H]\d\.\d/i.test(lastAssistant.content)) return "match";
  if (EXPLAIN_CUES.test(text) || MAP_ID_RE.test(text)) return "explain";
  return "match";
}
