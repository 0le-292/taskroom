package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

type days struct{ StartsOn, EndsOn string }

func (d days) valid() error {
	for _, day := range []string{d.StartsOn, d.EndsOn} {
		if _, err := time.Parse(time.DateOnly, day); err != nil {
			return errors.New("invalid day")
		}
	}
	if d.EndsOn < d.StartsOn {
		return errors.New("ends before it starts")
	}
	return nil
}

func daysOf(period *core.Record) days {
	if period == nil {
		return days{}
	}
	return days{period.GetString("starts_on"), period.GetString("ends_on")}
}

func berlinToday() string { return clock().In(berlin).Format(time.DateOnly) }

func periodOf(app core.App, task *core.Record) (*core.Record, error) {
	list := []*core.Record{}
	err := app.RecordQuery("periods").Where(dbx.HashExp{"task": task.Id}).
		AndWhere(dbx.NewExp("timeline IN (SELECT id FROM timelines WHERE project={:p} AND deleted_at='')", dbx.Params{"p": task.GetString("project")})).All(&list)
	if err != nil || len(list) == 0 {
		return nil, err
	}
	return list[0], nil
}

func writePeriod(app core.App, task *core.Record, timeline string, d days) (*core.Record, error) {
	period, err := periodOf(app, task)
	if err != nil {
		return nil, err
	}
	if d == (days{}) {
		if period == nil {
			return nil, nil
		}
		return nil, app.Delete(period)
	}
	if period == nil {
		if err := leaveTools(app, task.Id, task.GetString("project")); err != nil {
			return nil, err
		}
		return boardRecord(app, "periods", "", task.GetString("owner"), dbx.Params{"timeline": timeline, "task": task.Id, "starts_on": d.StartsOn, "ends_on": d.EndsOn})
	}
	period.Set("starts_on", d.StartsOn)
	period.Set("ends_on", d.EndsOn)
	return period, app.Save(period)
}

func periodResult(task, period *core.Record) map[string]any {
	result := map[string]any{"task": task, "period": nil}
	if period != nil {
		result["period"] = period
	}
	return result
}

func createPlannedTask(app core.App, e *core.RequestEvent) (map[string]any, error) {
	var input struct {
		ID, Title string
		StartsOn  string `json:"starts_on"`
		EndsOn    string `json:"ends_on"`
	}
	if err := e.BindBody(&input); err != nil {
		return nil, err
	}
	timeline, err := timelineTool.owned(app, e.Request.PathValue("id"), e.Auth.Id)
	if err != nil {
		return nil, err
	}
	d := days{input.StartsOn, input.EndsOn}
	if err := d.valid(); err != nil {
		return nil, err
	}
	if input.ID == "" {
		return nil, errors.New("id required")
	}
	task, err := app.FindRecordById("tasks", input.ID)
	if err == nil {
		if task.GetString("owner") != e.Auth.Id {
			return nil, errors.New("id in use")
		}
		period, err := periodOf(app, task)
		return periodResult(task, period), err
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	fields := dbx.Params{"title": input.Title, "project": timeline.GetString("project"), "status": "open", "availability": "available"}
	if d.StartsOn > berlinToday() {
		fields["availability"], fields["snooze_date"] = "snoozed", d.StartsOn
	}
	task, err = boardRecord(app, "tasks", input.ID, e.Auth.Id, fields)
	if err != nil {
		return nil, err
	}
	period, err := writePeriod(app, task, timeline.Id, d)
	return periodResult(task, period), err
}

type periodState struct {
	Days days
	Task cardTaskState
}

type periodUndo struct {
	Timeline        string
	Prior, Expected periodState
	Signature       []byte
}

func newPeriodUndo(user *core.Record, task, timeline string, prior, expected periodState) *periodUndo {
	mac := hmac.New(sha256.New, []byte(user.TokenKey()))
	json.NewEncoder(mac).Encode([]any{"period", task, timeline, prior, expected})
	return &periodUndo{timeline, prior, expected, mac.Sum(nil)}
}

func setPeriod(app core.App, e *core.RequestEvent) (map[string]any, error) {
	var input struct {
		Timeline string
		StartsOn string `json:"starts_on"`
		EndsOn   string `json:"ends_on"`
	}
	if err := e.BindBody(&input); err != nil {
		return nil, err
	}
	task, err := owned(app, "tasks", e.Request.PathValue("id"), e.Auth.Id)
	if err != nil {
		return nil, err
	}
	timeline, err := timelineTool.owned(app, input.Timeline, e.Auth.Id)
	if err != nil {
		return nil, err
	}
	d := days{input.StartsOn, input.EndsOn}
	if d != (days{}) {
		if err := d.valid(); err != nil {
			return nil, err
		}
	}
	if task.GetString("project") != timeline.GetString("project") || !task.GetDateTime("deleted_at").IsZero() {
		return nil, errors.New("invalid task")
	}
	period, err := periodOf(app, task)
	if err != nil {
		return nil, err
	}
	prior := periodState{daysOf(period), stateOf(task)}
	if prior.Days == d {
		result := periodResult(task, period)
		result["undo"] = nil
		return result, nil
	}
	period, err = writePeriod(app, task, timeline.Id, d)
	if err != nil {
		return nil, err
	}
	if d.StartsOn != "" && d.StartsOn != prior.Days.StartsOn && task.GetString("status") == "open" && task.GetString("availability") == "snoozed" &&
		task.GetString("snooze_date") != d.StartsOn {
		if d.StartsOn > berlinToday() {
			task.Set("snooze_date", d.StartsOn)
		} else {
			task.Set("availability", "available")
		}
		if err := app.Save(task); err != nil {
			return nil, err
		}
	}
	result := periodResult(task, period)
	result["undo"] = newPeriodUndo(e.Auth, task.Id, timeline.Id, prior, periodState{d, stateOf(task)})
	return result, nil
}

func undoSetPeriod(app core.App, e *core.RequestEvent) (map[string]any, error) {
	var input struct{ Undo periodUndo }
	if err := e.BindBody(&input); err != nil {
		return nil, err
	}
	task, err := owned(app, "tasks", e.Request.PathValue("id"), e.Auth.Id)
	if err != nil {
		return nil, err
	}
	undo := input.Undo
	if !hmac.Equal(newPeriodUndo(e.Auth, task.Id, undo.Timeline, undo.Prior, undo.Expected).Signature, undo.Signature) {
		return nil, errors.New("invalid undo")
	}
	period, err := periodOf(app, task)
	if err != nil {
		return nil, err
	}
	applied := false
	timeline, err := timelineTool.owned(app, undo.Timeline, e.Auth.Id)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if err == nil && timeline.GetString("project") == task.GetString("project") && undo.Expected == (periodState{daysOf(period), stateOf(task)}) {
		applied = true
		if period, err = writePeriod(app, task, timeline.Id, undo.Prior.Days); err != nil {
			return nil, err
		}
		if undo.Prior.Task != undo.Expected.Task {
			task.Set("undoCardMove", true)
			task.Set("availability", undo.Prior.Task.Availability)
			task.Set("snooze_date", undo.Prior.Task.SnoozeDate)
			if err := app.Save(task); err != nil {
				return nil, err
			}
		}
	}
	result := periodResult(task, period)
	result["applied"] = applied
	return result, nil
}
