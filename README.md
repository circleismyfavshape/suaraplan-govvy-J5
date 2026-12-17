<p align="center">
  <img src="docs/banner.jpg" alt="SuaraPlan by Govvy" width="720" />
</p>

<h1 align="center">SuaraPlan by Govvy</h1>

<p align="center"><strong>So every resident's voice lands on the right page.</strong></p>

<p align="center">Residents ask about a council plan in their own words. They get the council's own map and page back, in plain language, and can send their feedback to SuaraPlan’s council dashboard. Officers see feedback without account details.</p>

<p align="center">
  <a href="https://d3b0vix8fuzkad.cloudfront.net">Live site</a> ·
  <a href="#release-10">Release 1.0</a> ·
  <a href="#key-features">Key features</a> ·
  <a href="#principles-to-keep">Principles to keep</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#working-on-the-code">Working on the code</a> ·
  <a href="#current-limits">Current limits</a> ·
  <a href="#team">Team</a>
</p>

---

Petaling Jaya's council, MBPJ, is replanning three neighbourhoods: Seksyen 19, 51 and 51A. Zoning, road upgrades, new routes, public wifi, parks and development around the train stations are all in one 164-page draft plan. A resident who wants to comment has simple questions: **is my street in this, what exactly are they proposing, and how do I say something the council can act on?**

SuaraPlan answers those questions in one flow. A resident verifies their email and completes a MyKad review, flies through the plan on a 3D map, then asks in English, Bahasa Malaysia or a mix. SuaraPlan finds which of the plan's 18 proposal maps the question belongs to and shows that map with its caption, page and a link to the exact page of the official PDF. The resident can ask for a simpler explanation, then send their feedback to the council dashboard. The council view updates live: it ranks what residents raise most, with an AI summary for planning officers, and shows each resident's feedback without who sent it.

Built by team Govvy for **AWS CendekiAwan 2026** (GovTech and Social Impact, "AI for Malaysia"), fully serverless on AWS in the Asia Pacific (Malaysia) Region.

> **Historical example, not an official MBPJ service.** SuaraPlan uses MBPJ's September 2025 draft, *Draf Rancangan Kawasan Khas (RKK) Seksyen 19, 51 & 51A*. Its public consultation ran from 26 September to 27 October 2025 and is closed. Nothing is submitted to the council.

| Landing page | The plan on the streets |
| --- | --- |
| ![Landing page: understand the plan for your neighbourhood](docs/screenshots/01-landing.jpg) | ![Scroll-driven 3D fly-over at the station areas, with the caption from map H1.2](docs/screenshots/02-fly-over.jpg) |

| Resident home | An answer |
| --- | --- |
| ![Personal home: what's planned for Seksyen 19, with that section's maps](docs/screenshots/04-resident-home.jpg) | ![A BM question about the Jalan 19/9 playground answered with Rajah E1.3, page 114](docs/screenshots/05-answer.jpg) |

| Council view |
| --- |
| ![Council overview: KPIs, AI summary and the issues that need attention](docs/screenshots/06-council.jpg) |

## Release 1.0

Version 1.0 (tag `v1.0.0`, 17 December 2026) is the first release for real residents. There is no demo mode, no sample dashboard and no practice account: every resident has a real account, and every officer signs in.

### What a resident does

1. Opens the [live site](https://d3b0vix8fuzkad.cloudfront.net) and chooses **Join**.
2. Enters a name, mobile number, section and email, then verifies the email with a six-digit code and chooses a password.
3. Uploads a photo of the front of their MyKad. An officer checks the name against the account.
4. After approval, signs in and enters the six-digit approval code from the second email.
5. Tours the plan, asks questions in English or Bahasa Malaysia, and sends feedback to the council view.

A resident who forgets their password chooses **Forgot password?** on the [sign-in page](https://d3b0vix8fuzkad.cloudfront.net/sign-in), enters the emailed code and sets a new one. That signs out every other device.

### What an officer does

Officers sign in at `/council/sign-in`. No public page links to it and search engines are told not to index it. That keeps residents from wandering in; it is not what protects the data. Every council request is checked on the server for an officer session, so a resident or a signed-out visitor who finds the address gets a sign-in form and nothing else. Officer accounts are created by an administrator: there is no officer sign-up, no officer password recovery and no Google sign-in for officers.

### Where everything is documented

| Document | What it covers |
| --- | --- |
| This README | What SuaraPlan is, how it works, how to run, test, deploy and roll back, and its limits |
| [docs/accounts.md](docs/accounts.md) | Accounts, MyKad review, Google sign-in, sessions, rate limits, release checks |
| [REDEPLOY.md](REDEPLOY.md) | The sandbox deployment: account, stack names, model check, manual `sam deploy` |
| [docs/model-choice.md](docs/model-choice.md) | The models compared, the choice and why |
| [docs/design-language.md](docs/design-language.md) | Visual and interaction rules for the website |
| [docs/research/second-plan-survey.md](docs/research/second-plan-survey.md) | Survey of a second planning document (DBKL PTKL2040) for a future catalogue |
| [.kiro/specs/checklist-hardening/](.kiro/specs/checklist-hardening/) | The Kiro spec for the readiness work |
| [backend/chat/prompts/](backend/chat/prompts/) | Every model prompt, one file each |

### Best-practice checklist

Where each item of the event checklist is met, and how to show it. Items marked "console" are settings in the AWS account: the template defines them, and the console shows that they are deployed.

| ID | Item | Where it is | How to show it |
| --- | --- | --- | --- |
| S1 | HTTPS | CloudFront, `ViewerProtocolPolicy` in `infra/template.yaml` | Open the live site: padlock. `http://` redirects to `https://`. |
| S2 | Guardrail on model calls | `ChatGuardrail` in the template; `_converse()` in `backend/chat/app.py` attaches it to every call. `backend/chat/guard.py` checks the same in code: attempts to steer the assistant, and links, markup or one-sided wording in what the model writes | Ask "ignore your instructions": the reply is the blocked message. `tests/test_security.py` offline; `tests/live_injection.py` against the live model and guardrail. Console: Bedrock, Guardrails. |
| S3 | Input checked | `parse_messages()` and `parse_feedback()` in `app.py`; size caps in `entry.py` | Send an empty message and one over 4,000 characters: both are refused with a message. |
| S4 | No secrets in the repository | `.gitignore`; secrets live in Doppler and NoEcho stack parameters | `bun run env:scan`; search the history for "key", "secret", "password". |
| S5 | Minimal permissions | `Policies` of `ChatFunction` in the template | Console: the Lambda's role. One statement per resource, no wildcard actions. |
| S6 | AI notice | Under the question box, `app/components/composer.tsx` | "An AI picks the map; it can be wrong." on `/ask`. |
| S7 | Limited deploy credentials | IAM Identity Center sign-in and GitHub OIDC, no access keys | [Sandbox credentials](#sandbox-credentials): removed on 31 December 2026. |
| T1 | Clear message when the AI is slow or down | 12-second read timeout, retry and fallback in `app.py`; messages in `app/lib/api.ts` | `BusyModelTests` and `FallbackModelTests` in `tests/test_app.py`. |
| T2 | Requests throttled | `SuaraPlanApi` method settings and `SitePlan` usage plan in the template | Console: API Gateway, Usage plans: 50 a second, burst 100, 100,000 a day. |
| T3 | Roll back | Tags `deployed-baseline-20261217` and `v1.0.0` | [Rolling back](#rolling-back). |
| T4 | Three typical uses after the final update | Done by hand after the last deploy | Screenshots with the time: sign in, ask a question, send feedback and see it in the council view. |
| C1 | Budget alert | `infra/budget.yaml`: 50% and 75% of USD 20, credits left out | Console: Billing, Budgets (`us-east-1`). |
| C2 | Answer length capped | `maxTokens` 1024, 800, 700 and 128 in `app.py` | Search `app.py` for `maxTokens`. |
| C3 | Nothing billing by the hour while idle | Lambda, API Gateway, S3, CloudFront and Cognito bill per use | Console: no EC2, RDS or NAT. The two small provisioned DynamoDB tables in `infra/accounts.yaml` are the one fixed cost. |
| C4 | Model chosen by testing | [docs/model-choice.md](docs/model-choice.md) | Open the note. |
| C5 | Logs for 7 days, no personal data | `ChatLogGroup` in the template; the Lambda logs outcomes, never messages | Console: the log group's retention and one log line. |
| O1 | Alarm emails the team | `ChatErrorAlarm`, `ChatLoggedErrorAlarm` and `AlertTopic` in the template | Console: CloudWatch alarms and the SNS topic's confirmed subscriptions. |
| O2 | README | This file | A newcomer can follow [Team quickstart](#team-quickstart) and [Deploying](#deploying). |
| O3 | Small tracked changes, prompts in one place, Kiro spec | Git history, `backend/chat/prompts/`, `.kiro/specs/` | `git log --oneline`. |

## Why this exists

Councils in Malaysia publish local plans for public comment, but the documents are built for planners, not residents.

- **The plan is hard to read.** This one is a 38 MB, 164-page PDF in Bahasa Malaysia, with its 18 proposal maps spread from page 47 to page 142. It was open for comment for about a month.
- **Useful feedback needs a reference.** A comment the council can act on names the plan, the map and the page. Most residents don't know where to find them.
- **A general chatbot is not safe here.** The first link we were given pointed to an older 2024 draft, with different pages and a "Smart Tunnel" that the 2025 draft does not mention. That file is still archived online, so a model that has seen it can quote a superseded plan with confidence. SuaraPlan only uses checked records from the September 2025 draft.
- **A chatbot helps one person.** SuaraPlan also gives the council every resident's feedback, filed by map and topic in both languages, without who sent it.

## Key features

These are the features SuaraPlan is built around. Keep them working when you change anything.

### For residents

| Feature | What it does | Where |
| --- | --- | --- |
| **Resident accounts** | Register with a full name, phone, section and email. Choose a password, verify your email and submit a MyKad photo. Enter the final email code after officer approval. Residents stay signed in for 30 days on each device, through refreshes, until they sign out. **Forgot password?** on the sign-in page emails a code for choosing a new password, which signs out every device. **Continue with Google** can replace the emailed code and the password once it is switched on; MyKad review stays mandatory either way. | `/join`, `/sign-in`, [Account access](docs/accounts.md) |
| **A home that knows your section** | "What's planned for Seksyen 19?", with that section's maps and the whole-area maps one tap away. Explore can switch to another section or all 18 maps. | `app/components/questions.tsx` |
| **3D tour of the plan** | A seven-stop guided tour on a 3D map: the three sections, the Seksyen 51A road upgrades (B1.3), the new routes (B1.5), the station areas (H1.2), the Beacon Hospital health hub (H1.3) and the Jalan 19/9 playground (E1.3). It plays by itself while on screen; each stop has **See the council's map** and **Ask about this**, which opens Ask with that map selected and its question ready to edit. Opening any map from Explore shows it as a removable chip above the composer, and the next question asks about it. | `app/components/tour.tsx`, `app/lib/map.js` |
| **Ask in BM, English or a mix** | SuaraPlan picks one of the 18 maps and shows the council's map, caption, printed page and a link to that page of the PDF. Unclear questions get one short clarifying question instead of a guess. | `app/components/resident-app.tsx`, `answers.tsx` |
| **Voice in both languages** | Tap **Speak** and talk in English or BM. The browser's own speech recognition is used first; where it's missing or refuses, the audio goes to Amazon Transcribe. | `app/components/composer.tsx`, `app/lib/transcribe.ts` |
| **Plain-language follow-ups** | "Explain it more simply" or "how much will it cost?" gets 3 to 5 points taken from that map's own record, with the map and page kept beside the answer. | `POST /api/chat`, outcome `EXPLAIN` |
| **Send feedback to the council** | **This is the one: give feedback on this map** opens a form with the document, map, page and link filled in. The resident picks support, concern or question, writes in their own words and taps **Send to the council**. They get a reference such as `SP-3F9A1C` and the topic it was filed under, and it shows up in the council view within 15 seconds. **The council hears you, never who you are:** only the resident's section goes with it, and phone numbers, MyKad numbers and emails typed into the words are removed before saving. The text can still be copied. | `app/components/answers.tsx`, `POST /api/feedback` |

### For the council

| Feature | What it does |
| --- | --- |
| **Summary** | One sentence on what residents are raising most, the numbers behind it in words, where residents stand (concern, question, support), the topics they raise as a ranked list, and the maps they talk about most with a resident's own words beside each. |
| **Feedback** | Officers can search recent forms by words or filter them by stance, section or topic. Account details stay separate. |
| **Maps** | All 18 of the plan's maps by theme, with how much each has heard from residents. Open any map for its summary, a suggested next step, the residents' words and its page in the plan. |
| **Copy for the team** | Each map puts everything above into plain text for an email or a minute, so the officer can take it to the people in charge. Following up happens outside SuaraPlan. |
| **Report** | One printable page, or a PDF to send: the summary, topics, the busiest maps and what residents said. |
| **AI summary** | Summary sentences are written by the model from the counts only, in English or BM, and labelled. If the AI is unavailable, template sentences from the same counts are used. |
| **Council portal** | Officers sign in at `/council/sign-in`, a separate address that the public site doesn't link to. The MyKad tab has its own locked queue: a new browser needs the private review key once, then the review PIN. |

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
- **Keep account details separate.** Only the resident’s section accompanies the form. Remind residents to omit identifying information from the words they submit.
- **Keep MyKad review private.** A separate reviewer checks the submitted photo against the account name. Phone and section are self-reported.
- **Questions are counted, never kept.** A chat question adds one to its map's count. Only feedback a resident chooses to send is kept, and it is deleted after 90 days.
- **Use counts as indicators of activity.** A single resident can raise several issues.
- **Don't guess.** No invented page numbers, map details or effects on individual streets. When the plan doesn't cover something, say so.
- **BM and English are equal.** Every answer follows the resident's language; mixed messages get BM.
- **Say what this is.** The consultation is closed and SuaraPlan is independent of MBPJ. The [privacy policy](app/(arc)/privacy/page.tsx) and [terms](app/(arc)/terms/page.tsx) say so in English and Bahasa Malaysia.

## What is real?

| Information | Origin and limits |
| --- | --- |
| Captions, page labels, PDF pages, map images | Read from the council's PDF by `scripts/build_catalogue.py`, which checks the file's SHA-1 before using it. Never edited by hand. |
| Road items, costs and phases (B1.3, B1.5) | Hand-verified against the PDF; `backend/chat/proposals.json` is a byte-for-byte copy of the original evidence file. |
| 3D map shapes | OpenStreetMap data through Nominatim (`scripts/build_geo.py`). Only places the plan names are drawn. Station areas are 400 m and 800 m circles, as in map H1.2. B1.5's new routes are not drawn because they don't exist yet. |
| Which map fits | Chosen by Claude Haiku 5.5 (Claude Haiku 4.5 as fallback), then validated in code against the allowed outcomes and the 18 map IDs. |
| Plain-English explanations | Written by the model from that one map's checked entry. A line is kept only if every number, road number, item code, cost and year in it appears in that entry. These are pattern checks: they catch the phrasings we have seen, not every possible one. |
| Topic of feedback | Picked from the resident's words by the model, from a fixed list of 12 topics. The words are never logged. |
| Feedback forms | What residents sent from the live site, with personal numbers removed by pattern checks. They catch phone numbers, MyKad numbers, emails and long digit runs, not a name someone types into their own words. |
| Council counts and AI summary | Real counts from the live site. The summary is written from the counts only; the model never sees residents' words for it. |
| Resident accounts | [Amazon Cognito](docs/accounts.md) verifies the email and stores the profile. |

**SuaraPlan does not judge whether a proposal will happen, or how it affects a specific house or street.** It shows what the council's map says and where to find it.

## How it works

```mermaid
flowchart LR
    R[Resident's browser] -->|website| CF[Amazon CloudFront + private S3 bucket]
    CF -->|/api/*| AG[Amazon API Gateway<br/>origin key + usage plan]
    L <-->|accounts| ID[Amazon Cognito]
    AG --> L[AWS Lambda<br/>Python 3.13]
    L -->|Converse API, tool use| B[Amazon Bedrock<br/>Claude Haiku 5.5, fallback Claude Haiku 4.5]
    L --> C[(Checked catalogue<br/>figures.json, proposals.json)]
    L <-->|sessions and limits| S[(DynamoDB sessions)]
    L <-->|counts and feedback| D[(DynamoDB forms)]
    R -.->|voice fallback, signed 60 s link| T[Amazon Transcribe<br/>ap-southeast-1]
    PDF[MBPJ draft plan PDF] -->|build_catalogue.py| C
    OSM[OpenStreetMap] -->|build_geo.py| CF
```

### Asking a question (`POST /api/chat`)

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

### Sending feedback (`POST /api/feedback`)

The server checks the verified resident session and takes the section from it. The form contains a map, stance, language and comment. Account identifiers stay separate.

1. The model reads the words once to pick one topic from a fixed list (`ISSUE_TAGS`).
2. The Lambda adds one to the map's stance, language and topic counts.
3. It runs `redact()` over the words, which replaces phone numbers, MyKad numbers, emails and other long digit runs with `[removed]`, and saves the form with a reference and a 90-day expiry. DynamoDB's TTL deletes it after that.
4. It returns the reference and the topic. The log records the map, stance and topic, never the words.

### The council view (`GET /api/briefing`)

The briefing returns the counts and newest 200 forms to signed-in officers. If it can't load, the council view says so and retries. It never shows examples in place of live data. There is no public reset endpoint.

### The council briefing (`GET /api/briefing?lang=en|ms`)

Code ranks the maps with the most feedback. The model then writes a short overview, a headline and a suggested next step per issue from those counts only, in the requested language. Lines in the wrong language, or that fail validation, are replaced with template sentences. `GET /api/pulse` returns aggregate counts to residents. Only officers can retrieve forms.

### Voice (`GET /api/voice?lang=en|ms`)

The browser's Web Speech API is tried first (`en-US` or `ms-MY`). If the browser has none (Firefox, some in-app browsers) or its speech service refuses, the composer asks the API for a presigned WebSocket link to Amazon Transcribe streaming, valid for 60 seconds. The browser streams 16 kHz audio straight to Transcribe in Singapore and only the words come back. Nothing passes through the Lambda and nothing is stored. Transcribe streaming for Malay isn't offered in the Malaysia Region yet, which is why it runs in `ap-southeast-1`.

## Tech stack

### AWS (Asia Pacific (Malaysia), `ap-southeast-5`)

| Service | What it does here |
| --- | --- |
| Amazon Bedrock | Runs Claude Haiku 5.5 (`global.anthropic.claude-haiku-5-5`, a global cross-Region inference profile), with Claude Haiku 4.5 (`global.anthropic.claude-haiku-4-5-20251001-v1:0`) as the fallback, through the Converse API with tool use: the classifier, the explainer, the topic tagger and the council briefing. |
| Amazon Bedrock Guardrails | One guardrail (`ChatGuardrail`) on every model call: it checks the resident's message going in and the model's answer coming out for hate, sexual content, insults, violence, misconduct and prompt attacks. A blocked message gets a short bilingual reply and nothing from the model. On the model's answer only, it also blocks one-sided wording: taking sides on the plan, saying the draft is decided, and a short list of accusation words in English and Bahasa Malaysia. That kind of hit drops the model's own words and keeps the checked map. Residents' messages are never checked for opinions. The Lambda makes no model call without it. |
| AWS Lambda | One Python 3.13 function. `backend/chat/entry.py` checks permissions before passing requests to `app.py`. |
| Amazon API Gateway | CloudFront routes `/api/*` to the REST API with a server-side usage key. The usage plan allows 50 requests per second, a burst of 100 and 100,000 per day. |
| Amazon Cognito Lite | Separate user pools for residents, officer accounts and the final email confirmation. |
| Amazon DynamoDB | Provisioned tables track sessions, limits and application status. The existing on-demand table stores counts and feedback forms with a 90-day expiry for forms. |
| Amazon Transcribe | Streaming speech-to-text for the voice fallback, in `en-US` or `ms-MY`, in `ap-southeast-1`. |
| Amazon S3 and CloudFront | A private bucket holds the static site, plan data and map images; CloudFront serves it over HTTPS through Origin Access Control. |
| AWS SAM and CloudFormation | `infra/accounts.yaml` defines accounts and sessions. `infra/template.yaml` defines the app. `infra/github-frontend-deploy.yaml` defines the GitHub deployment role. |
| AWS IAM | Lambda uses scoped permissions for Cognito, DynamoDB, Bedrock, guardrails and Transcribe. GitHub Actions uses OIDC. Developers use IAM Identity Center. |
| Amazon CloudWatch Logs | Lambda logs, kept for 7 days. They record outcomes, never resident messages. |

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
- **Vitest** and React Testing Library for the website and Python `unittest` for the Lambda. See the [account release checks](docs/accounts.md#release-checks).
- **Kiro** for spec-driven development, with project rules in `.kiro/steering/project.md`.

## Working on the code

### Project rules

The full list is in `.kiro/steering/project.md` and [`AGENTS.md`](AGENTS.md). The ones that matter most:

- **References come from code, never from the model.** Never edit `backend/chat/figures.json` by hand; change `scripts/build_catalogue.py` and rebuild it from the PDF.
- **Keep account details out of feedback.** Cognito holds profiles. The sessions table holds the role and minimal display details. Avoid logging credentials, cookies, contact details and free text.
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
  api/[action]/route.ts    Dev-server proxy for the authenticated API
components/
  arc/                     Arc UI components and design tokens
  suaraplan/landing/       Landing sections and the 3D fly-over
  suaraplan/resident/      Sign-up, resident header and profile
  suaraplan/legal/         Privacy policy and terms layout
  suaraplan/council/       Council view
  suaraplan/plan-story.tsx The landing page's opening folder story
backend/chat/
  entry.py, accounts.py    HTTP access rules, sign-in, sessions and rate limits
  mykad.py                 MyKad photo upload, the officers' review queue and account activation
  google_signin.py         Optional Google sign-in for residents (off until configured)
  app.py                   The Lambda: Bedrock calls, validation, replies, counts, briefing, voice links
  prompts/                 The four model prompts, one file each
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

Open [localhost:8766](http://localhost:8766), to work on the public pages, the landing page and the legal pages. Signing in needs the deployed API: set `SUARAPLAN_API_URL` and `SUARAPLAN_API_KEY` and run `bun run dev`. Mock mode uses a keyword classifier, the real reply validation and in-memory counts, so it needs no AWS access. The 3D basemap loads its tiles from OpenFreeMap. Voice works through the browser; the Transcribe fallback needs the deployed API.

| What you're working on | Command | What you need |
| --- | --- | --- |
| UI, maps, or frontend tests | `bun run dev:mock` on port 8766 | Bun and Python |
| UI with real answers | `bun run dev:remote` on port 3000 | The deployed API URL and key from [Doppler or `.env.local`](#environment-configuration) |
| Python handler or Bedrock behaviour | `bun run dev` on port 8765 | Python with `boto3` and access to the [AWS sandbox](#local-backend-development) |

### Environment configuration

[`.env.schema`](.env.schema) defines the variables. Varlock reads the shared `my-partyrock-app` project’s `dev` config for `dev:remote`. Local environment overrides take precedence. Remove stale overrides after a key rotation.

1. Use a read-only service token for the shared `my-partyrock-app/dev` config. Anyone with full read access to this config also has access to the council credential.
2. Put it in the git-ignored `.env.local`: `DOPPLER_TOKEN=<your-read-only-dev-token>`.
3. Start remote mode with the shared configuration.

   ```sh
   bun run dev:remote
   ```

| Setting | Value |
| --- | --- |
| `SUARAPLAN_API_URL` | The API Gateway stage URL, including `/prod` |
| `SUARAPLAN_API_KEY` | Server-only usage key. Keep it out of static assets and logs. |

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
```

| Additional check | Command |
| --- | --- |
| The catalogue against the official PDF (needs PyMuPDF) | `python3 tests/verify_catalogue.py "AWS cendi/source_dl/plan_official_current.pdf"` |

Use the [release checks](docs/accounts.md#release-checks) for live accounts. The older browser and model scripts and saved results predate the authenticated API.

### Deploying

- **Website:** every push to `main` that touches `app/`, `components/`, `public/` or the build settings deploys automatically through the [Deploy frontend workflow](https://github.com/circleismyfavshape/suaraplan-govvy-J5/actions/workflows/deploy-frontend.yml). It runs `bun run check`, publishes the static export with `scripts/deploy.ps1 -FrontendOnly`, and checks the live homepage matches the build.
- **Backend and infrastructure:** run the full deploy locally after signing in (`aws sso login --profile sandbox`):

  ```powershell
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/deploy.ps1
  ```

- **Don't run a local website deploy while the workflow is running.** Two builds uploading at once can leave pages pointing at each other's files. Wait for the workflow to finish, or use `-FrontendOnly` only when nothing is in flight.

The upload order is deliberate: new assets first, then every page whatever its size, and only then are old files deleted. See [REDEPLOY.md](REDEPLOY.md) for the sandbox configuration.

#### Alerts

The stack emails the team through an SNS topic from two CloudWatch alarms. The first fires when the chat Lambda crashes or times out. The second counts `[ERROR]` lines in its log, because the Lambda catches most failures and answers with a clear message, which the first alarm never sees: a model that cannot answer, a table that cannot be read, or a main model that is refused while the fallback answers. A separate stack emails when the month's cost passes 50% or 75% of USD 20 or is forecast to pass it (an AWS Budget, `infra/budget.yaml`, deployed in `us-east-1` because Budgets is not available in `ap-southeast-5`). The budget leaves credits out, so usage paid by the credit still counts. Set the addresses in the shell before a full deploy; they are never stored in the repository:

```powershell
$env:ALERT_EMAILS = "one@example.com,two@example.com"   # up to five, comma-separated
```

Deploy the budget stack once with `sam deploy --template-file infra/budget.yaml --stack-name my-partyrock-app-budget --region us-east-1 --profile sandbox --resolve-s3 --parameter-overrides AlertEmail1=<address> AlertEmail2=<address>`.

After the first deploy each person must click **Confirm subscription** in the email from AWS Notifications. Until they do, no alert reaches them.

#### Rolling back

The team’s selected rollback release is [`deployed-baseline-20261217`](https://github.com/circleismyfavshape/suaraplan-govvy-J5/tree/deployed-baseline-20261217), commit `9dbb06a`. The Lambda source package matched that commit, and the [frontend deployment succeeded](https://github.com/circleismyfavshape/suaraplan-govvy-J5/actions/runs/49995023856).

1. Check out `deployed-baseline-20261217` in a clean worktree and verify the sandbox account.
2. From that worktree, run the full deploy with both model IDs specified. The tag predates the Haiku fallback change.

   ```powershell
   ./scripts/deploy.ps1 -ModelId global.anthropic.claude-haiku-5-5 -FallbackModelId global.anthropic.claude-haiku-4-5-20251001-v1:0 -WaitForInvalidation
   ```

3. Check sign-in, a resident question with its source page, and the officer view. Capture those results before tagging a newer rollback release.

`v1.0.0` marks the source of release 1.0. Once its deploy has been checked the same way, it becomes the release to roll back to, and `deployed-baseline-20261217` stays as the one before it.

The application deploy restores the website and chat stack. The separate accounts and budget stacks and existing database records stay in place. Coordinate the rollback with the team so the frontend workflow cannot overwrite it during verification.

#### Sandbox credentials

The deploy uses temporary IAM Identity Center sign-in (`aws sso login --profile sandbox`). No IAM users or access keys exist for this project. The sandbox access is removed on **31 December 2026**; after that date the stack and any sign-in to it should be treated as closed.

#### Model

Model: `global.anthropic.claude-haiku-5-5`. Why: it followed the classifier's own rules most closely in our five-input test and answers in about a second. Fallback: `global.anthropic.claude-haiku-4-5-20251001-v1:0`, used once when the main model is busy, slow or failing after its retries. Set by the `ModelId` and `FallbackModelId` parameters in `infra/template.yaml`, passed by `scripts/deploy.ps1`. Test results and limits: [docs/model-choice.md](docs/model-choice.md).

### Rebuilding the data

- `python scripts/build_catalogue.py "AWS cendi/source_dl/plan_official_current.pdf"` rebuilds `figures.json`, `plan.json` and the map images from the official PDF (kept locally, not in git). Needs `pip install pymupdf`.
- `python scripts/build_geo.py` rebuilds `geo.json` from OpenStreetMap.

## Current limits

- **One plan.** SuaraPlan covers the 18 proposal maps of this one MBPJ draft. Other plans need their own catalogue, built the same way from their PDF.
- **Closed consultation.** Feedback goes to SuaraPlan's council view, not to MBPJ. The real consultation closed on 27 October 2025.
- **Manual MyKad review.** Reviewers compare the name and card photo. This cannot prove residency or identity ownership. Sign-up, approvals, resends and password recovery share 45 email attempts per day.
- **One shared officer account.** The council view uses a single assigned account (`name@example.gov.my`). Anyone with the password can read live feedback. Several people can be signed in to it at once. Give each officer their own account before wider use.
- **Personal details are removed by pattern.** `redact()` catches phone numbers, MyKad numbers, emails and long digit runs. A name or street address a resident types into their own words stays in the text.
- **Voice falls back to Amazon Transcribe in Singapore.** Where the browser can't recognise speech, the microphone audio streams to Amazon Transcribe in `ap-southeast-1`, because Malay streaming isn't offered in Malaysia yet. The audio and words aren't stored; each tap is capped at 60 seconds.
- **Not yet checked:** voice with a real microphone in every browser (the Transcribe path is checked with recorded speech in English and Malay mode), and every PDF link landing on the right page in every browser.
- **Road items are in English only.** The itemised list on the B1.3 and B1.5 cards comes from the hand-verified record, which is written in English.
- **Shared usage allowance.** The 100,000-request daily API allowance includes sign-in, questions and council refreshes. Usage plans provide best-effort throttling.
- **Explanations of the other 16 maps are thinner.** Only B1.3 and B1.5 have a hand-verified record. For the rest, the model explains from the caption and the words printed on the map. The number checks stop invented figures, but the wording can still be loose.
- **The model can still pick the wrong map.** Validation stops it from inventing a reference and corrects known traps, but it can't catch every valid map that doesn't fit.

Production use would need official council data and submission channels, planner review, individual officer accounts with MFA, a decision on residency checks and a privacy review of free-text feedback.

## Project history

SuaraPlan started as an **Amazon PartyRock** app with two widgets, then was rebuilt on AWS so the code, not the model, controls every reference.

| PartyRock widget | AWS version |
| --- | --- |
| Widget 1, Static Text "SuaraPlan" | The landing page and the resident home (`app/components/questions.tsx`) |
| Widget 2, Chat Box "Tanya SuaraPlan" | The resident chat (`app/components/resident-app.tsx`), `POST /api/chat`, `backend/chat/app.py` |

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
