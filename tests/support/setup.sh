#!/bin/sh
# Installs the test tools for `make test` (npm packages and Chromium), but only
# when something is missing or out of date:
#   - no stamp yet, or package.json / package-lock.json changed since, or
#   - the Chromium build Playwright needs is not installed.
# Runs that start at the same time wait for each other, so two installs never
# rewrite node_modules at once.
set -eu

cd "$(dirname "$0")/../.."

STAMP=node_modules/.test-setup
LOCK=.test-setup.lock
WAIT_SECONDS=600

browser_missing() {
    # A custom browser (PW_CHROMIUM_PATH) is managed by the caller.
    if [ -n "${PW_CHROMIUM_PATH:-}" ]; then
        return 1
    fi
    ! node -e '
        const fs = require("fs");
        const {chromium} = require("playwright-core");
        process.exit(fs.existsSync(chromium.executablePath()) ? 0 : 1);
    ' 2>/dev/null
}

needs_setup() {
    [ ! -f "$STAMP" ] ||
        [ package.json -nt "$STAMP" ] ||
        [ package-lock.json -nt "$STAMP" ] ||
        browser_missing
}

if ! needs_setup; then
    exit 0
fi

# mkdir is atomic, so it works as a lock on every system (flock is Linux-only).
waited=0
until mkdir "$LOCK" 2>/dev/null; do
    if [ "$waited" -ge "$WAIT_SECONDS" ]; then
        echo "Timed out waiting for $LOCK; remove it if no setup is running." >&2
        exit 1
    fi
    waited=$((waited + 1))
    sleep 1
done
trap 'rmdir "$LOCK"' EXIT
trap 'exit 1' INT TERM

# Another run may have finished the install while this one waited.
if needs_setup; then
    # Lifecycle scripts are not needed by these packages, so never run them.
    npm ci --ignore-scripts
    # With PW_CHROMIUM_PATH the browser is provided, so none is downloaded.
    if [ -z "${PW_CHROMIUM_PATH:-}" ]; then
        node_modules/.bin/playwright install --with-deps chromium
    fi
    touch "$STAMP"
fi
