# Navigation, Lebensbereiche und Inbox

## Grundstruktur

Die linke Sidebar ist der stabile Ausgangspunkt der App. Ihr Grundaufbau ist bestätigt und soll als wiedererkennbare Taskroom-Navigation erhalten bleiben.

Von oben nach unten:

1. Taskroom-Kennung.
2. Primäre Aktion `Neue Aufgabe` mit Tastaturhinweis.
3. Aufgabensuche.
4. Hauptnavigation: `Inbox`, `Projekte`, `Heute`.
5. Filter nach Lebensbereich: `Alle`, `Arbeit`, `Privat`, `Eigene Projekte`.
6. Aktive Aufgaben, gruppiert nach Lebensbereich und optional nach Projekt.
7. Einklappbare Gruppen für `Geplant`, `Wartet`, `Zurückgestellt` und `Erledigt`.
8. Fussbereich für projektbezogene Aktionen.

Die Sidebar ist kompakt, dunkel und auf die Aufgabenliste ausgerichtet. Aufgabenzeilen sind einzeilig und platzsparend. Eine Aufgabe kann direkt in der Sidebar erledigt werden.

## Lebensbereiche und Projekte

Es gibt drei übergeordnete Lebensbereiche:

- **Arbeit** - berufliche Aufgaben.
- **Privat** - Alltag und persönliche Aufgaben.
- **Eigene Projekte** - selbst initiierte technische, kreative oder sonstige Vorhaben.

Ein Projekt gehört zu einem Lebensbereich. Eine Aufgabe kann einem Projekt zugeordnet werden, muss es aber nicht. Einzelaufgaben ohne Projekt sind ein normaler Anwendungsfall.

Projekte können eine eigene Farbe erhalten. Die Farbe ist ein kleiner visueller Identifikator, kein Prioritäts- oder Statussignal. Sie erscheint als dezenter Punkt bzw. kleine Markierung, nicht als grosse farbige Fläche.

## Was Inbox Zero bedeutet

Die Inbox ist keine Liste aller Aufgaben, die irgendwann einmal existieren. Sie ist die Liste der aktuell bearbeitbaren Aufgaben.

- Eine neu erfasste Aufgabe landet standardmäßig in der Inbox.
- Eine erledigte Aufgabe verschwindet sofort aus der aktiven Inbox.
- Geplante Aufgaben, Aufgaben mit externer Abhängigkeit und zurückgestellte Aufgaben bleiben auffindbar, belegen aber keinen Platz in der aktiven Inbox.
- Projekte behalten ihren Aufgabenbestand auch dann, wenn einzelne Aufgaben nicht in der Inbox liegen.

**Inbox Zero bedeutet: Es gibt gerade keine unmittelbar anstehenden Aufgaben in der Inbox. Es bedeutet nicht, dass alle Projekte abgeschlossen oder alle zukünftigen Aufgaben erledigt sind.**

## Aufgabenverfügbarkeit und Erledigung

Im Konzept sind `Offen` und `Erledigt` die eigentlichen Arbeitszustände. `Geplant`, `Wartet` und `Zurückgestellt` beschreiben, ob eine offene Aufgabe gerade in der Inbox erscheinen soll.

`In Bearbeitung` ist keine manuell auswählbare Phase. Es ist eine optionale Anzeige, die aus Unteraufgaben abgeleitet wird: Sobald mindestens eine Unteraufgabe erledigt ist, kann die Hauptaufgabe als `In Bearbeitung` erscheinen.

Eine Hauptaufgabe wird nicht automatisch erledigt, nur weil alle Unteraufgaben abgehakt sind. Die endgültige Erledigung bleibt eine bewusste Aktion.

## Tagesansicht

`Heute` ist eine separate Ansicht für Aufgaben, die man an diesem Tag bewusst im Blick behalten möchte. Sie ersetzt nicht die Inbox und verschiebt Aufgaben auch nicht aus ihrer normalen Projekt- oder Bereichsgruppe.
