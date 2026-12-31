import web from '../servidor.js';
const R = [
  [/monto/, () => ({ texto: 'Te salen [total]. ¿Qué talle?', productos: [{ id: 'remera', cantidad: 3 }, { id: 'jean' }] })],
  [/sin producto/, () => ({ texto: 'Sale [total].', productos: [] })],
  [/vuelta/, (e) => ({ texto: e.messages[2].content.includes('sale [total]. Bien') ? 'si' : 'no', productos: [] })],
  [/memoria/, (e) => ({ texto: 'Vi ' + JSON.parse(e.messages[2].content).productos.map((p) => p.id).join(' y '), productos: [] })],
  [/lenta/, async () => { await new Promise((s) => setTimeout(s, 1500)); return { texto: 'Acá la tenés.', productos: [{ id: 'jean' }] }; }],
  [/precio malo/, () => ({ texto: 'La campera sale $ 100.', productos: [{ id: 'campera' }] })],
  [/roto/, () => 'no es json'],
  [/caida/, () => { throw new Error('4006 neurons'); }],
  [/3 remeras/, () => ({ texto: 'Dale, te lo sumo acá abajo.', productos: [{ id: 'remera', cantidad: 3 }, { id: 'jean', cantidad: 1 }, { id: 'inventado' }] })],
  [/club/, () => ({ texto: 'Sí, hacemos chombas con el escudo del club.', productos: [{ id: 'chomba', cantidad: 1 }], accion: 'cotizar' })],
  [/stock/, () => ({ texto: 'El stock no lo tengo. Te lo confirman por WhatsApp.', productos: [], accion: 'whatsapp' })],
  [/eco/, (e) => ({ texto: `mensajes ${e.messages.length} ultimo ${e.messages.at(-1).content.length} primero ${e.messages[1].role}`, productos: [] })],
];
const AI = { async run(m, e) {
  const q = e.messages.at(-1).content, r = await (R.find(([re]) => re.test(q))?.[1] || (() => ({ texto: 'Hola. Contame qué buscás.', productos: [] })))(e);
  return { choices: [{ finish_reason: 'stop', message: { content: typeof r === 'string' ? r : '```json\n' + JSON.stringify(r) + '\n```' } }] };
} };
export default { fetch: (r, env) => web.fetch(r, { ...env, AI, FRENO: { limit: async ({ key }) => ({ success: key !== '9.9.9.9' }) } }) };
