#!/usr/bin/env bash
# Bring up the local screenshot rig with one command: Postgres, schema, auth emulator, one verified user,
# a seeded throwaway workspace, and the app on :3000.
#
#   scripts/rig-up.sh            # start everything, print how to sign in
#   scripts/rig-up.sh --reset    # wipe the local database first
#
# Nothing here touches a hosted database: every value is local, and the seed refuses a hosted connection
# string unless it is forced.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PGPORT="${RIG_PGPORT:-55432}"
PGDATA="${RIG_PGDATA:-/tmp/rig/pgdata}"
PGEMBED="${RIG_PGEMBED:-/tmp/rig/pgembed}"
EMBED_PKG="${RIG_EMBED_PKG:-embedded-postgres}"
EMAIL="${RIG_EMAIL:-rig@aqarcode.test}"
PASSWORD="${RIG_PASSWORD:-RigPass1234}"
PROJECT="${RIG_PROJECT:-demo-aqarcode}"
APP_PORT="${RIG_APP_PORT:-3000}"
DATABASE_URL="postgres://postgres@127.0.0.1:${PGPORT}/aqar_dev?sslmode=disable"

log() { printf '\n== %s\n' "$1"; }

# 1. Postgres. Most machines have no server, so take one from npm into a scratch dir.
log "postgres on :${PGPORT}"
if [ ! -x "${PGEMBED}/node_modules/@embedded-postgres/linux-x64/native/bin/initdb" ]; then
  mkdir -p "$PGEMBED"
  (cd "$PGEMBED" && npm i --no-audit --no-fund "$EMBED_PKG" >/dev/null)
fi
PGBIN="${PGEMBED}/node_modules/@embedded-postgres/linux-x64/native/bin"
if [ "${1:-}" = "--reset" ]; then rm -rf "$PGDATA"; fi
if [ ! -d "$PGDATA" ]; then
  "$PGBIN/initdb" -D "$PGDATA" -U postgres -A trust >/dev/null
fi
if ! "$PGBIN/pg_ctl" -D "$PGDATA" status >/dev/null 2>&1; then
  "$PGBIN/pg_ctl" -D "$PGDATA" -o "-p ${PGPORT} -k /tmp -c listen_addresses=127.0.0.1" -l "${PGDATA}.log" start >/dev/null
fi
psql "postgres://postgres@127.0.0.1:${PGPORT}/postgres?sslmode=disable" -tc "select 1 from pg_database where datname='aqar_dev'" | grep -q 1 \
  || psql "postgres://postgres@127.0.0.1:${PGPORT}/postgres?sslmode=disable" -c "create database aqar_dev" >/dev/null

# 2. Schema and migrations, including the channel-feed tables the seed writes.
log "schema and migrations"
cd "$ROOT"
DATABASE_URL="$DATABASE_URL" node scripts/apply-schema.mjs
DATABASE_URL="$DATABASE_URL" node scripts/apply-migrations.mjs

# 3. Auth emulator. It needs its own session or it dies with the shell that started it.
log "auth emulator on :9099"
if ! curl -sf -m 2 "http://127.0.0.1:9099/" >/dev/null; then
  setsid nohup npx --yes firebase-tools@13 emulators:start --only auth --project "$PROJECT" \
    > /tmp/rig-emulator.log 2>&1 < /dev/null &
  for _ in $(seq 1 40); do curl -sf -m 2 "http://127.0.0.1:9099/" >/dev/null && break; sleep 1; done
fi

# 4. One verified user. The emulator only honours emailVerified when the call carries Bearer owner.
log "user ${EMAIL}"
SIGNUP=$(curl -s -X POST "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"${EMAIL}\",\"password\":\"${PASSWORD}\",\"returnSecureToken\":true}")
UID_=$(printf '%s' "$SIGNUP" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).localId||"")}catch{console.log("")}})')
if [ -z "$UID_" ]; then
  # The user already exists: sign in to learn the uid.
  UID_=$(curl -s -X POST "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key" \
    -H 'Content-Type: application/json' -d "{\"email\":\"${EMAIL}\",\"password\":\"${PASSWORD}\",\"returnSecureToken\":true}" \
    | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).localId||"")}catch{console.log("")}})')
fi
[ -n "$UID_" ] || { echo "could not create or sign in the rig user"; exit 1; }
curl -s -X POST "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:update?key=fake-api-key" \
  -H 'Content-Type: application/json' -H 'Authorization: Bearer owner' \
  -d "{\"localId\":\"${UID_}\",\"emailVerified\":true}" >/dev/null

# 5. Seed the throwaway workspace.
log "seed"
DATABASE_URL="$DATABASE_URL" node scripts/seed-dev-workspace.mjs --workspace "$UID_" --email "$EMAIL" --force

# 6. The app, with the emulator wired in.
log "app on :${APP_PORT}"
# src/firebase/config.ts refuses to start without an app id: it throws "Firebase Auth is not
# configured" when the api key, the project id or the app id is missing, and the rig only ever set
# the first two, so the app served an empty page while the script reported "Rig is up". The value is
# a placeholder the emulator never reads.
cat > /tmp/rig.env <<ENV
export VITE_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
export FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
export FIREBASE_API_KEY=fake-api-key
export VITE_FIREBASE_API_KEY=fake-api-key
export VITE_FIREBASE_PROJECT_ID=${PROJECT}
export VITE_FIREBASE_AUTH_DOMAIN=${PROJECT}.firebaseapp.com
export VITE_FIREBASE_APP_ID=fake-app-id
export FIREBASE_PROJECT_ID=${PROJECT}
export DATABASE_URL="${DATABASE_URL}"
ENV
if ! curl -sf -m 2 "http://127.0.0.1:${APP_PORT}/" >/dev/null; then
  ( . /tmp/rig.env && cd "$ROOT" && setsid nohup npm run dev > /tmp/rig-app.log 2>&1 < /dev/null & )
  for _ in $(seq 1 60); do curl -sf -m 2 "http://127.0.0.1:${APP_PORT}/" >/dev/null && break; sleep 1; done
fi

cat <<DONE

Rig is up.
  app        http://127.0.0.1:${APP_PORT}
  sign in    ${EMAIL} / ${PASSWORD}  (the email form, not the Google button)
  database   ${DATABASE_URL}
  workspace  ${UID_}
  logs       /tmp/rig-app.log, /tmp/rig-emulator.log, ${PGDATA}.log
  env        . /tmp/rig.env   (for any process that has to talk to the same database)
DONE
