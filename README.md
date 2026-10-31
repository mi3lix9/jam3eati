# Jam3eati — جمعيتي

A self-hosted web app for running a ROSCA (جمعية): members, shares, monthly
payments with transfer receipts, and the payout schedule. Arabic (RTL) by
default, with English as the second language.

Stack: TanStack Start (React 19), Drizzle ORM + SQLite (libsql), Better Auth,
shadcn/ui + Tailwind v4, Bun.

## Deploy (Docker + DockFlare)

Requirements: Docker with the Compose plugin, and
[DockFlare](https://github.com/ChrispyBacon-dev/DockFlare) running on the same
machine and attached to the `cloudflare-net` Docker network. DockFlare
publishes the app on your Cloudflare domain through a Cloudflare Tunnel, so
there are no ports to open and no certificates to manage.

```bash
git clone <repo-url> jam3eati && cd jam3eati
cp .env.example .env
openssl rand -base64 32        # paste into BETTER_AUTH_SECRET in .env
# set APP_HOSTNAME and MANAGER_USERNAME / MANAGER_PASSWORD / MANAGER_NAME in .env
docker compose up -d --build
```

On every start the container applies pending database migrations and, if no
manager account exists yet, creates one from `MANAGER_*`. DockFlare then
routes `https://<APP_HOSTNAME>` to the app.

For devices on the local network, the app also carries labels for a
[Traefik](https://traefik.io/traefik/) instance on the same machine (Docker
network `traefik-net`) serving the same hostname. Point the hostname at that
machine in local DNS. If you don't run Traefik, create the network anyway
(`docker network create traefik-net`) or drop it from `docker-compose.yml`.

The app's port is also bound to `127.0.0.1:3000` for local debugging only.

Update to a new version:

```bash
git pull && docker compose up -d --build
```

Logs: `docker compose logs -f app`.

### Data and backups

The SQLite database (`jam3eati.db`) and the uploaded receipts and payout proofs
(`uploads/`) live in the `jam3eati-data` Docker volume, mounted at `/app/data`.
Back up both together. Stopping the app first gives a consistent copy of the
database:

```bash
docker compose stop app && docker run --rm -v jam3eati_jam3eati-data:/data:ro -v "$PWD":/backup alpine tar czf /backup/jam3eati-$(date +%F).tgz -C /data . && docker compose start app
```

(The volume name is `<project>_jam3eati-data`. The project is the folder
name by default; check it with `docker volume ls`.)

To restore, stop the app, extract the archive into the volume, and start the
app again:

```bash
docker compose stop app && docker run --rm -v jam3eati_jam3eati-data:/data -v "$PWD":/backup alpine sh -c "tar xzf /backup/jam3eati-YYYY-MM-DD.tgz -C /data && chown -R 1000:1000 /data" && docker compose start app
```

## Local development

```bash
bun install
cp .env.example .env   # then use local paths, e.g.:
#   DATABASE_URL=file:./data/jam3eati.db
#   UPLOAD_DIR=./data/uploads
#   BETTER_AUTH_URL=http://localhost:3000
bun run db:migrate     # apply migrations + seed the manager
bun run dev            # http://localhost:3000
```

| Script                | What it does                                                        |
| --------------------- | ------------------------------------------------------------------- |
| `bun run dev`         | Vite dev server on port 3000                                        |
| `bun run build`       | Production build to `dist/` (client, server, bundled migrations)    |
| `bun run start`       | Serve the production build on `PORT` (default 3000)                 |
| `bun run db:generate` | Generate a migration in `drizzle/` after editing `src/db/schema.ts` |
| `bun run db:migrate`  | Apply migrations and seed the manager (from source)                 |
| `bun run typecheck`   | `tsc --noEmit`                                                      |

In production, `bun run build` also bundles `scripts/migrate.ts` into
`dist/migrate.js`. The Docker entrypoint runs it with `bun dist/migrate.js`
before starting the server.
