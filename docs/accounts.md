# Account access

## Ways to use SuaraPlan

| Entry point | What happens |
| --- | --- |
| [Create a resident account](https://d3b0vix8fuzkad.cloudfront.net/join) | Enter your first name, phone number, section and email. Enter the six-digit email code and choose a password. Upload the front of your MyKad for review. Sign back in after approval and enter the final email code. |
| [Resident sign-in](https://d3b0vix8fuzkad.cloudfront.net/sign-in) | Sign in with email and password. Choose **Finish verifying my email** to request a new code for an unfinished registration. **Forgot password?** sends a recovery code to a verified email. Opening the sign-in or join page while signed in goes straight to the app. |
| [Council portal](https://d3b0vix8fuzkad.cloudfront.net/council/sign-in) | A separate address that the public site doesn't link to. An administrator assigns the account and password. Officers can read the live briefing and feedback. The MyKad queue also needs the review PIN, and the private review key once per browser. Public registration and email recovery are disabled for officers. |
| [Privacy policy](https://d3b0vix8fuzkad.cloudfront.net/privacy) and [terms](https://d3b0vix8fuzkad.cloudfront.net/terms) | Public notices in English and Bahasa Malaysia. Contact: privacy@suaraplan.com. |

The MBPJ consultation is closed. Submitting feedback here sends it to SuaraPlan only. Email verification establishes access to an inbox. Mobile numbers and sections are self-reported.

## MyKad review

1. Residents verify their email and choose a password. Sign-in before activation only resumes registration. A limited upload or activation session lasts 15 minutes. A pending application displays the one-to-two-business-day estimate without granting access to the resident app.
2. The browser fits a JPEG or PNG into a 960 × 600 image. Cover the MyKad number, address and unnecessary details before taking the photo. The server validates the fixed-size PNG, strips metadata and writes to a separate private S3 bucket with server-side encryption. No ID image goes to Bedrock or the feedback table.
3. In **Council → MyKad**, enter the review PIN. On a browser that hasn't been trusted yet, also enter `SUARAPLAN_MYKAD_REVIEW_KEY` from shared Doppler dev. That sets an HTTP-only device cookie for 30 days, tied to the officer account, so the PIN alone works from then on. Only trust a private device. Each unlock gives a five-minute grant tied to the current session. The queue locks on tab hiding or after five minutes. Review one photo and confirm the name before approving. An unreadable card can be returned for a new photo at the next sign-in. This is a manual document check. It cannot establish that the uploader owns the ID.
4. A decision removes access to the photo, requests immediate S3 deletion and clears identifying fields from the review record. Unreviewed applications expire after seven days. S3 lifecycle and DynamoDB TTL deletion are asynchronous. The resident can resubmit an expired photo.
5. Approval starts a single-use email challenge in a separate Cognito Lite activation pool. The server generates exactly six digits, preserving leading zeroes, and sends them as a temporary Cognito invitation to the verified address. A resend replaces the previous code. The temporary credential expires in one day. The approval endpoint requires the temporary credential challenge and consumes the approved state once. Older emails with letters must be replaced using **Send another code**. Sign-in always uses the original resident pool. If delivery failed, sign in and select **Send another code**. Activation requires both the existing resident credentials and a successful confirmation. The activated DynamoDB entry contains only a hashed user ID and state.
The consultation is closed. Before collecting official applications, limit access to individual staff, review identity and consent requirements with the council, and agree on deletion and incident procedures.

## Storage and permissions

* Amazon Cognito Lite manages credentials in separate resident and officer pools. It holds the resident’s first name, phone number, email and section. Registration starts with a random password that the app discards. Only after Cognito accepts the code does the server set the password chosen by the email owner. This permission is scoped to the resident pool.
* The browser receives a secure, HTTP-only, same-site session cookie. Lambda looks up its digest in DynamoDB and checks expiry and role for each private request. Session records contain a role and, for residents, the first name and section. Residents stay signed in for 30 days on each device, so a refresh or a return visit keeps them signed in. Signing in on a phone doesn't sign out a laptop. Logout ends that device's session. Completing password recovery writes a revocation time that ends every earlier resident session. Officer sessions last 12 hours on each device, so several officers can share the council account without signing each other out. Applicant sessions last 15 minutes and keep one active login.
* The separate feedback table holds counts and forms. The server supplies the section from the signed-in profile. Contact fields and account IDs stay out of the form. Pattern checks remove common identifiers from comments, but people can still identify themselves in free text. Do not include names or addresses.
* The browser uses same-origin `/api/*` routes. CloudFront disables API caching and adds the origin key. Lambda checks methods, request sizes, JSON content type, origin and permissions in [entry.py](../backend/chat/entry.py). A URL, a form field or browser storage cannot grant an officer session.

## Limits and costs

* [Cognito’s built-in email allowance](https://docs.aws.amazon.com/cognito/latest/developerguide/quotas.html) is shared across the AWS account. SuaraPlan caps sign-up, approval, resend and recovery at 45 attempts per day. The counter resets at 09:00 UTC (5 pm in Malaysia). Each completed registration uses at least two messages, so at most 22 complete registrations fit in a day without other requests. A failed attempt can consume a slot. Other pools can exhaust the AWS allowance earlier.
* [Server checks](../backend/chat/accounts.py) limit email requests by address and IP, lock an account for 15 minutes after 10 wrong passwords (correct sign-ins never count), throttle code attempts, and use generic responses to reduce account disclosure. Repeated identical feedback on the same proposal is blocked for two minutes. Per-network caps are set high (200 sign-in requests per 15 minutes, 40 code emails per hour, 150 chat or feedback requests per minute) because a venue's Wi-Fi puts many people behind one address. The API allows 50 requests per second, bursts of 100 and 100,000 a day.
* The session table uses 8 provisioned reads and 10 provisioned writes per second. The review table adds 4 of each. Private S3 requests and storage may incur charges. Check the account’s remaining [DynamoDB](https://aws.amazon.com/dynamodb/pricing/) and [Cognito Lite](https://aws.amazon.com/cognito/pricing/) allowances. The existing on-demand feedback table, API, AI and speech services can incur charges. Throttling is a best-effort safeguard. There is no SMS or paid CAPTCHA.

## Operations

Use the shared [my-partyrock-app / dev](https://dashboard.doppler.com/workplace/f99677b1f57a58cd5e26/projects/my-partyrock-app/configs/dev) configuration. The single officer account uses `SUARAPLAN_COUNCIL_DEMO_EMAIL` and `SUARAPLAN_COUNCIL_DEMO_PASSWORD`. Anyone who can read these secrets can sign in and read live forms. Use individual officer accounts with MFA before handling official submissions.

The development proxy reads `SUARAPLAN_SITE_URL`, `SUARAPLAN_API_URL` and `SUARAPLAN_API_KEY`. Keep all secrets out of client code, static assets, Git, test output and screenshots. Local mock mode serves public pages only. It has no sign-in.

[Verify the AWS account](../AGENTS.md#aws-cli) before deployment. The `suaraplan-accounts` CloudFormation stack uses [infra/accounts.yaml](../infra/accounts.yaml). Deploy it first. The [application stack](../infra/template.yaml) imports its outputs. On first deployment, supply the HTTPS site origin and a random alphanumeric `OriginKey` of 40 to 100 characters through the deployment SDK without logging it. Keep that key in sync with Doppler. Set the application parameter `ReviewKeyHash` to the lowercase SHA-256 hex digest of the review key, and `ReviewPinHash` (NoEcho) to `hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(ReviewKeyHash), 300000).hex()`. To change the PIN, set `REVIEW_PIN_HASH` to the new value when running `scripts/deploy.ps1`. Either hash empty disables private upload and review. Anyone who can read all shared dev secrets can obtain both officer credentials and the review key. Preserve existing values on subsequent [deployments](../REDEPLOY.md). The Cognito pools are retained on stack deletion.

## Release checks

1. Run the frontend, type and Lambda checks and the static build. The account tests use local service substitutes.
2. On the live site, open `/council` while signed out. Confirm it goes to `/council/sign-in`. Confirm no public page links to the council portal.
3. With a test inbox you control, request a resident code, verify it and upload a synthetic card. Check pending access, the officer decision, final email code, sign-out and sign-in. Confirm the profile is restored. Check recovery and confirm the previous session expires. Never paste codes or passwords into an issue.
4. Verify a resident cannot read the officer briefing. Sign in as an assigned officer and open the briefing. Sign out and confirm the old session no longer works.
5. Check that no origin key is present in the static export. The older browser and acceptance scripts predate these routes and cannot verify the release on their own.
