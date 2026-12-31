// Conecta la página con el programa que corre en la computadora principal.
// Ofrece las mismas funciones que la página espera: base de datos, usuario y descargas.
(() => {
  const datos = { productos: {}, contactos: {}, registro: {} }, oyentes = [];
  let listo = false, pend = [], yo = null, nombres = {};
  const pedir = async (url, cuerpo) => {
    let r;
    try {
      r = await fetch(url, cuerpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) } : { cache: 'no-store' });
    } catch { throw { code: 'unavailable' } }
    if (r.status === 401) { location.href = '/entrar'; throw { code: 'revoked' } }
    if (!r.ok) throw { code: r.status === 507 ? 'quota_exceeded' : r.status >= 500 ? 'unavailable' : 'invalid_argument' };
    return r.json();
  };
  const foto = c => { const l = Object.entries(datos[c]).map(([id, x]) => ({ id, exists: true, data: () => x.d })); return { docs: l, size: l.length, empty: !l.length, metadata: { fromCache: false, hasPendingWrites: false } } };
  const avisar = c => oyentes.forEach(o => o.c === c && o.f(foto(c)));
  const aplicar = ({ p, d, n }) => { const [c, id] = p.split('/'); if (!datos[c] || datos[c][id]?.n >= n) return; datos[c][id] = { d, n }; if (listo) avisar(c) };
  // Todos los avisos van juntos en una sola franja, arriba del contenido
  const avisos = () => { let e = document.getElementById('avisos'); if (!e) { e = document.createElement('div'); e.id = 'avisos'; e.style.gridColumn = '2'; const n = document.getElementById('nota'); n.before(e); e.append(n) } return e };
  const cartel = t => { let e = document.getElementById('corte'); if (!t) return e?.remove(); if (!e) { e = document.createElement('div'); e.id = 'corte'; e.className = 'nota'; e.setAttribute('role', 'alert'); avisos().prepend(e) } e.textContent = t };

  let intento = 0;
  async function traer() {
    const turno = ++intento;
    try {
      const r = await pedir('/api/datos');
      if (turno !== intento) return;
      for (const c in datos) datos[c] = {};
      yo = r.yo; nombres = r.nombres; if (r.demo) rotulo();
      r.docs.forEach(aplicar); pend.forEach(aplicar); pend = [];
      listo = true; cartel(''); for (const c in datos) avisar(c); cuenta();
    } catch (e) { if (e.code !== 'revoked') setTimeout(() => turno === intento && traer(), 3000) }
  }
  function escuchar() {
    const s = new EventSource('/api/eventos');
    s.onopen = () => { listo = false; traer() };
    s.onmessage = e => { const x = JSON.parse(e.data); listo ? aplicar(x) : pend.push(x) };
    s.onerror = () => {
      cartel('Sin conexión con la computadora principal. Revisa que el programa esté abierto. Se sigue intentando.');
      if (s.readyState === 2) { setTimeout(escuchar, 3000); pedir('/api/yo').catch(() => {}) }
    };
  }
  function rotulo() {
    if (document.getElementById('rot')) return;
    const e = document.createElement('div'); e.id = 'rot'; e.className = 'nota';
    e.textContent = 'Demostración: la empresa, las personas y los números son inventados. Puedes cargar, cambiar y anular lo que quieras.';
    avisos().prepend(e);
  }
  function cuenta() {
    if (document.getElementById('cta')) return;
    const e = document.createElement('div'); e.id = 'cta'; e.style.cssText = 'margin:8px 10px 0;font-size:14px;display:flex;gap:14px;flex-wrap:wrap';
    const n = document.createElement('b'); n.textContent = yo.nombre; e.append(n);
    const enlace = (t, h) => { const a = document.createElement('a'); a.href = h; a.textContent = t; a.style.color = 'var(--link)'; e.append(a) };
    if (yo.admin) enlace('Usuarios', '/usuarios');
    enlace('Salir', '/salir');
    document.querySelector('header').append(e);
  }
  const db = {
    doc: p => ({ set: async d => { const r = await pedir('/api/guardar', { p, d }); aplicar({ p, d, n: r.n }) } }),
    collection: c => ({ onSnapshot: f => { oyentes.push({ c, f }); if (listo) f(foto(c)) } })
  };
  const esperar = () => new Promise(r => { const t = setInterval(() => { if (yo) { clearInterval(t); r() } }, 50) });
  const user = {
    id: async () => { await esperar(); return yo.id }, can: async () => true, isOwner: async () => !!yo?.admin,
    profiles: async ids => { if (ids.some(i => !nombres[i])) try { nombres = await pedir('/api/nombres') } catch { } return Object.fromEntries(ids.map(i => [i, { name: nombres[i] || '' }])) }
  };
  const downloads = { save: async ({ filename, data }) => { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000) } };
  window.claude = { use: async n => ({ db, user, downloads })[n] || null };
  addEventListener('DOMContentLoaded', escuchar);
})();
