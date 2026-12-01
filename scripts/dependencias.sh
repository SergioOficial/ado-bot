#!/usr/bin/env bash
# Copyright (C) 2026 riokuroxi-svg
# SPDX-License-Identifier: AGPL-3.0-only · ver LICENSE y NOTICE
# Instalación reproducible; el permiso Git de npm 12 solo dura esta orden.
set -eu
cd "$(dirname "$0")/.."
[ -f package-lock.json ] || { echo 'Falta package-lock.json; no se instalarán dependencias sin un lock.' >&2; exit 1; }
node scripts/verificar-lock-git.mjs
npm_mayor="$(npm -v | cut -d. -f1)"
if [ "$npm_mayor" -ge 12 ]; then
  npm_config_allow_git=all npm ci --no-audit --no-fund "$@"
else
  npm ci --no-audit --no-fund "$@"
fi
