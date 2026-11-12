#!/bin/sh
# Deploy to production on the services VM over SSH, from any checkout:
# push the current commit to the server's checkout as master, then run
# scripts/deploy.sh there. Refuses uncommitted changes, like deploy.sh.
#
# The server's checkout accepts pushes to its checked-out branch
# (receive.denyCurrentBranch=updateInstead), so the push updates its files.
set -e
cd "$(dirname "$0")/.."

HOST=${DEPLOY_SSH:-miadmin@192.168.10.2}
DIR=${DEPLOY_DIR:-/opt/stacks/jam3eati}

if ! git diff --quiet HEAD; then
  echo "Uncommitted changes; commit or stash them before deploying:" >&2
  git status --short --untracked-files=no >&2
  exit 1
fi

git push "$HOST:$DIR" HEAD:master
ssh "$HOST" "cd '$DIR' && sh scripts/deploy.sh"
