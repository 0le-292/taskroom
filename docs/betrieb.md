# Betrieb der Testversion

Taskroom läuft auf dem Thin Client neben Life OS, als eigener Portainer-Stack `taskroom` mit eigenem
Tailnet-Knoten. Adresse: **https://taskroom.taileef138.ts.net**, nur aus dem eigenen Tailnet.

Maßgeblich sind [`deploy/stack.yml`](../deploy/stack.yml) und das [`Dockerfile`](../Dockerfile).
Widerspricht diese Anleitung einer der beiden Dateien, gilt die Datei.

- Text in spitzen Klammern ist ein Platzhalter, zum Beispiel `<E-Mail>`. Die Klammern gehören nicht dazu.
- Befehle auf dem Thin Client laufen in einer Root-Shell (`sudo -i`, am Ende `exit`).
- Passwörter stehen nie in einem Befehl, der im Shell-Verlauf landet.
- Mit **„in M1.4 geprüft“** markierte Schritte sind am Gerät noch nicht erprobt. Weicht dort etwas ab:
  anhalten, nichts erzwingen, Bescheid sagen.

## 1. Überblick

| Teil | Name | Aufgabe |
|---|---|---|
| Dienst | `taskroom-tailscale` | eigener Tailnet-Knoten `taskroom`, holt das Zertifikat, nimmt HTTPS an |
| Dienst | `taskroom` | die App: Programm, Oberfläche, Datenbank; läuft als Benutzer `10001`, nicht als root |
| Volume | `taskroom_pb_data` | alle Daten von Taskroom |
| Volume | `taskroom_ts_state` | Anmeldung des Tailnet-Knotens |

Kein Dienst öffnet einen Port auf dem Thin Client. Das Image kommt aus der GitHub-Registry
(`ghcr.io/0le-292/taskroom`). Die volle Kette prüft den gewählten Stand mit Server-, Browser-
und Image-Starttests, bevor sie das Image veröffentlicht. Sie startet bei einem Pull Request
nach `main` von selbst und nimmt dessen Quellbranch als Tag: Für die M8-Abnahme entsteht so `:m8`, dazu
ein fester Tag `:sha-<Commit>`.

**Nie `docker compose down -v` und in Portainer beim Entfernen nie die Volumes mitlöschen.** Das löscht
alle Daten.

## 2. Einmalig vorbereiten

1. **Registry in Portainer:** Für Life OS ist `ghcr.io` schon mit einem Token (`read:packages`)
   eingetragen. Dieser Token gilt für alle Pakete des GitHub-Kontos, also auch für Taskroom. Nichts zu tun.
2. **Tailscale-Auth-Key** in der Tailscale-Verwaltung ausstellen: einmal verwendbar, nicht flüchtig,
   mit Tag. Am einfachsten derselbe Tag wie bei Life OS (`tag:lifeos`), dann gelten dieselben
   Zugriffsregeln. Ein eigener Tag `tag:taskroom` geht auch, muss aber vorher in der
   Tailscale-Richtlinie unter `tagOwners` stehen.

## 3. Erststart

1. Portainer: **Stacks** → **Add stack**, Name `taskroom` (genau so, klein).
2. **Web editor**, den ganzen Inhalt von `deploy/stack.yml` einfügen.
3. **Environment variables:** genau eine Variable `TS_AUTHKEY` mit dem Auth-Key als Wert.
4. **Deploy the stack**.
5. Warten, bis beide Container in Portainer **healthy** zeigen (bis etwa zwei Minuten).
6. In der Tailscale-Verwaltung prüfen: Der neue Knoten heißt genau `taskroom`. Heißt er anders
   (etwa `taskroom-1`): anhalten und Bescheid sagen. **(in M1.4 geprüft)**

### 3.1 Administrator anlegen

Der Administrator ist das Verwaltungskonto von PocketBase. Es ist nicht der Nutzer, mit dem du dich in
Taskroom anmeldest. In der Root-Shell:

```sh
read -r -s -p 'Administrator-Passwort: ' PB_PW; echo
docker exec taskroom /app/taskroom superuser upsert '<E-Mail des Administrators>' "$PB_PW"
unset PB_PW
```

Erwartet: `Successfully saved superuser …`. Das Passwort steht so weder in der Zeile noch im Verlauf.
Für die Sekunde des Aufrufs ist es in der Prozessliste des Thin Clients sichtbar; das ist wie bei
Life OS bewusst hingenommen.

### 3.2 Deinen Nutzer anlegen

1. Im Browser **https://taskroom.taileef138.ts.net/_/** öffnen und als Administrator anmelden.
2. **Collections** → **users** → **New record**.
3. E-Mail und langes Passwort aus dem Passwortmanager eintragen, **verified** einschalten, speichern.
4. https://taskroom.taileef138.ts.net öffnen und mit diesem Nutzer anmelden: „Inbox zero“ erscheint.

Es gibt genau einen Nutzer. Eine Registrierung in der App gibt es nicht.

## 4. Beispieldaten für die Abnahme

Für die M8-Abnahme nicht nötig: Die [Klickliste](abnahme/m8.md) kommt ohne sie aus.

**Anlegen** (24 Beispiel-Tasks, vier Projects und ein Board):

```sh
docker exec taskroom /app/taskroom sample add '<deine E-Mail>'
```

In **Work** und **Personal** gibt es je ein Beispielprojekt, in **Side projects** zwei: „Homelab“ und
„Werkstatt einrichten“. Die Werkstatt hat acht Tasks: drei machbare, eine wartende und vier, die von anderen
aufgehalten werden (**Blocked by**). Mit der Oberfläche aus M5 stehen in der Inbox eine Task aus **Work**, zwei aus
**Personal** und vier aus **Side projects**, die vier blockierten in der Gruppe **Blocked**.
Dazu kommen „Rückmeldung zum Umzug abwarten“ unter Waiting, „Datensicherung testen“ mit Rückkehrtag morgen
(Europe/Berlin, gerechnet ab dem Anlegen) und „Alte Telefonrechnung ablegen“, die vor zehn Tagen
erledigt wurde und unter **All done** steht. Die acht Beispiele aus M1 gehören weiterhin zum Satz.
„Umzug planen“ ist morgen fällig und hat eine Note, drei Checklist-Punkte (einer abgehakt) und
ein Progress update. „Wocheneinkauf erledigen“ hat nur einen Titel.
Erneutes Anlegen ergänzt fehlende Beispiele und belässt vorhandene Beispiele in ihrem aktuellen Zustand.
Fehlt das Board „Umbau“, legt der Befehl es auch für eine vorhandene Werkstatt an. Es enthält die
Beispiel-Tasks, die noch zur Werkstatt gehören und nicht im Trash liegen. Ein vorhandenes Board bleibt
unverändert, auch wenn du Karten entfernt hast.

**Entfernen** nach der Abnahme:

```sh
docker exec taskroom /app/taskroom sample remove '<deine E-Mail>'
```

Das entfernt die Beispiel-Tasks endgültig, auch wenn du sie umbenannt, erledigt oder in den Trash
gelegt hast. Eigene Tasks und Boards bleiben erhalten. Das Beispielboard „Umbau“ bleibt, wenn es
noch eigene Karten oder selbst angelegte Spalten enthält. Ein Beispielprojekt wird erst entfernt, wenn
es weder Tasks noch Boards enthält. Eigene Test-Tasks kannst du in der App in den Trash legen.
Nach 30 Tagen werden sie automatisch entfernt.

## 5. Aktualisieren

Die Schritte beschreiben den Wechsel von `:m6` auf `:m8`, ein späterer Meilenstein läuft genauso mit seinem
eigenen Tag. (M7 lief neben M6 und ist in `:m6` schon enthalten.) Nicht zwischen 03:00 und 04:30, dann laufen die
nächtlichen Sicherungen.

**M8 erweitert die Datenbank. Deshalb zuerst sichern: Abschnitt 7.3, vor Schritt 2.** Jedes Project bekommt zwei neue
Felder, für das Symbol und den Balken, und es gibt zwei Farben mehr. Vorhandene Tasks und Projects ändern sich nicht.
Die volle Kette spielt jeden Wechsel mit den echten Images und Beispieldaten durch, auch zurück
(`scripts/ci/image-umstieg.sh`).

1. In GitHub im Pull Request des Meilensteins nach `main` warten, bis alle Prüfungen grün sind. Erst dann gibt es
   das Image `ghcr.io/0le-292/taskroom:m8`.
2. In Portainer den Stack `taskroom` → **Editor** öffnen und beim App-Image `:m6` durch `:m8` ersetzen (siehe
   [`deploy/stack.yml`](../deploy/stack.yml)). **Update the stack** wählen und **Re-pull image** einschalten.
   Bei späteren Ständen von M8 reicht ein Update mit **Re-pull image**.
3. Warten, bis `taskroom` wieder **healthy** zeigt. Die Daten bleiben im Volume. Wird es nicht **healthy** oder
   fehlen Tasks: nichts weiter ändern und Bescheid sagen. Der Rückweg ist `:m6` im Stack: Tasks, Projects und
   Boards gehen dort im alten Aussehen normal weiter. Symbole und die zwei neuen Farben sind nur nicht zu sehen und nach
   dem nächsten Wechsel auf `:m8` wieder da.
   Mit dem Rückweg von M9 auf `:m8` bleiben Tasks nutzbar. TEPs und ihr Verlauf bleiben gespeichert,
   sind aber unsichtbar. Beim Abhaken einer wiederkehrenden Task entsteht unter M8 keine Folgetask.
   Auch nach dem Wechsel zurück auf M9 wird sie nicht nachträglich angelegt.

4. **Taskroom auf jedem Gerät neu laden**, am iPhone die App ganz schließen und neu öffnen. Eine noch offene
   Seite arbeitet sonst mit der alten Fassung weiter. Ab M7 holt sich die iPhone-App eine neue Fassung selbst.
5. **Erst jetzt die iPhone-App** installieren, falls es eine neue App-Datei gibt: [Anleitung](../ios/README.md).

**Welcher Stand läuft?** In der Root-Shell:

```sh
docker inspect taskroom --format '{{index .Config.Labels "org.opencontainers.image.revision"}}'
```

Das ist der Commit auf GitHub, aus dem das Image gebaut wurde.

## 6. iPhone mit NextDNS

Am iPhone läuft ein NextDNS-Profil als Werbefilter. Es beantwortet auch Namen wie
`taskroom.taileef138.ts.net` – und kennt sie nicht. Folge: „Safari kann die Seite nicht öffnen, da der Server
nicht gefunden wurde“, obwohl Tailscale verbunden ist. Lösung (entschieden am 13.12.2026), das Profil bleibt:

1. **Tailnet-Adresse nachsehen:** Tailscale-Verwaltung → Machines → `taskroom` → die Adresse, die mit `100.`
   beginnt.
2. **NextDNS:** my.nextdns.io → dein Profil → **Settings** → **Rewrites** → Domain
   `taskroom.taileef138.ts.net`, Antwort die Adresse aus Schritt 1.
3. **Tailscale-App am iPhone:** Einstellungen (Profilbild) → **VPN On Demand** einschalten, bei **Wi-Fi** und
   **Cellular** jeweils **Do Nothing** wählen (nicht „Always“, sonst ist Tailscale dauerhaft an), dann
   **Detect MagicDNS hostnames** einschalten. Der Schalter erscheint erst mit „Do Nothing“.
4. **Prüfen:** Tailscale ausschalten, Taskroom vom Home-Bildschirm öffnen. Klappt es nicht, Tailscale von
   Hand einschalten; der Rewrite aus Schritt 2 wirkt trotzdem.

Beim Öffnen der iPhone-App geht Tailscale nur im WLAN von selbst an (beobachtet am 28.12.2026). Im Mobilfunk von Hand
einschalten; der Knopf **Open Tailscale** in der App führt hin.

Ändert sich die Tailnet-Adresse (etwa nach dem Löschen von `taskroom_ts_state`), Schritt 2 wiederholen. Für jeden
weiteren Tailnet-Dienst, den du am iPhone brauchst, einen eigenen Rewrite anlegen.

## 7. Sicherung und Wiederherstellung

Jede Nacht um **03:25** hält das Skript `taskroom-sicherung` die App einige Sekunden an, kopiert das Volume
`taskroom_pb_data` in einen neuen **Stand** und startet die App wieder. So ist jeder Stand in sich stimmig, nie
eine Kopie der laufenden Datenbank. Der bestehende Backrest-Plan nimmt die fertigen Stände mit nach extern.

| | |
|---|---|
| Skript, Cron, Login-Hinweis | [`deploy/backup/`](../deploy/backup/), auf dem Thin Client unter `/usr/local/sbin/taskroom-sicherung`, `/etc/cron.d/taskroom-sicherung`, `/etc/profile.d/taskroom-sicherung-hinweis.sh` |
| Stände | `/srv/sicherung/taskroom/staende/<JJJJ-MM-TTThhmmssZ>/` (zweite NVMe), Zeit in UTC; während des Schreibens mit `.partial` am Ende |
| Inhalt eines Stands | `pb_data/` (Kopie), `MANIFEST.sha256` (Prüfsumme jeder Datei), `INVENTAR.txt` (Rechte, Eigentümer), `INFO` (Container, Image, Zeiten) |
| Aufräumen | die 14 neuesten Stände, dazu je Kalenderwoche der neueste für die 8 neuesten Wochen; nur bei erfolgreichem Lauf |
| Status | `/var/lib/taskroom-sicherung/taskroom.status`; beim SSH-Login eine Zeile `Taskroom-Sicherung: ok …` oder `WARNUNG …`. War die App am Ende des letzten Laufs aus, endet die Zeile mit `Taskroom war zuletzt aus` |
| Protokoll | `journalctl -t taskroom-sicherung` |

Das Verfahren ist das von Life OS (dort seit dem 14.11.2026 jede Nacht um 03:15 im Einsatz), mit eigenem Namen,
eigener Sperre und eigener Statusdatei. Life OS bleibt unberührt.

### 7.1 Messung (erledigt am 22.12.2026)

| | |
|---|---|
| Backrest | Portainer-Stack, Container `backrest`, läuft als root, Zeitzone Europe/Berlin |
| Nächtlicher Plan nach extern | täglich **03:30**, also fünf Minuten nach der Taskroom-Sicherung; er nimmt den frischen Stand mit |
| Für Taskroom wichtiger Pfad im Plan | `/quelle/docker-volumes` |
| Sicherungsplatte | `/srv/sicherung` heißt im Container **`/repos`**, beschreibbar; steht bisher nicht im Plan |
| Laufende Datenbank | Über `/quelle/docker-volumes` geht das Volume `taskroom_pb_data` schon nach extern, aber als Kopie der laufenden Datenbank. Sie kann in sich unstimmig sein und ersetzt die Stände nicht. |

**In Backrest gelten immer die Pfade aus dem Container** (`/repos/…`), auf dem Thin Client die Pfade des Hosts
(`/srv/sicherung/…`). Der Stack von Backrest bleibt, wie er ist.

### 7.2 Einrichten (nach Freigabe)

Root-Shell, nicht zwischen 03:00 und 04:30. Der Block lädt die drei Dateien eines festen Commits, vergleicht die
Prüfsummen, richtet sie ein und macht den ersten Stand. Taskroom ist dabei einige Sekunden nicht erreichbar. Beim
ersten Fehler hält er an. **Schon eingerichtet?** Dann den Block nach jeder Änderung an den drei Dateien noch
einmal ausführen, zuletzt nötig für die Fassung aus M4 (#45): Sie holt einen gescheiterten Start der App nach.
Vorher in Portainer nachsehen, ob `taskroom` läuft, und den Container sonst starten: Ist er beim ersten Lauf der
neuen Fassung aus, gilt er als von Hand angehalten und bleibt aus.

```sh
( set -e
cd "$(mktemp -d)"
U=https://raw.githubusercontent.com/0le-292/taskroom/ecbf9eea266c3afc372ecbee4f07c641f2a85ff9/deploy/backup
for f in taskroom-sicherung.sh taskroom-sicherung.cron taskroom-sicherung-hinweis.sh; do curl -fsSLO "$U/$f"; done
sha256sum -c <<'SUMMEN'
2be7abbfcd52c369c6191b07abfcde39c7320ae6e2817d73070b79a91e48d8d7  taskroom-sicherung.sh
b78d9b51f8b783fa178667c5543e621f70a3d8b1eb791c199195d249ba2f61d1  taskroom-sicherung.cron
ccd2ed8f299b7a7745edeb9df52bfdebebb5e07bdcfd93d878e3ad3e816a886a  taskroom-sicherung-hinweis.sh
SUMMEN
install -o root -g root -m 0755 taskroom-sicherung.sh /usr/local/sbin/taskroom-sicherung
install -o root -g root -m 0644 taskroom-sicherung.cron /etc/cron.d/taskroom-sicherung
install -o root -g root -m 0644 taskroom-sicherung-hinweis.sh /etc/profile.d/taskroom-sicherung-hinweis.sh
taskroom-sicherung sichern
S=$(ls -1d /srv/sicherung/taskroom/staende/*Z | tail -n 1)
taskroom-sicherung pruefen "$S" "$S/pb_data"
docker ps --filter name=taskroom --format '{{.Names}}  {{.Status}}'
echo FERTIG )
```

Erwartet: dreimal `OK`, `gelungen: …`, `gleich: …`, `taskroom` **healthy**, zuletzt `FERTIG`. Fehlt `FERTIG`:
nichts weiter tun und die Ausgabe schicken. Der Dateiname unter `/etc/cron.d/` hat bewusst keinen Punkt, sonst
übergeht Cron die Datei.

### 7.3 Sicherung von Hand

Für den ersten Probelauf und vor riskanten Änderungen. Taskroom ist dabei einige Sekunden nicht erreichbar;
in der Zeit nichts erfassen.

```sh
taskroom-sicherung sichern; echo "exit=$?"
cat /var/lib/taskroom-sicherung/taskroom.status
ls -l /srv/sicherung/taskroom/staende/
S=$(ls -1d /srv/sicherung/taskroom/staende/*Z | tail -n 1); echo "S=$S"
taskroom-sicherung pruefen "$S" "$S/pb_data"; echo "exit=$?"
docker ps -a --filter name=taskroom --format '{{.Names}}  {{.Status}}'
```

Erwartet: zweimal `exit=0`, Status `ergebnis=ok`, ein neuer Stand ohne `.partial`, `taskroom` wieder
**healthy**, `taskroom-tailscale` nicht neu gestartet. Ohne `--rotieren` räumt der Lauf von Hand nichts auf.

Bricht ein Lauf ab, startet das Skript die App trotzdem wieder und meldet den Fehler im Status. Aus bleibt sie nur,
wenn dieser Start scheitert oder genau in diesen Sekunden der Strom ausfällt. Dann in Portainer den Container
`taskroom` starten; sonst holt es der nächste Lauf nach, bis ein Start gelungen ist. Solange das nicht klappt, meldet
jeder Lauf den Fehler und macht keinen neuen Stand. Hast du die App selbst angehalten, bleibt sie aus; die Sicherung
läuft trotzdem.

Ein liegen gebliebener `.partial`-Ordner ist unvollständig: nicht verwenden, nach dem Lesen des Protokolls löschen.

### 7.4 Backrest: zusätzlicher Pfad im bestehenden Plan

Erst nach 7.2, damit der Ordner schon da ist. Kein zweiter Plan. In Backrest den nächtlichen Plan öffnen:

1. Unter **Paths** hinzufügen: `/repos/taskroom/staende`
2. Unter **Excludes** hinzufügen: `/repos/taskroom/staende/*.partial` (halbfertige Stände nie hochladen).
3. Speichern. Der nächste Lauf um 03:30 nimmt den Ordner mit; wer nicht warten will: **Backup now**.

**Erst nach bestandener Probe (7.5)** unter **Excludes** zusätzlich `/quelle/docker-volumes/taskroom_pb_data`
eintragen. Dann wandern nur noch die geprüften Stände nach extern, nicht mehr die laufende Datenbank. Bis dahin
bleibt sie als Notnagel drin.

### 7.5 Probe-Wiederherstellung

Weist nach, dass aus Backrest wieder genau dieselben Tasks werden. Die laufende Version `taskroom` wird dabei
nie angefasst: Der Stand landet in einem Probeordner und startet in einem eigenen Probe-Container ohne
Tailnet-Knoten. Durchgeführt wird sie mit der M3-Abnahme.

**1. Testdaten (abends, in der echten App):** eine Task `Probe Sicherung <Datum>` mit einer Note, einer
Checklist mit drei Punkten (einer abgehakt) und einem Progress update. Texte notieren. **Nach der
M3-Abnahme entfällt das:** Dann ist „Umzug planen“ aus der [Klickliste](abnahme/m3.md) die Probe-Task, mit vier
Punkten statt drei.

**2. Eine Nacht warten.** Am nächsten Morgen hat die Sicherung um 03:25 einen Stand mit der Task gemacht und
Backrest ihn nach extern gebracht. Prüfen: SSH-Login zeigt `Taskroom-Sicherung: ok`, Backrest zeigt einen
grünen Lauf um 03:30. (Eilt es: 7.3 und in Backrest **Backup now**.)

**3. Stand aus Backrest holen:** Backrest → Plan → neuester Snapshot → **Browse** → Ordner
`/repos/taskroom/staende/` → den neuesten Stand wählen und seinen Namen notieren (etwa `2026-12-21T022500Z`) →
**Restore to path** mit Ziel `/repos/taskroom-probe/backrest`. Auf dem Thin Client liegt er danach unter
`/srv/sicherung/taskroom-probe/backrest`. Warten, bis die Wiederherstellung fertig ist.

**4. Prüfen, dass Byte für Byte dasselbe zurückkam.** Root-Shell:

```sh
STAND=<Name des Stands aus Schritt 3>
L=/srv/sicherung/taskroom/staende/$STAND; ls -d "$L"
R=$(find /srv/sicherung/taskroom-probe/backrest -name MANIFEST.sha256 -printf '%h\n'); echo "R=$R"
taskroom-sicherung pruefen "$L" "$R/pb_data"; echo "exit=$?"
```

Erwartet: `ls` zeigt den lokalen Stand, genau ein Pfad bei `R=`, `gleich: …` und `exit=0`. Je nach
Backrest-Version liegt der Stand direkt im Ziel oder in einem Unterordner; `find` findet ihn in beiden Fällen.
Ist der lokale Stand schon aufgeräumt, den neueren Stand wählen.
**Anhalten** bei mehreren Pfaden oder `verschieden`: Ausgabe schicken. Weicht nur das Inventar ab (Eigentümer
oder Rechte), das Manifest aber nicht, hat Backrest die Dateien als anderer Benutzer zurückgeschrieben; die
Inhalte sind dann gleich, die Ausgabe trotzdem schicken.

**5. Probe-Container starten** – auf einer Kopie, damit der zurückgeholte Stand unverändert bleibt; dasselbe
Image wie die laufende App, nur auf dem Thin Client selbst erreichbar (`127.0.0.1:18090`):

```sh
cp -a "$R/pb_data" /srv/sicherung/taskroom-probe/pb_data
chown -R 10001:10001 /srv/sicherung/taskroom-probe/pb_data
IMG=$(docker inspect taskroom --format '{{.Image}}'); echo "IMG=$IMG"
docker run -d --name taskroom-probe -p 127.0.0.1:18090:8090 \
  -v /srv/sicherung/taskroom-probe/pb_data:/app/pb_data "$IMG"
sleep 20; curl -fsS http://127.0.0.1:18090/api/health; echo
docker ps -a --filter name=taskroom --format '{{.Names}}  {{.Status}}'
```

Erwartet: eine Antwort mit `"code":200`, `taskroom-probe` **Up**, `taskroom` und `taskroom-tailscale`
unverändert (Laufzeit nicht zurückgesetzt). Der Probe-Container hat keinen eigenen Gesundheitscheck; der steht
nur im Stack.

**6. Ansehen:** Am PC oder Mac (Terminal) eine zweite Verbindung öffnen, die den Probe-Container durchreicht, und offen lassen:

```sh
ssh -L 18090:127.0.0.1:18090 <Benutzer>@<Adresse des Thin Client>
```

Im Browser **http://localhost:18090** öffnen, mit deinem Nutzer anmelden. Die Probe-Task aus Schritt 1
ist da, mit derselben Note, denselben Checklist-Punkten (derselbe abgehakt) und demselben Progress update; die
übrigen Tasks sehen aus wie in der echten App zum Zeitpunkt der Sicherung. In der Probe nichts ändern.

**7. Aufräumen:**

```sh
docker rm -f taskroom-probe
rm -rf /srv/sicherung/taskroom-probe
```

SSH-Verbindung aus Schritt 6 schließen. Die Probe-Task aus Schritt 1 in der echten App in den Trash legen;
nach 30 Tagen verschwindet sie von selbst.

## 8. Vor dem echten Einsatz

- **Festes Image per Digest:** Für die Testversion reicht `:m8`. Vor dem echten Einsatz wird der Stack
  auf ein festes Image umgestellt.

### Symbole und Logos der Projects

Beim Bau erzeugt Vite die Dateien unter `/symbols/` aus `lucide-static` (ISC, Lizenztext unter
`/symbols/LICENSE.txt`) und `simple-icons` (CC0). Die App lädt sie vom eigenen Server.
Die Logos dienen nur der Kennzeichnung eigener Projects und bleiben einfarbig und in ihrer Form unverändert.
Markenrechte liegen bei den jeweiligen Inhabern. Für einzelne Logos können eigene Lizenzen und Richtlinien
gelten, auch wenn Angaben fehlen. Vor der Nutzung und regelmäßig danach die Hinweise bei
[Simple Icons](https://simpleicons.org/) und den [Markenhinweis](https://github.com/simple-icons/simple-icons/blob/16.42.0/DISCLAIMER.md) prüfen.
