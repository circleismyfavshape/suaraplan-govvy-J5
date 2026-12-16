# Design language

SuaraPlan's interface is built on [Arc UI](https://uiarc.dev), as AGENTS.md asks.
The reference pages are the landing page at `/` and `/sign-in`. Both are light mode. Copy their patterns before inventing new ones.

## Setup

- Arc components live in `components/arc/`. Add more with `bunx --bun shadcn@latest add @uiarc/<name>`; the registry is set in `components.json`.
- Pages that use Arc go in the `app/(arc)/` route group. Its root layout loads the tokens (`components/arc/foundation.css`), Geist and Inter, and sets `data-accent="blue"`.
- The resident app lives at `/ask` and keeps its own root layout in `app/(resident)/` until it moves to Arc.
- SuaraPlan's own pieces live in `components/suaraplan/`: `BrandMark`, `LinkButton` (an Arc button that is a link) and `plan-records.ts`, the one way to read checked map records.

## Rules for both teams

- Style with Arc tokens only: `--background`, `--surface`, `--foreground`, `--text-secondary`, `--border`, `--accent`, the `--space-*`, `--radius-*`, `--text-*` and `--shadow-*` scales. No hex values in component CSS.
- Fonts: `--font-display` (Geist) for headings, `--font-body` (Inter) for everything else.
- Motion: use `motionTokens` from `components/arc/lib/motion-tokens.ts`. Springs for movement, `duration.considered` at most for reveals. Always honour `useReducedMotion()`.
- Captions, map ids and page numbers come from `plan-records.ts`, never from model output or hand-typed copy.
- Sample numbers must be labelled as samples (see the `Sample numbers` badge in the council preview).

## Residents team (phone first)

Reference: the landing page sections in `components/suaraplan/landing/` (map wall, resident bento, council reveal, trust words, closing questions).
Use `SegmentedControl` for language, `Card` with `details` for maps (it opens a quick look), `Badge` for checked records, `TextReveal` for a new answer.

## Council team (desktop first)

Reference: the council view at `/council` (`components/suaraplan/council/`), the council preview on the landing page (`CouncilReveal`) and the sign-in flow in `sign-in-panel.tsx`.
The council view is shaped like an officer's work app (after Stripe's and ClickUp's dashboards): a quiet sidebar with the one plan and five pages (Overview, Issues, Maps, Activity, Report), a dense work area, and one detail panel per map that opens from anywhere (`#/<page>?open=<map>`). Issues have a list and a board by status. Ctrl K opens search over pages and maps. Statuses, teams and notes are labelled as kept in this browser only. Patterns from 21st.dev dashboard components (Insight card, Breakdown stat card, Data grid table, System status block) are rebuilt on Arc tokens without Tailwind; none of its code is copied.
Stance colours: concern is Arc's amber hue, question the accent blue, support Arc's green hue, lightened for fills.
Use `MetricCard` and `BarChart` for counts. If a chart Arc lacks is needed, add it from PanelUI Web and map its shadcn tokens to the Arc tokens above.
Council sign-in is a design preview only: no account exists and nothing is sent. Whether officers sign in at all is decided in milestone M1.

## Scroll story

The landing page opens with `components/suaraplan/plan-story.tsx`: the draft plan is a clear blue folder that opens as the page scrolls, and pages lift out beside the explanation. When the folder closes, the page carries on into the sections below.
Scroll progress becomes CSS custom properties (`--hero`, `--side`, `--open`, `--lift`, `--done`) and the stylesheet does the geometry, so retiming a beat means editing the numbers in `beat`, `pages` and each `Beat`'s `at`.
The folder carries no text; everything it explains sits beside it. Keep each beat to a heading and one line, so it reads at a glance.
