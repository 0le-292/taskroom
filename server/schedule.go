package main

import (
	"errors"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

// Tagesumschaltung (Spec M2, User Stories 13, 14 und 18).
const (
	dayRolloverJobID    = "dayRollover"
	dayRolloverSchedule = "* * * * *"
)

var berlin = func() *time.Location {
	loc, err := time.LoadLocation("Europe/Berlin")
	if err != nil {
		panic(err)
	}
	return loc
}()

func resolveSnoozeDate(choice string, now time.Time) (string, error) {
	local := now.In(berlin)
	switch choice {
	case "tomorrow":
		return local.AddDate(0, 0, 1).Format(time.DateOnly), nil
	case "next_week":
		days := int(time.Monday - local.Weekday())
		if days <= 0 {
			days += 7
		}
		return local.AddDate(0, 0, days).Format(time.DateOnly), nil
	default:
		if _, err := time.Parse(time.DateOnly, choice); err != nil || choice <= local.Format(time.DateOnly) {
			return "", errors.New("expected a future snooze date")
		}
		return choice, nil
	}
}

// Auch nach einer Pause zählt die Mitternacht des Rückkehrtags. Status und
// Trash spielen dabei keine Rolle. Beim nächsten Lauf fallen die Tasks aus dem Filter.
func dayRollover(app core.App, now time.Time) error {
	today := now.In(berlin).Format(time.DateOnly)
	return app.RunInTransaction(func(tx core.App) error {
		tasks, err := tx.FindRecordsByFilter("tasks", `
			(availability = 'snoozed' && snooze_date != '' && snooze_date <= {:today}) ||
			(today_mark != '' && today_mark < {:today})
		`, "", 0, 0, dbx.Params{"today": today})
		if err != nil {
			return err
		}
		for _, task := range tasks {
			if date := task.GetString("snooze_date"); date != "" && date <= today && task.GetString("availability") == "snoozed" {
				if err := returnFromSnooze(task, date); err != nil {
					return err
				}
			}
			if task.GetString("today_mark") < today {
				task.Set("today_mark", "")
			}
			// Kein manuelles Back to inbox: die berechnete Mitternacht behalten.
			if err := tx.SaveNoValidate(task); err != nil {
				return err
			}
		}
		return nil
	})
}

func returnFromSnooze(task *core.Record, date string) error {
	midnight, err := time.ParseInLocation(time.DateOnly, date, berlin)
	if err != nil {
		return err
	}
	task.Set("availability", "available")
	task.Set("snooze_date", "")
	task.Set("inbox_at", midnight)
	return nil
}
