package main

import (
	"maps"
	"net/http"
	"reflect"
	"testing"
	"time"
)

// Vorgabe M10 (Issue #141) für #143: was der Beginn einer Period für Snoozed bedeutet (Spec M10, Stories 15 bis 18; ADR 0008).
//
// Die Regel greift nur, wenn die Task offen und Snoozed ist und sich ihr Beginn ändert oder eine Period dazukommt. Liegt der
// Beginn nach heute (Berlin), ist er das neue Snooze date, höchstens das Due date, genau wie bei Snooze von Hand. Liegt er heute
// oder früher, kommt sie sofort zurück, oben in die Inbox. Danach bringt die vorhandene Tagesumschaltung sie zurück; die weiß
// nichts von der Timeline. Es gilt, was zuletzt getan wurde.

// assertMoved erwartet, dass sich an einer Task seit before nur Availability, Snooze date und der Platz in der Inbox geändert haben.
func (env m2Env) assertMoved(t *testing.T, when string, before map[string]map[string]any, task string) {
	t.Helper()

	got, want := env.get(t, task), maps.Clone(before[task])
	for _, record := range []map[string]any{got, want} {
		for _, key := range []string{"availability", "snooze_date", "inbox_at", "updated"} {
			delete(record, key)
		}
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("%s: mehr geändert als Snoozed:\n%v\nvorher\n%v", when, got, want)
	}
}

func TestStartDecidesWhenASnoozedTaskReturns(t *testing.T) {
	for _, c := range []struct {
		name      string
		due       string
		first     [2]string // Period vor dem Zurückstellen von Hand, leer = keine
		snoozed   string    // von Hand zurückgestellt bis
		then      [2]string
		want      string // Snooze date danach, "" = in der Inbox
		unchanged bool   // die Task wird gar nicht angefasst
	}{
		{name: "neue Period", snoozed: "2027-02-01", then: [2]string{"2027-01-14", "2027-01-16"}, want: "2027-01-14"},
		{name: "neue Period nach dem Snooze date", snoozed: "2027-01-08", then: [2]string{"2027-01-14", "2027-01-16"}, want: "2027-01-14"},
		{name: "beginnt morgen", snoozed: "2027-02-01", then: [2]string{"2027-01-05", "2027-01-05"}, want: "2027-01-05"},
		{name: "beginnt heute", snoozed: "2027-02-01", then: [2]string{"2027-01-04", "2027-01-05"}},
		{name: "begann gestern", snoozed: "2027-02-01", then: [2]string{"2027-01-03", "2027-01-05"}},
		{name: "ist schon vorbei", snoozed: "2027-02-01", then: [2]string{"2026-12-28", "2026-12-30"}},
		{name: "Beginn nach hinten", first: [2]string{"2027-01-14", "2027-01-16"}, snoozed: "2027-01-14", then: [2]string{"2027-01-18", "2027-01-20"}, want: "2027-01-18"},
		{name: "Beginn nach vorn", first: [2]string{"2027-01-14", "2027-01-16"}, snoozed: "2027-01-14", then: [2]string{"2027-01-12", "2027-01-16"}, want: "2027-01-12"},
		{name: "Beginn auf heute gezogen", first: [2]string{"2027-01-14", "2027-01-16"}, snoozed: "2027-01-14", then: [2]string{"2027-01-04", "2027-01-16"}},
		{name: "nur das Ende", first: [2]string{"2027-01-14", "2027-01-16"}, snoozed: "2027-01-20", then: [2]string{"2027-01-14", "2027-01-31"}, want: "2027-01-20", unchanged: true},
		{name: "nur das Ende, Beginn vorbei", first: [2]string{"2026-12-28", "2027-01-06"}, snoozed: "2027-01-20", then: [2]string{"2026-12-28", "2027-01-31"}, want: "2027-01-20", unchanged: true},
		{name: "Period entfernt", first: [2]string{"2027-01-14", "2027-01-16"}, snoozed: "2027-01-20", want: "2027-01-20", unchanged: true},
		{name: "derselbe Tag wie das Snooze date", snoozed: "2027-01-14", then: [2]string{"2027-01-14", "2027-01-16"}, want: "2027-01-14"},
		{name: "Due date vor dem Beginn", due: "2027-01-10", snoozed: "2027-01-08", then: [2]string{"2027-01-14", "2027-01-16"}, want: "2027-01-10"},
		{name: "Due date am Beginn", due: "2027-01-14", snoozed: "2027-01-08", then: [2]string{"2027-01-14", "2027-01-16"}, want: "2027-01-14"},
		{name: "Due date nach dem Beginn", due: "2027-01-15", snoozed: "2027-01-08", then: [2]string{"2027-01-14", "2027-01-16"}, want: "2027-01-14"},
		{name: "heute fällig, Beginn heute", due: "2027-01-04", snoozed: "2027-01-08", then: [2]string{"2027-01-04", "2027-01-04"}},
		// Trotz fälligem Due date von Hand zurückgestellt: Auch hier gilt der gewählte Tag, wie bei Snooze (Spec M3).
		{name: "heute fällig und trotzdem zurückgestellt", due: "2027-01-04", snoozed: "2027-01-08", then: [2]string{"2027-01-14", "2027-01-16"}, want: "2027-01-14"},
	} {
		t.Run(c.name, func(t *testing.T) {
			setBerlinNoon(t, "2027-01-04") // Montag
			env := newM2Env(t)
			project, timeline := env.newTimeline(t, "Werkstatt einrichten")
			task := env.newTaskIn(t, project, "Lampen anbringen")
			if c.due != "" {
				env.patch(t, task, map[string]any{"due_date": c.due})
			}
			if c.first[0] != "" {
				env.plan(t, timeline, task, c.first[0], c.first[1])
			}
			env.patch(t, task, map[string]any{"availability": "snoozed", "snooze_date": c.snoozed})
			before := env.snapshot(t, task)

			setClock(t, "2027-01-04T15:30:00Z")
			env.plan(t, timeline, task, c.then[0], c.then[1])
			got := env.get(t, task)
			assertPlace(t, "danach", got, c.want)
			env.assertMoved(t, "danach", before, task)
			if c.unchanged {
				env.assertUntouched(t, "danach", before, task)
			}
			if want := clockText(); c.want == "" && str(got, "inbox_at") != want {
				t.Fatalf("zurück in der Inbox mit inbox_at %s, erwartet %s: Sie steht nicht oben", str(got, "inbox_at"), want)
			}

			// Zweimal senden ergibt dasselbe wie einmal, auch wenn der Nutzer sie inzwischen anders zurückgestellt hat.
			env.patch(t, task, map[string]any{"availability": "snoozed", "snooze_date": "2027-01-29"})
			byHand := env.snapshot(t, task)
			env.plan(t, timeline, task, c.then[0], c.then[1])
			env.assertUntouched(t, "nach der Wiederholung", byHand, task)
		})
	}
}

// Überfällig und trotzdem von Hand zurückgestellt: Auch dann gilt der Beginn und nicht das Due date, das längst vorbei ist.
func TestPlanningAnOverdueSnoozedTask(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	project, timeline := env.newTimeline(t, "Werkstatt einrichten")
	task := env.newTaskIn(t, project, "Lampen anbringen")
	env.patch(t, task, map[string]any{"due_date": "2027-01-04"})
	setBerlinNoon(t, "2027-01-06")
	env.patch(t, task, map[string]any{"availability": "snoozed", "snooze_date": "2027-01-08"})
	env.plan(t, timeline, task, "2027-01-14", "2027-01-16")
	assertPlace(t, "überfällig", env.get(t, task), "2027-01-14")
}

// Heute ist der Tag in Berlin, nicht der in UTC: Um 0:30 Uhr beginnt schon, was für diesen Tag geplant ist.
func TestPlanningUsesTheDayInBerlin(t *testing.T) {
	for _, c := range []struct{ now, snoozedUntil string }{
		{"2027-01-13T22:59:59Z", "2027-01-14"}, {"2027-01-13T23:30:00Z", ""}, {"2027-01-14T22:59:59Z", ""},
	} {
		setClock(t, c.now)
		env := newM2Env(t)
		project, timeline := env.newTimeline(t, "Werkstatt einrichten")
		task := env.newPlannedTask(t, timeline, "Lampen anbringen", "2027-01-14", "2027-01-16")
		assertPlace(t, "angelegt um "+c.now, env.get(t, task), c.snoozedUntil)

		moved := env.newTaskIn(t, project, "Regale aufbauen")
		env.patch(t, moved, map[string]any{"availability": "snoozed", "snooze_date": "2027-02-01"})
		env.plan(t, timeline, moved, "2027-01-14", "2027-01-16")
		assertPlace(t, "verschoben um "+c.now, env.get(t, moved), c.snoozedUntil)
	}
}

// Was nicht Snoozed oder schon erledigt ist, fasst die Timeline nicht an, in keinem Feld (Stories 14, 17 und 18).
func TestPlanningTouchesOnlySnoozedTasks(t *testing.T) {
	for name, patches := range map[string][]map[string]any{
		"verfügbar":                   nil,
		"mit Stern und überfällig":    {{"due_date": "2027-01-04", "today_mark": "today"}},
		"wartet":                      {{"availability": "waiting"}},
		"erledigt":                    {{"status": "done"}},
		"zurückgestellt und erledigt": {{"availability": "snoozed", "snooze_date": "2027-02-01"}, {"status": "done"}},
		"wartend und erledigt":        {{"availability": "waiting"}, {"status": "done"}},
		"wiederkehrend in der Inbox":  {{"due_date": "2027-01-31", "repeat": "monthly", "show_in_inbox": 3}},
		"blockiert":                   nil,
	} {
		t.Run(name, func(t *testing.T) {
			setBerlinNoon(t, "2027-01-04")
			env := newM2Env(t)
			project, timeline := env.newTimeline(t, "Werkstatt einrichten")
			task := env.newTaskIn(t, project, "Boden streichen")
			for _, patch := range patches {
				env.patch(t, task, patch)
			}
			if name == "blockiert" {
				env.block(t, task, env.newTaskIn(t, project, "Platz freiräumen"))
			}
			before := env.snapshot(t, task)
			setClock(t, "2027-01-05T09:00:00Z")
			for _, days := range [][2]string{
				{"2027-01-14", "2027-01-16"}, {"2027-01-18", "2027-01-20"}, {"2027-01-18", "2027-01-25"}, {"2027-01-04", "2027-01-05"}, {"", ""},
			} {
				undo := env.plan(t, timeline, task, days[0], days[1])
				env.assertUntouched(t, "nach "+days[0], before, task)
				if !env.undoPeriod(t, task, undo) {
					t.Fatalf("Undo von %v ohne Wirkung", days)
				}
				env.assertUntouched(t, "nach Undo", before, task)
				env.plan(t, timeline, task, days[0], days[1])
			}
		})
	}
}

// Es gilt immer, was zuletzt getan wurde (Spec M10, Period).
func TestTheLastActionWins(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	_, timeline := env.newTimeline(t, "Werkstatt einrichten")
	task := env.newPlannedTask(t, timeline, "Lampen anbringen", "2027-01-14", "2027-01-16")
	place := func(when, snoozedUntil string) {
		t.Helper()
		assertPlace(t, when, env.get(t, task), snoozedUntil)
	}
	env.patch(t, task, map[string]any{"snooze_date": "2027-01-20"})
	env.assertPeriod(t, "von Hand zurückgestellt", task, "2027-01-14", "2027-01-16")
	env.plan(t, timeline, task, "2027-01-14", "2027-01-22")
	place("nur das Ende gezogen", "2027-01-20")
	env.plan(t, timeline, task, "2027-01-15", "2027-01-23")
	place("Beginn erneut verschoben", "2027-01-15")

	env.patch(t, task, map[string]any{"availability": "available"})
	env.plan(t, timeline, task, "2027-01-18", "2027-01-25")
	place("nach Back to inbox verschoben", "")
	// Until it starts in Move ist das vorhandene Snooze mit dem Beginn als Tag. Danach folgt sie dem Balken wieder.
	env.patch(t, task, map[string]any{"availability": "snoozed", "snooze_date": "2027-01-18"})
	env.plan(t, timeline, task, "2027-01-21", "2027-01-25")
	place("nach Until it starts verschoben", "2027-01-21")

	env.patch(t, task, map[string]any{"availability": "waiting"})
	env.plan(t, timeline, task, "2027-01-25", "2027-01-26")
	if got := env.get(t, task); str(got, "availability") != "waiting" {
		t.Fatalf("wartende Task: %v", got)
	}
}

// Die vorhandene Tagesumschaltung holt sie um Mitternacht zu Beginn in die Inbox, auch nach einer Pause des Servers.
func TestPlannedTaskReturnsOnItsFirstDay(t *testing.T) {
	for _, c := range []struct{ name, start, lastMoment, midnight string }{
		{"im Winter", "2027-01-14", "2027-01-13T22:59:59Z", "2027-01-13T23:00:00Z"},
		{"am Tag, an dem die Sommerzeit beginnt", "2027-03-28", "2027-03-27T22:59:59Z", "2027-03-27T23:00:00Z"},
		{"am ersten Tag nach dem Wechsel auf Sommerzeit", "2027-03-29", "2027-03-28T21:59:59Z", "2027-03-28T22:00:00Z"},
		{"am Tag, an dem die Winterzeit beginnt", "2027-10-31", "2027-10-30T21:59:59Z", "2027-10-30T22:00:00Z"},
		{"am ersten Tag nach dem Wechsel auf Winterzeit", "2027-11-01", "2027-10-31T22:59:59Z", "2027-10-31T23:00:00Z"},
		{"an Neujahr", "2028-01-01", "2027-12-31T22:59:59Z", "2027-12-31T23:00:00Z"},
	} {
		for _, pause := range []time.Duration{0, 75 * time.Hour} {
			t.Run(c.name+", Pause "+pause.String(), func(t *testing.T) {
				setBerlinNoon(t, "2027-01-04")
				env := newM2Env(t)
				project, timeline := env.newTimeline(t, "Werkstatt einrichten")
				task := env.newPlannedTask(t, timeline, "Lampen anbringen", "2027-01-08", "2027-01-08")
				env.plan(t, timeline, task, c.start, c.start)
				before := env.snapshot(t, task)
				env.newTaskIn(t, project, "schon da")
				rollover := func(at time.Time) {
					t.Helper()
					setClock(t, at.Format(time.RFC3339))
					if err := dayRollover(env.app, clock()); err != nil {
						t.Fatal(err)
					}
				}

				rollover(utc(t, c.lastMoment))
				env.assertUntouched(t, "eine Sekunde vorher", before, task)
				env.assertWidgetTitles(t, "eine Sekunde vorher", "schon da")

				rollover(utc(t, c.midnight).Add(pause))
				got := env.get(t, task)
				assertPlace(t, "an ihrem ersten Tag", got, "")
				if want := utc(t, c.midnight).Format(storedTimeLayout); str(got, "inbox_at") != want {
					t.Fatalf("inbox_at %s, erwartet Mitternacht in Berlin, %s", str(got, "inbox_at"), want)
				}
				env.assertWidgetTitles(t, "an ihrem ersten Tag", "Lampen anbringen", "schon da")
				env.assertPeriod(t, "an ihrem ersten Tag", task, c.start, c.start)
				env.assertMoved(t, "an ihrem ersten Tag", before, task)
			})
		}
	}
}

// „Fertig, wenn“ der Spec: Wird der Balken verschoben, kommt die Task am neuen Beginn und nicht am alten.
func TestMovedTaskReturnsOnlyOnItsNewStart(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	_, timeline := env.newTimeline(t, "Werkstatt einrichten")
	task := env.newPlannedTask(t, timeline, "Lampen anbringen", "2027-01-14", "2027-01-16")
	env.plan(t, timeline, task, "2027-01-18", "2027-01-20")
	for _, day := range []struct{ date, snoozedUntil string }{{"2027-01-14", "2027-01-18"}, {"2027-01-17", "2027-01-18"}, {"2027-01-18", ""}} {
		setBerlinNoon(t, day.date)
		if err := dayRollover(env.app, clock()); err != nil {
			t.Fatal(err)
		}
		assertPlace(t, "am "+day.date, env.get(t, task), day.snoozedUntil)
	}
}

// Blocked und Snoozed zugleich: Sie kommt an ihrem Beginn zurück und steht unter Blocked, bis der Blocker erledigt ist (Story 18).
func TestPlannedTaskWithAnOpenBlocker(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	project, timeline := env.newTimeline(t, "Werkstatt einrichten")
	blocker := env.newTaskIn(t, project, "Boden streichen")
	task := env.newPlannedTask(t, timeline, "Regale aufbauen", "2027-01-14", "2027-01-16")
	env.block(t, task, blocker)
	env.plan(t, timeline, task, "2027-01-15", "2027-01-16")
	assertPlace(t, "trotz Blocker", env.get(t, task), "2027-01-15")

	setBerlinNoon(t, "2027-01-15")
	if err := dayRollover(env.app, clock()); err != nil {
		t.Fatal(err)
	}
	assertPlace(t, "am Beginn", env.get(t, task), "")
	env.assertWidgetTitles(t, "am Beginn", "Boden streichen")
	env.patch(t, blocker, map[string]any{"status": "done"})
	env.assertWidgetTitles(t, "Blocker erledigt", "Regale aufbauen")
}

// Undo stellt Period und Snoozed gemeinsam wieder her.
func TestUndoOfAPlanRestoresPeriodAndSnoozed(t *testing.T) {
	for _, c := range []struct {
		name    string
		first   [2]string
		snoozed string
		then    [2]string
	}{
		{"neue Period", [2]string{}, "2027-02-01", [2]string{"2027-01-14", "2027-01-16"}},
		{"neue Period, gleich zurück", [2]string{}, "2027-02-01", [2]string{"2027-01-04", "2027-01-16"}},
		{"verschoben", [2]string{"2027-01-14", "2027-01-16"}, "2027-01-14", [2]string{"2027-01-18", "2027-01-20"}},
		{"verschoben, von Hand zurückgestellt", [2]string{"2027-01-14", "2027-01-16"}, "2027-01-20", [2]string{"2027-01-18", "2027-01-20"}},
		{"auf heute gezogen", [2]string{"2027-01-14", "2027-01-16"}, "2027-01-14", [2]string{"2027-01-04", "2027-01-16"}},
		{"nur das Ende", [2]string{"2027-01-14", "2027-01-16"}, "2027-01-14", [2]string{"2027-01-14", "2027-01-20"}},
		{"entfernt", [2]string{"2027-01-14", "2027-01-16"}, "2027-01-14", [2]string{}},
	} {
		t.Run(c.name, func(t *testing.T) {
			setBerlinNoon(t, "2027-01-04")
			env := newM2Env(t)
			project, timeline := env.newTimeline(t, "Werkstatt einrichten")
			task := env.newTaskIn(t, project, "Lampen anbringen")
			if c.first[0] != "" {
				env.plan(t, timeline, task, c.first[0], c.first[1])
			}
			env.patch(t, task, map[string]any{"availability": "snoozed", "snooze_date": c.snoozed, "due_date": "2027-02-10"})
			before := env.snapshot(t, task)

			undo := env.plan(t, timeline, task, c.then[0], c.then[1])
			if undo == nil {
				t.Fatal("kein undo")
			}
			// Was mit dem Planen nichts zu tun hat, darf sich inzwischen ändern und bleibt (GLOSSARY.md, Undo).
			setClock(t, "2027-01-04T11:00:05Z")
			env.patch(t, task, map[string]any{"title": "Lampen", "note": "drei Stück"})
			env.newChecklistItem(t, task, "Dübel")
			before[task]["title"], before[task]["note"] = "Lampen", "drei Stück"

			if !env.undoPeriod(t, task, undo) {
				t.Fatal("Undo ohne Wirkung")
			}
			assertPlace(t, "nach Undo", env.get(t, task), c.snoozed)
			env.assertMoved(t, "nach Undo", before, task)
			env.assertPeriod(t, "nach Undo", task, c.first[0], c.first[1])

			// Noch einmal gesendet, ändert es nichts mehr.
			state, restored := env.toolState(t, testTimelines), env.snapshot(t, task)
			env.undoPeriod(t, task, undo)
			env.assertToolsUnchanged(t, "nach dem zweiten Undo", testTimelines, state)
			env.assertUntouched(t, "nach dem zweiten Undo", restored, task)
		})
	}
}

// Hat sich die Task inzwischen anders geändert, tut Undo nichts.
func TestUndoOfAPlanLeavesLaterChangesAlone(t *testing.T) {
	patch := func(fields map[string]any) func(*testing.T, m2Env, string, string) {
		return func(t *testing.T, env m2Env, _, task string) { env.patch(t, task, fields) }
	}
	plan := func(startsOn, endsOn string) func(*testing.T, m2Env, string, string) {
		return func(t *testing.T, env m2Env, timeline, task string) { env.plan(t, timeline, task, startsOn, endsOn) }
	}
	for name, later := range map[string]func(t *testing.T, env m2Env, timeline, task string){
		"erneut verschoben":     plan("2027-01-25", "2027-01-26"),
		"nur das Ende gezogen":  plan("2027-01-18", "2027-01-26"),
		"Period entfernt":       plan("", ""),
		"anders zurückgestellt": patch(map[string]any{"snooze_date": "2027-01-29"}),
		"Back to inbox":         patch(map[string]any{"availability": "available"}),
		"wartet":                patch(map[string]any{"availability": "waiting"}),
		"erledigt":              patch(map[string]any{"status": "done"}),
		"im Trash":              patch(map[string]any{"deleted_at": appSuppliedTime}),
		"umgezogen": func(t *testing.T, env m2Env, _, task string) {
			env.patch(t, task, map[string]any{"project": env.newProjectID(t, "Homelab")})
		},
		"Timeline gelöscht": func(t *testing.T, env m2Env, timeline, _ string) { env.deleteTool(t, testTimelines, timeline) },
	} {
		t.Run(name, func(t *testing.T) {
			setBerlinNoon(t, "2027-01-04")
			env := newM2Env(t)
			_, timeline := env.newTimeline(t, "Werkstatt einrichten")
			task := env.newPlannedTask(t, timeline, "Lampen anbringen", "2027-01-14", "2027-01-16")
			undo := env.plan(t, timeline, task, "2027-01-18", "2027-01-20")
			setClock(t, "2027-01-04T11:00:05Z")
			later(t, env, timeline, task)
			state, before := env.toolState(t, testTimelines), env.snapshot(t, task)

			if env.undoPeriod(t, task, undo) {
				t.Fatal("Undo hat gegriffen")
			}
			env.assertToolsUnchanged(t, "nach Undo", testTimelines, state)
			env.assertUntouched(t, "nach Undo", before, task)
		})
	}
}

// Kurz vor Mitternacht verschoben, kurz danach Undo: Der alte Beginn ist inzwischen heute. Dann steht sie in der Inbox, als
// wäre sie nie verschoben worden.
func TestUndoOfAPlanAcrossMidnight(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	_, timeline := env.newTimeline(t, "Werkstatt einrichten")
	task := env.newPlannedTask(t, timeline, "Lampen anbringen", "2027-01-14", "2027-01-16")
	setClock(t, "2027-01-13T22:59:55Z")
	undo := env.plan(t, timeline, task, "2027-01-18", "2027-01-20")

	setClock(t, "2027-01-13T23:00:02Z")
	if err := dayRollover(env.app, clock()); err != nil {
		t.Fatal(err)
	}
	if !env.undoPeriod(t, task, undo) {
		t.Fatal("Undo ohne Wirkung")
	}
	env.assertPeriod(t, "nach Undo", task, "2027-01-14", "2027-01-16")
	got := env.get(t, task)
	assertPlace(t, "nach Undo", got, "")
	if _, midnight := berlinMidnight(t, "2027-01-14"); str(got, "inbox_at") != midnight {
		t.Fatalf("inbox_at %s, erwartet %s", str(got, "inbox_at"), midnight)
	}
}

// Ein inzwischen gesetztes Due date gilt auch nach Undo: Zurück kommt sie spätestens dann (Spec M3).
func TestUndoOfAPlanRespectsANewDueDate(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	project, timeline := env.newTimeline(t, "Werkstatt einrichten")
	task := env.newTaskIn(t, project, "Lampen anbringen")
	env.patch(t, task, map[string]any{"availability": "snoozed", "snooze_date": "2027-02-01"})
	undo := env.plan(t, timeline, task, "2027-01-14", "2027-01-16")
	env.patch(t, task, map[string]any{"due_date": "2027-01-20"})
	if !env.undoPeriod(t, task, undo) {
		t.Fatal("Undo ohne Wirkung")
	}
	assertPlace(t, "nach Undo", env.get(t, task), "2027-01-20")
}

func TestUndoOfAPlanIsLimited(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	_, timeline := env.newTimeline(t, "Werkstatt einrichten")
	task := env.newPlannedTask(t, timeline, "Lampen anbringen", "2027-01-14", "2027-01-16")
	other := env.newPlannedTask(t, timeline, "Regale aufbauen", "2027-01-14", "2027-01-16")
	undo := env.plan(t, timeline, task, "2027-01-18", "2027-01-20")
	env.plan(t, timeline, other, "2027-01-18", "2027-01-20")

	refuse := func(why string, status int, task, token string, undo any) {
		t.Helper()
		env.assertToolRefuses(t, why, testTimelines, status, http.MethodPost, undoPeriodURL(task), token, map[string]any{"undo": undo}, other)
	}
	refuse("anonym", http.StatusUnauthorized, task, "", undo)
	refuse("fremd", http.StatusNotFound, task, env.tokenB, undo)
	refuse("unbekannte Task", http.StatusNotFound, "gibtesnicht0000", env.tokenA, undo)
	refuse("undo einer anderen Task", http.StatusBadRequest, other, env.tokenA, undo)
	for why, undo := range map[string]any{"ohne undo": nil, "leeres undo": map[string]any{}, "Unsinn": "Unsinn"} {
		refuse(why, http.StatusBadRequest, task, env.tokenA, undo)
	}
}

// Period und Snoozed ändern sich zusammen oder gar nicht, beim Planen und beim Undo.
func TestPlanningFailsAsAWhole(t *testing.T) {
	setBerlinNoon(t, "2027-01-04")
	env := newM2Env(t)
	_, timeline := env.newTimeline(t, "Werkstatt einrichten")
	task := env.newPlannedTask(t, timeline, "Lampen anbringen", "2027-01-14", "2027-01-16")
	fails := func(why, url string, payload map[string]any) {
		t.Helper()
		state, before := env.toolState(t, testTimelines), env.snapshot(t, task)
		repair := env.breakWrites(t, "UPDATE", "tasks")
		status, body := env.call(t, http.MethodPost, url, env.tokenA, payload)
		repair()
		if isSuccess(status) {
			t.Fatalf("%s: Erfolg gemeldet: %v", why, body)
		}
		env.assertToolsUnchanged(t, why, testTimelines, state)
		env.assertUntouched(t, why, before, task)
	}
	fails("Planen", periodCallURL(task), periodCall(timeline, "2027-01-18", "2027-01-20"))
	undo := env.plan(t, timeline, task, "2027-01-18", "2027-01-20")
	fails("Undo", undoPeriodURL(task), map[string]any{"undo": undo})
	if !env.undoPeriod(t, task, undo) {
		t.Fatal("Undo beim zweiten Versuch ohne Wirkung")
	}
	assertPlace(t, "nach Undo", env.get(t, task), "2027-01-14")
}
