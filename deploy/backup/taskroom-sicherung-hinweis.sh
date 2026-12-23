# shellcheck shell=sh
# taskroom-sicherung-hinweis.sh — Hinweis auf die Taskroom-Sicherung beim SSH-Login.
#
# POSIX-sh, eingelesen von /etc/profile; installiert als
# /etc/profile.d/taskroom-sicherung-hinweis.sh (root:root, 0644). Übernommen aus Life OS
# (lifeos-sicherung-hinweis.sh); Anleitung in docs/betrieb.md Abschnitt 7.
#
# Nur in interaktiven Shells; liest ausschließlich die Statusdatei von taskroom und ruft weder
# Docker noch das Netz. Ausgabe genau eine Zeile: "Taskroom-Sicherung: ok ..." oder
# "WARNUNG Taskroom-Sicherung: ...". War die App beim letzten Lauf aus, steht das am Ende der Zeile.
# TASKROOM_SICHERUNG_STATUSVERZ gibt es nur für die Tests. Kein exit, kein set -e, kein local; die
# Hilfsvariablen beginnen mit _tsh_ und werden wie die Funktion selbst am Ende entfernt.

_taskroom_sicherung_hinweis() {
	case $- in
	*i*) ;;
	*) return 0 ;;
	esac
	_tsh_datei=${TASKROOM_SICHERUNG_STATUSVERZ:-/var/lib/taskroom-sicherung}/taskroom.status
	_tsh_zeile=
	_tsh_ergebnis=
	_tsh_beginn=
	_tsh_beginn_lesbar=
	_tsh_meldung=
	_tsh_app=
	_tsh_erfolg=
	_tsh_erfolg_lesbar=
	_tsh_erfolg_stand=
	_tsh_erfolg_frisch=0
	_tsh_letzter=
	_tsh_jetzt=
	_tsh_text=
	if [ -f "$_tsh_datei" ] && [ -r "$_tsh_datei" ]; then
		while IFS= read -r _tsh_zeile || [ -n "$_tsh_zeile" ]; do
			case $_tsh_zeile in
			ergebnis=*) _tsh_ergebnis=${_tsh_zeile#*=} ;;
			beginn=*) _tsh_beginn=${_tsh_zeile#*=} ;;
			beginn_lesbar=*) _tsh_beginn_lesbar=${_tsh_zeile#*=} ;;
			meldung=*) _tsh_meldung=${_tsh_zeile#*=} ;;
			app=*) _tsh_app=${_tsh_zeile#*=} ;;
			letzter_erfolg=*) _tsh_erfolg=${_tsh_zeile#*=} ;;
			letzter_erfolg_lesbar=*) _tsh_erfolg_lesbar=${_tsh_zeile#*=} ;;
			letzter_erfolg_stand=*) _tsh_erfolg_stand=${_tsh_zeile#*=} ;;
			esac
		done <"$_tsh_datei"
		_tsh_jetzt=$(date +%s)
		case $_tsh_erfolg in
		'' | *[!0-9]*)
			_tsh_letzter="noch kein erfolgreicher Lauf"
			;;
		*)
			_tsh_letzter="letzter Stand ${_tsh_erfolg_stand##*/} vom $_tsh_erfolg_lesbar"
			if [ $((_tsh_jetzt - _tsh_erfolg)) -le 93600 ]; then
				_tsh_erfolg_frisch=1
			fi
			;;
		esac
		case $_tsh_ergebnis in
		ok)
			if [ "$_tsh_erfolg_frisch" = 1 ]; then
				_tsh_text="Taskroom-Sicherung: ok, $_tsh_letzter"
			else
				_tsh_text="WARNUNG Taskroom-Sicherung: letzter Erfolg liegt mehr als 26 h zurück; $_tsh_letzter"
			fi
			;;
		laeuft)
			case $_tsh_beginn in
			'' | *[!0-9]*)
				_tsh_text="WARNUNG Taskroom-Sicherung: Lauf aktiv, Beginn unlesbar; $_tsh_letzter"
				;;
			*)
				if [ $((_tsh_jetzt - _tsh_beginn)) -gt 7200 ]; then
					_tsh_text="WARNUNG Taskroom-Sicherung: Lauf seit mehr als 2 h nicht beendet (Beginn $_tsh_beginn_lesbar); $_tsh_letzter"
				elif [ "$_tsh_erfolg_frisch" = 1 ]; then
					_tsh_text="Taskroom-Sicherung: ok, Lauf aktiv seit $_tsh_beginn_lesbar; $_tsh_letzter"
				else
					_tsh_text="WARNUNG Taskroom-Sicherung: Lauf aktiv, letzter Erfolg liegt mehr als 26 h zurück; $_tsh_letzter"
				fi
				;;
			esac
			;;
		fehler)
			_tsh_text="WARNUNG Taskroom-Sicherung: letzter Lauf fehlgeschlagen: $_tsh_meldung; $_tsh_letzter"
			;;
		*)
			_tsh_text="WARNUNG Taskroom-Sicherung: unbekanntes Ergebnis '$_tsh_ergebnis' in $_tsh_datei; $_tsh_letzter"
			;;
		esac
		if [ "$_tsh_app" = aus ]; then
			_tsh_text="$_tsh_text; Taskroom war zuletzt aus"
		fi
	else
		_tsh_text="WARNUNG Taskroom-Sicherung: Statusdatei fehlt oder ist unlesbar: $_tsh_datei"
	fi
	printf '%s\n' "$_tsh_text"
	unset _tsh_datei _tsh_zeile _tsh_ergebnis _tsh_beginn _tsh_beginn_lesbar _tsh_meldung _tsh_app \
		_tsh_erfolg _tsh_erfolg_lesbar _tsh_erfolg_stand _tsh_erfolg_frisch _tsh_letzter \
		_tsh_jetzt _tsh_text
}
_taskroom_sicherung_hinweis
unset -f _taskroom_sicherung_hinweis
