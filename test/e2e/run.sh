#!/bin/sh
# Runs workflow.json in a throwaway n8n container with this package installed, against SUPERSLICE_API_URL.
# Usage: SUPERSLICE_API_KEY=sk_live_… SUPERSLICE_API_URL=http://host.docker.internal:8097 test/e2e/run.sh
set -e
root=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d "${TMPDIR:-/tmp}/ss-n8n.XXXXXX")
# Installed where n8n keeps community packages, so the node types carry the package name as they do for users.
pkg="$tmp/home/nodes/node_modules/@superslice-co/n8n-nodes-superslice"
mkdir -p "$pkg"
cp -R "$root/package.json" "$root/dist" "$pkg/"
printf '{"name":"installed-nodes","private":true,"dependencies":{"@superslice-co/n8n-nodes-superslice":"%s"}}' "$(node -p "require('$root/package.json').version")" > "$tmp/home/nodes/package.json"
printf '[{"id":"sscred","name":"Superslice dev","type":"supersliceApi","data":{"apiKey":"%s","apiUrl":"%s"}}]' "$SUPERSLICE_API_KEY" "${SUPERSLICE_API_URL:-https://api.superslice.co}" > "$tmp/creds.json"
cp "$root/test/e2e/workflow.json" "$tmp/"
chmod -R a+rwX "$tmp"
docker run --rm -v "$tmp:/work" -v "$tmp/home:/home/node/.n8n" -e N8N_ENCRYPTION_KEY=e2e-only -e N8N_ENV_FEAT_ENCRYPTION_KEY_ROTATION=false -e N8N_RUNNERS_ENABLED=false \
  --add-host host.docker.internal:host-gateway --entrypoint sh n8nio/n8n:latest -c \
  'n8n import:credentials --input=/work/creds.json && n8n import:workflow --input=/work/workflow.json && n8n execute --id=sse2e --rawOutput'
rm -rf "$tmp"
