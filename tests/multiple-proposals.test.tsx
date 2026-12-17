// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ResidentApp } from "../app/components/resident-app";
import { byId, cardFromPlan, type Card, type Reply } from "../app/lib/plan";

const network = vi.fn<typeof fetch>();

const ROAD_QUESTION_MS =
  "Untuk memastikan saya tunjukkan cadangan yang betul: adakah anda maksudkan (1) perubahan pada jalan atau simpang sedia ada, (2) laluan baru yang dicadangkan, atau (3) anda tidak pasti?";
const ROAD_OPTIONS_MS = [
  { label: "Jalan atau simpang sedia ada", send: "Maksud saya jalan atau simpang sedia ada.", choice: ["B1.3"] },
  { label: "Laluan baru yang dicadangkan", send: "Maksud saya laluan baru.", choice: ["B1.5"] },
  { label: "Tak pasti", send: "Tak pasti.", choice: ["B1.3", "B1.5"] },
];
const B13_DIFFERENCE_MS = "Ini tentang perubahan pada jalan dan simpang yang sudah wujud.";
const B15_DIFFERENCE_MS = "Ini tentang jalan dan laluan baru yang belum wujud.";

function stubViewport(narrow: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)" || (narrow && query === "(max-width: 1023px)"),
    addEventListener() {},
    removeEventListener() {},
  }));
}

function makeReply(overrides: Partial<Reply> = {}): Reply {
  return {
    outcome: "MATCH",
    language: "en",
    text: "",
    proposals: [],
    intro: [],
    outro: [],
    historical: "Historical example: consultation closed 27 Oct 2025.",
    question: null,
    options: [],
    explain: null,
    ...overrides,
  };
}

function makeCard(id: keyof typeof byId, overrides: Partial<Card> = {}): Card {
  return { ...cardFromPlan(byId[id]), ...overrides };
}

/** The service's reply to a vague Seksyen 51A road question in Bahasa Malaysia. */
function roadClarification(): Reply {
  return makeReply({
    outcome: "CLARIFY",
    language: "ms",
    text: ROAD_QUESTION_MS,
    historical: "Contoh sejarah: konsultasi ditutup 27 Okt 2025.",
    proposals: [
      makeCard("B1.3", { difference_label: "Bezanya", difference: B13_DIFFERENCE_MS }),
      makeCard("B1.5", { difference_label: "Bezanya", difference: B15_DIFFERENCE_MS }),
    ],
    question: ROAD_QUESTION_MS,
    options: ROAD_OPTIONS_MS,
  });
}

function answerWith(...replies: Reply[]) {
  let call = 0;
  network.mockImplementation(async (url) => {
    if (url === "/api/pulse") return Response.json({ matched: 0, outside: 0, figures: [] });
    const reply = replies[Math.min(call, replies.length - 1)];
    call += 1;
    return Response.json(reply);
  });
}

async function ask(question: string) {
  const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });
  fireEvent.input(box, { target: { value: question } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
}

function requests(path: string) {
  return network.mock.calls.filter(([url]) => url === path).length;
}

function mapCard(id: string) {
  const f = byId[id];
  return screen.findByRole("button", { name: new RegExp(`^Buka peta ${id.replace(".", "\\.")}, halaman PDF ${f.pdf_page}`) });
}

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
  stubViewport(false);
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("fetch", network);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  network.mockReset();
});

describe("Switching artifacts", () => {
  function selector() {
    return screen.getByRole<HTMLSelectElement>("combobox", { name: /^(In this conversation|Dalam perbualan ini)$/ });
  }
  function entries() {
    return [...selector().options].map((option) => option.textContent);
  }
  function panelTitle() {
    return document.querySelector("[data-source-panel] h2")!.textContent;
  }

  it("lists every map in the conversation by type and name, in first-reference order, and switches without losing views, edits or the open map", async () => {
    answerWith(roadClarification(), makeReply({ proposals: [makeCard("C1.1")] }));
    render(<ResidentApp />);
    await ask("Saya dengar jalan dekat Seksyen 51A akan berubah.");
    fireEvent.click(await mapCard("B1.3"));
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });

    expect(entries()).toEqual([
      `Peta · B1.3 · ${byId["B1.3"].summary_ms}`,
      `Peta · B1.5 · ${byId["B1.5"].summary_ms}`,
    ]);
    expect(selector().value).toContain("B1.3");

    // B1.3 is moved to Source details, then the resident compares B1.5 and comes back.
    fireEvent.click(screen.getByRole("button", { name: "Butiran sumber" }));
    fireEvent.input(box, { target: { value: "Unsent follow-up" } });
    const chatRequests = requests("/api/chat");
    fireEvent.change(selector(), { target: { value: selector().options[1].value } });
    expect(panelTitle()).toBe("Peta cadangan");
    expect(screen.getByRole("img", { name: /Rajah B1\.5/ })).toBeTruthy();
    expect(document.activeElement).toBe(selector());
    fireEvent.change(selector(), { target: { value: selector().options[0].value } });
    expect(panelTitle()).toBe("Butiran sumber");
    expect(document.activeElement).toBe(selector());
    expect(box.value).toBe("Unsent follow-up");
    expect(requests("/api/chat")).toBe(chatRequests);
    expect(requests("/api/feedback")).toBe(0);

    // A new reply in English adds its map to the end of the list and leaves B1.3 open.
    fireEvent.input(box, { target: { value: "Is there public wifi in Section 19?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByRole("button", { name: /^Open map C1\.1/ });
    expect(selector().value).toContain("B1.3");
    expect(panelTitle()).toBe("Butiran sumber");
    expect(entries()).toEqual([
      `Peta · B1.3 · ${byId["B1.3"].summary_ms}`,
      `Peta · B1.5 · ${byId["B1.5"].summary_ms}`,
      `Map · C1.1 · ${byId["C1.1"].summary_en}`,
    ]);

    // An earlier citation reopens its own map's artifact.
    fireEvent.click(screen.getAllByRole("button", { name: /^Sumber 2, peta B1\.5/ })[0]);
    expect(selector().value).toContain("B1.5");
    expect(panelTitle()).toBe("Butiran sumber");
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("switches maps inside the mobile dialog, keeping focus in the dialog and returning to the opening card on Escape", async () => {
    stubViewport(true);
    answerWith(roadClarification());
    render(<ResidentApp />);
    await ask("Saya dengar jalan dekat Seksyen 51A akan berubah.");
    const b13 = await mapCard("B1.3");
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });
    fireEvent.input(box, { target: { value: "Unsent follow-up" } });
    fireEvent.click(b13);

    const dialog = await screen.findByRole("dialog", { name: "Peta cadangan" });
    const select = within(dialog).getByRole<HTMLSelectElement>("combobox", { name: "Dalam perbualan ini" });
    fireEvent.change(select, { target: { value: select.options[1].value } });

    const switched = within(screen.getByRole("dialog", { name: "Peta cadangan" })).getByRole<HTMLSelectElement>(
      "combobox",
      { name: "Dalam perbualan ini" },
    );
    expect(switched.value).toContain("B1.5");
    expect(document.activeElement).toBe(switched);
    expect(within(screen.getByRole("dialog")).getByRole("img", { name: /Rajah B1\.5/ })).toBeTruthy();

    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(b13);
    expect(box.value).toBe("Unsent follow-up");
    for (const option of ROAD_OPTIONS_MS) {
      expect(screen.getByRole<HTMLButtonElement>("button", { name: option.label }).disabled).toBe(false);
    }
    expect(requests("/api/chat")).toBe(1);
  });

  it("keeps each map's artifact across a Bahasa Malaysia question and an English follow-up, and copies sources in citation order", async () => {
    const both = makeReply({
      outcome: "BOTH",
      intro: ["Here are both proposals so you can compare them."],
      proposals: [
        makeCard("B1.3", { difference_label: "How it differs", difference: "This is about changes to roads and junctions that already exist." }),
        makeCard("B1.5", { difference_label: "How it differs", difference: "This is about new roads and routes that do not exist yet." }),
      ],
    });
    answerWith(roadClarification(), both);
    let copied = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn(async (value: string) => void (copied = value)) },
    });
    render(<ResidentApp />);
    await ask("Saya dengar jalan dekat Seksyen 51A akan berubah.");
    fireEvent.click(await mapCard("B1.5"));
    await ask("Not sure, show me both of them");

    const english = await screen.findByRole("button", { name: /^Open map B1\.3/ });
    // The English reply's maps are the same two artifacts, still named as first referenced.
    expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Dalam perbualan ini" }).value).toContain("B1.5");
    expect([...screen.getByRole<HTMLSelectElement>("combobox", { name: "Dalam perbualan ini" }).options].map((o) => o.textContent)).toEqual([
      `Peta · B1.3 · ${byId["B1.3"].summary_ms}`,
      `Peta · B1.5 · ${byId["B1.5"].summary_ms}`,
    ]);
    fireEvent.click(english);
    expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "In this conversation" }).value).toContain("B1.3");
    expect(screen.getAllByRole("option")).toHaveLength(2);

    const copyButtons = screen.getAllByRole("button", { name: "Copy answer" });
    fireEvent.click(copyButtons.at(-1)!);
    await waitFor(() => expect(copied).not.toBe(""));
    const references = copied.split("\n").filter((line) => /^\[\d\]/.test(line));
    expect(references).toEqual([
      `[1] ${byId["B1.3"].caption_ms_exact} (B1.3, Printed page D-23, PDF page 68 of 164) — ${byId["B1.3"].page_link}`,
      `[2] ${byId["B1.5"].caption_ms_exact} (B1.5, Printed page D-27, PDF page 72 of 164) — ${byId["B1.5"].page_link}`,
    ]);
    expect(copied.indexOf("B1.3")).toBeLessThan(copied.indexOf("B1.5"));
  });
});

describe("Comparing candidate maps", () => {
  it("shows each candidate's summary, citation, difference and map card above the choices, and opening a map leaves the choices unanswered", async () => {
    answerWith(roadClarification());
    render(<ResidentApp />);
    await ask("Saya dengar jalan dekat Seksyen 51A akan berubah.");

    const b13 = await mapCard("B1.3");
    const b15 = await mapCard("B1.5");
    for (const [id, difference] of [["B1.3", B13_DIFFERENCE_MS], ["B1.5", B15_DIFFERENCE_MS]] as const) {
      const sheet = (id === "B1.3" ? b13 : b15).closest("article")!;
      expect(sheet.textContent).toContain(byId[id].summary_ms);
      expect(sheet.textContent).toContain(difference);
      expect(sheet.textContent).toContain("Peta calon");
      expect(within(sheet as HTMLElement).getAllByRole("button", { name: new RegExp(`^Sumber \\d+, peta ${id.replace(".", "\\.")}`) }).length).toBeGreaterThan(0);
    }
    // Both candidates come before the question, so the difference is visible before choosing.
    const question = screen.getByText(ROAD_QUESTION_MS);
    expect(b15.compareDocumentPosition(question) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(b15);
    expect(screen.getByRole("region", { name: "Peta cadangan" })).toBeTruthy();
    for (const option of ROAD_OPTIONS_MS) {
      expect(screen.getByRole<HTMLButtonElement>("button", { name: option.label }).disabled).toBe(false);
    }
    fireEvent.click(screen.getByRole("button", { name: "Tutup butiran sumber" }));
    expect(document.activeElement).toBe(b15);
    expect(requests("/api/chat")).toBe(1);
  });

  it("records a chosen answer once, as the resident's label, with the maps it stands for and the original question", async () => {
    answerWith(roadClarification(), makeReply({ language: "ms", proposals: [makeCard("B1.5")] }));
    render(<ResidentApp />);
    await ask("Saya dengar jalan dekat Seksyen 51A akan berubah.");
    await mapCard("B1.5");

    const choice = screen.getByRole<HTMLButtonElement>("button", { name: "Laluan baru yang dicadangkan" });
    fireEvent.click(choice);
    fireEvent.click(choice);

    const bubbles = [...document.querySelectorAll(".msg.user")].map((bubble) => bubble.textContent);
    expect(bubbles).toEqual(["Saya dengar jalan dekat Seksyen 51A akan berubah.", "Laluan baru yang dicadangkan"]);
    expect(requests("/api/chat")).toBe(2);
    const [, init] = network.mock.calls.filter(([url]) => url === "/api/chat")[1];
    const body = JSON.parse(String(init!.body));
    expect(body.choice).toEqual(["B1.5"]);
    expect(body.messages.map((m: { content: string }) => m.content)).toEqual([
      "Saya dengar jalan dekat Seksyen 51A akan berubah.",
      ROAD_QUESTION_MS,
      "Maksud saya laluan baru.",
    ]);

    await screen.findAllByRole("button", { name: /^Buka peta B1\.5/ });
    // The answered choices stay readable, with the chosen one marked, and can't be sent again.
    for (const option of ROAD_OPTIONS_MS) {
      const button = screen.getByRole<HTMLButtonElement>("button", { name: option.label });
      expect(button.disabled).toBe(true);
      expect(button.getAttribute("aria-pressed")).toBe(option.choice.join() === "B1.5" ? "true" : "false");
    }
    fireEvent.click(choice);
    expect(requests("/api/chat")).toBe(2);
  });

  it("sends both road maps when the resident is not sure", async () => {
    answerWith(roadClarification(), makeReply({ outcome: "BOTH", language: "ms", proposals: [makeCard("B1.3"), makeCard("B1.5")] }));
    render(<ResidentApp />);
    await ask("Saya dengar jalan dekat Seksyen 51A akan berubah.");
    await mapCard("B1.5");
    fireEvent.click(screen.getByRole("button", { name: "Tak pasti" }));

    const [, init] = network.mock.calls.filter(([url]) => url === "/api/chat")[1];
    expect(JSON.parse(String(init!.body)).choice).toEqual(["B1.3", "B1.5"]);
    await waitFor(() => expect(screen.getAllByRole("button", { name: /^Buka peta B1\.3/ })).toHaveLength(2));
  });

  it("makes the choices obsolete when the resident types their own answer instead", async () => {
    answerWith(roadClarification(), makeReply({ language: "ms", proposals: [makeCard("B1.5")] }));
    render(<ResidentApp />);
    await ask("Saya dengar jalan dekat Seksyen 51A akan berubah.");
    await mapCard("B1.5");
    await ask("yang baru");

    await screen.findAllByRole("button", { name: /^Buka peta B1\.5/ });
    const [, init] = network.mock.calls.filter(([url]) => url === "/api/chat")[1];
    expect(JSON.parse(String(init!.body))).not.toHaveProperty("choice");
    for (const option of ROAD_OPTIONS_MS) {
      const button = screen.getByRole<HTMLButtonElement>("button", { name: option.label });
      expect(button.disabled).toBe(true);
      expect(button.getAttribute("aria-pressed")).toBe("false");
    }
  });
});
