/* Chat de la web. Las preguntas las contesta la AI (servidor.js). Los botones fijos, y todo cuando la AI no está o llegó
   a su tope, se contestan con reglas sobre el catálogo: responder(). Los dos devuelven { texto, productos, ir, opciones, whatsapp }. */
export function iniciarChat({ productos, colores, luz, negocio, pesos, enlace, foto }) {
  const $ = (id) => document.getElementById(id);
  const limpio = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const y = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' y ' + a.at(-1));
  const INICIO = ['Ver productos', 'Pedir por cantidad', 'Envíos y pagos', 'Hablar con una persona'];
  let ultimo = [];   // productos de los que se venía hablando

  function buscar(q) {
    const palabras = q.split(/[^a-z0-9]+/).map((w) => w.replace(/(es|s)$/, '')).filter((w) => w.length > 3);
    const punt = productos.map((p) => {
      const nombre = limpio(p.nombre).split(' ').map((w) => w.replace(/(es|s)$/, '')).concat((p.buscar || []));
      return [p, palabras.filter((w) => nombre.includes(w)).length];
    });
    const max = Math.max(...punt.map((x) => x[1]));
    return max ? punt.filter((x) => x[1] === max).map((x) => x[0]) : [];
  }
  const dato = (nombre, valor) => valor ? { texto: `${nombre}: ${valor}.` } : { texto: `Todavía no tengo cargado ese dato (${nombre.toLowerCase()}). Te lo pueden decir por WhatsApp.`, whatsapp: true };

  function responder(original) {
    const q = limpio(original), hay = (re) => re.test(q);
    if (hay(/persona|humano|vendedor|asesor|whatsapp|telefono|llamar|reclamo|queja/)) return { texto: 'Dale. Te paso a WhatsApp con tu mensaje ya escrito.', whatsapp: true };
    if (hay(/cantidad|cotiza|presupuesto|por mayor|mayorista|empresa|club|escuela|colegio|equipo|egresad|bordad|mi logo|mi diseno|personaliza/)) return { texto: 'Hacemos estampados y uniformes por cantidad. Completá prenda, cantidad y qué lleva, y se arma el mensaje para pedir la cotización.', ir: COTIZAR };
    if (hay(/envio|envia|mandan|entrega|retir/) && hay(/pago|pagar|tarjeta|cuota|transfer/)) return negocio.envios && negocio.pagos ? { texto: `Envíos: ${negocio.envios}. Formas de pago: ${negocio.pagos}.` } : { texto: 'Todavía no tengo cargados los envíos ni las formas de pago. Te los pueden decir por WhatsApp.', whatsapp: true };
    if (hay(/envio|envia|mandan|entrega|retir/)) return dato('Envíos', negocio.envios);
    if (hay(/pago|pagar|tarjeta|cuota|transfer|efectivo|mercado ?pago/)) return dato('Formas de pago', negocio.pagos);
    if (hay(/horario|abren|abierto|cierran|que hora/)) return dato('Horarios', negocio.horarios);
    if (hay(/direccion|donde (estan|queda)|ubicacion|como llego|\blocal\b/)) return dato('Dirección', negocio.direccion);
    if (hay(/instagram|tik ?tok|\bredes\b/)) return dato('Instagram y TikTok', [negocio.instagram && `Instagram @${negocio.instagram.replace(/^@/, '')}`, negocio.tiktok && `TikTok @${negocio.tiktok.replace(/^@/, '')}`].filter(Boolean).join(', '));
    if (hay(/cambio|devol|garantia/)) return { texto: 'Los cambios los ve una persona del local. Escribinos por WhatsApp y contanos qué compraste.', whatsapp: true };

    let ps = buscar(q);
    const pide = hay(/precio|cuanto|sale|vale|cuesta|talle|medida|color|stock|queda|tenes|hay\b|disponib|\bxxl\b|\bxl\b/);
    if (!ps.length && pide) ps = ultimo;
    if (!ps.length) {
      const r = [...new Set(productos.map((p) => p.rubro))].find((n) => q.includes(limpio(n).replace(/s$/, '')));
      if (r) ps = productos.filter((p) => p.rubro === r);
    }
    if (ps.length) {
      ultimo = ps;
      if (hay(/stock|queda|disponib/)) return { texto: 'El stock del momento lo confirma una persona. Preguntalo por WhatsApp antes de comprar.', productos: ps, whatsapp: true };
      if (ps.length > 1) return { texto: `Tengo ${ps.length} opciones. Tocá una para ver colores y talles.`, productos: ps };
      const p = ps[0], tal = p.talles.length > 1 ? `Talles: ${y(p.talles)}.` : 'Talle único.', col = `Colores: ${y(p.colores.map((c) => colores[c][0].toLowerCase()))}.`;
      if (hay(/talle|medida|\bxxl\b|\bxl\b/)) return { texto: `${p.nombre}. ${tal}`, productos: ps };
      if (hay(/color/)) return { texto: `${p.nombre}. ${col}`, productos: ps };
      return { texto: `${p.nombre}: ${pesos(p.precio)}. ${tal} ${col}`, productos: ps };
    }
    if (hay(/producto|catalogo|que (venden|tienen|hacen)|ropa|todo|barat|precio|cuanto|talle|color/)) return { texto: 'Esto es lo que hay en el catálogo. Tocá un producto para ver colores y talles.', productos };
    if (hay(/compr|carrito|pedido/)) return { texto: 'Tocá un producto, elegí color, talle y cantidad, y agregalo al carrito. Desde el carrito seguís con la compra o consultás por WhatsApp.', opciones: ['Ver productos'] };
    if (hay(/gracias|genial|perfecto|listo|chau/)) return { texto: 'De nada. Si te queda otra duda, escribime.' };
    if (hay(/^(hola|buenas|buen dia|buenos dias|que tal)/)) return { texto: 'Hola. ¿En qué podemos ayudarte?', opciones: INICIO };
    return { texto: 'Eso no lo sé contestar. Puedo ayudarte con productos, precios, talles y pedidos por cantidad, o pasarte a WhatsApp con tu pregunta.', opciones: INICIO.slice(0, 2), whatsapp: true };
  }

  /* La AI redacta y elige productos; acá se arman las fichas y los totales con los precios del catálogo. */
  const COTIZAR = ['#medida', 'Pedir cotización'], memoria = [];
  let hayAI = location.protocol.startsWith('http'), pensando = false;
  async function preguntar() {
    const r = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ charla: memoria.slice(-7) }), signal: AbortSignal.timeout(15000) });
    if (r.status === 404 || r.status === 405) hayAI = false;   // vista previa o archivo suelto: no hay servidor
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).motivo || r.status);
    const x = await r.json(), ps = x.productos.map((i) => ({ ...i, p: productos.find((p) => p.id === i.id) })).filter((i) => i.p);
    if (ps.length) ultimo = ps.map((i) => i.p);
    return { texto: x.texto, productos: ps.length ? ps.map((i) => i.p) : undefined, cantidades: ps.some((i) => i.cantidad > 1) ? ps.map((i) => i.cantidad) : undefined,
      ir: x.accion === 'cotizar' ? COTIZAR : undefined, whatsapp: x.accion === 'whatsapp' };
  }

  const charla = $('chat-charla'), caja = $('chat'), abrir = $('chat-abrir'), campo = $('chat-texto'), nueva = $('chat-nueva');
  const quieto = matchMedia('(prefers-reduced-motion:reduce)');
  const nodo = (tag, props, ...h) => { const e = Object.assign(document.createElement(tag), props); e.append(...h); return e; };
  const destello = () => document.querySelector('.destello').cloneNode(true);

  /* La charla acompaña al texto hacia abajo, sin tapar el comienzo de la respuesta. Si la persona sube a leer, se queda donde está. */
  let seguir = true;
  const acompañar = (b) => { if (seguir) charla.scrollTop = Math.min(charla.scrollHeight, b.offsetTop - 14); };
  for (const e of ['wheel', 'touchmove', 'keydown']) charla.addEventListener(e, () => { seguir = false; }, { passive: true });

  /* El texto llega entero y ya revisado por el servidor: acá solo se muestra de a poco, palabra por palabra.
     El lector de pantalla recibe la respuesta completa una sola vez. completar() muestra lo que falta de golpe. */
  let completar = null;
  function escribir(p, texto, fin) {
    const visible = nodo('span', { ariaHidden: 'true' }), palabras = texto.match(/\S+\s*/g) || [];
    let i = 0, reloj;
    p.append(nodo('span', { className: 'oculto', textContent: texto }), visible);
    const listo = () => { clearTimeout(reloj); completar = null; visible.textContent = texto; fin(); };
    const seguirEscribiendo = () => {
      if (i === palabras.length) { reloj = setTimeout(listo, 260); return; }   // deja terminar la última palabra
      const w = palabras[i++];
      visible.append(nodo('span', { className: 'palabra', textContent: w })); acompañar(p.closest('.burbuja'));
      reloj = setTimeout(seguirEscribiendo, /[.?!:]\s*$/.test(w) ? 210 : /,\s*$/.test(w) ? 110 : 34 + w.length * 4);
    };
    if (quieto.matches || document.hidden) return listo();
    completar = listo; seguirEscribiendo();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) completar?.(); });

  /* Lo que acompaña a la respuesta: prendas, total, notas y botones. Entra cuando el texto terminó. */
  function extras(r, pregunta) {
    const e = [];
    if (r.productos) e.push(nodo('div', { className: 'fichas' }, ...r.productos.map((p, i) => {
      const a = nodo('a', { href: '#' + p.id }, nodo('img', { src: foto(p.id, p.colores[0]), alt: '', width: 160, height: 200 }), nodo('span', { textContent: p.nombre }), nodo('b', { textContent: r.cantidades ? `${r.cantidades[i]} × ${pesos(p.precio)}` : pesos(p.precio) }));
      a.style.cssText = `--c:${luz[p.colores[0]]};--i:${i}`; return a;
    })));
    if (r.cantidades) e.push(nodo('p', { className: 'suma' }, nodo('span', { textContent: 'Total' }), nodo('b', { textContent: pesos(r.productos.reduce((t, p, i) => t + p.precio * r.cantidades[i], 0)) })));
    if (r.productos && negocio.muestra) e.push(nodo('p', { className: 'nota', textContent: 'Precios de ejemplo. El precio final te lo confirman por WhatsApp.' }));
    if (r.nota) e.push(nodo('p', { className: 'nota', textContent: r.nota }));
    if (r.ir) e.push(nodo('a', { className: 'btn', href: r.ir[0], textContent: r.ir[1], onclick: cerrar }));
    if (r.whatsapp) e.push(nodo('a', { className: 'btn wa', href: enlace(pregunta ? `Hola. Consulta desde la web: ${pregunta}` : 'Hola. Tengo una consulta.'), target: '_blank', rel: 'noopener', textContent: 'Seguir por WhatsApp' }));
    if (r.opciones) e.push(nodo('div', { className: 'opciones-chat' }, ...r.opciones.map(opcion)));
    return e;
  }
  const opcion = (t) => nodo('button', { type: 'button', textContent: t, onclick: () => decir(t) });
  function contestar(b, r, pregunta) {
    const p = nodo('p', {});
    b.className = 'burbuja bot'; b.lastElementChild.replaceChildren(p);
    escribir(p, r.texto, () => { b.lastElementChild.append(...extras(r, pregunta)); acompañar(b); });
  }
  let turno = 0;   // al empezar de nuevo, una respuesta que venía en camino se descarta
  async function decir(t) {
    if (pensando) return;
    completar?.(); charla.querySelectorAll('.opciones-chat,.bienvenida').forEach((e) => e.remove());
    const mio = turno, b = nodo('div', { className: 'burbuja bot espera' }, destello(), nodo('div', {}, nodo('p', { className: 'pensando', textContent: 'Pensando' })));
    seguir = true; nueva.hidden = false;
    charla.append(nodo('div', { className: 'burbuja yo' }, nodo('p', { textContent: t }))); memoria.push({ de: 'yo', texto: t });
    let r;
    if (hayAI && !INICIO.includes(t)) {
      pensando = true; caja.setAttribute('aria-busy', 'true'); charla.append(b); charla.scrollTop = charla.scrollHeight;
      try { r = await preguntar(); } catch (e) { console.info('AI:', e.message); r = { ...responder(t), nota: 'Respuesta automática.' }; }
      if (mio !== turno) return;
      pensando = false; caja.removeAttribute('aria-busy');
    } else { r = responder(t); charla.append(b); }
    memoria.push({ de: 'bot', texto: r.texto, productos: (r.productos || []).map((p) => p.id) });
    contestar(b, r, t === 'Hablar con una persona' ? '' : t);
  }
  function empezar() {
    completar?.(); turno++; pensando = false; caja.removeAttribute('aria-busy'); memoria.length = 0; ultimo = []; nueva.hidden = true;
    charla.replaceChildren(nodo('div', { className: 'bienvenida' }, nodo('h3', { textContent: 'Hola. ¿Qué estás buscando?' }), nodo('p', { textContent: 'Te ayudo a elegir, con precios, talles y colores.' }), nodo('div', { className: 'opciones-chat' }, ...INICIO.map(opcion))));
  }
  /* La entrada a la AI está debajo de la barra azul. Cuando se la pasa de largo, queda una pestaña colgando de la barra. */
  const franja = $('ia-form'), barra = document.querySelector('header'); let franjaVisible = true;
  const ubicar = () => { document.documentElement.style.setProperty('--barra', Math.round(barra.getBoundingClientRect().bottom) + 'px'); };
  const pestana = () => { abrir.hidden = franjaVisible || !caja.hidden; };
  new IntersectionObserver(([e]) => { franjaVisible = e.isIntersecting; pestana(); }, { rootMargin: '-80px 0px 0px 0px' }).observe(franja);
  addEventListener('scroll', ubicar, { passive: true }); addEventListener('resize', ubicar); ubicar();
  function cerrar() { caja.hidden = true; pestana(); }
  function mostrar(pregunta) {
    const o = (franjaVisible ? franja : abrir).getBoundingClientRect(), estaba = !caja.hidden;
    ubicar(); caja.hidden = false; pestana();
    if (!estaba && !quieto.matches) {   // la ventana sale del lugar que se tocó
      const c = caja.getBoundingClientRect(), x = (o.left + o.width / 2 - c.left - c.width / 2) * .3, y2 = (o.top + o.height / 2 - c.top - c.height / 2) * .3;
      caja.animate([{ opacity: 0, transform: `translate(${x}px,${y2}px) scale(.94)` }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.16,1,.3,1)' });
    }
    if (pregunta) decir(pregunta);
    else if (!charla.childElementCount) empezar();
    if (matchMedia('(min-width:821px)').matches) campo.focus(); else $('chat-titulo').focus();
  }
  const volver = () => { cerrar(); (abrir.hidden ? $('ia-texto') : abrir).focus({ preventScroll: true }); };
  abrir.onclick = () => mostrar();
  nueva.onclick = () => { empezar(); campo.focus(); };
  for (const c of [$('ia-texto'), campo]) c.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); c.form.requestSubmit(); } });
  /* Al llegar, el casillero escribe solo un par de preguntas de ejemplo y queda en la de siempre. Se corta apenas lo tocan. */
  const ia = $('ia-texto'), fija = ia.placeholder;
  if (!quieto.matches) {
    const ejemplos = ['Busco una campera abrigada', 'Necesito 20 remeras para el club', fija]; let n = 0, i = 0, reloj;
    const tipear = () => {
      ia.placeholder = ejemplos[n].slice(0, ++i) || ' ';
      if (i < ejemplos[n].length) reloj = setTimeout(tipear, 42);
      else if (n < ejemplos.length - 1) { n++; i = 0; reloj = setTimeout(tipear, 1700); }
    };
    reloj = setTimeout(tipear, 900);
    ia.addEventListener('focus', () => { clearTimeout(reloj); ia.placeholder = fija; }, { once: true });
  }
  franja.addEventListener('submit', (e) => { e.preventDefault(); const t = $('ia-texto').value.trim(); $('ia-texto').value = ''; mostrar(t); });
  document.querySelector('.ia-ideas').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) mostrar(b.textContent); });
  $('chat-cerrar').onclick = volver;
  document.addEventListener('pointerdown', (e) => { if (!caja.hidden && !caja.contains(e.target) && !e.target.closest('dialog')) { e.preventDefault(); cerrar(); } });
  caja.addEventListener('keydown', (e) => { if (e.key === 'Escape') volver(); });
  $('chat-form').addEventListener('submit', (e) => { e.preventDefault(); const t = campo.value.trim(); if (!t || pensando) return; campo.value = ''; decir(t); });
}
