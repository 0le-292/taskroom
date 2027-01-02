package main

import (
	"cmp"
	"encoding/json"
	"maps"
	"net/http"
	"net/url"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/subscriptions"
)

// Testhelfer für die Vorgabe M10 (Issue #141): was für Matrix und Timeline gleich ist (Spec M10, Datenmodell). Aufgerufen
// wird es aus m10_matrix_test.go (#142) und m10_timeline_test.go (#143), damit die Matrix grün werden kann, solange
// es die Timeline noch nicht gibt.
//
//	POST /api/taskroom/<Werkzeuge>                     {"id", "project", "name"}   →   {"matrix": …} bzw. {"timeline": …}
//	POST /api/taskroom/<Werkzeuge>/{id}/delete         {}                          →   {"deleted_at": "…"}
//	POST /api/taskroom/<Werkzeuge>/{id}/undo-delete    {"deleted_at": "…"}         →   das Werkzeug und sein Inhalt
//
// Umbenannt wird direkt über die Collection. Ein gelöschtes Werkzeug ist samt Inhalt auf keinem Weg mehr zu sehen.

// testTool ist eine Art Werkzeug mit ihren Adressen.
type testTool struct {
	key        string // Name des Werkzeugs in den Antworten
	list       string // Name seines Inhalts in den Antworten
	callURL    string // eigene Aufrufe
	recordsURL string // Collection der Werkzeuge
	contentURL string // Collection des Inhalts
}

// fillTool legt eine Task in ein Werkzeug.
type fillTool func(t *testing.T, env m2Env, tool, task string)

var (
	testMatrices = testTool{
		key: "matrix", list: "cards", callURL: "/api/taskroom/matrices",
		recordsURL: "/api/collections/matrices/records", contentURL: "/api/collections/matrix_cards/records",
	}
	testTimelines = testTool{
		key: "timeline", list: "periods", callURL: "/api/taskroom/timelines",
		recordsURL: "/api/collections/timelines/records", contentURL: "/api/collections/periods/records",
	}
)

func newToolCall(project, name string) map[string]any {
	return map[string]any{"id": core.GenerateDefaultRandomId(), "project": project, "name": name}
}

// newTool legt für Nutzer A ein Werkzeug an und meldet seine ID.
func (env m2Env) newTool(t *testing.T, kind testTool, project, name string) string {
	t.Helper()

	answer := env.mustCall(t, http.MethodPost, kind.callURL, env.tokenA, newToolCall(project, name))
	created, _ := answer[kind.key].(map[string]any)
	if str(created, "id") == "" {
		t.Fatalf("neues Werkzeug: %v, erwartet %q", answer, kind.key)
	}
	return str(created, "id")
}

// toolState ist alles, was Nutzer A von den Werkzeugen einer Art und ihrem Inhalt sieht.
func (env m2Env) toolState(t *testing.T, kind testTool) map[string][]map[string]any {
	t.Helper()

	state := map[string][]map[string]any{}
	for _, base := range []string{kind.recordsURL, kind.contentURL} {
		state[base] = items(env.mustCall(t, http.MethodGet, base+"?perPage=500&sort=id", env.tokenA, nil))
	}
	return state
}

// withoutUpdated ist eine Kopie der Datensätze ohne updated, nach ID sortiert.
func withoutUpdated(list []map[string]any) []map[string]any {
	out := make([]map[string]any, 0, len(list))
	for _, record := range list {
		record = maps.Clone(record)
		delete(record, "updated")
		out = append(out, record)
	}
	slices.SortFunc(out, func(a, b map[string]any) int { return cmp.Compare(str(a, "id"), str(b, "id")) })
	return out
}

func (env m2Env) assertToolsUnchanged(t *testing.T, when string, kind testTool, before map[string][]map[string]any) {
	t.Helper()

	if got := env.toolState(t, kind); !reflect.DeepEqual(got, before) {
		t.Fatalf("%s: geändert:\n%v\nvorher\n%v", when, got, before)
	}
}

// anyRefusal steht für irgendeine Absage an die App, wenn sie auf den Grund nicht besonders antwortet.
const anyRefusal = 0

// assertToolRefuses erwartet eine Absage an die App (mit status genau diese, mit anyRefusal irgendeine unter 500) und dass sich an
// den Werkzeugen dieser Art und an den genannten Tasks nichts ändert.
func (env m2Env) assertToolRefuses(t *testing.T, why string, kind testTool, status int, method, url, token string, payload any, tasks ...string) {
	t.Helper()

	state, before := env.toolState(t, kind), env.snapshot(t, tasks...)
	got, body := env.call(t, method, url, token, payload)
	if got < 400 || got >= 500 || (status != anyRefusal && got != status) {
		t.Fatalf("%s: %d %v, erwartet eine Ablehnung (Status %d, 0 = egal welche)", why, got, body, status)
	}
	env.assertToolsUnchanged(t, why, kind, state)
	env.assertUntouched(t, why, before, tasks...)
}

// deleteTool löscht ein Werkzeug und meldet den Zeitpunkt, mit dem die App es zurückholt.
func (env m2Env) deleteTool(t *testing.T, kind testTool, id string) string {
	t.Helper()

	deletedAt := str(env.mustCall(t, http.MethodPost, kind.callURL+"/"+id+"/delete", env.tokenA, map[string]any{}), "deleted_at")
	if _, err := time.Parse(storedTimeLayout, deletedAt); err != nil {
		t.Fatalf("Löschen: deleted_at %q: %v", deletedAt, err)
	}
	return deletedAt
}

// undoDelete holt ein Werkzeug zurück und erwartet als Antwort, was danach gespeichert ist.
func (env m2Env) undoDelete(t *testing.T, kind testTool, id, deletedAt string) {
	t.Helper()

	answer := env.mustCall(t, http.MethodPost, kind.callURL+"/"+id+"/undo-delete", env.tokenA, map[string]any{"deleted_at": deletedAt})
	if stored := env.mustCall(t, http.MethodGet, kind.recordsURL+"/"+id, env.tokenA, nil); !reflect.DeepEqual(answer[kind.key], any(stored)) {
		t.Fatalf("Undo: Antwort\n%v\ngespeichert ist\n%v", answer[kind.key], stored)
	}
	if _, ok := answer[kind.list].([]any); !ok {
		t.Fatalf("Undo: %q ist keine Liste: %v", kind.list, answer)
	}
	if got, want := withoutUpdated(entries(answer, kind.list)), withoutUpdated(env.toolContent(t, kind, id)); !reflect.DeepEqual(got, want) {
		t.Fatalf("Undo: Inhalt in der Antwort\n%v\ngespeichert ist\n%v", got, want)
	}
}

// toolContent liest den Inhalt eines Werkzeugs: die Cards einer Matrix oder die Periods einer Timeline.
func (env m2Env) toolContent(t *testing.T, kind testTool, id string) []map[string]any {
	t.Helper()

	query := "?perPage=500&sort=id&filter=" + url.QueryEscape(kind.key+" = '"+id+"'")
	return items(env.mustCall(t, http.MethodGet, kind.contentURL+query, env.tokenA, nil))
}

// checkNewTool: Anlegen, Fehler in der Eingabe und zweimal senden.
func checkNewTool(t *testing.T, kind testTool) {
	setClock(t, noon)
	env := newM2Env(t)
	project, other := env.newProjectID(t, "Werkstatt einrichten"), env.newProjectID(t, "Homelab")
	task := env.newTaskIn(t, project, "Boden streichen")
	before := env.snapshot(t, task)

	call := newToolCall(project, "  Umbau ")
	answer := env.mustCall(t, http.MethodPost, kind.callURL, env.tokenA, call)
	created, _ := answer[kind.key].(map[string]any)
	for key, want := range map[string]any{"id": call["id"], "owner": env.userA.Id, "project": project, "name": "Umbau"} {
		if created[key] != want {
			t.Fatalf("%s: %s = %v, erwartet %v", kind.key, key, created[key], want)
		}
	}
	if str(created, "created") == "" {
		t.Fatalf("ohne created: %v", created)
	}
	// Keine Task kommt von selbst dazu, und an den Tasks ändert sich nichts.
	if content := env.toolState(t, kind)[kind.contentURL]; len(content) != 0 {
		t.Fatalf("neues Werkzeug ist nicht leer: %v", content)
	}
	env.assertUntouched(t, "nach dem Anlegen", before, task)

	// Kommt die Antwort nicht an, sendet die App dasselbe noch einmal (ADR 0002), vielleicht erst nach einer Änderung.
	state := env.toolState(t, kind)
	env.mustCall(t, http.MethodPost, kind.callURL, env.tokenA, call)
	env.assertToolsUnchanged(t, "nach zweimal Senden", kind, state)
	env.mustCall(t, http.MethodPatch, kind.recordsURL+"/"+str(call, "id"), env.tokenA, map[string]any{"name": "Umbau Keller"})
	state = env.toolState(t, kind)
	env.mustCall(t, http.MethodPost, kind.callURL, env.tokenA, call)
	env.assertToolsUnchanged(t, "nach später Wiederholung", kind, state)

	for why, change := range map[string]map[string]any{
		"ohne Namen":               {"name": ""},
		"Name nur aus Leerzeichen": {"name": "   "},
		"Name mit 61 Zeichen":      {"name": strings.Repeat("ü", 61)},
		"ohne Project":             {"project": ""},
		"unbekanntes Project":      {"project": "gibtesnicht0000"},
		"ohne id":                  {"id": ""},
		"id ist vergeben":          {"id": call["id"]},
	} {
		wrong := newToolCall(other, "Netzplan")
		maps.Copy(wrong, change)
		env.assertToolRefuses(t, why, kind, anyRefusal, http.MethodPost, kind.callURL, env.tokenA, wrong, task)
	}
	env.newTool(t, kind, other, strings.Repeat("ü", 60))

	env.assertToolRefuses(t, "am Aufruf vorbei anlegen", kind, anyRefusal, http.MethodPost, kind.recordsURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "project": project, "name": "Umbau",
	})
}

// checkRenameTool: Nur der Name lässt sich ändern.
func checkRenameTool(t *testing.T, kind testTool) {
	env := newM2Env(t)
	project, other := env.newProjectID(t, "Werkstatt einrichten"), env.newProjectID(t, "Homelab")
	id := env.newTool(t, kind, project, "Umbau")
	url := kind.recordsURL + "/" + id

	if renamed := env.mustCall(t, http.MethodPatch, url, env.tokenA, map[string]any{"name": " Umbau Keller "}); str(renamed, "name") != "Umbau Keller" {
		t.Fatalf("name = %q", str(renamed, "name"))
	}
	for why, change := range map[string]map[string]any{
		"leerer Name":         {"name": "  "},
		"Name mit 61 Zeichen": {"name": strings.Repeat("ü", 61)},
		"anderes Project":     {"project": other},
		"anderer Eigentümer":  {"owner": env.userB.Id},
	} {
		env.assertToolRefuses(t, why, kind, anyRefusal, http.MethodPatch, url, env.tokenA, change)
	}
}

// checkToolAccess: Anonyme und andere Nutzer sehen und ändern nichts. fill legt eine Task in das Werkzeug.
func checkToolAccess(t *testing.T, kind testTool, fill fillTool) {
	setClock(t, noon)
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	id, task := env.newTool(t, kind, project, "Umbau"), env.newTaskIn(t, project, "Boden streichen")
	fill(t, env, id, task)
	content := str(env.toolContent(t, kind, id)[0], "id")
	gone := env.newTool(t, kind, env.newProjectID(t, "Homelab"), "Netzplan")
	deletedAt := env.deleteTool(t, kind, gone)

	for base, list := range env.toolState(t, kind) {
		for _, entry := range list {
			if str(entry, "owner") != env.userA.Id {
				t.Fatalf("owner in %s: %v", base, entry)
			}
		}
	}
	for _, stranger := range []struct {
		name, token string
		status      int
	}{{"anonym", "", http.StatusUnauthorized}, {"Nutzer B", env.tokenB, http.StatusNotFound}} {
		for base, record := range map[string]string{kind.recordsURL: id, kind.contentURL: content} {
			if status, body := env.call(t, http.MethodGet, base, stranger.token, nil); status != http.StatusOK || len(ids(body)) != 0 {
				t.Fatalf("%s, Liste %s: %d %v, erwartet 200 ohne Einträge", stranger.name, base, status, body)
			}
			if status, _ := env.call(t, http.MethodGet, base+"/"+record, stranger.token, nil); status != http.StatusNotFound {
				t.Fatalf("%s, Lesen %s: %d, erwartet 404", stranger.name, base, status)
			}
			env.assertToolRefuses(t, stranger.name+" löscht in "+base, kind, anyRefusal, http.MethodDelete, base+"/"+record, stranger.token, nil, task)
			env.assertToolRefuses(t, stranger.name+" ändert in "+base, kind, anyRefusal, http.MethodPatch, base+"/"+record, stranger.token, map[string]any{"name": "Übernommen"}, task)
		}
		env.assertToolRefuses(t, stranger.name+" legt an", kind, anyRefusal, http.MethodPost, kind.callURL, stranger.token, newToolCall(project, "Fremd"), task)
		env.assertToolRefuses(t, stranger.name+" löscht", kind, stranger.status, http.MethodPost, kind.callURL+"/"+id+"/delete", stranger.token, map[string]any{}, task)
		env.assertToolRefuses(t, stranger.name+" holt zurück", kind, stranger.status, http.MethodPost, kind.callURL+"/"+gone+"/undo-delete", stranger.token, map[string]any{"deleted_at": deletedAt}, task)
	}

	foreign := str(env.newProject(t, env.tokenB, env.userB, "Umzug von B", "personal"), "id")
	env.assertToolRefuses(t, "an fremdem Project", kind, anyRefusal, http.MethodPost, kind.callURL, env.tokenA, newToolCall(foreign, "Umbau"))
	taken := newToolCall(foreign, "Umbau")
	taken["id"] = id
	env.assertToolRefuses(t, "B nimmt die vergebene id", kind, anyRefusal, http.MethodPost, kind.callURL, env.tokenB, taken)
}

// checkDeleteTool: Löschen und Undo (Spec M10, „Werkzeug löschen und Undo“). fill legt eine Task in das Werkzeug.
func checkDeleteTool(t *testing.T, kind testTool, fill fillTool) {
	setClock(t, noon)
	env := newM2Env(t)
	project, elsewhere := env.newProjectID(t, "Werkstatt einrichten"), env.newProjectID(t, "Homelab")
	id, untouched := env.newTool(t, kind, project, "Umbau"), env.newTool(t, kind, elsewhere, "Netzplan")
	neighbour := env.newTaskIn(t, elsewhere, "Netzwerkplan zeichnen")
	fill(t, env, untouched, neighbour)

	tasks := map[string]string{}
	var all []string
	for _, title := range []string{"offen", "wartet", "zurückgestellt", "erledigt", "im Trash", "wird erledigt", "zieht um", "verliert sein Project", "wird endgültig gelöscht"} {
		tasks[title] = env.newTaskIn(t, project, title)
		all = append(all, tasks[title])
	}
	env.patch(t, tasks["wartet"], map[string]any{"availability": "waiting"})
	env.patch(t, tasks["zurückgestellt"], map[string]any{"availability": "snoozed", "snooze_date": "2027-04-01"})
	for _, task := range all {
		fill(t, env, id, task)
	}
	env.patch(t, tasks["erledigt"], map[string]any{"status": "done"})
	env.patch(t, tasks["im Trash"], map[string]any{"deleted_at": appSuppliedTime})
	before, state := env.snapshot(t, all...), env.toolState(t, kind)

	deletedAt := env.deleteTool(t, kind, id)
	env.assertUntouched(t, "nach dem Löschen", before, all...)
	left := env.toolState(t, kind)
	if got := field(left[kind.recordsURL], "id"); !slices.Equal(got, []string{untouched}) {
		t.Fatalf("Werkzeuge nach dem Löschen: %v, erwartet nur %s", got, untouched)
	}
	if len(left[kind.contentURL]) != 1 || str(left[kind.contentURL][0], "task") != neighbour {
		t.Fatalf("Inhalt nach dem Löschen: %v", left[kind.contentURL])
	}

	// Ging die Antwort verloren, bekommt die App beim zweiten Mal dieselbe und kann Undo trotzdem anbieten.
	setClock(t, "2027-03-03T11:00:03Z")
	if again := env.deleteTool(t, kind, id); again != deletedAt {
		t.Fatalf("zweites Löschen meldet %q, das erste %q", again, deletedAt)
	}
	gone := slices.IndexFunc(state[kind.contentURL], func(entry map[string]any) bool { return str(entry, "task") == tasks["offen"] })
	for base, record := range map[string]string{kind.recordsURL: id, kind.contentURL: str(state[kind.contentURL][gone], "id")} {
		if status, _ := env.call(t, http.MethodGet, base+"/"+record, env.tokenA, nil); status != http.StatusNotFound {
			t.Fatalf("Gelöschtes lesen in %s: %d, erwartet 404", base, status)
		}
	}
	env.assertToolRefuses(t, "Gelöschtes umbenennen", kind, anyRefusal, http.MethodPatch, kind.recordsURL+"/"+id, env.tokenA, map[string]any{"name": "Umbau Keller"})
	env.assertToolRefuses(t, "Gelöschtes neu anlegen", kind, anyRefusal, http.MethodPost, kind.callURL, env.tokenA, map[string]any{"id": id, "project": project, "name": "Umbau"})

	// Inzwischen geht es an den Tasks weiter.
	env.patch(t, tasks["wird erledigt"], map[string]any{"status": "done"})
	env.patch(t, tasks["zieht um"], map[string]any{"project": elsewhere})
	env.patch(t, tasks["verliert sein Project"], map[string]any{"project": ""})
	if err := env.app.Delete(env.reload(t, tasks["wird endgültig gelöscht"])); err != nil {
		t.Fatal(err)
	}
	all = slices.DeleteFunc(all, func(id string) bool { return id == tasks["wird endgültig gelöscht"] })
	before = env.snapshot(t, all...)

	lost := []string{tasks["zieht um"], tasks["verliert sein Project"], tasks["wird endgültig gelöscht"]}
	want := map[string][]map[string]any{
		kind.recordsURL: withoutUpdated(state[kind.recordsURL]),
		kind.contentURL: withoutUpdated(slices.DeleteFunc(slices.Clone(state[kind.contentURL]), func(entry map[string]any) bool {
			return slices.Contains(lost, str(entry, "task"))
		})),
	}
	assertRestored := func(when string) {
		t.Helper()
		got := env.toolState(t, kind)
		for base := range want {
			if list := withoutUpdated(got[base]); !reflect.DeepEqual(list, want[base]) {
				t.Fatalf("%s, %s:\n%v\nerwartet\n%v", when, base, list, want[base])
			}
		}
		env.assertUntouched(t, when, before, all...)
	}
	setClock(t, "2027-03-03T11:00:08Z")
	env.undoDelete(t, kind, id, deletedAt)
	assertRestored("nach Undo")
	env.undoDelete(t, kind, id, deletedAt)
	assertRestored("nach dem zweiten Undo")

	// Ein verspätetes Undo setzt weder Änderungen zurück, noch holt es ein erneut gelöschtes Werkzeug zurück.
	env.mustCall(t, http.MethodPatch, kind.recordsURL+"/"+id, env.tokenA, map[string]any{"name": "Umbau Keller"})
	env.undoDelete(t, kind, id, deletedAt)
	if got := str(env.mustCall(t, http.MethodGet, kind.recordsURL+"/"+id, env.tokenA, nil), "name"); got != "Umbau Keller" {
		t.Fatalf("Name nach verspätetem Undo: %q", got)
	}
	setClock(t, "2027-03-03T11:01:00Z")
	latest := env.deleteTool(t, kind, id)
	if latest == deletedAt {
		t.Fatalf("erneutes Löschen meldet denselben Zeitpunkt %q", latest)
	}
	undoURL := kind.callURL + "/" + id + "/undo-delete"
	env.assertToolRefuses(t, "Undo des früheren Löschens", kind, http.StatusConflict, http.MethodPost, undoURL, env.tokenA, map[string]any{"deleted_at": deletedAt}, all...)
	for _, payload := range []map[string]any{{}, {"deleted_at": ""}, {"deleted_at": "gestern"}} {
		env.assertToolRefuses(t, "Undo ohne Zeitpunkt", kind, http.StatusBadRequest, http.MethodPost, undoURL, env.tokenA, payload, all...)
	}
	env.undoDelete(t, kind, id, latest)

	unknown := kind.callURL + "/gibtesnicht0000/"
	env.assertToolRefuses(t, "Unbekanntes löschen", kind, http.StatusNotFound, http.MethodPost, unknown+"delete", env.tokenA, map[string]any{})
	env.assertToolRefuses(t, "Undo für Unbekanntes", kind, http.StatusNotFound, http.MethodPost, unknown+"undo-delete", env.tokenA, map[string]any{"deleted_at": latest})
	env.assertToolRefuses(t, "direkt löschen", kind, anyRefusal, http.MethodDelete, kind.recordsURL+"/"+id, env.tokenA, nil)
}

// checkDeletedToolsAreCleanedUp: Einen Trash für Werkzeuge gibt es nicht. Der nächtliche Aufräumjob entfernt, was länger als
// einen Tag gelöscht ist. Bis dahin geht Undo, auch wenn der Job in den zehn Sekunden läuft.
func checkDeletedToolsAreCleanedUp(t *testing.T, kind testTool) {
	setClock(t, noon)
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	id, kept := env.newTool(t, kind, project, "Umbau"), env.newTool(t, kind, env.newProjectID(t, "Homelab"), "Netzplan")
	deletedAt := env.deleteTool(t, kind, id)

	if _, err := purgeTrash(env.app, clock().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	env.undoDelete(t, kind, id, deletedAt)
	deletedAt = env.deleteTool(t, kind, id)
	if _, err := purgeTrash(env.app, clock().Add(25*time.Hour)); err != nil {
		t.Fatal(err)
	}
	env.assertToolRefuses(t, "Undo nach dem Aufräumen", kind, http.StatusNotFound, http.MethodPost, kind.callURL+"/"+id+"/undo-delete", env.tokenA, map[string]any{"deleted_at": deletedAt})
	if got := field(env.toolState(t, kind)[kind.recordsURL], "id"); !slices.Equal(got, []string{kept}) {
		t.Fatalf("Werkzeuge nach dem Aufräumen: %v, erwartet %s", got, kept)
	}
}

// checkProjectWithTool: Ein leeres Project lässt sich samt Werkzeug löschen, auch mit einem gerade gelöschten.
func checkProjectWithTool(t *testing.T, kind testTool, fill fillTool) {
	setClock(t, noon)
	env := newM2Env(t)
	project, other := env.newProjectID(t, "Werkstatt einrichten"), env.newProjectID(t, "Homelab")
	gone := env.newTool(t, kind, project, "Alter Umbau")
	deletedAt := env.deleteTool(t, kind, gone)
	id, kept := env.newTool(t, kind, project, "Umbau"), env.newTool(t, kind, other, "Netzplan")
	task := env.newTaskIn(t, project, "Boden streichen")
	fill(t, env, id, task)

	env.assertToolRefuses(t, "Project mit Task", kind, anyRefusal, http.MethodDelete, projectsURL+"/"+project, env.tokenA, nil, task)
	env.patch(t, task, map[string]any{"project": ""})
	before := env.snapshot(t, task)
	env.mustCall(t, http.MethodDelete, projectsURL+"/"+project, env.tokenA, nil)

	state := env.toolState(t, kind)
	if got := field(state[kind.recordsURL], "id"); !slices.Equal(got, []string{kept}) || len(state[kind.contentURL]) != 0 {
		t.Fatalf("nach dem Löschen des Project: %v", state)
	}
	env.assertUntouched(t, "nach dem Löschen des Project", before, task)
	env.assertToolRefuses(t, "Undo ohne Project", kind, http.StatusNotFound, http.MethodPost, kind.callURL+"/"+gone+"/undo-delete", env.tokenA, map[string]any{"deleted_at": deletedAt})
}

// checkContentFollowsTheTask geht die Tabelle „Was mit Period und Platz passiert“ der Spec durch, für alles außer der
// Wiederholung. fill legt eine Task in das Werkzeug.
func checkContentFollowsTheTask(t *testing.T, kind testTool, fill fillTool) {
	setClock(t, noon)
	env := newM2Env(t)
	project, other := env.newProjectID(t, "Werkstatt einrichten"), env.newProjectID(t, "Homelab")
	id := env.newTool(t, kind, project, "Umbau")
	env.newTool(t, kind, other, "Netzplan")
	stays, task := env.newTaskIn(t, project, "bleibt"), env.newTaskIn(t, project, "Regale aussuchen")
	fill(t, env, id, stays)
	fill(t, env, id, task)
	state := env.toolState(t, kind)

	// Zu sehen ist sie je nach Zustand oder nicht, das leitet die App ab. Gemerkt bleibt der Platz immer.
	for _, step := range []struct {
		name  string
		patch map[string]any
	}{
		{"Complete", map[string]any{"status": "done"}},
		{"Reopen", map[string]any{"status": "open"}},
		{"Waiting", map[string]any{"availability": "waiting"}},
		{"Back to inbox", map[string]any{"availability": "available"}},
		{"Snooze", map[string]any{"availability": "snoozed", "snooze_date": "tomorrow"}},
		{"Back to inbox nach Snooze", map[string]any{"availability": "available"}},
		{"Due date", map[string]any{"due_date": "2027-03-04"}},
		{"Delete", map[string]any{"deleted_at": appSuppliedTime}},
		{"Restore", map[string]any{"deleted_at": ""}},
		{"Umbenennen", map[string]any{"title": "Regale vergleichen"}},
		{"dasselbe Project", map[string]any{"project": project}},
	} {
		env.patch(t, task, step.patch)
		env.assertToolsUnchanged(t, "nach "+step.name, kind, state)
	}

	only := func(when string, want ...string) {
		t.Helper()
		if got := field(env.toolState(t, kind)[kind.contentURL], "task"); !slices.Equal(got, want) {
			t.Fatalf("%s: Tasks %v, erwartet %v", when, got, want)
		}
	}
	// Ein gescheiterter Umzug ändert nichts.
	before := env.snapshot(t, task)
	env.assertToolRefuses(t, "unbekanntes Project", kind, anyRefusal, http.MethodPatch, tasksURL+"/"+task, env.tokenA, map[string]any{"project": "gibtesnicht0000"}, task)
	repair := env.breakWrites(t, "UPDATE", "tasks")
	status, _ := env.call(t, http.MethodPatch, tasksURL+"/"+task, env.tokenA, map[string]any{"project": other})
	repair()
	if isSuccess(status) {
		t.Fatal("Umzug trotz Fehler gelungen")
	}
	env.assertToolsUnchanged(t, "nach dem gescheiterten Umzug", kind, state)
	env.assertUntouched(t, "nach dem gescheiterten Umzug", before, task)

	// Umgezogen verlässt sie das Werkzeug und kommt auch nicht wieder, wenn sie zurückkehrt.
	for _, destination := range []string{other, ""} {
		env.patch(t, task, map[string]any{"project": destination})
		only("nach dem Umzug", stays)
		env.patch(t, task, map[string]any{"project": project})
		only("nach der Rückkehr", stays)
		fill(t, env, id, task)
	}

	env.patch(t, task, map[string]any{"deleted_at": appSuppliedTime})
	if n, err := purgeTrash(env.app, clock().Add(31*24*time.Hour)); err != nil || n != 1 {
		t.Fatalf("Purge: %d entfernt, Fehler %v; erwartet 1", n, err)
	}
	only("nach Purge", stays)
}

// checkMoveWhileOnM9: Läuft das Image von M9 auf der neuen Datenbank, zieht eine Task um, ohne dass dort jemand ihren Platz
// oder ihre Period entfernt. Danach darf beides nirgends mehr auftauchen.
func checkMoveWhileOnM9(t *testing.T, kind testTool, fill fillTool) {
	setClock(t, noon)
	env := newM2Env(t)
	project, other := env.newProjectID(t, "Werkstatt einrichten"), env.newProjectID(t, "Homelab")
	id, destination := env.newTool(t, kind, project, "Umbau"), env.newTool(t, kind, other, "Netzplan")
	stays, moved := env.newTaskIn(t, project, "bleibt"), env.newTaskIn(t, project, "zieht unter M9 um")
	returned := env.newTaskIn(t, project, "zieht unter M9 um und gleich zurück")
	fill(t, env, id, moved)
	old := str(env.toolContent(t, kind, id)[0], "id")
	fill(t, env, id, stays)
	fill(t, env, id, returned)
	env.force(t, moved, map[string]any{"project": other})
	env.force(t, returned, map[string]any{"project": other})

	content := func(when, tool string, want ...string) {
		t.Helper()
		if got := field(env.toolContent(t, kind, tool), "task"); !slices.Equal(got, want) {
			t.Fatalf("%s: Tasks %v, erwartet %v", when, got, want)
		}
	}
	content("im alten Project", id, stays)
	content("im neuen Project", destination)
	if got := field(env.toolState(t, kind)[kind.contentURL], "task"); !slices.Equal(got, []string{stays}) {
		t.Fatalf("alle Inhalte: %v, erwartet nur die von %s", got, stays)
	}
	if status, _ := env.call(t, http.MethodGet, kind.contentURL+"/"+old, env.tokenA, nil); status != http.StatusNotFound {
		t.Fatalf("den alten Inhalt lesen: %d, erwartet 404", status)
	}

	// Auch ohne dass im neuen Project etwas mit ihr geschah, kommt der alte Stand bei der Rückkehr nicht wieder.
	env.patch(t, returned, map[string]any{"project": project})
	content("nach der Rückkehr ohne Zwischenschritt", id, stays)

	// Im neuen Project steht ihr nichts im Weg, und der alte Stand kommt auch bei der Rückkehr nicht wieder.
	fill(t, env, destination, moved)
	content("im neuen Project hinzugefügt", destination, moved)
	content("danach im alten", id, stays)
	env.patch(t, moved, map[string]any{"project": project})
	content("nach der Rückkehr", id, stays)
	content("nach der Rückkehr, neues Project", destination)
}

// checkProtectsTheNextTask: Die nächste Task einer Wiederholung übernimmt nichts aus dem Werkzeug. Legt der Nutzer sie hinein,
// zählt das als Änderung, und Undo nach Complete löscht sie nicht mehr (Spec M9, ADR 0007).
func checkProtectsTheNextTask(t *testing.T, kind testTool, fill fillTool) {
	for _, c := range []struct {
		name, completedOn string
		showInInbox       int
		availability      string
	}{
		{"steht schon in der Inbox", "2027-02-05", 27, "available"},
		{"ist noch zurückgestellt", "2027-01-31", 0, "snoozed"},
	} {
		for _, way := range []string{"Undo der Card", "undo-complete"} {
			t.Run(c.name+", "+way, func(t *testing.T) {
				setBerlinNoon(t, "2027-01-31")
				env := newM2Env(t)
				project := env.newProjectID(t, "Haushalt")
				id, board := env.newTool(t, kind, project, "Umbau"), env.newBoard(t, project, "Laufendes")
				task, card := env.newCard(t, board, "Doing", "Miete überweisen")
				env.patch(t, task, map[string]any{"due_date": "2027-01-31", "repeat": "monthly", "show_in_inbox": c.showInInbox})
				fill(t, env, id, task)
				state := env.toolState(t, kind)
				setBerlinNoon(t, c.completedOn)

				// Ohne Zutun des Nutzers nimmt Undo die nächste weg, und der Platz der alten ist noch da.
				done, created := env.mustComplete(t, task)
				if str(created, "availability") != c.availability {
					t.Fatalf("die nächste Task: %v, erwartet %s", created, c.availability)
				}
				env.assertToolsUnchanged(t, "nach Complete", kind, state)
				if _, applied := env.undoComplete(t, done); !applied || env.count(t, "tasks") != 1 {
					t.Fatalf("Undo: applied %v, %d Tasks; erwartet genau die alte", applied, env.count(t, "tasks"))
				}
				env.assertToolsUnchanged(t, "nach Undo", kind, state)

				setClock(t, c.completedOn+"T11:01:00Z")
				moved := env.moveCard(t, board, task, "Done")
				next := env.nextID(t, task)
				fill(t, env, id, next)
				kept, state := env.snapshot(t, next), env.toolState(t, kind)
				if way == "undo-complete" {
					if _, applied := env.undoComplete(t, env.get(t, task)); !applied {
						t.Fatal("undo-complete ohne Wirkung")
					}
				} else if status, answer := env.undoMoveOf(t, card, env.tokenA, moved); status != http.StatusOK || answer["applied"] != true {
					t.Fatalf("Undo der Card: %d %v", status, answer)
				}
				env.assertUntouched(t, "nach Undo", kept, next)
				env.assertToolsUnchanged(t, "nach Undo", kind, state)
				if got := env.get(t, task); str(got, "status") != "open" || str(got, "repeat") != "" {
					t.Fatalf("die alte Task nach Undo: %v", got)
				}
			})
		}
	}
}

// change ist eine Nachricht an ein anderes Gerät: was mit welchem Datensatz geschah.
type change struct{ collection, action, id string }

// otherDevice meldet für Nutzer A ein zweites Gerät an, das wie die App auf diese Collections hört. Die zurückgegebene Funktion
// wartet, bis die genannte Änderung dort angekommen ist.
func (env m2Env) otherDevice(t *testing.T, collections ...string) func(when string, want change) {
	t.Helper()

	client := subscriptions.NewDefaultClient()
	for _, collection := range collections {
		client.Subscribe(collection + "/*")
	}
	client.Set(apis.RealtimeClientAuthKey, env.userA)
	env.app.SubscriptionsBroker().Register(client)
	t.Cleanup(func() { env.app.SubscriptionsBroker().Unregister(client.Id()) })

	received := make(chan change, 100)
	go func() {
		for message := range client.Channel() {
			var data struct {
				Action string
				Record struct{ ID string }
			}
			if json.Unmarshal(message.Data, &data) == nil {
				received <- change{strings.TrimSuffix(message.Name, "/*"), data.Action, data.Record.ID}
			}
		}
	}()
	return func(when string, want change) {
		t.Helper()
		var seen []change
		for timeout := time.After(5 * time.Second); ; {
			select {
			case got := <-received:
				if seen = append(seen, got); got == want {
					return
				}
			case <-timeout:
				t.Fatalf("%s: das andere Gerät erfährt nichts von %v, nur von %v", when, want, seen)
			}
		}
	}
}

// checkOtherDevice: Änderungen von einem anderen Gerät erscheinen wie am Board (Spec M10, Anzeige). Die App lädt neu, sobald sie eine
// Nachricht bekommt. Ein nur ausgeblendetes Werkzeug bliebe auf dem anderen Gerät stehen: PocketBase verschickt nichts über einen
// Datensatz, den die Leseregel nicht mehr zeigt.
func checkOtherDevice(t *testing.T, kind testTool, fill fillTool) {
	setClock(t, noon)
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt einrichten")
	task := env.newTaskIn(t, project, "Boden streichen")
	name := func(url string) string { return strings.Split(url, "/")[3] }
	tools, content := name(kind.recordsURL), name(kind.contentURL)
	arrives := env.otherDevice(t, tools, content)

	id := env.newTool(t, kind, project, "Umbau")
	arrives("Anlegen", change{tools, "create", id})
	env.mustCall(t, http.MethodPatch, kind.recordsURL+"/"+id, env.tokenA, map[string]any{"name": "Umbau Keller"})
	arrives("Umbenennen", change{tools, "update", id})
	deletedAt := env.deleteTool(t, kind, id)
	arrives("Löschen", change{tools, "delete", id})
	env.undoDelete(t, kind, id, deletedAt)
	arrives("Undo", change{tools, "create", id})

	fill(t, env, id, task)
	entry := str(env.toolContent(t, kind, id)[0], "id")
	arrives("Hinzufügen", change{content, "create", entry})
	env.patch(t, task, map[string]any{"project": ""})
	arrives("Umzug der Task", change{content, "delete", entry})
}

// checkMigrationKeepsM9Data wendet nach den ersten `from` Migrationen genau eine weitere an. Sie darf nur die genannten
// Collections anlegen, leer. Keine vorhandene bekommt ein Feld dazu, auch tasks nicht (ADR 0008), und jede Zeile bleibt gleich.
func checkMigrationKeepsM9Data(t *testing.T, from int, added ...string) {
	t.Helper()

	env := newMigrationEnv(t, from)
	rows := env.plantM8Data(t) + 2
	env.plant(t, "tasks", map[string]any{
		"title": "Miete überweisen", "status": "open", "availability": "snoozed", "snooze_date": "2027-02-25", "inbox_at": longAgo,
		"due_date": "2027-02-28", "repeat": "monthly", "repeat_day": 31, "show_in_inbox": 3, "repeat_origin": "umstiegmiete001",
	})
	env.plant(t, "teps", map[string]any{
		"title": "Dehnen", "days": []string{"mon"}, "done": []string{"2027-01-04"},
		"rhythms": []map[string]any{{"from": "2027-01-01", "days": []string{"mon"}, "paused": false}},
	})
	env.assertMigrationKeeps(t, from+1, rows, nil, append([]string{"teps"}, m8Collections...)...)
	for _, collection := range added {
		if n, err := env.app.CountRecords(collection); err != nil || n != 0 {
			t.Errorf("Collection %s nach Migration: %d Zeilen, Fehler %v; erwartet leer vorhanden", collection, n, err)
		}
	}
}
