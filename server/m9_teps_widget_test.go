package main

import (
	"net/http"
	"reflect"
	"slices"
	"testing"
)

// Vorgabe M9 (Issue #120): die TEPs für das Widget (Spec M9, Stories 11 bis 15).
//
// GET /api/taskroom/widget liefert zusätzlich teps, inbox bleibt Feld für Feld gleich (m7_widget_test.go). teps enthält
// jeden eigenen TEP, der nicht pausiert ist, auch die heute nicht fälligen, früher angelegte zuerst, bei gleichem
// Zeitpunkt nach ID. Je TEP genau diese Felder:
//
//	id, title, days    wie am TEP
//	last_done          der letzte geschaffte Tag YYYY-MM-DD, sonst leer
//
// Damit rechnet das Widget ohne Verbindung für heute und jeden Tag danach: Ein TEP ist an einem Tag offen, wenn dessen
// Wochentag in days steht und last_done nicht dieser Tag ist.

// widgetTeps liest die TEPs für das Widget von Nutzer A.
func (env m2Env) widgetTeps(t *testing.T) []map[string]any {
	t.Helper()

	body := env.mustCall(t, http.MethodGet, widgetURL, env.tokenA, nil)
	raw, ok := body["teps"].([]any)
	if !ok || len(body) != 2 {
		t.Fatalf("Antwort %v, erwartet genau die Listen inbox und teps", body)
	}
	out := entries(body, "teps")
	if len(out) != len(raw) {
		t.Fatalf("Eintrag ist kein Objekt: %v", raw)
	}
	return out
}

func TestWidgetWithoutTepsHasAnEmptyList(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	if got := env.widgetTeps(t); len(got) != 0 {
		t.Fatalf("ohne TEPs: %v", got)
	}
}

func TestWidgetListsEveryRunningTep(t *testing.T) {
	setClock(t, noon) // Mittwoch
	env := newM2Env(t)
	env.plantTep(t, env.userA, env.tokenA, "tepccccccccccc3", "zuletzt angelegt", everyDay...)
	env.plantTep(t, env.userA, env.tokenA, "tepbbbbbbbbbbb2", "gleichzeitig, größere ID", "wed", "mon")
	env.plantTep(t, env.userA, env.tokenA, "tepaaaaaaaaaaa1", "gleichzeitig, kleinere ID", "fri")
	env.plantTep(t, env.userA, env.tokenA, "tepddddddddddd4", "pausiert", everyDay...)
	env.plantTep(t, env.userA, env.tokenA, "tepeeeeeeeeeee5", "zuerst angelegt", "wed")
	env.plantTep(t, env.userB, env.tokenB, "tepffffffffff06", "fremd", everyDay...)
	env.setTepCreated(t, "tepccccccccccc3", "2027-03-03 10:00:00.000Z")
	env.setTepCreated(t, "tepbbbbbbbbbbb2", "2027-03-02 10:00:00.000Z")
	env.setTepCreated(t, "tepaaaaaaaaaaa1", "2027-03-02 10:00:00.000Z")
	env.setTepCreated(t, "tepeeeeeeeeeee5", "2027-03-01 10:00:00.000Z")
	env.checkTep(t, "tepddddddddddd4", "2027-03-03", true)
	env.patchTep(t, "tepddddddddddd4", map[string]any{"paused": true})
	env.checkTep(t, "tepccccccccccc3", "2027-03-03", true)

	list := func(days ...string) []any {
		out := []any{}
		for _, day := range days {
			out = append(out, day)
		}
		return out
	}
	want := []map[string]any{
		{"id": "tepeeeeeeeeeee5", "title": "zuerst angelegt", "days": list("wed"), "last_done": ""},
		{"id": "tepaaaaaaaaaaa1", "title": "gleichzeitig, kleinere ID", "days": list("fri"), "last_done": ""},
		{"id": "tepbbbbbbbbbbb2", "title": "gleichzeitig, größere ID", "days": list("mon", "wed"), "last_done": ""},
		{"id": "tepccccccccccc3", "title": "zuletzt angelegt", "days": list(everyDay...), "last_done": "2027-03-03"},
	}
	if got := env.widgetTeps(t); !reflect.DeepEqual(got, want) {
		t.Fatalf("TEPs im Widget:\n%v\nerwartet\n%v", got, want)
	}

	env.patchTep(t, "tepddddddddddd4", map[string]any{"paused": false})
	env.setTepCreated(t, "tepddddddddddd4", "2027-03-04 10:00:00.000Z")
	if got := field(env.widgetTeps(t), "title"); !slices.Equal(got, []string{
		"zuerst angelegt", "gleichzeitig, kleinere ID", "gleichzeitig, größere ID", "zuletzt angelegt", "pausiert",
	}) {
		t.Fatalf("nach Resume: %v", got)
	}
}

func TestWidgetKnowsTheLastDayDone(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	id := env.newTep(t, "Lesen", everyDay...)
	expect := func(when, want string) {
		t.Helper()
		if got := env.widgetTeps(t); len(got) != 1 || str(got[0], "last_done") != want {
			t.Fatalf("%s: %v, erwartet last_done %q", when, got, want)
		}
	}
	expect("neu", "")
	env.checkTep(t, id, "2027-03-03", true)
	expect("abgehakt", "2027-03-03")

	setClock(t, "2027-03-03T23:00:00Z") // Donnerstag, 0:00 Uhr in Berlin
	expect("nach Mitternacht", "2027-03-03")
	env.checkTep(t, id, "2027-03-04", true)
	expect("wieder abgehakt", "2027-03-04")
	env.checkTep(t, id, "2027-03-04", false)
	expect("Haken weggenommen", "2027-03-03")
}

// Eine App von M8 liest weiter nur inbox. Dort ändert kein TEP etwas, und das Lesen ändert keinen TEP.
func TestWidgetInboxIsTheSameWithTeps(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	env.newTaskIn(t, "", "Wocheneinkauf erledigen")
	inbox := env.widgetInbox(t, env.tokenA)

	id := env.newTep(t, "Lesen", everyDay...)
	env.checkTep(t, id, "2027-03-03", true)
	before := env.getTep(t, id)
	if got := env.widgetInbox(t, env.tokenA); !reflect.DeepEqual(got, inbox) {
		t.Errorf("inbox mit TEP: %v, vorher %v", got, inbox)
	}
	env.widgetTeps(t)
	if got := env.getTep(t, id); !reflect.DeepEqual(got, before) {
		t.Errorf("TEP nach dem Lesen: %v, vorher %v", got, before)
	}
}
