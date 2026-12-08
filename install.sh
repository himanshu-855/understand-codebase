#!/usr/bin/env bash
set -euo pipefail

ACTION="install"
TARGET="antigravity"
HOME_DIR="${HOME}"
TARGET_DIR="$(pwd)"
SOURCE_DIR=""
REPO_URL="https://github.com/himanshu-855/understand-codebase.git"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --action) ACTION="$2"; shift 2 ;;
    --target) TARGET="$2"; shift 2 ;;
    --home) HOME_DIR="$2"; shift 2 ;;
    --dir) TARGET_DIR="$2"; shift 2 ;;
    --source) SOURCE_DIR="$2"; shift 2 ;;
    --repo) REPO_URL="$2"; shift 2 ;;
    *) echo "[understand-codebase] Unknown argument: $1" >&2; exit 1 ;;
  esac
done

fail_clean() {
  echo "[understand-codebase] $1" >&2
  exit 1
}

if ! command -v node >/dev/null 2>&1; then
  fail_clean "Node.js 22 or newer is required. Install it from https://nodejs.org/ and re-run."
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)"
if [[ "$NODE_MAJOR" -lt 22 ]]; then
  fail_clean "Node.js 22 or newer is required (found v${NODE_MAJOR}). Upgrade at https://nodejs.org/ and re-run."
fi

TMP_CLONE=""
cleanup() {
  if [[ -n "$TMP_CLONE" && -d "$TMP_CLONE" ]]; then
    rm -rf "$TMP_CLONE"
  fi
}
trap cleanup EXIT

REPO_ROOT="$SOURCE_DIR"
if [[ "$ACTION" != "uninstall" && -z "$REPO_ROOT" ]]; then
  if ! command -v git >/dev/null 2>&1; then
    fail_clean "Git is required to download Understand Codebase. Install Git and re-run."
  fi
  TMP_CLONE="$(mktemp -d)"
  if ! git clone --depth 1 "$REPO_URL" "$TMP_CLONE" >/dev/null 2>&1; then
    fail_clean "Failed to clone $REPO_URL. Check your network connection or Git access and re-run."
  fi
  REPO_ROOT="$TMP_CLONE"
elif [[ "$ACTION" == "uninstall" && -z "$REPO_ROOT" ]]; then
  SCRIPT_SRC="${BASH_SOURCE[0]:-}"
  if [[ -n "$SCRIPT_SRC" && -f "$(cd "$(dirname "$SCRIPT_SRC")" && pwd)/plugin/installers/install.mjs" ]]; then
    REPO_ROOT="$(cd "$(dirname "$SCRIPT_SRC")" && pwd)"
  else
    if [[ "$TARGET" == "antigravity" ]]; then BASE_DIR="$HOME_DIR"; else BASE_DIR="$TARGET_DIR"; fi
    case "$TARGET" in
      antigravity) SKILLS_SUB=".gemini/antigravity/skills"; BUNDLE_SUB=".gemini/antigravity/understand-codebase"; MCP_SUB=".gemini/antigravity/mcp_config.json"; MCP_KEY="mcpServers" ;;
      claude-code) SKILLS_SUB=".claude/skills"; BUNDLE_SUB=".claude/understand-codebase"; MCP_SUB=".mcp.json"; MCP_KEY="mcpServers" ;;
      cursor)      SKILLS_SUB=".cursor/skills"; BUNDLE_SUB=".cursor/understand-codebase"; MCP_SUB=".cursor/mcp.json"; MCP_KEY="mcpServers" ;;
      copilot)     SKILLS_SUB=".github/skills"; BUNDLE_SUB=".github/understand-codebase"; MCP_SUB=".vscode/mcp.json"; MCP_KEY="servers" ;;
      codex)       SKILLS_SUB=".codex/skills"; BUNDLE_SUB=".codex/understand-codebase"; MCP_SUB=".codex/mcp.json"; MCP_KEY="mcpServers" ;;
      gemini)      SKILLS_SUB=".gemini/skills"; BUNDLE_SUB=".gemini/understand-codebase"; MCP_SUB=".gemini/settings.json"; MCP_KEY="mcpServers" ;;
      opencode)    SKILLS_SUB=".opencode/skills"; BUNDLE_SUB=".opencode/understand-codebase"; MCP_SUB="opencode.json"; MCP_KEY="mcp" ;;
      kiro)        SKILLS_SUB=".kiro/skills"; BUNDLE_SUB=".kiro/understand-codebase"; MCP_SUB=".kiro/settings/mcp.json"; MCP_KEY="mcpServers" ;;
      trae)        SKILLS_SUB=".trae/skills"; BUNDLE_SUB=".trae/understand-codebase"; MCP_SUB=".trae/mcp.json"; MCP_KEY="mcpServers" ;;
      cline)       SKILLS_SUB=".clinerules/skills"; BUNDLE_SUB=".clinerules/understand-codebase"; MCP_SUB=".cline/mcp_settings.json"; MCP_KEY="mcpServers" ;;
      devin)       SKILLS_SUB=".devin/skills"; BUNDLE_SUB=".devin/understand-codebase"; MCP_SUB=".devin/mcp.json"; MCP_KEY="mcpServers" ;;
      *) fail_clean "Unknown target '$TARGET'." ;;
    esac
    for s in codebase codebase-chat codebase-dashboard codebase-diff codebase-domain codebase-explain codebase-figma codebase-knowledge codebase-onboard; do
      rm -rf "${BASE_DIR}/${SKILLS_SUB}/${s}"
    done
    rm -rf "${BASE_DIR}/${BUNDLE_SUB}"
    MCP_FILE="${BASE_DIR}/${MCP_SUB}"
    if [[ -f "$MCP_FILE" ]]; then
      node -e "const fs=require('fs'),p=process.argv[1],k=process.argv[2];try{const j=JSON.parse(fs.readFileSync(p,'utf8'));if(j[k]&&j[k]['understand-codebase']){delete j[k]['understand-codebase'];fs.writeFileSync(p,JSON.stringify(j,null,2)+'\n');}}catch{}" "$MCP_FILE" "$MCP_KEY"
    fi
    if [[ "$TARGET" == "antigravity" && -f "${BASE_DIR}/.gemini/config/hooks.json" ]]; then
      node -e "const fs=require('fs'),p=process.argv[1];try{const j=JSON.parse(fs.readFileSync(p,'utf8'));if(j['understand-codebase']){delete j['understand-codebase'];fs.writeFileSync(p,JSON.stringify(j,null,2)+'\n');}}catch{}" "${BASE_DIR}/.gemini/config/hooks.json"
    elif [[ "$TARGET" == "claude-code" && -f "${BASE_DIR}/.claude/settings.json" ]]; then
      node -e "const fs=require('fs'),p=process.argv[1];try{const j=JSON.parse(fs.readFileSync(p,'utf8'));const f=(a)=>Array.isArray(a)?a.filter(g=>!Array.isArray(g?.hooks)||!g.hooks.some(h=>typeof h?.command==='string'&&h.command.includes('understand-codebase/hooks/'))):[];if(j.hooks){j.hooks.SessionStart=f(j.hooks.SessionStart);j.hooks.PostToolUse=f(j.hooks.PostToolUse);fs.writeFileSync(p,JSON.stringify(j,null,2)+'\n');}}catch{}" "${BASE_DIR}/.claude/settings.json"
    fi
    echo "[understand-codebase] uninstall complete for target '$TARGET'."
    exit 0
  fi
fi

INSTALLER_MJS="${REPO_ROOT}/plugin/installers/install.mjs"
[[ -f "$INSTALLER_MJS" ]] || fail_clean "Installer script not found at $INSTALLER_MJS."

node "$INSTALLER_MJS" --action "$ACTION" --target "$TARGET" --home "$HOME_DIR" --dir "$TARGET_DIR"
echo "[understand-codebase] $ACTION complete for target '$TARGET'. Restart your AI tool and run /codebase."
