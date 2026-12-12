# Spec M1 · Eine Aufgabe im Alltag

Ergebnis der Befragung vom 12.12.2026. Begriffe siehe `GLOSSARY.md`, Grundsatzentscheidungen ADR 0001–0003.
Gestaltungsvorlage: `docs/konzept/assets/screenshots/` (vor allem `taskroom-desktop-simple-task.png`,
`taskroom-mobile-inbox.png`, `taskroom-mobile-simple-task.png`) und `docs/konzept/docs/GESTALTUNG.md`.

## Problem

Der Nutzer will Aufgaben im Alltag tatsächlich festhalten. Dafür muss Erfassen, Wiederfinden und Abhaken so
wenig Aufwand machen, dass er es auch unterwegs am iPhone tut. Life OS hat das mit Triage und Tagesplanung
überladen.

## Lösung

Eine schlanke Web-App mit Anmeldung, einer Inbox, einer Aufgabenansicht und einem Papierkorb – im dunklen
Graphit-Design aus dem Konzept, englisch beschriftet, am PC und am iPhone bedienbar.

**Fertig, wenn:** Der Nutzer erfasst am iPhone „Wocheneinkauf erledigen“ nur mit Titel. Am PC findet er die Task
nach dem Aktualisieren wieder, benennt sie um, hakt sie ab, macht das rückgängig, hakt sie erneut ab und holt
sie aus der Done list zurück. Nach erneutem Laden ist genau eine offene Task mit dem neuen Titel vorhanden. Die
einfache Ansicht wirkt schon wie Taskroom.

## User Stories

**Anmelden**

1. Als Nutzer melde ich mich mit E-Mail und einem langen Passwort aus dem Passwortmanager an. Es gibt keine
   Registrierung und keinen E-Mail-Code.
2. Als Nutzer bleibe ich angemeldet, solange ich die App mindestens alle 14 Tage öffne; die Anmeldung verlängert
   sich beim Öffnen und beim Zurückkehren aus dem Hintergrund von selbst.
3. Läuft meine Anmeldung ab, lande ich auf der Anmeldeseite mit dem Hinweis, dass die Sitzung abgelaufen ist. Ein
   Netzfehler meldet mich nie ab.
4. Über das **App menu** kann ich mich abmelden.

**Erfassen**

5. Am PC öffne ich das Erfassen über **New task** in der Sidebar oder die Taste N (nicht, wenn ich gerade
   tippe). Der Hinweis „N“ steht nur am PC.
6. Am iPhone erfasse ich über einen runden Knopf unten rechts im Startbildschirm, mit dem Daumen erreichbar.
7. Das Erfassen hat genau ein Feld: den Titel. Enter speichert und schließt, Esc schließt ohne zu speichern.
   Ein leerer Titel lässt sich nicht speichern.
8. Die neue Task steht sofort oben in der Inbox.
9. Bei einem Netzfehler bleibt der Titel im Feld stehen, darunter „Not saved. Try again.“. Ein zweites Absenden
   erzeugt nie eine zweite Task (ADR 0002). Tippe ich während des Speicherns weiter, wird mein neuer Text nicht
   gelöscht, wenn die alte Fassung gespeichert ist.

**Wiederfinden und Umbenennen**

10. Die Sidebar zeigt die Inbox, neueste Task oben. Am iPhone ist die Sidebar der Startbildschirm.
11. Ein Klick auf eine Task öffnet sie in der Task view; der Titel ist groß in der Titelschrift dargestellt.
12. Ich klicke auf den Titel, ändere ihn und klicke woanders hin oder drücke Enter: Der Titel ist gespeichert,
    ohne Speichern-Knopf. Esc verwirft die Änderung. Ein leerer Titel wird nicht gespeichert, der alte bleibt.
13. Wechsle ich während des Umbenennens zu einer anderen Task, landet der neue Titel bei der Task, die ich
    umbenannt habe – nie bei der neu gewählten.
14. Nach dem Laden der Seite (auch auf einem anderen Gerät) sehe ich den aktuellen Stand.
15. Ist die Inbox leer, steht dort ruhig „Inbox zero“, ohne Grafik und ohne Kennzahlen.

**Erledigen, Rückgängig, Zurückholen**

16. Ich erledige eine Task mit einem Klick: am Kreis in der Sidebar-Zeile, mit **Complete** im Inspector oder in
    der Action bar am iPhone. Keine Rückfrage.
17. Die Task verschwindet sofort aus der Inbox. Am PC springt die Ansicht zur nächsten Task der Inbox, am iPhone
    geht es zurück zum Startbildschirm.
18. Unten erscheint 10 Sekunden lang „Completed“ mit **Undo**. Undo macht genau diese Task wieder offen. Was ich
    in der Zwischenzeit an anderen Tasks geändert habe, bleibt erhalten. Eine neue Aktion mit Undo ersetzt die
    vorige Meldung.
19. Die **Done list** in der Sidebar ist aufklappbar (zu Beginn zugeklappt) und zeigt die Tasks der letzten
    7 Tage, neueste zuerst, mit Anzahl.
20. Öffne ich eine erledigte Task, zeigt der Inspector den Status „Done“ und statt Complete den Knopf **Reopen**.
    Reopen bringt sie zurück in die Inbox.

**Löschen und Papierkorb**

21. Über das kleine Menü (…) im Inspector bzw. oben in der Task view am iPhone lösche ich eine Task. Keine
    Rückfrage; 10 Sekunden lang „Moved to trash“ mit **Undo**.
22. Über das **App menu** (Klick auf die Taskroom-Kennung oben links) öffne ich den **Trash**.
23. Der Trash zeigt jede gelöschte Task mit „Deleted 13.12.2026 · removed on 12.01.2027“ und dem Knopf
    **Restore**. Restore bringt sie dorthin zurück, wo sie vorher war (offen → Inbox, erledigt → Done list).
24. 30 Tage nach dem Löschen wird eine Task automatisch endgültig entfernt. Selbst endgültig löschen kann ich
    in M1 nicht. Ist der Trash leer, steht dort „Trash is empty“.

**Aussehen**

25. Graphit-Design aus `docs/konzept/docs/GESTALTUNG.md`: dunkle Flächen, sparsames Lapis-Blau, Instrument Sans
    für die Oberfläche, Literata für Titel, Linienicons.
26. Alle Farben, Abstände, Radien und Schriften kommen aus Design-Werten; alle Texte aus der Sprachdatei.
27. Datum im deutschen Format (`13.12.2026`), Zeitzone Europe/Berlin.
28. Die App lässt sich am iPhone zum Home-Bildschirm hinzufügen und öffnet ohne Browserleiste.

## Entscheidungen zur Umsetzung

- **Ansichten in M1:** Anmeldung, Inbox mit Task view, Trash. Am PC Sidebar links, Task view in der Mitte,
  Inspector rechts schwebend; ab unter 900 px Breite die Handy-Anordnung (Startbildschirm = Sidebar, Task view
  als eigener Bildschirm mit Action bar).
- **Nicht sichtbar in M1** (keine toten Knöpfe): Suche, Projects, Today, Bereichsfilter, Verschieben,
  Heute-Stern, Details, Zwischenstände, Notiz und Unteraufgaben hinzufügen, Anpinnen, Projekt anlegen, Reset,
  Settings.
- **Inspector in M1:** Kopf „Context“ mit Menü (…) → Delete; Statusanzeige („Open“ bzw. „Done“); Hauptknopf
  Complete bzw. Reopen. **Action bar in M1:** Statusanzeige und Complete bzw. Reopen; Delete über (…) oben.
- **Datenmodell `tasks`:** `id` (von der App vergeben), `owner`, `title`, `status` (`open`/`done`),
  `availability` (alle vier Werte angelegt, M1 nutzt nur `available`), `completed_at`, `deleted_at`,
  `created`, `updated`. Zeitstempel setzt der Server, nicht die App.
- **Zugriff:** genau ein Nutzer in der Auth-Collection, vom Administrator angelegt, keine Registrierung.
  Lesen und Schreiben nur eigener Tasks; anonym nichts. Direktes Löschen über die Schnittstelle ist gesperrt –
  endgültig entfernt nur der Aufräumjob. `owner` ist nach dem Anlegen unveränderlich.
- **Speichern:** direkt über die PocketBase-Schnittstelle mit Regeln und serverseitigen Prüfungen; kein
  Befehlskatalog, keine Warteschlange (ADR 0002). Neue Tasks mit von der App vergebener ID; meldet der Server
  bei einem erneuten Senden „ID existiert schon“ und gehört die Task dem Nutzer, gilt das als Erfolg.
- **Undo** ist eine gezielte Gegenaktion: nach Complete → Reopen dieser Task, nach Delete → Restore dieser Task.
  Wurde die Task inzwischen anders geändert (z. B. schon wieder geöffnet), ändert Undo nichts.
- **Aufräumjob:** täglich auf dem Server, entfernt Tasks mit `deleted_at` älter als 30 Tage.
- **Anmeldedauer:** 14 Tage, Erneuerung beim Start und beim Zurückkehren in die App.
- **Design-Werte** aus Builderr (`design/tokens.json`, `src/renderer/src/styles/tokens.css`) als CSS-Variablen;
  Schriften aus Builderr (`src/renderer/src/assets/fonts/`). Vorbereitung für austauschbare Designs nach dem MVP:
  nichts fest im Code, Akzentfarbe nur über eigene Variablen.

## Übernahme aus Life OS (Stand `b9da192`, geprüft am 12.12.2026)

| Baustein | Übernahme |
|---|---|
| `web/src/lib/authSession.ts` + Tests | unverändert |
| `web/src/lib/errors.ts` | unverändert |
| `web/src/lib/auth.ts` | übernehmen; keine eigene Kopplung an die Warteschlange gefunden |
| `web/src/lib/pb.ts` | übernehmen ohne den Zeitanker der Warteschlange (`noteServerDate`); `GuardedAuthStore` bleibt |
| `web/src/components/DialogHuelle.tsx` + Tests | unverändert (Fokusführung des Erfassen-Dialogs) |
| `web/src/lib/localWrite.ts` | nur der Entwurfsschutz (`DraftState`, `draftEdit`, `draftSnapshot`, `draftIsCurrent`, `draftClearIfCurrent`) |
| `scripts/ci/integration.sh` | als Vorlage, ohne Prüfung auf 04 Uhr |
| `Dockerfile` | als Vorlage (gepinnte Images, Nicht-Root, ein Volume) |

Nicht übernommen: Migrationen, Befehlskatalog, Warteschlange, Triage, Quarantäne, Budget, One Thing, TEP,
Tageswechsel.

## Prüfungen

- **Schnelle Tests an der fachlichen Schnittstelle:** Undo-Testfall (A erledigen, Titel von B ändern, Undo an A
  → A offen, B behält den neuen Titel); Umbenennen bei Auswahlwechsel; wiederholtes Erfassen erzeugt eine Task;
  Entwurfsschutz; Restore an den alten Ort; Done list nur 7 Tage.
- **Gegen eine echte Testdatenbank:** anonym kein Zugriff, keine fremden Tasks, kein direktes Löschen, `owner`
  unveränderlich, Zeitstempel vom Server, Aufräumjob entfernt nur Tasks älter als 30 Tage.
- **Abläufe in Firefox und WebKit** am PC (1280 × 800) und im Handy-Format (390 × 844).
- **Am echten iPhone prüft der Nutzer:** Tastatur beim Erfassen, Einhandbedienung, Rückkehr aus dem Hintergrund,
  Start vom Home-Bildschirm.

## Testversion

Container `taskroom` auf dem Thin Client neben Life OS, eigenes Volume, eigene Tailscale-Adresse
`taskroom.taileef138.ts.net`, Image über die GitHub-Registry, eingespielt vom Nutzer über Portainer. Zur Abnahme
mit Beispieldaten; nach der Freigabe werden sie gelöscht, dieselbe Instanz wird der echte Einsatz.

## Abnahme-Szenarien (Entwurf)

1. iPhone: „Wocheneinkauf erledigen“ erfassen. PC: neu laden, Task ist da, umbenennen in „Wocheneinkauf Rewe“.
2. PC: die Task abhaken, innerhalb von 10 Sekunden eine zweite Task umbenennen, dann Undo. Beide Änderungen
   stimmen.
3. PC: abhaken, in der Done list öffnen, Reopen. Neu laden: genau eine offene „Wocheneinkauf Rewe“.
4. iPhone: eine Task löschen, im Trash wiederfinden, Restore.
5. iPhone: im Flugmodus erfassen → Hinweis, Text bleibt; Flugmodus aus, erneut senden → genau eine Task.

## Nicht in M1

Bereiche, Projekte, Suche, Heute, Verschieben (Geplant/Wartet/Zurückgestellt), Notiz, Checklist,
Zwischenstände, Termine, Settings, endgültiges Löschen von Hand, „Alle erledigten“, Offline-Erfassen,
Deutsch als Oberflächensprache, Design-Auswahl.
