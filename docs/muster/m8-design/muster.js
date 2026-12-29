/*
 * Winzige Laufzeit für das Muster (Wegwerf-Code). Kennt genau das, was die Vorlagen in pc.html und phone.html benutzen:
 * {{ wert }}, <sc-if value>, <sc-for list as>, on…-Ereignisse und ref. Baut bei jeder Änderung alles neu auf und
 * merkt sich dabei Eingabemarke und Scrollstand.
 */
class DCLogic {
  constructor(props) { this.props = props; this.state = {}; }
  setState(change) {
    const next = typeof change === 'function' ? change(this.state) : change;
    this.state = { ...this.state, ...next };
    if (this.render) this.render();
  }
}

function start(Component) {
  const params = Object.fromEntries(new URLSearchParams(location.search));
  const props = {};
  for (const key of ['view', 'open', 'project', 'tab', 'panel', 'query', 'accent', 'overlay', 'strength', 'look', 'find']) {
    if (key in params) props[key] = params[key];
  }
  const template = document.getElementById('vorlage').content;
  const root = document.getElementById('muster');
  const app = new Component(props);
  const read = (scope, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), scope);
  const HOLE = /\{\{\s*([\w.]+)\s*\}\}/g;
  const ONE = /^\{\{\s*([\w.]+)\s*\}\}$/;

  function build(node, scope, into) {
    if (node.nodeType === 3) {
      into.append(node.data.replace(HOLE, (_, p) => read(scope, p) ?? ''));
      return;
    }
    if (node.nodeType !== 1) return;
    const name = node.localName;
    if (name === 'sc-if') {
      if (read(scope, node.getAttribute('value').match(ONE)[1])) node.childNodes.forEach((c) => build(c, scope, into));
      return;
    }
    if (name === 'sc-for') {
      const list = read(scope, node.getAttribute('list').match(ONE)[1]) ?? [];
      const as = node.getAttribute('as');
      list.forEach((item) => node.childNodes.forEach((c) => build(c, { ...scope, [as]: item }, into)));
      return;
    }
    const el = document.createElementNS(node.namespaceURI, name);
    let ref;
    for (const { name: key, value } of node.attributes) {
      const whole = value.match(ONE);
      const filled = whole ? read(scope, whole[1]) : value.replace(HOLE, (_, p) => read(scope, p) ?? '');
      if (key === 'ref') ref = filled;
      else if (key.startsWith('on')) {
        const event = key.slice(2);
        if (typeof filled === 'function') el.addEventListener(event === 'change' ? 'input' : event, filled);
      } else if (key === 'value') el.value = filled ?? '';
      else if (key === 'disabled' || key === 'readonly') { if (filled !== false) el.setAttribute(key, ''); }
      else if (filled !== undefined && !(key === 'd' && filled === '')) el.setAttribute(key, filled);
    }
    if (name === 'button' && !el.hasAttribute('type')) el.type = 'button';
    node.childNodes.forEach((c) => build(c, scope, el));
    into.append(el);
    if (typeof ref === 'function') refs.push([ref, el]);
  }

  let refs = [];
  const FIELDS = 'input, textarea, button';
  app.render = () => {
    const fields = [...root.querySelectorAll(FIELDS)];
    const active = fields.indexOf(document.activeElement);
    const label = active >= 0 ? document.activeElement.getAttribute('aria-label') : null;
    const mark = active >= 0 && 'selectionStart' in document.activeElement && document.activeElement.type !== 'date'
      ? document.activeElement.selectionStart : null;
    const scrolls = [...root.querySelectorAll('.scr')].map((e) => [e.scrollTop, e.scrollLeft]);
    refs = [];
    const page = document.createDocumentFragment();
    const values = app.renderVals();
    template.childNodes.forEach((c) => build(c, values, page));
    root.replaceChildren(page);
    refs.forEach(([ref, el]) => ref(el));
    [...root.querySelectorAll('.scr')].forEach((e, i) => { if (scrolls[i]) [e.scrollTop, e.scrollLeft] = scrolls[i]; });
    if (active >= 0 && !root.contains(document.activeElement)) {
      const now = [...root.querySelectorAll(FIELDS)];
      const same = label ? now.find((e) => e.getAttribute('aria-label') === label) : now[active];
      if (same) { same.focus({ preventScroll: true }); if (mark !== null && same.setSelectionRange) same.setSelectionRange(mark, mark); }
    }
  };
  app.render();
  if (app.componentDidMount) app.componentDidMount();
}
