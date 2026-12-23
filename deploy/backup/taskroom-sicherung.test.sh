#!/usr/bin/env bash
# Tests für taskroom-sicherung.sh und den Login-Hinweis (Issues #33 und #45, Spec M3 Story 20).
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
HINWEIS=$HIER/taskroom-sicherung-hinweis.sh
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
# Docker-Attrappe. Zustand: $FAKE/zustand (running|exited), $FAKE/gestartet (StartedAt), $FAKE/quelle, $FAKE/container
# (eine ID je Zeile), optional $FAKE/start-health (healthy|unhealthy), $FAKE/stop-scheitert,
# $FAKE/stop-langsam (Docker hält auch dann fertig an, wenn der Aufruf abbricht), $FAKE/stop-bricht-ab
# (ebenso, aber der Aufruf meldet gleich einen Fehler), $FAKE/start-scheitert, $FAKE/ps-scheitert,
# $FAKE/stromausfall (App hält an, das Skript stirbt), $FAKE/stop-docker-weg (Docker startet beim Anhalten
# neu und ist zwei Sekunden weg) und $FAKE/zustand-scheitert (die nächste Frage nach dem Zustand scheitert).
set -u
printf '%s\n' "$*" >>"$FAKE/aufrufe"
befehl=$1; shift
# Wie die echte Docker-CLI: Scheitert inspect -f, steht auf der Standardausgabe trotzdem eine Leerzeile.
ohne_docker() {
	[[ $befehl == inspect ]] && echo
	echo "Cannot connect to the Docker daemon" >&2
	exit 1
}
[[ -e $FAKE/docker-weg ]] && ohne_docker
case $befehl in
ps)
	[[ -e $FAKE/ps-scheitert ]] && { echo "Cannot connect to the Docker daemon" >&2; exit 1; }
	cat "$FAKE/container" 2>/dev/null
	;;
inspect)
	[[ $1 == -f ]] || exit 1
	vorlage=$2
	[[ $vorlage == *'.State.Status'* && -e $FAKE/zustand-scheitert ]] && { rm "$FAKE/zustand-scheitert"; ohne_docker; }
	case $vorlage in
	*'.State.Status'*) cat "$FAKE/zustand" ;;
	*'.State.StartedAt'*) cat "$FAKE/gestartet" ;;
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
	if [[ -e $FAKE/stop-docker-weg ]]; then
		touch "$FAKE/docker-weg"
		setsid bash -c 'sleep 2; echo exited >"$FAKE/zustand"; rm "$FAKE/docker-weg"' >/dev/null 2>&1 &
		ohne_docker
	fi
	if [[ -e $FAKE/stop-langsam || -e $FAKE/stop-bricht-ab ]]; then
		setsid bash -c 'sleep 2; echo exited >"$FAKE/zustand"' >/dev/null 2>&1 &
		[[ -e $FAKE/stop-bricht-ab ]] && { echo "error during connect" >&2; exit 1; }
		sleep 2.2
	fi
	echo exited >"$FAKE/zustand"
	[[ -e $FAKE/stromausfall ]] && kill -KILL "$PPID"
	echo "${!#}"
	;;
start)
	[[ -e $FAKE/start-scheitert ]] && { echo "Error response from daemon" >&2; exit 1; }
	# Läuft der Container noch, tut docker start nichts und meldet Erfolg.
	[[ $(cat "$FAKE/zustand") == running ]] && { echo "${!#}"; exit 0; }
	echo running >"$FAKE/zustand"
	date -u +%Y-%m-%dT%H:%M:%S.%NZ >"$FAKE/gestartet"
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
	cat >"$T/bin/sleep" <<'EOF'
#!/usr/bin/env bash
# Mit $FAKE/zeitraffer vergeht keine Zeit, sonst wie das echte sleep.
[[ -e $FAKE/zeitraffer ]] || PATH=/usr/bin:/bin exec sleep "$@"
EOF
	chmod +x "$T/bin/docker" "$T/bin/mountpoint" "$T/bin/sleep"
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
	echo 2026-12-01T08:00:00.123456789Z >"$FAKE/gestartet"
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

# Weiterer Lauf im selben Test. Stände heißen nach der Sekunde, deshalb in der nächsten.
naechster_lauf() {
	sleep 1.1
	skript sichern
}

# Die Zeile, die eine interaktive Anmeldung zeigt.
hinweis() {
	TASKROOM_SICHERUNG_STATUSVERZ=$T/status sh -i -c '. "$1"' sh "$HINWEIS" 2>/dev/null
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
	touch "$FAKE/stop-scheitert" "$FAKE/zeitraffer"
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
stromausfall_waehrend_der_sicherung() {
	touch "$FAKE/stromausfall"
	skript sichern 2>/dev/null
	rm "$FAKE/stromausfall"
	pruefe "nach dem Stromausfall: App ist aus" test "$(cat "$FAKE/zustand")" = exited
	pruefe "nach dem Stromausfall: Status laeuft" test "$(status_wert ergebnis)" = laeuft
}

nach_stromausfall_startet_der_naechste_lauf_die_app() {
	local rc=0
	stromausfall_waehrend_der_sicherung
	naechster_lauf || rc=$?
	pruefe "Exit 0 erwartet, war $rc" test "$rc" -eq 0
	pruefe "App läuft am Ende" test "$(cat "$FAKE/zustand")" = running
	pruefe "genau ein fertiger Stand" test "$(staende | grep -c 'Z$')" -eq 1
	pruefe "Status ok" test "$(status_wert ergebnis)" = ok
}

nach_stromausfall_startet_die_app_auch_ohne_sicherungsplatte() {
	local rc=0
	stromausfall_waehrend_der_sicherung
	: >"$FAKE/eingehaengt"
	naechster_lauf || rc=$?
	pruefe "Exit 1 erwartet, war $rc" test "$rc" -eq 1
	pruefe "App läuft am Ende" test "$(cat "$FAKE/zustand")" = running
	pruefe "Status fehler" test "$(status_wert ergebnis)" = fehler
}

nach_stromausfall_und_vorzeitig_gescheitertem_lauf_startet_der_uebernaechste_die_app() {
	local rc=0
	stromausfall_waehrend_der_sicherung
	touch "$FAKE/ps-scheitert"
	naechster_lauf || rc=$?
	pruefe "Lauf ohne Docker: Exit 1 erwartet, war $rc" test "$rc" -eq 1
	rm "$FAKE/ps-scheitert"
	rc=0
	naechster_lauf || rc=$?
	pruefe "Lauf danach: Exit 0 erwartet, war $rc" test "$rc" -eq 0
	pruefe "App läuft am Ende" test "$(cat "$FAKE/zustand")" = running
}

# Issue #45: Der Lauf hat die App angehalten und nicht wieder gestartet. Das ist kein Anhalten von Hand.
nach_gescheitertem_start_holt_der_naechste_lauf_ihn_nach() {
	local rc=0
	touch "$FAKE/start-scheitert"
	skript sichern || rc=$?
	pruefe "erster Lauf: Exit 1 erwartet, war $rc" test "$rc" -eq 1
	pruefe "erster Lauf: App ist aus" test "$(cat "$FAKE/zustand")" = exited
	rc=0
	naechster_lauf || rc=$?
	pruefe "zweiter Lauf, Start scheitert weiter: Exit 1 erwartet, war $rc" test "$rc" -eq 1
	pruefe "zweiter Lauf: Status fehler" test "$(status_wert ergebnis)" = fehler
	rm "$FAKE/start-scheitert"
	rc=0
	naechster_lauf || rc=$?
	pruefe "dritter Lauf: Exit 0 erwartet, war $rc" test "$rc" -eq 0
	pruefe "dritter Lauf: App läuft" test "$(cat "$FAKE/zustand")" = running
	pruefe "dritter Lauf: Status ok" test "$(status_wert ergebnis)" = ok
}

# Ohne Auskunft über die App darf der Lauf den offenen Start nicht übergehen und „ok“ melden.
ohne_auskunft_ueber_die_app_meldet_der_lauf_mit_offenem_start_fehler() {
	local rc=0
	touch "$FAKE/start-scheitert"
	skript sichern
	rm "$FAKE/start-scheitert"
	touch "$FAKE/zustand-scheitert"
	naechster_lauf || rc=$?
	pruefe "Exit 1 erwartet, war $rc" test "$rc" -eq 1
	pruefe "Status fehler" test "$(status_wert ergebnis)" = fehler
	naechster_lauf
	pruefe "Lauf danach: App läuft" test "$(cat "$FAKE/zustand")" = running
	pruefe "Lauf danach: Status ok" test "$(status_wert ergebnis)" = ok
}

# Der Container wurde inzwischen neu angelegt, aber nie gestartet: Der Start der Sicherung ist weiter offen.
container_neu_angelegt() {
	echo created >"$FAKE/zustand"
	echo 0001-01-01T00:00:00Z >"$FAKE/gestartet"
}

neu_angelegte_app_mit_offenem_start_wird_gestartet() {
	local rc=0
	touch "$FAKE/start-scheitert"
	skript sichern
	rm "$FAKE/start-scheitert"
	container_neu_angelegt
	naechster_lauf || rc=$?
	pruefe "Exit 0 erwartet, war $rc" test "$rc" -eq 0
	pruefe "App läuft" test "$(cat "$FAKE/zustand")" = running
}

neu_angelegte_app_ohne_offenen_start_bleibt_aus() {
	container_neu_angelegt
	skript sichern
	pruefe "App bleibt aus" test "$(cat "$FAKE/zustand")" = created
	pruefe "Status ok" test "$(status_wert ergebnis)" = ok
}

von_hand_angehaltene_app_bleibt_aus() {
	local rc=0
	echo exited >"$FAKE/zustand"
	skript sichern || rc=$?
	pruefe "Exit 0 erwartet, war $rc" test "$rc" -eq 0
	pruefe "App bleibt aus" test "$(cat "$FAKE/zustand")" = exited
	rc=0
	naechster_lauf || rc=$?
	pruefe "auch beim zweiten Lauf: Exit 0 erwartet, war $rc" test "$rc" -eq 0
	pruefe "App bleibt auch beim zweiten Lauf aus" test "$(cat "$FAKE/zustand")" = exited
}

# Handlauf (betrieb.md 7.3), und mitten im Anhalten geht die SSH-Verbindung zu oder jemand drückt Strg+C.
bricht_der_lauf_beim_anhalten_ab_laeuft_die_app_danach_wieder() {
	local pid
	touch "$FAKE/stop-langsam"
	PATH=$T/bin:$PATH TASKROOM_SICHERUNG_STATUSVERZ=$T/status TASKROOM_SICHERUNG_SPERRDATEI=$T/sperre \
		setsid bash "$SKRIPT" sichern --wurzel "$T/wurzel" >"$T/ausgabe" 2>&1 &
	pid=$!
	sleep 1
	kill -HUP -- "-$pid"
	wait "$pid"
	sleep 2.5
	pruefe "App läuft" test "$(cat "$FAKE/zustand")" = running
	pruefe "Status fehler" test "$(status_wert ergebnis)" = fehler
}

meldet_das_anhalten_einen_fehler_und_wirkt_doch_laeuft_die_app_danach_wieder() {
	touch "$FAKE/stop-bricht-ab"
	skript sichern
	sleep 2.5
	pruefe "App läuft" test "$(cat "$FAKE/zustand")" = running
	pruefe "Status fehler" test "$(status_wert ergebnis)" = fehler
}

ist_docker_beim_anhalten_kurz_weg_laeuft_die_app_danach_wieder() {
	touch "$FAKE/stop-docker-weg"
	skript sichern
	sleep 2.5
	pruefe "App läuft" test "$(cat "$FAKE/zustand")" = running
	pruefe "Status fehler" test "$(status_wert ergebnis)" = fehler
	pruefe "kein Start mehr offen" test -z "$(status_wert start_offen)"
}

# Das Anhalten scheiterte ganz, die App lief weiter. Hält der Nutzer sie danach an, gilt das.
nach_gescheitertem_anhalten_von_hand_angehaltene_app_bleibt_aus() {
	touch "$FAKE/stop-scheitert" "$FAKE/zeitraffer"
	skript sichern
	rm "$FAKE/stop-scheitert" "$FAKE/zeitraffer"
	echo exited >"$FAKE/zustand"
	naechster_lauf
	pruefe "App bleibt aus" test "$(cat "$FAKE/zustand")" = exited
}

# Der Start gelang, die App ist nur unhealthy. Hält der Nutzer sie danach an, gilt das.
nach_unhealthy_von_hand_angehaltene_app_bleibt_aus() {
	echo unhealthy >"$FAKE/start-health"
	skript sichern
	rm "$FAKE/start-health"
	echo exited >"$FAKE/zustand"
	naechster_lauf
	pruefe "App bleibt aus" test "$(cat "$FAKE/zustand")" = exited
}

# Nach einem Fehler startet der Nutzer die App in Portainer (betrieb.md 7.3). Damit ist der offene Start
# erledigt, auch wenn er sie vor dem nächsten Lauf wieder anhält.
nach_start_und_anhalten_von_hand_bleibt_die_app_aus() {
	touch "$FAKE/start-scheitert"
	skript sichern
	rm "$FAKE/start-scheitert"
	"$T/bin/docker" start "$CONTAINER_ID" >/dev/null
	"$T/bin/docker" stop "$CONTAINER_ID" >/dev/null
	naechster_lauf
	pruefe "App bleibt aus" test "$(cat "$FAKE/zustand")" = exited
	pruefe "Status ok" test "$(status_wert ergebnis)" = ok
}

ohne_schreibbaren_status_wird_die_app_nicht_angehalten() {
	local rc=0
	rmdir "$T/status"
	: >"$T/status"
	skript sichern || rc=$?
	pruefe "Exit 1 erwartet, war $rc" test "$rc" -eq 1
	pruefe "kein docker stop" bash -c "! grep -q '^stop' '$FAKE/aufrufe'"
}

die_option_projekt_gibt_es_nicht() {
	local rc=0
	skript sichern --projekt taskroom || rc=$?
	pruefe "Exit 2 erwartet, war $rc" test "$rc" -eq 2
	pruefe "kein docker-Aufruf" test ! -s "$FAKE/aufrufe"
}

# --- Hinweis beim SSH-Login ----------------------------------------------------------------------

nach_gelungener_sicherung_meldet_der_hinweis_nur_ok() {
	skript sichern
	pruefe "ok und letzter Stand, kein Zusatz" grep -q '^Taskroom-Sicherung: ok, letzter Stand [^;]*$' <<<"$(hinweis)"
}

ist_die_app_von_hand_aus_sagt_der_hinweis_das() {
	echo exited >"$FAKE/zustand"
	skript sichern
	pruefe "Sicherung ok" grep -q '^Taskroom-Sicherung: ok' <<<"$(hinweis)"
	pruefe "nennt die ausgeschaltete App" grep -q 'Taskroom war zuletzt aus$' <<<"$(hinweis)"
}

scheitert_der_start_sagt_der_hinweis_dass_die_app_aus_ist() {
	touch "$FAKE/start-scheitert"
	skript sichern
	pruefe "Warnung" grep -q '^WARNUNG Taskroom-Sicherung: letzter Lauf fehlgeschlagen' <<<"$(hinweis)"
	pruefe "nennt die ausgeschaltete App" grep -q 'Taskroom war zuletzt aus$' <<<"$(hinweis)"
}

nach_stromausfall_sagt_der_hinweis_dass_die_app_aus_ist() {
	stromausfall_waehrend_der_sicherung
	pruefe "nennt die ausgeschaltete App" grep -q 'Taskroom war zuletzt aus$' <<<"$(hinweis)"
	touch "$FAKE/ps-scheitert"
	naechster_lauf
	pruefe "auch nach einem Lauf ohne Docker" grep -q 'Taskroom war zuletzt aus$' <<<"$(hinweis)"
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
	nach_stromausfall_startet_der_naechste_lauf_die_app \
	nach_stromausfall_startet_die_app_auch_ohne_sicherungsplatte \
	nach_stromausfall_und_vorzeitig_gescheitertem_lauf_startet_der_uebernaechste_die_app \
	nach_gescheitertem_start_holt_der_naechste_lauf_ihn_nach \
	ohne_auskunft_ueber_die_app_meldet_der_lauf_mit_offenem_start_fehler \
	neu_angelegte_app_mit_offenem_start_wird_gestartet \
	neu_angelegte_app_ohne_offenen_start_bleibt_aus \
	von_hand_angehaltene_app_bleibt_aus \
	bricht_der_lauf_beim_anhalten_ab_laeuft_die_app_danach_wieder \
	meldet_das_anhalten_einen_fehler_und_wirkt_doch_laeuft_die_app_danach_wieder \
	ist_docker_beim_anhalten_kurz_weg_laeuft_die_app_danach_wieder \
	nach_gescheitertem_anhalten_von_hand_angehaltene_app_bleibt_aus \
	nach_unhealthy_von_hand_angehaltene_app_bleibt_aus \
	nach_start_und_anhalten_von_hand_bleibt_die_app_aus \
	ohne_schreibbaren_status_wird_die_app_nicht_angehalten \
	die_option_projekt_gibt_es_nicht \
	nach_gelungener_sicherung_meldet_der_hinweis_nur_ok \
	ist_die_app_von_hand_aus_sagt_der_hinweis_das \
	scheitert_der_start_sagt_der_hinweis_dass_die_app_aus_ist \
	nach_stromausfall_sagt_der_hinweis_dass_die_app_aus_ist; do
	test_ausfuehren "$t"
done

printf '\n%d bestanden, %d nicht bestanden\n' "$BESTANDEN" "$GESCHEITERT"
((GESCHEITERT == 0))
