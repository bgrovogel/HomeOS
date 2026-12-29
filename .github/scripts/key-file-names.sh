#!/usr/bin/env bash
# Fails when the given commits add a certificate bundle. The scanner reads diff text, and git shows
# none for a binary file, so its path rules never see these. Usage: key-file-names.sh <git log options>
set -euo pipefail
# NUL separated names are never quoted or escaped, so no character in a name can hide its ending.
list=$(mktemp)
trap 'rm -f "$list"' EXIT
git log -z "$@" --diff-merges=first-parent --diff-filter=d --name-only --format= > "$list"
if LC_ALL=C grep -zEi '(\.(pfx|p12)|(^|/)key-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.xml)$' "$list" | tr '\0' '\n'; then
  echo "A certificate or key bundle was committed." >&2
  exit 1
fi
