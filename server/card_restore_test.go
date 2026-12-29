package main

import (
	"net/http"
	"testing"
)

func TestRestoringACardCannotChangeItsTask(t *testing.T) {
	env := newM2Env(t)
	project := env.newProjectID(t, "Workshop")
	board := env.newWorkshopBoard(t, project)
	task := env.newTaskIn(t, project, "Paint")
	env.patch(t, task, map[string]any{"status": "done"})
	call := newCardCall(task, board.columns["Waiting"], "")
	call["restoreOnly"] = true
	env.assertRejected(t, "column now sets Waiting", http.MethodPost, cardCallURL, env.tokenA, call, task)

	env.patch(t, task, map[string]any{"project": ""})
	call["column"] = board.columns["To do"]
	env.assertRejected(t, "task left project", http.MethodPost, cardCallURL, env.tokenA, call, task)
}
