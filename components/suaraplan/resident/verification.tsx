"use client";

import { useState, type FormEvent } from "react";
import { Check, FileImage, MailCheck } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { OtpInput } from "@/components/arc/otp-input/otp-input";
import { request } from "@/app/lib/api";
import { SampleCard, demoReviewKey, sampleResident } from "../sample-application";
import { LinkButton } from "../link-button";
import styles from "./join.module.css";

export type LoginResult = { next?: "upload" | "pending" | "activate"; retry?: boolean };

async function preparePhoto(file: File) {
  if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 10 * 1024 * 1024) {
    throw new Error("Choose a JPEG or PNG photo up to 10 MB.");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 600;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Unable to prepare this photo.");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const scale = Math.min(canvas.width / bitmap.width, canvas.height / bitmap.height);
    const w = bitmap.width * scale;
    const h = bitmap.height * scale;
    ctx.drawImage(bitmap, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    return canvas.toDataURL("image/png");
  } finally {
    bitmap.close();
  }
}

type Props = { result: LoginResult; demo?: boolean; onReady: () => void; onExit: () => void };

export function Verification({ result, demo, onReady, onExit }: Props) {
  const [step, setStep] = useState(result.next);
  const [photo, setPhoto] = useState("");
  const [code, setCode] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function choose(file?: File) {
    if (!file || busy) return;
    setError("");
    setPhoto("");
    setConsent(false);
    setBusy(true);
    try {
      setPhoto(await preparePhoto(file));
    } catch {
      setError("Choose a readable JPEG or PNG photo up to 10 MB.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (step === "activate") {
        await request("activate", { code });
        onReady();
      } else {
        if (demo) sessionStorage.setItem(demoReviewKey, "pending");
        else await request("upload", { photo: photo.split(",")[1], consent });
        setPhoto("");
        setStep("pending");
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request("reissue", {});
      setCode("");
      setNotice("Check your inbox and use the latest six-digit code.");
    } catch {
      setError("Couldn’t send a code. Wait a minute, then try again or sign in again.");
    } finally {
      setBusy(false);
    }
  }

  if (step === "pending") return (
    <section className={styles.card} role="status">
      <span className={styles.bigIcon}><Check size={30} /></span>
      <header className={styles.head}>
        <h1>All set!</h1>
        <p>MyKad review can take 1–2 business days.</p>
      </header>
      {demo ? <>
        <p>This is a sample application. No document was sent. Continue as an officer to practise approval.</p>
        <LinkButton href="/council?sample=1#/reviews" size="lg">Review sample as an officer</LinkButton>
        <Button variant="ghost" onClick={onExit}>Exit demo</Button>
      </> : <>
        <p>We’ll email you when your application is approved. Sign in with your email and password, then enter the code in that email.</p>
        <LinkButton href="/sign-in" size="lg">Back to sign-in</LinkButton>
      </>}
    </section>
  );

  return (
    <form className={styles.form} onSubmit={submit}>
      {step === "activate" ? <>
        <span className={styles.bigIcon}><MailCheck size={28} /></span>
        <header className={styles.head}>
          <h1>MyKad approved</h1>
          <p>Enter the six digits from your latest approval email. If your old code contains letters, request a new one below.</p>
        </header>
        <OtpInput label="Approval code" inputMode="numeric" value={code} onChange={setCode} autoFocus />
        <Button type="button" variant="ghost" disabled={busy} onClick={resend}>Send another code</Button>
      </> : <>
        <header className={styles.head}>
          <p>{demo ? "Autofilled demo" : "Final step"}</p>
          <h1>{result.retry ? "Send a clearer photo" : "MyKad verification"}</h1>
        </header>
        {demo ? <>
          <p>{sampleResident.name} · {sampleResident.section}<br />{sampleResident.email} · {sampleResident.phone}</p>
          <SampleCard />
          <p className={styles.small}>This sample stays in your browser. It creates no account.</p>
        </> : <>
          <p>Photograph the front of your MyKad in landscape. Keep your name and photo visible. Cover your ID number, address and other details.</p>
          <label className={styles.picker}>
            {photo ? <img src={photo} alt="MyKad preview" /> : <FileImage size={28} />}
            <b>{photo ? "Choose a different photo" : "Take or choose a photo"}</b>
            <span>JPEG or PNG · Up to 10 MB</span>
            <input aria-label="MyKad photo" type="file" accept="image/jpeg,image/png" disabled={busy}
              onChange={e => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <p className={styles.disclosure}>SuaraPlan is an independent prototype. An authorised project reviewer checks this image. It stays separate from feedback and is deleted after review or scheduled for deletion after seven days. Use the demo to try it without an ID.</p>
          <label className={styles.consent}><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
            I agree to have this photo reviewed for my SuaraPlan account.
          </label>
        </>}
      </>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <Button type="submit" size="lg" loading={busy}
        disabled={step === "activate" ? code.length !== 6 : !demo && (!photo || !consent)}>
        {step === "activate" ? "Activate and sign in" : demo ? "Submit sample application" : "Submit for review"}
      </Button>
      <Button type="button" variant="ghost" disabled={busy} onClick={onExit}>{demo ? "Exit demo" : "Back to sign-in"}</Button>
    </form>
  );
}
