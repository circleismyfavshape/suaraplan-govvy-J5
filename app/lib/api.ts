import type { Message, Pulse, Reply } from "./plan";

declare global {
  interface Window {
    // Generated only for the standalone S3 export.
    APP_CONFIG?: { apiUrl: string; apiKey: string };
  }
}

async function request<T>(
  endpoint: "chat" | "pulse",
  messages?: Message[],
  signal?: AbortSignal,
): Promise<T> {
  const config = window.APP_CONFIG;
  const base = config?.apiUrl.replace(/\/+$/, "") ?? "";
  const headers = new Headers();
  if (config?.apiKey) headers.set("x-api-key", config.apiKey);
  if (messages) headers.set("Content-Type", "application/json");
  const response = await fetch(`${base}/${endpoint}`, {
    signal,
    headers,
    method: messages ? "POST" : "GET",
    body: messages
      ? JSON.stringify({
          messages: messages.slice(-10).map(({ role, content }) => ({ role, content })),
        })
      : undefined,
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
export const ask = (messages: Message[]) => request<Reply>("chat", messages);
