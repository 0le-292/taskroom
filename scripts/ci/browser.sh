#!/usr/bin/env bash
# Abläufe im Browser gegen eine frische Wegwerf-Instanz (Vorlage: Life OS scripts/ci/integration.sh).
#
# Aufruf: bash scripts/ci/browser.sh <Pfad zum gebauten Binary>
#
# 1. Datenverzeichnis neu, Superuser mit Zufallszugang.
# 2. Server auf 127.0.0.1 starten (Arbeitsverzeichnis server/, dort liegt pb_public).
# 3. Einen Nutzer anlegen (Zufallszugang), so wie es der Administrator im Betrieb tut.
# 4. Playwright, ein Lauf, kein Wiederholen. Screenshots nach $SCREENSHOT_DIR.
# 5. Abbau: Server beenden, Verzeichnis entfernen.
#
# Zugangsdaten sind Laufzeit-Zufallswerte, maskiert; nie Produktionszugänge.
set -euo pipefail

binary="$(realpath "${1:?Pfad zum Binary fehlt}")"
wurzel="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
arbeit="$(mktemp -d "${RUNNER_TEMP:-/tmp}/browser.XXXXXX")"
export SCREENSHOT_DIR="${SCREENSHOT_DIR:-${RUNNER_TEMP:-/tmp}/screenshots}"
mkdir -p "$SCREENSHOT_DIR"

serverpid=""
abbau() {
  local code=$?
  if [ -n "$serverpid" ] && kill -0 "$serverpid" 2>/dev/null; then
    kill "$serverpid" 2>/dev/null || true
    wait "$serverpid" 2>/dev/null || true
  fi
  if [ "$code" -ne 0 ] && [ -f "$arbeit/server.log" ]; then
    echo "--- Letzte Zeilen der Serverausgabe ---"
    tail -n 40 "$arbeit/server.log" || true
  fi
  rm -rf "$arbeit"
  exit "$code"
}
trap abbau EXIT

zufall() { openssl rand -hex 16; }
superuser_email="su-$(openssl rand -hex 4)@ci.example.test"
superuser_password="$(zufall)"
TASKROOM_E2E_EMAIL="nutzer-$(openssl rand -hex 4)@ci.example.test"
TASKROOM_E2E_PASSWORD="$(zufall)"
for wert in "$superuser_email" "$superuser_password" "$TASKROOM_E2E_EMAIL" "$TASKROOM_E2E_PASSWORD"; do
  echo "::add-mask::$wert"
done
export TASKROOM_E2E_EMAIL TASKROOM_E2E_PASSWORD

daten="$arbeit/pb_data"
port=18091

"$binary" superuser upsert "$superuser_email" "$superuser_password" --dir "$daten" > "$arbeit/upsert.log" 2>&1 \
  || { cat "$arbeit/upsert.log"; exit 1; }

test -f "$wurzel/server/pb_public/index.html" || { echo "server/pb_public/index.html fehlt." >&2; exit 1; }
cd "$wurzel/server"
"$binary" serve --http="127.0.0.1:$port" --dir "$daten" > "$arbeit/server.log" 2>&1 &
serverpid=$!

basis="http://127.0.0.1:$port"
for _ in $(seq 1 120); do
  curl -fsS "$basis/api/health" > /dev/null 2>&1 && break
  kill -0 "$serverpid" 2>/dev/null || { echo "Server vorzeitig beendet." >&2; exit 1; }
  sleep 0.5
done
curl -fsS "$basis/api/health" > /dev/null

# Nutzer anlegen wie der Administrator: mit Superuser-Token über die Schnittstelle.
token="$(curl -fsS -X POST "$basis/api/collections/_superusers/auth-with-password" \
  -H 'content-type: application/json' \
  -d "$(jq -n --arg i "$superuser_email" --arg p "$superuser_password" '{identity:$i,password:$p}')" | jq -r .token)"
echo "::add-mask::$token"
curl -fsS -X POST "$basis/api/collections/users/records" \
  -H 'content-type: application/json' -H "Authorization: $token" \
  -d "$(jq -n --arg e "$TASKROOM_E2E_EMAIL" --arg p "$TASKROOM_E2E_PASSWORD" \
    '{email:$e,password:$p,passwordConfirm:$p,verified:true}')" > /dev/null

export TASKROOM_E2E_BASE_URL="$basis"
cd "$wurzel"
corepack pnpm -C web exec playwright test --reporter=list --output="${RUNNER_TEMP:-/tmp}/playwright-ausgabe"
