import { useEffect, useRef, useState } from "react";
import { STOPS } from "../lib/stops";
import { byId, type Browse, type Send } from "../lib/plan";

export function Tour({ browse, send, focus }: { browse: Browse; send: Send; focus: () => void }) {
  const [index, setIndex] = useState(0);
  const stop = STOPS[index];
  const figure = byId[stop.figures[0]];
  const [failed, setFailed] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const controller = useRef<ReturnType<typeof import("../lib/map").mountMap> | null>(null);
  const current = useRef(0);
  useEffect(() => {
    current.current = index;
    controller.current?.move(index);
  }, [index]);
  useEffect(() => {
    const node = container.current!;
    const abort = new AbortController();
    async function load() {
      try {
        const [{ mountMap }, geo] = await Promise.all([
          import("../lib/map"),
          fetch("/geo.json", { signal: abort.signal }).then((r) => r.json()),
        ]);
        if (abort.signal.aborted) return;
        controller.current = mountMap(node, geo, setIndex, browse, () => setFailed(true));
        controller.current.move(current.current);
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      }
    }
    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            ([entry]) => {
              if (entry.isIntersecting) {
                observer?.disconnect();
                void load();
              }
            },
            { rootMargin: "300px" },
          )
        : null;
    if (observer) observer.observe(node);
    else void load();
    return () => {
      abort.abort();
      observer?.disconnect();
      controller.current?.destroy();
      controller.current = null;
    };
  }, [browse]);
  return (
    <section className="explore" id="explore" aria-labelledby="explore-title">
      <div className="wrap">
        <h2 className="section-title" id="explore-title">
          See the plan
        </h2>
        <p className="section-lede">
          Take the tour, or tap a section's name to list every map the plan has for it. Drag to look
          around; hold Ctrl (or use two fingers) to zoom.
        </p>
        <div className="stage">
          <div
            id="map"
            ref={container}
            aria-label="3D map of Seksyen 19, 51 and 51A, Petaling Jaya"
          ></div>
          <div className="map-fallback" id="map-fallback" hidden={!failed}>
            <p>
              The 3D map couldn't load in this browser. The tour still works, and every map is in
              the Ask section.
            </p>
          </div>
          <div className="map-key" aria-hidden="true">
            <span>
              <i style={{ "--c": "var(--ink)" } as React.CSSProperties} className="dash"></i>Plan
              sections
            </span>
            <span>
              <i style={{ "--c": "var(--t-roads)" } as React.CSSProperties}></i>Roads listed for
              upgrade
            </span>
            <span>
              <i className="fill" style={{ "--c": "var(--t-economy)" } as React.CSSProperties}></i>
              Station areas (400 m, 800 m)
            </span>
            <span>
              <i className="fill" style={{ "--c": "#E2553C" } as React.CSSProperties}></i>Health hub
            </span>
            <span>
              <i style={{ "--c": "var(--t-parks)" } as React.CSSProperties}></i>Playground street
            </span>
          </div>
          <section className="tour" id="tour" aria-live="polite" aria-label="Plan tour">
            <div className="tour-top">
              <span id="tour-count">
                Stop {index + 1} of {STOPS.length}
              </span>
              <div className="dots" id="tour-dots">
                {STOPS.map((s, i) => (
                  <button
                    key={s.title}
                    type="button"
                    className={i === index ? "on" : ""}
                    aria-current={i === index ? "step" : false}
                    aria-label={`Stop ${i + 1}: ${s.title}`}
                    onClick={() => setIndex(i)}
                  />
                ))}
              </div>
            </div>
            <div className="tour-body" key={index} id="tour-body">
              <h3>{stop.title}</h3>
              <p>{stop.body}</p>
              {figure && (
                <p className="src">
                  From{" "}
                  <b>
                    Figure {figure.id}, page {figure.pdf_page}
                  </b>{" "}
                  of the council's plan.
                </p>
              )}
              {(figure || stop.final) && (
                <div className="tour-actions">
                  {figure && (
                    <button className="button primary" onClick={() => browse(figure)}>
                      See the council's map
                    </button>
                  )}
                  {stop.ask && (
                    <button className="button" onClick={() => send(stop.ask!)}>
                      Ask about this
                    </button>
                  )}
                  {stop.final && (
                    <button className="button yellow" onClick={focus}>
                      Ask a question
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="tour-nav">
              <button
                type="button"
                id="tour-prev"
                disabled={index === 0}
                onClick={() => setIndex(index - 1)}
              >
                Back
              </button>
              <button
                type="button"
                id="tour-next"
                onClick={() => setIndex((index + 1) % STOPS.length)}
              >
                {index === STOPS.length - 1 ? "Start again" : "Next"}
              </button>
            </div>
          </section>
        </div>
        <p className="map-note">
          Only places the plan names are drawn: the section boundaries, the roads listed for
          upgrade, the two stations and Beacon Hospital. Station areas are drawn as 400 m and 800 m
          circles; the council's map is the reference. Proposed new routes aren't built yet, so
          they're only on the council's map. Locations © OpenStreetMap contributors. Basemap:
          OpenFreeMap.
        </p>
      </div>
    </section>
  );
}
