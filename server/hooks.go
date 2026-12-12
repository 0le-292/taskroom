package main

import (
	"strings"

	"github.com/pocketbase/pocketbase/core"
)

// registerHooks verdrahtet die serverseitigen Pruefungen. Dieselbe Funktion nutzen Binary und
// Tests.
func registerHooks(app core.App) {
	// Titel ohne fuehrende und folgende Leerzeichen speichern (GLOSSARY.md, Title). Laeuft vor der
	// Feldpruefung von PocketBase, damit ein Titel nur aus Leerzeichen als leer abgewiesen wird.
	app.OnRecordValidate("tasks").BindFunc(func(e *core.RecordEvent) error {
		e.Record.Set("title", strings.TrimSpace(e.Record.GetString("title")))
		return e.Next()
	})
}
