/** Keep the choice for this visit even if the browser blocks storage. */
export function deviceSetting<T extends string>(
  name: string,
  options: readonly T[],
  fallback: T,
  show: (value: T) => void,
) {
  const key = 'taskroom.' + name;
  let temporary: T | undefined;
  function read(): T {
    try {
      const saved = localStorage.getItem(key);
      return options.find((value) => value === saved) ?? fallback;
    } catch {
      return temporary ?? fallback;
    }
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
      temporary = value;
    }
  }
  return { read, apply, choose };
}
