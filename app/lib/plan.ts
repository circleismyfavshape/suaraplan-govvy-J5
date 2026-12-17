import plan from "../../public/plan.json";
export { plan };
export type Figure = (typeof plan.figures)[number];
export type Language = "en" | "ms";
export const byId = Object.fromEntries(plan.figures.map((f) => [f.id, f]));
export const byPage = Object.fromEntries(plan.figures.map((f) => [f.pdf_page, f]));
export const themeName = (theme: string) => plan.themes[theme as keyof typeof plan.themes].en;
export const colour = (theme: string) => ({ "--c": `var(--t-${theme})` }) as React.CSSProperties;
export type Stance = "support" | "concern" | "question";
export type FeedbackCounts = {
  total: number;
  stance: Record<Stance, number>;
  tags: Partial<Record<string, number>>;
  en: number;
  ms: number;
  updated?: number;
};
/** A resident's feedback as the council sees it: no name, MyKad, phone or address, and numbers like those removed. */
export type FeedbackForm = {
  reference: string;
  proposal_id: string;
  stance: Stance;
  language: Language;
  tag: string;
  section: string;
  statement: string;
  created: number;
};
export type Pulse = {
  matched: number;
  outside: number;
  live?: boolean;
  feedback_total?: number;
  issue_tags?: Record<string, { en: string; ms: string }>;
  forms?: FeedbackForm[];
  figures: Array<
    Pick<Figure, "id" | "theme" | "area" | "pdf_page"> & {
      asks: number;
      en: number;
      ms: number;
      updated?: number;
      feedback?: FeedbackCounts;
    }
  >;
};
export type BriefingIssue = {
  id: string;
  theme: string;
  area: string;
  pdf_page: number;
  total: number;
  asks: number;
  stance: Record<Stance, number>;
  lead: Stance;
  tags: Array<{ tag: string; count: number }>;
  headline: string;
  action: string;
};
export type Briefing = {
  language: Language;
  generated_at: number;
  ai: boolean;
  live: boolean;
  overview: string;
  feedback_total: number;
  issues: BriefingIssue[];
  pulse?: Pulse;
};
export type FeedbackResult = { recorded: boolean; tag: string | null; tag_label: string | null; reference?: string | null };
export type Message = {
  role: "user" | "assistant";
  content: string;
  auto?: boolean;
  opened?: boolean;
  asked?: boolean;
  followUp?: boolean;
  /** The maps a clarification button stands for, sent with that answer so the service resolves it in code. */
  choice?: string[];
};
export type Card = ReturnType<typeof cardFromPlan> & {
  plan_revision?: string;
  reason_label?: string;
  reason?: string;
  difference_label?: string;
  difference?: string;
  items_label?: string;
  items?: string[];
};
export type Reply = {
  outcome: string;
  language: Language;
  text: string;
  proposals: Card[];
  intro: string[];
  outro: string[];
  historical: string | null;
  question: string | null;
  options: { label: string; send: string; choice?: string[] }[];
  explain: { label: string; answer: string; points: string[]; source: Card; note: string } | null;
};
export type Draft = { card: Card; language: Language; concern: string };
export type PendingOperation = "match" | "explain";
export type Send = (
  text: string,
  shown?: string,
  auto?: boolean,
  operation?: PendingOperation,
  choice?: string[],
) => boolean | void;
export type Browse = (figure: Figure) => void;
/** Opens Ask with a proposal selected (or none) and a question ready to edit, without sending it. */
export type AskAbout = (figure: Figure | undefined, question: string) => void;
/** Maps for the whole plan area rather than one section. */
export const isWholeArea = (figure: Pick<Figure, "area">) => figure.area.startsWith("Kawasan");

export function cardFromPlan(f: Figure) {
  return {
    id: f.id,
    area: f.area,
    theme: f.theme,
    theme_label: themeName(f.theme),
    document_title: plan.document_title,
    caption: f.caption_ms_exact,
    summary_label: "Summary",
    summary: f.summary_en,
    printed_page_label: f.printed_page_label,
    pdf_page: f.pdf_page,
    page_count: plan.page_count,
    page_line: "Printed page " + f.printed_page_label + ", PDF viewer page " + f.pdf_page,
    page_link: f.page_link,
    link_label: "Open the official PDF at page " + f.pdf_page,
    link_hint: "If the PDF opens on its first page, go to page " + f.pdf_page,
    image: f.image_file,
    image_preview: f.image_preview,
    image_alt: "Original council map: " + f.caption_ms_exact,
  };
}

// The resident's own question behind the reply being shown: their latest message that they typed or
// picked as a question. Messages the page wrote for them (the follow-up and choice buttons) are
// skipped, and so is a short answer to something SuaraPlan asked ("I mean a new route", "near Jalan
// 51A/224"): the question before it is what they wanted to know. A message that is itself a question
// counts as a new concern. Nothing before a map the resident opened by hand is used, so a draft
// never starts from words they didn't write or from an earlier, unrelated topic.
export function concernBehind(conversation: Message[]) {
  for (let i = conversation.length - 1; i >= 0; i--) {
    const m = conversation[i],
      before = conversation[i - 1];
    if (m.role !== "user") continue;
    if (m.opened) return "";
    if (m.auto || m.followUp) continue;
    if (before && before.role === "assistant" && before.asked && !/\?\s*$/.test(m.content))
      continue;
    return m.content;
  }
  return "";
}
