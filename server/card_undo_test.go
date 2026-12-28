package main

import (
	"net/http"
	"testing"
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
