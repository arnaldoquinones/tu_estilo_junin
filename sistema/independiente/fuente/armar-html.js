// Arma el sistema en un solo archivo HTML, que se abre sin internet ni otros programas.
// Uso: node armar-html.js <archivo de destino>
const fs = require('fs'), path = require('path');
const web = n => path.join(__dirname, 'web', n);
let s = fs.readFileSync(web('index.html'), 'utf8');
const cambiar = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error('Se esperaba una vez, hay ' + n + ': ' + a); s = s.replace(a, () => b) };
const letra = [400, 500, 600, 700].map(p => `@font-face{font-family:"IBM Plex Sans";font-weight:${p};font-display:swap;src:url(data:font/woff2;base64,${fs.readFileSync(web(`ibm-plex-sans-latin-${p}-normal.woff2`)).toString('base64')}) format("woff2")}`).join('\n');
const enlace = s.match(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>/)[0];
cambiar(enlace, `<style>/*\n${fs.readFileSync(web('LICENCIA-letra.txt'), 'utf8').replace(/\*\//g, '* /')}\n*/\n${letra}</style>\n<script>\n${fs.readFileSync(web('archivo.js'), 'utf8')}</script>`);
cambiar('<title>Sistema de gestión</title>', '<title>Tu Estilo Junín, sistema de gestión</title>');
cambiar(":'Datos compartidos al día'}", ":window.dondeGuarda?.()||'Guardado en este navegador'}");
cambiar('Abre el sistema desde su enlace en claude.ai, con tu cuenta iniciada.', 'Descarga el archivo y ábrelo con doble clic, en Chrome o Edge.');
fs.writeFileSync(process.argv[2], s);
console.log(process.argv[2], Math.round(s.length / 1024) + ' KB');
