# Entscheidungsstand

Dieses Dokument hält fest, was im bisherigen Konzept bestätigt wurde und welche Details noch nicht endgültig entschieden sind. Es ist kein Umsetzungsplan.

## Bestätigt

| Thema | Bestätigte Richtung |
|---|---|
| Produkt | Persönlicher Task-Manager, kein Life OS |
| Leitprinzip | Geringe Reibung; das Tool muss im Alltag wirklich benutzt werden |
| Hauptworkflow | Inbox First |
| Sidebar | Kompakte, gruppierte Inbox-First-Sidebar als bestätigte Grundlage |
| Lebensbereiche | Arbeit, Privat, Eigene Projekte |
| Projekte | Optional; Aufgaben können ohne Projekt existieren |
| Projektfarben | Kleine individuelle Farbmarkierungen |
| Bedeutung von Farbe | Zugehörigkeit, nicht Priorität oder Status |
| Erfassung | Titel ist das einzige Pflichtfeld |
| Notizen | Optional und nicht zentraler Ablauf |
| Unteraufgaben | Optional; einfache Checkliste |
| Zwischenstände | Optional; kurze datierte Texte, kein Journalzwang |
| Erledigen | Ein Klick, sofort aus der Inbox; kurzzeitig rückgängig |
| Heute | Stern als temporäre Tagesmarkierung, nicht Fälligkeit oder Priorität |
| In Bearbeitung | Abgeleitete Anzeige aus erledigten Unteraufgaben, kein manueller Start |
| Desktop-Aufgabenaktionen | Status, Heute, Erledigen und Verschieben in einer Floating Bar rechts |
| Mobile-Aufgabenaktionen | Kompakte untere Aktionsleiste und Kontext-Sheet |
| Gestaltung | Builderr Graphite, mit sparsamem Lapis-Blau |

## Aktueller Begriffsrahmen für Aufgaben

- `Offen` und `Erledigt` sind die eigentlichen Arbeitszustände.
- `Geplant`, `Wartet` und `Zurückgestellt` beschreiben, ob eine offene Aufgabe gerade in der aktiven Inbox auftaucht.
- `In Bearbeitung` wird angezeigt, wenn mindestens eine Unteraufgabe erledigt ist. Es gibt dafür keinen manuellen Startknopf.
- Wenn alle Unteraufgaben erledigt sind, bleibt die Hauptaufgabe offen, bis sie selbst erledigt wird.

## Vorläufige Annahmen aus der Demo

Diese Punkte sind in der Demo so dargestellt, aber noch keine endgültigen Produktentscheidungen:

- Der Heute-Stern gilt für den lokalen Kalendertag und fällt am nächsten Tag weg.
- Eine zurückgestellte Aufgabe kehrt nach Erreichen ihres Weckzeitpunkts in die Inbox zurück.
- Bei der schnellen Erfassung wird der Bereich aus dem aktuell gewählten Filter abgeleitet; ohne Filter ist Privat die Demo-Voreinstellung.
- `Bis morgen zurückstellen` ist die einfache Voreinstellung im Verschieben-Menü.

## Noch offen

- Soll der Heute-Stern um Mitternacht automatisch verschwinden oder so lange bleiben, bis er manuell entfernt wird?
- Soll eine neue Aufgabe standardmäßig Privat, dem zuletzt verwendeten Bereich oder dem gerade ausgewählten Bereich zugeordnet werden?
- Sollen geplante Aufgaben ein konkretes Datum haben müssen oder einfach im Projektvorrat liegen können?
- Soll der Desktop-Inspector einklappbar sein?
- Braucht es neben einem Fälligkeitsdatum eine separate Erinnerung?

Diese offenen Punkte ändern nichts am bestätigten Grundkonzept. Sie können später entschieden werden.
