import streamlit as st

from nucleo.calculo import CUENTAS, detalle, nombre_op
from nucleo.formato import fecha_hora, pesos

from .comun import boton, caja, datos, fila, html, nota, plata, reloj, tabla, titulo


def pagina():
    d = datos()
    c = d.calculo
    with titulo("Caja", "caja"):
        boton("Cerrar caja", "cierre", ":material/lock:", "primary")
    a, b = st.columns([5, 3])
    with a, caja("movs", "Movimientos de plata"):
        tabla([{"Fecha": reloj(o["ts"]), "Operación": nombre_op(o), "Detalle": detalle(d, o), "Cuenta": CUENTAS[k], "Monto": m / 100}
               for o, k, m in c.flujo[-60:][::-1]], "t_caja", {"Monto": plata}, {"Monto": lambda x: x["Monto"] < 0}, alto=600,
              columnas={"Detalle": st.column_config.TextColumn(width="medium")}, vacio="Usa Ingreso para anotar la plata con la que arrancas.")
    with b:
        with caja("saldos", "Saldos"):
            html("".join(fila(t, pesos(c.caja[k]), c.caja[k] < 0) for k, t in CUENTAS.items()))
            with st.container(horizontal=True):
                boton("Ingreso", "mov", ":material/add:", sentido=1)
                boton("Gasto", "mov", ":material/remove:", sentido=-1)
                boton("Pasar entre cuentas", "transf", ":material/swap_horiz:")
        with caja("cierres", "Últimos cierres"):
            l = [o for o in c.validas if o["t"] == "cierre"][-6:][::-1]
            if l:
                html("".join(fila(fecha_hora(o["ts"]), pesos(o["contado"] - o["esperado"]) if o["contado"] != o["esperado"] else "Sin diferencia",
                                  o["contado"] != o["esperado"]) for o in l))
            else:
                nota("Todavía no se cerró la caja.")
