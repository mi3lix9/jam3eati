# Jam3eati — جمعيتي

A self-hosted web app for running a ROSCA (جمعية): members, shares, monthly
payments with transfer receipts, and the payout schedule. Arabic (RTL) by
default, with English as the second language.

Stack: TanStack Start (React 19), Drizzle ORM + SQLite (libsql), Better Auth,
shadcn/ui + Tailwind v4, Bun.

## Production vs development

Each has its own compose file and Docker project, so they never share
containers or data:

|          | Production                      | Development                            |
| -------- | ------------------------------- | -------------------------------------- |
| Compose  | `docker-compose.prod.yml`       | `docker-compose.dev.yml`               |
| Project  | `jam3eati`                      | `jam3eati-dev`                         |
| Settings | `.env`                          | `.env.local`                           |
| Data     | `jam3eati_jam3eati-data` volume | `./data` in the checkout               |
| Runs     | built image, `restart: always`  | `vite dev` with live reload, on demand |
| URL      | `https://<APP_HOSTNAME>`        | http://localhost:3001                  |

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
bun run deploy
```

`bun run deploy` builds and (re)starts production from the committed code. It
refuses to run with uncommitted changes, so work in progress in the same
checkout never goes live. The container restarts on its own after a crash, a
Docker restart or a reboot.

On every start the container applies pending database migrations and, if no
manager account exists yet, creates one from `MANAGER_*`. DockFlare then
routes `https://<APP_HOSTNAME>` to the app.

For devices on the local network, the app also carries labels for a
[Traefik](https://traefik.io/traefik/) instance on the same machine (Docker
network `traefik`) serving the same hostname over TLS. Point the hostname at
that machine in local DNS. If you don't run Traefik, create the network anyway
(`docker network create traefik`) or drop it from `docker-compose.prod.yml`.

The app's port is also bound to `127.0.0.1:${HOST_PORT}` (default 3000) for
local debugging only.

Production runs on the `services` VM (`miadmin@192.168.10.2`), checked out at
`/opt/stacks/jam3eati` next to the other stacks. Deploy there over SSH from any
checkout:

```bash
bun run deploy:services   # push this commit to services as master, then deploy there
```

It refuses uncommitted changes and rejects a push that isn't a fast-forward of
the server's `master`. `DEPLOY_SSH` and `DEPLOY_DIR` override the target. Don't
run `bun run deploy` on another machine: a second copy would fight the services
VM's DockFlare for the domain.

On the server itself (after committing there), deploy with:

```bash
bun run deploy
```

Logs: `docker compose logs -f app`. (`.env` sets `COMPOSE_FILE`, so plain
`docker compose` commands act on production.)

### Data and backups

The SQLite database (`jam3eati.db`) and the uploaded receipts and payout proofs
(`uploads/`) live in the `jam3eati-data` Docker volume, mounted at `/app/data`.
Back up both together. Stopping the app first gives a consistent copy of the
database:

```bash
docker compose stop app && docker run --rm -v jam3eati_jam3eati-data:/data:ro -v "$PWD":/backup alpine tar czf /backup/jam3eati-$(date +%F).tgz -C /data . && docker compose start app
```

(The volume is always `jam3eati_jam3eati-data`: the production compose file
fixes the project name.)

To restore, stop the app, extract the archive into the volume, and start the
app again:

```bash
docker compose stop app && docker run --rm -v jam3eati_jam3eati-data:/data -v "$PWD":/backup alpine sh -c "tar xzf /backup/jam3eati-YYYY-MM-DD.tgz -C /data && chown -R 1000:1000 /data" && docker compose start app
```

## Local development

Local settings go in `.env.local`, which overrides `.env` (production) for
everything below:

```bash
cat > .env.local <<'ENV'
DATABASE_URL=file:./data/jam3eati.db
UPLOAD_DIR=./data/uploads
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=any-long-local-secret
MANAGER_USERNAME=05XXXXXXXX
MANAGER_PASSWORD=local-password
MANAGER_NAME=Manager
ENV
```

Then either run it directly:

```bash
bun install
bun run db:migrate     # apply migrations + seed the manager
bun run dev            # http://localhost:3000
```

or in Docker (`bun install`, migrations and the dev server run inside the
container; edits reload live):

```bash
bun run dev:docker     # http://localhost:3001 (DEV_PORT to change)
```

| Script                | What it does                                                        |
| --------------------- | ------------------------------------------------------------------- |
| `bun run dev`         | Vite dev server on port 3000                                        |
| `bun run dev:docker`  | Same, in Docker (`docker-compose.dev.yml`) on port 3001             |
| `bun run deploy`      | Build and restart production from committed code, on this machine   |
| `bun run deploy:services` | Push this commit to the services VM and deploy there over SSH   |
| `bun run build`       | Production build to `dist/` (client, server, bundled migrations)    |
| `bun run start`       | Serve the production build on `PORT` (default 3000)                 |
| `bun run db:generate` | Generate a migration in `drizzle/` after editing `src/db/schema.ts` |
| `bun run db:migrate`  | Apply migrations and seed the manager (from source)                 |
| `bun run typecheck`   | `tsc --noEmit`                                                      |

In production, `bun run build` also bundles `scripts/migrate.ts` into
`dist/migrate.js`. The Docker entrypoint runs it with `bun dist/migrate.js`
before starting the server.
