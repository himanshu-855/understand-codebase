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
  if ($Action -eq "uninstall" -and -not $SourceDir -and (-not $PSScriptRoot)) {
    # In-memory scriptblock uninstall (e.g. irm ... | iex) needs no repo clone
    $baseDir = if ($Target -eq "antigravity") { $HomeDir } else { $TargetDir }
    $skillsList = @("codebase","codebase-chat","codebase-dashboard","codebase-diff","codebase-domain","codebase-explain","codebase-figma","codebase-knowledge","codebase-onboard")
    $hostSubdirs = @{
      "antigravity" = @(".gemini\antigravity\skills", ".gemini\antigravity\understand-codebase", ".gemini\antigravity\mcp_config.json", "mcpServers")
      "claude-code" = @(".claude\skills", ".claude\understand-codebase", ".mcp.json", "mcpServers")
      "cursor"      = @(".cursor\skills", ".cursor\understand-codebase", ".cursor\mcp.json", "mcpServers")
      "copilot"     = @(".github\skills", ".github\understand-codebase", ".vscode\mcp.json", "servers")
      "codex"       = @(".codex\skills", ".codex\understand-codebase", ".codex\mcp.json", "mcpServers")
      "gemini"      = @(".gemini\skills", ".gemini\understand-codebase", ".gemini\settings.json", "mcpServers")
      "opencode"    = @(".opencode\skills", ".opencode\understand-codebase", "opencode.json", "mcp")
      "kiro"        = @(".kiro\skills", ".kiro\understand-codebase", ".kiro\settings\mcp.json", "mcpServers")
      "trae"        = @(".trae\skills", ".trae\understand-codebase", ".trae\mcp.json", "mcpServers")
      "cline"       = @(".clinerules\skills", ".clinerules\understand-codebase", ".cline\mcp_settings.json", "mcpServers")
      "devin"       = @(".devin\skills", ".devin\understand-codebase", ".devin\mcp.json", "mcpServers")
    }
    $cfg = $hostSubdirs[$Target]
    if (-not $cfg) { Fail-Clean "Unknown target '$Target'." }
    foreach ($s in $skillsList) {
      $p = Join-Path (Join-Path $baseDir $cfg[0]) $s
      if (Test-Path $p) { Remove-Item -Recurse -Force $p }
    }
    $b = Join-Path $baseDir $cfg[1]
    if (Test-Path $b) { Remove-Item -Recurse -Force $b }
    $mcpFile = Join-Path $baseDir $cfg[2]
    if (Test-Path $mcpFile) {
      & node -e "const fs=require('fs'),p=process.argv[1],k=process.argv[2];try{const j=JSON.parse(fs.readFileSync(p,'utf8'));if(j[k]&&j[k]['understand-codebase']){delete j[k]['understand-codebase'];fs.writeFileSync(p,JSON.stringify(j,null,2)+'\n');}}catch{}" $mcpFile $cfg[3]
    }
    if ($Target -eq "antigravity") {
      $hooksFile = Join-Path $baseDir ".gemini\config\hooks.json"
      if (Test-Path $hooksFile) {
        & node -e "const fs=require('fs'),p=process.argv[1];try{const j=JSON.parse(fs.readFileSync(p,'utf8'));if(j['understand-codebase']){delete j['understand-codebase'];fs.writeFileSync(p,JSON.stringify(j,null,2)+'\n');}}catch{}" $hooksFile
      }
    } elseif ($Target -eq "claude-code") {
      $settingsFile = Join-Path $baseDir ".claude\settings.json"
      if (Test-Path $settingsFile) {
        & node -e "const fs=require('fs'),p=process.argv[1];try{const j=JSON.parse(fs.readFileSync(p,'utf8'));const f=(a)=>Array.isArray(a)?a.filter(g=>!Array.isArray(g?.hooks)||!g.hooks.some(h=>typeof h?.command==='string'&&h.command.includes('understand-codebase/hooks/'))):[];if(j.hooks){j.hooks.SessionStart=f(j.hooks.SessionStart);j.hooks.PostToolUse=f(j.hooks.PostToolUse);fs.writeFileSync(p,JSON.stringify(j,null,2)+'\n');}}catch{}" $settingsFile
      }
    }
    Write-Host "[understand-codebase] uninstall complete for target '$Target'." -ForegroundColor Green
    return
  }

  $repoRoot = $SourceDir
  if ($Action -ne "uninstall" -and -not $repoRoot) {
    $tmpClone = Join-Path ([System.IO.Path]::GetTempPath()) ("uc-install-" + [System.Guid]::NewGuid().ToString("N"))
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    & git clone --quiet --depth 1 $RepoUrl $tmpClone 2>&1 | Out-Null
    $cloneExit = $LASTEXITCODE
    $ErrorActionPreference = $prevEap
    if ($cloneExit -ne 0) {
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
