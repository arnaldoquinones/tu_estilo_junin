/* El Asistente por Telegram. Telegram avisa cada mensaje en POST /telegram; aquí se comprueba quién es, se consulta
   al mismo modelo que usa la página y se contesta. Solo lee: lo único que prepara son mensajes, que manda una persona.
   CALC son los cálculos y herramientas de la página: armar-nube.js los copia de sistema/index.html, no se repiten acá.
   Hace falta el secreto TELEGRAM_TOKEN en Cloudflare. Cada persona conecta su Telegram desde Usuarios. */
const TG_TABLAS = [
  'CREATE TABLE IF NOT EXISTS telegram (chat TEXT PRIMARY KEY, usuario TEXT NOT NULL UNIQUE, ejemplo INTEGER NOT NULL DEFAULT 0, charla TEXT, motor TEXT, ts INTEGER NOT NULL DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS telegram_codigos (huella TEXT PRIMARY KEY, usuario TEXT NOT NULL, vence INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS telegram_vistos (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL)'
];
const TG_MIN = 15, TG_VUELTAS = 6, TG_RECUERDA = 5, TG_LARGO = 40000, TG_OLVIDA = 6 * 36e5;
const TG_HERR = AG_HERR.filter(h => !h.name.startsWith('preparar_') || h.name === 'preparar_mensaje');
const TG_GUIA = AG_GUIA.replace(/Qué puedes hacer:[\s\S]*?(?=\n\nAl escribirle a un cliente:)/, () => `Estás contestando por Telegram, en el celular de la persona: sé todavía más breve.

Qué puedes hacer:
- Consultar todo lo que muestran las herramientas.
- Calcular cotizaciones y preparar mensajes para clientes o proveedores. El mensaje preparado le llega a la persona aparte, listo para reenviar: no lo repitas en tu respuesta ni digas que ya se envió.

Qué no puedes hacer: cargar pedidos, órdenes de producción, compras o vencimientos, registrar pagos o cobros, cambiar precios, dar descuentos, corregir stock ni borrar. Por Telegram no se carga nada: si te lo piden, di que se hace en el sistema y en qué sección.`);
const TG_AYUDA = `Soy el asistente de Tu Estilo Junín. Pregúntame como a un administrativo:

- ¿Qué es lo más urgente hoy?
- ¿Cuánto hay de remera negra talle M?
- ¿Quién nos debe, y desde cuándo?
- Prepara un mensaje para avisar que un pedido está listo

Consulto y preparo mensajes. No cargo ni envío nada.

/nueva empieza una charla nueva
/ejemplo usa datos inventados, para practicar
/real vuelve a los datos del negocio`;

const tgToken = env => { const t = String(env.TELEGRAM_TOKEN || '').trim(); return /^\d+:[\w-]{30,}$/.test(t) ? t : '' };
const tgFirma = env => sha('aviso-telegram|' + tgToken(env)); // con esto Telegram demuestra que el aviso es suyo
async function tg(env, metodo, datos) {
  let x;
  try { x = await (await fetch(`https://api.telegram.org/bot${tgToken(env)}/${metodo}`, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos || {}) })).json() } catch { }
  if (!x?.ok) console.error('telegram', metodo, x?.error_code, x?.description); // nunca la dirección: lleva el token
  return x?.ok ? x.result : null;
}
const tgHtml = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const tgLimpio = t => CALC.sinTabla(t).replace(/^#+\s*(.+)$/gm, '**$1**').replace(/^[ \t]*[-*•][ \t]+/gm, '• ').replace(/\n{3,}/g, '\n\n').trim();
function tgPartes(t, n = 3500) { const l = []; while (t.length > n) { let i = t.lastIndexOf('\n', n); if (i < n / 2) i = n; l.push(t.slice(0, i)); t = t.slice(i).trim() } return t ? [...l, t] : l }
async function tgDecir(env, chat, texto, boton) {
  const partes = tgPartes(texto);
  for (const [n, p] of partes.entries()) {
    const m = { chat_id: chat, text: tgHtml(p), parse_mode: 'HTML', link_preview_options: { is_disabled: true } };
    // si el formato o el botón no le gustan a Telegram, va el texto solo
    if (!await tg(env, 'sendMessage', boton && n === partes.length - 1 ? { ...m, reply_markup: { inline_keyboard: [[boton]] } } : m)) await tg(env, 'sendMessage', { chat_id: chat, text: p });
  }
}

/* Conexión de cada persona, desde la página Usuarios */
async function tgConectar(db, u, env, origen) {
  if (!tgToken(env)) return mal('Falta TELEGRAM_TOKEN en Cloudflare, o no está completo.', 409);
  const yo = await tg(env, 'getMe');
  if (!yo) return mal('Telegram no reconoce el token. Revisa TELEGRAM_TOKEN en Cloudflare.', 409);
  if (!await tg(env, 'setWebhook', { url: origen + '/telegram', secret_token: await tgFirma(env), allowed_updates: ['message'] })) return mal('Telegram no aceptó la conexión. Vuelve a intentar.', 503);
  await tg(env, 'setMyCommands', { commands: [['nueva', 'Empezar una charla nueva'], ['ejemplo', 'Usar datos inventados'], ['real', 'Usar los datos del negocio'], ['ayuda', 'Qué puedo preguntar']].map(([command, description]) => ({ command, description })) });
  const c = azar(12), t = Date.now();
  await db.batch([db.prepare('DELETE FROM telegram_codigos WHERE vence < ? OR usuario = ?').bind(t, u.id), db.prepare('INSERT INTO telegram_codigos VALUES (?, ?, ?)').bind(await sha(c), u.id, t + TG_MIN * 6e4)]);
  return json({ enlace: `https://t.me/${yo.username}?start=${c}`, texto: 'Abrir Telegram y tocar Iniciar', nota: `Sirve una sola vez y vence en ${TG_MIN} minutos. No se lo pases a nadie.` });
}
async function tgVincular(db, chat, codigo) {
  const c = await db.prepare('DELETE FROM telegram_codigos WHERE huella = ? RETURNING usuario, vence').bind(await sha(codigo)).first();
  if (!c || c.vence < Date.now()) return null;
  const u = await db.prepare('SELECT nombre FROM usuarios WHERE id = ? AND activo = 1').bind(c.usuario).first();
  if (!u) return null;
  await db.batch([db.prepare('DELETE FROM telegram WHERE chat = ? OR usuario = ?').bind(chat, c.usuario), db.prepare('INSERT INTO telegram (chat, usuario) VALUES (?, ?)').bind(chat, c.usuario)]);
  return u.nombre;
}
async function hojaTelegram(db, u, env) {
  if (!tgToken(env)) return u.admin ? '<h2>Telegram</h2><p>Para preguntarle al Asistente por Telegram, falta agregar en Cloudflare el secreto <b>TELEGRAM_TOKEN</b>, con el token del bot.</p>' : '';
  const hay = await db.prepare('SELECT 1 FROM telegram WHERE usuario = ?').bind(u.id).first();
  return `<h2>Telegram</h2><p>${hay ? 'Tu Telegram está conectado: puedes preguntarle al Asistente desde ahí.' : 'Conecta tu Telegram para preguntarle al Asistente desde el celular.'} Las consultas y las respuestas pasan por Telegram.</p><form data-a="/api/telegram"><button>${hay ? 'Conectar otro Telegram' : 'Conectar mi Telegram'}</button></form>${hay ? '<form data-a="/api/telegram-quitar"><button class="r">Desconectar mi Telegram</button></form>' : ''}`;
}

/* Mensajes que llegan */
// Los datos quedan en memoria mientras nadie guarde nada nuevo, para no rehacer la cuenta en cada mensaje
let tgVer = '';
async function tgDatos(db, ejemplo) {
  const dia = new Date(Date.now() - 108e5).toISOString().slice(0, 10);
  let ver = 'ejemplo ' + dia, docs = null;
  if (!ejemplo) {
    const v = Object.fromEntries((await db.prepare("SELECT k, v FROM valores WHERE k IN ('sec', 'epoca')").all()).results.map(x => [x.k, x.v]));
    ver = `${v.epoca} ${v.sec} ${dia}`;
    if (ver !== tgVer) docs = (await db.prepare('SELECT p, d FROM docs').all()).results;
  }
  return () => { if (ver === tgVer) return; if (!ejemplo && !docs) throw new Error('los datos cambiaron'); tgVer = ''; CALC.cargar(docs); tgVer = ver };
}
async function tgContestar(db, env, f, texto) {
  const motor = agMotores(env)[0], chat = f.chat;
  if (!motor) return tgDecir(env, chat, 'Falta conectar un modelo en Cloudflare.');
  const leer = async () => { const x = await db.prepare('SELECT charla, motor, ts FROM telegram WHERE chat = ?').bind(chat).first(); return x?.charla && x.motor === motor && Date.now() - x.ts < TG_OLVIDA ? JSON.parse(x.charla) : [] };
  const antes = (await leer()).flat(), esta = [{ de: 'persona', texto: '[' + CALC.hoy() + (f.ejemplo ? ', datos de ejemplo' : '') + ']\n' + texto }], tarjetas = [];
  let final = '';
  for (let paso = 0; ; paso++) {
    if (paso === TG_VUELTAS) throw agError('La consulta dio demasiadas vueltas. Prueba con algo más puntual.');
    if (!await agCupo(db, env)) throw agError(AG_LLENO);
    await tg(env, 'sendChatAction', { chat_id: chat, action: 'typing' });
    const r = await (motor === 'claude' ? conClaude : conGratis)(env, [...antes, ...esta], TG_GUIA, TG_HERR);
    if (!r.texto && !r.usos.length) throw agError('El asistente no contestó. Vuelve a intentar.');
    esta.push({ de: 'agente', crudo: r.crudo });
    if (!r.usos.length) { final = r.texto; break }
    // entre poner los datos y usarlos no hay esperas: otra persona escribiendo a la vez no los puede cambiar
    const poner = await tgDatos(db, f.ejemplo); poner();
    esta.push({ de: 'datos', l: r.usos.map(u => {
      const x = TG_HERR.some(h => h.name === u.nombre) ? CALC.usar(u.nombre, u.datos, f.nombre) : { texto: 'Por Telegram no se puede. Se hace en el sistema.', error: 1 };
      tarjetas.push(...x.tarjetas || []); return { id: u.id, texto: x.texto, ...(x.error ? { error: 1 } : {}) };
    }) });
  }
  await tgDecir(env, chat, tgLimpio(final) + (f.ejemplo ? '\n\n(Con datos de ejemplo)' : ''));
  for (const t of tarjetas) await tgDecir(env, chat, t.x, { text: 'Abrir en WhatsApp', url: `https://wa.me/${t.wa}?text=${encodeURIComponent(t.x)}` });
  // se vuelve a leer: pudo terminar otra consulta mientras tanto. Se recuerdan las últimas, enteras
  let l = [...await leer(), esta].slice(-TG_RECUERDA);
  while (l.length && JSON.stringify(l).length > TG_LARGO) l = l.slice(1);
  await db.prepare('UPDATE telegram SET charla = ?, motor = ?, ts = ? WHERE chat = ? AND ejemplo = ?').bind(JSON.stringify(l), motor, Date.now(), chat, f.ejemplo).run();
}
async function tgMensaje(db, env, m) {
  const chat = String(m.chat.id), t = String(m.text || '').trim(), [, orden, resto] = t.match(/^\/(\w+)(?:@\w+)?(?:\s+(\S+))?/) || [];
  if (orden === 'start' && resto) {
    const n = await tgVincular(db, chat, resto);
    if (n) return tgDecir(env, chat, `Listo, ${n}. Tu Telegram quedó conectado.\n\n${TG_AYUDA}`);
    return tgDecir(env, chat, 'Ese enlace ya se usó o venció. Pide otro en el sistema, en Usuarios o Mi contraseña.');
  }
  const f = await db.prepare('SELECT t.chat, t.ejemplo, u.nombre FROM telegram t JOIN usuarios u ON u.id = t.usuario WHERE t.chat = ? AND u.activo = 1').bind(chat).first();
  if (!f) return tgDecir(env, chat, 'Este bot es privado. Si trabajas en Tu Estilo Junín, entra al sistema y conecta tu Telegram en Usuarios o Mi contraseña.');
  if (orden === 'nueva' || orden === 'ejemplo' || orden === 'real') {
    const e = orden === 'ejemplo' ? 1 : orden === 'real' ? 0 : f.ejemplo;
    await db.prepare('UPDATE telegram SET charla = NULL, ejemplo = ? WHERE chat = ?').bind(e, chat).run();
    return tgDecir(env, chat, `Charla nueva. ${e ? 'Uso **datos de ejemplo**, todos inventados. Con /real vuelves a los del negocio.' : 'Uso los **datos del negocio**.'}`);
  }
  if (orden) return tgDecir(env, chat, TG_AYUDA);
  if (!t) return tgDecir(env, chat, 'Por ahora solo entiendo mensajes escritos.');
  if (t.length > 4000) return tgDecir(env, chat, 'El mensaje es muy largo. Mándalo más corto.');
  try { await tgContestar(db, env, f, t) }
  catch (e) { if (!e.agente) console.error(e?.stack || e); await tgDecir(env, chat, e.agente || 'No se pudo contestar. Vuelve a intentar.') }
}
async function telegram(db, r, env, ctx) {
  if (!tgToken(env) || !iguales(r.headers.get('X-Telegram-Bot-Api-Secret-Token') || '', await tgFirma(env))) return mal('no permitido', 403);
  let x; try { x = await r.json() } catch { }
  const m = x?.message;
  if (!Number.isInteger(x?.update_id) || m?.chat?.type !== 'private' || m.from?.is_bot) return json({}); // en grupos no contesta
  // si la respuesta tarda, Telegram manda de nuevo el mismo mensaje: se atiende una sola vez
  const [, v] = await db.batch([db.prepare('DELETE FROM telegram_vistos WHERE ts < ?').bind(Date.now() - 2 * 864e5), db.prepare('INSERT OR IGNORE INTO telegram_vistos VALUES (?, ?)').bind(x.update_id, Date.now())]);
  if (!v.meta.changes) return json({});
  const p = tgMensaje(db, env, m).catch(e => console.error(e?.stack || e));
  ctx?.waitUntil?.(p); await p;
  return json({});
}
