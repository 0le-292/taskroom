f='web/tests/timeline.spec.ts'; s=open(f).read()
s=s.replace("""  await signIn(page, email, password);
  await visit(page, `/projects/${project}`);
  const panel = page.getByRole('tabpanel');""","""  await page.addInitScript(() => {
    const log: string[] = ((window as never as { L: string[] }).L = []);
    const t0 = performance.now();
    const add = (s: string) => log.push(Math.round(performance.now() - t0) + ' ' + s);
    for (const type of ['pointerdown','pointermove','pointerup','pointercancel','mousedown','mouseup','click','blur','focus','dragstart','selectstart','keydown','lostpointercapture'])
      window.addEventListener(type, (e) => {
        const p = e as PointerEvent; const el = e.target as Element;
        if ((type === 'blur' || type === 'focus') && e.target !== window) return;
        add(type + ' ' + (p.clientX ?? '') + ',' + (p.clientY ?? '') + ' b' + p.button + ' id' + p.pointerId + ' ' + p.pointerType + ' ' + (el.className ?? 'win') + ' held:' + !!document.querySelector('.timeline-content[data-held]'));
      }, true);
    const fetch0 = window.fetch;
    window.fetch = async (...a) => { const r = a[0] as Request | string; const u = typeof r === 'string' ? r : r.url; const m = (a[1]?.method ?? 'GET'); add('fetch ' + m + ' ' + u.slice(-60)); try { const x = await fetch0(...a); add('done ' + x.status + ' ' + u.slice(-40)); return x; } catch (x) { add('fail ' + String(x) + ' ' + u.slice(-40)); throw x; } };
  });
  await signIn(page, email, password);
  await visit(page, `/projects/${project}`);
  const panel = page.getByRole('tabpanel');""")
s=s.replace("test.afterEach(async () => {","""test.afterEach(async ({ page }, info) => {
  if (info.status !== info.expectedStatus) {
    const at = (info.errors[0]?.stack ?? '').split('\\n').filter((l) => l.includes('timeline.spec')).join('|');
    console.log('DIAG ' + info.title.slice(0, 30) + ' ' + at);
    const l = await page.evaluate(() => (window as never as { L: string[] }).L.slice(-70));
    for (const x of l) console.log('DIAG   ' + x);
  }
""",1)
open(f,'w').write(s)
