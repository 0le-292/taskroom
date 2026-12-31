package main

import (
	"maps"
	"net/http"
	"reflect"
	"slices"
	"testing"
	"time"

	"github.com/pocketbase/dbx"
)

// Vorgabe M9 (Issue #120), Repeat: einstellen und abhaken. Spec M9, Stories 19 bis 24 und 27, ADR 0007. Was Undo und
// Reopen tun, steht in m9_repeat_undo_test.go. Neue Felder der Collection tasks:
//
//   - repeat:        "", monthly oder yearly. Nur mit due_date. Wer due_date entfernt, entfernt auch Repeat.
//   - show_in_inbox: wie viele Tage vor dem Due date die nächste Task in die Inbox kommt, 0 = am Due date. Monatlich
//     höchstens 27, jährlich höchstens 364. Ohne Repeat immer 0. Wirkt erst auf die nächste Task.
//   - repeat_day:    der ursprüngliche Kalendertag (1 bis 31), ohne Repeat 0. Setzt nur der Server: aus dem Due date, wenn
//     dieses oder repeat sich ändert. Die nächste Task erbt ihn, damit aus dem 31.01. der 28.02. und dann der 31.03. wird.
//   - next_task:     an einer erledigten Task die ID der dabei entstandenen, sonst leer. Setzt nur der Server.
//
// Erledigen legt in derselben Transaktion genau eine nächste Task an, auf jedem Weg. repeat, repeat_day und
// show_in_inbox gehen auf sie über.

func TestRepeatNeedsADueDate(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	id := str(env.newTask(t, "Miete überweisen"), "id")
	url := tasksURL + "/" + id
	assertRepeat(t, "neue Task", env.get(t, id), "", "", 0, 0)

	env.assertRepeatRefused(t, "ohne Due date", http.StatusBadRequest, http.MethodPatch, url, env.tokenA, map[string]any{"repeat": "monthly"})
	env.assertRepeatRefused(t, "ohne Due date anlegen", http.StatusBadRequest, http.MethodPost, tasksURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "title": "Miete", "status": "open", "availability": "available", "repeat": "monthly",
	})
	env.patch(t, id, map[string]any{"due_date": "2027-03-31"})
	for _, value := range []string{"weekly", "daily", "Monthly", "never"} {
		env.assertRepeatRefused(t, value, http.StatusBadRequest, http.MethodPatch, url, env.tokenA, map[string]any{"repeat": value})
	}

	assertRepeat(t, "Monthly", env.patch(t, id, map[string]any{"repeat": "monthly"}), "2027-03-31", "monthly", 31, 0)
	assertRepeat(t, "Yearly", env.patch(t, id, map[string]any{"repeat": "yearly", "show_in_inbox": 30}), "2027-03-31", "yearly", 31, 30)
	assertRepeat(t, "Never", env.patch(t, id, map[string]any{"repeat": ""}), "2027-03-31", "", 0, 0)

	env.patch(t, id, map[string]any{"repeat": "monthly", "show_in_inbox": 3})
	assertRepeat(t, "ohne Due date", env.patch(t, id, map[string]any{"due_date": ""}), "", "", 0, 0)
	assertRepeat(t, "Due date wieder da", env.patch(t, id, map[string]any{"due_date": "2027-04-01"}), "2027-04-01", "", 0, 0)
	assertRepeat(t, "beides zusammen", env.patch(t, id, map[string]any{"due_date": "tomorrow", "repeat": "yearly"}), "2027-03-04", "yearly", 4, 0)
}

func TestShowInInboxHasLimits(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	id := env.repeating(t, "Miete überweisen", "2027-03-31", "monthly", 0)
	url := tasksURL + "/" + id

	for repeat, values := range map[string]struct{ good, bad []any }{
		"monthly": {[]any{0, 1, 3, 7, 27}, []any{28, 364, -1, 1.5}},
		"yearly":  {[]any{0, 1, 28, 364}, []any{365, -1, 0.5}},
	} {
		for _, value := range values.good {
			got := env.patch(t, id, map[string]any{"repeat": repeat, "show_in_inbox": value})
			assertRepeat(t, repeat, got, "2027-03-31", repeat, 31, value.(int))
		}
		for _, value := range values.bad {
			env.assertRepeatRefused(t, repeat, http.StatusBadRequest, http.MethodPatch, url, env.tokenA,
				map[string]any{"repeat": repeat, "show_in_inbox": value})
		}
	}

	// Von jährlich auf monatlich passt ein langer Vorlauf nicht mehr. Die App schickt dann beides.
	env.patch(t, id, map[string]any{"repeat": "yearly", "show_in_inbox": 300})
	env.assertRepeatRefused(t, "monatlich mit 300 Tagen", http.StatusBadRequest, http.MethodPatch, url, env.tokenA, map[string]any{"repeat": "monthly"})
	assertRepeat(t, "beides", env.patch(t, id, map[string]any{"repeat": "monthly", "show_in_inbox": 27}), "2027-03-31", "monthly", 31, 27)

	// Ohne Repeat gibt es keinen Vorlauf.
	env.patch(t, id, map[string]any{"repeat": ""})
	assertRepeat(t, "Vorlauf ohne Repeat", env.patch(t, id, map[string]any{"show_in_inbox": 3}), "2027-03-31", "", 0, 0)
}

// Der gemerkte Tag und die nächste Task kommen nie von der App.
func TestRepeatIgnoresWhatOnlyTheServerKnows(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	other := str(env.newTask(t, "Andere"), "id")
	id := env.repeating(t, "Miete überweisen", "2027-03-15", "monthly", 0)

	got := env.patch(t, id, map[string]any{"repeat_day": 31, "next_task": other})
	assertRepeat(t, "nach dem Versuch", got, "2027-03-15", "monthly", 15, 0)
	if str(got, "next_task") != "" {
		t.Errorf("next_task %q von der App übernommen", str(got, "next_task"))
	}
	done, next := env.mustComplete(t, id)
	got = env.patch(t, str(done, "id"), map[string]any{"next_task": other, "title": "Miete März"})
	if str(got, "next_task") != str(next, "id") {
		t.Errorf("next_task %q, erwartet weiter %q", str(got, "next_task"), str(next, "id"))
	}
	got = env.patch(t, str(done, "id"), map[string]any{"next_task": ""})
	if str(got, "next_task") != str(next, "id") {
		t.Errorf("next_task ließ sich leeren")
	}
}

// Repeat und Show in inbox zu wählen ändert an der Task selbst nichts: Sie gelten ab der nächsten.
func TestChoosingRepeatMovesNothing(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	for name, fields := range map[string]map[string]any{
		"verfügbar mit Stern": {"today_mark": "today"},
		"zurückgestellt":      {"availability": "snoozed", "snooze_date": "2027-03-20"},
		"wartend":             {"availability": "waiting"},
	} {
		id := str(env.newTask(t, name), "id")
		env.patch(t, id, map[string]any{"due_date": "2027-03-31"})
		env.patch(t, id, fields)
		before := env.get(t, id)

		got := env.patch(t, id, map[string]any{"repeat": "monthly", "show_in_inbox": 27})
		assertRepeat(t, name, got, "2027-03-31", "monthly", 31, 27)
		for _, key := range append([]string{"updated"}, repeatFields...) {
			delete(got, key)
			delete(before, key)
		}
		if !reflect.DeepEqual(got, before) {
			t.Errorf("%s: mehr geändert als Repeat:\n%v\nvorher\n%v", name, got, before)
		}
	}
}

func TestNextTaskTakesOverTheContent(t *testing.T) {
	setClock(t, "2027-01-15T11:00:00Z")
	env := newM2Env(t)
	project := env.newProjectID(t, "Haushalt")
	board := env.newBoard(t, project, "Laufendes")
	id, _ := env.newCard(t, board, "Doing", "Miete überweisen")
	before, after := env.newTaskIn(t, project, "Kontostand prüfen"), env.newTaskIn(t, project, "Beleg ablegen")
	env.block(t, id, before)
	env.block(t, after, id)
	env.patch(t, id, map[string]any{
		"note": "  Verwendungszweck: Wohnung 4\n", "due_date": "2027-01-31", "repeat": "monthly", "show_in_inbox": 3, "today_mark": "today",
	})
	for _, title := range []string{"Betrag prüfen", "IBAN prüfen", "überweisen", "Beleg speichern"} {
		env.newChecklistItem(t, id, title)
	}
	list := env.checklist(t, id)
	env.mustCall(t, http.MethodPatch, checklistURL+"/"+str(list[1], "id"), env.tokenA, map[string]any{"done": true})
	env.mustCall(t, http.MethodPatch, checklistURL+"/"+str(list[3], "id"), env.tokenA, map[string]any{"position": num(list[1], "position") - 0.5})
	env.newProgress(t, id, "Bank war nicht erreichbar")
	list = env.checklist(t, id)
	old, world := env.get(t, id), env.world(t)

	done, next := env.mustComplete(t, id)

	want := maps.Clone(old)
	maps.Copy(want, map[string]any{
		"due_date": "2027-02-28", "availability": "snoozed", "snooze_date": "2027-02-25", "today_mark": "", "inbox_at": clockText(),
	})
	got := maps.Clone(next)
	for _, key := range []string{"id", "created", "updated"} {
		if str(got, key) == "" || (key == "id" && got[key] == want[key]) {
			t.Fatalf("nächste Task: %s = %v", key, got[key])
		}
		delete(got, key)
		delete(want, key)
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("nächste Task:\n%v\nerwartet\n%v", got, want)
	}

	// Die Checklist kommt mit: dieselbe Reihenfolge, alle Punkte offen. Die alte bleibt, wie sie war.
	copied := env.checklist(t, str(next, "id"))
	if !slices.Equal(field(copied, "title"), field(list, "title")) {
		t.Errorf("Checklist %v, erwartet %v", field(copied, "title"), field(list, "title"))
	}
	for i, item := range copied {
		if flag(item, "done") || str(item, "owner") != env.userA.Id || (i > 0 && num(item, "position") <= num(copied[i-1], "position")) {
			t.Errorf("Punkt %d der nächsten Task: %v", i, item)
		}
	}
	// Sonst ist nichts dazugekommen: keine Progress updates, keine Blocker, keine Card.
	now := env.world(t)
	for _, base := range []string{progressURL, blockersURL, boardsURL, columnsURL, cardsURL} {
		if !reflect.DeepEqual(now[base], world[base]) {
			t.Errorf("%s geändert:\n%v\nvorher\n%v", base, now[base], world[base])
		}
	}
	if got := env.checklist(t, id); !reflect.DeepEqual(got, list) {
		t.Errorf("Checklist der erledigten Task:\n%v\nvorher\n%v", got, list)
	}

	// An der erledigten ändern sich nur Status und Repeat.
	want = maps.Clone(old)
	maps.Copy(want, map[string]any{
		"status": "done", "completed_at": clockText(), "next_task": next["id"],
		"repeat": "", "repeat_day": 0.0, "show_in_inbox": 0.0, "updated": done["updated"],
	})
	if !reflect.DeepEqual(done, want) {
		t.Fatalf("erledigte Task:\n%v\nerwartet\n%v", done, want)
	}
}

// Wer in derselben Anfrage noch etwas ändert, ändert auch die folgende.
func TestNextTaskUsesWhatCompleteBringsAlong(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	id := env.repeating(t, "Miete überweisen", "2027-03-31", "monthly", 0)
	_, next := env.nextAfter(t, id, map[string]any{"status": "done", "title": "  Neue Miete ", "note": "ab März mehr"})
	if str(next, "title") != "Neue Miete" || str(next, "note") != "ab März mehr" {
		t.Fatalf("nächste Task: %v", next)
	}

	// Repeat in derselben Anfrage abgewählt: Dann entsteht nichts.
	if done, next := env.nextAfter(t, str(next, "id"), map[string]any{"status": "done", "repeat": ""}); next != nil {
		t.Fatalf("trotz Never entstanden: %v, %v", done, next)
	}
}

// nextAfter ist complete mit weiteren Feldern.
func (env m2Env) nextAfter(t *testing.T, id string, fields map[string]any) (done, next map[string]any) {
	t.Helper()

	before := env.count(t, "tasks")
	done = env.patch(t, id, fields)
	return done, env.nextOf(t, done, before)
}

// Jede Reihe hakt eine Wiederholung immer am Due date ab und nennt alle folgenden Tage.
func TestRepeatDates(t *testing.T) {
	for _, c := range []struct {
		name, repeat string
		day          int
		dates        []string
	}{
		{"gewöhnlich, über den Jahreswechsel", "monthly", 15, []string{"2027-11-15", "2027-12-15", "2028-01-15"}},
		{"der 31.", "monthly", 31, []string{"2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31", "2027-06-30", "2027-07-31", "2027-08-31"}},
		{"der 31. über den Jahreswechsel im Schaltjahr", "monthly", 31, []string{"2027-12-31", "2028-01-31", "2028-02-29", "2028-03-31"}},
		{"der 30.", "monthly", 30, []string{"2027-01-30", "2027-02-28", "2027-03-30", "2027-04-30"}},
		{"der 29.", "monthly", 29, []string{"2027-01-29", "2027-02-28", "2027-03-29"}},
		{"der 29. im Schaltjahr", "monthly", 29, []string{"2028-01-29", "2028-02-29", "2028-03-29"}},
		{"der 28. bleibt der 28.", "monthly", 28, []string{"2027-02-28", "2027-03-28"}},
		{"der Erste", "monthly", 1, []string{"2027-03-01", "2027-04-01", "2027-05-01"}},
		{"jährlich", "yearly", 1, []string{"2027-03-01", "2028-03-01", "2029-03-01"}},
		{"jährlich an Silvester", "yearly", 31, []string{"2027-12-31", "2028-12-31"}},
		{"jährlich am 29. Februar", "yearly", 29, []string{"2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"}},
		{"jährlich am 28. Februar", "yearly", 28, []string{"2027-02-28", "2028-02-28"}},
	} {
		t.Run(c.name, func(t *testing.T) {
			setBerlinNoon(t, c.dates[0])
			env := newM2Env(t)
			id := env.repeating(t, "Wiederkehrend", c.dates[0], c.repeat, 0)
			for _, due := range c.dates[1:] {
				_, next := env.mustComplete(t, id)
				assertRepeat(t, "nächste Task", next, due, c.repeat, c.day, 0)
				assertPlace(t, "nächste Task", next, due)
				id = str(next, "id")
				setBerlinNoon(t, due)
			}
		})
	}
}

// Gezählt wird vom bisherigen Due date aus, nie vom Tag des Abhakens. Es wird nichts übersprungen (Story 24).
func TestRepeatCountsFromTheDueDate(t *testing.T) {
	setBerlinNoon(t, "2027-01-01")
	env := newM2Env(t)
	early := env.repeating(t, "Zu früh", "2027-05-10", "monthly", 0)
	late := env.repeating(t, "Miete überweisen", "2027-01-01", "monthly", 0)

	setBerlinNoon(t, "2027-04-20")
	_, next := env.mustComplete(t, early)
	assertRepeat(t, "zu früh abgehakt", next, "2027-06-10", "monthly", 10, 0)
	assertPlace(t, "zu früh abgehakt", next, "2027-06-10")

	// Die Miete ab Januar liegt bis zum 20. April: dreimal sofort überfällig in der Inbox, oben, dann erst zurückgestellt.
	id := late
	for _, due := range []string{"2027-02-01", "2027-03-01", "2027-04-01"} {
		_, next = env.mustComplete(t, id)
		assertRepeat(t, "zu spät abgehakt", next, due, "monthly", 1, 0)
		assertPlace(t, "überfällig", next, "")
		if str(next, "inbox_at") != clockText() {
			t.Fatalf("inbox_at %q, erwartet jetzt", str(next, "inbox_at"))
		}
		id = str(next, "id")
	}
	_, next = env.mustComplete(t, id)
	assertRepeat(t, "eingeholt", next, "2027-05-01", "monthly", 1, 0)
	assertPlace(t, "eingeholt", next, "2027-05-01")
}

func TestShowInInboxDecidesWhenTheNextAppears(t *testing.T) {
	for _, c := range []struct {
		name, due, repeat string
		show              int
		now, snoozedUntil string
	}{
		{"am Due date", "2027-01-01", "monthly", 0, "2027-01-01T11:00:00Z", "2027-02-01"},
		{"drei Tage vorher", "2027-01-01", "monthly", 3, "2027-01-01T11:00:00Z", "2027-01-29"},
		{"eine Woche vorher", "2027-01-01", "monthly", 7, "2027-01-01T11:00:00Z", "2027-01-25"},
		{"höchstens 27 Tage", "2027-01-01", "monthly", 27, "2027-01-01T11:00:00Z", "2027-01-05"},
		{"27 Tage im kürzesten Monat", "2027-02-01", "monthly", 27, "2027-02-01T11:00:00Z", "2027-02-02"},
		{"höchstens 364 Tage", "2027-03-01", "yearly", 364, "2027-03-01T11:00:00Z", "2027-03-03"},
		{"über die Sommerzeit", "2027-03-01", "monthly", 7, "2027-03-01T11:00:00Z", "2027-03-25"},
		{"über die Winterzeit", "2027-10-05", "monthly", 7, "2027-10-05T11:00:00Z", "2027-10-29"},
		{"am Vorabend, eine Sekunde vor Mitternacht", "2027-01-01", "monthly", 3, "2027-01-28T22:59:59Z", "2027-01-29"},
		{"Tag gerade erreicht", "2027-01-01", "monthly", 3, "2027-01-28T23:00:00Z", ""},
		{"Tag schon vorbei, noch nicht fällig", "2027-01-01", "monthly", 7, "2027-01-30T11:00:00Z", ""},
		{"am neuen Due date, eine Sekunde nach Mitternacht", "2027-01-01", "monthly", 0, "2027-01-31T23:00:01Z", ""},
		{"am Tag vor dem neuen Due date", "2027-01-01", "monthly", 0, "2027-01-31T22:59:59Z", "2027-02-01"},
	} {
		t.Run(c.name, func(t *testing.T) {
			setBerlinNoon(t, c.due)
			env := newM2Env(t)
			id := env.repeating(t, "Miete überweisen", c.due, c.repeat, c.show)
			setClock(t, c.now)
			_, next := env.mustComplete(t, id)
			assertPlace(t, c.name, next, c.snoozedUntil)
			if num(next, "show_in_inbox") != float64(c.show) || str(next, "inbox_at") != clockText() {
				t.Fatalf("nächste Task: %v", next)
			}
		})
	}
}

// Wartet die Task, ist sie zurückgestellt oder blockiert, entsteht die nächste genauso. Sie wartet selbst auf nichts.
func TestNextTaskDoesNotInheritTheAvailability(t *testing.T) {
	setBerlinNoon(t, "2027-01-01")
	env := newM2Env(t)
	for name, fields := range map[string]map[string]any{
		"wartend":        {"availability": "waiting"},
		"zurückgestellt": {"availability": "snoozed", "snooze_date": "2027-01-20"},
	} {
		id := env.repeating(t, name, "2027-01-01", "monthly", 0)
		env.patch(t, id, fields)
		_, next := env.mustComplete(t, id)
		assertPlace(t, name, next, "2027-02-01")
	}
	overdue := env.repeating(t, "wartend und zu spät", "2027-01-01", "monthly", 0)
	env.patch(t, overdue, map[string]any{"availability": "waiting"})
	setBerlinNoon(t, "2027-02-10")
	_, next := env.mustComplete(t, overdue)
	assertPlace(t, "wartend und zu spät", next, "")
}

// Die nächste kommt über die vorhandene Tagesumschaltung in die Inbox, auch nach einer Pause des Servers.
func TestNextTaskReturnsByTheDayRollover(t *testing.T) {
	setBerlinNoon(t, "2027-03-01")
	env := newM2Env(t)
	_, next := env.mustComplete(t, env.repeating(t, "Miete überweisen", "2027-03-01", "monthly", 3))
	_, later := env.mustComplete(t, env.repeating(t, "Strom ablesen", "2027-03-02", "monthly", 0))
	rollover := func(now time.Time) {
		t.Helper()
		clock = func() time.Time { return now }
		if err := dayRollover(env.app, now); err != nil {
			t.Fatal(err)
		}
	}

	midnight, midnightText := berlinMidnight(t, "2027-03-29") // der Tag nach dem Beginn der Sommerzeit
	rollover(midnight.Add(-time.Second))
	env.assertWidgetTitles(t, "eine Sekunde vorher")
	rollover(midnight)
	env.assertWidgetTitles(t, "drei Tage vor dem Due date", "Miete überweisen")
	got := env.get(t, str(next, "id"))
	assertPlace(t, "zurück", got, "")
	assertRepeat(t, "zurück", got, "2027-04-01", "monthly", 1, 3)
	if str(got, "inbox_at") != midnightText {
		t.Errorf("inbox_at %q, erwartet %q", str(got, "inbox_at"), midnightText)
	}

	dueMidnight, dueText := berlinMidnight(t, "2027-04-02")
	rollover(dueMidnight.Add(5*24*time.Hour + 9*time.Hour))
	if got := env.get(t, str(later, "id")); str(got, "availability") != "available" || str(got, "inbox_at") != dueText {
		t.Errorf("nach der Pause des Servers: %v, erwartet in der Inbox seit %s", got, dueText)
	}
	if n := env.count(t, "tasks"); n != 4 {
		t.Errorf("%d Tasks statt 4: Der Kalender legt nie etwas an", n)
	}
}

// waysToComplete sind alle Wege, eine Task zu erledigen. Jeder ist eine Anfrage, die auch zweimal ankommen kann.
func (env m2Env) waysToComplete(board testBoard, task, card string) map[string]request {
	return map[string]request{
		"Kästchen oder Knopf": {http.MethodPatch, tasksURL + "/" + task, map[string]any{"status": "done"}},
		"Card nach Done":      {http.MethodPost, cardCallURL + "/" + card + "/move", map[string]any{"column": board.columns["Done"]}},
	}
}

func TestEveryWayCreatesExactlyOneNextTask(t *testing.T) {
	for _, way := range []string{"Kästchen oder Knopf", "Card nach Done"} {
		t.Run(way, func(t *testing.T) {
			setBerlinNoon(t, "2027-01-31")
			env := newM2Env(t)
			board := env.newBoard(t, env.newProjectID(t, "Haushalt"), "Laufendes")
			task, card := env.newCard(t, board, "Doing", "Miete überweisen")
			env.patch(t, task, map[string]any{"due_date": "2027-01-31", "repeat": "monthly", "show_in_inbox": 3})
			env.newChecklistItem(t, task, "überweisen")
			complete := env.waysToComplete(board, task, card)[way]

			answer := env.mustCall(t, complete.method, complete.url, env.tokenA, complete.payload)
			if way == "Card nach Done" {
				answer, _ = answer["task"].(map[string]any)
			}
			next := env.nextOf(t, answer, 1)
			if next == nil {
				t.Fatalf("keine nächste Task: %v", answer)
			}
			assertRepeat(t, "nächste Task", next, "2027-02-28", "monthly", 31, 3)
			assertPlace(t, "nächste Task", next, "2027-02-25")
			if got := field(env.checklist(t, str(next, "id")), "title"); !slices.Equal(got, []string{"überweisen"}) {
				t.Errorf("Checklist %v", got)
			}
			env.assertPlaces(t, "nach dem Erledigen", board, places{"Doing": {"Miete überweisen"}})

			// Die Antwort ging verloren, die App oder das andere Gerät sendet noch einmal, auf jedem Weg.
			world := env.world(t)
			for name, again := range env.waysToComplete(board, task, card) {
				env.mustCall(t, again.method, again.url, env.tokenA, again.payload)
				env.assertWorld(t, "noch einmal: "+name, world)
			}
			env.patch(t, task, map[string]any{"title": "Miete Januar", "status": "done"})
			if n := env.count(t, "tasks"); n != 2 {
				t.Fatalf("%d Tasks statt 2", n)
			}
		})
	}
}

func TestSimultaneousCompletesCreateOneNextTask(t *testing.T) {
	setBerlinNoon(t, "2027-01-31")
	env := newM2Env(t)
	project := env.newProjectID(t, "Haushalt")
	for round := range 5 {
		board := env.newBoard(t, project, "Laufendes")
		task, card := env.newCard(t, board, "Doing", "Miete überweisen")
		env.patch(t, task, map[string]any{"due_date": "2027-01-31", "repeat": "monthly"})
		env.newChecklistItem(t, task, "überweisen")
		ways := env.waysToComplete(board, task, card)
		check, move := ways["Kästchen oder Knopf"], ways["Card nach Done"]
		rename := request{http.MethodPatch, tasksURL + "/" + task, map[string]any{"note": "vom anderen Gerät"}}

		statuses := env.simultaneously(t, check, move, check, rename, move)
		for _, status := range statuses {
			if !isSuccess(status) {
				t.Fatalf("Antworten %v", statuses)
			}
		}
		if got, want := env.count(t, "tasks"), 2*(round+1); got != want {
			t.Fatalf("Runde %d: %d Tasks, erwartet %d", round, got, want)
		}
		if got, want := env.count(t, "checklist_items"), 2*(round+1); got != want {
			t.Fatalf("Runde %d: %d Punkte, erwartet %d", round, got, want)
		}
		done := env.get(t, task)
		assertRepeat(t, "nächste Task", env.get(t, str(done, "next_task")), "2027-02-28", "monthly", 31, 0)
		if str(done, "note") != "vom anderen Gerät" {
			t.Fatalf("die gleichzeitige Änderung ging verloren: %v", done)
		}
	}
}

// Scheitert das Anlegen, bleibt auch die alte offen: beides oder nichts.
func TestCompleteFailsAsAWhole(t *testing.T) {
	for _, way := range []string{"Kästchen oder Knopf", "Card nach Done"} {
		for _, broken := range []struct{ event, table string }{{"INSERT", "tasks"}, {"INSERT", "checklist_items"}, {"UPDATE", "tasks"}} {
			t.Run(way+", "+broken.event+" "+broken.table, func(t *testing.T) {
				setBerlinNoon(t, "2027-01-31")
				env := newM2Env(t)
				board := env.newBoard(t, env.newProjectID(t, "Haushalt"), "Laufendes")
				task, card := env.newCard(t, board, "Doing", "Miete überweisen")
				env.patch(t, task, map[string]any{"due_date": "2027-01-31", "repeat": "monthly"})
				env.newChecklistItem(t, task, "überweisen")
				complete := env.waysToComplete(board, task, card)[way]
				world := env.world(t)

				repair := env.breakWrites(t, broken.event, broken.table)
				if status, body := env.call(t, complete.method, complete.url, env.tokenA, complete.payload); isSuccess(status) {
					t.Errorf("Erfolg gemeldet, obwohl nichts gespeichert ist: %v", body)
				}
				repair()
				env.assertWorld(t, "nach dem Fehler", world)

				env.mustCall(t, complete.method, complete.url, env.tokenA, complete.payload)
				if n := env.count(t, "tasks"); n != 2 {
					t.Fatalf("beim zweiten Versuch %d Tasks statt 2", n)
				}
			})
		}
	}
}

// Ein Due date von Hand setzt den gemerkten Tag neu, alles andere lässt ihn stehen.
func TestRememberedDayFollowsTheDueDate(t *testing.T) {
	setBerlinNoon(t, "2027-01-31")
	env := newM2Env(t)
	_, next := env.mustComplete(t, env.repeating(t, "Miete überweisen", "2027-01-31", "monthly", 0))
	id := str(next, "id")

	for why, fields := range map[string]map[string]any{
		"umbenannt":                        {"title": "Miete Februar"},
		"Due date unverändert mitgesendet": {"due_date": "2027-02-28"},
		"Repeat unverändert mitgesendet":   {"repeat": "monthly"},
		"anderer Vorlauf":                  {"show_in_inbox": 3},
		"in die Inbox geholt":              {"availability": "available"},
	} {
		if got := env.patch(t, id, fields); num(got, "repeat_day") != 31 {
			t.Errorf("%s: gemerkter Tag %v, erwartet 31", why, got["repeat_day"])
		}
	}
	env.patch(t, id, map[string]any{"show_in_inbox": 0})
	assertRepeat(t, "auf den 15. gelegt", env.patch(t, id, map[string]any{"due_date": "2027-03-15"}), "2027-03-15", "monthly", 15, 0)
	assertRepeat(t, "zurück auf den 28.", env.patch(t, id, map[string]any{"due_date": "2027-02-28"}), "2027-02-28", "monthly", 28, 0)
	_, next = env.mustComplete(t, id)
	assertRepeat(t, "nächste Task", next, "2027-03-28", "monthly", 28, 0)

	// Auch wer Repeat neu wählt, meint den Tag, der dasteht.
	_, next = env.mustComplete(t, env.repeating(t, "Versicherung", "2027-01-31", "monthly", 0))
	assertRepeat(t, "auf jährlich umgestellt", env.patch(t, str(next, "id"), map[string]any{"repeat": "yearly"}), "2027-02-28", "yearly", 28, 0)
}

// Im Trash ruht die Wiederholung, Restore setzt sie fort (Story 27).
func TestRepeatInTheTrash(t *testing.T) {
	setBerlinNoon(t, "2027-01-31")
	env := newM2Env(t)
	id := env.repeating(t, "Miete überweisen", "2027-01-31", "monthly", 3)

	deleted := env.patch(t, id, map[string]any{"deleted_at": appSuppliedTime})
	assertRepeat(t, "im Trash", deleted, "2027-01-31", "monthly", 31, 3)
	setBerlinNoon(t, "2027-02-10")
	if err := dayRollover(env.app, clock()); err != nil {
		t.Fatal(err)
	}
	if done, next := env.complete(t, id); next != nil {
		t.Fatalf("im Trash erledigt, trotzdem entstanden: %v, %v", done, next)
	}
	env.patch(t, id, map[string]any{"status": "open"})
	if n := env.count(t, "tasks"); n != 1 {
		t.Fatalf("%d Tasks statt 1", n)
	}

	other := env.repeating(t, "Strom ablesen", "2027-02-10", "monthly", 0)
	env.patch(t, other, map[string]any{"deleted_at": appSuppliedTime})
	restored := env.patch(t, other, map[string]any{"deleted_at": ""})
	assertRepeat(t, "nach Restore", restored, "2027-02-10", "monthly", 10, 0)
	_, next := env.mustComplete(t, other)
	assertRepeat(t, "nach Restore erledigt", next, "2027-03-10", "monthly", 10, 0)
}

// Purge entfernt nur die eine Task. Weder die erledigte noch die neue nimmt die andere mit.
func TestPurgeKeepsTheOtherTask(t *testing.T) {
	for _, purged := range []string{"erledigte", "nächste"} {
		t.Run(purged, func(t *testing.T) {
			setBerlinNoon(t, "2027-01-31")
			env := newM2Env(t)
			done, next := env.mustComplete(t, env.repeating(t, "Miete überweisen", "2027-01-31", "monthly", 0))
			gone, kept := done, next
			if purged == "nächste" {
				gone, kept = next, done
			}
			env.patch(t, str(gone, "id"), map[string]any{"deleted_at": appSuppliedTime})
			setBerlinNoon(t, "2027-04-01")
			if n, err := purgeTrash(env.app, clock()); err != nil || n != 1 {
				t.Fatalf("Purge: %d, %v", n, err)
			}
			got := env.get(t, str(kept, "id"))
			for _, key := range []string{"title", "status", "due_date", "repeat", "repeat_day", "deleted_at"} {
				if got[key] != kept[key] {
					t.Errorf("%s = %v, vorher %v", key, got[key], kept[key])
				}
			}
		})
	}
}

// Eine Task ohne Repeat verhält sich wie bisher.
func TestCompleteWithoutRepeatIsUnchanged(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	for name, fields := range map[string]map[string]any{
		"nur Titel":    {},
		"mit Due date": {"due_date": "2027-03-31"},
		"Never":        {"due_date": "2027-03-31", "repeat": ""},
	} {
		id := str(env.newTask(t, name), "id")
		before := env.patch(t, id, fields)
		done, next := env.complete(t, id)
		if next != nil {
			t.Fatalf("%s: nächste Task entstanden: %v", name, next)
		}
		maps.Copy(before, map[string]any{"status": "done", "completed_at": clockText(), "updated": done["updated"]})
		if !reflect.DeepEqual(done, before) {
			t.Errorf("%s:\n%v\nerwartet\n%v", name, done, before)
		}
	}
}

func TestProgressAndSearchKnowTheNextTask(t *testing.T) {
	setBerlinNoon(t, "2027-01-31")
	env := newM2Env(t)
	project := env.newProjectID(t, "Haushalt")
	task := env.newTaskIn(t, project, "Miete überweisen")
	env.patch(t, task, map[string]any{"due_date": "2027-01-31", "repeat": "monthly"})
	done, next := env.mustComplete(t, task)

	env.assertProgress(t, "nach Complete", project, 1, 2)
	found := ids(env.mustCall(t, http.MethodGet, searchURL+"?q=miete", env.tokenA, nil))
	if want := []string{str(next, "id"), str(done, "id")}; !slices.Equal(found, want) {
		t.Errorf("Search: %v, erwartet die offene und dann die erledigte %v", found, want)
	}
	if found := ids(env.mustCall(t, http.MethodGet, searchURL+"?q=miete", env.tokenB, nil)); len(found) != 0 {
		t.Errorf("Nutzer B findet %v", found)
	}
	env.undoComplete(t, done)
	env.assertProgress(t, "nach Undo", project, 0, 1)
}

// Mit dem Image von M8 lassen sich Tasks ändern, ohne dass jemand Repeat nachführt (Spec M9, Rückweg auf M8). Danach
// zählt das Due date, das dasteht.
func TestRepeatAfterChangesMadeByM8(t *testing.T) {
	setBerlinNoon(t, "2027-01-31")
	env := newM2Env(t)
	moved := env.repeating(t, "Due date verschoben", "2027-01-31", "monthly", 0)
	env.force(t, moved, dbx.Params{"due_date": "2027-02-15"})
	_, next := env.mustComplete(t, moved)
	assertRepeat(t, "Due date verschoben", next, "2027-03-15", "monthly", 15, 0)

	// Der letzte Tag eines kürzeren Monats passt weiter zum gemerkten 31.
	short := env.repeating(t, "Ende Februar", "2027-01-31", "monthly", 0)
	env.force(t, short, dbx.Params{"due_date": "2027-02-28"})
	_, next = env.mustComplete(t, short)
	assertRepeat(t, "Ende Februar", next, "2027-03-31", "monthly", 31, 0)

	removed := env.repeating(t, "Due date entfernt", "2027-01-31", "monthly", 0)
	env.force(t, removed, dbx.Params{"due_date": ""})
	if done, next := env.complete(t, removed); next != nil {
		t.Fatalf("ohne Due date entstanden: %v, %v", done, next)
	}

	// Mit M8 erledigt: Es entstand keine nächste, und Repeat blieb an der erledigten stehen. Auch später entsteht daraus
	// nichts von selbst, und Reopen holt sie als normale Task zurück wie jede andere.
	completed := env.repeating(t, "mit M8 erledigt", "2027-01-31", "monthly", 3)
	env.force(t, completed, dbx.Params{"status": "done", "completed_at": longAgo})
	before := env.count(t, "tasks")
	env.patch(t, completed, map[string]any{"title": "Miete Januar"})
	env.patch(t, completed, map[string]any{"status": "done"})
	assertRepeat(t, "Reopen", env.patch(t, completed, map[string]any{"status": "open"}), "2027-01-31", "", 0, 0)
	if n := env.count(t, "tasks"); n != before {
		t.Fatalf("%d Tasks, vorher %d", n, before)
	}
}

// Der Wechsel ergänzt an tasks nur die vier Felder (weitere höchstens versteckt), in einer eigenen Datei unter migrations/ nach der für die TEPs. Kein
// vorhandener Wert wird umgeschrieben, und keine vorhandene Task wiederholt sich.
func TestMigrationToRepeatPreservesM8Data(t *testing.T) {
	env := newMigrationEnv(t, 7)
	rows := env.plantM8Data(t)
	added := []string{}
	for _, name := range repeatFields {
		added = append(added, "tasks."+name)
	}
	env.assertMigrationKeeps(t, 8, rows, added, m8Collections...)

	tasks, err := env.app.FindAllRecords("tasks")
	if err != nil {
		t.Fatal(err)
	}
	for _, task := range tasks {
		if task.GetString("repeat") != "" || task.GetInt("repeat_day") != 0 || task.GetInt("show_in_inbox") != 0 || task.GetString("next_task") != "" {
			t.Errorf("Task %q nach Migration: %v", task.GetString("title"), task.FieldsData())
		}
	}
}
