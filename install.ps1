param(
  [ValidateSet("install", "update", "uninstall")]
  [string]$Action = "install",
  [string]$Target = "antigravity",
  [string]$HomeDir = $HOME,
  [string]$TargetDir = (Get-Location).Path,
  [string]$SourceDir = "",
  [string]$RepoUrl = "https://github.com/himanshu-855/understand-codebase.git"
)

$ErrorActionPreference = "Stop"

function Fail-Clean([string]$Message) {
  Write-Host "[understand-codebase] $Message" -ForegroundColor Red
  exit 1
}

# Prerequisite checks (no stack trace)
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Fail-Clean "Node.js 22 or newer is required. Install it from https://nodejs.org/ and re-run."
}
$nodeVerRaw = (& node -p "process.versions.node.split('.')[0]" 2>$null)
if (-not $nodeVerRaw -or ([int]$nodeVerRaw -lt 22)) {
  Fail-Clean "Node.js 22 or newer is required (found v$nodeVerRaw). Upgrade at https://nodejs.org/ and re-run."
}

if ($Action -ne "uninstall" -and -not $SourceDir) {
  $gitCmd = Get-Command git -ErrorAction SilentlyContinue
  if (-not $gitCmd) {
    Fail-Clean "Git is required to download Understand Codebase. Install Git from https://git-scm.com/downloads and re-run."
  }
}

$tmpClone = $null
try {
  $repoRoot = $SourceDir
  if ($Action -ne "uninstall" -and -not $repoRoot) {
    $tmpClone = Join-Path ([System.IO.Path]::GetTempPath()) ("uc-install-" + [System.Guid]::NewGuid().ToString("N"))
    & git clone --depth 1 $RepoUrl $tmpClone 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) {
      Fail-Clean "Failed to clone $RepoUrl. Check your network connection or Git access and re-run."
    }
    $repoRoot = $tmpClone
  } elseif (-not $repoRoot) {
    $repoRoot = $PSScriptRoot
  }

  $installerMjs = Join-Path $repoRoot "plugin\installers\install.mjs"
  if (-not (Test-Path $installerMjs)) {
    Fail-Clean "Installer script not found at $installerMjs."
  }

  & node $installerMjs --action $Action --target $Target --home $HomeDir --dir $TargetDir
  if ($LASTEXITCODE -ne 0) {
    Fail-Clean "Installation failed."
  }

  Write-Host "[understand-codebase] $Action complete for target '$Target'. Restart your AI tool and run /codebase." -ForegroundColor Green
} finally {
  if ($tmpClone -and (Test-Path $tmpClone)) {
    Remove-Item -Recurse -Force $tmpClone -ErrorAction SilentlyContinue
  }
}
