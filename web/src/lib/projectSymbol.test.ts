import { describe, expect, it } from 'vitest';

import { DEFAULT_SYMBOL, shownSymbol } from './projectSymbol';

// Vorgabe M8 (Issue #95): nie eine Lücke, nie ein Fehler, im Zweifel der Ordner (Spec M8, Technik).

describe('shownSymbol', () => {
  const drawings = new Map([
    ['lucide:house', 'Haus'],
    ['logo:github', 'GitHub'],
    ['lucide:a-arrow-down', 'Pfeil'],
  ]);

  it('zeigt ein geladenes Symbol oder Logo', () => {
    expect(shownSymbol('lucide:house', drawings)).toBe('lucide:house');
    expect(shownSymbol('logo:github', drawings)).toBe('logo:github');
    expect(shownSymbol('lucide:a-arrow-down', drawings)).toBe('lucide:a-arrow-down');
  });

  it('zeigt ohne Symbol den Ordner', () => {
    expect(DEFAULT_SYMBOL).toBe('lucide:folder');
    expect(shownSymbol('', drawings)).toBe('lucide:folder');
    expect(shownSymbol('', undefined)).toBe('lucide:folder');
  });

  it.each([
    'lucide:gone',
    'logo:gone',
    'logo:house',
    'lucide:github',
    'house',
    'lucide:',
    'toString',
  ])('zeigt für „%s“ den Ordner, weil es das nicht gibt', (symbol) => {
    expect(shownSymbol(symbol, drawings)).toBe('lucide:folder');
  });

  it('zeigt den Ordner, solange nichts geladen ist oder das Laden scheiterte', () => {
    expect(shownSymbol('lucide:house', undefined)).toBe('lucide:folder');
    expect(shownSymbol('lucide:house', new Map())).toBe('lucide:folder');
  });
});
