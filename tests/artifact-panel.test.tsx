// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ResidentApp } from "../app/components/resident-app";
import { byId, cardFromPlan, type Card, type Reply } from "../app/lib/plan";

const network = vi.fn<typeof fetch>();

const E13_PREVIEW = "/images/E1-3_pdfpage114_preview.jpg";
const E13_FULL = "/images/E1-3_pdfpage114_150dpi.jpg";
const E13_CARD = `Open map E1.3, PDF page 114: ${byId["E1.3"].summary_en}`;

function stubViewport(narrow: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)" || (narrow && query === "(max-width: 1023px)"),
    addEventListener() {},
    removeEventListener() {},
  }));
}

/** A viewport whose width can change during a test, notifying the app's media query listeners. */
function liveViewport(narrow: boolean) {
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query === "(prefers-reduced-motion: reduce)" || (narrow && query === "(max-width: 1023px)");
    },
    addEventListener(_type: string, listener: () => void) {
      if (query === "(max-width: 1023px)") listeners.add(listener);
    },
    removeEventListener(_type: string, listener: () => void) {
      listeners.delete(listener);
    },
  }));
  return (next: boolean) => {
    narrow = next;
    act(() => listeners.forEach((listener) => listener()));
  };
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

describe("Map artifact panel", () => {
  it("opens the Map view from a compact card that reserves thumbnail space and loads the full image on demand", async () => {
    answerWith(makeReply({ proposals: [makeCard("E1.3")] }));
    render(<ResidentApp />);
    await ask("Is anything proposed for the playground on Jalan 19/9?");

    const card = await screen.findByRole("button", { name: E13_CARD });
    expect(card.textContent).toContain(byId["E1.3"].summary_en);
    expect(card.textContent).toContain("E1.3");
    expect(card.textContent).toContain("PDF page 114");
    const thumbnail = card.querySelector("img")!;
    expect(thumbnail.getAttribute("src")).toBe(E13_PREVIEW);
    expect(Number(thumbnail.getAttribute("width"))).toBeGreaterThan(0);
    expect(Number(thumbnail.getAttribute("height"))).toBeGreaterThan(0);

    // The panel starts closed and the full-resolution map is not requested yet.
    expect(document.querySelector("[data-source-panel]")).toBeNull();
    expect(document.querySelector(`img[src="${E13_FULL}"]`)).toBeNull();

    // The shell appears in the same task as the click, on the Map view.
    fireEvent.click(card);
    const panel = screen.getByRole("region", { name: "Proposal map" });
    expect(within(panel).getByRole("button", { name: "Map" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(panel).getByRole("img", { name: /Rajah E1\.3/ }).getAttribute("src")).toBe(E13_FULL);
    expect(within(panel).getByRole("button", { name: "Prepare feedback draft" })).toBeTruthy();

    expect(requests("/api/chat")).toBe(1);
    expect(requests("/api/feedback")).toBe(0);
  });

  it("zooms the map in and out, fits it, links the full-size image, and pans by keyboard and pointer", async () => {
    answerWith(makeReply({ proposals: [makeCard("E1.3")] }));
    render(<ResidentApp />);
    await ask("Jalan 19/9 playground?");
    fireEvent.click(await screen.findByRole("button", { name: E13_CARD }));
    const panel = screen.getByRole("region", { name: "Proposal map" });

    const zoomIn = within(panel).getByRole("button", { name: "Zoom in" });
    const zoomOut = within(panel).getByRole("button", { name: "Zoom out" });
    const fit = within(panel).getByRole("button", { name: "Fit map to panel" });
    const level = within(panel).getByRole("status", { name: "Zoom level" });
    expect(level.textContent).toBe("Fit");
    expect((zoomOut as HTMLButtonElement).disabled).toBe(true);
    expect(within(panel).getByRole("link", { name: /Full size image/ }).getAttribute("href")).toBe(E13_FULL);

    fireEvent.click(zoomIn);
    fireEvent.click(zoomIn);
    expect(level.textContent).toBe("200%");
    fireEvent.click(zoomOut);
    expect(level.textContent).toBe("150%");
    fireEvent.click(fit);
    expect(level.textContent).toBe("Fit");

    // Keyboard: the map viewport takes focus, + and - zoom, 0 fits, arrows pan.
    const viewport = within(panel).getByRole("group", { name: "Map image" });
    expect(viewport.tabIndex).toBe(0);
    fireEvent.keyDown(viewport, { key: "+" });
    expect(level.textContent).toBe("150%");
    const left = viewport.scrollLeft;
    const top = viewport.scrollTop;
    fireEvent.keyDown(viewport, { key: "ArrowRight" });
    fireEvent.keyDown(viewport, { key: "ArrowDown" });
    expect(viewport.scrollLeft).toBeGreaterThan(left);
    expect(viewport.scrollTop).toBeGreaterThan(top);
    fireEvent.keyDown(viewport, { key: "ArrowLeft" });
    fireEvent.keyDown(viewport, { key: "ArrowUp" });
    expect(viewport.scrollLeft).toBe(left);
    expect(viewport.scrollTop).toBe(top);

    // Pointer: dragging moves the map with the pointer.
    fireEvent.pointerDown(viewport, { pointerId: 1, pointerType: "mouse", button: 0, clientX: 200, clientY: 200 });
    fireEvent.pointerMove(viewport, { pointerId: 1, pointerType: "mouse", clientX: 160, clientY: 170 });
    fireEvent.pointerUp(viewport, { pointerId: 1, pointerType: "mouse", clientX: 160, clientY: 170 });
    expect(viewport.scrollLeft).toBe(left + 40);
    expect(viewport.scrollTop).toBe(top + 30);
    fireEvent.pointerMove(viewport, { pointerId: 1, pointerType: "mouse", clientX: 0, clientY: 0 });
    expect(viewport.scrollLeft).toBe(left + 40);

    fireEvent.keyDown(viewport, { key: "-" });
    expect(level.textContent).toBe("Fit");
    fireEvent.keyDown(viewport, { key: "+" });
    fireEvent.keyDown(viewport, { key: "0" });
    expect(level.textContent).toBe("Fit");

    expect(requests("/api/chat")).toBe(1);
    expect(requests("/api/feedback")).toBe(0);
  });

  it("keeps the caption, retry, and PDF action when the map image fails, then recovers on retry", async () => {
    answerWith(makeReply({ proposals: [makeCard("E1.3")] }));
    render(<ResidentApp />);
    await ask("Jalan 19/9 playground?");
    fireEvent.click(await screen.findByRole("button", { name: E13_CARD }));
    const panel = screen.getByRole("region", { name: "Proposal map" });

    fireEvent.error(within(panel).getByRole("img", { name: /Rajah E1\.3/ }));
    expect(within(panel).getByText("The map image couldn't load.")).toBeTruthy();
    expect(within(panel).getByText(byId["E1.3"].caption_ms_exact)).toBeTruthy();
    expect(
      within(panel).getByRole("link", { name: /Open official PDF \(page 114\)/ }).getAttribute("href"),
    ).toBe(byId["E1.3"].page_link);
    expect((within(panel).getByRole("button", { name: "Zoom in" }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(panel).getByRole("button", { name: "Prepare feedback draft" })).toBeTruthy();

    fireEvent.click(within(panel).getByRole("button", { name: "Retry image" }));
    const retried = within(panel).getByRole("img", { name: /Rajah E1\.3/ });
    expect(retried.getAttribute("src")).toBe(`${E13_FULL}?retry=1`);
    expect(within(panel).queryByText("The map image couldn't load.")).toBeNull();
    expect((within(panel).getByRole("button", { name: "Zoom in" }) as HTMLButtonElement).disabled).toBe(false);

    expect(requests("/api/chat")).toBe(1);
    expect(requests("/api/feedback")).toBe(0);
  });

  it("opens Source details from a citation on the same artifact, keeps its zoom when reopened, and leaves it in view when a new answer arrives", async () => {
    answerWith(
      makeReply({ proposals: [makeCard("E1.3")] }),
      makeReply({ proposals: [makeCard("B1.3")] }),
    );
    render(<ResidentApp />);
    await ask("Jalan 19/9 playground?");

    const card = await screen.findByRole("button", { name: E13_CARD });
    fireEvent.click(card);
    let panel = screen.getByRole("region", { name: "Proposal map" });
    fireEvent.click(within(panel).getByRole("button", { name: "Zoom in" }));
    expect(within(panel).getByRole("status", { name: "Zoom level" }).textContent).toBe("150%");
    fireEvent.click(within(panel).getByRole("button", { name: "Close source details" }));
    expect(document.activeElement).toBe(card);

    // The citation opens the same artifact on Source details; its map view kept the zoom.
    fireEvent.click(screen.getByRole("button", { name: "Source 1, map E1.3, PDF page 114" }));
    panel = screen.getByRole("region", { name: "Source details" });
    expect(within(panel).getByRole("button", { name: "Source details" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(panel).getByRole("button", { name: "Map" }));
    expect(within(panel).getByRole("status", { name: "Zoom level" }).textContent).toBe("150%");

    // A new answer about another map leaves E1.3 open until the resident chooses otherwise.
    await ask("What about the Seksyen 51A roads?");
    await screen.findByRole("button", { name: `Open map B1.3, PDF page 68: ${byId["B1.3"].summary_en}` });
    panel = screen.getByRole("region", { name: "Proposal map" });
    expect(within(panel).getByRole("img", { name: /Rajah E1\.3/ })).toBeTruthy();

    // Opening the other card switches the artifact; going back to E1.3 still has its zoom.
    fireEvent.click(screen.getByRole("button", { name: `Open map B1.3, PDF page 68: ${byId["B1.3"].summary_en}` }));
    panel = screen.getByRole("region", { name: "Proposal map" });
    expect(within(panel).getByRole("img", { name: /Rajah B1\.3/ })).toBeTruthy();
    expect(within(panel).getByRole("status", { name: "Zoom level" }).textContent).toBe("Fit");
    fireEvent.click(card);
    panel = screen.getByRole("region", { name: "Proposal map" });
    expect(within(panel).getByRole("status", { name: "Zoom level" }).textContent).toBe("150%");

    expect(requests("/api/chat")).toBe(2);
    expect(requests("/api/feedback")).toBe(0);
  });

  it("starts a new conversation with fresh artifacts", async () => {
    answerWith(makeReply({ proposals: [makeCard("E1.3")] }));
    render(<ResidentApp />);
    await ask("Jalan 19/9 playground?");
    fireEvent.click(await screen.findByRole("button", { name: E13_CARD }));
    fireEvent.click(within(screen.getByRole("region", { name: "Proposal map" })).getByRole("button", { name: "Zoom in" }));

    fireEvent.click(screen.getByRole("button", { name: "New question" }));
    fireEvent.click(screen.getByRole("button", { name: "Start new" }));
    expect(document.querySelector("[data-source-panel]")).toBeNull();

    await ask("Jalan 19/9 playground?");
    fireEvent.click(await screen.findByRole("button", { name: E13_CARD }));
    const panel = screen.getByRole("region", { name: "Proposal map" });
    expect(within(panel).getByRole("status", { name: "Zoom level" }).textContent).toBe("Fit");
  });

  it("shows a titled full-screen dialog below 1024 px and restores focus, transcript position, and unsent text on Escape", async () => {
    stubViewport(true);
    answerWith(makeReply({ proposals: [makeCard("E1.3")] }));
    const { container } = render(<ResidentApp />);
    await ask("Jalan 19/9 playground?");
    const card = await screen.findByRole("button", { name: E13_CARD });

    const scroller = container.querySelector(".conversation-scroll") as HTMLDivElement;
    let currentTop = 300;
    Object.defineProperty(scroller, "scrollTop", {
      configurable: true,
      get: () => currentTop,
      set: (value: number) => {
        currentTop = value;
      },
    });
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your concern" });
    fireEvent.input(box, { target: { value: "Unsent follow-up" } });

    card.focus();
    fireEvent.click(card);
    const dialog = await screen.findByRole("dialog", { name: "Proposal map" });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(within(dialog).getByRole("button", { name: /Back to chat/ })).toBeTruthy();
    expect(within(dialog).getByRole("group", { name: "Map image" })).toBeTruthy();

    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(card);
    expect(currentTop).toBe(300);
    expect(box.value).toBe("Unsent follow-up");
    expect(requests("/api/chat")).toBe(1);
    expect(requests("/api/feedback")).toBe(0);
  });

  it("moves the open artifact between the side panel and the dialog when the window is resized, keeping its view and zoom", async () => {
    const resize = liveViewport(false);
    answerWith(makeReply({ proposals: [makeCard("E1.3")] }));
    render(<ResidentApp />);
    await ask("Jalan 19/9 playground?");
    fireEvent.click(await screen.findByRole("button", { name: E13_CARD }));
    fireEvent.click(within(screen.getByRole("region", { name: "Proposal map" })).getByRole("button", { name: "Zoom in" }));

    resize(true);
    const dialog = await screen.findByRole("dialog", { name: "Proposal map" });
    expect(screen.queryByRole("region", { name: "Proposal map" })).toBeNull();
    expect(within(dialog).getByRole("status", { name: "Zoom level" }).textContent).toBe("150%");

    resize(false);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const panel = screen.getByRole("region", { name: "Proposal map" });
    expect(within(panel).getByRole("status", { name: "Zoom level" }).textContent).toBe("150%");
    expect(document.querySelector(".resident-workspace")?.getAttribute("data-panel-open")).toBe("true");

    expect(requests("/api/chat")).toBe(1);
    expect(requests("/api/feedback")).toBe(0);
  });
});
