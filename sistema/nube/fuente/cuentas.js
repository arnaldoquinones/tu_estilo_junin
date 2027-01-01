// Formularios de ingreso y usuarios. La contraseña se transforma aquí y nunca viaja tal como se escribe.
const normal = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
async function transformar(nombre, clave) {
  const t = new TextEncoder(), k = await crypto.subtle.importKey('raw', t.encode(clave.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: t.encode('tu-estilo-junin|' + normal(nombre)), iterations: 600000 }, k, 256);
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const error = document.getElementById('error');
for (const f of document.querySelectorAll('form')) {
  const b = f.querySelector('button'), texto = b.textContent;
  f.addEventListener('submit', async e => {
    e.preventDefault(); error.textContent = ''; error.className = 'e';
    if (f.dataset.si && b.textContent !== f.dataset.si) { b.textContent = f.dataset.si; setTimeout(() => b.textContent = texto, 5000); return }
    const x = Object.fromEntries(new FormData(f));
    if ('otra' in x && x.clave !== x.otra) { error.textContent = 'Las dos contraseñas no son iguales.'; return }
    if ('otra' in x && normal(x.clave) === normal(x.nombre)) { error.textContent = 'La contraseña no puede ser el nombre.'; return }
    delete x.otra; b.disabled = true;
    try {
      for (const c of ['clave', 'actual']) if (c in x) x[c] = await transformar(x.nombre, x[c]);
      const r = await fetch(f.dataset.a, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) }), d = await r.json();
      if (r.status === 401) return location.replace('/entrar');
      if (!r.ok) throw new Error(d.error);
      if (d.enlace) { // conectar Telegram: el enlace se muestra, no se guarda
        const a = document.createElement('a'), p = document.createElement('p'); a.href = d.enlace; a.textContent = d.texto; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.className = 'enlace'; p.className = 'm'; p.textContent = d.nota;
        return f.replaceChildren(a, p);
      }
      if (!d.aviso) return location.replace('/');
      try { sessionStorage.setItem('aviso', d.aviso) } catch { }
      location.reload();
    } catch (e) { error.textContent = e instanceof TypeError ? 'No hay conexión. Revisa internet y vuelve a intentar.' : e.message; b.disabled = false; b.textContent = texto }
  });
}
try { const a = sessionStorage.getItem('aviso'); if (a) { error.className = 'bien'; error.textContent = a; document.querySelector('h1').after(error); sessionStorage.removeItem('aviso') } } catch { }
