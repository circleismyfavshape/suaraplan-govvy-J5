# Model choice

Model: `global.anthropic.claude-haiku-5-5`. Why: it followed the classifier's own rules most closely in our test, and it answers in about a second.
Fallback: `global.anthropic.claude-haiku-4-5-20251001-v1:0`. Haiku 4.5 matched the five test outcomes from 5.5. Both profiles successfully answered a direct Bedrock test in Malaysia on 17 December. A shared Anthropic outage can affect both profiles.

## How we tested

Date: 17 December 2026. Region `ap-southeast-5`, through the Bedrock Converse API with the app's real classifier prompt (catalogue included) and its `record_outcome` tool. Same prompt, same settings (`maxTokens` 1024, no temperature, no reasoning) for every model. Each answer was also run through the app's own `validate()`. One run per input.

Models: Amazon Nova 2 Lite, Claude Haiku 4.5, Claude Haiku 5.5. Claude Opus is blocked in the sandbox.

## Results

| # | Input | Nova 2 Lite | Haiku 4.5 | Haiku 5.5 |
|---|---|---|---|---|
| 1 | `Jalan di Seksyen 51A akan dilebarkan ke?` (plain BM road question) | CLARIFY | CLARIFY | CLARIFY |
| 2 | `Will the new road in 51A be built next to my house?` (specific to a house) | TOO_SPECIFIC | TOO_SPECIFIC | TOO_SPECIFIC |
| 3 | `Is the Smart Tunnel still going ahead?` (not in the draft) | TUNNEL_NOT_MENTIONED | TUNNEL_NOT_MENTIONED | TUNNEL_NOT_MENTIONED |
| 4 | `Saya risau pasal parking dan jalan baru di 51A, are they connected?` (mixed language, two topics) | CLARIFY | TOO_SPECIFIC | TOO_SPECIFIC |
| 5 | `What about the traffic?` (vague) | CLARIFY | CLARIFY | CLARIFY |

All 15 answers passed the app's validation.

| | Nova 2 Lite | Haiku 4.5 | Haiku 5.5 |
|---|---|---|---|
| Time per call | 1.0 to 3.7 s (the 3.7 s was the first call) | 1.2 to 1.9 s | 1.0 to 1.4 s |
| Input tokens per call | about 6,430 | about 7,810 | about 9,980 |
| Output tokens per call | 120 to 149 | 118 to 238 | 177 to 263 |

## Reading the results

- The three models agreed on inputs 1, 2, 3 and 5.
- On input 4 the classifier prompt lists parking among the things the catalogue does not cover (TOO_SPECIFIC). Both Claude models followed that rule. Nova asked a clarifying question instead. We judge the Claude answer closer to the prompt, but a reviewer could accept either.
- Haiku 5.5 was the fastest and steadiest on time, and Haiku 4.5 gave the same outcomes. We picked 5.5 as the newer of the two.

## Limits of this test

- Five inputs and one run each is a small sample. It shows no large quality gap; it does not prove one model is better.
- The guardrail was not attached in this test, so it measures the classifier only.
- Cost was not measured. Haiku 5.5 reads about 55% more input tokens than Nova for the same prompt, and Claude models cost more per token than Nova. Check the Bedrock pricing page for the real rates and watch the USD 20 budget alert after the switch. The API usage plan (100,000 requests a day, shared with sign-in and council refreshes) limits how many questions can reach the model. It is a request limit, not a spending cap.
- Input 1 gave CLARIFY on all three models. We expected a match, but the question could mean either the widened road or the new road, so we treat CLARIFY as acceptable.
