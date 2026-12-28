#!/usr/bin/env python3
"""Erzeugt die Schriftschnitte fürs Widget aus Instrument Sans (der Schrift von Taskroom, Lizenz OFL).

Aufruf im Hauptordner: pip install fonttools brotli && python3 ios/werkzeug/schrift.py

iOS lädt keine WOFF2-Dateien, deshalb eigene TTF-Dateien. Stärke, Breite und Wortabstand sind so gewählt, dass
das Widget dem bestätigten Entwurf vom 24.12.2026 am nächsten kommt (DESIGN.md 9.1). Der eigene Name verhindert,
dass jemand die veränderten Schnitte mit dem Original verwechselt.
"""
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

QUELLE = "web/src/assets/fonts/InstrumentSans-latin.woff2"
BREITE = 97
WORTABSTAND = 0.07  # zusätzlich, in Geviert

for name, staerke in {"Text": 460, "Number": 540, "Heading": 640}.items():
    schrift = TTFont(QUELLE)
    schrift.flavor = None
    schrift = instancer.instantiateVariableFont(schrift, {"wght": staerke, "wdth": BREITE})
    for zeichen in {schrift.getBestCmap()[c] for c in (0x20, 0xA0) if c in schrift.getBestCmap()}:
        weite, links = schrift["hmtx"][zeichen]
        schrift["hmtx"][zeichen] = (weite + round(WORTABSTAND * schrift["head"].unitsPerEm), links)
    namen = schrift["name"]
    for eintrag in list(namen.names):
        if eintrag.nameID in (16, 17, 21, 22, 25):
            namen.removeNames(nameID=eintrag.nameID)
    voll = f"Taskroom Widget {name}"
    for nummer, wert in {1: voll, 2: "Regular", 3: f"TaskroomWidget-{name}", 4: voll, 6: f"TaskroomWidget-{name}"}.items():
        namen.setName(wert, nummer, 3, 1, 0x409)
    schrift["OS/2"].usWeightClass = 400
    schrift.save(f"ios/Fonts/TaskroomWidget-{name}.ttf")
