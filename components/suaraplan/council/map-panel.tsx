"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Copy, X } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { copyText } from "@/app/lib/words";
import { figure, imageUrl, themes } from "../plan-records";
import { ISSUE_TAGS } from "./sample-data";
import { briefingText, pageLink, sectionOf } from "./model";
import { plural, Quote, StanceStrip, TopicLedger, type PageProps } from "./pages";
import styles from "./council.module.css";

type PanelProps = PageProps & { id: string; onClose: () => void };

export function MapPanel({ issues, language, pulse, id, onClose }: PanelProps) {
  const panel = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState("");
  const issue = issues.find(i => i.id === id);
  const record = figure(id);

  useEffect(() => {
    const dialog = panel.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={panel} className={styles.panel} aria-labelledby="panel-title" onCancel={onClose}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={styles.panelInner}>
        <header className={styles.panelHead}>
          <div>
            <p className={styles.ref}>Rajah {record.id} · {sectionOf(record.area)} · {themes[record.theme]?.[language]}</p>
            <h2 id="panel-title" lang={language}>{language === "ms" ? record.summary_ms : record.summary_en}</h2>
          </div>
          <button type="button" className={styles.close} aria-label="Close map" onClick={onClose}><X size={19} /></button>
        </header>

        <div className={styles.panelBody}>
          <a className={styles.source} href={pageLink(record.pdf_page)} target="_blank" rel="noreferrer">
            <img src={imageUrl(record.image_preview)} alt={`Rajah ${record.id} from the draft plan`} />
            <span lang="ms">{record.caption_ms_exact}</span>
            <span className={styles.link}>Open draft plan at page {record.pdf_page} <ArrowUpRight size={16} /></span>
          </a>

          {issue ? (
            <>
              <section>
                <h3 className={styles.heading}>Resident feedback</h3>
                {issue.views ? <StanceStrip stance={issue.stance} /> : <p>No feedback yet.</p>}
                <p className={styles.quiet}>{plural(issue.asks, "chat question", "chat questions")} about this map</p>
              </section>
              <section className={styles.advice}>
                <h3>{issue.ai ? "AI summary" : "Summary from counts"}</h3>
                <p lang={language}>{issue.headline}</p>
                <h3>Suggested next step</h3>
                <p lang={language}>{issue.action}</p>
              </section>
              {issue.tags.length > 0 && (
                <section>
                  <h3 className={styles.heading}>Topics</h3>
                  <TopicLedger topics={issue.tags.map(t => [t.tag, t.count])} language={language} labels={pulse.issue_tags ?? ISSUE_TAGS} />
                </section>
              )}
              {issue.forms.length > 0 && (
                <section>
                  <h3 className={styles.heading}>What residents said</h3>
                  {issue.forms.map(form => <Quote key={form.reference} form={form} />)}
                </section>
              )}
            </>
          ) : <p className={styles.empty}>No resident activity on this map yet.</p>}
        </div>

        {issue && (
          <footer className={styles.panelFoot}>
            <Button size="sm" onClick={() => copyText(briefingText(issue, language)).then(
              () => setCopied("Briefing copied."), () => setCopied("Couldn’t copy the briefing.")
            )}>
              <Copy size={16} /> Copy for the team
            </Button>
            <span className={styles.quiet} role="status">{copied}</span>
          </footer>
        )}
      </div>
    </dialog>
  );
}
