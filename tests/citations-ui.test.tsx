// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ResidentApp } from "../app/components/resident-app";
import { byId, cardFromPlan, type Card, type Reply } from "../app/lib/plan";
import { planDocument } from "../components/suaraplan/plan-records";

const network = vi.fn<typeof fetch>();

function stubViewport(narrow: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches:
      query === "(prefers-reduced-motion: reduce)" ||
      (narrow && query === "(max-width: 1023px)"),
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

describe("Inline citations, source previews, Source details, and copy answer", () => {
  it("opens E1.3 Source details in English and Malay with exact metadata, PDF fallback, Map tab, and zero extra requests", async () => {
    const enReply = makeReply({
      language: "en",
      intro: ["Here is the matching proposal for Jalan 19/9."],
      proposals: [
        makeCard("E1.3", {
          reason: "You asked about the playground on Jalan 19/9.",
        }),
      ],
      outro: ["Check the map: is this what you meant?"],
    });
    const msReply = makeReply({
      language: "ms",
      intro: ["Berikut ialah cadangan untuk Jalan 19/9."],
      proposals: [
        makeCard("E1.3", {
          summary: byId["E1.3"].summary_ms,
          reason: "Anda bertanya tentang lot permainan di Jalan 19/9.",
        }),
      ],
      outro: ["Semak peta ini."],
      historical: "Contoh sejarah: konsultasi ditutup 27 Okt 2025.",
    });

    let chatCall = 0;
    network.mockImplementation(async (url) => {
      if (url === "/api/pulse") return Response.json({ matched: 0, outside: 0, figures: [] });
      chatCall += 1;
      return Response.json(chatCall === 1 ? enReply : msReply);
    });

    render(<ResidentApp />);
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });

    // English E1.3 question
    fireEvent.input(box, { target: { value: "Is anything proposed for the playground on Jalan 19/9?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    const enMarker = await screen.findByRole("button", {
      name: "Source 1, map E1.3, PDF page 114",
    });
    expect(enMarker.textContent).toBe("[1]");

    // Intro and outro remain uncited plain text
    const introEl = screen.getByText("Here is the matching proposal for Jalan 19/9.");
    expect(within(introEl).queryByRole("button")).toBeNull();

    // Hover / keyboard focus previews map title, ID, PDF page, and map-level scope
    fireEvent.focus(enMarker);
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip.textContent).toContain("Map/page reference");
    expect(tooltip.textContent).toContain("E1.3");
    expect(tooltip.textContent).toContain("PDF page 114");
    expect(tooltip.textContent).toContain(byId["E1.3"].summary_en);

    // Activate marker -> opens Source details in one step
    fireEvent.click(enMarker);
    const panel = screen.getByRole("region", { name: "Source details" });
    expect(panel.textContent).toContain("Map-level evidence:");
    expect(panel.textContent).toContain(byId["E1.3"].caption_ms_exact);
    expect(panel.textContent).toContain(planDocument.title);
    expect(panel.textContent).toContain("D-66");
    expect(panel.textContent).toContain("PDF page 114 of 164");
    expect(panel.textContent).toContain("If the PDF opens at the beginning, go to PDF page 114.");
    const pdfLink = within(panel).getByRole("link", { name: /Open official PDF \(page 114\)/ });
    expect(pdfLink.getAttribute("href")).toBe(byId["E1.3"].page_link);

    // Switch to Map viewer tab via keyboard ArrowRight — focus stays on the segment button
    const detailsTab = within(panel).getByRole("button", { name: "Source details" });
    detailsTab.focus();
    fireEvent.keyDown(detailsTab, { key: "ArrowRight" });
    const mapTab = within(panel).getByRole("button", { name: "Map" });
    expect(document.activeElement).toBe(mapTab);
    const img = within(panel).getByRole("img", { name: new RegExp("Rajah E1\\.3") });
    expect(img.getAttribute("src")).toBe("/images/E1-3_pdfpage114_150dpi.jpg");
    fireEvent.error(img);
    expect(within(panel).getByText("The map image couldn't load.")).toBeTruthy();
    expect(within(panel).getByText(byId["E1.3"].caption_ms_exact)).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "Retry image" }));
    expect(within(panel).getByRole("img", { name: new RegExp("Rajah E1\\.3") })).toBeTruthy();

    // Closing desktop panel via Escape restores focus to the initiating marker without popping up its tooltip
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Source details" })).toBeNull();
    expect(document.activeElement).toBe(enMarker);
    expect(screen.queryByRole("tooltip")).toBeNull();

    // Ask equivalent question in Bahasa Malaysia
    fireEvent.input(box, { target: { value: "Taman permainan di Jalan 19/9 akan dibaiki ke?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    const msMarker = await screen.findByRole("button", {
      name: "Sumber 1, peta E1.3, halaman PDF 114",
    });
    expect(msMarker.textContent).toBe("[1]");

    // Touch activation opens Source details directly without requiring a hover step
    fireEvent.pointerEnter(msMarker, { pointerType: "touch" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.click(msMarker);
    const msPanel = screen.getByRole("region", { name: "Butiran sumber" });
    expect(msPanel.textContent).toContain(byId["E1.3"].caption_ms_exact);
    expect(msPanel.textContent).toContain(planDocument.title);
    expect(msPanel.textContent).toContain("D-66");
    expect(msPanel.textContent).toContain("Halaman PDF 114 daripada 164");
    expect(msPanel.textContent).toContain("pergi ke halaman PDF 114");
    expect(
      within(msPanel).getByRole("link", { name: /Buka PDF rasmi \(halaman 114\)/ }).getAttribute("href"),
    ).toBe(byId["E1.3"].page_link);

    // Closing via Close button also returns focus to the initiating marker
    fireEvent.click(within(msPanel).getByRole("button", { name: "Tutup butiran sumber" }));
    expect(document.activeElement).toBe(msMarker);

    // Zero additional /chat or /feedback calls from previewing, opening, switching tabs, or closing
    expect(network.mock.calls.filter(([url]) => url === "/api/chat")).toHaveLength(2);
    expect(network.mock.calls.filter(([url]) => url === "/api/feedback")).toHaveLength(0);
  });

  it("opens full-screen Source details dialog at phone width and returns focus on close", async () => {
    stubViewport(true);
    network.mockImplementation(async (url) =>
      url === "/api/pulse"
        ? Response.json({ matched: 0, outside: 0, figures: [] })
        : Response.json(makeReply({ proposals: [makeCard("E1.3")] })),
    );

    render(<ResidentApp />);
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });
    fireEvent.input(box, { target: { value: "Jalan 19/9 playground?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    const marker = await screen.findByRole("button", {
      name: "Source 1, map E1.3, PDF page 114",
    });
    marker.focus();
    fireEvent.click(marker);

    const dialog = await screen.findByRole("dialog", { name: "Source details" });
    expect(dialog.textContent).toContain(byId["E1.3"].caption_ms_exact);
    expect(dialog.textContent).toContain("D-66");
    expect(dialog.textContent).toContain("PDF page 114 of 164");

    fireEvent.click(within(dialog).getByRole("button", { name: /Back to chat/ }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Source details" })).toBeNull());
    expect(document.activeElement).toBe(marker);
    expect(screen.queryByRole("tooltip")).toBeNull();

    // Opening Prepare feedback draft from the mobile dialog focuses the draft textarea instead of the citation marker
    fireEvent.click(marker);
    const reopened = await screen.findByRole("dialog", { name: "Source details" });
    fireEvent.click(within(reopened).getByRole("button", { name: "Prepare feedback draft" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Source details" })).toBeNull());
    expect(document.activeElement).toBe(screen.getByLabelText(/Your feedback, in your own words/));
  });

  it("reuses citation numbers for repeated items, copies numbered official links, and exposes selectable text on clipboard failure", async () => {
    const bothReply = makeReply({
      outcome: "BOTH",
      intro: ["<img src=x onerror=alert(1)> Here are both proposals."],
      proposals: [
        makeCard("B1.3", {
          items: [
            "PJ14 Jalan 51A/223 junction upgrade",
            "Estimated cost RM 66,800,000; phases 2026–2030",
          ],
        }),
        makeCard("B1.5", {
          items: ["LB01 New link to Federal Highway"],
        }),
      ],
    });
    network.mockImplementation(async (url) =>
      url === "/api/pulse"
        ? Response.json({ matched: 0, outside: 0, figures: [] })
        : Response.json(bothReply),
    );

    let copied = "";
    const writeText = vi.fn(async (value: string) => {
      copied = value;
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    const { container } = render(<ResidentApp />);
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });
    fireEvent.input(box, { target: { value: "Show both Seksyen 51A road maps" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    // Summary + 2 items for B1.3 all share citation [1]
    const b13Markers = await screen.findAllByRole("button", {
      name: "Source 1, map B1.3, PDF page 68",
    });
    expect(b13Markers).toHaveLength(3);
    expect(b13Markers.every((m) => m.textContent === "[1]")).toBe(true);

    // Summary + 1 item for B1.5 share citation [2]
    const b15Markers = screen.getAllByRole("button", {
      name: "Source 2, map B1.5, PDF page 72",
    });
    expect(b15Markers).toHaveLength(2);
    expect(b15Markers.every((m) => m.textContent === "[2]")).toBe(true);

    // Generated HTML stays plain text (never injected as an <img>)
    expect(container.querySelector('img[src="x"]')).toBeNull();
    expect(screen.getByText("<img src=x onerror=alert(1)> Here are both proposals.")).toBeTruthy();

    // Copy answer appends numbered official links in matching order
    const copyButton = screen.getByRole("button", { name: "Copy answer" });
    fireEvent.click(copyButton);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(copied).toContain("[1]");
    expect(copied).toContain("[2]");
    const refs = copied.split("References:\n")[1];
    expect(refs.indexOf(byId["B1.3"].page_link)).toBeGreaterThan(-1);
    expect(refs.indexOf(byId["B1.5"].page_link)).toBeGreaterThan(refs.indexOf(byId["B1.3"].page_link));
    expect(screen.getByText("Answer copied")).toBeTruthy();

    // Clipboard failure exposes selectable text with matching links and makes zero extra network calls
    writeText.mockRejectedValueOnce(new Error("denied"));
    document.execCommand = vi.fn(() => false);
    fireEvent.click(copyButton);

    const selectable = await screen.findByRole<HTMLTextAreaElement>("textbox", {
      name: "Selectable answer text",
    });
    expect(selectable.readOnly).toBe(true);
    expect(selectable.value).toContain(byId["B1.3"].page_link);
    expect(selectable.value).toContain(byId["B1.5"].page_link);
    expect(
      screen.getByText("Couldn’t copy. Select the text to copy it manually."),
    ).toBeTruthy();
    expect(network.mock.calls.filter(([url]) => url === "/api/chat")).toHaveLength(1);
    expect(network.mock.calls.filter(([url]) => url === "/api/feedback")).toHaveLength(0);
  });

  it("omits missing or conflicting factual blocks, retains valid material, and retries without duplicating the question", async () => {
    let chatCall = 0;
    network.mockImplementation(async (url) => {
      if (url === "/api/pulse") return Response.json({ matched: 0, outside: 0, figures: [] });
      chatCall += 1;
      if (chatCall === 1) {
        return Response.json(
          makeReply({
            outcome: "BOTH",
            intro: ["Comparing available proposals."],
            proposals: [
              { ...makeCard("E1.3"), id: "Z9.9", caption: "Rajah Z9.9| Unknown map" },
              makeCard("E1.3"),
              { ...makeCard("B1.5"), pdf_page: 999 },
            ],
          }),
        );
      }
      if (chatCall === 2) {
        throw new TypeError("Failed to fetch");
      }
      return Response.json(
        makeReply({
          outcome: "MATCH",
          proposals: [makeCard("E1.3")],
        }),
      );
    });

    render(<ResidentApp />);
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });
    const question = "Tell me about Jalan 19/9 playground";
    fireEvent.input(box, { target: { value: question } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    // Valid E1.3 and intro are retained; invalid/conflicting blocks are omitted with explanation
    const log = screen.getByRole("log", { name: "Conversation" });
    expect(await within(log).findByText("Source details are unavailable for this part of the answer.")).toBeTruthy();
    expect(within(log).getByText("Comparing available proposals.")).toBeTruthy();
    expect(within(log).getByRole("heading", { name: byId["E1.3"].summary_en })).toBeTruthy();
    expect(within(log).queryByText(/Rajah Z9\.9/)).toBeNull();
    expect(within(log).queryByText(/999/)).toBeNull();
    expect(within(log).queryByText(byId["B1.5"].caption_ms_exact)).toBeNull();

    // Retry fails once with network error, then secondary Retry replaces the degraded answer cleanly
    fireEvent.click(within(log).getByRole("button", { name: "Try again" }));
    fireEvent.click(await within(log).findByRole("button", { name: "Retry" }));
    await waitFor(() =>
      expect(within(log).queryByText("Source details are unavailable for this part of the answer.")).toBeNull(),
    );
    expect(screen.getAllByText(question, { selector: ".msg.user" })).toHaveLength(1);
    expect(within(log).getAllByRole("button", { name: "Source 1, map E1.3, PDF page 114" })).toHaveLength(1);
    expect(network.mock.calls.filter(([url]) => url === "/api/chat")).toHaveLength(3);
  });

  it("labels AI explanations, reuses citation [1] across answer and points, and opens Source details", async () => {
    network.mockImplementation(async (url) =>
      url === "/api/pulse"
        ? Response.json({ matched: 0, outside: 0, figures: [] })
        : Response.json(
            makeReply({
              outcome: "EXPLAIN",
              explain: {
                label: "In plain words",
                answer: "The plan proposes improving the playground on Jalan 19/9.",
                points: ["Open space", "A children's play area", "A gazebo"],
                note: "Based only on the council's map.",
                source: makeCard("E1.3"),
              },
            }),
          ),
    );

    render(<ResidentApp />);
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });
    fireEvent.input(box, { target: { value: "Explain E1.3 simply" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("AI explanation based on this map")).toBeTruthy();
    const markers = screen.getAllByRole("button", { name: "Source 1, map E1.3, PDF page 114" });
    // 1 on answer + 3 on points
    expect(markers).toHaveLength(4);

    fireEvent.click(markers[1]);
    const panel = screen.getByRole("region", { name: "Source details" });
    expect(panel.textContent).toContain("AI explanation based on this map.");
    expect(panel.textContent).toContain("D-66");
    expect(panel.textContent).toContain("PDF page 114 of 164");
  });
});
