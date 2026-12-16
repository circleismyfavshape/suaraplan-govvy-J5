<p align="center">
  <img src="docs/banner.jpg" alt="SuaraPlan by Govvy" width="720" />
</p>

<h1 align="center">SuaraPlan by Govvy</h1>

<p align="center"><strong>So every resident's voice lands on the right page.</strong></p>

<p align="center">Ask about a council plan in your own words. Get the council's own map and page back, in plain language, and be counted.</p>

<p align="center">
  <a href="https://d3b0vix8fuzkad.cloudfront.net">Live site</a> ·
  <a href="#why-this-exists">The problem</a> ·
  <a href="#a-residents-path">See the flow</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#tech-stack">Tech stack</a> ·
  <a href="#team-quickstart">Team quickstart</a> ·
  <a href="#team">Team</a>
</p>

---

Petaling Jaya's council, MBPJ, is replanning three neighbourhoods: Seksyen 19, 51 and 51A. Zoning, road upgrades, new routes, public wifi, parks and development around the train stations are all in one draft plan. A resident who wants to comment has simple questions: **is my street in this, what exactly are they proposing, and how do I say something the council can act on?**

SuaraPlan answers those questions in one flow. A 3D tour shows what the plan proposes, place by place. A resident then asks in English, Bahasa Malaysia or a mix. SuaraPlan finds which of the plan's 18 proposal maps the question belongs to and shows that map with its caption, page and a link to the exact page of the official PDF. Follow-up questions such as "explain this in simple English" keep the context. Every matched question is counted against its map, so the council can see where residents are speaking up.

Built by team Govvy for **AWS CendekiAwan 2026**, fully serverless on AWS, hosted in the Asia Pacific (Malaysia) Region. Amazon Bedrock runs Nova 2 Lite through a global cross-Region inference profile.

> **Historical example, not an official MBPJ service.** The demo uses MBPJ's September 2025 draft, *Draf Rancangan Kawasan Khas (RKK) Seksyen 19, 51 & 51A*. Its public consultation ran from 26 September to 27 October 2025 and is closed. SuaraPlan labels it as a historical example. Nothing is submitted to the council; the feedback draft can only be copied.

> **The AI picks the map. It never writes the reference.** Every caption, page number, map image and link comes from records checked against the council's PDF. The model only decides which map fits the question.

| See the plan | Ask in your own words | Follow up in plain English |
| --- | --- | --- |
| ![3D tour stop for the station areas, with the council's map one tap away](docs/screenshots/02-3d-tour.jpg) | ![Answer card for a Malay question about the Jalan 19/9 playground, showing page 114 of 164](docs/screenshots/03-answer.jpg) | ![Plain-English explanation of the playground map with points taken from the map](docs/screenshots/04-follow-up.jpg) |

## Why this exists

Councils in Malaysia publish local plans for public comment, but the documents are built for planners, not residents.

- **The plan is hard to read.** This one is a 38 MB, 164-page PDF in Bahasa Malaysia, with its 18 proposal maps spread from page 47 to page 142. It was open for comment for about a month.
- **Useful feedback needs a reference.** A comment the council can act on names the plan, the map and the page. Most residents don't know where to find them.
- **A general chatbot is not safe here.** The first link we were given pointed to an older 2024 draft, with different pages and a "Smart Tunnel" that the 2025 draft does not mention. The council has taken that link down, but the older file is still archived online, so a model that has seen it, or is handed it, can quote a superseded plan with confidence. SuaraPlan only uses checked records from the September 2025 draft.
- **A chatbot helps one person.** SuaraPlan also gives the council a count of questions per map, in both languages, without storing what anyone wrote.

## A resident's path

1. **See the plan.** A 3D map of the three sections, with a seven-stop guided tour: the three sections, the Seksyen 51A road upgrades (B1.3), the new routes (B1.5), the station areas (H1.2), the Beacon Hospital health hub (H1.3) and the Jalan 19/9 playground (E1.3). Each stop has **See the council's map** and **Ask about this**. Tapping a section's name lists every map the plan has for it.
2. **Ask.** Type or speak a concern in English, BM or a mix, such as *"Taman permainan di Jalan 19/9 akan dibaiki ke?"* The waveform above the chat is the plan itself, one bar per page; the matching page lights up when the map is found.
3. **Read the answer.** The card leads with a plain summary of what is proposed, then why this map fits, the items listed on road maps (with cost and phasing where the plan gives them), the council's map and caption, and a link straight to that page of the official PDF.
4. **Follow up.** Ask "I don't understand, what exactly is the playground?" or "how much will it cost?" SuaraPlan explains the same map in 3 to 5 plain points taken from that map's own record, and says so plainly when the map doesn't cover something.
5. **Prepare feedback.** **This is the one: prepare a feedback draft** opens an editable draft with the document, map, page and link already filled in, plus the resident's own words. No AI writes any part of it.
6. **Be counted.** The question is counted against its map. The council view lists the most-asked maps with counts in BM and English.

When a question could fit more than one map, SuaraPlan asks one short question instead of guessing. Questions outside the plan, or about a single house, crossing or tree, get a clear answer that the plan doesn't cover them, with the nearest map when there is one.

| The home page | The feedback draft and council view |
| --- | --- |
| ![Home page: the plan is 164 pages, your voice belongs on one of them](docs/screenshots/01-home.jpg) | ![Feedback draft prefilled with document, map and page, beside the council view of counts per map](docs/screenshots/05-draft-and-council-view.jpg) |

## The 18 maps

SuaraPlan covers every proposal map in the plan. Page labels are the ones printed on the council's pages.

| Topic | Maps |
| --- | --- |
| **Land use and zoning** | A1.1 Seksyen 19 (D-3) · A1.2 Seksyen 51 (D-6) · A1.3 Seksyen 51A (D-10) |
| **Roads and junctions** | B1.1 Seksyen 19 upgrades (D-17) · B1.2 Seksyen 51 upgrades (D-20) · B1.3 Seksyen 51A upgrades to existing roads (D-23) · B1.4 Seksyen 51 new routes (D-25) · B1.5 Seksyen 51A new routes (D-27) |
| **Public wifi** | C1.1 Seksyen 19 (D-30) · C1.2 Seksyen 51 (D-31) · C1.3 Seksyen 51A (D-32) |
| **Parks and playgrounds** | E1.1 Seksyen 19 recreation areas (D-64) · E1.2 Seksyen 51A recreation areas (D-65) · E1.3 Jalan 19/9 playground (D-66) · E1.4 Railway reserve landscaping (D-68) |
| **Jobs, transit and health** | H1.1 High-tech and semiconductor zone (D-86) · H1.2 Transit-oriented development around the stations (D-88) · H1.3 Health hub and care-economy network (D-90) |

B1.3 and B1.5 have the most detail: their road items, costs and phases come from a hand-verified record (`backend/chat/proposals.json`).

## What is real?

| Information | Origin and limits |
| --- | --- |
| Captions, page labels, PDF pages, map images | Read from the council's PDF by `scripts/build_catalogue.py`, which checks the file's SHA-1 before using it. Never edited by hand. |
| Road items, costs and phases (B1.3, B1.5) | Hand-verified against the PDF; `backend/chat/proposals.json` is a byte-for-byte copy of the original evidence file. |
| 3D map shapes | OpenStreetMap data through Nominatim (`scripts/build_geo.py`). Only places the plan names are drawn. Station areas are 400 m and 800 m circles, as in map H1.2. B1.5's new routes are not drawn because they don't exist yet; the tour links to the council's map instead. |
| Which map fits | Chosen by Amazon Nova 2 Lite, then validated in code against the allowed outcomes and the 18 map IDs. |
| Plain-English explanations | Written by the model from that one map's checked entry. A line is kept only if every number, road number, item code, cost and year in it appears in that entry. For B1.3 and B1.5, whose records give a cost and phases, a question about cost or timing is answered with that record's own line, and lines saying the plan gives no cost or date are removed. These are pattern checks: they catch the phrasings we have seen, not every possible one. |
| Council view counts | Real counts from questions on the live site. One question adds one count at most: it is counted when the reply settles on a single map, or as "outside the plan". Replies that show several maps to choose from, follow-ups and tunnel questions are not counted against a map. Test traffic carries `x-suaraplan-test: 1` and is not counted. No names or message text are stored. |
| The consultation | Closed on 27 October 2025. The 2025 draft does not mention a Smart Tunnel; that silence does not show a project was cancelled, and SuaraPlan says only what the draft says. |

**SuaraPlan does not judge whether a proposal will happen, or how it affects a specific house or street.** It shows what the council's map says and where to find it.

## How it works

```mermaid
flowchart LR
    R[Resident's browser] -->|website| CF[Amazon CloudFront + private S3 bucket]
    R -->|POST /chat, POST /feedback,<br/>GET /pulse, GET /briefing, GET /voice| AG[Amazon API Gateway<br/>API key + usage plan]
    AG --> L[AWS Lambda<br/>Python 3.13]
    L -->|Converse API, tool use| B[Amazon Bedrock<br/>Amazon Nova 2 Lite]
    L --> C[(Checked catalogue<br/>figures.json, proposals.json)]
    L <-->|counts only| D[(Amazon DynamoDB)]
    PDF[MBPJ draft plan PDF] -->|build_catalogue.py| C
    OSM[OpenStreetMap] -->|build_geo.py| CF
```

1. The browser sends the last 10 messages of the conversation to `POST /chat`.
2. The Lambda asks Amazon Bedrock to classify the concern with a tool, so the model can only return an outcome, a map ID, candidate maps, a language and a short reason.
3. The Lambda validates all of it. Anything outside the allowed outcomes or the 18 map IDs is rejected, and free text that contains a link, page number, cost, year or another map's code is dropped. Code also corrects known traps: any message that mentions a tunnel gets the one checked statement whatever the model chose, road names shared by B1.3 and B1.5 get the clarifying question, and station questions placed on a zoning map move to the station map.
4. The Lambda builds the reply from the checked catalogue: caption, printed page, PDF page, link and map image. The model never supplies a reference.
5. For a follow-up about a map already shown, a second, narrow Bedrock call sees only that map's checked entry and the latest question, and returns a short answer with 3 to 5 points. Each point is checked as described above. An amount after "RM" must be the whole figure the plan prints: "RM 68 million" is accepted for RM 68,000,000, while "RM 68,000", "RM 66 million" (rounded) or "RM 66m" is dropped. If nothing usable is left, the map card is shown instead.
6. A question that settles on one map adds one to that map's count in DynamoDB, by language. Follow-ups are not counted again. If validation fails, nothing from the model is shown and the resident is asked to try again in different words.

| Outcome | When | What the resident sees |
| --- | --- | --- |
| `MATCH` | One map clearly fits | The answer card for that map |
| `CLARIFY` | The topic or section is unclear, or 2 to 3 maps could fit | One question with choices |
| `BOTH` | The resident says "not sure" or asks to see them all | Every candidate map |
| `EXPLAIN` | A follow-up about a map already shown | Plain-English points from that map's record |
| `TOO_SPECIFIC` | A single house, crossing, tree, lot or compensation | What the plan covers, with the nearest map when there is one |
| `OUT_OF_SCOPE` | Not about this plan or these sections | What SuaraPlan can help with |
| `TUNNEL_NOT_MENTIONED` | Any question about a tunnel | The 2025 draft does not mention one |

Replies follow the resident's language. Mixed messages get BM; anything with no clear language gets English.

## Tech stack

### AWS (hosted in Asia Pacific (Malaysia), `ap-southeast-5`; Bedrock inference through a global profile)

| Service | What it does here |
| --- | --- |
| Amazon Bedrock | Runs Amazon Nova 2 Lite (`global.amazon.nova-2-lite-v1:0`, a global cross-Region inference profile) through the Converse API with tool use. Two calls: a classifier that picks the map, and, for follow-ups, a narrow explainer that sees only that one map's checked entry. |
| AWS Lambda | One Python 3.13 function (`backend/chat/app.py`, 512 MB, 25 s timeout): calls Bedrock, validates the output, builds every reply from the checked catalogue, and serves the council counts. |
| Amazon API Gateway | REST API with `POST /chat`, `POST /feedback`, `GET /pulse`, `GET /briefing` and `GET /voice`. Needs an API key. A usage plan limits it to 2 requests a second (burst 5) and 1,000 a day. CORS only allows the CloudFront site. |
| Amazon DynamoDB | On-demand table of counts per map, split by English and BM. It never stores names or message text. |
| Amazon Transcribe | Streaming speech-to-text for voice input when the browser has none, in English (en-US) or Malay (ms-MY), in ap-southeast-1. The browser streams to it directly through a 60-second signed link; nothing is stored. |
| Amazon S3 | Private bucket holding the website, plan data and map images. |
| Amazon CloudFront | Serves the site over HTTPS from the private bucket through Origin Access Control. |
| AWS SAM and AWS CloudFormation | `infra/template.yaml` defines the application stack, and `infra/github-frontend-deploy.yaml` defines the frontend deployment role. |
| AWS IAM | The Lambda uses a scoped role to call Bedrock and update or scan its own table. GitHub Actions uses OIDC for frontend releases, and developers use a browser sign-in for local AWS commands. |
| Amazon CloudWatch Logs | Lambda logs, kept for 14 days. The logs record outcomes, not resident messages. |

### AI

- **Amazon Nova 2 Lite on Amazon Bedrock** for understanding residents in English, Bahasa Malaysia and Manglish.
- **Tool use (structured output)**, so the model returns an outcome and a map ID, never free-form references.
- **Code-side validation** of every field and every explanation line, as described in [How it works](#how-it-works).
- **Amazon PartyRock** for the first prototype. Its prompt was adapted for the Lambda (see [Project history](#project-history)).

### Website

- Next.js App Router with React, TypeScript and CSS, built and served by Bun.
- **MapLibre GL JS 5.6** for the 3D map, with **OpenFreeMap** vector tiles (OpenMapTiles schema) and extruded buildings.
- **Web Speech API** for voice input in English (`en-US`) and Bahasa Malaysia (`ms-MY`). The browser's speech service is the only thing that opens the microphone; the plan waveform follows its sound events. An earlier version also opened the microphone for a level meter, which could leave recognition hearing silence. Voice input needs a browser with a speech service: Chrome, Edge or Safari. Firefox has none, so the Speak button stays hidden there, and Brave and some other Chromium browsers report a network error.
- Clipboard API, `<dialog>`, IntersectionObserver and `prefers-reduced-motion` support.
- **Overpass** typeface bundled locally with Fontsource.

### Data

- **MBPJ's draft plan**, *Draf Rancangan Kawasan Khas (RKK) Seksyen 19, 51 & 51A*, September 2025 ([PDF](https://www.mbpj.gov.my/sites/default/files/laporan_kajian_rkk_seksyen_19_51_dan_51a.pdf), 164 pages). The source of every caption, page and map.
- **PyMuPDF** in `scripts/build_catalogue.py` reads captions, printed page labels and words per page, and renders the map images.
- **OpenStreetMap** data through the **Nominatim** API (ODbL) in `scripts/build_geo.py`, for section boundaries, roads, stations and Beacon Hospital.

### Development and testing

- **Varlock** validates the checked-in environment schema and injects configuration into development commands.
- **Doppler** stores the shared `my-partyrock-app` project's `dev` configuration.
- Vitest and React Testing Library for the application, plus Python `unittest` for the Lambda.
- `tests/live_acceptance.py` for acceptance runs against the deployed API.
- `scripts/local.mjs` starts Next.js on Bun alongside the Python Lambda adapter with either Bedrock or a local mock.
- AWS CLI v2, AWS SAM CLI, a PowerShell deploy script, Git and GitHub.
- **Kiro** for spec-driven development, with project rules in `.kiro/steering/project.md`.

## Working on the code

### Project rules

These are the rules the project was built on. Keep them when you change anything.

- **References come from code, never from the model.** Captions, page labels, PDF pages, links and map images come only from the catalogue.
- **Never edit `backend/chat/figures.json` by hand.** Change `scripts/build_catalogue.py` and rebuild it from the PDF.
- **Never edit anything in `AWS cendi/`.** It is the original PartyRock evidence.
- **Don't guess.** No invented page numbers, map details or effects on individual streets.
- **Store counts only.** The DynamoDB table holds a map ID, counts and a timestamp. Never message text or anything that identifies a resident.
- **Infrastructure as code.** Keep the application stack in `infra/template.yaml` and the GitHub deployment role in `infra/github-frontend-deploy.yaml`.
  Use profile `sandbox` and region `ap-southeast-5` for local AWS commands.
  Use temporary AWS credentials.
  Deploy the Lambda source directly through SAM because it uses the Python standard library and boto3.
- **Never send `temperature` or `topP` to Bedrock.**

The full list is in `.kiro/steering/project.md`.

### Layout

```text
.env.schema                  Typed environment schema validated by Varlock (pulls shared dev config from Doppler)
package.json                 Bun scripts, Next.js, Vitest and Varlock tooling
app/(arc)/page.tsx           Landing page (Arc UI); /sign-in sits beside it
app/(resident)/ask/page.tsx  The resident app at /ask
app/components/              Tour, chat, answer cards, feedback draft and council view
app/lib/                     Map integration, plan data helpers and API clients
app/{chat,pulse,feedback,briefing}/route.ts  Next.js server routes for the Lambda API
app/(arc)/council/           Council view: overview, issues (list, board, detail panel), maps, activity, report
public/plan.json           The 18 map records plus words per page, for the plan waveform
public/geo.json            Section boundaries, roads, stations and Beacon Hospital for the 3D map
public/images/             Council map pages (PNG originals and JPEG previews)
out/config.js           API address and key, generated at deploy time (git-ignored)
backend/chat/app.py          The Lambda: Bedrock calls, validation, replies, counts
backend/chat/figures.json    All 18 proposal maps, built from the PDF (do not edit by hand)
backend/chat/proposals.json  Hand-verified road records for B1.3 and B1.5
infra/template.yaml          AWS SAM template for the application stack
infra/github-frontend-deploy.yaml  CloudFormation template for GitHub OIDC and the frontend deployment role
scripts/                     Deploy, local server, catalogue and map-data builders
tests/                       Local unit tests and live acceptance tests
test-results/                Latest live acceptance and consistency runs
docs/                        README banner and screenshots
kiro-prompts/                The prompts used to set up, build and deploy with Kiro
partyrock/                   The original PartyRock widget definitions
AWS cendi/                   Original PartyRock evidence (do not edit)
```

### Team quickstart

Get access to the GitHub repository and install Bun 1.4.5 and Node.js 24 LTS (24.15 or newer) or Node.js 26+. [Bun installation](https://bun.sh/docs/installation)
Install Python 3.11+ for the local adapter and test suite, and make `python3` available on your PATH for `bun run check`.

```sh
git clone https://github.com/circleismyfavshape/suaraplan-govvy-J5.git
cd suaraplan-govvy-J5
bun install --frozen-lockfile
bun run dev:mock
```

Open [localhost:8766](http://localhost:8766) and ask “Is there a new road in Seksyen 51A?” to try the chat and map flow.
Mock mode uses a keyword classifier, the real reply validation, and in-memory counts.
It runs with Bun and Python's standard library.
The 3D basemap loads its tiles from OpenFreeMap.

| What you're working on | Command | What you need |
| --- | --- | --- |
| UI, maps, or frontend tests | `bun run dev:mock` on port 8766 | Bun and Python with mock data |
| UI with real chat responses | `bun run dev:remote` on port 3000 | Bun and the deployed API URL and key from [Doppler or local overrides](#environment-configuration) |
| Python handler or Bedrock behavior | `bun run dev` on port 8765 | Bun, Python with `boto3`, and access to the [AWS sandbox](#local-backend-development) |

Use `PORT` to override the web port for the local adapter modes.

### Environment configuration

The checked-in [`.env.schema`](.env.schema) defines variable names, types, defaults, and which values to redact.
Varlock reads it, fetches matching values from Doppler's `my-partyrock-app` project and `dev` config, then injects the validated environment into commands such as `dev:remote` and `test:live`. [Doppler plugin](https://varlock.dev/plugins/doppler/)
Local `.env.local` values and shell variables take precedence over the shared config. [Varlock configuration precedence](https://varlock.dev/guides/secrets/)
With `DOPPLER_TOKEN` empty, Varlock resolves from the schema and local values.

1. Ask a project maintainer for a read-only service token scoped to `my-partyrock-app` → `dev`.
   Maintainers can generate one from the config's **Access** tab. [Doppler service tokens](https://docs.doppler.com/docs/service-tokens)
2. Create the git-ignored `.env.local` file at the repo root, then replace the placeholder with your token.

   ```dotenv
   DOPPLER_TOKEN=<your-read-only-dev-token>
   ```

3. Check that both API settings are populated, then start the remote mode at [localhost:3000](http://localhost:3000).

   ```sh
   bun run env:load --agent --filter=SUARAPLAN_API_URL,SUARAPLAN_API_KEY
   bun run dev:remote
   ```

   The check redacts the API key.
   The schema allows both settings to be empty for modes that use a local backend, so verify their presence even when validation succeeds.

The shared `dev` config needs these two settings for `dev:remote` and live API tests.
A maintainer can get both values from the deployed CloudFormation stack and its API Gateway usage plan. [Current deployment](REDEPLOY.md#current-deployment)

| Setting | Value to put in Doppler `dev` |
| --- | --- |
| `SUARAPLAN_API_URL` | The API Gateway stage URL, including `/prod` |
| `SUARAPLAN_API_KEY` | The API Gateway usage-plan key value |

If the shared entries are missing, ask the maintainer for those settings and put them in `.env.local` under the same names.
Keep tokens and local overrides in `.env.local` or your shell.

| Symptom | What to check |
| --- | --- |
| `/chat`, `/pulse`, `/feedback` or `/briefing` return HTTP 503 | `SUARAPLAN_API_URL` is empty. Set it to the API Gateway stage URL. |
| The remote API returns HTTP 403 | Check that the API key belongs to the configured stage and usage plan. |
| Varlock reports `dopplerBulk()` failed | Check that the token is valid for `my-partyrock-app` → `dev` and your machine can reach Doppler. |

Use `bun run env:audit` to check environment variable references against `.env.schema` and `bun run env:scan` to scan files for leaked sensitive values. [Varlock CLI](https://varlock.dev/reference/cli/load-and-run/)

### Local backend development

Use this mode to test local Python changes against Bedrock.
Set up the `sandbox` AWS profile and verify your session first. [AWS CLI setup](AGENTS.md#aws-cli)

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install boto3
TABLE_NAME= bun run dev
```

On Windows, create the environment with `python -m venv .venv` and activate it with `.\.venv\Scripts\Activate.ps1`.
In PowerShell 7.5 or newer, run `$env:TABLE_NAME = ''` before `bun run dev`. [PowerShell environment variables](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_environment_variables?view=powershell-7.5)
An empty `TABLE_NAME` keeps local questions out of the shared DynamoDB counts.
If chat reports that the AI service could not answer and the Python terminal shows `No module named 'boto3'`, activate the same virtual environment before starting Bun.

### From a change to a pull request

1. Pick a [GitHub issue](https://github.com/circleismyfavshape/suaraplan-govvy-J5/issues) and create a branch from `main`.
2. Use the local mode that fits the change, then run `bun run check` before opening a pull request.
3. Include the test results in the pull request.
   For a frontend change, run `bun run build:static` to check the S3 export.
   For a backend change, use local Bedrock mode to confirm the behavior before a maintainer deploys it with SAM.

Use `bun run build` to build the Bun-served Next.js app and `bun run start` to serve it with the API settings in `.env.local` or the server environment.
`bun run start:mock` serves the production build with mocked chat on port 8766.
After checking the static export, rerun `bun run build` before starting the server.

### Tests

```sh
bun run test          # Vitest
bun run test:watch    # Vitest watch mode
bun run test:lambda   # Python regression tests
bun run check         # Type checking, Vitest and Lambda tests
bun run test:browser  # Run with dev:mock or start:mock on port 8766
```

Use `bun run test` to invoke Vitest.
The shorter `bun test` selects Bun's own test runner.
The browser suite uses Chrome or Edge and marks chat traffic with `x-suaraplan-test: 1` to exclude it from council counts.

| Additional check | Command |
| --- | --- |
| Live model acceptance cases using Varlock configuration | `bun run test:live` |
| Browser checks against `SUARAPLAN_SITE_URL` | `bun run test:browser:live` |
| Verify the catalogue against the official PDF with PyMuPDF installed | `python3 tests/verify_catalogue.py "AWS cendi/source_dl/plan_official_current.pdf"` |

Results are in `test-results/`. The results saved there are from the deployed site on 8 December, when the acceptance run had 18 cases: 18 of 18 passed, and in the consistency run every case passed 3 of 3 times. An earlier run missed one: a question about the LRT Asia Jaya station went to the Seksyen 51A zoning map, because the zoning maps print the station names as labels. Validation now moves station questions to the station map (H1.2), and asks which map the resident means when they ask about zoning near a station.

### Deploy

Frontend changes on `main` deploy through the [Deploy frontend workflow](https://github.com/circleismyfavshape/suaraplan-govvy-J5/actions/workflows/deploy-frontend.yml).
The workflow uses GitHub OIDC to obtain temporary AWS credentials, runs the project checks, and verifies the published CloudFront homepage.
Use **Run workflow** on `main` to start a frontend deployment manually.
The deployment reads the API Gateway settings from AWS when it writes `out/config.js` for the static site.
Doppler supplies shared settings for local development and live tests.

Use the AWS SAM deployment for backend and infrastructure changes.
See [REDEPLOY.md](REDEPLOY.md) for the sandbox configuration and local deployment commands.

### Rebuilding the data

- `python scripts/build_catalogue.py "AWS cendi/source_dl/plan_official_current.pdf"` rebuilds `figures.json`, `plan.json` and the map images from the official PDF. The PDF is kept locally, not in git; download it from the link above. Needs `pip install pymupdf`.
- `python scripts/build_geo.py` rebuilds `geo.json` from OpenStreetMap.

## Current limits

- **One plan.** SuaraPlan covers the 18 proposal maps of this one MBPJ draft. Other plans need their own catalogue, built the same way from their PDF.
- **Closed consultation.** The feedback draft can only be copied. There is no submission to the council.
- **The council view is public.** It shows counts only, and it has no sign-in. Officer statuses, team assignments and notes are saved in the browser they were made in, so they are not shared between officers yet. The view loads with one request: the briefing carries the counts.
- **Resident sign-up is simulated.** Joining asks for a phone code, an address, a MyKad number and two photos, but it all runs in the browser: the demo code is 246810, the MyKad number is only checked for a valid format and date, and the photos are never uploaded. Only a first name, a section and a "verified" flag are kept, in that browser's storage. Counts are not tied to sign-up, so they are signals, not votes. Don't use a real MyKad.
- **Voice falls back to Amazon Transcribe in Singapore.** The browser's own speech recognition is used first. Where it's missing or refuses (Firefox, some in-app browsers, no Malay), the microphone audio streams from the browser to Amazon Transcribe in ap-southeast-1, through a 60-second link the API signs. Transcribe streaming for Malay isn't offered in Malaysia yet. The audio and words aren't stored; each tap is capped at 60 seconds.
- **Not yet checked:** voice input with a real microphone in every browser (the Transcribe path is checked with recorded speech in English and Malay mode), and every PDF link landing on the right page in every browser. Copying the draft to the clipboard is checked in headless Edge by `tests/browser_check.mjs`.
- **Road items are in English only.** The itemised list on the B1.3 and B1.5 cards comes from the hand-verified record, which is written in English, so it is not translated in a BM reply.
- **The daily limit is shared.** Every visitor uses the same API key and the same 1,000 requests a day. A question uses two (the answer, then the refreshed counts), so the site answers about 450 questions a day.
- **Explanations of the other 16 maps are thinner.** Only B1.3 and B1.5 have a hand-verified record. For the rest, the model explains from the caption and the words printed on the map, which carry no order. The number checks stop invented figures, but the wording can still be loose.
- **The model can still pick the wrong map.** Validation stops it from inventing a reference, and corrects known traps such as station names printed on the zoning maps, but it can't catch every valid map that doesn't fit.

Moving to production would need the council's own feeds, a review of the catalogue by planners, real identity checks for residents (such as MyDigital ID) in place of the simulated sign-up, sign-in for the council view, and a way to submit feedback through the council's official channel.

## Project history

SuaraPlan started as an **Amazon PartyRock** app with two widgets, then was rebuilt on AWS so the code, not the model, controls every reference.

| PartyRock widget | AWS version |
| --- | --- |
| Widget 1, Static Text "SuaraPlan" | `app/components/questions.tsx` hero |
| Widget 2, Chat Box "Tanya SuaraPlan" | `app/components/resident-app.tsx` chat, `POST /chat`, `backend/chat/app.py` |

The Lambda's system prompt is adapted from the Widget 2 prompt. It keeps the catalogue facts and the case rules, and replaces the free-text answer format with a structured outcome, because the code now writes the captions and links. The first version covered the two Seksyen 51A road maps; it was then extended to all 18 maps, a 3D tour of the plan, plain-English follow-ups and the council view.

## Team

SuaraPlan is built by team **Govvy** for AWS CendekiAwan 2026.

| Member |
| --- |
| [Khaled Morshed](https://github.com/jeffyoh312) |
| [Ahmed Sayedgotb](https://github.com/circleismyfavshape) |
| [Sari Kefel](https://github.com/SariKefel) |
| [Mustafe Abdulahi Ahmed](https://github.com/Musteab) |
| [Ahmad Lawal Shuaibu](https://github.com/ahmadl-s) |
