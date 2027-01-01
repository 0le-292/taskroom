# iPhone-App

Zeigt Taskroom in einer eigenen App und bringt das Widget für den Home-Bildschirm mit. Grundsatz:
[ADR 0005](../docs/adr/0005-iphone-app-ist-eine-huelle.md), Ziel: [Spec M7](../docs/specs/m7-iphone-app.md), Aussehen:
[DESIGN.md 9.1 und 9.2](../docs/design/DESIGN.md).

**Für M9 einmal neu installieren:** Der Widget-Inhalt **Inbox + TEPs** steckt in der App. Vorhandene Widgets behalten ihre Einstellung.

Neu installiert wird nur, wenn sich App oder Widget ändern. Eine neue Fassung von Taskroom selbst erscheint von allein.
**Reihenfolge, wenn beides neu ist:** zuerst den Server einspielen, dann die App. Das Widget braucht den passenden Server.

## Installieren

Vorher in SideStore nachsehen: Ein App-Platz muss frei sein, dazu **zwei App IDs** (App und Widget). Liegt schon eine
ältere Taskroom-App auf dem iPhone, einfach darüber installieren. Sie braucht keinen zweiten Platz.

1. **Laden:** am iPhone in Safari bei GitHub anmelden, den neuesten grünen Lauf unter
   [Actions → iPhone-App](https://github.com/0le-292/taskroom/actions/workflows/iphone-app.yml) öffnen, ganz unten bei
   **Artifacts** auf **Taskroom.ipa** tippen. Die Datei bleibt dort 30 Tage.
2. **Installieren:** LocalDevVPN einschalten, in SideStore unter **My Apps** auf **+**, `Taskroom.ipa` wählen. Fragt
   SideStore nach **App Extensions**: **behalten**, sonst fehlt das Widget. Nicht in LiveContainer installieren.
3. **Zurück zu Tailscale:** LocalDevVPN ausschalten, die Tailscale-App öffnen, verbinden und nachsehen, ob
   **VPN On Demand** noch eingeschaltet ist ([Betrieb, Abschnitt 6](../docs/betrieb.md)). Das iPhone lässt immer nur ein
   VPN zu.
4. **Anmelden:** Taskroom öffnen und anmelden.
5. **Widget:** auf dem Home-Bildschirm lange auf eine freie Stelle drücken, **Edit → Add Widget → Taskroom**. Es gibt klein,
   mittel und groß. Über langes Drücken → **Edit Widget** lassen sich Inhalt (Today, Inbox, Inbox + TEPs) und Area
   wählen. Die Area engt nur die Tasks ein, TEPs stehen immer da.

**Mit iLoader statt SideStore:** geht genauso, am Computer über Kabel. Über die vorhandene App installieren, nicht vorher
löschen. Danach Taskroom einmal öffnen, damit das Widget die Anmeldung bekommt, auch nach einem Wechsel zwischen beiden.

**Aussehen und Symbol:** Hell oder dunkel und die Akzentfarbe stellst du in Taskroom unter **Settings** ein, das Widget übernimmt
beides. Dort steht in der App auch **App icon** mit zwei Symbolen für den Home-Bildschirm, ihre Farbe folgt der
Akzentfarbe. iOS bestätigt jeden Wechsel mit einem eigenen Hinweis, auch beim Wechsel der Akzentfarbe.
**App icon appearance** bestimmt, ob das Symbol dem Home-Bildschirm folgt (**Automatic**) oder immer dunkel ist (**Always dark**). Den
Home-Bildschirm stellt man dort um: lange auf eine freie Stelle drücken, **Edit → Customize**.

## Verlängern

Die App läuft sieben Tage. Zum Verlängern LocalDevVPN einschalten, in SideStore bei Taskroom auf die Restlaufzeit tippen und
danach wieder Schritt 3. Ist die App schon abgelaufen, geht das genauso.

Die App erinnert nicht daran (Nutzer 28.12.2026). Die Restlaufzeit steht in SideStore. Mit iLoader installiert gilt: spätestens
nach sieben Tagen dieselbe App-Datei noch einmal darüber installieren.

## Wenn etwas nicht stimmt

| Beobachtung | Bedeutung |
|---|---|
| „as of 14:05“ im Widget | So alt ist der gezeigte Stand. Das Widget lädt nur, wenn Tailscale schon an ist, und schaltet es nie ein. Taskroom kurz öffnen frischt es auf. |
| „Open Taskroom to sign in“ | Die Anmeldung gilt nicht mehr. Taskroom öffnen und anmelden. |
| „No access to Taskroom. Install the app again.“ | App und Widget haben beim Installieren keinen gemeinsamen Speicher bekommen. Noch einmal darüber installieren und das Widget (App Extension) behalten. |
| „Can’t reach Taskroom“ | Taskroom antwortet nicht. **Open Tailscale** öffnet die Tailscale-App; nach der Rückkehr versucht es Taskroom von selbst noch einmal. |
| Widget hell, Taskroom dunkel (oder umgekehrt) | Safari und die App merken sich ihre Einstellungen getrennt. Für das Widget gilt, was in der App unter **Settings** steht. |
| **Inbox + TEPs** fehlt in **Edit Widget** | Die App ist älter als M9. Die neue App-Datei darüber installieren. |
| **Inbox + TEPs** zeigt nur Tasks | Heute ist kein TEP mehr offen, oder der Server ist älter als M9. |
| **App icon** fehlt in den Settings | Die Einstellung gibt es nur in der App und erst ab der App-Datei zu M8. |
| **App icon appearance** fehlt in den Settings | Server oder App sind älter als der Nachtrag zu M8. Beides neu einspielen. |
| **Open Tailscale** landet in der App Kurzbefehle | Der direkte Weg in die Tailscale-App geht auf diesem iPhone nicht. Einmalig in Kurzbefehle auf **+**, die Aktion **Connect** von Tailscale hinzufügen und den Kurzbefehl genau `Connect Tailscale` nennen. Danach verbindet der Knopf Tailscale direkt. |

## Bau und Prüfung

Läuft auf GitHub (`.github/workflows/iphone-app.yml`), nicht in der Cloud-Sitzung und nicht in Codex: Beide haben keinen
Mac. `bauen.sh` erzeugt die App-Datei ohne Apple-Konto, SideStore signiert sie erst auf dem iPhone. `pruefen.sh` bedient App
und Widget im Simulator gegen einen Wegwerf-Server, die Bilder stehen im Protokoll des Laufs.

SideStore, Tailscale und das Verlängern gibt es im Simulator nicht.
