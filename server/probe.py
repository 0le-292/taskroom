# Baut absichtlich Fehler in die Wegwerf-Umsetzung und prueft, dass die Tests sie finden.
import re, subprocess, sys
src = open('boards.go').read(); mig = open('migrations/1798500000_boards.go').read()
names = []
for f in ['boards','columns','cards','move_card','migration']:
    names += re.findall(r'^func (Test\w+)', open(f'm6_{f}_test.go').read(), re.M)
def notx(fn):
    def f(s):
        i = s.index('func '+fn+'('); j = s.index('e.App.RunInTransaction(', i)
        return s[:j] + 'withoutTx(e.App, ' + s[j+len('e.App.RunInTransaction('):] + ('' if 'func withoutTx' in s else '\nfunc withoutTx(app core.App, f func(core.App) error) error { return f(app) }\n')
    return f
def rep(a, b, n=1):
    def f(s):
        assert a in s, a
        return s.replace(a, b, n)
    return f
M = {
 'ohne Transaktion: createBoard': [notx('createBoard')],
 'ohne Transaktion: moveColumn': [notx('moveColumn')],
 'ohne Transaktion: addCard': [notx('addCard')],
 'ohne Transaktion: moveCard': [notx('moveCard')],
 'Spalte loeschen nimmt Karten mit': [rep('if err := rehome(tx, current); err != nil {', 'if err := error(nil); err != nil {')],
 'Karten ruecken nach rechts': [rep('{at - distance, at + distance}', '{at + distance, at - distance}')],
 'Umzug behaelt Karten': [rep('e.Record.Original().GetString("project") != e.Record.GetString("project")', 'false')],
 'Waiting aendert den gemerkten Platz': [rep('(column.GetString("sets") == "waiting" && from != column.Id)', 'false')],
 'zweites Senden sortiert um': [rep('if from == column.Id {\n\t\t\t\treturn nil', 'if false {\n\t\t\t\treturn nil')],
 'wartet nicht mehr ohne Waiting-Spalte': [rep('case availability == "waiting" && hasWaiting:', 'case availability == "waiting" || !hasWaiting && availability == "waiting":')],
 'Karte bleibt in der gemerkten Spalte haengen': [rep('if from != column.Id {\n\t\t\tstatus', 'if from != column.Id && card.GetString("column") != column.Id {\n\t\t\tstatus')],
 'Menue sortiert immer ans Ende': [rep('if from == column.Id {\n\t\t\t\treturn nil', 'if from == column.Id && !plain(column) {\n\t\t\t\treturn nil')],
 'zurueckgestellte zaehlen nicht als sichtbar': [rep('task.GetDateTime("deleted_at").IsZero() && shownColumn', 'task.GetDateTime("deleted_at").IsZero() && task.GetString("availability") != "snoozed" && shownColumn')],
 'Undo uebersieht Complete': [rep('now.TodayMark, undo.After.TodayMark = "", ""', 'now.TodayMark, undo.After.TodayMark, now.Status, undo.After.Status = "", "", "", ""')],
 'before mit hinein nach Waiting': [rep('return e.BadRequestError("Enter Waiting without a place.", nil)', '_ = 0')],
 'Task im Trash hinzufuegen': [rep('return e.BadRequestError("Task lies in the Trash.", nil)', '_ = 0')],
 'Undo ohne Pruefung': [rep('if now != undo.After || !task.GetDateTime("deleted_at").IsZero() {', 'if false {')],
 'Task immer speichern': [rep('if status != before.Status || availability != before.Availability {', 'if true {')],
 'versteckte Karten sperren Waiting': [rep('task.GetDateTime("deleted_at").IsZero() && shownColumn(columns, card, task) == column.Id', 'len(columns) > 0 && task.Id != "" && card.GetString("column") == column.Id')],
 'versteckte Karten ruecken nicht': [rep('if sets == "waiting" {\n\t\tif err := rehome', 'if false {\n\t\tif err := rehome')],
 'Hinzufuegen nach Done': [rep('return e.BadRequestError("Complete the task instead.", nil)', '_ = 0')],
 'fremdes Project erlaubt': [rep('if project != "" && project != board.GetString("project") {', 'if false {')],
 'Hinzufuegen holt aus Waiting': [rep('if project == "" || waits {', 'if task.GetString("availability") == "waiting" { task.Set("availability", "available"); waits = false; _ = tx.Save(task) }\n\t\tif project == "" || waits {')],
 'Trash laesst sich verschieben': [rep('return e.BadRequestError("The task is in the Trash.", nil)', '_ = 0')],
 'letzte Spalte wird Waiting': [rep('return errors.New("needs another column")', 'return nil')],
 'Halbieren statt neu nummerieren': [rep('''	for i, r := range list {
		if r.GetFloat("position") == float64(i+1) && !r.IsNew() {
			continue
		}
		r.Set("position", i+1)''', '''	for i, r := range list {
		var lo, hi float64
		if i > 0 { lo = list[i-1].GetFloat("position") }
		hi = lo + 2
		if i+1 < len(list) { hi = list[i+1].GetFloat("position") }
		if p := r.GetFloat("position"); p > lo && !r.IsNew() && (i+1 == len(list) || p < hi) {
			continue
		}
		if hi <= lo { continue }
		r.Set("position", (lo+hi)/2)''')],
 'fremde Tasks erlaubt': [rep('task, err = own(e, tx, "tasks", body.Task)', 'task, err = tx.FindRecordById("tasks", body.Task)')],
 'fremde Karten verschiebbar': [rep('card, err := own(e, tx, "cards", e.Request.PathValue("id"))', 'card, err := tx.FindRecordById("cards", e.Request.PathValue("id"))')],
}
run = '^(' + '|'.join(names) + ')$'
bad = []
for name, edits in M.items():
    s = src
    for e in edits: s = e(s)
    open('boards.go','w').write(s)
    r = subprocess.run(['go','test','-vet=off','-failfast','-run',run,'.'], capture_output=True, text=True)
    out = r.stdout + r.stderr
    hit = re.findall(r'^\s*--- FAIL: (\S+)', out, re.M)
    if '[build failed]' in out: verdict = 'BAUT NICHT ' + out[:400]
    elif r.returncode == 0: verdict = 'NICHT GEFUNDEN'
    else: verdict = 'gefunden: ' + (hit[-1] if hit else out[-300:])
    if not verdict.startswith('gefunden'): bad.append(name)
    print(f'{name}: {verdict}', flush=True)
open('boards.go','w').write(src)
print('LUECKEN:', bad)
