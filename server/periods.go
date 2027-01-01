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

// The only place where a period affects its task (ADR 0008): a new start of a Snoozed task becomes its
// snooze date. Day rollover, widget and inbox know nothing about the timeline.

func registerPeriodHooks(app core.App) {
	// A task moved while M9 was running may still hold the period of its old project, which no list shows.
	app.OnRecordCreateExecute("periods").BindFunc(func(e *core.RecordEvent) error {
		if err := deletePeriods(e.App, e.Record.GetString("task")); err != nil {
			return err
		}
		return e.Next()
	})
}

func deletePeriods(app core.App, task string) error {
	periods, err := app.FindAllRecords("periods", dbx.HashExp{"task": task})
	if err != nil {
		return err
	}
	for _, period := range periods {
		if err := app.Delete(period); err != nil {
			return err
		}
	}
	return nil
}

// periodOf finds the period in the timeline of the task's project, nil if there is none.
func periodOf(app core.App, task *core.Record) (*core.Record, error) {
	period, err := app.FindFirstRecordByFilter("periods", "task={:task} && timeline.project={:project}",
		dbx.Params{"task": task.Id, "project": task.GetString("project")})
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return period, err
}

func periodResult(app core.App, task *core.Record) (boardResult, error) {
	period, err := periodOf(app, task)
	if err != nil {
		return nil, err
	}
	return boardResult{"task": task, "period": period}, nil
}

type periodDays struct {
	StartsOn string `json:"starts_on"`
	EndsOn   string `json:"ends_on"`
}

func daysOf(period *core.Record) periodDays {
	if period == nil {
		return periodDays{}
	}
	return periodDays{period.GetString("starts_on"), period.GetString("ends_on")}
}

func (d periodDays) validate() error {
	for _, day := range []string{d.StartsOn, d.EndsOn} {
		if _, err := time.Parse(time.DateOnly, day); err != nil {
			return errors.New("expected two calendar days")
		}
	}
	if d.EndsOn < d.StartsOn {
		return errors.New("a period cannot end before it starts")
	}
	return nil
}

func berlinToday() string { return clock().In(berlin).Format(time.DateOnly) }

// writePeriod stores the days of a task's period. Empty days remove it.
func writePeriod(app core.App, period, task *core.Record, timeline string, days periodDays) error {
	if days == (periodDays{}) {
		if period == nil {
			return nil
		}
		return app.Delete(period)
	}
	if period == nil {
		_, err := boardRecord(app, "periods", core.GenerateDefaultRandomId(), task.GetString("owner"), dbx.Params{
			"timeline": timeline, "task": task.Id, "starts_on": days.StartsOn, "ends_on": days.EndsOn,
		})
		return err
	}
	period.Set("starts_on", days.StartsOn)
	period.Set("ends_on", days.EndsOn)
	return app.Save(period)
}

// planTask stores the days and, if the start changed, tells a Snoozed task when to return.
func planTask(app core.App, period, task *core.Record, timeline string, days periodDays) error {
	started := daysOf(period).StartsOn
	if err := writePeriod(app, period, task, timeline, days); err != nil {
		return err
	}
	if days.StartsOn == "" || days.StartsOn == started || task.GetString("status") != "open" || task.GetString("availability") != "snoozed" {
		return nil
	}
	if days.StartsOn > berlinToday() {
		task.Set("snooze_date", days.StartsOn)
	} else {
		task.Set("availability", "available")
	}
	return app.Save(task)
}

func createPlannedTask(app core.App, e *core.RequestEvent) (boardResult, error) {
	var in struct {
		ID, Title string
		periodDays
	}
	if err := e.BindBody(&in); err != nil {
		return nil, err
	}
	timeline, err := owned(app, "timelines", e.Request.PathValue("id"), e.Auth.Id)
	if err != nil {
		return nil, err
	}
	if in.ID == "" {
		return nil, errors.New("missing id")
	}
	if err := in.validate(); err != nil {
		return nil, err
	}
	task, err := app.FindRecordById("tasks", in.ID)
	if err == nil {
		if task.GetString("owner") != e.Auth.Id {
			return nil, errors.New("task id in use")
		}
		// Sent again after a lost answer: report what applies now.
		return periodResult(app, task)
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	fields := dbx.Params{"title": in.Title, "project": timeline.GetString("project"), "status": "open", "availability": "available"}
	if in.StartsOn > berlinToday() {
		fields["availability"] = "snoozed"
		fields["snooze_date"] = in.StartsOn
	}
	task, err = boardRecord(app, "tasks", in.ID, e.Auth.Id, fields)
	if err != nil {
		return nil, err
	}
	if err := writePeriod(app, nil, task, timeline.Id, in.periodDays); err != nil {
		return nil, err
	}
	return periodResult(app, task)
}

// periodState is everything an undo compares before it restores the previous state.
type periodState struct {
	Days                                                 periodDays
	Status, Availability, SnoozeDate, DeletedAt, Project string
}

func periodStateOf(task, period *core.Record) periodState {
	return periodState{
		Days: daysOf(period), Status: task.GetString("status"), Availability: task.GetString("availability"),
		SnoozeDate: task.GetString("snooze_date"), DeletedAt: task.GetDateTime("deleted_at").String(), Project: task.GetString("project"),
	}
}

type periodUndo struct {
	Timeline, DueDate string
	Prior, Expected   periodState
	Signature         []byte
}

// Bind the undo to this user and task, without storing a history.
func (u periodUndo) sign(user, task *core.Record) []byte {
	mac := hmac.New(sha256.New, []byte(user.TokenKey()))
	json.NewEncoder(mac).Encode([]any{"period", task.Id, u.Timeline, u.DueDate, u.Prior, u.Expected})
	return mac.Sum(nil)
}

func changePeriod(app core.App, e *core.RequestEvent) (boardResult, error) {
	var in struct {
		Timeline string
		periodDays
	}
	if err := e.BindBody(&in); err != nil {
		return nil, err
	}
	task, err := owned(app, "tasks", e.Request.PathValue("id"), e.Auth.Id)
	if err != nil {
		return nil, err
	}
	timeline, err := owned(app, "timelines", in.Timeline, e.Auth.Id)
	if err != nil {
		return nil, err
	}
	if !task.GetDateTime("deleted_at").IsZero() || task.GetString("project") != timeline.GetString("project") {
		return nil, errors.New("task is not in this timeline's project")
	}
	days := in.periodDays
	if days != (periodDays{}) {
		if err := days.validate(); err != nil {
			return nil, err
		}
	}
	period, err := periodOf(app, task)
	if err != nil {
		return nil, err
	}
	undo := &periodUndo{Timeline: timeline.Id, DueDate: task.GetString("due_date"), Prior: periodStateOf(task, period)}
	if days == undo.Prior.Days {
		return boardResult{"task": task, "period": period, "undo": nil}, nil
	}
	if err := planTask(app, period, task, timeline.Id, days); err != nil {
		return nil, err
	}
	result, err := periodResult(app, task)
	if err != nil {
		return nil, err
	}
	undo.Expected = periodStateOf(task, result["period"].(*core.Record))
	undo.Signature = undo.sign(e.Auth, task)
	result["undo"] = undo
	return result, nil
}

func undoPeriodChange(app core.App, e *core.RequestEvent) (boardResult, error) {
	var in struct{ Undo periodUndo }
	if err := e.BindBody(&in); err != nil {
		return nil, err
	}
	task, err := owned(app, "tasks", e.Request.PathValue("id"), e.Auth.Id)
	if err != nil {
		return nil, err
	}
	undo := in.Undo
	if !hmac.Equal(undo.sign(e.Auth, task), undo.Signature) {
		return nil, errors.New("invalid undo")
	}
	period, err := periodOf(app, task)
	if err != nil {
		return nil, err
	}
	applied := periodStateOf(task, period) == undo.Expected
	if applied {
		// After removing the period, the timeline itself may be gone as well.
		_, err := owned(app, "timelines", undo.Timeline, e.Auth.Id)
		if errors.Is(err, sql.ErrNoRows) {
			applied = false
		} else if err != nil {
			return nil, err
		}
	}
	if applied {
		if err := writePeriod(app, period, task, undo.Timeline, undo.Prior.Days); err != nil {
			return nil, err
		}
		if undo.Prior.Availability != undo.Expected.Availability || undo.Prior.SnoozeDate != undo.Expected.SnoozeDate {
			date := undo.Prior.SnoozeDate
			// A due date set in the meantime still brings the task back in time.
			if due := task.GetString("due_date"); due != "" && due != undo.DueDate {
				date = min(date, due)
			}
			// Return at midnight if the previous snooze date has arrived by now.
			task.Set("undoCardMove", true)
			task.Set("availability", undo.Prior.Availability)
			task.Set("snooze_date", date)
			if err := app.Save(task); err != nil {
				return nil, err
			}
		}
	}
	result, err := periodResult(app, task)
	if err != nil {
		return nil, err
	}
	result["applied"] = applied
	return result, nil
}
