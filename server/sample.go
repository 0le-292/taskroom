package main

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
	"github.com/spf13/cobra"
)

// Beispieldaten für die Abnahme. Aufruf im Container:
//
//	taskroom sample add <E-Mail>     legt Beispiel-Tasks und -Projekte an (wiederholbar, kein Doppel)
//	taskroom sample remove <E-Mail>  entfernt Beispiel-Tasks und leere Beispielprojekte
//
// Eine Beispiel-Task erkennt Taskroom nur an ihrer ID: Sie wird aus der ID des Nutzers und der
// Nummer des Beispiels berechnet. Titel zählen nicht, eine umbenannte Beispiel-Task bleibt ein
// Beispiel. Eigene Tasks des Nutzers haben zufällige IDs und werden deshalb nie entfernt.

// sampleTask beschreibt ein Beispiel: wo es nach dem Anlegen steht.
type sampleTask struct {
	title        string
	done         bool
	doneAge      time.Duration
	trash        bool
	projectKey   string
	availability string
	movingPlan   bool
	blockedBy    []string
	boardColumn  string
	offBoard     bool // only in the timeline
}

// sampleTasks sind Alltagsaufgaben mit deutschen Titeln, wie der Nutzer sie selbst erfasst.
// Reihenfolge ist fest: Die Position bestimmt die ID.
var sampleTasks = []sampleTask{
	{title: "Zahnarzttermin vereinbaren"},
	{title: "Fahrrad zur Inspektion bringen"},
	{title: "Geschenk für Mamas Geburtstag besorgen"},
	{title: "Router-Firmware aktualisieren"},
	{title: "Kündigungsfrist vom Fitnessstudio prüfen"},
	{title: "Mülltonnen rausstellen", done: true},
	{title: "Stromzähler ablesen", done: true},
	{title: "Alte Ladekabel aussortieren", trash: true},
	{title: "Grundriss für den Büroumbau prüfen", projectKey: "work"},
	{title: "Rückmeldung zum Umzug abwarten", projectKey: "personal", availability: "waiting"},
	{title: "Datensicherung testen", projectKey: "side_projects", availability: "snoozed"},
	{title: "Umzugskartons besorgen", projectKey: "personal"},
	{title: "Netzwerkplan zeichnen", projectKey: "side_projects"},
	{title: "Alte Telefonrechnung ablegen", done: true, doneAge: 10 * 24 * time.Hour},
	{title: "Wocheneinkauf erledigen"},
	{title: "Umzug planen", projectKey: "personal", movingPlan: true},
	{title: "Grundriss ausmessen", projectKey: "workshop"},
	{title: "Boden streichen", projectKey: "workshop", boardColumn: "Doing"},
	{title: "Inventarliste schreiben", projectKey: "workshop", boardColumn: "Review"},
	{title: "Zusage vom Elektriker", projectKey: "workshop", availability: "waiting"},
	{title: "Regale aussuchen", projectKey: "workshop", blockedBy: []string{"Grundriss ausmessen"}},
	{title: "Regale aufbauen", projectKey: "workshop", blockedBy: []string{"Regale aussuchen", "Boden streichen"}},
	{title: "Steckdosen prüfen", projectKey: "workshop", blockedBy: []string{"Zusage vom Elektriker"}},
	{title: "Werkbank aufstellen", projectKey: "workshop", blockedBy: []string{"Regale aufbauen", "Steckdosen prüfen"}},
	{title: "Lampen anbringen", projectKey: "workshop", availability: "snoozed", offBoard: true},
}

// Keep the original three keys stable now that two projects share an area.
var sampleProjects = []struct {
	key, area, name, color, symbol string
	hideProgress                   bool
}{
	{"work", "work", "Büroumbau", "blue", "lucide:building", false},
	{"personal", "personal", "Umzug", "green", "lucide:truck", false},
	{"side_projects", "side_projects", "Homelab", "violet", "lucide:server", true},
	{"workshop", "side_projects", "Werkstatt einrichten", "amber", "lucide:hammer", false},
}

func sampleProjectID(userID, key string) string {
	return sampleID(userID+":project:"+key, 0)
}

// sampleID berechnet die ID des n-ten Beispiels für einen Nutzer: 15 Zeichen aus 0-9 und a-f,
// passend zum ID-Format von PocketBase.
func sampleID(userID string, n int) string {
	sum := sha256.Sum256(fmt.Appendf(nil, "taskroom-sample:%s:%d", userID, n))
	return hex.EncodeToString(sum[:])[:core.DefaultIdLength]
}

func newSampleCommand(app core.App) *cobra.Command {
	command := &cobra.Command{
		Use:   "sample",
		Short: "Beispieldaten für die Abnahme anlegen oder entfernen",
	}
	command.AddCommand(&cobra.Command{
		Use:          "add <email>",
		Short:        "Beispiel-Tasks und -Projekte für den Nutzer anlegen (wiederholbar)",
		Args:         cobra.ExactArgs(1),
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, args []string) error {
			user, err := findUser(app, args[0])
			if err != nil {
				return err
			}
			created, err := addSampleTasks(app, user)
			if err != nil {
				return err
			}
			cmd.Printf("%d Beispiel-Tasks angelegt, %d waren schon da.\n", created, len(sampleTasks)-created)
			return nil
		},
	})
	command.AddCommand(&cobra.Command{
		Use:          "remove <email>",
		Short:        "Beispiel-Tasks und leere Beispielprojekte entfernen",
		Args:         cobra.ExactArgs(1),
		SilenceUsage: true,
		RunE: func(cmd *cobra.Command, args []string) error {
			user, err := findUser(app, args[0])
			if err != nil {
				return err
			}
			removed, err := removeSampleTasks(app, user)
			if err != nil {
				return err
			}
			cmd.Printf("%d Beispiel-Tasks entfernt. Eigene Tasks sind unverändert.\n", removed)
			return nil
		},
	})
	return command
}

func findUser(app core.App, email string) (*core.Record, error) {
	user, err := app.FindAuthRecordByEmail("users", email)
	if err != nil {
		return nil, fmt.Errorf("kein Nutzer mit der Adresse %q", email)
	}
	return user, nil
}

func addSampleProjects(app core.App, userID string) error {
	collection, err := app.FindCollectionByNameOrId("projects")
	if err != nil {
		return err
	}
	for _, sample := range sampleProjects {
		id := sampleProjectID(userID, sample.key)
		project, err := app.FindRecordById(collection, id)
		if err == nil {
			if project.GetString("owner") != userID || project.GetString("area") != sample.area {
				return errors.New("Beispiel-ID gehört zu einem anderen Projekt")
			}
			continue
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		project = core.NewRecord(collection)
		project.Id = id
		project.Set("owner", userID)
		project.Set("name", sample.name)
		project.Set("area", sample.area)
		project.Set("color", sample.color)
		project.Set("symbol", sample.symbol)
		project.Set("hide_progress", sample.hideProgress)
		if err := app.Save(project); err != nil {
			return err
		}
	}
	return nil
}

// addSampleTasks legt fehlende Beispiele an und meldet, wie viele neu sind. Vorhandene Beispiele
// bleiben, wie sie sind, auch wenn der Nutzer sie inzwischen geändert hat.
func addSampleTasks(app core.App, user *core.Record) (int, error) {
	created := 0
	err := app.RunInTransaction(func(tx core.App) error {
		if err := sampleTeps(tx, user.Id, false); err != nil {
			return err
		}
		if err := addSampleProjects(tx, user.Id); err != nil {
			return err
		}
		collection, err := tx.FindCollectionByNameOrId("tasks")
		if err != nil {
			return err
		}
		added := map[string]string{}
		for n, sample := range sampleTasks {
			id := sampleID(user.Id, n)
			_, err := tx.FindRecordById(collection, id)
			if err == nil {
				continue // schon da; so lassen, wie der Nutzer es geändert hat
			}
			if !errors.Is(err, sql.ErrNoRows) {
				return err
			}

			record := core.NewRecord(collection)
			record.Id = id
			record.Set("owner", user.Id)
			record.Set("title", sample.title)
			status := "open"
			if sample.done {
				status = "done"
			}
			record.Set("status", status)
			if sample.projectKey != "" {
				record.Set("project", sampleProjectID(user.Id, sample.projectKey))
			}
			availability := sample.availability
			if availability == "" {
				availability = "available"
			}
			record.Set("availability", availability)
			if availability == "snoozed" {
				record.Set("snooze_date", "tomorrow")
			}
			if sample.movingPlan {
				record.Set("note", "Schlüsselübergabe um 10 Uhr. Kartons nach Zimmern beschriften.")
				record.Set("due_date", "tomorrow")
			}
			// Die Zeitstempel setzt der Server (hooks.go), wie bei jeder anderen Task.
			if err := tx.Save(record); err != nil {
				return fmt.Errorf("Beispiel %q anlegen: %w", sample.title, err)
			}
			if sample.movingPlan {
				if err := addMovingPlan(tx, record); err != nil {
					return fmt.Errorf("Umzugsplan anlegen: %w", err)
				}
			}
			if sample.doneAge > 0 {
				// Nur beim Anlegen dieses Beispiels: Der normale Hook setzt Complete
				// auf jetzt und lässt gespeicherte Abschlusszeiten unverändert.
				record.Set("completed_at", record.GetDateTime("completed_at").Time().Add(-sample.doneAge))
				if err := tx.SaveNoValidate(record); err != nil {
					return fmt.Errorf("Abschlussdatum für Beispiel %q setzen: %w", sample.title, err)
				}
			}
			// Eine neue Task beginnt nie im Trash; deshalb in einem zweiten Schritt löschen.
			if sample.trash {
				record.Set("deleted_at", types.NowDateTime())
				if err := tx.Save(record); err != nil {
					return fmt.Errorf("Beispiel %q in den Trash: %w", sample.title, err)
				}
			}
			added[sample.title] = record.Id
			created++
		}
		if err := addSampleBlockers(tx, user.Id, added); err != nil {
			return err
		}
		if err := addSampleBoard(tx, user.Id); err != nil {
			return err
		}
		if err := addSampleMatrix(tx, user.Id); err != nil {
			return err
		}
		return addSampleTimeline(tx, user.Id, added)
	})
	return created, err
}

// Only connect newly created examples. Repeating sample add must respect
// moves and removals, even when a user has renamed the original tasks.
func addSampleBlockers(app core.App, owner string, added map[string]string) error {
	collection, err := app.FindCollectionByNameOrId("blockers")
	if err != nil {
		return err
	}
	created := types.NowDateTime()
	for _, sample := range sampleTasks {
		for _, blocker := range sample.blockedBy {
			if added[sample.title] == "" || added[blocker] == "" {
				continue
			}
			pair := core.NewRecord(collection)
			pair.Set("owner", owner)
			pair.Set("task", added[sample.title])
			pair.Set("blocker", added[blocker])
			// The oldest pair names the blocker in the row, so no two may
			// share a millisecond.
			pair.SetRaw("created", created)
			created = created.Add(time.Millisecond)
			if err := app.Save(pair); err != nil {
				return err
			}
		}
	}
	return nil
}

func addMovingPlan(app core.App, task *core.Record) error {
	items, err := app.FindCollectionByNameOrId("checklist_items")
	if err != nil {
		return err
	}
	for i, title := range []string{"Transporter reservieren", "Kartons packen", "Strom ummelden"} {
		item := core.NewRecord(items)
		item.Set("owner", task.GetString("owner"))
		item.Set("task", task.Id)
		item.Set("title", title)
		item.Set("done", i == 0)
		if err := app.Save(item); err != nil {
			return err
		}
	}
	updates, err := app.FindCollectionByNameOrId("progress_updates")
	if err != nil {
		return err
	}
	update := core.NewRecord(updates)
	update.Set("owner", task.GetString("owner"))
	update.Set("task", task.Id)
	update.Set("text", "Transporter ist reserviert. Abholung ab 8 Uhr.")
	return app.Save(update)
}

// removeSampleTasks entfernt die Beispiele dieses Nutzers endgültig und meldet die Anzahl.
func removeSampleTasks(app core.App, user *core.Record) (int, error) {
	removed := 0
	err := app.RunInTransaction(func(tx core.App) error {
		if err := sampleTeps(tx, user.Id, true); err != nil {
			return err
		}
		for n := range sampleTasks {
			record, err := tx.FindRecordById("tasks", sampleID(user.Id, n))
			if errors.Is(err, sql.ErrNoRows) {
				continue // schon entfernt oder nie angelegt
			}
			if err != nil {
				return err
			}
			// Doppelte Absicherung: nie die Task eines anderen Nutzers.
			if record.GetString("owner") != user.Id {
				return errors.New("Beispiel-ID gehört einem anderen Nutzer, nichts entfernt")
			}
			if err := tx.Delete(record); err != nil {
				return err
			}
			removed++
		}
		if err := removeEmptySampleBoard(tx, user.Id); err != nil {
			return err
		}
		for _, kind := range []projectTool{matrixTool, timelineTool} {
			tool, err := owned(tx, kind.collection, sampleID(user.Id+":"+kind.key, 0), user.Id)
			if errors.Is(err, sql.ErrNoRows) {
				continue
			}
			if err != nil {
				return err
			}
			count, err := tx.CountRecords(kind.content, dbx.HashExp{kind.key: tool.Id})
			if err != nil {
				return err
			}
			if count == 0 {
				if err := tx.Delete(tool); err != nil {
					return err
				}
			}
		}
		return removeEmptySampleProjects(tx, user.Id)
	})
	if err != nil {
		return 0, err
	}
	return removed, nil
}

func removeEmptySampleProjects(app core.App, userID string) error {
	for _, sample := range sampleProjects {
		id := sampleProjectID(userID, sample.key)
		project, err := app.FindRecordById("projects", id)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return err
		}
		if project.GetString("owner") != userID {
			return errors.New("Beispielprojekt gehört einem anderen Nutzer")
		}
		count, err := app.CountRecords("tasks", dbx.HashExp{"project": id})
		if err != nil {
			return err
		}
		if count != 0 {
			continue
		}
		// Deleting the project would also delete the user's own tools.
		tools := int64(0)
		for _, collection := range []string{"boards", "matrices", "timelines"} {
			count, err := app.CountRecords(collection, dbx.HashExp{"project": id})
			if err != nil {
				return err
			}
			tools += count
		}
		if tools == 0 {
			if err := app.Delete(project); err != nil {
				return err
			}
		}
	}
	return nil
}

var sampleColumns = []struct{ name, sets string }{
	{"To do", ""}, {"Doing", "in_progress"}, {"Review", ""}, {"Waiting", "waiting"}, {"Done", "done"},
}

func removeEmptySampleBoard(app core.App, owner string) error {
	board, err := app.FindRecordById("boards", sampleID(owner+":board", 0))
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if board.GetString("owner") != owner || board.GetString("project") != sampleProjectID(owner, "workshop") {
		return errors.New("Beispiel-ID gehört zu einem anderen Board")
	}
	cards, err := app.CountRecords("cards", dbx.HashExp{"board": board.Id})
	if err != nil || cards != 0 {
		return err
	}
	columns, err := orderedRecords(app, "columns", board.Id)
	if err != nil {
		return err
	}
	original := make(map[string]bool, len(sampleColumns))
	for i := range sampleColumns {
		original[sampleID(owner+":column", i)] = true
	}
	for _, column := range columns {
		if !original[column.Id] {
			return nil // Keep any columns the user added.
		}
	}
	return app.Delete(board)
}

// Seed missing boards for existing M5 workshops, leaving existing boards alone.
func addSampleBoard(app core.App, owner string) error {
	project := sampleProjectID(owner, "workshop")
	id := sampleID(owner+":board", 0)
	if _, err := app.FindRecordById("boards", id); err == nil {
		return nil
	} else if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	_, err := boardRecord(app, "boards", id, owner, dbx.Params{"project": project, "name": "Umbau"})
	if err != nil {
		return err
	}
	columns := map[string]string{}
	for i, column := range sampleColumns {
		cid := sampleID(owner+":column", i)
		_, err := boardRecord(app, "columns", cid, owner, dbx.Params{"board": id, "name": column.name, "sets": column.sets, "position": i + 1})
		if err != nil {
			return err
		}
		columns[column.name] = cid
	}
	for n, sample := range sampleTasks {
		if sample.projectKey != "workshop" || sample.offBoard {
			continue
		}
		task, err := owned(app, "tasks", sampleID(owner, n), owner)
		if err != nil {
			return err
		}
		if task.GetString("project") != project || !task.GetDateTime("deleted_at").IsZero() {
			continue
		}
		place := sample.boardColumn
		if place == "" {
			place = "To do"
		}
		_, err = boardRecord(app, "cards", sampleID(owner+":card", n), owner, dbx.Params{
			"board": id, "task": task.Id, "column": columns[place], "position": n + 1,
		})
		if err != nil {
			return err
		}
	}
	return nil
}

func sampleTeps(app core.App, owner string, remove bool) error {
	c, err := app.FindCollectionByNameOrId("teps")
	if err != nil {
		return err
	}
	today := clock().In(berlin)
	for n, title := range []string{"10 Minuten lesen", "Dehnen", "Schreibtisch aufräumen"} {
		id := sampleProjectID(owner, fmt.Sprintf("tep%d", n))
		r, err := app.FindRecordById(c, id)
		if err == nil {
			if remove && r.GetString("owner") == owner {
				if err := app.Delete(r); err != nil {
					return err
				}
			}
			continue
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		if remove {
			continue
		}
		r = core.NewRecord(c)
		r.Id = id
		days := tepDays
		if n == 1 {
			days = []string{"mon", "thu"}
		}
		paused := n == 2
		history := []tepRhythm{{today.AddDate(0, 0, -83).Format(time.DateOnly), days, false}}
		if paused {
			history = append(history, tepRhythm{today.AddDate(0, 0, -5).Format(time.DateOnly), days, true})
		}
		done := []string{}
		for i := 83; i > 0; i-- {
			date := today.AddDate(0, 0, -i)
			if (!paused || i > 5) && i%4 != 0 && slices.Contains(days, tepWeekday(date)) {
				done = append(done, date.Format(time.DateOnly))
			}
		}
		r.Set("title", title)
		r.Set("owner", owner)
		r.Set("days", days)
		r.Set("paused", paused)
		r.Set("rhythms", history)
		r.Set("done", done)
		if err := app.Save(r); err != nil {
			return err
		}
	}
	return nil
}

// needsSampleTool is false once the sample tool exists or the user has deleted it.
func needsSampleTool(app core.App, kind projectTool, id string) (bool, error) {
	if _, err := app.FindRecordById(kind.collection, id); !errors.Is(err, sql.ErrNoRows) {
		return false, err
	}
	if _, err := kind.deleted(app, id); !errors.Is(err, sql.ErrNoRows) {
		return false, err
	}
	return true, nil
}

func addSampleMatrix(app core.App, owner string) error {
	id := sampleID(owner+":matrix", 0)
	project := sampleProjectID(owner, "workshop")
	if needed, err := needsSampleTool(app, matrixTool, id); err != nil || !needed {
		return err
	}
	if _, err := boardRecord(app, "matrices", id, owner, dbx.Params{"project": project, "name": "Prioritäten"}); err != nil {
		return err
	}
	places := map[string]string{
		"Grundriss ausmessen":     "do_first",
		"Boden streichen":         "do_first",
		"Regale aussuchen":        "plan",
		"Regale aufbauen":         "plan",
		"Inventarliste schreiben": "squeeze_in",
		"Werkbank aufstellen":     "maybe_never",
	}
	for n, sample := range sampleTasks {
		quadrant, ok := places[sample.title]
		if !ok || sample.projectKey != "workshop" {
			continue
		}
		task, err := owned(app, "tasks", sampleID(owner, n), owner)
		if err != nil {
			return err
		}
		if task.GetString("project") != project || !task.GetDateTime("deleted_at").IsZero() {
			continue
		}
		if _, err := boardRecord(app, "matrix_cards", sampleID(owner+":matrix-card", n), owner, dbx.Params{"matrix": id, "task": task.Id, "quadrant": quadrant, "position": n + 1}); err != nil {
			return err
		}
	}
	return nil
}

// Periods around today, as days from today. The planned task stays Snoozed until its first day.
var samplePeriods = map[string][2]int{
	"Grundriss ausmessen": {-5, -2},
	"Boden streichen":     {-1, 2},
	"Regale aussuchen":    {3, 4},
	"Regale aufbauen":     {7, 9},
	"Lampen anbringen":    {10, 12},
}

func addSampleTimeline(app core.App, owner string, added map[string]string) error {
	id := sampleID(owner+":timeline", 0)
	project := sampleProjectID(owner, "workshop")
	if needed, err := needsSampleTool(app, timelineTool, id); err != nil || !needed {
		return err
	}
	// The user may already have a timeline here, and a project has only one.
	if err := timelineTool.makeRoom(app, project); errors.Is(err, errToolConflict) {
		return nil
	} else if err != nil {
		return err
	}
	if _, err := boardRecord(app, "timelines", id, owner, dbx.Params{"project": project, "name": "Timeline"}); err != nil {
		return err
	}
	today := clock().In(berlin)
	day := func(n int) string { return today.AddDate(0, 0, n).Format(time.DateOnly) }
	for n, sample := range sampleTasks {
		days, ok := samplePeriods[sample.title]
		if !ok {
			continue
		}
		task, err := owned(app, "tasks", sampleID(owner, n), owner)
		if err != nil {
			return err
		}
		if task.GetString("project") != project || !task.GetDateTime("deleted_at").IsZero() {
			continue
		}
		// Planning moves the snooze date to the start. In an older sample the user has chosen it.
		if added[sample.title] == "" && task.GetString("availability") == "snoozed" {
			continue
		}
		if err := planTask(app, nil, task, id, periodDays{day(days[0]), day(days[1])}); err != nil {
			return err
		}
	}
	return nil
}
