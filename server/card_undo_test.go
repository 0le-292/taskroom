package main

import (
	"net/http"
	"testing"

	"github.com/pocketbase/dbx"
)

func TestCardUndoRequiresOriginalStateAndCard(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Werkstatt")
	board := env.newWorkshopBoard(t, project)
	other := env.newBoard(t, project, "Einkauf")
	task, card := env.newCard(t, board, "Review", "Regale")
	second := env.addCard(t, other, task, "To do")
	moved := env.moveCard(t, board, task, "Waiting")
	undo := moved["undo"].(map[string]any)
	request := map[string]any{"undo": undo}
	env.assertRejected(t, "Undo auf anderem Board", http.MethodPost, cardCallURL+"/"+second+"/undo-move", env.tokenA, request, task)
	undo["Prior"].(map[string]any)["Status"] = "done"
	env.assertRejected(t, "veränderter Ausgangszustand", http.MethodPost, cardCallURL+"/"+card+"/undo-move", env.tokenA, request, task)
}

func TestCardUndoAfterSnoozeDate(t *testing.T) {
	env := newM2Env(t)
	board := env.newWorkshopBoard(t, env.newProjectID(t, "Werkstatt"))
	task, card := env.newCard(t, board, "Review", "Regale")
	// The return date has arrived, but day rollover hasn't run yet.
	env.force(t, task, dbx.Params{"availability": "snoozed", "snooze_date": "2026-07-01"})
	moved := env.moveCard(t, board, task, "Waiting")
	status, answer := env.undoMoveOf(t, card, env.tokenA, moved)
	if status != http.StatusOK || answer["applied"] != true {
		t.Fatalf("undo: %d %v", status, answer)
	}
	got := env.get(t, task)
	if str(got, "availability") != "available" || str(got, "snooze_date") != "" || str(got, "inbox_at") != "2026-06-30 22:00:00.000Z" {
		t.Fatalf("expected a return at Berlin midnight, got %v", got)
	}
}
