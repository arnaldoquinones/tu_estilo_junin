import { Miniflare } from 'miniflare';
const mf = new Miniflare({ port: +(process.env.PUERTO||8787), modules: true, scriptPath: 'falso.mjs', compatibilityDate: '2026-06-01', d1Databases: ['DB'], bindings: { CODIGO_INICIAL: 'prueba-codigo-123' } });
await mf.ready; console.log('listo');
setTimeout(async () => { await mf.dispose(); process.exit() }, 75000);
