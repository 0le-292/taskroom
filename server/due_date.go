package main

import (
	"errors"
	"time"
)

func resolveDueDate(choice string, now time.Time) (string, error) {
	local := now.In(berlin)
	switch choice {
	case "":
		return "", nil
	case "today":
		return local.Format(time.DateOnly), nil
	case "tomorrow":
		return local.AddDate(0, 0, 1).Format(time.DateOnly), nil
	default:
		if _, err := time.Parse(time.DateOnly, choice); err != nil || choice < local.Format(time.DateOnly) {
			return "", errors.New("expected a due date of today or later")
		}
		return choice, nil
	}
}
