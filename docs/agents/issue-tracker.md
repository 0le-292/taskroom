# Issue-Tracker: GitHub

Aufgaben und Specs liegen als GitHub-Issues in `0le-292/taskroom`. Jedes Issue gehört zu einem Meilenstein (M1–M10, siehe [ROADMAP](../ROADMAP.md)).

**Wichtig:** In der Claude-Cloud-Sitzung ist GraphQL gesperrt. Deshalb funktionieren `gh issue …` und `gh pr …` hier nicht. Alles läuft über die REST-API mit `gh api`. Abkürzung unten: `R=repos/0le-292/taskroom`.

In der Codex-Umgebung für GitHub die verbundenen Werkzeuge oder `gh api` für die REST-API verwenden. Wenn der Zugriff auf ein Issue oder einen PR fehlt, mit dem Text aus dem Auftrag arbeiten und fehlende Angaben mit dem Nutzer klären. Siehe [AGENTS.md](../../AGENTS.md).

## Befehle

- **Issue anlegen**: `gh api $R/issues -f title='…' -f body="$(cat body.md)" -F milestone=<nr> -f 'labels[]=<label>'`. Längere Texte vorher in eine Datei schreiben.
- **Issue lesen**: `gh api $R/issues/<n> --jq '{number,title,state,body,labels:[.labels[].name],milestone:.milestone.title}'`, Kommentare: `gh api $R/issues/<n>/comments --jq '.[].body'`.
- **Issues auflisten**: `gh api "$R/issues?state=open&milestone=<nr>&labels=<label>&per_page=100" --jq '.[] | select(.pull_request | not) | "#\(.number) \(.title)"'`. Die Liste enthält auch Pull Requests, daher der Filter.
- **Meilensteine**: `gh api $R/milestones --jq '.[] | "\(.number) \(.title)"'`.
- **Kommentieren**: `gh api $R/issues/<n>/comments -f body='…'`.
- **Label setzen / entfernen**: `gh api $R/issues/<n>/labels -f 'labels[]=<label>'` / `gh api -X DELETE $R/issues/<n>/labels/<label>`.
- **Schließen**: erst kommentieren, dann `gh api -X PATCH $R/issues/<n> -f state=closed -f state_reason=completed` (bzw. `not_planned`).
- **Unter-Issue anhängen**: `gh api -X POST $R/issues/<eltern>/sub_issues -F sub_issue_id=<db-id>`. Die `<db-id>` ist **nicht** die `#Nummer`, sondern `gh api $R/issues/<n> --jq .id`.
- **Blockiert durch**: `gh api -X POST $R/issues/<kind>/dependencies/blocked_by -F issue_id=<db-id des Blockers>`. Ein Issue ist startbereit, wenn alle Blocker geschlossen sind.
- **Offene Blocker zählen**: `gh api $R/issues/<n> --jq .issue_dependencies_summary.blocked_by` (0 = startbereit).
- **Zuweisen**: `gh api -X POST $R/issues/<n>/assignees -f 'assignees[]=0le-292'` (`@me` geht über REST nicht).

Nur in dieses Repo schreiben, nie in `mattpocock/skills`.

## Projektregeln für Issues

- Titel beginnt mit dem Meilenstein-Kürzel, z. B. `M2: …`, und das Issue bekommt den passenden Meilenstein.
- Der Text ist auf Deutsch und verwendet die Begriffe aus [GLOSSARY.md](../../GLOSSARY.md).
- Jedes Bau-Issue enthält eine Zeile **„Datenbank: ja“** oder **„Datenbank: nein“**. Nur Issues mit „ja“ dürfen `server/migrations/` ändern. So erkennt der Nutzer, welche Issues nicht gleichzeitig laufen dürfen (z. B. parallel in Codex).
- Issues müssen ohne den Kontext der Sitzung verständlich sein, in der sie entstanden sind.
- Jedes Bau-Issue enthält eine Zeile **„Geeignet für: Codex“** oder **„Geeignet für: Claude“**:
  - **Claude**, wenn das Issue eine **Grundsatzentscheidung** offen lässt oder die **Tests** für Datenmodell, Zugriffsregeln oder Logik schreibt, bei der Aufgaben verloren gehen, sich verdoppeln oder falsch zugeordnet werden können.
  - **Codex** sonst: Datenmodell und Migrationen gegen vorliegende Tests von Claude, Logik, Einstellungen, neue Ansichten mit genauer Beschreibung im Issue, Erweiterungen vorhandener Ansichten und Bausteine, Nachbesserungen.
- Jedes Bau-Issue nennt das **empfohlene Modell** (Codex: zur Zeit `gpt-6.3-astra` für Datenmodell und knifflige Logik, `gpt-6.2-sol` für Oberflächen; Claude: Opus). Vor dem Anlegen nachsehen, ob die Empfehlung noch stimmt.
- Oberflächen-Issues verweisen auf die **Bilder** im Muster (Branch `muster/m8-design`, `docs/muster/m8-design/bilder/`). Fehlt eine Vorlage für eine neue Ansicht, beschreibt das Issue Aufbau und Verhalten genau und nennt die nächstliegende Vorlage, an deren Aussehen sich die Ansicht hält.
- Jeder Codex-PR wird vor dem Merge von Claude mit `/code-review` geprüft, bei Oberflächen auch gegen das Vorlagenbild.

## Pull Requests

**PRs als Anfrage-Quelle: nein.** _(Auf `ja` setzen, wenn fremde PRs wie Feature-Wünsche behandelt werden sollen; `/triage` liest diesen Schalter.)_

- Arbeit auf Branches. PR anlegen: `gh api $R/pulls -f title='…' -f head=<branch> -f base=<m-branch oder main> -f body="$(cat pr.md)"`. Den PR-Text mit dem `pr`-Skill schreiben.
- **Der Nutzer merged**, nie selbst mergen.
- **Konflikte prüfen, bevor ein PR geprüft oder zum Merge empfohlen wird.** Codex arbeitet ohne GitHub-Zugang und kann den Basis-Branch nicht nachziehen; Codex-PRs, die parallel laufen, bekommen deshalb oft Konflikte, sobald ein anderer PR gemerged ist. Bei jedem offenen PR `gh api $R/pulls/<nr> --jq .mergeable` prüfen (bei `null` kurz warten und wiederholen). Ist es `false`: Basis-Branch per Merge (kein Rebase) in den PR-Branch holen, Konflikte so lösen, dass beide Seiten erhalten bleiben, dann die Schnellprüfung laufen lassen und auf den PR-Branch pushen. Nach dem Merge eines PRs auch die übrigen offenen PRs auf denselben Basis-Branch prüfen.
- Issues und PRs teilen sich die Nummern. Ob `#42` ein PR ist: `gh api $R/issues/42 --jq '.pull_request != null'`.

## Wenn ein Skill sagt „im Issue-Tracker veröffentlichen“

Ein GitHub-Issue anlegen (siehe oben), mit Meilenstein.

## Wenn ein Skill sagt „das passende Ticket holen“

Lesen wie unter **Issue lesen**, inklusive Kommentare.

