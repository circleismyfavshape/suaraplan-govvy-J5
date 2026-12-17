// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ResidentApp } from "../app/components/resident-app";
import { STOPS } from "../app/lib/stops";
import { byId, cardFromPlan, type Reply } from "../app/lib/plan";
import { ResidentContext, type Profile } from "../components/suaraplan/resident/profile";

const network = vi.fn<typeof fetch>();
const answerFor = (id: string): Reply => {
  const card = cardFromPlan(byId[id]);
  return {
    outcome: "MATCH",
    proposals: [card],
    language: "en",
    intro: [],
    outro: [],
    text: card.caption,
    options: [],
    question: null,
    explain: null,
    historical: null,
  };
};
let desktop = true;

beforeEach(() => {
  desktop = true;
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches:
      query === "(prefers-reduced-motion: reduce)" ||
      (query === "(min-width: 1024px)" && desktop) ||
      (query === "(max-width: 1023px)" && !desktop),
    addEventListener() {},
    removeEventListener() {},
  }));
  HTMLElement.prototype.scrollIntoView = vi.fn();
  network.mockImplementation(async (url) =>
    url === "/api/pulse"
      ? Response.json({ matched: 0, outside: 0, figures: [] })
      : Response.json(answerFor("E1.3")),
  );
  vi.stubGlobal("fetch", network);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  network.mockReset();
});

const resident: Profile = { role: "resident", firstName: "Aisyah", section: "Seksyen 19" };
function renderApp(profile: Profile = resident) {
  return render(
    <ResidentContext.Provider value={profile}>
      <ResidentApp />
    </ResidentContext.Provider>,
  );
}
const chatBodies = () =>
  network.mock.calls
    .filter(([url]) => url === "/api/chat")
    .map(([, init]) => JSON.parse(String(init?.body)).messages as { role: string; content: string }[]);
const writes = () => network.mock.calls.filter(([url]) => url !== "/api/pulse");
const composer = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });
const explore = () => fireEvent.click(screen.getByRole("button", { name: "Explore the plan" }));
const backToAsk = () => fireEvent.click(screen.getByRole("button", { name: "Ask SuaraPlan" }));
const mapCard = (id: string) =>
  within(screen.getByRole("region", { name: /^Proposal maps for/ })).getByRole("button", {
    name: new RegExp(`Rajah ${id.replace(".", "\\.")},`),
  });
const chip = () => screen.queryByRole("group", { name: "Selected proposal" });
async function sendQuestion(text: string) {
  const before = chatBodies().length;
  fireEvent.input(composer(), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => {
    expect(chatBodies()).toHaveLength(before + 1);
    expect(screen.queryByText(/Finding the relevant proposal|Preparing an explanation/)).toBeNull();
  });
}

it("opens Ask from a proposal map card with a removable context chip and no requests", () => {
  renderApp();
  explore();
  fireEvent.click(mapCard("E1.3"));
  expect(screen.getByRole("button", { name: "Ask SuaraPlan" }).getAttribute("aria-current")).toBe("page");
  const selected = chip();
  expect(selected).toBeTruthy();
  expect(within(selected!).getByText(byId["E1.3"].summary_en)).toBeTruthy();
  expect(within(selected!).getByText("Rajah E1.3")).toBeTruthy();
  expect(within(selected!).getByRole("button", { name: "Remove Rajah E1.3 from the next question" })).toBeTruthy();
  expect(writes()).toHaveLength(0);
});

it("sends the selected map as context with the next question, and not after the chip is removed", async () => {
  renderApp();
  explore();
  fireEvent.click(mapCard("E1.3"));
  await sendQuestion("When will it be built?");
  const first = chatBodies()[0];
  expect(first.at(-1)).toEqual({ role: "user", content: "When will it be built?" });
  expect(first.at(-2)?.content).toContain("Rajah E1.3");
  expect(first.at(-3)?.content).toBe(`Show me map E1.3 (page ${byId["E1.3"].pdf_page}).`);

  // The chip stays as context; the map is already the latest one discussed, so it is not repeated.
  await sendQuestion("And the cost?");
  expect(chatBodies()[1].filter((m) => m.content.startsWith("Show me map"))).toHaveLength(1);

  fireEvent.click(screen.getByRole("button", { name: "Remove Rajah E1.3 from the next question" }));
  expect(chip()).toBeNull();
  expect(document.activeElement).toBe(composer());
  network.mockImplementation(async (url) =>
    url === "/api/pulse" ? Response.json({ matched: 0, outside: 0, figures: [] }) : Response.json(answerFor("B1.5")),
  );
  await sendQuestion("What about new roads?");

  const third = chatBodies()[2];
  expect(third.at(-1)).toEqual({ role: "user", content: "What about new roads?" });
  expect(third.filter((m) => m.content.startsWith("Show me map"))).toHaveLength(1);
});

it("sends nothing about a map whose chip was removed before the first question", async () => {
  renderApp();
  explore();
  fireEvent.click(mapCard("E1.3"));
  fireEvent.click(screen.getByRole("button", { name: "Remove Rajah E1.3 from the next question" }));
  await sendQuestion("Is anything planned for parks?");
  expect(chatBodies()[0]).toEqual([{ role: "user", content: "Is anything planned for parks?" }]);
});

it("replaces the selection when the resident opens another proposal", async () => {
  renderApp();
  explore();
  fireEvent.click(mapCard("E1.3"));
  explore();
  fireEvent.click(within(screen.getByRole("group", { name: "Section" })).getByRole("button", { name: "Seksyen 51A" }));
  fireEvent.click(mapCard("B1.5"));
  expect(within(chip()!).getByText("Rajah B1.5")).toBeTruthy();
  expect(within(chip()!).queryByText("Rajah E1.3")).toBeNull();
  network.mockImplementation(async (url) =>
    url === "/api/pulse" ? Response.json({ matched: 0, outside: 0, figures: [] }) : Response.json(answerFor("B1.5")),
  );
  await sendQuestion("Is this a new road?");

  const contexts = chatBodies()[0].filter((m) => m.content.startsWith("Show me map"));
  expect(contexts.map((m) => m.content)).toEqual([`Show me map B1.5 (page ${byId["B1.5"].pdf_page}).`]);
});

it("lets the resident change the section in Explore without sending anything, and keeps it", () => {
  renderApp();
  explore();
  const maps = screen.getByRole("region", { name: "Proposal maps for Seksyen 19" });
  expect(within(maps).getByRole("button", { name: /Rajah E1\.3,/ })).toBeTruthy();
  const sections = screen.getByRole("group", { name: "Section" });
  expect(within(sections).getByRole("button", { name: "Seksyen 19" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(within(sections).getByRole("button", { name: "Seksyen 51A" }));
  const changed = screen.getByRole("region", { name: "Proposal maps for Seksyen 51A" });
  expect(within(changed).getByRole("button", { name: /Rajah B1\.3,/ })).toBeTruthy();
  expect(within(changed).queryByRole("button", { name: /Rajah E1\.3,/ })).toBeNull();
  backToAsk();
  explore();
  expect(screen.getByRole("region", { name: "Proposal maps for Seksyen 51A" })).toBeTruthy();
  fireEvent.click(within(screen.getByRole("group", { name: "Section" })).getByRole("button", { name: "All maps" }));
  expect(within(screen.getByRole("region", { name: "Proposal maps for the plan area" })).getAllByRole("button", { name: /Rajah / })).toHaveLength(18);
  expect(writes()).toHaveLength(0);
});

it("opens Ask from a tour stop with the stop's map selected and its question ready to edit", async () => {
  renderApp();
  explore();
  const tour = screen.getByRole("region", { name: "Plan tour" });
  fireEvent.click(within(tour).getByRole("button", { name: "Next" }));
  const stop = STOPS[1];
  fireEvent.click(within(tour).getByRole("button", { name: "Ask about this" }));
  expect(screen.getByRole("button", { name: "Ask SuaraPlan" }).getAttribute("aria-current")).toBe("page");
  expect(within(chip()!).getByText(`Rajah ${stop.figures[0]}`)).toBeTruthy();
  expect(composer().value).toBe(stop.ask);
  await waitFor(() => expect(document.activeElement).toBe(composer()));
  expect(writes()).toHaveLength(0);
});

it("keeps the transcript, composer text, draft edits and reading position across Explore and Ask", async () => {
  const { container } = renderApp();
  await sendQuestion("Is the playground on Jalan 19/9 changing?");
  fireEvent.click(await screen.findByText(/give feedback on this map/));
  fireEvent.input(screen.getByLabelText(/Your feedback, in your own words/), { target: { value: "Keep my edit" } });
  fireEvent.input(composer(), { target: { value: "Unsent follow-up" } });
  const scroller = container.querySelector(".conversation-scroll") as HTMLDivElement;
  let top = 240;
  Object.defineProperty(scroller, "scrollTop", { configurable: true, get: () => top, set: (v: number) => { top = v; } });
  Object.defineProperty(scroller, "scrollHeight", { configurable: true, value: 1800 });
  Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 500 });
  fireEvent.scroll(scroller);
  const calls = network.mock.calls.length;

  explore();
  top = 0; // Hidden scroll containers lose their offset in some browsers.
  backToAsk();

  await waitFor(() => expect(top).toBe(240));
  const log = screen.getByRole("log", { name: "Conversation" });
  expect(within(log).getByText("Is the playground on Jalan 19/9 changing?", { selector: ".msg.user" })).toBeTruthy();
  expect(composer().value).toBe("Unsent follow-up");
  expect((screen.getByLabelText(/Your feedback, in your own words/) as HTMLTextAreaElement).value).toBe("Keep my edit");
  expect(network.mock.calls.slice(calls).filter(([url]) => url !== "/api/pulse")).toHaveLength(0);
});

it("reaches Explore and back to Ask through the mobile navigation drawer", async () => {
  desktop = false;
  renderApp();
  fireEvent.input(composer(), { target: { value: "Typed on a phone" } });
  fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
  const drawer = await screen.findByRole("dialog", { name: "Resident menu" });
  fireEvent.click(within(drawer).getByRole("button", { name: "Explore the plan" }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Resident menu" })).toBeNull());
  fireEvent.click(mapCard("E1.3"));
  expect(chip()).toBeTruthy();
  expect(composer().value).toBe("Typed on a phone");
  expect(writes()).toHaveLength(0);
});

it("sends a re-selected map as context even when the conversation discussed it before another map", async () => {
  const replies = ["B1.3", "B1.5", "B1.3"];
  network.mockImplementation(async (url) =>
    url === "/api/pulse"
      ? Response.json({ matched: 0, outside: 0, figures: [] })
      : Response.json(answerFor(replies[chatBodies().length - 1] ?? "B1.3")),
  );
  renderApp();
  await sendQuestion("What changes on existing roads in Seksyen 51A?");
  await sendQuestion("And new routes?");
  explore();
  fireEvent.click(within(screen.getByRole("group", { name: "Section" })).getByRole("button", { name: "Seksyen 51A" }));
  fireEvent.click(mapCard("B1.3"));
  await sendQuestion("When will it be built?");
  const last = chatBodies()[2];
  expect(last.at(-1)).toEqual({ role: "user", content: "When will it be built?" });
  expect(last.at(-3)?.content).toBe(`Show me map B1.3 (page ${byId["B1.3"].pdf_page}).`);
});

it("starts no draft from an earlier topic after a follow-up button on an opened map", async () => {
  network.mockImplementation(async (url) =>
    url === "/api/pulse"
      ? Response.json({ matched: 0, outside: 0, figures: [] })
      : Response.json(answerFor(chatBodies().length === 1 ? "B1.5" : "E1.3")),
  );
  renderApp();
  await sendQuestion("Is a new road planned near my house?");
  explore();
  fireEvent.click(mapCard("E1.3"));
  const before = chatBodies().length;
  fireEvent.click(screen.getAllByRole("button", { name: "Explain in simple English" }).at(-1)!);
  await waitFor(() => {
    expect(chatBodies()).toHaveLength(before + 1);
    expect(screen.queryByText(/Finding the relevant proposal|Preparing an explanation/)).toBeNull();
  });
  expect(chatBodies()[1].some((m) => m.content.startsWith("Show me map E1.3"))).toBe(true);
  fireEvent.click(screen.getAllByText(/give feedback on this map/).at(-1)!);
  expect((screen.getByLabelText(/Your feedback, in your own words/) as HTMLTextAreaElement).value).toBe("");
});