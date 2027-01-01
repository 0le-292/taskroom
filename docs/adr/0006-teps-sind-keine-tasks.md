# 0006 TEPs sind keine Tasks

Stand: 31.12.2026

Ein **TEP** ist ein eigener Typ mit Titel und Rhythmus. Er hat weder Status noch Availability und erscheint nie in der Inbox. Gespeichert wird nur, an
welchem Tag er geschafft wurde und ab wann welcher Rhythmus gilt; „nicht geschafft“ wird daraus abgeleitet.

## Warum

ADR 0001 hat TEPs aus Life OS bewusst nicht übernommen, und das Konzept schließt Habit-Tracking aus. Der Nutzer will sie zurück (31.12.2026), aber
klein: abhaken und sehen, wann es geklappt hat.

Naheliegend wäre eine Task, die jeden Tag neu entsteht. Ein verpasster TEP soll aber verfallen und nicht überfällig werden, und abgehakte würden All done,
Search und den Project progress füllen. Jede Regel für Tasks bräuchte dann eine Ausnahme.

Ebenso naheliegend wäre, nachts für jeden Tag einen Eintrag „fällig“ anzulegen. Steht der Server still, fehlten Tage im Verlauf.

## Folgen

- TEPs haben kein Undo, keinen Trash und keinen Platz auf Boards.
- Der Tag endet um Mitternacht wie überall in Taskroom, nicht um 4 Uhr wie in Life OS.
- Serien, Meilensteine und Statistik gehören nicht dazu. Wer sie will, entscheidet neu.
- Was liegen bleiben und nachgeholt werden muss, ist eine Task, bei Bedarf mit **Repeat** (ADR 0007).
