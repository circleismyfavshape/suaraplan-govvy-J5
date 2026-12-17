# SuaraPlan project rules

## AWS
- Use AWS profile `sandbox` and region `ap-southeast-5` (Malaysia) for local `aws` and `sam` commands.
- IAM Identity Center sign-in region is `ap-southeast-1`.
- Never create IAM users or access keys. Never print, store or ask for secrets. Never `git push` without asking.
- Never delete anything outside this project's own CloudFormation stack.
- Manage the app in `infra/template.yaml` and GitHub deployment access in `infra/github-frontend-deploy.yaml` through CloudFormation.
- Do not run `sam build`. The Lambda uses only the Python standard library and boto3.
- Never send `temperature` or `topP` to Bedrock.

## SuaraPlan content
- `AWS cendi/` is the original PartyRock evidence. Never edit, move or delete anything in it.
- The hand-verified catalogue is `backend/chat/proposals.json`, a byte-for-byte copy of `AWS cendi/suaraplan/proposals.json`.
- The full-plan catalogue is `backend/chat/figures.json` (18 proposal maps), built only by `scripts/build_catalogue.py` from the official PDF. Never edit it by hand.
- Captions, page labels, PDF pages, links and map images come only from that catalogue in code. Model output never supplies a source reference.
- The model returns only an outcome, a proposal ID, a language and short free text. Lambda validates all of it.
- The consultation closed on 27 October 2025. The app labels it as a historical example.
- The 2025 draft does not mention a Smart Tunnel. Its silence does not establish that a project was cancelled.
- Scope is the 18 proposal maps of this one plan. B1.3 and B1.5 keep their tested road rules.
- The feedback table (`PulseTable` in `infra/template.yaml`) holds counts per map (questions, and feedback by stance, language and tag) and the feedback forms residents choose to send. Never store a chat message or anything that identifies a resident in it. Accounts, sessions and MyKad review records live in the separate stack `infra/accounts.yaml` and never join that table.
- Questions (`POST /chat`) are counted, never kept: only the map and the language.
- Feedback (`POST /feedback`) adds to the `FEEDBACK#<map>` counts and, when the resident wrote something, saves one `FORM#<time>#<reference>` item: map, stance, language, one tag from `ISSUE_TAGS`, the resident's section, the time and the words after `redact()` removes phone numbers, MyKad numbers, emails and other long digit runs. A form expires after 90 days through the table's TTL. The words are never logged.
- Officers see a form's words and section, never who sent it. The browser never sends a name, MyKad, phone, address or photo with feedback.
- There is no public reset endpoint, no demo mode and no sample dashboard. `backend/chat/entry.py` denies every route that it does not list, and checks the session's role on each private one.
- The council briefing (`GET /briefing`) ranks issues in code. The model writes only plain sentences, which are dropped if they contain a number, a page or a link.
- No submission to MBPJ and no GIS routing. Residents have real accounts in Amazon Cognito and pass a manual MyKad photo review before they reach the app; `docs/accounts.md` is the reference. Never log a MyKad photo, a phone number, an email, a password, a code or a cookie. Officers sign in at `/council/sign-in` with accounts an administrator creates.
- Voice input uses the browser first, then Amazon Transcribe streaming in ap-southeast-1 through a 60-second link from GET /voice. Never proxy or store audio or transcripts.
