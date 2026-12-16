"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import "maplibre-gl/dist/maplibre-gl.css";
import "@/app/lib/map.css";
import { STOPS } from "@/app/lib/stops";
import { figure } from "../plan-records";
import { LinkButton } from "../link-button";
import styles from "./fly-over.module.css";

/*
 * The plan on the streets themselves: a full-screen 3D map that stays put while short captions scroll past it. Each
 * caption moves the camera to what it describes. The captions are the tour's own checked text (app/lib/stops.ts).
 */

const SHOWN = STOPS.filter(s => !s.final);

export function FlyOver() {
  const section = useRef<HTMLElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const controller = useRef<ReturnType<typeof import("@/app/lib/map").mountMap> | null>(null);
  const [active, setActive] = useState(0);
  const [failed, setFailed] = useState(false);
  const activeRef = useRef(0);

  useEffect(() => {
    activeRef.current = active;
    controller.current?.move(STOPS.indexOf(SHOWN[active]));
  }, [active]);

  // Load the map only when the section is close, so the landing page's first paint stays light.
  useEffect(() => {
    const node = container.current!;
    const abort = new AbortController();
    const load = async () => {
      try {
        const [{ mountMap }, geo] = await Promise.all([import("@/app/lib/map"), fetch("/geo.json", { signal: abort.signal }).then(r => r.json())]);
        if (abort.signal.aborted || controller.current) return;
        const wide = () => node.clientWidth > 900;
        controller.current = mountMap(node, geo, (i: number) => {
          const panel = section.current?.querySelectorAll("[data-panel]")[SHOWN.indexOf(STOPS[i])];
          panel?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, () => { window.location.assign("/join"); }, () => setFailed(true), {
          // Keep the subject clear of the captions: they sit on the left on wide screens and at the bottom on phones.
          inset: () => wide()
            ? { top: 90, bottom: 70, left: Math.round(node.clientWidth * 0.42), right: 60 }
            : { top: 70, bottom: Math.round(node.clientHeight * 0.42), left: 20, right: 20 },
        });
        controller.current.move(STOPS.indexOf(SHOWN[activeRef.current]));
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      }
    };
    const near = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { near.disconnect(); void load(); } }, { rootMargin: "900px 0px" });
    near.observe(section.current!);
    return () => { abort.abort(); near.disconnect(); controller.current?.destroy(); controller.current = null; };
  }, []);

  // The caption in the middle of the screen drives the camera.
  useEffect(() => {
    const panels = Array.from(section.current!.querySelectorAll<HTMLElement>("[data-panel]"));
    const observer = new IntersectionObserver(entries => {
      entries.forEach(e => { if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.panel)); });
    }, { rootMargin: "-45% 0px -45% 0px" });
    panels.forEach(p => observer.observe(p));
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={section} id="flyover" className={styles.flyover} aria-labelledby="flyover-title">
      <div className={styles.sticky}>
        <div ref={container} className={styles.map} role="region" aria-label="3D map of Seksyen 19, 51 and 51A, Petaling Jaya" />
        {failed && <p className={styles.fallback}>The 3D map couldn&apos;t load in this browser. Every map is still in the app.</p>}
        <div className={styles.vignette} aria-hidden="true" />
        <ol className={styles.progress} aria-hidden="true">
          {SHOWN.map((s, i) => <li key={s.title} data-on={i === active || undefined} data-done={i < active || undefined} />)}
        </ol>
      </div>

      <div className={styles.panels}>
        <div className={styles.intro} data-panel={0}>
          <h2 id="flyover-title">Fly through the plan.</h2>
          <p>Every proposal, on the streets themselves. Scroll, and the map takes you there.</p>
          <span className={styles.stopTitle}>{SHOWN[0].title}</span>
          <p className={styles.stopBody}>{SHOWN[0].body}</p>
        </div>
        {SHOWN.slice(1).map((s, n) => {
          const i = n + 1;
          const record = s.figures[0] ? figure(s.figures[0]) : null;
          return (
            <article key={s.title} className={styles.panel} data-panel={i} data-on={i === active || undefined}>
              <span className={styles.count}>{i + 1} / {SHOWN.length}</span>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
              {record && <p className={styles.src}>Rajah {record.id}, page {record.pdf_page} of the council&apos;s plan</p>}
            </article>
          );
        })}
        <div className={styles.outro}>
          <h3>Ask about your own street.</h3>
          <p>Join as a resident to fly through this map yourself, ask in BM or English, and add your view.</p>
          <LinkButton href="/join" size="lg">Join as a resident <ArrowRight size={16} aria-hidden="true" /></LinkButton>
        </div>
      </div>
    </section>
  );
}
