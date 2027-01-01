// Tres formas en que se podían perder datos entre varias personas. Necesita srv.mjs en marcha y copia.json (demo.mjs).
import { chromium } from 'playwright-core'; import assert from 'assert';
const U = `http://localhost:${process.env.PUERTO||8787}/`, br = await chromium.launch({ executablePath:process.env.CHROME||'/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = async () => { const c = await br.newContext({ locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires', viewport: { width: 1366, height: 900 } }), p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => console.log('ERROR', e.message)); return p };
const est = p => p.waitForFunction(() => document.getElementById('est')?.textContent === 'Datos compartidos al día');
const ir = (p, h) => p.evaluate(h => { location.hash = h }, h), llenar = async (p, x) => { for (const [k, v] of Object.entries(x)) await p.fill(k, v) };
const todo = p => p.evaluate(async () => { const d = []; let n = 0, r; do { r = await (await fetch('/api/cambios?n=' + n)).json(); d.push(...r.docs); n = d.at(-1)?.n || 0 } while (r.mas); return d });
const notas = async p => (await todo(p)).flatMap(d => d.d.ops || []).map(o => o.nota).filter(Boolean);
const veces = async (p, n) => (await notas(p)).filter(x => x === n).length;
const abrirMov = async p => { await ir(p, '#caja'); await p.click('#v-caja [data-a=mov][data-d="1"]') };
const cerrado = p => p.waitForFunction(() => !document.getElementById('dlg').open);
const mov = async (p, n, m) => { await abrirMov(p); await llenar(p, { '#mm': m, '#mn': n }); await p.click('#dok') };
const fallas = [], caso = async (n, f) => { try { await f(); console.log('bien:', n) } catch (e) { fallas.push(n); console.log('FALLA:', n, '·', e.message.split('\n')[0]) } };

const a = await ctx(), m = await ctx();
await a.goto(U); await llenar(a, { '[name=codigo]': 'prueba-codigo-123', '[name=nombre]': 'Arnaldo', '[name=clave]': 'clave de prueba', '[name=otra]': 'clave de prueba' }); await a.click('button'); await est(a);
await a.click('#cta >> text=Usuarios'); const F = '[data-a="/api/persona"] '; await llenar(a, { [F + '[name=nombre]']: 'María', [F + '[name=clave]']: 'maria clave larga', [F + '[name=otra]']: 'maria clave larga' }); await a.click('text=Guardar persona'); await a.waitForSelector('.bien'); await a.click('text=Volver'); await est(a);
await m.goto(U); await llenar(m, { '[name=nombre]': 'maria', '[name=clave]': 'maria clave larga' }); await m.click('button'); await est(m);
const abrirCopia = async () => { const fc = a.waitForEvent('filechooser'); await a.click('text=Abrir copia'); await (await fc).setFiles('copia.json'); const nav = a.waitForEvent('load'); await a.click('dialog[open] .pie button:not(.b)'); await nav; await est(a) };
await abrirCopia(); await m.waitForFunction(() => document.getElementById('ops').textContent.length > 300); await est(m);

// El servidor guarda, pero ninguna respuesta vuelve: la persona lee "No se guardó"
const sinRespuesta = async (p, n, monto) => { await p.route('**/api/guardar', async r => { await r.fetch(); await r.abort() }); await mov(p, n, monto); await p.waitForFunction(() => document.getElementById('de')?.textContent.startsWith('No se guardó'), null, { timeout: 20000 }); await p.unroute('**/api/guardar') };
await caso('lo guardado sin respuesta no se borra con la operación siguiente', async () => {
  await sinRespuesta(m, 'sin respuesta', '1111'); await m.click('#fd [data-a=cerrar]'); await mov(m, 'siguiente', '2222'); await cerrado(m);
  assert.equal(await veces(a, 'sin respuesta'), 1); assert.equal(await veces(a, 'siguiente'), 1);
  await m.waitForFunction(() => document.getElementById('km').textContent.includes('sin respuesta'));
});
await caso('volver a guardar lo mismo no lo duplica', async () => {
  await sinRespuesta(m, 'repetida', '3333'); await m.waitForTimeout(6500); // con la consulta periódica en el medio
  // el reintento también se guarda sin que llegue la respuesta, y recién el tercero termina bien
  await m.route('**/api/guardar', async r => { await r.fetch(); await r.abort() }); await m.click('#dok'); await m.waitForFunction(() => document.getElementById('de')?.textContent.startsWith('No se guardó') && !document.getElementById('dok').disabled, null, { timeout: 20000 }); await m.unroute('**/api/guardar');
  await m.waitForTimeout(6500); await m.click('#dok'); await cerrado(m);
  assert.equal(await veces(a, 'repetida'), 1);
});
await caso('dos personas editan el mismo producto: la segunda no pisa a la primera', async () => {
  for (const p of [a, m]) { await ir(p, '#stock'); await p.locator('#sl [data-a=prod]').first().click() }
  const id = await a.$eval('#sl [data-a=prod]', e => e.dataset.i), precio = async () => (await todo(a)).find(d => d.p === 'productos/' + id).d;
  await a.fill('#pm', '77'); await a.click('#dok'); await cerrado(a);
  await m.fill('#pc', 'OTRO-1'); await m.click('#dok'); await m.waitForFunction(() => /Otra persona/.test(document.getElementById('de')?.textContent) || !document.getElementById('dlg').open);
  assert.equal((await precio()).min, 77);
  await m.click('#fd [data-a=cerrar]'); await m.waitForTimeout(6500); await m.locator('#sl [data-a=prod]').first().click(); assert.equal(await m.inputValue('#pm'), '77'); await m.fill('#pc', 'OTRO-1'); await m.click('#dok'); await cerrado(m);
  const d = await precio(); assert.equal(d.min, 77); assert.equal(d.cod, 'OTRO-1');
});
await caso('al abrir una copia, otra ventana abierta no trae de vuelta lo anterior', async () => {
  await m.route('**/api/cambios*', r => r.abort()); await abrirMov(m); await llenar(m, { '#mm': '5', '#mn': 'tardía' }); await abrirCopia();
  await m.click('#dok'); await m.waitForFunction(() => document.getElementById('de')?.textContent || !document.getElementById('dlg').open);
  const l = await notas(a); assert(!l.includes('siguiente')); assert(!l.includes('tardía')); assert.match(await m.textContent('#de'), /copia/);
  await m.unroute('**/api/cambios*');
});
await br.close(); if (fallas.length) { console.log(fallas.length + ' fallas'); process.exit(1) } console.log('BIEN');
