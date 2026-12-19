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
und Image-Starttests, bevor sie das Image veröffentlicht. Für die M2-Abnahme wird die volle Kette
auf `m2` gestartet (Abschnitt 5). Sie veröffentlicht das geprüfte Image als `:m2` und mit einem
festen Tag `:sha-<Commit>`. Bei einem Pull Request nach `main` startet die Kette automatisch und
verwendet dessen Quellbranch für den Tag.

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

**Anlegen** (16 Beispiel-Tasks und drei Projects):

```sh
docker exec taskroom /app/taskroom sample add '<deine E-Mail>'
```

In **Work**, **Personal** und **Side projects** gibt es je ein Beispielprojekt. In der Inbox stehen
je eine Task aus **Work** und **Side projects** und zwei aus **Personal**.
Dazu kommen eine wartende Task, „Datensicherung testen“ mit Rückkehrtag morgen
(Europe/Berlin, gerechnet ab dem Anlegen) und „Alte Telefonrechnung ablegen“, die vor zehn Tagen
erledigt wurde und unter **All done** steht. Die acht Beispiele aus M1 gehören weiterhin zum Satz.
„Umzug planen“ ist morgen fällig und hat eine Note, drei Checklist-Punkte (einer abgehakt) und
ein Progress update. „Wocheneinkauf erledigen“ hat nur einen Titel.
Erneutes Anlegen ergänzt fehlende Beispiele und belässt vorhandene Beispiele in ihrem aktuellen Zustand.

**Entfernen** nach der Abnahme:

```sh
docker exec taskroom /app/taskroom sample remove '<deine E-Mail>'
```

Das entfernt die Beispiel-Tasks endgültig, auch wenn du sie umbenannt, erledigt oder in den Trash
gelegt hast. Eigene Tasks bleiben erhalten. Ein Beispielprojekt wird entfernt, wenn nach dem
Aufräumen keine Task mehr darauf verweist. Bei Bedarf kannst du eigene Test-Tasks in der App in den
Trash legen; nach 30 Tagen werden sie automatisch entfernt.

## 5. Aktualisieren

1. Für die M2-Abnahme nach dem Merge des Vorbereitungs-PRs in GitHub **Actions** → **Volle Kette** →
   **Run workflow** öffnen, Branch `m2` wählen und den Lauf starten. Warten, bis er grün ist und
   `ghcr.io/0le-292/taskroom:m2` veröffentlicht wurde.
2. In Portainer den vorhandenen Stack `taskroom` → **Editor** öffnen und das App-Image von
   `ghcr.io/0le-292/taskroom:m1` auf `ghcr.io/0le-292/taskroom:m2` ändern (siehe
   [`deploy/stack.yml`](../deploy/stack.yml)). **Update the stack** wählen und **Re-pull image** einschalten.
   Bei späteren Aktualisierungen von M2 reicht ein Update mit **Re-pull image**.
3. Warten, bis `taskroom` wieder **healthy** zeigt. Die Daten bleiben im Volume.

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
| Status | `/var/lib/taskroom-sicherung/taskroom.status`; beim SSH-Login eine Zeile `Taskroom-Sicherung: ok …` oder `WARNUNG …` |
| Protokoll | `journalctl -t taskroom-sicherung` |

Das Verfahren ist das von Life OS (dort seit dem 14.11.2026 jede Nacht um 03:15 im Einsatz), mit eigenem Namen,
eigener Sperre und eigener Statusdatei. Life OS bleibt unberührt.

### 7.1 Messung (nur lesen)

Zeigt, wie Backrest läuft und was der bestehende Plan sichert. Nicht zwischen 03:00 und 04:30 ausführen.
Root-Shell:

```sh
date; timedatectl show -p Timezone --value
findmnt /srv/sicherung; df -h /srv/sicherung
ls -la /srv/sicherung/
docker ps -a --format '{{.Names}}  {{.Image}}  {{.Status}}' | grep -i -E 'backrest|taskroom'
systemctl list-units --all --no-pager | grep -i backrest
ls -ld /etc/backrest /root/.config/backrest /home/*/.config/backrest 2>&1
du -sh /var/lib/docker/volumes/taskroom_pb_data/_data
docker inspect taskroom --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{"\n"}}{{end}}'
ls -l /usr/local/sbin/taskroom-sicherung /etc/cron.d/taskroom-sicherung 2>&1
```

Ist Backrest ein Container: seinen Namen aus der Ausgabe für `B=` einsetzen und zusätzlich:

```sh
B=<Name des Backrest-Containers>
docker inspect "$B" --format 'User={{.Config.User}}{{"\n"}}{{range .Mounts}}{{.Source}} -> {{.Destination}} rw={{.RW}}{{"\n"}}{{end}}'
docker inspect "$B" --format '{{range .Config.Env}}{{println .}}{{end}}' | grep -E '^(BACKREST_CONFIG|BACKREST_DATA|TZ)='
```

Dann die Pläne auslesen. `C=` ist der Pfad der `config.json` von Backrest auf dem Thin Client (bei einem
Container: der Ordner auf dem Host, der auf `BACKREST_CONFIG` zeigt). Gibt keine Passwörter und keine
Zugangsdaten aus:

```sh
C=<Pfad der config.json>
python3 - "$C" <<'EOF'
import json,re,sys
c=json.load(open(sys.argv[1]))
for r in c.get("repos",[]):
    print("REPO",r.get("id"),re.sub(r"//[^@/]*@","//***@",r.get("uri","")),"prune:",json.dumps(r.get("prunePolicy")),"check:",json.dumps(r.get("checkPolicy")))
for p in c.get("plans",[]):
    print("PLAN",p.get("id"),"repo:",p.get("repo"))
    print("  paths:",p.get("paths"))
    print("  excludes:",p.get("excludes"),p.get("iexcludes"))
    print("  schedule:",json.dumps(p.get("schedule")))
    print("  retention:",json.dumps(p.get("retention")))
    print("  hooks:",[h.get("conditions") for h in p.get("hooks",[])])
EOF
```

Fehlt `python3` auf dem Thin Client: stattdessen den Plan in der Backrest-Oberfläche öffnen und Pfade,
Excludes, Zeitplan, Aufbewahrung und Hooks abschreiben (keine Passwörter).

Dazu aus der Backrest-Oberfläche Zeitpunkt und Ergebnis des letzten Laufs dieses Plans. Alle Ausgaben an Claude
schicken. Claude bewertet daraus vor dem Einrichten:

- **Reihenfolge:** Läuft der Plan nach 03:25, nimmt er den frischen Stand mit (außer Haus höchstens gut einen
  Tag alt). Läuft er früher, verschiebt Claude die Uhrzeit in der Cron-Datei; der gemeinsame Backrest-Plan
  bleibt, wie er ist.
- **Lesen:** Läuft Backrest als Container, muss `/srv/sicherung` eingehängt sein, und zwar für einen Benutzer,
  der die Stände lesen kann (sie gehören root, Modus 0700). Leeres `User=` oder `root` passt.
- **Schreiben für die Probe:** Ist `/srv/sicherung` nur lesend eingehängt (`rw=false`), braucht die
  Probe-Wiederherstellung (7.5) ein anderes, beschreibbares Ziel. Claude nennt es dann.
- **Umfang:** Sichert der Plan schon ganz `/srv/sicherung`, ist kein neuer Pfad nötig (7.4).

### 7.2 Einrichten (nach Freigabe)

Erst nach der Messung und der Freigabe. `<Commit>` und die erwarteten Prüfsummen nennt Claude in der Freigabe;
das Repo ist öffentlich, der Thin Client lädt die Dateien direkt von GitHub. Root-Shell:

```sh
cd /root
for f in taskroom-sicherung.sh taskroom-sicherung.cron taskroom-sicherung-hinweis.sh; do
  curl -fsSLO "https://raw.githubusercontent.com/0le-292/taskroom/<Commit>/deploy/backup/$f"
done
sha256sum taskroom-sicherung.sh taskroom-sicherung.cron taskroom-sicherung-hinweis.sh
```

**Anhalten**, wenn eine Prüfsumme von der Freigabe abweicht. Sonst:

```sh
install -o root -g root -m 0755 taskroom-sicherung.sh /usr/local/sbin/taskroom-sicherung
install -o root -g root -m 0644 taskroom-sicherung.cron /etc/cron.d/taskroom-sicherung
install -o root -g root -m 0644 taskroom-sicherung-hinweis.sh /etc/profile.d/taskroom-sicherung-hinweis.sh
rm -v taskroom-sicherung.sh taskroom-sicherung.cron taskroom-sicherung-hinweis.sh
```

Der Dateiname unter `/etc/cron.d/` hat bewusst keinen Punkt, sonst übergeht Cron die Datei.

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

Bricht ein Lauf ab, startet das Skript die App trotzdem wieder und meldet den Fehler im Status. Ein liegen
gebliebener `.partial`-Ordner ist unvollständig: nicht verwenden, nach dem Lesen des Protokolls löschen.

### 7.4 Backrest: zusätzlicher Pfad im bestehenden Plan

Kein zweiter Plan. In der Backrest-Oberfläche den Plan öffnen, der Life OS sichert (aus der Messung):

1. Unter **Paths** hinzufügen: `/srv/sicherung/taskroom/staende`
2. Unter **Excludes** hinzufügen (falls noch nicht da): `*.partial` (halbfertige Stände nie hochladen).
3. Speichern, dann einmal **Backup now** und warten, bis der Lauf grün ist.

Nur die Stände wandern nach extern, nie das Volume `taskroom_pb_data` selbst. Steht das Volume schon im Plan:
Bescheid sagen, es gehört dort heraus.

Sichert der Plan schon ganz `/srv/sicherung`, entfällt Schritt 1. Dann unter **Excludes** zusätzlich
`/srv/sicherung/taskroom-probe` eintragen, damit die Probe aus 7.5 nie nach extern wandert.

### 7.5 Probe-Wiederherstellung

Weist nach, dass aus Backrest wieder genau dieselben Tasks werden. Die laufende Version `taskroom` wird dabei
nie angefasst: Der Stand landet in einem Probeordner und startet in einem eigenen Probe-Container ohne
Tailnet-Knoten. Durchgeführt wird sie mit der M3-Abnahme.

**1. Testdaten (abends, in der echten App):** eine Task `Probe Sicherung <Datum>` mit einer Note, einer
Checklist mit drei Punkten (einer abgehakt) und einem Progress update. Texte notieren.

**2. Eine Nacht warten.** Am nächsten Morgen hat die Sicherung um 03:25 einen Stand mit der Task gemacht und
Backrest ihn nach extern gebracht. Prüfen: SSH-Login zeigt `Taskroom-Sicherung: ok`, Backrest zeigt einen
grünen Lauf nach 03:25. (Eilt es: 7.3 und in Backrest **Backup now**.)

**3. Stand aus Backrest holen:** Backrest → Plan → neuester Snapshot → **Browse** → Ordner
`/srv/sicherung/taskroom/staende/` → den neuesten Stand wählen und seinen Namen notieren (etwa
`2026-12-21T022500Z`) → **Restore to path** mit Ziel `/srv/sicherung/taskroom-probe/backrest`. Läuft Backrest
als Container, gilt das Ziel, das Claude nach der Messung nennt. Warten, bis die Wiederherstellung fertig ist.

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

**6. Ansehen:** Am PC eine zweite Verbindung öffnen, die den Probe-Container durchreicht, und offen lassen:

```sh
ssh -L 18090:127.0.0.1:18090 <Benutzer>@<Adresse des Thin Client>
```

Im Browser **http://localhost:18090** öffnen, mit deinem Nutzer anmelden. Die Task `Probe Sicherung <Datum>`
ist da, mit derselben Note, denselben drei Checklist-Punkten (derselbe abgehakt) und demselben Progress update;
die übrigen Tasks sehen aus wie in der echten App zum Zeitpunkt der Sicherung. In der Probe nichts ändern.

**7. Aufräumen:**

```sh
docker rm -f taskroom-probe
rm -rf /srv/sicherung/taskroom-probe
```

SSH-Verbindung aus Schritt 6 schließen. Die Task `Probe Sicherung <Datum>` in der echten App in den Trash legen;
nach 30 Tagen verschwindet sie von selbst.

## 8. Vor dem echten Einsatz

- **Festes Image per Digest:** Für die Testversion reicht `:m2`. Vor dem echten Einsatz wird der Stack
  auf ein festes Image umgestellt.
