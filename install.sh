#!/usr/bin/env bash
set -euo pipefail

ACTION="install"
TARGET=""
HOME_DIR="${HOME}"
TARGET_DIR="$(pwd)"
SOURCE_DIR=""
PROJECT_FLAG=""
REPO_URL="https://github.com/himanshu-855/understand-codebase.git"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --action) ACTION="$2"; shift 2 ;;
    --target) TARGET="$2"; shift 2 ;;
    --home) HOME_DIR="$2"; shift 2 ;;
    --dir) TARGET_DIR="$2"; shift 2 ;;
    --source) SOURCE_DIR="$2"; shift 2 ;;
    --repo) REPO_URL="$2"; shift 2 ;;
    --project) PROJECT_FLAG="--project"; shift ;;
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

UC_HOME="${HOME_DIR}/.understand-codebase"

if [[ "$ACTION" == "doctor" ]]; then
  INSTALLER_MJS="${SOURCE_DIR:-$UC_HOME}/plugin/installers/install.mjs"
  if [[ ! -f "$INSTALLER_MJS" ]]; then
    SCRIPT_SRC="${BASH_SOURCE[0]:-}"
    if [[ -n "$SCRIPT_SRC" && -f "$(cd "$(dirname "$SCRIPT_SRC")" && pwd)/plugin/installers/install.mjs" ]]; then
      INSTALLER_MJS="$(cd "$(dirname "$SCRIPT_SRC")" && pwd)/plugin/installers/install.mjs"
    else
      fail_clean "Understand Codebase is not installed at $UC_HOME."
    fi
  fi
  node "$INSTALLER_MJS" --action doctor --home "$HOME_DIR" --dir "$TARGET_DIR" $PROJECT_FLAG
  exit $?
fi

if [[ "$ACTION" == "uninstall" ]]; then
  INSTALLER_MJS="${SOURCE_DIR:-$UC_HOME}/plugin/installers/install.mjs"
  if [[ ! -f "$INSTALLER_MJS" ]]; then
    SCRIPT_SRC="${BASH_SOURCE[0]:-}"
    if [[ -n "$SCRIPT_SRC" && -f "$(cd "$(dirname "$SCRIPT_SRC")" && pwd)/plugin/installers/install.mjs" ]]; then
      INSTALLER_MJS="$(cd "$(dirname "$SCRIPT_SRC")" && pwd)/plugin/installers/install.mjs"
    fi
  fi
  if [[ -f "$INSTALLER_MJS" ]]; then
    if [[ -z "$TARGET" && -f "${UC_HOME}/installed-hosts.json" ]]; then
      TARGET="$(node -e "const fs=require('fs');const s=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));console.log(Object.keys(s.hosts||{}).join(','));" "${UC_HOME}/installed-hosts.json" 2>/dev/null || true)"
    fi
    TARGET="${TARGET:-antigravity}"
    node "$INSTALLER_MJS" --action uninstall --target "$TARGET" --home "$HOME_DIR" --dir "$TARGET_DIR" $PROJECT_FLAG
    echo "[understand-codebase] uninstall complete for target '$TARGET'."
    exit 0
  fi
  # Fallback piped uninstall if ~/.understand-codebase was already missing
  TARGET="${TARGET:-antigravity}"
  for s in codebase codebase-chat codebase-dashboard codebase-diff codebase-domain codebase-explain codebase-figma codebase-knowledge codebase-onboard; do
    rm -rf "${HOME_DIR}/.gemini/antigravity/skills/${s}" "${HOME_DIR}/.agents/skills/${s}"
  done
  rm -rf "${UC_HOME}"
  echo "[understand-codebase] uninstall complete for target '$TARGET'."
  exit 0
fi

REPO_ROOT="$SOURCE_DIR"
if [[ -z "$REPO_ROOT" ]]; then
  if ! command -v git >/dev/null 2>&1; then
    fail_clean "Git is required to install Understand Codebase. Install Git and re-run."
  fi
  if [[ "$ACTION" == "update" && -d "${UC_HOME}/.git" ]]; then
    if ! git -C "$UC_HOME" pull --ff-only >/dev/null 2>&1; then
      fail_clean "Failed to update $UC_HOME via git pull."
    fi
  else
    rm -rf "$UC_HOME"
    if ! git clone --depth 1 "$REPO_URL" "$UC_HOME" >/dev/null 2>&1; then
      fail_clean "Failed to clone $REPO_URL into $UC_HOME. Check your network connection or Git access and re-run."
    fi
  fi
  REPO_ROOT="$UC_HOME"
fi

INSTALLER_MJS="${REPO_ROOT}/plugin/installers/install.mjs"
[[ -f "$INSTALLER_MJS" ]] || fail_clean "Installer script not found at $INSTALLER_MJS."

if [[ -z "$TARGET" ]]; then
  DETECTED_RAW="$(node -e "import('${INSTALLER_MJS}').then(m=>console.log(m.detectInstalledHosts('${HOME_DIR}').join(',')))" 2>/dev/null || true)"
  if [[ ",${DETECTED_RAW}," == *",claude-code,"* ]]; then
    echo "[understand-codebase] Detected Claude Code: install via marketplace instead of ~/.claude/skills fallback:"
    echo "  /plugin marketplace add himanshu-855/understand-codebase"
    echo "  /plugin install understand-codebase@understand-codebase"
  fi
  DETECTED="$(printf '%s' "$DETECTED_RAW" | tr ',' '\n' | grep -v '^claude-code$' | paste -sd',' - || true)"
  if [[ -n "$DETECTED" ]]; then
    if [[ -t 0 ]]; then
      read -r -p "[understand-codebase] Found ${DETECTED}. Install for detected hosts? [Y/n] " REPLY
      if [[ -z "$REPLY" || "$REPLY" =~ ^[Yy]$ ]]; then
        TARGET="$DETECTED"
      else
        TARGET="antigravity"
      fi
    else
      TARGET="$DETECTED"
    fi
  elif [[ ",${DETECTED_RAW}," == *",claude-code,"* ]]; then
    exit 0
  else
    TARGET="antigravity"
  fi
fi

node "$INSTALLER_MJS" --action "$ACTION" --target "$TARGET" --home "$HOME_DIR" --dir "$TARGET_DIR" $PROJECT_FLAG
echo "[understand-codebase] $ACTION complete for target '$TARGET'. Restart your AI tool to use Understand Codebase."
