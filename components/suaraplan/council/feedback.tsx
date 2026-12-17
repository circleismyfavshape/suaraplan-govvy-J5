"use client";

import { useState } from "react";
import { ISSUE_TAGS, STANCES } from "./sample-data";
import { ago, SECTIONS, stamp, STANCE_LABEL, tagLabel } from "./model";
import { figure } from "../plan-records";
import type { PageProps } from "./pages";
import styles from "./council.module.css";

/*
 * Every piece of feedback residents sent, newest first. Each arrives with the map, stance, topic, section and the
 * resident's words. It never carries a name, MyKad, phone number or address: those stay in the resident's browser,
 * and the Lambda removes numbers like them from the words before saving.
 */
export function FeedbackPage({ forms, language, go, route, loading, pulse, fresh }: PageProps) {
  const [stance, setStance] = useState("all");
  const [section, setSection] = useState("all");
  const [topic, setTopic] = useState("all");
  const [query, setQuery] = useState("");
  const labels = pulse?.issue_tags ?? ISSUE_TAGS;
  const q = query.trim().toLowerCase();
  const shown = forms.filter(f =>
    (stance === "all" || f.stance === stance) && (section === "all" || f.section === section) && (topic === "all" || f.tag === topic) &&
    (!q || `${f.statement} ${f.proposal_id} ${f.reference}`.toLowerCase().includes(q)));
  const topics = Object.keys(ISSUE_TAGS).filter(tag => forms.some(f => f.tag === tag));

  if (loading) return <div className={styles.loading} aria-label="Loading" />;
  return (
    <div className={styles.page}>
      <p className={styles.intro}>
        Residents prove they live in the plan area when they sign up. You see what they said and their section, never their name,
        MyKad, phone number or address.
      </p>
      {forms.length > 0 && (
        <div className={styles.filters}>
          <select aria-label="Stance" value={stance} onChange={e => setStance(e.target.value)}>
            <option value="all">Every stance</option>
            {STANCES.map(s => <option key={s} value={s}>{STANCE_LABEL[s]}</option>)}
          </select>
          <select aria-label="Section" value={section} onChange={e => setSection(e.target.value)}>
            <option value="all">Every section</option>
            {SECTIONS.slice(0, 3).map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select aria-label="Topic" value={topic} onChange={e => setTopic(e.target.value)}>
            <option value="all">Every topic</option>
            {topics.map(t => <option key={t} value={t}>{tagLabel(t, language, labels)}</option>)}
          </select>
          <input type="search" aria-label="Search feedback" placeholder="Search the words" value={query} onChange={e => setQuery(e.target.value)} />
          <span className={styles.quiet}>{shown.length} of {forms.length}</span>
        </div>
      )}
      {!forms.length ? (
        <p className={styles.leadNote}>No feedback yet. When a resident sends feedback from the app, it shows up here within 15 seconds.</p>
      ) : shown.length ? (
        <ol className={styles.letters}>
          {shown.map(form => (
            <li key={form.reference} data-new={fresh.has(form.reference) || undefined}>
              <p className={styles.letterText} lang={form.language}>{form.statement}</p>
              <p className={styles.letterMeta}>
                <span data-stance={form.stance}><i aria-hidden="true" />{STANCE_LABEL[form.stance]}</span>
                <span>a resident of {form.section || "the plan area"}</span>
                <button type="button" className={styles.link} onClick={() => go(route.page, form.proposal_id)}>
                  Rajah {form.proposal_id}, {language === "ms" ? figure(form.proposal_id).summary_ms : figure(form.proposal_id).summary_en}
                </button>
                <span>filed under {tagLabel(form.tag, language, labels).toLowerCase()}</span>
                <time dateTime={new Date(form.created * 1000).toISOString()} title={stamp(form.created * 1000)}>{ago(form.created * 1000)}</time>
                <span className={styles.quiet}>{form.reference}</span>
                {fresh.has(form.reference) && <span className={styles.newMark}>New since you opened this page</span>}
              </p>
            </li>
          ))}
        </ol>
      ) : <p className={styles.leadNote}>No feedback matches these filters.</p>}
    </div>
  );
}
