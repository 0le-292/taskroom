/**
 * Gedrückt-Zustand für alles Bedienbare (DESIGN.md 5.1), als Attribut `data-pressed`. `:active` reicht
 * nicht: Am iPhone fehlt es oder blitzt beim Scrollen auf, und kurzes Tippen wäre nicht zu sehen. Deshalb
 * wartet eine Berührung kurz ab, ob daraus ein Scrollen wird, und jedes Tippen bleibt eine Mindestzeit sichtbar.
 */
const pressable = 'button, a[href], .project-option, .pick-date-calendar';

/** So weit darf der Finger wandern (in Pixeln), bevor es als Scrollen gilt. */
const SCROLL_DISTANCE = 8;

interface Press {
  element: Element;
  x: number;
  y: number;
  shownAt: number | undefined;
  timer: ReturnType<typeof setTimeout> | undefined;
}

/** Eine Dauer aus tokens.css in Millisekunden; der Build kürzt `110ms` zu `.11s`. */
export function duration(token: string): number {
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  return (parseFloat(value) || 0) * (value.endsWith('ms') ? 1 : 1000);
}

function pressedBy(target: EventTarget | null): Element | undefined {
  const hit = target instanceof Element ? target.closest(pressable) : null;
  if (!hit || hit.matches(':disabled, [aria-disabled="true"], :has(:disabled)')) return undefined;
  return (hit.matches('.task-row-link') ? hit.closest('.task-row') : null) ?? hit;
}

export function installPressFeedback(): () => void {
  let press: Press | undefined;

  function show(shown: Press): void {
    shown.shownAt = performance.now();
    shown.element.setAttribute('data-pressed', '');
  }

  function cancel(): void {
    clearTimeout(press?.timer);
    press?.element.removeAttribute('data-pressed');
    press = undefined;
  }

  function release(): void {
    if (!press) return;
    const released = press;
    press = undefined;
    clearTimeout(released.timer);
    if (released.shownAt === undefined) show(released);
    const visibleFor = performance.now() - (released.shownAt ?? 0);
    setTimeout(
      () => {
        // Pressed again in the meantime.
        if (press?.element !== released.element) released.element.removeAttribute('data-pressed');
      },
      Math.max(0, duration('--press-minimum') - visibleFor),
    );
  }

  function onDown(event: PointerEvent): void {
    cancel();
    const element = pressedBy(event.target);
    if (!element || event.button !== 0 || !event.isPrimary) return;
    const { clientX: x, clientY: y } = event;
    const started: Press = { element, x, y, shownAt: undefined, timer: undefined };
    press = started;
    if (event.pointerType === 'mouse') show(started);
    else started.timer = setTimeout(() => show(started), duration('--press-delay-touch'));
  }

  function onMove(event: PointerEvent): void {
    if (!press || event.pointerType === 'mouse') return;
    const distance = Math.hypot(event.clientX - press.x, event.clientY - press.y);
    if (distance > SCROLL_DISTANCE) cancel();
  }

  const listeners = new AbortController();
  const options = { capture: true, passive: true, signal: listeners.signal };
  document.addEventListener('pointerdown', onDown, options);
  document.addEventListener('pointermove', onMove, options);
  document.addEventListener('pointerup', release, options);
  document.addEventListener('pointercancel', cancel, options);
  // Dragging a link away ends without `pointerup`.
  document.addEventListener('dragstart', cancel, options);
  // Not while capturing: that would also hear every field that loses the focus.
  window.addEventListener('blur', cancel, { signal: listeners.signal });
  return () => {
    cancel();
    listeners.abort();
  };
}
