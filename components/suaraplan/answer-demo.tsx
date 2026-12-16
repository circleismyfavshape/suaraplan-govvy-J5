"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, FileText } from "lucide-react";
import { Badge } from "@/components/arc/badge/badge";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { TextReveal } from "@/components/arc/text-reveal/text-reveal";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import { BrandMark } from "./brand-mark";
import { figure, imageUrl, type Language } from "./plan-records";
import styles from "./answer-demo.module.css";

/** Sample questions. Every answer is built from the checked record, so nothing here is guessed. */
const examples = [
  { id: "E1.3", topic: { en: "Playground, Jalan 19/9", ms: "Taman permainan, Jalan 19/9" },
    question: { en: "Is anything planned for the playground on Jalan 19/9?", ms: "Ada rancangan untuk taman permainan di Jalan 19/9?" } },
  { id: "B1.1", topic: { en: "Roads, Seksyen 19", ms: "Jalan, Seksyen 19" },
    question: { en: "What is proposed for the roads in Seksyen 19?", ms: "Apa cadangan untuk jalan di Seksyen 19?" } },
  { id: "C1.2", topic: { en: "Public wifi, Seksyen 51", ms: "Wifi awam, Seksyen 51" },
    question: { en: "Will Seksyen 51 get public wifi?", ms: "Adakah Seksyen 51 akan dapat wifi awam?" } },
];

const copy = {
  en: { checked: "Checked record", page: "Page", printed: "printed", open: "Open the page", try: "Try another question",
    answer: (summary: string, id: string, page: number) => `${summary} It is Rajah ${id}, on page ${page} of the draft plan.` },
  ms: { checked: "Rekod disemak", page: "Halaman", printed: "bercetak", open: "Buka halaman", try: "Cuba soalan lain",
    answer: (summary: string, id: string, page: number) => `${summary} Ia ialah Rajah ${id}, di halaman ${page} draf rancangan.` },
};

export function AnswerDemo() {
  const reduced = useReducedMotion() ?? false;
  const [lang, setLang] = useState<Language>("en");
  const [index, setIndex] = useState(0);
  const example = examples[index]!;
  const record = figure(example.id);
  const words = copy[lang];
  const summary = lang === "en" ? record.summary_en : record.summary_ms;
  const key = `${example.id}-${lang}`;
  const rise = reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : { initial: { opacity: 0, y: 10, filter: `blur(${motionTokens.blur.soft}px)` }, animate: { opacity: 1, y: 0, filter: "blur(0px)" }, exit: { opacity: 0, y: -6, filter: `blur(${motionTokens.blur.subtle}px)` } };

  return (
    <div className={styles.stage}>
      <section className={styles.device} aria-label="Example answer" lang={lang === "ms" ? "ms" : "en"}>
        <header className={styles.bar}>
          <span className={styles.brand}><BrandMark size={18} />SuaraPlan</span>
          <SegmentedControl label="Answer language" value={lang} onValueChange={value => setLang(value as Language)}
            options={[{ value: "en", label: "English" }, { value: "ms", label: "BM" }]} />
        </header>

        <motion.div className={styles.thread} layout={!reduced} transition={motionTokens.spring.smooth}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div key={key} className={styles.turn} {...rise} transition={{ duration: motionTokens.duration.considered, ease: [...motionTokens.ease.enter] }}>
              <p className={styles.question}>{example.question[lang]}</p>
              <div className={styles.answer}>
                <Badge tone="success" dot size="sm">{words.checked}</Badge>
                <TextReveal as="p" className={styles.answerText} text={words.answer(summary, record.id, record.pdf_page)} delay={0.15} />
                <a className={styles.source} href={record.page_link} target="_blank" rel="noreferrer">
                  <img src={imageUrl(record.image_preview)} alt="" width={88} height={66} />
                  <span className={styles.sourceText}>
                    <span lang="ms" className={styles.caption}>{record.caption_ms_exact.replace("|", ".")}</span>
                    <span className={styles.page}><FileText size={13} aria-hidden="true" />{words.page} {record.pdf_page} ({words.printed} {record.printed_page_label})</span>
                  </span>
                  <ArrowUpRight className={styles.out} size={16} aria-label={words.open} />
                </a>
              </div>
            </motion.div>
          </AnimatePresence>
        </motion.div>
      </section>

      <div className={styles.examples} role="group" aria-label={words.try}>
        {examples.map((item, position) => (
          <button key={item.id} type="button" className={styles.example} aria-pressed={position === index} onClick={() => setIndex(position)}>
            {item.topic[lang]}
          </button>
        ))}
      </div>
    </div>
  );
}
