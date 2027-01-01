// Telegram y modelo simulados: prueban el recorrido completo, no la calidad de las respuestas
import w from './worker.mjs';
const enviados = []; let falla = '', demora = 0;
globalThis.fetch = async (u, o) => {
  const m = String(u).match(/^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/); if (!m) throw new Error('salida no esperada ' + u);
  const b = JSON.parse(o.body); enviados.push({ metodo: m[2], ...b });
  if (falla && m[2] === 'sendMessage' && b.parse_mode) return Response.json({ ok: false, error_code: 400, description: falla });
  return Response.json({ ok: true, result: m[2] === 'getMe' ? { username: 'prueba_bot' } : true });
};
const guion = {
  urgente: [['ver_resumen', {}], ['ver_produccion', {}]],
  reclamo: [['buscar_contacto', { nombre: 'hotel mirador' }], ['preparar_mensaje', { para: 'hotel mirador', motivo: 'otro', texto: 'Hola, ¿cómo están? <b> & listo.\n[Tu nombre]' }]],
  cargar: [['preparar_pedido', { cliente: 'x', renglones: [] }]],
  todo: [['ver_numeros', { desde: '2026-12-01', hasta: '2026-12-31' }], ['buscar_pedidos', { estado: 'todos' }], ['buscar_productos', { texto: '', tipo: 'todo' }], ['calcular_cotizacion', { renglones: [{ producto: 'CHO-M', cantidad: 3 }] }], ['buscar_contacto', { nombre: 'a' }], ['inventada', {}]]
};
const AI = { run: async (m, b) => {
  const i = b.messages.findLastIndex(x => x.role === 'user'), t = b.messages[i].content, k = Object.keys(guion).find(k => t.includes(k));
  if (demora) await new Promise(f => setTimeout(f, demora));
  enviados.push({ metodo: 'MODELO', mensajes: b.messages, herramientas: b.tools.map(x => x.function.name) });
  if (t.includes('vueltas') || (k && i === b.messages.length - 1)) return { choices: [{ message: { content: null, tool_calls: (guion[k] || guion.urgente).map(([n, d], j) => ({ id: 'c' + b.messages.length + j, type: 'function', function: { name: n, arguments: JSON.stringify(d) } })) } }] };
  return { choices: [{ message: { content: t.includes('largo') ? 'renglón <de> prueba\n'.repeat(400) : '# Título\n**Listo** <b> & ya\n- uno\n\n| Cliente | Debe |\n|---|---|\n| Hotel | $ 5 |' } }] };
} };
export default { fetch: async (r, e, c) => {
  const u = new URL(r.url);
  if (u.pathname === '/__espia') { falla = u.searchParams.get('falla') || ''; demora = +u.searchParams.get('demora') || 0; return Response.json(enviados.splice(0)) }
  return w.fetch(r, { ...e, AI }, c);
} };
