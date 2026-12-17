# Redeploy notes

`scripts/deploy.ps1` builds the Next.js static export, then runs validation, deployment, configuration, sync and invalidation.
Install dependencies with `bun install --frozen-lockfile`.
For local deployments, verify the sandbox account using the [AWS CLI instructions](AGENTS.md#aws-cli).

For a new sandbox, verify the new account, then use its application stack outputs to update the GitHub role and shared Doppler `dev` settings.
The [original Kiro prompt](kiro-prompts/2-deploy.md) records the initial setup.

## Current deployment

| Item | Value |
|---|---|
| Account ID | 811136281774 |
| Region | ap-southeast-5 (Malaysia) |
| Browser sign-in region | ap-southeast-1 |
| AWS profile | sandbox |
| Stack name | my-partyrock-app-app |
| Website | https://d3b0vix8fuzkad.cloudfront.net |
| API | https://bwcxqmhvvf.execute-api.ap-southeast-5.amazonaws.com/prod (server origin, browser calls use `/api/*`) |
| Frontend bucket | my-partyrock-app-app-frontendbucket-0szeeof6ud7g |
| CloudFront distribution | E1HOCKGQI23LD6 |
| API key ID | Read the current `ApiKeyId` stack output. |
| Bedrock model | global.amazon.nova-2-lite-v1:0 |

The website address, API address, bucket, distribution and key ID all change in a new sandbox. Read them from the stack outputs.

## GitHub frontend deployments

The [Deploy frontend workflow](https://github.com/circleismyfavshape/suaraplan-govvy-J5/actions/workflows/deploy-frontend.yml) runs when frontend changes land on `main`.
Run it manually from GitHub Actions by selecting `main`.
The workflow runs `bun run check`, assumes the frontend role with GitHub OIDC, publishes the export, waits for CloudFront invalidation, and checks that the live homepage matches the build.

For a new sandbox, deploy `infra/github-frontend-deploy.yaml` as a separate CloudFormation stack with `CAPABILITY_NAMED_IAM`.
Pass the application stack ARN and its `FrontendBucketName`, `DistributionId` and `ApiKeyId` outputs as parameters.
If the AWS account already has the GitHub OIDC provider with `sts.amazonaws.com` as an audience, pass `UseExistingGitHubOidcProvider=true`.
Set `role-to-assume` in the workflow to the `GitHubFrontendDeployRoleArn` stack output and update `allowed-account-ids` to the new sandbox account.

## Model

Claude Haiku 4.5 (`global.anthropic.claude-haiku-4-5-20251001-v1:0`) is the template default, but this sandbox refuses it with "Model use case details have not been submitted". To use it, submit the one-time form in the Bedrock console (Model catalog → Claude Haiku 4.5), wait up to 15 minutes, then deploy without the `--parameter-overrides` line and rerun the live tests. Until then the app runs on Nova 2 Lite.

`sam deploy` keeps the previous value of a parameter it is not given, so always pass `ModelId` explicitly.

## Local deployments

Use the [AWS CLI instructions](AGENTS.md#aws-cli) to sign in and verify the local sandbox account before deploying.

Model check (`hi.json` holds `[{"role":"user","content":[{"text":"hi"}]}]`):

```
aws bedrock-runtime converse --profile sandbox --region ap-southeast-5 --model-id global.anthropic.claude-haiku-4-5-20251001-v1:0 --messages file://hi.json --inference-config maxTokens=20
aws bedrock-runtime converse --profile sandbox --region ap-southeast-5 --model-id global.amazon.nova-2-lite-v1:0 --messages file://hi.json --inference-config maxTokens=20
```

Validate and deploy (no `sam build`):

```
sam validate --lint --template infra/template.yaml --region ap-southeast-5 --profile sandbox
sam deploy --template-file infra/template.yaml --stack-name my-partyrock-app-app --resolve-s3 --capabilities CAPABILITY_IAM --region ap-southeast-5 --profile sandbox --no-confirm-changeset --no-fail-on-empty-changeset --parameter-overrides ModelId=global.amazon.nova-2-lite-v1:0
```

[Account access](docs/accounts.md) covers the separate authentication stack. For an existing stack, preserve the previous `OriginKey` and `SiteOrigin` parameters. The key must never be written to browser configuration or echoed during deployment.

Run `bun run check` and `bun run build:static` locally. For an authenticated release, check the sign-in, demo and logout journeys described in the account notes. Older acceptance scripts that call unprotected endpoints directly are for the legacy local adapter only.

Deploy from `main` only, after the change is merged. `scripts/deploy.ps1` uploads whatever is in the folder, so a deploy from an unmerged branch leaves the live site ahead of GitHub.

## What to redeploy after a change

- Backend or template changed: `sam validate --lint`, then `sam deploy` as above.
- For website changes, use the GitHub frontend workflow or run `scripts/deploy.ps1 -FrontendOnly` locally.

## Clean up

Empty the frontend bucket, then:

```
sam delete --stack-name my-partyrock-app-app --region ap-southeast-5 --profile sandbox --no-prompts
```

## Origin key

CloudFront adds the API key on requests to API Gateway. Credentials for the development proxy live in Doppler. API Gateway usage limits complement server-side authentication.
