# iPhone-App (M7) – PROTOTYP

Klärt am echten iPhone die offenen Fragen aus [#68](https://github.com/0le-292/taskroom/issues/68), bevor die App
richtig gebaut wird. Kein fertiges Aussehen. Grundsatz: [ADR 0005](../docs/adr/0005-iphone-app-ist-eine-huelle.md),
Ziel: [Spec M7](../docs/specs/m7-iphone-app.md).

**Noch vorläufig:** Oben in der App steht eine Prototyp-Zeile. Das Widget stellt seine Listen selbst zusammen; in der
fertigen App liefert sie der Server. Das Aussehen des Widgets entspricht schon DESIGN.md 9.1.

## Ausprobieren

Vorher in SideStore nachsehen: Ein App-Platz muss frei sein, dazu **zwei App IDs** (App und Widget).

1. **Laden:** am iPhone in Safari bei GitHub anmelden, den neuesten grünen Lauf unter
   [Actions → iPhone-App](https://github.com/0le-292/taskroom/actions/workflows/iphone-app.yml) (Branch `m7`) öffnen,
   ganz unten bei **Artifacts** auf **Taskroom.ipa** tippen.
2. **Installieren:** LocalDevVPN einschalten, in SideStore unter **My Apps** auf **+**, `Taskroom.ipa` wählen. Fragt
   SideStore nach **App Extensions**: **behalten**. Nicht in LiveContainer installieren.
3. **Zurück zu Tailscale:** LocalDevVPN ausschalten, die Tailscale-App öffnen, einmal verbinden und nachsehen, ob
   **VPN On Demand** noch eingeschaltet ist ([Betrieb, Abschnitt 6](../docs/betrieb.md)). Das iPhone lässt immer nur ein
   VPN zu, das andere wird dabei womöglich abgewählt. Steht es nicht mehr auf „ein“: bitte melden, das ist ein Ergebnis.
4. **Anmelden:** Taskroom öffnen und anmelden. Danach auf dem Home-Bildschirm das mittlere Taskroom-Widget hinzufügen.
   Es zeigt
   **Today**; über langes Drücken → **Edit Widget** lassen sich Inhalt (Today, Inbox) und Area wählen.
5. **Tippen:** eine Task im Widget antippen. Es muss genau diese Task aufgehen.
6. **Liegen lassen:** Taskroom schließen (nach oben wegwischen), Tailscale trennen. Das iPhone einige Stunden normal
   benutzen, im WLAN und unterwegs. **Tailscale muss aus bleiben:** Das Widget lädt nur, wenn Tailscale schon an ist, und
   weckt es nie (Nutzer 25.12.2026). Solange zeigt es den letzten Stand, nach einer Stunde mit „as of“.
   **Danach im Mobilfunk:** WLAN aus, Taskroom öffnen. Verbindet sich Tailscale von selbst, und ist das Widget danach
   frisch?
7. **Ergebnis schicken:** Taskroom öffnen, oben auf die Prototyp-Zeile tippen, **Copy report**, in den Chat einfügen.
   Der Bericht enthält keine Zugangsdaten, keine Task-Titel und keine Team-Kennung.
8. **Verlängern:** am nächsten Tag in SideStore verlängern (danach wieder Schritt 3), prüfen, ob Anmeldung und Widget
   noch da sind, und den Bericht noch einmal schicken.

## Den Bericht lesen

| Zeile | Beantwortet |
|---|---|
| `Shared storage: ok`, `Widget sees session: yes` | Frage 1: App und Widget teilen ihren Speicher |
| `Protected storage` (App und Widget) | ob die Anmeldung geschützt weitergegeben werden kann; bei `error` springt nur im Prototyp eine Datei ein |
| `Widget log` mit `app closed` | je Lauf: Zeit, Ergebnis, Versuche, Dauer, WLAN oder Mobilfunk, VPN vorher → nachher |
| `skipped` | Tailscale war aus, das Widget hat nichts angefragt. Das ist der Normalfall, kein Fehler |
| `needs connection` | iOS wartet auf eine Verbindung wie VPN On Demand, sie kam aber nicht zustande |
| `name: tailnet address` | NextDNS kennt den Namen, es fehlte nur Tailscale; `name: error` oder `no answer`: der Name wurde nicht gefunden |
| `App starts` | dasselbe beim Öffnen der App, zum Vergleich mit dem Widget |
| `other VPN` | LocalDevVPN war noch an |
| `Signed until` | ob die App das Ablaufdatum kennt (für den Hinweis zwei Tage vorher) |

## Bau und Prüfung

Läuft auf GitHub (`.github/workflows/iphone-app.yml`), nicht in der Cloud-Sitzung und nicht in Codex: Beide haben keinen
Mac. `bauen.sh` erzeugt die App-Datei, `pruefen.sh` bedient App und Widget im Simulator. SideStore, Tailscale und das
Verlängern gibt es im Simulator nicht.
