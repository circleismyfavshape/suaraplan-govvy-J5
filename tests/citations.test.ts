import { describe, expect, it } from "vitest";
import { adaptBrowse, adaptReply } from "../app/lib/citations";
import { byId, cardFromPlan, type Card, type Reply } from "../app/lib/plan";
import { PLAN_REVISION, planDocument } from "../components/suaraplan/plan-records";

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

describe("adaptReply citation resolution and numbering", () => {
  it("resolves E1.3 in English and Malay from the checked catalogue with identical source identity", () => {
    const enReply = makeReply({
      language: "en",
      proposals: [
        makeCard("E1.3", {
          reason: "You asked about the playground on Jalan 19/9.",
        }),
      ],
      outro: ["Check the map: is this what you meant? If not, tell me."],
    });
    const msReply = makeReply({
      language: "ms",
      proposals: [
        makeCard("E1.3", {
          summary: byId["E1.3"].summary_ms,
          reason: "Anda bertanya tentang lot permainan di Jalan 19/9.",
        }),
      ],
      outro: ["Semak peta ini: adakah ini yang anda maksudkan?"],
      historical: "Contoh sejarah: konsultasi ditutup 27 Okt 2025.",
    });

    const en = adaptReply(enReply, "msg-1");
    const ms = adaptReply(msReply, "msg-2");

    for (const adapted of [en, ms]) {
      expect(adapted.missingSources).toEqual([]);
      expect(adapted.citations).toHaveLength(1);
      const cite = adapted.citations[0];
      expect(cite.number).toBe(1);
      expect(cite.source.revision).toBe(PLAN_REVISION);
      expect(cite.source.mapId).toBe("E1.3");
      expect(cite.source.caption).toBe("Rajah E1.3| Cadangan penambahbaikan lot permainan Jalan 19/9");
      expect(cite.source.documentTitle).toBe(planDocument.title);
      expect(cite.source.printedPageLabel).toBe("D-66");
      expect(cite.source.pdfPage).toBe(114);
      expect(cite.source.pageCount).toBe(164);
      expect(cite.source.pageLink).toBe(byId["E1.3"].page_link);
      expect(cite.source.image).toBe("/images/E1-3_pdfpage114_150dpi.jpg");
      expect(cite.source.imagePreview).toBe("/images/E1-3_pdfpage114_preview.jpg");
    }

    expect(en.proposals[0].source.summary).toBe(byId["E1.3"].summary_en);
    expect(ms.proposals[0].source.summary).toBe(byId["E1.3"].summary_ms);
    expect(en.copyText).toContain("Proposed improvement of the playground on Jalan 19/9. [1]");
    expect(en.copyText).toContain("References:\n[1] Rajah E1.3| Cadangan penambahbaikan lot permainan Jalan 19/9");
    expect(en.copyText).toContain(byId["E1.3"].page_link);
    expect(ms.copyText).toContain("Cadangan penambahbaikan lot permainan di Jalan 19/9. [1]");
    expect(ms.copyText).toContain("Rujukan:\n[1] Rajah E1.3| Cadangan penambahbaikan lot permainan Jalan 19/9");
    expect(ms.copyText).toContain(byId["E1.3"].page_link);
  });

  it("restarts citation numbering at 1 per message, assigns in reading order, and reuses numbers for repeated sources", () => {
    const first = adaptReply(
      makeReply({
        outcome: "BOTH",
        intro: ["Here are both proposals so you can compare them."],
        proposals: [
          makeCard("B1.3", {
            items: [
              "PJ14 Jalan 51A/223 upgrade",
              "PJ15 Junction improvement",
              "Estimated cost RM 66,800,000; phases 2026–2030",
            ],
          }),
          makeCard("B1.5", {
            items: ["LB01 New link road"],
          }),
          makeCard("B1.3"),
        ],
        outro: ["Open both maps and tell me which one you meant."],
      }),
      "msg-a",
    );

    expect(first.citations.map((c) => [c.number, c.source.mapId])).toEqual([
      [1, "B1.3"],
      [2, "B1.5"],
    ]);
    expect(first.proposals.map((p) => p.citationNumber)).toEqual([1, 2, 1]);
    expect(first.proposals[0].items.map((item) => item.citationNumber)).toEqual([1, 1, 1]);
    expect(first.proposals[1].items.map((item) => item.citationNumber)).toEqual([2]);

    // References appear once per unique source in [1], [2] order
    const refSection = first.copyText.split("References:\n")[1];
    const refLines = refSection.trim().split("\n");
    expect(refLines).toHaveLength(2);
    expect(refLines[0]).toContain("[1]");
    expect(refLines[0]).toContain(byId["B1.3"].page_link);
    expect(refLines[1]).toContain("[2]");
    expect(refLines[1]).toContain(byId["B1.5"].page_link);

    // Second message restarts at [1]
    const second = adaptReply(
      makeReply({
        proposals: [makeCard("C1.1")],
      }),
      "msg-b",
    );
    expect(second.citations.map((c) => [c.number, c.source.mapId])).toEqual([[1, "C1.1"]]);
  });

  it("cites explain answer and points with the same number and reuses it if proposals repeat that map", () => {
    const adapted = adaptReply(
      makeReply({
        outcome: "EXPLAIN",
        explain: {
          label: "In plain words",
          answer: "The plan proposes improving the playground on Jalan 19/9.",
          points: ["Open space", "A children's play area", "A gazebo"],
          note: "Based only on the council's map.",
          source: makeCard("E1.3"),
        },
        proposals: [makeCard("E1.3"), makeCard("B1.5")],
      }),
      "msg-explain",
    );

    expect(adapted.explain).not.toBeNull();
    expect(adapted.explain!.citationNumber).toBe(1);
    expect(adapted.explain!.points.map((p) => p.citationNumber)).toEqual([1, 1, 1]);
    expect(adapted.proposals.map((p) => [p.source.mapId, p.citationNumber])).toEqual([
      ["E1.3", 1],
      ["B1.5", 2],
    ]);
    expect(adapted.citations.map((c) => [c.number, c.source.mapId])).toEqual([
      [1, "E1.3"],
      [2, "B1.5"],
    ]);
    expect(adapted.copyText).toContain("The plan proposes improving the playground on Jalan 19/9. [1]");
    expect(adapted.copyText).toContain("- Open space [1]");
    expect(adapted.copyText).toContain("- A gazebo [1]");
    expect(adapted.copyText).toContain(byId["E1.3"].page_link);
    expect(adapted.copyText).toContain(byId["B1.5"].page_link);
  });

  it("leaves ungrounded introductory text, reasons, questions, and prompts uncited and treats generated text as plain text", () => {
    const adapted = adaptReply(
      makeReply({
        outcome: "OUT_OF_SCOPE",
        intro: ["<script>alert(1)</script> That question is outside the scope of this plan. [99]"],
        question: "Which section is it in?",
        outro: ["Ask about Seksyen 19, 51 or 51A."],
      }),
      "msg-oos",
    );

    expect(adapted.citations).toEqual([]);
    expect(adapted.missingSources).toEqual([]);
    expect(adapted.intro[0].text).toBe(
      "<script>alert(1)</script> That question is outside the scope of this plan. [99]",
    );
    expect(adapted.copyText).not.toContain("References:");
    expect(adapted.copyText).not.toContain("Rujukan:");
  });

  it("omits missing or conflicting proposal blocks, records missing source, and retains valid material", () => {
    const unknownCard = { ...makeCard("E1.3"), id: "Z9.9" };
    const wrongPageCard = { ...makeCard("C1.1"), pdf_page: 999 };
    const wrongCaptionCard = { ...makeCard("H1.2"), caption: "Rajah H1.2| Tampered caption" };
    const wrongLinkCard = { ...makeCard("A1.1"), page_link: "https://evil.example/fake.pdf#page=47" };
    const wrongRevisionCard = { ...makeCard("B1.3"), plan_revision: "mbpj-rkk-2024-01" } as Card;
    const nonStringRevisionCard = { ...makeCard("E1.1"), plan_revision: 123 as unknown as string } as Card;
    const wrongAreaCard = { ...makeCard("C1.2"), area: "Seksyen 99" };

    const adapted = adaptReply(
      makeReply({
        outcome: "BOTH",
        intro: ["Here are the matching proposals."],
        proposals: [
          unknownCard,
          makeCard("E1.3"),
          wrongPageCard,
          wrongCaptionCard,
          wrongLinkCard,
          wrongRevisionCard,
          nonStringRevisionCard,
          wrongAreaCard,
          makeCard("B1.5"),
        ],
        outro: ["Check the maps."],
      }),
      "msg-mixed",
    );

    expect(adapted.proposals.map((p) => p.source.mapId)).toEqual(["E1.3", "B1.5"]);
    expect(adapted.citations.map((c) => [c.number, c.source.mapId])).toEqual([
      [1, "E1.3"],
      [2, "B1.5"],
    ]);
    expect(adapted.missingSources).toHaveLength(7);
    expect(adapted.missingSources.map((m) => m.reason)).toEqual([
      "missing",
      "conflict",
      "conflict",
      "conflict",
      "conflict",
      "conflict",
      "conflict",
    ]);
    expect(adapted.intro[0].text).toBe("Here are the matching proposals.");
    expect(adapted.outro[0].text).toBe("Check the maps.");
    expect(adapted.copyText).not.toContain("Z9.9");
    expect(adapted.copyText).not.toContain("Tampered caption");
    expect(adapted.copyText).not.toContain("evil.example");
    expect(adapted.copyText).toContain("Source details are unavailable for this part of the answer.");
    expect(adapted.copyText).toContain(byId["E1.3"].page_link);
    expect(adapted.copyText).toContain(byId["B1.5"].page_link);
  });

  it("omits an explain block when its source reference is invalid or conflicting", () => {
    const adapted = adaptReply(
      makeReply({
        outcome: "EXPLAIN",
        explain: {
          label: "In plain words",
          answer: "Fabricated explanation.",
          points: ["Fabricated point"],
          note: "Based only on the council's map.",
          source: { ...makeCard("E1.3"), printed_page_label: "D-999" },
        },
      }),
      "msg-bad-explain",
    );

    expect(adapted.explain).toBeNull();
    expect(adapted.citations).toEqual([]);
    expect(adapted.missingSources).toHaveLength(1);
    expect(adapted.missingSources[0].reason).toBe("conflict");
    expect(adapted.copyText).not.toContain("Fabricated explanation.");
    expect(adapted.copyText).toContain("Source details are unavailable for this part of the answer.");
  });

  it("verifies a fixed bilingual sample across diverse catalogue maps", () => {
    const sampleIds: Array<keyof typeof byId> = ["A1.1", "B1.3", "B1.5", "C1.1", "E1.3", "H1.2"];
    for (const language of ["en", "ms"] as const) {
      for (const id of sampleIds) {
        const record = byId[id];
        const adapted = adaptReply(
          makeReply({
            language,
            proposals: [
              makeCard(id, {
                summary: language === "ms" ? record.summary_ms : record.summary_en,
              }),
            ],
          }),
          `sample-${language}-${id}`,
        );
        expect(adapted.missingSources).toEqual([]);
        expect(adapted.citations).toHaveLength(1);
        const cite = adapted.citations[0];
        expect(cite.source.mapId).toBe(id);
        expect(cite.source.caption).toBe(record.caption_ms_exact);
        expect(cite.source.printedPageLabel).toBe(record.printed_page_label);
        expect(cite.source.pdfPage).toBe(record.pdf_page);
        expect(cite.source.pageLink).toBe(record.page_link);
        expect(adapted.copyText).toContain(record.page_link);
        expect(adapted.copyText).toContain(record.caption_ms_exact);
      }
    }
  });

  it("adapts browsed map cards through the same checked catalogue resolution", () => {
    const adapted = adaptBrowse(cardFromPlan(byId["E1.3"]), "browse-1");
    expect(adapted.proposal).not.toBeNull();
    expect(adapted.proposal!.citationNumber).toBe(1);
    expect(adapted.proposal!.source.caption).toBe(byId["E1.3"].caption_ms_exact);
    expect(adapted.proposal!.source.printedPageLabel).toBe("D-66");
    expect(adapted.proposal!.source.pdfPage).toBe(114);
  });
});
