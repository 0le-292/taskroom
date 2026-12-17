package main

import (
	"net/http"
	"strings"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

func registerSearch(e *core.ServeEvent) error {
	e.Router.GET("/api/taskroom/search", searchTasks).Bind(apis.RequireAuth("users"))
	return e.Next()
}

func searchTasks(e *core.RequestEvent) error {
	query := strings.ToLower(strings.TrimSpace(e.Request.URL.Query().Get("q")))
	items := []*core.Record{}
	if query != "" {
		// Offene Tasks haben kein completed_at. Bei ihnen entscheidet inbox_at.
		tasks, err := e.App.FindRecordsByFilter("tasks",
			"owner = {:owner} && deleted_at = ''", "-status,-completed_at,-inbox_at,-id",
			0, 0, dbx.Params{"owner": e.Auth.Id})
		if err != nil {
			return err
		}
		// SQLite lower() kennt ohne Erweiterung nur ASCII. Go berücksichtigt
		// auch Umlaute und behandelt % und _ wie alle anderen Zeichen.
		for _, task := range tasks {
			if strings.Contains(strings.ToLower(task.GetString("title")), query) {
				items = append(items, task)
			}
		}
	}
	return e.JSON(http.StatusOK, map[string]any{"items": items})
}
