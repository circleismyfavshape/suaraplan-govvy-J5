import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ISSUE_TAGS, samplePulse, templateBriefing } from "../components/suaraplan/council/sample-data";

describe("council view without the live briefing", () => {
  it("uses the same issue tags, in the same order, as the Lambda", () => {
    const source = readFileSync("backend/chat/app.py", "utf8");
    const block = source.slice(source.indexOf("ISSUE_TAGS = {"), source.indexOf("}", source.indexOf("ISSUE_TAGS = {")));
    const lambda = [...block.matchAll(/^\s+"(\w+)": \("([^"]+)", "([^"]+)"\)/gm)].map(m => [m[1], { en: m[2], ms: m[3] }]);
    expect(Object.entries(ISSUE_TAGS)).toEqual(lambda);
  });

  it("ranks by views, then concerns, and writes the template sentences", () => {
    const briefing = templateBriefing(samplePulse(), "en");
    expect(briefing.ai).toBe(false);
    expect(briefing.issues.map(i => i.id)).toEqual(["B1.3", "E1.3", "H1.2"]);
    expect(briefing.issues[0].headline).toBe("Most feedback on this map is a concern, mainly about traffic and congestion.");
    expect(briefing.overview).toBe("Residents are mostly raising concerns about roads and junctions.");
  });

  it("marks sample data as not live", () => {
    expect(samplePulse().live).toBe(false);
  });
});

describe("council issues", () => {
  it("lists every map with activity, busiest first, with its workflow and sentences", async () => {
    const { buildIssues } = await import("../components/suaraplan/council/model");
    const pulse = samplePulse();
    const briefing = templateBriefing(pulse, "en");
    const issues = buildIssues(pulse, briefing, { "E1.3": { status: "planned", team: "parks", history: [] } }, "en");
    expect(issues.length).toBe(pulse.figures.filter(f => f.asks || f.feedback?.total).length);
    expect(issues[0].id).toBe("B1.3");
    expect(issues.find(i => i.id === "E1.3")).toMatchObject({ status: "planned", team: "parks", section: "Seksyen 19" });
    // Maps outside the briefing's top three still get a plain sentence from their own counts.
    const quiet = issues.find(i => !briefing.issues.some(b => b.id === i.id))!;
    expect(quiet.headline.length).toBeGreaterThan(20);
    expect(quiet.ai).toBe(false);
    // A map with questions but no views says so, rather than inventing a stance.
    const asksOnly = issues.find(i => i.views === 0);
    if (asksOnly) expect(asksOnly.headline).toBe("Residents have asked about this map, but nobody has added a view yet.");
  });

  it("uses the briefing's sentences only in the briefing's language", async () => {
    const { buildIssues } = await import("../components/suaraplan/council/model");
    const pulse = samplePulse();
    const english = templateBriefing(pulse, "en");
    const malay = buildIssues(pulse, english, {}, "ms").find(i => i.id === "B1.3")!;
    expect(malay.headline).toMatch(/^Kebanyakan maklum balas/);
  });
});
