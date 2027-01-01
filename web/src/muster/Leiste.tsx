/** WEGWERF-MUSTER. Die Leiste über der App: Versuch wählen, Alt / Neu umschalten, Anleitung. */
import { useEffect, useState, useSyncExternalStore } from 'react';

import { queryClient } from '@/app/queryClient';
import { router } from '@/app/router';

import { bewertung, klickliste, type Ort } from './anleitung';
import { BOARD, BOARD_PROJECT, GROSSE_TASK } from './daten';
import { setzeNeu, useNeu, type Versuch } from './schalter';
import { daten, zuruecksetzen } from './server';
import { eingebettet, messung } from './tastatur';

const versuche: { id: Versuch; name: string; ort: Ort }[] = [
  { id: 'sheets', name: 'Sheets', ort: 'task' },
  { id: 'ziehen', name: 'Ziehen', ort: 'board' },
  { id: 'meldungen', name: 'Undo', ort: 'inbox' },
];

function vonVorn(): void {
  zuruecksetzen();
  void queryClient.resetQueries();
}

function gehe(ort: Ort): void {
  try {
    // Sonst öffnet das Project mit der Liste statt mit dem Board.
    localStorage.setItem(`taskroom.projectTab.${BOARD_PROJECT}`, BOARD);
  } catch {
    // Dann muss man den Reiter „Umbau“ selbst antippen.
  }
  if (ort === 'inbox') void router.navigate({ to: '/' });
  else if (ort === 'task') {
    // Beim Ausprobieren abgehakt oder gelöscht: dann fängt das Muster von vorn an.
    const task = daten.tasks.find(({ id }) => id === GROSSE_TASK);
    if (task?.status !== 'open' || task.deleted_at) vonVorn();
    void router.navigate({ to: '/tasks/$taskId', params: { taskId: GROSSE_TASK } });
  } else {
    void router.navigate({ to: '/projects/$projectId', params: { projectId: BOARD_PROJECT } });
  }
}

export function Leiste(): React.JSX.Element {
  const [aktiv, setAktiv] = useState<Versuch>('sheets');
  const [anleitung, setAnleitung] = useState(true);
  const neu = useNeu(aktiv);

  useEffect(() => {
    // Die App soll hinter der Anleitung nicht erreichbar sein.
    document.getElementById('root')?.toggleAttribute('inert', anleitung);
  }, [anleitung]);

  function waehle(id: Versuch, ort: Ort): void {
    setAktiv(id);
    setAnleitung(false);
    gehe(ort);
  }

  return (
    <>
      <header className="ml-leiste">
        <nav aria-label="Versuch">
          {versuche.map(({ id, name, ort }, index) => (
            <button
              key={id}
              type="button"
              aria-pressed={aktiv === id && !anleitung}
              onClick={() => waehle(id, ort)}
            >
              {index + 1} {name}
            </button>
          ))}
        </nav>
        {anleitung ? null : (
          <div className="ml-schalter" role="group" aria-label="Alt oder Neu">
            {[false, true].map((wert) => (
              <button
                key={String(wert)}
                type="button"
                aria-pressed={neu === wert}
                onClick={() => setzeNeu(aktiv, wert)}
              >
                {wert ? 'Neu' : 'Alt'}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          className="ml-hilfe"
          aria-expanded={anleitung}
          aria-label="Anleitung"
          onClick={() => setAnleitung(!anleitung)}
        >
          ?
        </button>
      </header>
      {anleitung ? <Anleitung waehle={waehle} /> : null}
    </>
  );
}

function Anleitung({ waehle }: { waehle: (id: Versuch, ort: Ort) => void }): React.JSX.Element {
  const gemessen = useSyncExternalStore(messung.hoere, messung.lies);
  return (
    <main className="ml-anleitung">
      <div>
        <h1>Muster: Libraries in Taskroom</h1>
        <p>
          Das ist die echte Oberfläche von Taskroom mit erfundenen Daten. Oben wählst du den Versuch
          und schaltest zwischen Alt (wie heute) und Neu (mit Library) um. Nichts wird gespeichert.
        </p>
        <h2>Klickliste</h2>
        <ol>
          {klickliste.map((schritt) => (
            <li key={schritt.titel}>
              <h3>{schritt.titel}</h3>
              <p>{schritt.text}</p>
              <button type="button" onClick={() => waehle(schritt.versuch, schritt.ort)}>
                Hier öffnen
              </button>
            </li>
          ))}
        </ol>
        {eingebettet ? (
          <p className="ml-hinweis">
            Diese Seite steckt in einer anderen Seite. Dort erfährt sie am iPhone womöglich nichts
            von der Tastatur. Verdeckt die Tastatur das Sheet bei Alt genauso wie bei Neu, liegt es
            daran und nicht an der Library.
          </p>
        ) : null}
        <p className="ml-hinweis">{gemessen}</p>
        <h2>Bewertung</h2>
        {bewertung.map(({ titel, empfehlung, punkte }) => (
          <details key={titel}>
            <summary>
              <strong>{titel}</strong>
              <span>{empfehlung}</span>
            </summary>
            <dl>
              {punkte.map(([name, text]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
          </details>
        ))}
        <button type="button" onClick={vonVorn}>
          Beispieldaten zurücksetzen
        </button>
      </div>
    </main>
  );
}
