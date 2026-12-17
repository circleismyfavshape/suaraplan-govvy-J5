"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import { copyText } from "@/app/lib/words";
import { figure, imageUrl, themes } from "../plan-records";
import { ISSUE_TAGS } from "./sample-data";
import { briefingText, pageLink, sectionOf } from "./model";
import { plural, Quote, StanceStrip, stanceWords, TopicLedger, type PageProps } from "./pages";
import styles from "./council.module.css";

/**
 * One map, everything an officer needs to pass it on: the summary, where residents stand, what they raise, their
 * own words and the plan's page. "Copy for the team" puts all of it into plain text for an email or a minute.
 */
export function MapPanel({ issues, language, pulse, route, onClose }: PageProps & { onClose: () => void }) {
  const reduced = useReducedMotion();
  const panel = useRef<HTMLElement>(null);
  const [copied, setCopied] = useState("");
  const id = route.open;
  const issue = issues.find(i => i.id === id);
  const record = id ? figure(id) : undefined;

  useEffect(() => {
    if (!id) return;
    setCopied("");
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [id, onClose]);

  return (
    <AnimatePresence>
      {id && record && (
        <>
          <motion.div className={styles.panelScrim} onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.aside ref={panel} tabIndex={-1} className={styles.panel} role="dialog" aria-modal="true" aria-labelledby="panel-title"
            initial={reduced ? { opacity: 0 } : { x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={reduced ? { opacity: 0 } : { x: 40, opacity: 0 }}
            transition={{ duration: motionTokens.duration.considered, ease: [...motionTokens.ease.enter] }}>
            <header className={styles.panelHead}>
              <div>
                <p className={styles.ref}>Rajah {record.id}, {themes[record.theme]?.[language] ?? record.theme}, {sectionOf(record.area)}</p>
                <h2 id="panel-title" lang={language}>{language === "ms" ? record.summary_ms : record.summary_en}</h2>
              </div>
              <button type="button" className={styles.close} aria-label="Close" onClick={onClose}><X size={18} /></button>
            </header>

            <div className={styles.panelBody}>
              {issue ? (
                <>
                  <section>
                    <p className={styles.panelLead} lang={language}>{issue.headline}</p>
                    <p><b>Suggested next step:</b> {issue.action}</p>
                    <p className={styles.quiet}>{issue.ai ? "Written by AI from the counts." : "Written from the counts."}</p>
                  </section>
                  <section aria-labelledby="stand-h">
                    <h3 id="stand-h" className={styles.heading}>Where residents stand</h3>
                    {issue.views ? <StanceStrip stance={issue.stance} /> : <p className={styles.quiet}>{stanceWords(issue.stance)}.</p>}
                    {issue.asks > 0 && <p className={styles.quiet}>{plural(issue.asks, "question", "questions")} asked about this map.</p>}
                  </section>
                  {issue.tags.length > 0 && (
                    <section aria-labelledby="raise-h">
                      <h3 id="raise-h" className={styles.heading}>What they raise</h3>
                      <TopicLedger topics={issue.tags.map(t => [t.tag, t.count])} language={language} labels={pulse?.issue_tags ?? ISSUE_TAGS} />
                    </section>
                  )}
                  {issue.forms.length > 0 && (
                    <section aria-labelledby="said-h">
                      <h3 id="said-h" className={styles.heading}>What residents said</h3>
                      {issue.forms.map(form => <Quote key={form.reference} form={form} />)}
                    </section>
                  )}
                </>
              ) : (
                <p className={styles.panelLead}>Nothing from residents on this map yet.</p>
              )}

              <section aria-labelledby="source-h">
                <h3 id="source-h" className={styles.heading}>In the plan</h3>
                <a className={styles.source} href={pageLink(record.pdf_page)} target="_blank" rel="noreferrer">
                  <img src={imageUrl(record.image_preview)} alt={`Rajah ${record.id} from the draft plan`} />
                  <span lang="ms">{record.caption_ms_exact}</span>
                  <span className={styles.link}>Open page {record.pdf_page} of the draft plan</span>
                </a>
              </section>
            </div>

            {issue && (
              <footer className={styles.panelFoot}>
                <Button size="sm" onClick={() => copyText(briefingText(issue, language)).then(() => setCopied("Copied. Paste it into an email or a minute."), () => setCopied("Couldn't copy."))}>
                  Copy for the team
                </Button>
                <span className={styles.quiet} role="status">{copied}</span>
              </footer>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
