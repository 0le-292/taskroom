/** Keep the choice for this visit even if the browser blocks storage. */
export function deviceSetting<T extends string>(
  name: string,
  options: readonly T[],
  fallback: T,
  show: (value: T) => void,
) {
  const key = 'taskroom.' + name;
  let temporary: { value: T; previous: string | null | undefined } | undefined;

  function stored() {
    try {
      return localStorage.getItem(key);
    } catch {
      return undefined;
    }
  }

  function read(): T {
    const saved = stored();
    // A full store still returns the previous value. Respect a later change from another tab.
    if (temporary && (saved === undefined || saved === temporary.previous)) return temporary.value;
    temporary = undefined;
    return options.find((value) => value === saved) ?? fallback;
  }

  function apply(value = read()) {
    show(value);
  }

  function choose(value: T) {
    apply(value);
    try {
      localStorage.setItem(key, value);
      temporary = undefined;
    } catch {
      temporary = { value, previous: stored() };
    }
  }
  return { read, apply, choose };
}
