# Self-Hosting Deployment Runbook

This guide describes how to deploy Spec Center behind Docker Compose and Cloudflare Zero Trust Tunnel/Access.

## Requirements

- Linux host with Docker and Docker Compose v2
- Fixed Node.js 22 LTS image (`node:22.24.0-bookworm-slim`, pinned by digest in `Dockerfile`; bundled SQLite `3.54.1` meets the startup threshold `>= 3.51.3` — do not bypass the startup check)
- A domain managed by Cloudflare with Zero Trust Tunnel and Access enabled

## Directory Setup

```bash
sudo mkdir -p /srv/spec-center/data /srv/spec-center/backups
sudo chown -R 1000:1000 /srv/spec-center/data /srv/spec-center/backups
sudo chmod 750 /srv/spec-center/data /srv/spec-center/backups
```

Copy `deploy/.env.example` to `/srv/spec-center/.env` (`chmod 600`) and populate:

- `AUTH_MODE=cf_access`
- `PUBLIC_ORIGIN=https://spec.example.com`
- `CF_ACCESS_TEAM_DOMAIN=your-team.cloudflareaccess.com`
- `CF_ACCESS_AUD=<unique Access Application Audience Tag>`
- `ALLOWED_EMAILS=you@example.com`
- Keep `AI_API_TOKEN` and `AI_API_ALLOWED_IPS` empty in production; remote `/api/ai/*` remains explicitly disabled by default.
- Optionally mount a custom favicon via `FAVICON_PATH` without baking private brand assets into the image.

## Cloudflare Zero Trust

1. Add a **Public Hostname** on your Tunnel pointing `spec.example.com` to `HTTP 127.0.0.1:3300`.
2. Create a dedicated **Self-hosted Access Application** for `spec.example.com` with an Allow policy limited to your authorized email(s) and MFA. Do not reuse another app's AUD and do not add Bypass rules.

## Start & Verify

```bash
cd /srv/spec-center/app/deploy
ln -sf ../../.env .env
docker compose -p spec-center up -d --build
docker compose -p spec-center ps
```

Verify:
- Container runs as non-root (`UID 1000`), bound only to `127.0.0.1:3300`, `mem_limit: 128m`, status `healthy`.
- `curl -sS -H "Host: spec.example.com" http://127.0.0.1:3300/healthz` returns HTTP `200` with `{"ok":true,"status":"ready","db":"ok"}`.
- Unauthenticated `curl -sS -H "Host: spec.example.com" http://127.0.0.1:3300/api/projects` returns `401`.
- Unauthenticated `https://spec.example.com/` returns `302` to Cloudflare Access login.

## Backup & Restore

```bash
# Consistent SQLite VACUUM INTO snapshot + file SHA-256 verification
docker exec spec-center-spec-1 node scripts/backup.mjs create /app/backups/$(date -u +%Y%m%dT%H%M%SZ)
docker exec spec-center-spec-1 node scripts/backup.mjs verify /app/backups/<stamp>
```

Never copy a live `spec.db` directly. Test restores in an isolated empty directory and run `verify` before switching over.
