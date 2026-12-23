#!/bin/bash
# taskroom-sicherung — Sicherung von pb_data des Taskroom-Stacks auf die Sicherungspartition.
#
# Zweck: Hält die App kurz an, kopiert ihr Volume pb_data in einen neuen Stand, schreibt
# SHA-256-Manifest und Inventar, startet die App wieder und rotiert auf Wunsch die Stände
# (14 neueste, dazu je ISO-Kalenderwoche der neueste für die 8 neuesten Wochen). Jeder Lauf
# schreibt eine Statusdatei; den Hinweis beim SSH-Login liefert taskroom-sicherung-hinweis.sh.
# Verbindlich sind Spec M3 Story 20–22 und docs/betrieb.md Abschnitt 7. Übernommen aus dem auf
# demselben Thin Client erprobten lifeos-sicherung (Life OS, deploy/backup/), mit eigenem Namen,
# eigener Sperre und eigener Statusdatei; die beiden Skripte teilen nichts.
#
# Aufruf:
#   taskroom-sicherung sichern [--wurzel <Pfad>] [--rotieren]
#   taskroom-sicherung pruefen <Stand> <Verzeichnis>
#
#   sichern  Vorgabe: Wurzel /srv/sicherung; der Stand entsteht unter
#            <Wurzel>/taskroom/staende/<JJJJ-MM-TTThhmmssZ>. Die Wurzel muss ein
#            Einhängepunkt sein. Ohne --rotieren wird nichts gelöscht.
#   pruefen  Rechnet Manifest und Inventar von <Verzeichnis> mit derselben Funktion wie
#            sichern und vergleicht sie mit denen des Stands. Rein lesend.
#
# Installiert als /usr/local/sbin/taskroom-sicherung (root:root, 0755); der nächtliche Lauf kommt
# aus /etc/cron.d/taskroom-sicherung.
#
# Exit-Codes: 0 gelungen (pruefen: gleich) · 1 Fehler (pruefen: verschieden) ·
#             2 Aufruffehler · 3 Sperre belegt, ein anderer Lauf ist aktiv.
#
# Werkzeuge: Bash, coreutils, findutils, util-linux (flock, mountpoint) und die Docker-CLI mit
# Go-Templates. Kein jq, kein Python, keine Netzaufrufe.

# Die Abbruchfunktionen ruft trap auf; shellcheck sieht das nicht (neu SC2329, älter SC2317).
# shellcheck disable=SC2329,SC2317
set -u -o pipefail
umask 077
export LC_ALL=C

# Die beiden Variablen gibt es nur für die Tests (taskroom-sicherung.test.sh); Cron setzt sie nicht.
# STATUSVERZ liest auch der Login-Hinweis.
readonly SPERRDATEI=${TASKROOM_SICHERUNG_SPERRDATEI:-/run/lock/taskroom-sicherung.lock}
readonly STATUSVERZ=${TASKROOM_SICHERUNG_STATUSVERZ:-/var/lib/taskroom-sicherung}
readonly VORGABE_WURZEL=/srv/sicherung
readonly PROJEKT=taskroom
readonly APP_DIENST=app
readonly APP_ZIEL=/app/pb_data
readonly STOP_FRIST=30
readonly START_FRIST=180
readonly BEHALTEN_TAEGLICH=14
readonly BEHALTEN_WOECHENTLICH=8
readonly STAND_MUSTER='^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{6}Z$'

# Zustand des Laufs von sichern
WURZEL=$VORGABE_WURZEL
ROTIEREN=0
STAENDE=
STATUSDATEI=
BEGINN=
BEGINN_LESBAR=
ALT_ERFOLG=
ALT_ERFOLG_LESBAR=
ALT_ERFOLG_STAND=
STAND_PFAD=
CONTAINER=
QUELLE=
APP_ANGEHALTEN=0
START_VERSUCHT=0
# Gesetzt, wenn die Sicherung die App angehalten hat und noch kein Start gelungen ist: Dockers StartedAt
# der angehaltenen App. Steht in der Statusdatei und überlebt so auch gescheiterte Läufe und einen
# Stromausfall. Nennt Docker inzwischen eine andere Zeit, hat jemand die App von Hand gestartet.
START_OFFEN=
# laeuft, aus oder unbekannt; für den Login-Hinweis.
APP_ZUSTAND=unbekannt
ANGEHALTEN_UM=
GESTARTET_UM=
KIND=
STATUS_AKTIV=0
ABGESCHLOSSEN=0
FEHLER=

info() { printf 'taskroom-sicherung: %s\n' "$*"; }
warnung() { printf 'taskroom-sicherung: FEHLER: %s\n' "$*" >&2; }

nutzung() {
	cat <<'EOF'
Aufruf:
  taskroom-sicherung sichern [--wurzel <Pfad>] [--rotieren]
  taskroom-sicherung pruefen <Stand> <Verzeichnis>
EOF
}

aufruffehler() {
	printf 'taskroom-sicherung: %s\n' "$*" >&2
	nutzung >&2
	exit 2
}

# Hält den ersten Fehler des Laufs für die Statusdatei fest und meldet jeden.
fehler() {
	warnung "$1"
	[[ -n $FEHLER ]] || FEHLER=$1
}

einzeilig() {
	local s=${1//$'\n'/ }
	printf '%s' "${s//$'\r'/ }"
}

lesbar() { date -d "@$1" '+%Y-%m-%d %H:%M:%S %Z'; }

ist_zahl() { [[ $1 =~ ^[0-9]+$ ]]; }

# Führt einen Befehl als Kind aus und wartet darauf. Nur so unterbricht ein Signal das Warten
# sofort; die Sperre (fd 9) erbt das Kind nicht.
im_hintergrund() {
	local rc
	"$@" 9>&- &
	KIND=$!
	wait "$KIND"
	rc=$?
	KIND=
	return "$rc"
}

kind_beenden() {
	if [[ -n $KIND ]]; then
		kill -TERM "$KIND" 2>/dev/null
		wait "$KIND" 2>/dev/null
		KIND=
	fi
}

# --- Manifest und Inventar: eine Funktion für sichern und pruefen --------------------------

# Schreibt Manifest und Inventar des Inhalts von $1, ohne das Verzeichnis selbst.
# Manifest: "sha256  relativer Pfad" je Datei, nach Pfad sortiert.
# Inventar: "Art Rechte UID:GID Pfad" je Eintrag, bei Verweisen " -> Ziel", sortiert.
erfassen() {
	local dir=$1 manifest=$2 inventar=$3 fund
	if [[ ! -d $dir || -L $dir ]]; then
		warnung "kein Verzeichnis: $dir"
		return 1
	fi
	if ! fund=$(cd -- "$dir" && find . -mindepth 1 \( -name $'*\n*' -o -lname $'*\n*' \) -printf x -quit); then
		warnung "Verzeichnis nicht lesbar: $dir"
		return 1
	fi
	if [[ -n $fund ]]; then
		warnung "Pfad oder Verweisziel mit Zeilenumbruch unter $dir"
		return 1
	fi
	if ! fund=$(cd -- "$dir" && find . -mindepth 1 ! -type f ! -type d ! -type l -printf '%y %P' -quit); then
		warnung "Verzeichnis nicht lesbar: $dir"
		return 1
	fi
	if [[ -n $fund ]]; then
		warnung "nicht unterstützte Art (nur Datei, Verzeichnis, Verweis): $fund unter $dir"
		return 1
	fi
	if ! (cd -- "$dir" && find . -mindepth 1 \( -type l -printf 'l %m %U:%G %P -> %l\n' \) -o -printf '%y %m %U:%G %P\n' | sort) >"$inventar"; then
		warnung "Inventar nicht erstellt: $dir"
		return 1
	fi
	if ! (cd -- "$dir" && find . -mindepth 1 -type f -printf '%P\0' | sort -z | xargs -0 -r sha256sum --) >"$manifest"; then
		warnung "Manifest nicht erstellt: $dir"
		return 1
	fi
}

# Vergleicht zwei Listen; bei Abweichung werden die Unterschiede ausgegeben.
vergleichen() {
	local erwartet=$1 tatsaechlich=$2 was=$3 a b z
	a=$(sha256sum <"$erwartet") || return 1
	b=$(sha256sum <"$tatsaechlich") || return 1
	[[ $a == "$b" ]] && return 0
	printf '%s weicht ab (< %s, > %s):\n' "$was" "$4" "$5"
	comm -3 <(sort -- "$erwartet") <(sort -- "$tatsaechlich") | while IFS= read -r z; do
		if [[ $z == $'\t'* ]]; then
			printf '> %s\n' "${z#$'\t'}"
		else
			printf '< %s\n' "$z"
		fi
	done
	return 1
}

# --- pruefen ---------------------------------------------------------------------------------

PRUEF_TMP=
pruefen() {
	local stand dir rc=0
	(($# == 2)) || aufruffehler "pruefen erwartet genau <Stand> <Verzeichnis>"
	stand=$1
	dir=$2
	[[ -f $stand/MANIFEST.sha256 && -f $stand/INVENTAR.txt ]] || aufruffehler "kein Stand (MANIFEST.sha256 und INVENTAR.txt fehlen): $stand"
	[[ -d $dir && ! -L $dir ]] || aufruffehler "kein Verzeichnis: $dir"
	PRUEF_TMP=$(mktemp -d) || exit 1
	trap 'rm -rf -- "$PRUEF_TMP"' EXIT
	erfassen "$dir" "$PRUEF_TMP/manifest" "$PRUEF_TMP/inventar" || exit 1
	vergleichen "$stand/MANIFEST.sha256" "$PRUEF_TMP/manifest" Manifest Stand Verzeichnis || rc=1
	vergleichen "$stand/INVENTAR.txt" "$PRUEF_TMP/inventar" Inventar Stand Verzeichnis || rc=1
	if ((rc == 0)); then
		info "gleich: $dir entspricht Manifest und Inventar von $stand"
	else
		info "verschieden: $dir entspricht nicht $stand"
	fi
	exit "$rc"
}

# --- Statusdatei -----------------------------------------------------------------------------

status_vorher_lesen() {
	local z
	[[ -f $STATUSDATEI ]] || return 0
	while IFS= read -r z || [[ -n $z ]]; do
		case $z in
		start_offen=*) START_OFFEN=${z#*=} ;;
		app=*) APP_ZUSTAND=${z#*=} ;;
		letzter_erfolg=*) ALT_ERFOLG=${z#*=} ;;
		letzter_erfolg_lesbar=*) ALT_ERFOLG_LESBAR=${z#*=} ;;
		letzter_erfolg_stand=*) ALT_ERFOLG_STAND=${z#*=} ;;
		esac
	done <"$STATUSDATEI"
	if ! ist_zahl "$ALT_ERFOLG"; then
		ALT_ERFOLG=
		ALT_ERFOLG_LESBAR=
		ALT_ERFOLG_STAND=
	fi
}

# Dockers Zustand der App (running, exited …), ohne Auskunft "?". Auch dann gibt docker inspect eine
# Leerzeile aus; sie darf nicht vor dem "?" stehen bleiben.
container_zustand() {
	local zustand
	zustand=$(docker inspect -f '{{.State.Status}}' "$CONTAINER") || zustand='?'
	printf '%s' "$zustand"
}

# Gleicht APP_ZUSTAND und START_OFFEN mit Docker ab. Läuft die App (auch unhealthy oder im Neustart
# durch Docker), ist kein Start mehr offen; wer sie danach anhält, tut es von Hand.
app_zustand_abgleichen() {
	local zustand='?'
	if [[ -n $CONTAINER ]]; then
		zustand=$(container_zustand)
	fi
	case $zustand in
	running | restarting)
		APP_ZUSTAND=laeuft
		START_OFFEN=
		;;
	exited | created) APP_ZUSTAND=aus ;;
	*)
		# Ohne Auskunft von Docker gilt: Was die Sicherung angehalten hat, ist noch aus.
		APP_ZUSTAND=unbekannt
		[[ -z $START_OFFEN ]] || APP_ZUSTAND=aus
		;;
	esac
}

# Schreibt die Statusdatei atomar: temporäre Datei im selben Verzeichnis, danach mv.
status_schreiben() {
	local ergebnis=$1 ende='' ende_lesbar='' meldung tmp
	case $ergebnis in
	laeuft) meldung="Sicherung läuft" ;;
	ok) meldung="Stand gesichert" ;;
	*) meldung=${FEHLER:-unbekannter Fehler} ;;
	esac
	if [[ $ergebnis != laeuft ]]; then
		app_zustand_abgleichen
		ende=$(date +%s)
		ende_lesbar=$(lesbar "$ende")
	fi
	if [[ $ergebnis == ok ]]; then
		ALT_ERFOLG=$ende
		ALT_ERFOLG_LESBAR=$ende_lesbar
		ALT_ERFOLG_STAND=$STAND_PFAD
	fi
	mkdir -p -- "$STATUSVERZ" && chmod 0755 -- "$STATUSVERZ" || return 1
	tmp=$(mktemp -- "$STATUSVERZ/.$PROJEKT.status.XXXXXX") || return 1
	if ! {
		printf 'projekt=%s\n' "$PROJEKT"
		printf 'ergebnis=%s\n' "$ergebnis"
		printf 'beginn=%s\n' "$BEGINN"
		printf 'beginn_lesbar=%s\n' "$BEGINN_LESBAR"
		printf 'ende=%s\n' "$ende"
		printf 'ende_lesbar=%s\n' "$ende_lesbar"
		printf 'stand=%s\n' "$(einzeilig "$STAND_PFAD")"
		printf 'meldung=%s\n' "$(einzeilig "$meldung")"
		printf 'app=%s\n' "$APP_ZUSTAND"
		printf 'start_offen=%s\n' "$START_OFFEN"
		printf 'letzter_erfolg=%s\n' "$ALT_ERFOLG"
		printf 'letzter_erfolg_lesbar=%s\n' "$ALT_ERFOLG_LESBAR"
		printf 'letzter_erfolg_stand=%s\n' "$(einzeilig "$ALT_ERFOLG_STAND")"
	} >"$tmp" || ! chmod 0644 -- "$tmp" || ! mv -f -- "$tmp" "$STATUSDATEI"; then
		rm -f -- "$tmp"
		return 1
	fi
}

# --- Abbruchwege -----------------------------------------------------------------------------

# Bricht docker stop ab, hält Docker die App trotzdem fertig an. Ein Start davor bliebe wirkungslos, weil
# sie noch läuft, und danach wäre sie aus. Läuft sie nach der Frist noch, kam das Anhalten nicht an.
anhalten_abwarten() {
	local i zustand
	for ((i = 0; i < STOP_FRIST + 5; i++)); do
		zustand=$(container_zustand)
		[[ $zustand == running || $zustand == '?' ]] || return 0
		sleep 1
	done
}

# Startet die App, wenn dieser Lauf sie angehalten und noch keinen Start versucht hat.
app_notfalls_starten() {
	((APP_ANGEHALTEN && !START_VERSUCHT)) || return 0
	START_VERSUCHT=1
	anhalten_abwarten
	if docker start "$CONTAINER" >/dev/null; then
		info "App nach Abbruch wieder gestartet: $CONTAINER"
	else
		warnung "App nach Abbruch nicht gestartet: $CONTAINER"
	fi
}

bei_signal() {
	trap '' TERM INT HUP
	fehler "Signal $1 empfangen; Lauf abgebrochen"
	kind_beenden
	case $1 in
	HUP) exit 129 ;;
	INT) exit 130 ;;
	*) exit 143 ;;
	esac
}

# Letzte Stelle jedes Wegs: die App läuft wieder, die Statusdatei meldet das Ergebnis.
beim_ende() {
	local rc=$?
	trap '' TERM INT HUP
	kind_beenden
	if ((STATUS_AKTIV && !ABGESCHLOSSEN)); then
		app_notfalls_starten
		[[ -n $FEHLER ]] || FEHLER="Lauf unerwartet beendet (Exit $rc)"
		status_schreiben fehler || warnung "Statusdatei nicht geschrieben: $STATUSDATEI"
		((rc != 0)) || rc=1
	fi
	exit "$rc"
}

# --- sichern: Schritte -----------------------------------------------------------------------

container_ermitteln() {
	local ausgabe z
	local -a ids=()
	if ! ausgabe=$(docker ps -a -q --no-trunc \
		--filter "label=com.docker.compose.project=$PROJEKT" \
		--filter "label=com.docker.compose.service=$APP_DIENST"); then
		fehler "docker ps fehlgeschlagen"
		return 1
	fi
	while IFS= read -r z; do
		[[ -n $z ]] && ids+=("$z")
	done <<<"$ausgabe"
	if ((${#ids[@]} != 1)); then
		fehler "genau ein Container mit Projekt $PROJEKT und Dienst $APP_DIENST erwartet, gefunden: ${#ids[@]}"
		return 1
	fi
	CONTAINER=${ids[0]}
}

quelle_ermitteln() {
	local ausgabe z
	local -a quellen=()
	if ! ausgabe=$(docker inspect -f "{{range .Mounts}}{{if eq .Destination \"$APP_ZIEL\"}}{{println .Source}}{{end}}{{end}}" "$CONTAINER"); then
		fehler "docker inspect (Einhängungen) fehlgeschlagen: $CONTAINER"
		return 1
	fi
	while IFS= read -r z; do
		[[ -n $z ]] && quellen+=("$z")
	done <<<"$ausgabe"
	if ((${#quellen[@]} != 1)); then
		fehler "genau eine Einhängung für $APP_ZIEL erwartet, gefunden: ${#quellen[@]}"
		return 1
	fi
	QUELLE=${quellen[0]}
	if [[ $QUELLE != /* || ! -d $QUELLE || -L $QUELLE ]]; then
		fehler "Einhängung für $APP_ZIEL ist kein vorhandenes Verzeichnis: $QUELLE"
		return 1
	fi
}

platz_pruefen() {
	local du_aus df_aus belegt frei
	if ! du_aus=$(du -s -B1 -- "$QUELLE"); then
		fehler "Größe der Quelle nicht bestimmbar: $QUELLE"
		return 1
	fi
	belegt=${du_aus%%[[:space:]]*}
	if ! df_aus=$(df -B1 --output=avail -- "$STAENDE"); then
		fehler "freier Platz nicht bestimmbar: $STAENDE"
		return 1
	fi
	frei=${df_aus##*$'\n'}
	frei=${frei//[[:space:]]/}
	if ! ist_zahl "$belegt" || ! ist_zahl "$frei"; then
		fehler "Platzprüfung nicht auswertbar (Quelle '$belegt', frei '$frei')"
		return 1
	fi
	if ((frei < 2 * belegt)); then
		fehler "zu wenig Platz: frei $frei Bytes, nötig $((2 * belegt)) Bytes (doppelte Quelle)"
		return 1
	fi
}

# Hält den gelungenen Start sofort fest, nicht erst am Ende des Laufs.
start_festhalten() {
	info "App läuft wieder ($1)"
	app_zustand_abgleichen
	status_schreiben laeuft || warnung "Statusdatei nicht geschrieben: $STATUSDATEI"
}

# Startet die App und wartet bis zu START_FRIST Sekunden auf healthy, ohne Healthcheck auf running.
app_starten_und_warten() {
	local frist zustand gesundheit
	START_VERSUCHT=1
	GESTARTET_UM=$(date +%s)
	if ! docker start "$CONTAINER" >/dev/null; then
		fehler "docker start fehlgeschlagen: $CONTAINER"
		return 1
	fi
	frist=$((SECONDS + START_FRIST))
	while :; do
		zustand=$(container_zustand)
		gesundheit=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$CONTAINER") || gesundheit='?'
		case $gesundheit in
		healthy)
			start_festhalten healthy
			return 0
			;;
		unhealthy)
			fehler "App nach dem Start unhealthy"
			return 1
			;;
		'' | none)
			if [[ $zustand == running ]]; then
				start_festhalten "running, ohne Healthcheck"
				return 0
			fi
			;;
		esac
		if ((SECONDS >= frist)); then
			fehler "App nach $START_FRIST s nicht bereit (Zustand $zustand, Health ${gesundheit:-ohne})"
			return 1
		fi
		im_hintergrund sleep 2
	done
}

# Hat ein früherer Lauf die App angehalten und nicht wieder gestartet (Start gescheitert, Stromausfall),
# startet Docker sie nicht von selbst. Eine von Hand angehaltene App hat keinen offenen Start.
offenen_start_nachholen() {
	local zustand gestartet
	[[ -n $START_OFFEN ]] || return 0
	zustand=$(container_zustand)
	case $zustand in
	exited | created) ;;
	'?')
		fehler "docker inspect (Zustand) fehlgeschlagen: $CONTAINER"
		return 1
		;;
	*) return 0 ;;
	esac
	if ! gestartet=$(docker inspect -f '{{.State.StartedAt}}' "$CONTAINER"); then
		fehler "docker inspect (Startzeit) fehlgeschlagen: $CONTAINER"
		return 1
	fi
	# created: neu angelegt und noch nie gestartet, also auch nicht von Hand.
	if [[ $zustand == exited && $gestartet != "$START_OFFEN" ]]; then
		info "App wurde inzwischen von Hand gestartet und angehalten; sie bleibt aus"
		START_OFFEN=
		return 0
	fi
	info "App ist seit einem früheren Lauf angehalten; Start wird nachgeholt"
	app_starten_und_warten || return 1
	START_VERSUCHT=0
	GESTARTET_UM=
}

info_schreiben() {
	local datei=$1 name image_id image_name
	name=$(docker inspect -f '{{.Name}}' "$CONTAINER") || name='?'
	image_id=$(docker inspect -f '{{.Image}}' "$CONTAINER") || image_id='?'
	image_name=$(docker inspect -f '{{.Config.Image}}' "$CONTAINER") || image_name='?'
	{
		printf 'projekt=%s\n' "$PROJEKT"
		printf 'container_id=%s\n' "$CONTAINER"
		printf 'container_name=%s\n' "${name#/}"
		printf 'image_id=%s\n' "$image_id"
		printf 'image_name=%s\n' "$image_name"
		printf 'quelle=%s\n' "$QUELLE"
		printf 'beginn=%s %s\n' "$BEGINN" "$BEGINN_LESBAR"
		if [[ -n $ANGEHALTEN_UM ]]; then
			printf 'angehalten=%s %s\n' "$ANGEHALTEN_UM" "$(lesbar "$ANGEHALTEN_UM")"
		else
			printf 'angehalten=nein (App war nicht gestartet)\n'
		fi
		if [[ -n $GESTARTET_UM ]]; then
			printf 'gestartet=%s %s\n' "$GESTARTET_UM" "$(lesbar "$GESTARTET_UM")"
		else
			printf 'gestartet=nein\n'
		fi
	} >"$datei"
}

# Behält die 14 neuesten Stände und je ISO-Woche den neuesten für die 8 neuesten Wochen.
# Betrachtet nur Verzeichnisse, deren Name genau einem gültigen Zeitstempel entspricht.
rotieren() {
	local p n woche rc=0 i=0 wochen_zahl=0
	local -a alle=() staende=()
	local -A behalten=() wochen=()
	for p in "$STAENDE"/*; do
		n=${p##*/}
		[[ $n =~ $STAND_MUSTER && -d $p && ! -L $p ]] || continue
		date -u -d "${n:0:10} ${n:11:2}:${n:13:2}:${n:15:2}" +%s >/dev/null 2>&1 || continue
		alle+=("$n")
	done
	((${#alle[@]} > 0)) || return 0
	mapfile -t staende < <(printf '%s\n' "${alle[@]}" | sort -r)
	for n in "${staende[@]}"; do
		if ((i < BEHALTEN_TAEGLICH)); then
			behalten[$n]=1
		fi
		i=$((i + 1))
		woche=$(date -u -d "${n:0:10}" +%G-W%V) || return 1
		if [[ -z ${wochen[$woche]+x} ]] && ((wochen_zahl < BEHALTEN_WOECHENTLICH)); then
			wochen[$woche]=$n
			behalten[$n]=1
			wochen_zahl=$((wochen_zahl + 1))
		fi
	done
	for n in "${staende[@]}"; do
		[[ -n ${behalten[$n]+x} ]] && continue
		info "Rotation: entferne $n"
		if ! rm -rf -- "${STAENDE:?}/$n"; then
			fehler "Rotation: $n nicht entfernt"
			rc=1
		fi
	done
	info "Rotation: ${#behalten[@]} von ${#staende[@]} Ständen behalten"
	return "$rc"
}

ablauf() {
	local name partial ziel zustand laeuft kopie_ok=1 m i
	# 3 Vorprüfungen, alle vor dem Anhalten
	container_ermitteln || return 1
	offenen_start_nachholen || return 1
	if ! mountpoint -q -- "$WURZEL"; then
		fehler "$WURZEL ist kein Einhängepunkt; App nicht angehalten"
		return 1
	fi
	quelle_ermitteln || return 1
	if ! mkdir -p -- "$STAENDE"; then
		fehler "Ablage nicht anlegbar: $STAENDE"
		return 1
	fi
	platz_pruefen || return 1
	# 4 neuer Stand als .partial
	name=$(date -u +%Y-%m-%dT%H%M%SZ)
	partial=$STAENDE/$name.partial
	ziel=$STAENDE/$name
	if [[ -e $ziel || -L $ziel ]] || ! mkdir -m 0700 -- "$partial"; then
		fehler "Stand existiert bereits oder ist nicht anlegbar: $name"
		return 1
	fi
	STAND_PFAD=$partial
	info "Container $CONTAINER, Quelle $QUELLE, Stand $partial"
	# 5 anhalten
	zustand=$(container_zustand)
	case $zustand in
	running)
		# Erst merken, dann anhalten: Fällt dazwischen der Strom aus, weiß es der nächste Lauf.
		if ! START_OFFEN=$(docker inspect -f '{{.State.StartedAt}}' "$CONTAINER") || [[ -z $START_OFFEN ]]; then
			fehler "docker inspect (Startzeit) fehlgeschlagen: $CONTAINER; App nicht angehalten"
			rmdir -- "$partial" 2>/dev/null && STAND_PFAD=
			return 1
		fi
		APP_ZUSTAND=aus
		if ! status_schreiben laeuft; then
			START_OFFEN=
			fehler "Statusdatei nicht schreibbar: $STATUSDATEI; App nicht angehalten"
			rmdir -- "$partial" 2>/dev/null && STAND_PFAD=
			return 1
		fi
		sync -- "$STATUSDATEI" "$STATUSVERZ" || warnung "Statusdatei nicht auf die Platte geschrieben: $STATUSDATEI"
		APP_ANGEHALTEN=1
		ANGEHALTEN_UM=$(date +%s)
		if ! docker stop --timeout "$STOP_FRIST" "$CONTAINER" >/dev/null; then
			fehler "docker stop fehlgeschlagen: $CONTAINER"
			anhalten_abwarten
		else
			laeuft=$(docker inspect -f '{{.State.Running}}' "$CONTAINER") || laeuft='?'
			[[ $laeuft == false ]] || fehler "App nach docker stop nicht angehalten (Running=$laeuft)"
		fi
		if [[ -n $FEHLER ]]; then
			app_starten_und_warten
			rmdir -- "$partial" 2>/dev/null && STAND_PFAD=
			return 1
		fi
		info "App angehalten"
		;;
	exited | created)
		info "App ist bereits angehalten ($zustand); kein Anhalten, kein Start"
		;;
	*)
		fehler "App in unerwartetem Zustand '$zustand'; nichts angehalten"
		rmdir -- "$partial" 2>/dev/null && STAND_PFAD=
		return 1
		;;
	esac
	# 6 Kopie, danach Manifest und Inventar der angehaltenen Quelle
	if ! im_hintergrund cp -a -- "$QUELLE" "$partial/pb_data"; then
		fehler "Kopie fehlgeschlagen: $QUELLE"
		kopie_ok=0
	elif ! im_hintergrund erfassen "$QUELLE" "$partial/MANIFEST.sha256" "$partial/INVENTAR.txt"; then
		fehler "Manifest oder Inventar der Quelle nicht erstellt"
		kopie_ok=0
	fi
	# 7 Start, auf jedem Weg; Signale und unerwartete Abbrüche fängt beim_ende
	if ((APP_ANGEHALTEN)); then
		app_starten_und_warten
	fi
	# 8 Manifest und Inventar der Kopie, auch wenn der Start scheiterte
	((kopie_ok)) || return 1
	if ! info_schreiben "$partial/INFO"; then
		fehler "INFO nicht geschrieben"
		return 1
	fi
	m=$partial/.kopie-manifest
	i=$partial/.kopie-inventar
	if ! im_hintergrund erfassen "$partial/pb_data" "$m" "$i"; then
		fehler "Manifest oder Inventar der Kopie nicht erstellt"
		rm -f -- "$m" "$i"
		return 1
	fi
	if ! vergleichen "$partial/MANIFEST.sha256" "$m" Manifest Quelle Kopie ||
		! vergleichen "$partial/INVENTAR.txt" "$i" Inventar Quelle Kopie; then
		fehler "Kopie weicht von der Quelle ab; Stand bleibt $name.partial"
		rm -f -- "$m" "$i"
		return 1
	fi
	rm -f -- "$m" "$i"
	if ! mv -- "$partial" "$ziel"; then
		fehler "Stand nicht umbenannt: $partial"
		return 1
	fi
	STAND_PFAD=$ziel
	info "Stand fertig: $ziel"
	# 9 Rotation nur, wenn alles davor gelungen ist
	[[ -z $FEHLER ]] || return 1
	if ((ROTIEREN)); then
		rotieren || return 1
	fi
	return 0
}

sichern() {
	while (($# > 0)); do
		case $1 in
		--wurzel)
			(($# >= 2)) || aufruffehler "--wurzel braucht einen Pfad"
			WURZEL=$2
			shift 2
			;;
		--rotieren)
			ROTIEREN=1
			shift
			;;
		*) aufruffehler "unbekanntes Argument: $1" ;;
		esac
	done
	[[ $WURZEL == /* ]] || aufruffehler "--wurzel muss ein absoluter Pfad sein: $WURZEL"
	((EUID == 0)) || aufruffehler "sichern läuft nur als root"
	WURZEL=${WURZEL%/}
	[[ -n $WURZEL ]] || aufruffehler "--wurzel darf nicht / sein"
	STAENDE=$WURZEL/$PROJEKT/staende
	STATUSDATEI=$STATUSVERZ/$PROJEKT.status

	# 1 Sperre; ist sie belegt, bleiben App und Statusdatei unberührt
	if ! exec 9>"$SPERRDATEI"; then
		warnung "Sperrdatei nicht zu öffnen: $SPERRDATEI"
		exit 1
	fi
	if ! flock -n 9; then
		warnung "Sperre belegt ($SPERRDATEI); ein anderer Lauf ist aktiv"
		exit 3
	fi

	# 2 Statusdatei meldet laeuft
	BEGINN=$(date +%s)
	BEGINN_LESBAR=$(lesbar "$BEGINN")
	status_vorher_lesen
	trap beim_ende EXIT
	trap 'bei_signal TERM' TERM
	trap 'bei_signal INT' INT
	trap 'bei_signal HUP' HUP
	STATUS_AKTIV=1
	if ! status_schreiben laeuft; then
		fehler "Statusdatei nicht schreibbar: $STATUSDATEI"
		exit 1
	fi
	info "Beginn: Ablage $STAENDE"

	if ablauf; then
		ABGESCHLOSSEN=1
		status_schreiben ok || warnung "Statusdatei nicht geschrieben: $STATUSDATEI"
		info "gelungen: $STAND_PFAD"
		exit 0
	fi
	ABGESCHLOSSEN=1
	status_schreiben fehler || warnung "Statusdatei nicht geschrieben: $STATUSDATEI"
	warnung "Sicherung fehlgeschlagen: $FEHLER"
	exit 1
}

(($# > 0)) || aufruffehler "kein Befehl angegeben"
befehl=$1
shift
case $befehl in
sichern) sichern "$@" ;;
pruefen) pruefen "$@" ;;
*) aufruffehler "unbekannter Befehl: $befehl" ;;
esac
