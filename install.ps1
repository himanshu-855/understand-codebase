param(
  [ValidateSet("install", "update", "uninstall", "doctor")]
  [string]$Action = "install",
  [string]$Target = "",
  [string]$HomeDir = $HOME,
  [string]$TargetDir = (Get-Location).Path,
  [string]$SourceDir = "",
  [string]$RepoUrl = "https://github.com/himanshu-855/understand-codebase.git",
  [switch]$Project
)

$ErrorActionPreference = "Stop"

function Fail-Clean([string]$Message) {
  Write-Host "[understand-codebase] $Message" -ForegroundColor Red
  exit 1
}

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Fail-Clean "Node.js 22 or newer is required. Install it from https://nodejs.org/ and re-run."
}
$nodeVerRaw = (& node -p "process.versions.node.split('.')[0]" 2>$null)
if (-not $nodeVerRaw -or ([int]$nodeVerRaw -lt 22)) {
  Fail-Clean "Node.js 22 or newer is required (found v$nodeVerRaw). Upgrade at https://nodejs.org/ and re-run."
}

$ucHome = Join-Path $HomeDir ".understand-codebase"
$projectArgs = if ($Project) { @("--project") } else { @() }

if ($Action -eq "doctor") {
  $baseRoot = if ($SourceDir) { $SourceDir } elseif (Test-Path (Join-Path $ucHome "plugin\installers\install.mjs")) { $ucHome } else { $PSScriptRoot }
  if (-not $baseRoot) { Fail-Clean "Understand Codebase is not installed at $ucHome." }
  $installerMjs = Join-Path $baseRoot "plugin\installers\install.mjs"
  & node $installerMjs --action doctor --home $HomeDir --dir $TargetDir @projectArgs
  exit $LASTEXITCODE
}

if ($Action -eq "uninstall") {
  $baseRoot = if ($SourceDir) { $SourceDir } elseif (Test-Path (Join-Path $ucHome "plugin\installers\install.mjs")) { $ucHome } else { $PSScriptRoot }
  if ($baseRoot -and (Test-Path (Join-Path $baseRoot "plugin\installers\install.mjs"))) {
    $installerMjs = Join-Path $baseRoot "plugin\installers\install.mjs"
    if (-not $Target) {
      $stateFile = Join-Path $ucHome "installed-hosts.json"
      if (Test-Path $stateFile) {
        $Target = (& node -e "const fs=require('fs');try{const s=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));console.log(Object.keys(s.hosts||{}).join(','));}catch{}" $stateFile)
      }
      if (-not $Target) { $Target = "antigravity" }
    }
    & node $installerMjs --action uninstall --target $Target --home $HomeDir --dir $TargetDir @projectArgs
    if ($LASTEXITCODE -ne 0) { Fail-Clean "Uninstall failed." }
    Write-Host "[understand-codebase] uninstall complete for target '$Target'." -ForegroundColor Green
    return
  }
  foreach ($s in @("codebase","codebase-chat","codebase-dashboard","codebase-diff","codebase-domain","codebase-explain","codebase-figma","codebase-knowledge","codebase-onboard")) {
    Remove-Item -Recurse -Force (Join-Path $HomeDir ".gemini\antigravity\skills\$s") -ErrorAction SilentlyContinue
    Remove-Item -Recurse -Force (Join-Path $HomeDir ".agents\skills\$s") -ErrorAction SilentlyContinue
  }
  if (Test-Path $ucHome) { Remove-Item -Recurse -Force $ucHome -ErrorAction SilentlyContinue }
  Write-Host "[understand-codebase] uninstall complete." -ForegroundColor Green
  return
}

if (-not $SourceDir) {
  $gitCmd = Get-Command git -ErrorAction SilentlyContinue
  if (-not $gitCmd) {
    Fail-Clean "Git is required to install Understand Codebase. Install Git from https://git-scm.com/downloads and re-run."
  }
}

$repoRoot = $SourceDir
if (-not $repoRoot) {
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  if ($Action -eq "update" -and (Test-Path (Join-Path $ucHome ".git"))) {
    & git -C $ucHome pull --ff-only 2>&1 | Out-Null
    $gitExit = $LASTEXITCODE
  } else {
    if (Test-Path $ucHome) { Remove-Item -Recurse -Force $ucHome }
    & git clone --quiet --depth 1 $RepoUrl $ucHome 2>&1 | Out-Null
    $gitExit = $LASTEXITCODE
  }
  $ErrorActionPreference = $prevEap
  if ($gitExit -ne 0) {
    Fail-Clean "Failed to sync $RepoUrl into $ucHome. Check your network connection or Git access and re-run."
  }
  $repoRoot = $ucHome
}

$installerMjs = Join-Path $repoRoot "plugin\installers\install.mjs"
if (-not (Test-Path $installerMjs)) {
  Fail-Clean "Installer script not found at $installerMjs."
}

if (-not $Target) {
  $fileUrl = ([System.Uri]$installerMjs).AbsoluteUri
  $detectedRaw = (& node -e "import('${fileUrl}').then(m=>console.log(m.detectInstalledHosts(process.argv[1]).join(',')))" $HomeDir 2>$null)
  $detectedArr = if ($detectedRaw) { $detectedRaw -split ',' | Where-Object { $_ } } else { @() }
  if ($detectedArr -contains "claude-code") {
    Write-Host "[understand-codebase] Detected Claude Code: install via marketplace instead of ~/.claude/skills fallback:"
    Write-Host "  /plugin marketplace add himanshu-855/understand-codebase"
    Write-Host "  /plugin install understand-codebase@understand-codebase"
  }
  $filteredArr = $detectedArr | Where-Object { $_ -ne "claude-code" }
  $detected = $filteredArr -join ','
  if ($detected) {
    if ([Environment]::UserInteractive -and -not [Console]::IsInputRedirected) {
      $ans = Read-Host "[understand-codebase] Found $detected. Install for detected hosts? [Y/n]"
      if (-not $ans -or $ans -match '^[Yy]$') { $Target = $detected } else { $Target = "antigravity" }
    } else {
      $Target = $detected
    }
  } elseif ($detectedArr -contains "claude-code") {
    return
  } else {
    $Target = "antigravity"
  }
}

& node $installerMjs --action $Action --target $Target --home $HomeDir --dir $TargetDir @projectArgs
if ($LASTEXITCODE -ne 0) {
  Fail-Clean "Installation failed."
}

Write-Host "[understand-codebase] $Action complete for target '$Target'. Restart your AI tool to use Understand Codebase." -ForegroundColor Green
