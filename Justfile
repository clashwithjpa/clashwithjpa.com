set shell := ["bash", "-euo", "pipefail", "-c"]

_envs := `for f in apps/*/.env; do [[ -e $f ]] && printf -- '--env-file %s ' "$f"; done; true`
_compose := "docker compose " + _envs
_prod := _compose + "-f docker-compose.yaml -f docker-compose.prod.yaml --profile prod"

[private]
default:
    @just --list --list-heading $'\n\033[1;96mJPA\033[0m \033[2m/ Available Commands\033[0m\n' --list-prefix $'  \033[36m›\033[0m '

[private]
_network:
    @docker network inspect clashwithjpa-network > /dev/null 2>&1 || docker network create clashwithjpa-network > /dev/null

[private]
_prep:
    @printf '\033[43m\033[30m SYNC \033[0m \033[33mInstalling dependencies and git hooks\033[0m\n'
    @pnpm install
    @printf '\033[42m\033[30m  OK  \033[0m \033[32mDone\033[0m\n'

# Create the server and web env files from the examples (--dev also installs dependencies)
init *args:
    #!/usr/bin/env bash
    set -euo pipefail
    server=apps/server/.env
    db=apps/server/.env.server-db
    web=apps/web/.env
    if [[ "{{ args }}" == *--dev* ]]; then
        just _prep
    fi
    if [[ -e $server || -e $db || -e $web ]]; then
        read -rp "$server, $db or $web already exists. Overwrite? [y/N] " reply || true
        [[ ${reply:-} == [yY]* ]] || { printf '\033[42m\033[30m  OK  \033[0m \033[32mKept the existing config\033[0m\n'; exit 0; }
    fi
    secret=$(od -An -tx1 -N32 /dev/urandom | tr -d ' \n')
    umask 077
    sed -e "s/^JPA_AUTH_SECRET=$/JPA_AUTH_SECRET=$secret/" apps/server/.env.example > "$server"
    cp apps/server/.env.server-db.example "$db"
    cp apps/web/.env.example "$web"
    printf '\033[42m\033[30m  OK  \033[0m \033[32mWrote %s, %s and %s, fill in the empty keys\033[0m\n' "$server" "$db" "$web"

# Pull the release images and deploy the production stack (--dev [profiles] for local services)
up *args: _network
    #!/usr/bin/env bash
    set -euo pipefail
    if [[ "{{ args }}" == *--dev* ]]; then
        profiles=()
        for arg in {{ args }}; do [[ $arg == --dev ]] || profiles+=(--profile "$arg"); done
        (( ${#profiles[@]} )) || profiles=(--profile all)
        printf '\033[43m\033[30m INFO \033[0m \033[33mStarting services\033[0m\n'
        {{ _compose }}"${profiles[@]}" up -d --wait
        printf '\033[42m\033[30m  OK  \033[0m \033[32mServices ready\033[0m\n'
    else
        printf '\033[43m\033[30m PULL \033[0m \033[33mPulling latest\033[0m\n'
        git pull --ff-only
        printf '\033[43m\033[30m PULL \033[0m \033[33mPulling images\033[0m\n'
        {{ _prod }} pull
        printf '\033[43m\033[30m BOOT \033[0m \033[33mDeploying services\033[0m\n'
        {{ _prod }} up -d --remove-orphans --pull missing --wait --wait-timeout 180
        docker image prune -f > /dev/null
        printf '\033[42m\033[30m  OK  \033[0m \033[32mDeployed\033[0m\n'
    fi

# Stop the production stack (--dev [profiles] for local services)
down *args:
    #!/usr/bin/env bash
    set -euo pipefail
    if [[ "{{ args }}" == *--dev* ]]; then
        profiles=()
        for arg in {{ args }}; do [[ $arg == --dev ]] || profiles+=(--profile "$arg"); done
        (( ${#profiles[@]} )) || profiles=(--profile all)
        printf '\033[41m\033[30m STOP \033[0m \033[31mStopping services\033[0m\n'
        {{ _compose }}"${profiles[@]}" down
        printf '\033[42m\033[30m  OK  \033[0m \033[32mServices stopped\033[0m\n'
    else
        printf '\033[41m\033[30m STOP \033[0m \033[31mStopping production stack\033[0m\n'
        {{ _prod }} down
        printf '\033[42m\033[30m  OK  \033[0m \033[32mProduction stack stopped\033[0m\n'
    fi

# Run the server and the website together in watch mode (starts services first, Ctrl-C stops both apps)
dev: _network
    @{{ _compose }}--profile all up -d --wait
    @pnpm run dev

# Lint, format and type-check the code
check:
    @pnpm run format
    @pnpm run lint:fix
    @pnpm run typecheck

# Generate a new migration from schema changes
db-migrate name="":
    @printf '\033[43m\033[30m  DB  \033[0m \033[33mGenerating migration{{ if name == "" { "" } else { ": " + name } }}\033[0m\n'
    @pnpm --filter server run db:generate {{ if name == "" { "" } else { "--name " + name } }}
    @printf '\033[42m\033[30m  OK  \033[0m \033[32mMigration created\033[0m\n'

# Apply all pending migrations
db-upgrade:
    @printf '\033[43m\033[30m  DB  \033[0m \033[33mApplying migrations\033[0m\n'
    @pnpm --filter server run db:migrate
    @printf '\033[42m\033[30m  OK  \033[0m \033[32mDatabase up to date\033[0m\n'

# Drop the local database and its volume
db-reset:
    @printf '\033[41m\033[30m  DB  \033[0m \033[31mResetting database\033[0m\n'
    @{{ _compose }}--profile db down -v
    @printf '\033[42m\033[30m  OK  \033[0m \033[32mDatabase reset\033[0m\n'

# Replace the jpa database with a Databasus backup (.dump)
[no-cd]
[positional-arguments]
db-restore file:
    #!/usr/bin/env bash
    set -euo pipefail
    sql() { docker exec -e PGOPTIONS='-c client_min_messages=warning' jpa-db sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres "$@"' _ "$@"; }
    [[ -r $1 ]] || { printf '\033[41m\033[30m FAIL \033[0m \033[31mCannot read %s\033[0m\n' "$1"; exit 1; }
    printf '\033[43m\033[30m  DB  \033[0m \033[33mRestoring %s\033[0m\n' "$1"
    sql -c 'DROP DATABASE IF EXISTS jpa_restore WITH (FORCE)' -c 'CREATE DATABASE jpa_restore'
    docker exec -i jpa-db sh -c 'pg_restore -U "$POSTGRES_USER" -d jpa_restore --no-owner --no-acl --exit-on-error' < "$1"
    sql -c 'DROP DATABASE IF EXISTS jpa WITH (FORCE)' -c 'ALTER DATABASE jpa_restore RENAME TO jpa'
    printf '\033[42m\033[30m  OK  \033[0m \033[32mDatabase restored\033[0m\n'

# Move the database to the Postgres major in compose (--prod on the server)
pg-upgrade *args:
    @./scripts/pg-upgrade.sh {{ args }}
