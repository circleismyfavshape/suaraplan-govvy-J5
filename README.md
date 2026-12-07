# SuaraPlan

A Petaling Jaya resident describes a road concern in Bahasa Malaysia, English or a mix. SuaraPlan finds which of two council proposals matches, shows the original council map and its page reference, and asks one question when both proposals fit.

The demo covers two road proposals in Seksyen 51A from MBPJ's 2025 Draf Rancangan Kawasan Khas (RKK) Seksyen 19, 51 & 51A. The public consultation ran from 26 September to 27 October 2025 and is closed, so the app labels it as a historical example.

## Status

| Feature | Status |
|---|---|
| Proposal matcher | Live at https://d3b0vix8fuzkad.cloudfront.net (region `ap-southeast-5`, model `global.amazon.nova-2-lite-v1:0`). |
| Acceptance tests on the deployed API | 11 of 11 `test_plan.md` cases pass, each 5 of 5 in a repeat run (7 Dec 2026). See `test-results/`. |
| Browser checks | Not done. The page, the maps, the Copy buttons and the two PDF link landings have not been checked in a browser. |
| Editable feedback draft | Deployed, but never exercised in a browser. Treat it as untested until case G is run by hand. |

The feedback draft is built in the browser from the confirmed catalogue record and the resident's own words. No AI writes any part of it. The consultation is closed, so the only action is "Copy draft".

See `REDEPLOY.md` for the deployment details and commands.

## How it works

1. The browser sends the last 10 messages to `POST /chat`.
2. The Lambda asks Amazon Bedrock (`bedrock-runtime.converse`) to classify the concern. The model returns only an outcome, a proposal ID, a language and short free text.
3. The Lambda validates that output against the allowed outcomes (`MATCH`, `CLARIFY`, `BOTH`, `OUT_OF_SCOPE`, `TOO_SPECIFIC`, `TUNNEL_NOT_MENTIONED`) and proposal IDs (`B1.3`, `B1.5`).
4. The Lambda loads the caption, printed page, PDF page, link and map image from `backend/chat/proposals.json`. The model never supplies a reference. Free text that contains a link, page number, cost, year or another figure's code is dropped.
5. If validation fails, the reply offers a retry with the three clarification choices.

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
| `frontend/images/*.png` | Original council map pages, identical copies of the evidence files |
| `frontend/images/*_preview.jpg` | Same-size JPEG copies for faster loading. Each links to the original PNG. |
| `backend/chat/app.py` | Lambda: Bedrock call, validation, reply built from the catalogue |
| `backend/chat/proposals.json` | Verified catalogue, identical copy of `AWS cendi/suaraplan/proposals.json` |
| `infra/template.yaml` | AWS SAM template: S3, CloudFront, API Gateway, Lambda, IAM, logs |
| `tests/test_app.py` | Local tests for validation and catalogue loading |
| `.kiro/steering/project.md` | Project rules for Kiro |
| `AWS cendi/` | Original PartyRock evidence. Do not edit. |

## Local tests

```
py -3.13 -m unittest discover -s tests
```

These tests stub Bedrock. They check the validation and the catalogue, not how the model classifies.
