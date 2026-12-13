#!/bin/bash
set -eu
cd "$(dirname "$0")/../../caminos"
if [ ! -d ../data/kit_hackathon_networking/json ]; then
  unzip -qn ../resources/kit_hackathon_networking.zip 'kit_hackathon_networking/json/*' -d ../data
fi
# Prefer the project credential over a stale shell credential.
if [ -f ../.env.local ] && grep -q '^ANTHROPIC_API_KEY=' ../.env.local; then unset ANTHROPIC_API_KEY; fi
export PORT=5187
exec node --import tsx src/server.ts
