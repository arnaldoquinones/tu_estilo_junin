// Uso, en una carpeta con miniflare 4: armar worker.mjs, copiar este archivo y falso-telegram.mjs, y correr: node telegram.mjs <carpeta del repositorio>
import { Miniflare } from 'miniflare'; import assert from 'assert'; import crypto from 'crypto'; import fs from 'fs'; import { execFileSync } from 'child_process'; import { createRequire } from 'module';
const repo = process.argv[2], TOKEN = '123456789:' + 'A'.repeat(35);
const calc = corre => createRequire(import.meta.url)(repo + '/sistema/nube/fuente/calculos.js')(fs.readFileSync(repo + '/sistema/index.html', 'utf8')).replace('CORRE = 108e5', 'CORRE = ' + corre);

// Los mismos datos, calculados como en el servidor (hora universal) y como en una computadora de Argentina, dan lo mismo
const filas = d => [...d.prod.map(x => ({ p: 'productos/' + x.id, d: JSON.stringify(x) })), ...d.con.map(x => ({ p: 'contactos/' + x.id, d: JSON.stringify(x) })), ...Array.from({ length: Math.ceil(d.ops.length / 50) }, (_, i) => ({ p: 'registro/r-' + i, d: JSON.stringify({ ops: d.ops.slice(i * 50, i * 50 + 50) }) }))];
const pagina = fs.readFileSync(repo + '/sistema/index.html', 'utf8'), i0 = pagina.indexOf('function demoDatos('), demo = new Function(pagina.slice(i0, pagina.indexOf('function ejemplo()', i0)) + ';return demoDatos(Date.now())')();
fs.writeFileSync('filas.json', JSON.stringify(filas(demo)));
const usos = [['ver_resumen', {}], ['ver_produccion', {}], ['buscar_pedidos', { estado: 'todos' }], ['buscar_pedidos', { estado: 'atrasados' }], ['buscar_productos', { texto: '', tipo: 'todo' }], ['buscar_contacto', { nombre: 'hotel' }], ['ver_numeros', { desde: '2026-10-05', hasta: '2026-12-15' }], ['calcular_cotizacion', { renglones: [{ producto: 'CHO-M', cantidad: 3 }] }]];
const correr = (tz, corre) => { fs.writeFileSync('c.cjs', calc(corre) + `\nCALC.cargar(JSON.parse(require('fs').readFileSync('filas.json')));console.log(JSON.stringify([CALC.hoy(), ...${JSON.stringify(usos)}.map(([n, d]) => CALC.usar(n, d, 'Ana'))]))`); return execFileSync('node', ['c.cjs'], { env: { ...process.env, TZ: tz }, maxBuffer: 1e8 }).toString() };
const A = correr('UTC', '108e5'), B = correr('America/Argentina/Buenos_Aires', '0'); assert.equal(A, B); assert(!A.includes('"error":1'), A.match(/.{200}"error":1/)?.[0]);
console.log('cálculos iguales,', A.length, 'caracteres');

const mf = new Miniflare({ port: 8790, modules: true, scriptPath: 'falso-telegram.mjs', compatibilityDate: '2026-06-01', d1Databases: ['DB'], bindings: { CODIGO_INICIAL: 'prueba-codigo-123', TELEGRAM_TOKEN: TOKEN, TOPE_AGENTE: '45' } });
await mf.ready; const U = 'http://localhost:8790';
try {
  const K = (n, c) => crypto.pbkdf2Sync(c, 'tu-estilo-junin|' + n, 600000, 32, 'sha256').toString('hex');
  const f = async (r, b, ck) => { const x = await fetch(U + r, { method: b ? 'POST' : 'GET', headers: { ...(b ? { Origin: U, 'Content-Type': 'application/json' } : {}), ...(ck ? { Cookie: ck } : {}) }, body: b && JSON.stringify(b), redirect: 'manual' }); const t = await x.text(); let j; try { j = JSON.parse(t) } catch { } return { s: x.status, t, j, ck: x.headers.get('set-cookie')?.split(';')[0] } };
  const firma = crypto.createHash('sha256').update('aviso-telegram|' + TOKEN).digest('hex'), espia = async (q = '') => (await fetch(U + '/__espia' + q)).json(); let n = 100;
  const avisar = (text, { de = 5, id = ++n, clave = firma, tipo = 'private' } = {}) => fetch(U + '/telegram', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': clave, 'Content-Type': 'application/json' }, body: JSON.stringify({ update_id: id, message: { chat: { id: de, type: tipo }, from: { id: de }, ...(text === null ? { voice: {} } : { text }) } }) });
  const decir = async (t, o) => { const r = await avisar(t, o); assert.equal(r.status, 200); return espia() }, textos = l => l.filter(x => x.metodo === 'sendMessage').map(x => x.text);
  const a = (await f('/api/codigo', { nombre: 'Arnaldo', clave: K('arnaldo', 'clave de prueba'), codigo: 'prueba-codigo-123' })).ck;

  // Extraños: sin firma no entra; sin conectar no ve nada y no gasta modelo; en grupos no contesta
  assert.equal((await avisar('hola', { clave: 'x' })).status, 403); assert.equal((await avisar('hola', { clave: '' })).status, 403); assert.equal((await espia()).length, 0);
  let l = await decir('urgente'); assert.equal(l.length, 1); assert(l[0].text.includes('privado'));
  assert.equal((await decir('urgente', { tipo: 'group' })).length, 0);
  assert(textos(await decir('/start inventado'))[0].includes('venció'));
  assert.equal((await f('/api/telegram', {})).s, 401);

  // Conectar: el enlace sirve una sola vez
  assert((await f('/usuarios', null, a)).t.includes('Conectar mi Telegram'));
  const c = (await f('/api/telegram', {}, a)).j, hook = (await espia()).find(x => x.metodo === 'setWebhook'); assert.equal(hook.url, U + '/telegram'); assert.equal(hook.secret_token, firma);
  const cod = c.enlace.match(/^https:\/\/t\.me\/prueba_bot\?start=(\w+)$/)[1];
  assert(textos(await decir('/start ' + cod))[0].startsWith('Listo, Arnaldo')); assert(textos(await decir('/start ' + cod, { de: 6 }))[0].includes('venció'));
  assert(textos(await decir('urgente', { de: 6 }))[0].includes('privado')); assert((await f('/usuarios', null, a)).t.includes('Desconectar'));

  // Base vacía, y después datos cargados por la página
  l = await decir('urgente'); assert(textos(l)[0].includes('<b>Título</b>\n<b>Listo</b> &lt;b&gt; &amp; ya\n• uno\n\n• <b>Hotel</b>: Debe $ 5')); assert(!l.at(-1).mensajes);
  for (const x of JSON.parse(fs.readFileSync('filas.json')).filter(x => !x.p.startsWith('registro/'))) assert.equal((await f('/api/guardar', { p: x.p, d: JSON.parse(x.d) }, a)).s, 200);
  await f('/api/parte?lote=aaaaaaaaaa', JSON.parse(fs.readFileSync('filas.json')).map(x => ({ p: x.p, d: JSON.parse(x.d) })), a); assert.equal((await f('/api/reemplazar', { lote: 'aaaaaaaaaa', total: JSON.parse(fs.readFileSync('filas.json')).length }, a)).s, 200);
  l = await decir('urgente'); let md = l.filter(x => x.metodo === 'MODELO').at(-1); assert(md.mensajes.some(x => x.role === 'tool' && x.content.includes('Egresados')), 'usa los datos nuevos');
  assert(md.mensajes.filter(x => x.role === 'user').length === 2, 'recuerda la pregunta anterior'); assert.deepEqual(md.herramientas.filter(x => x.startsWith('preparar')), ['preparar_mensaje']); assert(md.mensajes[0].content.includes('por Telegram') && !md.mensajes[0].content.includes('tarjeta en pantalla'));

  // Mensaje para un cliente: llega aparte, firmado, con botón; lo que carga datos no está
  await decir('/nueva'); l = (await decir('reclamo')).filter(x => x.metodo === 'sendMessage'); assert.equal(l.length, 2); assert(l[1].text.includes('&lt;b&gt; &amp; listo.\nArnaldo')); assert(l[1].reply_markup.inline_keyboard[0][0].url.startsWith('https://wa.me/')); console.log(l[1].reply_markup.inline_keyboard[0][0].url);
  md = (await decir('cargar')).filter(x => x.metodo === 'MODELO').at(-1); assert(md.mensajes.at(-1).content.includes('Por Telegram no se puede'));
  md = (await decir('todo')).filter(x => x.metodo === 'MODELO').at(-1); const res = md.mensajes.filter(x => x.role === 'tool').slice(-6).map(x => x.content); assert(res.slice(0, 5).every(x => x[0] === '{' || x[0] === '['), res.join('\n')); assert(res[5].includes('no se puede'));

  // Ejemplo, repetidos, a la vez, largo, audio, formato rechazado, vueltas sin fin
  assert(textos(await decir('/ejemplo'))[0].includes('inventados')); assert(textos(await decir('urgente'))[0].endsWith('(Con datos de ejemplo)')); await decir('/real');
  await decir('hola', { id: 900 }); assert.equal((await decir('hola', { id: 900 })).length, 0);
  await espia('?demora=150'); await decir('/nueva'); await espia('?demora=150'); await Promise.all([avisar('uno'), avisar('dos')]); await espia(); md = (await decir('tres')).find(x => x.metodo === 'MODELO'); assert.equal(md.mensajes.filter(x => x.role === 'user').length, 3, 'no pierde charlas simultáneas');
  l = textos(await decir('largo')); assert(l.length > 1 && l.every(x => x.replace(/&\w+;/g, '-').length <= 4096)); assert(textos(await decir(null))[0].includes('escritos'));
  await espia('?falla=malo'); l = (await decir('hola')).filter(x => x.metodo === 'sendMessage'); assert(!l.at(-1).parse_mode);
  l = textos(await decir('vueltas')); assert(l[0].includes('demasiadas vueltas'));
  for (let i = 0; i < 25; i++) l = textos(await decir('hola')); assert(l[0].includes('tope'));

  // Cortar el acceso corta Telegram
  await f('/api/persona', { nombre: 'Franco', clave: K('franco', 'otra clave larga') }, a); const b = (await f('/api/entrar', { nombre: 'Franco', clave: K('franco', 'otra clave larga') })).ck;
  const cf = (await f('/api/telegram', {}, b)).j.enlace.split('=')[1]; assert(textos(await decir('/start ' + cf, { de: 7 })).at(-1).startsWith('Listo, Franco')); const idf = (await f('/api/nombres', null, b)).j.yo.id;
  await f('/api/quitar', { id: idf }, a); assert(textos(await decir('urgente', { de: 7 }))[0].includes('privado'));
  await f('/api/telegram-quitar', {}, a); assert(textos(await decir('urgente'))[0].includes('privado'));
  console.log('BIEN');
} finally { await mf.dispose() }
