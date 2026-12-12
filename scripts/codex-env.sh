# Umgebung für die Werkzeuge unter .tools/ (eingerichtet von scripts/codex-setup.sh).
# Wird mit "source" geladen, von scripts/codex-setup.sh und scripts/pruefen.sh. Ohne .tools/
# (etwa auf GitHub) ändert die Datei nichts.
# shellcheck shell=bash

_wurzel="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TOOLS="$_wurzel/.tools"

if [ -d "$TOOLS" ]; then
  export PATH="$TOOLS/go/bin:$PATH"
  export GOPATH="$TOOLS/gopath"
  export GOMODCACHE="$TOOLS/gopath/pkg/mod"
  export GOCACHE="$TOOLS/gocache"
  # Nie eine andere Go-Version nachladen, sonst bräuchte es Internet.
  export GOTOOLCHAIN=local
  export COREPACK_HOME="$TOOLS/corepack"
  export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
  export PLAYWRIGHT_BROWSERS_PATH="$TOOLS/ms-playwright"
  export TMPDIR="$TOOLS/tmp"
  # Systembibliotheken der Browser, ohne root entpackt (siehe codex-setup.sh).
  if [ -d "$TOOLS/syslibs" ]; then
    _libs="$TOOLS/syslibs/usr/lib/x86_64-linux-gnu:$TOOLS/syslibs/lib/x86_64-linux-gnu:$TOOLS/syslibs/usr/lib"
    export LD_LIBRARY_PATH="$_libs${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
    export GST_PLUGIN_SYSTEM_PATH_1_0="$TOOLS/syslibs/usr/lib/x86_64-linux-gnu/gstreamer-1.0"
    # Playwright sucht libGLESv2 und libx264 vor dem Start nur im Systemverzeichnis und bricht
    # sonst ab, obwohl sie hier liegen. Ob der Browser wirklich startet, prüft codex-setup.sh.
    export PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1
    [ -f "$TOOLS/fonts.conf" ] && export FONTCONFIG_FILE="$TOOLS/fonts.conf"
    unset _libs
  fi
fi
unset _wurzel
