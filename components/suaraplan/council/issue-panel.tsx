"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDown, ChevronUp, Copy, ExternalLink, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import { figure, imageUrl, themes } from "../plan-records";
import { ISSUE_TAGS, STANCES } from "./sample-data";
import { ago, pageLink, sectionOf, share, stamp, STANCE_LABEL, STATUSES, STATUS_LABEL, tagLabel, TEAMS, TEAM_LABEL, type Status, type Team } from "./model";
import { StanceBar, StatusPill, type PageProps } from "./pages";
import { FormCard } from "./feedback";
import styles from "./council.module.css";

const MAX_NOTE = 500;

/** The detail panel for one map, after Stripe's object drawers: everything an officer needs to act on it, in one place. */
export function IssuePanel({ id, issues, forms, fresh, work, language, pulse, go, route, onClose }: PageProps & { id?: string; onClose: () => void }) {
  const reduced = useReducedMotion();
  const panel = useRef<HTMLElement>(null);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState(false);
  const index = issues.findIndex(i => i.id === id);
  const issue = index >= 0 ? issues[index] : undefined;
  const record = id ? figure(id) : undefined;
  const history = id ? work.workflow[id]?.history ?? [] : [];
  const labels = pulse?.issue_tags ?? ISSUE_TAGS;
  const mapForms = forms.filter(f => f.proposal_id === id);

  useEffect(() => {
    if (!id) return;
    setNote("");
    setCopied(false);
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [id, onClose]);

  const step = (by: number) => {
    if (!issues.length) return;
    const next = issues[(Math.max(index, 0) + by + issues.length) % issues.length];
    go(route.page, next.id);
  };

  function addNote(event: FormEvent) {
    event.preventDefault();
    if (!id || !note.trim()) return;
    work.addNote(id, note.trim().slice(0, MAX_NOTE));
    setNote("");
  }

  function copySummary() {
    if (!issue || !record) return;
    const lines = [
      `Rajah ${issue.id}: ${record.summary_en}`,
      `${issue.section}, page ${record.pdf_page} of the draft plan`,
      `${issue.asks} questions, ${issue.views} feedback (${STANCES.map(s => `${issue.stance[s]} ${STANCE_LABEL[s].toLowerCase()}`).join(", ")})`,
      issue.tags.length ? `Issues: ${issue.tags.map(t => `${tagLabel(t.tag, "en", labels)} (${t.count})`).join(", ")}` : "",
      `Summary: ${issue.headline}`,
      `Suggested next step: ${issue.action}`,
      `Status: ${STATUS_LABEL[issue.status]}${issue.team ? `, ${TEAM_LABEL[issue.team]}` : ""}`,
      `Source: ${pageLink(record.pdf_page)}`,
    ].filter(Boolean);
    navigator.clipboard?.writeText(lines.join("\n")).then(() => setCopied(true), () => setCopied(false));
  }

  return (
    <AnimatePresence>
      {id && record && (
        <>
          <motion.div className={styles.panelScrim} onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.aside
            ref={panel}
            tabIndex={-1}
            className={styles.drawer}
            role="dialog"
            aria-modal="true"
            aria-labelledby="drawer-title"
            initial={reduced ? { opacity: 0 } : { x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { x: 40, opacity: 0 }}
            transition={{ duration: motionTokens.duration.considered, ease: [...motionTokens.ease.enter] }}
          >
            <header className={styles.drawerHead}>
              <div>
                <p className={styles.dim}>{themes[record.theme]?.[language] ?? record.theme} · {sectionOf(record.area)}</p>
                <h2 id="drawer-title">Rajah {record.id}</h2>
              </div>
              <div className={styles.drawerNav}>
                {issue && issues.length > 1 && (
                  <>
                    <button type="button" aria-label="Previous issue" onClick={() => step(-1)}><ChevronUp size={16} /></button>
                    <button type="button" aria-label="Next issue" onClick={() => step(1)}><ChevronDown size={16} /></button>
                  </>
                )}
                <button type="button" aria-label="Close" onClick={onClose}><X size={16} /></button>
              </div>
            </header>

            <div className={styles.drawerBody}>
              <p className={styles.drawerTitle} lang={language}>{language === "ms" ? record.summary_ms : record.summary_en}</p>

              <div className={styles.fields}>
                <label>
                  <span>Status</span>
                  <select value={issue?.status ?? "new"} disabled={!issue} onChange={e => work.setStatus(record.id, e.target.value as Status)}>
                    {STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                  </select>
                </label>
                <label>
                  <span>Team</span>
                  <select value={issue?.team ?? ""} disabled={!issue} onChange={e => e.target.value && work.setTeam(record.id, e.target.value as Team)}>
                    <option value="" disabled>Unassigned</option>
                    {TEAMS.map(t => <option key={t} value={t}>{TEAM_LABEL[t]}</option>)}
                  </select>
                </label>
              </div>

              {issue ? (
                <>
                  <section className={styles.summaryBox} lang={language}>
                    <header>
                      {issue.ai ? <Badge tone="info" size="sm" dot icon={<Sparkles size={11} aria-hidden="true" />}>AI summary</Badge> : <Badge size="sm">From the counts</Badge>}
                    </header>
                    <p>{issue.headline}</p>
                    <p className={styles.nextStep}><b>Suggested next step</b>{issue.action}</p>
                  </section>

                  <dl className={styles.facts}>
                    <div><dt>Questions</dt><dd>{issue.asks}</dd></div>
                    <div><dt>Feedback</dt><dd>{issue.views}</dd></div>
                    <div><dt>Concerns</dt><dd>{share(issue.stance.concern, issue.views)}%</dd></div>
                    <div><dt>Last activity</dt><dd>{ago(issue.lastActivity)}</dd></div>
                  </dl>

                  <section aria-labelledby="stance-h">
                    <h3 id="stance-h" className={styles.subhead}>Where residents stand</h3>
                    <StanceBar stance={issue.stance} total={issue.views} wide />
                    <ul className={styles.legend}>
                      {STANCES.map(s => <li key={s} data-stance={s}><i />{STANCE_LABEL[s]}<b>{issue.stance[s]}</b></li>)}
                    </ul>
                  </section>

                  {issue.tags.length > 0 && (
                    <section aria-labelledby="tags-h">
                      <h3 id="tags-h" className={styles.subhead}>What residents raise</h3>
                      <ul className={styles.tagList}>
                        {issue.tags.map(t => <li key={t.tag}>{tagLabel(t.tag, language, labels)}<b>{t.count}</b></li>)}
                      </ul>
                    </section>
                  )}
                </>
              ) : (
                <p className={styles.empty}>No questions or feedback on this map yet.</p>
              )}

              {mapForms.length > 0 && (
                <section aria-labelledby="forms-h">
                  <h3 id="forms-h" className={styles.subhead}>Feedback from residents <span className={styles.dim}>{mapForms.length}</span></h3>
                  <div className={styles.formList}>
                    {mapForms.map(form => <FormCard key={form.reference} form={form} language={language} fresh={fresh.has(form.reference)} showMap={false} />)}
                  </div>
                </section>
              )}

              <section aria-labelledby="source-h">
                <h3 id="source-h" className={styles.subhead}>Source</h3>
                <a className={styles.source} href={pageLink(record.pdf_page)} target="_blank" rel="noreferrer">
                  <img src={imageUrl(record.image_preview)} alt={`Rajah ${record.id} from the draft plan`} />
                  <span>
                    <span>{record.caption_ms_exact}</span>
                    <span className={styles.inlineLink}>Page {record.pdf_page} of the draft plan <ExternalLink size={12} aria-hidden="true" /></span>
                  </span>
                </a>
              </section>

              {issue && (
                <section aria-labelledby="notes-h">
                  <h3 id="notes-h" className={styles.subhead}>Notes and history <Badge size="sm" tone="warning" outline>This browser only</Badge></h3>
                  <form className={styles.noteForm} onSubmit={addNote}>
                    <textarea value={note} maxLength={MAX_NOTE} rows={3} aria-label="Add a note" placeholder="Add a note for the team, for example what to explain at the next public session."
                      onChange={e => setNote(e.target.value)} />
                    <div><small className={styles.dim}>{note.length} of {MAX_NOTE}</small><Button type="submit" size="sm" disabled={!note.trim()}>Add note</Button></div>
                  </form>
                  {history.length ? (
                    <ol className={styles.feed}>
                      {history.map(h => (
                        <li key={`${h.at}-${h.kind}`} data-kind={h.kind}>
                          <i aria-hidden="true" />
                          <p className={h.kind === "note" ? styles.noteText : styles.dim}>{h.text}</p>
                          <time dateTime={new Date(h.at).toISOString()} className={styles.dim}>{stamp(h.at)}</time>
                        </li>
                      ))}
                    </ol>
                  ) : <p className={styles.dim}>No notes yet.</p>}
                </section>
              )}
            </div>

            {issue && (
              <footer className={styles.drawerFoot}>
                <Button size="sm" variant="secondary" onClick={copySummary}><Copy size={14} aria-hidden="true" />{copied ? "Copied" : "Copy summary"}</Button>
                {issue.status !== "responded" && <Button size="sm" onClick={() => work.setStatus(record.id, nextStatus(issue.status))}>Mark {STATUS_LABEL[nextStatus(issue.status)].toLowerCase()}</Button>}
                <StatusPill status={issue.status} />
              </footer>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

const nextStatus = (status: Status): Status => STATUSES[Math.min(STATUSES.indexOf(status) + 1, STATUSES.length - 1)];
