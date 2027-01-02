# Runs the end-to-end and Python tests in the official Playwright image, so
# no Node.js, browser or system libraries are needed on the host.
# Used by `make docker-test`; the version matches @playwright/test in
# package.json.
FROM mcr.microsoft.com/playwright:v1.66.1-noble

# make and python3 are used by the dev-server and Makefile tests. The versions
# come from the pinned base image's Ubuntu release, so they are not pinned here
# (pinned apt versions stop installing once Ubuntu publishes an update).
# hadolint ignore=DL3008
RUN apt-get update \
    && apt-get install -y --no-install-recommends make python3 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Everything is copied as root and stays read-only for the test user, who can
# only write the test results and the report.
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

# Only what the tests need. Nothing else from the checkout (for example local
# credential files) is copied into the image, where test code could read it.
COPY Makefile Gemfile Gemfile.lock serve.py playwright.config.js ./
COPY src ./src
COPY tests ./tests
RUN mkdir -p tests/results tests/report \
    && chown pwuser:pwuser tests/results tests/report

# This image runs the tests once and exits. It has no service to probe, so it
# opts out of health checks explicitly (Trivy DS-0026).
HEALTHCHECK NONE

USER pwuser
ENV CI=1 PYTHONDONTWRITEBYTECODE=1
CMD ["node_modules/.bin/playwright", "test"]
