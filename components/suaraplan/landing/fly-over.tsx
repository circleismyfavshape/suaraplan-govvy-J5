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
 * The plan on the streets themselves. A full-screen 3D map stays put while captions scroll past, one screen each, and the
 * caption in the middle of the screen moves the camera to what it describes. The map never takes the scroll wheel or a
 * swipe, so the page always scrolls. The captions are the tour's own checked text (app/lib/stops.ts).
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

  // Load the map only when the section is near, so the top of the landing page stays light.
  useEffect(() => {
    const node = container.current!;
    const abort = new AbortController();
    const load = async () => {
      try {
        const [{ mountMap }, geo] = await Promise.all([import("@/app/lib/map"), fetch("/geo.json", { signal: abort.signal }).then(r => r.json())]);
        if (abort.signal.aborted || controller.current) return;
        const scrollTo = (stop: number) =>
          section.current?.querySelectorAll("[data-step]")[SHOWN.indexOf(STOPS[stop])]?.scrollIntoView({ behavior: "smooth", block: "start" });
        controller.current = mountMap(node, geo, scrollTo, () => window.location.assign("/join"), () => setFailed(true), {
          still: true,
          // Keep the subject clear of the caption: it sits on the left on wide screens and at the bottom on phones.
          inset: () => node.clientWidth > 900
            ? { top: 90, bottom: 70, left: Math.round(node.clientWidth * 0.42), right: 60 }
            : { top: 70, bottom: Math.round(node.clientHeight * 0.45), left: 20, right: 20 },
        });
        controller.current.move(STOPS.indexOf(SHOWN[activeRef.current]));
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      }
    };
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      void load();
    }, { rootMargin: "900px 0px" });
    near.observe(section.current!);
    return () => {
      abort.abort();
      near.disconnect();
      controller.current?.destroy();
      controller.current = null;
    };
  }, []);

  // Each step is one screen tall; the one crossing the middle of the screen drives the camera.
  useEffect(() => {
    const steps = Array.from(section.current!.querySelectorAll<HTMLElement>("[data-step]"));
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.step));
    }, { rootMargin: "-50% 0px -50% 0px" });
    steps.forEach(step => observer.observe(step));
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={section} id="flyover" className={styles.flyover} aria-labelledby="flyover-title">
      <div className={styles.sticky}>
        <div ref={container} className={styles.map} role="img" aria-label="3D map of Seksyen 19, 51 and 51A, Petaling Jaya" />
        {failed && <p className={styles.fallback}>The 3D map couldn&apos;t load in this browser. Every map is still in the app.</p>}
        <div className={styles.fade} aria-hidden="true" />
        <ol className={styles.progress} aria-hidden="true">
          {SHOWN.map((s, i) => <li key={s.title} data-on={i === active || undefined} data-done={i < active || undefined} />)}
        </ol>
        <p className={styles.hint}>Tap a pin to jump there. Residents can explore the map freely in the app.</p>
      </div>

      <div className={styles.steps}>
        {SHOWN.map((stop, i) => {
          const record = stop.figures[0] ? figure(stop.figures[0]) : null;
          return (
            <div key={stop.title} className={styles.step} data-step={i}>
              <article className={i === 0 ? styles.intro : styles.caption} data-on={i === active || undefined}>
                {i === 0 && <h2 id="flyover-title">Fly through the plan.</h2>}
                {i === 0 && <p className={styles.lede}>Every proposal, on the streets themselves. Keep scrolling and the map takes you there.</p>}
                <span className={styles.count}>{i + 1} of {SHOWN.length}</span>
                <h3>{stop.title}</h3>
                <p>{stop.body}</p>
                {record && <p className={styles.source}>Rajah {record.id}, page {record.pdf_page} of the council&apos;s plan</p>}
              </article>
            </div>
          );
        })}
        <div className={styles.step}>
          <div className={styles.outro}>
            <h3>Ask about your own street.</h3>
            <p>Sign in as a resident to explore this map yourself, ask in BM or English, and add your view.</p>
            <LinkButton href="/join" size="lg">Join as a resident <ArrowRight size={16} aria-hidden="true" /></LinkButton>
          </div>
        </div>
      </div>
    </section>
  );
}
