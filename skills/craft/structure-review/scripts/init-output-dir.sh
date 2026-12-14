#!/usr/bin/env bash
set -euo pipefail

root=".structure-review"

if [[ -L "$root" ]]; then
  echo "init-output-dir.sh: refusing to follow a symlink at $root" >&2
  exit 1
fi

if [[ -e "$root" && ! -d "$root" ]]; then
  echo "init-output-dir.sh: $root exists and is not a directory" >&2
  exit 1
fi

mkdir -p -- "$root"

if [[ -L "$root/.gitignore" ]]; then
  echo "init-output-dir.sh: refusing to follow a symlink at $root/.gitignore" >&2
  exit 1
fi

if [[ ! -e "$root/.gitignore" ]]; then
  printf '*\n' > "$root/.gitignore"
fi

cd -- "$root" && pwd
