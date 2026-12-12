#!/usr/bin/env bash
# Starttest für das gebaute Image: so, wie der Betreiber es auf dem Thin Client einsetzt.
#
# Aufruf: bash scripts/ci/image-starttest.sh <Image>
#
# Geprüft wird:
#  1. Der Container startet mit leerem Volume und meldet sich gesund (/api/health).
#  2. Er läuft als Benutzer 10001, nicht als root; Zeitzone Europe/Berlin.
#  3. Die Web-App kommt aus dem Image: Startseite, App-Pfad, Manifest mit richtigem Typ.
#  4. Beim ersten Start steht der Einrichtungslink für den Administrator im Protokoll.
#  5. Ablauf wie in docs/betrieb.md: Administrator anlegen, Nutzer anlegen, Beispieldaten
#     (sample add), Anmeldung des Nutzers sieht genau diese Tasks.
#  6. Nach einem Neustart sind die Daten noch da (Volume); sample remove räumt sie wieder ab.
#
# Zugangsdaten sind Laufzeit-Zufallswerte. Container und Volume werden am Ende entfernt.
set -euo pipefail

image="${1:?Image fehlt}"
name="taskroom-starttest-$$"
volume="$name-data"
port=18090
basis="http://127.0.0.1:$port"

abbau() {
  local code=$?
  if [ "$code" -ne 0 ]; then
    echo "--- Protokoll des Containers ---"
    docker logs "$name" 2>&1 | tail -n 60 || true
  fi
  docker rm -f "$name" > /dev/null 2>&1 || true
  docker volume rm "$volume" > /dev/null 2>&1 || true
  exit "$code"
}
trap abbau EXIT

fehler() { echo "FEHLER: $*" >&2; exit 1; }
zufall() { openssl rand -hex "${1:-16}"; }
maske() { [ -z "${GITHUB_ACTIONS:-}" ] || echo "::add-mask::$1"; }

warte_gesund() {
  for _ in $(seq 1 60); do
    curl -fsS "$basis/api/health" > /dev/null 2>&1 && return 0
    [ "$(docker inspect -f '{{.State.Running}}' "$name")" = true ] || fehler "Container läuft nicht mehr"
    sleep 1
  done
  fehler "kein /api/health nach 60 Sekunden"
}

docker volume create "$volume" > /dev/null
docker run -d --name "$name" -p "127.0.0.1:$port:8090" -v "$volume:/app/pb_data" "$image" > /dev/null
warte_gesund
echo "ok  gestartet und gesund"

[ "$(docker exec "$name" id -u)" = "10001" ] || fehler "läuft nicht als Benutzer 10001"
[ "$(docker exec "$name" date +%Z)" = "CET" ] || [ "$(docker exec "$name" date +%Z)" = "CEST" ] \
  || fehler "Zeitzone ist nicht Europe/Berlin"
echo "ok  Benutzer 10001, Zeitzone Europe/Berlin"

curl -fsS "$basis/" | grep -q '<div id="root">' || fehler "Startseite ohne Web-App"
curl -fsS "$basis/trash" | grep -q '<div id="root">' || fehler "App-Pfad /trash liefert keine Web-App"
typ="$(curl -fsS -o /dev/null -w '%{content_type}' "$basis/manifest.webmanifest")"
[ "$typ" = "application/manifest+json" ] || fehler "Manifest-Typ ist $typ"
echo "ok  Web-App, App-Pfade und Manifest"

docker logs "$name" 2>&1 | grep -q '/_/#/pbinstall/' || fehler "kein Einrichtungslink im Protokoll"
echo "ok  Einrichtungslink für den Administrator im Protokoll"

su_email="admin-$(zufall 4)@starttest.example"
su_password="$(zufall)"
nutzer_email="nutzer-$(zufall 4)@starttest.example"
nutzer_password="$(zufall)"
for wert in "$su_password" "$nutzer_password"; do maske "$wert"; done

docker exec "$name" /app/taskroom superuser upsert "$su_email" "$su_password" > /dev/null
su_token="$(curl -fsS -X POST "$basis/api/collections/_superusers/auth-with-password" \
  -H 'content-type: application/json' \
  -d "$(jq -n --arg i "$su_email" --arg p "$su_password" '{identity:$i,password:$p}')" | jq -r .token)"
maske "$su_token"
curl -fsS -X POST "$basis/api/collections/users/records" \
  -H 'content-type: application/json' -H "Authorization: $su_token" \
  -d "$(jq -n --arg e "$nutzer_email" --arg p "$nutzer_password" \
    '{email:$e,password:$p,passwordConfirm:$p,verified:true}')" > /dev/null
echo "ok  Administrator und Nutzer angelegt"

docker exec "$name" /app/taskroom sample add "$nutzer_email"

# Anmelden wie die App; der Token gilt über den Neustart hinweg (gleiche Datenbank).
nutzer_token="$(curl -fsS -X POST "$basis/api/collections/users/auth-with-password" \
  -H 'content-type: application/json' \
  -d "$(jq -n --arg i "$nutzer_email" --arg p "$nutzer_password" '{identity:$i,password:$p}')" | jq -r .token)"
maske "$nutzer_token"
anzahl_tasks() {
  curl -fsS "$basis/api/collections/tasks/records?perPage=200" -H "Authorization: $nutzer_token" \
    | jq -r .totalItems
}

vorher="$(anzahl_tasks)"
[ "$vorher" -gt 0 ] || fehler "nach sample add keine Tasks sichtbar"
echo "ok  $vorher Beispiel-Tasks für den Nutzer sichtbar"

docker restart "$name" > /dev/null
warte_gesund
[ "$(anzahl_tasks)" = "$vorher" ] || fehler "nach Neustart andere Anzahl Tasks"
echo "ok  nach Neustart alle Daten noch da"

docker exec "$name" /app/taskroom sample remove "$nutzer_email"
[ "$(anzahl_tasks)" = "0" ] || fehler "nach sample remove noch Tasks da"
echo "ok  sample remove hat die Beispiele entfernt"

echo "Starttest bestanden."
