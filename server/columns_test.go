package main

import (
	"net/http"
	"testing"
)

func TestNewColumnRequiresClientID(t *testing.T) {
	env := newM2Env(t)
	board := env.newBoard(t, env.newProjectID(t, "Werkstatt"), "Umbau")
	column := env.columnRecord(board.id, "Review", "")
	delete(column, "id")
	env.assertRejected(t, "missing column ID", http.MethodPost, columnsURL, env.tokenA, column)
	column["id"] = ""
	env.assertRejected(t, "empty column ID", http.MethodPost, columnsURL, env.tokenA, column)
}
