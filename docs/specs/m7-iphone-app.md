# Spec M7 · iPhone-App mit Widget

Ergebnis der Befragung vom 24.12.2026 (Issue #63). Begriffe siehe `GLOSSARY.md`, Grundsatz in ADR 0005, Gestaltung in
`docs/design/DESIGN.md` Abschnitte 9.1 und 9.2. **Stand 26.12.2026:** Der Prototyp (M7.1) hat die technischen Fragen beantwortet, siehe
unten. Das Aussehen des Widgets ist abgenommen (Build 14). Offen ist nur, ob Anmeldung und Widget das Verlängern in SideStore
überstehen; das hält den Bau nicht auf.

M7 läuft neben M6: Die Boards berührt es kaum.

## Problem

Am iPhone sieht man erst nach dem Öffnen von Taskroom, was ansteht. Eine Web-App kann dort kein Widget mitbringen.

## Lösung

Eine eigene **iPhone app**: eine Hülle, die das vorhandene Taskroom anzeigt, und dazu ein **Widget** für den
Home-Bildschirm. Das Widget informiert nur. Ein Tipp öffnet die App.

**Fertig, wenn:** Eine am PC erfasste, heute fällige Task erscheint im Widget **Today**, sobald Tailscale an ist oder Taskroom
geöffnet wurde. Ein Tipp darauf öffnet genau diese Task. Ohne Verbindung zeigt das Widget den letzten Stand mit Uhrzeit. Wie
schnell die Task erscheint, bestimmt iOS mit.

## User Stories

**App**

1. Die App zeigt Taskroom wie im Browser: gleiche Funktionen, gleiches Aussehen. Eine neue Fassung auf dem Server erscheint
   in der App, ohne sie neu zu installieren: beim nächsten Öffnen, auch wenn die App nur im Hintergrund lag. Ein angefangener
   Text geht dabei nie verloren; dann erscheint sie beim nächsten Mal. Dasselbe gilt, solange noch etwas gespeichert wird oder
   ein **Undo** angeboten ist.
2. Ich melde mich einmal in der App an. Es gilt dieselbe Anmeldedauer wie im Browser.
3. Ist Taskroom nicht erreichbar, zeigt die App eine klare Meldung mit **Try again** und **Open Tailscale**, keinen leeren
   Bildschirm und keinen alten Stand (Nutzer 26.12.2026).
4. Ab zwei Tagen vor Ablauf der Signatur zeigt die App beim Öffnen einen Hinweis mit Datum, sie in SideStore zu verlängern.
   **Einschränkung (27.12.2026):** Verlässlich nur bis zum ersten Verlängern, siehe Technische Fragen 5.
5. Taskroom im Browser und als Symbol auf dem Home-Bildschirm funktioniert unverändert weiter.

**Widget: Inhalt**

6. Über **Edit Widget** wähle ich den Inhalt, **Today** oder **Inbox**, und die Area (**All**, **Work**, **Personal**, **Side
   projects**). Mehrere Widgets mit verschiedener Auswahl sind möglich.
7. **Today** zeigt verfügbare Tasks in dieser Reihenfolge: **Overdue**, heute fällig, mit **Today mark**. Jede Task steht nur
   einmal da. Waiting, Snoozed und Blocked fehlen.
8. Gibt es für Today nichts, steht dort **Nothing for today** und die Zahl der Tasks in der Inbox.
9. **Inbox** zeigt dieselben Tasks in derselben Reihenfolge wie die Inbox in Taskroom, dazu ihre Anzahl.
10. Passen nicht alle Tasks hinein, steht am Ende, wie viele fehlen („+3 more“).

**Widget: Größe und Bedienung**

11. Es gibt das Widget klein, mittel und groß, nur für den Home-Bildschirm.
12. Das Widget ändert nie etwas. Die Kreise gehören nur zum Aussehen: Ein Tipp auf die Zeile, auch auf den Kreis, öffnet
    die Task (Nutzer 26.12.2026). Es hat keine Knöpfe und kein Plus.
13. In mittel und groß öffnet ein Tipp auf eine Task genau diese Task, ein Tipp daneben die App. Das kleine Widget öffnet
    immer die App. Ist in der App noch ein Fenster offen, etwa **New task**, geht es dafür zu. Steht darin ein angefangener
    Text, bleibt es stehen, und die Task öffnet sich, sobald es gespeichert oder geschlossen ist (Review 27.12.2026).

**Widget: letzter Stand**

14. Das Widget lädt nur, wenn Tailscale schon an ist, und schaltet es **nie** selbst ein (Nutzer 25. und 26.12.2026). Sonst
    zeigt es den gemerkten **Last state**. Die App frischt es nach dem Laden und beim Verlassen auf.
15. Die Uhrzeit steht klein dabei („as of 14:05“), aber nur, wenn der letzte Abruf fehlschlug oder der Stand älter als eine
    Stunde ist. Keine Uhrzeit heißt also: höchstens eine Stunde alt. Ist er nicht von heute, steht das Datum dabei. Bei
    ausgeschaltetem Tailscale fragt das Widget nicht an, dann erscheint sie erst nach der Stunde.
16. Auch mit altem Stand stimmt der Tag: Nach Mitternacht blendet das Widget Today marks von gestern aus und rechnet „due
    today“ und „overdue“ neu.
17. Nach **Sign out** in der App ist der Last state gelöscht. Ohne gültige Anmeldung steht dort **Open Taskroom to sign in**.

## Nicht in M7

- Abhaken oder Erfassen im Widget (Nutzer 24.12.2026: „soll nur informieren“).
- Sperrbildschirm: Titel von Tasks wären dort für jeden lesbar.
- Benachrichtigungen. Das Due date erinnert weiterhin nicht; die Idee steht in der ROADMAP.
- Offline-Betrieb der App (ADR 0002).
- Widget für ein einzelnes Project, frühestens nach M6.

## Entscheidungen zur Umsetzung

- **Die Regeln stehen nur einmal, am Server.** Er liefert dem Widget über einen eigenen, nur lesenden Aufruf die fertigen
  Listen. Die App rechnet Blocked und Reihenfolge nicht in Swift nach. Er liefert die ganze Inbox; das Widget wählt daraus nur
  Today und Area aus und rechnet, was vom Tag abhängt (Story 16). Datenbank: keine Änderung. Die Vorgabe steht in
  `server/m7_widget_test.go`.
- **Neue Fassung (Story 1):** Der Server lässt die Startseite nicht zwischenspeichern. Bis dahin gibt er dazu nichts vor, und
  der Browser darf sie eine Weile aus dem Speicher nehmen (Befund vom 26.12.2026: Settings am PC da, in der App nicht).
- **Wann neu geladen wird, entscheidet die Web-App**, nicht die Hülle: Nur sie kennt jeden angefangenen Text, auch einen in
  einer gerade nicht gezeigten Task (`web/src/app/iphoneApp.ts`). Die Hülle fragt sie nur, bei der Rückkehr und bei `Try again`. Im Browser ändert
  sich nichts. Auch ein Tipp im Widget öffnet die Task ohne Neuladen.
- **Open Tailscale:** Der Knopf probiert drei Wege der Reihe nach, iOS meldet, ob einer eine App gefunden hat: den direkten
  Link in die Tailscale-App (nicht dokumentiert, laut Tailscale-Support am iPhone möglich), den Kurzbefehl `Connect Tailscale`
  und zuletzt Tailscale im App Store. Welcher am iPhone greift, zeigt die Abnahme.
- **Anmeldung:** Die App gibt ihre Anmeldung über den geschützten gemeinsamen Speicher ans Widget weiter. Das Widget
  benutzt sie ausschließlich zum Lesen.
- **Installation über SideStore**, direkt und nicht in LiveContainer. Beim Installieren die App Extensions behalten, sonst
  fehlt das Widget. Die App belegt einen der drei Plätze eines kostenlosen Apple-Kontos und läuft sieben Tage, dann muss
  sie verlängert werden. Ein Apple-Entwicklerkonto ist nicht nötig, bliebe aber ohne Umbau möglich.
- **SideStore benennt den gemeinsamen Speicher um** (App Group mit angehängter Team-Kennung). App und Widget lesen den
  Namen deshalb aus ihrem eigenen Profil. Ein fest eingetragener Name ergibt ein leeres Widget
  ([Beispiel](https://github.com/MetrolistGroup/Metrolist/pull/6295)).
- **iLoader legt einen eigenen Namen dafür fest**, der mit dem vorgegebenen nichts zu tun hat. App und Widget nehmen deshalb
  den vorgegebenen Speicher, wenn es ihn gibt, sonst den vorhandenen (Fehler vom 28.12.2026: Das Widget blieb bei „Open
  Taskroom to sign in“).
- **Gebaut wird auf GitHub** (Mac-Runner, im öffentlichen Repo kostenlos), im selben Repo im Ordner `ios/`. Keine
  Zugangsdaten, Team-Kennungen oder Gerätenamen im Repo oder in der App-Datei.
- **Texte und Farben** der App stehen gesammelt in je einer eigenen Datei, wie im Web. Die Farben entsprechen `tokens.css`.
- **Wer baut:** Claude Opus den iPhone-Teil. Codex erreicht in seiner Umgebung keinen Mac und könnte seine Arbeit nicht
  prüfen. Anpassungen an Server und Web dürfen an Codex gehen, die Tests für den Leseaufruf schreibt Claude.

## Technische Fragen (geklärt mit M7.1, Einzelheiten in #68)

1. **Teilen App und Widget nach SideStore ihren Speicher?** Ja, auch den geschützten für die Anmeldung.
2. **Erreicht das Widget Taskroom, wenn Tailscale schläft?** Im WLAN ja, im Mobilfunk dreimal nicht. Seit der Entscheidung in
   Story 14 ohne Bedeutung. Tailscale in die App einzubauen ist damit vom Tisch.
3. **Geht Tailscale beim Öffnen der App von selbst an?** Nur im WLAN. Im Mobilfunk schaltet man es selbst ein, das ist für den
   Nutzer in Ordnung (Abnahme 28.12.2026, ersetzt die Angabe vom 26.12.2026).
4. **Bleiben Anmeldung und Widget nach dem Verlängern?** Mit der Abnahme am 28.12.2026 bestätigt. Installiert war die App da mit
   iLoader, weil SideStore die Apple-ID nicht annahm; ein Verlängern mit SideStore selbst ist nicht eigens gemeldet.

5. **Kennt die App ihr Ablaufdatum?** Nur das der Installation. Beim Verlängern erneuert SideStore die Signatur auf dem iPhone,
   aber nicht das Datum in der App ([SideStore #1849](https://github.com/SideStore/SideStore/issues/1849)); anders kommt die App
   nicht daran. Der Hinweis stimmt deshalb nach jeder Installation einmal. Ist das Datum vorbei und die App läuft noch, wurde
   verlängert, und sie schweigt bis zur nächsten Installation. Ob sie die Verlängerung künftig vom Nutzer erfahren soll, ist
   offen.

## Abnahme-Szenarien

Was davon der Simulator prüft und was nur das echte iPhone zeigt, steht in der [Klickliste](../abnahme/m7.md).

1. PC: Task mit Due date heute anlegen, am iPhone Taskroom kurz öffnen und schließen → sie steht im Widget Today.
2. Auf die Task im Widget tippen → genau diese Task ist offen.
3. Zwei Widgets nebeneinander: Today mit Work, Inbox mit Personal → jedes zeigt nur seine Area.
4. Flugmodus → das Widget zeigt den letzten Stand, die App ihre Meldung mit Try again und Open Tailscale.
5. In SideStore verlängern → App, Anmeldung und Widget funktionieren weiter.
