#Requires -Version 5.1
<#
.SYNOPSIS
  本地构建并通过 Alibaba Cloud Workbench 直传部署至北京 ECS (不走 GitHub)。
.EXAMPLE
  pwsh -File deploy/deploy-workbench.ps1
#>
param(
  [string]$InstanceId = "i-2ze3jb5yf62q42qr7cgl",
  [string]$Domain = "xiao.uno",
  [string]$ServerIp = "8.152.222.13"
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$Wb = Join-Path $env:LOCALAPPDATA "Programs\workbench\workbench.exe"
if (-not (Test-Path $Wb)) {
  $Wb = (Get-Command workbench -ErrorAction Stop).Source
}

Write-Host "[1/4] 本地编译前端与后端..." -ForegroundColor Cyan
Push-Location (Join-Path $RepoRoot "web")
npm run build
Pop-Location
Push-Location (Join-Path $RepoRoot "server")
npm run build
Pop-Location

Write-Host "[2/4] 打包轻量发布包..." -ForegroundColor Cyan
$TmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("hn-deploy-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $TmpDir | Out-Null
$TarPath = Join-Path $TmpDir "hongniang-release.tar.gz"
$ScriptPath = Join-Path $RepoRoot "deploy\setup-alinux3.sh"

try {
  Push-Location $RepoRoot
  tar -czf $TarPath server/dist server/package.json server/package-lock.json web/dist .env.example deploy/backup-db.sh
  Pop-Location

  Write-Host "[3/4] 通过 Workbench 直传至 $InstanceId..." -ForegroundColor Cyan
  & $Wb exec --instance-id $InstanceId --command "rm -f /tmp/hongniang-release.tar.gz /tmp/setup-alinux3.sh" | Out-Null
  & $Wb upload $TarPath /tmp/hongniang-release.tar.gz --instance-id $InstanceId
  & $Wb upload $ScriptPath /tmp/setup-alinux3.sh --instance-id $InstanceId

  Write-Host "[4/4] 远端热更新并验收..." -ForegroundColor Cyan
  & $Wb exec --instance-id $InstanceId --timeout 180 --command "bash /opt/hongniang/deploy/backup-db.sh || true; DOMAIN=$Domain SERVER_IP=$ServerIp bash /tmp/setup-alinux3.sh && rm -f /tmp/setup-alinux3.sh"

  Write-Host "`n部署完成！线上地址：https://$Domain" -ForegroundColor Green
} finally {
  & $Wb session close --all 2>$null | Out-Null
  Remove-Item -Path $TmpDir -Recurse -Force -ErrorAction SilentlyContinue
}
