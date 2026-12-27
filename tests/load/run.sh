#!/usr/bin/env bash
# Run one journey, then compare it to the last run of the same shape.
#
#   tests/load/run.sh smoke                              # all three journeys, one user
#   tests/load/run.sh dashboard-read load                # ramp to VUS, hold, ramp down
#   tests/load/run.sh competitor-search stress
#   tests/load/run.sh proposal-quote soak
#   tests/load/run.sh dashboard-read spike
#
# Environment, all optional:
#   VUS=20 DURATION=10m THINK_SECONDS=20   the shape
#   BASE_URL / AUTH_URL / RIG_EMAIL / RIG_PASSWORD   the target, default the local rig
#   ALLOW_REMOTE=1                          permit a non-loopback target you own, never production
#
# The rig comes first: scripts/rig-up.sh starts Postgres, the schema, the auth emulator, one
# verified user and a seeded workspace, and prints the sign-in details this script uses.
set -euo pipefail

JOURNEY="${1:?usage: tests/load/run.sh <smoke|dashboard-read|competitor-search|proposal-quote> [smoke|load|stress|soak|spike]}"
TEST_TYPE="${2:-smoke}"

case "$JOURNEY" in
  smoke) SCRIPT="tests/load/smoke.js" ;;
  dashboard-read|competitor-search|proposal-quote) SCRIPT="tests/load/journeys/${JOURNEY}.js" ;;
  *) echo "Unknown journey \"$JOURNEY\". Use smoke, dashboard-read, competitor-search or proposal-quote." >&2; exit 2 ;;
esac

if ! command -v k6 >/dev/null 2>&1; then
  cat >&2 <<'MSG'
k6 is not installed. The harness is committed but the runner is not a dependency of this repo:
installing a load generator into the application's dependency tree is not something a skill may do.
Install k6 from Grafana's releases, or run the same script in their image:

  docker run --rm -i --network host -v "$PWD":/src -w /src grafana/k6 run tests/load/journeys/dashboard-read.js

Nothing else in this script needs k6 to be present.
MSG
  exit 127
fi

mkdir -p tests/load/results

echo "== ${JOURNEY} (${TEST_TYPE}) against ${BASE_URL:-http://127.0.0.1:3000}"
TEST_TYPE="$TEST_TYPE" k6 run "$SCRIPT"

# The comparison is the point of keeping the run. report.mjs exits non-zero on a regression, so a
# scripted run fails on "worse than last time" and not only on "slower than the budget".
if [ "$JOURNEY" != "smoke" ]; then
  node tests/load/report.mjs --journey "$JOURNEY"
fi
