#!/usr/bin/env bash
# Tests für taskroom-sicherung.sh (Issue #33, Spec M3 Story 20).
#
#   sudo bash deploy/backup/taskroom-sicherung.test.sh
#
# Läuft als root wie das Skript auf dem Thin Client. Docker und mountpoint sind Attrappen in einem
# eigenen PATH-Verzeichnis; sie verhalten sich bei genau den Aufrufen des Skripts wie die echten
# Werkzeuge (Ausgabe der Docker-CLI 27/28 mit Go-Templates). Status- und Sperrdatei liegen über die
# Test-Variablen TASKROOM_SICHERUNG_STATUSVERZ und TASKROOM_SICHERUNG_SPERRDATEI im Testordner.
set -u -o pipefail
export LC_ALL=C

HIER=$(cd -- "$(dirname -- "$0")" && pwd)
SKRIPT=$HIER/taskroom-sicherung.sh
CONTAINER_ID=4f1c2b7a9d0e4f1c2b7a9d0e4f1c2b7a9d0e4f1c2b7a9d0e4f1c2b7a9d0e4f1c
BESTANDEN=0
GESCHEITERT=0
T=

if ((EUID != 0)); then
	echo "Tests laufen nur als root (sudo bash $0)." >&2
	exit 2
fi

# --- Testumgebung --------------------------------------------------------------------------------

attrappen_schreiben() {
	mkdir -p "$T/bin"
	cat >"$T/bin/docker" <<'EOF'
#!/usr/bin/env bash
# Docker-Attrappe. Zustand: $FAKE/zustand (running|exited), $FAKE/quelle, $FAKE/container
# (eine ID je Zeile), optional $FAKE/start-health (healthy|unhealthy), $FAKE/stop-scheitert.
set -u
printf '%s\n' "$*" >>"$FAKE/aufrufe"
befehl=$1; shift
case $befehl in
ps)
	cat "$FAKE/container" 2>/dev/null
	;;
inspect)
	[[ $1 == -f ]] || exit 1
	vorlage=$2
	case $vorlage in
	*'.State.Status'*) cat "$FAKE/zustand" ;;
	*'.State.Running'*) [[ $(cat "$FAKE/zustand") == running ]] && echo true || echo false ;;
	*'.State.Health'*)
		if [[ $(cat "$FAKE/zustand") == running ]]; then cat "$FAKE/start-health" 2>/dev/null || echo healthy
		else echo starting; fi
		;;
	*'.Mounts'*) printf '%s\n' "$(cat "$FAKE/quelle")" ;;
	'{{.Name}}') echo /taskroom ;;
	'{{.Image}}') echo sha256:1111111111111111111111111111111111111111111111111111111111111111 ;;
	'{{.Config.Image}}') echo ghcr.io/0le-292/taskroom:m3 ;;
	*) echo "Attrappe kennt die Vorlage nicht: $vorlage" >&2; exit 1 ;;
	esac
	;;
stop)
	[[ -e $FAKE/stop-scheitert ]] && { echo "Error response from daemon" >&2; exit 1; }
	echo exited >"$FAKE/zustand"
	echo "${!#}"
	;;
start)
	echo running >"$FAKE/zustand"
	echo "${!#}"
	;;
*) echo "Attrappe kennt den Befehl nicht: $befehl" >&2; exit 1 ;;
esac
EOF
	cat >"$T/bin/mountpoint" <<'EOF'
#!/usr/bin/env bash
# mountpoint-Attrappe: Einhängepunkte stehen zeilenweise in $FAKE/eingehaengt.
[[ $1 == -q ]] && shift
[[ $1 == -- ]] && shift
grep -qxF -- "$1" "$FAKE/eingehaengt" 2>/dev/null
EOF
	chmod +x "$T/bin/docker" "$T/bin/mountpoint"
}

# Frische Umgebung: laufende App mit einer kleinen pb_data, eingehängte Sicherungswurzel.
aufbauen() {
	T=$(mktemp -d)
	export FAKE=$T/fake
	mkdir -p "$FAKE" "$T/wurzel" "$T/status" "$T/volume/_data/storage"
	attrappen_schreiben
	printf 'SQLite format 3\0Daten von Umzug planen' >"$T/volume/_data/data.db"
	printf 'Protokoll' >"$T/volume/_data/auxiliary.db"
	printf 'Anhang' >"$T/volume/_data/storage/datei.txt"
	chown -R 10001:10001 "$T/volume/_data"
	chmod 0700 "$T/volume/_data"
	echo running >"$FAKE/zustand"
	echo "$T/volume/_data" >"$FAKE/quelle"
	echo "$CONTAINER_ID" >"$FAKE/container"
	echo "$T/wurzel" >"$FAKE/eingehaengt"
	: >"$FAKE/aufrufe"
}

abbauen() { rm -rf -- "$T"; }

# Ruft das Skript auf; bei "sichern" mit der Testwurzel statt /srv/sicherung.
skript() {
	local -a argumente=("$@")
	[[ $1 == sichern ]] && argumente+=(--wurzel "$T/wurzel")
	PATH=$T/bin:$PATH \
		TASKROOM_SICHERUNG_STATUSVERZ=$T/status \
		TASKROOM_SICHERUNG_SPERRDATEI=$T/sperre \
		bash "$SKRIPT" "${argumente[@]}" >"$T/ausgabe" 2>&1
}

staende() { ls -1 "$T/wurzel/taskroom/staende" 2>/dev/null; }
status_wert() { sed -n "s/^$1=//p" "$T/status/taskroom.status"; }

# --- Prüfhelfer ----------------------------------------------------------------------------------

AKTUELL=
FEHLT=0
pruefe() {
	local beschreibung=$1
	shift
	if ! "$@"; then
		printf '    FEHLER: %s\n' "$beschreibung"
		FEHLT=1
	fi
}

test_ausfuehren() {
	AKTUELL=$1
	FEHLT=0
	aufbauen
	"$1"
	if ((FEHLT)); then
		printf 'NICHT BESTANDEN: %s\n' "$AKTUELL"
		sed 's/^/    | /' "$T/ausgabe" 2>/dev/null
		GESCHEITERT=$((GESCHEITERT + 1))
	else
		printf 'bestanden: %s\n' "$AKTUELL"
		BESTANDEN=$((BESTANDEN + 1))
	fi
	abbauen
}

# --- Tests ---------------------------------------------------------------------------------------

stand_ist_vollstaendige_kopie_und_app_laeuft_wieder() {
	local rc=0 s
	skript sichern || rc=$?
	pruefe "Exit 0 erwartet, war $rc" test "$rc" -eq 0
	s=$(staende)
	pruefe "genau ein Stand mit Zeitstempel erwartet, gefunden: '$s'" \
		grep -qxE '[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{6}Z' <<<"$s"
	pruefe "pb_data im Stand gleicht der Quelle Byte für Byte" \
		diff -r "$T/volume/_data" "$T/wurzel/taskroom/staende/$s/pb_data"
	pruefe "Eigentümer 10001 bleibt erhalten" \
		test "$(stat -c %u "$T/wurzel/taskroom/staende/$s/pb_data/data.db")" = 10001
	pruefe "Manifest nennt die Datenbank" grep -q ' data.db$' "$T/wurzel/taskroom/staende/$s/MANIFEST.sha256"
	pruefe "App angehalten, dann gestartet" \
		test "$(grep -oE '^(stop|start)' "$FAKE/aufrufe" | tr '\n' ' ')" = "stop start "
	pruefe "App läuft am Ende" test "$(cat "$FAKE/zustand")" = running
	pruefe "Status ok" test "$(status_wert ergebnis)" = ok
	pruefe "Status nennt den Stand" test "$(status_wert letzter_erfolg_stand)" = "$T/wurzel/taskroom/staende/$s"
}

ohne_eingehaengte_wurzel_wird_die_app_nicht_angehalten() {
	local rc=0
	: >"$FAKE/eingehaengt"
	skript sichern || rc=$?
	pruefe "Exit 1 erwartet, war $rc" test "$rc" -eq 1
	pruefe "kein docker stop" bash -c "! grep -q '^stop' '$FAKE/aufrufe'"
	pruefe "kein Stand" test -z "$(staende)"
	pruefe "Status fehler" test "$(status_wert ergebnis)" = fehler
}

laeuft_die_app_nicht_wieder_an_meldet_der_status_fehler() {
	local rc=0
	echo unhealthy >"$FAKE/start-health"
	skript sichern || rc=$?
	pruefe "Exit 1 erwartet, war $rc" test "$rc" -eq 1
	pruefe "Status fehler" test "$(status_wert ergebnis)" = fehler
	pruefe "Meldung nennt unhealthy" grep -q unhealthy <<<"$(status_wert meldung)"
}

scheitert_das_anhalten_wird_nichts_kopiert() {
	local rc=0
	touch "$FAKE/stop-scheitert"
	skript sichern || rc=$?
	pruefe "Exit 1 erwartet, war $rc" test "$rc" -eq 1
	pruefe "kein Stand, auch kein halbfertiger" test -z "$(staende)"
	pruefe "Status fehler" test "$(status_wert ergebnis)" = fehler
}

nicht_genau_ein_container_bricht_vor_dem_anhalten_ab() {
	local rc=0
	printf '%s\n%s\n' "$CONTAINER_ID" "${CONTAINER_ID/4f/5e}" >"$FAKE/container"
	skript sichern || rc=$?
	pruefe "Exit 1 erwartet, war $rc" test "$rc" -eq 1
	pruefe "kein docker stop" bash -c "! grep -q '^stop' '$FAKE/aufrufe'"
}

rotation_behaelt_14_neueste_und_8_wochen() {
	local d n rc=0
	# 40 tägliche Stände vom 01.11. bis 10.12.2026, dazu ein halbfertiger und ein fremder Ordner.
	mkdir -p "$T/wurzel/taskroom/staende"
	for d in $(seq 0 39); do
		n=$(date -u -d "2026-11-01 +$d days" +%Y-%m-%dT031500Z)
		mkdir "$T/wurzel/taskroom/staende/$n"
	done
	mkdir "$T/wurzel/taskroom/staende/2026-10-01T031500Z.partial" "$T/wurzel/taskroom/staende/notiz"
	skript sichern --rotieren || rc=$?
	pruefe "Exit 0 erwartet, war $rc" test "$rc" -eq 0
	# 14 neueste: heutiger Stand + 10.12. bis 28.11.; dazu je Woche der neueste:
	# W48 (29.11. liegt schon drin), W47 22.11., W46 15.11., W45 08.11., W44 01.11. → 18 + 2 Fremde.
	pruefe "20 Einträge erwartet, waren $(staende | wc -l)" test "$(staende | wc -l)" -eq 20
	pruefe "27.11. ist entfernt" test ! -e "$T/wurzel/taskroom/staende/2026-11-27T031500Z"
	pruefe "28.11. bleibt" test -d "$T/wurzel/taskroom/staende/2026-11-28T031500Z"
	pruefe "22.11. bleibt als Wochenstand" test -d "$T/wurzel/taskroom/staende/2026-11-22T031500Z"
	pruefe "01.11. bleibt als Wochenstand" test -d "$T/wurzel/taskroom/staende/2026-11-01T031500Z"
	pruefe "02.11. ist entfernt" test ! -e "$T/wurzel/taskroom/staende/2026-11-02T031500Z"
	pruefe "halbfertiger Ordner bleibt unberührt" test -d "$T/wurzel/taskroom/staende/2026-10-01T031500Z.partial"
	pruefe "fremder Ordner bleibt unberührt" test -d "$T/wurzel/taskroom/staende/notiz"
}

ohne_rotieren_wird_nichts_geloescht() {
	local d
	mkdir -p "$T/wurzel/taskroom/staende"
	for d in $(seq 0 29); do
		mkdir "$T/wurzel/taskroom/staende/$(date -u -d "2026-11-01 +$d days" +%Y-%m-%dT031500Z)"
	done
	skript sichern
	pruefe "31 Stände erwartet, waren $(staende | wc -l)" test "$(staende | wc -l)" -eq 31
}

pruefen_erkennt_gleich_und_verschieden() {
	local s rc=0
	skript sichern
	s=$T/wurzel/taskroom/staende/$(staende)
	mkdir "$T/probe"
	cp -a "$s/pb_data" "$T/probe/pb_data"
	skript pruefen "$s" "$T/probe/pb_data" || rc=$?
	pruefe "unveränderte Kopie: Exit 0 erwartet, war $rc" test "$rc" -eq 0
	printf 'verändert' >>"$T/probe/pb_data/data.db"
	rc=0
	skript pruefen "$s" "$T/probe/pb_data" || rc=$?
	pruefe "veränderte Kopie: Exit 1 erwartet, war $rc" test "$rc" -eq 1
	pruefe "Ausgabe nennt data.db" grep -q 'data.db' "$T/ausgabe"
}

belegte_sperre_laesst_app_und_status_unberuehrt() {
	local rc=0
	exec 8>"$T/sperre"
	flock -n 8
	skript sichern || rc=$?
	exec 8>&-
	pruefe "Exit 3 erwartet, war $rc" test "$rc" -eq 3
	pruefe "kein docker-Aufruf" test ! -s "$FAKE/aufrufe"
	pruefe "keine Statusdatei" test ! -e "$T/status/taskroom.status"
}

# Stromausfall oder Neustart zwischen Anhalten und Start: Kein trap läuft, und Docker startet einen von
# Hand angehaltenen Container nicht selbst (restart: unless-stopped).
nach_hartem_abbruch_startet_der_naechste_lauf_die_app() {
	local rc=0
	echo exited >"$FAKE/zustand"
	printf 'projekt=taskroom\nergebnis=laeuft\nbeginn=1\n' >"$T/status/taskroom.status"
	skript sichern || rc=$?
	pruefe "Exit 0 erwartet, war $rc" test "$rc" -eq 0
	pruefe "App läuft am Ende" test "$(cat "$FAKE/zustand")" = running
	pruefe "genau ein Stand" test "$(staende | wc -l)" -eq 1
	pruefe "Status ok" test "$(status_wert ergebnis)" = ok
}

nach_hartem_abbruch_startet_die_app_auch_ohne_sicherungsplatte() {
	local rc=0
	echo exited >"$FAKE/zustand"
	: >"$FAKE/eingehaengt"
	printf 'projekt=taskroom\nergebnis=laeuft\nbeginn=1\n' >"$T/status/taskroom.status"
	skript sichern || rc=$?
	pruefe "Exit 1 erwartet, war $rc" test "$rc" -eq 1
	pruefe "App läuft am Ende" test "$(cat "$FAKE/zustand")" = running
	pruefe "Status fehler" test "$(status_wert ergebnis)" = fehler
}

von_hand_angehaltene_app_bleibt_aus() {
	local rc=0
	echo exited >"$FAKE/zustand"
	skript sichern || rc=$?
	pruefe "Exit 0 erwartet, war $rc" test "$rc" -eq 0
	pruefe "App bleibt aus" test "$(cat "$FAKE/zustand")" = exited
}

for t in \
	stand_ist_vollstaendige_kopie_und_app_laeuft_wieder \
	ohne_eingehaengte_wurzel_wird_die_app_nicht_angehalten \
	laeuft_die_app_nicht_wieder_an_meldet_der_status_fehler \
	scheitert_das_anhalten_wird_nichts_kopiert \
	nicht_genau_ein_container_bricht_vor_dem_anhalten_ab \
	rotation_behaelt_14_neueste_und_8_wochen \
	ohne_rotieren_wird_nichts_geloescht \
	pruefen_erkennt_gleich_und_verschieden \
	belegte_sperre_laesst_app_und_status_unberuehrt \
	nach_hartem_abbruch_startet_der_naechste_lauf_die_app \
	nach_hartem_abbruch_startet_die_app_auch_ohne_sicherungsplatte \
	von_hand_angehaltene_app_bleibt_aus; do
	test_ausfuehren "$t"
done

printf '\n%d bestanden, %d nicht bestanden\n' "$BESTANDEN" "$GESCHEITERT"
((GESCHEITERT == 0))
