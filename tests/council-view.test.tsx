// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CouncilApp } from "../components/suaraplan/council/council-app";
import { buildIssues, overviewText, totals } from "../components/suaraplan/council/model";
import { samplePulse, templateBriefing } from "../components/suaraplan/council/sample-data";

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn() }));
  const pulse = { ...samplePulse(), live: true };
  vi.stubGlobal("fetch", async () => Response.json({ ...templateBriefing(pulse, "en"), pulse }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  history.replaceState(null, "", "/council");
});

it("opens the matching written feedback from a topic and clears the filters", async () => {
  render(<CouncilApp />);
  fireEvent.click(await screen.findByRole("link", { name: /^Parking/ }));
  expect(await screen.findByText(/1 of 4 comments/)).toBeTruthy();
  expect(screen.getByText(/Parking near the playground/)).toBeTruthy();
  expect(screen.getByText(/Totals include feedback/)).toBeTruthy();

  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "unmatched" } });
  expect(screen.getByText("No comments match these filters.")).toBeTruthy();
  fireEvent.click(screen.getByRole("link", { name: "Clear filters" }));
  expect(await screen.findByText(/4 of 4 comments/)).toBeTruthy();
});

it("searches the checked map catalogue even for a map with no activity", async () => {
  history.replaceState(null, "", "/council#/maps");
  render(<CouncilApp />);
  fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "a1.1" } });
  expect(screen.getByText("1 of 18 maps")).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox", { name: "With activity" }));
  expect(screen.getByText("0 of 18 maps")).toBeTruthy();
});

it("does not present the tie-break order as a majority in a fallback briefing", () => {
  const pulse = samplePulse();
  const feedback = pulse.figures.find(f => f.id === "B1.3")!.feedback!;
  feedback.stance = { concern: 6, support: 6, question: 0 };
  const briefing = templateBriefing(pulse, "en");
  const [issue] = buildIssues(pulse, briefing, "en");
  expect(issue.headline).toMatch(/No single view/);
  expect(overviewText(totals(pulse), briefing, "en")).toMatch(/traffic and congestion in 9 of 32 responses/);
});


it("keeps the catalogue accessible before the first response", async () => {
  const pulse = { live: true, figures: [], matched: 0, outside: 0, feedback_total: 0 };
  vi.stubGlobal("fetch", async () => Response.json({ pulse }));
  render(<CouncilApp />);
  const link = await screen.findByRole("link", { name: "Browse all 18 maps" });
  expect(link.getAttribute("href")).toBe("#/maps");
  expect(screen.queryByText(/Sample data/)).toBeNull();
});


it("keeps the local example separate from real feedback and reset controls", async () => {
  vi.stubEnv("NODE_ENV", "development");
  history.replaceState(null, "", "/council?sample=1");
  const network = vi.fn();
  vi.stubGlobal("fetch", network);
  render(<CouncilApp />);
  expect(await screen.findByRole("link", { name: "Exit preview" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Reset demo" })).toBeNull();
  expect(network).not.toHaveBeenCalled();
});

it("keeps the sample ID review isolated and requires a manual name check", async () => {
  history.replaceState(null, "", "/council?sample=1#/reviews");
  sessionStorage.clear();
  const network = vi.fn();
  vi.stubGlobal("fetch", network);
  render(<CouncilApp />);
  fireEvent.click(await screen.findByText("Review MyKad"));
  const approve = screen.getByRole("button", { name: "Approve resident" }) as HTMLButtonElement;
  expect(approve.disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(approve);
  expect(await screen.findByText("Sample application approved")).toBeTruthy();
  expect(network).not.toHaveBeenCalled();
  sessionStorage.clear();
});
