package main

import (
	"net/http"
	"reflect"
	"strings"
	"testing"
)

// Vorgabe M8 (Issue #95): Farbe, Symbol und `Show progress bar` eines Project (Spec M8, Datenmodell).
//
//   - color:         dazu orange und lime; amber, rose und teal behalten ihren Namen
//   - symbol:        "", "lucide:<name>" oder "logo:<name>"
//   - hide_progress: Ja = `Show progress bar` ist aus

func TestProjectAcceptsAllEightColors(t *testing.T) {
	env := newM2Env(t)
	id := env.newProjectID(t, "Umzug")

	for _, color := range []string{"blue", "green", "violet", "amber", "rose", "teal", "orange", "lime"} {
		created := env.mustCall(t, http.MethodPost, projectsURL, env.tokenA, env.projectFields(map[string]any{"color": color}))
		if str(created, "color") != color {
			t.Errorf("Anlegen mit %s: %v", color, created)
		}
		if changed := env.patchProject(t, id, map[string]any{"color": color}); str(changed, "color") != color {
			t.Errorf("Ändern auf %s: %v", color, changed)
		}
	}

	// Die Namen aus der Oberfläche und freie Farben sind keine gespeicherten Werte.
	before := env.getProject(t, id)
	for _, color := range []string{"yellow", "pink", "sky", "Orange", "#C8711D"} {
		if status, body := env.call(t, http.MethodPatch, projectsURL+"/"+id, env.tokenA, map[string]any{"color": color}); status != http.StatusBadRequest {
			t.Errorf("Farbe %q: %d %v, erwartet 400", color, status, body)
		}
	}
	if got := env.getProject(t, id); !reflect.DeepEqual(got, before) {
		t.Fatalf("Project nach abgewiesenen Farben: %v, vorher %v", got, before)
	}
}

func TestProjectSymbol(t *testing.T) {
	env := newM2Env(t)
	longest := "lucide:" + strings.Repeat("a", 80-len("lucide:"))
	id := env.newProjectID(t, "Umzug")
	if symbol, ok := env.getProject(t, id)["symbol"]; !ok || symbol != "" {
		t.Fatalf("symbol eines neuen Project = %v (vorhanden: %v), erwartet leer", symbol, ok)
	}

	for _, symbol := range []string{
		"lucide:house", "lucide:a-arrow-down", "lucide:clock-10", "logo:github", "logo:1password", "logo:x", longest, "",
	} {
		created := env.mustCall(t, http.MethodPost, projectsURL, env.tokenA, env.projectFields(map[string]any{"symbol": symbol}))
		if str(created, "symbol") != symbol {
			t.Errorf("Anlegen mit %q: %v", symbol, created)
		}
		if changed := env.patchProject(t, id, map[string]any{"symbol": symbol}); str(changed, "symbol") != symbol {
			t.Errorf("Ändern auf %q: %v", symbol, changed)
		}
	}
}

// Der Name wird im Browser zu einer Zeichnung. Alles, was nicht genau die vereinbarte Form hat, kommt nicht hinein.
func TestProjectSymbolRejectsAnyOtherForm(t *testing.T) {
	env := newM2Env(t)
	id := env.newProjectID(t, "Umzug")
	env.patchProject(t, id, map[string]any{"symbol": "lucide:house"})
	before := env.getProject(t, id)
	projects := env.count(t, "projects")

	for _, symbol := range []string{
		"house", ":house", "lucide", "lucide:", "logo:", "emoji:house", "Lucide:house", "LOGO:github",
		"lucide:House", "lucide:tür", "lucide:a_b", "lucide:a b", "lucide:a.b", "lucide:../house", "lucide:logo:github",
		" lucide:house", "lucide:house ", "lucide:house\n", "x\nlucide:house", "lucide:house\nlogo:github",
		"lucide:house,logo:github", "🏠", "<svg onload=alert(1)>", "https://example.com/logo.svg",
		"lucide:" + strings.Repeat("a", 81-len("lucide:")),
	} {
		if status, body := env.call(t, http.MethodPatch, projectsURL+"/"+id, env.tokenA, map[string]any{"symbol": symbol}); status != http.StatusBadRequest {
			t.Errorf("Ändern auf %q: %d %v, erwartet 400", symbol, status, body)
		}
		if status, body := env.call(t, http.MethodPost, projectsURL, env.tokenA, env.projectFields(map[string]any{"symbol": symbol})); status != http.StatusBadRequest {
			t.Errorf("Anlegen mit %q: %d %v, erwartet 400", symbol, status, body)
		}
	}
	if got := env.getProject(t, id); !reflect.DeepEqual(got, before) {
		t.Fatalf("Project nach abgewiesenen Symbolen: %v, vorher %v", got, before)
	}
	if n := env.count(t, "projects"); n != projects {
		t.Fatalf("%d Projects, vorher %d", n, projects)
	}
}

func TestProjectHideProgress(t *testing.T) {
	env := newM2Env(t)
	id := env.newProjectID(t, "Haushalt")
	if hidden, ok := env.getProject(t, id)["hide_progress"]; !ok || hidden != false {
		t.Fatalf("hide_progress eines neuen Project = %v (vorhanden: %v), erwartet false", hidden, ok)
	}
	created := env.mustCall(t, http.MethodPost, projectsURL, env.tokenA, env.projectFields(map[string]any{"hide_progress": true}))
	if !flag(created, "hide_progress") {
		t.Fatalf("Anlegen ohne Balken: %v", created)
	}

	for _, hide := range []bool{true, false, true} {
		if changed := env.patchProject(t, id, map[string]any{"hide_progress": hide}); flag(changed, "hide_progress") != hide {
			t.Fatalf("hide_progress auf %v: %v", hide, changed)
		}
	}
}

// Das Fenster `Edit project` ändert alles auf einmal, andere Stellen nur ein Feld. Was nicht mitgeschickt wird, bleibt.
func TestProjectFieldsChangeIndependently(t *testing.T) {
	env := newM2Env(t)
	id := env.newProjectID(t, "Umzug")
	want := map[string]any{"name": "Umzug 2027", "color": "lime", "symbol": "logo:github", "hide_progress": true}
	env.patchProject(t, id, want)

	for _, change := range []map[string]any{
		{"name": "Umzug"}, {"color": "orange"}, {"symbol": "lucide:truck"}, {"hide_progress": false},
	} {
		for key, value := range change {
			want[key] = value
		}
		env.patchProject(t, id, change)
		got := env.getProject(t, id)
		for key, value := range want {
			if got[key] != value {
				t.Errorf("nach Änderung %v: %s = %v, erwartet %v", change, key, got[key], value)
			}
		}
	}
}
