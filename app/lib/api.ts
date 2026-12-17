import type { Briefing, FeedbackResult, Figure, Language, Message, Pulse, Reply, Stance } from "./plan";

type Endpoint = "chat" | "pulse" | "feedback" | "briefing" | "voice" | "session" | "signup" | "confirm" |
  "upload" | "activate" | "reissue" | "review-access" | "unlock" | "reviews" | "document" | "decision" |
  "resend" | "login" | "officer" | "forgot" | "recover" | "logout" | "auth/google/start";

export class SessionExpired extends Error {}

export type ApiErrorKind = "network" | "rate-limit" | "auth" | "incomplete" | "server";

export class ApiError extends Error {
  kind: ApiErrorKind;
  constructor(kind: ApiErrorKind, message: string) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
  }
}

export const NETWORK_ERROR_MESSAGE =
  "Your message couldn't be answered. Check your connection and try again.";
export const RATE_LIMIT_ERROR_MESSAGE =
  "SuaraPlan is receiving too many requests. Please try again later.";
export const SERVICE_REFUSED_MESSAGE =
  "SuaraPlan's service refused this site's request. This is a setup problem on our side, not your account. Please try again later.";
export const INCOMPLETE_REPLY_MESSAGE =
  "We couldn't prepare a complete answer. Please try again.";

function isAbortError(error: unknown, signal?: AbortSignal) {
  return Boolean(signal?.aborted) || (error instanceof Error && error.name === "AbortError");
}

function isValidReply(data: unknown): data is Reply {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  if (
    !Array.isArray(d.proposals) ||
    !Array.isArray(d.options) ||
    !Array.isArray(d.intro) ||
    !Array.isArray(d.outro) ||
    (d.language !== "en" && d.language !== "ms") ||
    typeof d.text !== "string"
  ) {
    return false;
  }
  if (
    !d.intro.every((item) => typeof item === "string") ||
    !d.outro.every((item) => typeof item === "string") ||
    !d.options.every(
      (opt) =>
        Boolean(opt) &&
        typeof opt === "object" &&
        typeof (opt as Record<string, unknown>).label === "string" &&
        typeof (opt as Record<string, unknown>).send === "string",
    ) ||
    (d.question !== null && d.question !== undefined && typeof d.question !== "string")
  ) {
    return false;
  }
  if (d.explain !== null && d.explain !== undefined) {
    if (typeof d.explain !== "object") return false;
    const e = d.explain as Record<string, unknown>;
    if (
      typeof e.answer !== "string" ||
      !Array.isArray(e.points) ||
      !e.points.every((point) => typeof point === "string") ||
      !e.source ||
      typeof e.source !== "object"
    ) {
      return false;
    }
  }
  const hasContent =
    d.text.trim().length > 0 ||
    d.intro.length > 0 ||
    d.outro.length > 0 ||
    d.proposals.length > 0 ||
    d.options.length > 0 ||
    (typeof d.question === "string" && d.question.trim().length > 0) ||
    Boolean(d.explain);
  return hasContent;
}

export async function request<T>(
  endpoint: Endpoint,
  payload?: unknown,
  signal?: AbortSignal,
  query = "",
): Promise<T> {
  const headers = new Headers();
  if (payload) headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch(`/api/${endpoint}${query}`, {
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal,
      headers,
      method: payload ? "POST" : "GET",
      body: payload ? JSON.stringify(payload) : undefined,
    });
  } catch (error) {
    if (isAbortError(error, signal)) throw error;
    throw new ApiError("network", NETWORK_ERROR_MESSAGE);
  }
  let data: unknown = null;
  try {
    data = await response.json();
  } catch (error) {
    if (isAbortError(error, signal)) throw error;
    data = null;
  }
  if (!response.ok) {
    if (response.status === 401 && endpoint === "session") throw new SessionExpired();
    if (response.status === 401 && endpoint !== "login" && endpoint !== "officer") {
      window.dispatchEvent(new Event("suaraplan:expired"));
      throw new ApiError("auth", "Please sign in again.");
    }
    const body = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    const serverError = typeof body.error === "string" && body.error.trim() ? body.error : null;
    if (response.status === 429) {
      // Account screens show our own limit's explanation. Chat keeps one consistent message.
      throw new ApiError("rate-limit", (endpoint !== "chat" && serverError) || RATE_LIMIT_ERROR_MESSAGE);
    }
    if (response.status === 403) {
      if (serverError) throw new ApiError("auth", serverError);
      // API Gateway answers {"message": "Forbidden"} when it refuses the site's own key or route.
      if (body.message === "Forbidden") throw new ApiError("server", SERVICE_REFUSED_MESSAGE);
      throw new ApiError("auth", "Access denied. Sign in with the right account.");
    }
    if (serverError) throw new ApiError("server", serverError);
    throw new ApiError(
      "server",
      `The service had a problem (HTTP ${response.status}). Try again in a moment.`,
    );
  }
  if (endpoint === "chat") {
    if (!isValidReply(data)) {
      throw new ApiError("incomplete", INCOMPLETE_REPLY_MESSAGE);
    }
    return data as T;
  }
  if (!data) {
    throw new ApiError(
      "server",
      `The service had a problem (HTTP ${response.status}). Try again in a moment.`,
    );
  }
  return data as T;
}

export const getPulse = (signal: AbortSignal) => request<Pulse>("pulse", undefined, signal);
const MAP_REFERENCE = /Rajah\s+([A-H]\d\.\d)/i;
const WINDOW = 10;

function mapIndex(messages: Message[]) {
  return messages.findLastIndex((m) => m.role === "assistant" && MAP_REFERENCE.test(m.content));
}

/** The map the conversation is about: the latest assistant message that shows one. */
export function mapInContext(messages: Message[]): { id: string; outsideWindow: boolean } | null {
  const index = mapIndex(messages);
  if (index < 0) return null;
  const id = messages[index].content.match(MAP_REFERENCE)![1].toUpperCase();
  return { id, outsideWindow: index < messages.length - WINDOW };
}

/** The question and answer the page writes when a resident opens a map, so the classifier can see which map it is. */
function openedMapMessages(figure: Figure): Message[] {
  return [
    { role: "user", content: `Show me map ${figure.id} (page ${figure.pdf_page}).`, auto: true, opened: true },
    { role: "assistant", content: figure.caption_ms_exact + "\n" + figure.summary_en },
  ];
}

/**
 * The opened-map pair to send before a message about the proposal the resident selected.
 * A newly opened map always goes first, as if the resident had just asked to see it; that also marks
 * where a feedback draft stops looking for their words. Afterwards the pair is repeated only when
 * another map has become the latest one, and never straight after SuaraPlan asked a clarifying
 * question, so the question and the resident's answer stay next to each other.
 */
export function selectedMapContext(messages: Message[], figure: Figure | undefined, newlyOpened: boolean): Message[] {
  if (!figure) return [];
  if (newlyOpened) return openedMapMessages(figure);
  const last = messages.at(-1);
  if (last?.role === "assistant" && last.asked) return [];
  return mapInContext(messages)?.id === figure.id ? [] : openedMapMessages(figure);
}

/**
 * The service accepts at most ten messages and discards a reply at the very start. When the map being
 * discussed would fall outside those ten, or open them as that discarded reply, its question and
 * answer lead instead, followed by the most recent messages starting with a resident's.
 */
export function chatWindow(messages: Message[]): Pick<Message, "role" | "content">[] {
  let window = messages.slice(-WINDOW);
  const index = mapIndex(messages);
  if (index > 0 && messages[index - 1].role === "user" && index <= messages.length - window.length) {
    let rest = messages.slice(-(WINDOW - 2));
    if (rest[0]?.role === "assistant") rest = rest.slice(1);
    window = [messages[index - 1], messages[index], ...rest];
  }
  return window.map(({ role, content }) => ({ role, content }));
}

/** A clarification button's maps travel with the answer they belong to, which is always the latest message. */
export const ask = (messages: Message[], signal?: AbortSignal) => {
  const choice = messages.at(-1)?.choice;
  return request<Reply>("chat", { messages: chatWindow(messages), ...(choice ? { choice } : {}) }, signal);
};
/** Sends a resident's feedback to the council view. Their name, MyKad, phone and address are never part of it. */
export const sendFeedback = (view: {
  proposal_id: string;
  stance: Stance;
  language: Language;
  statement: string;
}) => request<FeedbackResult>("feedback", view);
export const getBriefing = (language: Language, signal?: AbortSignal) =>
  request<Briefing>("briefing", undefined, signal, `?lang=${language}`);
/** A 60-second link for streaming voice to Amazon Transcribe, used when the browser has no speech recognition of its own. */
export const getVoiceUrl = (language: Language) =>
  request<{ url: string; sample_rate: number; language: string }>("voice", undefined, undefined, `?lang=${language}`);
