// Command taskroom startet PocketBase als Framework: Datenmodell und Regeln aus migrations/,
// serverseitige Pruefungen aus hooks.go, Auslieferung der gebauten Web-App aus ./pb_public.
package main

import (
	"io/fs"
	"log"
	"mime"
	"os"

	"github.com/pocketbase/pocketbase"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/plugins/migratecmd"

	// Registriert die Migrationen in core.AppMigrations.
	_ "taskroom/server/migrations"
)

func newApp() *pocketbase.PocketBase {
	app := pocketbase.New()

	// Schemaaenderungen nur per Migration, nie ueber die Oberflaeche. Registrierte Migrationen
	// wendet apis.Serve beim Start an.
	migratecmd.MustRegister(app, app.RootCmd, migratecmd.Config{Automigrate: false})

	registerHooks(app)

	// Beispieldaten fuer die Abnahme: "taskroom sample add|remove <E-Mail>" (sample.go).
	app.RootCmd.AddCommand(newSampleCommand(app))

	app.OnServe().BindFunc(func(se *core.ServeEvent) error {
		// Unbekannte Pfade liefern index.html, damit Routen der Web-App direkt aufrufbar sind.
		se.Router.GET("/{path...}", staticHandler(os.DirFS("./pb_public")))
		return se.Next()
	})

	return app
}

// manifestContentType ist der Typ der Web-App-Beschreibungsdatei.
const manifestContentType = "application/manifest+json"

// staticHandler liefert die gebaute Web-App aus fsys aus, mit Index-Fallback (aus Life OS).
//
// ".webmanifest" wird ausdruecklich registriert: Go kennt die Endung nicht und liest sie sonst aus
// den Systemtabellen der Umgebung; fehlt sie dort, raet es einen Texttyp, und iOS erkennt die
// Web-App nicht.
func staticHandler(fsys fs.FS) func(*core.RequestEvent) error {
	if err := mime.AddExtensionType(".webmanifest", manifestContentType); err != nil {
		panic(err)
	}
	return apis.Static(fsys, true)
}

func main() {
	if err := newApp().Start(); err != nil {
		log.Fatal(err)
	}
}
