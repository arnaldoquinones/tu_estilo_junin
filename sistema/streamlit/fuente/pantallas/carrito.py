"""Vender y Comprar son la misma pantalla con distinto carrito."""
import streamlit as st

from nucleo import operaciones as op
from nucleo.calculo import MEDIOS
from nucleo.formato import Aviso, cant, leer_pesos, pesos

from .comun import S, al_carrito, almacen, avisar, caja, datos, html, nota, opciones_contacto, titulo, usuario


def _agregar(k):
    if i := S.get(k + "b"):
        al_carrito(k, datos().productos[i])
        S[k + "b"] = None


def _quitar(k, clave):
    S["car_" + k] = [i for i in S["car_" + k] if i["k"] != clave]


def _registrar(k):
    S.pop("error_" + k, None)
    try:
        if k == "v":
            o, negativo = op.vender(almacen(), usuario(), S.car_v, S.vm, S.vc, S.vd)
            avisar(f"Venta registrada: {pesos(o['tot'])}." + (f" Atención: {negativo} quedó en negativo." if negativo else ""), o)
            S.vd = ""
        else:
            o = op.comprar(almacen(), usuario(), S.car_c, S.cm, S.cc)
            avisar(f"Compra registrada: {pesos(o['tot'])}.", o)
        S["car_" + k], S[k + "c"], S[k + "m"] = [], None, "efectivo"
    except Aviso as e:
        S["error_" + k] = str(e)


def pagina(k):
    venta, d = k == "v", datos()
    c, car = d.calculo, S.setdefault("car_" + k, [])
    car[:] = [i for i in car if not d.productos.get(i["p"], {"baja": True}).get("baja")]
    titulo("Vender" if venta else "Compras", "carrito")
    a, b = st.columns([5, 3])
    with a, caja("items"):
        ps = {p["id"]: p for p in d.lista_productos() if not venta or p.get("clase") != "insumo"}

        def texto(i):
            p = ps[i]
            x = p.get("precio") or 0 if venta else c.costo.get(i, 0)
            return f"{p['nombre']}{' · ' + p['cod'] if p.get('cod') else ''} · hay {cant(c.stock.get(i, 0))} {p.get('uni', '')} · {pesos(x)}"

        st.selectbox("Buscar producto por nombre o código", list(ps), index=None, format_func=texto, key=k + "b",
                     placeholder="Escribe y presiona Enter para agregarlo" if ps else "Agrega productos en Stock",
                     on_change=_agregar, args=(k,), filter_mode="contains", disabled=not ps)
        total = 0
        for n, i in enumerate(car):
            fila = st.columns([4, 1.3, 1.8, 1.8, .6], vertical_alignment="center")
            fila[0].markdown("**" + d.nombre_producto(i["p"]).replace("*", "\\*") + "**")
            for col, campo, t in ((fila[1], "q", "Cantidad"), (fila[2], "x", "Precio" if venta else "Costo")):
                clave = i["k"] + campo
                S.setdefault(clave, i[campo])
                i[campo] = col.text_input(t, key=clave, label_visibility="visible" if not n else "collapsed")
            s = op.subtotal(i["q"], i["x"])
            total += s
            fila[3].markdown(f"<div style='text-align:right'>{pesos(s)}</div>", unsafe_allow_html=True)
            fila[4].button("", icon=":material/close:", key="x" + i["k"], on_click=_quitar, args=(k, i["k"]), type="tertiary",
                           help="Quitar")
        if not car:
            nota("Busca un producto para agregarlo.")
    with b, caja("cierre"):
        opciones_contacto("cliente" if venta else "proveedor", "Cliente" if venta else "Proveedor", k + "c")
        st.selectbox("Forma de pago", [m for m in MEDIOS if venta or m != "tarjeta"], format_func=MEDIOS.get, key=k + "m",
                     filter_mode=None)
        if venta:
            x = leer_pesos(st.text_input("Descuento en pesos", key="vd", placeholder="0"))
            total -= x if x == x else 0
        html(f'<div class="tot"><span>Total</span><span>{pesos(total)}</span></div>')
        if e := S.pop("error_" + k, None):
            st.error(e)
        st.button("Registrar venta" if venta else "Registrar compra", type="primary", width="stretch", on_click=_registrar,
                  args=(k,), key="registrar_" + k)
        nota("Esto no emite factura. La factura se hace aparte, en ARCA." if venta
             else "Suma el stock y actualiza el costo de cada producto.")
