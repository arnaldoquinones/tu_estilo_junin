import streamlit as st

from nucleo.calculo import saldo_total
from nucleo.formato import pesos

from .comun import abrir, boton, caja, datos, plata, tabla, titulo


def lista(d, tipo):
    cliente, deuda = tipo == "cliente", d.calculo.deuda
    l = sorted(d.lista_contactos(tipo), key=lambda x: -deuda.get(x["id"], 0))
    with caja(tipo), st.container():
        with st.container(horizontal=True, vertical_alignment="center"):
            st.markdown("### Clientes" if cliente else "### Proveedores", width="stretch")
            if l:
                st.markdown(f"**{'Te deben' if cliente else 'Debes'} {pesos(saldo_total(d, tipo))}**".replace("$", "\\$"), width="content")
        hacer = "Cobrar" if cliente else "Pagar"
        filas = [{"Nombre": x["nombre"], "CUIT o DNI": x.get("cuit") or "", "Teléfono": x.get("tel") or "", "Email": x.get("email") or "",
                  "Condición de IVA": x.get("iva") or "", "Saldo": deuda.get(x["id"], 0) / 100, "Acciones": ["Ver", hacer]} for x in l]
        tabla(filas, "t_" + tipo, {"Saldo": lambda x: "A favor " + plata(-x) if x < 0 else plata(x)},
              acciones=lambda n, t: abrir("saldar" if t == hacer else "cuenta", i=l[n]["id"]),
              vacio="Agrega un cliente para venderle a cuenta corriente." if cliente else "Agrega un proveedor para comprarle a crédito.")


def pagina():
    d = datos()
    with titulo("Cuentas corrientes", "cuentas"):
        boton("Agregar cliente", "contacto", ":material/person_add:", "primary", tipo="cliente")
        boton("Agregar proveedor", "contacto", ":material/store:", tipo="proveedor")
    lista(d, "cliente")
    lista(d, "proveedor")
