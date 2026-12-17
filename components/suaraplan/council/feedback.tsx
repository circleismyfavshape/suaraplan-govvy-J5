"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, MessageSquareText, ShieldCheck, X } from "lucide-react";
import type { FeedbackForm, Language } from "@/app/lib/plan";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import { figure } from "../plan-records";
import { ISSUE_TAGS, STANCES } from "./sample-data";
import { ago, SECTIONS, stamp, STANCE_LABEL, tagLabel } from "./model";
import type { PageProps } from "./pages";
import styles from "./council.module.css";

/*
 * Residents' feedback as officers read it. Each form arrives with the map, stance, topic, section and the resident's
 * words. It never carries a name, MyKad, phone number or address: those stay in the resident's browser, and the
 * Lambda removes numbers like them from the words before saving.
 */

const enter = (index: number) => ({
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: motionTokens.duration.considered, ease: [...motionTokens.ease.enter] as [number, number, number, number], delay: Math.min(index, 8) * 0.04 },
});

/** One resident's feedback. */
export function FormCard({ form, language, fresh, onOpen, showMap = true }: {
  form: FeedbackForm; language: Language; fresh?: boolean; onOpen?: (id: string) => void; showMap?: boolean;
}) {
  const record = figure(form.proposal_id);
  return (
    <article className={styles.form} data-fresh={fresh || undefined}>
      <header className={styles.formHead}>
        <span className={styles.stancePill} data-stance={form.stance}><i aria-hidden="true" />{STANCE_LABEL[form.stance]}</span>
        <span>A resident of <b>{form.section || "the plan area"}</b></span>
        {fresh && <span className={styles.newTag}>New</span>}
        <time className={styles.dim} dateTime={new Date(form.created * 1000).toISOString()} title={stamp(form.created * 1000)}>{ago(form.created * 1000)}</time>
      </header>
      <p className={styles.formText} lang={form.language}>{form.statement}</p>
      <footer className={styles.formMeta}>
        {showMap && (onOpen
          ? <button type="button" className={styles.inlineLink} onClick={() => onOpen(form.proposal_id)}>Rajah {form.proposal_id}: {language === "ms" ? record.summary_ms : record.summary_en}</button>
          : <span>Rajah {form.proposal_id}</span>)}
        <span className={styles.topicChip}>{tagLabel(form.tag, language)}</span>
        <span className={styles.dim}>{form.language === "ms" ? "Bahasa Melayu" : "English"} · {form.reference}</span>
      </footer>
    </article>
  );
}

/** What residents can and can't be identified by, said once wherever forms are listed. */
export function PrivacyLine() {
  return (
    <p className={styles.privacyLine}>
      <ShieldCheck size={15} aria-hidden="true" />
      <span>Residents verify who they are when they sign up, so feedback comes from people who live here. You see what they said and their section, never their name, MyKad, phone number or address.</span>
    </p>
  );
}

/** Every form residents have sent, newest first, with filters. */
export function FeedbackPage({ forms, fresh, language, go, route, loading }: PageProps) {
  const [stance, setStance] = useState("all");
  const [section, setSection] = useState("all");
  const [topic, setTopic] = useState("all");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = forms.filter(f =>
    (stance === "all" || f.stance === stance) && (section === "all" || f.section === section) && (topic === "all" || f.tag === topic) &&
    (!q || `${f.statement} ${f.proposal_id} ${f.reference}`.toLowerCase().includes(q)));
  const topics = Object.keys(ISSUE_TAGS).filter(tag => forms.some(f => f.tag === tag));

  return (
    <div className={styles.stack}>
      <PrivacyLine />
      <div className={styles.toolbar}>
        <div className={styles.filters}>
          <select aria-label="Stance" value={stance} onChange={e => setStance(e.target.value)}>
            <option value="all">Every stance</option>
            {STANCES.map(s => <option key={s} value={s}>{STANCE_LABEL[s]}</option>)}
          </select>
          <select aria-label="Section" value={section} onChange={e => setSection(e.target.value)}>
            <option value="all">All sections</option>
            {SECTIONS.slice(0, 3).map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select aria-label="Topic" value={topic} onChange={e => setTopic(e.target.value)}>
            <option value="all">All topics</option>
            {topics.map(t => <option key={t} value={t}>{tagLabel(t, language)}</option>)}
          </select>
          <input type="search" aria-label="Search feedback" placeholder="Search the words or a map" value={query} onChange={e => setQuery(e.target.value)} />
        </div>
        <span className={styles.dim}>{shown.length} of {forms.length}</span>
      </div>
      {loading ? <div className={styles.skeleton} /> : !forms.length ? (
        <p className={styles.empty}>No feedback yet. When a resident sends feedback from the app, it appears here within seconds.</p>
      ) : shown.length ? (
        <div className={styles.formList}>
          {shown.map((form, index) => (
            <motion.div key={form.reference} {...enter(index)}>
              <FormCard form={form} language={language} fresh={fresh.has(form.reference)} onOpen={id => go(route.page, id)} />
            </motion.div>
          ))}
        </div>
      ) : <p className={styles.empty}>No feedback matches these filters.</p>}
    </div>
  );
}

/** The newest few forms, for the overview. */
export function LatestFeedback({ forms, fresh, language, go, route }: PageProps) {
  return (
    <section className={styles.panel} aria-label="Latest feedback">
      <header className={styles.panelHead}><h2>Latest feedback</h2><span className={styles.dim}>{forms.length} in total</span></header>
      {forms.length ? (
        <div className={styles.formList}>
          {forms.slice(0, 3).map((form, index) => (
            <motion.div key={form.reference} {...enter(index)}>
              <FormCard form={form} language={language} fresh={fresh.has(form.reference)} onOpen={id => go(route.page, id)} />
            </motion.div>
          ))}
        </div>
      ) : <p className={styles.empty}>No feedback yet. It appears here as residents send it.</p>}
      {forms.length > 3 && <button type="button" className={styles.panelLink} onClick={() => go("feedback")}>Read all {forms.length} <ArrowRight size={14} aria-hidden="true" /></button>}
    </section>
  );
}

/** A quiet notice when new feedback arrives while the view is open. */
export function NewFeedbackToast({ form, onOpen, onClose }: { form?: FeedbackForm; onOpen: () => void; onClose: () => void }) {
  return (
    <AnimatePresence>
      {form && (
        <motion.div key={form.reference} className={styles.toast} role="status"
          initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }}
          transition={{ duration: motionTokens.duration.considered, ease: [...motionTokens.ease.enter] }}>
          <MessageSquareText size={18} aria-hidden="true" />
          <button type="button" onClick={onOpen}>
            <b>New feedback on Rajah {form.proposal_id}</b>
            <span>{STANCE_LABEL[form.stance]} from a resident of {form.section || "the plan area"}</span>
          </button>
          <button type="button" className={styles.toastClose} aria-label="Dismiss" onClick={onClose}><X size={14} /></button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
