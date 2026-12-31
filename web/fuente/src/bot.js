/* Chat de la web. Las preguntas las contesta la AI (servidor.js). Los botones fijos, y todo cuando la AI no está o llegó
   a su tope, se contestan con reglas sobre el catálogo: responder(). Los dos devuelven { texto, productos, ir, opciones, whatsapp }. */
export function iniciarChat({ productos, colores, negocio, pesos, enlace, foto }) {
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

  const charla = $('chat-charla'), caja = $('chat'), abrir = $('chat-abrir'), campo = $('chat-texto');
  const nodo = (tag, props, ...h) => { const e = Object.assign(document.createElement(tag), props); e.append(...h); return e; };
  function burbuja(quien, r, pregunta = '') {
    charla.querySelectorAll('.opciones-chat').forEach((e) => e.remove());
    const b = nodo('div', { className: `burbuja ${quien}` }, nodo('p', { textContent: r.texto }));
    if (r.productos) b.append(nodo('div', { className: 'fichas' }, ...r.productos.map((p, i) => nodo('a', { href: '#' + p.id }, nodo('img', { src: foto(p.id, p.colores[0]), alt: '', width: 44, height: 55 }), nodo('span', {}, p.nombre, nodo('b', { textContent: r.cantidades ? `${r.cantidades[i]} × ${pesos(p.precio)}` : pesos(p.precio) }))))));
    if (r.cantidades) b.append(nodo('p', { className: 'suma' }, 'Total: ', nodo('b', { textContent: pesos(r.productos.reduce((t, p, i) => t + p.precio * r.cantidades[i], 0)) })));
    if (r.productos && negocio.muestra) b.append(nodo('p', { className: 'nota', textContent: 'Precios de ejemplo. El precio final te lo confirman por WhatsApp.' }));
    if (r.nota) b.append(nodo('p', { className: 'nota', textContent: r.nota }));
    if (r.ir) b.append(nodo('a', { className: 'btn', href: r.ir[0], textContent: r.ir[1], onclick: cerrar }));
    if (r.whatsapp) b.append(nodo('a', { className: 'btn wa', href: enlace(pregunta ? `Hola. Consulta desde la web: ${pregunta}` : 'Hola. Tengo una consulta.'), target: '_blank', rel: 'noopener', textContent: 'Seguir por WhatsApp' }));
    charla.append(b);
    if (r.opciones) charla.append(nodo('div', { className: 'opciones-chat' }, ...r.opciones.map((t) => nodo('button', { type: 'button', className: 'b', textContent: t, onclick: () => decir(t) }))));
    (quien === 'bot' && b.offsetHeight > charla.clientHeight * .7 ? b : charla.lastElementChild).scrollIntoView({ block: quien === 'bot' && b.offsetHeight > charla.clientHeight * .7 ? 'start' : 'end' });
  }
  async function decir(t) {
    if (pensando) return;
    burbuja('yo', { texto: t }); memoria.push({ de: 'yo', texto: t });
    let r;
    if (hayAI && !INICIO.includes(t)) {
      pensando = true; caja.setAttribute('aria-busy', 'true');
      const espera = nodo('div', { className: 'burbuja bot espera' }, nodo('span', { className: 'oculto', textContent: 'Escribiendo' }), nodo('i', {}), nodo('i', {}), nodo('i', {}));
      charla.append(espera); espera.scrollIntoView({ block: 'end' });
      try { r = await preguntar(); } catch (e) { console.info('AI:', e.message); r = { ...responder(t), nota: 'Respuesta automática.' }; }
      espera.remove(); pensando = false; caja.removeAttribute('aria-busy');
    } else r = responder(t);
    memoria.push({ de: 'bot', texto: r.texto, productos: (r.productos || []).map((p) => p.id) });
    burbuja('bot', r, t === 'Hablar con una persona' ? '' : t);
  }
  /* La franja de AI está debajo de la barra azul. Cuando se la pasa de largo, queda una pestaña colgando de la barra. */
  const franja = $('ia-form'), barra = document.querySelector('header'); let franjaVisible = true;
  const ubicar = () => { document.documentElement.style.setProperty('--barra', Math.round(barra.getBoundingClientRect().bottom) + 'px'); };
  const pestana = () => { abrir.hidden = franjaVisible || !caja.hidden; };
  new IntersectionObserver(([e]) => { franjaVisible = e.isIntersecting; pestana(); }, { rootMargin: '-80px 0px 0px 0px' }).observe(franja);
  addEventListener('scroll', ubicar, { passive: true }); addEventListener('resize', ubicar); ubicar();
  function cerrar() { caja.hidden = true; pestana(); }
  function mostrar(pregunta) {
    ubicar(); caja.hidden = false; pestana();
    if (pregunta) decir(pregunta);
    else if (!charla.childElementCount) burbuja('bot', { texto: 'Hola, soy el asistente de Tu Estilo Junín. Te ayudo con productos, precios y talles.', opciones: INICIO });
    if (matchMedia('(min-width:821px)').matches) campo.focus(); else $('chat-titulo').focus();
  }
  const volver = () => { cerrar(); (abrir.hidden ? $('ia-texto') : abrir).focus({ preventScroll: true }); };
  abrir.onclick = () => mostrar();
  franja.addEventListener('submit', (e) => { e.preventDefault(); const t = $('ia-texto').value.trim(); $('ia-texto').value = ''; mostrar(t); });
  document.querySelector('.ia-ideas').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) mostrar(b.textContent); });
  $('chat-cerrar').onclick = volver;
  document.addEventListener('pointerdown', (e) => { if (!caja.hidden && !caja.contains(e.target) && !e.target.closest('dialog')) { e.preventDefault(); cerrar(); } });
  caja.addEventListener('keydown', (e) => { if (e.key === 'Escape') volver(); });
  $('chat-form').addEventListener('submit', (e) => { e.preventDefault(); const t = campo.value.trim(); if (!t || pensando) return; campo.value = ''; decir(t); });
}
