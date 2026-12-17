<p align="center">
  <img src="docs/banner.jpg" alt="SuaraPlan by Govvy" width="720" />
</p>

<h1 align="center">SuaraPlan by Govvy</h1>

<p align="center"><strong>So every resident's voice lands on the right page.</strong></p>

<p align="center">Residents ask about a council plan in their own words. They get the council's own map and page back, in plain language, and can send their feedback straight to the council. Officers read what residents say, never who they are.</p>

<p align="center">
  <a href="https://d3b0vix8fuzkad.cloudfront.net">Live site</a> ·
  <a href="#key-features">Key features</a> ·
  <a href="#principles-to-keep">Principles to keep</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#working-on-the-code">Working on the code</a> ·
  <a href="#current-limits">Current limits</a> ·
  <a href="#team">Team</a>
</p>

---

Petaling Jaya's council, MBPJ, is replanning three neighbourhoods: Seksyen 19, 51 and 51A. Zoning, road upgrades, new routes, public wifi, parks and development around the train stations are all in one 164-page draft plan. A resident who wants to comment has simple questions: **is my street in this, what exactly are they proposing, and how do I say something the council can act on?**

SuaraPlan answers those questions in one flow. A resident signs in once with their MyKad, flies through the plan on a 3D map, then asks in English, Bahasa Malaysia or a mix. SuaraPlan finds which of the plan's 18 proposal maps the question belongs to and shows that map with its caption, page and a link to the exact page of the official PDF. The resident can ask for a simpler explanation, then send their feedback to the council. The council view updates live: it ranks what residents raise most, with an AI summary for planning officers, and shows each resident's feedback without who sent it.

Built by team Govvy for **AWS CendekiAwan 2026** (GovTech and Social Impact, "AI for Malaysia"), fully serverless on AWS in the Asia Pacific (Malaysia) Region.

> **Historical example, not an official MBPJ service.** The demo uses MBPJ's September 2025 draft, *Draf Rancangan Kawasan Khas (RKK) Seksyen 19, 51 & 51A*. Its public consultation ran from 26 September to 27 October 2025 and is closed. Nothing is submitted to the council.

| Landing page | The plan on the streets |
| --- | --- |
| ![Landing page: understand the plan for your neighbourhood](docs/screenshots/01-landing.jpg) | ![Scroll-driven 3D fly-over at the station areas, with the caption from map H1.2](docs/screenshots/02-fly-over.jpg) |

| Resident sign-up | Resident home | An answer |
| --- | --- | --- |
| ![Join as a resident: phone, address, MyKad and a photo check](docs/screenshots/03-join.jpg) | ![Personal home: what's planned for Seksyen 19, with that section's maps](docs/screenshots/04-resident-home.jpg) | ![A BM question about the Jalan 19/9 playground answered with Rajah E1.3, page 114](docs/screenshots/05-answer.jpg) |

| Council view |
| --- |
| ![Council overview: KPIs, AI summary and the issues that need attention](docs/screenshots/06-council.jpg) |

## Why this exists

Councils in Malaysia publish local plans for public comment, but the documents are built for planners, not residents.

- **The plan is hard to read.** This one is a 38 MB, 164-page PDF in Bahasa Malaysia, with its 18 proposal maps spread from page 47 to page 142. It was open for comment for about a month.
- **Useful feedback needs a reference.** A comment the council can act on names the plan, the map and the page. Most residents don't know where to find them.
- **A general chatbot is not safe here.** The first link we were given pointed to an older 2024 draft, with different pages and a "Smart Tunnel" that the 2025 draft does not mention. That file is still archived online, so a model that has seen it can quote a superseded plan with confidence. SuaraPlan only uses checked records from the September 2025 draft.
- **A chatbot helps one person.** SuaraPlan also gives the council every resident's feedback, filed by map and topic in both languages, without who sent it.

## Key features

These are the features the demo is built around. Keep them working when you change anything.

### For residents

| Feature | What it does | Where |
| --- | --- | --- |
| **Sign in with MyKad** | Residents join once: phone and one-time code, address and section, MyKad number, and a photo check. These details only prove the resident is a real person who lives in the plan area, so feedback comes from eligible residents; the council never sees them. There is no visitor mode: `/ask` sends anyone not signed in to `/join`. The whole flow is a browser-only simulation (see [Current limits](#current-limits)), with a **Use a sample resident** button for demos. | `/join`, `components/suaraplan/resident/` |
| **Practice run** | A five-step guide that opens after sign-up: ask in your own words, check it found the right map, ask for a simpler explanation, send your feedback, and what the council sees. It can be reopened from the header at any time. | `components/suaraplan/resident/practice.tsx` |
| **A home that knows your section** | "What's planned for Seksyen 19?", with that section's maps and the whole-area maps one tap away. | `app/components/questions.tsx` |
| **3D tour of the plan** | A seven-stop guided tour on a 3D map: the three sections, the Seksyen 51A road upgrades (B1.3), the new routes (B1.5), the station areas (H1.2), the Beacon Hospital health hub (H1.3) and the Jalan 19/9 playground (E1.3). It plays by itself while on screen; each stop has **See the council's map** and **Ask about this**. | `app/components/tour.tsx`, `app/lib/map.js` |
| **Ask in BM, English or a mix** | SuaraPlan picks one of the 18 maps and shows the council's map, caption, printed page and a link to that page of the PDF. Unclear questions get one short clarifying question instead of a guess. | `app/components/resident-app.tsx`, `answers.tsx` |
| **Voice in both languages** | Tap **Speak** and talk in English or BM. The browser's own speech recognition is used first; where it's missing or refuses, the audio goes to Amazon Transcribe. | `app/components/composer.tsx`, `app/lib/transcribe.ts` |
| **Plain-language follow-ups** | "Explain it more simply" or "how much will it cost?" gets 3 to 5 points taken from that map's own record, with the map and page kept beside the answer. | `POST /chat`, outcome `EXPLAIN` |
| **Send feedback to the council** | **This is the one: give feedback on this map** opens a form with the document, map, page and link filled in. The resident picks support, concern or question, writes in their own words and taps **Send to the council**. They get a reference such as `SP-3F9A1C` and the topic it was filed under, and it shows up in the council view within 15 seconds. **The council hears you, never who you are:** only the resident's section goes with it, and phone numbers, MyKad numbers and emails typed into the words are removed before saving. The text can still be copied. | `app/components/answers.tsx`, `POST /feedback` |

### For the council

| Feature | What it does |
| --- | --- |
| **Summary** | One sentence on what residents are raising most, the numbers behind it in words, where residents stand (concern, question, support), the topics they raise as a ranked list, and the maps they talk about most with a resident's own words beside each. |
| **Feedback** | Every resident's feedback, newest first: their words, stance, section, the map and the topic, filtered by stance, section, topic or words. Never a name, MyKad, phone number or address. |
| **Maps** | All 18 of the plan's maps by theme, with how much each has heard from residents. Open any map for its summary, a suggested next step, the residents' words and its page in the plan. |
| **Copy for the team** | Each map puts everything above into plain text for an email or a minute, so the officer can take it to the people in charge. Following up happens outside SuaraPlan. |
| **Report** | One printable page, or a PDF to send: the summary, topics, the busiest maps and what residents said. |
| **AI summary** | Summary sentences are written by the model from the counts only, in English or BM, and labelled. If the AI is unavailable, template sentences from the same counts are used. |
| **Reset demo** | Deletes every question count and piece of feedback, for everyone, after a confirmation, so a demo starts clean. |

The council view fetches the briefing when it opens and again every 15 seconds while it is on screen, so new feedback appears without a reload; feedback that arrived while it was open is marked **New** and counted beside **Feedback** in the menu. The council view is at `/council` (`components/suaraplan/council/`).

### The landing page

One scroll-driven story, paced for someone reading as they scroll (`app/(arc)/page.tsx`, `components/suaraplan/`):

1. **The folder.** The draft plan as a clear folder that opens, lifts pages out and explains what SuaraPlan does (`plan-story.tsx`).
2. **Every map, checked.** All 18 maps as a wall that settles flat and lights up one topic at a time (`landing/sections.tsx`).
3. **Fly-over.** A full-screen 3D map that moves to each proposal as its caption scrolls past. It never catches the scroll wheel (`landing/fly-over.tsx`).
4. **For residents, for the council, why trust it,** and a closing call to join.

## Principles to keep

These are the promises the product makes. The UI states them, so the code must keep them.

- **The AI picks the map. It never writes the reference.** Every caption, page number, map image and link comes from records checked against the council's PDF. The model only decides which map fits.
- **The council hears you, never who you are.** Officers read a resident's feedback and see their section. They never see a name, MyKad number, phone number, address or photo: those stay in the resident's browser, and numbers like them typed into the feedback are removed before it is saved.
- **Sign-up proves eligibility, nothing more.** The MyKad, address and photo check exist to show the resident is a real person who lives in the plan area. They are never sent with feedback.
- **Questions are counted, never kept.** A chat question adds one to its map's count. Only feedback a resident chooses to send is kept, and it is deleted after 90 days.
- **Counts are signals, not votes.** Sign-up is simulated in this demo. Say so wherever counts are shown.
- **Don't guess.** No invented page numbers, map details or effects on individual streets. When the plan doesn't cover something, say so.
- **BM and English are equal.** Every answer follows the resident's language; mixed messages get BM.
- **Be honest about the demo.** The consultation is closed and shown as a historical example; sign-up is a demo; sample numbers are labelled.

## What is real?

| Information | Origin and limits |
| --- | --- |
| Captions, page labels, PDF pages, map images | Read from the council's PDF by `scripts/build_catalogue.py`, which checks the file's SHA-1 before using it. Never edited by hand. |
| Road items, costs and phases (B1.3, B1.5) | Hand-verified against the PDF; `backend/chat/proposals.json` is a byte-for-byte copy of the original evidence file. |
| 3D map shapes | OpenStreetMap data through Nominatim (`scripts/build_geo.py`). Only places the plan names are drawn. Station areas are 400 m and 800 m circles, as in map H1.2. B1.5's new routes are not drawn because they don't exist yet. |
| Which map fits | Chosen by Amazon Nova 2 Lite, then validated in code against the allowed outcomes and the 18 map IDs. |
| Plain-English explanations | Written by the model from that one map's checked entry. A line is kept only if every number, road number, item code, cost and year in it appears in that entry. These are pattern checks: they catch the phrasings we have seen, not every possible one. |
| Topic of feedback | Picked from the resident's words by the model, from a fixed list of 12 topics. The words are never logged. |
| Feedback forms | What residents sent from the live site, with personal numbers removed by pattern checks. They catch phone numbers, MyKad numbers, emails and long digit runs, not a name someone types into their own words. |
| Council counts and AI summary | Real counts from the live site. Test traffic carries `x-suaraplan-test: 1` and is not counted or saved. The summary is written from the counts only; the model never sees residents' words for it. |
| Resident sign-up | Simulated in the browser. See [Current limits](#current-limits). |

**SuaraPlan does not judge whether a proposal will happen, or how it affects a specific house or street.** It shows what the council's map says and where to find it.

## How it works

```mermaid
flowchart LR
    R[Resident's browser] -->|website| CF[Amazon CloudFront + private S3 bucket]
    R -->|POST /chat, POST /feedback, POST /reset,<br/>GET /pulse, GET /briefing, GET /voice| AG[Amazon API Gateway<br/>API key + usage plan]
    AG --> L[AWS Lambda<br/>Python 3.13]
    L -->|Converse API, tool use| B[Amazon Bedrock<br/>Amazon Nova 2 Lite]
    L --> C[(Checked catalogue<br/>figures.json, proposals.json)]
    L <-->|counts and feedback forms,<br/>no identity| D[(Amazon DynamoDB)]
    R -.->|voice fallback, signed 60 s link| T[Amazon Transcribe<br/>ap-southeast-1]
    PDF[MBPJ draft plan PDF] -->|build_catalogue.py| C
    OSM[OpenStreetMap] -->|build_geo.py| CF
```

### Asking a question (`POST /chat`)

1. The browser sends the last 10 messages of the conversation.
2. The Lambda asks Amazon Bedrock to classify the concern with a tool, so the model can only return an outcome, a map ID, candidate maps, a language and a short reason.
3. The Lambda validates all of it. Anything outside the allowed outcomes or the 18 map IDs is rejected, and free text that contains a link, page number, cost, year or another map's code is dropped. Code also corrects known traps: any message that mentions a tunnel gets the one checked statement, road names shared by B1.3 and B1.5 get the clarifying question, and station questions placed on a zoning map move to the station map.
4. The Lambda builds the reply from the checked catalogue: caption, printed page, PDF page, link and map image.
5. For a follow-up about a map already shown, a second, narrow Bedrock call sees only that map's checked entry and returns 3 to 5 points, each checked as described above. If nothing usable is left, the map card is shown instead.
6. A question that settles on one map adds one to that map's count, by language.

| Outcome | When | What the resident sees |
| --- | --- | --- |
| `MATCH` | One map clearly fits | The answer card for that map |
| `CLARIFY` | The topic or section is unclear, or 2 to 3 maps could fit | One question with choices |
| `BOTH` | The resident says "not sure" or asks to see them all | Every candidate map |
| `EXPLAIN` | A follow-up about a map already shown | Plain-language points from that map's record |
| `TOO_SPECIFIC` | A single house, crossing, tree, lot or compensation | What the plan covers, with the nearest map when there is one |
| `OUT_OF_SCOPE` | Not about this plan or these sections | What SuaraPlan can help with |
| `TUNNEL_NOT_MENTIONED` | Any question about a tunnel | The 2025 draft does not mention one |

### Sending feedback (`POST /feedback`)

The browser sends the map, the stance, the language, the resident's words and their section. Nothing else: no name, MyKad, phone or address.

1. The model reads the words once to pick one topic from a fixed list (`ISSUE_TAGS`).
2. The Lambda adds one to the map's stance, language and topic counts.
3. It runs `redact()` over the words, which replaces phone numbers, MyKad numbers, emails and other long digit runs with `[removed]`, and saves the form with a reference and a 90-day expiry. DynamoDB's TTL deletes it after that.
4. It returns the reference and the topic. The log records the map, stance and topic, never the words.

### The council view (`GET /briefing`, `POST /reset`)

The briefing returns the counts and the newest 200 forms in one response. The council view fetches it again every 15 seconds while it is on screen. **Reset demo** calls `POST /reset`, which deletes every item in the table.

### The council briefing (`GET /briefing?lang=en|ms`)

Code ranks the maps with the most feedback. The model then writes a short overview, a headline and a suggested next step per issue from those counts only, in the requested language. Lines in the wrong language, or that fail validation, are replaced with template sentences. `GET /pulse` returns the counts and forms without the AI sentences.

### Voice (`GET /voice?lang=en|ms`)

The browser's Web Speech API is tried first (`en-US` or `ms-MY`). If the browser has none (Firefox, some in-app browsers) or its speech service refuses, the composer asks the API for a presigned WebSocket link to Amazon Transcribe streaming, valid for 60 seconds. The browser streams 16 kHz audio straight to Transcribe in Singapore and only the words come back. Nothing passes through the Lambda and nothing is stored. Transcribe streaming for Malay isn't offered in the Malaysia Region yet, which is why it runs in `ap-southeast-1`.

## Tech stack

### AWS (Asia Pacific (Malaysia), `ap-southeast-5`)

| Service | What it does here |
| --- | --- |
| Amazon Bedrock | Runs Amazon Nova 2 Lite (`global.amazon.nova-2-lite-v1:0`, a global cross-Region inference profile) through the Converse API with tool use: the classifier, the explainer, the topic tagger and the council briefing. |
| Amazon Bedrock Guardrails | One guardrail (`ChatGuardrail`) on every model call: it checks the resident's message going in and the model's answer coming out for hate, sexual content, insults, violence, misconduct and prompt attacks. A blocked message gets a short bilingual reply and nothing from the model. The Lambda makes no model call without it. |
| AWS Lambda | One Python 3.13 function (`backend/chat/app.py`, 512 MB, 25 s timeout). Uses only the standard library and boto3. |
| Amazon API Gateway | REST API with `POST /chat`, `POST /feedback`, `POST /reset`, `GET /pulse`, `GET /briefing` and `GET /voice`. Needs an API key. A usage plan limits it to 5 requests a second (burst 10) and 10,000 a day, which leaves room for the council view's live refresh. CORS only allows the CloudFront site. |
| Amazon DynamoDB | On-demand table of counts per map (by stance, language and topic) and the feedback forms residents send, which expire after 90 days through TTL. It never stores a name, MyKad, phone number, address or chat message. |
| Amazon Transcribe | Streaming speech-to-text for the voice fallback, in `en-US` or `ms-MY`, in `ap-southeast-1`. |
| Amazon S3 and CloudFront | A private bucket holds the static site, plan data and map images; CloudFront serves it over HTTPS through Origin Access Control. |
| AWS SAM and CloudFormation | `infra/template.yaml` defines the application stack; `infra/github-frontend-deploy.yaml` defines the GitHub deployment role. |
| AWS IAM | The Lambda's role can only invoke the chosen model, apply its own guardrail, read and write its own table, and sign Transcribe streaming links. GitHub Actions uses OIDC; developers use IAM Identity Center sign-in. |
| Amazon CloudWatch Logs | Lambda logs, kept for 14 days. They record outcomes, never resident messages. |

### Website

- **Next.js 16** (App Router, static export) with **React 19** and **TypeScript**, built and served by **Bun**.
- **Arc UI** as the design foundation (`components/arc/`): tokens, buttons, inputs, badges, the segmented control, the one-time-code input, the animated counter, the site header and footer. The design language is described in [`docs/design-language.md`](docs/design-language.md).
- **Motion** (`motion/react`) for scroll-driven and enter animations. Everything holds still under `prefers-reduced-motion`.
- **MapLibre GL JS 5.6** for the 3D map, with **OpenFreeMap** vector tiles and extruded buildings.
- **Geist** and **Inter** typefaces bundled with Fontsource; **Lucide** icons.
- **Web Speech API** and **Amazon Transcribe streaming** for voice input.

### Data

- **MBPJ's draft plan** ([PDF](https://www.mbpj.gov.my/sites/default/files/laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf), 164 pages), the source of every caption, page and map.
- **PyMuPDF** in `scripts/build_catalogue.py` reads captions, printed page labels and words per page, and renders the map images.
- **OpenStreetMap** data through **Nominatim** (ODbL) in `scripts/build_geo.py`.

### Development and testing

- **Varlock** validates `.env.schema` and injects configuration; **Doppler** holds the shared `dev` configuration.
- **Vitest** and React Testing Library for the website; Python `unittest` for the Lambda; `tests/live_acceptance.py` against the deployed API; `tests/browser_check.mjs` in headless Chrome or Edge.
- **Kiro** for spec-driven development, with project rules in `.kiro/steering/project.md`.

## Working on the code

### Project rules

The full list is in `.kiro/steering/project.md` and [`AGENTS.md`](AGENTS.md). The ones that matter most:

- **References come from code, never from the model.** Never edit `backend/chat/figures.json` by hand; change `scripts/build_catalogue.py` and rebuild it from the PDF.
- **Never store who a resident is.** Feedback forms keep the words (after `redact()`) and the section, nothing that identifies the resident. Chat questions are only counted. Logs never hold residents' words. Browser storage holds only the first name, section and verified flag of the simulated sign-up.
- **Never edit anything in `AWS cendi/`.** It is the original PartyRock evidence.
- **Infrastructure as code.** Keep the application stack in `infra/template.yaml`. Use profile `sandbox` and region `ap-southeast-5`.
- **Never send `temperature` or `topP` to Bedrock.**
- **Keep the README's [Current limits](#current-limits) true.** The UI repeats them, so update both together.

### Layout

```text
app/
  (arc)/                   Landing page (/), /join, /sign-in and /council, on Arc UI
  (resident)/ask/          The resident app at /ask (signed-in residents only)
  components/              Resident app: tour, chat, answer cards, composer, plan waveform
  lib/                     API client, plan data, 3D map (map.js, map.css), tour stops, voice (transcribe.ts), wording
  {chat,feedback,pulse,briefing,voice,reset}/route.ts   Dev-server routes that forward to the Lambda API
components/
  arc/                     Arc UI components and design tokens
  suaraplan/landing/       Landing sections and the 3D fly-over
  suaraplan/resident/      Sign-up, practice run, resident header and profile
  suaraplan/council/       Council view
  suaraplan/plan-story.tsx The landing page's opening folder story
backend/chat/
  app.py                   The Lambda: Bedrock calls, validation, replies, counts, briefing, voice links
  figures.json             All 18 proposal maps, built from the PDF (do not edit by hand)
  proposals.json           Hand-verified road records for B1.3 and B1.5
public/                    plan.json, geo.json and the council's map images
infra/                     AWS SAM template and the GitHub deployment role
scripts/                   Deploy, local server, catalogue and map-data builders
tests/                     Vitest, Lambda unit tests, live and browser checks
test-results/              Latest live acceptance and consistency runs
docs/                      Banner, screenshots and the design language
kiro-prompts/, partyrock/  How the project was set up with Kiro, and the original PartyRock widgets
AWS cendi/                 Original PartyRock evidence (do not edit)
```

### Team quickstart

Install Bun 1.4.5, Node.js 24 LTS or newer, and Python 3.11+ (with `python3` on your PATH).

```sh
git clone https://github.com/circleismyfavshape/suaraplan-govvy-J5.git
cd suaraplan-govvy-J5
bun install --frozen-lockfile
bun run dev:mock
```

Open [localhost:8766](http://localhost:8766), choose **Join as a resident**, then **Use a sample resident**. Ask "Is there a new road in Seksyen 51A?" to try the chat. Mock mode uses a keyword classifier, the real reply validation and in-memory counts, so it needs no AWS access. The 3D basemap loads its tiles from OpenFreeMap. Voice works through the browser; the Transcribe fallback needs the deployed API.

| What you're working on | Command | What you need |
| --- | --- | --- |
| UI, maps, or frontend tests | `bun run dev:mock` on port 8766 | Bun and Python |
| UI with real answers | `bun run dev:remote` on port 3000 | The deployed API URL and key from [Doppler or `.env.local`](#environment-configuration) |
| Python handler or Bedrock behaviour | `bun run dev` on port 8765 | Python with `boto3` and access to the [AWS sandbox](#local-backend-development) |

### Environment configuration

[`.env.schema`](.env.schema) defines the variables. Varlock fetches values from Doppler's `my-partyrock-app` project, `dev` config, and injects them into commands such as `dev:remote` and `test:live`. Values in `.env.local` or your shell take precedence.

1. Ask a maintainer for a read-only Doppler service token scoped to `my-partyrock-app` → `dev`.
2. Put it in the git-ignored `.env.local`: `DOPPLER_TOKEN=<your-read-only-dev-token>`.
3. Check the API settings are present, then start remote mode:

   ```sh
   bun run env:load --agent --filter=SUARAPLAN_API_URL,SUARAPLAN_API_KEY
   bun run dev:remote
   ```

| Setting | Value |
| --- | --- |
| `SUARAPLAN_API_URL` | The API Gateway stage URL, including `/prod` |
| `SUARAPLAN_API_KEY` | The API Gateway usage-plan key value |

| Symptom | What to check |
| --- | --- |
| API routes return HTTP 503 | `SUARAPLAN_API_URL` is empty. |
| The API returns HTTP 403 | The key doesn't belong to the configured stage and usage plan. |
| Varlock reports `dopplerBulk()` failed | The token is invalid for `my-partyrock-app` → `dev`, or Doppler is unreachable. |

`bun run env:audit` checks variable references against the schema; `bun run env:scan` looks for leaked secrets.

### Local backend development

Sign in to the `sandbox` profile and confirm the account first ([AWS CLI setup](AGENTS.md#aws-cli)), then:

```sh
python3 -m venv .venv
source .venv/bin/activate        # Windows: .\.venv\Scripts\Activate.ps1
python -m pip install boto3
TABLE_NAME= GUARDRAIL_ID=<id> GUARDRAIL_VERSION=<version> bun run dev
```

An empty `TABLE_NAME` keeps local questions out of the shared counts. The guardrail's ID and version are the stack's `GuardrailId` and `GuardrailVersion` outputs; without them the Lambda makes no model call. In PowerShell, set each with `$env:NAME = '...'` first.

### Tests

```sh
bun run check         # Type checking, Vitest and Lambda tests: run before every pull request
bun run test          # Vitest only (bun test would pick Bun's own runner)
bun run test:lambda   # Python regression tests
bun run build:static  # Check the static export that goes to S3
bun run test:browser  # Headless browser checks, with dev:mock or start:mock running
```

| Additional check | Command |
| --- | --- |
| Live model acceptance cases | `bun run test:live` |
| Browser checks against the live site | `bun run test:browser:live` |
| The catalogue against the official PDF (needs PyMuPDF) | `python3 tests/verify_catalogue.py "AWS cendi/source_dl/plan_official_current.pdf"` |

The saved results in `test-results/` are from the deployed site on 8 December: 18 of 18 acceptance cases passed, and every case passed 3 of 3 times in the consistency run.

### Deploying

- **Website:** every push to `main` that touches `app/`, `components/`, `public/` or the build settings deploys automatically through the [Deploy frontend workflow](https://github.com/circleismyfavshape/suaraplan-govvy-J5/actions/workflows/deploy-frontend.yml). It runs `bun run check`, publishes the static export with `scripts/deploy.ps1 -FrontendOnly`, and checks the live homepage matches the build.
- **Backend and infrastructure:** run the full deploy locally after signing in (`aws sso login --profile sandbox`):

  ```powershell
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/deploy.ps1
  ```

- **Don't run a local website deploy while the workflow is running.** Two builds uploading at once can leave pages pointing at each other's files. Wait for the workflow to finish, or use `-FrontendOnly` only when nothing is in flight.

The upload order is deliberate: new assets first, then every page whatever its size, and only then are old files deleted. See [REDEPLOY.md](REDEPLOY.md) for the sandbox configuration.

### Rebuilding the data

- `python scripts/build_catalogue.py "AWS cendi/source_dl/plan_official_current.pdf"` rebuilds `figures.json`, `plan.json` and the map images from the official PDF (kept locally, not in git). Needs `pip install pymupdf`.
- `python scripts/build_geo.py` rebuilds `geo.json` from OpenStreetMap.

## Current limits

- **One plan.** SuaraPlan covers the 18 proposal maps of this one MBPJ draft. Other plans need their own catalogue, built the same way from their PDF.
- **Closed consultation.** Feedback goes to SuaraPlan's council view, not to MBPJ. The real consultation closed on 27 October 2025.
- **Resident sign-up is simulated.** Joining asks for a phone code, an address, a MyKad number and two photos, but it all runs in the browser: the demo code is 246810, the MyKad number is only checked for a valid format and date, and the photos are never uploaded. Only a first name, a section and a "verified" flag are kept, in that browser's storage, so a resident joins again on each device. Counts are not tied to sign-up, so they are signals, not votes. Don't use a real MyKad.
- **The council view is public.** It has no sign-in, so anyone with the link can read residents' feedback (without who sent it) and press **Reset demo**, which deletes everything for everyone.
- **Personal details are removed by pattern.** `redact()` catches phone numbers, MyKad numbers, emails and long digit runs. A name or street address a resident types into their own words stays in the text.
- **Voice falls back to Amazon Transcribe in Singapore.** Where the browser can't recognise speech, the microphone audio streams to Amazon Transcribe in `ap-southeast-1`, because Malay streaming isn't offered in Malaysia yet. The audio and words aren't stored; each tap is capped at 60 seconds.
- **Not yet checked:** voice with a real microphone in every browser (the Transcribe path is checked with recorded speech in English and Malay mode), and every PDF link landing on the right page in every browser.
- **Road items are in English only.** The itemised list on the B1.3 and B1.5 cards comes from the hand-verified record, which is written in English.
- **The daily limit is shared.** Every visitor uses the same API key and the same 10,000 requests a day. A question uses two (the answer, then the refreshed counts), and an open council view uses four a minute.
- **Explanations of the other 16 maps are thinner.** Only B1.3 and B1.5 have a hand-verified record. For the rest, the model explains from the caption and the words printed on the map. The number checks stop invented figures, but the wording can still be loose.
- **The model can still pick the wrong map.** Validation stops it from inventing a reference and corrects known traps, but it can't catch every valid map that doesn't fit.

Moving to production would need the council's own feeds, a review of the catalogue by planners, real identity checks for residents (such as MyDigital ID) in place of the simulated sign-up, sign-in for the council view (and for Reset demo), named-entity redaction of residents' words, and a way to pass feedback to the council's official channel.

## Project history

SuaraPlan started as an **Amazon PartyRock** app with two widgets, then was rebuilt on AWS so the code, not the model, controls every reference.

| PartyRock widget | AWS version |
| --- | --- |
| Widget 1, Static Text "SuaraPlan" | The landing page and the resident home (`app/components/questions.tsx`) |
| Widget 2, Chat Box "Tanya SuaraPlan" | The resident chat (`app/components/resident-app.tsx`), `POST /chat`, `backend/chat/app.py` |

The Lambda's system prompt is adapted from the Widget 2 prompt. It keeps the catalogue facts and the case rules, and replaces the free-text answer format with a structured outcome, because the code now writes the captions and links. The first version covered the two Seksyen 51A road maps. It then grew to all 18 maps, a 3D tour, plain-language follow-ups, feedback sent to a live council view with an AI briefing, resident sign-up, voice in both languages and the scroll-driven landing page.

## Team

SuaraPlan is built by team **Govvy** for AWS CendekiAwan 2026.

| Member |
| --- |
| [Khaled Morshed](https://github.com/jeffyoh312) |
| [Ahmed Sayedgotb](https://github.com/circleismyfavshape) |
| [Sari Kefel](https://github.com/SariKefel) |
| [Mustafe Abdulahi Ahmed](https://github.com/Musteab) |
| [Ahmad Lawal Shuaibu](https://github.com/ahmadl-s) |
