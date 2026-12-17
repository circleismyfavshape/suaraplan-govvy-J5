"use client";

import { useEffect, useState, type FormEvent } from "react";
import { IdCard, Check, Mail, ShieldCheck, UserRound } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { OtpInput } from "@/components/arc/otp-input/otp-input";
import { request } from "@/app/lib/api";
import { BrandMark } from "../brand-mark";
import { GoogleButton, googleSignInEnabled, takeGoogleOutcome } from "../google-sign-in";
import { ThemeSwitch } from "../theme/theme-switch";
import { enterApp } from "../sign-in-panel";
import { Verification, type LoginResult } from "./verification";
import { SECTIONS } from "./profile";
import styles from "./join.module.css";

const steps = [
  { title: "Your details", icon: UserRound },
  { title: "Your email", icon: Mail },
  { title: "Verify and set a password", icon: ShieldCheck },
  { title: "MyKad review", icon: IdCard },
];

export function JoinFlow() {
  const [formStep, setStep] = useState(0);
  const [result, setResult] = useState<LoginResult>();
  const step = result ? 3 : formStep;
  const [name, setName] = useState("");
  const [section, setSection] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const google = googleSignInEnabled();

  // A Google sign-in for an email with no account lands here, to collect the details an account needs.
  useEffect(() => {
    const outcome = takeGoogleOutcome();
    if (outcome?.message) setNotice(outcome.message);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    setNotice("");
    if (step === 0) {
      if (!/^(?:0|\+[1-9])\d{7,14}$/.test(phone.replace(/[ ()-]/g, ""))) {
        setError("Use a Malaysian number or include your country code.");
        return;
      }
      setStep(1);
      return;
    }
    setBusy(true);
    try {
      if (step === 1) {
        await request("signup", { name, section, phone, email });
        setStep(2);
      } else {
        await request("confirm", { email, code, password });
        const login = await request<LoginResult>("login", { email, password });
        setPassword("");
        setCode("");
        if (login.next) setResult(login);
        else enterApp("resident");
      }
    } catch (err) {
      setError(err instanceof TypeError ? "Check your connection and try again." : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request("resend", { email });
      setNotice("Check your inbox and spam folder for the latest code.");
    } catch {
      setError("Wait a minute before requesting another code.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.page}>
      <aside className={styles.rail}>
        <div className={styles.railTop}>
          <a href="/" className={styles.brand}><BrandMark size={22} /> SuaraPlan</a>
          <ThemeSwitch tone="on-dark" />
        </div>
        <div className={styles.railBody}>
          <h2>Join SuaraPlan</h2>
          <p>Explore the draft plan and share your views with the planning team.</p>
          <ol className={styles.steps}>
            {steps.map(({ title, icon: Icon }, index) => (
              <li key={title} data-state={index < step ? "done" : index === step ? "now" : undefined}>
                <span className={styles.stepIcon}>{index < step ? <Check size={16} /> : <Icon size={16} />}</span>{title}
              </li>
            ))}
          </ol>
        </div>
        <p className={styles.privacyNote}><ShieldCheck size={16} /> Your contact details stay separate from council feedback.</p>
      </aside>
      <main className={styles.main}>
        {result ? <div className={styles.card}>
          <Verification result={result} onReady={() => enterApp("resident")}
            onExit={() => location.replace("/sign-in")} />
        </div> : <section className={styles.card}>
          <header className={styles.head}>
            <p>Step {step + 1} of 4</p>
            <h1>{steps[step].title}</h1>
          </header>
          <form className={styles.form} onSubmit={submit}>
            {step === 0 && <>
              <Input label="Full name as on MyKad" value={name} onChange={e => setName(e.target.value)} required maxLength={60} autoComplete="name" />
              <Input label="Mobile number" type="tel" autoComplete="tel" placeholder="012-345 6789" maxLength={22} required
                value={phone} onChange={e => setPhone(e.target.value)} description="Saved as contact information. We only verify your email." />
              <label className={styles.section}>Your section
                <select required value={section} onChange={e => setSection(e.target.value)}>
                  <option value="">Select a section</option>
                  {SECTIONS.map(s => <option value={s} key={s}>{s === "Other" ? "Outside the plan area" : s}</option>)}
                </select>
              </label>
            </>}
            {step === 1 && <>
              <Input label="Email address" type="email" autoComplete="username" required maxLength={254}
                value={email} onChange={e => setEmail(e.target.value)} />
              <p className={styles.small}>We save your name, email, mobile and section in Amazon Cognito. After email verification, upload a MyKad photo for review. Allow 1–2 business days.</p>
              <p className={styles.small}>By requesting a code{google && " or continuing with Google"} you agree to our <a href="/terms" target="_blank" rel="noreferrer">terms of service</a>. Read our <a href="/privacy" target="_blank" rel="noreferrer">privacy policy</a> before continuing.</p>
            </>}
            {step === 2 && <>
              <p>Check <b>{email}</b> for a six-digit code. If this email already has an account, the code sets a new password for it.</p>
              <OtpInput label="Email code" value={code} onChange={setCode} autoFocus />
              <Button type="button" variant="ghost" disabled={busy} onClick={resend}>Resend code</Button>
              <input type="hidden" autoComplete="username" value={email} />
              <Input label="Create a password" type="password" autoComplete="new-password" required minLength={15} maxLength={128}
                value={password} onChange={e => setPassword(e.target.value)} description="At least 15 characters, without spaces. Use a unique password." />
            </>}
            {notice && <p role="status">{notice}</p>}
            {error && <p role="alert" className={styles.error}>{error}</p>}
            <Button type="submit" size="lg" loading={busy} disabled={step === 2 && code.length !== 6}>
              {["Continue", "Email me a code", "Verify and continue"][step]}
            </Button>
            {/* Google confirms the email, so this skips the emailed code and the password. MyKad review still follows. */}
            {google && step === 1 && <GoogleButton details={{ name, section, phone }} disabled={busy} onError={setError} />}
            {step > 0 && <Button type="button" variant="ghost" disabled={busy} onClick={() => {
              setError(""); setNotice(""); setCode(""); setPassword(""); setStep(step - 1);
            }}>Back</Button>}
          </form>
          <p className={styles.small}>Already have an account? <a href="/sign-in">Sign in</a></p>
        </section>}
      </main>
    </div>
  );
}
