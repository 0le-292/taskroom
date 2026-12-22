# shellcheck shell=bash
# Gemeinsame Teile der Image-Tests (image-starttest.sh, image-umstieg.sh). Wird nur eingebunden.
# Vorher gesetzt sein muss `name`, der Name des Containers. Container und Volume werden am Ende entfernt.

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

# Startet ein Image auf dem Volume des Tests und wartet, bis es antwortet.
starte() {
  docker run -d --name "$name" -p "127.0.0.1:$port:8090" -v "$volume:/app/pb_data" "$1" > /dev/null
  warte_gesund
}

# anmelden <Collection> <E-Mail> <Passwort>: gibt den Token aus.
anmelden() {
  curl -fsS -X POST "$basis/api/collections/$1/auth-with-password" \
    -H 'content-type: application/json' \
    -d "$(jq -n --arg i "$2" --arg p "$3" '{identity:$i,password:$p}')" | jq -er .token
}

# Legt Administrator und Nutzer an wie in docs/betrieb.md 3.1 und 3.2; setzt nutzer_email und
# nutzer_password.
konten_anlegen() {
  local su_email su_password su_token
  su_email="admin-$(zufall 4)@starttest.example"
  su_password="$(zufall)"
  nutzer_email="nutzer-$(zufall 4)@starttest.example"
  nutzer_password="$(zufall)"
  maske "$su_password"
  maske "$nutzer_password"
  docker exec "$name" /app/taskroom superuser upsert "$su_email" "$su_password" > /dev/null
  su_token="$(anmelden _superusers "$su_email" "$su_password")"
  maske "$su_token"
  curl -fsS -X POST "$basis/api/collections/users/records" \
    -H 'content-type: application/json' -H "Authorization: $su_token" \
    -d "$(jq -n --arg e "$nutzer_email" --arg p "$nutzer_password" \
      '{email:$e,password:$p,passwordConfirm:$p,verified:true}')" > /dev/null
}
