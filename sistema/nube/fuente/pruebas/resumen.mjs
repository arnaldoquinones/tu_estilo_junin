import { chromium } from 'playwright-core';import assert from 'assert';
const U=`http://localhost:${process.env.PUERTO||8787}/`,br=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox']});
const ctx=async o=>{const c=await br.newContext({locale:'es-AR',timezoneId:'America/Argentina/Buenos_Aires',...o}),p=await c.newPage();p.setDefaultTimeout(7000);p.on('console',m=>['error','warning'].includes(m.type())&&console.log('consola:',m.text().slice(0,200)));p.on('pageerror',e=>console.log('ERROR',e.message));return p};
const est=p=>p.waitForFunction(()=>document.getElementById('est')?.textContent==='Datos compartidos al día');
const a=await ctx({viewport:{width:1366,height:800}}),T=i=>a.$eval('#'+i,e=>e.innerText),ok=async()=>{await a.click('#dok');await a.waitForFunction(()=>!document.getElementById('dlg').open)};
await a.goto(U);for(const [k,v] of Object.entries({codigo:'prueba-codigo-123',nombre:'Arnaldo',clave:'clave de prueba',otra:'clave de prueba'}))await a.fill(`[name=${k}]`,v);await a.click('button');await est(a);
assert(await a.isHidden('#resu'));
const fc=a.waitForEvent('filechooser');await a.click('text=Abrir copia');await (await fc).setFiles('vieja.json');const nav=a.waitForEvent('load');await a.click('dialog .pie button:not(.b)');await nav;await est(a);
await a.waitForSelector('#resu:not([hidden])');console.log('--- DATOS VIEJOS\n'+await T('rest')+'\n'+await T('resd'));
// vencimiento mensual vencido: pagar una cuota deja la siguiente
const f=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.toLocaleDateString('sv')};
await a.click('#resu [data-a=venc]');await a.fill('#yn','Alquiler <b>');await a.fill('#yf',f(-2));await a.fill('#ym','1.000');await ok();
await a.waitForSelector('#resd [data-a=pagarven]');assert((await T('resd')).includes('Venció hace 2 días'));
const caja=()=>a.$eval('#ks',e=>e.textContent),c0=await caja();
await a.click('#resd [data-a=pagarven]');await ok();await a.waitForSelector('#resd [data-a=pagarven]',{state:'detached'});assert.notEqual(await caja(),c0);
await a.evaluate(()=>location.hash='#caja');assert((await T('kv')).includes('Alquiler <b>'));console.log('--- CAJA\n'+await T('kv'));
const c1=await caja();await a.click('#kv [data-a=pagarven]');await a.check('#yo');await ok();assert.equal(await caja(),c1);
await a.click('#av button');await a.waitForTimeout(500);
await a.click('#kv [data-a=bajaven]');await ok();assert(!(await T('kv')).includes('Alquiler'));
// proveedor: plazo da fecha a compras ya guardadas; fecha a mano gana
await a.click('#kv [data-a=fechas]');await a.fill('#zp','10');await a.screenshot({path:'f.png'});await a.fill('#zf0',f(1));await ok();await a.waitForTimeout(200);console.log('--- CON FECHAS\n'+await T('kv'));
// compra a cuenta con vencimiento
await a.evaluate(()=>location.hash='#hoy');await a.click('#resd [data-a=comprarya]');await a.selectOption('#cc',{index:2});await a.selectOption('#cm','cc');assert(await a.isVisible('#cvto'));await a.fill('#cvto',f(0));await a.click('#fc button');await a.waitForTimeout(500);assert(await a.isHidden('#cvl'));
await a.evaluate(()=>location.hash='#hoy');console.log('--- FIN\n'+await T('rest'));assert((await T('kv')).includes('Vence hoy')); // en la lista completa: la tarjeta de Hoy muestra solo los cuatro primeros
await a.reload();await est(a);assert((await T('kv')).includes('Vence hoy'));
await a.evaluate(()=>location.hash='#cuentas');for(const t of ['proveedor','cliente']){await a.click(`#v-cuentas [data-a=cont][data-t=${t}]`);await a.screenshot({path:'c-'+t+'.png'});await a.click('dialog [data-a=cerrar]')}
// ejemplo
for(const [n,o] of [['pc',{viewport:{width:1366,height:800}}],['cel',{viewport:{width:390,height:844},isMobile:true}]]){const p=await ctx({...o,storageState:await a.context().storageState()});await p.goto(U);await est(p);await p.evaluate(()=>document.querySelector('[data-a=demo]').click());await p.waitForTimeout(2200);await p.screenshot({path:n+'.png',clip:n==='pc'?{x:0,y:0,width:1366,height:1480}:undefined,fullPage:n==='pc'});if(n==='cel'){await p.$eval('#resu',e=>scrollTo(0,e.offsetTop));await p.screenshot({path:'cel.png'});console.log('desborde',await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth))}}
await br.close();console.log('BIEN');
