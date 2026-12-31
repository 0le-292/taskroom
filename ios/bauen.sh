#!/usr/bin/env bash
# Baut die App-Datei für SideStore (läuft auf dem Mac-Runner von GitHub).
#
# Aufruf: bash ios/bauen.sh <Ausgabeordner>     Ergebnis: <Ausgabeordner>/Taskroom.ipa
#
# Gebaut wird ohne Apple-Konto. Danach bekommen App und Widget eine Ad-hoc-Signatur, die nur ihre
# Berechtigungen trägt: SideStore liest daraus, dass es den gemeinsamen Speicher (App Group) anlegen muss,
# und signiert auf dem iPhone mit dem Konto des Nutzers neu.
set -euo pipefail

ausgabe="${1:?Ausgabeordner fehlt}"
mkdir -p "$ausgabe"
ausgabe="$(cd "$ausgabe" && pwd)"
cd "$(dirname "${BASH_SOURCE[0]}")"

xcodegen generate --quiet
xcodebuild build -project Taskroom.xcodeproj -scheme Taskroom -configuration Release \
  -destination 'generic/platform=iOS' -derivedDataPath build \
  CODE_SIGNING_ALLOWED=NO CURRENT_PROJECT_VERSION="${GITHUB_RUN_NUMBER:-1}" -quiet

app="build/Build/Products/Release-iphoneos/Taskroom.app"
widget="$app/PlugIns/TaskroomWidget.appex"
test -d "$widget" || { echo "Das Widget fehlt in der App." >&2; exit 1; }

for teil in "$widget" "$app"; do # erst innen, dann außen
  codesign --force --sign - --entitlements Shared/Taskroom.entitlements --generate-entitlement-der "$teil"
done

pruefe() { [ "$2" = "$3" ] || { echo "❌ $1: erwartet „$3“, gefunden „$2“" >&2; exit 1; }; echo "✅ $1"; }
for teil in "$widget" "$app"; do
  codesign -d --entitlements - --xml "$teil" 2>/dev/null > build/rechte.plist
  pruefe "Gemeinsamer Speicher in $(basename "$teil")" \
    "$(/usr/libexec/PlistBuddy -c 'Print :com.apple.security.application-groups:0' build/rechte.plist)" group.taskroom.shared
  pruefe "Keine Team-Kennung in $(basename "$teil")" \
    "$(codesign -dv "$teil" 2>&1 | sed -n 's/^TeamIdentifier=//p')" "not set"
done
weitere=(AppIconT AppIconBlue AppIconTBlue AppIconDark AppIconTDark AppIconBlueDark AppIconTBlueDark)
for symbol in "${weitere[@]}"; do
  pruefe "App-Symbol $symbol" \
    "$(/usr/libexec/PlistBuddy -c "Print :CFBundleIcons:CFBundleAlternateIcons:$symbol:CFBundleIconName" "$app/Info.plist")" "$symbol"
done
# Fehlt die dunkle Fassung, bleibt das Symbol auf einem dunklen Home-Bildschirm weiß.
xcrun assetutil --info "$app/Assets.car" > build/symbole.json
for symbol in AppIcon "${weitere[@]}"; do
  dunkel="$(jq --arg s "$symbol" 'any(.[]; .Name == $s and ((.Appearance // "") | test("Dark")))' build/symbole.json)"
  [ "$dunkel" = true ] || jq -c --arg s "$symbol" '.[] | select(.Name == $s) | {AssetType, Name, Appearance}' build/symbole.json >&2
  pruefe "Dunkle Fassung von $symbol" "$dunkel" true
done
pruefe "Serveradresse" "$(/usr/libexec/PlistBuddy -c 'Print :TaskroomURL' "$app/Info.plist")" https://taskroom.taileef138.ts.net
pruefe "Keine Profile oder Schlüssel in der App-Datei" \
  "$(find "$app" -name '*.mobileprovision' -o -name '*.p12' -o -name '*.pem' -o -name '*.key' | wc -l | tr -d ' ')" 0

rm -rf build/paket "$ausgabe/Taskroom.ipa"
mkdir -p build/paket/Payload
cp -R "$app" build/paket/Payload/
(cd build/paket && zip -qry "$ausgabe/Taskroom.ipa" Payload)
ls -lh "$ausgabe/Taskroom.ipa"
