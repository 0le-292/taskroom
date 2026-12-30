// Command taskroom startet PocketBase als Framework: Datenmodell und Regeln aus migrations/,
// serverseitige Pruefungen aus hooks.go, Auslieferung der gebauten Web-App aus ./pb_public.
package main

import (
	"io/fs"
	"log"
	"mime"
	"os"
	"strings"

	"github.com/pocketbase/pocketbase"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/plugins/migratecmd"
	"github.com/pocketbase/pocketbase/tools/hook"
	"github.com/pocketbase/pocketbase/tools/router"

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
		se.Router.Bind(probeAuth())
		serveWebApp(se.Router, os.DirFS("./pb_public"))
		return se.Next()
	})

	return app
}

// probeAuth lädt die Anmeldung wie PocketBase und schreibt auf, warum es nicht geht (Probe, nicht mergen).
func probeAuth() *hook.Handler[*core.RequestEvent] {
	return &hook.Handler[*core.RequestEvent]{
		Id:       "probeAuth",
		Priority: apis.DefaultLoadAuthTokenMiddlewarePriority - 1,
		Func: func(e *core.RequestEvent) error {
			if e.Request.URL.Path == "/api/probe" {
				log.Printf("PROBE App: %s", e.Request.URL.Query().Get("m"))
				return e.NoContent(204)
			}
			token := e.Request.Header.Get("Authorization")
			if token == "" {
				if strings.HasPrefix(e.Request.URL.Path, "/api/") && e.Request.URL.Path != "/api/health" {
					log.Printf("PROBE ohne Kopfzeile: %s %s", e.Request.Method, e.Request.URL.Path)
				}
				return e.Next()
			}
			record, err := e.App.FindAuthRecordByToken(token, core.TokenTypeAuth)
			if err != nil {
				_, again := e.App.FindAuthRecordByToken(token, core.TokenTypeAuth)
				log.Printf("PROBE Anmeldung nicht geprüft: %s %s: %T %v; zweiter Versuch: %v; Anfrage: %v",
					e.Request.Method, e.Request.URL.Path, err, err, again, e.Request.Context().Err())
			} else {
				e.Auth = record
			}
			return e.Next()
		},
	}
}

// serveWebApp liefert die gebaute Web-App aus. Unbekannte Pfade liefern index.html, damit Routen der
// Web-App direkt aufrufbar sind. Gepackt, weil der Vorrat an Symbolen sonst fast 6 MB statt gut 2 MB hat.
func serveWebApp(r *router.Router[*core.RequestEvent], fsys fs.FS) {
	r.GET("/{path...}", staticHandler(fsys)).Bind(apis.Gzip())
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
	return func(e *core.RequestEvent) error {
		return apis.Static(startPageFS{fsys, e}, true)(e)
	}
}

// PocketBase opens index.html for both the root and unknown client routes.
type startPageFS struct {
	fs.FS
	event *core.RequestEvent
}

func (s startPageFS) Open(name string) (fs.File, error) {
	file, err := s.FS.Open(name)
	if err == nil && name == "index.html" {
		s.event.Response.Header().Set("Cache-Control", "no-store")
		// An older deployment can have an earlier modification time than a cached page.
		s.event.Request.Header.Del("If-Modified-Since")
	}
	return file, err
}

func main() {
	if err := newApp().Start(); err != nil {
		log.Fatal(err)
	}
}
