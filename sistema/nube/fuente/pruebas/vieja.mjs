import fs from 'fs';
const t=fs.readFileSync('/mnt/project-files/sistema/nube/Codigo-anterior-29-12.txt','utf8').replace(/\r\n/g,'\n');
const s=[...t.matchAll(/^("(?:[^"\\]|\\.)*"),?$/gm)].map(m=>JSON.parse(m[1])).join('');
const i=s.indexOf('function demoDatos('),j=s.indexOf('function ejemplo()',i);
const d=new Function(s.slice(i,j)+';return demoDatos(Date.now())')();
fs.writeFileSync('vieja.json',JSON.stringify({fecha:new Date().toISOString(),productos:d.prod,contactos:d.con,operaciones:d.ops}));
console.log(d.ops.length,d.ops.filter(o=>o.t==='venc').length);
