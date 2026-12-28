# Fachliche Doku

Wie die Skills die fachliche Doku dieses Repos nutzen. Das Repo hat **einen** Fachbereich: ein `GLOSSARY.md` im Hauptordner und die ADRs in `docs/adr/`.

## Vor dem Erkunden lesen

- **[GLOSSARY.md](../../GLOSSARY.md)**: verbindliche Begriffe. Im Code die englischen Begriffe genau so verwenden (`Task`, nicht `Todo`/`Item`).
- **[docs/adr/](../adr/)**: die ADRs lesen, die den Bereich berühren, an dem gearbeitet wird.
- **[docs/ROADMAP.md](../ROADMAP.md)**: Stand und Umfang des aktuellen Meilensteins.

`docs/konzept/` ist die Gestaltungsvorlage; bei Widerspruch gelten Spec, Glossar und ADRs.

## Aufbau

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-neustart-statt-umbau-von-life-os.md
│   └── …
├── ios/
├── server/
└── web/
```

## Begriffe aus dem Glossar verwenden

Wenn ein Ergebnis einen Fachbegriff nennt (Issue-Titel, Umbauvorschlag, Vermutung, Testname), den Begriff aus `GLOSSARY.md` nehmen. Keine Wörter verwenden, die dort unter _Avoid_ stehen.

Fehlt ein Begriff im Glossar, ist das ein Signal: Entweder wird gerade eine Sprache erfunden, die das Projekt nicht spricht (überdenken), oder es gibt eine echte Lücke. Neue Begriffe kommen laut CLAUDE.md **sofort** ins Glossar.

## Widersprüche zu ADRs offen ansprechen

Widerspricht ein Ergebnis einem ADR, das ausdrücklich sagen statt still abzuweichen:

> _Widerspricht ADR 0003 (Arbeitszustand und Verfügbarkeit getrennt), sollte aber neu bewertet werden, weil …_

Neue ADRs nur, wenn eine Entscheidung schwer umkehrbar, ohne Kontext überraschend und das Ergebnis einer echten Abwägung ist. ADRs sind auf Deutsch.
