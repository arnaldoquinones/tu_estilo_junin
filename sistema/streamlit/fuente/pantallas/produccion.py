import altair as alt
import pandas as pd
import streamlit as st

from nucleo.calculo import alcanza, costo_estimado, costo_unidad, falta_comprar, panel_produccion
from nucleo.formato import cant, dia_mes, editable, hoy, numero, pesos, pesos_enteros as PE, r3, redondear, unidades

from .comun import S, abrir, al_carrito, almacen, avisar, barra, boton, caja, datos, ficha, html, nota, plata, quien, reloj, tabla, titulo, usuario
from .stock import dura
from nucleo import operaciones as op
from nucleo.formato import Aviso


def barras(por_dia):
    df = pd.DataFrame([{"Día": "Hoy" if d == hoy() else f"{d.day}/{d.month}", "Unidades": float(q), "Terminadas": cant(q)} for d, q in por_dia])
    return alt.Chart(df).mark_bar(cornerRadiusEnd=4, size=13, color="#5b86ff").encode(
        x=alt.X("Día:N", sort=list(df["Día"]), title=None, axis=alt.Axis(labelAngle=0, labelOverlap=True, ticks=False, domain=False, labelColor="#aab5e2")),
        y=alt.Y("Unidades:Q", title=None, scale=alt.Scale(domainMin=0, domainMax=max(1, float(df["Unidades"].max())), nice=True), axis=alt.Axis(format="~f", gridColor="#2b3568", domain=False, ticks=False, tickCount=4, labelColor="#aab5e2")),
        tooltip=["Día:N", "Terminadas:N"]).properties(height=210).configure_view(stroke=None).configure(background="transparent")


def panel(p):
    v = p.variacion
    html('<div class="mk">' + "".join([
        ficha("Terminado en 30 días", unidades(p.terminado, "unidad", "unidades"), "Sin contar los semielaborados" if v is None
              else f"{'+' if v >= 0 else ''}{v} % contra los 30 días anteriores", tono="" if v is None else "sube" if v >= 0 else "mal"),
        ficha("Órdenes abiertas", cant(p.abiertas), unidades(p.atrasadas, "atrasada", "atrasadas") if p.atrasadas
              else "Todas en fecha" if p.abiertas else "Nada pendiente", tono="mal" if p.atrasadas else ""),
        ficha("Merma en 30 días", numero(p.merma) + " %", f"{PE(p.perdido)} perdidos"
              + (f". Antes, {numero(p.merma_antes)} %" if p.merma_antes is not None else "")),
        ficha("Falta comprar para las órdenes", PE(p.falta_plata), unidades(len(p.falta), "materia prima", "materias primas")
              + " sin stock suficiente" if p.falta else "La materia prima alcanza", bool(p.falta))]) + "</div>")
    a, b, c = st.columns(3)
    with a.container(key="hon_term", height="stretch"):
        st.markdown("#### Unidades terminadas, últimos 14 días")
        st.altair_chart(barras(p.por_dia), alt="Unidades terminadas por día")
    with b.container(key="hon_carga", height="stretch"):
        st.markdown("#### Pendiente por responsable")
        if p.carga:
            html("".join(barra(k, unidades(y.q, "unidad", "unidades") + (", " + unidades(y.tarde, "atrasada", "atrasadas") if y.tarde else ""),
                               y.q / (p.carga[0][1].q or 1), "x" if y.tarde else "") for k, y in p.carga))
        else:
            nota("No hay órdenes abiertas.")
    with c.container(key="hon_conv", height="stretch"):
        st.markdown("#### Conviene fabricar")
        for x in p.conviene:
            t = "No queda nada" if x.hay <= 0 else "Alcanza para " + dura(x.dias).lower() if x.dias < 1e9 else "Está en su mínimo"
            f = st.columns([3, 2], vertical_alignment="center")
            f[0].markdown(f"{x.p['nombre']}  \n:small[:gray[{t}]]")
            with f[1]:
                boton(f"Fabricar {cant(x.q)}", "orden", clave="fab_" + x.p["id"], ancho="stretch", i=x.p["id"], q=x.q)
        if not p.conviene:
            nota("Con el stock y las órdenes abiertas alcanza para los próximos 15 días.")


def pasar_a_compras():
    l = falta_comprar(datos())
    for p, f in l:
        al_carrito("c", p, q=editable(f))
    avisar(f"{len(l)} {'materia prima pasada' if len(l) == 1 else 'materias primas pasadas'} a Compras. Revisa cantidades y costos.")
    S.ir_a = "compras"


def iniciar(ref):
    try:
        avisar("Orden en proceso.", op.iniciar_orden(almacen(), usuario(), ref))
    except Aviso as e:
        avisar(str(e), mal=True)


def pagina():
    d = datos()
    c, p, hoy_iso = d.calculo, panel_produccion(d), hoy().isoformat()
    rec = [x for x in d.lista_productos() if x.get("receta")]
    with titulo("Producción", "prod"):
        boton("Nueva orden", "orden", ":material/add:", "primary")
        boton("Cargar materia prima por producto", "receta", ":material/format_list_bulleted_add:")
    with st.expander("**Panel de producción**" + (f" · {unidades(p.abiertas, 'orden abierta', 'órdenes abiertas')}, "
                                                  f"{unidades(p.terminado, 'unidad terminada', 'unidades terminadas')} en 30 días" if p.hay else ""), expanded=True):
        panel(p) if p.hay else nota("Aquí verás cuánto produces, la merma, las órdenes atrasadas y qué conviene fabricar.")
    with caja("ordenes", "Órdenes abiertas"):
        l = c.abiertas

        def accion(n, t):
            o = l[n].o
            iniciar(o["id"]) if t == "Iniciar" else abrir("producir", ref=o["id"]) if t == "Registrar" else abrir("ver", i=o["id"])

        tarde = lambda o: bool(o.get("para")) and o["para"] < hoy_iso
        filas = [{"Producto": d.nombre_producto(x.o["p"], x.o.get("n")), "Responsable": x.o.get("resp") or "", "Avance": min(100, redondear(x.hecho / x.o["q"] * 100)) / 100,
                  "Hecho": f"{cant(x.hecho)} de {cant(x.o['q'])}", "Para": (dia_mes(x.o["para"]) + (" atrasada" if tarde(x.o) else ""))
                  if x.o.get("para") else "Sin fecha", "Estado": "En proceso" if x.ini else "Planificada",
                  "Materia prima": "Falta " + ", ".join(i["n"] for i in x.falta) if x.falta else "Alcanza",
                  "Acciones": ([] if x.ini else ["Iniciar"]) + ["Registrar", "Ver"]} for x in l]
        tabla(filas, "t_ord", mal={"Para": lambda x: "atrasada" in x["Para"], "Materia prima": lambda x: x["Materia prima"] != "Alcanza"},
              acciones=accion, columnas={"Avance": st.column_config.ProgressColumn(format="percent", min_value=0, max_value=1, color="#5b86ff")},
              vacio="No hay órdenes abiertas. Crea una para planificar qué fabricar." if rec
              else "Primero carga la materia prima de un producto. Después puedes planificar órdenes.")
    with caja("necesita"):
        with st.container(horizontal=True, vertical_alignment="center"):
            st.markdown("### Materia prima para esas órdenes", width="stretch")
            if falta_comprar(d):
                st.button("Pasar lo que falta a Compras", on_click=pasar_a_compras, icon=":material/local_shipping:")
        nec = [(i, q, c.stock.get(i, 0), r3(q - max(0, c.stock.get(i, 0)))) for i, q in c.necesita.items()]
        filas = [{"Materia prima": d.nombre_producto(i), "Hay": float(h), "Se necesita": float(q), "Falta": float(max(0, f)), "Unidad": d.unidad(i),
                  "Acciones": ["Fabricar"] if f > 0 and d.productos.get(i, {}).get("receta") else []} for i, q, h, f in nec]
        tabla(filas, "t_nec", dict.fromkeys(("Hay", "Se necesita", "Falta"), cant), {"Falta": lambda x: x["Falta"] > 0},
              lambda n, _: abrir("orden", i=nec[n][0], q=nec[n][3]),
              vacio="Aquí verás cuánta materia prima piden las órdenes abiertas y cuánta falta.")
    with caja("recetas", "Materia prima por producto"):
        filas = []
        for x in rec:
            k, insumo, precio = costo_estimado(d, x), x.get("clase") == "insumo", x.get("precio") or 0
            filas.append({"Producto": x["nombre"], "Rinde": f"{cant(x['receta']['rinde'])} {x.get('uni', '')}", "Costo por unidad": k / 100,
                          "Precio": None if insumo else precio / 100, "Margen": None if insumo or not precio else float(redondear((precio - k) / precio * 100)),
                          "Alcanza para": float(alcanza(d, x)), "Acciones": ["Producir", "Editar"]})
        tabla(filas, "t_rec", {"Costo por unidad": plata, "Precio": plata, "Margen": lambda x: "" if x != x else f"{x:.0f} %", "Alcanza para": cant},
              {"Margen": lambda x: (x["Margen"] or 0) < 0}, lambda n, t: abrir("producir" if t == "Producir" else "receta", i=rec[n]["id"]),
              vacio="Indica qué materia prima lleva cada producto. Con eso se calcula el costo y se descuenta el stock.")
    with caja("hecho", "Producción registrada"):
        l2 = [o for o in c.validas if o["t"] == "produccion"][-30:][::-1]
        tabla([{"Fecha": reloj(o["ts"]), "Producto": d.nombre_producto(o["p"], o.get("n")), "Buenas": float(o["q"]), "Merma": float(o.get("merma") or 0),
                "Costo por unidad": costo_unidad(o) / 100, "Quién": quien(o.get("u")), "Acciones": ["Ver"]} for o in l2], "t_pro",
              {"Buenas": cant, "Merma": cant, "Costo por unidad": plata}, acciones=lambda n, _: abrir("ver", i=l2[n]["id"]),
              vacio="Cada tanda que registres aparece aquí con su costo.")
