"use client";

import { useState, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check } from "lucide-react";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { OtpInput } from "@/components/arc/otp-input/otp-input";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import { LinkButton } from "./link-button";
import styles from "./sign-in-panel.module.css";

type Role = "resident" | "officer";
type Step = "email" | "code" | "done";

/** Design preview only: nothing is sent and no account exists. The real council sign-in is an open decision (milestone M1). */
const PREVIEW_CODE = "123456";
const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());

export function SignInPanel() {
  const reduced = useReducedMotion() ?? false;
  const [role, setRole] = useState<Role>("officer");
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string>();
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string>();
  const [sending, setSending] = useState(false);
  const [direction, setDirection] = useState(1);

  const go = (next: Step, towards = 1) => { setDirection(towards); setStep(next); };

  const sendCode = (event: FormEvent) => {
    event.preventDefault();
    if (!isEmail(email)) { setEmailError("Enter an email address like name@example.gov.my."); return; }
    setEmailError(undefined);
    setSending(true);
    window.setTimeout(() => { setSending(false); setCode(""); setCodeError(undefined); go("code"); }, 700);
  };

  const checkCode = (value: string) => {
    setCode(value);
    if (value.length < 6) { setCodeError(undefined); return; }
    if (value === PREVIEW_CODE) go("done");
    else setCodeError("That code doesn't match. Check the latest email and try again.");
  };

  const slide = {
    initial: (d: number) => reduced ? { opacity: 0 } : { opacity: 0, x: d * 24, filter: `blur(${motionTokens.blur.soft}px)` },
    animate: { opacity: 1, x: 0, filter: "blur(0px)" },
    exit: (d: number) => reduced ? { opacity: 0 } : { opacity: 0, x: d * -16, filter: `blur(${motionTokens.blur.subtle}px)` },
  };
  const view = role === "resident" ? "resident" : step;

  return (
    <motion.section className={styles.panel} layout={!reduced} transition={motionTokens.spring.smooth} aria-labelledby="sign-in-title">
      <SegmentedControl fullWidth label="I am a" value={role} onValueChange={value => { setRole(value as Role); setDirection(value === "resident" ? -1 : 1); }}
        options={[{ value: "resident", label: "Resident" }, { value: "officer", label: "Council officer" }]} />

      <AnimatePresence mode="popLayout" initial={false} custom={direction}>
        <motion.div key={view} className={styles.step} custom={direction} variants={slide} initial="initial" animate="animate" exit="exit"
          transition={{ x: motionTokens.spring.smooth, opacity: { duration: motionTokens.duration.standard, ease: [...motionTokens.ease.enter] }, filter: { duration: motionTokens.duration.standard } }}>

          {view === "resident" && <>
            <header className={styles.head}>
              <h1 id="sign-in-title">Residents join with their MyKad</h1>
              <p>A two-minute check shows you live in Seksyen 19, 51 or 51A. In this demo it is simulated: nothing you enter leaves your browser.</p>
            </header>
            <div className={styles.actions}>
              <LinkButton href="/join" size="lg">Join as a resident</LinkButton>
              <LinkButton href="/ask" size="lg" variant="ghost">Already joined on this device</LinkButton>
            </div>
          </>}

          {view === "email" && <form className={styles.form} onSubmit={sendCode} noValidate>
            <header className={styles.head}>
              <h1 id="sign-in-title">Sign in to the council view</h1>
              <p>For the planning team. We&apos;ll email you a 6-digit code.</p>
            </header>
            <Input label="Work email" type="email" autoComplete="email" inputMode="email" placeholder="name@example.gov.my"
              value={email} onChange={event => { setEmail(event.target.value); if (emailError) setEmailError(undefined); }}
              error={emailError} description="Design preview: no email is sent." />
            <Button type="submit" size="lg" loading={sending} className={styles.wide}>Email me a code</Button>
          </form>}

          {view === "code" && <div className={styles.form}>
            <header className={styles.head}>
              <h1 id="sign-in-title">Check your email</h1>
              <p>We sent a code to <strong>{email.trim()}</strong>. In this preview the code is {PREVIEW_CODE}.</p>
            </header>
            <OtpInput label="6-digit code" value={code} onChange={checkCode} error={codeError} autoFocus />
            <Button variant="ghost" onClick={() => go("email", -1)}>Use a different email</Button>
          </div>}

          {view === "done" && <div className={styles.form}>
            <motion.span className={styles.tick} initial={reduced ? false : { scale: .6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={motionTokens.spring.snappy}>
              <Check size={22} aria-hidden="true" />
            </motion.span>
            <header className={styles.head}>
              <h1 id="sign-in-title">You&apos;re signed in</h1>
              <p>This is a preview: no account was checked. Turn on Officer tools in the council view to post updates.</p>
            </header>
            <div className={styles.actions}>
              <LinkButton href="/council" size="lg">Open the council view</LinkButton>
              <Button variant="ghost" size="lg" onClick={() => { setEmail(""); go("email", -1); }}>Sign out</Button>
            </div>
          </div>}
        </motion.div>
      </AnimatePresence>
    </motion.section>
  );
}
