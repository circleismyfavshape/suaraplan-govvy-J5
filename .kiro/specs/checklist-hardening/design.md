# Design: checklist hardening

Architecture is unchanged: CloudFront and S3 serve the site, API Gateway calls the Python Lambda, which calls Bedrock and DynamoDB. The only new AWS resources watch it from the side.

## Changes by area

| Area | Change | Where |
|---|---|---|
| Slow or busy model | Bedrock client with 3 s connect and 12 s read timeouts and botocore retries off. `_with_retry` retries busy or slow errors after 1, 2 and 4 s while the 22 s budget allows. `is_busy_error` makes the handler return 429 "The AI is busy". | `backend/chat/app.py` |
| Log retention | 14 days becomes 7. | `infra/template.yaml` (`ChatLogGroup`) |
| Error alarm | `AlertTopic` (SNS, email) and `ChatErrorAlarm` (Lambda `Errors`, Sum, 5 minutes, at least 1). | `infra/template.yaml` |
| Budget | `MonthlyBudget`, USD 20, alerts at 50% and 75% actual and 100% forecast. A separate stack in `us-east-1`, because AWS Budgets does not exist in `ap-southeast-5`. | `infra/budget.yaml` |
| Alert emails | `AlertEmail1` to `AlertEmail5` parameters. `deploy.ps1` fills them from the `ALERT_EMAILS` environment variable so addresses stay out of the repository. | `infra/template.yaml`, `scripts/deploy.ps1` |
| AI notice | One `ai-notice` paragraph under the chat box. | `app/components/composer.tsx` |
| Prompts | The four prompts move to `backend/chat/prompts/` (inside the Lambda package) and are loaded by `_load_prompt`. | `backend/chat/` |
| Rollback | Git tag `known-good-YYYYMMDD` after a checked deploy, steps in the README. | `README.md` |

## Decisions

- Prompts sit in `backend/chat/prompts/`, not a root `prompts/` folder, because the Lambda package is the `backend/chat/` directory.
- The Lambda timeout stays 25 s so it ends before API Gateway's 29 s limit.
- Quota errors are reported at once instead of retried, because they do not clear in seconds.
- The budget and alarm do not change request handling, so they cannot break the app.
- No new database and no stored message text. The counts table is unchanged.

## Risks

- The sandbox role may be refused on Budgets. Then the budget resource is removed and C1 is recorded as N/A.
- Alert emails reach nobody until each person confirms the SNS subscription.
- A 12 s read timeout could cut off a slow but valid answer. It is a single constant if it needs raising.
