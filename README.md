# RSS Boi

## 1. Project Description

RSS Boi is a self-hosted RSS reader with a web UI, a Fastify API, a background worker, and PostgreSQL storage. It lets you bootstrap an instance, create an admin account, subscribe to feeds, poll feeds on a schedule, store entries, and manage read state per user.

The repository is organized as a small monorepo:

- `apps/web`: React + Vite frontend.
- `apps/api`: Fastify API for auth, setup, subscriptions, entries, and settings.
- `apps/worker`: background poller that fetches feeds and stores parsed entries.
- `packages/shared`: shared schemas and DTO types used across the apps.
- `prisma`: database schema and generated Prisma client.

## 2. Installation Instructions

These instructions use the root [docker-compose.yml](./docker-compose.yml), which runs PostgreSQL plus prebuilt container images for the API, worker, and web app. If you are deploying outside this repository, copy the contents of [docker-compose.yml](./docker-compose.yml) into your deployment directory first.

### Prerequisites

- Docker
- Docker Compose

### Setup

1. Copy the example environment file:

   ```bash
   cp .env.example .env
   ```

2. Review and update any values in `.env` that you need, especially:

- `POSTGRES_DB`
- `POSTGRES_USER`
- `POSTGRES_PASSWORD`
- `SESSION_SECRET`
- `APP_BASE_URL`
- `API_BASE_URL`
- `VITE_API_BASE_URL`

3. Start the stack:

   ```bash
   docker compose up -d
   ```

4. Open the web app:

- Web UI: `http://localhost:3000`
- API: `http://localhost:3001`

5. Complete the bootstrap flow in the browser to create the initial admin account and instance name.

### Adding people

Each person needs their own account. Create one from the server:

```bash
docker compose exec api pnpm --filter @rss-boi/api users:create \
  --email person@example.com --password 'a-temporary-password'
```

Add `--role admin` for another admin. If someone forgets their password, set a new one with `users:reset-password`, which takes the same `--email` and `--password`. `users:disable --email person@example.com` stops an account from signing in.

### Feeds on your local network

Outbound fetches to private, loopback, and reserved addresses are blocked by default to prevent SSRF (a feed URL pointing at `169.254.169.254` or an internal service would otherwise be fetched by the server and returned to the subscriber).

To poll a feed generator on your own network — RSSHub, for example — allowlist that specific host with `ALLOW_PRIVATE_HOSTS` rather than opening the whole private range:

```bash
# a LAN host, restricted to the port RSSHub listens on
ALLOW_PRIVATE_HOSTS=192.168.86.199:1200

# a service in the same compose network, plus a whole subnet
ALLOW_PRIVATE_HOSTS=rsshub:1200,192.168.86.0/24
```

Each comma-separated entry is an IP, an IPv4 CIDR range, or a hostname, with an optional `:port` to narrow it further. An entry without a port matches any port on that host. Everything not listed stays blocked, and redirects are re-checked at every hop, so an allowlisted host cannot redirect the fetch to an internal address.

`ALLOW_PRIVATE_NETWORK=true` disables the check entirely, including for images embedded in feed content. Prefer `ALLOW_PRIVATE_HOSTS`.

### Hacker News

Turn on a page under Hacker News in Settings to follow it as a feed. Adding its address under Feeds does the same:

- `news.ycombinator.com`: the front page
- `news.ycombinator.com/newest`: new stories
- `news.ycombinator.com/show`: Show HN

Opening the feed fetches the page there and then and lists its stories in Hacker News's own order. Scrolling carries on down the list, as far as Hacker News goes (up to 500 stories). Only the first page counts as unread: 30 stories, or 100 for new ones. If Hacker News can't be reached, you get the stories from the last check. Stories are only stored to keep track of what you've read: one that leaves the page stops being listed or counted as unread, and is deleted a week later.

These feeds start out of All, Today and Unread. Turn on "Show in All, Today and Unread" in the feed's Advanced options to include them.

Opening a story loads its current comments beneath it. Stories from other feeds of Hacker News, such as its own RSS feed or hnrss.org, get their comments too. The worker and the API fetch from `hacker-news.firebaseio.com` and `hn.algolia.com`; readers' browsers contact neither.

### Google Fonts

Reading settings can use any Google Font. The API fetches each family once, stores it in PostgreSQL and serves it from your own server, so readers' browsers never contact Google. Setting `GOOGLE_FONTS_API_KEY` uses the official Google Fonts Developer API for the font list; without it, the API uses the list fonts.google.com loads, which needs no key but is undocumented.

### Notes

- The root compose file expects the application images to exist as `ghcr.io/bevanjkay/rss-boi:web`, `ghcr.io/bevanjkay/rss-boi:api`, and `ghcr.io/bevanjkay/rss-boi:worker`.
- PostgreSQL data is persisted in the `postgres_data` Docker volume.

## 3. Development Instructions

For local development, use [docker/dev/docker-compose.yml](./docker/dev/docker-compose.yml). That file builds the app images from this repository instead of pulling prebuilt images. If you want a copy-first workflow here as well, copy the contents of [docker/dev/docker-compose.yml](./docker/dev/docker-compose.yml).

### Prerequisites

- Node.js 22+
- pnpm 10.33.2+
- Docker
- Docker Compose

### Environment Setup

1. Copy the example environment file if you have not already:

   ```bash
   cp .env.example .env
   ```

2. When running through `docker/dev/docker-compose.yml`, the database host inside containers is `postgres`, so the example `DATABASE_URL` works as-is.

### Start the Development Stack

Run the development compose file from the repository root:

```bash
docker compose -f docker/dev/docker-compose.yml up --build
```

This starts:

- PostgreSQL
- the API container built from `apps/api/Dockerfile`
- the worker container built from `apps/worker/Dockerfile`
- the web container built from `apps/web/Dockerfile`

### Useful Repository Commands

Install workspace dependencies:

```bash
pnpm install
```

Generate the Prisma client:

```bash
pnpm db:generate
```

Run database migrations in development:

```bash
pnpm db:migrate
```

Run linting:

```bash
pnpm lint
```

Run TypeScript checks:

```bash
pnpm typecheck
```

Run tests:

```bash
pnpm test
```

Build all packages:

```bash
pnpm build
```

### Development URLs

- Web UI: `http://localhost:3000`
- API: `http://localhost:3001`

### Workflow Summary

1. Start the dev stack with Docker Compose.
2. Apply Prisma migrations when the schema changes.
3. Re-run `pnpm db:generate` after Prisma schema updates.
4. Use `pnpm lint`, `pnpm typecheck` and `pnpm test` before pushing changes.