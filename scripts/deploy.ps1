# Deploys SuaraPlan to the AWS sandbox: the backend stack (SAM), then the website.
#
# Needs AWS CLI v2, AWS SAM CLI and a signed-in session:
#   aws sso login --profile sandbox
# Run from the repo root:
#   powershell -ExecutionPolicy Bypass -File scripts\deploy.ps1                 # backend + website
#   powershell -ExecutionPolicy Bypass -File scripts\deploy.ps1 -FrontendOnly   # website only
#
# The API key value goes straight into out/config.js (git-ignored) and is never printed.
param(
  [string]$ModelId = $(if ($env:MODEL_ID) { $env:MODEL_ID } else { "global.amazon.nova-2-lite-v1:0" }),
  [switch]$FrontendOnly
)
$ErrorActionPreference = "Stop"
$AwsProfile = if ($env:AWS_PROFILE) { $env:AWS_PROFILE } else { "sandbox" }
$Region = if ($env:AWS_DEFAULT_REGION) { $env:AWS_DEFAULT_REGION } else { "ap-southeast-5" }
$Stack = if ($env:STACK_NAME) { $env:STACK_NAME } else { "my-partyrock-app-app" }
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

function Assert-Ok([string]$Step) {
  if ($LASTEXITCODE -ne 0) { throw "$Step failed (exit code $LASTEXITCODE)." }
}

bun run build:static
Assert-Ok "Next.js static export"

aws sts get-caller-identity --profile $AwsProfile --region $Region --output text --query Account | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Not signed in. Run: aws sso login --profile $AwsProfile" }

if (-not $FrontendOnly) {
  sam validate --lint --template infra/template.yaml --region $Region --profile $AwsProfile
  Assert-Ok "sam validate"
  # sam deploy keeps a parameter's previous value when it is not given, so ModelId is always passed.
  sam deploy --template-file infra/template.yaml --stack-name $Stack --resolve-s3 --capabilities CAPABILITY_IAM `
    --region $Region --profile $AwsProfile --no-confirm-changeset --no-fail-on-empty-changeset `
    --parameter-overrides "ModelId=$ModelId"
  Assert-Ok "sam deploy"
}

$outputs = aws cloudformation describe-stacks --stack-name $Stack --query "Stacks[0].Outputs" --output json `
  --profile $AwsProfile --region $Region | ConvertFrom-Json
Assert-Ok "describe-stacks"
function Get-Output([string]$Key) { ($outputs | Where-Object { $_.OutputKey -eq $Key }).OutputValue }

$apiKey = aws apigateway get-api-key --api-key (Get-Output "ApiKeyId") --include-value --query value --output text `
  --profile $AwsProfile --region $Region
Assert-Ok "get-api-key"
$config = 'window.APP_CONFIG = { apiUrl: "' + (Get-Output "ApiUrl") + '", apiKey: "' + $apiKey.Trim() + '" };'
[IO.File]::WriteAllText((Join-Path $Root "out\config.js"), $config, (New-Object Text.UTF8Encoding $false))
Remove-Variable apiKey, config

aws s3 sync out/ ("s3://" + (Get-Output "FrontendBucketName") + "/") --delete --cache-control no-cache `
  --profile $AwsProfile --region $Region
Assert-Ok "s3 sync"
aws cloudfront create-invalidation --distribution-id (Get-Output "DistributionId") --paths "/*" `
  --profile $AwsProfile --region $Region --output text --query Invalidation.Id | Out-Null
Assert-Ok "cloudfront invalidation"

Write-Host ("Deployed. Live at " + (Get-Output "FrontendUrl") + " (CloudFront can take a minute to refresh).")
