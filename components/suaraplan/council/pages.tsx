"use client";

import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowRight, ChevronDown, ExternalLink, Printer, Sparkles } from "lucide-react";
import type { Briefing, FeedbackForm, Language, Pulse, Stance } from "@/app/lib/plan";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { AnimatedCounter } from "@/components/arc/animated-counter/animated-counter";
import { motion } from "motion/react";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { figure, figures, imageUrl, planDocument, themes } from "../plan-records";
import { ISSUE_TAGS, STANCES } from "./sample-data";
import {
  ago, pageLink, SECTIONS, sectionOf, share, stamp, STANCE_LABEL, STATUSES, STATUS_LABEL, tagLabel, TEAM_LABEL,
  type Issue, type Status, type useWorkflow,
} from "./model";
import type { Page } from "./council-app";
import { LatestFeedback } from "./feedback";
import styles from "./council.module.css";

export type PageProps = {
  issues: Issue[];
  forms: FeedbackForm[];
  /** References of forms that arrived while the view was open. */
  fresh: Set<string>;
  pulse?: Pulse;
  briefing?: Briefing;
  language: Language;
  work: ReturnType<typeof useWorkflow>;
  go: (page: Page, open?: string) => void;
  route: { page: Page; open?: string };
  loading: boolean;
};

/* ---------------------------------------------------------------- pieces */

export function StatusPill({ status }: { status: Status }) {
  return <span className={styles.status} data-status={status}><i aria-hidden="true" />{STATUS_LABEL[status]}</span>;
}

export function StanceBar({ stance, total, wide = false }: { stance: Record<Stance, number>; total: number; wide?: boolean }) {
  if (!total) return <span className={styles.dim}>No feedback</span>;
  return (
    <span className={`${styles.stanceBar} ${wide ? styles.stanceWide : ""}`} role="img" aria-label={STANCES.map(s => `${STANCE_LABEL[s]} ${stance[s]}`).join(", ")}>
      {STANCES.map(s => stance[s] > 0 && <i key={s} data-stance={s} style={{ flexGrow: stance[s] }} />)}
    </span>
  );
}

/** "10 concerns, 2 support": the words that go with a stance bar, so nobody has to decode the colours. */
export function stanceWords(stance: Record<Stance, number>) {
  const parts = STANCES.filter(s => stance[s] > 0).map(s => `${stance[s]} ${s === "concern" ? (stance[s] === 1 ? "concern" : "concerns") : s === "question" ? (stance[s] === 1 ? "question" : "questions") : "support"}`);
  return parts.join(", ") || "No feedback yet";
}

function Panel({ title, action, children, className = "" }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`${styles.panel} ${className}`} aria-label={title}>
      <header className={styles.panelHead}><h2>{title}</h2>{action}</header>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className={styles.empty}>{children}</p>;
}

function totals(pulse?: Pulse) {
  const rows = pulse?.figures ?? [];
  const stance = { support: 0, concern: 0, question: 0 };
  const tags: Record<string, number> = {};
  let viewsEn = 0, viewsMs = 0, asksEn = 0, asksMs = 0;
  for (const r of rows) {
    for (const s of STANCES) stance[s] += r.feedback?.stance[s] ?? 0;
    for (const [t, n] of Object.entries(r.feedback?.tags ?? {})) tags[t] = (tags[t] ?? 0) + (n ?? 0);
    viewsEn += r.feedback?.en ?? 0; viewsMs += r.feedback?.ms ?? 0; asksEn += r.en; asksMs += r.ms;
  }
  return { stance, tags, views: pulse?.feedback_total ?? 0, asks: pulse?.matched ?? 0, outside: pulse?.outside ?? 0, en: viewsEn + asksEn, ms: viewsMs + asksMs };
}

/* ---------------------------------------------------------------- overview */

export function HomePage(props: PageProps) {
  const { issues, pulse, briefing, go, route, loading, language } = props;
  const t = totals(pulse);
  const open = issues.filter(i => i.status !== "responded");
  const attention = open.filter(i => i.views).slice(0, 4);
  const bySection = SECTIONS.map(section => {
    const rows = issues.filter(i => i.section === section);
    return { section, asks: rows.reduce((n, i) => n + i.asks, 0), views: rows.reduce((n, i) => n + i.views, 0) };
  });
  const sectionTop = Math.max(1, ...bySection.map(s => s.asks + s.views));
  const byTheme = Object.keys(themes).map(theme => {
    const rows = issues.filter(i => i.theme === theme);
    const stance = { support: 0, concern: 0, question: 0 };
    rows.forEach(i => STANCES.forEach(s => (stance[s] += i.stance[s])));
    const views = rows.reduce((n, i) => n + i.views, 0);
    return { theme, asks: rows.reduce((n, i) => n + i.asks, 0), views, stance, open: rows.filter(i => i.status !== "responded").length };
  });
  const ranked = Object.entries(t.tags).sort((a, b) => b[1] - a[1]);

  return (
    <div className={styles.stack}>
      <div className={styles.kpis}>
        <Kpi index={0} label="Feedback from residents" value={<AnimatedCounter value={t.views} />} note="Each with a stance: concern, question or support" onClick={() => go("feedback")} />
        <Kpi index={1} label="Concerns" value={<AnimatedCounter value={share(t.stance.concern, t.views)} suffix="%" />} note={`${t.stance.concern} of ${t.views} sent`} />
        <Kpi index={2} label="Questions asked" value={<AnimatedCounter value={t.asks} />} note={t.outside ? `Plus ${t.outside} the plan doesn't cover` : "Each one matched to a map"} />
        <Kpi index={3} label="Open issues" value={<AnimatedCounter value={open.length} />} note={issues.length - open.length ? `${issues.length - open.length} responded` : "None responded yet"} onClick={() => go("issues")} />
      </div>

      <div className={styles.homeGrid}>
        <Panel title="Needs attention" className={styles.attention}
          action={briefing?.ai ? <Badge tone="info" size="sm" dot icon={<Sparkles size={11} aria-hidden="true" />}>AI summary</Badge> : <Badge size="sm">From the counts</Badge>}>
          {briefing?.overview && (
            <motion.div key={briefing.overview} className={styles.summary} data-ai={briefing.ai || undefined}
              initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: motionTokens.duration.considered, ease: [...motionTokens.ease.enter] as [number, number, number, number] }}>
              <span className={styles.summaryLabel}><Sparkles size={13} aria-hidden="true" />{briefing.ai ? "Summary of every view so far, written by AI from the counts" : "Summary from the counts"}</span>
              <p className={styles.overview} lang={language}>{briefing.overview}</p>
            </motion.div>
          )}
          {loading ? <div className={styles.skeleton} /> : attention.length ? (
            <ol className={styles.attentionList}>
              {attention.map((issue, index) => (
                <motion.li key={issue.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: motionTokens.duration.considered, ease: [...motionTokens.ease.enter] as [number, number, number, number], delay: 0.15 + index * 0.07 }}>
                  <button type="button" onClick={() => go(route.page, issue.id)} aria-label={`Open Rajah ${issue.id}: ${issue.title}`}>
                    <span className={styles.rankNo}>{index + 1}</span>
                    <span className={styles.attentionBody}>
                      <span className={styles.attentionTitle} lang={language}>{issue.title}</span>
                      <span className={styles.attentionWhere}><StatusPill status={issue.status} />Rajah {issue.id}, {issue.themeLabel.toLowerCase()}, {issue.section}</span>
                      <span className={styles.attentionText} lang={language}>{issue.headline}</span>
                      <span className={styles.attentionStep} lang={language}><b>Suggested next step</b>{issue.action}</span>
                      <span className={styles.attentionMeta}>
                        <StanceBar stance={issue.stance} total={issue.views} />
                        <span><b>{stanceWords(issue.stance)}</b></span>
                        <span>{issue.asks} {issue.asks === 1 ? "question" : "questions"}</span>
                        <span>Updated {ago(issue.lastActivity).toLowerCase()}</span>
                      </span>
                    </span>
                    <ArrowRight size={18} aria-hidden="true" className={styles.chev} />
                  </button>
                </motion.li>
              ))}
            </ol>
          ) : <Empty>Nothing needs attention yet. Issues appear here as residents send feedback.</Empty>}
          <button type="button" className={styles.panelLink} onClick={() => go("issues")}>See all {issues.length} issues <ArrowRight size={14} aria-hidden="true" /></button>
        </Panel>

        <div className={styles.sideStack}>
          <LatestFeedback {...props} />
          <Panel title="Where activity is">
            <ul className={styles.bars}>
              {bySection.map(s => (
                <li key={s.section} style={{ "--share": (s.asks + s.views) / sectionTop } as CSSProperties}>
                  <span>{s.section}</span><i /><b>{s.asks + s.views}</b>
                </li>
              ))}
            </ul>
            <p className={styles.dim}>Questions and feedback per map&apos;s section.</p>
          </Panel>
          <Panel title="Language residents use">
            <div className={styles.split} role="img" aria-label={`Bahasa Melayu ${t.ms}, English ${t.en}`}>
              <i style={{ flexGrow: t.ms || 1 }} data-lang="ms" /><i style={{ flexGrow: t.en || 1 }} data-lang="en" />
            </div>
            <ul className={styles.legend}>
              <li data-lang="ms"><i />Bahasa Melayu<b>{share(t.ms, t.ms + t.en)}%</b></li>
              <li data-lang="en"><i />English<b>{share(t.en, t.ms + t.en)}%</b></li>
            </ul>
            <p className={styles.dim}>{t.ms + t.en ? "Write the next public notice in the language most residents use." : "Shown once residents ask or send feedback."}</p>
          </Panel>
        </div>
      </div>

      <div className={styles.twoCol}>
        <Panel title="By theme">
          <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead><tr><th>Theme</th><th className={styles.num}>Questions</th><th className={styles.num}>Feedback</th><th>Stance</th><th className={styles.num}>Open</th></tr></thead>
            <tbody>
              {byTheme.map(row => (
                <tr key={row.theme}>
                  <td>{themes[row.theme]?.[language] ?? row.theme}</td>
                  <td className={styles.num}>{row.asks}</td>
                  <td className={styles.num}>{row.views}</td>
                  <td><StanceBar stance={row.stance} total={row.views} /></td>
                  <td className={styles.num}>{row.open}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Panel>
        <Panel title="What residents raise most">
          {ranked.length ? (
            <ul className={styles.bars}>
              {ranked.slice(0, 7).map(([tag, n]) => (
                <li key={tag} style={{ "--share": n / ranked[0][1] } as CSSProperties}>
                  <span>{tagLabel(tag, language, pulse?.issue_tags ?? ISSUE_TAGS)}</span><i /><b>{n}</b>
                </li>
              ))}
            </ul>
          ) : <Empty>No feedback yet.</Empty>}
          <p className={styles.dim}>The AI files each piece of feedback under one topic from a fixed list of {Object.keys(ISSUE_TAGS).length}.</p>
        </Panel>
      </div>

      <DataNotes />
    </div>
  );
}

function Kpi({ label, value, note, onClick, index = 0 }: { label: string; value: ReactNode; note: string; onClick?: () => void; index?: number }) {
  const body = <><span className={styles.kpiLabel}>{label}</span><span className={styles.kpiValue}>{value}</span><span className={styles.kpiNote}>{note}</span></>;
  const enter = { initial: { opacity: 0, y: 10, filter: `blur(${motionTokens.blur.subtle}px)` }, animate: { opacity: 1, y: 0, filter: "blur(0px)" },
    transition: { duration: motionTokens.duration.considered, ease: [...motionTokens.ease.enter] as [number, number, number, number], delay: index * 0.06 } };
  return onClick ? <motion.button type="button" className={styles.kpi} onClick={onClick} {...enter}>{body}</motion.button> : <motion.div className={styles.kpi} {...enter}>{body}</motion.div>;
}

/** The limits that change how an officer should read these numbers. Mirrors README "Current limits". */
export function DataNotes() {
  return (
    <section className={styles.notes} aria-labelledby="notes-title">
      <h2 id="notes-title">How to read these numbers</h2>
      <ul>
        <li><b>Who sent it is never shown.</b> Feedback arrives with the resident&apos;s section, never their name, MyKad, phone number or address. Numbers like those typed into the words are removed, and forms are deleted after 90 days.</li>
        <li><b>Signals, not votes.</b> Resident sign-up is simulated in this demo and feedback is not tied to one person, so one resident can send feedback more than once.</li>
        <li><b>The AI can pick the wrong map.</b> Validation stops invented references, but a question can still be counted against a map that doesn&apos;t fit.</li>
        <li><b>Questions are counted, not kept.</b> Only the map and the language of a question are counted. Only feedback a resident chooses to send is kept.</li>
        <li><b>One plan, closed consultation.</b> This covers the 18 maps of one MBPJ draft, whose consultation closed on 27 Oct 2025.</li>
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------------ issues */

export function IssuesPage({ issues, go, route, language, pulse, loading }: PageProps) {
  const [view, setView] = useState("list");
  const [status, setStatus] = useState<Status | "all">("all");
  const [section, setSection] = useState("all");
  const [theme, setTheme] = useState("all");
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({ responded: true });
  const q = query.trim().toLowerCase();
  const shown = issues.filter(i =>
    (status === "all" || i.status === status) && (section === "all" || i.section === section) && (theme === "all" || i.theme === theme) &&
    (!q || `${i.id} ${i.title} ${i.themeLabel}`.toLowerCase().includes(q)));
  const labels = pulse?.issue_tags ?? ISSUE_TAGS;
  const open = (id: string) => go(route.page, id);

  return (
    <div className={styles.stack}>
      <div className={styles.toolbar}>
        <SegmentedControl label="Layout" options={[{ value: "list", label: "List" }, { value: "board", label: "Board" }]} value={view} onValueChange={setView} />
        <div className={styles.filters}>
          <select aria-label="Status" value={status} onChange={e => setStatus(e.target.value as Status | "all")}>
            <option value="all">All statuses</option>
            {STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
          <select aria-label="Section" value={section} onChange={e => setSection(e.target.value)}>
            <option value="all">All sections</option>
            {SECTIONS.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select aria-label="Theme" value={theme} onChange={e => setTheme(e.target.value)}>
            <option value="all">All themes</option>
            {Object.entries(themes).map(([key, label]) => <option key={key} value={key}>{label[language]}</option>)}
          </select>
          <input type="search" aria-label="Filter issues" placeholder="Filter by map or words" value={query} onChange={e => setQuery(e.target.value)} />
        </div>
        <span className={styles.dim}>{shown.length} of {issues.length}</span>
      </div>

      {loading ? <div className={styles.skeleton} /> : !issues.length ? (
        <Empty>No issues yet. A map becomes an issue when a resident asks about it or sends feedback on it.</Empty>
      ) : view === "list" ? (
        <div className={styles.listCard}>
          <div className={`${styles.listRow} ${styles.listHeader}`} aria-hidden="true">
            <span>Map</span><span className={styles.num}>Feedback</span><span>Where residents stand</span>
            <span>Top issue</span><span>Team</span><span>Updated</span>
          </div>
          {STATUSES.map(group => {
            const rows = shown.filter(i => i.status === group);
            if (!rows.length) return null;
            return (
              <section key={group} aria-label={STATUS_LABEL[group]}>
                <button type="button" className={styles.groupHead} aria-expanded={!collapsed[group]} onClick={() => setCollapsed(c => ({ ...c, [group]: !c[group] }))}>
                  <ChevronDown size={14} aria-hidden="true" /><StatusPill status={group} /><span className={styles.dim}>{rows.length}</span>
                </button>
                {!collapsed[group] && rows.map(i => (
                  <button key={i.id} type="button" className={styles.listRow} onClick={() => open(i.id)} aria-current={route.open === i.id ? "true" : undefined}>
                    <span className={styles.mapCell}><b lang={language}>{i.title}</b><span>Rajah {i.id}, {i.section}, {i.asks} {i.asks === 1 ? "question" : "questions"}</span></span>
                    <span className={styles.num}><b>{i.views}</b></span>
                    <span className={styles.stanceCell}>{i.views > 0 && <StanceBar stance={i.stance} total={i.views} />}<small>{i.views ? stanceWords(i.stance) : "No feedback yet"}</small></span>
                    <span>{i.tags[0] ? tagLabel(i.tags[0].tag, language, labels) : <span className={styles.dim}>None</span>}</span>
                    <span>{i.team ? TEAM_LABEL[i.team] : <span className={styles.dim}>Unassigned</span>}</span>
                    <span className={styles.dim}>{ago(i.lastActivity)}</span>
                  </button>
                ))}
              </section>
            );
          })}
          {!shown.length && <Empty>No issue matches these filters.</Empty>}
        </div>
      ) : (
        <div className={styles.board}>
          {STATUSES.map(group => {
            const rows = shown.filter(i => i.status === group);
            return (
              <section key={group} className={styles.column} aria-label={STATUS_LABEL[group]}>
                <header><StatusPill status={group} /><span className={styles.dim}>{rows.length}</span></header>
                {rows.map(i => (
                  <button key={i.id} type="button" className={styles.card} onClick={() => open(i.id)}>
                    <span className={styles.cardTop}><b>Rajah {i.id}</b><span className={styles.dim}>{i.section}</span></span>
                    <span className={styles.cardTitle}>{i.title}</span>
                    <StanceBar stance={i.stance} total={i.views} />
                    <span className={styles.cardMeta}>
                      <span>{i.views} feedback · {i.asks} questions</span>
                      {i.team && <span className={styles.teamChip}>{TEAM_LABEL[i.team]}</span>}
                    </span>
                  </button>
                ))}
                {!rows.length && <p className={styles.columnEmpty}>Nothing here</p>}
              </section>
            );
          })}
        </div>
      )}
      <p className={styles.dim}>Statuses and teams are saved in this browser only, until officer sign-in exists.</p>
    </div>
  );
}

/* -------------------------------------------------------------------- maps */

export function MapsPage({ issues, go, route, language }: PageProps) {
  const byId = new Map(issues.map(i => [i.id, i]));
  return (
    <div className={styles.stack}>
      {Object.entries(themes).map(([key, label]) => (
        <section key={key} aria-labelledby={`theme-${key}`}>
          <h2 id={`theme-${key}`} className={styles.groupTitle}>{label[language]}</h2>
          <div className={styles.mapGrid}>
            {figures.filter(f => f.theme === key).map(f => {
              const issue = byId.get(f.id);
              return (
                <button key={f.id} type="button" className={styles.mapCard} onClick={() => go(route.page, f.id)}>
                  <img src={imageUrl(f.image_preview)} alt="" loading="lazy" />
                  <span className={styles.mapCardBody}>
                    <span className={styles.cardTop}><b>Rajah {f.id}</b>{issue ? <StatusPill status={issue.status} /> : <span className={styles.dim}>Quiet</span>}</span>
                    <span className={styles.cardTitle}>{language === "ms" ? f.summary_ms : f.summary_en}</span>
                    <span className={styles.cardMeta}><span>{sectionOf(f.area)} · page {f.pdf_page}</span><span>{issue ? `${issue.asks} Q · ${issue.views} feedback` : "No activity"}</span></span>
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

/* ---------------------------------------------------------------- activity */

const KIND_LABEL = { note: "Note", status: "Status change", team: "Team change" } as const;

export function ActivityPage({ work, go, route }: PageProps) {
  const [filter, setFilter] = useState("all");
  const entries = useMemo(() => Object.entries(work.workflow)
    .flatMap(([id, w]) => w.history.map(h => ({ id, ...h })))
    .filter(e => filter === "all" || e.kind === filter)
    .sort((a, b) => b.at - a.at), [work.workflow, filter]);
  return (
    <div className={styles.stack}>
      <div className={styles.toolbar}>
        <SegmentedControl label="Show" options={[{ value: "all", label: "Everything" }, { value: "status", label: "Status" }, { value: "note", label: "Notes" }, { value: "team", label: "Teams" }]}
          value={filter} onValueChange={setFilter} />
        <Badge size="sm" tone="warning" outline>Saved in this browser only</Badge>
      </div>
      <Panel title="Activity">
        {entries.length ? (
          <ol className={styles.feed}>
            {entries.map(e => (
              <li key={`${e.id}-${e.at}-${e.kind}`} data-kind={e.kind}>
                <i aria-hidden="true" />
                <div>
                  <p><button type="button" className={styles.inlineLink} onClick={() => go(route.page, e.id)}>Rajah {e.id}</button> <span className={styles.dim}>{KIND_LABEL[e.kind]}</span></p>
                  <p className={e.kind === "note" ? styles.noteText : styles.dim}>{e.text}</p>
                </div>
                <time dateTime={new Date(e.at).toISOString()} className={styles.dim}>{stamp(e.at)}</time>
              </li>
            ))}
          </ol>
        ) : <Empty>No activity yet. Open an issue to set its status, assign a team or add a note.</Empty>}
      </Panel>
    </div>
  );
}

/* ------------------------------------------------------------------ report */

export function ReportPage({ issues, pulse, briefing, language, source }: PageProps & { source: string }) {
  const t = totals(pulse);
  const top = issues.filter(i => i.views).slice(0, 5);
  const labels = pulse?.issue_tags ?? ISSUE_TAGS;
  return (
    <div className={styles.stack}>
      <div className={`${styles.toolbar} ${styles.noPrint}`}>
        <p className={styles.dim}>A one-page summary for the planning team&apos;s response report. Print it or save it as a PDF.</p>
        <Button size="sm" onClick={() => window.print()}><Printer size={14} aria-hidden="true" />Print or save as PDF</Button>
      </div>
      <article className={styles.report} lang={language}>
        <header>
          <p className={styles.dim}>SuaraPlan council summary · {stamp(Date.now())}{source === "sample" ? " · SAMPLE DATA" : ""}</p>
          <h2>{planDocument.title}</h2>
          <p>Consultation closed on 27 Oct 2025. Feedback from SuaraPlan residents, without who sent it; signals, not a formal record of submissions.</p>
        </header>
        <dl className={styles.reportKpis}>
          <div><dt>Questions</dt><dd>{t.asks}</dd></div>
          <div><dt>Feedback</dt><dd>{t.views}</dd></div>
          <div><dt>Concerns</dt><dd>{share(t.stance.concern, t.views)}%</dd></div>
          <div><dt>Outside the plan</dt><dd>{t.outside}</dd></div>
        </dl>
        {briefing?.overview && <p className={styles.reportLead}>{briefing.overview}</p>}
        <h3>Top issues</h3>
        {top.length ? (
          <ol className={styles.reportIssues}>
            {top.map(i => (
              <li key={i.id}>
                <p><b>Rajah {i.id}</b>, {i.themeLabel}, {i.section}, page {i.page}. {i.views} feedback ({share(i.stance.concern, i.views)}% concerns), {i.asks} questions. Status: {STATUS_LABEL[i.status]}{i.team ? `, ${TEAM_LABEL[i.team]}` : ""}.</p>
                <p>{i.headline} <i>Suggested next step:</i> {i.action}</p>
                {i.tags.length > 0 && <p className={styles.dim}>Issues: {i.tags.slice(0, 3).map(x => `${tagLabel(x.tag, language, labels)} (${x.count})`).join(", ")}</p>}
              </li>
            ))}
          </ol>
        ) : <Empty>No feedback yet.</Empty>}
        <h3>Notes on the data</h3>
        <p className={styles.dim}>
          {briefing?.ai ? "Summary sentences are written by AI from the counts and the plan's own map summaries; every number, map and page comes from SuaraPlan's records. " : "Summary sentences are templates filled from the counts. "}
          Counts are signals, not votes: resident sign-up is simulated, and a question can be counted against the wrong map. Source: {planDocument.pdf}
        </p>
        {top[0] && <p className={styles.noPrint}><a href={pageLink(figure(top[0].id).pdf_page)} target="_blank" rel="noreferrer" className={styles.inlineLink}>Open the council&apos;s PDF <ExternalLink size={12} aria-hidden="true" /></a></p>}
      </article>
    </div>
  );
}

