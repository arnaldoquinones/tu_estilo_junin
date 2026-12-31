// Versión en un solo archivo HTML: guarda los datos en el navegador (IndexedDB) y, si la persona lo elige,
// también en un archivo .json de la computadora, que se actualiza solo con cada operación.
// Ofrece las mismas funciones que la página espera: base de datos y descargas.
(() => {
  const COL = ['productos', 'contactos', 'registro'], datos = Object.fromEntries(COL.map(c => [c, {}])), oyentes = [];
  const $ = i => document.getElementById(i);
  let base = null, ultima = 0, escribio = false;
  const pedido = r => new Promise((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error) });
  const cerrar = t => new Promise((ok, mal) => { t.oncomplete = () => ok(); t.onabort = t.onerror = () => mal(t.error) });
  const canal = (() => { try { return new BroadcastChannel('tu-estilo-junin') } catch { return null } })();
  const foto = c => { const l = Object.entries(datos[c]).map(([id, d]) => ({ id, exists: true, data: () => d })); return { docs: l, size: l.length, empty: !l.length, metadata: { fromCache: false, hasPendingWrites: false } } };
  const avisar = () => { for (const o of oyentes) o.f(foto(o.c)); recordar() };

  async function leer() {
    const t = base.transaction(['docs', 'otros']), d = t.objectStore('docs');
    const o = t.objectStore('otros'), [claves, valores, u, cambio] = await Promise.all([pedido(d.getAllKeys()), pedido(d.getAll()), pedido(o.get('ultima-copia')), pedido(o.get('cambio'))]);
    for (const c of COL) datos[c] = {};
    claves.forEach((k, i) => { const [c, id] = k.split('/'); if (datos[c]) datos[c][id] = valores[i] });
    ultima = u || 0;
    return cambio || 0;
  }
  const abierta = (async () => {
    const r = indexedDB.open('tu-estilo-junin', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('docs'); r.result.createObjectStore('otros') };
    base = await pedido(r);
    await leer();
    arch = PUEDE && await otro('archivo') || null;
    navigator.storage?.persist?.().catch(() => {});
    return true;
  })().catch(() => { base = null; return false });
  const releer = async () => { if (!base) return; try { await leer(); if (PUEDE) { const h = await otro('archivo'); if (!!h !== !!arch) { arch = h || null; est = 'sin' } } avisar(); await sincronizar() } catch { } };
  if (canal) canal.onmessage = e => e.data === 'recargar' ? location.reload() : releer();
  addEventListener('focus', releer); // por si se cargó algo en otra pestaña

  async function guardar(p, d) {
    const [c, id] = p.split('/');
    if (c === 'registro') escribio = true;
    try {
      const t = base.transaction(['docs', 'otros'], 'readwrite'), f = cerrar(t), o = t.objectStore('otros');
      t.objectStore('docs').put(d, p); sumarCambio(o); await f;
    }
    catch (e) { throw { code: e?.name === 'QuotaExceededError' ? 'quota_exceeded' : 'unknown' } }
    datos[c][id] = d; avisar(); canal?.postMessage('cambio');
    if (PUEDE && !arch && !pregunto) { pregunto = true; crear(true) } else sincronizar();
  }

  /* Archivo .json elegido por la persona. El navegador guarda siempre primero; después se copia todo al archivo.
     Cada versión del archivo lleva una marca: si no es la última que se escribió desde aquí, lo cambiaron en otro lado y no se pisa. */
  const PUEDE = typeof window.showSaveFilePicker === 'function' && !!navigator.locks;
  let arch = null, pregunto = false, est = 'sin'; // sin, ok, permiso, falta, dañado, nuevo, choque, error
  const otro = k => pedido(base.transaction('otros').objectStore('otros').get(k));
  const anotar = async x => { const t = base.transaction('otros', 'readwrite'), f = cerrar(t), o = t.objectStore('otros'); for (const k in x) x[k] === undefined ? o.delete(k) : o.put(x[k], k); await f };
  const sumarCambio = o => { const g = o.get('cambio'); g.onsuccess = () => o.put((g.result || 0) + 1, 'cambio') };
  const marca = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const contenido = m => JSON.stringify({ marca: m, fecha: new Date().toISOString(), productos: Object.values(datos.productos), contactos: Object.values(datos.contactos), operaciones: operaciones() });
  const poner = e => { est = e; franja(); for (const o of oyentes) if (o.c === 'registro') o.f(foto('registro')) };
  async function escribir() {
    const cambio = await leer(), m = marca(), w = await arch.createWritable();
    try { await w.write(contenido(m)); await w.close() } catch (e) { w.abort().catch(() => {}); throw e }
    await anotar({ marca: m, escrito: cambio });
  }
  const leerArchivo = async () => { const t = await (await arch.getFile()).text(); if (!t.trim()) return null; let x; try { x = JSON.parse(t) } catch { } if (!valida(x)) throw { name: 'Dañado' }; return x };
  async function traer(x) {
    await cargar(x, { marca: x.marca || 'sin-marca', escrito: 0, cambio: 0 });
    canal?.postMessage('recargar');
    if (escribio) return location.reload(); // la página recuerda lo que cargó en esta sesión: se empieza de nuevo
    await leer(); avisar();
  }
  let cola = Promise.resolve();
  // elegido: 'archivo' o 'navegador', cuando la persona ya decidió con cuál quedarse
  const sincronizar = elegido => cola = cola.then(() => arch && navigator.locks.request('tu-estilo-junin-archivo', async () => {
    try {
      if (await arch.queryPermission({ mode: 'readwrite' }) !== 'granted') return poner('permiso');
      const x = await leerArchivo(), [mia, cambio, escrito] = [await otro('marca'), await otro('cambio') || 0, await otro('escrito') || 0], pendiente = cambio !== escrito;
      if (!x || elegido === 'navegador') await escribir();
      else if (elegido === 'archivo') await traer(x);
      else if ((x.marca || 'sin-marca') === mia) { if (pendiente) await escribir() }
      else if (pendiente && hayDatos()) return poner('choque');
      else if (escribio) return poner('nuevo');
      else await traer(x);
      if (est !== 'ok') poner('ok');
    } catch (e) { poner(e?.name === 'NotFoundError' ? 'falta' : e?.name === 'Dañado' ? 'dañado' : e?.name === 'NotAllowedError' ? 'permiso' : 'error') }
  })).catch(() => {});
  const TIPO = { types: [{ description: 'Datos de Tu Estilo Junín', accept: { 'application/json': ['.json'] } }] };
  async function permitir() { try { if (await arch.requestPermission({ mode: 'readwrite' }) === 'granted') await sincronizar() } catch { } }
  async function vincular(h) {
    const antes = arch, limpio = { marca: undefined, escrito: -1 };
    arch = h; if (await h.queryPermission({ mode: 'readwrite' }) !== 'granted' && await h.requestPermission({ mode: 'readwrite' }) !== 'granted') { arch = antes; return }
    await anotar({ archivo: h, ...limpio }); est = 'sin'; canal?.postMessage('cambio'); await sincronizar();
  }
  const cancelado = e => { if (e?.name !== 'AbortError') ventana('No se pudo usar el archivo', 'El navegador no dejó abrir o crear ese archivo. Prueba con otra carpeta, como Documentos. Tus datos siguen como estaban.') };
  // solo: se abre sin que nadie toque el botón, al guardar por primera vez. Si no se puede o se cancela, queda el aviso de arriba
  const crear = solo => showSaveFilePicker({ suggestedName: 'Tu-Estilo-Junin-datos.json', ...TIPO }).then(vincular).catch(e => { franja(); if (solo !== true) cancelado(e) });
  const usar = () => showOpenFilePicker(TIPO).then(([h]) => vincular(h)).catch(cancelado);
  const nombre = () => arch ? arch.name : '';
  window.dondeGuarda = () => est === 'ok' ? 'Guardado en ' + nombre() : arch ? 'Guardado solo en este navegador' : '';
  const db = {
    doc: p => ({ set: d => guardar(p, d) }),
    collection: c => ({ onSnapshot: f => { oyentes.push({ c, f }); f(foto(c)) } })
  };

  /* Copias de seguridad */
  const bajar = (nombre, blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000) };
  const sello = () => { const d = new Date, z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}` };
  const enEjemplo = () => $('salir') && !$('salir').hidden;
  const operaciones = () => Object.values(datos.registro).flatMap(d => d.ops || []);
  const hayDatos = () => COL.some(c => Object.keys(datos[c]).length);
  async function anotarCopia() { ultima = Date.now(); const t = base.transaction('otros', 'readwrite'), f = cerrar(t); t.objectStore('otros').put(ultima, 'ultima-copia'); await f; recordar() }
  async function copiar() {
    await leer();
    bajar('Tu-Estilo-Junin-copia-' + sello() + '.json', new Blob([contenido()], { type: 'application/json' }));
    await anotarCopia();
  }
  const downloads = {
    save: async ({ filename, data }) => {
      const copia = filename === 'copia-de-seguridad.json';
      bajar(copia ? (enEjemplo() ? 'copia-del-ejemplo.json' : 'Tu-Estilo-Junin-copia-' + sello() + '.json') : filename, data);
      if (copia && !enEjemplo()) await anotarCopia();
    }
  };
  const valida = x => x && ['productos', 'contactos', 'operaciones'].every(k => Array.isArray(x[k]) && x[k].every(o => o && typeof o.id === 'string' && o.id && !o.id.includes('/'))) && x.operaciones.every(o => typeof o.t === 'string' && Number.isFinite(o.ts));
  async function cargar(x, extra) {
    const t = base.transaction(['docs', 'otros'], 'readwrite'), f = cerrar(t), s = t.objectStore('docs'), o = t.objectStore('otros');
    s.clear();
    x.productos.forEach(p => s.put(p, 'productos/' + p.id));
    x.contactos.forEach(c => s.put(c, 'contactos/' + c.id));
    for (let i = 0; i < x.operaciones.length; i += 100) s.put({ ops: x.operaciones.slice(i, i + 100) }, 'registro/copia-' + i / 100);
    if (extra) for (const k in extra) o.put(extra[k], k); else sumarCambio(o);
    await f; // todo o nada: si algo falla, queda lo que había
  }
  async function reponer(x) { await cargar(x); canal?.postMessage('recargar'); if (est === 'ok') await sincronizar(); location.reload() }

  /* Botones y avisos */
  const el = (t, texto, clase) => { const e = document.createElement(t); if (texto) e.textContent = texto; if (clase) e.className = clase; return e };
  const ventana = (titulo, texto, si, hacer) => {
    const v = el('dialog'), err = el('p', '', 'err'), pie = el('div', '', 'pie'), no = el('button', si ? 'Cancelar' : 'Cerrar', 'b');
    no.onclick = () => v.close(); pie.append(no);
    if (si) { const b = el('button', si); b.onclick = async () => { b.disabled = true; try { await hacer(); v.close() } catch { b.disabled = false; err.textContent = 'No se pudo completar. Tus datos siguen como estaban.' } }; pie.append(b) }
    v.append(el('h3', titulo), el('p', texto), err, pie); v.onclose = () => v.remove(); document.body.append(v); v.showModal();
  };
  function elegir() {
    const i = el('input'); i.type = 'file'; i.accept = '.json,application/json';
    i.onchange = async () => {
      let x; try { x = JSON.parse(await i.files[0].text()) } catch { }
      if (!valida(x)) return ventana('No se puede abrir', 'Ese archivo no es una copia de este sistema, o está dañado. No se cambió nada.');
      const f = new Date(x.fecha), cu = (k, a, b) => k + ' ' + (k === 1 ? a : b), n = cu(x.productos.length, 'producto', 'productos') + ', ' + cu(x.contactos.length, 'cliente o proveedor', 'clientes y proveedores') + ' y ' + cu(x.operaciones.length, 'operación', 'operaciones');
      ventana('Abrir copia de seguridad', `La copia${isNaN(f) ? '' : ' del ' + f.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short', hour12: false })} tiene ${n}.` + (hayDatos() ? ' Va a reemplazar todo lo que hay ahora. Antes se descarga una copia de lo actual.' : ''), hayDatos() ? 'Reemplazar mis datos' : 'Abrir copia', async () => { if (hayDatos()) await copiar(); await reponer(x) });
    };
    i.click();
  }
  const elegirDatos = () => {
    const v = el('dialog'), pie = el('div', '', 'pie');
    const b = (t, c, f) => { const x = el('button', t, c); x.onclick = () => { v.close(); f?.() }; pie.append(x) };
    b('Cancelar', 'b'); b('Abrir uno que ya tengo', 'b', usar); b('Crear archivo nuevo', '', crear);
    v.append(el('h3', arch ? 'Cambiar el archivo de datos' : 'Guardar los datos en un archivo'), el('p', 'Elige una carpeta de tu computadora, como Documentos. El sistema actualiza ese archivo solo, con cada operación.'), el('p', 'Si ya tienes un archivo con datos, usa «Abrir uno que ya tengo». Crear uno encima borra lo que tenía.', 'm'), pie);
    v.onclose = () => v.remove(); document.body.append(v); v.showModal();
  };
  // Dos versiones distintas: se elige una y la otra se descarga antes, para no perder nada
  const resolver = async () => {
    let x; try { x = await leerArchivo() } catch { return sincronizar() }
    if (!x) return sincronizar('navegador');
    const f = d => new Date(d).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short', hour12: false }), ult = l => l.length ? 'última operación del ' + f(l.reduce((a, o) => Math.max(a, o.ts), 0)) : 'sin operaciones';
    const v = el('dialog'), pie = el('div', '', 'pie'), b = (t, c, h) => { const y = el('button', t, c); y.onclick = async () => { v.close(); await h?.() }; pie.append(y) };
    b('Cancelar', 'b');
    b('Usar los del navegador', 'b', async () => { bajar('Tu-Estilo-Junin-archivo-' + sello() + '.json', new Blob([JSON.stringify(x)], { type: 'application/json' })); await sincronizar('navegador') });
    b('Usar los del archivo', '', async () => { if (hayDatos()) await copiar(); await sincronizar('archivo') });
    v.append(el('h3', '¿Con qué datos seguimos?'), el('p', `En el archivo ${nombre()}: ${x.operaciones.length} operaciones, ${ult(x.operaciones)}.`), el('p', `En este navegador: ${operaciones().length} operaciones, ${ult(operaciones())}.`), el('p', 'Los que no elijas se descargan antes como copia.', 'm'), pie);
    v.onclose = () => v.remove(); document.body.append(v); v.showModal();
  };
  const FRANJA = {
    permiso: () => [`Para seguir guardando en ${nombre()}, el navegador necesita tu permiso. Mientras tanto se guarda solo en este navegador.`, 'Permitir', permitir],
    falta: () => [`No se encuentra ${nombre()}. Puede que lo hayan movido o borrado. Los datos siguen en este navegador.`, 'Elegir archivo', elegirDatos],
    dañado: () => [`El archivo ${nombre()} no tiene datos de este sistema o está dañado. No se modificó. Los datos siguen en este navegador.`, 'Elegir archivo', elegirDatos],
    nuevo: () => [`El archivo ${nombre()} cambió en otra computadora.`, 'Cargar lo nuevo', () => sincronizar('archivo')],
    choque: () => [`El archivo ${nombre()} y este navegador tienen datos distintos. Hasta que elijas, no se cambia el archivo.`, 'Elegir', resolver],
    error: () => [`No se pudo escribir en ${nombre()}. Revisa que haya espacio y que otro programa no lo tenga abierto. Los datos siguen en este navegador.`, 'Reintentar', () => sincronizar()]
  };
  function franja() {
    const f = $('archivo'); if (!f) return;
    const x = arch ? FRANJA[est]?.() : !PUEDE ? ['Este navegador no puede guardar en un archivo .json. Usa Chrome o Edge en una computadora. Mientras tanto, los datos quedan solo aquí.', 'Guardar copia', copiar]
      : pregunto || hayDatos() ? ['Todavía no hay un archivo .json. Los datos están solo en este navegador.', 'Crear archivo', elegirDatos]
      : ['La primera vez que guardes algo, elige dónde crear el archivo .json con los datos. Después se guarda solo.', 'Ya tengo un archivo', usar];
    f.hidden = !x; if (x) { f.querySelector('span').textContent = x[0]; const b = f.querySelector('button'); b.textContent = x[1]; b.onclick = x[2] }
    recordar();
  }
  function recordar() {
    const n = operaciones(), primera = n.reduce((a, o) => Math.min(a, o.ts), Infinity), falta = est !== 'ok' && !arch && n.length && Date.now() - Math.max(ultima, primera) > 7 * 864e5;
    if ($('recordar')) $('recordar').hidden = !falta;
  }
  addEventListener('DOMContentLoaded', async () => {
    if (!await abierta) return;
    const c = el('div'), g = el('button', 'Guardar copia', 'l'), a = el('button', 'Abrir copia', 'l');
    c.id = 'copias'; c.style.cssText = 'margin:12px 0 0;display:flex;flex-wrap:wrap'; g.onclick = copiar; a.onclick = elegir; if (PUEDE) { const d = el('button', 'Archivo de datos', 'l'); d.onclick = elegirDatos; c.append(d) } c.append(g, a); $('nav').after(c);
    const r = el('div', '', 'nota'), w = el('div', '', 'wrap'), b = el('button', 'Guardar copia', 'b'), todos = el('div'), nota = $('nota');
    r.id = 'recordar'; r.hidden = true; b.onclick = copiar; w.append(el('span', 'Hace más de una semana que no guardas una copia. Los datos están solo en este navegador.'), b); r.append(w);
    todos.id = 'avisos'; todos.style.gridColumn = '2'; nota.before(todos); const q = el('div', '', 'nota'), qw = el('div', '', 'wrap'); q.id = 'archivo'; q.hidden = true; qw.append(el('span'), el('button', '', 'b')); q.append(qw); todos.append(q, r, nota);
    franja(); sincronizar();
    // Al volver a abrir, el permiso se pide con el primer clic, sin tener que buscar el botón
    let pidio = false;
    document.addEventListener('click', e => { if (est !== 'permiso' || pidio || e.target.closest('#archivo')) return; pidio = true; permitir() }, true);
  });
  window.claude = { use: async n => await abierta ? ({ db, downloads })[n] || null : null };
})();
