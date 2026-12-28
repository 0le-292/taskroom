package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestWidgetInboxIsNotCached(t *testing.T) {
	env := newM2Env(t)
	req := httptest.NewRequest(http.MethodGet, widgetURL, nil)
	req.Header.Set("Authorization", env.tokenA)
	rec := httptest.NewRecorder()
	env.mux.ServeHTTP(rec, req)
	res := rec.Result()
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		t.Fatalf("GET %s: status = %d", widgetURL, res.StatusCode)
	}
	if got := res.Header.Get("Cache-Control"); got != "no-store" {
		t.Errorf("Cache-Control = %q, want no-store", got)
	}
}
