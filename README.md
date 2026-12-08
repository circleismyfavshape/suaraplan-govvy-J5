# SuaraPlan by Govvy

A Petaling Jaya resident says what worries them about Seksyen 19, 51 or 51A, in Bahasa Malaysia, English or a mix. SuaraPlan finds which of the council's 18 proposal maps it belongs to, shows the original map and its page, and asks one question when several maps could fit. Every question is counted against its map, so the council sees where residents are speaking up.

The demo uses MBPJ's 2025 Draf Rancangan Kawasan Khas (RKK) Seksyen 19, 51 & 51A. The public consultation ran from 26 September to 27 October 2025 and is closed, so the app labels it as a historical example.

## Why not just upload the PDF to a chatbot?

- Residents don't know the plan exists. It is a 38 MB, 164-page PDF in Bahasa Malaysia, open for comment for 30 days.
- A general chatbot can answer from the wrong document. The URL we were first given pointed to a 2024 draft with different pages and a "Smart Tunnel" that the 2025 draft dropped. SuaraPlan only uses checked records from the 2025 draft, and the AI never writes a reference.
- A chatbot helps one person. SuaraPlan also gives the council a count of concerns per map, in both languages, without storing what anyone wrote.

## Status

| Feature | Status |
|---|---|
| Proposal matcher | Live at https://d3b0vix8fuzkad.cloudfront.net (region `ap-southeast-5`, model `global.amazon.nova-2-lite-v1:0`). Covers all 18 proposal maps. |
| Council view | Live. `GET /pulse` returns counts per map from DynamoDB. Test runs send `x-suaraplan-test: 1` and are not counted. |
| Acceptance tests on the deployed API | 18 cases: the 11 `test_plan.md` cases plus 7 for the other maps. See `test-results/` for the latest run. |
| Website | A 3D tour of the plan, then the chat (below). Checked in a browser on the mock server at desktop and phone sizes, and on the live site. Voice input was not tested with a real microphone, and the PDF link landings are still unchecked. |
| Editable feedback draft | Opens, prefills and builds the copy text in the browser (mock server). Copying to the clipboard was not tested. |

The feedback draft is built in the browser from the confirmed catalogue record and the resident's own words. No AI writes any part of it. The consultation is closed, so the only action is "Copy draft".

See `REDEPLOY.md` for the deployment details and commands.

## The page

The page follows the resident's path: see the plan, ask about it, be counted.

- **See the plan.** A 3D map (MapLibre GL, OpenFreeMap tiles, extruded buildings) with a seven-stop guided tour: the three sections, the Seksyen 51A road upgrades (B1.3), the new routes (B1.5), the station areas (H1.2), the Beacon Hospital health hub (H1.3) and the Jalan 19/9 playground (E1.3). Each stop has "See the council's map" and "Ask about this". Tapping a section's name lists every map the plan has for it.
- Only places the plan names are drawn, from `frontend/geo.json` (built by `scripts/build_geo.py` from OpenStreetMap via Nominatim). Station areas are drawn as 400 m and 800 m circles. B1.5's new routes are not drawn because they don't exist yet; the tour sends residents to the council's map for them. The tour text comes from `proposals.json` and the words printed on the council's maps.
- **Ask.** The waveform above the chat is the plan itself: one bar per page, as tall as the page is wordy. The 18 map pages are coloured by topic and can be opened with a tap. It is no longer pinned to the top of the screen; each map card has its own small strip showing where its page sits in the plan.
- Speaking into the microphone makes the waveform react to your voice. When SuaraPlan finds the map, that page lights up in yellow.
- The more residents ask about a map, the taller its bar. The council view lists the most-asked maps with counts in BM and English.
- Replies follow the resident's language. Mixed messages get BM; anything with no clear language gets English.

## How it works

1. The browser sends the last 10 messages to `POST /chat`.
2. The Lambda asks Amazon Bedrock (`bedrock-runtime.converse`) to classify the concern. The model returns only an outcome, a proposal ID, a language and short free text.
3. The Lambda validates that output against the allowed outcomes (`MATCH`, `CLARIFY`, `BOTH`, `OUT_OF_SCOPE`, `TOO_SPECIFIC`, `TUNNEL_NOT_MENTIONED`) and the 18 figure IDs in `figures.json`.
4. The Lambda loads the caption, printed page, PDF page, link and map image from `backend/chat/figures.json` (road answers also use `proposals.json`). The model never supplies a reference. Free text that contains a link, page number, cost, year or another figure's code is dropped.
5. If validation fails, the reply offers a retry with the three clarification choices.
6. Follow-ups keep the context. When the resident asks about a map already shown ("explain this simply", "what exactly is the playground?", "how much will it cost?"), the classifier returns `EXPLAIN`. A second, narrow Bedrock call sees only that one map's checked entry and writes a short answer and 3 to 5 plain points. Each line is kept only if every number, road number, item code, cost and year in it appears in that map's entry. If nothing usable is left, the map card is shown instead. Follow-ups are not counted as new questions in the council view.

Answers lead with the plain-English summary, then why this map, the items listed on road maps (with cost and phasing where the plan gives them), the council's map and caption, the official PDF link, and follow-up buttons.

## PartyRock widgets and where they went

| PartyRock widget | AWS version |
|---|---|
| Widget 1, Static Text "SuaraPlan" | Header of `frontend/index.html` |
| Widget 2, Chat Box "Tanya SuaraPlan" | `frontend/index.html` chat, `POST /chat`, `backend/chat/app.py` |

The Lambda's system prompt is adapted from the Widget 2 prompt. It keeps the catalogue facts and the case rules. It replaces the free-text answer format with a structured outcome, because the code now writes the captions and links.

## Files

| Path | What it is |
|---|---|
| `frontend/index.html` | The one-page app |
| `frontend/config.js` | API address and key, generated at deploy time (not in git) |
| `scripts/deploy.ps1` | Deploys the backend stack and the website in one command |
| `scripts/local_server.py` | Runs the site and the real Lambda code on localhost, with an optional mock model |
| `frontend/images/*.png` | Original council map pages, identical copies of the evidence files |
| `frontend/images/*_preview.jpg` | Same-size JPEG copies for faster loading. Each links to the original PNG. |
| `backend/chat/app.py` | Lambda: Bedrock call, validation, reply built from the catalogue |
| `backend/chat/proposals.json` | Hand-verified road catalogue, identical copy of `AWS cendi/suaraplan/proposals.json` |
| `backend/chat/figures.json` | All 18 proposal maps, built by `scripts/build_catalogue.py` |
| `frontend/plan.json` | The same records plus words per page, for the waveform |
| `frontend/geo.json` | Section boundaries, upgraded roads, stations and Beacon Hospital for the 3D map, built by `scripts/build_geo.py` |
| `scripts/build_catalogue.py` | Reads captions, labels and pages from the official PDF, checks them and renders the maps |
| `infra/template.yaml` | AWS SAM template: S3, CloudFront, API Gateway, Lambda, DynamoDB, IAM, logs |
| `tests/test_app.py` | Local tests for validation and catalogue loading |
| `.kiro/steering/project.md` | Project rules for Kiro |
| `AWS cendi/` | Original PartyRock evidence. Do not edit. |

## Run it locally

```
pip install boto3
python scripts/local_server.py . 8766 mock
```

Open http://localhost:8766. `mock` replaces only the Bedrock call with keyword rules, so the page, validation and replies can be tested without AWS. For the real model, sign in (`aws sso login --profile sandbox`), set `$env:AWS_PROFILE = "sandbox"` and leave out `mock`.

## Deploy

```
aws sso login --profile sandbox
powershell -ExecutionPolicy Bypass -File scripts\deploy.ps1
```

Add `-FrontendOnly` when only `frontend/` changed. See `REDEPLOY.md` for what the script runs.

## Local tests

```
py -3.13 -m unittest discover -s tests
```

These tests stub Bedrock. They check the validation and the catalogue, not how the model classifies.
