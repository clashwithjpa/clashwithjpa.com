#!/usr/bin/env bash
# Moves the database to the Postgres major in apps/server/docker-compose.yaml, verifying every table.
# Run after a Postgres major bump, locally or with `--prod` on the server.
set -euo pipefail
cd "$(dirname "$0")"

compose=(docker compose)
for f in apps/*/.env; do [[ -e $f ]] && compose+=(--env-file "$f"); done
if [[ ${1:-} == --prod ]]; then
    compose+=(-f docker-compose.yaml -f docker-compose.prod.yaml --profile prod)
else
    compose+=(--profile db)
fi

say() { printf '\033[%sm\033[30m %s \033[0m \033[%sm%s\033[0m\n' "$1" "$2" "$3" "$4"; }
in_volume() { "${compose[@]}" run --rm --no-deps -T --entrypoint sh jpa-db -c "$1"; }
ready() { until docker exec "$1" sh -c 'pg_isready -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"'; do sleep 1; done; }
# Row count plus a checksum of every row, per table.
counts="SELECT schemaname || '.' || relname, (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) || %L || coalesce(md5(string_agg(t::text, chr(10) ORDER BY t::text)), %L) AS c FROM %I.%I t', ' ', '-', schemaname, relname), false, true, '')))[1]::text FROM pg_stat_user_tables ORDER BY 1"
count() { docker exec "$1" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "$1"' _ "$counts"; }

docker network inspect clashwithjpa-network > /dev/null 2>&1 || docker network create clashwithjpa-network > /dev/null

want=$(sed -nE 's|.*image: postgres:([0-9]+).*|\1|p' apps/server/docker-compose.yaml)
majors=$(in_volume 'cat /var/lib/postgresql/*/docker/PG_VERSION 2> /dev/null || true')
old=$(sort -n <<< "$majors" | awk -v want="$want" '$1 < want' | tail -1)
if [[ -z $old ]]; then
    say 42 ' OK ' 32 "Nothing older than Postgres $want in the volume"
    exit 0
fi
if grep -qx "$want" <<< "$majors"; then
    say 41 FAIL 31 "Both Postgres $old and $want clusters exist, sort that out by hand first"
    exit 1
fi

project=$("${compose[@]}" config | sed -n 's/^name: //p')
mkdir -p .backups
dump=.backups/jpa-pg$old-$(date +%Y%m%d-%H%M%S).sql

say 41 STOP 31 'Stopping the server and database so nothing writes during the copy'
"${compose[@]}" stop jpa-server jpa-db 2> /dev/null || "${compose[@]}" stop jpa-db
say 43 ' DB ' 33 "Starting Postgres $old on the old data"
docker run -d --rm --name jpa-db-old --env-file apps/server/.env.server-db -e PGDATA="/var/lib/postgresql/$old/docker" \
    -v "${project}_jpa-pg-data:/var/lib/postgresql" "postgres:$old-alpine" > /dev/null
trap 'docker stop jpa-db-old > /dev/null 2>&1 || true' EXIT
ready jpa-db-old
say 43 ' DB ' 33 "Dumping Postgres $old to $dump"
umask 077
docker exec jpa-db-old sh -c 'pg_dumpall -U "$POSTGRES_USER" --clean --if-exists' > "$dump"
count jpa-db-old > "$dump.before"
docker stop jpa-db-old > /dev/null

# Kept for rollback, renamed because the new image refuses to start beside an old cluster.
in_volume "mv /var/lib/postgresql/$old/docker /var/lib/postgresql/$old/docker-before-$want"
rollback="Postgres $old data is in $old/docker-before-$want in the volume, rename it back to $old/docker to roll back"
say 43 ' DB ' 33 "Starting a fresh Postgres $want and restoring"
"${compose[@]}" up -d --wait --no-deps jpa-db
# The fresh cluster already has the superuser, so only those errors are expected.
docker exec -i jpa-db sh -c 'psql -q -U "$POSTGRES_USER" -d postgres' < "$dump" > /dev/null 2> "$dump.log" || true
if grep 'ERROR' "$dump.log" | grep -vE 'current user cannot be dropped|role "[^"]+" already exists'; then
    say 41 FAIL 31 "Restore failed (above, full log in $dump.log). $rollback"
    exit 1
fi
ready jpa-db
docker exec jpa-db sh -c 'vacuumdb -q -U "$POSTGRES_USER" --all --analyze-only'
count jpa-db > "$dump.after"
if ! diff "$dump.before" "$dump.after"; then
    say 41 FAIL 31 "Tables differ (above). $rollback"
    exit 1
fi
say 42 ' OK ' 32 "Moved $(wc -l < "$dump.after") tables to Postgres $want, every row matches. $rollback"
if [[ ${1:-} == --prod ]]; then
    "${compose[@]}" up -d --wait
fi
