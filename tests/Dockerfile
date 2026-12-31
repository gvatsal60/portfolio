# Runs the end-to-end and Python tests in the official Playwright image, so
# no Node.js, browser or system libraries are needed on the host.
# Used by `make docker-test`; the version matches @playwright/test in
# package.json.
FROM mcr.microsoft.com/playwright:v1.66.1-noble

# make and python3 are used by the dev-server and Makefile tests.
RUN apt-get update \
    && apt-get install -y --no-install-recommends make python3 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
RUN chown pwuser:pwuser /app
USER pwuser

COPY --chown=pwuser:pwuser package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# Only what the tests need. Nothing else from the checkout (for example local
# credential files) is copied into the image, where test code could read it.
COPY --chown=pwuser:pwuser Makefile Gemfile Gemfile.lock serve.py playwright.config.js ./
COPY --chown=pwuser:pwuser src ./src
COPY --chown=pwuser:pwuser tests ./tests

ENV CI=1
CMD ["npx", "playwright", "test"]
