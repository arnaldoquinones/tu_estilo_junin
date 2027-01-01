// Arma el código completo del Worker en un solo archivo de texto, listo para pegar en el panel de Cloudflare.
// Uso: node armar-nube.js <archivo de destino>. La página, la letra y el logo salen de ../../independiente/fuente/web.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const web = n => path.join(__dirname, '../../independiente/fuente/web', n), aqui = n => fs.readFileSync(path.join(__dirname, n), 'utf8');
let s = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8').replace(/\r\n/g, '\n');
const calculos = require('./calculos.js')(s);
if (!/Qué puedes hacer:[\s\S]*?\n\nAl escribirle a un cliente:/.test(aqui('agente.js'))) throw new Error('telegram.js reemplaza una parte de AG_GUIA que ya no está');
const cambiar = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error('Se esperaba una vez, hay ' + n + ': ' + a.slice(0, 80)); s = s.replace(a, () => b) };
const uno = r => { const m = s.match(r); if (!m) throw new Error('No está: ' + r); return m[0] };
cambiar(uno(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>/), '<link rel="stylesheet" href="/letra.css"><script src="/nube.js"></script>');
cambiar(uno(/<meta name="claude:search"[^>]*>\n?/), '');
cambiar(uno(/data:image\/webp;base64,[A-Za-z0-9+/=]+/), '/logo.webp');
cambiar('<title>Sistema de gestión</title>', '<title>Tu Estilo Junín, sistema de gestión</title>');
cambiar('Abre el sistema desde su enlace en claude.ai, con tu cuenta iniciada.', 'Vuelve a cargar la página.');
// Solo se permiten los programas de esta página, reconocidos por su huella
const huellas = [...s.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`).join(' ');
const b64 = n => fs.readFileSync(web(n)).toString('base64');
const archivos = { pagina: s, nubeJs: aqui('nube.js'), cuentasJs: aqui('cuentas.js'), cuentasCss: aqui('cuentas.css'), logo: b64('logo.webp') };
for (const p of [400, 500, 600, 700]) archivos['letra' + p] = b64(`ibm-plex-sans-latin-${p}-normal.woff2`);
// Solo caracteres simples y renglones cortos, para que copiar y pegar no rompa nada
const ascii = t => t.replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const trozos = t => { const l = []; for (let i = 0; i < t.length; i += 1500) l.push(ascii(JSON.stringify(t.slice(i, i + 1500)))); return '[\n' + l.join(',\n') + '\n].join("")' };
const codigo = `// TU ESTILO JUNIN - sistema de gestion en linea. Pegar COMPLETO en el panel de Cloudflare (Edit code).
// Letra IBM Plex Sans, (c) IBM Corp., licencia SIL Open Font License 1.1.
const HUELLAS = ${JSON.stringify(huellas)};
const ARCHIVOS = {
${Object.entries(archivos).map(([k, v]) => k + ': ' + trozos(v)).join(',\n')}
};
${ascii(aqui('agente.js'))}
${ascii(calculos)}
${ascii(aqui('telegram.js'))}
${ascii(aqui('servidor.js'))}
// FIN: si ves este renglon, se copio todo.
`;
if (/[^\x00-\x7e]/.test(codigo)) throw new Error('quedó un carácter especial');
fs.mkdirSync(path.dirname(path.resolve(process.argv[2])), { recursive: true });
fs.writeFileSync(process.argv[2], codigo.replace(/\n/g, '\r\n'));
console.log(process.argv[2], Math.round(codigo.length / 1024) + ' KB');
