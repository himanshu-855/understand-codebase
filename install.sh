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
elif [[ -z "$REPO_ROOT" ]]; then
  REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fi

INSTALLER_MJS="${REPO_ROOT}/plugin/installers/install.mjs"
[[ -f "$INSTALLER_MJS" ]] || fail_clean "Installer script not found at $INSTALLER_MJS."

node "$INSTALLER_MJS" --action "$ACTION" --target "$TARGET" --home "$HOME_DIR" --dir "$TARGET_DIR"
echo "[understand-codebase] $ACTION complete for target '$TARGET'. Restart your AI tool and run /codebase."
