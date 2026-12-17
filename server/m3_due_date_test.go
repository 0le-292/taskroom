package main

import (
	"net/http"
	"testing"
	"time"
)

// Vorgabe M3 (Issue #27): Due date und sein Zusammenspiel mit Snooze und Day rollover (Spec M3,
// User Stories 14 bis 16). Feld der Collection tasks:
//
//   - due_date: Kalendertag YYYY-MM-DD (Europe/Berlin) oder leer. Die App sendet "today",
//     "tomorrow", ein Datum ab heute oder "" (Remove); den Tag bestimmt der Server. Ein
//     unverändert mitgeschickter, inzwischen vergangener Tag bleibt gültig (überfällige Tasks
//     bleiben bearbeitbar).
//
// Regeln:
//
//   - Snooze: liegt das Due date nach heute, ist snooze_date der frühere Tag aus gewähltem
//     Rückkehrtag und Due date; ist es heute oder vorbei, gilt der gewählte Rückkehrtag.
//   - Due date an einer zurückgestellten Task: früher als snooze_date und nach heute zieht
//     snooze_date vor; heute holt die Task sofort in die Inbox (oben); später oder entfernt
//     verschiebt nichts nach hinten. Wartende Tasks bleiben in Waiting.
//   - Der Day rollover bleibt der einzige Weg der automatischen Rückkehr; er schaut nur auf
//     snooze_date, nie auf due_date.

func TestResolveDueDate(t *testing.T) {
	cases := []struct {
		name   string
		now    string
		choice string
		want   string
	}{
		{"Today", "2026-12-16T09:00:00Z", "today", "2026-12-16"},
		{"Tomorrow", "2026-12-16T09:00:00Z", "tomorrow", "2026-12-17"},
		{"Pick date heute", "2026-12-16T09:00:00Z", "2026-12-16", "2026-12-16"},
		{"Pick date weit voraus", "2026-12-16T09:00:00Z", "2027-06-01", "2027-06-01"},
		{"Remove", "2026-12-16T09:00:00Z", "", ""},
		// 23:30 UTC am 16.12. ist in Berlin schon der 17.12.
		{"Today kurz nach Mitternacht Berlin", "2026-12-16T23:30:00Z", "today", "2026-12-17"},
		{"Tomorrow kurz nach Mitternacht Berlin", "2026-12-16T23:30:00Z", "tomorrow", "2026-12-18"},
		{"Pick date heute in Berlin, in UTC noch morgen", "2026-12-16T23:30:00Z", "2026-12-17", "2026-12-17"},
		// 22:30 UTC am 16.12. ist in Berlin noch der 16.12.
		{"Today kurz vor Mitternacht Berlin", "2026-12-16T22:30:00Z", "today", "2026-12-16"},
		// Sommerzeitbeginn am 28.03.2027: 23:30 UTC am 27.03. ist 0:30 Uhr am 28.03. in Berlin.
		{"Today in der Nacht des Sommerzeitbeginns", "2027-03-27T23:30:00Z", "today", "2027-03-28"},
		{"Tomorrow in der Nacht des Sommerzeitbeginns", "2027-03-27T23:30:00Z", "tomorrow", "2027-03-29"},
		// Sommerzeitende am 31.10.2027: 22:30 UTC am 30.10. ist 0:30 Uhr am 31.10. in Berlin.
		{"Today in der Nacht des Sommerzeitendes", "2027-10-30T22:30:00Z", "today", "2027-10-31"},
		{"Tomorrow in der Nacht des Sommerzeitendes", "2027-10-30T22:30:00Z", "tomorrow", "2027-11-01"},
	}
	for _, c := range cases {
		got, err := resolveDueDate(c.choice, utc(t, c.now))
		if err != nil || got != c.want {
			t.Errorf("%s: resolveDueDate(%q, %s) = %q, %v; erwartet %q", c.name, c.choice, c.now, got, err, c.want)
		}
	}

	invalid := []struct {
		name   string
		choice string
	}{
		{"gestern in Berlin, in UTC noch heute", "2026-12-16"},
		{"vorgestern", "2026-12-15"},
		{"kein Kalendertag", "2026-02-30"},
		{"deutsches Format", "18.12.2026"},
		{"Wahl des Snooze, nicht des Due date", "next_week"},
		{"unbekannte Wahl", "later"},
		{"mit Leerzeichen", " 2026-12-20"},
	}
	now := utc(t, "2026-12-16T23:30:00Z") // in Berlin 17.12.2026, 0:30 Uhr
	for _, c := range invalid {
		if got, err := resolveDueDate(c.choice, now); err == nil {
			t.Errorf("%s: resolveDueDate(%q) = %q, erwartet Fehler", c.name, c.choice, got)
		}
	}
}

func TestDueDateThroughTheInterface(t *testing.T) {
	avoidBerlinMidnight(t)
	env := newM2Env(t)
	task := str(env.newTask(t, "Umzug planen"), "id")

	for _, c := range []struct{ choice, want string }{
		{"today", berlinDay(0)},
		{"tomorrow", berlinDay(1)},
		{berlinDay(30), berlinDay(30)},
		{berlinDay(0), berlinDay(0)},
		{"", ""},
		{"tomorrow", berlinDay(1)},
	} {
		if got := env.patch(t, task, map[string]any{"due_date": c.choice}); str(got, "due_date") != c.want {
			t.Fatalf("due_date %q gespeichert als %q, erwartet %q", c.choice, str(got, "due_date"), c.want)
		}
	}
	for _, choice := range []string{berlinDay(-1), "2026-02-30", "18.12.2026", "next_week", "later"} {
		if status, _ := env.call(t, http.MethodPatch, tasksURL+"/"+task, env.tokenA, map[string]any{"due_date": choice}); isSuccess(status) {
			t.Fatalf("due_date %q angenommen", choice)
		}
	}
	if got := env.get(t, task); str(got, "due_date") != berlinDay(1) {
		t.Fatalf("Due date nach abgewiesenen Änderungen: %q", str(got, "due_date"))
	}

	// Auch beim Anlegen bestimmt der Server den Tag.
	created := env.mustCall(t, http.MethodPost, tasksURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "title": "Mit Due date", "status": "open", "availability": "available", "due_date": "tomorrow",
	})
	if str(created, "due_date") != berlinDay(1) {
		t.Fatalf("Due date beim Anlegen: %q, erwartet %s", str(created, "due_date"), berlinDay(1))
	}
	if status, _ := env.call(t, http.MethodPost, tasksURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "title": "Mit falschem Due date", "status": "open", "availability": "available", "due_date": "later",
	}); isSuccess(status) {
		t.Fatalf("Due date \"later\" beim Anlegen angenommen")
	}

	// Ein Due date ändert weder Availability noch die Stelle in der Inbox.
	before := env.get(t, task)
	after := env.patch(t, task, map[string]any{"due_date": berlinDay(5)})
	if str(after, "availability") != "available" || str(after, "inbox_at") != str(before, "inbox_at") {
		t.Fatalf("Due date hat die Inbox verändert: %v → %v", before, after)
	}

	// Eine überfällige Task bleibt bearbeitbar, ihr Due date bleibt stehen.
	overdue := env.plant(t, env.userA, map[string]any{"title": "Überfällig", "due_date": berlinDay(-3)})
	if got := env.patch(t, overdue.Id, map[string]any{"title": "Überfällig, umbenannt"}); str(got, "due_date") != berlinDay(-3) {
		t.Fatalf("Umbenennen einer überfälligen Task: due_date %q", str(got, "due_date"))
	}
	if got := env.patch(t, overdue.Id, map[string]any{"due_date": berlinDay(-3)}); str(got, "due_date") != berlinDay(-3) {
		t.Fatalf("unverändert mitgeschicktes vergangenes Due date: %q", str(got, "due_date"))
	}
	if status, _ := env.call(t, http.MethodPatch, tasksURL+"/"+overdue.Id, env.tokenA, map[string]any{"due_date": berlinDay(-2)}); isSuccess(status) {
		t.Fatalf("anderes vergangenes Due date angenommen")
	}
}

func TestSnoozeReturnsAtTheLatestOnDueDate(t *testing.T) {
	avoidBerlinMidnight(t)
	env := newM2Env(t)

	snooze := func(due, choice string) map[string]any {
		t.Helper()
		task := str(env.newTask(t, "Task"), "id")
		if due != "" {
			env.patch(t, task, map[string]any{"due_date": due})
		}
		return env.patch(t, task, map[string]any{"availability": "snoozed", "snooze_date": choice})
	}

	cases := []struct {
		name, due, choice, want string
	}{
		{"Due date vor dem gewählten Tag", berlinDay(3), berlinDay(10), berlinDay(3)},
		{"Due date nach dem gewählten Tag", berlinDay(10), "tomorrow", berlinDay(1)},
		{"Due date am gewählten Tag", berlinDay(3), berlinDay(3), berlinDay(3)},
		{"Due date morgen, Next week", "tomorrow", "next_week", berlinDay(1)},
		{"Next week mit Due date in drei Tagen", berlinDay(3), "next_week", min(berlinNextMonday(), berlinDay(3))},
		{"Due date heute: gewählter Tag gilt", "today", "tomorrow", berlinDay(1)},
		{"Due date heute, Pick date", "today", berlinDay(5), berlinDay(5)},
		{"ohne Due date", "", berlinDay(5), berlinDay(5)},
	}
	for _, c := range cases {
		got := snooze(c.due, c.choice)
		if str(got, "availability") != "snoozed" || str(got, "snooze_date") != c.want {
			t.Errorf("%s: %s bis %q, erwartet snoozed bis %s", c.name, str(got, "availability"), str(got, "snooze_date"), c.want)
		}
	}

	// Due date schon vorbei: gewählter Tag gilt, sonst käme die Task sofort zurück.
	overdue := env.plant(t, env.userA, map[string]any{"title": "Überfällig", "due_date": berlinDay(-2)})
	if got := env.patch(t, overdue.Id, map[string]any{"availability": "snoozed", "snooze_date": berlinDay(5)}); str(got, "snooze_date") != berlinDay(5) {
		t.Fatalf("überfällige Task zurückstellen: snooze_date %q, erwartet %s", str(got, "snooze_date"), berlinDay(5))
	}

	// Due date heute, bis morgen zurückgestellt: ein unverändert mitgeschicktes Due date holt sie
	// nicht zurück, nur eine Änderung des Due date tut das.
	todayDue := snooze("today", "tomorrow")
	for _, resent := range []string{"today", berlinDay(0)} {
		got := env.patch(t, str(todayDue, "id"), map[string]any{"title": "Umbenannt", "due_date": resent})
		if str(got, "availability") != "snoozed" || str(got, "snooze_date") != berlinDay(1) {
			t.Fatalf("Due date %q unverändert mitgeschickt: %s bis %q, erwartet snoozed bis %s", resent, str(got, "availability"), str(got, "snooze_date"), berlinDay(1))
		}
	}

	// Erneutes Zurückstellen einer zurückgestellten Task folgt derselben Regel.
	again := snooze(berlinDay(3), "tomorrow")
	if got := env.patch(t, str(again, "id"), map[string]any{"snooze_date": berlinDay(10)}); str(got, "snooze_date") != berlinDay(3) {
		t.Fatalf("erneutes Zurückstellen: snooze_date %q, erwartet %s", str(got, "snooze_date"), berlinDay(3))
	}
}

func TestDueDateOnSnoozedOrWaitingTask(t *testing.T) {
	avoidBerlinMidnight(t)
	env := newM2Env(t)
	older := env.newTask(t, "Schon in der Inbox")
	task := str(env.newTask(t, "Reifen wechseln"), "id")
	env.patch(t, task, map[string]any{"availability": "snoozed", "snooze_date": berlinDay(10)})

	expect := func(got map[string]any, availability, snoozeDate, dueDate string) {
		t.Helper()
		if str(got, "availability") != availability || str(got, "snooze_date") != snoozeDate || str(got, "due_date") != dueDate {
			t.Fatalf("%s bis %q, due %q; erwartet %s bis %q, due %q", str(got, "availability"), str(got, "snooze_date"), str(got, "due_date"), availability, snoozeDate, dueDate)
		}
	}

	// Früher als der Rückkehrtag: zieht ihn vor.
	expect(env.patch(t, task, map[string]any{"due_date": berlinDay(4)}), "snoozed", berlinDay(4), berlinDay(4))
	// Später: verschiebt nichts nach hinten.
	expect(env.patch(t, task, map[string]any{"due_date": berlinDay(20)}), "snoozed", berlinDay(4), berlinDay(20))
	// Entfernt: ebenso.
	expect(env.patch(t, task, map[string]any{"due_date": ""}), "snoozed", berlinDay(4), "")
	// Gleicher Tag: bleibt.
	expect(env.patch(t, task, map[string]any{"due_date": berlinDay(4)}), "snoozed", berlinDay(4), berlinDay(4))
	expect(env.patch(t, task, map[string]any{"due_date": "tomorrow"}), "snoozed", berlinDay(1), berlinDay(1))

	// Heute: sofort zurück in die Inbox, oben.
	back := env.patch(t, task, map[string]any{"due_date": "today"})
	expect(back, "available", "", berlinDay(0))
	assertRecent(t, "inbox_at", back["inbox_at"])
	if str(back, "inbox_at") <= str(older, "inbox_at") {
		t.Fatalf("inbox_at %q nach Due date heute, erwartet jetzt und nach %q", str(back, "inbox_at"), str(older, "inbox_at"))
	}

	// Wartende Tasks bleiben in Waiting; ihr Due date wird nur angezeigt.
	waiting := str(env.newTask(t, "Angebot prüfen"), "id")
	before := env.patch(t, waiting, map[string]any{"availability": "waiting"})
	after := env.patch(t, waiting, map[string]any{"due_date": "today"})
	if str(after, "availability") != "waiting" || str(after, "inbox_at") != str(before, "inbox_at") || str(after, "due_date") != berlinDay(0) {
		t.Fatalf("wartende Task mit Due date heute: %v", after)
	}
}

func TestDayRolloverReturnsSnoozedTaskOnDueDate(t *testing.T) {
	avoidBerlinMidnight(t)
	env := newM2Env(t)
	rollover := func(now time.Time) {
		t.Helper()
		if err := dayRollover(env.app, now); err != nil {
			t.Fatalf("dayRollover(%s): %v", now, err)
		}
	}
	snoozed := func(title, due, choice string) string {
		t.Helper()
		task := str(env.newTask(t, title), "id")
		env.patch(t, task, map[string]any{"due_date": due})
		env.patch(t, task, map[string]any{"availability": "snoozed", "snooze_date": choice})
		return task
	}
	expect := func(id, availability, inboxAt string) {
		t.Helper()
		r := env.reload(t, id)
		if r.GetString("availability") != availability {
			t.Fatalf("%s: %s bis %q, erwartet %s", r.GetString("title"), r.GetString("availability"), r.GetString("snooze_date"), availability)
		}
		if inboxAt != "" && r.GetDateTime("inbox_at").String() != inboxAt {
			t.Fatalf("%s: inbox_at %s, erwartet %s", r.GetString("title"), r.GetDateTime("inbox_at").String(), inboxAt)
		}
	}

	dueToday := snoozed("Due date heute", "today", "tomorrow")
	dueSoon := snoozed("Due date übermorgen", berlinDay(2), berlinDay(10))
	dueLater := snoozed("Due date in drei Tagen", berlinDay(3), berlinDay(10))

	// Due date heute, aber bis morgen zurückgestellt: die Umschaltung holt sie heute nicht.
	rollover(time.Now())
	expect(dueToday, "snoozed", "")

	// Am Due date ab 0:00 Uhr Berlin zurück, inbox_at = Mitternacht.
	midnight, midnightText := berlinMidnight(t, berlinDay(2))
	rollover(midnight.Add(-time.Second))
	expect(dueSoon, "snoozed", "")
	rollover(midnight)
	expect(dueSoon, "available", midnightText)
	expect(dueLater, "snoozed", "")

	// Nach einer Serverpause holt der nächste Lauf nach, inbox_at bleibt die Mitternacht des Due date.
	later, laterText := berlinMidnight(t, berlinDay(3))
	rollover(later.Add(2*24*time.Hour + 9*time.Hour))
	expect(dueLater, "available", laterText)
	expect(dueSoon, "available", midnightText)
}
