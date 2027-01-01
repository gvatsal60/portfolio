#!/bin/sh
# Runs the whole test suite inside tests/Dockerfile (used by `make docker-test`)
# and copies the HTML report to tests/report.
#   - Each run uses its own image ID and container name, so runs on the same
#     Docker daemon never touch each other's containers.
#   - Fails if the tests fail or if the report cannot be copied.
set -eu

cd "$(dirname "$0")/../.."

tmp=$(mktemp -d)
name="portfolio-test-$$-$(date +%s)"
# shellcheck disable=SC2329 # called by the EXIT trap below
cleanup() {
    docker rm -f "$name" >/dev/null 2>&1 || true
    rm -rf "$tmp"
}
trap cleanup EXIT
trap 'exit 1' INT TERM

docker build --iidfile "$tmp/image" -f tests/Dockerfile .
image=$(cat "$tmp/image")

status=0
docker run --name "$name" "$image" || status=$?

if docker cp "$name:/app/tests/report" "$tmp/report"; then
    rm -rf tests/report
    mv "$tmp/report" tests/report
    echo "Report: tests/report/index.html"
else
    echo "Could not copy the test report from the container." >&2
    if [ "$status" -eq 0 ]; then
        status=1
    fi
fi

exit "$status"
