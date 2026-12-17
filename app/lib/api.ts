import type { Briefing, FeedbackResult, Language, Message, Pulse, Reply, Stance } from "./plan";

declare global {
  interface Window {
    // Generated only for the standalone S3 export.
    APP_CONFIG?: { apiUrl: string; apiKey: string };
  }
}

type Endpoint = "chat" | "pulse" | "feedback" | "briefing" | "voice";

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
  if (d.explain !== null && d.explain !== undefined) {
    if (typeof d.explain !== "object") return false;
    const e = d.explain as Record<string, unknown>;
    if (
      typeof e.answer !== "string" ||
      !Array.isArray(e.points) ||
      !e.source ||
      typeof e.source !== "object"
    ) {
      return false;
    }
  }
  return true;
}

async function request<T>(
  endpoint: Endpoint,
  payload?: unknown,
  signal?: AbortSignal,
  query = "",
): Promise<T> {
  const config = window.APP_CONFIG;
  const base = config?.apiUrl.replace(/\/+$/, "") ?? "";
  const headers = new Headers();
  if (config?.apiKey) headers.set("x-api-key", config.apiKey);
  if (payload) headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch(`${base}/${endpoint}${query}`, {
      signal,
      headers,
      method: payload ? "POST" : "GET",
      body: payload ? JSON.stringify(payload) : undefined,
    });
  } catch (error) {
    if (isAbortError(error, signal)) throw error;
    throw new ApiError("network", NETWORK_ERROR_MESSAGE);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 429) {
      throw new ApiError("rate-limit", RATE_LIMIT_ERROR_MESSAGE);
    }
    if (response.status === 403) {
      throw new ApiError("auth", "The site's API key was refused. Reload the page and try again.");
    }
    if (typeof data?.error === "string") throw new ApiError("server", data.error);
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
  return data;
}

export const getPulse = (signal: AbortSignal) => request<Pulse>("pulse", undefined, signal);
export const ask = (messages: Message[], signal?: AbortSignal) =>
  request<Reply>(
    "chat",
    {
      messages: messages.slice(-10).map(({ role, content }) => ({ role, content })),
    },
    signal,
  );
/** Adds one resident's view to the counts. The statement is read to pick an issue tag and is never stored. */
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
