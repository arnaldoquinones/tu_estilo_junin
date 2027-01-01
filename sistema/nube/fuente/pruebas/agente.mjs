import { chromium } from 'playwright-core'; import assert from 'assert';
const U = `http://localhost:${process.env.PUERTO||8787}/`, br = await chromium.launch({ executablePath:process.env.CHROME||'/usr/bin/google-chrome', args: ['--no-sandbox'] });
const c = await br.newContext({ locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires', viewport: { width: 1366, height: 900 } }), a = await c.newPage(); a.setDefaultTimeout(7000);
a.on('console', m => ['error', 'warning'].includes(m.type()) && console.log('consola:', m.text().slice(0, 300))); a.on('pageerror', e => console.log('ERROR', e.stack));
const est = () => a.waitForFunction(() => document.getElementById('est')?.textContent === 'Datos compartidos al día');
const T = i => a.$eval(i, e => e.innerText), ir = h => a.evaluate(h => { location.hash = h }, h);
const ok = async () => { await a.click('#dok'); await a.waitForFunction(() => !document.getElementById('dlg').open); await a.waitForTimeout(150) };
await a.goto(U);
for (const [k, v] of Object.entries({ codigo: 'prueba-codigo-123', nombre: 'Arnaldo', clave: 'clave de prueba', otra: 'clave de prueba' })) await a.fill(`[name=${k}]`, v);
await a.click('button'); await est();
const fc = a.waitForEvent('filechooser'); await a.click('text=Abrir copia'); await (await fc).setFiles('copia.json');
const nav = a.waitForEvent('load'); await a.click('dialog .pie button:not(.b)'); await nav; await est();

// El pedido pasa solo a Producción
const xo = async () => { await ir('#produccion'); await a.waitForTimeout(100); return (await a.$$eval('#xo tbody tr', l => l.map(e => e.innerText.replace(/\s+/g, ' ')))).filter(x => /Bandera|Solo fab|Delantal|Jean/.test(x)) };
await ir('#pedidos'); await a.click('#v-pedidos [data-a=pedido]'); await a.fill('#ecli', 'Franco prueba'); await a.fill('#epara', '2027-03-10');
const l0 = [['Bandera bordada', '10', '5000', '1000'], ['Delantal de gabardina', '100'], ['Calza deportiva, talle S', '8', '', '', 1], ['Jean recto azul, talle 40', '200']];
for (let n = 0; n < l0.length; n++) {
  const [nom, q, x, h, srv] = l0[n]; if (n) await a.click('[data-a=itmas]');
  await a.fill('#e_n_' + n, nom); if (srv) await a.selectOption('#e_t_' + n, 's'); await a.fill('#e_q_' + n, q); if (x) await a.fill('#e_x_' + n, x); if (h) await a.fill('#e_h_' + n, h);
}
console.log('casilla:', await T('#eot')); await a.screenshot({ path: 'ped.png' }); await ok();
let l = await xo(); console.log(l); assert.equal(l.length, 3); assert(!l.some(x => /Jean/.test(x)));
const abrir = async () => { await ir('#pedidos'); await a.fill('#eb', 'franco'); await a.waitForTimeout(150); await a.click('#el [data-a=verped]') };
await abrir(); await a.click('#fd [data-a=pedido]:not([data-r])'); await a.fill('#e_q_0', '6'); await a.fill('#e_q_1', '120'); await a.fill('#epara', '2027-03-20');
console.log('edición:', await T('#eot')); await ok(); l = await xo(); console.log(l);
assert.equal(l.length, 3); assert(l.every(x => x.includes('20/03'))); assert(l.some(x => /Bandera.*0 de 6/.test(x)));
const fila = a.locator('#xo tr', { hasText: 'Bandera' }); await fila.locator('[data-a=producir]').click(); await a.fill('#hq', '4'); await a.screenshot({ path: 'prod.png' }); await ok();
assert((await xo()).some(x => /4 de 6/.test(x)));
await abrir(); await a.click('#fd [data-a=entregar]'); console.log('entrega:', await T('#uft')); await ok(); console.log('quedan:', await xo());
assert(!(await xo()).some(x => /Bandera|Solo fab|Delantal/.test(x)));
await a.reload(); await est(); assert(!(await xo()).length); assert(!(await a.innerText('body')).includes('NaN'));

// Agente
await ir('#asistente'); const listo = async () => { await a.waitForTimeout(60); await a.waitForFunction(() => !document.getElementById('chb').disabled) };
await a.click('text=¿Qué es lo más urgente hoy?'); await listo();
assert(await a.$('#chat .el b')); assert(!await a.$('#chat img')); assert.equal((await a.$$('#chat .el li')).length, 2);
await a.fill('#chp', 'Carga el pedido de hotel'); await a.press('#chp', 'Enter'); await listo(); await a.screenshot({ path: 'chat.png' }); console.log(await T('#chat'));
await a.click('#chat .prop [data-a=usarprop]'); assert.equal(await a.inputValue('#e_q_0'), '300'); assert(await a.inputValue('#e_x_0')); console.log('form:', await T('#eot'), await a.inputValue('#ecli')); await ok();
await a.selectOption('#chm', 'gratis'); await a.fill('#chp', 'probar todo'); await a.click('#chb'); await listo(); console.log(await T('#chat'));
await a.locator('#chat [data-a=usarprop]').nth(0).click(); await ok();
await a.locator('#chat [data-a=usarprop]').nth(1).click(); await ok();
await a.locator('#chat [data-a=usarprop]').nth(2).click(); assert((await T('#ci')).includes('Piqué'));
await ir('#caja'); assert((await T('#kv')).includes('Luz'));
await ir('#asistente'); for (let i = 0; i < 9; i++) { await a.fill('#chp', 'hola'); await a.click('#chb'); await listo() }
assert((await T('#chat')).includes('tope de consultas'));
await br.close(); console.log('BIEN');
