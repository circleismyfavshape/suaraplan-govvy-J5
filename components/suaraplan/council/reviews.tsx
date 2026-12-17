"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, LockKeyhole, RefreshCw } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { request } from "@/app/lib/api";
import { demoReviewKey, SampleCard, sampleResident, type Decision } from "../sample-application";
import { TryDemo } from "../sign-in-panel";
import styles from "./reviews.module.css";

type Application = { id: string; name: string; section: string; submitted: number; version: string };
const example = { ...sampleResident, id: "demo", submitted: 0, version: "example" };

function DemoResult({ approved, reset }: { approved: boolean; reset: () => void }) {
  return (
    <div className={styles.result} role="status">
      <CheckCircle2 size={32} />
      <h2>{approved ? "Sample application approved" : "New photo requested"}</h2>
      {approved && <>
        <div className={styles.mail}>
          <small>Approval email preview · No email sent</small>
          <h3>Your SuaraPlan account is approved</h3>
          <p>Hi Aisyah, your MyKad review is complete. Sign in to SuaraPlan and enter your final email code to activate your account.</p>
        </div>
        <TryDemo />
      </>}
      <Button variant="ghost" onClick={reset}>Reset sample application</Button>
    </div>
  );
}

export function ReviewDesk({ preview }: { preview: boolean }) {
  const [key, setKey] = useState("");
  const [demo, setDemo] = useState(preview);
  const [input, setInput] = useState("");

  useEffect(() => {
    if (!key) return;
    const lock = () => setKey("");
    const timer = setTimeout(lock, 5 * 60 * 1000);
    const hide = () => { if (document.hidden) lock(); };
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [key]);

  if (demo || key) return (
    <div className={styles.view}>
      {!preview && <Button variant="secondary" onClick={() => { setKey(""); setDemo(false); }}>
        {demo ? "Exit sample review" : "Lock private queue"}
      </Button>}
      <Reviews demo={demo} reviewKey={key} />
    </div>
  );

  return (
    <form className={styles.result} onSubmit={event => {
      event.preventDefault();
      setKey(input.trim());
      setInput("");
    }}>
      <LockKeyhole size={24} />
      <h2>Private review queue</h2>
      <p>Enter the separate review key to access resident photos. The queue locks when you leave this tab or after five minutes.</p>
      <Input label="Review key" type="password" autoComplete="off" required value={input} onChange={event => setInput(event.target.value)} />
      <Button type="submit" disabled={!input.trim()}>Open private queue</Button>
      <Button type="button" variant="secondary" onClick={() => { setInput(""); setDemo(true); }}>Try a sample review</Button>
    </form>
  );
}

function Reviews({ demo, reviewKey }: { demo: boolean; reviewKey: string }) {
  const [items, setItems] = useState<Application[]>(demo ? [example] : []);
  const [selected, setSelected] = useState<Application>();
  const [photo, setPhoto] = useState("");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const [sample, setSample] = useState<Decision>("pending");

  useEffect(() => {
    if (demo) {
      const saved = sessionStorage.getItem(demoReviewKey);
      if (saved === "approved" || saved === "retry") setSample(saved);
      return;
    }
    const controller = new AbortController();
    setBusy(true);
    setError("");
    request<{ items: Application[] }>("reviews", { reviewKey }, controller.signal)
      .then(data => { if (!controller.signal.aborted) setItems(data.items); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [demo, revision, reviewKey]);

  function close() {
    setSelected(undefined);
    setPhoto("");
    setChecked(false);
  }

  useEffect(() => {
    const hide = () => { if (document.hidden && !demo) close(); };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [demo]);

  async function open(item: Application) {
    setError("");
    setNotice("");
    if (demo) return setSelected(item);
    setBusy(true);
    try {
      const data = await request<{ photo: string }>("document", { reviewKey, id: item.id, version: item.version });
      if (document.hidden) return;
      setPhoto(data.photo);
      setSelected(item);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function simulate(state: Decision) {
    sessionStorage.setItem(demoReviewKey, state);
    setSample(state);
    close();
  }

  async function decide(decision: "approved" | "retry") {
    if (!selected || busy || (decision === "approved" && !checked)) return;
    if (demo) return simulate(decision);
    setBusy(true);
    setError("");
    try {
      const result = await request<{ message: string }>("decision", { reviewKey, id: selected.id, version: selected.version, checked, decision });
      setNotice(result.message);
      close();
      setRevision(n => n + 1);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.view} aria-label="MyKad applications">
      <p className={styles.note}><LockKeyhole size={17} />{demo
        ? "Sample application only. Decisions here cannot affect a resident or send an email."
        : "Private review. Check the name, then close the image. Do not save or share it."}</p>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {demo && sample !== "pending" ? (
        <DemoResult approved={sample === "approved"} reset={() => simulate("pending")} />
      ) : selected ? (
        <div className={styles.review}>
          <div className={styles.document}>
            {demo ? <SampleCard /> : <img src={photo} alt="Submitted MyKad for this application" />}
          </div>
          <div className={styles.details}>
            <small>Awaiting review</small>
            <h2>{selected.name}</h2>
            <p>{selected.section}</p>
            <label><input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} />
              I checked the photo and the applicant’s name matches the MyKad.
            </label>
            <Button disabled={!checked || busy} onClick={() => decide("approved")}>Approve resident</Button>
            <Button variant="secondary" disabled={busy} onClick={() => decide("retry")}>Request another photo</Button>
            <Button variant="ghost" disabled={busy} onClick={close}>Back to queue</Button>
          </div>
        </div>
      ) : (
        <div className={styles.queue}>
          <header>
            <h2>Awaiting review {busy ? "" : "· " + items.length}</h2>
            {!demo && <Button variant="secondary" size="sm" disabled={busy} onClick={() => setRevision(n => n + 1)}><RefreshCw size={14} /> Refresh</Button>}
          </header>
          {busy && <p role="status">Loading…</p>}
          {!busy && !error && !items.length && <p>All caught up. No applications need review.</p>}
          {items.map(item => (
            <article key={item.id}>
              <div><b>{item.name}</b><p>{item.section}</p></div>
              <span>{demo ? "Sample resident" : new Date(item.submitted * 1000).toLocaleDateString("en-MY", { dateStyle: "medium" })}</span>
              <Button size="sm" disabled={busy} onClick={() => open(item)}>Review MyKad</Button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
