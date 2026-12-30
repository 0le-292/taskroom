#!/usr/bin/env python3
"""Erzeugt die Schriftschnitte für Widget und Meldungen aus Inter (der Schrift von Taskroom, Lizenz OFL).

Aufruf im Hauptordner, nach `corepack pnpm -C web install`:
    pip install fonttools brotli && python3 ios/werkzeug/schrift.py

iOS lädt keine WOFF2-Dateien und stellt Zwischenstärken nicht zuverlässig ein, deshalb eine eigene TTF-Datei je
Stärke (DESIGN.md 3). Der eigene Name verhindert, dass jemand die Schnitte mit dem Original verwechselt.
"""
import shutil

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

PAKET = "web/node_modules/@fontsource-variable/inter"

for name, staerke in {"Regular": 400, "Medium": 500, "Semibold": 600}.items():
    schrift = TTFont(f"{PAKET}/files/inter-latin-wght-normal.woff2")
    schrift.flavor = None
    schrift = instancer.instantiateVariableFont(schrift, {"wght": staerke})
    namen = schrift["name"]
    for eintrag in list(namen.names):
        if eintrag.nameID in (16, 17, 21, 22, 25):
            namen.removeNames(nameID=eintrag.nameID)
    voll = f"Taskroom {name}"
    for nummer, wert in {1: voll, 2: "Regular", 3: f"Taskroom-{name}", 4: voll, 6: f"Taskroom-{name}"}.items():
        namen.setName(wert, nummer, 3, 1, 0x409)
    schrift["OS/2"].usWeightClass = 400
    schrift.save(f"ios/Fonts/Taskroom-{name}.ttf")
shutil.copyfile(f"{PAKET}/LICENSE", "ios/Fonts/OFL-Inter.txt")
