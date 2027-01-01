import { iniciarChat } from './bot.js';
const $ = (id) => document.getElementById(id);
const { productos, colores, luz, whatsapp, negocio } = JSON.parse($('datos').textContent);
const { muestra } = negocio;
const porId = Object.fromEntries(productos.map((p) => [p.id, p]));
const pesos = (n) => '$ ' + n.toLocaleString('es-AR');
// FOTOS solo existe en la versión de un único archivo (ver un-archivo.py)
const foto = (id, c) => { const r = `fotos/${id}-${c}.webp`; return window.FOTOS?.[r] || r; };
const el = (tag, props = {}, ...hijos) => { const e = Object.assign(document.createElement(tag), props); e.append(...hijos); return e; };

/* ---------- Entrada del logo, igual que en el sistema: TU ESTILO llega de la izquierda y frena de golpe; JUNIN llega después, de la derecha ---------- */
{
  const marca = document.querySelector('header .logo'), logo = marca.firstElementChild;
  let anda = false;
  const entrar = () => {
    if (anda || !logo.animate || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    anda = true;
    const jun = logo.cloneNode();
    jun.alt = '';
    jun.style.cssText = 'position:absolute;inset:0;clip-path:polygon(64% 65%,110% 65%,110% 130%,64% 130%)';
    marca.append(jun);
    logo.style.clipPath = 'polygon(-5% -10%,110% -10%,110% 65%,64% 65%,64% 130%,-5% 130%)';
    // d es el sentido: se inclina hacia atrás al venir rápido y hacia adelante al frenar
    const pasos = (d, k) => [[0, -110, 'vw', 20], [.4, 0, 'px', 20], [.53, 30 * k, 'px', -20], [.68, -11 * k, 'px', 9], [.83, 4 * k, 'px', -4], [1, 0, 'px', 0]]
      .map(([offset, x, u, g], i) => ({ offset, transform: `translateX(${x * d}${u}) skewX(${g * d}deg)`, easing: i ? 'ease-in-out' : 'linear' }));
    const a = logo.animate(pasos(1, 1), { duration: 1150, fill: 'backwards', delay: 120 });
    const b = jun.animate(pasos(-1, .7), { duration: 1050, fill: 'backwards', delay: 620 });
    const fin = () => { jun.remove(); logo.style.clipPath = ''; anda = false; };
    Promise.all([a.finished, b.finished]).then(fin, fin);
  };
  entrar();
  marca.addEventListener('click', entrar);
}

/* ---------- Pedido (queda guardada en este navegador) ---------- */
const CLAVE = 'pedido-v1';
let lista = [];
try {
  lista = JSON.parse(localStorage.getItem(CLAVE) || '[]').filter((i) => porId[i.id]?.colores.includes(i.color) && porId[i.id].talles.includes(i.talle)
    && Number.isInteger(i.cant) && i.cant > 0 && i.cant < 1000);
} catch { lista = []; }

const renglon = (i) => {
  const p = porId[i.id];
  return `${i.cant} × ${p.nombre}, ${colores[i.color][0].toLowerCase()}${i.talle && i.talle !== 'Único' ? `, talle ${i.talle}` : ''}`;
};
const suma = (items) => items.reduce((t, i) => t + i.cant * porId[i.id].precio, 0);
const total = (items) => `Total: ${pesos(suma(items))}${muestra ? ' (precios de ejemplo)' : ''}`;
const enlace = (texto) => `https://wa.me/${whatsapp}?text=${encodeURIComponent(texto)}`;
const mensaje = (items) => ['Hola. Quiero consultar por este pedido:', ...items.map((i) => '• ' + renglon(i)), total(items)].join('\n');
const EJEMPLO = [{ id: 'estampada', color: 'negro', talle: 'M', cant: 2 }, { id: 'jean', color: 'indigo', talle: '42', cant: 1 }].filter((i) => porId[i.id]);

function paso(cual) {   // pedido, datos o fin
  $('l-vacia').hidden = lista.length > 0;
  $('l-llena').hidden = !lista.length || cual !== 'pedido';
  $('l-datos').hidden = !lista.length || cual !== 'datos';
  $('l-fin').hidden = !lista.length || cual !== 'fin';
  $('l-titulo').textContent = { pedido: 'Tu carrito', datos: 'Tus datos', fin: 'Así terminaría tu compra' }[lista.length ? cual : 'pedido'];
  $('lista').scrollTop = 0;
}
function pintar() {
  try { localStorage.setItem(CLAVE, JSON.stringify(lista)); } catch { /* navegador sin almacenamiento */ }
  const n = lista.reduce((t, i) => t + i.cant, 0);
  $('cuenta').textContent = n; $('ver-lista').setAttribute('aria-label', `Carrito, ${n} ${n === 1 ? 'producto' : 'productos'}`);
  $('l-items').replaceChildren(...lista.map((i, n) => {
    const quitar = el('button', { type: 'button', className: 'l', textContent: 'Quitar', onclick: () => { lista.splice(n, 1); pintar(); $('l-titulo').focus(); } });
    quitar.setAttribute('aria-label', `Quitar ${porId[i.id].nombre}`);
    return el('li', {}, el('img', { src: foto(i.id, i.color), alt: '', width: 56, height: 70, style: `--c:${luz[i.color]}` }), el('span', {}, renglon(i), el('b', { textContent: pesos(i.cant * porId[i.id].precio) })), quitar);
  }));
  document.querySelectorAll('.l-total').forEach((e) => { e.textContent = pesos(suma(lista)); });
  document.querySelectorAll('.l-enviar').forEach((e) => { e.href = enlace(mensaje(lista)); });
  $('globo').textContent = mensaje(lista.length ? lista : EJEMPLO);
  paso('pedido');
}
let reloj;
function avisar(t) { $('av').textContent = t; $('av').hidden = false; clearTimeout(reloj); reloj = setTimeout(() => { $('av').hidden = true; }, 3200); }

document.querySelectorAll('[data-falta]').forEach((b) => { b.onclick = () => avisar(`Falta cargar la cuenta de ${b.dataset.falta}`); });

/* ---------- Catálogo ---------- */
const elegido = Object.fromEntries(productos.map((p) => [p.id, p.colores[0]]));
const marcar = (grupo, b) => grupo.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
document.querySelector('.filtros').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  marcar(e.currentTarget, b);
  e.currentTarget.closest('section').querySelector('.grilla').classList.toggle('todo', !b.dataset.rubro);   // con todo a la vista, el primero va grande
  document.querySelectorAll('.grilla>li[data-id]').forEach((li) => { li.hidden = b.dataset.rubro !== '' && li.dataset.rubro !== b.dataset.rubro; });
});
document.querySelector('.grilla').addEventListener('click', (e) => {
  const b = e.target.closest('[data-color]'); if (!b) return;
  const li = b.closest('li'); marcar(b.parentElement, b);
  elegido[li.dataset.id] = b.dataset.color; li.style.setProperty('--c', luz[b.dataset.color]); li.querySelector('img').src = foto(li.dataset.id, b.dataset.color);
});

/* ---------- Ficha: cada producto tiene su dirección (#remera), para poder compartirla ---------- */
const ficha = $('ficha'); let actual = null, talle = '';
function ponerColor(c) {
  elegido[actual.id] = c; ficha.style.setProperty('--c', luz[c]); $('f-color').textContent = colores[c][0];
  $('f-foto').src = foto(actual.id, c); $('f-foto').alt = `${actual.nombre}, color ${colores[c][0].toLowerCase()}`;
  $('f-colores').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.color === c));
  const li = document.querySelector(`.grilla [data-id="${actual.id}"]`); li.style.setProperty('--c', luz[c]); li.querySelector('img').src = foto(actual.id, c);
  li.querySelectorAll('[data-color]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.color === c));
}
function abrirFicha(p) {
  actual = p; talle = '';
  $('f-nombre').textContent = p.nombre; $('f-detalle').textContent = p.detalle; $('f-precio').textContent = pesos(p.precio);
  $('f-colores').replaceChildren(...p.colores.map((c) => {
    const i = el('i'); i.style.background = colores[c][1];
    const b = el('button', { type: 'button', title: colores[c][0], onclick: () => ponerColor(c) }, i); b.dataset.color = c; b.setAttribute('aria-label', colores[c][0]); return b;
  }));
  $('f-talles').replaceChildren(...p.talles.map((t) => {
    const b = el('button', { type: 'button', textContent: t, onclick: () => { talle = t; marcar($('f-talles'), b); $('f-error').textContent = ''; } }); b.setAttribute('aria-pressed', false); return b;
  }));
  if (p.talles.length === 1) { talle = p.talles[0]; $('f-talles').firstChild.setAttribute('aria-pressed', true); }
  $('f-cant').value = 1; $('f-error').textContent = '';
  ponerColor(elegido[p.id]);
  if (!ficha.open) ficha.showModal();
  ficha.scrollTop = 0;
}
const ruta = () => { const p = porId[location.hash.slice(1)]; if (p) { $('lista').close(); abrirFicha(p); } else if (ficha.open) ficha.close(); };
addEventListener('hashchange', ruta);
ficha.addEventListener('close', () => { if (porId[location.hash.slice(1)]) history.replaceState(null, '', '#catalogo'); });
ficha.addEventListener('click', (e) => {
  const b = e.target.closest('[data-paso]'); if (b) $('f-cant').value = Math.min(999, Math.max(1, (parseInt($('f-cant').value) || 1) + Number(b.dataset.paso)));
});
$('f-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!talle) { $('f-error').textContent = 'Elegí un talle para agregarlo.'; return; }
  const cant = Math.min(999, Math.max(1, parseInt($('f-cant').value) || 1)), color = elegido[actual.id];
  const igual = lista.find((i) => i.id === actual.id && i.color === color && i.talle === talle);
  if (igual) igual.cant = Math.min(999, igual.cant + cant); else lista.push({ id: actual.id, color, talle, cant });
  pintar(); ficha.close(); avisar(`${actual.nombre}: ya está en el carrito`);
});

/* ---------- Ventanas ---------- */
for (const id of ['ver-lista', 'abrir-lista']) $(id).onclick = () => { paso('pedido'); $('lista').showModal(); };
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('.cerrar,[data-cerrar]')) d.close(); });
document.querySelectorAll('[data-volver]').forEach((b) => { b.onclick = () => paso('pedido'); });

/* ---------- Compra en la web: por ahora es una muestra, no cobra ni guarda ni manda los datos ---------- */
$('l-comprar').onclick = () => { paso('datos'); $('l-titulo').focus(); };
document.querySelectorAll('[name=entrega]').forEach((r) => { r.onchange = () => { const e = $('d-envio').checked; $('d-caja-dir').hidden = !e; $('d-dir').required = e; }; });
$('l-datos').addEventListener('submit', (e) => {
  e.preventDefault();
  $('l-resumen').textContent = [...lista.map(renglon), total(lista), '', $('d-nombre').value.trim(), $('d-tel').value.trim(), $('d-envio').checked ? `Envío a ${$('d-dir').value.trim()}` : 'Retiro en el local'].join('\n');
  paso('fin'); $('l-titulo').focus();
});

/* ---------- Cotización por cantidad ---------- */
// La prenda de al lado cambia con lo que se elige, y muestra el nombre escrito: [foto, color, alto del texto en %, tinta, tamaño, posición a lo ancho en %]
const MUESTRAS = { Remeras: ['remera', 'azul', 41, '#fff'], Chombas: ['chomba', 'blanco', 52, '#22307f'], Buzos: ['capucha', 'negro', 45, '#fff'], Camperas: ['campera', 'violeta', 40, '#fff', .44, 64], Delantales: ['delantal', 'bordo', 44, '#fff', .8] };
let ultima = '';
const probar = () => {
  const [id, c, alto, tinta, tam = 1, x = 50] = MUESTRAS[$('c-prenda').value] || MUESTRAS.Remeras, t = $('c-texto').value.trim(), s = $('c-tuyo'), caja = $('c-foto');
  if (ultima !== id) { ultima = id; caja.querySelector('img').src = foto(id, c); caja.style.setProperty('--c', luz[c]); }
  s.textContent = t || 'Tu logo acá'; s.classList.toggle('vacio', !t);
  s.style.cssText = `top:${alto}%;left:${x}%;color:${tinta};--l:${tam * Math.min(1, 7.5 / Math.max(5, ...(t || 'Tu logo acá').split(/\s+/).map((x) => x.length)))}`;
};
const cotizar = () => {
  probar();
  const n = parseInt($('c-cant').value), d = $('c-det').value.trim(), t = $('c-texto').value.trim();
  $('c-enviar').href = enlace(['Hola. Quiero una cotización por cantidad.', `Prenda: ${$('c-prenda').value}`, ...(n > 0 ? [`Cantidad aproximada: ${n}`] : []), ...(t ? [`Nombre: ${t}`] : []), ...(d ? [`Qué lleva: ${d}`] : [])].join('\n'));
};
$('c-form').addEventListener('input', cotizar); $('c-form').addEventListener('submit', (e) => { e.preventDefault(); $('c-enviar').click(); });
cotizar(); pintar(); ruta();
iniciarChat({ productos, colores, luz, negocio, pesos, enlace, foto });
