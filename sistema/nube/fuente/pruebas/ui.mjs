import { chromium } from 'playwright-core';import assert from 'assert';import fs from 'fs';
const U=`http://localhost:${process.env.PUERTO||8787}/`,br=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox']});
const t0=Date.now(),L=m=>console.log(((Date.now()-t0)/1000).toFixed(1),m);
const ctx=async(o)=>{const c=await br.newContext({locale:'es-AR',timezoneId:'America/Argentina/Buenos_Aires',acceptDownloads:true,...o}),p=await c.newPage();p.setDefaultTimeout(7000);p.on('console',m=>['error','warning'].includes(m.type())&&console.log('  consola:',m.text().slice(0,200)));p.on('pageerror',e=>console.log('  ERROR',e.message));return p};
const est=p=>p.waitForFunction(()=>document.getElementById('est')?.textContent==='Datos compartidos al día');
const a=await ctx({viewport:{width:1366,height:800}});
await a.goto(U);await a.screenshot({path:'1.png'});
await a.fill('[name=codigo]','prueba-codigo-123');await a.fill('[name=nombre]','Arnaldo');await a.fill('[name=clave]','clave de prueba');await a.fill('[name=otra]','clave de prueba');await a.click('button');await est(a);L('admin dentro');
await a.click('#cta >> text=Usuarios');await a.fill('[data-a="/api/persona"] [name=nombre]','María');await a.fill('[data-a="/api/persona"] [name=clave]','maria clave larga');await a.fill('[data-a="/api/persona"] [name=otra]','maria clave larga');await a.click('text=Guardar persona');await a.waitForSelector('.bien');await a.screenshot({path:'2.png',fullPage:true});await a.click('text=Volver');await est(a);
const m=await ctx({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
await m.goto(U);await m.fill('[name=nombre]','maria');await m.fill('[name=clave]','maria clave larga');await m.click('button');await est(m);L('maria dentro, celular');
// abrir copia: la ven los dos
const fc=a.waitForEvent('filechooser');await a.click('text=Abrir copia');await (await fc).setFiles('copia.json');const nav=a.waitForEvent('load');await a.click('dialog .pie button:not(.b)');await nav;await est(a);
await a.waitForFunction(()=>document.getElementById('ops').textContent.length>300);L('copia abierta');
await m.waitForFunction(()=>document.getElementById('ops').textContent.length>300);await est(m);L('maria ve la copia sola');
await a.waitForTimeout(1800);await a.screenshot({path:'3.png'});await m.screenshot({path:'4.png'});
// venta a la vez desde los dos
const caja=async p=>p.evaluate(()=>{location.hash='#caja'}).then(()=>p.waitForTimeout(100));
const mov=async(p,n,monto)=>{await caja(p);await p.click('#v-caja [data-a=mov][data-d="1"]');const i=await p.$$eval('#fd input',l=>l.map(x=>x.id+'|'+x.closest('label')?.textContent));if(n==='de A')console.log('  campos',i);for(const x of i){const [id,l]=x.split('|');await p.fill('#'+id,/monto|importe|cu[aá]nto/i.test(l)?monto:n)}await p.click('#fd button:not(.b)')};
await Promise.all([mov(a,'de A','1111'),mov(m,'de M','2222')]);
for(const p of[a,m])await p.waitForFunction(()=>{const t=document.getElementById('km').textContent;return t.includes('de A')&&t.includes('de M')});L('los dos ven los dos movimientos');
await a.evaluate(()=>location.hash='#hoy');const quien=await a.$eval('#ops',e=>e.textContent.slice(0,400));console.log('  ',quien.includes('María'),quien.slice(0,220));
// respuesta perdida: se guardó pero no llegó la respuesta; no debe duplicar
let corte=1;await a.route('**/api/guardar',async r=>{if(corte-->0){await r.fetch();await r.abort()}else await r.continue()});
await mov(a,'corte','3333');await a.waitForFunction(()=>document.getElementById('km').textContent.includes('corte'));await a.reload();await est(a);
assert.equal((await a.$eval('#km',e=>e.textContent)).split('corte').length,2);L('sin duplicados tras un corte');await a.unroute('**/api/guardar');
// sin conexión
await m.context().setOffline(true);await m.waitForSelector('#corte',{timeout:25000});L('aviso sin conexión');await m.screenshot({path:'5.png'});await m.context().setOffline(false);await m.waitForSelector('#corte',{state:'detached',timeout:15000});L('volvió');
// copia
const d=a.waitForEvent('download');await a.click('text=Guardar copia');const x=JSON.parse(fs.readFileSync(await (await d).path()));const o=JSON.parse(fs.readFileSync('copia.json'));console.log('  copia',(await d).suggestedFilename(),x.operaciones.length,o.operaciones.length+3);assert.equal(x.operaciones.length,o.operaciones.length+3);assert.equal(x.productos.length,o.productos.length);
assert.equal(await m.$$eval('#cta button',l=>l.map(b=>b.textContent).join()),'Mi contraseña,Guardar copia,Salir');
await m.click('#cta >> text=Salir');await m.waitForURL('**/entrar');await m.screenshot({path:'6.png'});L('salió');
await br.close();
