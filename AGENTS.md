<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Current stack

- The frontend uses Next.js App Router, React, TypeScript and plain CSS, with MapLibre GL JS and OpenFreeMap for the 3D map. [Frontend stack](README.md#website)
- API Gateway routes requests to a Python 3.13 Lambda that uses Amazon Bedrock for inference and DynamoDB for counts and residents' feedback forms (no identity, personal numbers removed).
  AWS SAM defines the infrastructure. [AWS template](infra/template.yaml)
- CloudFront serves the static Next.js export from S3.
  Check UI changes with `bun run build:static`. [Deployment guide](REDEPLOY.md)
- Use Bun for dependencies and scripts, Varlock with Doppler for environment configuration, Vitest with React Testing Library for frontend tests, and `unittest` for Lambda tests. [Scripts and dependencies](package.json)

## AWS CLI

- For project `aws` and `sam` commands, including checks of the app's Bedrock model, pass `--profile sandbox --region ap-southeast-5` (Malaysia).

Before changing AWS resources, run `aws sts get-caller-identity --profile sandbox --region ap-southeast-5 --query Account --output text`.
Proceed only if the account matches [Current deployment](REDEPLOY.md#current-deployment).

The `sandbox` profile signs in through IAM Identity Center (`sso_session = sandbox`).
If the identity check says the token has expired, run `aws sso login --profile sandbox`, have the user complete browser sign-in, then repeat the identity check.

Run `scripts/deploy.ps1` as its header shows: `powershell -ExecutionPolicy Bypass -File scripts\deploy.ps1`.
Inside an existing Windows PowerShell 5.1 session, piping it through `*>&1` turns the build's stderr into an error and stops the deploy.

Keep credentials in the AWS CLI cache and out of repository files and logs.

## UI direction

- Use Arc UI as the foundation for new and updated interface work.
  Start with its shared components and theme tokens. [Arc UI setup](https://uiarc.dev/docs/installation)
- Use PanelUI Web selectively for specialized components that fit the feature, such as charts or metric cards in the council view.
  When adding a PanelUI component, follow the `panelui-web` skill when available and map its shadcn theme tokens to the Arc UI theme.
  PanelUI Web requires Tailwind CSS v4. [PanelUI Web setup](https://panelui.dev/docs/web/installation)

## Agent skills

### Issue tracker

Track work in GitHub Issues for `circleismyfavshape/suaraplan-govvy-J5`.
See [Issue tracker](docs/agents/issue-tracker.md) when reading or publishing tickets.

### Triage labels

Use the default triage vocabulary.
See [Triage labels](docs/agents/triage-labels.md) when assigning an issue state.

### Domain docs

SuaraPlan uses a single-context layout.
See [Domain docs](docs/agents/domain.md) before exploring domain terms or architecture decisions.
