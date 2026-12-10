#!/usr/bin/env bash
cd "$(dirname "$0")" || exit 1
node --version >/dev/null 2>&1 || { echo "Node.js is required (22.5 or newer). Install it from https://nodejs.org"; exit 1; }
exec node --no-warnings server/index.js
