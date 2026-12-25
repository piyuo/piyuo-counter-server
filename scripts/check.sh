#!/bin/sh

script_dir=$(dirname "$0") || exit 1
CDPATH= cd "$script_dir/.." || exit 1

# Attempt every check so one failure does not hide another.
status=0
npm test || status=1
npm run lint || status=1
npm run typecheck || status=1
npm run build || status=1
exit "$status"
