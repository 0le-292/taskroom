package main

import (
	"net/http"
	"net/url"
	"slices"
	"testing"
)

// Vorgabe M2 (Issue #7): Search (Spec M2, User Story 20; GLOSSARY.md, Search).
//
// GET /api/taskroom/search?q=<Text> liefert {"items": [Tasks]} des angemeldeten Nutzers, deren
// Title den Text enthält – ohne Rücksicht auf Groß- und Kleinschreibung, auch bei Umlauten.
// Offene Tasks (auch waiting und snoozed) und alle erledigten, nie solche im Trash, unabhängig
// von Area. Reihenfolge: offene zuerst (zuletzt in die Inbox gekommen oben), dann erledigte
// (zuletzt erledigt oben).

func search(t *testing.T, env m2Env, token, query string) (int, []string) {
	t.Helper()

	status, body := env.call(t, http.MethodGet, searchURL+"?q="+url.QueryEscape(query), token, nil)
	return status, ids(body)
}

func TestSearchFindsOpenAndAllDoneTasksButNotTrash(t *testing.T) {
	env := newM2Env(t)
	open := env.plant(t, env.userA, map[string]any{"title": "Angebot prüfen", "area": "work", "inbox_at": "2026-12-10 08:00:00.000Z"})
	newer := env.plant(t, env.userA, map[string]any{"title": "Neues ANGEBOT einholen", "inbox_at": "2026-12-12 08:00:00.000Z"})
	waiting := env.plant(t, env.userA, map[string]any{"title": "Angebot Startseite", "availability": "waiting", "area": "personal", "inbox_at": "2026-12-01 08:00:00.000Z"})
	oldDone := env.plant(t, env.userA, map[string]any{"title": "Angebot 2025", "status": "done", "completed_at": "2025-03-01 08:00:00.000Z"})
	recentDone := env.plant(t, env.userA, map[string]any{"title": "Angebot Müller", "status": "done", "completed_at": "2026-12-11 08:00:00.000Z"})
	env.plant(t, env.userA, map[string]any{"title": "Angebot im Trash", "deleted_at": "2026-12-11 08:00:00.000Z"})
	env.plant(t, env.userA, map[string]any{"title": "Erledigt im Trash: Angebot", "status": "done", "completed_at": "2026-12-11 08:00:00.000Z", "deleted_at": "2026-12-11 09:00:00.000Z"})
	env.plant(t, env.userA, map[string]any{"title": "Wocheneinkauf erledigen"})
	env.plant(t, env.userB, map[string]any{"title": "Angebot von B"})

	status, body := env.call(t, http.MethodGet, searchURL+"?q=angebot", env.tokenA, nil)
	got := ids(body)
	want := []string{newer.Id, open.Id, waiting.Id, recentDone.Id, oldDone.Id}
	if status != http.StatusOK || !slices.Equal(got, want) {
		t.Fatalf("Suche nach \"angebot\": %d %v, erwartet %v", status, got, want)
	}

	// Treffer bringen Status und Availability mit, damit die App sie anzeigt.
	items, _ := body["items"].([]any)
	third, _ := items[2].(map[string]any)
	fourth, _ := items[3].(map[string]any)
	if str(third, "availability") != "waiting" || str(third, "status") != "open" || str(fourth, "status") != "done" {
		t.Fatalf("Treffer ohne Status/Availability: %v, %v", third, fourth)
	}

	// Teilwort mitten im Title.
	if _, got := search(t, env, env.tokenA, "üller"); !slices.Equal(got, []string{recentDone.Id}) {
		t.Fatalf("Suche nach \"üller\": %v", got)
	}
}

func TestSearchIgnoresCaseAlsoForUmlauts(t *testing.T) {
	env := newM2Env(t)
	task := env.plant(t, env.userA, map[string]any{"title": "Überweisung an Ärztin"})

	for _, query := range []string{"überweisung", "ÜBERWEISUNG", "ärztin", "an Ä"} {
		if status, got := search(t, env, env.tokenA, query); status != http.StatusOK || !slices.Equal(got, []string{task.Id}) {
			t.Fatalf("Suche nach %q: %d %v, erwartet %v", query, status, got, []string{task.Id})
		}
	}
}

func TestSearchTreatsQueryAsPlainText(t *testing.T) {
	env := newM2Env(t)
	percent := env.plant(t, env.userA, map[string]any{"title": "Rabatt 20% prüfen"})
	env.plant(t, env.userA, map[string]any{"title": "Wocheneinkauf erledigen"})
	underscore := env.plant(t, env.userA, map[string]any{"title": "Ordner_alt löschen"})
	env.plant(t, env.userA, map[string]any{"title": "Tor-Antrieb ölen"})

	// Platzhalter der Datenbank gelten nicht als Platzhalter.
	if _, got := search(t, env, env.tokenA, "%"); !slices.Equal(got, []string{percent.Id}) {
		t.Fatalf("Suche nach \"%%\": %v, erwartet nur die Task mit %%", got)
	}
	if _, got := search(t, env, env.tokenA, "r_a"); !slices.Equal(got, []string{underscore.Id}) {
		t.Fatalf("Suche nach \"r_a\": %v, erwartet nur \"Ordner_alt löschen\"", got)
	}
	if _, got := search(t, env, env.tokenA, `" || title != "`); len(got) != 0 {
		t.Fatalf("Suche mit Anführungszeichen: %v, erwartet nichts", got)
	}

	// Leere Suche: keine Treffer, kein Fehler.
	if status, got := search(t, env, env.tokenA, "   "); status != http.StatusOK || len(got) != 0 {
		t.Fatalf("leere Suche: %d %v", status, got)
	}
}

func TestSearchOnlyForSignedInOwner(t *testing.T) {
	env := newM2Env(t)
	env.plant(t, env.userA, map[string]any{"title": "Angebot prüfen"})

	if status, got := search(t, env, "", "angebot"); status != http.StatusUnauthorized || len(got) != 0 {
		t.Fatalf("anonyme Suche: %d %v, erwartet 401 ohne Treffer", status, got)
	}
	if status, got := search(t, env, env.tokenB, "angebot"); status != http.StatusOK || len(got) != 0 {
		t.Fatalf("Suche von B: %d %v, erwartet keine Treffer", status, got)
	}
}
