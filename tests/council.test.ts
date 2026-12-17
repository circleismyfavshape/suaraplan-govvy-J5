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

describe("council maps", () => {
  it("lists every map with activity, busiest first, with its sentences and the residents' own words", async () => {
    const { buildIssues } = await import("../components/suaraplan/council/model");
    const pulse = samplePulse();
    const briefing = templateBriefing(pulse, "en");
    const issues = buildIssues(pulse, briefing, "en");
    expect(issues.length).toBe(pulse.figures.filter(f => f.asks || f.feedback?.total).length);
    expect(issues[0].id).toBe("B1.3");
    expect(issues.find(i => i.id === "E1.3")).toMatchObject({ section: "Seksyen 19" });
    expect(issues.find(i => i.id === "E1.3")!.forms.map(f => f.stance)).toEqual(["concern", "support"]);
    // Maps outside the briefing's top three still get a plain sentence from their own counts.
    const quiet = issues.find(i => !briefing.issues.some(b => b.id === i.id))!;
    expect(quiet.headline.length).toBeGreaterThan(20);
    expect(quiet.ai).toBe(false);
    // A map with questions but no feedback says so, rather than inventing a stance.
    const asksOnly = issues.find(i => i.views === 0);
    if (asksOnly) expect(asksOnly.headline).toBe("Residents have asked about this map, but nobody has sent feedback on it yet.");
  });

  it("uses the briefing's sentences only in the briefing's language", async () => {
    const { buildIssues } = await import("../components/suaraplan/council/model");
    const pulse = samplePulse();
    const english = templateBriefing(pulse, "en");
    const malay = buildIssues(pulse, english, "ms").find(i => i.id === "B1.3")!;
    expect(malay.headline).toMatch(/^Kebanyakan maklum balas/);
  });

  it("writes plain text an officer can pass on, with the residents' words and the plan's page", async () => {
    const { briefingText, buildIssues } = await import("../components/suaraplan/council/model");
    const pulse = samplePulse();
    const issue = buildIssues(pulse, templateBriefing(pulse, "en"), "en").find(i => i.id === "E1.3")!;
    const text = briefingText(issue, "en");
    expect(text).toMatch(/^Rajah E1\.3: /);
    expect(text).toContain(`page ${issue.page} of the draft plan`);
    expect(text).toContain('- Concern, Seksyen 19: "Parking near the playground is already full in the evenings."');
    expect(text).not.toMatch(/MyKad|phone|SP-SAMPLE/);
  });
});
