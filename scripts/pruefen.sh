#!/usr/bin/env bash
# Prüfungen ohne GitHub, etwa in der Codex-Umgebung (AGENTS.md). Ohne Internet lauffähig, wenn
# scripts/codex-setup.sh vorher gelaufen ist.
#
#   bash scripts/pruefen.sh schnell              wie die Schnellprüfung auf GitHub
#   bash scripts/pruefen.sh browser [firefox|webkit|alle]
#                                                Abläufe im Browser gegen eine Wegwerf-Instanz
#                                                (ohne Angabe: jeder Browser, der hier startet)
set -euo pipefail

cd "$(dirname "$0")/.."
# shellcheck source=scripts/codex-env.sh
source scripts/codex-env.sh

schnell() {
  (
    cd web
    corepack pnpm typecheck
    corepack pnpm lint
    corepack pnpm format:check
    corepack pnpm test
  )
  (
    cd server
    go build ./...
    go vet ./...
    unformatiert="$(gofmt -l .)"
    [ -z "$unformatiert" ] || { echo "Nicht mit gofmt formatiert:"; echo "$unformatiert"; exit 1; }
    go test -count=1 ./...
  )
  sicherung
  echo "Schnellprüfung grün."
}

# Sicherungsskript (deploy/backup/). Es läuft auf dem Thin Client als root, die Tests ebenso.
sicherung() {
  if command -v shellcheck >/dev/null; then
    shellcheck deploy/backup/*.sh
  else
    echo "Hinweis: shellcheck fehlt hier, nur die Tests des Sicherungsskripts laufen."
  fi
  if [ "$(id -u)" -eq 0 ]; then
    bash deploy/backup/taskroom-sicherung.test.sh
  elif sudo -n true 2>/dev/null; then
    sudo bash deploy/backup/taskroom-sicherung.test.sh
  else
    echo "Tests des Sicherungsskripts übersprungen: weder root noch sudo ohne Passwort (GitHub prüft sie)."
  fi
}

browser() {
  local wahl="${1:-}"
  if [ -z "$wahl" ]; then
    # Ein Browser, der in dieser Umgebung nicht startet, ist in codex-setup.sh markiert.
    if [ -f "${TOOLS:-.tools}/webkit-fehlt" ]; then wahl=firefox
    elif [ -f "${TOOLS:-.tools}/firefox-fehlt" ]; then wahl=webkit
    else wahl=alle
    fi
  fi
  corepack pnpm -C web build
  local binary
  binary="$(mktemp -d)/taskroom"
  (cd server && CGO_ENABLED=0 go build -o "$binary" .)
  SCREENSHOT_DIR="${SCREENSHOT_DIR:-$PWD/web/test-results/screenshots}" \
    bash scripts/ci/browser.sh "$binary" "$wahl"
  echo "Browser-Abläufe ($wahl) grün."
}

case "${1:-}" in
  schnell) schnell ;;
  browser) browser "${2:-}" ;;
  *) echo "Aufruf: bash scripts/pruefen.sh schnell | browser [firefox|webkit|alle]" >&2; exit 1 ;;
esac
