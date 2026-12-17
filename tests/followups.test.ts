import { expect, it } from "vitest";
import { chatWindow, mapInContext } from "../app/lib/api";
import { byId, cardFromPlan, type Message } from "../app/lib/plan";

const e13 = cardFromPlan(byId["E1.3"]);
const b15 = cardFromPlan(byId["B1.5"]);

function thread(filler: number, shown = e13.caption): Message[] {
  const out: Message[] = [
    { role: "user", content: "What is planned for the playground?" },
    { role: "assistant", content: shown },
  ];
  for (let i = 0; i < filler; i++) {
    out.push({ role: "user", content: `question ${i}` }, { role: "assistant", content: `reply ${i}` });
  }
  out.push({ role: "user", content: "How much will it cost?" });
  return out;
}

it("sends at most ten messages and keeps a short thread as it is", () => {
  const short = thread(1);
  expect(chatWindow(short)).toEqual(short.map(({ role, content }) => ({ role, content })));
  expect(chatWindow(thread(20)).length).toBeLessThanOrEqual(10);
});

it("keeps the map a follow-up is about when it falls outside the ten-message window", () => {
  const sent = chatWindow(thread(20));
  expect(sent.length).toBeLessThanOrEqual(10);
  expect(sent[0].role).toBe("user");
  expect(sent.some((m) => m.role === "assistant" && m.content.includes("Rajah E1.3"))).toBe(true);
  expect(sent.at(-1)).toEqual({ role: "user", content: "How much will it cost?" });
});

it("does not add an older map when the window already holds a map reference", () => {
  const messages = thread(20);
  messages.splice(-3, 0, { role: "assistant", content: b15.caption });
  const sent = chatWindow(messages);
  expect(sent.filter((m) => /Rajah/.test(m.content))).toHaveLength(1);
  expect(sent.some((m) => m.content.includes("Rajah B1.5"))).toBe(true);
});

it("reports the map in context and whether it is beyond the window", () => {
  expect(mapInContext(thread(1))).toEqual({ id: "E1.3", outsideWindow: false });
  expect(mapInContext(thread(20))).toEqual({ id: "E1.3", outsideWindow: true });
  expect(mapInContext([{ role: "user", content: "Hello" }])).toBeNull();
});

it("keeps the map in context across a later reply that names no map", () => {
  const messages = thread(2);
  messages.splice(-1, 0, { role: "assistant", content: "That is not covered by this plan.", asked: false });
  expect(mapInContext(messages)).toEqual({ id: "E1.3", outsideWindow: false });
});

it("never starts the window with a reply, which the service would discard along with its map", () => {
  const messages = thread(20);
  // Put the map reply exactly at the start of the last ten messages.
  const start = messages.length - 10;
  messages[start] = { role: "assistant", content: e13.caption };
  const sent = chatWindow(messages);
  expect(sent.length).toBeLessThanOrEqual(10);
  expect(sent[0].role).toBe("user");
  expect(sent.some((m) => m.content.includes("Rajah E1.3"))).toBe(true);
  expect(sent.at(-1)?.content).toBe("How much will it cost?");
});
