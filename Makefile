# Default target
.DEFAULT_GOAL := help

help: ## Show this help message
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-15s\033[0m %s\n", $$1, $$2}'


.PHONY: all help serve docker-serve docker-clean jekyll-serve test clean

# Makefile for Jekyll site
# This Makefile is used to build and serve a Jekyll site.

# It defines the source and destination paths for the site,
# and provides targets for building, serving, and cleaning the site.
# The default target is to build the site and serve it with live-reload.
# The clean target removes the generated site files and caches.
# The test target is a placeholder for running tests, but is not implemented.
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
HOST ?= 0.0.0.0
PORT ?= 0
DOCKER_NAME := portfolio
DOCKER_IMAGE := python:3.12-alpine
DOCKER_RUN := docker run --name $(DOCKER_NAME) --rm -d -p 8080 \
	-e HOST=$(HOST) -e PORT=8080 -e SRC_DIR=/app/src \
	-v "$(CURDIR)/src:/app/src:ro" -v "$(CURDIR)/serve.py:/app/serve.py:ro" \
	-w /app $(DOCKER_IMAGE) python3 serve.py

# Default target to serve the site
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
	@$(DOCKER_RUN)
	@sleep 1
	@echo "Site: http://localhost:$$(docker port $(DOCKER_NAME) 8080 | head -1 | sed 's/.*://')"

docker-clean: ## Remove the Docker container
	@docker rm -f $(DOCKER_NAME) 2>/dev/null || true

test: install ## Run tests
	@echo "Running tests..."
	@echo "No tests implemented yet."
	@echo "Tests complete."

clean: ## Clean up generated files
	@echo "Cleaning up..."
	@rm -rf _site .jekyll-cache .jekyll-metadata .sass-cache Gemfile.lock
	@echo "Clean complete."
