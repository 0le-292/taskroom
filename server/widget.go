package main

import (
	"net/http"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

func registerWidget(e *core.ServeEvent) error {
	e.Router.GET("/api/taskroom/widget", widgetInbox).Bind(apis.RequireAuth("users"))
	return e.Next()
}

type widgetTask struct {
	ID             string `db:"id" json:"id"`
	Title          string `db:"title" json:"title"`
	Area           string `db:"area" json:"area"`
	DueDate        string `db:"due_date" json:"due_date"`
	TodayMark      string `db:"today_mark" json:"today_mark"`
	ChecklistDone  int    `db:"checklist_done" json:"checklist_done"`
	ChecklistTotal int    `db:"checklist_total" json:"checklist_total"`
}

func widgetInbox(e *core.RequestEvent) error {
	const query = `
		SELECT tasks.id, tasks.title, tasks.area, tasks.due_date, tasks.today_mark,
		       COUNT(i.id) FILTER (WHERE i.done) AS checklist_done,
		       COUNT(i.id) AS checklist_total
		FROM tasks
		LEFT JOIN checklist_items i ON i.task = tasks.id AND i.owner = tasks.owner
		WHERE tasks.owner = {:owner} AND ` + inInbox + `
		GROUP BY tasks.id
		ORDER BY tasks.inbox_at DESC, tasks.id DESC`

	inbox := []widgetTask{}
	if err := e.App.DB().NewQuery(query).Bind(dbx.Params{"owner": e.Auth.Id}).All(&inbox); err != nil {
		return err
	}
	records, err := e.App.FindRecordsByFilter("teps", "owner = {:owner} && paused = false", "created,id", 0, 0, dbx.Params{"owner": e.Auth.Id})
	if err != nil {
		return err
	}
	teps := make([]map[string]any, 0, len(records))
	for _, r := range records {
		var done []string
		if err := r.UnmarshalJSONField("done", &done); err != nil {
			return err
		}
		last := ""
		if len(done) > 0 {
			last = done[len(done)-1]
		}
		teps = append(teps, map[string]any{"id": r.Id, "title": r.GetString("title"), "days": r.Get("days"), "last_done": last})
	}
	// Only the widget manages the last state and clears it on sign-out.
	e.Response.Header().Set("Cache-Control", "no-store")
	return e.JSON(http.StatusOK, map[string]any{"inbox": inbox, "teps": teps})
}
