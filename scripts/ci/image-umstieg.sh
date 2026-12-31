#!/usr/bin/env bash
# Umstieg auf dem Thin Client nachgestellt: dasselbe Volume, erst das bisherige Image, dann das neue.
#
# Aufruf: bash scripts/ci/image-umstieg.sh <bisheriges Image> <neues Image>
#
# Geprüft wird:
#  1. Hin: Nach dem Start des neuen Images sind alle Tasks, Projects, Checklist items, Progress
#     updates, Blocked by und Boards samt Columns und Cards aus dem bisherigen unverändert, die
#     Anmeldung gilt weiter.
#  2. Zurück: Das bisherige Image startet auf der umgestellten Datenbank wieder, zeigt dieselben
#     Daten und kann sie ändern.
#     Eine wiederkehrende Task lässt sich dort erledigen, eine nächste entsteht dabei nicht.
#  3. Wieder hin: Note, Checklist, Blocked by, ein Board samt Card, Farbe, Symbol und
#     abgeschalteter Balken eines Project, ein TEP samt Verlauf und Repeat an einer Task aus dem
#     neuen Stand haben den Ausflug überstanden. Ein im bisherigen Stand angelegtes Project hat die
#     Vorgaben, und das Erledigen erzeugt wieder genau eine nächste Task.
set -euo pipefail

alt="${1:?bisheriges Image fehlt}"
neu="${2:?neues Image fehlt}"
name="taskroom-umstieg-$$"
# shellcheck source=scripts/ci/image-hilfen.sh
source "$(dirname "$0")/image-hilfen.sh"
trap abbau EXIT

wechsle_zu() {
  docker stop "$name" > /dev/null
  docker rm "$name" > /dev/null
  starte "$1"
}

# aufruf <Methode> <Pfad unter /api/collections> [JSON]
aufruf() {
  curl -fsS -X "$1" "$basis/api/collections/$2" -H "Authorization: $nutzer_token" \
    -H 'content-type: application/json' ${3:+-d "$3"}
}

# befehl <Pfad unter /api/taskroom> <JSON>
befehl() {
  curl -fsS -X POST "$basis/api/taskroom/$1" -H "Authorization: $nutzer_token" \
    -H 'content-type: application/json' -d "$2"
}

sammlungen=(tasks projects checklist_items progress_updates blockers boards columns cards)

# Alle Daten des Nutzers, nur mit den Feldern, die schon das bisherige Image kannte.
stand() {
  local sammlung
  for sammlung in "${sammlungen[@]}"; do
    aufruf GET "$sammlung/records?perPage=500&sort=id" \
      | jq -S --argjson felder "${felder:-null}" --arg s "$sammlung" \
        '.items[] | if $felder then with_entries(select(.key as $k | $felder[$s] | index($k))) else . end'
  done
}

anzahl_tasks() { aufruf GET 'tasks/records?perPage=1' | jq -er .totalItems; }

vergleiche() {
  diff <(printf '%s\n' "$1") <(stand) || fehler "$2"
}

docker volume create "$volume" > /dev/null
starte "$alt"
konten_anlegen
docker exec "$name" /app/taskroom sample add "$nutzer_email"
nutzer_token="$(anmelden users "$nutzer_email" "$nutzer_password")"
maske "$nutzer_token"

vorher="$(stand)"
[ -n "$vorher" ] || fehler "im bisherigen Image keine Daten"
felder="$(for sammlung in "${sammlungen[@]}"; do
  aufruf GET "$sammlung/records?perPage=1" \
    | jq -e --arg s "$sammlung" '{($s): (.items[0] // error("keine Beispiele in " + $s) | keys)}'
done | jq -s add)"

wechsle_zu "$neu"
vergleiche "$vorher" "nach dem Umstieg sind Daten verändert"
echo "ok  hin: alle Daten unverändert, Anmeldung gilt weiter"

task="$(aufruf GET 'tasks/records?perPage=1&filter=status%3D%22open%22' | jq -er '.items[0].id')" \
  || fehler "keine offene Task gefunden"
owner="$(aufruf GET "tasks/records/$task" | jq -er .owner)"
aufruf PATCH "tasks/records/$task" '{"note":"Notiz aus dem neuen Stand"}' > /dev/null
aufruf POST checklist_items/records \
  "$(jq -n --arg o "$owner" --arg t "$task" '{owner:$o,task:$t,title:"Punkt",done:true}')" > /dev/null
# Zwei offene Tasks aus demselben Project: [blockierte Task, Blocker]. Keine, die schon in einem Blocked by der
# Beispieldaten steckt, sonst entstünde vielleicht ein Kreis, den der Server ablehnt.
verknuepft="$(aufruf GET 'blockers/records?perPage=500' | jq -c '[.items[] | .task, .blocker]')"
paar="$(aufruf GET 'tasks/records?perPage=500&sort=id' \
  | jq -ec --argjson v "$verknuepft" '[.items[] | select(.status == "open" and .deleted_at == "" and .project != "")
      | select(.id | IN($v[]) | not)]
      | group_by(.project) | map(select(length > 1))[0] | [.[0].id, .[1].id]')" \
  || fehler "keine zwei offenen Tasks in einem Project"
aufruf POST blockers/records \
  "$(jq -n --arg o "$owner" --argjson p "$paar" '{owner:$o,task:$p[0],blocker:$p[1]}')" > /dev/null
# Ein weiteres Board im selben Project, darauf eine Card in „Doing“.
project="$(aufruf GET "tasks/records/$(jq -r '.[0]' <<< "$paar")" | jq -er .project)"
doing="$(befehl boards "$(jq -n --arg p "$project" \
  '{id:"umstiegboard001",project:$p,name:"Umbau",columns:["To do","Doing","Done"]}')" \
  | jq -er '.columns[] | select(.sets == "in_progress") | .id')" || fehler "Board nicht angelegt"
befehl cards "$(jq -n --argjson p "$paar" --arg c "$doing" \
  '{id:"umstiegkarte001",task:$p[0],column:$c,before:""}')" > /dev/null
# Seit M8: Farbe, Symbol und Balken am selben Project. Die Farbe gab es im bisherigen Image nicht.
aufruf PATCH "projects/records/$project" '{"color":"orange","symbol":"lucide:hammer","hide_progress":true}' \
  | jq -e '[.color, .symbol, .hide_progress] == ["orange", "lucide:hammer", true]' > /dev/null \
  || fehler "Farbe, Symbol oder Balken nicht gespeichert"
# Seit M9: ein TEP, heute abgehakt, und zwei wiederkehrende Tasks. Welcher Tag heute ist, sagt der Server.
heute="$(aufruf POST teps/records "$(jq -n --arg o "$owner" \
  '{id:"umstiegtep00001",owner:$o,title:"Dehnen",days:["mon","tue","wed","thu","fri","sat","sun"]}')" \
  | jq -er '.rhythms[0].from')" || fehler "TEP nicht angelegt"
befehl teps/umstiegtep00001/check "$(jq -n --arg d "$heute" '{day:$d,done:true}')" > /dev/null
tep="$(aufruf GET teps/records/umstiegtep00001 | jq -S .)"
jq -e --arg d "$heute" '.done == [$d]' <<< "$tep" > /dev/null || fehler "TEP nicht abgehakt"
for id in umstiegmiete001 umstiegmiete002; do
  aufruf POST tasks/records "$(jq -n --arg o "$owner" --arg i "$id" \
    '{id:$i,owner:$o,title:"Miete überweisen",status:"open",availability:"available",
      due_date:"today",repeat:"monthly",show_in_inbox:3}')" > /dev/null || fehler "Repeat nicht gespeichert"
done
repeat="$(aufruf GET tasks/records/umstiegmiete001 | jq -S '[.due_date, .repeat, .repeat_day, .show_in_inbox]')"
vorher="$(stand)"

wechsle_zu "$alt"
vergleiche "$vorher" "nach dem Rückweg sind Daten verändert"
aufruf PATCH "tasks/records/$task" '{"title":"Im bisherigen Stand umbenannt"}' > /dev/null
aufruf PATCH "projects/records/$project" '{"name":"Im bisherigen Stand umbenannt"}' > /dev/null \
  || fehler "Project mit neuer Farbe lässt sich im bisherigen Stand nicht umbenennen"
aufruf POST projects/records \
  "$(jq -n --arg o "$owner" '{id:"umstiegprojekt1",owner:$o,name:"Im bisherigen Stand angelegt",area:"work"}')" > /dev/null \
  || fehler "im bisherigen Stand lässt sich kein Project anlegen"
aufruf PATCH tasks/records/umstiegmiete001 '{"title":"Miete, im bisherigen Stand umbenannt"}' > /dev/null
anzahl="$(anzahl_tasks)"
aufruf PATCH tasks/records/umstiegmiete002 '{"status":"done"}' > /dev/null \
  || fehler "wiederkehrende Task lässt sich im bisherigen Stand nicht erledigen"
[ "$(anzahl_tasks)" = "$anzahl" ] || fehler "im bisherigen Stand ist eine nächste Task entstanden"
echo "ok  zurück: das bisherige Image startet, zeigt alles und kann ändern"

wechsle_zu "$neu"
aufruf GET "tasks/records/$task" \
  | jq -e '.title == "Im bisherigen Stand umbenannt" and .note == "Notiz aus dem neuen Stand"' > /dev/null \
  || fehler "Title oder Note nach dem zweiten Umstieg falsch"
# Die Beispieldaten bringen eigene Checklist items mit, deshalb nur den hier angelegten Punkt ansehen.
aufruf GET 'checklist_items/records?perPage=500' \
  | jq -e --arg t "$task" '[.items[] | select(.title == "Punkt") | [.task, .done]] == [[$t, true]]' > /dev/null \
  || fehler "Checklist nach dem zweiten Umstieg falsch"
aufruf GET 'blockers/records?perPage=500' \
  | jq -e --argjson p "$paar" '[.items[] | [.task, .blocker]] | index([$p]) != null' > /dev/null \
  || fehler "Blocked by nach dem zweiten Umstieg falsch"
aufruf GET cards/records/umstiegkarte001 \
  | jq -e --argjson p "$paar" --arg c "$doing" \
    '[.board, .task, .column] == ["umstiegboard001", $p[0], $c]' > /dev/null \
  || fehler "Board oder Card nach dem zweiten Umstieg falsch"
aufruf GET "projects/records/$project" \
  | jq -e '[.name, .color, .symbol, .hide_progress]
      == ["Im bisherigen Stand umbenannt", "orange", "lucide:hammer", true]' > /dev/null \
  || fehler "Name, Farbe, Symbol oder Balken des Project nach dem zweiten Umstieg falsch"
aufruf GET projects/records/umstiegprojekt1 \
  | jq -e '[.symbol, .hide_progress] == ["", false]' > /dev/null \
  || fehler "ein im bisherigen Stand angelegtes Project hat nicht die Vorgaben"
diff <(printf '%s\n' "$tep") <(aufruf GET teps/records/umstiegtep00001 | jq -S .) \
  || fehler "TEP nach dem zweiten Umstieg verändert"
diff <(printf '%s\n' "$repeat") \
  <(aufruf GET tasks/records/umstiegmiete001 | jq -S '[.due_date, .repeat, .repeat_day, .show_in_inbox]') \
  || fehler "Repeat nach dem zweiten Umstieg verändert"
[ "$(anzahl_tasks)" = "$anzahl" ] || fehler "der zweite Umstieg hat eine Task angelegt"
naechste="$(aufruf PATCH tasks/records/umstiegmiete001 '{"status":"done"}' | jq -er '.next_task | select(. != "")')" \
  || fehler "nach dem zweiten Umstieg entsteht keine nächste Task"
aufruf GET "tasks/records/$naechste" \
  | jq -e '[.title, .status, .repeat] == ["Miete, im bisherigen Stand umbenannt", "open", "monthly"]' > /dev/null \
  || fehler "nächste Task nach dem zweiten Umstieg falsch"
[ "$(anzahl_tasks)" = "$((anzahl + 1))" ] || fehler "nicht genau eine nächste Task entstanden"
echo "ok  wieder hin: Note, Checklist, Blocked by, das Board, das Aussehen des Project, TEP und Repeat sind noch da"

echo "Umstieg bestanden."
