import sys
p='web/tests/m8-acceptance.spec.ts'
s=open(p).read()
a="      await expect(row(phone, bed).locator('.progress-bar')).toHaveAccessibleName('1 of 4');\n      await row(phone"
assert s.count(a)==1
s=s.replace(a,"""      const bar = await row(phone, bed).locator('.progress-bar').getAttribute('aria-label');
      const pcBar = await row(pc, bed).locator('.progress-bar').getAttribute('aria-label');
      const toasts = await pc.locator('.toast').allTextContents();
      console.log('PROBE', bar, '| pc', pcBar, '| toasts', JSON.stringify(toasts), '|', log.join(' ; '));
      expect(bar).toBe('1 of 4');
      if (bar) return;
      await row(phone""")
b="    const phone = await phoneContext.newPage();\n"
assert s.count(b)==1
s=s.replace(b,b+"""    const log: string[] = [];
    const t0 = Date.now();
    const note = (who: string, what: string, r: { url(): string; method(): string }) => {
      if (/checklist_items\\/records/.test(r.url()) && (r.method() === 'PATCH' || who === 'phone'))
        log.push(`${who} ${what} ${r.method()} ${Date.now() - t0}`);
    };
    for (const [who, p] of [['pc', pc], ['phone', phone]] as const) {
      p.on('request', (r) => note(who, 'start', r));
      p.on('requestfinished', (r) => note(who, 'end', r));
      p.on('requestfailed', (r) => note(who, 'FAILED ' + r.failure()?.errorText, r));
    }
""")
# stop after step 2
c="    await test.step('3 "
i=s.find(c); assert i>0
s=s[:i]+"    if (info.project.name) return;\n"+s[i:]
open(p,'w').write(s)
