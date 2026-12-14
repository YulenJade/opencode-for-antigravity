#!/usr/bin/env bash
set -euo pipefail

REPO_URL="https://github.com/YulenJade/opencode-for-antigravity.git"
PLUGIN_DIR="${HOME}/.gemini/config/plugins/opencode"

echo "==> OpenCode for Antigravity Installer"

if ! command -v git >/dev/null 2>&1; then
  echo "Error: git is required. Please install git first." >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Warning: node not found in PATH. Node.js 18+ is required for the side-pane UI." >&2
fi

if ! command -v opencode >/dev/null 2>&1 && [ ! -x "/opt/homebrew/bin/opencode" ] && [ ! -x "${HOME}/.opencode/bin/opencode" ]; then
  echo "Warning: opencode CLI not detected yet. Install it from https://opencode.ai and run 'opencode auth login'."
fi

mkdir -p "$(dirname "${PLUGIN_DIR}")"

if [ -d "${PLUGIN_DIR}/.git" ]; then
  echo "==> Updating existing plugin in ${PLUGIN_DIR}..."
  git -C "${PLUGIN_DIR}" pull --ff-only
else
  if [ -d "${PLUGIN_DIR}" ]; then
    echo "Error: ${PLUGIN_DIR} already exists and is not a git repository. Please back it up or remove it first." >&2
    exit 1
  fi
  echo "==> Cloning plugin into ${PLUGIN_DIR}..."
  git clone "${REPO_URL}" "${PLUGIN_DIR}"
fi

echo ""
echo "Done! Next steps:"
echo "  1. In Antigravity Settings -> General -> Permissions -> Advanced -> Tool permissions -> Terminal commands, allow 'opencode'."
echo "  2. Restart Antigravity Desktop (if the OpenCode Console side pane does not appear immediately)."
