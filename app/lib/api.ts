import type { Briefing, FeedbackResult, Language, Message, Pulse, Reply, Stance } from "./plan";

declare global {
  interface Window {
    // Generated only for the standalone S3 export.
    APP_CONFIG?: { apiUrl: string; apiKey: string };
  }
}

type Endpoint = "chat" | "pulse" | "feedback" | "briefing" | "voice" | "reset";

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
  const response = await fetch(`${base}/${endpoint}${query}`, {
    signal,
    headers,
    method: payload ? "POST" : "GET",
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    if (typeof data?.error === "string") throw new Error(data.error);
    if (response.status === 429)
      throw new Error(
        "SuaraPlan is busy, or this demo has reached its limit for today. Try again in a moment.",
      );
    if (response.status === 403)
      throw new Error("The site's API key was refused. Reload the page and try again.");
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
  section?: string;
}) => request<FeedbackResult>("feedback", form);
/** Deletes every count and feedback form, so the demo starts fresh. */
export const resetDemo = () => request<{ removed: number }>("reset", {});
export const getBriefing = (language: Language, signal?: AbortSignal) =>
  request<Briefing>("briefing", undefined, signal, `?lang=${language}`);
/** A 60-second link for streaming voice to Amazon Transcribe, used when the browser has no speech recognition of its own. */
export const getVoiceUrl = (language: Language) =>
  request<{ url: string; sample_rate: number; language: string }>("voice", undefined, undefined, `?lang=${language}`);
