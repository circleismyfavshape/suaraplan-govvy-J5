"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  animate, AnimatePresence, motion, useInView, useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue,
} from "motion/react";
import { ArrowRight, Mic } from "lucide-react";
import { Badge } from "@/components/arc/badge/badge";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import { LinkButton } from "../link-button";
import { BrandMark } from "../brand-mark";
import { figure, figures, imageUrl, themes } from "../plan-records";
import styles from "./sections.module.css";

/*
 * The landing page after the folder story. Each section shows one idea with the plan's own material: the 18 checked maps,
 * what a resident can do, what the council sees, and why the answers can be trusted. Scroll drives the large moves; small
 * loops run only while a card is on screen, and everything holds still under reduced motion.
 */

type Vars = Record<`--${string}`, MotionValue<number> | MotionValue<string> | number | string>;
const vars = (value: Vars) => value as unknown as CSSProperties;
const themeKeys = Object.keys(themes);

/* ------------------------------------------------------------------ map wall */

/** All 18 maps as a tilted wall that settles flat as you scroll, then lights up one theme at a time. */
export function MapWall() {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const p = useSpring(scrollYProgress, { stiffness: 60, damping: 22, mass: 0.6, restDelta: 0.0005 });
  const tiltX = useTransform(p, [0, 0.28], reduced ? [0, 0] : [58, 14]);
  const tiltZ = useTransform(p, [0, 0.28], reduced ? [0, 0] : [-22, -7]);
  const scale = useTransform(p, [0, 0.28], reduced ? [1, 1] : [0.78, 1]);
  const lift = useTransform(p, [0, 0.28], reduced ? [0, 0] : [140, 0]);
  const [active, setActive] = useState(-1);
  useMotionValueEvent(scrollYProgress, "change", value => {
    const next = value < 0.3 ? -1 : Math.min(themeKeys.length - 1, Math.floor(((value - 0.3) / 0.62) * themeKeys.length));
    setActive(current => (current === next ? current : next));
  });
  const theme = themeKeys[active];

  return (
    <section ref={ref} id="maps" className={styles.wall} aria-labelledby="maps-title">
      <div className={styles.wallSticky}>
        <div className={styles.wallCopy}>
          <h2 id="maps-title" className={styles.display}>Every map in the plan. Each one checked.</h2>
          <p className={styles.lede}>
            SuaraPlan only answers from the {figures.length} proposal maps in MBPJ&apos;s draft, each checked against the council&apos;s PDF,
            page by page.
          </p>
          <ul className={styles.themeList}>
            {themeKeys.map((key, index) => {
              const count = figures.filter(f => f.theme === key).length;
              return (
                <li key={key} data-active={index === active || undefined}>
                  <span>{themes[key].en}</span>
                  <small>{count} {count === 1 ? "map" : "maps"}</small>
                </li>
              );
            })}
          </ul>
        </div>
        <div className={styles.wallStage} aria-hidden="true">
          <motion.div className={styles.wallPlane} style={vars({ "--tx": tiltX, "--tz": tiltZ, "--s": scale, "--lift": lift })}>
            {figures.map((f, index) => (
              <figure key={f.id} className={styles.tile} data-on={!theme || f.theme === theme || undefined} style={{ "--i": index } as CSSProperties}>
                <img src={imageUrl(f.image_preview)} alt="" loading="lazy" decoding="async" />
                <figcaption>{f.id}<span>page {f.pdf_page}</span></figcaption>
              </figure>
            ))}
          </motion.div>
        </div>
      </div>
    </section>
  );
}

/* --------------------------------------------------------------------- bento */

/** Starts a loop only while its card is on screen, and never under reduced motion. */
function useLoop(ref: React.RefObject<Element | null>, every: number, steps: number) {
  const inView = useInView(ref, { amount: 0.5 });
  const reduced = useReducedMotion();
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!inView || reduced) return;
    const timer = setInterval(() => setStep(s => (s + 1) % steps), every);
    return () => clearInterval(timer);
  }, [inView, reduced, every, steps]);
  return { step, inView, reduced };
}

const ASKS = [
  { lang: "BM", text: "Ada apa-apa dirancang untuk taman permainan di Jalan 19/9?" },
  { lang: "EN", text: "Is anything planned for the playground on Jalan 19/9?" },
];

function LanguageCard() {
  const ref = useRef<HTMLDivElement>(null);
  const { step } = useLoop(ref, 5000, ASKS.length);
  const record = figure("E1.3");
  const ask = ASKS[step];
  return (
    <div ref={ref} className={`${styles.card} ${styles.wide}`}>
      <header>
        <h3>Ask in Bahasa Melayu or English.</h3>
        <p>Or mix them. Either way you land on the same map.</p>
      </header>
      <div className={styles.askDemo}>
        <div className={styles.askBar}>
          <span className={styles.lang}>{ask.lang}</span>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={ask.text} className={styles.askText}
              initial={{ opacity: 0, y: 12, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -12, filter: "blur(6px)" }}
              transition={{ duration: 0.7, ease: [...motionTokens.ease.enter] }}>
              {ask.text}
            </motion.span>
          </AnimatePresence>
        </div>
        <svg className={styles.joiner} viewBox="0 0 40 40" aria-hidden="true"><path d="M20 2v36M10 28l10 10 10-10" /></svg>
        <div className={styles.found}>
          <img src={imageUrl(record.image_preview)} alt="" />
          <div>
            <Badge tone="success" size="sm" dot>Checked record</Badge>
            <b>Rajah {record.id}, page {record.pdf_page}</b>
            <span>{record.summary_en}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function VoiceCard() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.5 });
  return (
    <div ref={ref} className={styles.card} data-playing={inView || undefined}>
      <header>
        <h3>Or just say it.</h3>
        <p>Tap the mic and ask out loud.</p>
      </header>
      <div className={styles.voice} aria-hidden="true">
        <span className={styles.mic}><Mic size={22} /></span>
        <span className={styles.wave}>{Array.from({ length: 24 }, (_, i) => <i key={i} style={{ "--i": i } as CSSProperties} />)}</span>
      </div>
    </div>
  );
}

/** A resident's feedback: what identifies them is blacked out, what they said goes to the council. */
const SPOKEN: Array<{ text: string; hide?: boolean; topic?: boolean }> = [
  { text: "I'm", hide: true }, { text: "Aisyah,", hide: true }, { text: "012-345", hide: true }, { text: "6789.", hide: true },
  { text: "The" }, { text: "traffic", topic: true }, { text: "at" }, { text: "the" }, { text: "junction" }, { text: "worries" }, { text: "me." },
];

function PrivacyCard() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.6, once: true });
  const reduced = useReducedMotion();
  const on = inView || reduced;
  let hidden = 0;
  return (
    <div ref={ref} className={styles.card}>
      <header>
        <h3>The council hears you, never who you are.</h3>
        <p>Your name, MyKad, phone and address stay with you.</p>
      </header>
      <p className={styles.redact} aria-label="A resident's feedback reaches the council without their name or phone number.">
        {SPOKEN.map((word, index) => (
          <span key={index} className={word.hide ? styles.gone : word.topic ? styles.keep : undefined} data-on={on || undefined}
            style={{ "--d": `${reduced ? 0 : 0.6 + (word.hide ? hidden++ : 0) * 0.2}s` } as CSSProperties} aria-hidden="true">
            {word.text}
          </span>
        ))}
      </p>
      <motion.span className={styles.counted} initial={false} animate={on ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 8, scale: 0.96 }}
        transition={{ delay: reduced ? 0 : 2.2, ...motionTokens.spring.smooth }} aria-hidden="true">
        A resident of Seksyen 19 <b>Traffic</b>
      </motion.span>
    </div>
  );
}

function FollowUpCard() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.6, once: true });
  const reduced = useReducedMotion();
  const on = inView || reduced;
  const record = figure("E1.3");
  const bubble = (delay: number) => ({
    initial: false as const,
    animate: on ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 14, scale: 0.97 },
    transition: { delay: reduced ? 0 : delay, ...motionTokens.spring.smooth },
  });
  return (
    <div ref={ref} className={`${styles.card} ${styles.wide}`}>
      <header>
        <h3>Then follow up in plain words.</h3>
        <p>Ask it to explain more simply. The map and page stay with the answer.</p>
      </header>
      <div className={styles.chat}>
        <motion.p className={styles.me} {...bubble(0.3)}>Explain it more simply</motion.p>
        <motion.div className={styles.them} {...bubble(1.5)}>
          <BrandMark size={16} />
          <p>This map is the council&apos;s proposal for the playground on Jalan 19/9 in Seksyen 19. You can see it on page {record.pdf_page}.</p>
        </motion.div>
        <motion.p className={styles.me} {...bubble(2.9)}>How do I give feedback on it?</motion.p>
      </div>
    </div>
  );
}

export function ResidentBento() {
  return (
    <section id="residents" className={styles.section} aria-labelledby="residents-title">
      <Head id="residents-title" title="Made for the people who live there." lede="Residents sign in once with their MyKad. After that, no forms and no planning words." />
      <div className={styles.bento}>
        <LanguageCard />
        <VoiceCard />
        <PrivacyCard />
        <FollowUpCard />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- council reveal */

function Count({ to, on, suffix = "" }: { to: number; on: boolean; suffix?: string }) {
  const [value, setValue] = useState(0);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!on) return;
    if (reduced) return setValue(to);
    const controls = animate(0, to, { duration: 2.2, ease: [...motionTokens.ease.enter], onUpdate: v => setValue(Math.round(v)) });
    return () => controls.stop();
  }, [on, to, reduced]);
  return <>{value}{suffix}</>;
}

const SAMPLE_ISSUES = [
  { id: "B1.3", concern: 10, question: 0, support: 2, step: "Address the concern about traffic at the next public session." },
  { id: "E1.3", concern: 4, question: 2, support: 3, step: "Address the concern about parking in the response report." },
  { id: "H1.2", concern: 2, question: 4, support: 0, step: "Publish a plain explanation, starting with public transport." },
];

export function CouncilReveal() {
  const ref = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const on = useInView(frame, { amount: 0.4, once: true }) || Boolean(reduced);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "center center"] });
  const p = useSpring(scrollYProgress, { stiffness: 60, damping: 22, mass: 0.6 });
  const rotate = useTransform(p, [0, 1], reduced ? [0, 0] : [32, 0]);
  const scale = useTransform(p, [0, 1], reduced ? [1, 1] : [0.86, 1]);
  const y = useTransform(p, [0, 1], reduced ? [0, 0] : [120, 0]);

  return (
    <section ref={ref} id="council" className={`${styles.section} ${styles.council}`} aria-labelledby="council-title">
      <Head id="council-title" title="For the planning team, the whole picture." lede="Feedback arrives live, filed against its map and topic. The council view ranks what residents raise most, suggests a next step and shows every resident's feedback, without who sent it." center />
      <div className={styles.frameStage}>
        <motion.div ref={frame} className={styles.frame} style={vars({ "--rx": rotate, "--s": scale, "--y": y })} aria-label="Preview of the council view with sample numbers" role="img">
          <div className={styles.chrome}><i /><i /><i /><span>Council view</span><Badge size="sm">Sample numbers</Badge></div>
          <div className={styles.app}>
            <aside>
              <span className={styles.appBrand}><BrandMark size={14} /> SuaraPlan</span>
              {["Overview", "Issues", "Maps", "Activity", "Report"].map((item, i) => <span key={item} data-on={i === 0 || undefined}>{item}</span>)}
            </aside>
            <div className={styles.appMain}>
              <div className={styles.kpis}>
                <div><small>Feedback from residents</small><b><Count to={32} on={on} /></b></div>
                <div><small>Concerns</small><b><Count to={50} on={on} suffix="%" /></b></div>
                <div><small>Open issues</small><b><Count to={5} on={on} /></b></div>
              </div>
              <div className={styles.attention}>
                <h4>Needs attention</h4>
                {SAMPLE_ISSUES.map((issue, index) => {
                  const record = figure(issue.id);
                  const total = issue.concern + issue.question + issue.support;
                  return (
                    <motion.div key={issue.id} className={styles.issue} initial={false}
                      animate={on ? { opacity: 1, x: 0 } : { opacity: 0, x: 24 }} transition={{ delay: reduced ? 0 : 0.7 + index * 0.3, ...motionTokens.spring.smooth }}>
                      <span className={styles.rank}>{index + 1}</span>
                      <div>
                        <b>{record.summary_en}</b>
                        <p>{issue.step}</p>
                        <span className={styles.stance}>
                          {(["concern", "question", "support"] as const).map(s => issue[s] > 0 && (
                            <motion.i key={s} data-stance={s} initial={false} animate={{ flexGrow: on ? issue[s] / total : 0.001 }}
                              transition={{ delay: reduced ? 0 : 1.1 + index * 0.3, duration: 1.2, ease: [...motionTokens.ease.enter] }} />
                          ))}
                        </span>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </div>
        </motion.div>
      </div>
      <div className={styles.councilFoot}>
        <LinkButton href="/council" variant="secondary" size="lg">Open the council view <ArrowRight size={16} aria-hidden="true" /></LinkButton>
        <p>Public preview. Officer sign-in would come with a real rollout.</p>
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- trust words */

const TRUST = "The AI picks the map. It never writes the reference. Every caption, page number and link comes from records checked against the council's own PDF, so what you read is what the council published.";

function Word({ p, at, children }: { p: MotionValue<number>; at: [number, number]; children: ReactNode }) {
  const opacity = useTransform(p, at, [0.16, 1]);
  return <motion.span style={{ opacity }}>{children}</motion.span>;
}

export function TrustStatement() {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.35"] });
  const words = TRUST.split(" ");
  return (
    <section ref={ref} id="trust" className={styles.trust} aria-label="Why you can trust the answers">
      <p className={styles.trustText}>
        {reduced ? TRUST : words.map((word, i) => (
          <Word key={i} p={scrollYProgress} at={[i / words.length, (i + 1) / words.length]}>{word}{i < words.length - 1 ? " " : ""}</Word>
        ))}
      </p>
      <ul className={styles.trustFacts}>
        <li><b>{figures.length}</b> maps, checked against the PDF</li>
        <li><b>0</b> names or messages stored</li>
        <li><b>2</b> languages, one answer</li>
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------------- closing */

const ROWS = [
  ["Is anything planned for the playground on Jalan 19/9?", "Jalan mana yang akan dinaik taraf di Seksyen 51A?", "Will there be public wifi in Seksyen 19?", "Apa cadangan untuk kawasan stesen?", "What is the land next to my house zoned for?"],
  ["Adakah taman di Seksyen 19 akan diubah?", "Where are the new roads in Section 51A?", "Ada wifi awam dekat rumah saya?", "What is planned around the hospital?", "Boleh terangkan peta ini dengan mudah?"],
];

export function Closing() {
  return (
    <section className={styles.closing} aria-labelledby="closing-title">
      <div className={styles.marquee} aria-hidden="true">
        {ROWS.map((row, r) => (
          <div key={r} className={styles.track} data-reverse={r === 1 || undefined}>
            {[...row, ...row].map((q, i) => <span key={i}>{q}</span>)}
          </div>
        ))}
      </div>
      <div className={styles.closingBody}>
        <h2 id="closing-title" className={styles.display}>Ask about the lot next door.</h2>
        <p className={styles.lede}>SuaraPlan shows you the council&apos;s own map, and the page it is on.</p>
        <div className={styles.actions}>
          <LinkButton href="/join" size="lg">Join as a resident <ArrowRight size={16} aria-hidden="true" /></LinkButton>
          <LinkButton href="/council" variant="secondary" size="lg">Open the council view</LinkButton>
        </div>
        <p className={styles.small}>Free for residents of Seksyen 19, 51 and 51A, who sign in once with their MyKad. A historical example: the consultation closed on 27 October 2025.</p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------- shared */

function Head({ id, title, lede, center = false }: { id: string; title: string; lede: string; center?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.6, once: true });
  const reduced = useReducedMotion();
  return (
    <motion.div ref={ref} className={`${styles.head} ${center ? styles.center : ""}`} initial={false}
      animate={inView || reduced ? { opacity: 1, y: 0, filter: "blur(0px)" } : { opacity: 0, y: 24, filter: "blur(8px)" }}
      transition={{ duration: 1, ease: [...motionTokens.ease.enter] }}>
      <h2 id={id} className={styles.display}>{title}</h2>
      <p className={styles.lede}>{lede}</p>
    </motion.div>
  );
}
