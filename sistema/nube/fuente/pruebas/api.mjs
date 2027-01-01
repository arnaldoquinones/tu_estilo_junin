import assert from 'assert';import crypto from 'crypto';import fs from 'fs';
const B=`http://localhost:${process.env.PUERTO||8787}`;
const K=(n,c)=>crypto.pbkdf2Sync(c,'tu-estilo-junin|'+n,600000,32,'sha256').toString('hex');
const f=async(r,{b,ck,ip='1.1.1.1',o=B,raw}={})=>{const h={'CF-Connecting-IP':ip};if(ck)h.Cookie=ck;if(b!==undefined||raw){h.Origin=o;h['Content-Type']='application/json'}const x=await fetch(B+r,{method:h.Origin?'POST':'GET',headers:h,body:raw??(b&&JSON.stringify(b)),redirect:'manual'});const t=await x.text();let j;try{j=JSON.parse(t)}catch{}return{s:x.status,t,j,h:x.headers,ck:x.headers.get('set-cookie')?.split(';')[0]}};
let r=await f('/');assert.equal(r.h.get('location'),'/entrar');
r=await f('/entrar');assert.equal(r.h.get('location'),'/codigo');
assert.equal((await f('/api/cambios?n=0')).s,401);
const ka=K('arnaldo','clave de prueba');
assert.equal((await f('/api/codigo',{b:{nombre:'Arnaldo',clave:ka,codigo:'malo'}})).s,403);
assert.equal((await f('/api/codigo',{b:{nombre:'Arnaldo',clave:ka,codigo:'prueba-codigo-123'},o:'https://otro.com'})).s,403);
r=await f('/api/codigo',{b:{nombre:'Arnaldo',clave:ka,codigo:'prueba-codigo-123'}});assert.equal(r.s,200);const A=r.ck;
r=await f('/api/persona',{ck:A,b:{nombre:'María <b>',clave:K('maria <b>','otra clave larga')}});assert.equal(r.s,200,r.t);
r=await f('/usuarios',{ck:A});assert(!r.t.includes('<b>María')&&!r.t.includes('María <b>'));
r=await f('/api/entrar',{b:{nombre:' maria  <B>',clave:K('maria <b>','otra clave larga')},ip:'2.2.2.2'});assert.equal(r.s,200);const M=r.ck;
const yo=async c=>(await f('/api/nombres',{ck:c})).j.yo.id;const ia=await yo(A),im=await yo(M);
// permisos
for(const [p,b] of [['/api/persona',{nombre:'x',clave:ka}],['/api/quitar',{id:ia}],['/api/reemplazar',{lote:'aaaaaaaaaa',total:1}],['/api/parte?lote=aaaaaaaaaa',[]]])assert.equal((await f(p,{ck:M,b})).s,403,p);
const op=(id,u)=>({id,t:'mov',ts:Date.now(),u,dir:1,cta:'efectivo',tot:100});
const G=(c,p,d)=>f('/api/guardar',{ck:c,b:{p,d}});
assert.equal((await G(A,'registro/a-0',{ops:[op('1',ia)]})).s,200);
assert.equal((await G(M,'registro/a-0',{ops:[op('2',im)]})).s,409);
assert.equal((await G(M,'registro/m-0',{ops:[op('2',ia)]})).s,400);
assert.equal((await G(M,'usuarios/m-0',{id:'m-0'})).s,400);
// 40 escrituras a la vez: n únicos, nada se pierde
let rs=await Promise.all([...Array(40)].map((_,i)=>G(i%2?A:M,'registro/p-'+i,{ops:[op('p'+i,i%2?ia:im)]})));
assert(rs.every(x=>x.s===200));assert.equal(new Set(rs.map(x=>x.j.n)).size,40);
let n=0,ids=new Set,mas=true;while(mas){r=(await f('/api/cambios?max=7&n='+n,{ck:M})).j;r.docs.forEach(d=>{ids.add(d.p);n=d.n});mas=r.mas}assert.equal(ids.size,41);
// restaurar inválido no toca nada
await f('/api/parte?lote=bbbbbbbbbb',{ck:A,b:[{p:'productos/x',d:{id:'x'}},{p:'malo/x',d:{id:'x'}}]});
assert.equal((await f('/api/reemplazar',{ck:A,b:{lote:'bbbbbbbbbb',total:2}})).s,400);
assert.equal((await f('/api/cambios?n=0',{ck:M})).j.docs.length,41);
// contraseña propia; quitar acceso corta la sesión
assert.equal((await f('/api/clave',{ck:M,b:{actual:ka,clave:ka}})).s,403);
assert.equal((await f('/api/quitar',{ck:A,b:{id:im}})).s,200);assert.equal((await f('/api/cambios?n=0',{ck:M})).s,401);
// fuerza bruta
let c=[];for(let i=0;i<12;i++)c.push((await f('/api/entrar',{b:{nombre:'Arnaldo',clave:K('z','z'+0)},ip:'9.9.9.9'})).s);console.log(c.join());assert.equal(c.at(-1),429);
assert.equal((await f('/api/entrar',{b:{nombre:'Arnaldo',clave:ka},ip:'3.3.3.3'})).s,200);
assert.equal((await f('/api/salir',{ck:A,b:{}})).s,200);assert.equal((await f('/',{ck:A})).s,303);
console.log('API bien');
