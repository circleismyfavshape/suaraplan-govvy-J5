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

type Props = { pulse?: Pulse | null; browse: Browse };

export function Waveform({ pulse, browse, busy, cards }: Props & { busy: boolean; cards: Card[] }) {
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
          <b>The whole plan, page by page.</b> Coloured bars are maps: tap one to open it.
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
          <div className="tip" id="tip" style={position([tip.pdf_page])}>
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
          "Draf Rancangan Kawasan Khas (RKK) Seksyen 19, 51 & 51A, MBPJ, September 2025. A 38 MB PDF in Bahasa Malaysia."
        )}
      </p>
    </div>
  );
}

export function Council({ pulse, browse }: Props) {
  const figures = pulse?.figures ?? [];
  const ranked = figures
    .filter((f) => f.asks > 0)
    .sort((a, b) => b.asks - a.asks || a.pdf_page - b.pdf_page)
    .slice(0, 6);
  const total = (lang: "ms" | "en") => figures.reduce((sum, f) => sum + f[lang], 0);
  return (
    <aside>
      <section className="council" id="council" aria-labelledby="council-title">
        <h2 id="council-title">Council view</h2>
        <p className="sub">
          Where residents are speaking up. A question is counted once, against the map it lands on.
          No names and no message text are kept.
        </p>
        <ol className="pulse-list" id="pulse-list">
          {ranked.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                onClick={() => browse(byPage[f.pdf_page])}
                aria-label={`${f.asks} ${f.asks === 1 ? "question" : "questions"} about ${themeName(f.theme)}, ${f.area} p. ${f.pdf_page}. Open this map.`}
              >
                <span className="what">
                  {themeName(f.theme)}, {f.area} <small>p. {f.pdf_page}</small>
                </span>
                <span className="n">{f.asks}</span>
                <span className="bar">
                  <i
                    style={
                      {
                        ...colour(f.theme),
                        "--w": Math.max(4, (f.asks / ranked[0].asks) * 100) + "%",
                      } as React.CSSProperties
                    }
                  />
                </span>
              </button>
            </li>
          ))}
        </ol>
        {pulse && !ranked.length && (
          <p className="empty" id="pulse-empty">
            No questions yet. Ask one and watch its page get louder.
          </p>
        )}
        <p className="pulse-totals" id="pulse-totals">
          {pulse ? (
            <>
              <b>{pulse.matched}</b> {pulse.matched === 1 ? "question" : "questions"} matched to a
              map so far ({total("ms")} in BM, {total("en")} in English). <b>{pulse.outside}</b>{" "}
              {pulse.outside === 1 ? "was" : "were"} about something this plan doesn't cover.
            </>
          ) : pulse === null ? (
            "The counts couldn't be loaded right now."
          ) : (
            "Loading the counts…"
          )}
        </p>
        <p>
          <a className="text-link" href="/council">Open the full council view</a>: the issues residents raise most, with an AI briefing for planning officers.
        </p>
      </section>
      <section className="checked" aria-labelledby="checked-title">
        <h2 id="checked-title">Checked, not generated</h2>
        <p>
          Every caption, page number and map comes from the council's PDF, read by a script and
          checked. The AI only decides which map fits.
        </p>
        <p>
          An older 2024 draft of this plan, with different pages and a "Smart Tunnel", is still
          cached online. SuaraPlan only uses the September 2025 draft.
        </p>
      </section>
      <p className="stack">
        Runs on <b>Amazon Bedrock</b>, <b>AWS Lambda</b>, <b>Amazon API Gateway</b>,{" "}
        <b>Amazon DynamoDB</b>, <b>Amazon S3</b> and <b>Amazon CloudFront</b>. Hosted in the Asia
        Pacific (Malaysia) Region; Bedrock runs Nova 2 Lite through a global inference profile.
      </p>
    </aside>
  );
}
