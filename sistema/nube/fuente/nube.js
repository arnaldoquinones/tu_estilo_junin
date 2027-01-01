// Conecta la página con la base de datos en línea. Ofrece las mismas funciones que la página espera: base, usuario y descargas.
(() => {
  const COL = ['productos', 'contactos', 'registro'], datos = Object.fromEntries(COL.map(c => [c, {}])), oyentes = [], CADA = 6000;
  const $ = i => document.getElementById(i);
  let yo = null, nombres = {}, n = 0, epoca = 0, copia = 0, listo = false, saliendo = false;
  async function pedir(url, cuerpo) {
    let r, x;
    try {
      r = await fetch(url, { signal: AbortSignal.timeout(20000), ...cuerpo === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo) } });
      x = await r.json();
    } catch { throw { code: 'unavailable' } }
    if (r.status === 401) { saliendo = true; location.replace('/entrar'); throw { code: 'revoked' } }
    if (!r.ok) throw { code: r.status >= 500 ? 'unavailable' : 'invalid_argument', texto: x.error, estado: r.status, ...(r.status === 409 ? { aviso: x.error } : {}) };
    return x;
  }
  const foto = c => { const l = Object.entries(datos[c]).map(([id, x]) => ({ id, exists: true, data: () => x.d })); return { docs: l, size: l.length, empty: !l.length, metadata: { fromCache: false, hasPendingWrites: false } } };
  const avisar = cs => { for (const o of oyentes) if (cs.has(o.c)) o.f(foto(o.c)); recordar() };
  const aplicar = ({ p, d, n }) => { const [c, id] = p.split('/'); if (!datos[c] || datos[c][id]?.n >= n) return null; datos[c][id] = { d, n }; return c };

  /* Trae lo nuevo cada pocos segundos, solo con la página a la vista */
  let max = 300, corriendo = null, reloj = 0, fallas = 0;
  async function traer() {
    const cs = new Set();
    for (let mas = true; mas;) {
      let r;
      try { r = await pedir(`/api/cambios?n=${n}&max=${max}`) } catch (e) { if (e.estado >= 500 && max > 10) max = Math.ceil(max / 3); throw e }
      if (epoca && r.epoca !== epoca || yo && r.yo !== yo.id) { saliendo = true; location.reload(); return } // se abrió una copia, o entró otra persona
      epoca = r.epoca; copia = r.copia; mas = r.mas;
      for (const d of r.docs) { n = Math.max(n, d.n); const c = aplicar(d); if (c) cs.add(c) }
    }
    if (!yo) { const r = await pedir('/api/nombres'); yo = r.yo; nombres = r.nombres; cuenta() }
    if (!listo) { listo = true; COL.forEach(c => cs.add(c)) }
    if (cs.size) avisar(cs); else recordar();
  }
  const actualizar = () => corriendo ??= traer().then(() => { fallas = 0; cartel('') }, e => {
    if (e.code !== 'revoked' && ++fallas > 1) cartel(e.texto || 'Sin conexión. Hasta que vuelva, no se puede guardar. Se sigue intentando.');
  }).finally(() => { corriendo = null; clearTimeout(reloj); if (!saliendo && !document.hidden) reloj = setTimeout(actualizar, Math.min(6e4, CADA * Math.max(1, fallas))) });
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(reloj); else actualizar() });
  addEventListener('online', actualizar);

  /* Guardar: si la conexión falla se vuelve a mandar lo mismo; repetirlo no duplica nada */
  async function guardar(p, d) {
    if (!yo) throw { code: 'unavailable' };
    const [col, id] = p.split('/'), b = datos[col]?.[id]?.n || 0; // sobre qué versión se hizo el cambio, y de qué copia
    let r;
    for (let i = 0; ; i++) try { r = await pedir('/api/guardar', { p, d, b, e: epoca }); break } catch (e) { if (e.code !== 'unavailable' || i > 1) throw e; await new Promise(f => setTimeout(f, 800 * (i + 1))) }
    const c = aplicar({ p, d, n: r.n }); if (c) avisar(new Set([c])); // n general no cambia: puede haber algo de otra persona en el medio
  }
  const db = {
    doc: p => ({ set: d => guardar(p, d) }),
    alDia: async () => { await corriendo; await traer() },
    collection: c => ({ onSnapshot: f => { oyentes.push({ c, f }); if (listo) f(foto(c)) } })
  };
  const esperar = () => new Promise(r => { const t = setInterval(() => { if (yo) { clearInterval(t); r() } }, 50) });
  const user = {
    id: async () => { await esperar(); return yo.id }, can: async () => true, isOwner: async () => !!yo?.admin,
    profiles: async ids => { if (ids.some(i => !nombres[i])) try { nombres = (await pedir('/api/nombres')).nombres } catch { } return Object.fromEntries(ids.map(i => [i, { name: nombres[i] || '' }])) }
  };

  /* Copias de seguridad: el mismo .json de las otras versiones */
  const bajar = (nombre, blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000) };
  const sello = () => { const d = new Date, z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}` };
  const valores = c => Object.values(datos[c]).map(x => x.d), operaciones = () => valores('registro').flatMap(d => d.ops || []);
  const enEjemplo = () => $('salir') && !$('salir').hidden, hayDatos = () => COL.some(c => Object.keys(datos[c]).length);
  const anotar = () => pedir('/api/copia', {}).then(() => { copia = Date.now(); recordar() }).catch(() => {});
  async function copiar() {
    await corriendo; await traer(); // siempre con lo último de todos
    bajar('Tu-Estilo-Junin-copia-' + sello() + '.json', new Blob([JSON.stringify({ fecha: new Date().toISOString(), productos: valores('productos'), contactos: valores('contactos'), operaciones: operaciones() })], { type: 'application/json' }));
    await anotar();
  }
  const downloads = {
    save: async ({ filename, data }) => {
      if (filename !== 'copia-de-seguridad.json') return bajar(filename, data);
      if (enEjemplo()) return bajar('copia-del-ejemplo.json', data);
      await copiar();
    }
  };
  const ID = /^[A-Za-z0-9-]{1,64}$/;
  const valida = x => x && ['productos', 'contactos', 'operaciones'].every(k => Array.isArray(x[k]) && x[k].every(o => o && typeof o.id === 'string' && ID.test(o.id))) && x.operaciones.every(o => typeof o.t === 'string' && Number.isFinite(o.ts));
  async function reponer(x) {
    const docs = [...x.productos.map(d => ({ p: 'productos/' + d.id, d })), ...x.contactos.map(d => ({ p: 'contactos/' + d.id, d }))];
    for (let i = 0; i < x.operaciones.length; i += 50) docs.push({ p: 'registro/copia-' + i / 50, d: { ops: x.operaciones.slice(i, i + 50) } });
    const total = new Set(docs.map(d => d.p)).size, lote = Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
    for (let i = 0, parte = []; i < docs.length; i++) {
      parte.push(JSON.stringify(docs[i]));
      if (i === docs.length - 1 || parte.length === 200 || parte.reduce((a, t) => a + t.length, 0) > 150000) { await pedir('/api/parte?lote=' + lote, '[' + parte.join(',') + ']'); parte = [] }
    }
    await pedir('/api/reemplazar', { lote, total });
    saliendo = true; location.reload();
  }

  /* Botones y avisos */
  const el = (t, texto, clase) => { const e = document.createElement(t); if (texto) e.textContent = texto; if (clase) e.className = clase; return e };
  const avisos = () => { let e = $('avisos'); if (!e) { e = el('div'); e.id = 'avisos'; e.style.gridColumn = '2'; const n = $('nota'); n.before(e); e.append(n) } return e };
  function cartel(t) { let e = $('corte'); const s = $('est'); if (t) s.textContent = 'Sin conexión a los datos'; else if (e) s.textContent = enEjemplo() ? 'Datos de ejemplo' : 'Datos compartidos al día'; if (!t) return e?.remove(); if (!e) { e = el('div', '', 'nota'); e.id = 'corte'; e.setAttribute('role', 'alert'); avisos().prepend(e) } e.textContent = t }
  const ventana = (titulo, texto, si, hacer) => {
    const v = el('dialog'), err = el('p', '', 'err'), pie = el('div', '', 'pie'), no = el('button', si ? 'Cancelar' : 'Cerrar', 'b');
    no.onclick = () => v.close(); pie.append(no);
    if (si) { const b = el('button', si); b.onclick = async () => { b.disabled = no.disabled = true; err.textContent = ''; try { await hacer(); v.close() } catch (e) { b.disabled = no.disabled = false; err.textContent = e?.texto || 'No se pudo completar. Los datos siguen como estaban.' } }; pie.append(b) }
    v.append(el('h3', titulo), el('p', texto), err, pie); v.onclose = () => v.remove(); document.body.append(v); v.showModal();
  };
  function elegir() {
    const i = el('input'); i.type = 'file'; i.accept = '.json,application/json';
    i.onchange = async () => {
      let x; try { x = JSON.parse(await i.files[0].text()) } catch { }
      if (!valida(x)) return ventana('No se puede abrir', 'Ese archivo no es una copia de este sistema, o está dañado. No se cambió nada.');
      const f = new Date(x.fecha), cu = (k, a, b) => k + ' ' + (k === 1 ? a : b), t = cu(x.productos.length, 'producto', 'productos') + ', ' + cu(x.contactos.length, 'cliente o proveedor', 'clientes y proveedores') + ' y ' + cu(x.operaciones.length, 'operación', 'operaciones');
      if (!(x.productos.length + x.contactos.length + x.operaciones.length)) return ventana('No se puede abrir', 'Esa copia está vacía. No se cambió nada.');
      ventana('Abrir copia de seguridad', `La copia${isNaN(f) ? '' : ' del ' + f.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short', hour12: false })} tiene ${t}. La van a ver todas las personas.` + (hayDatos() ? ' Reemplaza todo lo que hay ahora. Antes se descarga una copia de lo actual.' : ''), hayDatos() ? 'Reemplazar los datos de todos' : 'Abrir copia', async () => { if (hayDatos()) await copiar(); await reponer(x) });
    };
    i.click();
  }
  async function salir() { saliendo = true; try { await pedir('/api/salir', {}) } catch (e) { if (e.code !== 'revoked') { saliendo = false; ventana('No se pudo salir', 'Revisa la conexión y vuelve a intentar.') } return } location.replace('/entrar') }
  function cuenta() {
    const e = el('div'), b = (t, f) => { const x = el('button', t, 'l'); x.onclick = f; e.append(x) };
    e.id = 'cta'; e.style.cssText = 'margin:12px 0 0;display:flex;flex-wrap:wrap;align-items:center'; const q = el('b', yo.nombre); q.style.cssText = 'flex-basis:100%;padding:0 8px;overflow-wrap:anywhere'; e.append(q);
    b(yo.admin ? 'Usuarios' : 'Mi contraseña', () => location.href = '/usuarios');
    b('Guardar copia', () => copiar().catch(() => ventana('No se pudo guardar la copia', 'Revisa la conexión y vuelve a intentar.')));
    if (yo.admin) b('Abrir copia', elegir);
    b('Salir', salir); $('nav').after(e);
  }
  function recordar() {
    if (!yo?.admin) return;
    let r = $('recordar');
    if (!r) {
      r = el('div', '', 'nota'); const w = el('div', '', 'wrap'), b = el('button', 'Guardar copia', 'b'); r.id = 'recordar'; b.onclick = () => copiar().catch(() => {});
      w.append(el('span', 'Hace más de una semana que nadie guarda una copia en su computadora.'), b); r.append(w); avisos().prepend(r);
    }
    const ops = operaciones(); r.hidden = !ops.length || Date.now() - Math.max(copia, ops.reduce((a, o) => Math.min(a, o.ts), Infinity)) < 7 * 864e5;
  }
  // Agente administrativo: la página le pasa la charla y recibe texto o pedidos de datos
  window.agente = {
    motores: async () => (await pedir('/api/agente')).motores,
    pensar: async (motor, charla) => {
      let r, x;
      try { r = await fetch('/api/agente', { method: 'POST', signal: AbortSignal.timeout(100000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ motor, charla }) }); x = await r.json() } catch { throw { aviso: 'No hay conexión con el asistente. Vuelve a intentar.' } }
      if (r.status === 401) { saliendo = true; location.replace('/entrar') }
      if (!r.ok) throw { aviso: x.error || 'El asistente no pudo contestar.' };
      return x;
    }
  };
  window.claude = { use: async n => ({ db, user, downloads })[n] || null };
  addEventListener('DOMContentLoaded', actualizar);
})();
