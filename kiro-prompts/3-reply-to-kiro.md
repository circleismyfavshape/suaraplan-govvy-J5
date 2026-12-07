The AWS cendi folder is now at c:\Users\Ahmed\Desktop\my-partyrock-app\AWS cendi. Inspect it as the brief says.

Sandbox Account ID: [12 DIGITS]. It is the team leader's sandbox, from the current Active lease.

Mode is Supervised.

Design: keep the tutorial's infrastructure and security rules exactly (SAM, private S3 behind CloudFront, REST API with key and usage plan, single-model Bedrock permission, ap-southeast-5, no sam build). Follow the SuaraPlan brief for the application logic: one chat endpoint, Lambda validates the model's outcome against the allowed states and proposal IDs, and loads caption, map, page and URL from the verified catalogue in code. Do not follow Prompt 1's generic Run All page literally.

Proceed: build, deploy with Prompt 2's steps, then run test_plan.md and cases A–G against the live URL.
