APP NAME: [your app name]
WHAT IT DOES: [one or two sentences]

You are my build assistant. Turn the PartyRock app in the attached screenshots into a small AWS web app in this folder. Read every widget from the screenshots: its type, title, prompt text and which other widgets it uses. Also read partyrock/widgets.txt: it has the exact prompt text, so when it differs from a screenshot, the file wins. Do NOT deploy anything and do NOT run any aws or sam command yet.

FIRST create .kiro/steering/project.md with these rules, so every later chat follows them:
- AWS profile "sandbox", region ap-southeast-5 (Malaysia), on every aws and sam command.
- Never create IAM users or access keys. Never print, store or ask for secrets. Never git push without asking.
- Never delete anything outside this project's own CloudFormation stack.
- Keep everything in infra/template.yaml (infrastructure as code), not by hand in the console.

THEN create these files:
- frontend/index.html: one page, all CSS and JS inline, mobile-friendly, dark theme. One input per input widget. One output box per AI widget, each with a spinner, an error message and a Copy button. A "Run All" button that calls every AI widget at once, and a Reset button. Read the API address and key from frontend/config.js (window.APP_CONFIG = { apiUrl, apiKey }), which is generated at deploy time. Render AI output with marked and DOMPurify from a CDN (pinned versions): DOMPurify.sanitize(marked.parse(text)). Never use innerHTML with raw model text.
- frontend/config.js: a placeholder with empty values. Add it to .gitignore.
- backend/<widget_name>/app.py: one Python 3.13 Lambda per AI widget, a single file that uses only the Python standard library and boto3 (boto3 is already in the Lambda runtime). No requirements.txt, so the app deploys without Python or Docker on my computer. Use boto3 bedrock-runtime converse with the widget's own prompt as the system prompt and the input values as the user message. Model ID from the environment variable MODEL_ID. inferenceConfig maxTokens 1024 only: never send temperature or topP (newer Claude models reject them). Reject inputs longer than 4000 characters with HTTP 400. Return JSON {"text": ...}. On errors return a short JSON message, never a stack trace, and log the details. Every response includes Access-Control-Allow-Origin from the environment variable ALLOWED_ORIGIN.
- For a chatbot widget: the browser sends the last 10 messages with each request (no database needed).
- For a document widget: read the file in the browser, max 3 MB, and send it as a Converse document block.
- For an image widget: do NOT call any image model (Nova Canvas and Titan Image reached end of life on 2026-09-30; Stability models are Legacy). Use the text model to write a detailed image description and show it under "Image generation is not available. Here is the image idea:".
- infra/template.yaml (AWS SAM):
  * Transform AWS::Serverless-2016-10-31. Parameter ModelId, default global.anthropic.claude-haiku-4-5-20251001-v1:0.
  * One AWS::Serverless::Api (API Gateway REST API, stage "prod"). No Lambda Function URLs (they do not exist in ap-southeast-5) and no HttpApi.
  * Auth: ApiKeyRequired true and AddApiKeyRequiredToCorsPreflight false (so the browser's OPTIONS check works), with a usage plan: throttling rate 2, burst 5, quota 1000 per day. The key only limits use and spend; it is NOT authentication. Let API Gateway generate the key value.
  * CORS: allow only https://<the CloudFront domain>, methods POST and OPTIONS, headers Content-Type and x-api-key.
  * Each function: Timeout 25 (API Gateway stops at 29 seconds), MemorySize 512, environment MODEL_ID and ALLOWED_ORIGIN, and an AWS::Logs::LogGroup /aws/lambda/<function> with RetentionInDays 14.
  * Bedrock IAM: allow only bedrock:InvokeModel on exactly these three ARNs for the chosen model: arn:aws:bedrock:${AWS::Region}:${AWS::AccountId}:inference-profile/<model id>, arn:aws:bedrock:${AWS::Region}::foundation-model/<model id without "global."> and arn:aws:bedrock:::foundation-model/<model id without "global.">. Never use foundation-model/* or bedrock:*.
  * Website: a private S3 bucket (Block Public Access on, encryption on), a CloudFront distribution with Origin Access Control on the S3 REST endpoint (not the s3-website endpoint), DefaultRootObject index.html, redirect HTTP to HTTPS, managed CachingOptimized policy, and a bucket policy that allows only this distribution (AWS:SourceArn).
  * Outputs: FrontendUrl, ApiUrl, FrontendBucketName, DistributionId, ApiKeyId.
- README.md: what the app does, the widget list and the file list.

Do not install anything for this step; the template is checked with sam validate --lint in the deploy step. Finish with a short table: each PartyRock widget → which file and endpoint handles it. List anything you were not sure about from the screenshots.
