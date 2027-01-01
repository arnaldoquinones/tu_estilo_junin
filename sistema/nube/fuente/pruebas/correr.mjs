// Corre las pruebas del sistema en línea con el motor local de Cloudflare: npm ci && npm test (o npm test -- perdidas ui)
// Cada una va con su propia base, puerto y carpeta. Usa Chrome: si está en otro lugar, CHROME=<ruta>.
import { spawn, execFileSync } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path'; import { fileURLToPath } from 'url';
const aqui = path.dirname(fileURLToPath(import.meta.url)), raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'pruebas-'));
const SERVIDOR = { api: 'srv', ui: 'srv', perdidas: 'srv', resumen: 'srv', agente: 'srvf', veinte: 'srvf' };
const elegidas = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SERVIDOR);
const env = { ...process.env, PAGINA: path.join(aqui, '../../../index.html') };
execFileSync(process.execPath, [path.join(aqui, '../armar-nube.js'), path.join(raiz, 'worker.mjs')]);
execFileSync(process.execPath, [path.join(aqui, 'demo.mjs')], { cwd: raiz, env });
// Como las copias anteriores al 30/12: sin vencimientos ni fechas de pago
const c = JSON.parse(fs.readFileSync(path.join(raiz, 'copia.json'))); c.operaciones = c.operaciones.filter(o => !/^venc/.test(o.t)); fs.writeFileSync(path.join(raiz, 'vieja.json'), JSON.stringify(c));
async function una(n, i) {
  const d = path.join(raiz, n), e = { ...env, PUERTO: String(8801 + i) }; fs.mkdirSync(d);
  for (const f of ['worker.mjs', 'copia.json', 'vieja.json']) fs.copyFileSync(path.join(raiz, f), path.join(d, f));
  for (const f of [n, SERVIDOR[n], 'falso']) fs.copyFileSync(path.join(aqui, f + '.mjs'), path.join(d, f + '.mjs'));
  fs.symlinkSync(path.join(aqui, 'node_modules'), path.join(d, 'node_modules'), 'junction');
  const s = spawn(process.execPath, [SERVIDOR[n] + '.mjs'], { cwd: d, env: e }); let t = '';
  try {
    await new Promise((ok, mal) => { s.stdout.on('data', x => String(x).includes('listo') && ok()); s.stderr.on('data', x => { t += x }); s.on('exit', () => mal(new Error('no arrancó el servidor: ' + t))) });
    const p = spawn(process.execPath, [n + '.mjs'], { cwd: d, env: e, timeout: 120000 }); p.stdout.on('data', x => { t += x }); p.stderr.on('data', x => { t += x });
    return [n, await new Promise(r => p.on('exit', r)) === 0 && !/^ *ERROR/m.test(t), t];
  } catch (x) { return [n, false, x.message] } finally { s.removeAllListeners('exit'); s.kill() }
}
const r = await Promise.all(elegidas.map(una)), mal = r.filter(x => !x[1]);
for (const [n, , t] of mal) console.log('--- ' + n + '\n' + t);
console.log(r.map(([n, ok]) => (ok ? 'bien   ' : 'FALLA  ') + n).join('\n'));
fs.rmSync(raiz, { recursive: true, force: true }); process.exit(mal.length ? 1 : 0);
