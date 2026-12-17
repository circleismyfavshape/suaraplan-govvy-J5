"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, IdCard, FileText, LayoutDashboard, Map, MessageSquareText, Printer, LogOut } from "lucide-react";
import { getBriefing, getPulse } from "@/app/lib/api";
import type { Briefing, FeedbackForm, Language, Pulse } from "@/app/lib/plan";
import { Button } from "@/components/arc/button/button";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { signOut } from "../resident/profile";
import { BrandMark } from "../brand-mark";
import { LinkButton } from "../link-button";
import { figures, planDocument } from "../plan-records";
import { samplePulse, templateBriefing } from "./sample-data";
import { buildIssues, clock } from "./model";
import { MapsPage, ReportPage, type PageProps } from "./pages";
import { SummaryPage } from "./summary";
import { FeedbackPage } from "./feedback";
import { ReviewDesk } from "./reviews";
import { MapPanel } from "./map-panel";
import styles from "./council.module.css";

const PAGES = [
  { page: "summary", label: "Overview", title: "Council overview", icon: LayoutDashboard },
  { page: "feedback", label: "Feedback", title: "Resident feedback", icon: MessageSquareText },
  { page: "maps", label: "Maps", title: "Proposal maps", icon: Map },
  { page: "reviews", label: "MyKad", title: "MyKad verification", icon: IdCard },
  { page: "report", label: "Report", title: "Council report", icon: FileText },
] as const;

function parseRoute(hash: string) {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  const current = PAGES.find(p => p.page === path) ?? PAGES[0];
  const filters = new URLSearchParams(query);
  const open = figures.find(f => f.id === filters.get("open"))?.id;
  filters.delete("open");
  return { current, open, filters };
}

function useRoute() {
  const [route, setRoute] = useState(() => parseRoute(""));
  const openedHere = useRef(false);
  useEffect(() => {
    const read = () => {
      const next = parseRoute(location.hash);
      if (!next.open) openedHere.current = false;
      setRoute(next);
    };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [route.current]);

  function openMap(id?: string) {
    const params = new URLSearchParams(route.filters);
    if (id) params.set("open", id);
    const hash = `#/${route.current.page}${params.size ? "?" + params : ""}`;
    if (id) {
      openedHere.current = true;
      location.hash = hash;
    } else if (openedHere.current) {
      history.back();
    } else {
      // A shared map link has no council page to go back to.
      location.replace(hash);
    }
  }
  return { ...route, openMap };
}

type Source = "loading" | "live" | "counts" | "sample" | "preview";

// An isolated preview leaves the local demo free for testing real submissions.
function previewSamples() {
  return new URLSearchParams(location.search).get("sample") === "1";
}
const REFRESH_MS = 15000;

/**
 * The briefing carries the counts and the feedback forms in one request. It is fetched when the page opens and
 * again every 15 seconds while the page is on screen, so new feedback appears without a reload. If the briefing
 * fails the counts are tried alone, with template sentences. Once live data has loaded, a failed refresh keeps it;
 * if nothing live ever loads, clearly labelled sample data keeps the layout readable.
 */
function useCouncilData(language: Language, paused: boolean) {
  const [data, setData] = useState<{ pulse?: Pulse; briefing?: Briefing; source: Source; at: number; stale?: boolean }>({ source: "loading", at: 0 });
  const [tick, setTick] = useState(0);
  const live = useRef(false);
  useEffect(() => {
    if (paused || previewSamples()) return;
    const refresh = () => document.visibilityState === "visible" && setTick(t => t + 1);
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [paused]);
  useEffect(() => {
    if (paused) return;
    const sample = (source: "sample" | "preview" = "sample") => {
      if (live.current) {
        setData(last => ({ ...last, stale: true }));
        return;
      }
      const pulse = samplePulse();
      setData({ pulse, briefing: templateBriefing(pulse, language), source, at: Date.now() });
    };
    if (previewSamples()) return sample("preview");

    const controller = new AbortController();
    getBriefing(language, controller.signal)
      .then(briefing => {
        if (controller.signal.aborted) return;
        if (!briefing.pulse?.live) return sample();
        live.current = true;
        setData({ pulse: briefing.pulse, briefing, source: "live", at: Date.now() });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        getPulse(controller.signal).then(
          pulse => {
            if (controller.signal.aborted) return;
            if (!pulse.live) return sample();
            live.current = true;
            setData({ pulse, briefing: templateBriefing(pulse, language), source: "counts", at: Date.now() });
          },
          () => !controller.signal.aborted && sample(),
        );
      });
    return () => controller.abort();
  }, [language, tick, paused]);
  return data;
}

/** References of feedback that arrived after the page opened, so the officer can see what is new. */
function useArrivals(forms: FeedbackForm[], source: Source) {
  const [initial, setInitial] = useState<Set<string>>();
  useEffect(() => {
    if (source === "live" && !initial) setInitial(new Set(forms.map(form => form.reference)));
  }, [forms, source, initial]);
  return new Set(forms.map(form => form.reference).filter(ref => initial && !initial.has(ref)));
}

export function CouncilApp() {
  const [language, setLanguage] = useState<Language>("en");
  const { current, open, openMap, filters } = useRoute();
  const reviewing = current.page === "reviews";
  const data = useCouncilData(language, reviewing);
  const { pulse, source, at, stale } = data;
  const briefing = data.briefing?.language === language ? data.briefing : undefined;
  const issues = useMemo(() => pulse ? buildIssues(pulse, briefing, language) : [], [pulse, briefing, language]);
  const forms = pulse?.forms ?? [];
  const fresh = useArrivals(forms, source);
  const sample = source === "sample" || source === "preview";
  const props: PageProps | undefined = pulse && { issues, forms, pulse, briefing, language, openMap, sample, fresh };


  return (
    <div className={styles.app}>
      <aside className={styles.rail} aria-label="Council view">
        <a href="/" className={styles.brand}><BrandMark size={22} />SuaraPlan</a>
        <div className={styles.plan}>
          <a href={planDocument.pdf} target="_blank" rel="noreferrer">MBPJ draft plan <ArrowUpRight size={15} /></a>
          <p>Seksyen 19, 51 and 51A</p>
        </div>
        <nav className={styles.nav} aria-label="Council pages">
          {PAGES.map(({ page, label, icon: Icon }) => (
            <a key={page} href={`#/${page}`} aria-current={current.page === page ? "page" : undefined}>
              <Icon size={18} />{label}
              {page === "feedback" && !!pulse?.feedback_total && (
                <span>{fresh.size ? `${fresh.size} new` : pulse.feedback_total}</span>
              )}
            </a>
          ))}
        </nav>
        <div className={styles.railFoot}>
          <p>Consultation closed on 27 Oct 2025. This demo uses the historical plan.</p>
          {source !== "preview" && <button className={styles.signOut} type="button" onClick={signOut}><LogOut size={15} /> Sign out</button>}
        </div>
      </aside>

      <main className={styles.work}>
        <header className={styles.top}>
          <div>
            <h1>{current.title}</h1>
            {reviewing ? <p className={styles.quiet}>Check pending resident applications</p> : <p className={styles.status} data-stale={stale || sample}>
              {sample && "Sample data · "}
              {source === "preview" ? (
                <a className={styles.link} href="/sign-in?role=officer">Exit preview</a>
              ) : (
                <span>{stale && "Refresh failed · "}{at ? `Updated ${clock(at)}` : "Loading feedback…"}</span>
              )}
            </p>}
          </div>
          {!reviewing && <SegmentedControl label="Language of the summaries" options={[{ value: "en", label: "EN" }, { value: "ms", label: "BM" }]}
            value={language} onValueChange={value => setLanguage(value as Language)} />}
          {reviewing ? <LinkButton size="sm" variant="secondary" href="#/summary">Overview</LinkButton> : current.page === "report" ? (
            <Button size="sm" disabled={!pulse} onClick={() => window.print()}><Printer size={16} /> Print or save PDF</Button>
          ) : (
            <LinkButton size="sm" className={styles.reportLink} href="#/report"><FileText size={16} /> View report</LinkButton>
          )}
        </header>

        {!reviewing && source === "sample" && <p className={styles.notice} role="note">Couldn’t load the council data. All counts and comments below are examples.</p>}
        {!reviewing && source === "counts" && <p className={styles.notice} role="note">Showing counts only. We’ll retry the full briefing automatically.</p>}
        {reviewing ? <ReviewDesk preview={previewSamples()} /> : !props ? <p role="status" className={styles.empty}>Loading council data…</p> : (
          <>
            {current.page === "summary" && <SummaryPage {...props} />}
            {current.page === "feedback" && <FeedbackPage {...props} filters={filters} />}
            {current.page === "maps" && <MapsPage {...props} />}
            {current.page === "report" && <ReportPage {...props} />}
          </>
        )}
      </main>

      {!reviewing && open && props && <MapPanel key={open} {...props} id={open} onClose={() => openMap()} />}
    </div>
  );
}
