import re,base64
import os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
R='../../../web/src/'
t=open(R+'styles/tokens.css').read()
def face(m):
    b=m.group(0)
    f=re.search(r"fonts/([\w-]+\.woff2)",b).group(1)
    if f not in('InstrumentSans-latin.woff2','Literata-latin-normal.woff2'):return ''
    return re.sub(r"url\('[^']+'\)","url(data:font/woff2;base64,"+base64.b64encode(open(R+'assets/fonts/'+f,'rb').read()).decode()+")",b)
t=re.sub(r'@font-face \{.*?\n\}',face,t,flags=re.S)
a=re.sub(r"@import[^;]+;",'',open(R+'styles/app.css').read())
a=a.replace('env(safe-area-inset-top)','0px')
o=lambda f:open(f).read()
open('index.html','w').write(f'''<!DOCTYPE html>
<html lang="en" data-fx="2"><head><meta charset="utf-8">
<title>Taskroom Bedienungsfeedback</title>
<meta name="claude:search" content="Klickbares Muster der Aufgaben-App Taskroom mit Beispieldaten. Oben schaltet man zwischen vier Stärken der Rückmeldung um (Heute, Dezent, Deutlich, Kräftig) und probiert Abhaken, Stern, Verschieben und Erfassen aus. Dunkle Oberfläche mit Seitenleiste und Aufgabenansicht, am Handy ein Bildschirm nach dem anderen. Prototyp zu Issue 64.">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>{t}
{a}
{o('proto.css')}</style></head><body>
{o('body.html')}<script>
{o('proto.js')}</script></body></html>''')
