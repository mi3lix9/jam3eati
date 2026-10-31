#!/bin/sh
# Apply database migrations and seed the manager account (idempotent),
# then replace this shell with the web server.
set -e

bun dist/migrate.js
exec bun --bun run start
