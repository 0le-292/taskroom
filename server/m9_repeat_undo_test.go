package main

import (
	"maps"
	"net/http"
	"reflect"
	"testing"

	"github.com/pocketbase/dbx"
)

// Vorgabe M9 (Issue #120), Repeat: Undo und Reopen. Spec M9, Stories 25 und 26, ADR 0007.
//
//	POST /api/taskroom/tasks/{id}/undo-complete   {"completed_at": "…"}   →   {"task": …, "applied": true|false}
//
// completed_at ist der Zeitpunkt, den die App nach dem Complete bekommen hat. Steht die Task noch so da (erledigt, nicht
// im Trash, derselbe Zeitpunkt), holt der Aufruf sie zurück (applied: true), sonst tut er nichts (applied: false). Er gilt
// für jede erledigte Task, auch ohne Repeat. Beides geschieht in einer Transaktion:
//
//   - Die nächste Task ist noch so, wie sie entstanden ist: Sie verschwindet samt Checklist endgültig, und die alte
//     bekommt repeat, repeat_day und show_in_inbox zurück. Dass sie inzwischen von selbst in die Inbox kam, zählt nicht
//     als Änderung.
//   - Sie wurde geändert, erledigt oder gelöscht: Sie bleibt, wie sie ist, und die alte ist eine normale Task.
//
// Undo nach dem Verschieben einer Card nach Done (undo-move, Spec M6) tut dasselbe.
//
// Reopen ist etwas anderes: status open über die Collection. Es fasst die nächste Task nie an, die alte ist danach eine
// normale, und next_task ist leer.

// repeatingWithContent ist eine wiederkehrende Task mit allem, was sie haben kann, samt Card.
func (env m2Env) repeatingWithContent(t *testing.T) (board testBoard, task, card string) {
	t.Helper()

	project := env.newProjectID(t, "Haushalt")
	board = env.newBoard(t, project, "Laufendes")
	task, card = env.newCard(t, board, "Doing", "Miete überweisen")
	env.block(t, task, env.newTaskIn(t, project, "Kontostand prüfen"))
	env.block(t, env.newTaskIn(t, project, "Beleg ablegen"), task)
	env.patch(t, task, map[string]any{
		"note": "Wohnung 4", "due_date": "2027-01-31", "repeat": "monthly", "show_in_inbox": 3, "today_mark": "today",
	})
	env.mustCall(t, http.MethodPatch, checklistURL+"/"+str(env.newChecklistItem(t, task, "IBAN prüfen"), "id"), env.tokenA, map[string]any{"done": true})
	env.newChecklistItem(t, task, "überweisen")
	env.newProgress(t, task, "Bank war nicht erreichbar")
	return board, task, card
}

func TestUndoTakesTheNextTaskBack(t *testing.T) {
	setBerlinNoon(t, "2027-01-31")
	env := newM2Env(t)
	_, task, _ := env.repeatingWithContent(t)
	before := env.world(t)

	for range 2 { // Auch beim zweiten Mal entsteht genau eine, und Undo nimmt sie wieder weg.
		done, next := env.mustComplete(t, task)
		assertRepeat(t, "nächste Task", next, "2027-02-28", "monthly", 31, 3)

		got, applied := env.undoComplete(t, done)
		if !applied {
			t.Fatalf("Undo ohne Wirkung: %v", got)
		}
		assertRepeat(t, "nach Undo", got, "2027-01-31", "monthly", 31, 3)
		env.assertWorldExceptFreed(t, "nach Undo", before)

		// Noch einmal gesendet, tut es nichts mehr.
		if _, applied := env.undoComplete(t, done); applied {
			t.Fatalf("zweites Undo hat noch etwas getan")
		}
		env.assertWorldExceptFreed(t, "nach dem zweiten Undo", before)
		setClock(t, "2027-01-31T12:30:00Z")
	}
}

// assertWorldExceptFreed ist assertWorld ohne inbox_at der Tasks, die auf die erledigte gewartet haben: Sie wurden
// frei, und das nimmt Undo nicht zurück (wie seit M5).
func (env m2Env) assertWorldExceptFreed(t *testing.T, when string, want map[string][]map[string]any) {
	t.Helper()

	got := env.world(t)
	blocked := map[string]bool{}
	for _, pair := range want[blockersURL] {
		blocked[str(pair, "task")] = true
	}
	strip := func(tasks []map[string]any) []map[string]any {
		out := []map[string]any{}
		for _, task := range tasks {
			task = maps.Clone(task)
			if blocked[str(task, "id")] && str(task, "repeat") == "" {
				delete(task, "inbox_at")
			}
			out = append(out, task)
		}
		return out
	}
	for base := range want {
		a, b := got[base], want[base]
		if base == tasksURL {
			a, b = strip(a), strip(b)
		}
		if !reflect.DeepEqual(a, b) {
			t.Fatalf("%s, %s:\n%v\nerwartet\n%v", when, base, a, b)
		}
	}
}

func TestUndoOfACardMoveTakesTheNextTaskBack(t *testing.T) {
	setBerlinNoon(t, "2027-01-31")
	env := newM2Env(t)
	board, task, card := env.repeatingWithContent(t)
	before := env.world(t)

	moved := env.moveCard(t, board, task, "Done")
	if n := env.count(t, "tasks"); n != 4 {
		t.Fatalf("nach Done %d Tasks statt 4", n)
	}
	status, answer := env.undoMoveOf(t, card, env.tokenA, moved)
	if status != http.StatusOK || answer["applied"] != true {
		t.Fatalf("Undo: %d %v", status, answer)
	}
	if got := env.get(t, task); !reflect.DeepEqual(answer["task"], any(got)) {
		t.Fatalf("Antwort %v, gespeichert %v", answer["task"], got)
	}
	env.assertWorldExceptFreed(t, "nach Undo", before)
	if status, answer := env.undoMoveOf(t, card, env.tokenA, moved); status != http.StatusOK || answer["applied"] != false {
		t.Fatalf("zweites Undo: %d %v", status, answer)
	}
	env.assertWorldExceptFreed(t, "nach dem zweiten Undo", before)

	// Die App darf nach einer Card auch undo-complete rufen.
	env.moveCard(t, board, task, "Done")
	if _, applied := env.undoComplete(t, env.get(t, task)); !applied {
		t.Fatal("undo-complete nach dem Verschieben ohne Wirkung")
	}
	env.assertWorldExceptFreed(t, "nach undo-complete", before)
}

// Was sich in der Zwischenzeit an der erledigten Task geändert hat, bleibt. Es ist keine Änderung der nächsten.
func TestUndoKeepsLaterChangesToTheCompletedTask(t *testing.T) {
	setBerlinNoon(t, "2027-01-31")
	env := newM2Env(t)
	done, _ := env.mustComplete(t, env.repeating(t, "Miete überweisen", "2027-01-31", "monthly", 3))
	id := str(done, "id")
	env.patch(t, id, map[string]any{"title": "Miete Januar", "note": "Beleg im Ordner"})
	env.newChecklistItem(t, id, "Beleg")

	got, applied := env.undoComplete(t, done)
	if !applied || str(got, "title") != "Miete Januar" || str(got, "note") != "Beleg im Ordner" || str(got, "status") != "open" {
		t.Fatalf("nach Undo: %v, applied %v", got, applied)
	}
	assertRepeat(t, "nach Undo", got, "2027-01-31", "monthly", 31, 3)
	if n := env.count(t, "tasks"); n != 1 {
		t.Fatalf("%d Tasks statt 1", n)
	}
	if n := len(env.checklist(t, id)); n != 1 {
		t.Fatalf("%d Punkte statt 1", n)
	}
}

// Kurz vor Mitternacht erledigt, kurz danach Undo: Die Tagesumschaltung hat die neue schon in die Inbox geholt.
func TestUndoAcrossMidnight(t *testing.T) {
	setBerlinNoon(t, "2027-01-01")
	env := newM2Env(t)
	id := env.repeating(t, "Miete überweisen", "2027-01-01", "monthly", 3)
	before := env.world(t)
	setClock(t, "2027-01-28T22:59:55Z")
	done, next := env.mustComplete(t, id)
	assertPlace(t, "vor Mitternacht", next, "2027-01-29")

	setClock(t, "2027-01-28T23:00:02Z")
	if err := dayRollover(env.app, clock()); err != nil {
		t.Fatal(err)
	}
	assertPlace(t, "nach Mitternacht", env.get(t, str(next, "id")), "")
	if _, applied := env.undoComplete(t, done); !applied {
		t.Fatal("Undo ohne Wirkung")
	}
	env.assertWorld(t, "nach Undo", before)
}

// Wurde die neue inzwischen geändert, bleibt sie Feld für Feld stehen, und die alte kommt ohne Repeat zurück. So läuft
// nie etwas doppelt, und nichts vom Nutzer geht verloren.
func TestUndoKeepsAChangedNextTask(t *testing.T) {
	type change func(t *testing.T, env m2Env, next string)
	patch := func(fields map[string]any) change {
		return func(t *testing.T, env m2Env, next string) { env.patch(t, next, fields) }
	}
	item := func(method string, fields map[string]any) change {
		return func(t *testing.T, env m2Env, next string) {
			url := checklistURL + "/" + str(env.checklist(t, next)[0], "id")
			if status, body := env.call(t, method, url, env.tokenA, fields); !isSuccess(status) {
				t.Fatalf("Punkt ändern: %d %v", status, body)
			}
		}
	}
	for name, apply := range map[string]change{
		"umbenannt":             patch(map[string]any{"title": "Miete Februar"}),
		"Note":                  patch(map[string]any{"note": "neue IBAN"}),
		"Due date":              patch(map[string]any{"due_date": "2027-03-05"}),
		"Repeat":                patch(map[string]any{"repeat": "yearly"}),
		"Repeat entfernt":       patch(map[string]any{"repeat": ""}),
		"Show in inbox":         patch(map[string]any{"show_in_inbox": 7}),
		"Area":                  patch(map[string]any{"project": "", "area": "work"}),
		"in die Inbox geholt":   patch(map[string]any{"availability": "available"}),
		"wartend":               patch(map[string]any{"availability": "waiting"}),
		"anders zurückgestellt": patch(map[string]any{"snooze_date": "2027-02-03"}),
		"mit Stern":             patch(map[string]any{"availability": "available", "today_mark": "today"}),
		"im Trash":              patch(map[string]any{"deleted_at": appSuppliedTime}),
		"Punkt abgehakt":        item(http.MethodPatch, map[string]any{"done": true}),
		"Punkt umbenannt":       item(http.MethodPatch, map[string]any{"title": "Konto prüfen"}),
		"Punkt gelöscht":        item(http.MethodDelete, nil),
		"Punkte umsortiert":     item(http.MethodPatch, map[string]any{"position": 99}),
		"Punkt dazu":            func(t *testing.T, env m2Env, next string) { env.newChecklistItem(t, next, "Beleg speichern") },
		"Progress update":       func(t *testing.T, env m2Env, next string) { env.newProgress(t, next, "vorbereitet") },
		"erledigt":              func(t *testing.T, env m2Env, next string) { env.mustComplete(t, next) },
		"erledigt ohne Folge":   patch(map[string]any{"status": "done", "repeat": ""}),
		"wird blockiert":        func(t *testing.T, env m2Env, next string) { env.block(t, next, env.siblingOf(t, next)) },
		"blockiert eine andere": func(t *testing.T, env m2Env, next string) { env.block(t, env.siblingOf(t, next), next) },
		"auf ein Board gelegt": func(t *testing.T, env m2Env, next string) {
			env.addCard(t, env.newBoard(t, env.reload(t, next).GetString("project"), "Neues Board"), next, "To do")
		},
	} {
		t.Run(name, func(t *testing.T) {
			setBerlinNoon(t, "2027-01-31")
			env := newM2Env(t)
			board, task, card := env.repeatingWithContent(t)
			before := env.get(t, task)
			moved := env.moveCard(t, board, task, "Done")
			done := env.get(t, task)
			setClock(t, "2027-01-31T11:00:08Z")
			apply(t, env, str(done, "next_task"))
			world := env.world(t)

			got, applied := env.undoComplete(t, done)
			if !applied {
				t.Fatalf("Undo ohne Wirkung: %v", got)
			}
			want := maps.Clone(before)
			maps.Copy(want, map[string]any{"repeat": "", "repeat_day": 0.0, "show_in_inbox": 0.0, "updated": got["updated"]})
			if !reflect.DeepEqual(got, want) {
				t.Fatalf("die alte Task:\n%v\nerwartet\n%v", got, want)
			}
			for i := range world[tasksURL] {
				if str(world[tasksURL][i], "id") == task {
					delete(want, "updated")
					world[tasksURL][i] = want
				}
			}
			env.assertWorld(t, "nach Undo", world)

			// Undo der Card kommt danach zu spät.
			if status, answer := env.undoMoveOf(t, card, env.tokenA, moved); status != http.StatusOK || answer["applied"] != false {
				t.Fatalf("Undo der Card danach: %d %v", status, answer)
			}
			env.assertWorld(t, "nach Undo der Card", world)
		})
	}
}

// Steht die neue schon in der Inbox, reicht ein Stern an ihr: Auch der ist eine Änderung.
func TestUndoKeepsAStarredNextTask(t *testing.T) {
	setBerlinNoon(t, "2027-01-01")
	env := newM2Env(t)
	id := env.repeating(t, "Miete überweisen", "2027-01-01", "monthly", 0)
	setBerlinNoon(t, "2027-02-05")
	done, next := env.mustComplete(t, id)
	assertPlace(t, "überfällig", next, "")
	starred := env.patch(t, str(next, "id"), map[string]any{"today_mark": "today"})

	got, applied := env.undoComplete(t, done)
	if !applied || str(got, "status") != "open" {
		t.Fatalf("Undo: %v, applied %v", got, applied)
	}
	assertRepeat(t, "die alte Task", got, "2027-01-01", "", 0, 0)
	if kept := env.get(t, str(next, "id")); !reflect.DeepEqual(kept, starred) {
		t.Fatalf("die neue Task:\n%v\nvorher\n%v", kept, starred)
	}
}

// siblingOf legt eine weitere Task im selben Project an.
func (env m2Env) siblingOf(t *testing.T, task string) string {
	t.Helper()

	return env.newTaskIn(t, env.reload(t, task).GetString("project"), "Daneben")
}

func TestUndoOfACardMoveKeepsAChangedNextTask(t *testing.T) {
	setBerlinNoon(t, "2027-01-31")
	env := newM2Env(t)
	board, task, card := env.repeatingWithContent(t)
	moved := env.moveCard(t, board, task, "Done")
	next := str(env.get(t, task), "next_task")
	env.patch(t, next, map[string]any{"title": "Miete Februar"})
	kept := env.get(t, next)

	if status, answer := env.undoMoveOf(t, card, env.tokenA, moved); status != http.StatusOK || answer["applied"] != true {
		t.Fatalf("Undo: %d %v", status, answer)
	}
	got := env.get(t, task)
	assertRepeat(t, "die alte Task", got, "2027-01-31", "", 0, 0)
	if str(got, "status") != "open" || str(got, "next_task") != "" {
		t.Errorf("die alte Task: %v", got)
	}
	if got := env.get(t, next); !reflect.DeepEqual(got, kept) {
		t.Errorf("die neue Task:\n%v\nvorher\n%v", got, kept)
	}
}

// Die neue ist schon endgültig entfernt: Die alte kommt trotzdem zurück, als normale Task.
func TestUndoAfterTheNextTaskIsGone(t *testing.T) {
	setBerlinNoon(t, "2027-01-31")
	env := newM2Env(t)
	done, next := env.mustComplete(t, env.repeating(t, "Miete überweisen", "2027-01-31", "monthly", 0))
	if err := env.app.Delete(env.reload(t, str(next, "id"))); err != nil {
		t.Fatal(err)
	}
	got, applied := env.undoComplete(t, done)
	if !applied || str(got, "status") != "open" || str(got, "next_task") != "" {
		t.Fatalf("nach Undo: %v, applied %v", got, applied)
	}
	assertRepeat(t, "nach Undo", got, "2027-01-31", "", 0, 0)
}

func TestUndoWithoutRepeatIsAReopen(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	id := str(env.newTask(t, "Wocheneinkauf erledigen"), "id")
	env.patch(t, id, map[string]any{"today_mark": "today", "due_date": "2027-03-03"})
	before := env.world(t)
	done, _ := env.complete(t, id)
	if _, applied := env.undoComplete(t, done); !applied {
		t.Fatal("Undo ohne Wirkung")
	}
	env.assertWorld(t, "nach Undo", before)
}

func TestUndoCompleteIsLimited(t *testing.T) {
	setBerlinNoon(t, "2027-01-31")
	env := newM2Env(t)
	id := env.repeating(t, "Miete überweisen", "2027-01-31", "monthly", 0)
	open := env.get(t, id)
	noEffect := func(when string, seen map[string]any) {
		t.Helper()
		world := env.world(t)
		if _, applied := env.undoComplete(t, seen); applied {
			t.Errorf("%s: Undo hat gegriffen", when)
		}
		env.assertWorld(t, when, world)
	}
	env.assertRepeatRefused(t, "offene Task ohne Zeitpunkt", http.StatusBadRequest, http.MethodPost, undoCompleteURL(id), env.tokenA, map[string]any{"completed_at": open["completed_at"]})
	noEffect("offene Task", map[string]any{"id": id, "completed_at": clockText()})

	done, _ := env.mustComplete(t, id)
	body := map[string]any{"completed_at": done["completed_at"]}
	env.assertRepeatRefused(t, "anonym", http.StatusUnauthorized, http.MethodPost, undoCompleteURL(id), "", body)
	env.assertRepeatRefused(t, "fremd", http.StatusNotFound, http.MethodPost, undoCompleteURL(id), env.tokenB, body)
	env.assertRepeatRefused(t, "unbekannte Task", http.StatusNotFound, http.MethodPost, undoCompleteURL("gibtesnicht0001"), env.tokenA, body)
	for _, payload := range []map[string]any{{}, {"completed_at": ""}, {"completed_at": "gestern"}} {
		env.assertRepeatRefused(t, "unlesbar", http.StatusBadRequest, http.MethodPost, undoCompleteURL(id), env.tokenA, payload)
	}
	noEffect("anderer Zeitpunkt", map[string]any{"id": id, "completed_at": longAgo})

	env.patch(t, id, map[string]any{"deleted_at": appSuppliedTime})
	noEffect("im Trash", done)
	env.patch(t, id, map[string]any{"deleted_at": ""})

	// Auf dem anderen Gerät inzwischen zurückgeholt und wieder erledigt: Das ist ein neues Complete.
	env.patch(t, id, map[string]any{"status": "open"})
	noEffect("inzwischen zurückgeholt", done)
	setClock(t, "2027-01-31T11:00:09Z")
	env.complete(t, id)
	noEffect("inzwischen neu erledigt", done)
}

// Zwei Geräte nehmen gleichzeitig zurück: einmal wirkt es, und es bleibt genau eine Task.
func TestSimultaneousUndos(t *testing.T) {
	setBerlinNoon(t, "2027-01-31")
	env := newM2Env(t)
	for range 5 {
		id := env.repeating(t, "Miete überweisen", "2027-01-31", "monthly", 0)
		done, next := env.mustComplete(t, id)
		undo := request{http.MethodPost, undoCompleteURL(id), map[string]any{"completed_at": done["completed_at"]}}
		if statuses := env.simultaneously(t, undo, undo, undo); statuses[0] != http.StatusOK || statuses[1] != http.StatusOK || statuses[2] != http.StatusOK {
			t.Fatalf("Antworten %v", statuses)
		}
		got := env.get(t, id)
		assertRepeat(t, "nach Undo", got, "2027-01-31", "monthly", 31, 0)
		if str(got, "status") != "open" {
			t.Fatalf("nicht zurückgeholt: %v", got)
		}
		if status, _ := env.call(t, http.MethodGet, tasksURL+"/"+str(next, "id"), env.tokenA, nil); status != http.StatusNotFound {
			t.Fatalf("die nächste Task ist noch da: %d", status)
		}
	}
}

// Beides oder nichts, auch beim Zurücknehmen.
func TestUndoFailsAsAWhole(t *testing.T) {
	for _, event := range []string{"DELETE", "UPDATE"} {
		t.Run(event, func(t *testing.T) {
			setBerlinNoon(t, "2027-01-31")
			env := newM2Env(t)
			board, task, card := env.repeatingWithContent(t)
			before := env.world(t)
			moved := env.moveCard(t, board, task, "Done")
			done, world := env.get(t, task), env.world(t)

			repair := env.breakWrites(t, event, "tasks")
			if status, body := env.call(t, http.MethodPost, undoCompleteURL(task), env.tokenA, map[string]any{"completed_at": done["completed_at"]}); isSuccess(status) {
				t.Errorf("Erfolg gemeldet: %v", body)
			}
			if status, body := env.call(t, http.MethodPost, cardCallURL+"/"+card+"/undo-move", env.tokenA, map[string]any{"undo": moved["undo"]}); isSuccess(status) {
				t.Errorf("Undo der Card meldet Erfolg: %v", body)
			}
			repair()
			env.assertWorld(t, "nach dem Fehler", world)

			if _, applied := env.undoComplete(t, done); !applied {
				t.Fatal("Undo beim zweiten Versuch ohne Wirkung")
			}
			env.assertWorldExceptFreed(t, "nach Undo", before)
		})
	}
}

// Reopen holt eine erledigte Task als normale zurück, auf jedem Weg (Story 26).
func TestReopenNeverRestartsTheRepeat(t *testing.T) {
	for _, way := range []string{"Reopen", "Card aus Done gezogen"} {
		t.Run(way, func(t *testing.T) {
			setBerlinNoon(t, "2027-01-31")
			env := newM2Env(t)
			board, task, _ := env.repeatingWithContent(t)
			env.moveCard(t, board, task, "Done")
			next := env.get(t, str(env.get(t, task), "next_task"))
			reopen := func() map[string]any {
				t.Helper()
				if way == "Reopen" {
					return env.patch(t, task, map[string]any{"status": "open"})
				}
				env.moveCard(t, board, task, "To do")
				return env.get(t, task)
			}

			for range 2 {
				got := reopen()
				assertRepeat(t, way, got, "2027-01-31", "", 0, 0)
				if str(got, "status") != "open" || str(got, "next_task") != "" {
					t.Fatalf("%s: %v", way, got)
				}
				// Wieder erledigt, entsteht nichts mehr, und Undo dazu lässt die neue in Ruhe.
				setClock(t, "2027-01-31T11:05:00Z")
				done, again := env.complete(t, task)
				if again != nil {
					t.Fatalf("noch eine nächste Task: %v", again)
				}
				if got, applied := env.undoComplete(t, done); !applied || str(got, "repeat") != "" {
					t.Fatalf("Undo danach: %v, applied %v", got, applied)
				}
				env.patch(t, task, map[string]any{"status": "done"})
				if got := env.get(t, str(next, "id")); !reflect.DeepEqual(got, next) {
					t.Fatalf("die neue Task:\n%v\nvorher\n%v", got, next)
				}
			}
		})
	}
}

// Von zwei Undo in Folge nimmt jedes nur sein eigenes Complete zurück.
func TestUndoFollowsTheChain(t *testing.T) {
	setBerlinNoon(t, "2027-01-31")
	env := newM2Env(t)
	january, february := env.mustComplete(t, env.repeating(t, "Miete überweisen", "2027-01-31", "monthly", 0))
	februaryDone, march := env.mustComplete(t, str(february, "id"))
	assertRepeat(t, "März", march, "2027-03-31", "monthly", 31, 0)

	// Zuerst die ältere: Der Februar ist inzwischen erledigt, also bleibt er.
	if got, applied := env.undoComplete(t, january); !applied || str(got, "repeat") != "" {
		t.Fatalf("Undo Januar: %v, applied %v", got, applied)
	}
	if n := env.count(t, "tasks"); n != 3 {
		t.Fatalf("%d Tasks statt 3", n)
	}
	got, applied := env.undoComplete(t, februaryDone)
	if !applied {
		t.Fatal("Undo Februar ohne Wirkung")
	}
	assertRepeat(t, "Februar", got, "2027-02-28", "monthly", 31, 0)
	if n := env.count(t, "tasks"); n != 2 {
		t.Fatalf("%d Tasks statt 2: Der März verschwindet", n)
	}
	env.force(t, str(got, "id"), dbx.Params{"title": "Februar"})
	if titles := env.openTitles(t); !reflect.DeepEqual(titles, []string{"Februar", "Miete überweisen"}) {
		t.Fatalf("offen: %v", titles)
	}
}
