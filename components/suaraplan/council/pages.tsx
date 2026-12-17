"use client";

import { useState } from "react";
import { ChevronRight, Search } from "lucide-react";
import type { Briefing, FeedbackForm, Language, Pulse, Stance } from "@/app/lib/plan";
import { figures, imageUrl, planDocument, themes } from "../plan-records";
import { ISSUE_TAGS, STANCES } from "./sample-data";
import { sectionOf, stamp, STANCE_LABEL, overviewText, tagLabel, totals, type Issue } from "./model";
import styles from "./council.module.css";

export type PageProps = {
  issues: Issue[];
  forms: FeedbackForm[];
  pulse: Pulse;
  briefing?: Briefing;
  language: Language;
  openMap: (id: string) => void;
  sample: boolean;
  /** References of feedback that arrived after the page opened. */
  fresh: Set<string>;
};

/* ---------------------------------------------------------------- pieces */

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const STANCE_WORDS: Record<Stance, [string, string]> = { concern: ["concern", "concerns"], question: ["question", "questions"], support: ["in support", "in support"] };

/** "3 concerns, 1 question": the words that go with a stance strip, so nobody has to decode the colours. */
export function stanceWords(stance: Record<Stance, number>) {
  return STANCES.filter(s => stance[s] > 0).map(s => plural(stance[s], ...STANCE_WORDS[s])).join(", ") || "No feedback yet";
}

/** Where residents stand, as one proportional strip with its numbers written underneath. */
export function StanceStrip({ stance }: { stance: Record<Stance, number> }) {
  const total = STANCES.reduce((n, s) => n + stance[s], 0);
  if (!total) return null;
  return (
    <figure className={styles.strip}>
      <div role="img" aria-label={stanceWords(stance)}>
        {STANCES.map(s => stance[s] > 0 && <i key={s} data-stance={s} style={{ flexGrow: stance[s] }} />)}
      </div>
      <figcaption>
        {STANCES.filter(s => stance[s] > 0).map(s => <span key={s} data-stance={s}><i aria-hidden="true" />{plural(stance[s], ...STANCE_WORDS[s])}</span>)}
      </figcaption>
    </figure>
  );
}

/** Topics as a contents list, the way the plan itself lists its chapters. */
export function TopicLedger({ topics, language, labels = ISSUE_TAGS }: { topics: Array<[string, number]>; language: Language; labels?: Record<string, { en: string; ms: string }> }) {
  if (!topics.length) return <p className={styles.quiet}>No feedback yet.</p>;
  return (
    <ol className={styles.ledger}>
      {topics.map(([tag, n]) => <li key={tag}><span>{tagLabel(tag, language, labels)}</span><b>{n}</b></li>)}
    </ol>
  );
}

/** One resident's words. */
export function Quote({ form }: { form: FeedbackForm }) {
  return (
    <blockquote className={styles.quote} lang={form.language}>
      <p>{form.statement}</p>
      <cite><i data-stance={form.stance} aria-hidden="true" />{STANCE_LABEL[form.stance]}, a resident of {form.section || "the plan area"}</cite>
    </blockquote>
  );
}

function summarySentence(t: ReturnType<typeof totals>) {
  const feedback = t.views ? `${plural(t.views, "response", "responses")} across ${plural(t.maps, "map", "maps")}.` : "No feedback yet.";
  const chats = plural(t.asks, "chat question matched to a map", "chat questions matched to a map");
  return `${feedback} ${chats}. ${t.outside} outside the plan.`;
}

export function MapsPage({ issues, openMap, language }: PageProps) {
  const [search, setSearch] = useState("");
  const [activeOnly, setActiveOnly] = useState(false);
  const byId = new Map(issues.map(i => [i.id, i]));
  const query = search.trim().toLowerCase();
  const matches = figures.filter(f => {
    const text = [f.id, f.area, f.summary_en, f.summary_ms, f.caption_ms_exact].join(" ").toLowerCase();
    return (!activeOnly || byId.has(f.id)) && text.includes(query);
  });

  return (
    <div className={styles.page}>
      <div className={styles.filters}>
        <label className={styles.search}>
          <Search size={17} />
          <input type="search" aria-label="Search maps" placeholder="Search by map, section or proposal"
            value={search} onChange={e => setSearch(e.target.value)} />
        </label>
        <label className={styles.check}>
          <input type="checkbox" checked={activeOnly} onChange={e => setActiveOnly(e.target.checked)} />
          With activity
        </label>
        <span className={styles.quiet} role="status">{matches.length} of {figures.length} maps</span>
      </div>
      {!matches.length && <p className={styles.empty}>No maps match. Try a different search or include all maps.</p>}
      {Object.entries(themes).map(([key, label]) => {
        const group = matches.filter(f => f.theme === key);
        if (!group.length) return null;
        return (
          <section key={key} aria-labelledby={`theme-${key}`}>
            <h2 id={`theme-${key}`} className={styles.heading} lang={language}>{label[language]}</h2>
            <div className={styles.mapGrid}>
              {group.map(f => {
                const issue = byId.get(f.id);
                return (
                  <button key={f.id} type="button" className={styles.mapTile} onClick={() => openMap(f.id)}>
                    <img src={imageUrl(f.image_preview)} alt="" loading="lazy" />
                    <span className={styles.ref}>Rajah {f.id} · {sectionOf(f.area)} · p. {f.pdf_page}</span>
                    <strong lang={language}>{language === "ms" ? f.summary_ms : f.summary_en}</strong>
                    <span className={styles.tileFoot}>
                      {issue ? `${plural(issue.views, "response", "responses")} · ${plural(issue.asks, "chat question", "chat questions")}` : "No activity yet"}
                      <ChevronRight size={16} />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** A printable report the officer can hand to the people in charge, or save as a PDF and send. */
export function ReportPage({ issues, pulse, briefing, language, sample }: PageProps) {
  const t = totals(pulse);
  const labels = pulse.issue_tags ?? ISSUE_TAGS;
  const overview = overviewText(t, briefing, language, labels);
  const top = issues.filter(i => i.views).slice(0, 6);
  return (
    <div className={styles.page}>
      <article className={styles.report} lang={language}>
        <header>
          <p className={styles.ref}>SuaraPlan report for MBPJ, {stamp(Date.now())}{sample ? ", sample data" : ""}</p>
          <h2>{planDocument.title}</h2>
          <p className={styles.quiet}>The consultation closed on 27 Oct 2025. SuaraPlan shows feedback without resident identities. These comments are separate from official submissions.</p>
        </header>
        {overview && <p className={styles.reportLead}>{overview}</p>}
        <p>{summarySentence(t)}</p>
        <StanceStrip stance={t.stance} />
        <h3>What residents raise most</h3>
        <TopicLedger topics={t.topics.slice(0, 8)} language={language} labels={labels} />
        <h3>Maps with the most feedback</h3>
        {top.length ? top.map(i => (
          <section key={i.id} className={styles.reportItem}>
            <h4>Rajah {i.id}: {i.title}</h4>
            <p className={styles.quiet}>{i.section}, page {i.page} of the draft plan. {stanceWords(i.stance)}.{i.asks ? ` ${plural(i.asks, "chat question", "chat questions")} asked.` : ""}</p>
            <p>{i.headline}</p>
            <p><b>Suggested next step:</b> {i.action}</p>
            {i.forms.slice(0, 3).map(f => <Quote key={f.reference} form={f} />)}
          </section>
        )) : <p className={styles.quiet}>No feedback yet.</p>}
        <h3>About this data</h3>
        <p className={styles.quiet}>
          {briefing?.ai ? "AI helps summarise the counts. Map references and figures come from SuaraPlan's records. " : "Summary sentences are filled in from the counts. "}
          Residents verify their email. Sections are self-reported. Counts reflect activity only. Phone numbers, MyKad numbers and emails are removed from residents&apos; words before they are saved. Source plan: {planDocument.pdf}
        </p>
      </article>
    </div>
  );
}
