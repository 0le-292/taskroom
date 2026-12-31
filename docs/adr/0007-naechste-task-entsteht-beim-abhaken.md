# 0007 Die nächste wiederkehrende Task entsteht beim Abhaken

Stand: 31.12.2026

Eine Task mit **Repeat** ist eine gewöhnliche Task. Wird sie erledigt, legt der Server in derselben Transaktion die nächste an, und Repeat wandert
auf sie. Ihr Due date liegt einen Monat bzw. ein Jahr nach dem bisherigen, auch wenn dieser Tag schon vorbei ist.

## Warum

Naheliegend wäre eine Vorlage, aus der nach Kalender Tasks entstehen. Bleibt etwas liegen, stünde „Miete überweisen“ dann mehrfach in der Inbox, und
Vorlage und Tasks liefen bei Änderungen auseinander. Mit dem Abhaken als Auslöser gibt es immer höchstens eine offene, und wer sie ändert, ändert auch die
folgenden.

Verpasste Termine zu überspringen wäre bequemer. Bei einer Miete wäre es ein echter Fehler (Nutzer 31.12.2026).

## Folgen

- Wer drei Monate liegen lässt, hakt dreimal ab.
- Löschen beendet die Wiederholung, Restore setzt sie fort. Eine Verwaltung für Vorlagen gibt es nicht.
- **Undo** muss die neue Task mit zurücknehmen, **Reopen** darf Repeat nicht wiederbeleben.
- Die Regel liegt am Server und gilt für jeden Weg, eine Task zu erledigen, auch für künftige.
