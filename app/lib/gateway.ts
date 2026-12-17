// Keep the API key server-side. Never relay browser cookies, credentials or arbitrary paths.
export async function forward(request: Request, endpoint: "chat" | "pulse" | "feedback" | "briefing" | "voice" | "reset") {
  if (endpoint === "reset" || endpoint === "briefing") return Response.json({ error: "Sign in through the council portal." }, { status: 403 });
  const post = endpoint === "chat" || endpoint === "feedback";
  // Only the briefing and voice links take a query, and only a language.
  const lang = new URL(request.url).searchParams.get("lang");
  const query = endpoint === "voice" && (lang === "en" || lang === "ms") ? `?lang=${lang}` : "";
  const base = process.env.SUARAPLAN_API_URL?.replace(/\/+$/, "");
  if (!base) return Response.json({ error: "The plan API is not configured." }, { status: 503 });

  const headers = new Headers();
  if (process.env.SUARAPLAN_API_KEY) headers.set("x-api-key", process.env.SUARAPLAN_API_KEY);
  if (request.headers.get("x-suaraplan-test") === "1") headers.set("x-suaraplan-test", "1");
  if (post) headers.set("content-type", "application/json");

  try {
    const response = await fetch(`${base}/${endpoint}${query}`, {
      method: post ? "POST" : "GET",
      headers,
      body: post ? await request.text() : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
    const data = await response.json();
    if (endpoint === "pulse" && data) delete data.forms;
    return Response.json(data, {
      status: response.status,
      headers: { "cache-control": "no-store" },
    });
  } catch {
    return Response.json(
      { error: "The plan service is unavailable. Please try again." },
      { status: 502 },
    );
  }
}
