import { Miniflare } from 'miniflare';
const env=process.argv[2]||'todo';
const mf=new Miniflare({port:+(process.argv[3]||process.env.PUERTO||8787),modules:true,scriptPath:'worker.mjs',compatibilityDate:'2026-06-01',d1Databases:env==='nada'?[]:[ 'DB' ],bindings:env==='todo'?{CODIGO_INICIAL:'prueba-codigo-123'}:{}});
await mf.ready;console.log('listo');
