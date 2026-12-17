"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, Mic, X } from "lucide-react";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import { BrandMark } from "../brand-mark";
import { figure, imageUrl, themes } from "../plan-records";
import { profileStore, useProfile } from "./profile";
import styles from "./practice.module.css";

/*
 * The practice run: a resident's first two minutes, played out on the plan's real records. It shows what to type, what
 * to check in an answer, how to ask for a plainer explanation and what adding a view does. Nothing here calls the API.
 */

const OPEN = "suaraplan:practice";
export const openPractice = () => window.dispatchEvent(new Event(OPEN));

const record = figure("E1.3");
const QUESTION = "Taman permainan di Jalan 19/9 akan dibaiki ke?";

type Scene = { title: string; body: string; look: string[]; stage: (props: { reduced: boolean }) => ReactNode };

const SCENES: Scene[] = [
  {
    title: "Ask in your own words",
    body: "Type, or tap Speak and say it. Bahasa Melayu, English or a mix of both all work.",
    look: ["Name the street, place or worry, like traffic at a junction.", "One topic at a time gets the most exact map."],
    stage: AskStage,
  },
  {
    title: "Check it found the right map",
    body: "Every answer is a page from the council's own plan. Check three things before you read on.",
    look: ["Is it your street or area? If not, ask again with the street name.", "The page number, so you can find it in the PDF.", "Checked record: the words come from the plan, not from AI."],
    stage: SheetStage,
  },
  {
    title: "Ask it to explain more simply",
    body: "Planning words are hard. Ask for a plainer explanation, or ask what something means.",
    look: ["The map and page stay attached to the answer, so you can always check it."],
    stage: ExplainStage,
  },
  {
    title: "Send your feedback",
    body: "Say if you support it, have a concern or have a question, then say why in your own words.",
    look: ["The council reads your words and sees your section.", "Never your name, MyKad, phone number or address."],
    stage: ViewStage,
  },
  {
    title: "The council sees it",
    body: "MBPJ's planning team sees which issues residents raise most on each map, with a suggested next step, and reads each resident's feedback.",
    look: ["Your feedback shows up in the council view as soon as you send it.", "In this demo the consultation is a historical example."],
    stage: CouncilStage,
  },
];

export function Practice() {
  const profile = useProfile();
  const reduced = useReducedMotion() ?? false;
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const show = () => { setIndex(0); setOpen(true); };
    window.addEventListener(OPEN, show);
    return () => window.removeEventListener(OPEN, show);
  }, []);
  // Straight after sign-up, or until the resident has seen it once.
  useEffect(() => {
    if (profile && (!profile.practiced || new URLSearchParams(location.search).has("welcome"))) setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.firstName]);

  const close = useCallback(() => {
    setOpen(false);
    profileStore.update({ practiced: true });
    if (location.search.includes("welcome")) history.replaceState(null, "", location.pathname + location.hash);
  }, []);
  const go = useCallback((to: number) => {
    if (to < 0) return;
    if (to >= SCENES.length) {
      close();
      document.getElementById("ask")?.scrollIntoView({ block: "start" });
      window.setTimeout(() => document.getElementById("input")?.focus({ preventScroll: true }), 400);
      return;
    }
    setDirection(to > index ? 1 : -1);
    setIndex(to);
  }, [index, close]);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") go(index + 1);
      if (e.key === "ArrowLeft") go(index - 1);
    };
    document.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    dialog.current?.focus();
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = ""; };
  }, [open, index, go, close]);

  const scene = SCENES[index];
  const Stage = scene.stage;
  return (
    <AnimatePresence>
      {open && (
        <motion.div className={styles.backdrop} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
          <motion.div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="practice-title" className={styles.dialog}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 30, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={reduced ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
            transition={motionTokens.spring.smooth}>
            <button type="button" className={styles.close} onClick={close} aria-label="Close the practice run"><X size={18} /></button>

            <div className={styles.copy}>
              <p className={styles.kicker}><BrandMark size={16} /> Practice run{profile ? ` for ${profile.firstName}` : ""}</p>
              <div className={styles.progress} aria-hidden="true">
                {SCENES.map((s, i) => <i key={s.title} data-state={i < index ? "done" : i === index ? "now" : undefined} />)}
              </div>
              <AnimatePresence mode="wait" initial={false} custom={direction}>
                <motion.div key={index} className={styles.text} custom={direction}
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8, filter: "blur(4px)" }} transition={{ duration: 0.3, ease: [...motionTokens.ease.enter] }}>
                  <span className={styles.stepNo}>Step {index + 1} of {SCENES.length}</span>
                  <h2 id="practice-title">{scene.title}</h2>
                  <p>{scene.body}</p>
                  <h3>What to look for</h3>
                  <ul>{scene.look.map(l => <li key={l}><Check size={16} aria-hidden="true" />{l}</li>)}</ul>
                </motion.div>
              </AnimatePresence>
              <div className={styles.nav}>
                <button type="button" className={styles.backButton} onClick={() => go(index - 1)} disabled={index === 0}><ArrowLeft size={16} aria-hidden="true" /> Back</button>
                <button type="button" className={styles.next} onClick={() => go(index + 1)}>
                  {index === SCENES.length - 1 ? "Ask my first question" : "Next"} <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
              {index === 0 && <button type="button" className={styles.skip} onClick={close}>Skip, I know how it works</button>}
            </div>

            <div className={styles.stage} aria-hidden="true">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={index} className={styles.stageInner}
                  initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, rotateX: 8 }} animate={{ opacity: 1, scale: 1, rotateX: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.98 }} transition={{ duration: 0.45, ease: [...motionTokens.ease.enter] }}>
                  <Stage reduced={reduced} />
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------- stages */

/** Types text out letter by letter, or shows it at once under reduced motion. */
function useTyped(text: string, reduced: boolean, delay = 400, speed = 38) {
  const [shown, setShown] = useState(reduced ? text : "");
  useEffect(() => {
    if (reduced) return setShown(text);
    setShown("");
    let i = 0;
    let timer = window.setTimeout(function tick() {
      i += 1;
      setShown(text.slice(0, i));
      if (i < text.length) timer = window.setTimeout(tick, speed);
    }, delay);
    return () => clearTimeout(timer);
  }, [text, reduced, delay, speed]);
  return shown;
}

function AskStage({ reduced }: { reduced: boolean }) {
  const typed = useTyped(QUESTION, reduced, 700);
  const done = typed === QUESTION;
  return (
    <div className={styles.phone}>
      <div className={styles.phoneTop}><BrandMark size={14} /> Ask about the plan</div>
      <p className={styles.botLine}>What would you like to know about the plan for Seksyen 19, 51 and 51A?</p>
      <div className={styles.langs}><span data-on>BM</span><span>English</span></div>
      <div className={styles.composer}>
        <span className={styles.typed}>{typed}<i className={styles.caret} data-off={done || undefined} /></span>
        <span className={styles.micButton} data-live={!done || undefined}><Mic size={16} /></span>
        <span className={styles.sendButton} data-ready={done || undefined}>Send</span>
      </div>
    </div>
  );
}

function SheetStage({ reduced }: { reduced: boolean }) {
  const [shown, setShown] = useState(reduced ? 3 : 0);
  useEffect(() => {
    if (reduced) return;
    const timers = [1, 2, 3].map(n => window.setTimeout(() => setShown(n), 500 + n * 700));
    return () => timers.forEach(clearTimeout);
  }, [reduced]);
  return (
    <div className={styles.sheet} style={{ "--c": "var(--tone-green)" } as React.CSSProperties}>
      <div className={styles.sheetHead}>
        <span className={styles.topic}><i />{themes[record.theme].en} <small>{record.area}</small></span>
        <span className={styles.pageTab} data-callout={shown >= 2 || undefined}>Page {record.pdf_page}<Callout n={2} on={shown >= 2}>The page in the council&apos;s PDF</Callout></span>
      </div>
      <h4 data-callout={shown >= 1 || undefined}>{record.summary_en}<Callout n={1} on={shown >= 1}>Is this your street?</Callout></h4>
      <img src={imageUrl(record.image_preview)} alt="" />
      <span className={styles.checked} data-callout={shown >= 3 || undefined}><Check size={13} /> Checked record, Rajah {record.id}<Callout n={3} on={shown >= 3} below>From the plan, not AI</Callout></span>
    </div>
  );
}

function Callout({ n, on, below, children }: { n: number; on: boolean; below?: boolean; children: ReactNode }) {
  return (
    <motion.span className={styles.callout} data-below={below || undefined} initial={false} animate={on ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0, scale: 0.8, y: 6 }} transition={motionTokens.spring.snappy}>
      <b>{n}</b>{children}
    </motion.span>
  );
}

function ExplainStage({ reduced }: { reduced: boolean }) {
  const step = useSequence(reduced, [300, 1300, 2000]);
  return (
    <div className={styles.phone}>
      <div className={styles.phoneTop}><BrandMark size={14} /> Rajah {record.id}, page {record.pdf_page}</div>
      <Bubble me on={step >= 1}>Terangkan dengan mudah</Bubble>
      <Bubble on={step >= 2}>
        <b>Ringkasnya:</b> majlis mencadangkan taman permainan di Jalan 19/9 dinaik taraf.
        <ul><li>Kawasan permainan kanak-kanak</li><li>Ruang senaman untuk warga emas</li><li>Gazebo</li></ul>
      </Bubble>
      <motion.div className={styles.source} initial={false} animate={step >= 3 ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}>
        <img src={imageUrl(record.image_preview)} alt="" /><span><b>Rajah {record.id}</b> Page {record.pdf_page}</span>
      </motion.div>
    </div>
  );
}

function ViewStage({ reduced }: { reduced: boolean }) {
  const step = useSequence(reduced, [700, 1500, 3200, 4000]);
  const typed = useTyped(step >= 2 ? "Parking dekat taman ni dah penuh waktu petang." : "", reduced, 0, 30);
  return (
    <div className={styles.viewCard}>
      <h4>Feedback on Rajah {record.id}</h4>
      <div className={styles.stances}>
        {["Support", "Concern", "Question"].map(s => <span key={s} data-on={(s === "Concern" && step >= 1) || undefined}>{s}</span>)}
      </div>
      <div className={styles.sentence}>{typed || <span className={styles.placeholder}>Your feedback, in your own words</span>}</div>
      <span className={styles.addButton} data-pressed={step >= 3 || undefined}>Send to the council</span>
      <AnimatePresence>
        {step >= 4 && (
          <motion.div className={styles.counted} initial={{ opacity: 0, y: 10, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={motionTokens.spring.smooth}>
            <span className={styles.chip}>Sent as <b>a resident of Seksyen 19</b>, filed under <b>Parking</b></span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function CouncilStage({ reduced }: { reduced: boolean }) {
  const step = useSequence(reduced, [600, 1600]);
  const views = step >= 2 ? 10 : 9;
  return (
    <div className={styles.councilCard}>
      <div className={styles.councilTop}><span><BrandMark size={14} /> Council view</span><small>Sample numbers</small></div>
      <div className={styles.councilRow} data-hot={step >= 2 || undefined}>
        <img src={imageUrl(record.image_preview)} alt="" />
        <div>
          <b>{record.summary_en}</b>
          <span className={styles.bars}><i style={{ flexGrow: 4 + (step >= 2 ? 1 : 0) }} data-s="concern" /><i style={{ flexGrow: 2 }} data-s="question" /><i style={{ flexGrow: 3 }} data-s="support" /></span>
          <small>Parking, green space, cost</small>
        </div>
        <motion.span key={views} className={styles.views} initial={reduced ? false : { y: -12, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>{views}<small>views</small></motion.span>
      </div>
      <motion.p className={styles.suggest} initial={false} animate={step >= 1 ? { opacity: 1 } : { opacity: 0 }}>Suggested next step: address the concern about parking in the response report.</motion.p>
    </div>
  );
}

function Bubble({ me, on, children }: { me?: boolean; on: boolean; children: ReactNode }) {
  return (
    <motion.div className={me ? styles.me : styles.them} initial={false} animate={on ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 12, scale: 0.97 }} transition={motionTokens.spring.smooth}>
      {children}
    </motion.div>
  );
}

/** Counts up through the given delays (ms), so a stage can reveal its parts in order. */
function useSequence(reduced: boolean, delays: number[]) {
  const [step, setStep] = useState(reduced ? delays.length : 0);
  useEffect(() => {
    if (reduced) return;
    const timers = delays.map((ms, i) => window.setTimeout(() => setStep(i + 1), ms));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);
  return step;
}
