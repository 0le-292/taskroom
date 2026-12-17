package main

import (
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
)

// Vorgabe M3 (Issue #27): Note, Checklist und Progress updates (Spec M3, User Stories 1 bis 13,
// 17 bis 19; ADR 0003). Datenmodell:
//
//   - tasks.note: reiner Text, 0 bis 20 000 Zeichen, so gespeichert, wie die App ihn sendet
//     (nicht getrimmt: das automatische Speichern beim Tippen darf kein Leerzeichen am Ende
//     verschlucken).
//   - checklist_items: owner, task (beide Pflicht und unveränderlich; owner = Owner der Task),
//     title (1 bis 500 Zeichen, getrimmt), done (ja/nein), position (Zahl; Reihenfolge innerhalb
//     der Task, aufsteigend). Ohne position beim Anlegen setzt der Server den Punkt ans Ende.
//     Umsortieren: die App setzt position des verschobenen Punkts auf einen Wert zwischen den
//     neuen Nachbarn. Undo nach Löschen: die App legt den Punkt mit derselben id, title, done und
//     position wieder an.
//   - progress_updates: owner, task (wie oben), text (1 bis 2 000 Zeichen, getrimmt), written_at
//     (Anlagedatum; ohne Angabe setzt der Server jetzt, eine Angabe in der Zukunft wird
//     abgewiesen). Undo nach Löschen: die App legt es mit derselben id, text und written_at wieder
//     an.
//   - Zugriff wie bei Tasks: nur der eigene Nutzer, anonym nichts, kein Punkt an einer fremden
//     Task. Purge einer Task entfernt ihre Punkte und Progress updates.

func TestChecklistAndProgressAccessOnlyForOwner(t *testing.T) {
	env := newM2Env(t)
	task := str(env.newTask(t, "Umzug planen"), "id")
	item := str(env.newChecklistItem(t, task, "Kartons kaufen"), "id")
	update := str(env.newProgress(t, task, "Makler angerufen"), "id")
	ownB := env.mustCall(t, http.MethodPost, tasksURL, env.tokenB, map[string]any{
		"owner": env.userB.Id, "title": "Eigene Task von B", "status": "open", "availability": "available",
	})

	cases := []struct {
		name, base, id string
		create         map[string]any
		change         map[string]any
	}{
		{"checklist_items", checklistURL, item, map[string]any{"title": "Fremd"}, map[string]any{"title": "Fremd", "done": true}},
		{"progress_updates", progressURL, update, map[string]any{"text": "Fremd"}, map[string]any{"text": "Fremd"}},
	}
	for _, c := range cases {
		before := env.count(t, c.name)

		// Anonym: leere Liste, sonst nichts.
		if status, body := env.call(t, http.MethodGet, c.base, "", nil); status != http.StatusOK || len(items(body)) != 0 {
			t.Fatalf("%s anonym lesen: %d %v, erwartet 200 ohne Einträge", c.name, status, body)
		}
		if status, _ := env.call(t, http.MethodGet, c.base+"/"+c.id, "", nil); isSuccess(status) {
			t.Fatalf("%s anonym einzeln lesen gelang", c.name)
		}
		anonymous := map[string]any{"owner": env.userA.Id, "task": task}
		for k, v := range c.create {
			anonymous[k] = v
		}
		if status, _ := env.call(t, http.MethodPost, c.base, "", anonymous); isSuccess(status) {
			t.Fatalf("%s anonym anlegen gelang", c.name)
		}
		if status, _ := env.call(t, http.MethodPatch, c.base+"/"+c.id, "", c.change); isSuccess(status) {
			t.Fatalf("%s anonym ändern gelang", c.name)
		}
		if status, _ := env.call(t, http.MethodDelete, c.base+"/"+c.id, "", nil); isSuccess(status) {
			t.Fatalf("%s anonym löschen gelang", c.name)
		}

		// Nutzer B: sieht nichts von A, ändert nichts, hängt nichts an A's Task.
		if status, body := env.call(t, http.MethodGet, c.base, env.tokenB, nil); status != http.StatusOK || len(items(body)) != 0 {
			t.Fatalf("%s als B lesen: %d %v, erwartet 200 ohne Einträge", c.name, status, body)
		}
		if status, _ := env.call(t, http.MethodGet, c.base+"/"+c.id, env.tokenB, nil); isSuccess(status) {
			t.Fatalf("%s von A als B einzeln lesen gelang", c.name)
		}
		if status, _ := env.call(t, http.MethodPatch, c.base+"/"+c.id, env.tokenB, c.change); isSuccess(status) {
			t.Fatalf("%s von A als B ändern gelang", c.name)
		}
		if status, _ := env.call(t, http.MethodDelete, c.base+"/"+c.id, env.tokenB, nil); isSuccess(status) {
			t.Fatalf("%s von A als B löschen gelang", c.name)
		}
		for _, owner := range []string{env.userB.Id, env.userA.Id} {
			foreign := map[string]any{"owner": owner, "task": task}
			for k, v := range c.create {
				foreign[k] = v
			}
			if status, _ := env.call(t, http.MethodPost, c.base, env.tokenB, foreign); isSuccess(status) {
				t.Fatalf("%s: B hängt etwas an A's Task (owner %s)", c.name, owner)
			}
		}
		// A hängt auch nichts an B's Task.
		foreign := map[string]any{"owner": env.userA.Id, "task": str(ownB, "id")}
		for k, v := range c.create {
			foreign[k] = v
		}
		if status, _ := env.call(t, http.MethodPost, c.base, env.tokenA, foreign); isSuccess(status) {
			t.Fatalf("%s: A hängt etwas an B's Task", c.name)
		}
		if got := env.count(t, c.name); got != before {
			t.Fatalf("%s: Anzahl nach fremden Versuchen %d, erwartet %d", c.name, got, before)
		}

		// Auch an der eigenen Task gehört alles dem Owner der Task.
		wrongOwner := map[string]any{"owner": env.userB.Id, "task": task}
		for k, v := range c.create {
			wrongOwner[k] = v
		}
		if status, _ := env.call(t, http.MethodPost, c.base, env.tokenA, wrongOwner); isSuccess(status) {
			t.Fatalf("%s: A legt an der eigenen Task etwas mit owner B an", c.name)
		}
		if got := env.count(t, c.name); got != before {
			t.Fatalf("%s: Anzahl nach falschem owner %d, erwartet %d", c.name, got, before)
		}

		// An der eigenen Task geht es für B.
		own := map[string]any{"owner": env.userB.Id, "task": str(ownB, "id")}
		for k, v := range c.create {
			own[k] = v
		}
		env.mustCall(t, http.MethodPost, c.base, env.tokenB, own)
	}

	if got := env.checklist(t, task); len(got) != 1 || str(got[0], "title") != "Kartons kaufen" || flag(got[0], "done") {
		t.Fatalf("Checklist von A nach fremden Versuchen: %v", got)
	}
	if got := env.progress(t, task); len(got) != 1 || str(got[0], "text") != "Makler angerufen" {
		t.Fatalf("Progress updates von A nach fremden Versuchen: %v", got)
	}
}

// Ein Punkt oder Progress update wechselt nie die Task und nie den Owner (Spec M3, Entscheidungen
// zur Umsetzung).
func TestChecklistAndProgressOwnerAndTaskAreImmutable(t *testing.T) {
	env := newM2Env(t)
	first := str(env.newTask(t, "Umzug planen"), "id")
	second := str(env.newTask(t, "Steuererklärung"), "id")
	item := str(env.newChecklistItem(t, first, "Kartons kaufen"), "id")
	update := str(env.newProgress(t, first, "Makler angerufen"), "id")

	for _, c := range []struct{ base, id, rename string }{
		{checklistURL, item, "title"},
		{progressURL, update, "text"},
	} {
		for _, change := range []map[string]any{
			{"task": second},
			{"owner": env.userB.Id},
		} {
			if status, body := env.call(t, http.MethodPatch, c.base+"/"+c.id, env.tokenA, change); isSuccess(status) {
				t.Fatalf("%s %v angenommen: %v", c.base, change, body)
			}
		}
		got := env.mustCall(t, http.MethodGet, c.base+"/"+c.id, env.tokenA, nil)
		if str(got, "task") != first || str(got, "owner") != env.userA.Id {
			t.Fatalf("%s nach Versuchen: task %s, owner %s", c.base, str(got, "task"), str(got, "owner"))
		}
		// Umbenennen bleibt erlaubt.
		renamed := env.mustCall(t, http.MethodPatch, c.base+"/"+c.id, env.tokenA, map[string]any{c.rename: "Umbenannt"})
		if str(renamed, c.rename) != "Umbenannt" || str(renamed, "task") != first {
			t.Fatalf("%s umbenennen: %v", c.base, renamed)
		}
	}
	if got := env.checklist(t, second); len(got) != 0 {
		t.Fatalf("zweite Task hat Punkte bekommen: %v", got)
	}
}

func TestNoteChecklistAndProgressLimits(t *testing.T) {
	env := newM2Env(t)
	task := str(env.newTask(t, "Umzug planen"), "id")

	// Note: 0 bis 20 000 Zeichen (nicht Bytes), Text genau so, wie gesendet.
	for _, note := range []string{strings.Repeat("ä", 20000), "", "  Zeile 1\n\nhttps://example.org \n"} {
		if got := env.patch(t, task, map[string]any{"note": note}); str(got, "note") != note {
			t.Fatalf("Note mit %d Zeichen gespeichert als %q", len([]rune(note)), str(got, "note"))
		}
	}
	if status, _ := env.call(t, http.MethodPatch, tasksURL+"/"+task, env.tokenA, map[string]any{"note": strings.Repeat("x", 20001)}); isSuccess(status) {
		t.Fatalf("Note mit 20 001 Zeichen angenommen")
	}
	if got := env.get(t, task); str(got, "note") != "  Zeile 1\n\nhttps://example.org \n" {
		t.Fatalf("Note nach abgewiesener Änderung: %q", str(got, "note"))
	}

	limits := []struct {
		base, key string
		max       int
		create    func(string) (int, map[string]any)
	}{
		{checklistURL, "title", 500, func(v string) (int, map[string]any) {
			return env.call(t, http.MethodPost, checklistURL, env.tokenA, map[string]any{"owner": env.userA.Id, "task": task, "title": v})
		}},
		{progressURL, "text", 2000, func(v string) (int, map[string]any) {
			return env.call(t, http.MethodPost, progressURL, env.tokenA, map[string]any{"owner": env.userA.Id, "task": task, "text": v})
		}},
	}
	for _, l := range limits {
		for _, invalid := range []string{"", "   \n ", strings.Repeat("x", l.max+1)} {
			if status, _ := l.create(invalid); isSuccess(status) {
				t.Fatalf("%s: %s mit %d Zeichen angenommen", l.base, l.key, len([]rune(invalid)))
			}
		}
		full := strings.Repeat("ä", l.max)
		status, body := l.create(full)
		if !isSuccess(status) || str(body, l.key) != full {
			t.Fatalf("%s: %s mit %d Zeichen: %d %v", l.base, l.key, l.max, status, body)
		}
		// Erst getrimmt, dann gezählt.
		if status, body := l.create("  " + full + " \n"); !isSuccess(status) || str(body, l.key) != full {
			t.Fatalf("%s: %d Zeichen mit Leerzeichen außen: %d", l.base, l.max, status)
		}
		status, body = l.create("  Kartons kaufen \n")
		if !isSuccess(status) || str(body, l.key) != "Kartons kaufen" {
			t.Fatalf("%s: nicht getrimmt: %d %v", l.base, status, body)
		}
		// Auch beim Ändern getrimmt und begrenzt.
		id := str(body, "id")
		if got := env.mustCall(t, http.MethodPatch, l.base+"/"+id, env.tokenA, map[string]any{l.key: "  Neu  "}); str(got, l.key) != "Neu" {
			t.Fatalf("%s: Ändern nicht getrimmt: %v", l.base, got)
		}
		for _, invalid := range []string{"  ", strings.Repeat("x", l.max+1)} {
			if status, _ := env.call(t, http.MethodPatch, l.base+"/"+id, env.tokenA, map[string]any{l.key: invalid}); isSuccess(status) {
				t.Fatalf("%s: Ändern auf %d Zeichen angenommen", l.base, len([]rune(invalid)))
			}
		}
	}
}

func TestNewTaskHasEmptyNoteAndNoDueDate(t *testing.T) {
	env := newM2Env(t)
	got := env.newTask(t, "Wocheneinkauf erledigen")

	for _, key := range []string{"note", "due_date"} {
		if _, ok := got[key]; !ok {
			t.Fatalf("Feld %s fehlt in der Antwort: %v", key, got)
		}
	}
	if str(got, "note") != "" || str(got, "due_date") != "" {
		t.Fatalf("neue Task: note %q, due_date %q; erwartet beides leer", str(got, "note"), str(got, "due_date"))
	}
	if list := env.checklist(t, str(got, "id")); len(list) != 0 {
		t.Fatalf("neue Task hat Punkte: %v", list)
	}
}

func TestChecklistOrderAndUndoAfterDelete(t *testing.T) {
	env := newM2Env(t)
	task := str(env.newTask(t, "Umzug planen"), "id")
	other := str(env.newTask(t, "Steuererklärung"), "id")
	a := env.newChecklistItem(t, task, "Kartons kaufen")
	b := env.newChecklistItem(t, task, "Makler anrufen")
	c := env.newChecklistItem(t, task, "Strom ummelden")
	otherItems := []map[string]any{env.newChecklistItem(t, other, "Belege sammeln"), env.newChecklistItem(t, other, "Formular")}

	// Neue Punkte kommen ans Ende, ohne dass die App eine position sendet.
	if got := field(env.checklist(t, task), "title"); !slices.Equal(got, []string{"Kartons kaufen", "Makler anrufen", "Strom ummelden"}) {
		t.Fatalf("Reihenfolge nach Anlegen: %v", got)
	}
	if !(num(a, "position") < num(b, "position") && num(b, "position") < num(c, "position")) {
		t.Fatalf("Positionen nicht aufsteigend: %v %v %v", num(a, "position"), num(b, "position"), num(c, "position"))
	}

	// Umsortieren: c zwischen a und b. Nur c ändert sich, die andere Task gar nicht.
	between := (num(a, "position") + num(b, "position")) / 2
	env.mustCall(t, http.MethodPatch, checklistURL+"/"+str(c, "id"), env.tokenA, map[string]any{"position": between})
	list := env.checklist(t, task)
	if got := field(list, "title"); !slices.Equal(got, []string{"Kartons kaufen", "Strom ummelden", "Makler anrufen"}) {
		t.Fatalf("Reihenfolge nach Umsortieren: %v", got)
	}
	if num(list[0], "position") != num(a, "position") || num(list[2], "position") != num(b, "position") {
		t.Fatalf("Umsortieren hat andere Punkte verschoben: %v", list)
	}
	otherList := env.checklist(t, other)
	if len(otherList) != len(otherItems) {
		t.Fatalf("andere Task hat %d Punkte, erwartet %d", len(otherList), len(otherItems))
	}
	for i, got := range otherList {
		if str(got, "id") != str(otherItems[i], "id") || num(got, "position") != num(otherItems[i], "position") {
			t.Fatalf("Umsortieren hat die andere Task geändert: %v", got)
		}
	}

	// Abhaken, dann löschen: weg.
	env.mustCall(t, http.MethodPatch, checklistURL+"/"+str(c, "id"), env.tokenA, map[string]any{"done": true})
	if status, body := env.call(t, http.MethodDelete, checklistURL+"/"+str(c, "id"), env.tokenA, nil); !isSuccess(status) {
		t.Fatalf("Punkt löschen: %d %v", status, body)
	}
	if got := field(env.checklist(t, task), "title"); !slices.Equal(got, []string{"Kartons kaufen", "Makler anrufen"}) {
		t.Fatalf("nach Löschen: %v", got)
	}

	// Inzwischen ein neuer Punkt: ans Ende.
	env.newChecklistItem(t, task, "Nachsendeauftrag")

	// Undo: derselbe Punkt mit Text, Haken und Stelle zurück, der neue Punkt bleibt.
	restored := env.mustCall(t, http.MethodPost, checklistURL, env.tokenA, map[string]any{
		"id": str(c, "id"), "owner": env.userA.Id, "task": task,
		"title": "Strom ummelden", "done": true, "position": between,
	})
	if str(restored, "id") != str(c, "id") || !flag(restored, "done") || num(restored, "position") != between {
		t.Fatalf("Undo: %v", restored)
	}
	list = env.checklist(t, task)
	if got := field(list, "title"); !slices.Equal(got, []string{"Kartons kaufen", "Strom ummelden", "Makler anrufen", "Nachsendeauftrag"}) {
		t.Fatalf("Reihenfolge nach Undo: %v", got)
	}
	if done := []bool{flag(list[0], "done"), flag(list[1], "done"), flag(list[2], "done"), flag(list[3], "done")}; !slices.Equal(done, []bool{false, true, false, false}) {
		t.Fatalf("Haken nach Undo: %v", done)
	}

	// Auch nach dem Löschen des ersten Punkts kommt ein neuer Punkt hinter den letzten, nicht auf
	// die Stelle „Anzahl + 1“.
	if status, body := env.call(t, http.MethodDelete, checklistURL+"/"+str(a, "id"), env.tokenA, nil); !isSuccess(status) {
		t.Fatalf("ersten Punkt löschen: %d %v", status, body)
	}
	last := env.newChecklistItem(t, task, "Schlüssel abgeben")
	list = env.checklist(t, task)
	if got := field(list, "title"); !slices.Equal(got, []string{"Strom ummelden", "Makler anrufen", "Nachsendeauftrag", "Schlüssel abgeben"}) {
		t.Fatalf("Reihenfolge nach Löschen des ersten Punkts und neuem Punkt: %v", got)
	}
	if num(last, "position") <= num(list[2], "position") {
		t.Fatalf("neuer Punkt position %v, erwartet hinter %v", num(last, "position"), num(list[2], "position"))
	}

	// Haken wieder herausnehmen geht einfach durch erneutes Ändern.
	if got := env.mustCall(t, http.MethodPatch, checklistURL+"/"+str(c, "id"), env.tokenA, map[string]any{"done": false}); flag(got, "done") {
		t.Fatalf("Haken herausnehmen: %v", got)
	}
}

func TestProgressUpdatesKeepTheirDate(t *testing.T) {
	env := newM2Env(t)
	task := str(env.newTask(t, "Umzug planen"), "id")

	first := env.newProgress(t, task, "Makler angerufen")
	assertRecent(t, "written_at", first["written_at"])
	// Ein älteres Progress update (wie nach einem Undo) steht unter dem neuen.
	older := env.mustCall(t, http.MethodPost, progressURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "task": task, "text": "Kartons bestellt", "written_at": "2026-12-01 09:00:00.000Z",
	})
	if str(older, "written_at") != "2026-12-01 09:00:00.000Z" {
		t.Fatalf("written_at der App beim Wiederanlegen: %q", str(older, "written_at"))
	}
	if got := field(env.progress(t, task), "text"); !slices.Equal(got, []string{"Makler angerufen", "Kartons bestellt"}) {
		t.Fatalf("Reihenfolge, neueste oben: %v", got)
	}

	// Ein Datum in der Zukunft gibt es nicht.
	if status, _ := env.call(t, http.MethodPost, progressURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "task": task, "text": "Später", "written_at": time.Now().Add(48 * time.Hour).UTC().Format(storedTimeLayout),
	}); isSuccess(status) {
		t.Fatalf("written_at in der Zukunft angenommen")
	}

	// Bearbeiten ändert den Text, das Datum bleibt das der Anlage.
	edited := env.mustCall(t, http.MethodPatch, progressURL+"/"+str(first, "id"), env.tokenA, map[string]any{"text": "Makler angerufen, Termin Freitag"})
	if str(edited, "written_at") != str(first, "written_at") {
		t.Fatalf("Bearbeiten hat written_at geändert: %q → %q", str(first, "written_at"), str(edited, "written_at"))
	}
	// Auch ein mitgeschicktes anderes Datum ändert es beim Bearbeiten nicht.
	env.call(t, http.MethodPatch, progressURL+"/"+str(first, "id"), env.tokenA, map[string]any{"written_at": "2026-11-01 09:00:00.000Z"})
	if got := env.mustCall(t, http.MethodGet, progressURL+"/"+str(first, "id"), env.tokenA, nil); str(got, "written_at") != str(first, "written_at") {
		t.Fatalf("written_at nachträglich geändert: %q", str(got, "written_at"))
	}

	// Löschen und Undo: derselbe Eintrag mit Text und Datum an seiner Stelle.
	if status, body := env.call(t, http.MethodDelete, progressURL+"/"+str(first, "id"), env.tokenA, nil); !isSuccess(status) {
		t.Fatalf("Progress update löschen: %d %v", status, body)
	}
	env.mustCall(t, http.MethodPost, progressURL, env.tokenA, map[string]any{
		"id": str(first, "id"), "owner": env.userA.Id, "task": task,
		"text": "Makler angerufen, Termin Freitag", "written_at": str(first, "written_at"),
	})
	list := env.progress(t, task)
	if got := field(list, "id"); !slices.Equal(got, []string{str(first, "id"), str(older, "id")}) || str(list[0], "written_at") != str(first, "written_at") {
		t.Fatalf("nach Undo: %v", list)
	}
}

// taskContent ist, was an einer Task an Inhalt hängt.
type taskContent struct {
	note, dueDate string
	items         []string
	updates       []string
}

// contentOf liest den Inhalt einer Task von Nutzer A über die Schnittstelle.
func (env m2Env) contentOf(t *testing.T, task string) taskContent {
	t.Helper()

	got := env.get(t, task)
	content := taskContent{note: str(got, "note"), dueDate: str(got, "due_date")}
	for _, item := range env.checklist(t, task) {
		content.items = append(content.items, str(item, "id")+"|"+str(item, "title")+"|"+boolText(flag(item, "done"))+"|"+numText(num(item, "position")))
	}
	for _, update := range env.progress(t, task) {
		content.updates = append(content.updates, str(update, "id")+"|"+str(update, "text")+"|"+str(update, "written_at"))
	}
	return content
}

// boolText und numText machen Haken und position vergleichbar.
func boolText(b bool) string {
	if b {
		return "done"
	}
	return "open"
}

func numText(n float64) string { return strconv.FormatFloat(n, 'g', -1, 64) }

// Complete, Reopen, Delete und Restore ändern weder Note noch Due date, Checklist oder Progress
// updates (Spec M3, User Stories 11 und 18; ADR 0003).
func TestStatusAndTrashKeepNoteChecklistProgressAndDueDate(t *testing.T) {
	env := newM2Env(t)
	task := str(env.newTask(t, "Umzug planen"), "id")
	env.patch(t, task, map[string]any{"note": "Neue Adresse: Hafenstraße 3", "due_date": "tomorrow"})
	done := env.newChecklistItem(t, task, "Kartons kaufen")
	env.newChecklistItem(t, task, "Makler anrufen")
	env.mustCall(t, http.MethodPatch, checklistURL+"/"+str(done, "id"), env.tokenA, map[string]any{"done": true})
	env.newProgress(t, task, "Makler angerufen")

	want := env.contentOf(t, task)
	if want.dueDate != berlinDay(1) || len(want.items) != 2 || len(want.updates) != 1 {
		t.Fatalf("Ausgangslage: %+v", want)
	}

	steps := []struct {
		name  string
		patch map[string]any
	}{
		{"Complete mit offenem Punkt", map[string]any{"status": "done"}},
		{"Reopen", map[string]any{"status": "open"}},
		{"Delete", map[string]any{"deleted_at": "2026-12-17 10:00:00.000Z"}},
		{"Restore", map[string]any{"deleted_at": ""}},
		{"Delete einer erledigten Task", map[string]any{"status": "done", "deleted_at": "2026-12-17 10:00:00.000Z"}},
		{"Restore einer erledigten Task", map[string]any{"deleted_at": ""}},
	}
	for _, step := range steps {
		env.patch(t, task, step.patch)
		if got := env.contentOf(t, task); !sameContent(got, want) {
			t.Fatalf("%s hat den Inhalt geändert:\n%+v\nerwartet\n%+v", step.name, got, want)
		}
	}
}

// sameContent vergleicht zwei Inhalte vollständig.
func sameContent(a, b taskContent) bool {
	return a.note == b.note && a.dueDate == b.dueDate && slices.Equal(a.items, b.items) && slices.Equal(a.updates, b.updates)
}

func TestPurgeRemovesChecklistAndProgressOfTheTask(t *testing.T) {
	env := newM2Env(t)
	purged := str(env.newTask(t, "Alte Task"), "id")
	kept := str(env.newTask(t, "Bleibt"), "id")
	for _, task := range []string{purged, kept} {
		env.newChecklistItem(t, task, "Punkt")
		env.newProgress(t, task, "Stand")
	}

	record := env.reload(t, purged)
	record.Set("deleted_at", "2026-01-01 08:00:00.000Z")
	if err := env.app.SaveNoValidate(record); err != nil {
		t.Fatalf("in den Trash legen: %v", err)
	}
	if n, err := purgeTrash(env.app, time.Now()); err != nil || n != 1 {
		t.Fatalf("Purge: %d entfernt, Fehler %v; erwartet 1", n, err)
	}

	if env.count(t, "checklist_items") != 1 || env.count(t, "progress_updates") != 1 {
		t.Fatalf("nach Purge: %d Punkte, %d Progress updates; erwartet je 1",
			env.count(t, "checklist_items"), env.count(t, "progress_updates"))
	}
	if len(env.checklist(t, kept)) != 1 || len(env.progress(t, kept)) != 1 {
		t.Fatalf("Purge hat Inhalt einer anderen Task entfernt")
	}
}

// Die Search sucht weiter nur im Title (Spec M3, User Story 17).
func TestSearchStaysInTitle(t *testing.T) {
	env := newM2Env(t)
	task := str(env.newTask(t, "Umzug planen"), "id")
	env.patch(t, task, map[string]any{"note": "Kartons vom Baumarkt"})
	env.newChecklistItem(t, task, "Kartons kaufen")
	env.newProgress(t, task, "Kartons bestellt")

	if status, found := search(t, env, env.tokenA, "Kartons"); status != http.StatusOK || len(found) != 0 {
		t.Fatalf("Search nach Text aus Note, Punkt und Progress update: %d %v; erwartet nichts", status, found)
	}
	if _, found := search(t, env, env.tokenA, "umzug"); !slices.Equal(found, []string{task}) {
		t.Fatalf("Search im Title: %v", found)
	}
}
