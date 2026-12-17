"use client";

import { useState } from "react";
import { ArrowRight, ChartNoAxesColumn, ChevronRight, Sparkles } from "lucide-react";
import { figures, imageUrl } from "../plan-records";
import { ago, share, STANCE_LABEL, overviewText, tagLabel, totals } from "./model";
import { ISSUE_TAGS, STANCES } from "./sample-data";
import { plural, type PageProps } from "./pages";
import styles from "./council.module.css";

function FeedbackBreakdown({ views, stance }: ReturnType<typeof totals>) {
  const concern = (stance.concern / views) * 100;
  const question = ((stance.concern + stance.question) / views) * 100;
  const ring = `conic-gradient(var(--concern) ${concern}%, var(--question) 0 ${question}%, var(--support) 0)`;

  return (
    <div className={styles.breakdown}>
      <div className={styles.ring} style={{ background: ring }}>
        <div><strong>{views}</strong>Total</div>
      </div>
      <div className={styles.legend}>
        {STANCES.map(s => (
          <a key={s} href={`#/feedback?stance=${s}`} data-stance={s}>
            <i aria-hidden="true" />{STANCE_LABEL[s]}
            <b>{stance[s]}</b>
            <span>{share(stance[s], views)}%</span>
            <ChevronRight size={15} />
          </a>
        ))}
      </div>
    </div>
  );
}

export function SummaryPage({ issues, forms, pulse, briefing, language, openMap }: PageProps) {
  const [expanded, setExpanded] = useState(false);
  const stats = totals(pulse);
  const overview = overviewText(stats, briefing, language, pulse.issue_tags);
  const labels = pulse.issue_tags ?? ISSUE_TAGS;
  const topics = stats.topics.filter(([, count]) => count > 0);
  const BriefingIcon = briefing?.ai ? Sparkles : ChartNoAxesColumn;
  const questions = stats.asks + stats.outside;

  if (!stats.views && !questions) {
    return (
      <section className={styles.card}>
        <h2 className={styles.heading}>Waiting for resident activity</h2>
        <p className={styles.quiet}>Questions and feedback will appear here automatically. You can browse the proposal maps now.</p>
        <div className={styles.emptyLinks}>
          <a className={styles.link} href="#/maps">Browse all {figures.length} maps <ArrowRight size={15} /></a>
          {process.env.NODE_ENV === "development" && <a className={styles.link} href="?sample=1">Preview sample data</a>}
        </div>
      </section>
    );
  }

  return (
    <div className={styles.page}>
      {overview && (
        <section className={styles.briefing}>
          <BriefingIcon size={22} />
          <div>
            <h2>{briefing?.ai ? "AI summary of resident activity" : "Summary from counts"}</h2>
            <p lang={language}>{overview}</p>
          </div>
        </section>
      )}

      {stats.views > 0 && (
        <div className={styles.dashboard}>
          <section className={styles.card}>
            <header className={styles.cardHead}>
              <h2>Resident feedback</h2>
              <span className={styles.quiet}>{plural(stats.maps, "map", "maps")}</span>
            </header>
            <FeedbackBreakdown {...stats} />
          </section>

          <section className={styles.card}>
            <header className={styles.cardHead}>
              <h2>Top topics</h2>
              {topics.length > 4 && (
                <button type="button" className={styles.link} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                  {expanded ? "Show fewer" : `Show all ${topics.length}`}
                </button>
              )}
            </header>
            {topics.length ? (
              <ol className={styles.topics}>
                {topics.slice(0, expanded ? topics.length : 4).map(([tag, count]) => (
                  <li key={tag}>
                    <a href={`#/feedback?topic=${encodeURIComponent(tag)}`}>
                      <span lang={language}>{tagLabel(tag, language, labels)}</span>
                      <b>{count}</b>
                      <span className={styles.track}><i style={{ width: `${(count / topics[0][1]) * 100}%` }} /></span>
                    </a>
                  </li>
                ))}
              </ol>
            ) : <p className={styles.empty}>Topics appear when residents send feedback.</p>}
          </section>
        </div>
      )}

      <div className={styles.dashboard}>
        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h2>Map activity</h2>
            <a className={styles.link} href="#/maps">All maps <ArrowRight size={15} /></a>
          </header>
          <p className={styles.quiet}>
            {plural(questions, "chat question", "chat questions")} · {stats.outside} outside the plan
          </p>
          {issues.length ? (
            <ol className={styles.activity}>
              <li className={styles.columns} aria-hidden="true">
                <span>Proposal</span><span>Feedback</span><span>Chats</span>
              </li>
              {issues.slice(0, 5).map(issue => (
                <li key={issue.id}>
                  <button type="button" className={styles.mapRow} onClick={() => openMap(issue.id)}>
                    <img src={imageUrl(issue.image)} alt="" />
                    <span>
                      <b>Rajah {issue.id} · {issue.section}</b>
                      <span lang={language}>{issue.title}</span>
                    </span>
                    <b>{issue.views}<span className={styles.srOnly}> feedback</span></b>
                    <span>{issue.asks}<span className={styles.srOnly}> chat questions</span></span>
                    <ChevronRight size={16} />
                  </button>
                </li>
              ))}
            </ol>
          ) : <p className={styles.empty}>No activity on the proposal maps yet.</p>}
        </section>

        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h2>Latest feedback</h2>
            <a className={styles.link} href="#/feedback">View all <ArrowRight size={15} /></a>
          </header>
          {forms.length ? (
            <ol className={styles.latest}>
              {forms.slice(0, 4).map(form => (
                <li key={form.reference}>
                  <a href={`#/feedback?ref=${encodeURIComponent(form.reference)}`}>
                    <span className={styles.meta}>
                      <span data-stance={form.stance}><i />{STANCE_LABEL[form.stance]}</span>
                      <span>{form.section || "Plan area"}</span>
                      <time dateTime={new Date(form.created * 1000).toISOString()}>{ago(form.created * 1000)}</time>
                    </span>
                    <span lang={form.language}>{form.statement}</span>
                  </a>
                </li>
              ))}
            </ol>
          ) : <p className={styles.empty}>{stats.views ? "No written comments to show." : "Residents have asked questions in chat but haven’t sent feedback yet."}</p>}
        </section>
      </div>
    </div>
  );
}
