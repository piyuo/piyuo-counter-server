#!/bin/sh

script_dir=$(dirname "$0") || exit 1
CDPATH= cd "$script_dir/.." || exit 1

log=$(mktemp) || exit 1
trap 'rm -f -- "$log"' EXIT
trap 'exit 1' HUP INT TERM

# Attempt every check so one failure does not hide another.
status=0
check() {
    name=$1
    shift
    if ! "$@" >"$log" 2>&1; then
        status=1
        printf '%s failed\n' "$name" >&2
        # Drop npm command banners and routine Vitest/Next.js progress.
        sed -E \
            -e '/^> (piyuo-counter-server@|vitest run$|eslint |next typegen |next build$)/d' \
            -e '/^[[:space:]]*✓ /d' \
            -e '/^[[:space:]]*(RUN v[0-9]|▲ Next\.js|Creating an optimized production build|Running TypeScript|Collecting page data|Generating static pages|Finalizing page optimization|Start at[[:space:]]|Duration[[:space:]])/d' \
            -e '/^To help make Turbopack better,/d' \
            -e '/^Debug info:$/d' \
            -e '/^- Execution of /d' \
            -e '/^[[:space:]]*$/d' "$log" >&2
    fi
}

check test npm test
check lint npm run lint
check typecheck npm run typecheck
check build npm run build
if [ "$status" -eq 0 ]; then
    printf 'Checks passed (test, lint, typecheck, build).\n'
fi
exit "$status"
