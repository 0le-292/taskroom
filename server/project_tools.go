package main

import (
	"database/sql"
	"errors"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

type projectTool struct {
	collection, key, content, list string
	single                         bool // at most one per project
}

var matrixTool = projectTool{collection: "matrices", key: "matrix", content: "matrix_cards", list: "cards"}
var timelineTool = projectTool{collection: "timelines", key: "timeline", content: "periods", list: "periods", single: true}
var errToolConflict = errors.New("Project tool changed.")

func (k projectTool) deleted(app core.App, id string) (*core.Record, error) {
	return app.FindFirstRecordByFilter("deleted_tools", "kind={:kind} && tool={:id}", dbx.Params{"kind": k.key, "id": id})
}

// makeRoom refuses a second tool of a kind that a project has only once.
func (k projectTool) makeRoom(app core.App, project string) error {
	if !k.single {
		return nil
	}
	count, err := app.CountRecords(k.collection, dbx.HashExp{"project": project})
	if err == nil && count != 0 {
		return errToolConflict
	}
	return err
}

func (k projectTool) create(app core.App, e *core.RequestEvent) (boardResult, error) {
	var in struct{ ID, Project, Name string }
	if err := e.BindBody(&in); err != nil {
		return nil, err
	}
	if in.ID == "" {
		return nil, errors.New("missing id")
	}
	if _, err := owned(app, "projects", in.Project, e.Auth.Id); err != nil {
		return nil, err
	}
	tool, err := owned(app, k.collection, in.ID, e.Auth.Id)
	if errors.Is(err, sql.ErrNoRows) {
		if _, err := k.deleted(app, in.ID); err == nil {
			return nil, errToolConflict
		} else if !errors.Is(err, sql.ErrNoRows) {
			return nil, err
		}
		if err := k.makeRoom(app, in.Project); err != nil {
			return nil, err
		}
		tool, err = boardRecord(app, k.collection, in.ID, e.Auth.Id, dbx.Params{"project": in.Project, "name": in.Name})
	}
	if err != nil {
		return nil, err
	}
	if tool.GetString("project") != in.Project {
		return nil, errors.New("id in use")
	}
	return boardResult{k.key: tool}, nil
}

// Apply the same project boundary as the read rule, including after a move under M9.
func (k projectTool) entries(app core.App, tool *core.Record) ([]*core.Record, error) {
	return app.FindRecordsByFilter(k.content, k.key+"={:id} && task.project={:project}", "", 0, 0, dbx.Params{"id": tool.Id, "project": tool.GetString("project")})
}

type toolSnapshot struct {
	Tool    map[string]any
	Entries []map[string]any
}

func (k projectTool) remove(app core.App, e *core.RequestEvent) (boardResult, error) {
	id := e.Request.PathValue("id")
	previous, err := k.deleted(app, id)
	if err == nil {
		if previous.GetString("owner") != e.Auth.Id {
			return nil, sql.ErrNoRows
		}
		return boardResult{"deleted_at": previous.GetDateTime("deleted_at")}, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	tool, err := owned(app, k.collection, id, e.Auth.Id)
	if err != nil {
		return nil, err
	}
	entries, err := k.entries(app, tool)
	if err != nil {
		return nil, err
	}
	snapshot := toolSnapshot{Tool: tool.FieldsData()}
	for _, r := range entries {
		snapshot.Entries = append(snapshot.Entries, r.FieldsData())
	}
	at := nowDateTime()
	_, err = boardRecord(app, "deleted_tools", core.GenerateDefaultRandomId(), e.Auth.Id, dbx.Params{
		"kind": k.key, "tool": id, "project": tool.GetString("project"), "deleted_at": at, "snapshot": snapshot,
	})
	if err != nil {
		return nil, err
	}
	return boardResult{"deleted_at": at}, app.Delete(tool)
}

func restoreRecord(app core.App, name string, fields map[string]any) (*core.Record, error) {
	collection, err := app.FindCollectionByNameOrId(name)
	if err != nil {
		return nil, err
	}
	r := core.NewRecord(collection)
	for key, value := range fields {
		r.Set(key, value)
	}
	// Autodate ignores ordinary writes to created.
	created, err := types.ParseDateTime(fields["created"])
	if err != nil {
		return nil, err
	}
	r.SetRaw("created", created)
	return r, app.Save(r)
}

func (k projectTool) restore(app core.App, e *core.RequestEvent) (boardResult, error) {
	var in struct {
		At string `json:"deleted_at"`
	}
	if err := e.BindBody(&in); err != nil {
		return nil, err
	}
	if at, err := types.ParseDateTime(in.At); err != nil || at.IsZero() || at.String() != in.At {
		return nil, errors.New("invalid deletion time")
	}
	id := e.Request.PathValue("id")
	tool, err := owned(app, k.collection, id, e.Auth.Id)
	if errors.Is(err, sql.ErrNoRows) {
		saved, err := k.deleted(app, id)
		if err != nil {
			return nil, err
		}
		if saved.GetString("owner") != e.Auth.Id {
			return nil, sql.ErrNoRows
		}
		if saved.GetString("deleted_at") != in.At {
			return nil, errToolConflict
		}
		var snapshot toolSnapshot
		if err := saved.UnmarshalJSONField("snapshot", &snapshot); err != nil {
			return nil, err
		}
		if err := k.makeRoom(app, saved.GetString("project")); err != nil {
			return nil, err
		}
		tool, err = restoreRecord(app, k.collection, snapshot.Tool)
		if err != nil {
			return nil, err
		}
		for _, fields := range snapshot.Entries {
			taskID, ok := fields["task"].(string)
			if !ok {
				return nil, errors.New("missing task in tool snapshot")
			}
			task, err := owned(app, "tasks", taskID, e.Auth.Id)
			if errors.Is(err, sql.ErrNoRows) {
				continue
			}
			if err != nil {
				return nil, err
			}
			if task.GetString("project") == tool.GetString("project") {
				if _, err := restoreRecord(app, k.content, fields); err != nil {
					return nil, err
				}
			}
		}
		if err := app.Delete(saved); err != nil {
			return nil, err
		}
	} else if err != nil {
		return nil, err
	}
	entries, err := k.entries(app, tool)
	return boardResult{k.key: tool, k.list: entries}, err
}

func purgeDeletedTools(app core.App, now time.Time) error {
	cutoff, _ := types.ParseDateTime(now.Add(-24 * time.Hour))
	records, err := app.FindRecordsByFilter("deleted_tools", "deleted_at < {:cutoff}", "", 0, 0, dbx.Params{"cutoff": cutoff.String()})
	if err != nil {
		return err
	}
	for _, record := range records {
		if err := app.Delete(record); err != nil {
			return err
		}
	}
	return nil
}
