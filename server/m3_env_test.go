package main

import (
	"net/http"
	"net/url"
	"testing"
	"time"
)

// Testhelfer für die Vorgabe M3 (Issue #27). Sie bauen auf newM2Env auf und sprechen die
// HTTP-Schnittstelle an wie die App.

const (
	checklistURL = "/api/collections/checklist_items/records"
	progressURL  = "/api/collections/progress_updates/records"
)

// listURLOfTask ist die Listenadresse einer Collection, eingeschränkt auf eine Task, in fester Sortierung.
func listURLOfTask(base, taskID, sort string) string {
	return base + "?perPage=500&sort=" + url.QueryEscape(sort) +
		"&filter=" + url.QueryEscape("task = '"+taskID+"'")
}

// newChecklistItem legt für Nutzer A einen Checklist item am Ende der Checklist an, wie die App: ohne
// position.
func (env m2Env) newChecklistItem(t *testing.T, taskID, title string) map[string]any {
	t.Helper()

	return env.mustCall(t, http.MethodPost, checklistURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "task": taskID, "title": title,
	})
}

// checklist liest die Checklist einer Task von Nutzer A in ihrer Reihenfolge.
func (env m2Env) checklist(t *testing.T, taskID string) []map[string]any {
	t.Helper()

	return items(env.mustCall(t, http.MethodGet, listURLOfTask(checklistURL, taskID, "position"), env.tokenA, nil))
}

// newProgress legt für Nutzer A ein Progress update an, wie die App: ohne written_at.
func (env m2Env) newProgress(t *testing.T, taskID, text string) map[string]any {
	t.Helper()

	return env.mustCall(t, http.MethodPost, progressURL, env.tokenA, map[string]any{
		"owner": env.userA.Id, "task": taskID, "text": text,
	})
}

// progress liest die Progress updates einer Task von Nutzer A, neueste oben.
func (env m2Env) progress(t *testing.T, taskID string) []map[string]any {
	t.Helper()

	return items(env.mustCall(t, http.MethodGet, listURLOfTask(progressURL, taskID, "-written_at,-id"), env.tokenA, nil))
}

// count zählt die Datensätze einer Collection direkt in der Datenbank.
func (env m2Env) count(t *testing.T, collection string) int {
	t.Helper()

	n, err := env.app.CountRecords(collection)
	if err != nil {
		t.Fatalf("CountRecords(%s): %v", collection, err)
	}
	return int(n)
}

// items liest die Einträge einer Listenantwort.
func items(body map[string]any) []map[string]any {
	raw, _ := body["items"].([]any)
	out := make([]map[string]any, 0, len(raw))
	for _, item := range raw {
		if m, ok := item.(map[string]any); ok {
			out = append(out, m)
		}
	}
	return out
}

// field liest ein Textfeld aus allen Einträgen, in ihrer Reihenfolge.
func field(list []map[string]any, key string) []string {
	out := make([]string, 0, len(list))
	for _, m := range list {
		out = append(out, str(m, key))
	}
	return out
}

// num liest ein Zahlenfeld; fehlt es, ist es 0.
func num(m map[string]any, key string) float64 {
	n, _ := m[key].(float64)
	return n
}

// flag liest ein Ja/Nein-Feld; fehlt es, ist es nein.
func flag(m map[string]any, key string) bool {
	b, _ := m[key].(bool)
	return b
}

// storedTimeLayout ist das Format gespeicherter Zeitstempel ("2026-12-14 23:00:00.000Z").
const storedTimeLayout = "2006-01-02 15:04:05.000Z"

// avoidBerlinMidnight wartet, wenn der Test kurz vor Mitternacht in Berlin startet, bis der neue
// Tag begonnen hat. So rechnen Test (berlinDay) und Server sicher mit demselben Kalendertag.
func avoidBerlinMidnight(t *testing.T) {
	t.Helper()

	now := time.Now().In(berlinTZ)
	y, m, d := now.Date()
	next := time.Date(y, m, d+1, 0, 0, 0, 0, berlinTZ)
	if left := next.Sub(now); left < 30*time.Second {
		time.Sleep(left + time.Second)
	}
}

// berlinMidnight ist 0:00 Uhr Berliner Zeit an einem Tag YYYY-MM-DD, im Format der gespeicherten
// Zeitstempel ("2026-12-14 23:00:00.000Z").
func berlinMidnight(t *testing.T, day string) (time.Time, string) {
	t.Helper()

	midnight, err := time.ParseInLocation(time.DateOnly, day, berlinTZ)
	if err != nil {
		t.Fatalf("Tag %q: %v", day, err)
	}
	return midnight, midnight.UTC().Format(storedTimeLayout)
}
