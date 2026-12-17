"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Menu } from "lucide-react";
import { getBriefing, getPulse, resetDemo } from "@/app/lib/api";
import type { Briefing, FeedbackForm, Language, Pulse } from "@/app/lib/plan";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import { BrandMark } from "../brand-mark";
import { figures } from "../plan-records";
import { samplePulse, templateBriefing } from "./sample-data";
import { buildIssues, clock } from "./model";
import { MapsPage, ReportPage, SummaryPage, type PageProps } from "./pages";
import { FeedbackPage } from "./feedback";
import { MapPanel } from "./map-panel";
import styles from "./council.module.css";

export type Page = "summary" | "feedback" | "maps" | "report";
const PAGES: Array<{ page: Page; label: string; title: string }> = [
  { page: "summary", label: "Summary", title: "Briefing for planning officers" },
  { page: "feedback", label: "Feedback", title: "What residents sent" },
  { page: "maps", label: "Maps", title: "The plan's 18 maps" },
  { page: "report", label: "Report", title: "Report to print or send" },
];

/* --------------------------------------------------------------- routing */

type Route = { page: Page; open?: string };
function parse(hash: string): Route {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  const page = PAGES.find(p => p.page === path)?.page ?? "summary";
  const open = new URLSearchParams(query).get("open") ?? undefined;
  return { page, open: open && figures.some(f => f.id === open) ? open : undefined };
}
function useRoute() {
  const [route, setRoute] = useState<Route>({ page: "summary" });
  useEffect(() => {
    const read = () => setRoute(parse(location.hash));
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  const go = useCallback((page: Page, open?: string) => {
    location.hash = `/${page}${open ? `?open=${open}` : ""}`;
  }, []);
  return { route, go };
}

/* ------------------------------------------------------------------ data */

type Source = "loading" | "live" | "counts" | "sample";
const REFRESH_MS = 15000;

/**
 * The briefing carries the counts and the feedback forms in one request. It is fetched when the page opens and
 * again every 15 seconds while the page is on screen, so new feedback appears without a reload. If the briefing
 * fails the counts are tried alone, with template sentences. Once live data has loaded, a failed refresh keeps it;
 * if nothing live ever loads, clearly labelled sample data keeps the layout readable.
 */
function useCouncilData(language: Language, version: number) {
  const [data, setData] = useState<{ pulse?: Pulse; briefing?: Briefing; source: Source; at: number }>({ source: "loading", at: 0 });
  const [tick, setTick] = useState(0);
  const live = useRef(false);
  useEffect(() => {
    const refresh = () => document.visibilityState === "visible" && setTick(t => t + 1);
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => (clearInterval(timer), document.removeEventListener("visibilitychange", refresh));
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const sample = () => {
      if (live.current) return;
      const pulse = samplePulse();
      setData({ pulse, briefing: templateBriefing(pulse, language), source: "sample", at: Date.now() });
    };
    getBriefing(language, controller.signal)
      .then(briefing => {
        if (!briefing.pulse?.live) return sample();
        live.current = true;
        setData({ pulse: briefing.pulse, briefing, source: "live", at: Date.now() });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        getPulse(controller.signal).then(
          pulse => {
            if (!pulse.live) return sample();
            live.current = true;
            setData({ pulse, briefing: templateBriefing(pulse, language), source: "counts", at: Date.now() });
          },
          () => !controller.signal.aborted && sample(),
        );
      });
    return () => controller.abort();
  }, [language, version, tick]);
  return data;
}

/** References of feedback that arrived after the page opened, so the officer can see what is new. */
function useArrivals(forms: FeedbackForm[], loaded: boolean) {
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!loaded) return;
    if (!seen.current) {
      seen.current = new Set(forms.map(f => f.reference));
      return;
    }
    const arrived = forms.filter(f => !seen.current!.has(f.reference)).map(f => f.reference);
    if (!arrived.length) return;
    arrived.forEach(ref => seen.current!.add(ref));
    setFresh(prev => new Set([...prev, ...arrived]));
  }, [forms, loaded]);
  return fresh;
}

/* ------------------------------------------------------------------- app */

export function CouncilApp() {
  const [language, setLanguage] = useState<Language>("en");
  const [version, setVersion] = useState(0);
  const { route, go } = useRoute();
  const data = useCouncilData(language, version);
  const [navOpen, setNavOpen] = useState(false);
  const issues = useMemo(() => (data.pulse ? buildIssues(data.pulse, data.briefing, language) : []), [data.pulse, data.briefing, language]);
  const forms = useMemo(() => data.pulse?.forms ?? [], [data.pulse]);
  const fresh = useArrivals(forms, data.source !== "loading");
  const current = PAGES.find(p => p.page === route.page)!;
  useEffect(() => setNavOpen(false), [route.page]);

  async function reset() {
    await resetDemo();
    go("summary");
    setVersion(v => v + 1);
  }

  const props: PageProps = { issues, forms, pulse: data.pulse, briefing: data.briefing, language, go, route, loading: data.source === "loading", source: data.source, fresh };

  return (
    <div className={styles.app}>
      <aside className={styles.rail} data-open={navOpen || undefined} aria-label="Council view">
        <a href="/" className={styles.brand}><BrandMark size={18} />SuaraPlan</a>
        <p className={styles.railPlan}>MBPJ draft plan for Seksyen 19, 51 and 51A</p>
        <nav className={styles.nav}>
          {PAGES.map(({ page, label }) => (
            <a key={page} href={`#/${page}`} aria-current={route.page === page ? "page" : undefined}>
              {label}
              {page === "feedback" && forms.length > 0 && <span>{fresh.size ? `${fresh.size} new` : forms.length}</span>}
            </a>
          ))}
        </nav>
        <div className={styles.railFoot}>
          <p>Officers see what residents said and their section, never who they are.</p>
          <p>The consultation closed on 27 Oct 2025. This is a historical example.</p>
          <ResetDemo onReset={reset} />
        </div>
      </aside>
      {navOpen && <button type="button" className={styles.scrim} aria-label="Close menu" onClick={() => setNavOpen(false)} />}

      <div className={styles.work}>
        <header className={styles.top}>
          <button type="button" className={styles.menuButton} aria-label="Open menu" onClick={() => setNavOpen(true)}><Menu size={18} /></button>
          <div>
            <h1>{current.title}</h1>
            {data.at > 0 && <p>Updated {clock(data.at)}{data.source === "live" || data.source === "counts" ? ". New feedback appears on its own." : ""}</p>}
          </div>
          <SegmentedControl label="Language of the summaries" options={[{ value: "en", label: "EN" }, { value: "ms", label: "BM" }]} value={language}
            onValueChange={value => setLanguage(value as Language)} />
        </header>

        {data.source === "sample" && (
          <p className={styles.sampleNote} role="note"><b>Sample data.</b> The live feedback couldn&apos;t be loaded, so every number here is made up to show the layout.</p>
        )}

        <main className={styles.content}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={route.page} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: motionTokens.duration.fast }}>
              {route.page === "summary" && <SummaryPage {...props} />}
              {route.page === "feedback" && <FeedbackPage {...props} />}
              {route.page === "maps" && <MapsPage {...props} />}
              {route.page === "report" && <ReportPage {...props} />}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <MapPanel {...props} onClose={() => go(route.page)} />
    </div>
  );
}

/** Deletes every question count and feedback form, for everyone, so a demo starts clean. Asks first. */
function ResetDemo({ onReset }: { onReset: () => Promise<void> }) {
  const [state, setState] = useState<"idle" | "asking" | "working" | "done" | "failed">("idle");
  useEffect(() => {
    if (state !== "done" && state !== "failed") return;
    const timer = setTimeout(() => setState("idle"), 3000);
    return () => clearTimeout(timer);
  }, [state]);
  if (state === "asking" || state === "working") {
    return (
      <div className={styles.reset} role="group" aria-label="Reset demo">
        <p>Delete every question count and piece of feedback, for everyone? This can&apos;t be undone.</p>
        <div>
          <button type="button" className={styles.resetYes} disabled={state === "working"}
            onClick={() => (setState("working"), onReset().then(() => setState("done"), () => setState("failed")))}>
            {state === "working" ? "Deleting..." : "Delete everything"}
          </button>
          <button type="button" className={styles.resetNo} disabled={state === "working"} onClick={() => setState("idle")}>Cancel</button>
        </div>
      </div>
    );
  }
  return (
    <button type="button" className={styles.resetButton} onClick={() => setState("asking")}>
      {state === "done" ? "Demo reset" : state === "failed" ? "Reset failed, try again" : "Reset demo"}
    </button>
  );
}
