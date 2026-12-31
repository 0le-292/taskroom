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

var weekdays = []string{"mon", "tue", "wed", "thu", "fri", "sat", "sun"}

type rhythm struct {
	From   string   `json:"from"`
	Days   []string `json:"days"`
	Paused bool     `json:"paused"`
}

func registerTepHooks(app core.App) {
	app.OnServe().BindFunc(func(e *core.ServeEvent) error {
		e.Router.POST("/api/taskroom/teps/{id}/check", checkTep).Bind(apis.RequireAuth("users"))
		return e.Next()
	})
	app.OnRecordUpdateRequest("teps").BindFunc(patchCurrentRecord)
	app.OnRecordValidate("teps").BindFunc(func(e *core.RecordEvent) error {
		if err := applyRhythm(e.Record, clock().In(berlin).Format(time.DateOnly)); err != nil {
			return err
		}
		return e.Next()
	})
}

func applyRhythm(tep *core.Record, today string) error {
	tep.Set("title", strings.TrimSpace(tep.GetString("title")))
	days := tep.GetStringSlice("days")
	slices.SortFunc(days, func(a, b string) int { return slices.Index(weekdays, a) - slices.Index(weekdays, b) })
	tep.Set("days", days)

	rhythms, done := []rhythm{}, []string{}
	if tep.IsNew() {
		tep.Set("paused", false)
	} else {
		if err := tep.Original().UnmarshalJSONField("rhythms", &rhythms); err != nil {
			return err
		}
		source := tep.Original()
		if tep.GetBool("checking") {
			source = tep
		}
		if err := source.UnmarshalJSONField("done", &done); err != nil {
			return err
		}
	}
	if n := len(rhythms); n > 0 && rhythms[n-1].From == today {
		rhythms = rhythms[:n-1]
	}
	paused := tep.GetBool("paused")
	if n := len(rhythms); n == 0 || rhythms[n-1].Paused != paused || !slices.Equal(rhythms[n-1].Days, days) {
		rhythms = append(rhythms, rhythm{today, days, paused})
	}
	tep.Set("rhythms", rhythms)
	tep.Set("done", done)
	return nil
}

func checkTep(e *core.RequestEvent) error {
	var input struct {
		Day  string
		Done *bool
	}
	if err := e.BindBody(&input); err != nil {
		return e.BadRequestError("Invalid check.", err)
	}
	day, err := time.Parse(time.DateOnly, input.Day)
	if err != nil || input.Done == nil {
		return e.BadRequestError("Invalid check.", err)
	}
	var tep *core.Record
	err = e.App.RunInTransaction(func(tx core.App) error {
		var err error
		tep, err = owned(tx, "teps", e.Request.PathValue("id"), e.Auth.Id)
		if errors.Is(err, sql.ErrNoRows) {
			return e.NotFoundError("TEP not found.", nil)
		}
		if err != nil {
			return err
		}
		if input.Day != clock().In(berlin).Format(time.DateOnly) {
			return e.Error(http.StatusConflict, "This day is not today.", nil)
		}
		done := []string{}
		if err := tep.UnmarshalJSONField("done", &done); err != nil {
			return err
		}
		if slices.Contains(done, input.Day) == *input.Done {
			return nil
		}
		weekday := weekdays[(int(day.Weekday())+6)%7]
		if *input.Done && (tep.GetBool("paused") || !slices.Contains(tep.GetStringSlice("days"), weekday)) {
			return e.Error(http.StatusConflict, "Not due today.", nil)
		}
		if *input.Done {
			done = append(done, input.Day)
		} else {
			done = done[:len(done)-1]
		}
		tep.Set("checking", true)
		tep.Set("done", done)
		return tx.Save(tep)
	})
	if err != nil {
		return err
	}
	return e.JSON(http.StatusOK, map[string]any{"tep": tep})
}

type widgetTep struct {
	ID       string   `json:"id"`
	Title    string   `json:"title"`
	Days     []string `json:"days"`
	LastDone string   `json:"last_done"`
}

func widgetTeps(app core.App, owner string) ([]widgetTep, error) {
	records, err := app.FindRecordsByFilter("teps", "owner = {:owner} && paused = false", "created,id", 0, 0, map[string]any{"owner": owner})
	if err != nil {
		return nil, err
	}
	teps := []widgetTep{}
	for _, r := range records {
		done := []string{}
		if err := r.UnmarshalJSONField("done", &done); err != nil {
			return nil, err
		}
		last := ""
		if len(done) > 0 {
			last = done[len(done)-1]
		}
		teps = append(teps, widgetTep{r.Id, r.GetString("title"), r.GetStringSlice("days"), last})
	}
	return teps, nil
}
