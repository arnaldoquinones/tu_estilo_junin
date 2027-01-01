// Sistema de gestión en línea: un solo Worker de Cloudflare con una base D1.
// La página, la letra y el logo van incluidos (los agrega armar-nube.js en ARCHIVOS).
const RUTA = /^(productos|contactos|registro)\/[A-Za-z0-9-]{1,64}$/;
const DIAS = 30, TOPE = 1500000;
const COOKIE = '__Host-pase';

const TABLAS = [
  'CREATE TABLE IF NOT EXISTS usuarios (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, buscar TEXT NOT NULL UNIQUE, sal TEXT NOT NULL, clave TEXT NOT NULL, admin INTEGER NOT NULL DEFAULT 0, activo INTEGER NOT NULL DEFAULT 1)',
  'CREATE TABLE IF NOT EXISTS sesiones (huella TEXT PRIMARY KEY, usuario TEXT NOT NULL, vence INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS docs (p TEXT PRIMARY KEY, d TEXT NOT NULL, n INTEGER NOT NULL, u TEXT, ts INTEGER NOT NULL)',
  'CREATE UNIQUE INDEX IF NOT EXISTS docs_n ON docs (n)',
  'CREATE TABLE IF NOT EXISTS valores (k TEXT PRIMARY KEY, v INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS intentos (quien TEXT NOT NULL, ts INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS intentos_q ON intentos (quien, ts)',
  'CREATE TABLE IF NOT EXISTS carga (lote TEXT NOT NULL, p TEXT NOT NULL, d TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (lote, p))',
  ...TG_TABLAS,
  "INSERT OR IGNORE INTO valores VALUES ('sec', 0), ('epoca', 1), ('copia', 0)"
];
let preparada = null;
const preparar = db => preparada ??= db.batch(TABLAS.map(t => db.prepare(t))).catch(e => { preparada = null; throw e });
// La conexión recomendada se llama DB, pero se acepta cualquier nombre.
const baseDe = env => env.DB?.prepare ? env.DB : Object.values(env).find(x => typeof x?.prepare === 'function' && typeof x?.batch === 'function');

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const azar = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async t => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const iguales = (a, b) => { let r = a.length ^ b.length; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1)); return r === 0 };
// "  María  Pérez" y "maria perez" son la misma persona. La página de ingreso usa la misma regla.
const normal = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const CABEZA = {
  'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Robots-Tag': 'noindex, nofollow',
  'Strict-Transport-Security': 'max-age=31536000', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'Cache-Control': 'no-store',
  'Content-Security-Policy': `default-src 'none'; script-src 'self' ${HUELLAS}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`
};
const resp = (cuerpo, tipo, estado = 200, mas = {}) => new Response(cuerpo, { status: estado, headers: { ...CABEZA, 'Content-Type': tipo, ...mas } });
const json = (x, estado = 200, mas) => resp(JSON.stringify(x), 'application/json; charset=utf-8', estado, mas);
const mal = (error, estado = 400) => json({ error }, estado);
const ir = a => new Response(null, { status: 303, headers: { ...CABEZA, Location: a } });
const E = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

/* Ingreso */
const pase = r => (r.headers.get('Cookie') || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) || '';
async function quien(db, r) {
  const p = pase(r);
  if (!/^[0-9a-f]{64}$/.test(p)) return null;
  return db.prepare('SELECT u.id, u.nombre, u.admin, u.buscar, u.sal, u.clave FROM sesiones s JOIN usuarios u ON u.id = s.usuario WHERE s.huella = ? AND s.vence > ? AND u.activo = 1').bind(await sha(p), Date.now()).first();
}
async function abrirSesion(db, id) {
  const p = azar(32), t = Date.now();
  await db.batch([
    db.prepare('DELETE FROM sesiones WHERE vence < ?').bind(t),
    db.prepare('DELETE FROM intentos WHERE ts < ?').bind(t - 864e5),
    db.prepare('INSERT INTO sesiones VALUES (?, ?, ?)').bind(await sha(p), id, t + DIAS * 864e5)
  ]);
  return { 'Set-Cookie': `${COOKIE}=${p}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${DIAS * 86400}` };
}
// Como máximo 10 intentos fallidos cada 15 minutos por conexión, y 60 por nombre. Se anota antes de verificar.
async function permitido(db, r, nombre) {
  let ip = r.headers.get('CF-Connecting-IP') || 'local';
  if (ip.includes(':')) ip = ip.split(':').slice(0, 4).join(':'); // en IPv6, toda la conexión de una casa
  const t = Date.now(), desde = t - 9e5, a = 'ip ' + ip, b = 'n ' + nombre.slice(0, 80);
  const x = await db.prepare(`INSERT INTO intentos SELECT column1, ?3 FROM (VALUES (?1), (?2))
    WHERE (SELECT COUNT(*) FROM intentos WHERE quien = ?1 AND ts > ?4) < 10 AND (SELECT COUNT(*) FROM intentos WHERE quien = ?2 AND ts > ?4) < 60`).bind(a, b, t, desde).run();
  return x.meta.changes ? () => db.prepare('DELETE FROM intentos WHERE quien IN (?, ?) AND ts = ?').bind(a, b, t).run() : null;
}
const MUCHOS = 'Demasiados intentos. Espera quince minutos.';

// La contraseña nunca llega al servidor: el navegador la transforma (PBKDF2, 600.000 vueltas) y aquí se guarda una huella de ese resultado.
const claveOK = k => typeof k === 'string' && /^[0-9a-f]{64}$/.test(k);
const nombreOK = n => typeof n === 'string' && n.trim() && n.length <= 40 && normal(n);
async function ponerClave(db, nombre, clave, admin) {
  const sal = azar(16), h = await sha(sal + clave), b = normal(nombre);
  const x = await db.prepare(`INSERT INTO usuarios VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1)
    ON CONFLICT (buscar) DO UPDATE SET sal = ?4, clave = ?5, activo = 1, admin = MAX(admin * activo, ?6) RETURNING id`).bind('u' + azar(8), nombre.trim().replace(/\s+/g, ' '), b, sal, h, admin ? 1 : 0).first();
  await db.batch([db.prepare('DELETE FROM sesiones WHERE usuario = ?').bind(x.id), db.prepare('DELETE FROM telegram WHERE usuario = ?').bind(x.id)]);
  return x.id;
}

async function ingresar(db, r, x) {
  if (!nombreOK(x.nombre) || !claveOK(x.clave)) return mal('Escribe tu nombre y tu contraseña.');
  const b = normal(x.nombre), bien = await permitido(db, r, b);
  if (!bien) return mal(MUCHOS, 429);
  const u = await db.prepare('SELECT id, sal, clave FROM usuarios WHERE buscar = ? AND activo = 1').bind(b).first();
  if (!iguales(await sha((u?.sal || '') + x.clave), u?.clave || '')) return mal('El nombre o la contraseña no coinciden.', 403);
  await bien();
  return json({}, 200, await abrirSesion(db, u.id));
}
async function conCodigo(db, r, x, env) {
  const c = env.CODIGO_INICIAL;
  if (!codigoOK(c)) return mal('Falta el código inicial en Cloudflare.', 403);
  if (!nombreOK(x.nombre) || !claveOK(x.clave) || typeof x.codigo !== 'string') return mal('Completa todos los datos.');
  const bien = await permitido(db, r, '*codigo');
  if (!bien) return mal(MUCHOS, 429);
  if (!iguales(await sha(x.codigo.trim()), await sha(c.trim()))) return mal('El código no coincide con el que guardaste en Cloudflare.', 403);
  await bien();
  return json({}, 200, await abrirSesion(db, await ponerClave(db, x.nombre, x.clave, true)));
}
const codigoOK = c => typeof c === 'string' && c.trim().length >= 12;

/* Páginas de ingreso y usuarios */
function hoja(titulo, cuerpo, estado = 200) {
  return resp(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${E(titulo)} - Tu Estilo Junín</title><link rel="stylesheet" href="/letra.css"><link rel="stylesheet" href="/cuentas.css"><script src="/cuentas.js" defer></script></head><body><main><img src="/logo.webp" width="1000" height="202" alt="Tu Estilo Junín"><h1>${E(titulo)}</h1>${cuerpo}<p class="e" id="error" role="alert"></p></main></body></html>`, 'text/html; charset=utf-8', estado);
}
const NUEVA = (r = 'Contraseña') => `<label>${r}<input name="clave" type="password" required minlength="10" maxlength="200" autocomplete="new-password"></label><label>Repite la contraseña<input name="otra" type="password" required autocomplete="new-password"></label><p class="m">Al menos 10 caracteres. Sirven varias palabras seguidas.</p>`;
const NOMBRE = '<label>Nombre<input name="nombre" maxlength="40" required autocomplete="username"></label>';
const hayUsuarios = db => db.prepare('SELECT 1 FROM usuarios WHERE admin = 1 AND activo = 1 LIMIT 1').first();

async function hojaEntrar(db) {
  if (!await hayUsuarios(db)) return ir('/codigo');
  return hoja('Sistema de gestión', `<form data-a="/api/entrar">${NOMBRE}<label>Contraseña<input name="clave" type="password" required autocomplete="current-password"></label><button>Entrar</button></form><p class="m">Si olvidaste la contraseña, pide al administrador que te ponga una nueva.</p>`);
}
async function hojaCodigo(db, env) {
  const hay = await hayUsuarios(db);
  if (!codigoOK(env.CODIGO_INICIAL)) return hoja(hay ? 'Recuperar el acceso' : 'Falta un paso', `<p>En Cloudflare, abre este Worker, entra en Settings y, en Variables and Secrets, agrega un secreto llamado <b>CODIGO_INICIAL</b> con un código de 12 caracteres o más. Después vuelve a cargar esta página.</p>`);
  return hoja(hay ? 'Recuperar el acceso' : 'Crear el administrador', `<p>${hay ? 'Pon una contraseña nueva a un administrador, o crea otro.' : 'Es la primera vez que se abre el sistema.'} El código es el que guardaste en Cloudflare como CODIGO_INICIAL.</p><form data-a="/api/codigo"><label>Código inicial<input name="codigo" type="password" required autocomplete="off"></label>${NOMBRE}${NUEVA()}<button>${hay ? 'Guardar y entrar' : 'Empezar'}</button></form>`);
}
async function hojaUsuarios(db, u, env) {
  let t = '';
  if (u.admin) {
    const l = (await db.prepare('SELECT id, nombre, admin FROM usuarios WHERE activo = 1 ORDER BY admin DESC, nombre').all()).results;
    t = `<ul>${l.map(x => `<li><span>${E(x.nombre)}${x.admin ? ' (administrador)' : ''}</span>${x.id === u.id ? '' : `<form data-a="/api/quitar" data-si="Toca otra vez para quitar"><input type="hidden" name="id" value="${E(x.id)}"><button class="r">Quitar acceso</button></form>`}</li>`).join('')}</ul>
<h2>Agregar una persona</h2><p>Si el nombre ya existe, se le cambia la contraseña y se cierra lo que tenía abierto.</p><form data-a="/api/persona">${NOMBRE}${NUEVA()}<button>Guardar persona</button></form>
${codigoOK(env.CODIGO_INICIAL) ? '<p class="aviso">Ya puedes borrar CODIGO_INICIAL en Cloudflare. Si un día olvidas tu contraseña, lo vuelves a agregar y entras a la dirección del sistema terminada en /codigo.</p>' : ''}`;
  }
  return hoja(u.admin ? 'Usuarios' : 'Mi contraseña', `${t}<h2>Cambiar mi contraseña</h2><form data-a="/api/clave"><input type="hidden" name="nombre" autocomplete="username" value="${E(u.nombre)}"><label>Contraseña actual<input name="actual" type="password" required autocomplete="current-password"></label>${NUEVA('Contraseña nueva')}<button>Cambiar contraseña</button></form>${await hojaTelegram(db, u, env)}<p><a href="/">Volver al sistema</a></p>`);
}

/* Datos */
const docTexto = f => `{"p":"${f.p}","n":${f.n},"d":${f.d}}`; // d ya es JSON: no se vuelve a armar
async function cambios(db, r, u, url) {
  const n = Math.max(0, parseInt(url.searchParams.get('n')) || 0), max = Math.min(300, Math.max(5, parseInt(url.searchParams.get('max')) || 300));
  const [v, d] = await db.batch([db.prepare('SELECT k, v FROM valores'), db.prepare('SELECT p, d, n FROM docs WHERE n > ? ORDER BY n LIMIT ?').bind(n, max)]);
  const k = Object.fromEntries(v.results.map(x => [x.k, x.v]));
  return resp(`{"yo":${JSON.stringify(u.id)},"epoca":${k.epoca},"copia":${k.copia},"mas":${d.results.length === max},"docs":[${d.results.map(docTexto).join(',')}]}`, 'application/json; charset=utf-8');
}
async function guardar(db, u, x) {
  if (typeof x.p !== 'string' || !RUTA.test(x.p) || !x.d || typeof x.d !== 'object' || Array.isArray(x.d)) return mal('dato inválido');
  const reg = x.p.startsWith('registro/');
  // Cada persona escribe solo sus propias operaciones, con su nombre.
  if (reg && !(Array.isArray(x.d.ops) && x.d.ops.length <= 500 && x.d.ops.every(o => o && typeof o.id === 'string' && typeof o.t === 'string' && Number.isFinite(o.ts) && o.u === u.id))) return mal('operación inválida');
  if (!reg && x.d.id !== x.p.split('/')[1]) return mal('dato inválido');
  // e: de qué copia son los datos que tenía la persona. b: qué versión de la ficha editó. Una página vieja no los manda.
  const e = Number.isInteger(x.e) ? x.e : null, b = Number.isInteger(x.b) ? x.b : null;
  const [, f, v] = await db.batch([
    db.prepare("UPDATE valores SET v = v + 1 WHERE k = 'sec'"),
    db.prepare(`INSERT INTO docs SELECT ?1, ?2, v, ?3, ?4 FROM valores WHERE k = 'sec' AND (?6 IS NULL OR ?6 = (SELECT v FROM valores WHERE k = 'epoca'))
      ON CONFLICT (p) DO UPDATE SET d = excluded.d, n = excluded.n, u = excluded.u, ts = excluded.ts
      WHERE CASE ?5 WHEN 1 THEN docs.u = excluded.u ELSE ?7 IS NULL OR docs.n = ?7 OR docs.d = excluded.d END RETURNING n`).bind(x.p, JSON.stringify(x.d), u.id, Date.now(), reg ? 1 : 0, e, b),
    db.prepare("SELECT v FROM valores WHERE k = 'epoca'")
  ]);
  if (f.results.length) return json({ n: f.results[0].n });
  if (e !== null && v.results[0].v !== e) return mal('Se abrió una copia de seguridad y los datos cambiaron. Vuelve a cargar la página y repite esto.', 409);
  return mal(reg ? 'ese registro es de otra persona' : 'Otra persona cambió estos datos recién. Cancela y vuelve a abrirlos para no perder ese cambio.', 409);
}
// Abrir una copia: se sube por partes a una tabla aparte y al final se cambia todo junto. Si algo falla, queda lo que había.
async function subirParte(db, r, url) {
  const lote = url.searchParams.get('lote') || '';
  if (!/^[a-z0-9]{8,40}$/.test(lote)) return mal('dato inválido');
  await db.batch([
    db.prepare('DELETE FROM carga WHERE ts < ?').bind(Date.now() - 36e5),
    db.prepare("INSERT OR REPLACE INTO carga SELECT ?1, json_extract(value, '$.p'), json_extract(value, '$.d'), ?3 FROM json_each(?2)").bind(lote, await r.text(), Date.now())
  ]);
  return json({});
}
async function cambiarTodo(db, u, x) {
  if (typeof x.lote !== 'string' || !Number.isInteger(x.total)) return mal('dato inválido');
  const m = await db.prepare(`SELECT COUNT(*) c, SUM(json_type(d) = 'object' AND length(p) < 80 AND (p GLOB 'productos/?*' OR p GLOB 'contactos/?*' OR p GLOB 'registro/?*')
    AND substr(p, instr(p, '/') + 1) NOT GLOB '*[^A-Za-z0-9-]*' AND (p NOT GLOB 'registro/*' OR json_type(d, '$.ops') = 'array')) bien FROM carga WHERE lote = ?`).bind(x.lote).first();
  if (!m.c || m.c !== x.total || m.bien !== m.c) return mal('La copia llegó incompleta o tiene datos que no son de este sistema.');
  await db.batch([
    db.prepare('DELETE FROM docs'),
    db.prepare("INSERT INTO docs SELECT p, d, (SELECT v FROM valores WHERE k = 'sec') + ROW_NUMBER() OVER (ORDER BY p), ?2, ?3 FROM carga WHERE lote = ?1").bind(x.lote, u.id, Date.now()),
    db.prepare("UPDATE valores SET v = v + ? WHERE k = 'sec'").bind(m.c),
    db.prepare("UPDATE valores SET v = v + 1 WHERE k = 'epoca'"),
    db.prepare('DELETE FROM carga WHERE lote = ?').bind(x.lote)
  ]);
  return json({});
}

const CSS_LETRA = [400, 500, 600, 700].map(p => `@font-face{font-family:"IBM Plex Sans";font-weight:${p};font-display:swap;src:url(/letra/${p}) format("woff2")}`).join('\n');
const binario = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const TIPOS = { css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', webp: 'image/webp', woff2: 'font/woff2' };

async function atender(r, env, ctx) {
  const url = new URL(r.url), ruta = url.pathname, post = r.method === 'POST';
  if (!post && r.method !== 'GET' && r.method !== 'HEAD') return mal('método no permitido', 405);
  // Archivos fijos
  if (!post) {
    if (ruta === '/letra.css') return resp(CSS_LETRA, TIPOS.css);
    if (ruta === '/cuentas.css') return resp(ARCHIVOS.cuentasCss, TIPOS.css);
    if (ruta === '/cuentas.js') return resp(ARCHIVOS.cuentasJs, TIPOS.js);
    if (ruta === '/nube.js') return resp(ARCHIVOS.nubeJs, TIPOS.js);
    if (ruta === '/logo.webp') return resp(binario(ARCHIVOS.logo), TIPOS.webp, 200, { 'Cache-Control': 'public, max-age=604800' });
    if (/^\/letra\/[4-7]00$/.test(ruta)) return resp(binario(ARCHIVOS['letra' + ruta.slice(7)]), TIPOS.woff2, 200, { 'Cache-Control': 'public, max-age=604800' });
    if (ruta === '/robots.txt') return resp('User-agent: *\nDisallow: /\n', 'text/plain');
    if (ruta === '/favicon.ico') return resp(null, 'image/x-icon', 204);
  }
  const aviso = post && ruta === '/telegram'; // lo manda Telegram, no la página: se reconoce por su firma
  if (post) {
    if (!aviso && r.headers.get('Origin') !== url.origin) return mal('origen no permitido', 403);
    if (!(+r.headers.get('Content-Length') <= TOPE)) return mal('demasiado grande', 413);
  }
  const db = baseDe(env);
  if (!db) return hoja('Falta conectar la base', '<p>En Cloudflare, abre este Worker, entra en Bindings y agrega una conexión de tipo D1 database llamada <b>DB</b>. Después vuelve a cargar esta página.</p>', 503);
  await preparar(db);
  if (aviso) return telegram(db, r, env, ctx);
  const cuerpo = async () => { try { const x = await r.json(); return x && typeof x === 'object' ? x : {} } catch { return {} } };

  if (ruta === '/entrar' && !post) return hojaEntrar(db);
  if (ruta === '/codigo' && !post) return hojaCodigo(db, env);
  if (ruta === '/api/entrar' && post) return ingresar(db, r, await cuerpo());
  if (ruta === '/api/codigo' && post) return conCodigo(db, r, await cuerpo(), env);

  const u = await quien(db, r), api = ruta.startsWith('/api/');
  if (!u) return api ? mal('sin sesión', 401) : ir('/entrar');
  if (!post) {
    if (ruta === '/') return resp(ARCHIVOS.pagina, 'text/html; charset=utf-8');
    if (ruta === '/usuarios') return hojaUsuarios(db, u, env);
    if (ruta === '/api/cambios') return cambios(db, r, u, url);
    if (ruta === '/api/nombres') return json({ yo: { id: u.id, nombre: u.nombre, admin: !!u.admin }, nombres: Object.fromEntries((await db.prepare('SELECT id, nombre FROM usuarios').all()).results.map(x => [x.id, x.nombre])) });
    if (ruta === '/api/agente') return json({ motores: agMotores(env) });
    return api ? mal('no existe', 404) : ir('/');
  }
  if (ruta === '/api/agente') return agente(db, r, env);
  if (ruta === '/api/telegram') return tgConectar(db, u, env, url.origin);
  if (ruta === '/api/telegram-quitar') { await db.prepare('DELETE FROM telegram WHERE usuario = ?').bind(u.id).run(); return json({ aviso: 'Telegram desconectado.' }) }
  if (ruta === '/api/guardar') return guardar(db, u, await cuerpo());
  if (ruta === '/api/copia') { await db.prepare("UPDATE valores SET v = ? WHERE k = 'copia'").bind(Date.now()).run(); return json({}) }
  if (ruta === '/api/salir') { await db.prepare('DELETE FROM sesiones WHERE huella = ?').bind(await sha(pase(r))).run(); return json({}, 200, { 'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` }) }
  if (ruta === '/api/clave') {
    const x = await cuerpo();
    if (!claveOK(x.actual) || !claveOK(x.clave)) return mal('Completa todos los datos.');
    const bien = await permitido(db, r, u.buscar);
    if (!bien) return mal(MUCHOS, 429);
    if (!iguales(await sha(u.sal + x.actual), u.clave)) return mal('La contraseña actual no coincide.', 403);
    await bien(); await ponerClave(db, u.nombre, x.clave, false);
    return json({ aviso: 'Contraseña cambiada.' }, 200, await abrirSesion(db, u.id));
  }
  if (!u.admin) return mal('Solo el administrador puede hacer esto.', 403);
  if (ruta === '/api/persona') {
    const x = await cuerpo();
    if (!nombreOK(x.nombre) || !claveOK(x.clave)) return mal('Completa todos los datos.');
    if (normal(x.nombre) === u.buscar) return mal('Para cambiar tu contraseña, usa el formulario de abajo.');
    await ponerClave(db, x.nombre, x.clave, false);
    return json({ aviso: 'Guardado. ' + x.nombre.trim() + ' ya puede entrar.' });
  }
  if (ruta === '/api/quitar') {
    const { id } = await cuerpo();
    if (typeof id !== 'string' || id === u.id) return mal('No puedes quitarte a ti.');
    await db.batch([db.prepare('UPDATE usuarios SET activo = 0 WHERE id = ?').bind(id), db.prepare('DELETE FROM sesiones WHERE usuario = ?').bind(id), db.prepare('DELETE FROM telegram WHERE usuario = ?').bind(id)]);
    return json({ aviso: 'Acceso quitado.' });
  }
  if (ruta === '/api/parte') return subirParte(db, r, url);
  if (ruta === '/api/reemplazar') return cambiarTodo(db, u, await cuerpo());
  return mal('no existe', 404);
}

export default {
  async fetch(r, env, ctx) {
    try { return await atender(r, env, ctx) }
    catch (e) {
      console.error(e?.stack || e);
      const lleno = /limit|quota/i.test(e?.message || '');
      if (new URL(r.url).pathname.startsWith('/api/')) return mal(lleno ? 'Se llegó al límite gratuito de hoy en Cloudflare. Se renueva a las 21, hora argentina.' : 'No se pudo completar. Vuelve a intentar.', 503);
      return hoja('No se pudo abrir', `<p>${lleno ? 'Se llegó al límite gratuito de hoy en Cloudflare. Se renueva a las 21, hora argentina.' : 'Hubo un problema con la base de datos. Espera un momento y vuelve a cargar la página.'}</p>`, 503);
    }
  }
};
