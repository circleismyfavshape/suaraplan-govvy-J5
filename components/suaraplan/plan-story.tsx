"use client";

import { useRef, type CSSProperties, type ReactNode } from "react";
import { motion, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { Badge } from "@/components/arc/badge/badge";
import { BrandMark } from "./brand-mark";
import { LinkButton } from "./link-button";
import { figure, imageUrl, planDocument } from "./plan-records";
import styles from "./plan-story.module.css";

/**
 * A scroll-driven story: the draft plan as a frosted plastic folder. As the page scrolls, the clip comes off, the cover swings
 * open on its spine, and pages of the plan lift out one at a time while the explanation travels beside them. Scroll progress
 * becomes a few CSS custom properties (--open, --lift, --done...) and the stylesheet does the geometry, so the layout adapts
 * to phone and desktop without new code. Everything is scroll-linked; nothing runs on a timer.
 */

type Vars = Record<`--${string}`, MotionValue<number> | number | string>;
const vars = (value: Vars) => value as unknown as CSSProperties;

/** Where each beat sits along the scroll, from 0 to 1. */
const beat = {
  enter: [0.05, 0.13],
  clip: [0.12, 0.16],
  open: [0.14, 0.25],
  closeCover: [0.8, 0.88],
  home: [0.785, 0.82],
  outro: [0.86, 0.94],
};

const sheets = [
  { id: "E1.3", lift: [0.25, 0.29, 0.42, 0.46], done: [0.42, 0.46] },
  { id: "B1.1", lift: [0.47, 0.51, 0.58, 0.62], done: [0.58, 0.62] },
  { id: "C1.2", lift: [0.63, 0.67, 0.74, 0.775], done: [0.74, 0.775] },
];

const sampleTopics = [
  { label: "Zoning", value: 142 }, { label: "Roads", value: 118 }, { label: "Parks", value: 87 }, { label: "Jobs", value: 54 }, { label: "Wifi", value: 31 },
];

function Sheet({ p, index, id, lift: liftAt, done: doneAt }: { p: MotionValue<number>; index: number; id: string; lift: number[]; done: number[] }) {
  const record = figure(id);
  const lift = useTransform(p, liftAt, [0, 1, 1, 0]);
  const done = useTransform(p, [doneAt[0]!, doneAt[1]!, beat.home[0]!, beat.home[1]!], [0, 1, 1, 0]);
  // Lifted pages come to the front; finished pages stack on the open cover in the order they were read.
  const zIndex = useTransform([lift, done] as MotionValue<number>[], ([l, d]: number[]) => (l! > 0.02 ? 40 : d! > 0.02 ? 20 + index : 10 - index));
  return (
    <motion.figure className={styles.sheet} style={{ ...vars({ "--lift": lift, "--done": done, "--tilt": `${-3 + index * 2.5}deg` }), zIndex }} aria-hidden="true">
      <img src={imageUrl(record.image_preview)} alt="" loading="lazy" decoding="async" />
      <figcaption className={styles.tag}>Rajah {record.id} · page {record.pdf_page}</figcaption>
    </motion.figure>
  );
}

function Panel({ p, at, side = "side", last = false, children }: { p: MotionValue<number>; at: [number, number]; side?: "side" | "center"; last?: boolean; children: ReactNode }) {
  const [start, end] = at;
  const edge = 0.025;
  const first = start <= 0;
  const input = first ? [0, end - edge, end] : last ? [start, start + edge, 1] : [start, start + edge, end - edge, end];
  const shown = first ? [1, 1, 0] : last ? [0, 1, 1] : [0, 1, 1, 0];
  const travel = first ? [0, 0, -1] : last ? [1, 0, 0] : [1, 0, 0, -1];
  const vis = useTransform(p, input, shown);
  const y = useTransform(p, input, travel);
  const pointerEvents = useTransform(vis, v => (v > 0.6 ? "auto" : "none"));
  return (
    <motion.div className={side === "center" ? styles.center : styles.side} style={{ ...vars({ "--vis": vis, "--y": y }), pointerEvents }}>
      {children}
    </motion.div>
  );
}

function PaperClip() {
  return (
    <svg className={styles.paperClip} viewBox="0 0 24 64" aria-hidden="true">
      <defs>
        <linearGradient id="story-chrome" x1="0" x2="1">
          <stop offset="0" stopColor="#eef6f8" /><stop offset=".45" stopColor="#8ea5ae" /><stop offset=".6" stopColor="#f6fbfc" /><stop offset="1" stopColor="#6c838c" />
        </linearGradient>
      </defs>
      <path d="M8 18V50a6 6 0 0 0 12 0V10a8 8 0 0 0-16 0v42a10 10 0 0 0 20 0V22" fill="none" stroke="url(#story-chrome)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function BinderClip() {
  return (
    <svg viewBox="0 0 64 40" aria-hidden="true">
      <defs>
        <linearGradient id="story-binder" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a4248" /><stop offset=".5" stopColor="#0d1013" /><stop offset="1" stopColor="#1d2226" />
        </linearGradient>
      </defs>
      <path d="M28 13c14 0 26 1 30 7-4 6-16 7-30 7" fill="none" stroke="#d9e2e6" strokeWidth="2" strokeLinecap="round" />
      <path d="M28 15c11 0 20 1 24 5-4 4-13 5-24 5" fill="none" stroke="#8c9aa1" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M4 7h22l5 4v18l-5 4H4z" fill="url(#story-binder)" stroke="#454e55" strokeWidth=".8" />
      <path d="M7 10h17" stroke="#5c676e" strokeWidth=".8" />
    </svg>
  );
}

export function PlanStory() {
  const track = useRef<HTMLElement>(null);
  const reduced = useReducedMotion() ?? false;
  const { scrollYProgress } = useScroll({ target: track, offset: ["start start", "end end"] });
  const smooth = useSpring(scrollYProgress, { stiffness: 170, damping: 34, mass: 0.35 });
  const p = reduced ? scrollYProgress : smooth;

  const enter = useTransform(p, beat.enter, [0, 1]);
  const clip = useTransform(p, [beat.clip[0]!, beat.clip[1]!, beat.closeCover[1]!, beat.closeCover[1]! + 0.04], [0, 1, 1, 0]);
  const open = useTransform(p, [beat.open[0]!, beat.open[1]!, beat.closeCover[0]!, beat.closeCover[1]!], [0, 1, 1, 0]);
  const outro = useTransform(p, beat.outro, [0, 1]);
  const coverZ = useTransform(open, v => (v > 0.5 ? 5 : 60));
  const hint = useTransform(p, [0, 0.04], [1, 0]);
  const chart = useTransform(p, [0.64, 0.7], [0, 1]);
  const answerOne = figure("E1.3");
  const answerTwo = figure("B1.1");

  return (
    <div className={styles.scope}>
      <header className={styles.top}>
        <a className={styles.brand} href="/welcome"><BrandMark size={20} />SuaraPlan</a>
        <LinkButton href="/" size="sm">Ask a question</LinkButton>
      </header>

      <section ref={track} className={styles.track} aria-label="How SuaraPlan reads the draft plan">
        <div className={styles.stage}>
          <div className={styles.glow} aria-hidden="true" />

          <motion.div className={styles.rig} style={vars({ "--enter": enter, "--outro": outro, "--open": open, "--clip": clip, "--p": p })} aria-hidden="true">
            <div className={styles.shift}>
              <div className={styles.folder}>
                <div className={styles.back}><span className={styles.tab} /></div>
                <span className={`${styles.peek} ${styles.peekTop}`} />
                <span className={`${styles.peek} ${styles.peekSide}`} />
                {sheets.map((sheet, index) => <Sheet key={sheet.id} p={p} index={index} {...sheet} />)}

                <motion.div className={styles.cover} style={{ zIndex: coverZ }}>
                  <div className={styles.print}>
                    <span className={styles.spine} />
                    <PaperClip />
                    <div className={styles.coverHead}>
                      <span>File 19 · 51 · 51A</span>
                      <span>Draf Rancangan Kawasan Khas</span>
                      <span>Petaling Jaya · {planDocument.pages} muka surat</span>
                    </div>
                    <div className={styles.coverFoot}>
                      <span>Baca dengan teliti</span>
                      <b className={styles.wordmark}>SuaraPlan</b>
                    </div>
                  </div>
                  <span className={styles.inside} />
                  <span className={styles.sheen} />
                </motion.div>

                <div className={styles.binder}><BinderClip /></div>
              </div>
            </div>
          </motion.div>

          <Panel p={p} at={[0, 0.085]} side="center">
            <h1 className={styles.headline}>The plan for your neighbourhood is {planDocument.pages} pages long.</h1>
            <p className={styles.lede}>The council&apos;s draft for Seksyen 19, 51 and 51A, Petaling Jaya. Most residents never get past the cover.</p>
          </Panel>

          <Panel p={p} at={[0.13, 0.25]}>
            <h2 className={styles.title}>SuaraPlan opens it for you.</h2>
            <p className={styles.lede}>Ask a question and it turns to the right page of the council&apos;s own document.</p>
          </Panel>

          <Panel p={p} at={[0.25, 0.355]}>
            <h2 className={styles.title}>Ask in your own words.</h2>
            <p className={styles.bubble}>Is anything planned for the playground on Jalan 19/9?</p>
            <p className={styles.lede}>Type it or say it. No account, no forms.</p>
          </Panel>

          <Panel p={p} at={[0.355, 0.46]}>
            <h2 className={styles.title}>Get the council&apos;s own map, and the page it&apos;s on.</h2>
            <div className={styles.answer}>
              <Badge tone="success" dot size="sm">Checked record</Badge>
              <p>{answerOne.summary_en} It is Rajah {answerOne.id}, on page {answerOne.pdf_page} of the draft.</p>
            </div>
          </Panel>

          <Panel p={p} at={[0.46, 0.62]}>
            <h2 className={styles.title}>In Bahasa Melayu or English.</h2>
            <p className={styles.bubble} lang="ms">Apa cadangan untuk jalan di Seksyen 19?</p>
            <div className={styles.answer} lang="ms">
              <Badge tone="success" dot size="sm">Rekod disemak</Badge>
              <p>{answerTwo.summary_ms} Rajah {answerTwo.id}, halaman {answerTwo.pdf_page}.</p>
            </div>
          </Panel>

          <Panel p={p} at={[0.62, 0.785]}>
            <h2 className={styles.title}>The council sees what you ask about. Never what you wrote.</h2>
            <motion.div className={styles.chart} style={vars({ "--grow": chart })}>
              <div className={styles.chartHead}><span>Questions by topic</span><Badge tone="warning" size="sm">Sample numbers</Badge></div>
              {sampleTopics.map(topic => (
                <div key={topic.label} className={styles.bar} style={vars({ "--share": topic.value / sampleTopics[0]!.value })}>
                  <span>{topic.label}</span><i /><b>{topic.value}</b>
                </div>
              ))}
            </motion.div>
          </Panel>

          <Panel p={p} at={[0.85, 1]} side="center" last>
            <h2 className={styles.headline}>Every answer, checked against the plan itself.</h2>
            <div className={styles.actions}>
              <LinkButton href="/" size="lg">Ask a question</LinkButton>
              <LinkButton href="/welcome" size="lg" variant="secondary">See how it works</LinkButton>
            </div>
          </Panel>

          <motion.p className={styles.hint} style={{ opacity: hint }} aria-hidden="true">Scroll to open the plan</motion.p>
          <motion.span className={styles.progress} style={{ scaleX: p }} aria-hidden="true" />
        </div>
      </section>

      <footer className={styles.footer}>
        <span>A Govvy demo for AWS CendekiAwan 2026. Not an official MBPJ service.</span>
        <a href={planDocument.pdf} target="_blank" rel="noreferrer">Read the draft plan</a>
      </footer>
    </div>
  );
}
