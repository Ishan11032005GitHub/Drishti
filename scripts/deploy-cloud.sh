#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_root"

if [[ ! -f .env.cloud ]]; then
  echo "Missing .env.cloud. Copy .env.cloud.example and replace every placeholder." >&2
  exit 1
fi

if grep -Eq '(^|=)replace-with-|example\.com' .env.cloud; then
  echo ".env.cloud still contains placeholder values." >&2
  exit 1
fi

docker compose --env-file .env.cloud -f docker-compose.cloud.yml config --quiet
docker compose --env-file .env.cloud -f docker-compose.cloud.yml up -d --build
docker compose --env-file .env.cloud -f docker-compose.cloud.yml ps
