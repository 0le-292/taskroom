#!/usr/bin/env bash
# App und Widget im iPhone-Simulator gegen eine frische Wegwerf-Instanz (Mac-Runner).
#
# Aufruf: bash ios/pruefen.sh <Pfad zum gebauten Server> <Ordner für Screenshots>
#
# 1. Server mit Zufallszugängen und Beispieldaten starten (wie scripts/ci/browser.sh).
# 2. Eine zweite Fassung der Web-App bereitlegen, die sich nur durch einen sichtbaren Text unterscheidet.
# 3. Die Tests (UITests/) der Reihe nach laufen lassen. Zwischendurch wünschen sie sich etwas
#    vom Server, etwa dass er ausgeht: Sie legen eine Datei an, die Steuerung hier erledigt es.
# SideStore und Tailscale gibt es im Simulator nicht; das klärt nur das echte iPhone.
set -euo pipefail

binary="$(realpath "${1:?Pfad zum Server fehlt}")"
mkdir -p "${2:?Ordner für Screenshots fehlt}"
bilder="$(realpath "$2")"
wurzel="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
arbeit="$(mktemp -d)"
touch "$arbeit/beginn"
steuerung=""
abbau() {
  local code=$?
  [ -z "$steuerung" ] || kill "$steuerung" 2>/dev/null || true
  server_aus
  if [ "$code" -ne 0 ]; then tail -n 20 "$arbeit/server.log" 2>/dev/null || true; fi
  rm -rf "$arbeit"
  exit "$code"
}

# Der Server läuft in einem eigenen Ordner, in dem nur ein Verweis auf die gerade gültige Fassung liegt.
port=18092
basis="http://localhost:$port"
daten="$arbeit/pb_data"
server_an() {
  (cd "$arbeit/server" && exec "$binary" serve --http="localhost:$port" --dir "$daten") >> "$arbeit/server.log" 2>&1 &
  echo $! > "$arbeit/server.pid"
  for _ in $(seq 1 60); do curl -fsS "$basis/api/health" > /dev/null 2>&1 && return; sleep 0.5; done
  echo "Der Server startet nicht." >&2
  return 1
}
server_aus() {
  local pid
  pid="$(cat "$arbeit/server.pid" 2>/dev/null)" || return 0
  kill "$pid" 2>/dev/null || true
  while kill -0 "$pid" 2>/dev/null; do sleep 0.1; done
  rm -f "$arbeit/server.pid"
}
fassung() { ln -sfn "$1" "$arbeit/server/pb_public"; }
trap abbau EXIT

su_email="su@ci.example.test"
su_passwort="$(openssl rand -hex 16)"
email="nutzer@ci.example.test"
passwort="$(openssl rand -hex 8)"
echo "::add-mask::$su_passwort"
echo "::add-mask::$passwort"

mkdir -p "$arbeit/server" "$arbeit/wuensche"
alt="$wurzel/server/pb_public"
neu="$arbeit/neue-fassung"
cp -R "$alt" "$neu"
for datei in "$neu"/assets/index-*.js; do
  name="$(basename "$datei")"
  mv "$datei" "$neu/assets/neu-$name"
  sed -i '' "s|/assets/$name|/assets/neu-$name|" "$neu/index.html"
done
sed -i '' 's|<body>|<body><p style="position:fixed;z-index:9;top:0;right:0;margin:0">Neue Testfassung</p>|' "$neu/index.html"
grep -q '/assets/neu-.*Neue Testfassung' <(tr -d '\n' < "$neu/index.html") || { echo "Die zweite Fassung fehlt." >&2; exit 1; }

# Und eine, deren Startseite ankommt, ihre Dateien aber nicht.
mkdir "$arbeit/ohne-dateien"
cp "$alt/index.html" "$arbeit/ohne-dateien/"

fassung "$alt"
"$binary" superuser upsert "$su_email" "$su_passwort" --dir "$daten" > /dev/null
server_an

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
  TEST_RUNNER_TASKROOM_E2E_TASK="$oberste" TEST_RUNNER_TASKROOM_E2E_WISHES="$arbeit/wuensche"
# Ohne angeschlossene Mac-Tastatur, damit die Bildschirmtastatur erscheint wie am iPhone.
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
ziel=(-project Taskroom.xcodeproj -scheme Taskroom -destination "id=$geraet" -derivedDataPath build
  TASKROOM_URL="$basis" CODE_SIGN_IDENTITY=- )
xcodebuild build-for-testing "${ziel[@]}" -quiet
# Erst bauen, dann starten: Beides zugleich überlastet den Mac-Runner, der Simulator bleibt dann hängen.
xcrun simctl boot "$geraet" || true
xcrun simctl bootstatus "$geraet" -b > /dev/null
sleep 30

erledige() {
  case "$1" in
    server-aus) server_aus ;;
    server-an) server_an ;;
    neue-fassung) fassung "$neu" ;;
    alte-fassung) fassung "$alt" ;;
    ohne-dateien) fassung "$arbeit/ohne-dateien" ;;
    # Von hier aus, weil der Weg aus dem Test (XCUIDevice) auf einem frischen Simulator nichts bewirkt.
    geraet-dunkel) xcrun simctl ui "$geraet" appearance dark ;;
    geraet-hell) xcrun simctl ui "$geraet" appearance light ;;
    # Der Server verwirft damit jede bisherige Anmeldung.
    abmelden) sqlite3 -cmd '.timeout 5000' "$daten/data.db" "UPDATE users SET tokenKey=lower(hex(randomblob(25)));" ;;
    last-an) for _ in $(seq 1 $(( $(sysctl -n hw.ncpu) * 3 ))); do (exec -a probelast yes > /dev/null) & done ;;
    last-aus) pkill -x yes || true ;;
    *) echo "Unbekannter Wunsch: $1" >&2; return 1 ;;
  esac
}
(
  trap - EXIT
  while sleep 0.2; do
    for wunsch in "$arbeit"/wuensche/*; do
      case "$wunsch" in *.fertig | *'*') continue ;; esac
      echo "Wunsch: $(basename "$wunsch")"
      if erledige "$(basename "$wunsch")"; then mv "$wunsch" "$wunsch.fertig"; else rm -f "$wunsch"; fi
    done
  done
) &
steuerung=$!

code=0
xcodebuild test-without-building "${ziel[@]}" -only-testing:TaskroomUITests/TaskroomTests/test2SignInAndWidget -only-testing:TaskroomUITests/TaskroomTests/test3EditWidget -only-testing:TaskroomUITests/TaskroomTests/test3Probe -resultBundlePath "$arbeit/lauf.xcresult" \
  > "$arbeit/lauf.log" 2>&1 || code=$?
grep -E "PROBE|error:|Test Case|Executed|Eingabe unvollständig" "$arbeit/lauf.log" || true
# Schritte über 20 Sekunden: Hängt die App, oder wartet nur das Testwerkzeug?
awk '/^ *t = / { zeit = $3 + 0; if (zeit - davor > 20) printf "Langsam (%d s): %s\n", zeit - davor, schritt; davor = zeit; schritt = $0 }' \
  "$arbeit/lauf.log" || true
if [ "$code" -ne 0 ]; then
  tail -n 80 "$arbeit/lauf.log"
  # Absturzberichte: Welches Programm ist abgestürzt und weshalb?
  find "$HOME/Library/Logs/DiagnosticReports" -name '*.ips' -newer "$arbeit/beginn" 2>/dev/null | while read -r bericht; do
    echo "--- Absturz: $(basename "$bericht")"
    tail -n +2 "$bericht" | jq -c '{procName, exception, termination}' || true
  done
fi
xcrun xcresulttool export attachments --path "$arbeit/lauf.xcresult" --output-path "$arbeit/lauf" > /dev/null
jq -r '.[].attachments[] | [.exportedFileName, .suggestedHumanReadableName] | @tsv' "$arbeit/lauf/manifest.json" \
  | while IFS=$'\t' read -r datei name; do
      case "$datei" in *.png) cp "$arbeit/lauf/$datei" "$bilder/${name%%_*}.png" ;; esac
    done
exit "$code"
