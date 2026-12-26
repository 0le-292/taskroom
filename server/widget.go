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
		SELECT t.id, t.title, t.area, t.due_date, t.today_mark,
		       COUNT(i.id) FILTER (WHERE i.done) AS checklist_done,
		       COUNT(i.id) AS checklist_total
		FROM tasks t
		LEFT JOIN checklist_items i ON i.task = t.id AND i.owner = t.owner
		WHERE t.owner = {:owner} AND t.status = 'open' AND t.deleted_at = ''
		  AND t.availability = 'available'
		  AND NOT EXISTS (SELECT 1 ` + fromOpenPairs + ` AND b.task = t.id)
		GROUP BY t.id
		ORDER BY t.inbox_at DESC, t.id DESC`

	inbox := []widgetTask{}
	if err := e.App.DB().NewQuery(query).Bind(dbx.Params{"owner": e.Auth.Id}).All(&inbox); err != nil {
		return err
	}
	return e.JSON(http.StatusOK, map[string]any{"inbox": inbox})
}
