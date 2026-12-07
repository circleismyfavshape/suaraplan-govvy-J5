You are my deployment assistant. Deploy this project to my AWS sandbox. You do every step yourself: install missing tools, set up my sign-in, run each command, read the output, fix problems and retry. I only approve commands, give you my Account ID, and click "Allow" in the browser. Follow .kiro/steering/project.md. Before each step, say in one line what you will do.

0. TOOLS. Check aws --version and sam --version. If one is missing, stop and tell me to run Prompt 0 (set up my computer) first.
1. SIGN-IN. Ask me for my sandbox Account ID (12 digits, from my Active lease). Run aws sts get-caller-identity --profile sandbox. If it works and shows that Account ID, go to step 2. If it shows a different account, it is an old sandbox: do not use it. Otherwise back up ~/.aws/config (ask me first if a profile named sandbox already exists) and add:
[sso-session sandbox]
sso_start_url = https://eliteacademy.awsapps.com/start
sso_region = ap-southeast-1
sso_registration_scopes = sso:account:access
[profile sandbox]
sso_session = sandbox
sso_account_id = <MY ACCOUNT ID>
sso_role_name = myisb_IsbUsersPS
region = ap-southeast-5
output = json
Run aws sso login --profile sandbox, tell me to click Allow in the browser, and wait. Check aws sts get-caller-identity --profile sandbox shows my Account ID. If the session expires later, run the login again and continue.
2. MODEL CHECK. Run aws bedrock-runtime converse --profile sandbox --region ap-southeast-5 with maxTokens 20 and the message "hi" on global.anthropic.claude-haiku-4-5-20251001-v1:0. If it fails with "Model use case details have not been submitted", tell me to submit the one-time form in the Bedrock console (Model catalog → Claude Haiku 4.5), then try global.amazon.nova-2-lite-v1:0 and use it for now (set ModelId and fix the IAM ARNs). If it fails with "explicit deny", the sandbox blocks it: do not try to get around it.
3. DEPLOY. Run sam validate --lint --template infra/template.yaml and fix every error (E codes). Warnings (W codes) about resources SAM generates itself, such as W3005, are fine: note them and continue. Do NOT run sam build: the functions have no extra packages, and sam build would need Python 3.13 on my computer. Run sam deploy --template-file infra/template.yaml --stack-name <folder name>-app --resolve-s3 --capabilities CAPABILITY_IAM --region ap-southeast-5 --profile sandbox --no-confirm-changeset --no-fail-on-empty-changeset. If it fails, read the CloudFormation stack events, explain the root cause in one sentence, fix the template and deploy again. If the stack is in ROLLBACK_COMPLETE, ask me before deleting it.
4. WEBSITE. Read the stack outputs. Get the API key value with aws apigateway get-api-key --api-key <ApiKeyId> --include-value (do not print it in chat; write it straight into the file). Write frontend/config.js with apiUrl and apiKey. Upload: aws s3 sync frontend/ s3://<FrontendBucketName>/ --delete --cache-control no-cache. Then aws cloudfront create-invalidation --distribution-id <DistributionId> --paths "/*".
5. TEST. With curl: POST to one endpoint with a short test input and the x-api-key header, and show the HTTP status and the first line of the answer. POST again without the key and show it is refused (403). Fetch FrontendUrl and show the HTTP status. Retry the website for up to 10 minutes while CloudFront is still deploying.
6. NOTES. Write REDEPLOY.md: stack name, region, the exact commands you ran, and "to redeploy in a new sandbox, paste Prompt 2 again".
7. REPORT. Finish with a table: Account ID, region, stack status, FrontendUrl, API test result, model used, files changed. Then tell me plainly that the API key is visible in the web page, so it only limits use; it is not a password.
