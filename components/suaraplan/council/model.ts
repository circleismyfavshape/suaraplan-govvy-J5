import type { Briefing, FeedbackForm, Language, Pulse, Stance } from "@/app/lib/plan";
import { figure, planDocument, themes } from "../plan-records";
import { ISSUE_TAGS, leadOf, STANCES } from "./sample-data";

/*
 * The council view is a reading tool. An MBPJ officer reads what residents raise and a summary, then takes it to
 * the people in charge outside the app. So there are no statuses, teams or notes here: only the residents' feedback,
 * the counts and the plan's own maps.
 */

export type Row = Pulse["figures"][number];
export const STANCE_LABEL: Record<Stance, string> = { concern: "Concern", question: "Question", support: "Support" };
export const SECTIONS = ["Seksyen 19", "Seksyen 51", "Seksyen 51A", "Whole area"] as const;

/** One map residents have asked about or sent feedback on. */
export type Issue = {
  id: string;
  title: string;
  themeLabel: string;
  section: (typeof SECTIONS)[number];
  page: number;
  image: string;
  asks: number;
  views: number;
  stance: Record<Stance, number>;
  tags: Array<{ tag: string; count: number }>;
  forms: FeedbackForm[];
  lastActivity: number;
  headline: string;
  action: string;
  ai: boolean;
};

export const sectionOf = (area: string) => (SECTIONS.includes(area as (typeof SECTIONS)[number]) ? (area as (typeof SECTIONS)[number]) : "Whole area");
export const pageLink = (page: number) => `${planDocument.pdf}#page=${page}`;
export const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
export const tagLabel = (tag: string, language: Language, labels = ISSUE_TAGS) => labels[tag]?.[language] ?? tag;

const TEMPLATE = {
  en: {
    headline: { concern: (t: string) => `Most feedback on this map is a concern, mainly about ${t}.`, question: (t: string) => `Residents mostly have questions about this map, mainly about ${t}.`, support: (t: string) => `Most feedback on this map supports it, with ${t} mentioned most.` },
    action: { concern: (t: string) => `Address the concern about ${t} at the next public session and in the response report.`, question: (t: string) => `Publish a plain explanation of this proposal, starting with ${t}.`, support: () => "Record the support in the response report." },
    mixed: "No single view accounts for a majority of the feedback on this map.",
    mixedAction: "Review the different views together before drafting a response.",
    asksOnly: "Residents have asked about this map, but nobody has sent feedback on it yet.",
    asksAction: "Check that the plan's explanation of this map is easy to follow.",
    general: "residents' views",
  },
  ms: {
    headline: { concern: (t: string) => `Kebanyakan maklum balas tentang peta ini ialah kebimbangan, terutamanya tentang ${t}.`, question: (t: string) => `Penduduk kebanyakannya ada soalan tentang peta ini, terutamanya tentang ${t}.`, support: (t: string) => `Kebanyakan maklum balas menyokong peta ini, dan ${t} paling banyak disebut.` },
    action: { concern: (t: string) => `Tangani kebimbangan tentang ${t} dalam sesi awam akan datang dan laporan maklum balas.`, question: (t: string) => `Terbitkan penjelasan mudah tentang cadangan ini, bermula dengan ${t}.`, support: () => "Catat sokongan ini dalam laporan maklum balas." },
    mixed: "Tiada satu pendirian yang mewakili majoriti maklum balas tentang peta ini.",
    mixedAction: "Teliti pandangan yang berbeza sebelum menyediakan jawapan.",
    asksOnly: "Penduduk bertanya tentang peta ini, tetapi belum ada yang menghantar maklum balas.",
    asksAction: "Pastikan penjelasan pelan tentang peta ini mudah difahami.",
    general: "pandangan penduduk",
  },
};

/** Every map with a question or feedback, busiest first, with the briefing's AI sentences where it has them. */
export function buildIssues(pulse: Pulse, briefing: Briefing | undefined, language: Language): Issue[] {
  const labels = pulse.issue_tags ?? ISSUE_TAGS;
  const written = new Map((briefing?.language === language ? briefing.issues : []).map(i => [i.id, i]));
  const tagOrder = Object.keys(ISSUE_TAGS);
  const forms = pulse.forms ?? [];
  return pulse.figures
    .filter(r => r.asks || r.feedback?.total)
    .map(row => {
      const fb = row.feedback;
      const views = fb?.total ?? 0;
      const stance = fb?.stance ?? { support: 0, concern: 0, question: 0 };
      const tags = Object.entries(fb?.tags ?? {})
        .map(([tag, count]) => ({ tag, count: count ?? 0 }))
        .sort((a, b) => b.count - a.count || tagOrder.indexOf(a.tag) - tagOrder.indexOf(b.tag));
      const lead = leadOf(stance);
      const words = TEMPLATE[language];
      const topic = tags[0] ? tagLabel(tags[0].tag, language, labels).toLowerCase() : words.general;
      const summary = written.get(row.id);
      // The fallback template breaks ties for ranking. That doesn't establish a majority.
      const mixed = views > 0 && stance[lead] <= views / 2 && !(summary && briefing?.ai);
      const record = figure(row.id);
      return {
        id: row.id,
        title: language === "ms" ? record.summary_ms ?? record.summary_en : record.summary_en,
        themeLabel: themes[row.theme]?.[language] ?? row.theme,
        section: sectionOf(row.area),
        page: record.pdf_page,
        image: record.image_preview,
        asks: row.asks,
        views,
        stance,
        tags,
        forms: forms.filter(f => f.proposal_id === row.id),
        lastActivity: Math.max(row.updated ?? 0, fb?.updated ?? 0) * 1000,
        headline: mixed ? words.mixed : summary?.headline ?? (views ? words.headline[lead](topic) : words.asksOnly),
        action: mixed ? words.mixedAction : summary?.action ?? (views ? words.action[lead](topic) : words.asksAction),
        ai: Boolean(summary && briefing?.ai),
      };
    })
    .sort((a, b) => b.views - a.views || b.stance.concern - a.stance.concern || b.asks - a.asks);
}

/** Totals across every map, for the summary sentence. */
export function totals(pulse?: Pulse) {
  const stance = { support: 0, concern: 0, question: 0 };
  const tags: Record<string, number> = {};
  for (const r of pulse?.figures ?? []) {
    for (const s of STANCES) stance[s] += r.feedback?.stance[s] ?? 0;
    for (const [t, n] of Object.entries(r.feedback?.tags ?? {})) tags[t] = (tags[t] ?? 0) + (n ?? 0);
  }
  return {
    stance,
    topics: Object.entries(tags).sort((a, b) => b[1] - a[1]),
    views: pulse?.feedback_total ?? 0,
    asks: pulse?.matched ?? 0,
    outside: pulse?.outside ?? 0,
    maps: (pulse?.figures ?? []).filter(r => r.feedback?.total).length,
  };
}

/** A factual lead for the overview and printout when the model is unavailable. */
export function overviewText(
  { topics, views }: ReturnType<typeof totals>,
  briefing: Briefing | undefined,
  language: Language,
  labels = ISSUE_TAGS,
) {
  if (briefing?.ai && briefing.language === language && briefing.overview) return briefing.overview;
  if (!views || !topics[0]?.[1]) return "";
  const [tag, count] = topics[0];
  const topic = tagLabel(tag, language, labels).toLowerCase();
  if (language === "ms") return `Penduduk menyebut ${topic} dalam ${count} daripada ${views} maklum balas.`;
  if (views === 1) return `The first response is about ${topic}.`;
  return `Residents mentioned ${topic} in ${count} of ${views} responses.`;
}

/** Plain text an officer can paste into an email or a minute for the people in charge. */
export function briefingText(issue: Issue, language: Language) {
  const lines = [
    `Rajah ${issue.id}: ${issue.title}`,
    `${issue.section}, page ${issue.page} of the draft plan: ${pageLink(issue.page)}`,
    `Feedback (${issue.views}): ${STANCES.map(s => `${issue.stance[s]} ${STANCE_LABEL[s].toLowerCase()}`).join(", ")}`,
    `Chat questions: ${issue.asks}`,
    issue.tags.length ? `Topics: ${issue.tags.map(t => `${tagLabel(t.tag, language)} (${t.count})`).join(", ")}` : "",
    `Summary: ${issue.headline}`,
    `Suggested next step: ${issue.action}`,
    ...(issue.forms.length ? ["", "What residents said:", ...issue.forms.map(f => `- ${STANCE_LABEL[f.stance]}, ${f.section || "plan area"}: "${f.statement}"`)] : []),
  ];
  return lines.filter((line, i) => line || lines[i + 1]).join("\n");
}

/* ----------------------------------------------------------------- formats */

const RELATIVE = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
export function ago(ms: number, now = Date.now()) {
  if (!ms) return "No activity";
  const minutes = Math.round((ms - now) / 60000);
  if (minutes === 0) return "Just now";
  if (Math.abs(minutes) < 60) return RELATIVE.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 48) return RELATIVE.format(hours, "hour");
  return RELATIVE.format(Math.round(hours / 24), "day");
}
export const stamp = (ms: number) =>
  new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(ms);
export const clock = (ms: number) => new Intl.DateTimeFormat("en-MY", { hour: "numeric", minute: "2-digit" }).format(ms);
