# Drishti Production Deployment

## Implemented architecture

- Node.js 24 application container running as an unprivileged user with a read-only filesystem.
- PostgreSQL 17 with pgvector and versioned, automatically applied migrations.
- Redis 7.4 with authentication, append-only persistence, API rate limits and token revocation.
- Persistent S3-compatible storage for the local Compose stack. Report bytes are encrypted with AES-256-GCM before upload.
- Scrypt password hashes, signed short-lived access tokens, role checks and append-only audit records.
- AES-256-GCM field encryption for birth-profile payloads. The encryption key never enters PostgreSQL.
- Browser local mode remains available; signed-in users synchronize through authenticated APIs.

## Start the stack

1. Install Docker Engine/Desktop with Docker Compose v2.
2. Copy `.env.example` to `.env`.
3. Replace every placeholder. Generate the field key with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
4. Run `docker compose up -d --build`.
5. Run `docker compose ps` and request `http://localhost:8081/api/health`.

The production health response must report PostgreSQL, Redis and object storage as `true`.

## Windows + WSL quick start

Open Ubuntu and run:

```bash
cd /mnt/c/Users/demoi/Desktop/JEEVANITI/Jeevaniti-Astrology-AI
bash scripts/install-docker-ubuntu.sh
```

When it finishes, close Ubuntu. In **PowerShell**, run `wsl --shutdown`, then reopen Ubuntu and run:

```bash
cd /mnt/c/Users/demoi/Desktop/JEEVANITI/Jeevaniti-Astrology-AI
bash scripts/deploy-local-production.sh
```

The deployment script creates `.env` with strong random infrastructure secrets when it is missing, validates the Compose file, builds the images, starts the services and waits for `/api/health`. The Gemini key remains a placeholder and must be supplied separately in `.env`. Never commit `.env`.

This WSL deployment is suitable for local production-stack testing and uses Adobe S3Mock with persistent storage. A public deployment should replace the local S3 mock with AWS S3 or another maintained production S3-compatible service, and still needs a Linux server or managed container host, a domain, HTTPS termination and off-machine backups.

## TLS and public deployment

Do not expose port 8081 directly to the internet. Put Caddy, Nginx, a managed load balancer or a zero-trust tunnel in front of it and terminate HTTPS there. Set `TRUST_PROXY=true` only when the proxy sanitizes forwarded headers. Keep PostgreSQL, Redis and the S3 endpoint on the private network.

## Cloud VPS deployment

The repository includes `docker-compose.cloud.yml`, which runs Drishti, its worker, PostgreSQL/pgvector, Redis and Caddy. Caddy exposes only ports 80 and 443 and automatically provisions HTTPS after the domain points to the VPS.

1. Create an Ubuntu VPS with at least 2 vCPU, 4 GB RAM and 40 GB SSD.
2. Add DNS `A` and `AAAA` records for the selected domain to the VPS.
3. Create a private production S3 bucket and a restricted access key permitted only to that bucket.
4. Install Docker Engine and the Compose plugin from Docker's official Ubuntu repository.
5. Clone the repository and enter it.
6. Run `cp .env.cloud.example .env.cloud`, replace every placeholder, and keep that file private.
7. Generate `FIELD_ENCRYPTION_KEY` with `openssl rand -base64 32`, and generate the other secrets with `openssl rand -hex 48`.
8. Run `bash scripts/deploy-cloud.sh`.
9. Verify `https://YOUR_DOMAIN/api/health`; PostgreSQL, Redis and object storage must all be `true`.

Firewall policy: allow SSH from a trusted address where possible, and public TCP 80/443 plus UDP 443. Do not expose 5432, 6379 or 8081.

## First administrator

Create an account through the UI, then run `UPDATE users SET role='admin' WHERE email='owner@example.com';` from a trusted database console. Sign in again after promotion.

## Backups and keys

- Schedule encrypted PostgreSQL backups and periodic restore drills.
- Enable S3 bucket versioning and replicate backups to a second failure domain.
- Redis is not the system of record; PostgreSQL remains authoritative.
- Back up `FIELD_ENCRYPTION_KEY` in a secrets manager. Losing it makes encrypted profiles and reports unrecoverable.
- Token-secret rotation invalidates active tokens. Field-key rotation requires controlled decrypt/re-encrypt migration.

## Verification

Run `npm run verify:production`, `npm test`, and `npm run check`. Before real users, also perform authorization-matrix tests, backup restoration, dependency/secret scanning, load tests and an external TLS/security scan.

## API surface

- `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/me`
- `/api/profiles`, `/api/profiles/:id`
- `/api/consultations`, `/api/consultations/:id/messages`
- `/api/consents`, `/api/reports`, `/api/reports/:id`
- `/api/knowledge`, `/api/knowledge/search`, `/api/admin/audit`
- `/api/account` for account deletion

Profile, consultation, message and report queries enforce authenticated ownership. Administrative APIs additionally require the `admin` role.
