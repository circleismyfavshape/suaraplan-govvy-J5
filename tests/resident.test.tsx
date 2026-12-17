// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ResidentApp } from "../app/components/resident-app";
import { ask } from "../app/lib/api";
import { byId, cardFromPlan, concernBehind, type Message, type Reply } from "../app/lib/plan";
import { ResidentContext } from "../components/suaraplan/resident/profile";

const network = vi.fn<typeof fetch>();
const map = cardFromPlan(byId["B1.5"]);
const answer: Reply = {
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
beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)",
    addEventListener() {},
    removeEventListener() {},
  }));
  HTMLElement.prototype.scrollIntoView = vi.fn();
  network.mockImplementation(async (url) =>
    url === "/api/pulse"
      ? Response.json({ matched: 0, outside: 0, figures: [] })
      : Response.json(answer),
  );
  vi.stubGlobal("fetch", network);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  network.mockReset();
});

it("fills an editable starter for the resident's section without sending it", () => {
  render(
    <ResidentContext.Provider value={{ role: "resident", firstName: "Aisyah", section: "Seksyen 51" }}>
      <ResidentApp />
    </ResidentContext.Provider>,
  );
  const starter = "Where does the plan propose new roads in Seksyen 51?";
  fireEvent.click(screen.getByRole("button", { name: starter }));
  const composer = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });
  expect(composer.value).toBe(starter);
  expect(document.activeElement).toBe(composer);
  fireEvent.input(composer, { target: { value: starter + " Near Jalan 51/203?" } });
  expect(composer.value).toContain("Near Jalan 51/203?");
  expect(network.mock.calls.filter(([url]) => url === "/api/chat")).toHaveLength(0);
});

it("rejects blank questions by click and Enter and clears the warning on correction", () => {
  render(<ResidentApp />);
  const box = screen.getByLabelText<HTMLTextAreaElement>("Your concern");
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(screen.getByText("Send"));
  expect(screen.getByRole("alert").textContent).toContain("Enter a question");
  expect(box.getAttribute("aria-describedby")).toBe("question-error");
  expect(document.activeElement).toBe(box);
  fireEvent.input(box, { target: { value: "Roads?" } });
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.input(box, { target: { value: "  \n " } });
  fireEvent.keyDown(box, { key: "Enter" });
  expect(screen.getByRole("alert").textContent).toContain("Masukkan soalan");
  expect(network).not.toHaveBeenCalled();
});

it("keeps an oversized paste editable, blocks both submit paths and accepts 4,000 Unicode characters", async () => {
  render(<ResidentApp />);
  const box = screen.getByLabelText<HTMLTextAreaElement>("Your concern");
  const limit = "a".repeat(3999) + "🌳";
  expect(box.hasAttribute("maxlength")).toBe(false);
  fireEvent.input(box, { target: { value: limit + "?" }, inputType: "insertFromPaste" });
  expect(box.value).toBe(limit + "?");
  expect(screen.getByRole("alert").textContent).toContain("4,000");
  fireEvent.click(screen.getByText("Send"));
  fireEvent.keyDown(box, { key: "Enter" });
  expect(network).not.toHaveBeenCalled();
  fireEvent.input(box, { target: { value: limit } });
  expect(box.hasAttribute("aria-invalid")).toBe(false);
  await act(async () => { fireEvent.click(screen.getByText("Send")); });
  expect(network.mock.calls.filter(([url]) => url === "/api/chat")).toHaveLength(1);
  expect(box.value).toBe("");
  expect(screen.queryByText(/Enter a question before sending/)).toBeNull();
});

it("accepts a mixed-language question after composition and renders the Malay answer", async () => {
  let respond!: (response: Response) => void;
  network.mockReturnValueOnce(new Promise((resolve) => { respond = resolve; }));
  render(<ResidentApp />);
  const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });
  const enter = { key: "Enter", cancelable: true };
  const question = "Ada new road dari Seksyen 51A ke Federal Highway?";
  fireEvent.input(box, { target: { value: question } });
  fireEvent.compositionStart(box);
  fireEvent.keyDown(box, enter);
  fireEvent.compositionEnd(box);
  expect(fireEvent.keyDown(box, { ...enter, shiftKey: true })).toBe(true);
  expect(network).not.toHaveBeenCalled();
  fireEvent.keyDown(box, enter);
  const log = screen.getByRole("log", { name: "Conversation" });
  expect(within(log).getByText(question)).toBeTruthy();
  expect(within(log).getByText(/Finding the relevant proposal/)).toBeTruthy();
  expect(screen.getByRole("status", { name: "Conversation status" }).textContent).toMatch(/Finding the relevant proposal/);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Send" }).disabled).toBe(true);
  expect(JSON.parse(String(network.mock.calls[0][1]?.body))).toEqual({
    messages: [{ role: "user", content: question }],
  });
  fireEvent.input(box, { target: { value: "Bila jalan itu akan dibina?" } });
  respond(Response.json({
    ...answer,
    language: "ms",
    intro: ["Pelan ini mencadangkan laluan baharu di Seksyen 51A."],
  }));
  const reply = await within(log).findByText("Pelan ini mencadangkan laluan baharu di Seksyen 51A.");
  expect(reply.closest("[lang]")?.getAttribute("lang")).toBe("ms");
  expect(within(log).queryByText(/Finding the relevant proposal/)).toBeNull();
  expect(screen.getByRole("status", { name: "Conversation status" }).textContent).toBe("Reply ready.");
  expect(box.value).toBe("Bila jalan itu akan dibina?");
});

it("keeps Enter for newlines with a touch keyboard and sends via the button", () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(pointer: coarse)",
    addEventListener() {},
    removeEventListener() {},
  }));
  render(<ResidentApp />);
  const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });
  fireEvent.input(box, { target: { value: "First line" } });
  expect(fireEvent.keyDown(box, { key: "Enter", cancelable: true })).toBe(true);
  expect(network).not.toHaveBeenCalled();
  fireEvent.input(box, { target: { value: "First line\nSecond line" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(JSON.parse(String(network.mock.calls[0][1]?.body)).messages[0].content)
    .toBe("First line\nSecond line");
});

it("returns focus to text with an explanation when microphone access is denied", async () => {
  class DeniedSpeech {
    start() {
      this.onerror?.({ error: "not-allowed" });
    }
    onerror?: (event: { error: string }) => void;
    abort() {}
  }
  vi.stubGlobal("SpeechRecognition", DeniedSpeech);
  render(<ResidentApp />);
  fireEvent.click(screen.getByRole("button", { name: "Speak" }));
  expect(await screen.findByText(/Microphone access is blocked.*type instead/)).toBeTruthy();
  const box = screen.getByRole("textbox", { name: "Your concern" });
  expect(document.activeElement).toBe(box);
  expect(screen.getByRole("button", { name: "Speak" }).getAttribute("aria-pressed")).toBe("false");
});

it("shows the checked pages and opens a local map without sending a question", () => {
  const { container } = render(<ResidentApp />);
  expect(screen.getByRole("log", { name: "Conversation" })).toBeTruthy();
  expect(screen.getAllByRole("textbox", { name: "Your concern" })).toHaveLength(1);
  const askNav = screen.getByRole("button", { name: "Ask SuaraPlan" });
  expect(askNav.getAttribute("aria-current")).toBe("page");
  fireEvent.click(screen.getByRole("button", { name: "Explore the plan" }));
  const wave = screen.getByRole("group", { name: /^The draft plan, one bar per page/ });
  expect(wave.children).toHaveLength(164);
  expect(within(wave).getAllByRole("button")).toHaveLength(18);
  fireEvent.click(within(wave).getByLabelText(/^Page 114:/));
  expect(askNav.getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("heading", { name: byId["E1.3"].summary_en })).toBeTruthy();
  expect(screen.getByRole("link", { name: /official PDF/ }).getAttribute("href")).toBe(
    byId["E1.3"].page_link,
  );
  fireEvent.click(screen.getByText(/give feedback on this map/));
  expect((screen.getByLabelText(/Your feedback, in your own words/) as HTMLTextAreaElement).value).toBe("");
  expect((screen.getByText("Send to the council") as HTMLButtonElement).disabled).toBe(true);
  const draft = screen.getByLabelText<HTMLTextAreaElement>(/Your feedback, in your own words/);
  fireEvent.click(screen.getByLabelText(/I have a concern/));
  fireEvent.input(draft, { target: { value: "x".repeat(4100) } });
  expect(draft.value.length).toBe(4100);
  expect(screen.getByText(/Shorten your feedback/)).toBeTruthy();
  expect((screen.getByText("Send to the council") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.submit(draft.form!);
  expect(network.mock.calls.filter(([url]) => url === "/api/feedback")).toHaveLength(0);
  fireEvent.input(draft, { target: { value: "Keep the gate clear." } });
  expect(screen.queryByText(/Shorten your feedback/)).toBeNull();
  expect((screen.getByText("Send to the council") as HTMLButtonElement).disabled).toBe(false);
  expect(network.mock.calls.filter(([url]) => url === "/api/chat")).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "New question" }));
  fireEvent.click(screen.getByRole("button", { name: "Start new" }));
  expect(container.querySelector(".sheet, #draft, .hit")).toBeNull();
});

it("lets a resident retry without duplicating their question, then edit a local draft", async () => {
  network.mockResolvedValueOnce(Response.json({ error: "Please retry" }, { status: 429 }));
  render(<ResidentApp />);
  const question = "Could we get a new route?";
  const box = screen.getByLabelText<HTMLTextAreaElement>("Your concern");
  fireEvent.input(box, { target: { value: question } });
  fireEvent.click(screen.getByText("Send"));
  const log = screen.getByRole("log", { name: "Conversation" });
  expect(await within(log).findByText(/too many requests/i)).toBeTruthy();
  fireEvent.input(box, { target: { value: "Follow-up already typed" } });
  fireEvent.click(within(log).getByRole("button", { name: "Retry" }));
  fireEvent.click(await screen.findByText(/give feedback on this map/));
  expect(screen.getAllByText(question, { selector: ".msg.user" })).toHaveLength(1);
  expect(box.value).toBe("Follow-up already typed");
  const draft = screen.getByLabelText(/Your feedback, in your own words/);
  expect((draft as HTMLTextAreaElement).value).toBe(question);
  fireEvent.input(draft, { target: { value: "My revised question" } });
  expect((draft as HTMLTextAreaElement).value).toBe("My revised question");
  expect(
    network.mock.calls
      .filter(([url]) => url === "/api/chat")
      .map(([, init]) => JSON.parse(String(init?.body))),
  ).toEqual(Array(2).fill({ messages: [{ role: "user", content: question }] }));
});

it("keeps only the latest ten roles and texts on the wire in static mode", async () => {
  const messages: Message[] = Array.from({ length: 13 }, (_, i) => ({
    role: i % 2 ? "assistant" : "user",
    content: String(i),
    auto: true,
    followUp: true,
  }));
  await ask(messages);
  const [url, options] = network.mock.calls[0];
  expect(url).toBe("/api/chat");
  expect(new Headers(options?.headers).get("x-api-key")).toBeNull();
  expect(JSON.parse(String(options?.body)).messages).toEqual(
    messages.slice(3).map(({ role, content }) => ({ role, content })),
  );
});

it("keeps the original concern across clarification and explanation, stopping at manually opened maps", () => {
  const messages: Message[] = [
    { role: "user", content: "Jalan dekat 51A akan berubah?" },
    { role: "assistant", content: "Which map?", asked: true },
    { role: "user", content: "Maksud saya jalan baru." },
    { role: "assistant", content: map.caption },
    { role: "user", content: "Explain this please", followUp: true },
    { role: "user", content: "Show cost", auto: true },
  ];
  expect(concernBehind(messages)).toBe(messages[0].content);
  expect(
    concernBehind([...messages, { role: "user", content: "Show me map B1.3", opened: true }]),
  ).toBe("");
});

it("keeps an edited draft when the resident asks a follow-up", async () => {
  render(<ResidentApp />);
  fireEvent.click(screen.getByRole("button", { name: "What road upgrades are proposed for Seksyen 19?" }));
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  fireEvent.click(await screen.findByText(/give feedback on this map/));
  const field = screen.getByLabelText(/Your feedback, in your own words/) as HTMLTextAreaElement;
  fireEvent.input(field, { target: { value: "Keep this observation" } });
  fireEvent.click(screen.getByText("Explain in simple English"));
  await waitFor(() => expect(screen.getAllByText(map.caption)).toHaveLength(2));
  expect((screen.getByLabelText(/Your feedback, in your own words/) as HTMLTextAreaElement).value).toBe(
    "Keep this observation",
  );
});

it("offers a retry if the upstream reply is incomplete", async () => {
  network.mockResolvedValueOnce(Response.json({ language: "en" }));
  render(<ResidentApp />);
  fireEvent.click(screen.getByRole("button", { name: "What road upgrades are proposed for Seksyen 19?" }));
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  const log = screen.getByRole("log", { name: "Conversation" });
  expect(await within(log).findByText(/couldn't prepare a complete answer/i)).toBeTruthy();
  expect(within(log).getByRole("button", { name: "Retry" })).toBeTruthy();
});

it("deduplicates repeated sends and describes explanation follow-ups truthfully", async () => {
  let resolveFirst!: (response: Response) => void;
  let resolveExplain!: (response: Response) => void;
  let chatCall = 0;
  network.mockImplementation((url) => {
    if (url === "/api/pulse") return Promise.resolve(Response.json({ matched: 0, outside: 0, figures: [] }));
    chatCall += 1;
    if (chatCall === 1) return new Promise((resolve) => { resolveFirst = resolve; });
    return new Promise((resolve) => { resolveExplain = resolve; });
  });

  render(<ResidentApp />);
  const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });
  const form = box.closest("form")!;
  const question = "Is Jalan 51A/225 being widened?";
  fireEvent.input(box, { target: { value: question } });
  fireEvent.submit(form);
  fireEvent.submit(form);
  fireEvent.keyDown(box, { key: "Enter", cancelable: true });

  const log = screen.getByRole("log", { name: "Conversation" });
  expect(within(log).getAllByText(question, { selector: ".msg.user" })).toHaveLength(1);
  expect(network.mock.calls.filter(([url]) => url === "/api/chat")).toHaveLength(1);
  expect(within(log).getByText("Finding the relevant proposal…")).toBeTruthy();

  resolveFirst(Response.json(answer));
  const explainButton = await within(log).findByRole("button", { name: "Explain in simple English" });
  fireEvent.click(explainButton);
  fireEvent.click(explainButton);

  expect(network.mock.calls.filter(([url]) => url === "/api/chat")).toHaveLength(2);
  expect(within(log).getAllByText("Explain in simple English", { selector: ".msg.user" })).toHaveLength(1);
  expect(within(log).getByText("Preparing an explanation…")).toBeTruthy();
  expect(screen.getByRole("status", { name: "Conversation status" }).textContent).toBe(
    "Preparing an explanation…",
  );

  resolveExplain(Response.json(answer));
  await waitFor(() => expect(within(log).queryByText("Preparing an explanation…")).toBeNull());
});

it("announces delayed replies after 15 seconds while keeping earlier messages readable and composer editable", async () => {
  vi.useFakeTimers();
  try {
    let resolveSlow!: (response: Response) => void;
    let chatCall = 0;
    network.mockImplementation((url) => {
      if (url === "/api/pulse") return Promise.resolve(Response.json({ matched: 0, outside: 0, figures: [] }));
      chatCall += 1;
      if (chatCall === 1) return Promise.resolve(Response.json(answer));
      return new Promise((resolve) => { resolveSlow = resolve; });
    });

    render(<ResidentApp />);
    const log = screen.getByRole("log", { name: "Conversation" });
    const status = screen.getByRole("status", { name: "Conversation status" });
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });

    fireEvent.input(box, { target: { value: "First question" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(within(log).getByText(map.caption)).toBeTruthy();

    fireEvent.input(box, { target: { value: "Second slow question" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(status.textContent).toBe("Finding the relevant proposal…");
    expect(status.getAttribute("data-announcement-seq")).toBe("3");

    fireEvent.input(box, { target: { value: "Drafting third question while waiting" } });
    expect(box.value).toBe("Drafting third question while waiting");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Send" }).disabled).toBe(true);

    act(() => {
      vi.advanceTimersByTime(14_999);
    });
    expect(within(log).queryByText("This is taking longer than usual.")).toBeNull();
    expect(status.getAttribute("data-announcement-seq")).toBe("3");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(within(log).getByText("This is taking longer than usual.")).toBeTruthy();
    expect(status.textContent).toBe("This is taking longer than usual.");
    expect(status.getAttribute("data-announcement-seq")).toBe("4");
    expect(within(log).getByText("First question")).toBeTruthy();
    expect(box.value).toBe("Drafting third question while waiting");

    await act(async () => {
      resolveSlow(Response.json(answer));
      await Promise.resolve();
    });
    expect(within(log).queryByText("This is taking longer than usual.")).toBeNull();
    expect(status.textContent).toBe("Reply ready.");
    expect(status.getAttribute("data-announcement-seq")).toBe("5");
    expect(box.value).toBe("Drafting third question while waiting");
  } finally {
    vi.useRealTimers();
  }
});

it("shows connection guidance on network failure, retries once, and preserves typed text", async () => {
  let resolveRetry!: (response: Response) => void;
  let chatCall = 0;
  network.mockImplementation((url) => {
    if (url === "/api/pulse") return Promise.resolve(Response.json({ matched: 0, outside: 0, figures: [] }));
    chatCall += 1;
    if (chatCall === 1) return Promise.reject(new TypeError("Failed to fetch"));
    return new Promise((resolve) => { resolveRetry = resolve; });
  });

  render(<ResidentApp />);
  const log = screen.getByRole("log", { name: "Conversation" });
  const status = screen.getByRole("status", { name: "Conversation status" });
  const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });

  const question = "Will Jalan 19/9 playground change?";
  fireEvent.input(box, { target: { value: question } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));

  expect(
    await within(log).findByText(
      "Your message couldn't be answered. Check your connection and try again.",
    ),
  ).toBeTruthy();
  expect(status.textContent).toBe(
    "Your message couldn't be answered. Check your connection and try again.",
  );

  fireEvent.input(box, { target: { value: "My next typed question" } });
  const retryButton = within(log).getByRole("button", { name: "Retry" });
  fireEvent.click(retryButton);
  fireEvent.click(retryButton);

  expect(network.mock.calls.filter(([url]) => url === "/api/chat")).toHaveLength(2);
  expect(within(log).getAllByText(question, { selector: ".msg.user" })).toHaveLength(1);
  expect(box.value).toBe("My next typed question");

  resolveRetry(Response.json(answer));
  expect(await within(log).findByText(map.caption)).toBeTruthy();
  expect(within(log).queryByRole("button", { name: "Retry" })).toBeNull();
  expect(within(log).getAllByText(question, { selector: ".msg.user" })).toHaveLength(1);
  expect(box.value).toBe("My next typed question");
});

it("retains state on New question cancel and ignores stale successes and failures after Start new", async () => {
  let resolveStaleSuccess!: (response: Response) => void;
  let rejectStaleFailure!: (reason: unknown) => void;
  let resolveFresh!: (response: Response) => void;
  let firstSignal: AbortSignal | undefined;
  let chatCall = 0;

  network.mockImplementation((url, init) => {
    if (url === "/api/pulse") return Promise.resolve(Response.json({ matched: 0, outside: 0, figures: [] }));
    chatCall += 1;
    if (chatCall === 1) {
      firstSignal = init?.signal ?? undefined;
      return new Promise((resolve) => { resolveStaleSuccess = resolve; });
    }
    if (chatCall === 2) {
      return new Promise((_resolve, reject) => { rejectStaleFailure = reject; });
    }
    return new Promise((resolve) => { resolveFresh = resolve; });
  });

  render(<ResidentApp />);
  const log = screen.getByRole("log", { name: "Conversation" });
  const status = screen.getByRole("status", { name: "Conversation status" });
  const composer = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });

  // Open a local map, draft, and map viewer, then start a pending request and type a draft message.
  fireEvent.click(screen.getByRole("button", { name: "Explore the plan" }));
  fireEvent.click(screen.getByLabelText(/^Page 114:/));
  fireEvent.click(screen.getByText(/give feedback on this map/));
  fireEvent.input(screen.getByLabelText(/Your feedback, in your own words/), { target: { value: "Unsaved draft note" } });
  fireEvent.input(composer(), { target: { value: "First in-flight question" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  fireEvent.input(composer(), { target: { value: "Next message in composer" } });

  // Cancel must retain everything, including the pending request, draft, and composer text.
  fireEvent.click(screen.getByRole("button", { name: "New question" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "New question" })),
  );
  expect(within(log).getByText("First in-flight question")).toBeTruthy();
  expect(within(log).getByText("Finding the relevant proposal…")).toBeTruthy();
  expect((screen.getByLabelText(/Your feedback, in your own words/) as HTMLTextAreaElement).value).toBe("Unsaved draft note");
  expect(composer().value).toBe("Next message in composer");
  expect(firstSignal?.aborted).toBe(false);

  // Confirming Start new clears conversation, draft, composer, returns focus to composer, and aborts the active request.
  fireEvent.click(screen.getByRole("button", { name: "New question" }));
  fireEvent.click(screen.getByRole("button", { name: "Start new" }));
  expect(firstSignal?.aborted).toBe(true);
  await waitFor(() => expect(document.activeElement).toBe(composer()));
  expect(within(log).queryByText("First in-flight question")).toBeNull();
  expect(within(log).queryByText("Finding the relevant proposal…")).toBeNull();
  expect(screen.queryByLabelText(/Your feedback, in your own words/)).toBeNull();
  expect(composer().value).toBe("");
  expect(status.textContent).toBe("");

  // Start request #2, then reset again so we can test stale failure too.
  fireEvent.input(composer(), { target: { value: "Will be cancelled too" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  fireEvent.click(screen.getByRole("button", { name: "New question" }));
  fireEvent.click(screen.getByRole("button", { name: "Start new" }));

  // Start request #3 in the fresh conversation.
  fireEvent.input(composer(), { target: { value: "Fresh conversation question" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));

  // Late resolution from request #1 and late rejection from request #2 must both be ignored.
  await act(async () => {
    resolveStaleSuccess(Response.json({
      ...answer,
      intro: ["STALE REPLY FROM OLD CONVERSATION"],
    }));
    rejectStaleFailure(new TypeError("Late network failure"));
    await Promise.resolve();
  });

  expect(within(log).queryByText("STALE REPLY FROM OLD CONVERSATION")).toBeNull();
  expect(within(log).queryByRole("button", { name: "Retry" })).toBeNull();
  expect(within(log).getByText("Finding the relevant proposal…")).toBeTruthy();

  // Request #3 completes normally.
  resolveFresh(Response.json({
    ...answer,
    intro: ["Fresh answer arrived."],
  }));
  expect(await within(log).findByText("Fresh answer arrived.")).toBeTruthy();
  expect(within(log).queryByText("STALE REPLY FROM OLD CONVERSATION")).toBeNull();
});

it("preserves reading position when scrolled up and exposes a keyboard-accessible Latest message control", async () => {
  let resolveSecond!: (response: Response) => void;
  let chatCall = 0;
  network.mockImplementation((url) => {
    if (url === "/api/pulse") return Promise.resolve(Response.json({ matched: 0, outside: 0, figures: [] }));
    chatCall += 1;
    if (chatCall === 1) return Promise.resolve(Response.json({ ...answer, intro: ["First reply"] }));
    return new Promise((resolve) => { resolveSecond = resolve; });
  });

  const { container } = render(<ResidentApp />);
  const log = screen.getByRole("log", { name: "Conversation" });
  expect(log.getAttribute("aria-live")).toBe("off");
  const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });

  fireEvent.input(box, { target: { value: "Question 1" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await within(log).findByText("First reply")).toBeTruthy();

  const scroller = container.querySelector(".conversation-scroll") as HTMLDivElement;
  let currentTop = 1200;
  Object.defineProperty(scroller, "scrollHeight", { configurable: true, value: 1800 });
  Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 500 });
  Object.defineProperty(scroller, "scrollTop", {
    configurable: true,
    get: () => currentTop,
    set: (v: number) => { currentTop = v; },
  });

  // Start second request, then scroll up while reading an earlier message.
  fireEvent.input(box, { target: { value: "Question 2" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  currentTop = 120;
  fireEvent.scroll(scroller);

  const jump = await screen.findByRole("button", { name: /Latest message/ });
  expect(jump).toBeTruthy();

  // New reply arrives while reader is scrolled up: reading position stays at 120.
  resolveSecond(Response.json({ ...answer, intro: ["Second reply"] }));
  expect(await within(log).findByText("Second reply")).toBeTruthy();
  expect(currentTop).toBe(120);
  expect(screen.getByRole("button", { name: /Latest message/ })).toBeTruthy();

  // Activating Latest message moves focus to the thread and scrolls to the bottom immediately under reduced motion.
  fireEvent.click(jump);
  expect(document.activeElement).toBe(document.getElementById("thread"));
  await waitFor(() => expect(screen.queryByRole("button", { name: /Latest message/ })).toBeNull());
  await waitFor(() => expect(currentTop).toBeGreaterThanOrEqual(1290));
});

it("drops an abandoned failed user prompt from history when sending a new question instead of retrying", async () => {
  let chatCall = 0;
  network.mockImplementation((url) => {
    if (url === "/api/pulse") return Promise.resolve(Response.json({ matched: 0, outside: 0, figures: [] }));
    chatCall += 1;
    if (chatCall === 1) return Promise.reject(new TypeError("Failed to fetch"));
    return Promise.resolve(Response.json({ ...answer, intro: ["Answer to second question"] }));
  });

  render(<ResidentApp />);
  const log = screen.getByRole("log", { name: "Conversation" });
  const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });

  fireEvent.input(box, { target: { value: "Abandoned failed question" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await within(log).findByRole("button", { name: "Retry" })).toBeTruthy();

  fireEvent.input(box, { target: { value: "Brand new question" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await within(log).findByText("Answer to second question")).toBeTruthy();

  const chatBodies = network.mock.calls
    .filter(([url]) => url === "/api/chat")
    .map(([, init]) => JSON.parse(String(init?.body)));
  expect(chatBodies).toEqual([
    { messages: [{ role: "user", content: "Abandoned failed question" }] },
    { messages: [{ role: "user", content: "Brand new question" }] },
  ]);
});

it("keeps conversation text out of console logs and browser storage", async () => {
  const secretQuestion = "Private resident concern about Jalan 19/9 house";
  const secretReply = "Private answer payload";
  const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
  const debugSpy = vi.spyOn(console, "debug").mockImplementation(() => {});
  const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  let chatCall = 0;
  network.mockImplementation((url) => {
    if (url === "/api/pulse") return Promise.resolve(Response.json({ matched: 0, outside: 0, figures: [] }));
    chatCall += 1;
    if (chatCall === 1) return Promise.reject(new TypeError("Failed to fetch"));
    return Promise.resolve(Response.json({ ...answer, intro: [secretReply] }));
  });

  try {
    render(<ResidentApp />);
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });
    fireEvent.input(box, { target: { value: secretQuestion } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText(secretReply)).toBeTruthy();

    const logged = [logSpy, infoSpy, debugSpy, warnSpy, errorSpy]
      .flatMap((spy) => spy.mock.calls.flat())
      .map(String)
      .join(" ");
    expect(logged).not.toContain(secretQuestion);
    expect(logged).not.toContain(secretReply);

    const stored = [
      ...Object.keys(localStorage).map((k) => localStorage.getItem(k) ?? ""),
      ...Object.keys(sessionStorage).map((k) => sessionStorage.getItem(k) ?? ""),
    ].join(" ");
    expect(stored).not.toContain(secretQuestion);
    expect(stored).not.toContain(secretReply);
  } finally {
    logSpy.mockRestore();
    infoSpy.mockRestore();
    debugSpy.mockRestore();
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  }
});

it("ignores legacy browser profile data and lets the server supply the feedback section", async () => {
  localStorage.setItem(
    "suaraplan.resident.v1",
    JSON.stringify({ firstName: "Aisyah", section: "Seksyen 51A", verifiedAt: 1, practiced: true }),
  );
  render(<ResidentApp />);
  fireEvent.click(screen.getByRole("button", { name: "Explore the plan" }));
  fireEvent.click(screen.getByLabelText(/^Page 72:/));
  fireEvent.click(await screen.findByText(/give feedback on this map/));
  fireEvent.click(screen.getByLabelText("I have a concern"));
  fireEvent.input(screen.getByLabelText(/Your feedback, in your own words/), { target: { value: "Too much traffic" } });
  network.mockResolvedValueOnce(
    Response.json({ recorded: true, tag: "traffic", tag_label: "Traffic and congestion", reference: "SP-1A2B3C" }),
  );
  fireEvent.click(screen.getByText("Send to the council"));
  expect(await screen.findByText("SP-1A2B3C")).toBeTruthy();
  const [, init] = network.mock.calls.find(([url]) => url === "/api/feedback")!;
  expect(JSON.parse(String(init?.body))).toEqual({
    proposal_id: map.id,
    stance: "concern",
    language: "en",
    statement: "Too much traffic",
  });
  localStorage.clear();
});

it("shows map counts on the waveform without rendering the council panel", async () => {
  network.mockResolvedValueOnce(
    Response.json({
      matched: 6,
      outside: 1,
      figures: [
        { ...byId["E1.3"], asks: 1, en: 0, ms: 1 },
        { ...byId["B1.5"], asks: 5, en: 4, ms: 1 },
      ],
    }),
  );
  const { container } = render(<ResidentApp />);
  expect(container.querySelector("#council")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Explore the plan" }));
  const wave = screen.getByRole("group", { name: /^The draft plan, one bar per page/ });
  const mapBar = within(wave).getByRole("button", { name: /^Page 72:/ });
  fireEvent.mouseEnter(mapBar);
  expect(await screen.findByText(/5 asked/)).toBeTruthy();
  fireEvent.click(mapBar);
  expect(screen.getByText(map.caption)).toBeTruthy();
  expect(network).toHaveBeenCalledTimes(1);
});
