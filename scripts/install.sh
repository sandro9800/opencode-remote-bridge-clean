#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
for cmd in node npm openssl; do command -v "$cmd" >/dev/null 2>&1 || { echo "Missing requirement: $cmd"; exit 1; }; done
node -e 'if(Number(process.versions.node.split(".")[0])<20){console.error("Node.js 20 or newer is required.");process.exit(1)}'
echo "Installing Node.js dependencies..."
npm install
if [[ ! -s "$ROOT/.bridge-token" ]]; then openssl rand -hex 32 > "$ROOT/.bridge-token"; chmod 600 "$ROOT/.bridge-token"; echo "Generated a private bridge token."; else echo "Existing bridge token preserved."; fi
echo "Installation complete. Next: ./mcp start"
