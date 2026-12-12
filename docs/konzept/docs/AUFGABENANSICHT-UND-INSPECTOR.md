# Aufgabenansicht und Floating Inspector

## Die Aufgabenansicht

Der zentrale Bereich rechts von der Sidebar zeigt die ausgewählte Aufgabe. Er ist kein verpflichtender Arbeitsbereich, sondern eine kontextuelle Detailansicht.

Die eigentliche Tätigkeit kann ausserhalb von Taskroom stattfinden. Die App muss nicht für jede Aufgabe einen Prozess, ein Journal oder eine Arbeitsphase erzwingen.

### Inhalt im Hauptbereich

- **Titel:** immer sichtbar und direkt bearbeitbar.
- **Notiz:** optionaler Freitext. Nur anzeigen, wenn Inhalt vorhanden ist oder die Person die Notiz bewusst hinzufügt.
- **Unteraufgaben:** optionale einfache Checkliste. Nur anzeigen, wenn sie angelegt wurde oder bewusst hinzugefügt wird.
- **Zwischenstände:** optionale, datierte Texteinträge. Sie dienen dazu, einen hilfreichen Zwischenstand festzuhalten, nicht dazu, jede Arbeit zu protokollieren.

Eine einfache Aufgabe wie `Wocheneinkauf erledigen` soll fast nur aus ihrem Titel und den wenigen nötigen Aktionen bestehen. Eine größere Aufgabe kann Notiz und Unteraufgaben enthalten, ohne dass daraus ein anderer Aufgabentyp wird.

## Floating Inspector auf dem Desktop

Die rechte Floating Bar ist vom T3-Code-Screenshot inspiriert. Sie ist eine kompakte, leicht erhöhte Kontext- und Aktionsfläche rechts neben dem Aufgabeninhalt.

Sie soll die Bedienung vereinfachen und den Hauptbereich entlasten. Status, Tagesmarkierung und Hauptaktionen müssen deshalb nicht direkt unter dem Aufgabentitel stehen.

### Inhalt und Reihenfolge

1. Kopf `Kontext` mit einem kleinen Menü für weitere Aktionen.
2. Kompakte Statusanzeige, z. B. `Offen` oder abgeleitet `In Bearbeitung`.
3. Stern für die Markierung `Heute`.
4. Primäre Aktion `Erledigen`.
5. Sekundäre Aktion `Verschieben` mit den Möglichkeiten `Geplant`, `Wartet` und `Zurückgestellt`.
6. Zugehöriger Lebensbereich bzw. Projekt als Kontext.
7. Aufklappbare `Details` mit Bereich, Projekt und optionalem Termin.
8. Aufklappbare `Zwischenstände` mit Anzahl und optionaler Eingabe.
9. `Unteraufgaben` als Sprung zum Inhalt und kompakte Fortschrittsanzeige.

Der Inspector soll schmal und vertikal kompakt bleiben. Er ist kein zweiter Aufgabeninhalt und kein Dashboard. Die vollständige Checkliste bleibt im Hauptbereich und wird nicht im Inspector dupliziert.

### Warum die Aktionen dort sitzen

Der Titel soll als klarer Einstieg in die Aufgabe stehen. Wenn Status, Heute, Erledigen und Verschieben direkt darunter angeordnet werden, entsteht eine breite Aktionszeile, die den Inhalt nach unten drückt. Der Inspector bündelt diese Bedienelemente an einer konstanten Stelle und lässt den Hauptbereich ruhiger wirken.

## Mobile Darstellung

Auf dem Smartphone gibt es keinen schmalen Desktop-Inspector neben dem Inhalt.

Stattdessen:

- Eine kompakte, am unteren Rand platzierte Aktionsleiste.
- Status und `Heute` als kleine Meta-Zeile.
- Aktionen `Verschieben` und `Erledigen` sowie ein Einstieg `Kontext`.
- `Kontext` öffnet ein aufklappbares, von unten kommendes Sheet mit den Details, Zwischenständen und Unteraufgaben-Informationen.
- Die Leiste und das Sheet berücksichtigen den sicheren Bildschirmbereich und dürfen den Inhalt nicht unbedienbar verdecken.

## Aufgabenaktionen

### Erledigen

Ein Klick schliesst die Aufgabe ab und entfernt sie sofort aus der Inbox. Es gibt keinen verpflichtenden Bestätigungsdialog. Eine kurze Rückgängig-Aktion stellt den vorherigen Zustand wieder her.

### Verschieben

`Geplant` nimmt die Aufgabe aus der aktiven Inbox und behält sie im Projekt-/Aufgabenbestand.

`Wartet` nimmt sie aus der Inbox, solange eine externe Antwort oder Voraussetzung fehlt.

`Zurückgestellt` nimmt sie bis zu einem späteren Zeitpunkt aus der Inbox. Die Demo bietet als einfache Voreinstellung `Bis morgen`.

### Heute

Der Stern markiert eine Aufgabe für die heutige Aufmerksamkeit. Er ist weder Prioritätsstufe noch Fälligkeitsdatum.

### Zwischenstände

Ein Zwischenstand ist ein freiwilliger, kurzer Texteintrag. Er ist nützlich, wenn man nach einigen Tagen wieder in eine Aufgabe einsteigt. Er darf aber kein täglicher Dokumentationszwang werden.
