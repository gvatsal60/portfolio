# Default target
.DEFAULT_GOAL := help

help: ## Show this help message
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-15s\033[0m %s\n", $$1, $$2}'


.PHONY: all help serve docker-serve docker-clean jekyll-serve test test-setup test-python docker-test clean

# Makefile for Jekyll site
# This Makefile is used to build and serve a Jekyll site.

# It defines the source and destination paths for the site,
# and provides targets for building, serving, and cleaning the site.
# The default target is to build the site and serve it with live-reload.
# The clean target removes the generated site files and caches.
# The Makefile uses the Jekyll build command to generate the site,
# and the bundle command to manage dependencies.

# The source path is set to ./src and the destination path is set to ./_site.
SRC_PATH := ./src
DEST_PATH := ./_site

# Bundle install command
BUNDLE_INSTALL := bundle install
# Jekyll build command
JEKYLL_BUILD := bundle exec jekyll build --incremental --source $(SRC_PATH) --destination $(DEST_PATH)
# Jekyll serve command
JEKYLL_SERVE := bundle exec jekyll serve --incremental --source $(SRC_PATH) --destination $(DEST_PATH)

# Local preview server (serve.py) settings
# Loopback only by default; use HOST=0.0.0.0 to open it to your network.
HOST ?= 127.0.0.1
PORT ?= 0
# Name and label are unique per checkout, so one checkout never stops
# another's preview, and an unrelated container is never touched.
DOCKER_ID := $(shell printf '%s' '$(CURDIR)' | (sha1sum 2>/dev/null || shasum) | cut -c1-12)
DOCKER_NAME := portfolio-preview-$(DOCKER_ID)
DOCKER_LABEL := app.portfolio.preview=$(DOCKER_ID)
DOCKER_IMAGE := python:3.12-alpine
# The host port is published on 127.0.0.1 only; inside the container the
# server must listen on all interfaces so Docker can reach it.
DOCKER_RUN := docker run --name $(DOCKER_NAME) --label $(DOCKER_LABEL) \
	--rm -d -p 127.0.0.1::8080 -e HOST=0.0.0.0 -e PORT=8080 \
	-e ALLOWED_HOSTS=localhost,127.0.0.1 -e SRC_DIR=/app/src \
	-v "$(CURDIR)/src:/app/src:ro" -v "$(CURDIR)/serve.py:/app/serve.py:ro" \
	-w /app \
	$(DOCKER_IMAGE) python3 serve.py

# Waits until the server inside the container answers, then prints the URL.
# Fails (and shows the container logs) when the preview did not start.
DOCKER_PROBE = docker exec $(DOCKER_NAME) python3 -c \
	"import urllib.request as u; u.urlopen('http://127.0.0.1:8080/')"
DOCKER_WAIT = for i in 1 2 3 4 5 6 7 8 9 10; do \
	$(DOCKER_PROBE) >/dev/null 2>&1 && \
		{ echo "Site: http://$$(docker port $(DOCKER_NAME) 8080/tcp | head -1)"; exit 0; }; \
	sleep 0.5; \
done; docker logs $(DOCKER_NAME); echo "Preview failed to start"; exit 1

# Serve the site locally with "make all" (bare "make" shows this help list)
all: serve ## Serve the site locally

install: ## Install dependencies
	@echo "Installing dependencies..."
	@$(BUNDLE_INSTALL)
	@echo "Dependencies installed."

build: install ## Build the Jekyll site
	@echo "Building Jekyll site..."
	@$(JEKYLL_BUILD)
	@echo "Build complete."

jekyll-serve: install ## Serve with Jekyll and live-reload (needs Ruby)
	@echo "Serving Jekyll site..."
	@$(JEKYLL_SERVE)

serve: ## Serve the site locally with Python (no Ruby needed)
	@HOST=$(HOST) PORT=$(PORT) python3 serve.py

docker-serve: docker-clean ## Serve the site locally in Docker
	@$(DOCKER_RUN) >/dev/null
	@$(DOCKER_WAIT)

docker-clean: ## Remove the preview container (only ones this Makefile started)
	@ids=$$(docker ps -aq --filter label=$(DOCKER_LABEL)) && \
		{ [ -z "$$ids" ] || docker rm -f $$ids >/dev/null; }

test-setup: ## Install the test tools when missing (npm packages, Chromium)
	@sh tests/support/setup.sh

test: test-setup ## Run all tests (Playwright, includes the Python tests)
	@node_modules/.bin/playwright test

test-python: ## Run only the Python tests (serve.py and the Makefile)
	@python3 -m unittest discover -s tests -p '*_test.py' -v

docker-test: ## Run all tests in Docker (report copied to tests/report)
	@sh tests/support/docker-test.sh

clean: ## Clean up generated files
	@echo "Cleaning up..."
	@rm -rf _site .jekyll-cache .jekyll-metadata .sass-cache
	@echo "Clean complete."
