# Muster zu M10: eigener Bereich mit mehreren Werkzeugen (Wegwerf-Code)

**Nicht mergen, nicht in die App übernehmen.** `index.html` im Browser öffnen. Erfundene Beispieldaten, nichts wird gespeichert. Oben umschaltbar: PC oder iPhone.

**Frage:** Wie fühlt sich ein getrennter Bereich an, in dem mehrere Werkzeuge auf dieselben Einträge schauen? Im Muster: **Timeline**, **Matrix** (wichtig/dringend) und **Compare** (gewichteter Vergleich).

Vom Nutzer entschieden (01.01.2027):
- Kanban bleibt nur in den Projects. Der neue Bereich ist getrennt und enthält mehrere Werkzeuge, nicht nur Gantt. Der Name `Plans` ist abgelehnt.
- Timeline mit einer Zeile je Eintrag. Kein Abhaken im Bereich selbst.
- Eine hinzugefügte Task ist dieselbe wie in Taskroom. Zeiträume gibt es nur hier und ändern nie die Task. Nichts verschiebt sich von selbst.
- Einträge nur für den Bereich: gestrichelt, mit Note und Checklist, über `…` in eine Task umwandelbar. Keine automatisch gefüllte Timeline.
- Gelöschtes liegt samt eigenen Einträgen 30 Tage im Trash. Am iPhone nur ansehen.

Von Claude angenommen, noch offen: der Name `Rooms`, welche Werkzeuge zuerst kommen, eigene Einträge über `…` als erledigt markieren, schmale Sidebar innerhalb eines Room.

**Library geprüft:** `@svar-ui/react-gantt` 2.8.6 (MIT, React 19) lädt 91 kB Skript und 23 kB CSS zusätzlich (gzip, selbst gemessen), die App hat 167 kB. Dazu eigene Tabelle, eigenes Menü und eigenes Aussehen. Empfehlung: Timeline selbst bauen.

Geprüft nur in Chrome, am PC und im simulierten Handy-Format.
