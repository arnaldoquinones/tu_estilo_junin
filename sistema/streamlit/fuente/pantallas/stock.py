import altair as alt
import pandas as pd
import streamlit as st

from nucleo.calculo import panel_stock
from nucleo.formato import cant, corto, dia_mes, pesos, pesos_enteros as PE, unidades

from .comun import S, abrir, barra, boton, caja, coincide, datos, elegir, ficha, html, nota, plata, tabla, titulo

FILTROS = {"": "Todo", "venta": "Productos para vender", "insumo": "Materia prima", "min": "Para reponer",
           "quieto": "Sin salida en 30 días"}


def dura(d):
    return "Agotado" if d <= 0 else "Menos de 1 día" if d < 1 else unidades(int(d), "día", "días")


def linea(serie):
    df = pd.DataFrame([{"Fecha": pd.Timestamp(d), "Valor": v / 100, "Día": f"{d.day}/{d.month}", "En stock": PE(v)} for d, v in serie])
    cerca = alt.selection_point(nearest=True, on="pointerover", fields=["Fecha"], empty=False, clear="pointerout")
    base = alt.Chart(df).encode(x=alt.X("Fecha:T", title=None, axis=alt.Axis(format="%-d/%-m", tickCount=4, grid=False, labelColor="#aab5e2",
                                                                             domainColor="#39458c", ticks=False)))
    y = alt.Y("Valor:Q", title=None, scale=alt.Scale(zero=False), axis=alt.Axis(
        labelColor="#aab5e2", gridColor="#2b3568", domain=False, ticks=False, tickCount=4,
        labelExpr="abs(datum.value)>=1e6?replace(format(datum.value/1e6,'.2~f'),'.',',')+' M':replace(format(datum.value/1e3,'.1~f'),'.',',')+' mil'"))
    g = ["Día:N", "En stock:N"]
    return (base.mark_line(color="#7ea1ff", strokeWidth=2).encode(y=y)
            + base.mark_rule(color="#8f9de0").encode(opacity=alt.condition(cerca, alt.value(.7), alt.value(0)), tooltip=g).add_params(cerca)
            + base.mark_circle(color="#7ea1ff", size=80, opacity=1).encode(y=y, tooltip=g).transform_filter(cerca)
            ).properties(height=210).configure_view(stroke=None).configure(background="transparent")


def panel(d, p):
    fichas = st.columns(4)
    n, q = len(p.reponer), len(p.quieto)
    for col, f in zip(fichas, [
        ficha("Plata en stock, a costo", PE(p.total), f"{PE(p.para_vender)} para vender y {PE(p.total - p.para_vender)} en materia prima"),
        ficha("Si vendes todos los productos", PE(p.a_precio), f"Margen de {PE(p.a_precio - p.para_vender)}, a precio de lista"
              if p.a_precio else "Carga los precios para calcularlo"),
        ficha("Para reponer", unidades(n, "artículo", "artículos"), unidades(p.agotados, "agotado.", "agotados.") if p.agotados
              else "Llegaron a su mínimo." if n else "Nada llegó a su mínimo.", n > 0),
        ficha("Sin salida en 30 días", unidades(q, "artículo", "artículos"), PE(p.parado) + " parados.")]):
        col.html(f'<div class="mk" style="grid-template-columns:1fr">{f}</div>')
    fichas[2].button("Ver lista", key="ver_min", type="tertiary", on_click=elegir, args=("sf", "min"))
    fichas[3].button("Ver lista", key="ver_quieto", type="tertiary", on_click=elegir, args=("sf", "quieto"))
    a, b, c = st.columns(3)
    with a.container(key="hon_valor", height="stretch"):
        st.markdown("#### Valor del stock, últimos 30 días")
        st.altair_chart(linea(p.serie), alt="Valor del stock por día")
        nota("Calculado con el costo actual de cada artículo.")
    with b.container(key="hon_acaba", height="stretch"):
        st.markdown("#### Lo primero que se acaba")
        if p.dias < 7:
            nota("Se calcula cuando haya al menos 7 días de movimientos.")
        elif p.acaba:
            html("".join(barra(x["nombre"], dura(n), n / 30, "x" if n < 7 else "") for x, n in p.acaba))
        else:
            nota("No hubo salidas en los últimos 30 días.")
    with c.container(key="hon_mayores", height="stretch"):
        st.markdown("#### Donde está la mayor parte de la plata")
        if p.mayores:
            html("".join(barra(x["nombre"], PE(v), v / p.mayores[0][1], "v") for x, v in p.mayores))
        else:
            nota("Todavía no hay stock con costo cargado.")


def pagina():
    d = datos()
    c, ps, p = d.calculo, d.lista_productos(), panel_stock(d)
    with titulo("Stock", "stock"):
        boton("Agregar producto", "producto", ":material/add:", "primary", clase="venta")
        boton("Agregar materia prima", "producto", ":material/add:", clase="insumo")
    with st.expander("**Panel de stock**" + (f" · {PE(p.total)} en stock, {len(p.reponer)} para reponer, {len(p.quieto)} sin salida en 30 días"
                                             if ps else "").replace("$", "\\$"), expanded=True):
        panel(d, p) if ps else nota("Aquí verás el valor de tu stock, qué se está por acabar y qué no se mueve.")
    with caja("lista"):
        a, b, e = st.columns([2, 2, 3], vertical_alignment="center")
        g = a.text_input("Buscar", placeholder="Buscar producto", label_visibility="collapsed", key="sb", icon=":material/search:")
        S.setdefault("sf", "")
        f = b.selectbox("Tipo", list(FILTROS), format_func=FILTROS.get, key="sf", label_visibility="collapsed", filter_mode=None)
        l = [x for x in ps if coincide(g, x["nombre"], x.get("cod")) and
             (not f or (x in p.reponer if f == "min" else x in p.quieto if f == "quieto" else (x.get("clase") or "venta") == f))]
        with e:
            nota(f"{unidades(len(l), 'artículo', 'artículos')}. Stock total a costo: {pesos(p.total)}" if ps else "")
        hay = lambda x: c.stock.get(x["id"], 0)
        filas = [{"Producto": x["nombre"], "Código": x.get("cod") or "", "Tipo": "Materia prima" if x.get("clase") == "insumo" else "Para vender",
                  "Hay": float(hay(x)), "Unidad": x.get("uni", ""), "Mínimo": float(x.get("min") or 0), "Costo": c.costo.get(x["id"], 0) / 100,
                  "Precio": None if x.get("clase") == "insumo" else (x.get("precio") or 0) / 100, "Acciones": ["Ajustar", "Editar"]} for x in l]
        tabla(filas, "t_stock", {"Hay": cant, "Mínimo": cant, "Costo": plata, "Precio": plata}, {"Hay": lambda x: x["Hay"] <= x["Mínimo"]},
              lambda n, t: abrir("ajuste" if t == "Ajustar" else "producto", i=l[n]["id"]), alto=560 if len(l) > 15 else "auto",
              columnas={"Producto": st.column_config.TextColumn(width="medium")},
              vacio="Ningún producto coincide." if g or f else "Agrega tu primer producto para empezar a vender.")
