# 0008 Der Zeitraum gehört zur Timeline, nicht zur Task

Stand: 01.01.2027

Eine **Period** (Beginn und Ende) ist ein eigener Datensatz neben der **Task**, wie eine Card (ADR 0004). Sie wirkt an genau einer Stelle auf die Task: Ist diese **Snoozed**,
setzt ein neuer oder geänderter Beginn ihr Snooze date. Alles andere an der Task bleibt unberührt.

## Warum

Naheliegend wäre ein Start date an der Task. Dann bekäme jede Task ein weiteres Feld, und die Inbox müsste überall mit „schon begonnen?“ rechnen: App, Widget, Suche und
Tagesumschaltung. Der Nutzer will Taskroom so einfach behalten, wie es ist, und trotzdem Wochen vorausplanen, ohne dass die Inbox volläuft.

Rein zeichnerisch, ganz ohne Wirkung, wäre am einfachsten gewesen. Dann stünde aber jeder geplante Schritt sofort in der Inbox, oder man müsste ihn zusätzlich von Hand
zurückstellen und bei jedem Verschieben nachziehen. Snoozed gibt es schon, und es bringt Tasks von selbst zurück.

## Folgen

- Eine Task in der Inbox verschwindet nie durch Planen. Nur ein eigener Schritt (`Until it starts`) stellt sie zurück.
- Es gibt kein „folgt dem Balken“ als dritten Zustand. Es gilt, was zuletzt getan wurde: Beginn geändert oder von Hand zurückgestellt.
- Inbox, Widget und Tagesumschaltung wissen nichts von der Timeline.
- Wird die Timeline gelöscht, bleibt das Snooze date stehen. Sonst kämen diese Tasks nie zurück.
