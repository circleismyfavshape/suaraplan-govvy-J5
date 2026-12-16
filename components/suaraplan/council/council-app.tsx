"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Activity, FileText, Inbox, LayoutDashboard, Map as MapIcon, Menu, RefreshCw, RotateCcw, Search, ShieldCheck, X } from "lucide-react";
import { getBriefing, getPulse } from "@/app/lib/api";
import type { Briefing, Language, Pulse } from "@/app/lib/plan";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import { BrandMark } from "../brand-mark";
import { figures } from "../plan-records";
import { samplePulse, templateBriefing } from "./sample-data";
import { ago, buildIssues, useWorkflow } from "./model";
import { ActivityPage, HomePage, IssuesPage, MapsPage, ReportPage } from "./pages";
import { IssuePanel } from "./issue-panel";
import styles from "./council.module.css";

export type Page = "home" | "issues" | "maps" | "activity" | "report";
const PAGES: Array<{ page: Page; label: string; icon: typeof Inbox; hint: string }> = [
  { page: "home", label: "Overview", icon: LayoutDashboard, hint: "What needs attention" },
  { page: "issues", label: "Issues", icon: Inbox, hint: "Maps residents are raising, by status" },
  { page: "maps", label: "Maps", icon: MapIcon, hint: "All 18 proposal maps" },
  { page: "activity", label: "Activity", icon: Activity, hint: "Status changes and notes" },
  { page: "report", label: "Report", icon: FileText, hint: "Printable summary" },
];

/* --------------------------------------------------------------- routing */

type Route = { page: Page; open?: string };
function parse(hash: string): Route {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  const page = (PAGES.find(p => p.page === path)?.page ?? "home") as Page;
  const open = new URLSearchParams(query).get("open") ?? undefined;
  return { page, open: open && figures.some(f => f.id === open) ? open : undefined };
}
function useRoute() {
  const [route, setRoute] = useState<Route>({ page: "home" });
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
/**
 * One request: the briefing carries the counts. If the briefing fails the counts are tried alone, with template
 * sentences. If neither loads, clearly labelled sample data keeps the layout usable.
 */
function useCouncilData(language: Language) {
  const [data, setData] = useState<{ pulse?: Pulse; briefing?: Briefing; source: Source; at: number }>({ source: "loading", at: 0 });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const sample = () => {
      const pulse = samplePulse();
      setData({ pulse, briefing: templateBriefing(pulse, language), source: "sample", at: Date.now() });
    };
    getBriefing(language, controller.signal)
      .then(briefing => {
        if (briefing.pulse?.live) setData({ pulse: briefing.pulse, briefing, source: "live", at: Date.now() });
        else sample();
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        getPulse(controller.signal).then(
          pulse => (pulse.live && pulse.feedback_total !== undefined ? setData({ pulse, briefing: templateBriefing(pulse, language), source: "counts", at: Date.now() }) : sample()),
          () => !controller.signal.aborted && sample(),
        );
      });
    return () => controller.abort();
  }, [language, tick]);
  return { ...data, refresh: () => setTick(t => t + 1) };
}

/* ------------------------------------------------------------------- app */

export function CouncilApp() {
  const [language, setLanguage] = useState<Language>("en");
  const { route, go } = useRoute();
  const data = useCouncilData(language);
  const work = useWorkflow();
  const [navOpen, setNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const issues = useMemo(() => (data.pulse ? buildIssues(data.pulse, data.briefing, work.workflow, language) : []), [data.pulse, data.briefing, work.workflow, language]);
  const open = issues.filter(i => i.status !== "responded").length;
  const current = PAGES.find(p => p.page === route.page)!;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(v => !v);
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => setNavOpen(false), [route.page]);

  const props = { issues, pulse: data.pulse, briefing: data.briefing, language, work, go, route, loading: data.source === "loading" };

  return (
    <div className={styles.app}>
      <aside className={`${styles.sidebar} ${navOpen ? styles.sidebarOpen : ""}`} aria-label="Council view">
        <div className={styles.workspace}>
          <a href="/" className={styles.brand}><BrandMark size={18} />SuaraPlan</a>
          <div className={styles.plan}>
            <span className={styles.planMark} aria-hidden="true">PJ</span>
            <span>
              <b>MBPJ draft plan</b>
              <small>Seksyen 19, 51 and 51A</small>
            </span>
          </div>
        </div>
        <button type="button" className={styles.search} onClick={() => setPaletteOpen(true)}>
          <Search size={15} aria-hidden="true" />Search<kbd>Ctrl K</kbd>
        </button>
        <nav className={styles.nav}>
          {PAGES.map(({ page, label, icon: Icon }) => (
            <a key={page} href={`#/${page}`} aria-current={route.page === page ? "page" : undefined}>
              <Icon size={16} aria-hidden="true" />{label}
              {page === "issues" && open > 0 && <span className={styles.count}>{open}</span>}
            </a>
          ))}
        </nav>
        <div className={styles.sideFoot}>
          <p><ShieldCheck size={14} aria-hidden="true" /><span><b>Public view, no sign-in.</b> Statuses and notes are saved in this browser only.</span></p>
          <p className={styles.sideMuted}>Consultation closed 27 Oct 2025. Shown as a historical example.</p>
          <ResetDemo saved={work.saved} onReset={() => (work.reset(), go("home"))} />
        </div>
      </aside>
      {navOpen && <button type="button" className={styles.scrim} aria-label="Close menu" onClick={() => setNavOpen(false)} />}

      <div className={styles.workarea}>
        <header className={styles.topbar}>
          <button type="button" className={styles.menuButton} aria-label="Open menu" onClick={() => setNavOpen(true)}><Menu size={18} /></button>
          <div className={styles.titleBlock}>
            <h1>{current.label}</h1>
            <p>{current.hint}</p>
          </div>
          <div className={styles.topActions}>
            <DataStatus source={data.source} at={data.at} onRefresh={data.refresh} />
            <SegmentedControl label="Language for summaries" options={[{ value: "en", label: "EN" }, { value: "ms", label: "BM" }]} value={language}
              onValueChange={value => setLanguage(value as Language)} />
          </div>
        </header>

        {data.source === "sample" && (
          <p className={styles.sampleBanner} role="note"><b>Sample data.</b> The live counts couldn&apos;t be loaded, so every number here is made up to show the layout.</p>
        )}

        <main className={styles.content}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={route.page} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              transition={{ duration: motionTokens.duration.standard, ease: [...motionTokens.ease.standard] }}>
              {route.page === "home" && <HomePage {...props} />}
              {route.page === "issues" && <IssuesPage {...props} />}
              {route.page === "maps" && <MapsPage {...props} />}
              {route.page === "activity" && <ActivityPage {...props} />}
              {route.page === "report" && <ReportPage {...props} source={data.source} />}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <IssuePanel id={route.open} {...props} onClose={() => go(route.page)} />
      <Palette open={paletteOpen} onClose={() => setPaletteOpen(false)} go={go} page={route.page} />
    </div>
  );
}

/** Clears this browser's statuses, teams and notes so a demo starts clean. Asks once before clearing. */
function ResetDemo({ saved, onReset }: { saved: number; onReset: () => void }) {
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), 2500);
    return () => clearTimeout(timer);
  }, [done]);
  if (asking) {
    return (
      <div className={styles.reset} role="group" aria-label="Reset demo">
        <p>Clear every status, team and note saved in this browser? Residents&apos; counts are not affected.</p>
        <div>
          <button type="button" className={styles.resetConfirm} onClick={() => (onReset(), setAsking(false), setDone(true))}>Reset demo</button>
          <button type="button" className={styles.resetCancel} onClick={() => setAsking(false)}>Cancel</button>
        </div>
      </div>
    );
  }
  return (
    <button type="button" className={styles.resetButton} onClick={() => setAsking(true)} disabled={!saved && !done}>
      <RotateCcw size={14} aria-hidden="true" />{done ? "Demo reset" : saved ? "Reset demo" : "Nothing to reset"}
    </button>
  );
}

function DataStatus({ source, at, onRefresh }: { source: Source; at: number; onRefresh: () => void }) {
  const [, rerender] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => rerender(n => n + 1), 30000);
    return () => clearInterval(timer);
  }, []);
  const label = source === "loading" ? "Loading" : source === "sample" ? "Sample data" : source === "counts" ? "Live counts, no AI" : "Live";
  return (
    <div className={styles.dataStatus} data-source={source}>
      <span className={styles.liveDot} aria-hidden="true" />
      <span>{label}{at ? <small> · {ago(at)}</small> : null}</span>
      <button type="button" aria-label="Refresh the counts" onClick={onRefresh}><RefreshCw size={14} /></button>
    </div>
  );
}

/** Quick search over pages and maps, after the command menus in Linear, Stripe and ClickUp. */
function Palette({ open, onClose, go, page }: { open: boolean; onClose: () => void; go: (page: Page, open?: string) => void; page: Page }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) (setQuery(""), setActive(0), setTimeout(() => input.current?.focus(), 0));
  }, [open]);
  const q = query.trim().toLowerCase();
  const items: Array<{ key: string; label: ReactNode; text: string; run: () => void }> = [
    ...PAGES.map(p => ({ key: p.page, text: `${p.label} ${p.hint}`, label: <><b>{p.label}</b><small>{p.hint}</small></>, run: () => go(p.page) })),
    ...figures.map(f => ({ key: f.id, text: `${f.id} ${f.summary_en} ${f.summary_ms} ${f.area}`, label: <><b>Rajah {f.id}</b><small>{f.summary_en}</small></>, run: () => go(page, f.id) })),
  ].filter(item => !q || item.text.toLowerCase().includes(q));
  const choose = (index: number) => {
    items[index]?.run();
    onClose();
  };
  return (
    <AnimatePresence>
      {open && (
        <motion.div className={styles.paletteScrim} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
          <motion.div className={styles.palette} role="dialog" aria-modal="true" aria-label="Search" onMouseDown={e => e.stopPropagation()}
            initial={{ opacity: 0, y: -8, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: .98 }}
            transition={{ duration: motionTokens.duration.standard, ease: [...motionTokens.ease.enter] }}>
            <div className={styles.paletteInput}>
              <Search size={16} aria-hidden="true" />
              <input ref={input} value={query} placeholder="Search pages and maps, for example B1.3 or playground"
                aria-label="Search pages and maps" aria-controls="palette-results" aria-activedescendant={items[active] ? `palette-${items[active].key}` : undefined}
                onChange={e => (setQuery(e.target.value), setActive(0))}
                onKeyDown={e => {
                  if (e.key === "ArrowDown") (e.preventDefault(), setActive(a => Math.min(a + 1, items.length - 1)));
                  if (e.key === "ArrowUp") (e.preventDefault(), setActive(a => Math.max(a - 1, 0)));
                  if (e.key === "Enter") choose(active);
                  if (e.key === "Escape") onClose();
                }} />
              <button type="button" aria-label="Close search" onClick={onClose}><X size={16} /></button>
            </div>
            <ul id="palette-results" role="listbox" className={styles.paletteList}>
              {items.length ? items.map((item, index) => (
                <li key={item.key} id={`palette-${item.key}`} role="option" aria-selected={index === active}
                  onMouseEnter={() => setActive(index)} onClick={() => choose(index)}>{item.label}</li>
              )) : <li className={styles.paletteEmpty}>No page or map matches “{query}”.</li>}
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
