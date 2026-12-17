// Development only. The production static export routes /api/* through CloudFront to Lambda.
import { forward } from "@/app/lib/gateway";

const mockProfile = { role: "demo", firstName: "Aisyah", section: "Seksyen 19" };
const actions = ["upload", "activate", "reissue", "reviews", "document", "decision", "signup", "confirm", "login", "officer", "session", "resend", "forgot", "recover", "logout", "demo", "chat", "feedback", "voice", "pulse", "briefing"];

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
    // The local simulator never accepts passwords or sends verification messages.
    const local = cookie.split("; ").includes("sp-local-demo=1");
    if (action === "demo" || action === "logout") {
      const age = action === "demo" ? 3600 : 0;
      return Response.json({}, { headers: { "set-cookie": `sp-local-demo=1; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}` } });
    }
    if (action === "session") return local ? Response.json(mockProfile) : Response.json({}, { status: 401 });
    if (local && (action === "chat" || action === "pulse")) return forward(request, action);
    return Response.json({ error: "Local demo only. Use the live site for account access." }, { status: 403 });
  }

  if (!base.startsWith("https://") || !process.env.SUARAPLAN_API_KEY) {
    return Response.json({ error: "Remote accounts are unavailable." }, { status: 503 });
  }
  const headers = new Headers({ "x-api-key": process.env.SUARAPLAN_API_KEY });
  const session = cookie.split("; ").find(c => c.startsWith("__Host-suaraplan="));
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
