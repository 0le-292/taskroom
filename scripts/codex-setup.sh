#!/usr/bin/env bash
# Einrichtung der Codex-Cloud-Umgebung (siehe AGENTS.md). Vorlage: builderr scripts/codex-setup.sh.
# In Codex eintragen als Installationsskript UND als Wartungsskript:
#   bash scripts/codex-setup.sh
# Läuft mit Internet, bevor der Agent startet. Danach erreicht der Agent nur noch die Paketmanager,
# deshalb muss hier alles landen: Go, Go-Module, pnpm, Node-Pakete, Firefox und WebKit samt
# Systembibliotheken. Alles liegt unter .tools/ im Repo-Ordner (von Git ignoriert), ohne root.
#
# Erwartet: Debian, Node 24 vorinstalliert (in Codex einstellen), bash, curl, tar, apt-get, dpkg-deb.
# Nachweis in einer frischen Umgebung ohne root und danach ohne Internet: Workflow „Codex-Umgebung“.
set -euo pipefail

cd "$(dirname "$0")/.."

# Commits von Codex immer unter einer neutralen Adresse, nie unter der des Kontos (Repo öffentlich).
git config user.name "Codex"
git config user.email "codex@users.noreply.github.com"

mkdir -p .tools/tmp
# shellcheck source=scripts/codex-env.sh
source scripts/codex-env.sh

for werkzeug in curl tar apt-get dpkg-deb sha256sum; do
  command -v "$werkzeug" > /dev/null || { echo "FEHLER: $werkzeug fehlt in der Umgebung" >&2; exit 1; }
done
node -e 'if (Number(process.versions.node.split(".")[0]) !== 24) throw new Error("Node 24 einstellen (wie in den GitHub-Prüfungen)")'

# --- Go in der Version aus server/go.mod ------------------------------------------------------
go_version="$(sed -n 's/^go \([0-9.]*\)$/\1/p' server/go.mod)"
[ -n "$go_version" ] || { echo "FEHLER: keine go-Zeile in server/go.mod" >&2; exit 1; }
if [ "$(go env GOVERSION 2> /dev/null || true)" != "go$go_version" ]; then
  archiv="go$go_version.linux-amd64.tar.gz"
  # Die Prüfsumme kommt aus der offiziellen Liste von go.dev.
  summe="$(curl -fsSL 'https://go.dev/dl/?mode=json&include=all' | node -e '
    let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
      const f = JSON.parse(s).flatMap((r) => r.files).find((f) => f.filename === process.argv[1]);
      if (!f) throw new Error("Go-Archiv nicht in der Liste: " + process.argv[1]);
      process.stdout.write(f.sha256);
    });' "$archiv")"
  curl -fsSL -o ".tools/tmp/$archiv" "https://go.dev/dl/$archiv"
  echo "$summe  .tools/tmp/$archiv" | sha256sum -c -
  rm -rf .tools/go
  tar -C .tools -xzf ".tools/tmp/$archiv"
  rm -f ".tools/tmp/$archiv"
fi
go version

# Module laden und alles einmal bauen (auch die Tests), damit es danach ohne Internet geht.
(cd server && go mod download && go build ./... && go vet ./... && go test -count=1 -run '^$' ./...)

# --- pnpm und Node-Pakete ----------------------------------------------------------------------
corepack pnpm --version
corepack pnpm -C web install --frozen-lockfile --store-dir "$TOOLS/pnpm-store"

# --- Firefox und WebKit ------------------------------------------------------------------------
corepack pnpm -C web exec playwright install firefox webkit

# Systembibliotheken ohne root: Playwright nennt die fehlenden Debian-Pakete (inklusive
# Abhängigkeiten), APT lädt sie mit Signaturprüfung herunter, sie werden nur entpackt.
apt_root="$TOOLS/apt"
rm -rf "$apt_root"
mkdir -p "$apt_root/lists/partial" "$apt_root/cache/archives/partial" "$apt_root/debs"
# shellcheck disable=SC1091
. /etc/os-release
printf '%s\n' \
  "deb [signed-by=/usr/share/keyrings/debian-archive-keyring.gpg] https://deb.debian.org/debian ${VERSION_CODENAME} main" \
  "deb [signed-by=/usr/share/keyrings/debian-archive-keyring.gpg] https://deb.debian.org/debian ${VERSION_CODENAME}-updates main" \
  "deb [signed-by=/usr/share/keyrings/debian-archive-keyring.gpg] https://deb.debian.org/debian-security ${VERSION_CODENAME}-security main" \
  > "$apt_root/sources.list"
cat > "$apt_root/apt.conf" << EOF
Dir::Etc::sourcelist "$apt_root/sources.list";
Dir::Etc::sourceparts "-";
Dir::State::lists "$apt_root/lists";
Dir::Cache "$apt_root/cache";
Acquire::Languages "none";
APT::Update::Error-Mode "any";
EOF
export APT_CONFIG="$apt_root/apt.conf"
apt-get update

# "install-deps --dry-run" endet mit Code 1, wenn etwas fehlt; das ist hier der Normalfall.
fehlend="$(corepack pnpm -C web exec playwright install-deps --dry-run firefox webkit 2>&1 || true)"
echo "$fehlend"
pakete="$(printf '%s\n' "$fehlend" | sed -n 's/^  \([a-z0-9][a-z0-9.+:-]*\)$/\1/p')"
if [ -n "$pakete" ]; then
  # WebKit lädt libx264.so ohne Versionsnummer; die liegt nur im -dev-Paket.
  pakete="$pakete libx264-dev"
  # shellcheck disable=SC2086
  (cd "$apt_root/debs" && apt-get download $pakete)
  rm -rf "$TOOLS/syslibs"
  mkdir -p "$TOOLS/syslibs"
  for deb in "$apt_root"/debs/*.deb; do
    dpkg-deb -x "$deb" "$TOOLS/syslibs"
  done
  # Schriften: die des Systems und die entpackten.
  cat > "$TOOLS/fonts.conf" << EOF
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <dir>/usr/share/fonts</dir>
  <dir>$TOOLS/syslibs/usr/share/fonts</dir>
  <cachedir>$TOOLS/fontcache</cachedir>
  <include ignore_missing="yes">$TOOLS/syslibs/etc/fonts/conf.d</include>
</fontconfig>
EOF
fi
unset APT_CONFIG
rm -rf "$apt_root"

# WebKits Startskript setzt den Bibliothekspfad neu und verwirft damit .tools/syslibs. Unseren
# Pfad hinten anhängen; das Skript gehört zur Installation unter .tools/, nicht zum Repo.
for startskript in "$PLAYWRIGHT_BROWSERS_PATH"/webkit-*/pw_run.sh; do
  [ -f "$startskript" ] || continue
  sed -i -E 's/^([[:space:]]*export LD_LIBRARY_PATH=")([^"$]*)"[[:space:]]*$/\1\2${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"/' "$startskript"
  grep -n 'LD_LIBRARY_PATH' "$startskript" || true
done

# Neu laden, damit die gerade entpackten Bibliotheken gelten, dann beide Browser kurz starten.
# shellcheck source=scripts/codex-env.sh
source scripts/codex-env.sh
for browser in firefox webkit; do
  if (cd web && node -e '
      const pw = require("@playwright/test");
      pw[process.argv[1]].launch().then(async (b) => {
        const p = await b.newPage(); await p.setContent("<p>ok</p>"); await b.close();
      }).catch((e) => { console.error(e.message.split("\n").slice(0, 8).join("\n")); process.exit(1); });' "$browser"); then
    echo "ok  $browser startet"
    rm -f "$TOOLS/$browser-fehlt"
  else
    echo "WARNUNG: $browser startet nicht; Abläufe dann nur mit dem anderen Browser (AGENTS.md)." >&2
    touch "$TOOLS/$browser-fehlt"
  fi
done
[ ! -f "$TOOLS/firefox-fehlt" ] || [ ! -f "$TOOLS/webkit-fehlt" ] \
  || { echo "FEHLER: kein Browser startet" >&2; exit 1; }

echo "Einrichtung fertig: $(go version | cut -d' ' -f3), Node $(node -v), pnpm $(corepack pnpm --version)"
