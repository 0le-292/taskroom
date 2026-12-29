import subprocess
G='migrations/1799000000_project_look.go'; P='project_progress.go'
SAVE='return app.Save(projects)'
def sql(q): return 'if err := app.Save(projects); err != nil { return err }\n\t_, err = app.DB().NewQuery("'+q+'").Execute()\n\treturn err'
M=[
(G,'`^(lucide|logo):[a-z0-9-]+$`','`(lucide|logo):[a-z0-9-]+`','ohne Anker'),
(G,'-]+$`','-]+`','ohne Ende'),
(G,'`^(l','`(l','ohne Anfang'),
(G,'`^(l','`(?m)^(l','zeilenweise'),
(G,'`^(l','`(?i)^(l','Großbuchstaben'),
(G,'[a-z0-9-]','[a-z0-9_-]','Unterstrich'),
(G,'[a-z0-9-]+','[a-z0-9-]*','leerer Name'),
(G,'[a-z0-9-]','[a-z0-9:-]','zweiter Doppelpunkt'),
(G,'[a-z0-9-]','[a-z-]','keine Ziffern'),
(G,'(lucide|logo)','[a-z]+','jeder Vorsatz'),
(G,'Max: 80','Max: 81','81 Zeichen'),
(G,'Max: 80','Max: 79','79 Zeichen'),
(G,'Max: 80,','Max: 80, Required: true,','Pflicht'),
(G,', "lime")',')','ohne lime'),
(G,'append(color.Values, "orange", "lime")','append([]string{"orange", "lime"}, color.Values...)','neue Farben vorn'),
(G,'append(color.Values, "orange", "lime")','[]string{"blue", "green", "violet", "yellow", "rose", "teal", "orange", "lime"}','amber umbenannt'),
(G,SAVE,sql("UPDATE projects SET updated = created || ''")+' // x','updated umgeschrieben'),
(G,SAVE,sql("UPDATE projects SET hide_progress = TRUE"),'Balken überall aus'),
(G,SAVE,sql("UPDATE projects SET symbol = 'lucide:folder'"),'Ordner eingetragen'),
(G,SAVE,sql("UPDATE projects SET color = 'orange' WHERE color = 'amber'"),'Farbe umgeschrieben'),
(G,'Name: "hide_progress"}','Name: "hide_progress"}, &core.NumberField{Name: "done_count"}','Fortschritt gespeichert'),
(G,'"hide_progress"','"show_progress"','anders herum'),
(P,'.Bind(apis.RequireAuth("users"))','','ohne Anmeldung'),
(P," AND tasks.deleted_at = ''",'','Trash zählt mit'),
(P,"tasks.status = 'done'","tasks.status = 'done' AND tasks.completed_at > datetime('now', '-7 days')",'nur letzte 7 Tage'),
(P,'LEFT JOIN','JOIN','leere Projects fehlen'),
(P,'WHERE projects.owner = {:owner}','WHERE {:owner} != 0','fremde Projects'),
(P,' AND tasks.owner = projects.owner','','fremde Tasks'),
(P,'{:owner}\n','{:owner} AND NOT projects.hide_progress\n','ohne Balken keine Zahlen'),
(P,"tasks.deleted_at = ''","tasks.deleted_at = '' AND tasks.availability = 'available'",'nur verfügbare'),
(P,"tasks.status = 'done'","tasks.status = 'open'",'offene statt erledigte'),
(P,'GROUP BY projects.id`','GROUP BY projects.id LIMIT 1000`','abgeschnitten'),
(P,'	e.Response.Header().Set("Cache-Control", "no-store")\n','','darf gespeichert werden'),
(P,'list := []struct','var list []struct','null statt Liste'),
(P,'e.Router.GET','e.Router.Any','jede Methode'),
(P,'"projects": list','"projects": list, "x": len(list)','Zusatz in der Antwort (erlaubt)'),
]
bad=0
for f,a,b,n in M:
    s=open('server/'+f).read()
    assert a in s,(n,a)
    t=s.replace(a,b)
    if n=='null statt Liste': t=t.replace('json:"total"`\n\t}{}','json:"total"`\n\t}')
    open('server/'+f,'w').write(t)
    built=subprocess.run(['go','vet','.','./migrations'],cwd='server',capture_output=True,text=True)
    r=subprocess.run(['go','test','-count=1','-run','Project|Migration','.'],cwd='server',capture_output=True,text=True)
    open('server/'+f,'w').write(s)
    fails=sorted({l.split()[2] for l in r.stdout.splitlines() if l.startswith('--- FAIL')})
    state='BAUT NICHT' if built.returncode else ('auffällig' if r.returncode else 'ÜBERLEBT')
    if state!='auffällig': bad+=1
    print(f'{state:11}{n}: {", ".join(fails)} {built.stderr[-300:] if built.returncode else ""}',flush=True)
print(len(M),'Varianten,',bad,'nicht aufgefallen')
