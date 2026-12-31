package main

import (
	"database/sql"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

var tepDays = []string{"mon", "tue", "wed", "thu", "fri", "sat", "sun"}

func tepWeekday(date time.Time) string {
	return tepDays[(int(date.Weekday())+6)%7]
}

type tepRhythm struct {
	From   string   `json:"from"`
	Days   []string `json:"days"`
	Paused bool     `json:"paused"`
}

func registerTepHooks(app core.App) {
	app.OnRecordCreateRequest("teps").BindFunc(saveTep)
	app.OnRecordUpdateRequest("teps").BindFunc(patchCurrentRecord)
	app.OnRecordUpdateRequest("teps").BindFunc(saveTep)
	app.OnServe().BindFunc(func(e *core.ServeEvent) error {
		e.Router.POST("/api/taskroom/teps/{id}/check", checkTepToday).Bind(apis.RequireAuth("users"))
		return e.Next()
	})
}

func saveTep(e *core.RecordRequestEvent) error {
	r := e.Record
	r.Set("title", strings.TrimSpace(r.GetString("title")))
	var input []string
	if err := r.UnmarshalJSONField("days", &input); err != nil || len(input) == 0 {
		return e.BadRequestError("Invalid rhythm.", err)
	}
	for _, d := range input {
		if !slices.Contains(tepDays, d) {
			return e.BadRequestError("Invalid weekday.", nil)
		}
	}
	days := []string{}
	for _, d := range tepDays {
		if slices.Contains(input, d) {
			days = append(days, d)
		}
	}
	r.Set("days", days)
	var history []tepRhythm
	if r.IsNew() {
		r.Set("paused", false)
		r.Set("done", []string{})
	} else {
		old := r.Original()
		r.Set("done", old.Get("done"))
		if err := old.UnmarshalJSONField("rhythms", &history); err != nil {
			return err
		}
	}
	today := clock().In(berlin).Format(time.DateOnly)
	// Replace today's entry, then collapse a change back to yesterday's rhythm.
	if n := len(history); n > 0 && history[n-1].From == today {
		history = history[:n-1]
	}
	paused := r.GetBool("paused")
	if n := len(history); n == 0 || history[n-1].Paused != paused || !slices.Equal(history[n-1].Days, days) {
		history = append(history, tepRhythm{today, days, paused})
	}
	r.Set("rhythms", history)
	return e.Next()
}

func checkTepToday(e *core.RequestEvent) error {
	var body struct {
		Day  string `json:"day"`
		Done *bool  `json:"done"`
	}
	if err := e.BindBody(&body); err != nil || body.Done == nil {
		return e.BadRequestError("Invalid check.", err)
	}
	if _, err := time.Parse(time.DateOnly, body.Day); err != nil {
		return e.BadRequestError("Invalid day.", err)
	}
	var tep *core.Record
	err := e.App.RunInTransaction(func(tx core.App) error {
		r, err := tx.FindRecordById("teps", e.Request.PathValue("id"))
		if errors.Is(err, sql.ErrNoRows) {
			return e.NotFoundError("TEP not found.", err)
		}
		if err != nil {
			return err
		}
		if r.GetString("owner") != e.Auth.Id {
			return e.NotFoundError("TEP not found.", nil)
		}
		tep = r
		now := clock().In(berlin)
		weekday := tepWeekday(now)
		var days, done []string
		if err := r.UnmarshalJSONField("days", &days); err != nil {
			return err
		}
		if err := r.UnmarshalJSONField("done", &done); err != nil {
			return err
		}
		if body.Day != now.Format(time.DateOnly) || (*body.Done && (r.GetBool("paused") || !slices.Contains(days, weekday))) {
			return e.Error(http.StatusConflict, "TEP is not due today.", nil)
		}
		i, checked := slices.BinarySearch(done, body.Day)
		if checked == *body.Done {
			return nil
		}
		if checked {
			done = slices.Delete(done, i, i+1)
		} else {
			done = slices.Insert(done, i, body.Day)
		}
		r.Set("done", done)
		return tx.Save(r)
	})
	if err != nil {
		return err
	}
	return e.JSON(http.StatusOK, map[string]any{"tep": tep})
}
