package main

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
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
	projectArea  string
	availability string
	movingPlan   bool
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
	{title: "Grundriss für den Büroumbau prüfen", projectArea: "work"},
	{title: "Rückmeldung zum Umzug abwarten", projectArea: "personal", availability: "waiting"},
	{title: "Datensicherung testen", projectArea: "side_projects", availability: "snoozed"},
	{title: "Umzugskartons besorgen", projectArea: "personal"},
	{title: "Netzwerkplan zeichnen", projectArea: "side_projects"},
	{title: "Alte Telefonrechnung ablegen", done: true, doneAge: 10 * 24 * time.Hour},
	{title: "Wocheneinkauf erledigen"},
	{title: "Umzug planen", projectArea: "personal", movingPlan: true},
}

var sampleProjects = []struct{ area, name string }{
	{"work", "Büroumbau"},
	{"personal", "Umzug"},
	{"side_projects", "Homelab"},
}

func sampleProjectID(userID, area string) string {
	return sampleID(userID+":project:"+area, 0)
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
		id := sampleProjectID(userID, sample.area)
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
		if err := addSampleProjects(tx, user.Id); err != nil {
			return err
		}
		collection, err := tx.FindCollectionByNameOrId("tasks")
		if err != nil {
			return err
		}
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
			if sample.projectArea != "" {
				record.Set("project", sampleProjectID(user.Id, sample.projectArea))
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
			created++
		}
		return nil
	})
	return created, err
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
		return removeEmptySampleProjects(tx, user.Id)
	})
	if err != nil {
		return 0, err
	}
	return removed, nil
}

func removeEmptySampleProjects(app core.App, userID string) error {
	for _, sample := range sampleProjects {
		id := sampleProjectID(userID, sample.area)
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
		if count == 0 {
			if err := app.Delete(project); err != nil {
				return err
			}
		}
	}
	return nil
}
