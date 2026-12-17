// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ResidentApp } from "../app/components/resident-app";
import { byId, cardFromPlan, type Reply } from "../app/lib/plan";
import { profileStore } from "../components/suaraplan/resident/profile";

const network = vi.fn<typeof fetch>();
const e13 = cardFromPlan(byId["E1.3"]);
const b15 = cardFromPlan(byId["B1.5"]);
const base: Reply = {
  outcome: "MATCH",
  proposals: [e13],
  language: "en",
  intro: [],
  outro: [],
  text: e13.caption,
  options: [],
  question: null,
  explain: null,
  historical: null,
};
const outside: Reply = {
  ...base,
  outcome: "OUT_OF_SCOPE",
  proposals: [],
  intro: ["That is not covered by this plan."],
  text: "That is not covered by this plan.",
};

const chatBodies = () =>
  network.mock.calls
    .filter(([url]) => url === "/chat")
    .map(([, init]) => JSON.parse(String(init?.body)).messages as { role: string; content: string }[]);

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)",
    addEventListener() {},
    removeEventListener() {},
  }));
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("fetch", network);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  network.mockReset();
  profileStore.signOut();
});

function reply(...replies: Reply[]) {
  let i = 0;
  network.mockImplementation(async (url) =>
    url === "/pulse"
      ? Response.json({ matched: 0, outside: 0, figures: [] })
      : Response.json(replies[Math.min(i++, replies.length - 1)]),
  );
}

async function type(text: string, answered: string | RegExp) {
  const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });
  fireEvent.input(box, { target: { value: text } });
  fireEvent.submit(box.closest("form")!);
  const log = screen.getByRole("log", { name: "Conversation" });
  await waitFor(() => expect(within(log).getAllByText(answered).length).toBeGreaterThan(0));
  await waitFor(() => expect(screen.getByRole("status", { name: "Conversation status" }).textContent).toBe("Reply ready."));
}

it("offers at most two next actions and shows the readable label while sending the contextual question", async () => {
  reply(base, { ...base, outcome: "EXPLAIN", text: e13.caption });
  render(<ResidentApp />);
  await type("What is planned for the playground?", /Ask next:/);
  const log = screen.getByRole("log", { name: "Conversation" });
  const actions = within(log).getAllByRole("button", { name: /Explain in simple English|Does it say when, or how much\?/ });
  expect(actions).toHaveLength(2);

  fireEvent.click(within(log).getByRole("button", { name: "Does it say when, or how much?" }));
  await waitFor(() => expect(chatBodies()).toHaveLength(2));
  expect(within(log).getByText("Does it say when, or how much?", { selector: ".msg.user" })).toBeTruthy();
  expect(chatBodies()[1].at(-1)?.content).toBe(
    "For map E1.3: does the plan say when it would happen, or how much it would cost?",
  );
});

it("keeps the map a typed follow-up is about after a long thread and says which map it is", async () => {
  reply(base, outside);
  render(<ResidentApp />);
  await type("What is planned for the playground?", /Ask next:/);
  for (let i = 0; i < 5; i++) await type(`Unrelated question ${i}`, "That is not covered by this plan.");
  expect(screen.getByText(/Asking about map E1\.3/)).toBeTruthy();

  await type("How much will it cost?", "That is not covered by this plan.");
  const last = chatBodies().at(-1)!;
  expect(last.length).toBeLessThanOrEqual(10);
  expect(last[0].role).toBe("user");
  expect(last.some((m) => m.role === "assistant" && m.content.includes("Rajah E1.3"))).toBe(true);
  expect(last.at(-1)?.content).toBe("How much will it cost?");
});

it("shows no map notice while the map is still inside the window, or before any map", async () => {
  reply(outside, base);
  render(<ResidentApp />);
  await type("Rubbish collection?", "That is not covered by this plan.");
  expect(screen.queryByText(/Asking about map/)).toBeNull();
  await type("Playground?", /Ask next:/);
  expect(screen.queryByText(/Asking about map/)).toBeNull();
});

it("does not carry an earlier answer's citations into a reply on a new topic", async () => {
  reply(base, { ...base, proposals: [b15], text: b15.caption });
  render(<ResidentApp />);
  await type("What is planned for the playground?", /Ask next:/);
  await type("Is there a new road in Seksyen 51A?", /Ask next:/);
  const log = screen.getByRole("log", { name: "Conversation" });
  const answers = log.querySelectorAll(".msg.bot");
  const second = answers[answers.length - 1] as HTMLElement;
  expect(within(second).queryByText(/E1\.3/)).toBeNull();
  expect(within(second).getAllByText(/B1\.5/).length).toBeGreaterThan(0);
});

it("answers a Malay follow-up with Malay actions and a Malay contextual question", async () => {
  reply({ ...base, language: "ms" });
  render(<ResidentApp />);
  await type("Apa yang dirancang untuk taman permainan?", /Tanya seterusnya/);
  const log = screen.getByRole("log", { name: "Conversation" });
  fireEvent.click(within(log).getByRole("button", { name: "Bila, dan berapa kosnya?" }));
  await waitFor(() => expect(chatBodies()).toHaveLength(2));
  expect(chatBodies()[1].at(-1)?.content).toBe(
    "Untuk peta E1.3: adakah pelan menyatakan bila ia akan berlaku, atau berapa kosnya?",
  );
});
