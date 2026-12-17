import { useEffect, useRef, useState } from "react";
import { STOPS } from "../lib/stops";
import { byId, type Browse, type Figure } from "../lib/plan";
import "../lib/map.css";
import styles from "./tour.module.css";

const STOP_MS = 9000;

/** `askAbout` opens Ask with the stop's map selected and its question ready to edit; nothing is sent until the resident sends it. */
export function Tour({ browse, askAbout, focus }: {
  browse: Browse;
  askAbout: (figure: Figure | undefined, question: string) => void;
  focus: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const stop = STOPS[index];
  const figure = byId[stop.figures[0]];
  const section = useRef<HTMLElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const controller = useRef<ReturnType<typeof import("../lib/map").mountMap> | null>(null);
  const current = useRef(0);
  const started = useRef(false);

  useEffect(() => {
    current.current = index;
    controller.current?.move(index);
  }, [index]);

  // Autoplay: one stop every few seconds while the map is on screen. Any manual choice pauses it.
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % STOPS.length), STOP_MS);
    return () => clearTimeout(timer);
  }, [playing, index]);
  const choose = (i: number) => { setPlaying(false); setIndex(i); };

  useEffect(() => {
    const node = container.current!;
    const abort = new AbortController();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    async function load() {
      try {
        const [{ mountMap }, geo] = await Promise.all([import("../lib/map"), fetch("/geo.json", { signal: abort.signal }).then((r) => r.json())]);
        if (abort.signal.aborted) return;
        controller.current = mountMap(node, geo, choose, browse, () => setFailed(true));
        controller.current.move(current.current);
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      }
    }
    const observer = typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(([entry]) => {
          if (entry.isIntersecting && !controller.current) void load();
          // Start the tour the first time it's properly in view; stop when it scrolls away.
          if (entry.intersectionRatio > 0.55 && !started.current && !reduced) { started.current = true; setPlaying(true); }
          if (!entry.isIntersecting) setPlaying(false);
        }, { rootMargin: "300px 0px", threshold: [0, 0.55] })
      : null;
    if (observer && section.current) observer.observe(section.current);
    else void load();
    return () => {
      abort.abort();
      observer?.disconnect();
      controller.current?.destroy();
      controller.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [browse]);

  return (
    <section ref={section} className={styles.explore} id="explore" aria-labelledby="explore-title"
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") choose(Math.min(index + 1, STOPS.length - 1));
        if (e.key === "ArrowLeft") choose(Math.max(index - 1, 0));
      }}>
      <div className="wrap">
        <h2 className="section-title" id="explore-title">Fly through the plan</h2>
        <p className="section-lede">
          A guided tour of what the plan proposes, on the streets themselves. Tap a section&apos;s name to list every map for it. Drag to look around
          and zoom with the + and − buttons.
        </p>
        <div className={styles.stage}>
          <div className={styles.map} ref={container} aria-label="3D map of Seksyen 19, 51 and 51A, Petaling Jaya" role="region" />
          {failed && <div className={styles.fallback}><p>The 3D map couldn&apos;t load in this browser. The tour still works, and you can still open the proposal maps.</p></div>}

          <div className={styles.key} aria-hidden="true">
            <span><i className={styles.dash} />Plan sections</span>
            <span><i style={{ "--c": "var(--t-roads)" } as React.CSSProperties} />Roads listed for upgrade</span>
            <span><i className={styles.fill} style={{ "--c": "var(--t-economy)" } as React.CSSProperties} />Station areas (400 m, 800 m)</span>
            <span><i className={styles.fill} style={{ "--c": "#E2553C" } as React.CSSProperties} />Health hub</span>
            <span><i style={{ "--c": "var(--t-parks)" } as React.CSSProperties} />Playground street</span>
          </div>

          <section className={styles.card} aria-live="polite" aria-label="Plan tour">
            <div className={styles.cardTop}>
              <span>Stop {index + 1} of {STOPS.length}</span>
              <button type="button" className={styles.play} onClick={() => setPlaying((p) => !p)} aria-pressed={playing}>
                {playing ? <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="3.5" height="12" rx="1" /><rect x="9.5" y="2" width="3.5" height="12" rx="1" /></svg>
                  : <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11a1 1 0 0 0 1.5.86l9-5.5a1 1 0 0 0 0-1.72l-9-5.5A1 1 0 0 0 4 2.5z" /></svg>}
                {playing ? "Pause" : "Play tour"}
              </button>
            </div>
            <div className={styles.bars}>
              {STOPS.map((s, i) => (
                <button key={s.title} type="button" aria-label={`Stop ${i + 1}: ${s.title}`} aria-current={i === index ? "step" : undefined}
                  data-state={i < index ? "done" : i === index ? "now" : undefined} onClick={() => choose(i)}>
                  <i key={i === index ? `${index}-${playing}` : i} style={{ animationDuration: `${STOP_MS}ms`, animationPlayState: playing ? "running" : "paused" }} />
                </button>
              ))}
            </div>
            <div className={styles.body} key={index}>
              <h3>{stop.title}</h3>
              <p>{stop.body}</p>
              {figure && <p className={styles.src}>From <b>Figure {figure.id}, page {figure.pdf_page}</b> of the council&apos;s plan.</p>}
              {(figure || stop.final) && (
                <div className={styles.actions}>
                  {figure && <button className="button primary" onClick={() => { setPlaying(false); browse(figure); }}>See the council&apos;s map</button>}
                  {stop.ask && <button className="button" onClick={() => { setPlaying(false); askAbout(figure, stop.ask!); }}>Ask about this</button>}
                  {stop.final && <button className="button yellow" onClick={focus}>Ask a question</button>}
                </div>
              )}
            </div>
            <div className={styles.nav}>
              <button type="button" disabled={index === 0} onClick={() => choose(index - 1)}>Back</button>
              <button type="button" onClick={() => choose((index + 1) % STOPS.length)}>{index === STOPS.length - 1 ? "Start again" : "Next"}</button>
            </div>
          </section>
        </div>
        <p className={styles.note}>
          Only places the plan names are drawn: the section boundaries, the roads listed for upgrade, the two stations and Beacon Hospital. Station areas
          are drawn as 400 m and 800 m circles; the council&apos;s map is the reference. Proposed new routes aren&apos;t built yet, so they&apos;re only on
          the council&apos;s map. Locations © OpenStreetMap contributors. Basemap: OpenFreeMap.
        </p>
      </div>
    </section>
  );
}
