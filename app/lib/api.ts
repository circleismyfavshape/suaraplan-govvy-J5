import type { Briefing, FeedbackResult, Language, Message, Pulse, Reply, Stance } from "./plan";

type Endpoint = "chat" | "pulse" | "feedback" | "briefing" | "voice" | "session" | "signup" | "confirm" |
  "upload" | "activate" | "reissue" | "reviews" | "document" | "decision" |
  "resend" | "login" | "officer" | "forgot" | "recover" | "logout" | "demo";

export class SessionExpired extends Error {}

export async function request<T>(
  endpoint: Endpoint,
  payload?: unknown,
  signal?: AbortSignal,
  query = "",
): Promise<T> {
  const headers = new Headers();
  if (payload) headers.set("Content-Type", "application/json");
  const response = await fetch(`/api/${endpoint}${query}`, {
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal,
    headers,
    method: payload ? "POST" : "GET",
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    if (response.status === 401 && endpoint === "session") throw new SessionExpired();
    if (response.status === 401 && endpoint !== "login" && endpoint !== "officer" && endpoint !== "session") {
      window.dispatchEvent(new Event("suaraplan:expired"));
      throw new Error("Please sign in again.");
    }
    if (typeof data?.error === "string") throw new Error(data.error);
    if (response.status === 429)
      throw new Error(
        "SuaraPlan is busy, or this demo has reached its limit for today. Try again in a moment.",
      );
    if (response.status === 403)
      throw new Error("Access denied. Sign in with the right account.");
    throw new Error(`The service had a problem (HTTP ${response.status}). Try again in a moment.`);
  }
  if (
    endpoint === "chat" &&
    (!Array.isArray(data.proposals) ||
      !Array.isArray(data.options) ||
      !Array.isArray(data.intro) ||
      !Array.isArray(data.outro) ||
      !["en", "ms"].includes(data.language) ||
      typeof data.text !== "string")
  ) {
    throw new Error("The plan service returned an incomplete reply. Please try again.");
  }
  return data;
}

export const getPulse = (signal: AbortSignal) => request<Pulse>("pulse", undefined, signal);
export const ask = (messages: Message[]) =>
  request<Reply>("chat", {
    messages: messages.slice(-10).map(({ role, content }) => ({ role, content })),
  });
/** Sends a resident's feedback to the council view. Their name, MyKad, phone and address are never part of it. */
export const sendFeedback = (form: {
  proposal_id: string;
  stance: Stance;
  language: Language;
  statement: string;
}) => request<FeedbackResult>("feedback", form);
export const getBriefing = (language: Language, signal?: AbortSignal) =>
  request<Briefing>("briefing", undefined, signal, `?lang=${language}`);
/** A 60-second link for streaming voice to Amazon Transcribe, used when the browser has no speech recognition of its own. */
export const getVoiceUrl = (language: Language) =>
  request<{ url: string; sample_rate: number; language: string }>("voice", undefined, undefined, `?lang=${language}`);
