package main

import (
	"net/http"
	"strings"
	"testing"
	"time"
)

// Vorgabe M2 (Issue #7): Collection projects und die Zuordnung von Tasks zu Area und Project.
// Spec M2, User Stories 1 bis 6; GLOSSARY.md, Area und Project.

func TestProjectAccessOnlyForOwner(t *testing.T) {
	env := newM2Env(t)
	p := env.newProject(t, env.tokenA, env.userA, "Kunde Meier", "work")
	id := str(p, "id")
	if str(p, "owner") != env.userA.Id {
		t.Fatalf("owner = %q, erwartet %q", str(p, "owner"), env.userA.Id)
	}

	// Anonym: nichts sehen, nichts anlegen, nichts ändern, nichts löschen.
	if res := do(t, env.mux, http.MethodGet, projectsURL, "", nil); res.status != http.StatusOK || len(listItems(t, res)) != 0 {
		t.Fatalf("anonyme Liste: %d %s, erwartet 200 ohne Einträge", res.status, res.body)
	}
	if status, _ := env.call(t, http.MethodGet, projectsURL+"/"+id, "", nil); status != http.StatusNotFound {
		t.Fatalf("anonymes Lesen: %d, erwartet 404", status)
	}
	if status, _ := env.call(t, http.MethodPost, projectsURL, "", map[string]any{"owner": env.userA.Id, "name": "Fremd", "area": "work"}); isSuccess(status) {
		t.Fatalf("anonymes Anlegen gelang")
	}
	if status, _ := env.call(t, http.MethodPatch, projectsURL+"/"+id, "", map[string]any{"name": "Geändert"}); isSuccess(status) {
		t.Fatalf("anonymes Ändern gelang")
	}
	if status, _ := env.call(t, http.MethodDelete, projectsURL+"/"+id, "", nil); isSuccess(status) {
		t.Fatalf("anonymes Löschen gelang")
	}

	// Nutzer B: sieht A's Project nicht, ändert und löscht es nicht, legt keins für A an.
	if res := do(t, env.mux, http.MethodGet, projectsURL, env.tokenB, nil); res.status != http.StatusOK || len(listItems(t, res)) != 0 {
		t.Fatalf("fremde Liste: %d %s, erwartet 200 ohne Einträge", res.status, res.body)
	}
	if status, _ := env.call(t, http.MethodGet, projectsURL+"/"+id, env.tokenB, nil); status != http.StatusNotFound {
		t.Fatalf("fremdes Lesen: %d, erwartet 404", status)
	}
	if status, _ := env.call(t, http.MethodPatch, projectsURL+"/"+id, env.tokenB, map[string]any{"name": "Übernommen"}); isSuccess(status) {
		t.Fatalf("fremdes Ändern gelang")
	}
	if status, _ := env.call(t, http.MethodDelete, projectsURL+"/"+id, env.tokenB, nil); isSuccess(status) {
		t.Fatalf("fremdes Löschen gelang")
	}
	if status, _ := env.call(t, http.MethodPost, projectsURL, env.tokenB, map[string]any{"owner": env.userA.Id, "name": "Untergeschoben", "area": "work"}); isSuccess(status) {
		t.Fatalf("Anlegen für Fremde gelang")
	}

	// owner ist unveränderlich, auch für den Eigentümer.
	if status, _ := env.call(t, http.MethodPatch, projectsURL+"/"+id, env.tokenA, map[string]any{"owner": env.userB.Id}); isSuccess(status) {
		t.Fatalf("owner ließ sich ändern")
	}

	// A liest das eigene Project; Name und owner unverändert.
	own := env.mustCall(t, http.MethodGet, projectsURL+"/"+id, env.tokenA, nil)
	if str(own, "name") != "Kunde Meier" || str(own, "owner") != env.userA.Id {
		t.Fatalf("eigenes Project nach Fremdzugriffen: %v", own)
	}
}

func TestProjectNameAndArea(t *testing.T) {
	env := newM2Env(t)

	// Name ohne führende und folgende Leerzeichen, Pflicht, höchstens 100 Zeichen.
	p := env.newProject(t, env.tokenA, env.userA, "  Kunde Meier  ", "work")
	if str(p, "name") != "Kunde Meier" {
		t.Fatalf("name = %q, erwartet getrimmt", str(p, "name"))
	}
	for _, name := range []string{"", "   ", strings.Repeat("x", 101)} {
		if status, _ := env.call(t, http.MethodPost, projectsURL, env.tokenA, map[string]any{"owner": env.userA.Id, "name": name, "area": "work"}); isSuccess(status) {
			t.Fatalf("Project mit Name %q angelegt", name)
		}
	}
	env.newProject(t, env.tokenA, env.userA, strings.Repeat("x", 100), "personal")

	// Area ist Pflicht und nur eine der drei festen.
	for _, area := range []string{"", "Arbeit", "projects"} {
		if status, _ := env.call(t, http.MethodPost, projectsURL, env.tokenA, map[string]any{"owner": env.userA.Id, "name": "X", "area": area}); isSuccess(status) {
			t.Fatalf("Project mit Area %q angelegt", area)
		}
	}
	env.newProject(t, env.tokenA, env.userA, "Homelab", "side_projects")

	// Umbenennen geht; die Area eines Project steht nach dem Anlegen fest (Spec M2, User Story 5:
	// nur Anlegen mit Area, Umbenennen, Farbe). So kann eine Task nie in einer anderen Area stehen.
	id := str(p, "id")
	renamed := env.mustCall(t, http.MethodPatch, projectsURL+"/"+id, env.tokenA, map[string]any{"name": " Kunde Meier GmbH "})
	if str(renamed, "name") != "Kunde Meier GmbH" {
		t.Fatalf("Umbenennen: %v", renamed)
	}
	if status, _ := env.call(t, http.MethodPatch, projectsURL+"/"+id, env.tokenA, map[string]any{"area": "personal"}); isSuccess(status) {
		t.Fatalf("Area eines Project ließ sich ändern")
	}
	if got := env.mustCall(t, http.MethodGet, projectsURL+"/"+id, env.tokenA, nil); str(got, "area") != "work" {
		t.Fatalf("Area nach Änderungsversuch = %q, erwartet work", str(got, "area"))
	}
}

func TestProjectGetsNextPaletteColor(t *testing.T) {
	env := newM2Env(t)

	// Ohne Angabe: die Farbe nach der des zuletzt angelegten eigenen Project, am Ende wieder vorn.
	first := env.newProject(t, env.tokenA, env.userA, "Eins", "work")
	if str(first, "color") != projectPalette[0] {
		t.Fatalf("erste Farbe = %q, erwartet %q", str(first, "color"), projectPalette[0])
	}
	second := env.newProject(t, env.tokenA, env.userA, "Zwei", "work")
	if str(second, "color") != projectPalette[1] {
		t.Fatalf("zweite Farbe = %q, erwartet %q", str(second, "color"), projectPalette[1])
	}

	// Eine ausdrücklich gewählte Farbe zählt; danach geht es ab ihr weiter.
	last := projectPalette[len(projectPalette)-1]
	// Damit "zuletzt angelegt" eindeutig ist, auch bei gleichem Zeitstempel.
	time.Sleep(5 * time.Millisecond)
	chosen := env.mustCall(t, http.MethodPost, projectsURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "name": "Drei", "area": "personal", "color": last,
	})
	if str(chosen, "color") != last {
		t.Fatalf("gewählte Farbe = %q, erwartet %q", str(chosen, "color"), last)
	}
	time.Sleep(5 * time.Millisecond)
	wrapped := env.newProject(t, env.tokenA, env.userA, "Vier", "personal")
	if str(wrapped, "color") != projectPalette[0] {
		t.Fatalf("Farbe nach der letzten = %q, erwartet %q", str(wrapped, "color"), projectPalette[0])
	}

	// Projects anderer Nutzer zählen nicht.
	other := env.newProject(t, env.tokenB, env.userB, "Fremd", "work")
	if str(other, "color") != projectPalette[0] {
		t.Fatalf("erste Farbe von B = %q, erwartet %q", str(other, "color"), projectPalette[0])
	}

	// Ändern geht, aber nur innerhalb der Palette.
	id := str(first, "id")
	changed := env.mustCall(t, http.MethodPatch, projectsURL+"/"+id, env.tokenA, map[string]any{"color": projectPalette[3]})
	if str(changed, "color") != projectPalette[3] {
		t.Fatalf("Farbe ändern: %v", changed)
	}
	if status, _ := env.call(t, http.MethodPatch, projectsURL+"/"+id, env.tokenA, map[string]any{"color": "#ff0000"}); isSuccess(status) {
		t.Fatalf("Farbe außerhalb der Palette angenommen")
	}
}

func TestProjectDeleteOnlyWhenEmpty(t *testing.T) {
	env := newM2Env(t)
	p := env.newProject(t, env.tokenA, env.userA, "Kunde Meier", "work")
	pid := str(p, "id")
	task := str(env.newTask(t, "Angebot prüfen"), "id")
	env.patch(t, task, map[string]any{"project": pid})

	deleteRefused := func(situation string) {
		t.Helper()
		if status, _ := env.call(t, http.MethodDelete, projectsURL+"/"+pid, env.tokenA, nil); isSuccess(status) {
			t.Fatalf("Project mit Task gelöscht (%s)", situation)
		}
		if got := env.get(t, task); str(got, "project") != pid || str(got, "area") != "work" {
			t.Fatalf("Task nach verweigertem Löschen (%s): %v", situation, got)
		}
	}

	deleteRefused("offene Task")
	env.patch(t, task, map[string]any{"status": "done"})
	deleteRefused("erledigte Task")
	env.patch(t, task, map[string]any{"deleted_at": appSuppliedTime})
	deleteRefused("Task im Trash")

	// Nach dem Purge liegt keine Task mehr darin: Löschen geht.
	if n, err := purgeTrash(env.app, time.Now().Add(31*24*time.Hour)); err != nil || n != 1 {
		t.Fatalf("Purge: %d entfernt, Fehler %v; erwartet 1", n, err)
	}
	env.mustCall(t, http.MethodDelete, projectsURL+"/"+pid, env.tokenA, nil)
	if status, _ := env.call(t, http.MethodGet, projectsURL+"/"+pid, env.tokenA, nil); status != http.StatusNotFound {
		t.Fatalf("Project nach Löschen noch lesbar: %d", status)
	}

	// Ein Project, aus dem die Task herausgenommen wurde, lässt sich ebenfalls löschen.
	q := str(env.newProject(t, env.tokenA, env.userA, "Leer", "personal"), "id")
	other := str(env.newTask(t, "Wocheneinkauf erledigen"), "id")
	env.patch(t, other, map[string]any{"project": q})
	env.patch(t, other, map[string]any{"project": ""})
	env.mustCall(t, http.MethodDelete, projectsURL+"/"+q, env.tokenA, nil)
	if got := env.get(t, other); str(got, "area") != "personal" || str(got, "project") != "" {
		t.Fatalf("Task nach Löschen des leeren Project: %v", got)
	}
}

func TestNewTaskHasNoAreaAndNoProject(t *testing.T) {
	env := newM2Env(t)

	task := env.newTask(t, "Wocheneinkauf erledigen")
	if _, ok := task["area"]; !ok || str(task, "area") != "" {
		t.Fatalf("area einer neuen Task = %v, erwartet vorhanden und leer", task["area"])
	}
	if _, ok := task["project"]; !ok || str(task, "project") != "" {
		t.Fatalf("project einer neuen Task = %v, erwartet vorhanden und leer", task["project"])
	}
}

func TestTaskAlwaysHasAreaOfItsProject(t *testing.T) {
	env := newM2Env(t)
	work := str(env.newProject(t, env.tokenA, env.userA, "Kunde Meier", "work"), "id")
	personal := str(env.newProject(t, env.tokenA, env.userA, "Umzug", "personal"), "id")
	task := str(env.newTask(t, "Angebot prüfen"), "id")

	// Project wählen: die Task übernimmt dessen Area.
	got := env.patch(t, task, map[string]any{"project": work})
	if str(got, "project") != work || str(got, "area") != "work" {
		t.Fatalf("nach Zuordnung zu Work-Project: %v", got)
	}

	// Project wechseln ändert die Area; eine mitgeschickte andere Area zählt nicht.
	got = env.patch(t, task, map[string]any{"project": personal, "area": "work"})
	if str(got, "project") != personal || str(got, "area") != "personal" {
		t.Fatalf("nach Wechsel zu Personal-Project: %v", got)
	}

	// Nur die Area ändern, solange ein Project gesetzt ist: die Area bleibt die des Project.
	got = env.patch(t, task, map[string]any{"area": "side_projects"})
	if str(got, "project") != personal || str(got, "area") != "personal" {
		t.Fatalf("Area-Änderung bei gesetztem Project: %v", got)
	}

	// Project entfernen: die Area bleibt.
	got = env.patch(t, task, map[string]any{"project": ""})
	if str(got, "project") != "" || str(got, "area") != "personal" {
		t.Fatalf("nach Entfernen des Project: %v", got)
	}

	// Ohne Project lässt sich die Area frei wählen oder entfernen, nur aus den drei festen.
	got = env.patch(t, task, map[string]any{"area": "side_projects"})
	if str(got, "area") != "side_projects" {
		t.Fatalf("Area ohne Project setzen: %v", got)
	}
	if status, _ := env.call(t, http.MethodPatch, tasksURL+"/"+task, env.tokenA, map[string]any{"area": "Arbeit"}); isSuccess(status) {
		t.Fatalf("unbekannte Area angenommen")
	}
	got = env.patch(t, task, map[string]any{"area": ""})
	if str(got, "area") != "" {
		t.Fatalf("Area entfernen: %v", got)
	}

	// Ein nicht vorhandenes Project wird abgewiesen.
	if status, _ := env.call(t, http.MethodPatch, tasksURL+"/"+task, env.tokenA, map[string]any{"project": "gibtesnicht0000"}); isSuccess(status) {
		t.Fatalf("unbekanntes Project angenommen")
	}
}

func TestTaskCannotUseForeignProject(t *testing.T) {
	env := newM2Env(t)
	foreign := str(env.newProject(t, env.tokenB, env.userB, "Fremd", "work"), "id")
	task := str(env.newTask(t, "Angebot prüfen"), "id")

	if status, _ := env.call(t, http.MethodPatch, tasksURL+"/"+task, env.tokenA, map[string]any{"project": foreign}); isSuccess(status) {
		t.Fatalf("Task einem fremden Project zugeordnet")
	}
	if got := env.get(t, task); str(got, "project") != "" || str(got, "area") != "" {
		t.Fatalf("Task nach abgewiesener Zuordnung: %v", got)
	}

	if status, _ := env.call(t, http.MethodPost, tasksURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "title": "Mit fremdem Project", "status": "open", "availability": "available",
		"project": foreign,
	}); isSuccess(status) {
		t.Fatalf("Task mit fremdem Project angelegt")
	}
}
