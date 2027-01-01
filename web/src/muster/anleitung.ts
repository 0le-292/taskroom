/** WEGWERF-MUSTER. Texte der Anleitung. */
import type { Versuch } from './schalter';

export type Ort = 'inbox' | 'task' | 'board';

export const klickliste: { titel: string; text: string; versuch: Versuch; ort: Ort }[] = [
  {
    titel: 'iPhone: langes Sheet wegwischen',
    text: 'Tippe auf „Move“. Scrolle die Liste nach unten und wieder hoch, dann zieh das Sheet nach unten weg. Schalte auf Alt und versuche dasselbe.',
    versuch: 'sheets',
    ort: 'task',
  },
  {
    titel: 'iPhone: Erfassen mit offener Tastatur',
    text: 'Tippe auf das runde Plus und schreib etwas. Liegt das Sheet ganz über der Tastatur? Ruckelt es beim Öffnen? Wische es dann weg. Danach steht weiter unten auf dieser Seite, was gemessen wurde.',
    versuch: 'sheets',
    ort: 'inbox',
  },
  {
    titel: 'iPhone: Checklist umsortieren',
    text: 'Halte einen Punkt kurz gedrückt, bis er sich abhebt, und zieh ihn. Prüfe auch: Scrollen geht normal, kurzes Tippen auf den Text bearbeitet ihn.',
    versuch: 'ziehen',
    ort: 'task',
  },
  {
    titel: 'iPhone: Karten auf dem Board ziehen',
    text: 'Halte eine Karte gedrückt und verschiebe sie. Zieh sie dann oben auf „Doing“ oder an den Rand, um die Spalte zu wechseln. Wische danach ohne Halten zwischen den Spalten und scrolle.',
    versuch: 'ziehen',
    ort: 'board',
  },
  {
    titel: 'PC: Board mit Maus und Tastatur',
    text: 'Zieh eine Karte mit der Maus. Geh dann mit Tab auf eine Karte: Leertaste nimmt sie auf, Pfeile bewegen sie, Leertaste legt ab, Esc bricht ab. Vergleiche mit Alt.',
    versuch: 'ziehen',
    ort: 'board',
  },
  {
    titel: 'iPhone und PC: drei Undo',
    text: 'Hake drei Tasks schnell hintereinander ab und hole zuerst die älteste zurück. Stören dich drei Meldungen übereinander?',
    versuch: 'meldungen',
    ort: 'inbox',
  },
];

export const bewertung: { titel: string; empfehlung: string; punkte: [string, string][] }[] = [
  {
    titel: 'Sheets mit Base UI Drawer',
    empfehlung: 'Empfehlung: Ja, wenn sich die Schritte 1 und 2 auf deinem iPhone sauber anfühlen.',
    punkte: [
      [
        'Was besser wird',
        'Jedes Sheet lässt sich nach unten wegwischen und folgt dabei dem Finger. In einer langen Liste scrollt der Finger zuerst, erst ganz oben zieht er das Sheet.',
      ],
      [
        'Was schlechter wird',
        'Beim Erfassen ist der getippte Text nach dem Wegwischen weg. Das ist bei Cancel heute auch so, passiert beim Wischen aber leichter aus Versehen. Ein hohes Sheet schließt nur bei einem schnellen Wisch oder wenn du es über die halbe Höhe ziehst; das lässt sich nicht einstellen.',
      ],
      [
        'Sonderfälle von heute',
        'Drei gingen von allein verloren, ich habe sie im Muster nachgebaut: Das Sheet ist beim Schließen sofort weg und gleitet nur als Bild hinaus; der Fokus kehrt in Safari zum angetippten Knopf zurück; in „Due date“ führt Schließen nur eine Seite zurück. Das Letzte gilt jetzt auch fürs Wischen und wirkt dort ungewohnt.',
      ],
      [
        'Eigener Code',
        'Es fallen nur etwa 20 Zeilen weg (Anpassung an die Tastatur), rund 130 kommen dazu. Der heutige Dialog bleibt für den PC nötig.',
      ],
      [
        'Aufwand',
        'Mittel: ein Issue, dazu Tests für Wischen und Tastatur. Die App muss rund 42 kB mehr laden, das ist ein Viertel mehr als heute.',
      ],
    ],
  },
  {
    titel: 'Ziehen mit @dnd-kit/react',
    empfehlung:
      'Empfehlung: Checklist ja. Board am iPhone nur, wenn es dir spürbar lieber ist als das Menü an der Karte. Am PC lohnt es sich allein nicht.',
    punkte: [
      [
        'Was besser wird',
        'Am iPhone kannst du die Checklist und die Karten überhaupt erst ziehen, auch in eine andere Spalte. Am PC gehen Karten auch mit der Tastatur, und Vorleseprogramme sagen an, was passiert.',
      ],
      [
        'Was schlechter wird',
        'Am iPhone verdeckt die gezogene Karte die Spaltennamen, auf die du zielst. In der Checklist am PC reichte bisher eine Pfeiltaste am Griff, jetzt musst du vorher die Leertaste drücken.',
      ],
      [
        'Sonderfälle von heute',
        'Nachgebaut habe ich: Done sortiert sich selbst, Waiting hat eine feste Reihenfolge, die Karte springt beim Speichern nicht zurück, Loslassen unter einer kurzen Spalte zählt, der Fokus bleibt nach dem Ablegen. Verloren: Legt ein anderes Gerät während des Ziehens eine neue Karte an, erscheint sie erst nach dem Loslassen.',
      ],
      [
        'Eigener Code',
        'Kein Gewinn. Rund 315 Zeilen fielen weg, rund 430 kämen dazu. Etwa 50 davon sind der Spaltenwechsel am iPhone, den es heute nicht gibt. Nur die Checklist allein wird etwas kürzer.',
      ],
      [
        'Aufwand',
        'Checklist klein bis mittel, Board groß: die Regeln der Spalten und alle Tests zum Ziehen müssen neu geprüft werden. Die Library ist erst Version 0.5, Updates können also noch etwas kaputt machen. Rund 43 kB mehr.',
      ],
    ],
  },
  {
    titel: 'Mehrere Meldungen mit Base UI Toast',
    empfehlung: 'Empfehlung: Das Verhalten ja, die Library nein. Besser selbst bauen.',
    punkte: [
      [
        'Was besser wird',
        'Bis zu drei Undo sind gleichzeitig erreichbar, jedes zehn Sekunden lang und in beliebiger Reihenfolge. Meldungen lassen sich wegwischen. Am PC bleibt die Zeit stehen, solange die Maus darauf liegt.',
      ],
      [
        'Was schlechter wird',
        'Drei Meldungen verdecken am iPhone rund ein Viertel des Bildschirms und damit die Zeilen, die du als Nächstes abhaken willst. Hakst du schnell fünf ab, sind die ersten zwei Undo trotzdem weg.',
      ],
      [
        'Sonderfälle von heute',
        'Drei Eigenheiten musste ich umgehen: Die Taste N und Esc waren gesperrt, solange eine Meldung da war. Nach einer Berührung blieben die Meldungen am iPhone stehen. Im Context sheet verdeckten sie den Inhalt. Neu dabei: Der Titel der Task steht in der Meldung, sonst stünde dreimal nur „Completed“ da.',
      ],
      [
        'Eigener Code',
        'Kein Gewinn: etwa 60 Zeilen weg, rund 180 dazu. Die heutige Meldung selbst auf eine Liste zu erweitern, schätze ich auf 50 bis 80 Zeilen.',
      ],
      [
        'Aufwand',
        'Selbst gebaut klein, ein Issue ohne neue Library. Mit Base UI ähnlich viel Arbeit und rund 29 kB mehr (19 kB, falls der Drawer schon da ist).',
      ],
    ],
  },
];
