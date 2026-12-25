# 🤝 Contributing

Thanks for wanting to help out! Whether it's a bug fix, a new feature, or a docs tweak, here's what you need to get a local copy running and how we like changes to land.

## 📦 Prerequisites

[![Node.js](https://shieldcn.dev/badge/dynamic/json.svg?url=https%3A%2F%2Fimg.shields.io%2Fbadge%2Fdynamic%2Fregex.json%3Furl%3Dhttps%253A%252F%252Fgit.bymini.dev%252Fclashwithjpa%252Fclashwithjpa.com%252Fraw%252Fbranch%252Fmain%252F.node-version%26search%3D%2528%255B%255Cd.%255D%252B%2529%26replace%3Dv%25241%252B&query=%24.value&label=Node.js&color=339933&logo=nodedotjs)](https://nodejs.org/en/download)
[![pnpm](https://shieldcn.dev/badge/dynamic/json.svg?url=https%3A%2F%2Fimg.shields.io%2Fbadge%2Fdynamic%2Fregex.json%3Furl%3Dhttps%253A%252F%252Fgit.bymini.dev%252Fclashwithjpa%252Fclashwithjpa.com%252Fraw%252Fbranch%252Fmain%252Fpackage.json%26search%3Dpnpm%2540%2528%255Cd%252B%255C.%255Cd%252B%2529%26replace%3Dv%25241%252B&query=%24.value&label=pnpm&color=f69220&logo=pnpm)](https://pnpm.io/installation)

[![Docker](https://shieldcn.dev/badge/Docker-v25.0%2B.svg?color=2496ed&logo=docker)](https://docs.docker.com/engine/install/)
[![Just](https://shieldcn.dev/badge/Just-v1.29%2B.svg?logo=lu:SquareTerminal&variant=secondary)](https://just.systems/man/en/packages.html)

## 🛸 Local Development

1. Clone the repository
    ```sh
    git clone https://git.bymini.dev/clashwithjpa/clashwithjpa.com jpa
    cd jpa
    ```

2. Set up the project, then fill in the empty keys in `apps/server/.env`

    ```sh
    just init --dev
    ```

> [!TIP]
> Check the [configuration](./README.md#-configuration) section for where to get each key. The Discord redirect is `http://localhost:3000/api/auth/callback/discord`.

3. Start the services and set up the database

    ```sh
    just up --dev
    just db-upgrade
    ```

4. Run the website and the server

    ```sh
    just dev
    ```

| Address               | What it is                                                                                |
| --------------------- | ----------------------------------------------------------------------------------------- |
| http://localhost:5173 | The website                                                                               |
| http://localhost:3000 | The API and its docs                                                                      |
| http://localhost:7103 | Drizzle Gateway, a browser for the database. Connect it to `jpa-db:5432`, not `localhost` |
| http://localhost:7104 | Redis Insight, a browser for the cache                                                    |
| http://localhost:7106 | RustFS console, a browser for uploaded files                                              |
| http://localhost:8969 | Spotlight, for local errors and traces                                                    |

> [!TIP]
> To open the admin pages, sign in once and set your `role` to `superadmin` in the `user` table.

5. Stop the services when done

    ```sh
    just down --dev
    ```

## 🗂️ Project Layout

| Folder                         | What's inside                                         |
| ------------------------------ | ----------------------------------------------------- |
| `apps/web`                     | The website                                           |
| `apps/server`                  | The API, sign-in and background sync                  |
| `packages/clashofclans-api`    | Talks to the game, with caching and a request queue   |
| `packages/clashofclans-client` | Typed client for our own API, generated from its docs |
| `packages/auth-shared`         | Roles and permissions both apps use                   |
| `packages/typescript-config`   | Shared TypeScript settings                            |

## 🛠️ Everyday Commands

| Command                                            | What it does                                                               |
| -------------------------------------------------- | -------------------------------------------------------------------------- |
| `just check`                                       | Format, lint and typecheck                                                 |
| `just db-migrate <name>`                           | Create a migration from your changes in `apps/server/src/lib/db/schema`    |
| `just db-upgrade`                                  | Apply new migrations                                                       |
| `just db-reset`                                    | Delete the local database. Run `just up --dev` and `just db-upgrade` after |
| `pnpm --filter @repo/clashofclans-client generate` | Update the API client after changing a route, with the server running      |
| `just`                                             | List everything else                                                       |

> [!WARNING]
> Never edit `packages/clashofclans-client/src/gen` or `apps/server/src/lib/db/schema/ba-auth.ts` by hand. Both are generated, so your changes would be overwritten.

## 🍀 Making a Pull Request

1. Fork the repository and clone your fork.
2. Follow [Local Development](#-local-development) above to get it running.
3. Create a branch for your change, commit your work, and open a pull request.

## 📋 Guidelines

- **Commits**: Follow [Conventional Commits](https://www.conventionalcommits.org), like `feat(web): add a league filter`. The changelog is built from them, so a git hook rejects anything else.
- **Code quality**: Run `just check` before you push, and keep the code consistent with what's around it.
- **Testing**: Run the site locally and confirm your change works.
- **Security**: Found a vulnerability? Don't open an issue, follow [SECURITY.md](./SECURITY.md).
- **Conduct**: Be decent to each other, see the [Code of Conduct](./CODE_OF_CONDUCT.md).
