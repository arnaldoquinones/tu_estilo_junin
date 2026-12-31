import streamlit as st

from nucleo.almacen import a_json
from nucleo.calculo import MEDIOS, PERIODOS, reporte, ventas_csv
from nucleo.formato import cant, hoy, numero, pesos, r3

from .comun import E, S, boton, caja, datos, fila, html, nota, plata, tabla, titulo, ver_ejemplo


def pagina():
    d = datos()
    with titulo("Reportes", "rep"):
        periodo = st.selectbox("Período", list(PERIODOS), format_func=PERIODOS.get, key="rr", label_visibility="collapsed", width=200, filter_mode=None)
    r = reporte(d, periodo)
    a, b = st.columns([5, 3])
    with a, caja("porprod", "Por producto"):
        tabla([{"Producto": x.n, "Cantidad": float(r3(x.q)), "Ventas": x.v / 100, "Margen": None if x.sin_costo else (x.v - x.c) / 100} for x in r.productos],
              "t_rep", {"Cantidad": cant, "Ventas": plata, "Margen": lambda x: "Falta costo" if x != x else plata(x)}, alto=560 if len(r.productos) > 15 else "auto",
              vacio="Sin ventas en este período.")
    with b:
        with caja("result", "Resultado"):
            html("".join(fila(t, pesos(x), x < 0) for t, x in (("Ventas", r.total), ("Costo de lo vendido", r.costo), ("Margen", r.margen),
                                                              ("Gastos", r.gastos), ("Queda", r.queda))))
            if r.sin_costo:
                nota("Hay ventas de productos sin costo cargado, así que el margen real es menor.")
        with caja("compago", "Cómo pagaron"):
            html("".join(fila(MEDIOS.get(m, ""), pesos(x)) for m, x in r.pagos)) if r.pagos else nota("Sin ventas en este período.")
        with caja("rprod", "Producción"):
            if r.hecho:
                html("".join(f'<div class="fila"><span>{E(x.n)}<br><span class="m">{cant(r3(x.q))} buenas, merma '
                             f'{numero(x.m / ((x.q + x.m) or 1) * 100)} %</span></span><b>{pesos(x.c)}</b></div>' for x in r.hecho))
                if r.otros:
                    nota(f"Incluye {pesos(r.otros)} de mano de obra y otros. Si también anotas esos pagos como gasto en Caja, «Queda» los resta dos veces.")
            else:
                nota("Sin producción en este período.")
        with caja("llevar", "Tus datos"):
            with st.container(horizontal=True):
                st.download_button("Ventas en CSV", lambda: ventas_csv(d, periodo), "ventas.csv", "text/csv", on_click="ignore", icon=":material/table:")
                st.download_button("Copia de seguridad", lambda: a_json(d), f"Tu-Estilo-Junin-{hoy()}.json", "application/json", on_click="ignore",
                                   icon=":material/download:")
                if "ejemplo" not in S:
                    boton("Traer datos de un .json", "traer", ":material/upload_file:")
                    st.button("Ver datos de ejemplo", on_click=ver_ejemplo, icon=":material/visibility:")
