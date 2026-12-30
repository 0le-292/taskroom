#!/usr/bin/env bash
# Abläufe im Browser gegen eine frische Wegwerf-Instanz (Vorlage: Life OS scripts/ci/integration.sh).
#
# Aufruf: bash scripts/ci/browser.sh <Pfad zum gebauten Binary> [webkit|firefox|alle] [Teil/Anzahl]
#         (ohne zweite Angabe: webkit; ohne dritte: alle Abläufe, mit „2/3“ nur das zweite Drittel)
#
# 1. Datenverzeichnis neu, Superuser mit Zufallszugang.
# 2. Server auf 127.0.0.1 starten (Arbeitsverzeichnis server/, dort liegt pb_public).
# 3. Einen Nutzer anlegen (Zufallszugang), so wie es der Administrator im Betrieb tut.
# 4. Playwright, ein Lauf, kein Wiederholen. Screenshots nach $SCREENSHOT_DIR.
# 5. Abbau: Server beenden, Verzeichnis entfernen.
#
# Zugangsdaten sind Laufzeit-Zufallswerte, maskiert; nie Produktionszugänge.
# Braucht nur bash, curl und Node (kein jq, kein openssl), damit es auch in der Codex-Umgebung läuft.
set -euo pipefail

binary="$(realpath "${1:?Pfad zum Binary fehlt}")"
browser="${2:-webkit}"
case "$browser" in
  webkit | firefox) projekte=(--project="$browser-*") ;;
  alle) projekte=() ;;
  *) echo "Unbekannter Browser: $browser" >&2; exit 1 ;;
esac
teil="${3:-}"
[ -z "$teil" ] || projekte+=(--shard="$teil")
wurzel="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
arbeit="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/browser.XXXXXX")"
export SCREENSHOT_DIR="${SCREENSHOT_DIR:-${RUNNER_TEMP:-${TMPDIR:-/tmp}}/screenshots}"
mkdir -p "$SCREENSHOT_DIR"

serverpid=""
abbau() {
  local code=$?
  echo "--- PROBE ---"; grep PROBE "$arbeit/server.log" || echo "PROBE nichts"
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

zufall() { node -e "process.stdout.write(require('node:crypto').randomBytes(+process.argv[1]).toString('hex'))" "${1:-16}"; }
superuser_email="su-$(zufall 4)@ci.example.test"
superuser_password="$(zufall)"
TASKROOM_E2E_EMAIL="nutzer-$(zufall 4)@ci.example.test"
TASKROOM_E2E_PASSWORD="$(zufall)"
maske() { [ -z "${GITHUB_ACTIONS:-}" ] || echo "::add-mask::$1"; }
for wert in "$superuser_email" "$superuser_password" "$TASKROOM_E2E_EMAIL" "$TASKROOM_E2E_PASSWORD"; do
  maske "$wert"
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
# JSON baut und liest Node, die Werte kommen über die Umgebung (nie in die Befehlszeile).
json() { node -e "process.stdout.write(JSON.stringify($1))"; }
token="$(curl -fsS -X POST "$basis/api/collections/_superusers/auth-with-password" \
  -H 'content-type: application/json' \
  -d "$(I="$superuser_email" P="$superuser_password" json '{identity:process.env.I,password:process.env.P}')" \
  | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>process.stdout.write(JSON.parse(s).token))")"
maske "$token"
curl -fsS -X POST "$basis/api/collections/users/records" \
  -H 'content-type: application/json' -H "Authorization: $token" \
  -d "$(E="$TASKROOM_E2E_EMAIL" P="$TASKROOM_E2E_PASSWORD" \
    json '{email:process.env.E,password:process.env.P,passwordConfirm:process.env.P,verified:true}')" > /dev/null

export TASKROOM_E2E_BASE_URL="$basis"
cd "$wurzel"
corepack pnpm -C web exec playwright test --project=webkit-desktop --grep "Add task takes the next|Abnahme M8|Projects show live" --repeat-each=22 --reporter=list \
  --output="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/playwright-ausgabe"
