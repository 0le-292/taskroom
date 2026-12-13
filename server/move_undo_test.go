package main

import (
	"net/http"
	"testing"
)

func TestUndoMoveKeepsLaterSnooze(t *testing.T) {
	env := newM2Env(t)
	before := env.newTask(t, "Review proposal")
	id := str(before, "id")
	url := "/api/taskroom/tasks/" + id + "/undo-move"
	first := env.patch(t, id, map[string]any{"availability": "snoozed", "snooze_date": berlinDay(2)})
	later := env.patch(t, id, map[string]any{"snooze_date": berlinDay(8)})
	payload := map[string]any{
		"availability": "snoozed",
		"snooze_date":   str(first, "snooze_date"),
		"inbox_at":      str(first, "inbox_at"),
		"today_mark":    "",
	}
	if status, _ := env.call(t, http.MethodPost, url, env.tokenB, payload); status != http.StatusNotFound {
		t.Fatalf("another owner must not be able to undo the move, got %d", status)
	}
	result := env.mustCall(t, http.MethodPost, url, env.tokenA, payload)
	current := env.get(t, id)
	if result["applied"] != false || str(current, "snooze_date") != str(later, "snooze_date") {
		t.Fatalf("a stale undo changed the later snooze: %v, %v", result, current)
	}

	payload["snooze_date"] = str(later, "snooze_date")
	env.patch(t, id, map[string]any{"title": "Renamed elsewhere"})
	result = env.mustCall(t, http.MethodPost, url, env.tokenA, payload)
	current = env.get(t, id)
	if result["applied"] != true || str(current, "availability") != "available" ||
		str(current, "snooze_date") != "" || str(current, "inbox_at") != str(before, "inbox_at") ||
		str(current, "title") != "Renamed elsewhere" {
		t.Fatalf("undo must restore the inbox position and preserve the new title: %v, %v", result, current)
	}
}
