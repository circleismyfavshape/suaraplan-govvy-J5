"use client";

import { useEffect, useState } from "react";
import { LockKeyhole, RefreshCw } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { request } from "@/app/lib/api";
import styles from "./reviews.module.css";

type Application = { id: string; name: string; section: string; submitted: number; version: string };

export function ReviewDesk() {
  const [trusted, setTrusted] = useState<boolean>();
  const [reviewKey, setReviewKey] = useState("");
  const [pin, setPin] = useState("");
  const [grant, setGrant] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    request<{ trusted: boolean }>("review-access", undefined, controller.signal)
      .then(data => setTrusted(data.trusted))
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!grant) return;
    const lock = () => setGrant("");
    const timer = setTimeout(lock, 300000);
    const hide = () => { if (document.hidden) lock(); };
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [grant]);

  if (grant) return (
    <div className={styles.view}>
      <Button variant="secondary" onClick={() => setGrant("")}>Lock private queue</Button>
      <Reviews grant={grant} />
    </div>
  );

  return (
    <form className={styles.result} onSubmit={async event => {
      event.preventDefault();
      if (busy || trusted === undefined) return;
      setBusy(true);
      setError("");
      try {
        const data = await request<{ grant: string }>("unlock", { pin, reviewKey: reviewKey.trim() });
        setTrusted(true);
        if (!document.hidden) setGrant(data.grant);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setPin("");
        setReviewKey("");
        setBusy(false);
      }
    }}>
      <LockKeyhole size={24} />
      <h2>Private review queue</h2>
      <p>The queue locks after five minutes or when you leave this tab.</p>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {trusted === undefined ? (error ? <a href="/council#/reviews" onClick={() => location.reload()}>Retry</a> : <p role="status">Checking browser…</p>) : <>
        {!trusted && <>
          <p>Use the private review key to trust this browser for 30 days, even after sign-out. Only do this on a private device.</p>
          <Input label="Review key" type="password" autoComplete="off" required value={reviewKey} onChange={e => setReviewKey(e.target.value)} />
        </>}
        <Input label="Review PIN" type="password" inputMode="numeric" autoComplete="off" required
          pattern="[0-9]{6,16}" maxLength={16} value={pin} onChange={e => setPin(e.target.value)} />
        <Button type="submit" loading={busy}>Open private queue</Button>
      </>}
    </form>
  );
}

function Reviews({ grant }: { grant: string }) {
  const [items, setItems] = useState<Application[]>([]);
  const [selected, setSelected] = useState<Application>();
  const [photo, setPhoto] = useState("");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setError("");
    request<{ items: Application[] }>("reviews", { grant }, controller.signal)
      .then(data => { if (!controller.signal.aborted) setItems(data.items); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [revision, grant]);

  function close() {
    setSelected(undefined);
    setPhoto("");
    setChecked(false);
  }

  async function open(item: Application) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const data = await request<{ photo: string }>("document", { grant, id: item.id, version: item.version });
      if (document.hidden) return;
      setPhoto(data.photo);
      setSelected(item);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function decide(decision: "approved" | "retry") {
    if (!selected || busy || (decision === "approved" && !checked)) return;
    setBusy(true);
    setError("");
    try {
      const result = await request<{ message: string }>("decision", { grant, id: selected.id, version: selected.version, checked, decision });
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
      <p className={styles.note}><LockKeyhole size={17} />Private review. Check the name, then close the image. Do not save or share it.</p>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {selected ? (
        <div className={styles.review}>
          <div className={styles.document}>
            <img src={photo} alt="Submitted MyKad for this application" />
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
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => setRevision(n => n + 1)}><RefreshCw size={14} /> Refresh</Button>
          </header>
          {busy && <p role="status">Loading…</p>}
          {!busy && !error && !items.length && <p>All caught up. No applications need review.</p>}
          {items.map(item => (
            <article key={item.id}>
              <div><b>{item.name}</b><p>{item.section}</p></div>
              <span>{new Date(item.submitted * 1000).toLocaleDateString("en-MY", { dateStyle: "medium" })}</span>
              <Button size="sm" disabled={busy} onClick={() => open(item)}>Review MyKad</Button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
