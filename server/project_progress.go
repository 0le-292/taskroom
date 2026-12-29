package main

import (
	"net/http"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

func registerProjectProgress(e *core.ServeEvent) error {
	e.Router.GET("/api/taskroom/project-progress", projectProgress).Bind(apis.RequireAuth("users"))
	return e.Next()
}

func projectProgress(e *core.RequestEvent) error {
	const query = `
		SELECT projects.id AS id,
		       COUNT(tasks.id) FILTER (WHERE tasks.status = 'done') AS done,
		       COUNT(tasks.id) AS total
		FROM projects
		LEFT JOIN tasks ON tasks.project = projects.id AND tasks.owner = projects.owner AND tasks.deleted_at = ''
		WHERE projects.owner = {:owner}
		GROUP BY projects.id`
	list := []struct {
		ID    string `db:"id" json:"id"`
		Done  int    `db:"done" json:"done"`
		Total int    `db:"total" json:"total"`
	}{}
	if err := e.App.DB().NewQuery(query).Bind(dbx.Params{"owner": e.Auth.Id}).All(&list); err != nil {
		return err
	}
	e.Response.Header().Set("Cache-Control", "no-store")
	return e.JSON(http.StatusOK, map[string]any{"projects": list})
}
