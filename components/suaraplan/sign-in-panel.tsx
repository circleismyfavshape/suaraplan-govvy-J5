"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { OtpInput } from "@/components/arc/otp-input/otp-input";
import { Verification, type LoginResult } from "./resident/verification";
import { request } from "@/app/lib/api";
import { GoogleButton, googleSignInEnabled, takeGoogleOutcome } from "./google-sign-in";
import { LinkButton } from "./link-button";
import styles from "./sign-in-panel.module.css";

type Step = "login" | "forgot" | "recover" | "resend" | "confirm";

export function enterApp(role: "resident" | "officer") {
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel("suaraplan-auth");
    channel.postMessage("changed");
    channel.close();
  }
  location.replace(role === "officer" ? "/council" : "/ask");
}

export function SignInPanel({ officer = false }: { officer?: boolean }) {
  const [result, setResult] = useState<LoginResult>();
  const [step, setStep] = useState<Step>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Google returns residents to this page. The council form never reads the outcome: officers have no Google path.
  useEffect(() => {
    if (officer) return;
    const outcome = takeGoogleOutcome();
    if (outcome?.result) setResult(outcome.result);
    else if (outcome?.message) setError(outcome.message);
  }, [officer]);

  function change(next: Step, message = "") {
    setStep(next);
    setError("");
    setNotice(message);
    setPassword("");
    setCode("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (step === "login") {
        const login = await request<LoginResult>(officer ? "officer" : "login", { email, password });
        setPassword("");
        if (login.next) setResult(login);
        else enterApp(officer ? "officer" : "resident");
      } else if (step === "forgot" || step === "resend") {
        await request(step, { email });
        change(step === "forgot" ? "recover" : "confirm", "If this email is eligible, check your inbox and spam folder for a code.");
      } else {
        await request(step, { email, code, password });
        change("login", step === "recover" ? "Password updated. Sign in again." : "Email verified. You can sign in now.");
      }
    } catch (err) {
      setError(err instanceof TypeError ? "Check your connection and try again." : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (result) return (
    <section className={styles.panel}>
      <Verification result={result} onReady={() => enterApp("resident")}
        onExit={() => { setResult(undefined); change("login"); }} />
    </section>
  );

  const verifying = step === "confirm" || step === "recover";
  const title = {
    login: officer ? "Council sign-in" : "Welcome back",
    forgot: "Reset your password",
    recover: "Choose a new password",
    resend: "Request a new code",
    confirm: "Verify and set a password",
  }[step];

  return (
    <section className={styles.panel} aria-labelledby="sign-in-title">
      <form className={styles.form} onSubmit={submit}>
        <header className={styles.head}>
          <h1 id="sign-in-title">{title}</h1>
          {officer && <p>Use the email and password assigned by your administrator.</p>}
          {notice && <p role="status">{notice}</p>}
        </header>
        {verifying ? (
          <OtpInput label="Six-digit email code" value={code} onChange={setCode} autoFocus />
        ) : (
          <Input label={officer ? "Work email" : "Email address"} type="email" autoComplete="username" required
            value={email} maxLength={254} onChange={e => setEmail(e.target.value)} />
        )}
        {verifying && <input type="hidden" autoComplete="username" value={email} />}
        {(step === "login" || verifying) && (
          <Input label={step === "login" ? "Password" : "New password"} type="password" required
            minLength={verifying ? 15 : 1} maxLength={128}
            description={verifying ? "At least 15 characters, without spaces." : undefined}
            autoComplete={step === "login" ? "current-password" : "new-password"}
            value={password} onChange={e => setPassword(e.target.value)} />
        )}
        {error && <p className={styles.error} role="alert">{error}</p>}
        <Button type="submit" size="lg" loading={busy} disabled={verifying && code.length !== 6}>
          {step === "login" ? "Sign in" : verifying ? "Confirm" : "Email me a code"}
        </Button>
        {step !== "login" && <Button type="button" variant="ghost" onClick={() => change("login")}>Back to sign-in</Button>}
      </form>
      {step === "login" && !officer && (
        <div className={styles.actions}>
          {googleSignInEnabled() && <GoogleButton onError={setError} />}
          <Button type="button" variant="ghost" onClick={() => change("forgot")}>Forgot password?</Button>
          <Button type="button" variant="ghost" onClick={() => change("resend")}>Finish verifying my email</Button>
          <LinkButton href="/join" variant="secondary" size="lg">Create a resident account</LinkButton>
        </div>
      )}
    </section>
  );
}
