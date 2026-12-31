import altair as alt
import pandas as pd
import streamlit as st

from nucleo.calculo import CUENTAS, detalle, nombre_op, para_reponer, resumen_hoy
from nucleo.formato import cant, corto, dia_mes, fecha_larga, hoy, pesos, redondear, unidades

from .comun import (E, S, almacen, barra, boton, caja, coincide, curva, datos, fila, html, medio_texto, nota, quien,
                    tabla_operaciones, titulo, ver_ejemplo)

# Un color fijo por forma de pago, comprobado para daltonismo sobre este fondo
COLOR = {"efectivo": "#4a7dff", "banco": "#b0469f", "billetera": "#0f9bb8", "tarjeta": "#8f5be8", "cc": "#c9708f"}


def bienvenida():
    with caja("inicio", "Empieza por acá"):
        st.markdown("1. Agrega tus productos en **Stock**, con su precio, costo y cantidad.\n"
                    "2. Anota en **Caja** la plata con la que arrancas.\n"
                    "3. Registra tus ventas en **Vender**.\n\n"
                    "Si ya cargaste datos en la versión en HTML, tráelos con su archivo .json.")
        with st.container(horizontal=True):
            boton("Traer mis datos del HTML", "traer", ":material/upload_file:", "primary")
            st.button("Probar con datos de ejemplo", on_click=ver_ejemplo, icon=":material/visibility:")


def numeros(r, d):
    v = [x[1] for x in r.por_dia]
    dif = redondear((v[13] / v[12] - 1) * 100) if v[12] else None

    def cambio(l, al_reves=False):
        x = l[13] - l[6]
        if not x:
            return "Sin cambios en 7 días", ""
        return ("Subió " if x > 0 else "Bajó ") + pesos(abs(x)) + " en 7 días", "sube" if (x > 0) != al_reves else "mal"

    n = r.por_dia[13][3]
    ventas = unidades(n, "venta", "ventas") + (f", {'+' if dif >= 0 else ''}{dif} % contra ayer" if dif is not None else "")
    c = d.calculo.caja
    partes = [("Vendido hoy", v[13], (ventas, ""), v), ("Efectivo en caja", c["efectivo"], cambio(r.efectivo), r.efectivo),
              ("Banco y billetera", c["banco"] + c["billetera"], cambio(r.banco), r.banco),
              ("Te deben", r.deben, cambio(r.deuda, True), r.deuda)]
    html('<div class="kpi">' + "".join(
        f'<div><span>{t}</span><b>{pesos(x)}</b><small class="{tono}">{chico}</small>'
        f'{curva(l, "#6f9bff" if i % 2 == 0 else "#b58aff", i)}</div>'
        for i, (t, x, (chico, tono), l) in enumerate(partes)) + "</div>")


def grafico(r):
    df = pd.DataFrame([{"Día": "Hoy" if d == hoy() else f"{d.day}/{d.month}", "orden": i, "Ventas": v / 100, "Margen": m / 100,
                        "Vendido": pesos(v), "Margen del día": pesos(m), "Cantidad de ventas": n}
                       for i, (d, v, m, n) in enumerate(r.por_dia)])
    x = alt.X("Día:N", sort=list(df["Día"]), title=None, axis=alt.Axis(labelAngle=0, ticks=False, domain=False, labelColor="#aab5e2",
                                                                       labelOverlap=True))
    techo = alt.Undefined if df["Ventas"].max() > 0 else alt.Scale(domain=[0, 10000])
    y = lambda c: alt.Y(c + ":Q", title=None, scale=techo, axis=alt.Axis(
        labelColor="#aab5e2", gridColor="#2b3568", domain=False, ticks=False, tickCount=5,
        labelExpr="datum.value==0?'0':abs(datum.value)>=1e6?replace(format(datum.value/1e6,'.1~f'),'.',',')+' M':"
                  "replace(format(datum.value/1e3,'.1~f'),'.',',')+' mil'"))
    globo = [alt.Tooltip(c) for c in ("Día:N", "Vendido:N", "Margen del día:N", "Cantidad de ventas:Q")]
    relleno = lambda a, b, c: alt.Gradient(gradient="linear", x1=0, x2=1, y1=0, y2=0, stops=[
        alt.GradientStop(color=a, offset=0), alt.GradientStop(color=b, offset=.35), alt.GradientStop(color=c, offset=1)])
    base = alt.Chart(df)
    barras = [base.transform_filter(f"datum.orden {f} 13").mark_bar(
        cornerRadiusEnd=4, size=26, color=relleno(*c)).encode(x=x, y=y("Ventas"), tooltip=globo)
        for f, c in (("<", ("#2b41ad", "#7ea1ff", "#1c2a7e")), ("==", ("#5a2fb5", "#c8a4ff", "#41208a")))]
    linea = base.mark_line(color="#d9b8ff", strokeWidth=2).encode(x=x, y=y("Margen"))
    puntos = base.mark_circle(color="#d9b8ff", size=70, stroke="#10163b", strokeWidth=2, opacity=1).encode(
        x=x, y=y("Margen"), tooltip=globo)
    html('<div class="ref"><span><i></i>Ventas</span><span><i></i>Margen</span></div>')
    st.altair_chart(alt.layer(*barras, linea, puntos).properties(height=290).configure_view(stroke=None).configure(
        background="transparent"), alt="Ventas y margen por día de los últimos 14 días")


def pagos(r):
    if not r.pagos:
        return nota("Aquí verás las formas de pago de los últimos 14 días.")
    total, van, tramos, leyenda = sum(x for _, x in r.pagos), 0, [], ""
    for m, x in r.pagos:
        color, p = COLOR.get(m, "#8b97cf"), x / total * 100
        # cada tramo deja un hueco fino, salvo que sea el único
        hueco = 0 if len(r.pagos) == 1 else min(.8, p / 2)
        tramos.append(f"{color} {van:.2f}% {van + p - hueco:.2f}%,#141b46 {van + p - hueco:.2f}% {van + p:.2f}%")
        leyenda += f'<div class="ley"><i style="background:{color}"></i><span>{medio_texto(m)}</span><b>{redondear(p)} %</b></div>'
        van += p
    html(f'<div class="dona"><i style="background:conic-gradient({",".join(tramos)})"></i>'
         f'<b>{corto(total)}<small>pesos</small></b></div>{leyenda}')


def ordenes(d):
    s = ""
    for x in d.calculo.abiertas[:4]:
        p = min(100, redondear(x.hecho / x.o["q"] * 100))
        estado = "Falta materia prima" if x.falta else "En proceso" if x.ini else "Planificada"
        s += (f'<div class="ani"><i style="background:conic-gradient(#b27bff,#5b86ff {p}%,#1a2154 {p}%)"><span>{p} %</span></i><div>'
              f'<b>{E(d.nombre_producto(x.o["p"], x.o.get("n")))}</b><br><span class="m">{cant(x.hecho)} de {cant(x.o["q"])}'
              f'{", para el " + dia_mes(x.o["para"]) if x.o.get("para") else ""}</span><br>'
              f'<span class="{"mal" if x.falta else "m"}">{estado}</span></div></div>')
    html(s) if s else nota("No hay órdenes abiertas. Créalas en Producción.")


def pagina():
    d = datos()
    titulo("Hoy", "hoy", fecha_larga(hoy()))
    if not d.productos and not d.operaciones:
        bienvenida()
    with caja("acc", "Cargar datos"), st.container(key="acciones"):
        cols = st.columns(8)
        irse = {"Nueva venta": ("vender", ":material/shopping_cart:"), "Compra": ("compras", ":material/local_shipping:")}
        ventanas = {"Producto": ("producto", ":material/deployed_code:", {"clase": "venta"}),
                    "Materia prima": ("producto", ":material/layers:", {"clase": "insumo"}),
                    "Producción": ("orden", ":material/factory:", {}),
                    "Cliente": ("contacto", ":material/person_add:", {"tipo": "cliente"}),
                    "Proveedor": ("contacto", ":material/store:", {"tipo": "proveedor"}),
                    "Plata": ("mov", ":material/payments:", {"sentido": 1})}
        for col, t in zip(cols, ["Nueva venta", "Producto", "Materia prima", "Producción", "Compra", "Cliente", "Proveedor", "Plata"]):
            with col:
                if t in irse:
                    if st.button(t, icon=irse[t][1], width="stretch"):
                        st.switch_page(S.paginas[irse[t][0]])
                else:
                    v, icono, a = ventanas[t]
                    boton(t, v, icono, ancho="stretch", clave="acc_" + t, **a)
    r = resumen_hoy(d)
    numeros(r, d)
    a, b = st.columns([2, 1])
    with a, caja("graf", "Ventas y margen, últimos 14 días", "stretch"):
        grafico(r)
    with b, caja("pagos", "Cómo te pagaron", "stretch"):
        pagos(r)
    a, b, c = st.columns(3)
    with a, caja("reponer", "Para reponer"):
        l, stock = para_reponer(d), d.calculo.stock
        if l:
            html("".join(barra(p["nombre"], f"{cant(stock.get(p['id'], 0))} de {cant(p.get('min') or 0)} {p.get('uni', '')}",
                               stock.get(p["id"], 0) / (p.get("min") or 1), "x") for p in l[:6]))
            if len(l) > 6:
                nota(f"Y {len(l) - 6} más en Stock.")
        else:
            nota("Ningún producto llegó a su mínimo.")
    with b, caja("enproc", "Producción en curso", "stretch"):
        ordenes(d)
    with c, caja("top", "Lo más vendido en 14 días", "stretch"):
        if r.top:
            html("".join(barra(d.nombre_producto(p), pesos(x), x / (r.top[0][1] or 1), "v") for p, x in r.top))
        else:
            nota("Aquí verás qué productos dejan más ventas.")
    with a, caja("saldos", "Plata por cuenta", "stretch"):
        html("".join(fila(t, pesos(d.calculo.caja[k]), d.calculo.caja[k] < 0) for k, t in CUENTAS.items()))
    with caja("ops", "Últimas operaciones"):
        f = st.text_input("Buscar operación", placeholder="Buscar por producto, cliente, tipo o persona", label_visibility="collapsed",
                          key="busca_op", icon=":material/search:")
        l = [o for o in d.calculo.lista if not f or coincide(f, nombre_op(o), detalle(d, o), quien(o.get("u")))]
        tabla_operaciones(l[-60:][::-1], "t_ops", "Nada coincide con la búsqueda." if f else
                          "Las operaciones aparecen aquí a medida que se registran.")
