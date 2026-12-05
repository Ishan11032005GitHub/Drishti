#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_root"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is not installed. Run: bash scripts/install-docker-ubuntu.sh" >&2
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Docker is not running or this user lacks access." >&2
  echo "From PowerShell run 'wsl --shutdown', reopen Ubuntu, and retry." >&2
  exit 1
fi

if [[ ! -f .env ]]; then
  postgres_password="$(openssl rand -hex 32)"
  redis_password="$(openssl rand -hex 32)"
  minio_password="$(openssl rand -hex 32)"
  auth_secret="$(openssl rand -hex 48)"
  field_key="$(openssl rand -base64 32 | tr -d '\n')"

  umask 077
  sed \
    -e "s|replace-with-a-long-random-password|${postgres_password}|" \
    -e "s|replace-with-a-different-long-random-password|${redis_password}|" \
    -e "s|replace-with-another-long-random-password|${minio_password}|" \
    -e "s|replace-with-at-least-32-random-characters|${auth_secret}|" \
    -e "s|replace-with-base64-encoded-32-byte-key|${field_key}|" \
    .env.example > .env
  echo "Created a private .env with generated infrastructure secrets."
  echo "Before public use, edit .env and set GEMINI_API_KEY to a valid server-side key."
fi

docker compose config --quiet
docker compose up -d --build

echo "Waiting for the application health endpoint..."
for attempt in $(seq 1 60); do
  if curl --fail --silent http://127.0.0.1:${APP_PORT:-8081}/api/health >/tmp/drishti-health.json; then
    cat /tmp/drishti-health.json
    echo
    docker compose ps
    echo "Drishti is running at http://localhost:${APP_PORT:-8081}"
    exit 0
  fi
  sleep 2
done

echo "The stack did not become healthy. Recent logs:" >&2
docker compose logs --tail=100 app postgres redis minio >&2
exit 1
