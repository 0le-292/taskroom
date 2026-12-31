package main

import (
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/pocketbase/pocketbase/core"
)

// Testhelfer für die Vorgabe M9 (Issue #120). Sie bauen auf newM2Env auf und sprechen die HTTP-Schnittstelle an
// wie die App. TEPs und Repeat haben getrennte Testdateien: m9_teps_*_test.go und m9_repeat_*_test.go.

// setClock stellt die Uhr des Servers bis zum Ende des Tests auf einen festen Zeitpunkt (UTC, RFC 3339).
func setClock(t *testing.T, value string) {
	t.Helper()

	now := utc(t, value)
	t.Cleanup(func() { clock = time.Now })
	clock = func() time.Time { return now }
}

// setBerlinNoon stellt die Uhr auf 12 Uhr mittags in Berlin an einem Tag YYYY-MM-DD.
func setBerlinNoon(t *testing.T, day string) {
	t.Helper()

	midnight, _ := berlinMidnight(t, day)
	setClock(t, midnight.Add(12*time.Hour).UTC().Format(time.RFC3339))
}

// clockText ist die gestellte Uhrzeit im Format gespeicherter Zeitstempel.
func clockText() string { return clock().UTC().Format(storedTimeLayout) }

const (
	tepsURL    = "/api/collections/teps/records"
	tepCallURL = "/api/taskroom/teps"
)

var everyDay = []string{"mon", "tue", "wed", "thu", "fri", "sat", "sun"}

// tepRecord ist der Datensatz eines neuen TEP, wie die App ihn anlegt.
func (env m2Env) tepRecord(title string, days ...string) map[string]any {
	return map[string]any{"id": core.GenerateDefaultRandomId(), "owner": env.userA.Id, "title": title, "days": days}
}

// newTep legt für Nutzer A einen TEP an und meldet seine ID.
func (env m2Env) newTep(t *testing.T, title string, days ...string) string {
	t.Helper()

	return str(env.mustCall(t, http.MethodPost, tepsURL, env.tokenA, env.tepRecord(title, days...)), "id")
}

// getTep liest einen TEP von Nutzer A.
func (env m2Env) getTep(t *testing.T, id string) map[string]any {
	t.Helper()

	return env.mustCall(t, http.MethodGet, tepsURL+"/"+id, env.tokenA, nil)
}

// patchTep ändert einen TEP von Nutzer A, erwartet Erfolg und als Antwort den gespeicherten Stand.
func (env m2Env) patchTep(t *testing.T, id string, fields map[string]any) map[string]any {
	t.Helper()

	answer := env.mustCall(t, http.MethodPatch, tepsURL+"/"+id, env.tokenA, fields)
	if stored := env.getTep(t, id); !reflect.DeepEqual(answer, stored) {
		t.Fatalf("PATCH %v: Antwort\n%v\ngespeichert ist\n%v", fields, answer, stored)
	}
	return answer
}

func checkURL(id string) string { return tepCallURL + "/" + id + "/check" }

// checkTep hakt einen Tag ab (done) oder nimmt den Haken weg, erwartet Erfolg und als Antwort den gespeicherten Stand.
func (env m2Env) checkTep(t *testing.T, id, day string, done bool) map[string]any {
	t.Helper()

	answer := env.mustCall(t, http.MethodPost, checkURL(id), env.tokenA, map[string]any{"day": day, "done": done})
	stored := env.getTep(t, id)
	if !reflect.DeepEqual(answer["tep"], any(stored)) {
		t.Fatalf("Abhaken: Antwort\n%v\ngespeichert ist\n%v", answer["tep"], stored)
	}
	return stored
}

// allTeps ist alles, was von den TEPs beider Nutzer gespeichert ist.
func (env m2Env) allTeps(t *testing.T) []map[string]any {
	t.Helper()

	list := tepsURL + "?perPage=500&sort=id"
	return append(items(env.mustCall(t, http.MethodGet, list, env.tokenA, nil)),
		items(env.mustCall(t, http.MethodGet, list, env.tokenB, nil))...)
}

// assertTepsRefuse erwartet genau diesen Statuscode und dass sich an keinem TEP etwas ändert.
func (env m2Env) assertTepsRefuse(t *testing.T, why string, want int, method, url, token string, payload any) {
	t.Helper()

	before := env.allTeps(t)
	if status, body := env.call(t, method, url, token, payload); status != want {
		t.Errorf("%s: %d %v, erwartet %d", why, status, body, want)
	}
	if after := env.allTeps(t); !reflect.DeepEqual(after, before) {
		t.Fatalf("%s: TEPs geändert:\n%v\nvorher\n%v", why, after, before)
	}
}

// texts liest eine Liste von Texten aus einem Datensatz. Sie muss auch leer eine Liste sein, nicht null.
func texts(t *testing.T, record map[string]any, key string) []string {
	t.Helper()

	raw, ok := record[key].([]any)
	if !ok {
		t.Fatalf("%s ist keine Liste: %v", key, record)
	}
	out := []string{}
	for _, value := range raw {
		out = append(out, fmt.Sprint(value))
	}
	return out
}

// assertTep erwartet die geschafften Tage und ab wann welcher Rhythm galt, je Eintrag „2027-03-01 mon,thu“, bei einer
// Pause mit „ paused“ am Ende. Was jetzt gilt (days, paused), muss dem letzten Eintrag entsprechen.
func assertTep(t *testing.T, when string, tep map[string]any, done []string, rhythms ...string) {
	t.Helper()

	list, ok := tep["rhythms"].([]any)
	if !ok {
		t.Fatalf("%s: rhythms ist keine Liste: %v", when, tep)
	}
	got := []string{}
	describe := func(from string, m map[string]any) string {
		text := from + " " + strings.Join(texts(t, m, "days"), ",")
		if flag(m, "paused") {
			text += " paused"
		}
		return text
	}
	last := ""
	for _, entry := range list {
		rhythm, _ := entry.(map[string]any)
		if len(rhythm) != 3 {
			t.Fatalf("%s: Eintrag %v, erwartet genau from, days und paused", when, entry)
		}
		last = str(rhythm, "from")
		got = append(got, describe(last, rhythm))
	}
	if !slices.Equal(got, rhythms) {
		t.Fatalf("Rhythm %s: %q, erwartet %q", when, got, rhythms)
	}
	if now := describe(last, tep); now != got[len(got)-1] {
		t.Fatalf("%s: jetzt gilt %q, der letzte Eintrag sagt %q", when, now, got[len(got)-1])
	}
	if days := texts(t, tep, "done"); !slices.Equal(days, done) {
		t.Fatalf("geschafft %s: %v, erwartet %v", when, days, done)
	}
}
