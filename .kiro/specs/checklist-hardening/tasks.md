# Tasks: checklist hardening

- [x] AI notice under the chat box (requirement 5)
- [x] Log retention 14 to 7 days (requirement 11)
- [x] Retry, timeout and busy message with unit tests (requirement 6)
- [x] Error alarm, SNS topic and USD 20 budget in the template, emails from `ALERT_EMAILS` (requirements 10, 12)
- [x] Prompts moved to `backend/chat/prompts/`, text identical (requirement 14)
- [x] README: alerts, rolling back, sandbox credentials, model (requirement 13)
- [ ] Install SAM CLI and run `sam validate --lint`
- [ ] Review the change set, then deploy with `ALERT_EMAILS` set
- [ ] Each team member confirms the SNS subscription
- [ ] Tag the checked deploy `known-good-YYYYMMDD` (requirement 8)
- [ ] Compare two models in the Bedrock playground and write `docs/model-choice.md`
- [ ] Run the three typical uses after the final deploy and record them
- [ ] Collect the evidence listed in `checklist-evidence.md`
