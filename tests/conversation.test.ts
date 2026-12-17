// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { ask, ApiError, SERVICE_REFUSED_MESSAGE } from "../app/lib/api";
import {
  COMPLETED_ANNOUNCEMENT,
  DELAYED_COPY,
  DELAYED_MS,
  PENDING_COPY,
  createConversationState,
  inferPendingOperation,
  transitionConversation,
} from "../app/lib/conversation";
import { byId, cardFromPlan, type Message, type Reply } from "../app/lib/plan";

const map = cardFromPlan(byId["E1.3"]);
const validReply: Reply = {
  outcome: "MATCH",
  proposals: [map],
  language: "en",
  intro: [],
  outro: [],
  text: map.caption,
  options: [],
  question: null,
  explain: null,
  historical: null,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("inferPendingOperation", () => {
  it("defaults to finding the relevant proposal for a new question", () => {
    expect(inferPendingOperation([], "Is anything proposed for Jalan 19/9?")).toBe("match");
  });

  it("honours an explicit operation hint", () => {
    expect(inferPendingOperation([], "Anything", "explain")).toBe("explain");
    expect(inferPendingOperation([{ role: "assistant", content: map.caption }], "Explain", "match")).toBe("match");
  });

  it("infers an explanation when asking about a map already shown", () => {
    const shown: Message[] = [
      { role: "user", content: "Is anything proposed for Jalan 19/9?" },
      { role: "assistant", content: map.caption },
    ];
    expect(inferPendingOperation(shown, "Can you explain that simply?")).toBe("explain");
    expect(inferPendingOperation(shown, "When will it be built and how much will it cost?")).toBe("explain");
    expect(inferPendingOperation(shown, "Bila ia akan dibina dan berapa kosnya?")).toBe("explain");
    expect(inferPendingOperation(shown, "What does E1.3 mean?")).toBe("explain");
  });

  it("stays on proposal lookup when answering a clarification or changing topic", () => {
    const clarifying: Message[] = [
      { role: "user", content: "Roads in Seksyen 51A" },
      { role: "assistant", content: "Which one?", asked: true },
    ];
    expect(inferPendingOperation(clarifying, "I mean a new route")).toBe("match");

    const shown: Message[] = [
      { role: "user", content: "Playground on Jalan 19/9" },
      { role: "assistant", content: map.caption },
    ];
    expect(inferPendingOperation(shown, "Where is public wifi in Seksyen 51?")).toBe("match");
  });
});

describe("conversation resilience state machine", () => {
  it("announces pending, delayed, completed, and failed states once per transition", () => {
    let state = createConversationState();
    expect(DELAYED_MS).toBe(15_000);
    expect(state.announcement).toBe("");

    state = transitionConversation(state, { type: "start", requestId: 1, turnId: 1, operation: "match" });
    expect(state.request).toEqual({
      phase: "pending",
      requestId: 1,
      turnId: 1,
      operation: "match",
      delayed: false,
    });
    expect(state.announcement).toBe(PENDING_COPY.match);
    expect(state.announcementSeq).toBe(1);

    // Delayed fires once after 15 seconds for the active request.
    state = transitionConversation(state, { type: "delay", requestId: 1 });
    expect(state.request).toMatchObject({ phase: "pending", delayed: true });
    expect(state.announcement).toBe(DELAYED_COPY);
    expect(state.announcementSeq).toBe(2);

    // Duplicate delay event for the same request does not re-announce.
    const same = transitionConversation(state, { type: "delay", requestId: 1 });
    expect(same.announcementSeq).toBe(2);

    // Failure announces the error guidance once.
    state = transitionConversation(state, {
      type: "fail",
      requestId: 1,
      message: "Your message couldn't be answered. Check your connection and try again.",
    });
    expect(state.request).toEqual({
      phase: "failed",
      turnId: 1,
      operation: "match",
      message: "Your message couldn't be answered. Check your connection and try again.",
    });
    expect(state.announcement).toBe("Your message couldn't be answered. Check your connection and try again.");
    expect(state.announcementSeq).toBe(3);

    // Retry transitions back to pending with the original operation, then completes.
    state = transitionConversation(state, { type: "start", requestId: 2, turnId: 1, operation: "explain" });
    expect(state.announcement).toBe(PENDING_COPY.explain);
    expect(state.announcementSeq).toBe(4);

    state = transitionConversation(state, { type: "complete", requestId: 2 });
    expect(state.request).toEqual({ phase: "idle" });
    expect(state.announcement).toBe(COMPLETED_ANNOUNCEMENT);
    expect(state.announcementSeq).toBe(5);
  });

  it("ignores stale completions, failures, and delays after reset or a newer request", () => {
    let state = createConversationState();
    state = transitionConversation(state, { type: "start", requestId: 1, turnId: 1, operation: "match" });
    state = transitionConversation(state, { type: "reset" });
    expect(state.request).toEqual({ phase: "idle" });
    expect(state.announcement).toBe("");

    const seqAfterReset = state.announcementSeq;
    expect(transitionConversation(state, { type: "delay", requestId: 1 })).toBe(state);
    expect(transitionConversation(state, { type: "complete", requestId: 1 })).toBe(state);
    expect(transitionConversation(state, { type: "fail", requestId: 1, message: "late error" })).toBe(state);
    expect(state.announcementSeq).toBe(seqAfterReset);

    // Start a fresh request #2; stale events from #1 must not disturb #2.
    state = transitionConversation(state, { type: "start", requestId: 2, turnId: 2, operation: "match" });
    expect(transitionConversation(state, { type: "complete", requestId: 1 })).toBe(state);
    expect(transitionConversation(state, { type: "fail", requestId: 1, message: "late error" })).toBe(state);
    expect(state.request).toMatchObject({ phase: "pending", requestId: 2, turnId: 2 });
  });
});

describe("api ask error guidance and abort support", () => {
  it("maps network failures to connection guidance", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(ask([{ role: "user", content: "Hello" }])).rejects.toMatchObject({
      name: "ApiError",
      kind: "network",
      message: "Your message couldn't be answered. Check your connection and try again.",
    });
  });

  it("maps HTTP 429 to rate-limit guidance even when upstream returns custom error JSON", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: "Busy" }, { status: 429 })));
    await expect(ask([{ role: "user", content: "Hello" }])).rejects.toMatchObject({
      name: "ApiError",
      kind: "rate-limit",
      message: "SuaraPlan is receiving too many requests. Please try again later.",
    });
  });

  it("maps malformed, empty-shell, or non-JSON 200 chat replies to incomplete-answer guidance", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ language: "en" })));
    await expect(ask([{ role: "user", content: "Hello" }])).rejects.toMatchObject({
      name: "ApiError",
      kind: "incomplete",
      message: "We couldn't prepare a complete answer. Please try again.",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          language: "en",
          text: "   ",
          intro: [],
          outro: [],
          proposals: [],
          options: [],
          question: null,
          explain: null,
        }),
      ),
    );
    await expect(ask([{ role: "user", content: "Hello" }])).rejects.toMatchObject({
      name: "ApiError",
      kind: "incomplete",
      message: "We couldn't prepare a complete answer. Please try again.",
    });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>oops</html>", { status: 200 })));
    await expect(ask([{ role: "user", content: "Hello" }])).rejects.toMatchObject({
      name: "ApiError",
      kind: "incomplete",
      message: "We couldn't prepare a complete answer. Please try again.",
    });
  });

  it("maps HTTP 403, 500, and empty server error strings to clear guidance", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Forbidden", { status: 403 })));
    await expect(ask([{ role: "user", content: "Hello" }])).rejects.toMatchObject({
      name: "ApiError",
      kind: "auth",
      message: "Access denied. Sign in with the right account.",
    });

    // The server's own reason wins over the generic wording, as on main.
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: "Invalid request." }, { status: 403 })));
    await expect(ask([{ role: "user", content: "Hello" }])).rejects.toMatchObject({
      kind: "auth",
      message: "Invalid request.",
    });

    // API Gateway refusing the site's key is a service problem, not the resident's account.
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ message: "Forbidden" }, { status: 403 })));
    await expect(ask([{ role: "user", content: "Hello" }])).rejects.toMatchObject({
      kind: "server",
      message: SERVICE_REFUSED_MESSAGE,
    });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: "   " }, { status: 500 })));
    await expect(ask([{ role: "user", content: "Hello" }])).rejects.toMatchObject({
      name: "ApiError",
      kind: "server",
      message: "The service had a problem (HTTP 500). Try again in a moment.",
    });
  });

  it("passes AbortSignal to fetch and rethrows aborts during fetch or body read without wrapping them", async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn().mockImplementation((_url, init?: RequestInit) => {
      expect(init?.signal).toBe(controller.signal);
      return Promise.reject(new DOMException("Aborted", "AbortError"));
    });
    vi.stubGlobal("fetch", fetchMock);
    controller.abort();
    await expect(ask([{ role: "user", content: "Hello" }], controller.signal)).rejects.toSatisfy(
      (err: unknown) => !(err instanceof ApiError),
    );

    const bodyController = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => {
          bodyController.abort();
          return Promise.reject(new DOMException("Aborted", "AbortError"));
        },
      }),
    );
    await expect(ask([{ role: "user", content: "Hello" }], bodyController.signal)).rejects.toSatisfy(
      (err: unknown) => !(err instanceof ApiError),
    );
  });

  it("resolves valid replies normally", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(validReply)));
    await expect(ask([{ role: "user", content: "Hello" }])).resolves.toEqual(validReply);
  });
});
