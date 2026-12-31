package main

import (
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

// Vorgabe M9 (Issue #120), TEPs. Spec M9, Stories 1 bis 10, und ADR 0006. Collection teps, ein Datensatz je TEP:
//
//   - id:      vergibt die App (ADR 0002).
//   - title:   1 bis 500 Zeichen, getrimmt.
//   - days:    der Rhythm, der jetzt gilt: Liste aus mon, tue, … sun, mindestens einer, immer in dieser Reihenfolge und
//     ohne Doppelte gespeichert. Alle sieben sind Every day.
//   - paused:  Pause (true) oder Resume (false).
//   - rhythms: ab welchem Tag was galt, ältester Eintrag zuerst: {from: YYYY-MM-DD, days, paused}. Der erste beginnt am
//     Tag des Anlegens, der letzte ist das, was jetzt gilt. Je Tag höchstens ein Eintrag, und zwei benachbarte
//     unterscheiden sich immer. Setzt nur der Server.
//   - done:    die geschafften Tage YYYY-MM-DD, aufsteigend, jeder einmal. Setzt nur der Server.
//
// Die App legt an, ändert title, days und paused und löscht über die Collection wie bei Projects. Abgehakt wird mit
//
//	POST /api/taskroom/teps/{id}/check   {"day": "2027-03-01", "done": true|false}   →   {"tep": …}
//
// day ist der Tag, den die App zeigt. 409: Er ist nicht (mehr) heute, oder der TEP ist heute nicht fällig. Dann ist die
// Anzeige veraltet, und die App lädt neu. Der Haken von heute lässt sich immer wegnehmen. 400: day oder done ist
// unlesbar. 404: Den TEP gibt es für diesen Nutzer nicht.
//
// Der Tag ist immer der Kalendertag in Berlin nach der Uhr des Servers (clock.go).

const noon = "2027-03-03T11:00:00Z" // Mittwoch, 12 Uhr in Berlin

func TestTepStartsToday(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)

	tep := env.getTep(t, env.newTep(t, "  Dehnen ", "thu", "mon", "thu"))
	if str(tep, "title") != "Dehnen" {
		t.Errorf("Titel %q, erwartet getrimmt", str(tep, "title"))
	}
	assertTep(t, "nach dem Anlegen", tep, []string{}, "2027-03-03 mon,thu")

	// Mehr hat ein TEP nicht (Story 1).
	fields := []string{}
	for name := range tep {
		fields = append(fields, name)
	}
	slices.Sort(fields)
	want := []string{"collectionId", "collectionName", "created", "days", "done", "id", "owner", "paused", "rhythms", "title", "updated"}
	if !slices.Equal(fields, want) {
		t.Errorf("Felder %v, erwartet %v", fields, want)
	}

	assertTep(t, "Every day", env.getTep(t, env.newTep(t, "Lesen", "sun", "sat", "fri", "thu", "wed", "tue", "mon")),
		[]string{}, "2027-03-03 mon,tue,wed,thu,fri,sat,sun")
}

// Verlauf und geschaffte Tage kommen nie von der App: Mitgeschickte zählen nicht, wie bei den Zeitstempeln der Tasks.
func TestTepIgnoresAHistoryFromTheApp(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	invented := map[string]any{
		"done":    []string{"2027-03-01", "2027-03-02"},
		"rhythms": []any{map[string]any{"from": "2020-01-01", "days": []string{"mon"}, "paused": false}},
	}

	record := env.tepRecord("Lesen", everyDay...)
	record["paused"] = true // Ein neuer TEP beginnt nie in der Pause.
	for key, value := range invented {
		record[key] = value
	}
	id := str(env.mustCall(t, http.MethodPost, tepsURL, env.tokenA, record), "id")
	assertTep(t, "nach dem Anlegen", env.getTep(t, id), []string{}, "2027-03-03 mon,tue,wed,thu,fri,sat,sun")

	env.checkTep(t, id, "2027-03-03", true)
	tep := env.patchTep(t, id, map[string]any{"title": "Mehr lesen", "done": invented["done"], "rhythms": invented["rhythms"]})
	if str(tep, "title") != "Mehr lesen" {
		t.Errorf("Titel %q", str(tep, "title"))
	}
	assertTep(t, "nach dem Umbenennen", tep, []string{"2027-03-03"}, "2027-03-03 mon,tue,wed,thu,fri,sat,sun")
	for _, empty := range []map[string]any{{"done": nil}, {"done": []string{}}, {"rhythms": nil}, {"rhythms": []any{}}} {
		assertTep(t, "nach dem Leeren", env.patchTep(t, id, empty), []string{"2027-03-03"}, "2027-03-03 mon,tue,wed,thu,fri,sat,sun")
	}
}

func TestTepFieldsAreValidated(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	id := env.newTep(t, "Dehnen", "mon", "thu")

	for why, fields := range map[string]map[string]any{
		"leerer Titel":               {"title": ""},
		"Titel nur aus Leerzeichen":  {"title": "   "},
		"Titel mit 501 Zeichen":      {"title": strings.Repeat("ä", 501)},
		"kein Wochentag":             {"days": []string{}},
		"Wochentage null":            {"days": nil},
		"unbekannter Wochentag":      {"days": []string{"mon", "funday"}},
		"Wochentag in Großbuchstabe": {"days": []string{"Mon"}},
		"Wochentag als Zahl":         {"days": []int{1}},
	} {
		env.assertTepsRefuse(t, why+", ändern", http.StatusBadRequest, http.MethodPatch, tepsURL+"/"+id, env.tokenA, fields)
		record := env.tepRecord("Dehnen", "mon")
		for key, value := range fields {
			record[key] = value
		}
		env.assertTepsRefuse(t, why+", anlegen", http.StatusBadRequest, http.MethodPost, tepsURL, env.tokenA, record)
	}
	for _, missing := range []string{"title", "days"} {
		record := env.tepRecord("Dehnen", "mon")
		delete(record, missing)
		env.assertTepsRefuse(t, "ohne "+missing, http.StatusBadRequest, http.MethodPost, tepsURL, env.tokenA, record)
	}

	long := strings.Repeat("ä", 500)
	if got := env.patchTep(t, id, map[string]any{"title": " " + long + " "}); str(got, "title") != long {
		t.Errorf("Titel mit 500 Zeichen: %d Zeichen gespeichert", len([]rune(str(got, "title"))))
	}
}

// Kommt die Antwort beim Anlegen nicht an, sendet die App noch einmal dieselbe ID. Es bleibt bei einem TEP.
func TestTepIsNotCreatedTwice(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	record := env.tepRecord("Dehnen", "mon", "wed")
	env.mustCall(t, http.MethodPost, tepsURL, env.tokenA, record)
	env.checkTep(t, str(record, "id"), "2027-03-03", true)

	env.assertTepsRefuse(t, "zweites Anlegen", http.StatusBadRequest, http.MethodPost, tepsURL, env.tokenA, record)
	record["owner"] = env.userB.Id
	env.assertTepsRefuse(t, "fremdes Anlegen mit derselben ID", http.StatusBadRequest, http.MethodPost, tepsURL, env.tokenB, record)
	if n := env.count(t, "teps"); n != 1 {
		t.Fatalf("%d TEPs statt 1", n)
	}
}

func TestTepsBelongToTheirOwner(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	id := env.newTep(t, "Lesen", everyDay...)
	check := map[string]any{"day": "2027-03-03", "done": true}

	for name, token := range map[string]string{"anonym": "", "fremd": env.tokenB} {
		if list := env.mustCall(t, http.MethodGet, tepsURL, token, nil); len(items(list)) != 0 {
			t.Errorf("%s: Liste %v, erwartet leer", name, list)
		}
		env.assertTepsRefuse(t, name+", lesen", http.StatusNotFound, http.MethodGet, tepsURL+"/"+id, token, nil)
		env.assertTepsRefuse(t, name+", ändern", http.StatusNotFound, http.MethodPatch, tepsURL+"/"+id, token, map[string]any{"title": "Übernommen"})
		env.assertTepsRefuse(t, name+", löschen", http.StatusNotFound, http.MethodDelete, tepsURL+"/"+id, token, nil)
		env.assertTepsRefuse(t, name+", für A anlegen", http.StatusBadRequest, http.MethodPost, tepsURL, token, env.tepRecord("Untergeschoben", "mon"))
	}
	env.assertTepsRefuse(t, "anonym abhaken", http.StatusUnauthorized, http.MethodPost, checkURL(id), "", check)
	env.assertTepsRefuse(t, "fremd abhaken", http.StatusNotFound, http.MethodPost, checkURL(id), env.tokenB, check)
	env.assertTepsRefuse(t, "unbekannten abhaken", http.StatusNotFound, http.MethodPost, checkURL("gibtesnicht0001"), env.tokenA, check)
	if status, _ := env.call(t, http.MethodPatch, tepsURL+"/"+id, env.tokenA, map[string]any{"owner": env.userB.Id}); isSuccess(status) {
		t.Errorf("owner ließ sich ändern")
	}
	if str(env.getTep(t, id), "owner") != env.userA.Id {
		t.Errorf("owner geändert")
	}
}

// Ein TEP ist keine Task (ADR 0006): nicht in der Inbox, nicht in der Search, nicht unter den Tasks.
func TestTepIsNotATask(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	id := env.newTep(t, "Dehnen", everyDay...)
	env.checkTep(t, id, "2027-03-03", true)

	if n := env.count(t, "tasks"); n != 0 {
		t.Errorf("%d Tasks, erwartet keine", n)
	}
	if found := ids(env.mustCall(t, http.MethodGet, searchURL+"?q=dehnen", env.tokenA, nil)); len(found) != 0 {
		t.Errorf("Search findet den TEP: %v", found)
	}
	env.assertWidgetTitles(t, "Inbox im Widget")
}

func TestCheckAndUncheckToday(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	id := env.newTep(t, "Dehnen", "mon", "wed")
	other := env.newTep(t, "Lesen", everyDay...)
	const rhythm = "2027-03-03 mon,wed"

	assertTep(t, "ohne Haken weggenommen", env.checkTep(t, id, "2027-03-03", false), []string{}, rhythm)
	for range 2 { // Zweimal senden ergibt dasselbe wie einmal.
		assertTep(t, "abgehakt", env.checkTep(t, id, "2027-03-03", true), []string{"2027-03-03"}, rhythm)
	}
	for range 2 {
		assertTep(t, "Haken weggenommen", env.checkTep(t, id, "2027-03-03", false), []string{}, rhythm)
	}
	env.checkTep(t, id, "2027-03-03", true)

	// Fünf Tage später ist der alte Haken noch da, der neue kommt dahinter.
	setClock(t, "2027-03-08T11:00:00Z")
	assertTep(t, "am nächsten Montag", env.checkTep(t, id, "2027-03-08", true), []string{"2027-03-03", "2027-03-08"}, rhythm)
	assertTep(t, "Haken wieder weg", env.checkTep(t, id, "2027-03-08", false), []string{"2027-03-03"}, rhythm)
	assertTep(t, "der andere TEP", env.getTep(t, other), []string{}, "2027-03-03 mon,tue,wed,thu,fri,sat,sun")
}

// Abhaken geht nur für heute in Berlin, auf die Sekunde. Gestern lässt sich weder nachtragen noch zurücknehmen
// (Story 6), auch nicht aus einem Fenster, das über Nacht offen war.
func TestCheckOnlyForTodayInBerlin(t *testing.T) {
	for _, c := range []struct{ name, now, yesterday, today, tomorrow string }{
		{"kurz vor Mitternacht", "2027-03-03T22:59:59Z", "2027-03-02", "2027-03-03", "2027-03-04"},
		{"Mitternacht", "2027-03-03T23:00:00Z", "2027-03-03", "2027-03-04", "2027-03-05"},
		{"vor dem Jahreswechsel", "2026-12-31T22:59:59Z", "2026-12-30", "2026-12-31", "2027-01-01"},
		{"nach dem Jahreswechsel", "2026-12-31T23:00:00Z", "2026-12-31", "2027-01-01", "2027-01-02"},
		{"vor dem Tag der Sommerzeit", "2027-03-27T22:59:59Z", "2027-03-26", "2027-03-27", "2027-03-28"},
		{"Beginn des Tags der Sommerzeit", "2027-03-27T23:00:00Z", "2027-03-27", "2027-03-28", "2027-03-29"},
		{"Ende des Tags der Sommerzeit", "2027-03-28T21:59:59Z", "2027-03-27", "2027-03-28", "2027-03-29"},
		{"Tag nach der Sommerzeit", "2027-03-28T22:00:00Z", "2027-03-28", "2027-03-29", "2027-03-30"},
		{"vor dem Tag der Winterzeit", "2027-10-30T21:59:59Z", "2027-10-29", "2027-10-30", "2027-10-31"},
		{"Beginn des Tags der Winterzeit", "2027-10-30T22:00:00Z", "2027-10-30", "2027-10-31", "2027-11-01"},
		{"Ende des Tags der Winterzeit", "2027-10-31T22:59:59Z", "2027-10-30", "2027-10-31", "2027-11-01"},
		{"Tag nach der Winterzeit", "2027-10-31T23:00:00Z", "2027-10-31", "2027-11-01", "2027-11-02"},
		{"Schalttag", "2028-02-29T11:00:00Z", "2028-02-28", "2028-02-29", "2028-03-01"},
	} {
		t.Run(c.name, func(t *testing.T) {
			env := newM2Env(t)
			// Gestern angelegt und abgehakt.
			setBerlinNoon(t, c.yesterday)
			id := env.newTep(t, "Lesen", everyDay...)
			env.checkTep(t, id, c.yesterday, true)

			setClock(t, c.now)
			for _, day := range []string{c.yesterday, c.tomorrow} {
				for _, done := range []bool{true, false} {
					env.assertTepsRefuse(t, day, http.StatusConflict, http.MethodPost, checkURL(id), env.tokenA, map[string]any{"day": day, "done": done})
				}
			}
			const all = " mon,tue,wed,thu,fri,sat,sun"
			assertTep(t, "heute", env.checkTep(t, id, c.today, true), []string{c.yesterday, c.today}, c.yesterday+all)
			// Auch neu angelegt wird am Berliner Tag.
			assertTep(t, "neu angelegt", env.getTep(t, env.newTep(t, "Neu", everyDay...)), []string{}, c.today+all)
		})
	}
}

// Der Wochentag gehört zum Tag in Berlin, nicht zu dem in UTC.
func TestCheckOnlyOnADayThatIsDue(t *testing.T) {
	setClock(t, "2027-03-03T22:59:59Z") // Mittwoch, eine Sekunde vor Donnerstag
	env := newM2Env(t)
	wednesday, thursday := env.newTep(t, "Mittwochs", "wed"), env.newTep(t, "Donnerstags", "thu")
	check := func(day string) map[string]any { return map[string]any{"day": day, "done": true} }

	env.assertTepsRefuse(t, "Donnerstags am Mittwoch", http.StatusConflict, http.MethodPost, checkURL(thursday), env.tokenA, check("2027-03-03"))
	setClock(t, "2027-03-03T23:00:00Z")
	env.assertTepsRefuse(t, "Mittwochs am Donnerstag", http.StatusConflict, http.MethodPost, checkURL(wednesday), env.tokenA, check("2027-03-04"))
	assertTep(t, "Donnerstags am Donnerstag", env.checkTep(t, thursday, "2027-03-04", true), []string{"2027-03-04"}, "2027-03-03 thu")

	env.patchTep(t, wednesday, map[string]any{"days": everyDay, "paused": true})
	env.assertTepsRefuse(t, "in der Pause", http.StatusConflict, http.MethodPost, checkURL(wednesday), env.tokenA, check("2027-03-04"))
	// Nichts wegzunehmen ist kein Fehler: Die Anfrage kann eine Wiederholung sein.
	assertTep(t, "in der Pause weggenommen", env.checkTep(t, wednesday, "2027-03-04", false), []string{},
		"2027-03-03 wed", "2027-03-04 mon,tue,wed,thu,fri,sat,sun paused")
}

func TestCheckRejectsUnreadableRequests(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	id := env.newTep(t, "Lesen", everyDay...)

	for why, payload := range map[string]map[string]any{
		"leer":              {},
		"ohne day":          {"done": true},
		"ohne done":         {"day": "2027-03-03"},
		"done als Text":     {"day": "2027-03-03", "done": "ja"},
		"leerer Tag":        {"day": "", "done": true},
		"deutsches Format":  {"day": "03.03.2027", "done": true},
		"kein Kalendertag":  {"day": "2027-02-30", "done": true},
		"Wort statt Datum":  {"day": "today", "done": true},
		"mit Uhrzeit":       {"day": "2027-03-03 11:00:00", "done": true},
		"mit Leerzeichen":   {"day": " 2027-03-03", "done": true},
		"wegnehmen, unklar": {"day": "gestern", "done": false},
	} {
		env.assertTepsRefuse(t, why, http.StatusBadRequest, http.MethodPost, checkURL(id), env.tokenA, payload)
	}
}

// Eine Änderung des Rhythm gilt ab heute und lässt alles davor stehen (Story 7).
func TestRhythmChangesFromTodayOn(t *testing.T) {
	setClock(t, "2027-03-01T11:00:00Z") // Montag
	env := newM2Env(t)
	id := env.newTep(t, "Dehnen", "mon", "thu")
	env.checkTep(t, id, "2027-03-01", true)
	done := []string{"2027-03-01"}

	setClock(t, "2027-03-10T11:00:00Z") // Mittwoch der Woche danach
	same := env.getTep(t, id)
	for range 2 {
		assertTep(t, "derselbe Rhythm noch einmal", env.patchTep(t, id, map[string]any{"days": []string{"thu", "mon"}}), done, "2027-03-01 mon,thu")
	}
	env.patchTep(t, id, map[string]any{"title": "Dehnen und strecken"})
	assertTep(t, "nur umbenannt", env.getTep(t, id), done, "2027-03-01 mon,thu")
	if !reflect.DeepEqual(same["rhythms"], env.getTep(t, id)["rhythms"]) {
		t.Fatalf("Umbenennen hat den Verlauf geändert")
	}

	// Mehrere Änderungen am selben Tag: Es zählt die letzte.
	assertTep(t, "erste Änderung", env.patchTep(t, id, map[string]any{"days": []string{"wed"}}), done, "2027-03-01 mon,thu", "2027-03-10 wed")
	env.checkTep(t, id, "2027-03-10", true)
	done = append(done, "2027-03-10")
	assertTep(t, "zweite Änderung", env.patchTep(t, id, map[string]any{"days": []string{"fri", "tue"}}), done, "2027-03-01 mon,thu", "2027-03-10 tue,fri")
	// Wieder wie vorher: Dann hat es nie eine Änderung gegeben. Was geschafft ist, bleibt.
	assertTep(t, "zurückgenommen", env.patchTep(t, id, map[string]any{"days": []string{"mon", "thu"}}), done, "2027-03-01 mon,thu")
	env.patchTep(t, id, map[string]any{"days": []string{"sun"}})

	setClock(t, "2027-04-01T11:00:00Z")
	assertTep(t, "Wochen später", env.patchTep(t, id, map[string]any{"days": everyDay}), done,
		"2027-03-01 mon,thu", "2027-03-10 sun", "2027-04-01 mon,tue,wed,thu,fri,sat,sun")
}

// Am Tag des Anlegens ersetzt eine Änderung den ersten Eintrag: Davor gibt es nichts.
func TestRhythmChangesOnTheFirstDay(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	id := env.newTep(t, "Dehnen", "mon", "thu")
	assertTep(t, "Rhythm geändert", env.patchTep(t, id, map[string]any{"days": []string{"fri"}}), []string{}, "2027-03-03 fri")
	assertTep(t, "pausiert", env.patchTep(t, id, map[string]any{"paused": true}), []string{}, "2027-03-03 fri paused")
	assertTep(t, "weiter", env.patchTep(t, id, map[string]any{"paused": false}), []string{}, "2027-03-03 fri")
}

// Pause gilt ab heute, bis Resume (Story 8).
func TestPauseAndResume(t *testing.T) {
	setClock(t, "2027-03-01T11:00:00Z") // Montag
	env := newM2Env(t)
	id := env.newTep(t, "Lesen", everyDay...)
	const all = " mon,tue,wed,thu,fri,sat,sun"
	pause, resume := map[string]any{"paused": true}, map[string]any{"paused": false}

	setClock(t, "2027-03-05T11:00:00Z")
	assertTep(t, "Resume ohne Pause", env.patchTep(t, id, resume), []string{}, "2027-03-01"+all)
	env.checkTep(t, id, "2027-03-05", true)
	done := []string{"2027-03-05"}
	for range 2 {
		// Der geschaffte Tag bleibt geschafft, auch wenn am selben Tag die Pause beginnt.
		assertTep(t, "pausiert", env.patchTep(t, id, pause), done, "2027-03-01"+all, "2027-03-05"+all+" paused")
	}
	assertTep(t, "am selben Tag weiter", env.patchTep(t, id, resume), done, "2027-03-01"+all)
	env.patchTep(t, id, pause)

	// Bis Mitternacht lässt sich der Haken wegnehmen, aber in der Pause nicht neu setzen.
	assertTep(t, "Haken in der Pause weggenommen", env.checkTep(t, id, "2027-03-05", false), []string{}, "2027-03-01"+all, "2027-03-05"+all+" paused")
	env.assertTepsRefuse(t, "abhaken in der Pause", http.StatusConflict, http.MethodPost, checkURL(id), env.tokenA, map[string]any{"day": "2027-03-05", "done": true})

	// In der Pause lässt sich der Rhythm ändern. Sie dauert an.
	setClock(t, "2027-03-20T11:00:00Z")
	assertTep(t, "Rhythm in der Pause", env.patchTep(t, id, map[string]any{"days": []string{"mon"}}), []string{},
		"2027-03-01"+all, "2027-03-05"+all+" paused", "2027-03-20 mon paused")

	setClock(t, "2027-04-05T11:00:00Z") // Montag
	assertTep(t, "weiter", env.patchTep(t, id, resume), []string{},
		"2027-03-01"+all, "2027-03-05"+all+" paused", "2027-03-20 mon paused", "2027-04-05 mon")
	assertTep(t, "nach der Pause abgehakt", env.checkTep(t, id, "2027-04-05", true), []string{"2027-04-05"},
		"2027-03-01"+all, "2027-03-05"+all+" paused", "2027-03-20 mon paused", "2027-04-05 mon")
}

// Kein nächtlicher Lauf legt etwas an (ADR 0006): Auch nach Wochen ohne Server steht nur da, was wirklich geschah.
func TestTimePassingWritesNothingToATep(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	id := env.newTep(t, "Lesen", everyDay...)
	before := env.getTep(t, id)

	setClock(t, "2027-05-20T11:00:00Z")
	if err := dayRollover(env.app, clock()); err != nil {
		t.Fatal(err)
	}
	if _, err := purgeTrash(env.app, clock()); err != nil {
		t.Fatal(err)
	}
	if got := env.getTep(t, id); !reflect.DeepEqual(got, before) {
		t.Fatalf("TEP nach elf Wochen:\n%v\nvorher\n%v", got, before)
	}
}

// Delete ist endgültig, samt Verlauf: kein Trash, kein Undo (Story 9).
func TestDeleteRemovesATepForGood(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	id := env.newTep(t, "Dehnen", everyDay...)
	env.checkTep(t, id, "2027-03-03", true)
	kept := env.newTep(t, "Lesen", everyDay...)
	before := env.getTep(t, kept)

	if status, body := env.call(t, http.MethodDelete, tepsURL+"/"+id, env.tokenA, nil); !isSuccess(status) {
		t.Fatalf("Löschen: %d %v", status, body)
	}
	env.assertTepsRefuse(t, "noch einmal löschen", http.StatusNotFound, http.MethodDelete, tepsURL+"/"+id, env.tokenA, nil)
	env.assertTepsRefuse(t, "gelöschten abhaken", http.StatusNotFound, http.MethodPost, checkURL(id), env.tokenA, map[string]any{"day": "2027-03-03", "done": true})
	if got := env.allTeps(t); !reflect.DeepEqual(got, []map[string]any{before}) {
		t.Fatalf("TEPs nach dem Löschen: %v, erwartet nur %v", got, before)
	}

	// Mit derselben ID neu angelegt, beginnt er von vorn.
	setClock(t, "2027-03-04T11:00:00Z")
	record := env.tepRecord("Dehnen", "thu")
	record["id"] = id
	env.mustCall(t, http.MethodPost, tepsURL, env.tokenA, record)
	assertTep(t, "neu angelegt", env.getTep(t, id), []string{}, "2027-03-04 thu")
}

// Zwei Geräte gleichzeitig: ein Eintrag je Tag, und keine Änderung überschreibt eine andere.
func TestSimultaneousChangesToATep(t *testing.T) {
	setClock(t, "2027-03-01T11:00:00Z")
	env := newM2Env(t)
	for range 5 {
		setClock(t, "2027-03-01T11:00:00Z")
		id := env.newTep(t, "Lesen", "mon", "thu")
		setClock(t, "2027-03-04T11:00:00Z")
		check := request{http.MethodPost, checkURL(id), map[string]any{"day": "2027-03-04", "done": true}}
		patch := func(fields map[string]any) request { return request{http.MethodPatch, tepsURL + "/" + id, fields} }

		statuses := env.simultaneously(t, check, patch(map[string]any{"title": "Mehr lesen"}), check, patch(map[string]any{"days": everyDay}), check)
		for _, status := range statuses {
			if !isSuccess(status) {
				t.Fatalf("Antworten %v", statuses)
			}
		}
		tep := env.getTep(t, id)
		assertTep(t, "nach gleichzeitigen Änderungen", tep, []string{"2027-03-04"}, "2027-03-01 mon,thu", "2027-03-04 mon,tue,wed,thu,fri,sat,sun")
		if str(tep, "title") != "Mehr lesen" {
			t.Fatalf("Titel %q ging verloren", str(tep, "title"))
		}
	}
}

func TestFailedCheckChangesNothing(t *testing.T) {
	setClock(t, noon)
	env := newM2Env(t)
	id := env.newTep(t, "Lesen", everyDay...)
	before := env.getTep(t, id)

	repair := env.breakWrites(t, "UPDATE", "teps")
	if status, body := env.call(t, http.MethodPost, checkURL(id), env.tokenA, map[string]any{"day": "2027-03-03", "done": true}); isSuccess(status) {
		t.Errorf("Abhaken meldet Erfolg, obwohl nichts gespeichert ist: %v", body)
	}
	repair()
	if got := env.getTep(t, id); !reflect.DeepEqual(got, before) {
		t.Fatalf("TEP geändert: %v, vorher %v", got, before)
	}
	env.checkTep(t, id, "2027-03-03", true)
}

// Der Wechsel auf M9 legt für TEPs nur die leere Collection teps an, in einer eigenen Datei unter migrations/. An allem
// Vorhandenen ändert sich nichts, auch nicht updated: Sonst wäre der Rückweg auf das Image von M8 verbaut
// (scripts/ci/image-umstieg.sh prüft ihn mit den echten Images).
func TestMigrationToTepsPreservesM8Data(t *testing.T) {
	env := newMigrationEnv(t, 6)
	rows := env.plantM8Data(t)
	env.assertMigrationKeeps(t, 7, rows, nil, m8Collections...)
	if n, err := env.app.CountRecords("teps"); err != nil || n != 0 {
		t.Errorf("Collection teps nach Migration: %d Zeilen, Fehler %v; erwartet leer vorhanden", n, err)
	}
}

var m8Collections = []string{
	"tasks", "projects", "checklist_items", "progress_updates", "blockers", "boards", "columns", "cards",
}

// plantM8Data legt Daten in jeder Collection von M8 an und meldet die Anzahl der Zeilen.
func (env migrationEnv) plantM8Data(t *testing.T) int {
	t.Helper()

	project := env.plant(t, "projects", map[string]any{
		"name": "Werkstatt einrichten", "area": "side_projects", "color": "orange", "symbol": "lucide:hammer", "hide_progress": true,
	})
	var tasks []string
	for _, fields := range []map[string]any{
		{"title": "offen", "note": "  Maße im Keller\n", "due_date": "2026-12-31", "today_mark": "2026-12-31"},
		{"title": "wartet", "availability": "waiting"},
		{"title": "zurückgestellt", "availability": "snoozed", "snooze_date": "2027-01-04", "due_date": "2027-01-31"},
		{"title": "erledigt", "status": "done", "completed_at": "2026-11-30 09:15:00.000Z", "due_date": "2026-11-30"},
		{"title": "im Trash", "deleted_at": "2026-12-01 18:40:00.000Z"},
		{"title": "ohne Project", "project": "", "area": ""},
	} {
		task := map[string]any{
			"status": "open", "availability": "available", "area": "side_projects", "project": project, "inbox_at": longAgo,
		}
		for key, value := range fields {
			task[key] = value
		}
		tasks = append(tasks, env.plant(t, "tasks", task))
	}
	env.plant(t, "checklist_items", map[string]any{"task": tasks[0], "title": "Zollstock", "done": true, "position": 1.5})
	env.plant(t, "progress_updates", map[string]any{"task": tasks[0], "text": "angefangen", "written_at": longAgo})
	env.plant(t, "blockers", map[string]any{"task": tasks[0], "blocker": tasks[1]})
	board := env.plant(t, "boards", map[string]any{"project": project, "name": "Umbau"})
	column := env.plant(t, "columns", map[string]any{"board": board, "name": "To do", "position": 1})
	env.plant(t, "columns", map[string]any{"board": board, "name": "Done", "sets": "done", "position": 2})
	env.plant(t, "cards", map[string]any{"board": board, "task": tasks[0], "column": column, "position": 1})
	return 1 + len(tasks) + 7
}

// setTepCreated setzt den Zeitpunkt des Anlegens an allen Regeln vorbei.
func (env m2Env) setTepCreated(t *testing.T, id, created string) {
	t.Helper()

	if _, err := env.app.DB().Update("teps", dbx.Params{"created": created}, dbx.HashExp{"id": id}).Execute(); err != nil {
		t.Fatal(err)
	}
}

// plantTep legt für einen Nutzer einen TEP über die Schnittstelle an, mit fester ID.
func (env m2Env) plantTep(t *testing.T, owner *core.Record, token, id, title string, days ...string) {
	t.Helper()

	env.mustCall(t, http.MethodPost, tepsURL, token, map[string]any{"id": id, "owner": owner.Id, "title": title, "days": days})
}
