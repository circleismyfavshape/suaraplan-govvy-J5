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
- The only database is the DynamoDB counts table: map ID, counts and a timestamp. Never store message text or anything that identifies a resident.
- A resident's view (`POST /feedback`) is stored as counts on the `FEEDBACK#<map>` row: stance, language and one issue tag from the fixed list in `ISSUE_TAGS`. The statement is read once by the model to pick the tag and is never stored or logged.
- The council briefing (`GET /briefing`) ranks issues in code. The model writes only plain sentences, which are dropped if they contain a number, a page or a link.
- No real accounts, external submission or GIS routing. Resident sign-up (`/join`) is a browser-only simulation: never send, store or log the MyKad number, address, phone or photos; only a first name, section and verified flag stay in localStorage.
- Voice input uses the browser first, then Amazon Transcribe streaming in ap-southeast-1 through a 60-second link from GET /voice. Never proxy or store audio or transcripts.
