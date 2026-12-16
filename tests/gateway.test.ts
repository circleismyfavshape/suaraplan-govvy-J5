import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "../app/chat/route";
import { GET } from "../app/pulse/route";

const upstream = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubEnv("SUARAPLAN_API_URL", "https://example.org/prod/");
  vi.stubEnv("SUARAPLAN_API_KEY", "server-key");
  vi.stubGlobal("fetch", upstream);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  upstream.mockReset();
});

it("forwards the conversation and test marker without passing client credentials", async () => {
  const body = JSON.stringify({ messages: [{ role: "user", content: "Ada wifi?" }] });
  upstream.mockResolvedValue(Response.json({ error: "Try again" }, { status: 429 }));
  const res = await POST(
    new Request("https://example.test/chat", {
      method: "POST",
      body,
      headers: {
        "x-suaraplan-test": "1",
        "x-api-key": "client-key",
        cookie: "private",
        authorization: "private",
      },
    }),
  );
  expect(res.status).toBe(429);
  expect(await res.json()).toEqual({ error: "Try again" });
  const [url, init] = upstream.mock.calls[0];
  expect(url).toBe("https://example.org/prod/chat");
  expect(init).toMatchObject({ body, method: "POST", redirect: "error", cache: "no-store" });
  expect(Object.fromEntries(new Headers(init?.headers))).toEqual({
    "content-type": "application/json",
    "x-api-key": "server-key",
    "x-suaraplan-test": "1",
  });
});

it("does not cache council counts or forward arbitrary query strings", async () => {
  upstream.mockResolvedValue(Response.json({ matched: 5 }));
  const res = await GET(new Request("https://example.test/pulse?extra=1"));
  expect(upstream).toHaveBeenCalledWith(
    "https://example.org/prod/pulse",
    expect.objectContaining({ method: "GET", cache: "no-store" }),
  );
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(await res.json()).toEqual({ matched: 5 });
});

it("reports a missing endpoint without requesting the Next server recursively", async () => {
  vi.stubEnv("SUARAPLAN_API_URL", "");
  expect((await GET(new Request("https://example.test/pulse"))).status).toBe(503);
  expect(upstream).not.toHaveBeenCalled();
});

it("keeps upstream errors private", async () => {
  upstream.mockRejectedValue(new Error("private upstream detail"));
  const res = await GET(new Request("https://example.test/pulse"));
  expect(res.status).toBe(502);
  expect(await res.text()).not.toContain("private");
});
