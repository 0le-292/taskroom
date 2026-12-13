package main

import (
	"net/http"
	"testing"
)

// Vorgabe M2 (Issue #7): Availability, Snooze, Reihenfolge der Inbox, Today mark und Undo.
// Spec M2, User Stories 11 bis 19; ADR 0003 mit Nachtrag. Felder der Collection tasks:
//
//   - availability: available | waiting | snoozed
//   - snooze_date:  Rückkehrtag YYYY-MM-DD (Europe/Berlin), nur bei snoozed, sonst leer. Die App
//     sendet "tomorrow", "next_week" oder ein Datum; den Tag bestimmt der Server.
//   - inbox_at:     wann die Task zuletzt in die Inbox kam; Sortierung der Inbox. Setzt der Server.
//   - today_mark:   Kalendertag (YYYY-MM-DD, Europe/Berlin) des Today mark, sonst leer. Die App
//     sendet irgendeinen nicht leeren Wert zum Setzen und "" zum Entfernen; den Tag setzt der Server.

func TestAvailabilityHasOnlyThreeValues(t *testing.T) {
	env := newM2Env(t)
	task := str(env.newTask(t, "Angebot prüfen"), "id")

	for _, value := range []string{"planned", "done", ""} {
		if status, _ := env.call(t, http.MethodPatch, tasksURL+"/"+task, env.tokenA, map[string]any{"availability": value}); isSuccess(status) {
			t.Fatalf("availability %q angenommen", value)
		}
	}
	if got := env.patch(t, task, map[string]any{"availability": "waiting"}); str(got, "availability") != "waiting" {
		t.Fatalf("waiting: %v", got)
	}
	if got := env.patch(t, task, map[string]any{"availability": "available"}); str(got, "availability") != "available" {
		t.Fatalf("available: %v", got)
	}
}

func TestSnoozeChoicesThroughTheInterface(t *testing.T) {
	env := newM2Env(t)
	task := str(env.newTask(t, "Reifen wechseln"), "id")

	got := env.patch(t, task, map[string]any{"availability": "snoozed", "snooze_date": "tomorrow"})
	if str(got, "availability") != "snoozed" || str(got, "snooze_date") != berlinDay(1) {
		t.Fatalf("Tomorrow: %v, erwartet snooze_date %s", got, berlinDay(1))
	}
	got = env.patch(t, task, map[string]any{"snooze_date": "next_week"})
	if str(got, "snooze_date") != berlinNextMonday() {
		t.Fatalf("Next week: %v, erwartet snooze_date %s", got, berlinNextMonday())
	}
	got = env.patch(t, task, map[string]any{"snooze_date": berlinDay(10)})
	if str(got, "snooze_date") != berlinDay(10) {
		t.Fatalf("Pick date: %v, erwartet %s", got, berlinDay(10))
	}

	// Pick date nur ab morgen, nur echte Daten, nichts anderes.
	for _, choice := range []string{berlinDay(0), berlinDay(-1), "2026-02-30", "17.12.2026", "later", ""} {
		if status, _ := env.call(t, http.MethodPatch, tasksURL+"/"+task, env.tokenA, map[string]any{"snooze_date": choice}); isSuccess(status) {
			t.Fatalf("snooze_date %q angenommen", choice)
		}
	}
	if got := env.get(t, task); str(got, "snooze_date") != berlinDay(10) {
		t.Fatalf("Rückkehrtag nach abgewiesenen Änderungen: %v", got)
	}

	// snoozed ohne Rückkehrtag geht nicht.
	other := str(env.newTask(t, "Ohne Datum"), "id")
	if status, _ := env.call(t, http.MethodPatch, tasksURL+"/"+other, env.tokenA, map[string]any{"availability": "snoozed"}); isSuccess(status) {
		t.Fatalf("snoozed ohne snooze_date angenommen")
	}

	// Waiting oder zurück in die Inbox: der Rückkehrtag ist weg.
	got = env.patch(t, task, map[string]any{"availability": "waiting"})
	if str(got, "snooze_date") != "" {
		t.Fatalf("snooze_date bei waiting = %q, erwartet leer", str(got, "snooze_date"))
	}
	env.patch(t, task, map[string]any{"availability": "snoozed", "snooze_date": "tomorrow"})
	got = env.patch(t, task, map[string]any{"availability": "available"})
	if str(got, "snooze_date") != "" {
		t.Fatalf("snooze_date nach Back to inbox = %q, erwartet leer", str(got, "snooze_date"))
	}
	// Ein Rückkehrtag ohne snoozed wird nicht gespeichert.
	got = env.patch(t, task, map[string]any{"snooze_date": "tomorrow"})
	if str(got, "availability") != "available" || str(got, "snooze_date") != "" {
		t.Fatalf("snooze_date ohne snoozed: %v", got)
	}
}

// Eine zurückgestellte Task, deren Rückkehrtag schon erreicht ist, die Tagesumschaltung aber
// noch nicht verarbeitet hat, lässt sich trotzdem umbenennen.
func TestSnoozedTaskWithReachedDateStaysEditable(t *testing.T) {
	env := newM2Env(t)
	task := env.plant(t, env.userA, map[string]any{"availability": "snoozed", "snooze_date": berlinDay(0)})

	got := env.patch(t, task.Id, map[string]any{"title": "Umbenannt"})
	if str(got, "title") != "Umbenannt" || str(got, "snooze_date") != berlinDay(0) {
		t.Fatalf("Umbenennen einer fälligen zurückgestellten Task: %v", got)
	}
}

func TestResolveSnoozeDate(t *testing.T) {
	cases := []struct {
		name   string
		now    string
		choice string
		want   string
	}{
		{"Tomorrow an einem Mittwoch", "2026-12-16T09:00:00Z", "tomorrow", "2026-12-17"},
		{"Next week an einem Mittwoch", "2026-12-16T09:00:00Z", "next_week", "2026-12-21"},
		{"Next week an einem Montag: Montag in sieben Tagen", "2026-12-14T07:00:00Z", "next_week", "2026-12-21"},
		{"Next week an einem Sonntag: morgen", "2026-12-20T15:00:00Z", "next_week", "2026-12-21"},
		{"Pick date morgen", "2026-12-16T09:00:00Z", "2026-12-17", "2026-12-17"},
		{"Pick date weit voraus", "2026-12-16T09:00:00Z", "2027-06-01", "2027-06-01"},
		// 23:30 UTC ist in Berlin schon der 17.12.: morgen ist der 18.12.
		{"Tomorrow kurz nach Mitternacht Berlin", "2026-12-16T23:30:00Z", "tomorrow", "2026-12-18"},
		// 22:30 UTC am 16.12. ist in Berlin noch der 16.12.
		{"Tomorrow kurz vor Mitternacht Berlin", "2026-12-16T22:30:00Z", "tomorrow", "2026-12-17"},
		// Sommerzeitbeginn am 28.03.2027: 23:30 UTC am 27.03. ist 0:30 Uhr am 28.03. in Berlin.
		{"Tomorrow in der Nacht der Zeitumstellung", "2027-03-27T23:30:00Z", "tomorrow", "2027-03-29"},
		{"Next week über die Zeitumstellung", "2027-03-27T12:00:00Z", "next_week", "2027-03-29"},
	}
	for _, c := range cases {
		got, err := resolveSnoozeDate(c.choice, utc(t, c.now))
		if err != nil || got != c.want {
			t.Errorf("%s: resolveSnoozeDate(%q, %s) = %q, %v; erwartet %q", c.name, c.choice, c.now, got, err, c.want)
		}
	}

	invalid := []struct {
		name   string
		choice string
	}{
		{"heute in Berlin", "2026-12-17"},
		{"gestern in Berlin, in UTC noch heute", "2026-12-16"},
		{"vorgestern", "2026-12-15"},
		{"kein Kalendertag", "2026-02-30"},
		{"deutsches Format", "18.12.2026"},
		{"unbekannte Wahl", "later"},
		{"leer", ""},
	}
	now := utc(t, "2026-12-16T23:30:00Z") // in Berlin 17.12.2026, 0:30 Uhr
	for _, c := range invalid {
		if got, err := resolveSnoozeDate(c.choice, now); err == nil {
			t.Errorf("%s: resolveSnoozeDate(%q) = %q, erwartet Fehler", c.name, c.choice, got)
		}
	}
}

func TestDayRolloverReturnsSnoozedTasks(t *testing.T) {
	env := newM2Env(t)
	old := "2026-12-01 08:00:00.000Z"
	dueMonday := env.plant(t, env.userA, map[string]any{"title": "Montag", "availability": "snoozed", "snooze_date": "2026-12-15", "inbox_at": old})
	dueTuesday := env.plant(t, env.userA, map[string]any{"title": "Dienstag", "availability": "snoozed", "snooze_date": "2026-12-16", "inbox_at": old})
	waiting := env.plant(t, env.userA, map[string]any{"title": "Wartet", "availability": "waiting", "inbox_at": old})
	available := env.plant(t, env.userA, map[string]any{"title": "Verfügbar", "inbox_at": old})
	doneSnoozed := env.plant(t, env.userA, map[string]any{"title": "Erledigt", "status": "done", "completed_at": old, "availability": "snoozed", "snooze_date": "2026-12-15", "inbox_at": old})
	trashSnoozed := env.plant(t, env.userA, map[string]any{"title": "Trash", "availability": "snoozed", "snooze_date": "2026-12-15", "deleted_at": old, "inbox_at": old})

	rollover := func(now string) {
		t.Helper()
		if err := dayRollover(env.app, utc(t, now)); err != nil {
			t.Fatalf("dayRollover(%s): %v", now, err)
		}
	}
	expectSnoozed := func(id, date string) {
		t.Helper()
		r := env.reload(t, id)
		if r.GetString("availability") != "snoozed" || r.GetString("snooze_date") != date {
			t.Fatalf("%s: %s/%s, erwartet weiter snoozed bis %s", r.GetString("title"), r.GetString("availability"), r.GetString("snooze_date"), date)
		}
	}
	expectReturned := func(id, inboxAt string) {
		t.Helper()
		r := env.reload(t, id)
		if r.GetString("availability") != "available" || r.GetString("snooze_date") != "" || r.GetDateTime("inbox_at").String() != inboxAt {
			t.Fatalf("%s: %s/%q/inbox_at %s, erwartet available, leer, %s", r.GetString("title"), r.GetString("availability"), r.GetString("snooze_date"), r.GetDateTime("inbox_at").String(), inboxAt)
		}
	}

	// 14.12.2026, 23:59:59 in Berlin: noch nichts.
	rollover("2026-12-14T22:59:59Z")
	expectSnoozed(dueMonday.Id, "2026-12-15")

	// 15.12.2026, 0:00 in Berlin: zurück in der Inbox, oben einsortiert ab Mitternacht.
	rollover("2026-12-14T23:00:00Z")
	expectReturned(dueMonday.Id, "2026-12-14 23:00:00.000Z")
	expectSnoozed(dueTuesday.Id, "2026-12-16")

	// Erledigte und gelöschte Tasks erreichen ihren Rückkehrtag genauso; Status und Trash bleiben.
	expectReturned(doneSnoozed.Id, "2026-12-14 23:00:00.000Z")
	if r := env.reload(t, doneSnoozed.Id); r.GetString("status") != "done" || r.GetDateTime("completed_at").String() != old {
		t.Fatalf("erledigte Task nach Rückkehrtag: %s %s", r.GetString("status"), r.GetDateTime("completed_at").String())
	}
	expectReturned(trashSnoozed.Id, "2026-12-14 23:00:00.000Z")
	if r := env.reload(t, trashSnoozed.Id); r.GetDateTime("deleted_at").String() != old {
		t.Fatalf("gelöschte Task nach Rückkehrtag: deleted_at %s", r.GetDateTime("deleted_at").String())
	}

	// Wiederholt: nichts ändert sich mehr.
	rollover("2026-12-15T10:00:00Z")
	expectReturned(dueMonday.Id, "2026-12-14 23:00:00.000Z")

	// Lief der Server über Mitternacht nicht, holt der nächste Lauf nach; inbox_at ist trotzdem
	// der Beginn des Rückkehrtags.
	rollover("2026-12-17T09:00:00Z")
	expectReturned(dueTuesday.Id, "2026-12-15 23:00:00.000Z")

	// Wartende und verfügbare Tasks berührt die Umschaltung nicht.
	if r := env.reload(t, waiting.Id); r.GetString("availability") != "waiting" || r.GetDateTime("inbox_at").String() != old {
		t.Fatalf("wartende Task verändert: %s %s", r.GetString("availability"), r.GetDateTime("inbox_at").String())
	}
	if r := env.reload(t, available.Id); r.GetDateTime("inbox_at").String() != old {
		t.Fatalf("verfügbare Task verändert: inbox_at %s", r.GetDateTime("inbox_at").String())
	}
}

func TestDayRolloverAcrossDaylightSavingTime(t *testing.T) {
	env := newM2Env(t)
	spring := env.plant(t, env.userA, map[string]any{"title": "Frühling", "availability": "snoozed", "snooze_date": "2027-03-28"})
	autumn := env.plant(t, env.userA, map[string]any{"title": "Herbst", "availability": "snoozed", "snooze_date": "2027-10-31"})

	check := func(id, now, availability, inboxAt string) {
		t.Helper()
		if err := dayRollover(env.app, utc(t, now)); err != nil {
			t.Fatalf("dayRollover(%s): %v", now, err)
		}
		r := env.reload(t, id)
		if r.GetString("availability") != availability {
			t.Fatalf("%s um %s: %s, erwartet %s", r.GetString("title"), now, r.GetString("availability"), availability)
		}
		if inboxAt != "" && r.GetDateTime("inbox_at").String() != inboxAt {
			t.Fatalf("%s: inbox_at %s, erwartet %s", r.GetString("title"), r.GetDateTime("inbox_at").String(), inboxAt)
		}
	}

	// 28.03.2027, Beginn der Sommerzeit: Mitternacht in Berlin ist noch Winterzeit (UTC+1).
	check(spring.Id, "2027-03-27T22:59:59Z", "snoozed", "")
	check(spring.Id, "2027-03-27T23:00:00Z", "available", "2027-03-27 23:00:00.000Z")

	// 31.10.2027, Ende der Sommerzeit: Mitternacht in Berlin ist noch Sommerzeit (UTC+2).
	check(autumn.Id, "2027-10-30T21:59:59Z", "snoozed", "")
	check(autumn.Id, "2027-10-30T22:00:00Z", "available", "2027-10-30 22:00:00.000Z")
}

func TestDayRolloverRemovesTodayMarksAtMidnight(t *testing.T) {
	env := newM2Env(t)
	old := "2026-12-01 08:00:00.000Z"
	yesterday := env.plant(t, env.userA, map[string]any{"title": "Gestern markiert", "today_mark": "2026-12-14", "inbox_at": old})
	done := env.plant(t, env.userA, map[string]any{"title": "Erledigt", "status": "done", "completed_at": old, "today_mark": "2026-12-14"})

	mark := func(id string) string {
		t.Helper()
		return env.reload(t, id).GetString("today_mark")
	}

	// 14.12., 23:59:59 in Berlin: der Stern steht noch.
	if err := dayRollover(env.app, utc(t, "2026-12-14T22:59:59Z")); err != nil {
		t.Fatalf("dayRollover: %v", err)
	}
	if mark(yesterday.Id) != "2026-12-14" {
		t.Fatalf("Stern vor Mitternacht entfernt")
	}

	// Mitternacht in Berlin: alle Sterne des Vortags sind weg, sonst ändert sich nichts.
	if err := dayRollover(env.app, utc(t, "2026-12-14T23:00:00Z")); err != nil {
		t.Fatalf("dayRollover: %v", err)
	}
	if mark(yesterday.Id) != "" || mark(done.Id) != "" {
		t.Fatalf("Sterne nach Mitternacht: %q, %q; erwartet leer", mark(yesterday.Id), mark(done.Id))
	}
	if r := env.reload(t, yesterday.Id); r.GetString("title") != "Gestern markiert" || r.GetDateTime("inbox_at").String() != old || r.GetString("availability") != "available" {
		t.Fatalf("Mitternacht hat mehr als den Stern geändert: %q %s %s", r.GetString("title"), r.GetDateTime("inbox_at").String(), r.GetString("availability"))
	}

	// Ein nach Mitternacht gesetzter Stern bleibt bis zur nächsten.
	today := env.plant(t, env.userA, map[string]any{"title": "Heute markiert", "today_mark": "2026-12-15"})
	if err := dayRollover(env.app, utc(t, "2026-12-15T22:59:00Z")); err != nil {
		t.Fatalf("dayRollover: %v", err)
	}
	if mark(today.Id) != "2026-12-15" {
		t.Fatalf("Stern des laufenden Tages entfernt")
	}
}

func TestDayRolloverRunsEveryMinute(t *testing.T) {
	env := newM2Env(t)

	for _, job := range env.app.Cron().Jobs() {
		if job.Id() == dayRolloverJobID {
			if job.Expression() != dayRolloverSchedule {
				t.Fatalf("Zeitplan = %q, erwartet %q", job.Expression(), dayRolloverSchedule)
			}
			return
		}
	}
	t.Fatalf("Tagesumschaltung %q ist nicht eingeplant", dayRolloverJobID)
}

func TestInboxAtMarksArrivalInTheInbox(t *testing.T) {
	env := newM2Env(t)
	old := "2026-12-01 08:00:00.000Z"

	// Neu erfasst: jetzt, ein Wert der App zählt nicht.
	created := env.mustCall(t, http.MethodPost, tasksURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "title": "Neu", "status": "open", "availability": "available", "inbox_at": appSuppliedTime,
	})
	assertRecent(t, "inbox_at beim Erfassen", created["inbox_at"])

	task := env.plant(t, env.userA, map[string]any{"title": "Alt", "inbox_at": old}).Id
	unchanged := func(step string, got map[string]any) {
		t.Helper()
		if str(got, "inbox_at") != old {
			t.Fatalf("inbox_at nach %s = %q, erwartet unverändert %s", step, str(got, "inbox_at"), old)
		}
	}

	// Umbenennen, Zuordnen, Stern, Complete/Reopen, Delete/Restore: Position bleibt.
	unchanged("Umbenennen", env.patch(t, task, map[string]any{"title": "Alt umbenannt", "inbox_at": appSuppliedTime}))
	unchanged("Area", env.patch(t, task, map[string]any{"area": "work"}))
	unchanged("Today mark", env.patch(t, task, map[string]any{"today_mark": "x"}))
	unchanged("Complete", env.patch(t, task, map[string]any{"status": "done"}))
	unchanged("Reopen", env.patch(t, task, map[string]any{"status": "open"}))
	unchanged("Delete", env.patch(t, task, map[string]any{"deleted_at": appSuppliedTime}))
	unchanged("Restore", env.patch(t, task, map[string]any{"deleted_at": ""}))

	// Waiting: Position bleibt gemerkt (für Undo). Back to inbox von Hand: jetzt, also oben.
	unchanged("Waiting", env.patch(t, task, map[string]any{"availability": "waiting"}))
	back := env.patch(t, task, map[string]any{"availability": "available"})
	assertRecent(t, "inbox_at nach Back to inbox aus Waiting", back["inbox_at"])

	// Dasselbe für Snooze; ein mitgeschickter fremder Zeitpunkt zählt nicht.
	other := env.plant(t, env.userA, map[string]any{"title": "Zurückgestellt", "inbox_at": old}).Id
	env.patch(t, other, map[string]any{"availability": "snoozed", "snooze_date": "tomorrow"})
	back = env.patch(t, other, map[string]any{"availability": "available", "inbox_at": appSuppliedTime})
	assertRecent(t, "inbox_at nach Back to inbox aus Snoozed", back["inbox_at"])
}

func TestTodayMark(t *testing.T) {
	env := newM2Env(t)
	task := str(env.newTask(t, "Angebot prüfen"), "id")

	// Setzen: die App sendet irgendeinen Wert, der Server speichert den heutigen Tag in Berlin.
	got := env.patch(t, task, map[string]any{"today_mark": "2001-01-01"})
	if str(got, "today_mark") != berlinDay(0) {
		t.Fatalf("today_mark = %q, erwartet %s", str(got, "today_mark"), berlinDay(0))
	}
	// Umbenennen lässt ihn stehen; Entfernen leert ihn.
	if got = env.patch(t, task, map[string]any{"title": "Angebot Meier prüfen"}); str(got, "today_mark") != berlinDay(0) {
		t.Fatalf("today_mark nach Umbenennen = %q", str(got, "today_mark"))
	}
	if got = env.patch(t, task, map[string]any{"today_mark": ""}); str(got, "today_mark") != "" {
		t.Fatalf("today_mark nach Entfernen = %q", str(got, "today_mark"))
	}

	// Waiting und Snooze entfernen den Stern; an wartenden oder zurückgestellten Tasks lässt er
	// sich nicht setzen.
	env.patch(t, task, map[string]any{"today_mark": "x"})
	if got = env.patch(t, task, map[string]any{"availability": "waiting"}); str(got, "today_mark") != "" {
		t.Fatalf("today_mark nach Waiting = %q, erwartet leer", str(got, "today_mark"))
	}
	if got = env.patch(t, task, map[string]any{"today_mark": "x"}); str(got, "today_mark") != "" {
		t.Fatalf("Stern an wartender Task gesetzt: %q", str(got, "today_mark"))
	}
	env.patch(t, task, map[string]any{"availability": "available", "today_mark": "x"})
	if got = env.patch(t, task, map[string]any{"availability": "snoozed", "snooze_date": "tomorrow"}); str(got, "today_mark") != "" {
		t.Fatalf("today_mark nach Snooze = %q, erwartet leer", str(got, "today_mark"))
	}
	if got = env.patch(t, task, map[string]any{"today_mark": "x"}); str(got, "today_mark") != "" {
		t.Fatalf("Stern an zurückgestellter Task gesetzt: %q", str(got, "today_mark"))
	}

	// Complete ändert nur den Status (ADR 0003): der Stern bleibt gespeichert, damit Undo ihn
	// zurückbringt; die App zeigt ihn an erledigten Tasks nicht. Neu setzen geht an ihnen nicht.
	env.patch(t, task, map[string]any{"availability": "available", "today_mark": "x"})
	if got = env.patch(t, task, map[string]any{"status": "done"}); str(got, "today_mark") != berlinDay(0) {
		t.Fatalf("today_mark nach Complete = %q, erwartet unverändert", str(got, "today_mark"))
	}
	if got = env.patch(t, task, map[string]any{"status": "open"}); str(got, "today_mark") != berlinDay(0) {
		t.Fatalf("today_mark nach Undo von Complete = %q", str(got, "today_mark"))
	}
	env.patch(t, task, map[string]any{"today_mark": ""})
	env.patch(t, task, map[string]any{"status": "done"})
	if got = env.patch(t, task, map[string]any{"today_mark": "x"}); str(got, "today_mark") != "" {
		t.Fatalf("Stern an erledigter Task gesetzt: %q", str(got, "today_mark"))
	}

	// Ein Stern vom Vortag, den die Tagesumschaltung noch nicht entfernt hat, verschwindet bei
	// der nächsten Änderung und wird nie zum heutigen.
	stale := env.plant(t, env.userA, map[string]any{"title": "Gestern", "today_mark": berlinDay(-1)})
	if got = env.patch(t, stale.Id, map[string]any{"title": "Gestern umbenannt"}); str(got, "today_mark") != "" {
		t.Fatalf("alter Stern nach Umbenennen = %q, erwartet leer", str(got, "today_mark"))
	}
}

// Undo von Waiting und Snooze: genau diese Änderung an genau dieser Task zurück, also wieder in
// der Inbox an der alten Stelle und mit dem Stern, den die Aktion entfernt hatte. Die App sendet
// dazu availability available, den gespeicherten inbox_at unverändert und today_mark wie vorher.
// Andere Änderungen in der Zwischenzeit bleiben.
func TestUndoWaitingAndSnoozeKeepsOtherChanges(t *testing.T) {
	for _, move := range []map[string]any{
		{"availability": "waiting"},
		{"availability": "snoozed", "snooze_date": "tomorrow"},
	} {
		env := newM2Env(t)
		old := "2026-12-01 08:00:00.000Z"
		a := env.plant(t, env.userA, map[string]any{"title": "Angebot prüfen", "inbox_at": old}).Id
		b := str(env.newTask(t, "Wocheneinkauf erledigen"), "id")
		env.patch(t, a, map[string]any{"today_mark": "x", "area": "work"})

		env.patch(t, a, move)
		// Dazwischen: A umbenannt und einem Project zugeordnet, B umbenannt und markiert.
		project := str(env.newProject(t, env.tokenA, env.userA, "Kunde Meier", "work"), "id")
		env.patch(t, a, map[string]any{"title": "Angebot Meier prüfen", "project": project})
		env.patch(t, b, map[string]any{"title": "Wocheneinkauf Rewe", "today_mark": "x"})
		before := env.get(t, b)

		undone := env.patch(t, a, map[string]any{"availability": "available", "inbox_at": old, "today_mark": "x"})
		if str(undone, "availability") != "available" || str(undone, "snooze_date") != "" {
			t.Fatalf("Undo von %v: %v", move, undone)
		}
		if str(undone, "inbox_at") != old {
			t.Fatalf("Undo von %v: inbox_at %q, erwartet alte Stelle %s", move, str(undone, "inbox_at"), old)
		}
		if str(undone, "today_mark") != berlinDay(0) || str(undone, "area") != "work" {
			t.Fatalf("Undo von %v: Stern %q, Area %q", move, str(undone, "today_mark"), str(undone, "area"))
		}
		if str(undone, "title") != "Angebot Meier prüfen" || str(undone, "project") != project {
			t.Fatalf("Undo von %v hat spätere Änderungen an A zurückgenommen: %v", move, undone)
		}

		after := env.get(t, b)
		for _, field := range []string{"title", "today_mark", "availability", "inbox_at", "status"} {
			if str(after, field) != str(before, field) {
				t.Fatalf("Undo an A hat B geändert: %s %q → %q", field, str(before, field), str(after, field))
			}
		}
	}
}

// Delete/Restore und Complete/Reopen ändern genau ein Feld (ADR 0003): Availability, Rückkehrtag,
// Area und Project bleiben. Reopen einer Task, die vorher wartete, bringt sie zu Waiting zurück.
func TestStatusAndTrashKeepAvailabilityAreaAndProject(t *testing.T) {
	env := newM2Env(t)
	project := str(env.newProject(t, env.tokenA, env.userA, "Kunde Meier", "work"), "id")

	waiting := str(env.newTask(t, "Startseite abstimmen"), "id")
	env.patch(t, waiting, map[string]any{"project": project, "availability": "waiting"})
	snoozed := str(env.newTask(t, "Reifen wechseln"), "id")
	env.patch(t, snoozed, map[string]any{"area": "personal", "availability": "snoozed", "snooze_date": berlinDay(5)})

	expect := func(step, id, availability, snoozeDate, area, projectID string) {
		t.Helper()
		got := env.get(t, id)
		if str(got, "availability") != availability || str(got, "snooze_date") != snoozeDate ||
			str(got, "area") != area || str(got, "project") != projectID {
			t.Fatalf("nach %s: %v, erwartet %s/%q/%s/%q", step, got, availability, snoozeDate, area, projectID)
		}
	}

	for _, step := range []struct {
		name    string
		payload map[string]any
	}{
		{"Complete", map[string]any{"status": "done"}},
		{"Reopen", map[string]any{"status": "open"}},
		{"Delete", map[string]any{"deleted_at": appSuppliedTime}},
		{"Restore", map[string]any{"deleted_at": ""}},
		{"erneutem Complete", map[string]any{"status": "done"}},
		{"Delete einer erledigten Task", map[string]any{"deleted_at": appSuppliedTime}},
		{"Restore einer erledigten Task", map[string]any{"deleted_at": ""}},
		{"Reopen danach", map[string]any{"status": "open"}},
	} {
		env.patch(t, waiting, step.payload)
		env.patch(t, snoozed, step.payload)
		expect(step.name, waiting, "waiting", "", "work", project)
		expect(step.name, snoozed, "snoozed", berlinDay(5), "personal", "")
	}
}
