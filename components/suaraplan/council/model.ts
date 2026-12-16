"use client";

import { useCallback, useEffect, useState } from "react";
import type { Briefing, Language, Pulse, Stance } from "@/app/lib/plan";
import { figure, planDocument, themes } from "../plan-records";
import { ISSUE_TAGS, STANCES } from "./sample-data";

/* ------------------------------------------------------------------ issues */

export type Row = Pulse["figures"][number];
export type Status = "new" | "reviewing" | "planned" | "responded";
export type Team = "planning" | "traffic" | "parks" | "community";

export const STATUSES: Status[] = ["new", "reviewing", "planned", "responded"];
export const STATUS_LABEL: Record<Status, string> = { new: "New", reviewing: "Under review", planned: "Session planned", responded: "Responded" };
export const TEAMS: Team[] = ["planning", "traffic", "parks", "community"];
export const TEAM_LABEL: Record<Team, string> = { planning: "Planning", traffic: "Traffic and roads", parks: "Parks and landscape", community: "Community engagement" };
export const STANCE_LABEL: Record<Stance, string> = { concern: "Concern", question: "Question", support: "Support" };
export const SECTIONS = ["Seksyen 19", "Seksyen 51", "Seksyen 51A", "Whole area"] as const;

/** One map with activity, as an officer works on it. */
export type Issue = {
  id: string;
  title: string;
  theme: string;
  themeLabel: string;
  section: (typeof SECTIONS)[number];
  page: number;
  row: Row;
  asks: number;
  views: number;
  stance: Record<Stance, number>;
  concernShare: number;
  tags: Array<{ tag: string; count: number }>;
  lastActivity: number;
  status: Status;
  team?: Team;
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
    asksOnly: "Residents have asked about this map, but nobody has added a view yet.",
    asksAction: "Check that the plan's explanation of this map is easy to follow.",
    general: "residents' views",
  },
  ms: {
    headline: { concern: (t: string) => `Kebanyakan maklum balas tentang peta ini ialah kebimbangan, terutamanya tentang ${t}.`, question: (t: string) => `Penduduk kebanyakannya ada soalan tentang peta ini, terutamanya tentang ${t}.`, support: (t: string) => `Kebanyakan maklum balas menyokong peta ini, dan ${t} paling banyak disebut.` },
    action: { concern: (t: string) => `Tangani kebimbangan tentang ${t} dalam sesi awam akan datang dan laporan maklum balas.`, question: (t: string) => `Terbitkan penjelasan mudah tentang cadangan ini, bermula dengan ${t}.`, support: () => "Catat sokongan ini dalam laporan maklum balas." },
    asksOnly: "Penduduk bertanya tentang peta ini, tetapi belum ada yang menambah pandangan.",
    asksAction: "Pastikan penjelasan pelan tentang peta ini mudah difahami.",
    general: "pandangan penduduk",
  },
};

/** Every map with a question or a view, with the briefing's AI sentences where it has them and template sentences elsewhere. */
export function buildIssues(pulse: Pulse, briefing: Briefing | undefined, workflow: Workflow, language: Language): Issue[] {
  const labels = pulse.issue_tags ?? ISSUE_TAGS;
  const written = new Map((briefing?.language === language ? briefing.issues : []).map(i => [i.id, i]));
  const tagOrder = Object.keys(ISSUE_TAGS);
  return pulse.figures
    .filter(r => r.asks || r.feedback?.total)
    .map(row => {
      const fb = row.feedback;
      const views = fb?.total ?? 0;
      const stance = fb?.stance ?? { support: 0, concern: 0, question: 0 };
      const tags = Object.entries(fb?.tags ?? {})
        .map(([tag, count]) => ({ tag, count: count ?? 0 }))
        .sort((a, b) => b.count - a.count || tagOrder.indexOf(a.tag) - tagOrder.indexOf(b.tag));
      const lead = STANCES.reduce((best, s) => (stance[s] > stance[best] ? s : best), "concern" as Stance);
      const words = TEMPLATE[language];
      const topic = tags[0] ? tagLabel(tags[0].tag, language, labels).toLowerCase() : words.general;
      const ai = written.get(row.id);
      const record = figure(row.id);
      const work = workflow[row.id];
      return {
        id: row.id,
        title: language === "ms" ? record.summary_ms ?? record.summary_en : record.summary_en,
        theme: row.theme,
        themeLabel: themes[row.theme]?.[language] ?? row.theme,
        section: sectionOf(row.area),
        page: record.pdf_page,
        row,
        asks: row.asks,
        views,
        stance,
        concernShare: share(stance.concern, views),
        tags,
        lastActivity: Math.max(row.updated ?? 0, fb?.updated ?? 0) * 1000,
        status: work?.status ?? "new",
        team: work?.team,
        headline: ai?.headline ?? (views ? words.headline[lead](topic) : words.asksOnly),
        action: ai?.action ?? (views ? words.action[lead](topic) : words.asksAction),
        ai: Boolean(ai && briefing?.ai),
      };
    })
    .sort((a, b) => b.views - a.views || b.stance.concern - a.stance.concern || b.asks - a.asks);
}

/* ---------------------------------------------------------------- workflow */

export type Activity = { at: number; kind: "status" | "team" | "note"; text: string };
export type Work = { status: Status; team?: Team; history: Activity[] };
export type Workflow = Record<string, Work>;
const KEY = "suaraplan.council.workflow.v1";

/**
 * Status, team and notes per map. There is no officer sign-in yet (see README "Current limits"), so this is kept
 * in this browser only and the app says so wherever it is shown. Nothing a resident wrote is involved.
 */
export function useWorkflow() {
  const [workflow, setWorkflow] = useState<Workflow>({});
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
      if (saved && typeof saved === "object") setWorkflow(saved);
    } catch {
      /* A broken entry means a fresh start. */
    }
  }, []);
  const change = useCallback((id: string, update: (work: Work) => Work) => {
    setWorkflow(current => {
      const next = { ...current, [id]: update(current[id] ?? { status: "new", history: [] }) };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* Private browsing: the change lasts for this visit. */
      }
      return next;
    });
  }, []);
  return {
    workflow,
    setStatus: (id: string, status: Status) =>
      change(id, w => (w.status === status ? w : { ...w, status, history: [{ at: Date.now(), kind: "status", text: `Status set to ${STATUS_LABEL[status]}` }, ...w.history] })),
    setTeam: (id: string, team: Team) =>
      change(id, w => (w.team === team ? w : { ...w, team, history: [{ at: Date.now(), kind: "team", text: `Assigned to ${TEAM_LABEL[team]}` }, ...w.history] })),
    addNote: (id: string, text: string) => change(id, w => ({ ...w, history: [{ at: Date.now(), kind: "note", text }, ...w.history] })),
    /** Clears every status, team and note saved in this browser, for a fresh demo. Residents' counts live on the server and are untouched. */
    reset: () => {
      try {
        localStorage.removeItem(KEY);
      } catch {
        /* Nothing saved, nothing to clear. */
      }
      setWorkflow({});
    },
    saved: Object.keys(workflow).length,
  };
}

/* ----------------------------------------------------------------- formats */

const RELATIVE = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
export function ago(ms: number, now = Date.now()) {
  if (!ms) return "No activity";
  const minutes = Math.round((ms - now) / 60000);
  if (Math.abs(minutes) < 60) return RELATIVE.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 48) return RELATIVE.format(hours, "hour");
  return RELATIVE.format(Math.round(hours / 24), "day");
}
export const stamp = (ms: number) =>
  new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(ms);
