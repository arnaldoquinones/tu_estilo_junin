// Arma la carpeta "datos" de la demostración con el mismo generador que usa la página.
// Uso: TZ=America/Argentina/Buenos_Aires node armar-demo.js <carpeta de destino>
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const html = fs.readFileSync(path.join(__dirname, 'web/index.html'), 'utf8');
const a = html.indexOf('function demoDatos('), b = html.indexOf('function ejemplo(');
const demoDatos = new Function(html.slice(a, b) + ';return demoDatos')();
const hoy = new Date(); hoy.setHours(8, 30, 0, 0); // las operaciones de hoy quedan antes de abrir
const d = demoDatos(+hoy), raiz = path.join(process.argv[2], 'datos');
const poner = (p, x) => { const f = path.join(raiz, p + '.json'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(x)) };
d.prod.forEach(p => poner('productos/' + p.id, p));
d.con.forEach(c => poner('contactos/' + c.id, c));
for (let i = 0; i * 100 < d.ops.length; i++) poner('registro/demo-' + i, { ops: d.ops.slice(i * 100, i * 100 + 100) });
const nombre = { demo1: 'Demo', demo2: 'Ventas', demo3: 'Taller' };
poner('usuarios', Object.keys(nombre).map((ID, i) => { const Sal = crypto.randomBytes(24).toString('hex'); return { ID, Nombre: nombre[ID], Sal, Clave: crypto.pbkdf2Sync('demo2026', Sal, 600000, 32, 'sha256').toString('hex'), Admin: !i } }));
poner('demo', { dia: hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0') + '-' + String(hoy.getDate()).padStart(2, '0') });
console.log(d.prod.length, 'productos,', d.con.length, 'contactos,', d.ops.length, 'operaciones');
const n = {}; d.ops.forEach(o => n[o.t] = (n[o.t] || 0) + 1); console.log(JSON.stringify(n));
