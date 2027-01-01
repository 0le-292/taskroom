package main

import (
	"time"

	"github.com/pocketbase/pocketbase/core"
)

func applyAvailability(task *core.Record, now time.Time) error {
	old := task.Original()
	today := now.In(berlin).Format(time.DateOnly)
	due := task.GetString("due_date")
	// An unchanged due date may already be in the past.
	if !task.GetBool("generatedRepeat") && (task.IsNew() || due != old.GetString("due_date")) {
		resolved, err := resolveDueDate(due, now)
		if err != nil {
			return err
		}
		due = resolved
		task.Set("due_date", due)
	}

	availability := task.GetString("availability")
	date := task.GetString("snooze_date")
	wasSnoozed := !task.IsNew() && old.GetString("availability") == "snoozed"
	// A signed undo of a card or period may restore a snooze that elapsed while the task
	// was waiting. Return it at Berlin midnight, just like dayRollover.
	if task.GetBool("signedUndo") && availability == "snoozed" && date <= today {
		return returnFromSnooze(task, date)
	}
	if availability == "snoozed" {
		if !wasSnoozed || date != old.GetString("snooze_date") {
			resolved, err := resolveSnoozeDate(date, now)
			if err != nil {
				return err
			}
			date = resolved
		}
		// Setting today's date on an already snoozed task returns it now.
		// Snoozing a task already due today still honors the selected date.
		if wasSnoozed && due == today && due != old.GetString("due_date") {
			availability = "available"
			task.Set("availability", availability)
			task.Set("undoMove", false)
		} else if due > today {
			date = min(date, due)
		}
	}
	if availability != "snoozed" {
		date = ""
	}
	task.Set("snooze_date", date)

	previous := old.GetDateTime("inbox_at")
	returning := availability == "available" && old.GetString("availability") != "available"
	undo := returning && (task.GetBool("undoMove") || task.GetBool("signedUndo"))
	if task.IsNew() || previous.IsZero() || (returning && !undo) {
		task.Set("inbox_at", now)
	} else {
		task.Set("inbox_at", previous)
	}

	mark := task.GetString("today_mark")
	switch {
	case availability != "available" || mark == "":
		task.Set("today_mark", "")
	case old.GetString("today_mark") == today:
		// Complete bewahrt einen vorhandenen Stern für Reopen auf.
		task.Set("today_mark", today)
	case task.GetString("status") != "open" || mark == old.GetString("today_mark"):
		task.Set("today_mark", "")
	default:
		// Ein Undo über Mitternacht darf den gestrigen Stern nicht erneuern.
		if _, err := time.Parse(time.DateOnly, mark); undo && err == nil && mark != today {
			task.Set("today_mark", "")
		} else {
			task.Set("today_mark", today)
		}
	}
	return nil
}
