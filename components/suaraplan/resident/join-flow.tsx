"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, Camera, Check, CreditCard, Home, IdCard, ShieldCheck, Smartphone, Sparkles } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { OtpInput } from "@/components/arc/otp-input/otp-input";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { Badge } from "@/components/arc/badge/badge";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import { BrandMark } from "../brand-mark";
import { figures } from "../plan-records";
import { checkMyKad, formatMyKad, profileStore, SAMPLE_RESIDENT, SECTIONS, useProfile, type Section } from "./profile";
import styles from "./join.module.css";

/*
 * Resident sign-up, simulated end to end. Each step checks its own input in the browser; nothing is sent. The MyKad
 * number and both photos are dropped when the flow ends, and only the first name, section and a verified flag are kept.
 */

type Step = "intro" | "phone" | "code" | "address" | "mykad" | "photos" | "checking" | "done";
const RAIL: Array<{ step: Step[]; label: string; icon: ReactNode }> = [
  { step: ["phone", "code"], label: "Phone", icon: <Smartphone size={16} /> },
  { step: ["address"], label: "Address", icon: <Home size={16} /> },
  { step: ["mykad"], label: "MyKad", icon: <CreditCard size={16} /> },
  { step: ["photos", "checking"], label: "Photo check", icon: <Camera size={16} /> },
  { step: ["done"], label: "Verified", icon: <ShieldCheck size={16} /> },
];
const ORDER: Step[] = ["intro", "phone", "code", "address", "mykad", "photos", "checking", "done"];
const DEMO_CODE = "246810";

type Photo = { url: string; sample?: boolean } | null;

export function JoinFlow() {
  const reduced = useReducedMotion() ?? false;
  const existing = useProfile();
  const [step, setStep] = useState<Step>("intro");
  const [direction, setDirection] = useState(1);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [street, setStreet] = useState("");
  const [section, setSection] = useState<Section>("Seksyen 19");
  const [postcode, setPostcode] = useState("");
  const [mykad, setMykad] = useState("");
  const [card, setCard] = useState<Photo>(null);
  const [selfie, setSelfie] = useState<Photo>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [sending, setSending] = useState(false);
  const autoplay = useRef(false);

  // Photos stay in memory as object URLs; let them go when replaced or when the page closes.
  useEffect(() => () => { if (card && !card.sample) URL.revokeObjectURL(card.url); }, [card]);
  useEffect(() => () => { if (selfie && !selfie.sample) URL.revokeObjectURL(selfie.url); }, [selfie]);

  const go = (next: Step) => {
    setDirection(ORDER.indexOf(next) >= ORDER.indexOf(step) ? 1 : -1);
    setErrors({});
    setStep(next);
  };
  const firstName = (fullName.trim().split(/\s+/)[0] || "there").replace(/[^\p{L}'-]/gu, "") || "there";
  const current = RAIL.findIndex(r => r.step.includes(step));

  /* ---------------------------------------------------------- step checks */

  const submitPhone = (e: FormEvent) => {
    e.preventDefault();
    const name = fullName.trim(), digits = phone.replace(/\D/g, "");
    const next: Record<string, string | undefined> = {};
    if (name.length < 2) next.name = "Enter your name as it appears on your MyKad.";
    if (!/^(?:60)?0?1\d{8,9}$/.test(digits)) next.phone = "Enter a Malaysian mobile number, like 012-345 6789.";
    setErrors(next);
    if (Object.keys(next).length) return;
    setSending(true);
    window.setTimeout(() => { setSending(false); setCode(""); go("code"); }, reduced ? 0 : 650);
  };

  const enterCode = (value: string) => {
    setCode(value);
    if (value.length < 6) return setErrors({});
    if (value === DEMO_CODE) window.setTimeout(() => go("address"), reduced ? 0 : 250);
    else setErrors({ code: "That code doesn't match. Use the demo code shown above." });
  };

  const submitAddress = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string | undefined> = {};
    if (street.trim().length < 4) next.street = "Enter your house number and street, like 12, Jalan 19/9.";
    if (!/^\d{5}$/.test(postcode.trim())) next.postcode = "A postcode has 5 digits.";
    setErrors(next);
    if (!Object.keys(next).length) go("mykad");
  };

  const submitMyKad = (e: FormEvent) => {
    e.preventDefault();
    const result = checkMyKad(mykad);
    if (!result.ok) return setErrors({ mykad: result.reason });
    go("photos");
  };

  const pick = (set: (p: Photo) => void) => (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return setErrors({ photo: "Choose a photo (JPG, PNG or HEIC)." });
    if (file.size > 15 * 1024 * 1024) return setErrors({ photo: "That photo is over 15 MB. Choose a smaller one." });
    setErrors({});
    set({ url: URL.createObjectURL(file) });
  };

  const submitPhotos = () => {
    if (!card || !selfie) return setErrors({ photo: !card ? "Add a photo of the front of your MyKad." : "Add a selfie so we can match it to your MyKad." });
    go("checking");
  };

  const finish = () => {
    profileStore.save({ firstName, section, verifiedAt: Date.now(), practiced: false });
    // Drop everything else this flow held.
    setMykad(""); setPhone(""); setStreet(""); setPostcode(""); setCard(null); setSelfie(null);
    window.location.assign("/ask?welcome=1");
  };

  /** Fill every step with the fictional sample resident and walk through the flow on its own. */
  const useSample = () => {
    autoplay.current = true;
    setFullName(SAMPLE_RESIDENT.fullName); setPhone(SAMPLE_RESIDENT.phone); setStreet(SAMPLE_RESIDENT.street);
    setSection(SAMPLE_RESIDENT.section); setPostcode(SAMPLE_RESIDENT.postcode); setMykad(SAMPLE_RESIDENT.mykad);
    setCard({ url: SAMPLE_CARD, sample: true }); setSelfie({ url: SAMPLE_SELFIE, sample: true });
    go("phone");
  };
  useEffect(() => {
    if (!autoplay.current) return;
    const wait = reduced ? 300 : 1100;
    const timers: number[] = [];
    const later = (fn: () => void, ms = wait) => timers.push(window.setTimeout(fn, ms));
    if (step === "phone") later(() => go("code"));
    if (step === "code") { later(() => setCode(DEMO_CODE.slice(0, 3)), wait / 2); later(() => { setCode(DEMO_CODE); go("address"); }); }
    if (step === "address") later(() => go("mykad"));
    if (step === "mykad") later(() => go("photos"));
    if (step === "photos") later(() => { autoplay.current = false; go("checking"); });
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const slide = {
    initial: (d: number) => reduced ? { opacity: 0 } : { opacity: 0, x: d * 28, filter: `blur(${motionTokens.blur.soft}px)` },
    animate: { opacity: 1, x: 0, filter: "blur(0px)" },
    exit: (d: number) => reduced ? { opacity: 0 } : { opacity: 0, x: d * -18, filter: `blur(${motionTokens.blur.subtle}px)` },
  };
  const back = (to: Step) => (
    <button type="button" className={styles.back} onClick={() => { autoplay.current = false; go(to); }}><ArrowLeft size={16} aria-hidden="true" /> Back</button>
  );

  return (
    <div className={styles.page}>
      <aside className={styles.rail}>
        <a href="/" className={styles.brand}><BrandMark size={22} /> SuaraPlan</a>
        <div className={styles.railBody}>
          <h2>Join as a resident of Seksyen 19, 51 or 51A</h2>
          <p>Verified residents can ask about the draft plan and send feedback to the council. Officers read what you say, never who you are.</p>
          <ol className={styles.steps}>
            {RAIL.map((r, i) => (
              <li key={r.label} data-state={i < current || step === "done" ? "done" : i === current ? "now" : undefined}>
                <span className={styles.stepIcon}>{i < current || step === "done" ? <Check size={16} /> : r.icon}</span>
                {r.label}
              </li>
            ))}
          </ol>
        </div>
        <p className={styles.demoNote}><Sparkles size={14} aria-hidden="true" /> Demo sign-up. Nothing you enter leaves this browser. Please don&apos;t use your real MyKad.</p>
      </aside>

      <main className={styles.main}>
        <div className={styles.progress} aria-hidden="true"><i style={{ width: `${Math.max(0, current + (step === "done" ? 1 : 0.5)) / RAIL.length * 100}%` }} /></div>
        <AnimatePresence mode="popLayout" initial={false} custom={direction}>
          <motion.section key={step} className={styles.card} custom={direction} variants={slide} initial="initial" animate="animate" exit="exit"
            transition={{ x: motionTokens.spring.smooth, opacity: { duration: motionTokens.duration.considered }, filter: { duration: motionTokens.duration.considered } }}
            aria-live="polite">

            {step === "intro" && <>
              <header className={styles.head}>
                <span className={styles.bigIcon}><IdCard size={26} /></span>
                <h1>Create your resident account</h1>
                <p>It takes about two minutes. You&apos;ll need:</p>
              </header>
              <ul className={styles.needs}>
                <li><Smartphone size={18} aria-hidden="true" /><span><b>Your mobile number</b> for a one-time code</span></li>
                <li><Home size={18} aria-hidden="true" /><span><b>Your address</b> in Seksyen 19, 51 or 51A</span></li>
                <li><CreditCard size={18} aria-hidden="true" /><span><b>Your MyKad</b> and a selfie to show it&apos;s you</span></li>
              </ul>
              <p className={styles.small}>
                These details only prove you&apos;re a real person who lives in the plan area, so the feedback the council reads comes
                from eligible residents. The council never sees them: your feedback reaches it with just your section.
              </p>
              <div className={styles.actions}>
                <Button size="lg" onClick={() => go("phone")}>Start</Button>
                <Button size="lg" variant="secondary" onClick={useSample}>Use a sample resident</Button>
              </div>
              <p className={styles.small}>
                {existing
                  ? <>Already signed in on this device? <a href="/ask">Continue as {existing.firstName}</a></>
                  : "Joined on another device? This demo keeps your account in each browser, so join again here."}
              </p>
            </>}

            {step === "phone" && <form className={styles.form} onSubmit={submitPhone} noValidate>
              {back("intro")}
              <header className={styles.head}><h1>Your name and phone</h1><p>We&apos;ll text a 6-digit code to sign you in.</p></header>
              <Input label="Full name, as on your MyKad" value={fullName} onChange={e => setFullName(e.target.value)} error={errors.name} autoComplete="name" autoFocus={!autoplay.current} />
              <Input label="Mobile number" value={phone} onChange={e => setPhone(e.target.value)} error={errors.phone} type="tel" inputMode="tel" autoComplete="tel" placeholder="012-345 6789" />
              <Button size="lg" type="submit" loading={sending} className={styles.wide}>Send code</Button>
            </form>}

            {step === "code" && <div className={styles.form}>
              {back("phone")}
              <header className={styles.head}><h1>Enter the code</h1><p>Sent to <strong>{phone || "your phone"}</strong>.</p></header>
              <p className={styles.demoCode}>Demo: no text is sent. Your code is <b>{DEMO_CODE}</b>.</p>
              <OtpInput label="6-digit code" value={code} onChange={enterCode} error={errors.code} autoFocus={!autoplay.current} />
            </div>}

            {step === "address" && <form className={styles.form} onSubmit={submitAddress} noValidate>
              {back("phone")}
              <header className={styles.head}><h1>Where do you live?</h1><p>This shows you the maps for your section first.</p></header>
              <Input label="House number and street" value={street} onChange={e => setStreet(e.target.value)} error={errors.street} autoComplete="address-line1" placeholder="12, Jalan 19/9" autoFocus={!autoplay.current} />
              <div className={styles.field}>
                <span className={styles.label}>Section</span>
                <SegmentedControl fullWidth label="Section" value={section} onValueChange={v => setSection(v as Section)} options={SECTIONS.map(s => ({ value: s, label: s.replace("Seksyen", "Sek.") }))} />
                <span className={styles.hint}>{figures.filter(f => f.area === section).length} maps in the plan are for {section}, plus {figures.filter(f => f.area.startsWith("Kawasan")).length} for the whole area.</span>
              </div>
              <Input label="Postcode" value={postcode} onChange={e => setPostcode(e.target.value.replace(/\D/g, "").slice(0, 5))} error={errors.postcode} inputMode="numeric" autoComplete="postal-code" placeholder="46300" />
              <Button size="lg" type="submit" className={styles.wide}>Continue</Button>
            </form>}

            {step === "mykad" && <form className={styles.form} onSubmit={submitMyKad} noValidate>
              {back("address")}
              <header className={styles.head}><h1>Your MyKad number</h1><p>Used once to check you&apos;re a resident, then thrown away.</p></header>
              <MyKadCard name={fullName} number={mykad} />
              <Input label="MyKad number" value={mykad} onChange={e => setMykad(formatMyKad(e.target.value))} error={errors.mykad} inputMode="numeric" placeholder="900215-10-5432" autoComplete="off" autoFocus={!autoplay.current} />
              <Button size="lg" type="submit" className={styles.wide}>Continue</Button>
            </form>}

            {step === "photos" && <div className={styles.form}>
              {back("mykad")}
              <header className={styles.head}><h1>Show it&apos;s you</h1><p>A photo of your MyKad and a selfie. They&apos;re compared in this browser, then deleted.</p></header>
              <div className={styles.photos}>
                <PhotoSlot label="Front of MyKad" photo={card} onPick={pick(setCard)} capture="environment" icon={<CreditCard size={22} />} />
                <PhotoSlot label="Selfie" photo={selfie} onPick={pick(setSelfie)} capture="user" icon={<Camera size={22} />} round />
              </div>
              {errors.photo && <p className={styles.error} role="alert">{errors.photo}</p>}
              <div className={styles.actions}>
                <Button size="lg" onClick={submitPhotos} className={styles.wide}>Check my photos</Button>
                <button type="button" className={styles.linkish} onClick={() => { setCard({ url: SAMPLE_CARD, sample: true }); setSelfie({ url: SAMPLE_SELFIE, sample: true }); setErrors({}); }}>Use sample photos</button>
              </div>
            </div>}

            {step === "checking" && card && selfie && <Checking card={card.url} selfie={selfie.url} section={section} reduced={reduced} onDone={() => go("done")} />}

            {step === "done" && <>
              <header className={`${styles.head} ${styles.center}`}>
                <motion.span className={styles.doneTick} initial={reduced ? false : { scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={motionTokens.spring.gentle}>
                  <Check size={34} strokeWidth={2.6} />
                </motion.span>
                <h1>You&apos;re verified, {firstName}</h1>
                <p>Resident of {section}. Your MyKad number and photos have been deleted.</p>
              </header>
              <div className={styles.idCard}>
                <BrandMark size={18} />
                <div><b>{firstName}</b><span>{section} resident</span></div>
                <Badge tone="success" size="sm" dot>Verified</Badge>
              </div>
              <div className={styles.actions}>
                <Button size="lg" onClick={finish} className={styles.wide}>Take the 2-minute practice run</Button>
              </div>
              <p className={styles.small}>The practice run shows you what to ask, what to look for in an answer, and how to add your view.</p>
            </>}
          </motion.section>
        </AnimatePresence>
      </main>
    </div>
  );
}

/* ------------------------------------------------------------- pieces */

function MyKadCard({ name, number }: { name: string; number: string }) {
  return (
    <div className={styles.mykad} aria-hidden="true">
      <span className={styles.mykadTop}>MyKad <small>Demo</small></span>
      <span className={styles.mykadChip} />
      <span className={styles.mykadNo}>{number || "______-__-____"}</span>
      <span className={styles.mykadName}>{name.trim() || "YOUR NAME"}</span>
      <span className={styles.mykadFace} />
    </div>
  );
}

function PhotoSlot({ label, photo, onPick, capture, icon, round }: { label: string; photo: Photo; onPick: (e: ChangeEvent<HTMLInputElement>) => void; capture: "user" | "environment"; icon: ReactNode; round?: boolean }) {
  return (
    <label className={styles.slot} data-filled={!!photo || undefined} data-round={round || undefined}>
      <input type="file" accept="image/*" capture={capture} onChange={onPick} className={styles.fileInput} />
      {photo ? <img src={photo.url} alt="" /> : <span className={styles.slotEmpty}>{icon}<span>Take or upload</span></span>}
      <span className={styles.slotLabel}>{photo ? <><Check size={14} aria-hidden="true" /> {label}</> : label}</span>
    </label>
  );
}

const CHECKS = ["MyKad number is in the right format", "MyKad photo is clear and readable", "Selfie matches the MyKad photo", "Address is inside the plan area"];

function Checking({ card, selfie, section, reduced, onDone }: { card: string; selfie: string; section: Section; reduced: boolean; onDone: () => void }) {
  const [done, setDone] = useState(0);
  useEffect(() => {
    const each = reduced ? 150 : 850;
    const timers = CHECKS.map((_, i) => window.setTimeout(() => setDone(i + 1), each * (i + 1) + 300));
    timers.push(window.setTimeout(onDone, each * CHECKS.length + (reduced ? 300 : 1100)));
    return () => timers.forEach(clearTimeout);
  }, [reduced, onDone]);
  return (
    <div className={styles.form}>
      <header className={styles.head}><h1>Checking</h1><p>Simulated. A real rollout would use a government identity service.</p></header>
      <div className={styles.scan}>
        <div className={styles.scanImg}><img src={card} alt="" /><i /></div>
        <div className={styles.match} data-on={done >= 3 || undefined}><span /><span /><span /></div>
        <div className={`${styles.scanImg} ${styles.scanRound}`}><img src={selfie} alt="" /><i /></div>
      </div>
      <ul className={styles.checks}>
        {CHECKS.map((c, i) => (
          <li key={c} data-state={i < done ? "done" : i === done ? "now" : undefined}>
            <span>{i < done ? <Check size={14} strokeWidth={3} /> : null}</span>
            {i === 3 ? `Address is in ${section}` : c}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* Fictional sample photos, drawn rather than photographed so no real person or card is shown. */
const SAMPLE_CARD = "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 202"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#cfe0ff"/><stop offset="1" stop-color="#f5e6ff"/></linearGradient></defs><rect width="320" height="202" rx="14" fill="url(#g)"/><rect x="22" y="60" width="44" height="34" rx="6" fill="#d9b85c"/><text x="22" y="38" font-family="Arial" font-size="16" font-weight="700" fill="#22304d">MyKad</text><text x="250" y="38" font-family="Arial" font-size="11" fill="#22304d">SAMPLE</text><text x="22" y="128" font-family="Arial" font-size="17" font-weight="700" fill="#22304d" letter-spacing="1">900215-10-5432</text><text x="22" y="156" font-family="Arial" font-size="12" fill="#22304d">AISYAH BINTI RAHMAN</text><text x="22" y="172" font-family="Arial" font-size="10" fill="#4b5a78">12, JALAN 19/9, 46300 PETALING JAYA</text><rect x="218" y="56" width="78" height="96" rx="8" fill="#b8c7e6"/><circle cx="257" cy="92" r="18" fill="#8fa3cc"/><path d="M227 148c6-22 54-22 60 0" fill="#8fa3cc"/></svg>`);
const SAMPLE_SELFIE = "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9f0ff"/><stop offset="1" stop-color="#d4def5"/></linearGradient></defs><rect width="200" height="200" fill="url(#b)"/><circle cx="100" cy="86" r="38" fill="#8fa3cc"/><path d="M38 200c10-52 114-52 124 0" fill="#8fa3cc"/><path d="M62 82c0-30 20-48 38-48s38 18 38 48c-6-14-20-22-38-22s-32 8-38 22z" fill="#5d6f99"/></svg>`);
