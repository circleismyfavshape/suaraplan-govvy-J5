"use client";
// PROTOTYPE, throwaway. Question: what should "Is my street in this plan?" look like?
// Three variants on the home page, switched with ?variant=A|B|C (dev builds only).
// No AI and no network beyond /geo.json. A location never leaves the browser.
import { useEffect, useMemo, useState } from "react";
import { plan, colour, themeName, type Figure } from "../lib/plan";

type Props = { browse: (figure: Figure) => void };
type Feature = {
  geometry: { type: string; coordinates: any };
  properties: { kind: string; name: string; figure?: string; code?: string; what?: string; station?: string; radius?: number };
};
type Hit = { figure: Figure; why: string; tier: 0 | 1 | 2 };
type Result =
  | { status: "covered"; section: string | null; hits: Hit[]; how: string; at?: [number, number]; road?: string }
  | { status: "outside"; how: string; at?: [number, number] }
  | { status: "unknown"; how: string };

const SECTIONS: Record<string, string> = { "19": "Seksyen 19", "51": "Seksyen 51", "51a": "Seksyen 51A" };
const WIDE = plan.figures.filter((f) => f.area.startsWith("Kawasan RKK"));
const fig = (id: string) => plan.figures.find((f) => f.id === id)!;

// ---------- lookup logic (the part worth keeping if this ships) ----------
const norm = (s: string) =>
  s.toLowerCase().replace(/\bjln\b\.?/g, "jalan").replace(/\b(seksyen|section|sek|sec)\b\.?\s*/g, "seksyen ").replace(/\s+/g, " ").trim();

function withSection(section: string | null, hits: Hit[]): Hit[] {
  const seen = new Set(hits.map((h) => h.figure.id));
  const more: Hit[] = [
    ...plan.figures.filter((f) => f.area === section).map((f) => ({ figure: f, why: `Covers all of ${section}`, tier: 1 as const })),
    ...WIDE.map((f) => ({ figure: f, why: "Covers the whole plan area", tier: 2 as const })),
  ];
  return [...hits, ...more.filter((h) => !seen.has(h.figure.id) && seen.add(h.figure.id))];
}

function lookup(query: string, geo: Feature[]): Result | null {
  const n = norm(query);
  if (n.length < 3) return null;
  if (/\b(ss|pju|pjs|usj|ttdi|sg)\s?\d/.test(n))
    return { status: "outside", how: "SS, PJU and similar areas aren't in this plan. It covers Seksyen 19, 51 and 51A only." };
  // PJ street names carry their seksyen: "Jalan 51A/223" is in Seksyen 51A.
  const m = n.match(/(\d{1,2}[a-z]?)\s*\/\s*\w+/) ?? n.match(/seksyen (\d{1,2}[a-z]?)\b/);
  const sec = m?.[1];
  const section = sec ? SECTIONS[sec] ?? null : null;
  if (sec && !section) return { status: "outside", how: `Seksyen ${sec.toUpperCase()} isn't in this plan. It covers Seksyen 19, 51 and 51A only.` };
  const named = geo.filter((f) => {
    if (!f.properties.figure || f.properties.kind === "ring") return false;
    const name = norm(f.properties.name);
    return n.includes(name) || (n.length >= 5 && n !== "jalan" && name.includes(n));
  });
  const hits: Hit[] = [];
  for (const f of named) {
    if (hits.some((h) => h.figure.id === f.properties.figure)) continue;
    const p = f.properties;
    hits.push({ figure: fig(p.figure!), why: `Names ${p.name}${p.code ? ` (${p.code})` : ""}: ${p.what ?? "shown on this map"}`, tier: 0 });
  }
  if (!section && !hits.length)
    return { status: "unknown", how: `We can't place "${query}" from its name yet. Try your street, like Jalan 51A/223, or use your location.` };
  return { status: "covered", section, hits: withSection(section, hits), how: section ? `Your street is in ${section}.` : "This place is named in the plan.", road: named[0]?.properties.name };
}

// Metres on a local flat projection: fine at neighbourhood scale.
const metres = (a: number[], b: number[]) => {
  const k = Math.cos((a[1] * Math.PI) / 180);
  return Math.hypot((a[0] - b[0]) * 111320 * k, (a[1] - b[1]) * 110540);
};
const toSegment = (p: number[], a: number[], b: number[]) => {
  const k = Math.cos((p[1] * Math.PI) / 180);
  const [ax, ay, bx, by, px, py] = [a[0] * k, a[1], b[0] * k, b[1], p[0] * k, p[1]];
  const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
  return metres(p, [(ax + t * (bx - ax)) / k, ay + t * (by - ay)]);
};
const inside = (p: number[], ring: number[][]) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};

function locate(at: [number, number], geo: Feature[]): Result {
  const sections = geo.filter((f) => f.properties.kind === "section");
  const sec = sections.find((f) => inside(at, f.geometry.coordinates[0]));
  const hits: Hit[] = [];
  let road: string | undefined;
  for (const f of geo) {
    const p = f.properties;
    if (p.kind === "road") {
      const c: number[][] = f.geometry.coordinates;
      const d = Math.min(...c.slice(1).map((b, i) => toSegment(at, c[i], b)));
      if (d < 80 && !hits.some((h) => h.figure.id === p.figure)) {
        hits.push({ figure: fig(p.figure!), why: `${p.name} is about ${Math.round(d)} m away: ${p.what}`, tier: 0 });
        road ??= p.name;
      }
    }
    if (p.kind === "place") {
      const d = metres(at, f.geometry.coordinates);
      const limit = p.figure === "H1.2" ? 800 : 300;
      if (d < limit && !hits.some((h) => h.figure.id === p.figure))
        hits.push({ figure: fig(p.figure!), why: `${p.name} is about ${Math.round(d / 10) * 10} m away${p.figure === "H1.2" ? (d < 400 ? ", inside its TOD zone" : ", inside its TAD zone") : ""}`, tier: 0 });
    }
  }
  const section = sec?.properties.name ?? null;
  if (!section && !hits.length) {
    const near = sections
      .map((f) => ({ name: f.properties.name, d: Math.min(...f.geometry.coordinates[0].map((v: number[]) => metres(at, v))) }))
      .sort((a, b) => a.d - b.d)[0];
    return { status: "outside", how: `You're outside this plan. The nearest part is ${near.name}, about ${(near.d / 1000).toFixed(1)} km away.`, at };
  }
  return { status: "covered", section, hits: withSection(section, hits), how: section ? `You're in ${section}.` : "You're just outside the three seksyen, but near something the plan proposes.", at, road };
}

// ---------- shared hooks and bits ----------
function useStreetCheck() {
  const [geo, setGeo] = useState<Feature[]>([]);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch("/geo.json").then((r) => r.json()).then((g) => setGeo(g.features));
  }, []);
  const search = (q = query) => setResult(lookup(q, geo));
  const nearMe = () => {
    if (!navigator.geolocation) return setResult({ status: "unknown", how: "This browser can't share a location. Type your street instead." });
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setBusy(false); setResult(locate([p.coords.longitude, p.coords.latitude], geo)); },
      () => { setBusy(false); setResult({ status: "unknown", how: "We couldn't get your location. Type your street instead." }); },
      { timeout: 10000 },
    );
  };
  const pretend = (at: [number, number]) => setResult(locate(at, geo));
  return { geo, query, setQuery, result, setResult, search, nearMe, pretend, busy };
}

// Prototype only: fake locations so the demo works on a laptop.
function Pretend({ geo, pretend }: { geo: Feature[]; pretend: (at: [number, number]) => void }) {
  const road = geo.find((f) => f.properties.name === "Jalan 51A/223")?.geometry.coordinates;
  const lrt = geo.find((f) => f.properties.name === "LRT Asia Jaya")?.geometry.coordinates;
  const spots: Array<[string, [number, number]]> = [
    ["On Jalan 51A/223", road ? road[Math.floor(road.length / 2)] : [0, 0]],
    ["300 m from LRT Asia Jaya", lrt ? [lrt[0] + 0.0027, lrt[1]] : [0, 0]],
    ["Seksyen 19 centre", centre(geo, "Seksyen 19")],
    ["Subang Jaya (outside)", [101.585, 3.08]],
  ];
  return (
    <p className="sc-pretend">
      <b>Prototype:</b> pretend I'm at{" "}
      {spots.map(([label, at]) => (
        <button key={label} type="button" onClick={() => pretend(at)}>{label}</button>
      ))}
    </p>
  );
}
function centre(geo: Feature[], name: string): [number, number] {
  const ring: number[][] = geo.find((f) => f.properties.name === name)?.geometry.coordinates[0] ?? [[0, 0]];
  return [ring.reduce((s, v) => s + v[0], 0) / ring.length, ring.reduce((s, v) => s + v[1], 0) / ring.length];
}

function MapRow({ hit, browse }: { hit: Hit; browse: Props["browse"] }) {
  const f = hit.figure;
  return (
    <li className="sc-row" style={colour(f.theme)}>
      <span className="chip"><i />{f.id}</span>
      <div>
        <b>{themeName(f.theme)}, {f.area.replace("Kawasan RKK ", "")}</b>
        <small>{hit.why}</small>
      </div>
      <button type="button" onClick={() => browse(f)}>See map</button>
      <a href={f.page_link} target="_blank" rel="noreferrer">PDF p.{f.printed_page_label}</a>
    </li>
  );
}

function SearchBox({ s, big }: { s: ReturnType<typeof useStreetCheck>; big?: boolean }) {
  return (
    <form className={`sc-search${big ? " big" : ""}`} onSubmit={(e) => { e.preventDefault(); s.search(); }} role="search">
      <label htmlFor="sc-q" className="sc-sr">Your street or area</label>
      <input id="sc-q" value={s.query} onChange={(e) => s.setQuery(e.target.value)} placeholder="e.g. Jalan 51A/223, Jalan 19/9, Asia Jaya" autoComplete="street-address" />
      <button type="submit">Check</button>
      <button type="button" className="ghost" onClick={s.nearMe} disabled={s.busy}>{s.busy ? "Finding you…" : "📍 Near me"}</button>
    </form>
  );
}
const Privacy = () => <p className="sc-note">Your location stays on this device. SuaraPlan doesn't send or store it.</p>;

// ---------- Variant A: search, verdict, grouped list ----------
function VariantA({ browse }: Props) {
  const s = useStreetCheck();
  const r = s.result;
  const groups = r?.status === "covered" ? ([
    ["Names your street or a place near you", r.hits.filter((h) => h.tier === 0)],
    [`Maps for ${r.section ?? "your seksyen"}`, r.hits.filter((h) => h.tier === 1)],
    ["Maps for the whole plan area", r.hits.filter((h) => h.tier === 2)],
  ] as const) : [];
  return (
    <section className="sc sc-a" aria-labelledby="sc-title">
      <div className="wrap">
        <h2 className="section-title" id="sc-title">Is my street in this plan?</h2>
        <p>The draft covers Seksyen 19, 51 and 51A. Check before you read 164 pages.</p>
        <SearchBox s={s} />
        <Privacy />
        <Pretend geo={s.geo} pretend={s.pretend} />
        {r && (
          <div className={`sc-verdict ${r.status}`} role="status">
            <strong>{r.status === "covered" ? "✓ Covered" : r.status === "outside" ? "Not covered" : "Not sure yet"}</strong> {r.how}
          </div>
        )}
        {groups.map(([title, hits]) => hits.length > 0 && (
          <div key={title}>
            <h3 className="sc-h3">{title} <small>({hits.length})</small></h3>
            <ul className="sc-list">{hits.map((h) => <MapRow key={h.figure.id} hit={h} browse={browse} />)}</ul>
          </div>
        ))}
      </div>
    </section>
  );
}

// ---------- Variant B: map first ----------
function VariantB({ browse }: Props) {
  const s = useStreetCheck();
  const r = s.result;
  const view = useMemo(() => {
    const pts = s.geo.filter((f) => f.properties.kind === "section").flatMap((f) => f.geometry.coordinates[0] as number[][]);
    if (!pts.length) return null;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs) - 0.004, Math.max(...xs) + 0.004, Math.min(...ys) - 0.004, Math.max(...ys) + 0.004];
    const P = (p: number[]) => `${((p[0] - x0) / (x1 - x0)) * 400},${((y1 - p[1]) / (y1 - y0)) * 400}`;
    return { P };
  }, [s.geo]);
  const pick = (name: string) => { s.setQuery(name); s.setResult(lookup(name, s.geo)); };
  const section = r?.status === "covered" ? r.section : null;
  return (
    <section className="sc sc-b" aria-labelledby="sc-title">
      <div className="wrap sc-cols">
        <svg viewBox="0 0 400 400" role="img" aria-label="The three seksyen in the plan. Tap one to check it.">
          {view && s.geo.map((f, i) => {
            const p = f.properties;
            if (p.kind === "section") {
              const on = section === p.name;
              return (
                <g key={i} onClick={() => pick(p.name)} style={{ cursor: "pointer" }}>
                  <polygon points={f.geometry.coordinates[0].map(view.P).join(" ")} fill={on ? "var(--hi)" : "#DDE3EE"} stroke="var(--ink-2)" strokeWidth={on ? 3 : 1.5} />
                </g>
              );
            }
            if (p.kind === "road") {
              const on = r?.status === "covered" && r.road === p.name;
              return <polyline key={i} points={f.geometry.coordinates.map(view.P).join(" ")} fill="none" stroke={on ? "var(--error)" : "var(--t-roads)"} strokeWidth={on ? 6 : 3} />;
            }
            if (p.kind === "place") {
              const [x, y] = view.P(f.geometry.coordinates).split(",").map(Number);
              return <circle key={i} cx={x} cy={y} r={5} fill="var(--t-economy)" />;
            }
            return null;
          })}
          {view && s.geo.filter((f) => f.properties.kind === "section").map((f) => {
            const [x, y] = view.P(centre(s.geo, f.properties.name)).split(",").map(Number);
            return <text key={f.properties.name} x={x} y={y} textAnchor="middle" fontSize="15" fontWeight="800" fill="var(--ink)" pointerEvents="none">{f.properties.name.replace("Seksyen ", "S")}</text>;
          })}
          {view && r && "at" in r && r.at && (() => {
            const [x, y] = view.P(r.at).split(",").map(Number);
            return <g><circle cx={x} cy={y} r={11} fill="var(--sign)" opacity={0.25} /><circle cx={x} cy={y} r={5} fill="var(--sign)" /></g>;
          })()}
        </svg>
        <div>
          <h2 className="section-title" id="sc-title">Where do you live?</h2>
          <p>Tap your seksyen, type your street, or use your location.</p>
          <SearchBox s={s} />
          <Privacy />
          <Pretend geo={s.geo} pretend={s.pretend} />
          {r && <div className={`sc-verdict ${r.status}`} role="status">{r.how}</div>}
          {r?.status === "covered" && (
            <>
              <p className="sc-count"><b>{r.hits.length} maps</b> apply here</p>
              <div className="sc-chips">
                {r.hits.map((h) => (
                  <button key={h.figure.id} type="button" className={`chip sc-pill${h.tier === 0 ? " named" : ""}`} style={colour(h.figure.theme)} onClick={() => browse(h.figure)} title={h.why}>
                    <i />{h.figure.id} {themeName(h.figure.theme)}
                  </button>
                ))}
              </div>
              {r.hits.filter((h) => h.tier === 0).map((h) => <p key={h.figure.id} className="sc-note">★ {h.figure.id}: {h.why}</p>)}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

// ---------- Variant C: step by step, by topic ----------
function VariantC({ browse }: Props) {
  const s = useStreetCheck();
  const [unsure, setUnsure] = useState(false);
  const r = s.result;
  const choose = (name: string) => { s.setQuery(name); s.setResult(lookup(name, s.geo)); };
  return (
    <section className="sc sc-c" aria-labelledby="sc-title">
      <div className="wrap">
        <p className="sc-step">Step 1 of 2</p>
        <h2 className="section-title" id="sc-title">Which part of PJ do you live in?</h2>
        <div className="sc-big">
          {Object.values(SECTIONS).map((name) => (
            <button key={name} type="button" aria-pressed={r?.status === "covered" && r.section === name} onClick={() => choose(name)}>{name}</button>
          ))}
          <button type="button" className="ghost" aria-expanded={unsure} onClick={() => setUnsure(!unsure)}>I'm not sure</button>
        </div>
        {unsure && (<><SearchBox s={s} big /><Privacy /><Pretend geo={s.geo} pretend={s.pretend} /></>)}
        {r && r.status !== "covered" && <div className={`sc-verdict ${r.status}`} role="status">{r.how}</div>}
        {r?.status === "covered" && (
          <>
            <p className="sc-step">Step 2 of 2</p>
            <h3 className="sc-h3">{r.how} Here's what the plan proposes for you:</h3>
            <ul className="sc-topics">
              {Object.keys(plan.themes).map((t) => {
                const hits = r.hits.filter((h) => h.figure.theme === t);
                return (
                  <li key={t} style={colour(t)} className={hits.length ? "" : "none"}>
                    <span className="chip"><i />{themeName(t)}</span>
                    {hits.length ? (
                      <span>
                        {hits.map((h) => (
                          <button key={h.figure.id} type="button" onClick={() => browse(h.figure)} title={h.why}>
                            {h.tier === 0 ? "★ " : ""}{h.figure.id}
                          </button>
                        ))}
                      </span>
                    ) : <small>No map for this area</small>}
                  </li>
                );
              })}
            </ul>
            {r.hits.filter((h) => h.tier === 0).map((h) => <p key={h.figure.id} className="sc-note">★ {h.figure.id}: {h.why}</p>)}
          </>
        )}
      </div>
    </section>
  );
}

// ---------- switcher ----------
const VARIANTS = { A: ["Search and list", VariantA], B: ["Map first", VariantB], C: ["Step by step", VariantC] } as const;
type Key = keyof typeof VARIANTS;
const KEYS = Object.keys(VARIANTS) as Key[];

export function StreetCheckPrototype(props: Props) {
  const [v, setV] = useState<Key>("A");
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("variant")?.toUpperCase();
    if (q && q in VARIANTS) setV(q as Key);
  }, []);
  const go = (step: number) => {
    const next = KEYS[(KEYS.indexOf(v) + step + KEYS.length) % KEYS.length];
    const url = new URL(location.href);
    url.searchParams.set("variant", next);
    window.history.replaceState(null, "", url);
    setV(next);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable]")) return;
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });
  const [name, Variant] = VARIANTS[v];
  return (
    <>
      <style>{CSS}</style>
      <Variant key={v} {...props} />
      <div className="sc-switch" role="toolbar" aria-label="Prototype variant">
        <button type="button" onClick={() => go(-1)} aria-label="Previous variant">←</button>
        <span>{v} ({name})</span>
        <button type="button" onClick={() => go(1)} aria-label="Next variant">→</button>
      </div>
    </>
  );
}

const CSS = `
.sc { padding: 44px 0; background: var(--sheet); border-bottom: 1px solid var(--rule); }
.sc-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.sc-search { display: flex; gap: 8px; flex-wrap: wrap; margin: 16px 0 6px; max-width: 720px; }
.sc-search input { flex: 1 1 260px; font: inherit; font-size: 1.05rem; padding: 12px 14px; border: 2px solid var(--ink-2); border-radius: 8px; }
.sc-search.big input { font-size: 1.2rem; padding: 16px; }
.sc button { font: inherit; font-weight: 700; cursor: pointer; border-radius: 8px; padding: 10px 16px; border: 2px solid var(--ink-2); background: var(--ink-2); color: var(--on-ink); }
.sc button.ghost, .sc-row button, .sc-pretend button, .sc-topics button { background: transparent; color: var(--ink-2); }
.sc button:focus-visible, .sc input:focus-visible { outline: 3px solid var(--sign); outline-offset: 2px; }
.sc-note { color: var(--muted); font-size: .92rem; margin: 6px 0; }
.sc-pretend { font-size: .85rem; color: var(--muted); border: 1px dashed var(--rule); padding: 8px; border-radius: 8px; max-width: 720px; }
.sc-pretend button { padding: 3px 8px; font-size: .82rem; border-width: 1px; margin: 2px; }
.sc-verdict { margin: 16px 0; padding: 14px 16px; border-radius: 10px; font-size: 1.05rem; max-width: 720px; border-left: 6px solid; }
.sc-verdict.covered { background: #E6F4E2; border-color: var(--t-parks); }
.sc-verdict.outside { background: #EEF0F4; border-color: var(--muted); }
.sc-verdict.unknown { background: #FFF6D6; border-color: var(--hi); }
.sc-h3 { margin: 22px 0 8px; font-size: 1.1rem; }
.sc-h3 small { color: var(--muted); font-weight: 400; }
.sc-list { list-style: none; padding: 0; margin: 0; max-width: 900px; }
.sc-row { display: grid; grid-template-columns: 80px 1fr auto auto; gap: 12px; align-items: center; padding: 10px 0; border-top: 1px solid var(--rule); }
.sc-row div { display: flex; flex-direction: column; } .sc-row small { color: var(--muted); }
.sc-row button { padding: 6px 12px; }
.sc-row a { color: var(--sign); font-weight: 700; white-space: nowrap; }
@media (max-width: 640px) { .sc-row { grid-template-columns: 70px 1fr; } }
.sc-cols { display: grid; grid-template-columns: minmax(260px, 420px) 1fr; gap: 32px; align-items: start; }
.sc-cols svg { width: 100%; background: #F6F8FB; border-radius: 12px; border: 1px solid var(--rule); }
@media (max-width: 800px) { .sc-cols { grid-template-columns: 1fr; } }
.sc-count { margin: 8px 0; }
.sc-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.sc .sc-pill { background: var(--sheet); color: var(--ink); border: 1px solid var(--rule); padding: 6px 10px; font-weight: 600; }
.sc .sc-pill.named { border: 2px solid var(--error); }
.sc-step { text-transform: uppercase; letter-spacing: .08em; font-size: .8rem; color: var(--muted); margin: 18px 0 4px; font-weight: 800; }
.sc-big { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; max-width: 760px; margin: 14px 0; }
.sc-big button { padding: 22px 12px; font-size: 1.2rem; background: var(--sheet); color: var(--ink-2); }
.sc-big button[aria-pressed="true"] { background: var(--hi); }
.sc-topics { list-style: none; padding: 0; max-width: 760px; }
.sc-topics li { display: flex; justify-content: space-between; align-items: center; padding: 12px 0; border-top: 1px solid var(--rule); gap: 10px; }
.sc-topics li.none { opacity: .55; }
.sc-topics button { padding: 4px 10px; margin-left: 6px; }
.sc-switch { position: fixed; bottom: 18px; left: 50%; transform: translateX(-50%); z-index: 9999; display: flex; gap: 10px; align-items: center; background: #111; color: #fff; padding: 6px 10px; border-radius: 999px; box-shadow: 0 6px 24px rgba(0,0,0,.35); font: 700 14px system-ui; }
.sc-switch button { background: #333; color: #fff; border: 0; border-radius: 999px; width: 32px; height: 32px; cursor: pointer; font-size: 16px; }
`;
