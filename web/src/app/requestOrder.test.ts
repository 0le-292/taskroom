import { describe, expect, it } from 'vitest';

import { requestOrder } from './requestOrder';

/** Aufträge, die der Test selbst beantwortet; `sent` nennt sie in der Reihenfolge des Abschickens. */
function requests() {
  const sent: string[] = [];
  const answers = new Map<string, { resolve: () => void; reject: (error: Error) => void }>();
  return {
    sent,
    request: (name: string) => () => {
      sent.push(name);
      return new Promise<string>((resolve, reject) =>
        answers.set(name, { resolve: () => resolve(name), reject }),
      );
    },
    answer: (name: string) => answers.get(name)?.resolve(),
    fail: (name: string) => answers.get(name)?.reject(new Error(name)),
  };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Speicherreihenfolge je Eintrag', () => {
  it('schickt Änderungen an demselben Eintrag nacheinander, an anderen gleichzeitig', async () => {
    const { inOrder } = requestOrder();
    const { sent, request, answer } = requests();
    const first = inOrder('A', request('A1'));
    const second = inOrder('A', request('A2'));
    void inOrder('B', request('B1'));
    await settle();
    expect(sent).toEqual(['A1', 'B1']);

    answer('A1');
    expect(await first).toBe('A1');
    await settle();
    expect(sent).toEqual(['A1', 'B1', 'A2']);
    answer('A2');
    expect(await second).toBe('A2');
  });

  it('macht nach einem gescheiterten Auftrag mit dem nächsten weiter', async () => {
    const { inOrder } = requestOrder();
    const { sent, request, answer, fail } = requests();
    const first = inOrder('A', request('A1'));
    const second = inOrder('A', request('A2'));
    fail('A1');
    await expect(first).rejects.toThrow('A1');
    await settle();
    expect(sent).toEqual(['A1', 'A2']);
    answer('A2');
    expect(await second).toBe('A2');
  });

  it('schickt beim Verlassen der Seite sofort, der nächste Auftrag wartet auf beide', async () => {
    const { inOrder } = requestOrder();
    const { sent, request, answer, fail } = requests();
    const first = inOrder('A', request('A1'));
    const leaving = inOrder('A', request('A2'), { leaving: true });
    const third = inOrder('A', request('A3'));
    expect(sent).toEqual(['A1', 'A2']);

    answer('A2');
    await settle();
    expect(sent).toEqual(['A1', 'A2']);
    fail('A1');
    await expect(first).rejects.toThrow('A1');
    expect(await leaving).toBe('A2');
    await settle();
    expect(sent).toEqual(['A1', 'A2', 'A3']);
    answer('A3');
    await third;
  });

  it('wartet auch dann auf den früheren, wenn der Auftrag beim Verlassen scheitert', async () => {
    const { inOrder, isBusy } = requestOrder();
    const { sent, request, answer, fail } = requests();
    const first = inOrder('A', request('A1'));
    const leaving = inOrder('A', request('A2'), { leaving: true });
    const failed = expect(leaving).rejects.toThrow('A2');
    const third = inOrder('A', request('A3'));
    fail('A2');
    await settle();
    expect(sent).toEqual(['A1', 'A2']);
    expect(isBusy('A')).toBe(true);

    answer('A1');
    await first;
    await failed;
    await settle();
    expect(sent).toEqual(['A1', 'A2', 'A3']);
    answer('A3');
    await third;
  });

  it('nennt einen Eintrag beschäftigt, bis sein letzter Auftrag beantwortet ist', async () => {
    const { inOrder, isBusy } = requestOrder();
    const { request, answer } = requests();
    expect(isBusy('A')).toBe(false);
    const first = inOrder('A', request('A1'));
    const second = inOrder('A', request('A2'));
    answer('A1');
    await first;
    expect(isBusy('A')).toBe(true);
    await settle();
    answer('A2');
    await second;
    expect(isBusy('A')).toBe(false);
  });
});
