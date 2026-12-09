#!/usr/bin/env bash
set -euo pipefail

artifact="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
folder="$(mktemp -d)"
trap 'rm -rf "$folder"' EXIT
npm install --prefix "$folder" --offline --ignore-scripts --legacy-peer-deps --no-audit --no-fund "$artifact"
STRAPI_SMOKE_EXTENSIONS="$folder/node_modules/n8n-nodes-strapi/dist" \
STRAPI_SMOKE_NODE_PATH="$(npm root -g)/n8n/node_modules" \
node scripts/smoke-n8n.mjs
