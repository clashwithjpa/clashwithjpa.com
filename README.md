<div align="center">

<img src="apps/web/static/logo.webp" alt="Clash With JPA logo" width="120" />

# Clash With JPA

The website and API of JPA, a family of Clash of Clans clans that play FWA wars and CWL together.

[![Website](https://shieldcn.dev/badge/clashwithjpa.com-visit-fa5e24.svg?logo=lu:Globe)](https://clashwithjpa.com)
[![Discord](https://shieldcn.dev/discord/members/baaEaJ8yDp.svg?logo=discord&color=5865f2)](https://discord.clashwithjpa.com)
[![Release](https://shieldcn.dev/github/release/clashwithjpa/clashwithjpa.com.svg)](CHANGELOG.md)
[![License](https://shieldcn.dev/github/license/clashwithjpa/clashwithjpa.com.svg?variant=secondary)](LICENSE)

[![SvelteKit](https://shieldcn.dev/badge/dynamic/json.svg?url=https%3A%2F%2Fimg.shields.io%2Fbadge%2Fdynamic%2Fregex.json%3Furl%3Dhttps%253A%252F%252Fgit.bymini.dev%252Fclashwithjpa%252Fclashwithjpa.com%252Fraw%252Fbranch%252Fmain%252Fapps%252Fweb%252Fpackage.json%26search%3D%2522%2540sveltejs%252Fkit%2522%253A%2520%2522%255C%255E%253F%2528%255Cd%252B%255C.%255Cd%252B%2529%26replace%3Dv%25241&query=%24.value&label=SvelteKit&color=ff3e00&logo=svelte)](https://svelte.dev/docs/kit)
[![Tailwind](https://shieldcn.dev/badge/dynamic/json.svg?url=https%3A%2F%2Fimg.shields.io%2Fbadge%2Fdynamic%2Fregex.json%3Furl%3Dhttps%253A%252F%252Fgit.bymini.dev%252Fclashwithjpa%252Fclashwithjpa.com%252Fraw%252Fbranch%252Fmain%252Fapps%252Fweb%252Fpackage.json%26search%3D%2522tailwindcss%2522%253A%2520%2522%255C%255E%253F%2528%255Cd%252B%255C.%255Cd%252B%2529%26replace%3Dv%25241&query=%24.value&label=Tailwind&color=0891b2&logo=tailwindcss)](https://tailwindcss.com)
[![Hono](https://shieldcn.dev/badge/dynamic/json.svg?url=https%3A%2F%2Fimg.shields.io%2Fbadge%2Fdynamic%2Fregex.json%3Furl%3Dhttps%253A%252F%252Fgit.bymini.dev%252Fclashwithjpa%252Fclashwithjpa.com%252Fraw%252Fbranch%252Fmain%252Fapps%252Fserver%252Fpackage.json%26search%3D%2522hono%2522%253A%2520%2522%255C%255E%253F%2528%255Cd%252B%255C.%255Cd%252B%2529%26replace%3Dv%25241&query=%24.value&label=Hono&color=e36002&logo=hono)](https://hono.dev)
[![Postgres](https://shieldcn.dev/badge/dynamic/json.svg?url=https%3A%2F%2Fimg.shields.io%2Fbadge%2Fdynamic%2Fregex.json%3Furl%3Dhttps%253A%252F%252Fgit.bymini.dev%252Fclashwithjpa%252Fclashwithjpa.com%252Fraw%252Fbranch%252Fmain%252Fapps%252Fserver%252Fdocker-compose.yaml%26search%3Dimage%253A%2520postgres%253A%2528%255B%255Cd.%255D%252B%2529%26replace%3Dv%25241&query=%24.value&label=Postgres&color=4169e1&logo=postgresql)](https://www.postgresql.org)
[![Redis](https://shieldcn.dev/badge/dynamic/json.svg?url=https%3A%2F%2Fimg.shields.io%2Fbadge%2Fdynamic%2Fregex.json%3Furl%3Dhttps%253A%252F%252Fgit.bymini.dev%252Fclashwithjpa%252Fclashwithjpa.com%252Fraw%252Fbranch%252Fmain%252Fapps%252Fserver%252Fdocker-compose.yaml%26search%3Dimage%253A%2520redis%253A%2528%255B%255Cd.%255D%252B%2529%26replace%3Dv%25241&query=%24.value&label=Redis&color=dc382d&logo=redis)](https://redis.io)

</div>

## 📦 Prerequisites

[![Docker](https://shieldcn.dev/badge/Docker-v25.0%2B.svg?color=2496ed&logo=docker)](https://docs.docker.com/engine/install/)
[![Just](https://shieldcn.dev/badge/Just-v1.29%2B.svg?logo=lu:SquareTerminal&variant=secondary)](https://just.systems/man/en/packages.html)

## 🚀 Production

The release images are built for `arm64`, so you need an `arm64` server.

1. Clone the repository
    ```sh
    git clone https://git.bymini.dev/clashwithjpa/clashwithjpa.com jpa
    cd jpa
    ```

2. Create the config, then fill in `apps/server/.env` and `apps/server/.env.server-db`
    ```sh
    just init
    ```

> [!IMPORTANT]
> The defaults are for local development. Set your own passwords before the first start, and swap the captcha test key for a real one. See [configuration](#-configuration).

3. Pull the latest release and start the stack
    ```sh
    just up
    ```

4. Point your reverse proxy at the services in [reverse proxy](#-reverse-proxy).

Run `just up` again to update. Database migrations run on their own when the server starts, and `just down` stops everything.

| To                                   | Run                                      |
| ------------------------------------ | ---------------------------------------- |
| Go back to an older release          | `JPA_IMAGE_TAG=2.10.0 just up`           |
| Move to a new major Postgres version | `just pg-upgrade --prod`, then `just up` |
| Restore a database backup            | `just db-restore backup.dump`            |

> [!WARNING]
> `just db-restore` replaces the whole database.

## 🌐 Reverse proxy

The stack joins the `pangolin` Docker network, where [Pangolin](https://docs.pangolin.net) gives each service a hostname and handles TLS. If you use another proxy, create the network with `docker network create pangolin` and attach your proxy to it.

| Container    | Port   | What it is                                                | Who should reach it |
| ------------ | ------ | --------------------------------------------------------- | ------------------- |
| `jpa-web`    | `80`   | The website                                               | Everyone            |
| `jpa-server` | `3000` | The API                                                   | Everyone            |
| `jpa-rustfs` | `9000` | Uploaded files                                            | Everyone            |
| `jpa-rustfs` | `9001` | [RustFS](https://rustfs.com) console, a browser for files | Admins              |

> [!TIP]
> Behind Cloudflare, turn on **Add visitor location headers** under Managed Transforms. Without it, sessions show a country at most.

> [!WARNING]
> The containers also publish ports on the host, including Postgres on `7101`. Close them in your provider's firewall, since Docker skips `ufw`.

## 🧭 How it fits together

[![The browser reaches the web and server containers through a reverse proxy. The server talks to Postgres, Redis, RustFS, Clash of Clans and Discord.](.github/diagrams/architecture.svg)](.github/diagrams/architecture.svg)

## ⚔️ Where game data comes from

[![Requests check Redis first, then join one queue to Clash of Clans, most urgent first.](.github/diagrams/game-data.svg)](.github/diagrams/game-data.svg)

The game limits how fast we can ask, so every request shares one queue. A page someone has open always goes before the background sync.

## 🔑 Configuration

`just init` creates these files. The first two are read when a container is created, so run `just up` after changing them.

### `apps/server/.env`

| Key                                     | Description                                                                                                                                                                               |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `JPA_AUTH_SECRET`                       | Signs the sessions. `just init` generates it.                                                                                                                                             |
| `JPA_AUTH_URL`                          | The API's public address.                                                                                                                                                                 |
| `JPA_APP_URL`                           | The website's public address.                                                                                                                                                             |
| `JPA_DATABASE_URL`                      | The Postgres URL. In production the host is `jpa-db:5432`.                                                                                                                                |
| `JPA_REDIS_URL`                         | The Redis URL. In production the host is `jpa-redis:6379`.                                                                                                                                |
| `JPA_DISCORD_ID` / `JPA_DISCORD_SECRET` | The app from the [Discord Developer Portal](https://discord.com/developers/applications). Under **OAuth2**, add `<JPA_AUTH_URL>/api/auth/callback/discord` as a redirect.                 |
| `JPA_DISCORD_BOT_TOKEN`                 | The bot token of the same app.                                                                                                                                                            |
| `JPA_COC_API_TOKEN`                     | A key from the [Clash of Clans developer site](https://developer.clashofclans.com). It has to allow the IP of the [RoyaleAPI proxy](https://docs.royaleapi.com/proxy.html), not your own. |
| `PUBLIC_COC_API_BASE_URI`               | Where the game API is called. Defaults to the RoyaleAPI proxy.                                                                                                                            |
| `JPA_TURNSTILE_SECRET_KEY`              | The secret key from [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/get-started/). The default lets everyone through.                                                  |
| `SENTRY_DSN`                            | *Optional.* Where errors are sent.                                                                                                                                                        |
| `SENTRY_SPOTLIGHT`                      | Sends errors to the local Spotlight. Set it to `0` in production.                                                                                                                         |

### `apps/server/.env.server-db`

| Key                                                   | Description                                                                     |
| ----------------------------------------------------- | ------------------------------------------------------------------------------- |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | The database login, the same as in `JPA_DATABASE_URL`.                          |
| `RUSTFS_ACCESS_KEY` / `RUSTFS_SECRET_KEY`             | The login for stored files and the RustFS console.                              |
| `S3_ENDPOINT`                                         | Where the server reaches RustFS. In production that's `http://jpa-rustfs:9000`. |
| `S3_PUBLIC_URL`                                       | The public address for uploaded files.                                          |

### `apps/web/.env`

These are built into the website. In production they come from the repository's Actions variables, so changing one needs a new release.

| Key                         | Description                                                       |
| --------------------------- | ----------------------------------------------------------------- |
| `PUBLIC_SERVER_URL`         | The API's public address.                                         |
| `PUBLIC_TURNSTILE_SITE_KEY` | The site key that goes with `JPA_TURNSTILE_SECRET_KEY`.           |
| `PUBLIC_SENTRY_DSN`         | *Optional.* Where the website's errors are sent.                  |
| `PUBLIC_SENTRY_SPOTLIGHT`   | Sends errors to the local Spotlight. Set it to `0` in production. |

## ❤️ Contributing

Contributions are welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md) for how to get a local copy running and what we look for in a pull request.
