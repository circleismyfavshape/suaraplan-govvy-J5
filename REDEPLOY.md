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
| Bedrock model | Set by the `ModelId` parameter: `global.anthropic.claude-haiku-5-5`, with `global.anthropic.claude-haiku-4-5-20251001-v1:0` as the fallback. [Check what is live](#model). |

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

The main model is Claude Haiku 5.5 (`global.anthropic.claude-haiku-5-5`) and the fallback is Claude Haiku 4.5 (`global.anthropic.claude-haiku-4-5-20251001-v1:0`). They are the `ModelId` and `FallbackModelId` parameters of `infra/template.yaml`. [docs/model-choice.md](docs/model-choice.md) records why.

`sam deploy` keeps the previous value of a parameter it is not given, so always pass both. `scripts/deploy.ps1` does, and reads them from the `MODEL_ID` and `FALLBACK_MODEL_ID` environment variables when those are set. Verify both environment overrides before deploying.

When the main model fails, the Lambda answers with the fallback. The site keeps working, so a main model that is refused on every request is easy to miss. After changing the model, check both of these:

```
aws lambda get-function-configuration --function-name my-partyrock-app-app-chat --profile sandbox --region ap-southeast-5 --query "Environment.Variables.[MODEL_ID,FALLBACK_MODEL_ID]"
aws logs filter-log-events --log-group-name /aws/lambda/my-partyrock-app-app-chat --filter-pattern '"Main model failed"' --profile sandbox --region ap-southeast-5 --max-items 5 --query "events[].message"
```

The first shows the model IDs the Lambda runs with. The second lists requests the fallback answered and why. A reason such as `AccessDeniedException` or `ValidationException` means the main model call was refused: it is logged as an error and sets off the `my-partyrock-app-app-logged-errors` alarm. `ThrottlingException` or a timeout means the model was busy, which is logged as a warning.

Anthropic models can be refused with "Model use case details have not been submitted". Submit the one-time form in the Bedrock console (Model catalog, then the model), wait up to 15 minutes, then run the model check below.

## Local deployments

Use the [AWS CLI instructions](AGENTS.md#aws-cli) to sign in and verify the local sandbox account before deploying.

Model check (`hi.json` holds `[{"role":"user","content":[{"text":"hi"}]}]`):

```
aws bedrock-runtime converse --profile sandbox --region ap-southeast-5 --model-id global.anthropic.claude-haiku-5-5 --messages file://hi.json --inference-config maxTokens=20
aws bedrock-runtime converse --profile sandbox --region ap-southeast-5 --model-id global.anthropic.claude-haiku-4-5-20251001-v1:0 --messages file://hi.json --inference-config maxTokens=20
```

Validate and deploy (no `sam build`):

```
sam validate --lint --template infra/template.yaml --region ap-southeast-5 --profile sandbox
sam deploy --template-file infra/template.yaml --stack-name my-partyrock-app-app --resolve-s3 --capabilities CAPABILITY_IAM --region ap-southeast-5 --profile sandbox --no-confirm-changeset --no-fail-on-empty-changeset --parameter-overrides ModelId=global.anthropic.claude-haiku-5-5 FallbackModelId=global.anthropic.claude-haiku-4-5-20251001-v1:0
```

[Account access](docs/accounts.md) covers the separate authentication stack. For an existing stack, preserve the previous `OriginKey` and `SiteOrigin` parameters. The key must never be written to browser configuration or echoed during deployment.

Run `bun run check` and `bun run build:static` locally. For an authenticated release, check the sign-in, resident and officer journeys described in the account notes. Older acceptance scripts that call unprotected endpoints directly are for the legacy local adapter only.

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
