package main

import (
	"time"

	"github.com/pocketbase/pocketbase/core"
)

func applyAvailability(task *core.Record, now time.Time) error {
	old := task.Original()
	availability := task.GetString("availability")
	date := task.GetString("snooze_date")
	if availability != "snoozed" {
		task.Set("snooze_date", "")
	} else if task.IsNew() || old.GetString("availability") != "snoozed" || date != old.GetString("snooze_date") {
		// Unveränderte Rückkehrtage dürfen auch vor der Tagesumschaltung
		// das Bearbeiten einer inzwischen fälligen Task nicht verhindern.
		resolved, err := resolveSnoozeDate(date, now)
		if err != nil {
			return err
		}
		task.Set("snooze_date", resolved)
	}

	previous := old.GetDateTime("inbox_at")
	returning := availability == "available" && old.GetString("availability") != "available"
	undo := returning && task.GetBool("undoMove")
	if task.IsNew() || previous.IsZero() || (returning && !undo) {
		task.Set("inbox_at", now)
	} else {
		task.Set("inbox_at", previous)
	}

	today := now.In(berlin).Format(time.DateOnly)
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
