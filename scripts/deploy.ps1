# Deploys SuaraPlan to the AWS sandbox: the backend stack (SAM), then the website.
#
# Needs Bun and AWS CLI v2. Full deployments also need AWS SAM CLI.
# Run from the repo root:
#   powershell -ExecutionPolicy Bypass -File scripts\deploy.ps1                 # backend + website
#   powershell -ExecutionPolicy Bypass -File scripts\deploy.ps1 -FrontendOnly   # website only
#
# CloudFront supplies the usage key at the origin. Never write it into the static export.
param(
  [string]$ModelId = $(if ($env:MODEL_ID) { $env:MODEL_ID } else { "global.anthropic.claude-haiku-5-5" }),
  [string]$FallbackModelId = $(if ($env:FALLBACK_MODEL_ID) { $env:FALLBACK_MODEL_ID } else { "global.anthropic.claude-haiku-4-5-20251001-v1:0" }),
  [switch]$FrontendOnly,
  [switch]$UseEnvironmentCredentials,
  [switch]$WaitForInvalidation
)
$ErrorActionPreference = "Stop"
$AwsProfile = if ($env:AWS_PROFILE) { $env:AWS_PROFILE } else { "sandbox" }
$Region = if ($env:AWS_DEFAULT_REGION) { $env:AWS_DEFAULT_REGION } else { "ap-southeast-5" }
$Stack = if ($env:STACK_NAME) { $env:STACK_NAME } else { "my-partyrock-app-app" }
$AwsArgs = @("--region", $Region)
if (-not $UseEnvironmentCredentials) {
  $AwsArgs += @("--profile", $AwsProfile)
}
$Root = Split-Path -Parent $PSScriptRoot
$ExportDir = Join-Path $Root "out"
Set-Location $Root

function Assert-Ok([string]$Step) {
  if ($LASTEXITCODE -ne 0) { throw "$Step failed (exit code $LASTEXITCODE)." }
}

bun run build:static
Assert-Ok "Next.js static export"

aws sts get-caller-identity @AwsArgs --output text --query Account | Out-Null
Assert-Ok "AWS session check"

if (-not $FrontendOnly) {
  sam validate --lint --template infra/template.yaml @AwsArgs
  Assert-Ok "sam validate"
  # sam deploy keeps a parameter's previous value when it is not given, so ModelId is always passed.
  # ALERT_EMAILS (comma-separated, up to five) comes from the environment so addresses stay out of the repository.
  $Overrides = @("ModelId=$ModelId", "FallbackModelId=$FallbackModelId")
  if ($env:ALERT_EMAILS) {
    $emails = @($env:ALERT_EMAILS -split "," | ForEach-Object { $_.Trim() } | Where-Object { $_ } | Select-Object -First 5)
    for ($i = 0; $i -lt $emails.Count; $i++) { $Overrides += "AlertEmail$($i + 1)=$($emails[$i])" }
  }
  # Only needed when the review PIN changes. Otherwise the stack keeps its current value. See docs/accounts.md.
  if ($env:REVIEW_PIN_HASH) { $Overrides += "ReviewPinHash=$($env:REVIEW_PIN_HASH)" }
  # Only needed to switch Google sign-in on or to change its OAuth client. Otherwise the stack keeps its values.
  if ($env:GOOGLE_CLIENT_ID) { $Overrides += "GoogleClientId=$($env:GOOGLE_CLIENT_ID)" }
  if ($env:GOOGLE_CLIENT_SECRET) { $Overrides += "GoogleClientSecret=$($env:GOOGLE_CLIENT_SECRET)" }
  sam deploy --template-file infra/template.yaml --stack-name $Stack --resolve-s3 --capabilities CAPABILITY_IAM `
    @AwsArgs --no-confirm-changeset --no-fail-on-empty-changeset `
    --parameter-overrides $Overrides
  Assert-Ok "sam deploy"
}

$outputs = aws cloudformation describe-stacks --stack-name $Stack --query "Stacks[0].Outputs" --output json `
  @AwsArgs | ConvertFrom-Json
Assert-Ok "describe-stacks"
function Get-Output([string]$Key) { ($outputs | Where-Object { $_.OutputKey -eq $Key }).OutputValue }

# Replace any previously cached public config, including builds made before the key rotation.
[IO.File]::WriteAllText((Join-Path $ExportDir "config.js"), "// Same-origin API", (New-Object Text.UTF8Encoding $false))

$bucket = "s3://" + (Get-Output "FrontendBucketName") + "/"
# s3 sync skips a file whose size is unchanged and whose copy in the bucket is newer. Rebuilt pages often keep their
# size (asset names are fixed-length hashes), so a plain sync can leave old pages pointing at deleted stylesheets.
# Order: new assets first, then every page and payload regardless of size, and only then remove the old assets.
aws s3 sync out/ $bucket --cache-control no-cache @AwsArgs
Assert-Ok "s3 sync (new files)"
aws s3 cp out/ $bucket --recursive --exclude "*" --include "*.html" --include "*.txt" --include "*.json" --include "config.js" `
  --cache-control no-cache @AwsArgs
Assert-Ok "s3 upload (pages)"
aws s3 sync out/ $bucket --delete --cache-control no-cache @AwsArgs
Assert-Ok "s3 sync (remove old files)"
$distributionId = Get-Output "DistributionId"
$invalidationId = aws cloudfront create-invalidation --distribution-id $distributionId --paths "/*" `
  @AwsArgs --output text --query Invalidation.Id
Assert-Ok "cloudfront invalidation"

$siteUrl = Get-Output "FrontendUrl"
if ($WaitForInvalidation) {
  aws cloudfront wait invalidation-completed --distribution-id $distributionId --id $invalidationId @AwsArgs
  Assert-Ok "CloudFront invalidation completion"
  $deployedHtml = (Invoke-WebRequest -Uri ($siteUrl.TrimEnd('/') + '/') -TimeoutSec 30).Content
  $exportedHtml = [IO.File]::ReadAllText((Join-Path $ExportDir "index.html"))
  if ($deployedHtml -cne $exportedHtml) {
    throw "The CloudFront homepage does not match the uploaded export."
  }
  Write-Host "Deployed and verified at $siteUrl"
} else {
  Write-Host "Deployed. Live at $siteUrl after CloudFront refreshes."
}
