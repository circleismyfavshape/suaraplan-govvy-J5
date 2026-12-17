"use client";

import { useRef, type CSSProperties, type ReactNode } from "react";
import { easeInOut, easeOut, motion, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { ChevronDown } from "lucide-react";
import { Badge } from "@/components/arc/badge/badge";
import { LinkButton } from "./link-button";
import { figure, imageUrl, planDocument } from "./plan-records";
import styles from "./plan-story.module.css";

/**
 * The landing page's opening: the council's draft plan as a clear plastic folder. Scrolling takes the clip off, swings the
 * cover open on its spine and lifts pages of the plan out one at a time while the explanation sits beside them. Then the
 * folder closes and the page carries on into the rest of the landing page.
 *
 * Scroll progress becomes CSS custom properties (--hero, --side, --open, --lift, --done...) and the stylesheet does the
 * geometry, so phone and desktop share one timeline. Every value is tied to the scroll; nothing runs on a timer.
 */

type Vars = Record<`--${string}`, MotionValue<number> | number | string>;
const vars = (value: Vars) => value as unknown as CSSProperties;
type Range = [number, number];

/** Where each beat sits along the scroll, from 0 to 1. Retime the story here. */
const beat = {
  hero: [0, 0.08] as Range,
  side: [0.06, 0.13, 0.84, 0.91],
  clip: [0.17, 0.21, 0.88, 0.92],
  open: [0.2, 0.3, 0.81, 0.89],
  home: [0.79, 0.835] as Range,
};

/** Pages that lift out. `rest` pages land on the open cover afterwards; the last one goes straight back in. */
const pages = [
  { id: "E1.3", lift: [0.31, 0.35, 0.51, 0.55], rest: [0.51, 0.56] as Range },
  { id: "B1.1", lift: [0.56, 0.6, 0.65, 0.69], rest: [0.65, 0.7] as Range },
  { id: "C1.2", lift: [0.7, 0.735, 0.765, 0.8], rest: null },
];

const sampleTopics = [
  { label: "Land use", value: 142 }, { label: "Roads", value: 118 }, { label: "Parks", value: 87 }, { label: "Jobs", value: 54 }, { label: "Wifi", value: 31 },
];

const smooth = [easeInOut, easeInOut, easeInOut];

function Page({ p, index, id, lift: liftAt, rest }: { p: MotionValue<number>; index: number; id: string; lift: number[]; rest: Range | null }) {
  const record = figure(id);
  const lift = useTransform(p, liftAt, [0, 1, 1, 0], { ease: smooth });
  const done = useTransform(p, rest ? [rest[0], rest[1], beat.home[0], beat.home[1]] : [0, 1], rest ? [0, 1, 1, 0] : [0, 0], { ease: rest ? smooth : undefined });
  // A page travelling to or from the cover rises a little mid-flight, like a hand carrying it.
  const arc = useTransform(done, [0, 0.5, 1], [0, 1, 0]);
  const zIndex = useTransform([lift, done] as MotionValue<number>[], ([l, d]: number[]) => (l! > 0.01 ? 40 : d! > 0.01 ? 20 + index : 10 - index));
  return (
    <motion.figure className={styles.page} style={{ ...vars({ "--lift": lift, "--done": done, "--arc": arc, "--tilt": `${-2.5 + index * 2}deg` }), zIndex }} aria-hidden="true">
      <img src={imageUrl(record.image_preview)} alt="" decoding="async" />
      <figcaption className={styles.tag}>Rajah {record.id} · page {record.pdf_page}</figcaption>
    </motion.figure>
  );
}

/** One beat of copy. It rises in, holds, and lifts away; each child trails the one before it slightly. */
function Beat({ p, at, place = "side", children }: { p: MotionValue<number>; at: Range; place?: "side" | "hero" | "end"; children: ReactNode }) {
  const [start, end] = at;
  const edge = 0.022;
  const first = place === "hero";
  const last = place === "end";
  const input = first ? [0, end - edge * 1.6, end] : last ? [start, start + edge * 1.6, 1] : [start, start + edge, end - edge, end];
  const shown = first ? [1, 1, 0] : last ? [0, 1, 1] : [0, 1, 1, 0];
  const travel = first ? [0, 0, -1] : last ? [1, 0, 0] : [1, 0, 0, -1];
  const ease = first || last ? [easeOut, easeOut] : [easeOut, easeInOut, easeInOut];
  const vis = useTransform(p, input, shown, { ease });
  const y = useTransform(p, input, travel, { ease });
  const pointerEvents = useTransform(vis, v => (v > 0.6 ? "auto" : "none"));
  return (
    <motion.div className={styles[place]} style={{ ...vars({ "--vis": vis, "--y": y }), pointerEvents }}>
      {children}
    </motion.div>
  );
}

function PaperClip() {
  return (
    <svg className={styles.paperClip} viewBox="0 0 24 64" aria-hidden="true">
      <defs>
        <linearGradient id="story-chrome" x1="0" x2="1">
          <stop offset="0" stopColor="#f5f8fa" /><stop offset=".45" stopColor="#97a3ab" /><stop offset=".6" stopColor="#ffffff" /><stop offset="1" stopColor="#7b8790" />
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
          <stop offset="0" stopColor="#4a535a" /><stop offset=".5" stopColor="#15191c" /><stop offset="1" stopColor="#272d31" />
        </linearGradient>
      </defs>
      <path d="M28 13c14 0 26 1 30 7-4 6-16 7-30 7" fill="none" stroke="#c9d2d7" strokeWidth="2" strokeLinecap="round" />
      <path d="M28 15c11 0 20 1 24 5-4 4-13 5-24 5" fill="none" stroke="#8d9aa1" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M4 7h22l5 4v18l-5 4H4z" fill="url(#story-binder)" stroke="#59636a" strokeWidth=".8" />
    </svg>
  );
}

export function PlanStory() {
  const track = useRef<HTMLElement>(null);
  const reduced = useReducedMotion() ?? false;
  const { scrollYProgress } = useScroll({ target: track, offset: ["start start", "end end"] });
  // A soft spring so the folder follows the scroll at reading pace instead of snapping to it.
  const eased = useSpring(scrollYProgress, { stiffness: 55, damping: 22, mass: 0.6, restDelta: 0.0001 });
  const p = reduced ? scrollYProgress : eased;

  const hero = useTransform(p, beat.hero, [1, 0], { ease: easeInOut });
  const side = useTransform(p, beat.side, [0, 1, 1, 0], { ease: smooth });
  const clip = useTransform(p, beat.clip, [0, 1, 1, 0], { ease: smooth });
  const open = useTransform(p, beat.open, [0, 1, 1, 0], { ease: smooth });
  const swing = useTransform(open, [0, 0.5, 1], [0, 1, 0]);
  const end = useTransform(p, [0.88, 0.96], [0, 1], { ease: easeInOut });
  const coverZ = useTransform(open, v => (v > 0.5 ? 5 : 60));
  const hint = useTransform(p, [0, 0.03], [1, 0]);
  const bars = useTransform(p, [0.7, 0.75], [0, 1], { ease: easeOut });
  const one = figure("E1.3");
  const two = figure("B1.1");

  return (
    <section ref={track} className={styles.track} aria-label="What SuaraPlan does">
      <div className={styles.stage}>
        <div className={styles.glow} aria-hidden="true" />

        <motion.div className={styles.rig} style={vars({ "--hero": hero, "--side": side, "--open": open, "--swing": swing, "--clip": clip, "--end": end, "--p": p })} aria-hidden="true">
          <div className={styles.shift}>
            <div className={styles.folder}>
              <div className={styles.back}><span className={styles.tab} /></div>
              <span className={`${styles.peek} ${styles.peekTop}`} />
              <span className={`${styles.peek} ${styles.peekSide}`} />
              {pages.map((page, index) => <Page key={page.id} p={p} index={index} {...page} />)}
              <motion.div className={styles.cover} style={{ zIndex: coverZ }}>
                <span className={styles.front}><span className={styles.spine} /><PaperClip /></span>
                <span className={styles.inside} />
                <span className={styles.sheen} />
              </motion.div>
              <div className={styles.binder}><BinderClip /></div>
            </div>
          </div>
        </motion.div>

        <Beat p={p} at={[0, 0.07]} place="hero">
          <h1 className={styles.display}>Understand the plan for your neighbourhood.</h1>
          <p className={styles.lede}>MBPJ has a draft plan for Seksyen 19, 51 and 51A. SuaraPlan explains it to the residents who live there, in plain Bahasa Melayu or English.</p>
          <div className={styles.actions}>
            <LinkButton href="/join" size="lg">Join as a resident</LinkButton>
            <LinkButton href="#maps" size="lg" variant="secondary">How it works</LinkButton>
          </div>
        </Beat>

        <Beat p={p} at={[0.09, 0.2]}>
          <h2 className={styles.title}>The draft plan is {planDocument.pages} pages long.</h2>
          <p className={styles.lede}>It decides what happens to the roads, parks and land around you. Most people never get past the cover.</p>
        </Beat>

        <Beat p={p} at={[0.2, 0.31]}>
          <h2 className={styles.title}>SuaraPlan opens it for you.</h2>
          <p className={styles.lede}>You ask about the plan. SuaraPlan finds the right page.</p>
        </Beat>

        <Beat p={p} at={[0.31, 0.43]}>
          <h2 className={styles.title}>Ask in your own words.</h2>
          <p className={styles.bubble}>Is anything planned for the playground on Jalan 19/9?</p>
          <p className={styles.lede}>Type or speak. Residents sign in once with their MyKad, then ask anything.</p>
        </Beat>

        <Beat p={p} at={[0.43, 0.555]}>
          <h2 className={styles.title}>See the council&apos;s own map.</h2>
          <div className={styles.answer}>
            <Badge tone="success" dot size="sm">Checked record</Badge>
            <p>{one.summary_en} You can see it in Rajah {one.id}, on page {one.pdf_page}.</p>
          </div>
          <p className={styles.note}>Every map and page number is checked against the council&apos;s PDF.</p>
        </Beat>

        <Beat p={p} at={[0.555, 0.695]}>
          <h2 className={styles.title}>In Bahasa Melayu or English.</h2>
          <p className={styles.bubble} lang="ms">Apa cadangan untuk jalan di Seksyen 19?</p>
          <div className={styles.answer} lang="ms">
            <Badge tone="success" dot size="sm">Rekod disemak</Badge>
            <p>{two.summary_ms} Rujuk Rajah {two.id}, halaman {two.pdf_page}.</p>
          </div>
        </Beat>

        <Beat p={p} at={[0.695, 0.81]}>
          <h2 className={styles.title}>The council sees what matters to you.</h2>
          <p className={styles.lede}>Your feedback goes straight to the planning team, sorted by topic. Never your name, MyKad or phone number.</p>
          <motion.div className={styles.chart} style={vars({ "--grow": bars })}>
            <div className={styles.chartHead}><span>Questions by topic</span><Badge tone="warning" size="sm">Sample numbers</Badge></div>
            {sampleTopics.map(topic => (
              <div key={topic.label} className={styles.bar} style={vars({ "--share": topic.value / sampleTopics[0]!.value })}>
                <span>{topic.label}</span><i /><b>{topic.value}</b>
              </div>
            ))}
          </motion.div>
        </Beat>

        <Beat p={p} at={[0.87, 1]} place="end">
          <h2 className={styles.display}>Your plan, in plain words.</h2>
          <p className={styles.lede}>Ask about a road, a park or the lot next door.</p>
          <div className={styles.actions}>
            <LinkButton href="/join" size="lg">Join as a resident</LinkButton>
          </div>
        </Beat>

        <motion.p className={styles.hint} style={{ opacity: hint }} aria-hidden="true">
          Scroll to open the plan <ChevronDown size={16} />
        </motion.p>
      </div>
    </section>
  );
}
