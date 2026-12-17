import { useState, useEffect, useRef } from "react";
import {
  plan,
  byPage,
  colour,
  themeName,
  type Browse,
  type Pulse,
  type Card,
  type Figure,
} from "../lib/plan";

const maxWords = Math.max(...plan.page_words);
const label = (f: Figure) => themeName(f.theme) + ", " + f.area;
function position(group: number[]) {
  const midpoint = (Math.min(...group) + Math.max(...group)) / 2;
  return { left: ((midpoint - 0.5) / plan.page_count) * 100 + "%" };
}

function groupPages(pages: number[]) {
  const groups: number[][] = [];
  for (const page of [...pages].sort((a, b) => a - b)) {
    const last = groups.at(-1);
    if (last && page - last.at(-1)! <= 12) last.push(page);
    else groups.push([page]);
  }
  return groups;
}

export function Waveform({ pulse, browse, busy, cards }: {
  pulse?: Pulse | null;
  browse: Browse;
  busy: boolean;
  cards: Card[];
}) {
  const counts = Object.fromEntries((pulse?.figures ?? []).map((f) => [f.id, f.asks]));
  const max = Math.max(1, ...Object.values(counts));
  const [tip, setTip] = useState<Figure>();
  const wave = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setLoaded(true);
          observer.disconnect();
        }
      },
      { threshold: 0.4 },
    );
    observer.observe(wave.current!);
    return () => observer.disconnect();
  }, []);
  const pages = cards.map((c) => c.pdf_page);
  return (
    <div className="doc">
      <div className="doc-top">
        <span>
          <b>Open a coloured map bar</b>
        </span>
        <span>{plan.page_count} pages</span>
      </div>
      <div className="wave-box" id="wave-box">
        <div
          ref={wave}
          className={`wave${busy ? " thinking" : loaded ? " loaded" : ""}`}
          id="wave"
          role="group"
          aria-label="The draft plan, one bar per page. Coloured bars are the 18 proposal maps; select one to open it."
          onMouseLeave={() => setTip(undefined)}
          onBlur={() => setTip(undefined)}
          onAnimationEnd={(e) => {
            if (e.animationName === "rise" && e.target === wave.current?.lastChild)
              setLoaded(false);
          }}
        >
          {plan.page_words.map((words, i) => {
            const page = i + 1,
              f = byPage[page];
            const centre = 1 - Math.abs(i - plan.page_count / 2) / (plan.page_count / 2);
            const height = f
              ? 58 + 42 * Math.sqrt((counts[f.id] || 0) / max)
              : 8 + 46 * Math.sqrt(words / maxWords);
            const style = {
              "--i": i,
              "--k": (0.35 + 1.4 * centre * (0.55 + 0.45 * Math.abs(Math.sin(i * 1.7)))).toFixed(2),
              "--h": height.toFixed(1) + "%",
              ...(f && colour(f.theme)),
            } as React.CSSProperties;
            return f ? (
              <button
                key={page}
                style={style}
                type="button"
                className={pages.includes(page) ? "pg map hit" : "pg map"}
                aria-label={`Page ${page}: ${label(f)}`}
                data-page={page}
                onMouseEnter={() => setTip(f)}
                onFocus={() => setTip(f)}
                onClick={() => browse(f)}
              />
            ) : (
              <i key={page} className="pg" aria-hidden="true" style={style} />
            );
          })}
        </div>
        {tip && (
          <div className="tip" id="tip">
            Page {tip.pdf_page}: {label(tip)}
            {counts[tip.id] ? ` (${counts[tip.id]} asked)` : ""}
          </div>
        )}
        {groupPages(pages).map((group) => (
          <span className="flag" key={group[0]} style={position(group)}>
            p. {group.join(" + ")}
          </span>
        ))}
      </div>
      <p className="wave-caption" id="wave-caption" aria-live="polite">
        {pages.length ? (
          <>
            <strong>
              {pages.length === 1 ? "Page " : "Pages "}
              {pages.join(", ").replace(/, (\d+)$/, " and $1")} of {plan.page_count}.
            </strong>{" "}
            {cards.map((c) => (byPage[c.pdf_page] ? label(byPage[c.pdf_page]) : c.id)).join("; ")}.
            The other {plan.page_count - pages.length} pages can wait.
          </>
        ) : (
          "MBPJ draft plan, September 2025."
        )}
      </p>
    </div>
  );
}

export function PlanNotes() {
  return (
    <details className="plan-notes">
      <summary>About the maps and sources</summary>
      <p>
        SuaraPlan finds the proposal that fits your question. The maps, captions and page numbers
        come from checked records of MBPJ&apos;s September 2025 draft.
      </p>
      <p>An earlier 2024 draft with different pages and a Smart Tunnel is still available online.</p>
    </details>
  );
}
