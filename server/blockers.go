package main

import (
	"errors"
	"os"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

var mutant = os.Getenv("MUTANT")

func isOpenTask(r *core.Record) bool {
	return r.GetString("status") == "open" && r.GetDateTime("deleted_at").IsZero()
}

func registerBlockerHooks(app core.App) {
	if mutant != "check-outside-tx" {
		app.OnRecordCreate("blockers").BindFunc(inTransaction)
	}
	app.OnRecordDelete("blockers").BindFunc(inTransaction)

	app.OnRecordValidate("blockers").BindFunc(func(e *core.RecordEvent) error {
		r := e.Record
		task, err := e.App.FindRecordById("tasks", r.GetString("task"))
		if err != nil {
			return errors.New("invalid task")
		}
		blocker, err := e.App.FindRecordById("tasks", r.GetString("blocker"))
		if err != nil {
			return errors.New("invalid blocker")
		}
		owner := r.GetString("owner")
		if mutant != "no-owner-check" && (task.GetString("owner") != owner || blocker.GetString("owner") != owner) {
			return errors.New("invalid owner")
		}
		p := task.GetString("project")
		if mutant != "no-project-check" && p != blocker.GetString("project") {
			return errors.New("different projects")
		}
		if mutant != "no-project-ok" && p == "" {
			return errors.New("no project")
		}
		where := ""
		if mutant == "loop-ignores-done" {
			where = " JOIN tasks t ON t.id = b.task AND t.status = 'open'"
		}
		if mutant == "loop-ignores-trash" {
			where = " JOIN tasks t ON t.id = b.task AND t.deleted_at = ''"
		}
		q := `WITH RECURSIVE up(id) AS (SELECT {:blocker} UNION SELECT b.blocker FROM blockers b JOIN up ON b.task = up.id` + where + `)
			SELECT count(*) FROM up WHERE id = {:task}`
		if mutant == "loop-two-steps" {
			q = `SELECT ({:blocker} = {:task}) + (SELECT count(*) FROM blockers WHERE task = {:blocker} AND blocker = {:task})`
		}
		var n int
		if err := e.App.DB().NewQuery(q).Bind(dbx.Params{"blocker": blocker.Id, "task": task.Id}).Row(&n); err != nil {
			return err
		}
		if n > 0 && !(mutant == "self" && task.Id == blocker.Id) {
			return errors.New("loop")
		}
		return e.Next()
	})

	app.OnRecordDeleteExecute("blockers").BindFunc(func(e *core.RecordEvent) error {
		blocker, err := e.App.FindRecordById("tasks", e.Record.GetString("blocker"))
		if err := e.Next(); err != nil {
			return err
		}
		if mutant == "no-free-on-unlink" {
			return nil
		}
		if mutant != "free-without-change" && (err != nil || !isOpenTask(blocker)) {
			return nil
		}
		return freeTask(e.App, e.Record.GetString("task"))
	})

	app.OnRecordUpdate("tasks").BindFunc(func(e *core.RecordEvent) error {
		r, old := e.Record, e.Record.Original()
		wasOpen := isOpenTask(old)
		if project := r.GetString("project"); project != old.GetString("project") && mutant != "move-keeps" {
			before, err := openBlockers(e.App, r.Id)
			if err != nil {
				return err
			}
			filter := "task = {:id} || blocker = {:id}"
			if mutant == "move-one-direction" {
				filter = "task = {:id}"
			}
			links, err := e.App.FindRecordsByFilter("blockers", filter, "", 0, 0, dbx.Params{"id": r.Id})
			if err != nil {
				return err
			}
			for _, link := range links {
				other := link.GetString("task")
				if other == r.Id {
					other = link.GetString("blocker")
				}
				o, err := e.App.FindRecordById("tasks", other)
				if err != nil {
					return err
				}
				if project != "" && o.GetString("project") == project && mutant != "move-removes-all" {
					continue
				}
				if err := e.App.Delete(link); err != nil {
					return err
				}
			}
			after, err := openBlockers(e.App, r.Id)
			if err != nil {
				return err
			}
			available := isOpenTask(r) && r.GetString("availability") == "available"
			if (before > 0 && after == 0 && available && mutant != "move-self-not-freed") || mutant == "move-always-frees" {
				r.Set("freed", true)
			}
		}
		if err := e.Next(); err != nil {
			return err
		}
		freed := wasOpen && !isOpenTask(r)
		switch mutant {
		case "no-free-on-trash":
			freed = wasOpen && r.GetString("status") == "done"
		case "free-without-change":
			freed = !isOpenTask(r)
		case "waiting-does-not-block":
			freed = freed || (r.GetString("availability") != "available" && old.GetString("availability") == "available")
		case "no-free":
			freed = false
		}
		if !freed {
			return nil
		}
		links, err := e.App.FindRecordsByFilter("blockers", "blocker = {:id}", "", 0, 0, dbx.Params{"id": r.Id})
		if err != nil {
			return err
		}
		for _, link := range links {
			if mutant == "complete-removes-links" {
				if err := e.App.Delete(link); err != nil {
					return err
				}
			}
			if err := freeTask(e.App, link.GetString("task")); err != nil {
				return err
			}
		}
		return nil
	})
}

func openBlockers(app core.App, task string) (int, error) {
	var n int
	extra := ""
	if mutant == "waiting-does-not-block" {
		extra = " AND t.availability = 'available'"
	}
	err := app.DB().NewQuery(`SELECT count(*) FROM blockers b JOIN tasks t ON t.id = b.blocker
		WHERE b.task = {:id} AND t.status = 'open' AND t.deleted_at = ''` + extra).Bind(dbx.Params{"id": task}).Row(&n)
	return n, err
}

func freeTask(app core.App, id string) error {
	task, err := app.FindRecordById("tasks", id)
	if err != nil {
		return nil
	}
	if mutant != "free-touches-others" && (!isOpenTask(task) || task.GetString("availability") != "available") {
		return nil
	}
	n, err := openBlockers(app, id)
	if err != nil {
		return err
	}
	if mutant == "remaining-only-available" {
		if err := app.DB().NewQuery(`SELECT count(*) FROM blockers b JOIN tasks t ON t.id = b.blocker
			WHERE b.task = {:id} AND t.status = 'open' AND t.deleted_at = '' AND t.availability = 'available'`).Bind(dbx.Params{"id": id}).Row(&n); err != nil {
			return err
		}
	}
	if n > 0 && mutant != "free-ignores-other-blockers" {
		return nil
	}
	if mutant == "free-clears-star" {
		task.Set("today_mark", "")
	}
	task.Set("freed", true)
	return app.Save(task)
}
