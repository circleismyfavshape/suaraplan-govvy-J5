// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ResidentApp } from "../app/components/resident-app";
import { ask } from "../app/lib/api";
import { byId, cardFromPlan, concernBehind, type Message, type Reply } from "../app/lib/plan";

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
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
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
});

it("shows the checked pages and opens a local map without sending a question", () => {
  const { container } = render(<ResidentApp />);
  const wave = screen.getByRole("group");
  expect(wave.children).toHaveLength(164);
  expect(within(wave).getAllByRole("button")).toHaveLength(18);
  fireEvent.click(within(wave).getByLabelText(/^Page 114:/));
  expect(screen.getByRole("heading", { name: byId["E1.3"].summary_en })).toBeTruthy();
  expect(screen.getByRole("link", { name: /official PDF/ }).getAttribute("href")).toBe(
    byId["E1.3"].page_link,
  );
  fireEvent.click(screen.getByText(/give feedback on this map/));
  expect((screen.getByLabelText(/Your feedback, in your own words/) as HTMLTextAreaElement).value).toBe("");
  expect((screen.getByText("Send to the council") as HTMLButtonElement).disabled).toBe(true);
  expect(network.mock.calls.filter(([url]) => url === "/chat")).toHaveLength(0);
  fireEvent.click(screen.getByText(/Start over/));
  expect(container.querySelector(".sheet, #draft, .hit")).toBeNull();
});

it("lets a resident retry without duplicating their question, then edit a local draft", async () => {
  network.mockResolvedValueOnce(Response.json({ error: "Please retry" }, { status: 429 }));
  render(<ResidentApp />);
  const question = "Could we get a new route?";
  fireEvent.input(screen.getByLabelText("Your concern"), { target: { value: question } });
  fireEvent.click(screen.getByText("Send"));
  fireEvent.click(await screen.findByText("Try again"));
  fireEvent.click(await screen.findByText(/give feedback on this map/));
  expect(screen.getAllByText(question, { selector: ".msg.user" })).toHaveLength(1);
  const draft = screen.getByLabelText(/Your feedback, in your own words/);
  expect((draft as HTMLTextAreaElement).value).toBe(question);
  fireEvent.input(draft, { target: { value: "My revised question" } });
  expect((draft as HTMLTextAreaElement).value).toBe("My revised question");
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
  fireEvent.click(screen.getByText("Widening Jalan 51A/225"));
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
  fireEvent.click(screen.getByText("Widening Jalan 51A/225"));
  expect(await screen.findByText(/incomplete reply/)).toBeTruthy();
  expect(screen.getByText("Try again")).toBeTruthy();
});

it("sends feedback with the section only, then shows the reference", async () => {
  localStorage.setItem(
    "suaraplan.resident.v1",
    JSON.stringify({ firstName: "Aisyah", section: "Seksyen 51A", verifiedAt: 1, practiced: true }),
  );
  render(<ResidentApp />);
  fireEvent.click(screen.getByText("Widening Jalan 51A/225"));
  fireEvent.click(await screen.findByText(/give feedback on this map/));
  fireEvent.click(screen.getByLabelText("I have a concern"));
  fireEvent.input(screen.getByLabelText(/Your feedback, in your own words/), { target: { value: "Too much traffic" } });
  network.mockResolvedValueOnce(
    Response.json({ recorded: true, tag: "traffic", tag_label: "Traffic and congestion", reference: "SP-1A2B3C" }),
  );
  fireEvent.click(screen.getByText("Send to the council"));
  expect(await screen.findByText("SP-1A2B3C")).toBeTruthy();
  const [, init] = network.mock.calls.find(([url]) => url === "/feedback")!;
  expect(JSON.parse(String(init?.body))).toEqual({
    proposal_id: map.id,
    stance: "concern",
    language: "en",
    statement: "Too much traffic",
    section: "Seksyen 51A",
  });
  localStorage.clear();
});

it("ranks the council view by question count and opens a map without counting it again", async () => {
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
  render(<ResidentApp />);
  const council = screen.getByRole("region", { name: "Council view" });
  const buttons = await within(council).findAllByRole("button");
  expect(buttons[0].getAttribute("aria-label")).toMatch(/^5 questions.*p. 72/);
  expect(council.textContent).toContain("2 in BM, 4 in English");
  fireEvent.click(buttons[0]);
  expect(screen.getByText(map.caption)).toBeTruthy();
  expect(network).toHaveBeenCalledTimes(1);
});
