#!/bin/sh
# Rebuild and restart production from the committed code. Refuses to deploy
# uncommitted changes to tracked files, so work in progress never goes live.
set -e
cd "$(dirname "$0")/.."

if ! git diff --quiet HEAD; then
  echo "Uncommitted changes; commit or stash them before deploying:" >&2
  git status --short --untracked-files=no >&2
  exit 1
fi

echo "Deploying $(git log -1 --format='%h %s')"
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps
