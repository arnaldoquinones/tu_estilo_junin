import { chromium } from 'playwright-core'; import assert from 'assert';
const b=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox']}),c=await b.newContext({locale:'es-AR',timezoneId:'America/Argentina/Buenos_Aires',viewport:{width:1366,height:900},permissions:['clipboard-read','clipboard-write']}),a=await c.newPage();a.setDefaultTimeout(9000);
a.on('pageerror',e=>console.log('ERROR',e.stack));a.on('console',m=>m.type()==='error'&&console.log('consola',m.text().slice(0,200)));
await a.goto(`http://localhost:${process.env.PUERTO||8787}/`);for(const[k,v]of Object.entries({codigo:'prueba-codigo-123',nombre:'Arnaldo',clave:'clave de prueba',otra:'clave de prueba'}))await a.fill(`[name=${k}]`,v);
await a.click('button');await a.waitForSelector('#nag:not([hidden])');await a.click('#nag');await a.waitForTimeout(300);assert(!await a.$('[data-a=prueba]'));
await a.evaluate(()=>{location.hash='#hoy'});await a.click('[data-a=demo]:visible');await a.click('#nag');
await a.click('text=¿Qué es lo más urgente hoy?');await a.waitForFunction(()=>!document.getElementById('chb').disabled&&document.querySelector('#chat .el'));console.log((await a.innerText('#chat')).slice(0,200));
await a.click('[data-a=charlanueva]');await a.screenshot({path:'ex1.png'});await a.click('[data-a=prueba]');
await a.waitForSelector('[data-a=copiarprueba]',{timeout:40000});await a.click('[data-a=copiarprueba]');console.log(await a.evaluate(()=>navigator.clipboard.readText()));await a.screenshot({path:'ex2.png'});await b.close();
