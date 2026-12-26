"""Baut index.html (PC, am Handy das Handy-Format) und phone.html (für den Rahmen „iPhone“) aus dem echten CSS der App."""
import base64
import os
import re

os.chdir(os.path.dirname(os.path.abspath(__file__)))
WEB = '../../../web/src/'
read = lambda path: open(path, encoding='utf-8').read()


def face(match):
    block = match.group(0)
    name = re.search(r'fonts/([\w-]+\.woff2)', block).group(1)
    if name not in ('InstrumentSans-latin.woff2', 'Literata-latin-normal.woff2'):
        return ''
    data = base64.b64encode(open(WEB + 'assets/fonts/' + name, 'rb').read()).decode()
    return re.sub(r"url\('[^']+'\)", f'url(data:font/woff2;base64,{data})', block)


tokens = re.sub(r'@font-face \{.*?\n\}', face, read(WEB + 'styles/tokens.css'), flags=re.S)
app = re.sub(r"@import[^;]+;", '', read(WEB + 'styles/app.css'))
head = '''<!DOCTYPE html>
<html lang="en" data-theme="graphite" data-animation-strength="normal" data-look="a"><head><meta charset="utf-8">
<title>Taskroom Boards</title>
<meta name="claude:search" content="Klickbares Muster der Boards in der Aufgaben-App Taskroom mit Beispieldaten. Man zieht Karten zwischen Spalten, öffnet eine Aufgabe neben dem Board, legt Boards und Spalten an und vergleicht zwei Aussehen am PC und das iPhone-Format. Dunkle Oberfläche mit Seitenleiste, Kanban-Board.">
<meta name="viewport" content="width=device-width,initial-scale=1">
'''
page = f"{head}<style>{tokens}\n{app}\n{read('board.css')}</style></head><body>\n{read('body.html')}<script>\n{read('board.js')}</script></body></html>\n"
for name in ('index.html', 'phone.html'):
    open(name, 'w', encoding='utf-8').write(page)
