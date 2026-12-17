"use client";

import { useState } from "react";
import { ChevronRight, Map, Search } from "lucide-react";
import { Badge } from "@/components/arc/badge/badge";
import { ISSUE_TAGS, STANCES } from "./sample-data";
import { ago, SECTIONS, stamp, STANCE_LABEL, tagLabel } from "./model";
import { figure } from "../plan-records";
import type { PageProps } from "./pages";
import styles from "./council.module.css";

export function FeedbackPage({ forms, language, openMap, filters, pulse, fresh }: PageProps & { filters: URLSearchParams }) {
  const [search, setSearch] = useState("");
  const labels = pulse.issue_tags ?? ISSUE_TAGS;
  const stance = filters.get("stance");
  const section = filters.get("section");
  const topic = filters.get("topic");
  const ref = filters.get("ref");
  const query = search.trim().toLowerCase();
  const shown = forms.filter(form =>
    (!stance || form.stance === stance) && (!section || form.section === section) &&
    (!topic || form.tag === topic) && (!ref || form.reference === ref) &&
    [form.statement, form.proposal_id, form.reference].some(text => text.toLowerCase().includes(query))
  );

  // Keep the selected filters when opening a map. Free text stays out of the URL.
  function changeFilter(name: string, value: string) {
    const params = new URLSearchParams(filters);
    if (value) params.set(name, value);
    else params.delete(name);
    location.replace(params.size ? `#/feedback?${params}` : "#/feedback");
  }

  return (
    <section className={styles.page}>
      <div className={styles.filters}>
        <label className={styles.search}>
          <Search size={17} />
          <input type="search" aria-label="Search feedback" placeholder="Search words, map or reference"
            value={search} onChange={e => setSearch(e.target.value)} />
        </label>
        <select aria-label="Stance" value={stance ?? ""} onChange={e => changeFilter("stance", e.target.value)}>
          <option value="">All stances</option>
          {STANCES.map(s => <option key={s} value={s}>{STANCE_LABEL[s]}</option>)}
        </select>
        <select aria-label="Section" value={section ?? ""} onChange={e => changeFilter("section", e.target.value)}>
          <option value="">All sections</option>
          {SECTIONS.slice(0, 3).map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select aria-label="Topic" value={topic ?? ""} onChange={e => changeFilter("topic", e.target.value)}>
          <option value="">All topics</option>
          {Object.keys(labels).map(t => <option key={t} value={t}>{tagLabel(t, language, labels)}</option>)}
        </select>
      </div>

      <div className={styles.results}>
        <span role="status">{shown.length} of {forms.length} comments · Newest first</span>
        {ref && <Badge size="sm">{ref}</Badge>}
        {(filters.size > 0 || search) && <a className={styles.link} href="#/feedback" onClick={() => setSearch("")}>Clear filters</a>}
        {(pulse.feedback_total ?? 0) > forms.length && <p>Totals include feedback without a visible comment. Only the latest written comments are listed.</p>}
      </div>

      {shown.length ? (
        <ol className={styles.letters}>
          {shown.map(form => {
            const record = figure(form.proposal_id);
            return (
              <li key={form.reference}>
                <div className={styles.meta}>
                  <span data-stance={form.stance}><i />{STANCE_LABEL[form.stance]}</span>
                  <span>{form.section || "Plan area"}</span>
                  <span lang={language}>{tagLabel(form.tag, language, labels)}</span>
                  {fresh.has(form.reference) && <Badge tone="info" size="sm">New</Badge>}
                  <time dateTime={new Date(form.created * 1000).toISOString()} title={stamp(form.created * 1000)}>
                    {ago(form.created * 1000)}
                  </time>
                </div>
                <p lang={form.language}>{form.statement}</p>
                <div className={styles.letterFoot}>
                  <button type="button" className={styles.link} onClick={() => openMap(record.id)}>
                    <Map size={16} /> Rajah {record.id} · {language === "ms" ? record.summary_ms : record.summary_en}
                    <ChevronRight size={15} />
                  </button>
                  <span>{form.reference}</span>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className={styles.empty}>{forms.length ? "No comments match these filters." : "No written comments to show yet."}</p>
      )}
    </section>
  );
}
