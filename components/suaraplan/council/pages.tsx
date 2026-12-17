"use client";

import type { Briefing, FeedbackForm, Language, Pulse, Stance } from "@/app/lib/plan";
import { Button } from "@/components/arc/button/button";
import { figures, imageUrl, planDocument, themes } from "../plan-records";
import { ISSUE_TAGS, STANCES } from "./sample-data";
import { sectionOf, stamp, STANCE_LABEL, tagLabel, totals, type Issue } from "./model";
import type { Page } from "./council-app";
import styles from "./council.module.css";

export type PageProps = {
  issues: Issue[];
  forms: FeedbackForm[];
  pulse?: Pulse;
  briefing?: Briefing;
  language: Language;
  go: (page: Page, open?: string) => void;
  route: { page: Page; open?: string };
  loading: boolean;
  source: string;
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
  const parts = [
    t.views ? `${plural(t.views, "piece of feedback", "pieces of feedback")} on ${plural(t.maps, "map", "maps")}` : "No feedback yet",
    t.asks ? plural(t.asks, "question matched to a map", "questions matched to a map") : "",
  ].filter(Boolean);
  return `${parts.join(", and ")}.${t.outside ? ` ${plural(t.outside, "more question was", "more questions were")} about things the plan doesn't cover.` : ""}`;
}

/* ----------------------------------------------------------------- summary */

export function SummaryPage({ issues, pulse, briefing, language, go, route, loading }: PageProps) {
  const t = totals(pulse);
  const labels = pulse?.issue_tags ?? ISSUE_TAGS;
  const busy = issues.slice(0, 5);
  if (loading) return <div className={styles.loading} aria-label="Loading" />;
  if (!t.views && !t.asks) {
    return (
      <section className={styles.lead}>
        <p className={styles.leadText}>Nothing from residents yet.</p>
        <p className={styles.leadNote}>When residents ask about the plan or send feedback, it shows up here with a summary.</p>
      </section>
    );
  }
  return (
    <div className={styles.page}>
      <section className={styles.lead} aria-label="Summary">
        {briefing?.overview && <p className={styles.leadText} lang={language}>{briefing.overview}</p>}
        <p className={styles.leadNote}>
          {briefing?.ai ? "Written by AI from the counts below. Read what residents said before acting on it." : "Written from the counts below."}
        </p>
      </section>

      <section className={styles.tally} aria-label="In numbers">
        <p>{summarySentence(t)}</p>
        <StanceStrip stance={t.stance} />
      </section>

      <div className={styles.split}>
        <section aria-labelledby="topics-h">
          <h2 id="topics-h" className={styles.heading}>What residents raise most</h2>
          <TopicLedger topics={t.topics} language={language} labels={labels} />
          <p className={styles.quiet}>The AI files each piece of feedback under one of {Object.keys(ISSUE_TAGS).length} topics.</p>
        </section>

        <section aria-labelledby="maps-h">
          <h2 id="maps-h" className={styles.heading}>Maps residents are talking about</h2>
          <ol className={styles.entries}>
            {busy.map(issue => (
              <li key={issue.id}>
                <button type="button" className={styles.entry} onClick={() => go(route.page, issue.id)}>
                  <img src={imageUrl(issue.image)} alt="" loading="lazy" />
                  <span className={styles.entryBody}>
                    <span className={styles.ref}>Rajah {issue.id}, {issue.section}</span>
                    <span className={styles.entryTitle} lang={language}>{issue.title}</span>
                    <span className={styles.entryText} lang={language}>{issue.headline}</span>
                    <span className={styles.quiet}>{stanceWords(issue.stance)}{issue.asks ? `. ${plural(issue.asks, "question", "questions")} asked` : ""}</span>
                  </span>
                </button>
                {issue.forms[0] && <Quote form={issue.forms[0]} />}
              </li>
            ))}
          </ol>
          {issues.length > busy.length && <button type="button" className={styles.textButton} onClick={() => go("maps")}>See all {issues.length} maps with activity</button>}
        </section>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- maps */

export function MapsPage({ issues, go, route, language }: PageProps) {
  const byId = new Map(issues.map(i => [i.id, i]));
  return (
    <div className={styles.page}>
      {Object.entries(themes).map(([key, label]) => (
        <section key={key} aria-labelledby={`theme-${key}`}>
          <h2 id={`theme-${key}`} className={styles.heading}>{label[language]}</h2>
          <div className={styles.mapGrid}>
            {figures.filter(f => f.theme === key).map(f => {
              const issue = byId.get(f.id);
              return (
                <button key={f.id} type="button" className={styles.mapTile} data-quiet={!issue || undefined} onClick={() => go(route.page, f.id)}>
                  <img src={imageUrl(f.image_preview)} alt="" loading="lazy" />
                  <span className={styles.ref}>Rajah {f.id}, {sectionOf(f.area)}, page {f.pdf_page}</span>
                  <span className={styles.entryTitle} lang={language}>{language === "ms" ? f.summary_ms : f.summary_en}</span>
                  <span className={styles.quiet}>
                    {issue ? [issue.views && plural(issue.views, "piece of feedback", "pieces of feedback"), issue.asks && plural(issue.asks, "question", "questions")].filter(Boolean).join(", ") : "Nothing from residents yet"}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ report */

/** A printable report the officer can hand to the people in charge, or save as a PDF and send. */
export function ReportPage({ issues, pulse, briefing, language, source }: PageProps) {
  const t = totals(pulse);
  const labels = pulse?.issue_tags ?? ISSUE_TAGS;
  const top = issues.filter(i => i.views).slice(0, 6);
  return (
    <div className={styles.page}>
      <div className={`${styles.reportBar} ${styles.noPrint}`}>
        <p className={styles.quiet}>Print this, or save it as a PDF to send to the teams in charge of each proposal.</p>
        <Button size="sm" onClick={() => window.print()}>Print or save as PDF</Button>
      </div>
      <article className={styles.report} lang={language}>
        <header>
          <p className={styles.ref}>SuaraPlan report for MBPJ, {stamp(Date.now())}{source === "sample" ? ", sample data" : ""}</p>
          <h2>{planDocument.title}</h2>
          <p className={styles.quiet}>The consultation closed on 27 Oct 2025. Feedback from residents who signed in to SuaraPlan, shown without who sent it. A signal, not a formal record of submissions.</p>
        </header>
        {briefing?.overview && <p className={styles.reportLead}>{briefing.overview}</p>}
        <p>{summarySentence(t)}</p>
        <StanceStrip stance={t.stance} />
        <h3>What residents raise most</h3>
        <TopicLedger topics={t.topics.slice(0, 8)} language={language} labels={labels} />
        <h3>Maps with the most feedback</h3>
        {top.length ? top.map(i => (
          <section key={i.id} className={styles.reportItem}>
            <h4>Rajah {i.id}: {i.title}</h4>
            <p className={styles.quiet}>{i.section}, page {i.page} of the draft plan. {stanceWords(i.stance)}.{i.asks ? ` ${plural(i.asks, "question", "questions")} asked.` : ""}</p>
            <p>{i.headline}</p>
            <p><b>Suggested next step:</b> {i.action}</p>
            {i.forms.slice(0, 3).map(f => <Quote key={f.reference} form={f} />)}
          </section>
        )) : <p className={styles.quiet}>No feedback yet.</p>}
        <h3>About this data</h3>
        <p className={styles.quiet}>
          {briefing?.ai ? "Summary sentences are written by AI from the counts; every map, page and number comes from SuaraPlan's records. " : "Summary sentences are filled in from the counts. "}
          Resident sign-up is simulated in this demo, so counts are signals, not votes. Phone numbers, MyKad numbers and emails are removed from residents&apos; words before they are saved. Source plan: {planDocument.pdf}
        </p>
      </article>
    </div>
  );
}
