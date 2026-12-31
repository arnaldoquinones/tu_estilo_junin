"""Sistema de gestión de Tu Estilo Junín. Se abre con: streamlit run app.py"""
from pathlib import Path

import streamlit as st

from nucleo.almacen import ErrorDatos
from pantallas import caja, carrito, cuentas, hoy, produccion, reportes, stock
from pantallas.comun import S, almacen, mostrar_aviso, salir_ejemplo
from pantallas.ventanas import VENTANAS

st.set_page_config(page_title="Tu Estilo Junín", page_icon=":material/checkroom:", layout="wide")
st.html(Path(__file__).parent / "pantallas" / "estilo.css")


def pagina(funcion, nombre, icono, ruta, **kw):
    return st.Page(funcion, title=nombre, icon=f":material/{icono}:", url_path=ruta, **kw)


def vender():
    carrito.pagina("v")


def comprar():
    carrito.pagina("c")


S.paginas = {
    "hoy": pagina(hoy.pagina, "Hoy", "home", "hoy", default=True),
    "vender": pagina(vender, "Vender", "shopping_cart", "vender"),
    "stock": pagina(stock.pagina, "Stock", "deployed_code", "stock"),
    "produccion": pagina(produccion.pagina, "Producción", "factory", "produccion"),
    "compras": pagina(comprar, "Compras", "local_shipping", "compras"),
    "caja": pagina(caja.pagina, "Caja", "account_balance_wallet", "caja"),
    "cuentas": pagina(cuentas.pagina, "Cuentas", "group", "cuentas"),
    "reportes": pagina(reportes.pagina, "Reportes", "bar_chart", "reportes"),
}
actual = st.navigation(list(S.paginas.values()), expanded=True)
if destino := S.pop("ir_a", None):
    st.switch_page(S.paginas[destino])

with st.sidebar:
    st.text_input("Quién está cargando", key="usuario", placeholder="Tu nombre", max_chars=40, persist_state="session",
                  help="Queda anotado en cada operación que registres.")
st.html('<div id="marca"><img src="app/static/logo.webp" alt="Tu Estilo Junín"></div>')
if "ejemplo" in S:
    with st.container(horizontal=True, vertical_alignment="center"):
        st.info("Estás en el ejemplo. Nada de lo que hagas aquí se guarda.", icon=":material/visibility:", width="stretch")
        st.button("Volver a mis datos", on_click=salir_ejemplo)
mostrar_aviso()

try:
    almacen().leer()
except ErrorDatos as e:
    st.error(f"{e} No se modificó nada.", icon=":material/error:")
    st.button("Volver a intentar")
    st.stop()
actual.run()
if v := S.pop("abrir", None):
    VENTANAS[v[0]](**v[1])
