# Design language

SuaraPlan's interface is built on [Arc UI](https://uiarc.dev), as AGENTS.md asks.
The reference pages are `/welcome` (landing) and `/sign-in`. Copy their patterns before inventing new ones.

## Setup

- Arc components live in `components/arc/`. Add more with `bunx --bun shadcn@latest add @uiarc/<name>`; the registry is set in `components.json`.
- Pages that use Arc go in the `app/(arc)/` route group. Its root layout loads the tokens (`components/arc/foundation.css`), Geist and Inter, and sets `data-accent="blue"`.
- The resident app at `/` keeps its own root layout in `app/(resident)/` until it moves to Arc.
- SuaraPlan's own pieces live in `components/suaraplan/`: `BrandMark`, `LinkButton` (an Arc button that is a link) and `plan-records.ts`, the one way to read checked map records.

## Rules for both teams

- Style with Arc tokens only: `--background`, `--surface`, `--foreground`, `--text-secondary`, `--border`, `--accent`, the `--space-*`, `--radius-*`, `--text-*` and `--shadow-*` scales. No hex values in component CSS.
- Fonts: `--font-display` (Geist) for headings, `--font-body` (Inter) for everything else.
- Motion: use `motionTokens` from `components/arc/lib/motion-tokens.ts`. Springs for movement, `duration.considered` at most for reveals. Always honour `useReducedMotion()`.
- Captions, map ids and page numbers come from `plan-records.ts`, never from model output or hand-typed copy.
- Sample numbers must be labelled as samples (see the `Sample numbers` badge in the council preview).

## Residents team (phone first)

Reference: the hero answer card (`components/suaraplan/answer-demo.tsx`) and the resident preview (`sides-preview.tsx`).
Use `SegmentedControl` for language, `Card` with `details` for maps (it opens a quick look), `Badge` for checked records, `TextReveal` for a new answer.

## Council team (desktop first)

Reference: the council preview in `sides-preview.tsx` and the sign-in flow in `sign-in-panel.tsx`.
Use `MetricCard` and `BarChart` for counts. If a chart Arc lacks is needed, add it from PanelUI Web and map its shadcn tokens to the Arc tokens above.
Council sign-in is a design preview only: no account exists and nothing is sent. Whether officers sign in at all is decided in milestone M1.

## Scroll story

`/story` (`components/suaraplan/plan-story.tsx`) tells the idea as the page scrolls: the draft plan is a frosted folder that opens, and pages lift out beside the explanation.
Scroll progress becomes CSS custom properties (`--open`, `--lift`, `--done`) and the stylesheet does the geometry, so retiming a beat means editing the numbers in `beat` and `sheets`.
It uses Arc's dark tokens scoped to the page (`.scope`), so Arc components inside render dark.
