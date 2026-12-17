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
Officers read a briefing and pass it on to the people responsible for a proposal. Keep the five pages visible in the sidebar on desktop and in a horizontal bar on smaller screens.

- **Overview** (`#/summary`) shows how residents responded, common topics, activity by map and the latest comments. Keep chat questions separate from questions sent as feedback.
- **MyKad** opens the locked review queue. Keep sample IDs separate from private applications and exclude all IDs from reports.
- **Feedback** lets officers follow a topic, stance or comment from the overview. Preserve filters when opening a map. Keep free-text searches out of the URL.
- **Maps** lists the checked catalogue. Use the same detail panel from any page (`#/<page>?open=<map>`), with the PDF link, counts, summary and residents’ words together.
- **Report** gives officers a printable briefing. Keep the source and sample data labels visible on paper.

Use the same colours for concern (amber), question (blue) and support (teal) throughout. Pair colours with text and counts. The EN/BM switch changes summaries and topic labels. Leave comments in the resident’s original language.

For an isolated sample preview, open `/council?sample=1`. It uses bundled examples without reading or changing the demo data. Open `/council` to test new submissions.

Council sign-in uses preassigned accounts. Keep the sample dashboard separate from the live officer session.

## Scroll story

The landing page opens with `components/suaraplan/plan-story.tsx`: the draft plan is a clear blue folder that opens as the page scrolls, and pages lift out beside the explanation. When the folder closes, the page carries on into the sections below.
Scroll progress becomes CSS custom properties (`--hero`, `--side`, `--open`, `--lift`, `--done`) and the stylesheet does the geometry, so retiming a beat means editing the numbers in `beat`, `pages` and each `Beat`'s `at`.
The folder carries no text; everything it explains sits beside it. Keep each beat to a heading and one line, so it reads at a glance.
