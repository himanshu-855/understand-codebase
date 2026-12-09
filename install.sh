#!/usr/bin/env bash
set -euo pipefail

ACTION="install"
TARGET=""
HOME_DIR="${HOME}"
TARGET_DIR="$(pwd)"
SOURCE_DIR=""
PROJECT_FLAG=""
YES_FLAG=""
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
    --yes|-y) YES_FLAG="--yes"; shift ;;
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

run_installer() {
  local script="$1"; shift
  if [[ -z "$TARGET" && -z "$YES_FLAG" ]]; then
    if [[ "${UC_FORCE_NO_TTY:-0}" == "1" ]]; then
      node "$script" "$@" --interactive
    elif [[ -t 0 || "${UC_ALLOW_REDIRECTED_INPUT:-0}" == "1" ]]; then
      node "$script" "$@" --interactive
    elif (true </dev/tty) 2>/dev/null; then
      node "$script" "$@" --interactive </dev/tty
    else
      node "$script" "$@" --interactive
    fi
  else
    local t_args=()
    [[ -n "$TARGET" ]] && t_args+=(--target "$TARGET")
    [[ -n "$YES_FLAG" ]] && t_args+=("$YES_FLAG")
    node "$script" "$@" "${t_args[@]}"
  fi
}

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
    run_installer "$INSTALLER_MJS" --action uninstall --home "$HOME_DIR" --dir "$TARGET_DIR" $PROJECT_FLAG
    exit $?
  fi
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

run_installer "$INSTALLER_MJS" --action "$ACTION" --home "$HOME_DIR" --dir "$TARGET_DIR" $PROJECT_FLAG
