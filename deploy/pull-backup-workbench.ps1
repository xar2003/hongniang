#Requires -Version 5.1
<#
.SYNOPSIS
  一键通过 Alibaba Cloud Workbench 将北京 ECS 最新 SQLite 冷备 (.db.gz) 拉回本地异地灾备目录，
  并自动留存最近 N 份（默认 14 份），零额外云存储成本。
.EXAMPLE
  pwsh -File deploy/pull-backup-workbench.ps1
  pwsh -File deploy/pull-backup-workbench.ps1 -LocalDir "D:\Backups\hongniang" -KeepCount 30
#>
param(
  [string]$InstanceId = "i-2ze3jb5yf62q42qr7cgl",
  [string]$LocalDir = (Join-Path (Resolve-Path (Join-Path $PSScriptRoot "..")) "backups\offsite"),
  [int]$KeepCount = 14,
  [switch]$RunFreshBackupFirst
)

$ErrorActionPreference = 'Stop'
$Wb = Join-Path $env:LOCALAPPDATA "Programs\workbench\workbench.exe"
if (-not (Test-Path $Wb)) {
  $Wb = (Get-Command workbench -ErrorAction Stop).Source
}

New-Item -ItemType Directory -Force -Path $LocalDir | Out-Null

try {
  if ($RunFreshBackupFirst) {
    Write-Host "[1/3] 在 ECS 上立即触发一次最新 SQLite WAL 冷备..." -ForegroundColor Cyan
    & $Wb exec --instance-id $InstanceId --command "bash /opt/hongniang/deploy/backup-db.sh"
    if ($LASTEXITCODE -ne 0) { throw "远端备份触发失败" }
  }

  Write-Host "[2/3] 查询远端最新冷备文件..." -ForegroundColor Cyan
  $latestRemote = (& $Wb exec --instance-id $InstanceId --command "ls -1t /opt/hongniang/backups/hongniang-*.db.gz 2>/dev/null | head -n 1" | Select-Object -Last 1).Trim()
  if (-not $latestRemote) {
    throw "未在 /opt/hongniang/backups/ 找到任何 .db.gz 备份文件，请先加 -RunFreshBackupFirst 参数执行一次备份。"
  }

  $fileName = [System.IO.Path]::GetFileName($latestRemote)
  $localFile = Join-Path $LocalDir $fileName
  Write-Host "[3/3] 正在下载异地备份：$latestRemote -> $localFile" -ForegroundColor Cyan
  & $Wb download $latestRemote $localFile --instance-id $InstanceId
  if ($LASTEXITCODE -ne 0) { throw "Workbench 下载备份失败" }

  # 清理超额历史本地冷备
  $existing = Get-ChildItem -Path $LocalDir -Filter "hongniang-*.db.gz" | Sort-Object LastWriteTime -Descending
  if ($existing.Count -gt $KeepCount) {
    $existing | Select-Object -Skip $KeepCount | Remove-Item -Force
  }

  $sizeKb = [Math]::Round((Get-Item $localFile).Length / 1KB, 1)
  Write-Host "`n异地冷备拉取成功：$localFile (${sizeKb} KB)，当前本地共留存 $((Get-ChildItem -Path $LocalDir -Filter 'hongniang-*.db.gz').Count) 份。" -ForegroundColor Green
} finally {
  & $Wb session close --all 2>$null | Out-Null
}
