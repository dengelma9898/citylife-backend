#!/bin/bash
set -euo pipefail

if [ "$#" -lt 1 ] || [ "$#" -gt 3 ]; then
  echo "Usage: $0 <branch-name> [worktree-path] [base-ref]" >&2
  exit 1
fi

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BRANCH="$1"
DEFAULT_NAME="${BRANCH//\//-}"
WORKTREE_PATH="${2:-$(dirname "$REPO_ROOT")/.worktrees/backend-${DEFAULT_NAME}}"
BASE_REF="${3:-HEAD}"

mkdir -p "$(dirname "$WORKTREE_PATH")"
git -C "$REPO_ROOT" worktree add -b "$BRANCH" "$WORKTREE_PATH" "$BASE_REF"

if [ -d "$REPO_ROOT/node_modules" ] && [ ! -e "$WORKTREE_PATH/node_modules" ]; then
  ln -s "$REPO_ROOT/node_modules" "$WORKTREE_PATH/node_modules"
fi

echo "Worktree ready at $WORKTREE_PATH (branch: $BRANCH, base: $BASE_REF)"
