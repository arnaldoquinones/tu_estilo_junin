// Saca de la página del sistema los cálculos y las herramientas del Asistente, para usarlos también en el servidor.
// Así hay una sola versión de cada cuenta. Si en la página cambia uno de estos comienzos, el armado se detiene y avisa.
module.exports = pagina => {
  const unico = a => { const n = pagina.split('\n' + a).length - 1; if (n !== 1) throw new Error('calculos.js: se esperaba una vez, hay ' + n + ': ' + a); return pagina.indexOf('\n' + a) + 1 };
  const linea = a => { const i = unico(a); return pagina.slice(i, pagina.indexOf('\n', i) + 1) };
  const tramo = (a, b) => { const i = unico(a), j = unico(b); if (j < i) throw new Error('calculos.js: orden cambiado: ' + a); return pagina.slice(i, j) };
  return `const CALC = (() => {
// El servidor trabaja en hora universal. Se corre el reloj tres horas para que los días sean los de Argentina;
// las fechas de las operaciones se corren igual al cargarlas.
const Real = globalThis.Date, CORRE = 108e5;
class Date extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() - CORRE) } static now() { return Real.now() - CORRE } }
let S, C, miNombre = '', yo = null, nombres = {}, tarjetas = [];
${tramo('const nf=', 'const IVA=')}${tramo('function calcular(){', '// Una sola persona escribe cada registro')}${linea('const alto=')}${tramo('const prods=', 'const tabla=')}${tramo('const medioN=', '// Solo se arma un enlace')}${linea('const ni=')}${linea('const nombreOp=')}${tramo('function estadoPed(x){', 'const filaPed=')}${tramo('const VEN=7;', 'const juntar=')}${linea('const cuando=')}${linea('const CADA=')}${tramo('const hace=', 'const ficha=')}${linea('const dura=')}${linea('const conviene=')}${linea('const iso=')}${tramo('const LIM=15', 'const HN=')}${tramo('const cen0=', 'let charla=[]')}${linea('const sinTabla=')}${tramo('function demoDatos(', 'function ejemplo()')}
// La tarjeta de la página acá es un mensaje aparte, listo para reenviar
function tarjeta(p) {
  const n = (S.con.get(p.c)?.tel || '').replace(/\\D/g, '');
  tarjetas.push({ x: p.x, wa: n.length === 10 ? '549' + n : /^54\\d{10,11}$/.test(n) ? n : '' });
  return { estado: 'La persona lo recibe en un mensaje aparte, para revisarlo y reenviarlo. Todavía no se envió a nadie.' };
}
// docs: filas { p, d } de la base. Sin docs, arma los datos de ejemplo
function cargar(docs) {
  S = { prod: new Map, con: new Map, reg: new Map };
  if (!docs) { const d = demoDatos(Date.now()); for (const p of d.prod) S.prod.set(p.id, p); for (const c of d.con) S.con.set(c.id, c); S.reg.set('ej', d.ops) }
  else for (const f of docs) {
    const d = JSON.parse(f.d), [c, id] = f.p.split('/');
    if (c === 'productos') { if (d.costoTs) d.costoTs -= CORRE; S.prod.set(id, d) }
    else if (c === 'contactos') S.con.set(id, d);
    else { for (const o of d.ops) o.ts -= CORRE; S.reg.set(id, d.ops) }
  }
  calcular();
}
function usar(nombre, datos, persona) {
  miNombre = persona; tarjetas = [];
  try {
    if (!Object.hasOwn(H, nombre)) alto('Esa herramienta no existe.');
    if (!datos || typeof datos !== 'object') alto('Los datos llegaron mal escritos.');
    return { texto: JSON.stringify(H[nombre](datos)), tarjetas };
  } catch (e) { if (!e?.aviso) console.error(e?.stack || e); return { texto: e?.aviso || 'No se pudo consultar.', error: 1 } }
}
const hoy = () => 'Hoy es ' + new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ', ' + dias();
return { cargar, usar, sinTabla, hoy };
})();`;
};
