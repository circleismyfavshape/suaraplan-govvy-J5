# Requirements: checklist hardening

Make SuaraPlan safe, stable, cost-controlled and documented for the CendekiAwan best-practice checklist, without changing what residents see except for one AI notice.

## Safe

1. WHEN a resident opens the website THE SYSTEM SHALL serve it over HTTPS only.
2. WHEN the chat Lambda calls the model THE SYSTEM SHALL attach the Bedrock guardrail ID and version to the call, and SHALL refuse to call the model if either is missing.
3. WHEN a message is empty, longer than 4000 characters, or the request has more than 10 messages THE SYSTEM SHALL answer 400 with a clear message and SHALL NOT call the model.
4. THE SYSTEM SHALL keep passwords and access keys out of the repository and its history.
5. WHEN the chat page is shown THE SYSTEM SHALL display, under the chat box, a line in English and Bahasa Malaysia saying that an AI picks the map and can be wrong.

## Stable

6. WHEN the model is throttled, unavailable or does not answer THE SYSTEM SHALL retry after 1, 2 and 4 seconds while the 22-second request budget allows, and THEN SHALL show "The AI is busy. Please try again in a moment."
7. THE SYSTEM SHALL limit requests to 2 per second (burst 5) and 1000 per day through the API Gateway usage plan.
8. THE SYSTEM SHALL be redeployable to an earlier version by checking out a git tag and running `scripts/deploy.ps1`.

## Cost-controlled

9. THE SYSTEM SHALL cap every model answer with `maxTokens`.
10. WHEN the month's cost passes 50% or 75% of USD 20, or is forecast to pass 100%, THE SYSTEM SHALL email the team.
11. THE SYSTEM SHALL keep chat logs for 7 days and SHALL NOT log resident message text.

## Documented

12. WHEN the chat Lambda reports an error THE SYSTEM SHALL email the team within 5 minutes through a CloudWatch alarm and an SNS topic.
13. THE README SHALL state what the app does, show how it is built, how to redeploy, how to roll back, the model used and the date the sandbox access ends.
14. THE model prompts SHALL live in `backend/chat/prompts/*.md`, one file each, with their text unchanged.
