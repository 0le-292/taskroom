package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

// WEGWERF-CODE (Probe zu #75): zeigt nur, dass die Tests aus M6.1 erfüllbar sind.

func registerBoardHooks(app core.App) {
	app.OnServe().BindFunc(func(e *core.ServeEvent) error {
		auth := apis.RequireAuth("users")
		e.Router.POST("/api/taskroom/boards", createBoard).Bind(auth)
		e.Router.POST("/api/taskroom/columns/{id}/move", moveColumn).Bind(auth)
		e.Router.POST("/api/taskroom/cards", addCard).Bind(auth)
		e.Router.POST("/api/taskroom/cards/{id}/move", moveCard).Bind(auth)
		e.Router.POST("/api/taskroom/cards/{id}/undo-move", undoCardMove).Bind(auth)
		return e.Next()
	})

	app.OnRecordUpdateRequest("boards", "columns").BindFunc(patchCurrentRecord)
	app.OnRecordCreate("columns").BindFunc(inTransaction)
	app.OnRecordUpdate("columns").BindFunc(inTransaction)
	app.OnRecordDelete("columns").BindFunc(inTransaction)

	app.OnRecordValidate("boards").BindFunc(func(e *core.RecordEvent) error {
		e.Record.Set("name", strings.TrimSpace(e.Record.GetString("name")))
		project, err := e.App.FindRecordById("projects", e.Record.GetString("project"))
		if err != nil || project.GetString("owner") != e.Record.GetString("owner") {
			return errors.New("invalid project")
		}
		return e.Next()
	})
	app.OnRecordValidate("columns").BindFunc(validateColumn)
	app.OnRecordDeleteRequest("columns").BindFunc(func(e *core.RecordRequestEvent) error {
		app := e.App
		defer func() { e.App = app }()
		return app.RunInTransaction(func(tx core.App) error {
			current, err := tx.FindRecordById("columns", e.Record.Id)
			if err != nil {
				return e.NotFoundError("Column not found.", err)
			}
			if current.GetString("sets") == "done" {
				return e.BadRequestError("Done stays.", nil)
			}
			if err := rehome(tx, current); err != nil {
				return e.BadRequestError("Column cannot be deleted.", err)
			}
			e.App = tx
			e.Record = current
			return e.Next()
		})
	})

	app.OnRecordUpdateExecute("tasks").BindFunc(func(e *core.RecordEvent) error {
		if e.Record.Original().GetString("project") != e.Record.GetString("project") {
			cards, err := e.App.FindAllRecords("cards", dbx.HashExp{"task": e.Record.Id})
			if err != nil {
				return err
			}
			for _, card := range cards {
				if err := e.App.Delete(card); err != nil {
					return err
				}
			}
		}
		return e.Next()
	})
}

func plain(column *core.Record) bool {
	sets := column.GetString("sets")
	return sets == "" || sets == "in_progress"
}

func inOrder(app core.App, collection, board string) ([]*core.Record, error) {
	return app.FindRecordsByFilter(collection, "board = {:board}", "position", 0, 0, dbx.Params{"board": board})
}

// renumber schreibt nur geänderte Stellen.
func renumber(app core.App, list []*core.Record) error {
	for i, r := range list {
		if r.GetFloat("position") == float64(i+1) && !r.IsNew() {
			continue
		}
		r.Set("position", i+1)
		if err := app.SaveNoValidate(r); err != nil {
			return err
		}
	}
	return nil
}

func validateColumn(e *core.RecordEvent) error {
	c := e.Record
	c.Set("name", strings.TrimSpace(c.GetString("name")))
	board, err := e.App.FindRecordById("boards", c.GetString("board"))
	if err != nil || board.GetString("owner") != c.GetString("owner") {
		return errors.New("invalid board")
	}
	columns, err := inOrder(e.App, "columns", board.Id)
	if err != nil {
		return err
	}
	if c.IsNew() {
		if c.GetString("sets") == "done" {
			return errors.New("only one Done")
		}
		if len(columns) == 0 {
			return errors.New("board without columns")
		}
		done := columns[len(columns)-1]
		c.Set("position", done.GetFloat("position"))
		done.Set("position", done.GetFloat("position")+1)
		if err := e.App.SaveNoValidate(done); err != nil {
			return err
		}
		return e.Next()
	}
	old := c.Original()
	was, sets := old.GetString("sets"), c.GetString("sets")
	c.Set("position", old.GetFloat("position"))
	if was == sets {
		return e.Next()
	}
	if was == "done" || sets == "done" {
		return errors.New("Done cannot change")
	}
	if was == "waiting" || sets == "waiting" {
		shown, err := shownIn(e.App, old)
		if err != nil {
			return err
		}
		if shown {
			return errors.New("only while empty")
		}
	}
	if sets == "waiting" {
		if err := rehome(e.App, old); err != nil {
			return err
		}
	}
	return e.Next()
}

func shownIn(app core.App, column *core.Record) (bool, error) {
	cards, err := inOrder(app, "cards", column.GetString("board"))
	if err != nil {
		return false, err
	}
	columns, err := inOrder(app, "columns", column.GetString("board"))
	if err != nil {
		return false, err
	}
	for _, card := range cards {
		task, err := app.FindRecordById("tasks", card.GetString("task"))
		if err != nil {
			return false, err
		}
		if task.GetDateTime("deleted_at").IsZero() && shownColumn(columns, card, task) == column.Id {
			return true, nil
		}
	}
	return false, nil
}

func shownColumn(columns []*core.Record, card, task *core.Record) string {
	want := ""
	if task.GetString("status") == "done" {
		want = "done"
	} else if task.GetString("availability") == "waiting" {
		want = "waiting"
	}
	for _, c := range columns {
		if want != "" && c.GetString("sets") == want {
			return c.Id
		}
	}
	return card.GetString("column")
}

// rehome legt die Karten einer Spalte in die nächste daneben, die Karten aufnimmt.
func rehome(app core.App, column *core.Record) error {
	columns, err := inOrder(app, "columns", column.GetString("board"))
	if err != nil {
		return err
	}
	at := slices.IndexFunc(columns, func(c *core.Record) bool { return c.Id == column.Id })
	next := ""
	for distance := 1; distance < len(columns) && next == ""; distance++ {
		for _, i := range []int{at - distance, at + distance} {
			if next == "" && i >= 0 && i < len(columns) && plain(columns[i]) {
				next = columns[i].Id
			}
		}
	}
	if next == "" {
		return errors.New("needs another column")
	}
	cards, err := inOrder(app, "cards", column.GetString("board"))
	if err != nil {
		return err
	}
	for _, card := range cards {
		if card.GetString("column") == column.Id {
			card.Set("column", next)
			if err := app.SaveNoValidate(card); err != nil {
				return err
			}
		}
	}
	return nil
}

// own liest einen Datensatz des angemeldeten Nutzers.
func own(e *core.RequestEvent, app core.App, collection, id string) (*core.Record, error) {
	r, err := app.FindRecordById(collection, id)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && r.GetString("owner") != e.Auth.Id) {
		return nil, e.NotFoundError("Not found.", nil)
	}
	return r, err
}

func createBoard(e *core.RequestEvent) error {
	var body struct {
		ID      string   `json:"id"`
		Project string   `json:"project"`
		Name    string   `json:"name"`
		Columns []string `json:"columns"`
	}
	if err := e.BindBody(&body); err != nil {
		return e.BadRequestError("Invalid board.", err)
	}
	if len(body.Columns) != 3 {
		return e.BadRequestError("Expected three columns.", nil)
	}
	var board *core.Record
	var columns []*core.Record
	err := e.App.RunInTransaction(func(tx core.App) error {
		existing, err := tx.FindRecordById("boards", body.ID)
		if err == nil {
			if existing.GetString("owner") != e.Auth.Id || existing.GetString("project") != body.Project {
				return e.BadRequestError("The id is taken.", nil)
			}
			board = existing
			columns, err = inOrder(tx, "columns", board.Id)
			return err
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		collection, err := tx.FindCachedCollectionByNameOrId("boards")
		if err != nil {
			return err
		}
		board = core.NewRecord(collection)
		board.Id = body.ID
		board.Set("owner", e.Auth.Id)
		board.Set("project", body.Project)
		board.Set("name", body.Name)
		if err := tx.Save(board); err != nil {
			return e.BadRequestError("Invalid board.", err)
		}
		collection, err = tx.FindCachedCollectionByNameOrId("columns")
		if err != nil {
			return err
		}
		for i, sets := range []string{"", "in_progress", "done"} {
			name := strings.TrimSpace(body.Columns[i])
			if name == "" || len([]rune(name)) > 60 {
				return e.BadRequestError("Invalid column.", nil)
			}
			c := core.NewRecord(collection)
			c.Set("owner", e.Auth.Id)
			c.Set("board", board.Id)
			c.Set("name", name)
			c.Set("sets", sets)
			c.Set("position", i+1)
			if err := tx.SaveNoValidate(c); err != nil {
				return err
			}
			columns = append(columns, c)
		}
		return nil
	})
	if err != nil {
		return err
	}
	return e.JSON(http.StatusOK, map[string]any{"board": board, "columns": columns})
}

func moveColumn(e *core.RequestEvent) error {
	var body struct {
		Before string `json:"before"`
	}
	if err := e.BindBody(&body); err != nil {
		return e.BadRequestError("Invalid move.", err)
	}
	var columns []*core.Record
	err := e.App.RunInTransaction(func(tx core.App) error {
		column, err := own(e, tx, "columns", e.Request.PathValue("id"))
		if err != nil {
			return err
		}
		if column.GetString("sets") == "done" {
			return e.BadRequestError("Done stays last.", nil)
		}
		columns, err = inOrder(tx, "columns", column.GetString("board"))
		if err != nil {
			return err
		}
		columns = placeBefore(columns, column, body.Before, len(columns)-2)
		return renumber(tx, columns)
	})
	if err != nil {
		return err
	}
	return e.JSON(http.StatusOK, map[string]any{"columns": columns})
}

// placeBefore nimmt r aus der Liste und setzt es vor before, sonst an die Stelle fallback.
func placeBefore(list []*core.Record, r *core.Record, before string, fallback int) []*core.Record {
	list = slices.DeleteFunc(list, func(x *core.Record) bool { return x.Id == r.Id })
	at := slices.IndexFunc(list, func(x *core.Record) bool { return x.Id == before })
	if at < 0 {
		at = fallback
	}
	return slices.Insert(list, at, r)
}

func addCard(e *core.RequestEvent) error {
	var body struct {
		ID     string `json:"id"`
		Task   string `json:"task"`
		Column string `json:"column"`
		Before string `json:"before"`
	}
	if err := e.BindBody(&body); err != nil {
		return e.BadRequestError("Invalid card.", err)
	}
	var task *core.Record
	var cards []*core.Record
	err := e.App.RunInTransaction(func(tx core.App) error {
		var err error
		task, err = own(e, tx, "tasks", body.Task)
		if err != nil {
			return err
		}
		if existing, err := tx.FindRecordById("cards", body.ID); err == nil {
			if existing.GetString("task") != task.Id {
				return e.BadRequestError("The id is taken.", nil)
			}
			cards, err = inOrder(tx, "cards", existing.GetString("board"))
			return err
		}
		column, err := own(e, tx, "columns", body.Column)
		if err != nil {
			return err
		}
		board, err := own(e, tx, "boards", column.GetString("board"))
		if err != nil {
			return err
		}
		if column.GetString("sets") == "done" {
			return e.BadRequestError("Complete the task instead.", nil)
		}
		if !task.GetDateTime("deleted_at").IsZero() {
			return e.BadRequestError("Task lies in the Trash.", nil)
		}
		project := task.GetString("project")
		if project != "" && project != board.GetString("project") {
			return e.BadRequestError("The task belongs to another project.", nil)
		}
		waits := column.GetString("sets") == "waiting" && task.GetString("availability") != "waiting"
		if project == "" || waits {
			task.Set("project", board.GetString("project"))
			if waits {
				task.Set("availability", "waiting")
			}
			if err := tx.Save(task); err != nil {
				return err
			}
		}
		cards, err = inOrder(tx, "cards", board.Id)
		if err != nil {
			return err
		}
		if slices.ContainsFunc(cards, func(c *core.Record) bool { return c.GetString("task") == task.Id }) {
			return e.BadRequestError("Already on this board.", nil)
		}
		if !plain(column) {
			columns, err := inOrder(tx, "columns", board.Id)
			if err != nil {
				return err
			}
			column = columns[slices.IndexFunc(columns, plain)]
		}
		collection, err := tx.FindCachedCollectionByNameOrId("cards")
		if err != nil {
			return err
		}
		card := core.NewRecord(collection)
		card.Id = body.ID
		card.Set("owner", e.Auth.Id)
		card.Set("board", board.Id)
		card.Set("task", task.Id)
		card.Set("column", column.Id)
		cards = placeBefore(cards, card, body.Before, len(cards))
		return renumber(tx, cards)
	})
	if err != nil {
		return err
	}
	return e.JSON(http.StatusOK, map[string]any{"task": task, "cards": cards})
}

type taskPlace struct {
	Status       string `json:"status"`
	Availability string `json:"availability"`
	SnoozeDate   string `json:"snooze_date"`
	TodayMark    string `json:"today_mark"`
	InboxAt      string `json:"inbox_at"`
}

func placeOfTask(task *core.Record) taskPlace {
	return taskPlace{
		task.GetString("status"), task.GetString("availability"), task.GetString("snooze_date"),
		task.GetString("today_mark"), task.GetDateTime("inbox_at").String(),
	}
}

type moveUndo struct {
	Before taskPlace `json:"before"`
	After  taskPlace `json:"after"`
}

func moveCard(e *core.RequestEvent) error {
	var body struct {
		Column string  `json:"column"`
		Before *string `json:"before"`
	}
	if err := e.BindBody(&body); err != nil {
		return e.BadRequestError("Invalid move.", err)
	}
	var task *core.Record
	var cards []*core.Record
	var undo *moveUndo
	err := e.App.RunInTransaction(func(tx core.App) error {
		card, err := own(e, tx, "cards", e.Request.PathValue("id"))
		if err != nil {
			return err
		}
		columns, err := inOrder(tx, "columns", card.GetString("board"))
		if err != nil {
			return err
		}
		at := slices.IndexFunc(columns, func(c *core.Record) bool { return c.Id == body.Column })
		if at < 0 {
			return e.BadRequestError("Invalid column.", nil)
		}
		column := columns[at]
		task, err = own(e, tx, "tasks", card.GetString("task"))
		if err != nil {
			return err
		}
		if !task.GetDateTime("deleted_at").IsZero() {
			return e.BadRequestError("The task is in the Trash.", nil)
		}
		from := shownColumn(columns, card, task)
		if column.GetString("sets") == "waiting" && from != column.Id && body.Before != nil {
			return e.BadRequestError("Enter Waiting without a place.", nil)
		}
		before := placeOfTask(task)
		hasWaiting := slices.ContainsFunc(columns, func(c *core.Record) bool { return c.GetString("sets") == "waiting" })
		if from != column.Id {
			status, availability := "open", task.GetString("availability")
			switch {
			case column.GetString("sets") == "done":
				status = "done"
			case column.GetString("sets") == "waiting":
				availability = "waiting"
			case availability == "waiting" && hasWaiting:
				availability = "available"
			}
			if status != before.Status || availability != before.Availability {
				task.Set("status", status)
				task.Set("availability", availability)
				if err := tx.Save(task); err != nil {
					return err
				}
				if !plain(column) {
					undo = &moveUndo{before, placeOfTask(task)}
				}
			}
		}
		cards, err = inOrder(tx, "cards", card.GetString("board"))
		if err != nil {
			return err
		}
		if column.GetString("sets") == "done" || (column.GetString("sets") == "waiting" && from != column.Id) {
			return nil
		}
		if body.Before == nil {
			if from == column.Id {
				return nil
			}
			body.Before = new(string)
		}
		if plain(column) && card.GetString("column") != column.Id {
			card.Set("column", column.Id)
			if err := tx.SaveNoValidate(card); err != nil {
				return err
			}
		}
		cards = placeBefore(cards, card, *body.Before, len(cards)-1)
		return renumber(tx, cards)
	})
	if err != nil {
		return err
	}
	return e.JSON(http.StatusOK, map[string]any{"task": task, "cards": cards, "undo": undo})
}

func undoCardMove(e *core.RequestEvent) error {
	var body struct {
		Undo json.RawMessage `json:"undo"`
	}
	if err := e.BindBody(&body); err != nil {
		return e.BadRequestError("Invalid undo.", err)
	}
	var undo moveUndo
	if err := json.Unmarshal(body.Undo, &undo); err != nil || undo.Before.Status == "" || undo.After.Status == "" {
		return e.BadRequestError("Invalid undo.", err)
	}
	var task *core.Record
	applied := false
	err := e.App.RunInTransaction(func(tx core.App) error {
		card, err := own(e, tx, "cards", e.Request.PathValue("id"))
		if err != nil {
			return err
		}
		task, err = own(e, tx, "tasks", card.GetString("task"))
		if err != nil {
			return err
		}
		now := placeOfTask(task)
		now.TodayMark, undo.After.TodayMark = "", ""
		if now != undo.After || !task.GetDateTime("deleted_at").IsZero() {
			return nil
		}
		task.Set("undoMove", true)
		task.Set("status", undo.Before.Status)
		task.Set("availability", undo.Before.Availability)
		task.Set("snooze_date", undo.Before.SnoozeDate)
		task.Set("today_mark", undo.Before.TodayMark)
		applied = true
		return tx.Save(task)
	})
	if err != nil {
		return err
	}
	return e.JSON(http.StatusOK, map[string]any{"task": task, "applied": applied})
}

var _ = types.NowDateTime
