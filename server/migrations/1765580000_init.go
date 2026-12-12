// Package migrations enthaelt das Datenmodell von Taskroom. Schemaaenderungen entstehen nur hier,
// nie ueber die PocketBase-Oberflaeche.
package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

// Anmeldedauer: 14 Tage ab der letzten Erneuerung (Spec M1, User Story 2).
const authTokenDuration = 14 * 24 * 3600

// Regeln der Collection tasks (Spec M1, Abschnitt "Zugriff").
const (
	// Lesen nur eigener Tasks; anonym nichts.
	tasksReadRule = `@request.auth.id != "" && owner = @request.auth.id`
	// Anlegen nur fuer sich selbst.
	tasksCreateRule = `@request.auth.id != "" && @request.auth.collectionName = "users" && @request.body.owner = @request.auth.id`
	// Aendern nur eigener Tasks; owner ist nach dem Anlegen unveraenderlich.
	tasksUpdateRule = `@request.auth.id != "" && owner = @request.auth.id && @request.body.owner:changed = false`
)

func init() {
	m.Register(func(app core.App) error {
		if err := configureUsers(app); err != nil {
			return err
		}
		return createTasks(app)
	}, func(app core.App) error {
		tasks, err := app.FindCollectionByNameOrId("tasks")
		if err != nil {
			return err
		}
		return app.Delete(tasks)
	})
}

// configureUsers macht aus der mitgelieferten Auth-Collection users die Anmeldung fuer genau einen
// Nutzer: keine Registrierung, nur E-Mail und Passwort, kein E-Mail-Code, kein OAuth2. Den Nutzer
// legt der Administrator an.
func configureUsers(app core.App) error {
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		return err
	}

	self := "id = @request.auth.id"
	users.ListRule = types.Pointer(self)
	users.ViewRule = types.Pointer(self)
	users.CreateRule = nil
	users.UpdateRule = nil
	users.DeleteRule = nil

	users.PasswordAuth.Enabled = true
	users.PasswordAuth.IdentityFields = []string{core.FieldNameEmail}
	users.OTP.Enabled = false
	users.MFA.Enabled = false
	users.OAuth2.Enabled = false
	users.AuthToken.Duration = authTokenDuration

	return app.Save(users)
}

func createTasks(app core.App) error {
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		return err
	}

	tasks := core.NewBaseCollection("tasks")
	tasks.ListRule = types.Pointer(tasksReadRule)
	tasks.ViewRule = types.Pointer(tasksReadRule)
	tasks.CreateRule = types.Pointer(tasksCreateRule)
	tasks.UpdateRule = types.Pointer(tasksUpdateRule)
	// Kein direktes Loeschen ueber die Schnittstelle: endgueltig entfernt nur der Aufraeumjob.
	tasks.DeleteRule = nil

	tasks.Fields.Add(
		&core.RelationField{
			Name:         "owner",
			CollectionId: users.Id,
			Required:     true,
			MaxSelect:    1,
		},
		// Getrimmt wird vor der Pruefung in hooks.go; ein Titel nur aus Leerzeichen ist damit leer.
		&core.TextField{
			Name:     "title",
			Required: true,
			Max:      500,
		},
		&core.SelectField{
			Name:      "status",
			Values:    []string{"open", "done"},
			MaxSelect: 1,
			Required:  true,
		},
		// Alle vier Werte sind angelegt; M1 nutzt nur available (ADR 0003).
		&core.SelectField{
			Name:      "availability",
			Values:    []string{"available", "planned", "waiting", "snoozed"},
			MaxSelect: 1,
			Required:  true,
		},
		&core.DateField{Name: "completed_at"},
		&core.DateField{Name: "deleted_at"},
		&core.AutodateField{Name: "created", OnCreate: true},
		&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
	)

	tasks.AddIndex("idx_tasks_owner_lists", false, "owner, status, availability, deleted_at", "")

	return app.Save(tasks)
}
