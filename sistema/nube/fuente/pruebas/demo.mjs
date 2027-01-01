import fs from 'fs';
let s=fs.readFileSync(process.env.PAGINA||'/mnt/project-files/sistema/index.html','utf8');
const i=s.indexOf('function demoDatos('),j=s.indexOf('function ejemplo()',i);
const d=new Function(s.slice(i,j)+';return demoDatos(Date.now())')();
fs.writeFileSync('copia.json',JSON.stringify({fecha:new Date().toISOString(),productos:d.prod,contactos:d.con,operaciones:d.ops}));
console.log(d.prod.length,d.con.length,d.ops.length);
