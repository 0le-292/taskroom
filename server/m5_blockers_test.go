package main

import (
	"net/http"
	"reflect"
	"sync"
	"testing"
	"time"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/hook"
)

// Vorgabe M5 (Issue #52): Verbindungen „Blocked by“ (Spec M5, Datenmodell; ADR 0002 und 0003).
// Collection blockers, eine Zeile je Verbindung:
//
//   - owner:   Eigentümer beider Tasks
//   - task:    die blockierte Task
//   - blocker: die Task, die aufhält
//   - created: Anlagezeitpunkt, setzt der Server
//
// Alles Pflicht und unveränderlich. Es gibt nur Anlegen (POST, id aus der App) und Entfernen (DELETE).
// Ob eine Task blockiert ist, speichert der Server nirgends.

func TestBlockersOnlyForOwner(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	measure := env.newTaskIn(t, project, "Grundriss ausmessen")
	shelves := env.newTaskIn(t, project, "Regale aussuchen")
	paint := env.newTaskIn(t, project, "Boden streichen")

	sent := env.blockedBy(shelves, measure)
	created := env.mustCall(t, http.MethodPost, blockersURL, env.tokenA, sent)
	for key, want := range sent {
		if created[key] != want {
			t.Fatalf("%s = %v, erwartet %v", key, created[key], want)
		}
	}
	assertRecent(t, "created", created["created"])
	url := blockersURL + "/" + str(created, "id")

	for _, stranger := range []struct{ name, token string }{{"anonym", ""}, {"Nutzer B", env.tokenB}} {
		if status, body := env.call(t, http.MethodGet, blockersURL, stranger.token, nil); status != http.StatusOK || len(ids(body)) != 0 {
			t.Fatalf("%s, Liste: %d %v, erwartet 200 ohne Einträge", stranger.name, status, body)
		}
		if status, _ := env.call(t, http.MethodGet, url, stranger.token, nil); status != http.StatusNotFound {
			t.Fatalf("%s, Lesen: %d, erwartet 404", stranger.name, status)
		}
		if status, _ := env.call(t, http.MethodDelete, url, stranger.token, nil); isSuccess(status) {
			t.Fatalf("%s konnte die Verbindung entfernen", stranger.name)
		}
		env.assertRefused(t, stranger.name+" legt für A an", stranger.token, env.blockedBy(paint, measure))
		// Unter eigenem Namen, aber an den Tasks von A.
		foreign := env.blockedBy(paint, measure)
		foreign["owner"] = env.userB.Id
		env.assertRefused(t, stranger.name+" legt an Tasks von A an", stranger.token, foreign)
	}

	// Auch A kann keine Verbindung auf einen anderen Eigentümer schreiben.
	foreign := env.blockedBy(paint, measure)
	foreign["owner"] = env.userB.Id
	env.assertRefused(t, "A legt für B an", env.tokenA, foreign)

	env.assertBlockedBy(t, "nach Fremdzugriffen", str(created, "id"))
}

// Eine fremde Task ist auch dann nicht verwendbar, wenn sie (nur in diesem Test möglich) im selben
// Project liegt: Der Eigentümer wird für sich geprüft, in beiden Richtungen.
func TestBlockersNeverReachForeignTasks(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	own := env.newTaskIn(t, project, "Regale aussuchen")
	other := env.newTaskIn(t, project, "Grundriss ausmessen")
	foreign := env.plant(t, env.userB, map[string]any{"project": project, "inbox_at": longAgo}).Id

	env.block(t, own, other)
	env.assertRefused(t, "fremde Task als Blocker", env.tokenA, env.blockedBy(own, foreign))
	env.assertRefused(t, "fremde Task blockieren", env.tokenA, env.blockedBy(foreign, own))
}

func TestBlockersCannotBeChanged(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	measure := env.newTaskIn(t, project, "Grundriss ausmessen")
	shelves := env.newTaskIn(t, project, "Regale aussuchen")
	paint := env.newTaskIn(t, project, "Boden streichen")
	url := blockersURL + "/" + env.block(t, shelves, measure)
	before := env.mustCall(t, http.MethodGet, url, env.tokenA, nil)

	for _, change := range []map[string]any{
		{"task": paint}, {"blocker": paint}, {"owner": env.userB.Id}, {"task": measure, "blocker": shelves},
	} {
		if status, _ := env.call(t, http.MethodPatch, url, env.tokenA, change); isSuccess(status) {
			t.Fatalf("Verbindung ließ sich ändern: %v", change)
		}
	}
	if after := env.mustCall(t, http.MethodGet, url, env.tokenA, nil); !reflect.DeepEqual(after, before) {
		t.Fatalf("Verbindung nach Änderungsversuchen: %v, vorher %v", after, before)
	}
}

func TestBlockersRefuseInvalidPairs(t *testing.T) {
	env := newM2Env(t)
	workshop := env.newProjectID(t, "Werkstatt einrichten")
	homelab := env.newProjectID(t, "Homelab")
	measure := env.newTaskIn(t, workshop, "Grundriss ausmessen")
	shelves := env.newTaskIn(t, workshop, "Regale aussuchen")
	elsewhere := env.newTaskIn(t, homelab, "Netzwerkplan zeichnen")
	loose := env.newTaskIn(t, "", "Wocheneinkauf erledigen")
	looseToo := env.newTaskIn(t, "", "Altglas wegbringen")
	env.block(t, shelves, measure)

	for _, c := range []struct{ why, task, blocker string }{
		{"Task blockiert sich selbst", measure, measure},
		{"dasselbe Paar ein zweites Mal", shelves, measure},
		{"Blocker in einem anderen Project", shelves, elsewhere},
		{"blockierte Task in einem anderen Project", elsewhere, measure},
		{"Blocker ohne Project", shelves, loose},
		{"blockierte Task ohne Project", loose, measure},
		{"beide ohne Project", loose, looseToo},
		{"Blocker fehlt", shelves, ""},
		{"blockierte Task fehlt", "", measure},
		{"unbekannter Blocker", shelves, "gibtesnicht0000"},
		{"unbekannte blockierte Task", "gibtesnicht0000", measure},
	} {
		env.assertRefused(t, c.why, env.tokenA, env.blockedBy(c.task, c.blocker))
	}
}

func TestBlockersNeverFormLoops(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	a := env.newTaskIn(t, project, "A")
	b := env.newTaskIn(t, project, "B")
	c := env.newTaskIn(t, project, "C")
	d := env.newTaskIn(t, project, "D")

	// a hält b auf, b hält c auf, c hält d auf.
	env.block(t, b, a)
	env.assertRefused(t, "Kreis über zwei Schritte", env.tokenA, env.blockedBy(a, b))
	env.block(t, c, b)
	env.assertRefused(t, "Kreis über drei Schritte", env.tokenA, env.blockedBy(a, c))
	last := env.block(t, d, c)
	env.assertRefused(t, "Kreis über vier Schritte", env.tokenA, env.blockedBy(a, d))

	// Zwei Wege zum selben Ziel sind kein Kreis.
	env.block(t, d, a)
	env.block(t, d, b)

	// Auch über Tasks, die gerade nicht aufhalten: Sie können zurückkommen.
	env.patch(t, b, map[string]any{"status": "done"})
	env.assertRefused(t, "Kreis über eine erledigte Task", env.tokenA, env.blockedBy(a, c))
	env.patch(t, b, map[string]any{"status": "open"})
	env.patch(t, b, map[string]any{"deleted_at": appSuppliedTime})
	env.assertRefused(t, "Kreis über eine Task im Trash", env.tokenA, env.blockedBy(a, c))
	env.patch(t, b, map[string]any{"status": "done"})
	env.assertRefused(t, "Kreis über eine erledigte Task im Trash", env.tokenA, env.blockedBy(a, c))

	// Ist die Verbindung weg, ist auch der Kreis weg.
	env.unblock(t, last)
	env.block(t, c, d)
}

// Zwei Geräte senden gleichzeitig Verbindungen, die erst zusammen einen Kreis ergeben. Der Test hält
// jedes Speichern zwischen Prüfung und Schreiben kurz an. Prüft der Server nicht in derselben
// Transaktion, in der er schreibt, kommen deshalb beide durch.
func TestSimultaneousBlockersNeverFormALoop(t *testing.T) {
	env := newM2Env(t)
	// Hohe Priority: läuft nach den Prüfungen des Servers.
	pause := func() *hook.Handler[*core.RecordEvent] {
		return &hook.Handler[*core.RecordEvent]{Priority: 999, Func: func(e *core.RecordEvent) error {
			time.Sleep(20 * time.Millisecond)
			return e.Next()
		}}
	}
	project := env.newProjectID(t, "Werkstatt einrichten")

	for _, throughThird := range []bool{false, true} {
		for range 3 {
			a := env.newTaskIn(t, project, "A")
			b := env.newTaskIn(t, project, "B")
			// a hält b auf; im zweiten Fall über eine dritte Task, deren Verbindung schon steht.
			last := b
			if throughThird {
				last = env.newTaskIn(t, project, "C")
				env.block(t, last, b)
			}
			payloads := []map[string]any{env.blockedBy(b, a), env.blockedBy(a, last)}
			before := env.count(t, "blockers")

			validateID := env.app.OnRecordValidate("blockers").Bind(pause())
			executeID := env.app.OnRecordCreateExecute("blockers").Bind(pause())
			start := make(chan struct{})
			statuses := make([]int, len(payloads))
			var wg sync.WaitGroup
			for i, payload := range payloads {
				wg.Go(func() {
					<-start
					statuses[i] = do(t, env.mux, http.MethodPost, blockersURL, env.tokenA, payload).status
				})
			}
			close(start)
			wg.Wait()
			env.app.OnRecordValidate("blockers").Unbind(validateID)
			env.app.OnRecordCreateExecute("blockers").Unbind(executeID)

			accepted := 0
			for _, status := range statuses {
				if isSuccess(status) {
					accepted++
				}
			}
			stored := env.count(t, "blockers") - before
			if accepted > 1 || stored != accepted {
				t.Fatalf("gleichzeitig (über dritte Task: %t): Antworten %v, %d gespeichert; erwartet höchstens eine",
					throughThird, statuses, stored)
			}
		}
	}

	// Die Verbindungen gehen einzeln durch; der Test ist also nicht nur grün, weil alles abgelehnt wird.
	a, b := env.newTaskIn(t, project, "A"), env.newTaskIn(t, project, "B")
	env.block(t, b, a)
}

// Kommt die erste Antwort nicht an, sendet die App dieselbe Verbindung mit derselben id noch einmal
// (ADR 0002). Sie darf dabei eine Ablehnung bekommen, liest dann aber genau die gespeicherte zurück.
func TestSendingABlockerTwiceEqualsOnce(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	measure := env.newTaskIn(t, project, "Grundriss ausmessen")
	shelves := env.newTaskIn(t, project, "Regale aussuchen")
	paint := env.newTaskIn(t, project, "Boden streichen")

	entry := env.blockedBy(shelves, measure)
	id := str(entry, "id")
	saved := env.mustCall(t, http.MethodPost, blockersURL, env.tokenA, entry)
	before := env.snapshot(t, measure, shelves)

	assertOnce := func(when string) {
		t.Helper()
		env.assertBlockedBy(t, when, id)
		if got := env.mustCall(t, http.MethodGet, blockersURL+"/"+id, env.tokenA, nil); !reflect.DeepEqual(got, saved) {
			t.Fatalf("%s: %v, gespeichert war %v", when, got, saved)
		}
		env.assertUntouched(t, when, before, measure, shelves)
	}
	if status, body := env.call(t, http.MethodPost, blockersURL, env.tokenA, entry); status >= 500 {
		t.Fatalf("zweites Senden: %d %v", status, body)
	}
	assertOnce("nach zweimal Senden")

	// Dieselbe id mit einem anderen Paar schreibt die Verbindung nicht um.
	other := env.blockedBy(paint, measure)
	other["id"] = id
	env.assertRefused(t, "vergebene id mit anderem Paar", env.tokenA, other)
	assertOnce("nach vergebener id")

	// Zweimal entfernen: beim zweiten Mal ist sie schon weg, sonst passiert nichts mehr.
	env.unblock(t, id)
	env.resetInboxAt(t, shelves)
	before = env.snapshot(t, measure, shelves)
	if status, _ := env.call(t, http.MethodDelete, blockersURL+"/"+id, env.tokenA, nil); status != http.StatusNotFound {
		t.Fatalf("zweites Entfernen: %d, erwartet 404", status)
	}
	env.assertBlockedBy(t, "nach zweimal Entfernen")
	env.assertUntouched(t, "nach zweimal Entfernen", before, measure, shelves)
}

// Complete, Reopen, Delete und Restore ändern keine Verbindung, weder am Blocker noch an der
// blockierten Task (Spec M5, Story 18). Blocked ist kein Verbot (Story 8).
func TestStatusAndTrashKeepBlockers(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	first := env.newTaskIn(t, project, "Grundriss ausmessen")
	middle := env.newTaskIn(t, project, "Regale aussuchen")
	last := env.newTaskIn(t, project, "Regale aufbauen")
	blockedBy := []string{env.block(t, middle, first), env.block(t, last, middle)}

	// middle ist blockiert und hält selbst auf.
	for _, step := range []struct {
		name  string
		patch map[string]any
	}{
		{"Complete", map[string]any{"status": "done"}},
		{"Reopen", map[string]any{"status": "open"}},
		{"Delete", map[string]any{"deleted_at": appSuppliedTime}},
		{"Restore", map[string]any{"deleted_at": ""}},
		{"Complete und Delete", map[string]any{"status": "done", "deleted_at": appSuppliedTime}},
		{"Restore einer erledigten Task", map[string]any{"deleted_at": ""}},
		{"Reopen danach", map[string]any{"status": "open"}},
		{"Waiting", map[string]any{"availability": "waiting"}},
		{"Snooze", map[string]any{"availability": "snoozed", "snooze_date": "tomorrow"}},
		{"Back to inbox", map[string]any{"availability": "available"}},
	} {
		env.patch(t, middle, step.patch)
		env.assertBlockedBy(t, "nach "+step.name, blockedBy...)
	}
}

func TestPurgeRemovesOnlyBlockersOfTheTask(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	before := env.newTaskIn(t, project, "davor")
	purged := env.newTaskIn(t, project, "wird endgültig gelöscht")
	purgedToo := env.newTaskIn(t, project, "wird mit gelöscht")
	after := env.newTaskIn(t, project, "danach")
	other := env.newTaskIn(t, project, "andere")
	otherBlocked := env.newTaskIn(t, project, "andere, blockiert")
	env.block(t, purged, before)
	env.block(t, purgedToo, purged)
	env.block(t, after, purged)
	kept := env.block(t, otherBlocked, other)
	for _, task := range []string{purged, purgedToo} {
		env.patch(t, task, map[string]any{"deleted_at": appSuppliedTime})
	}
	env.resetInboxAt(t, after)
	rest := []string{before, after, other, otherBlocked}
	snapshot := env.snapshot(t, rest...)

	if n, err := purgeTrash(env.app, time.Now().Add(31*24*time.Hour)); err != nil || n != 2 {
		t.Fatalf("Purge: %d entfernt, Fehler %v; erwartet 2", n, err)
	}
	env.assertBlockedBy(t, "nach Purge", kept)
	// after war schon seit dem Delete frei: Der Purge holt nichts noch einmal nach oben.
	env.assertUntouched(t, "nach Purge", snapshot, rest...)
}
