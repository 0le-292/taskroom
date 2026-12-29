package main

import (
	"net/http"
	"reflect"
	"testing"

	"github.com/pocketbase/dbx"
)

// Vorgabe M8 (Issue #95): der Fortschritt je Project, „3 of 7 done“ (GLOSSARY.md, Project progress).
//
// GET /api/taskroom/project-progress liefert {"projects": [{"id", "done", "total"}, …]}: jedes eigene Project genau
// einmal, auch ohne Tasks. total sind seine Tasks ohne die im Trash, done die erledigten davon, egal wie lange das
// her ist. „4 open“ ist der Rest. Die Reihenfolge ist ohne Bedeutung.
//
// Die App hat ältere erledigte Tasks nicht im Workset, deshalb zählt der Server. Er speichert davon nichts.

func TestProjectProgressNeedsValidSession(t *testing.T) {
	env := newM2Env(t)
	env.newProjectID(t, "Umzug")

	for name, token := range map[string]string{"ohne Anmeldung": "", "ungültige Anmeldung": env.tokenA + "x"} {
		if status, body := env.call(t, http.MethodGet, projectProgressURL, token, nil); status != http.StatusUnauthorized {
			t.Errorf("%s: %d %v, erwartet 401", name, status, body)
		}
	}
}

func TestProjectProgressCountsEveryTaskOutsideTheTrash(t *testing.T) {
	env := newM2Env(t)
	workshop := env.newProjectID(t, "Werkstatt einrichten")
	moving := env.newProjectID(t, "Umzug")
	empty := env.newProjectID(t, "Noch leer")
	plant := func(project string, fields map[string]any) string {
		t.Helper()
		all := map[string]any{"project": project, "area": "side_projects", "inbox_at": longAgo}
		for key, value := range fields {
			all[key] = value
		}
		return env.plant(t, env.userA, all).Id
	}

	// Offen, in jeder Verfassung.
	open := plant(workshop, nil)
	plant(workshop, map[string]any{"availability": "waiting"})
	plant(workshop, map[string]any{"availability": "snoozed", "snooze_date": berlinDay(3)})
	blocked := plant(workshop, nil)
	env.block(t, blocked, open)
	// Erledigt: heute, vor mehr als 7 Tagen (nicht im Workset) und vor sehr langer Zeit.
	plant(workshop, map[string]any{"status": "done", "completed_at": berlinDay(0) + " 00:00:00.000Z"})
	plant(workshop, map[string]any{"status": "done", "completed_at": berlinDay(-8) + " 08:00:00.000Z"})
	plant(workshop, map[string]any{"status": "done", "completed_at": "2020-01-01 08:00:00.000Z"})
	// Im Trash, offen und erledigt: zählen nirgends.
	plant(workshop, map[string]any{"deleted_at": longAgo})
	plant(workshop, map[string]any{"status": "done", "completed_at": longAgo, "deleted_at": longAgo})
	// Ein anderes Project und eine Task ohne Project.
	plant(moving, map[string]any{"status": "done", "completed_at": longAgo})
	plant("", nil)

	want := map[string]doneOfTotal{workshop: {3, 7}, moving: {1, 1}, empty: {0, 0}}
	if got := env.projectProgress(t, env.tokenA); !reflect.DeepEqual(got, want) {
		t.Fatalf("Fortschritt %+v, erwartet %+v", got, want)
	}
}

func TestProjectProgressWithoutProjectsIsAnEmptyList(t *testing.T) {
	env := newM2Env(t)
	env.newTask(t, "Wocheneinkauf erledigen")
	if got := env.projectProgress(t, env.tokenA); len(got) != 0 {
		t.Fatalf("ohne Projects: %+v", got)
	}
}

func TestProjectProgressOnlyForOwnProjects(t *testing.T) {
	env := newM2Env(t)
	own := env.newProjectID(t, "Umzug")
	env.newTaskIn(t, own, "Kartons packen")
	foreign := str(env.newProject(t, env.tokenB, env.userB, "Umzug von B", "personal"), "id")
	env.plant(t, env.userB, map[string]any{"project": foreign, "area": "personal", "inbox_at": longAgo})
	env.plant(t, env.userB, map[string]any{"project": foreign, "area": "personal", "inbox_at": longAgo, "status": "done", "completed_at": longAgo})
	// Nur in diesem Test möglich: eine Task von B in einem Project von A. Der Eigentümer wird für sich geprüft.
	env.plant(t, env.userB, map[string]any{"project": own, "area": "side_projects", "inbox_at": longAgo})

	if got, want := env.projectProgress(t, env.tokenA), (map[string]doneOfTotal{own: {0, 1}}); !reflect.DeepEqual(got, want) {
		t.Errorf("Nutzer A: %+v, erwartet %+v", got, want)
	}
	if got, want := env.projectProgress(t, env.tokenB), (map[string]doneOfTotal{foreign: {1, 2}}); !reflect.DeepEqual(got, want) {
		t.Errorf("Nutzer B: %+v, erwartet %+v", got, want)
	}
}

func TestProjectProgressFollowsEveryChange(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Umzug")
	other := env.newProjectID(t, "Homelab")
	env.assertProgress(t, "ohne Tasks", project, 0, 0)

	task := env.newTaskIn(t, project, "Kartons packen")
	env.newTaskIn(t, project, "Strom ummelden")
	env.assertProgress(t, "mit zwei offenen", project, 0, 2)
	env.patch(t, task, map[string]any{"status": "done"})
	env.assertProgress(t, "nach Complete", project, 1, 2)
	env.patch(t, task, map[string]any{"deleted_at": appSuppliedTime})
	env.assertProgress(t, "nach Delete", project, 0, 1)
	env.patch(t, task, map[string]any{"deleted_at": ""})
	env.assertProgress(t, "nach Restore", project, 1, 2)
	env.patch(t, task, map[string]any{"project": other})
	env.assertProgress(t, "nach dem Umzug, altes Project", project, 0, 1)
	env.assertProgress(t, "nach dem Umzug, neues Project", other, 1, 1)
	env.patch(t, task, map[string]any{"status": "open"})
	env.assertProgress(t, "nach Reopen", other, 0, 1)

	// Ein abgeschalteter Balken ist nur Anzeige: „1 open“ steht weiter da und braucht die Zahlen.
	env.patchProject(t, project, map[string]any{"hide_progress": true})
	env.assertProgress(t, "ohne Balken", project, 0, 1)
}

// Mehr Projects und Tasks, als eine Seite der gewöhnlichen Schnittstelle fasst.
func TestProjectProgressIsNotCutOff(t *testing.T) {
	env := newM2Env(t)
	const total = 1005
	full := env.newProjectID(t, "Archiv")
	for i := range total {
		fields := map[string]any{"project": full, "area": "side_projects", "inbox_at": longAgo}
		if i > 0 {
			fields["status"], fields["completed_at"] = "done", longAgo
		}
		env.plant(t, env.userA, fields)
	}
	if _, err := env.app.DB().NewQuery(`
		WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < {:count})
		INSERT INTO projects (id, owner, name, area, color, created, updated)
		SELECT printf('viele%010d', i), {:owner}, 'Project ' || i, 'work', 'blue', {:time}, {:time} FROM n
	`).Bind(dbx.Params{"count": total, "owner": env.userA.Id, "time": longAgo}).Execute(); err != nil {
		t.Fatal(err)
	}

	got := env.projectProgress(t, env.tokenA)
	if len(got) != total+1 {
		t.Errorf("%d Projects statt %d", len(got), total+1)
	}
	if want := (doneOfTotal{total - 1, total}); got[full] != want {
		t.Errorf("Archiv: %+v, erwartet %+v", got[full], want)
	}
}

func TestProjectProgressOnlyReads(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Umzug")
	task := env.newTaskIn(t, project, "Kartons packen")
	tasks, before := env.snapshot(t, task), env.getProject(t, project)

	env.projectProgress(t, env.tokenA)
	for _, method := range []string{http.MethodPost, http.MethodPatch, http.MethodDelete} {
		if status, body := env.call(t, method, projectProgressURL, env.tokenA, map[string]any{"id": project, "done": 1}); isSuccess(status) {
			t.Errorf("%s: %d %v, erwartet eine Ablehnung", method, status, body)
		}
	}
	env.assertUntouched(t, "nach dem Lesen", tasks, task)
	if got := env.getProject(t, project); !reflect.DeepEqual(got, before) {
		t.Fatalf("Project nach dem Lesen: %v, vorher %v", got, before)
	}
}

// Kein Gerät und kein Zwischenspeicher darf alte Zahlen zeigen.
func TestProjectProgressIsNeverStored(t *testing.T) {
	env := newM2Env(t)
	res := do(t, env.mux, http.MethodGet, projectProgressURL, env.tokenA, nil)
	if got := res.header.Get("Cache-Control"); res.status != http.StatusOK || got != "no-store" {
		t.Fatalf("%d, Cache-Control = %q, erwartet 200 und no-store", res.status, got)
	}
}
