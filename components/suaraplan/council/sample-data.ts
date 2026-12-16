import type { Briefing, BriefingIssue, Language, Pulse, Stance } from "@/app/lib/plan";
import { figures, themes } from "../plan-records";

/** Issue tags, mirroring ISSUE_TAGS in backend/chat/app.py. The live /pulse sends its own copy. */
export const ISSUE_TAGS: Record<string, { en: string; ms: string }> = {
  traffic: { en: "Traffic and congestion", ms: "Trafik dan kesesakan" },
  parking: { en: "Parking", ms: "Tempat letak kereta" },
  safety: { en: "Road and pedestrian safety", ms: "Keselamatan jalan dan pejalan kaki" },
  transit: { en: "Public transport and walking", ms: "Pengangkutan awam dan berjalan kaki" },
  green: { en: "Parks and green space", ms: "Taman dan kawasan hijau" },
  flooding: { en: "Flooding and drainage", ms: "Banjir dan saliran" },
  construction: { en: "Noise and construction work", ms: "Bunyi dan kerja pembinaan" },
  density: { en: "Housing and density", ms: "Perumahan dan kepadatan" },
  facilities: { en: "Community facilities", ms: "Kemudahan awam" },
  business: { en: "Jobs and local business", ms: "Pekerjaan dan perniagaan tempatan" },
  cost: { en: "Cost and timing", ms: "Kos dan jadual" },
  other: { en: "Something else", ms: "Perkara lain" },
};

export const STANCES: Stance[] = ["concern", "question", "support"];

/** Made-up views for when the live counts can't be loaded. The page labels them as sample data. */
const SAMPLE_VIEWS: Array<[string, Stance, Language, string, number]> = [
  ["B1.3", "concern", "ms", "traffic", 7], ["B1.3", "concern", "en", "safety", 3], ["B1.3", "support", "en", "traffic", 2],
  ["E1.3", "concern", "en", "parking", 4], ["E1.3", "support", "ms", "green", 3], ["E1.3", "question", "en", "cost", 2],
  ["H1.2", "question", "ms", "transit", 4], ["H1.2", "concern", "en", "construction", 2],
  ["C1.1", "support", "en", "other", 3], ["A1.3", "question", "ms", "density", 2],
];
const SAMPLE_ASKS: Record<string, number> = { "B1.3": 21, "E1.3": 14, "H1.2": 11, "C1.1": 6, "A1.3": 5, "B1.5": 9, "E1.1": 3 };

const SAMPLE_HOURS_AGO: Record<string, number> = { "B1.3": 2, "E1.3": 5, "H1.2": 26, "C1.1": 50, "A1.3": 74, "B1.5": 30, "E1.1": 120 };

export function samplePulse(): Pulse {
  const rows = figures.map(f => {
    const feedback = { total: 0, stance: { support: 0, concern: 0, question: 0 }, tags: {} as Record<string, number>, en: 0, ms: 0 };
    for (const [id, stance, language, tag, n] of SAMPLE_VIEWS) {
      if (id !== f.id) continue;
      feedback.total += n;
      feedback.stance[stance] += n;
      feedback[language] += n;
      feedback.tags[tag] = (feedback.tags[tag] ?? 0) + n;
    }
    const asks = SAMPLE_ASKS[f.id] ?? 0;
    const hoursAgo = SAMPLE_HOURS_AGO[f.id];
    const updated = hoursAgo === undefined ? 0 : Math.floor(Date.now() / 1000) - hoursAgo * 3600;
    return { id: f.id, theme: f.theme, area: f.area, pdf_page: f.pdf_page, asks, en: Math.ceil(asks / 2), ms: Math.floor(asks / 2), updated,
      feedback: { ...feedback, updated: feedback.total ? updated : 0 } };
  });
  return {
    matched: rows.reduce((sum, r) => sum + r.asks, 0),
    outside: 4,
    live: false,
    feedback_total: rows.reduce((sum, r) => sum + r.feedback.total, 0),
    issue_tags: ISSUE_TAGS,
    figures: rows,
  };
}

const WORDS = {
  en: {
    overview: (stance: string, theme: string) => `Residents are mostly raising ${stance} about ${theme}.`,
    headline: {
      concern: (tag: string) => `Most feedback on this map is a concern, mainly about ${tag}.`,
      question: (tag: string) => `Residents mostly have questions about this map, mainly about ${tag}.`,
      support: (tag: string) => `Most feedback on this map supports it, with ${tag} mentioned most.`,
    },
    action: {
      concern: (tag: string) => `Address the concern about ${tag} at the next public session and in the response report.`,
      question: (tag: string) => `Publish a plain explanation of this proposal, starting with ${tag}.`,
      support: () => "Record the support in the response report.",
    },
    stance: { concern: "concerns", question: "questions", support: "support" },
    general: "residents' views",
  },
  ms: {
    overview: (stance: string, theme: string) => `Penduduk kebanyakannya membangkitkan ${stance} tentang ${theme}.`,
    headline: {
      concern: (tag: string) => `Kebanyakan maklum balas tentang peta ini ialah kebimbangan, terutamanya tentang ${tag}.`,
      question: (tag: string) => `Penduduk kebanyakannya ada soalan tentang peta ini, terutamanya tentang ${tag}.`,
      support: (tag: string) => `Kebanyakan maklum balas menyokong peta ini, dan ${tag} paling banyak disebut.`,
    },
    action: {
      concern: (tag: string) => `Tangani kebimbangan tentang ${tag} dalam sesi awam akan datang dan laporan maklum balas.`,
      question: (tag: string) => `Terbitkan penjelasan mudah tentang cadangan ini, bermula dengan ${tag}.`,
      support: () => "Catat sokongan ini dalam laporan maklum balas.",
    },
    stance: { concern: "kebimbangan", question: "soalan", support: "sokongan" },
    general: "pandangan penduduk",
  },
};

/**
 * The briefing without the model, the same ranking and template sentences as fallback_briefing in the Lambda.
 * Used for sample data, and when the live briefing can't be loaded but the counts can.
 */
export function templateBriefing(pulse: Pulse, language: Language): Briefing {
  const words = WORDS[language];
  const tagOrder = Object.keys(ISSUE_TAGS);
  const issues: BriefingIssue[] = pulse.figures
    .filter(f => f.feedback?.total)
    .map(f => {
      const fb = f.feedback!;
      const tags = Object.entries(fb.tags)
        .map(([tag, count]) => ({ tag, count: count ?? 0 }))
        .sort((a, b) => b.count - a.count || tagOrder.indexOf(a.tag) - tagOrder.indexOf(b.tag));
      const lead = (["support", "concern", "question"] as Stance[]).reduce((best, s) => (fb.stance[s] > fb.stance[best] ? s : best), "support");
      const tag = tags[0] ? ISSUE_TAGS[tags[0].tag]?.[language].toLowerCase() ?? words.general : words.general;
      return {
        id: f.id, theme: f.theme, area: f.area, pdf_page: f.pdf_page, total: fb.total, asks: f.asks, stance: fb.stance, lead, tags,
        headline: words.headline[lead](tag), action: words.action[lead](tag),
      };
    })
    .sort((a, b) => b.total - a.total || b.stance.concern - a.stance.concern || figures.findIndex(f => f.id === a.id) - figures.findIndex(f => f.id === b.id))
    .slice(0, 3);
  return {
    language,
    generated_at: Math.floor(Date.now() / 1000),
    ai: false,
    live: Boolean(pulse.live),
    overview: issues[0] ? words.overview(words.stance[issues[0].lead], (themes[issues[0].theme]?.[language] ?? issues[0].theme).toLowerCase()) : "",
    feedback_total: pulse.feedback_total ?? 0,
    issues,
  };
}
