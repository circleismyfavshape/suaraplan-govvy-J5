// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ResidentApp } from "../app/components/resident-app";
import { ask } from "../app/lib/api";
import { byId, cardFromPlan, concernBehind, type Message, type Reply } from "../app/lib/plan";
import { profileStore } from "../components/suaraplan/resident/profile";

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
    url === "/pulse"
      ? Response.json({ matched: 0, outside: 0, figures: [] })
      : Response.json(answer),
  );
  vi.stubGlobal("fetch", network);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  network.mockReset();
  delete window.APP_CONFIG;
  profileStore.signOut();
});

it("fills an editable starter for the resident's section without sending it", () => {
  profileStore.save({ firstName: "Aisyah", section: "Seksyen 51", verifiedAt: 1 });
  render(<ResidentApp />);
  const starter = "Where does the plan propose new roads in Seksyen 51?";
  fireEvent.click(screen.getByRole("button", { name: starter }));
  const composer = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });
  expect(composer.value).toBe(starter);
  expect(document.activeElement).toBe(composer);
  fireEvent.input(composer, { target: { value: starter + " Near Jalan 51/203?" } });
  expect(composer.value).toContain("Near Jalan 51/203?");
  expect(network.mock.calls.filter(([url]) => url === "/chat")).toHaveLength(0);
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
  expect(screen.getByText(question)).toBeTruthy();
  expect(screen.getByText(/Finding the relevant proposal/)).toBeTruthy();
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
  const reply = await screen.findByText("Pelan ini mencadangkan laluan baharu di Seksyen 51A.");
  expect(reply.closest("[lang]")?.getAttribute("lang")).toBe("ms");
  expect(screen.queryByText(/Finding the relevant proposal/)).toBeNull();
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
  fireEvent.click(screen.getByText(/prepare a feedback draft/));
  expect((screen.getByLabelText(/Your observation/) as HTMLTextAreaElement).value).toBe("");
  expect((screen.getByText("Copy draft") as HTMLButtonElement).disabled).toBe(true);
  expect(network.mock.calls.filter(([url]) => url === "/chat")).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "New question" }));
  fireEvent.click(screen.getByRole("button", { name: "Start new" }));
  expect(container.querySelector(".sheet, #draft, .hit")).toBeNull();
});

it("lets a resident retry without duplicating their question, then edit a local draft", async () => {
  network.mockResolvedValueOnce(Response.json({ error: "Please retry" }, { status: 429 }));
  render(<ResidentApp />);
  const question = "Could we get a new route?";
  fireEvent.input(screen.getByLabelText("Your concern"), { target: { value: question } });
  fireEvent.click(screen.getByText("Send"));
  fireEvent.click(await screen.findByText("Try again"));
  fireEvent.click(await screen.findByText(/prepare a feedback draft/));
  expect(screen.getAllByText(question, { selector: ".msg.user" })).toHaveLength(1);
  const draft = screen.getByLabelText(/Your observation/);
  expect((draft as HTMLTextAreaElement).value).toBe(question);
  fireEvent.input(draft, { target: { value: "My revised question" } });
  expect(screen.getByText(/My revised question/, { selector: "pre" }).textContent).toContain(
    map.caption,
  );
  expect(
    network.mock.calls
      .filter(([url]) => url === "/chat")
      .map(([, init]) => JSON.parse(String(init?.body))),
  ).toEqual(Array(2).fill({ messages: [{ role: "user", content: question }] }));
});

it("keeps only the latest ten roles and texts on the wire in static mode", async () => {
  window.APP_CONFIG = { apiUrl: "https://example.test/prod/", apiKey: "usage-plan" };
  const messages: Message[] = Array.from({ length: 13 }, (_, i) => ({
    role: i % 2 ? "assistant" : "user",
    content: String(i),
    auto: true,
    followUp: true,
  }));
  await ask(messages);
  const [url, options] = network.mock.calls[0];
  expect(url).toBe("https://example.test/prod/chat");
  expect(new Headers(options?.headers).get("x-api-key")).toBe("usage-plan");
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
  fireEvent.click(await screen.findByText(/prepare a feedback draft/));
  const field = screen.getByLabelText(/Your observation/) as HTMLTextAreaElement;
  fireEvent.input(field, { target: { value: "Keep this observation" } });
  fireEvent.click(screen.getByText("Explain in simple English"));
  await waitFor(() => expect(screen.getAllByText(map.caption)).toHaveLength(2));
  expect((screen.getByLabelText(/Your observation/) as HTMLTextAreaElement).value).toBe(
    "Keep this observation",
  );
});

it("offers a retry if the upstream reply is incomplete", async () => {
  network.mockResolvedValueOnce(Response.json({ language: "en" }));
  render(<ResidentApp />);
  fireEvent.click(screen.getByRole("button", { name: "What road upgrades are proposed for Seksyen 19?" }));
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText(/incomplete reply/)).toBeTruthy();
  expect(screen.getByText("Try again")).toBeTruthy();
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
