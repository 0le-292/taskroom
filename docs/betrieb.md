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

## 7. Nach der M2-Abnahme

- **Sicherung und Wiederherstellung:** kommen mit M3 (Issue M3.7, Spec Stories 20–22). Bis dahin liegen
  die Daten nur im Volume `taskroom_pb_data`.
- **Festes Image per Digest:** Für die Testversion reicht `:m2`. Vor dem echten Einsatz wird der Stack
  auf ein festes Image umgestellt.
