// Modelo simulado: sirve para probar el recorrido completo, no la calidad de las respuestas
import w from './worker.mjs';
const guion = (t, vuelta) => {
  if (/urgente/.test(t)) return vuelta ? null : [['ver_resumen', {}], ['ver_produccion', {}]];
  if (/pedido de hotel/.test(t)) return [
    [['buscar_contacto', { nombre: 'hotel mirador' }], ['buscar_productos', { texto: 'chombas azul' }]],
    [['preparar_pedido', { cliente: 'Hotel Mirador', fecha: '2027-02-10', renglones: [{ producto: 'chomba azul M', cantidad: 5 }] }]],
    [['preparar_pedido', { cliente: 'Hotel Mirador (demo)', fecha: '2027-02-10', renglones: [{ producto: 'Chomba piqué azul, talle M', cantidad: 300, detalle: 'logo' }] }], ['preparar_mensaje', { para: 'hotel mirador', texto: 'Hola <b>, listo & anotado' }]]
  ][vuelta];
  if (/todo/.test(t)) return vuelta ? null : [
    ['ver_numeros', { desde: '2026-12-01', hasta: '2026-12-30' }],
    ['calcular_cotizacion', { renglones: [{ producto: 'CHO-M', cantidad: 3 }] }],
    ['preparar_orden', { producto: 'CHO-M', cantidad: 15 }],
    ['preparar_vencimiento', { que: 'Luz', fecha: '2027-01-10', monto: 500, se_repite: 'cada_mes' }],
    ['preparar_compra', { renglones: [{ producto: 'MP-05', cantidad: 4 }] }],
    ['buscar_pedidos', { estado: 'atrasados' }],
    ['herramienta_inventada', {}],
    ['ver_numeros', { desde: 'ayer', hasta: 'hoy' }]
  ];
  return null;
};
const pensar = ms => {
  const i = ms.findLastIndex(m => m.role === 'user' && typeof m.content === 'string');
  return guion(ms[i].content, ms.slice(i).filter(m => m.role === 'assistant').length);
};
globalThis.fetch = async (u, o) => {
  const b = JSON.parse(o.body), t = pensar(b.messages);
  console.log('CLAUDE', b.model, b.messages.length, JSON.stringify(b.messages.at(-1)).slice(0, 9000));
  for (const m of b.messages) if (m.role === 'assistant' && m.content[0].signature !== 'f') throw new Error('se perdió el bloque');
  return Response.json({ stop_reason: t ? 'tool_use' : 'end_turn', content: [{ type: 'thinking', thinking: '', signature: 'f' }, ...(t ? t.map(([n, d], i) => ({ type: 'tool_use', id: 't' + b.messages.length + i, name: n, input: d })) : [{ type: 'text', text: '**Listo** <img src=x onerror=alert(1)>\n- uno\n- dos' }])] });
};
const AI = {
  run: async (m, b) => {
    const t = pensar(b.messages);
    console.log('GRATIS', m, b.messages.length, JSON.stringify(b.messages.at(-1)).slice(0, 1500));
    return { choices: [{ message: t ? { content: null, tool_calls: t.map(([n, d], i) => ({ id: 'c' + b.messages.length + i, type: 'function', function: { name: n, arguments: JSON.stringify(d) } })) } : { content: 'Respuesta gratis' } }] };
  }
};
export default { fetch: (r, e) => w.fetch(r, { ...e, AI, CLAVE_CLAUDE: 'k', TOPE_AGENTE: '14' }) };
