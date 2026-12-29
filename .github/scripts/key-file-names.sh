#!/usr/bin/env bash
# Fails when the given commits add a certificate bundle. The scanner reads diff text, and git shows
# none for a binary file, so its path rules never see these. Usage: key-file-names.sh <git log options>
set -euo pipefail
names=$(git log "$@" --diff-merges=first-parent --diff-filter=d --name-only --format=)
if grep -Ei '\.(pfx|p12)$' <<< "$names"; then
  echo "A certificate or key bundle was committed." >&2
  exit 1
fi
