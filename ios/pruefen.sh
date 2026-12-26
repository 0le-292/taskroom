#!/usr/bin/env bash
# PROTOTYP M7.1: App und Widget im iPhone-Simulator gegen eine frische Wegwerf-Instanz (Mac-Runner).
#
# Aufruf: bash ios/pruefen.sh <Pfad zum gebauten Server> <Ordner für Screenshots>
#
# 1. Server mit Zufallszugängen und Beispieldaten starten (wie scripts/ci/browser.sh).
# 2. Alle Größen mit den Tasks aus dem Entwurf zeichnen (Bildvergleich). Anmelden, Widget hinzufügen, Tasks darin sehen, eine daraus öffnen.
# 3. Server beenden: Die App meldet es, das Widget behält den letzten Stand.
# SideStore und Tailscale gibt es im Simulator nicht; das klärt nur das echte iPhone.
set -euo pipefail

binary="$(realpath "${1:?Pfad zum Server fehlt}")"
mkdir -p "${2:?Ordner für Screenshots fehlt}"
bilder="$(realpath "$2")"
wurzel="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
arbeit="$(mktemp -d)"
touch "$arbeit/beginn"
serverpid=""
abbau() {
  local code=$?
  [ -z "$serverpid" ] || kill "$serverpid" 2>/dev/null || true
  if [ "$code" -ne 0 ]; then tail -n 20 "$arbeit/server.log" 2>/dev/null || true; fi
  rm -rf "$arbeit"
  exit "$code"
}
trap abbau EXIT

su_email="su@ci.example.test"
su_passwort="$(openssl rand -hex 16)"
email="nutzer@ci.example.test"
passwort="$(openssl rand -hex 8)"
echo "::add-mask::$su_passwort"
echo "::add-mask::$passwort"

port=18092
basis="http://localhost:$port"
daten="$arbeit/pb_data"
"$binary" superuser upsert "$su_email" "$su_passwort" --dir "$daten" > /dev/null
(cd "$wurzel/server" && exec "$binary" serve --http="localhost:$port" --dir "$daten") > "$arbeit/server.log" 2>&1 &
serverpid=$!
for _ in $(seq 1 60); do curl -fsS "$basis/api/health" > /dev/null 2>&1 && break; sleep 0.5; done

token="$(jq -n --arg i "$su_email" --arg p "$su_passwort" '{identity:$i,password:$p}' \
  | curl -fsS "$basis/api/collections/_superusers/auth-with-password" -H 'content-type: application/json' -d @- | jq -r .token)"
echo "::add-mask::$token"
jq -n --arg e "$email" --arg p "$passwort" '{email:$e,password:$p,passwordConfirm:$p,verified:true}' \
  | curl -fsS "$basis/api/collections/users/records" -H 'content-type: application/json' -H "Authorization: $token" -d @- > /dev/null
"$binary" sample add "$email" --dir "$daten" > /dev/null

# Fällig und markiert wie im Entwurf. „Überfällig“ nimmt der Server nicht an, deshalb direkt in die Datenbank.
heute="$(TZ=Europe/Berlin date +%F)"
vorgestern="$(TZ=Europe/Berlin date -v-2d +%F)"
oberste="Fahrrad zur Inspektion bringen"
sqlite3 "$daten/data.db" "
  UPDATE tasks SET due_date='$vorgestern' WHERE title='$oberste';
  UPDATE tasks SET due_date='$heute'   WHERE title='Router-Firmware aktualisieren';
  UPDATE tasks SET today_mark='$heute' WHERE title IN ('Zahnarzttermin vereinbaren','Netzwerkplan zeichnen','Wocheneinkauf erledigen');"

cd "$wurzel/ios"
xcodegen generate --quiet
# Ein gewöhnliches Pro-Modell mit dem neuesten iOS; das Klapp-iPhone hat einen anderen Home-Bildschirm.
geraet="$(xcrun simctl list devices available -j \
  | jq -r '[.devices | to_entries[] | select(.key | contains("iOS")) | .key as $ios | .value[]
      | select(.name | test("^iPhone [0-9]+ Pro$")) | {udid, ios: $ios}] | sort_by(.ios) | last | .udid')"
xcrun simctl list devices available | grep "$geraet"
export TEST_RUNNER_TASKROOM_E2E_EMAIL="$email" TEST_RUNNER_TASKROOM_E2E_PASSWORD="$passwort" \
  TEST_RUNNER_TASKROOM_E2E_TASK="$oberste"
# Ohne angeschlossene Mac-Tastatur, damit die Bildschirmtastatur erscheint wie am iPhone.
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
ziel=(-project Taskroom.xcodeproj -scheme Taskroom -destination "id=$geraet" -derivedDataPath build
  TASKROOM_URL="$basis" CODE_SIGN_IDENTITY=- )
xcodebuild build-for-testing "${ziel[@]}" -quiet
# Erst bauen, dann starten: Beides zugleich überlastet den Mac-Runner, der Simulator bleibt dann hängen.
xcrun simctl boot "$geraet" || true
xcrun simctl bootstatus "$geraet" -b > /dev/null
sleep 30

lauf() {
  local code=0
  xcodebuild test-without-building "${ziel[@]}" -only-testing:"TaskroomUITests/PrototypeTests/$1" \
    -resultBundlePath "$arbeit/$1.xcresult" > "$arbeit/$1.log" 2>&1 || code=$?
  grep -E "error:|Test Case|Executed|Eingabe unvollständig" "$arbeit/$1.log" || true
  if [ "$code" -ne 0 ]; then
    tail -n 80 "$arbeit/$1.log"
    # Absturzberichte: Welches Programm ist abgestürzt und weshalb?
    find "$HOME/Library/Logs/DiagnosticReports" -name '*.ips' -newer "$arbeit/beginn" 2>/dev/null | while read -r bericht; do
      echo "--- Absturz: $(basename "$bericht")"
      tail -n +2 "$bericht" | jq -c '{procName, exception, termination}' || true
    done
  fi
  xcrun xcresulttool export attachments --path "$arbeit/$1.xcresult" --output-path "$arbeit/$1" > /dev/null
  jq -r '.[].attachments[] | [.exportedFileName, .suggestedHumanReadableName] | @tsv' "$arbeit/$1/manifest.json" \
    | while IFS=$'\t' read -r datei name; do
        case "$datei" in *.png) cp "$arbeit/$1/$datei" "$bilder/${name%%_*}.png" ;; esac
      done
  return "$code"
}

lauf test0Design
lauf test1WidgetShowsTasksAndOpensOne
lauf test1bInboxThroughEditWidget
kill "$serverpid"; wait "$serverpid" 2>/dev/null || true; serverpid=""
lauf test2WithoutServer
