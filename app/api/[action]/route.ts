// Development only. The production static export routes /api/* through CloudFront to Lambda.
const actions = ["upload", "activate", "reissue", "review-access", "unlock", "reviews", "document", "decision", "signup", "confirm", "login", "officer", "session", "resend", "forgot", "recover", "logout", "chat", "feedback", "voice", "pulse", "briefing"];

async function route(request: Request, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params;
  const base = process.env.SUARAPLAN_API_URL?.replace(/\/+$/, "");
  if (!base || !actions.includes(action)) return Response.json({ error: "Unavailable." }, { status: 404 });
  const origin = request.headers.get("origin");
  if (request.method === "POST" && (origin !== new URL(request.url).origin || request.headers.get("content-type") !== "application/json")) {
    return Response.json({ error: "Invalid request." }, { status: 403 });
  }

  const cookie = request.headers.get("cookie") ?? "";
  if (base.startsWith("http://127.0.0.1:")) {
    return Response.json({ error: "Account access requires the remote API." }, { status: action === "session" ? 401 : 503 });
  }

  if (!base.startsWith("https://") || !process.env.SUARAPLAN_API_KEY) {
    return Response.json({ error: "Remote accounts are unavailable." }, { status: 503 });
  }
  const headers = new Headers({ "x-api-key": process.env.SUARAPLAN_API_KEY });
  const session = cookie.split("; ").filter(c => /^__Host-suaraplan(-review)?=/.test(c)).join("; ");
  if (session) headers.set("cookie", session);
  if (request.method === "POST") {
    headers.set("content-type", "application/json");
    headers.set("origin", process.env.SUARAPLAN_SITE_URL || "");
  }
  const lang = new URL(request.url).searchParams.get("lang") === "ms" ? "ms" : "en";
  const response = await fetch(`${base}/api/${action}?lang=${lang}`, {
    method: request.method, headers, redirect: "error", cache: "no-store",
    body: request.method === "POST" ? await request.text() : undefined,
  });
  const result = Response.json(await response.json(), { status: response.status, headers: { "cache-control": "no-store" } });
  const setCookie = response.headers.get("set-cookie");
  if (setCookie) result.headers.set("set-cookie", setCookie);
  return result;
}

export { route as GET, route as POST };
