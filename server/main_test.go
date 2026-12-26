package main

import (
	"io"
	"mime"
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/fstest"
	"time"

	"github.com/pocketbase/pocketbase/apis"
)

// Die Web-App-Beschreibungsdatei kommt als application/manifest+json, Symbole als image/png, und
// App-Pfade liefern index.html (aus Life OS uebernommen, Nachweis E7). Nur so laesst sich Taskroom
// am iPhone zum Home-Bildschirm hinzufuegen und ohne Browserleiste starten.
func TestStaticHandlerServesManifestIconsAndAppRoutes(t *testing.T) {
	// Abweichender Eintrag vorab, als lieferten die Systemtabellen etwas anderes: so prueft der
	// Test die Registrierung in staticHandler und nicht die Umgebung.
	if err := mime.AddExtensionType(".webmanifest", "text/plain; charset=utf-8"); err != nil {
		t.Fatalf("AddExtensionType: %v", err)
	}
	t.Cleanup(func() { _ = mime.AddExtensionType(".webmanifest", manifestContentType) })

	const index = `<!doctype html><title>Taskroom</title><div id="root"></div>`
	const manifest = `{"name":"Taskroom"}`
	const png = "\x89PNG\r\n\x1a\n"

	built := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	fsys := fstest.MapFS{
		"index.html":           {Data: []byte(index), ModTime: built},
		"manifest.webmanifest": {Data: []byte(manifest)},
		"icon-192.png":         {Data: []byte(png), ModTime: built},
	}

	app := newMigratedApp(t)
	router, err := apis.NewRouter(app)
	if err != nil {
		t.Fatalf("apis.NewRouter: %v", err)
	}
	router.GET("/{path...}", staticHandler(fsys))
	mux, err := router.BuildMux()
	if err != nil {
		t.Fatalf("BuildMux: %v", err)
	}

	cases := []struct{ path, contentType, body string }{
		{"/manifest.webmanifest", "application/manifest+json", manifest},
		{"/icon-192.png", "image/png", png},
		{"/login", "text/html; charset=utf-8", index},
	}
	for _, c := range cases {
		t.Run(c.path, func(t *testing.T) {
			rec := httptest.NewRecorder()
			mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, c.path, nil))
			res := rec.Result()
			body, _ := io.ReadAll(res.Body)

			if res.StatusCode != http.StatusOK {
				t.Fatalf("Status = %d", res.StatusCode)
			}
			if got := res.Header.Get("Content-Type"); got != c.contentType {
				t.Fatalf("Content-Type = %q, erwartet %q", got, c.contentType)
			}
			if string(body) != c.body {
				t.Fatalf("Rumpf = %q", body)
			}
		})
	}

	// After a rollback, only the start page must ignore a newer cached copy.
	for path, want := range map[string]int{"/tasks/abc": http.StatusOK, "/icon-192.png": http.StatusNotModified} {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		req.Header.Set("If-Modified-Since", built.Add(time.Hour).Format(http.TimeFormat))
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Errorf("%s: Status = %d, erwartet %d", path, rec.Code, want)
		}
	}
}
