"""Lo que comparten las pantallas: de dónde salen los datos, avisos, tablas y piezas de diseño."""
import os
from base64 import b64encode
from html import escape as E
from pathlib import Path

import pandas as pd
import streamlit as st

from nucleo import ejemplo, operaciones
from nucleo.almacen import ArchivoJson, Memoria
from nucleo.calculo import MEDIOS, detalle, monto_op, nombre_op
from nucleo.formato import Aviso, cant, editable_pesos, fecha, llano, pesos

RAIZ = Path(__file__).resolve().parent.parent
S = st.session_state


# ---------- datos ----------

@st.cache_resource
def _archivo():
    """El único lugar que decide dónde se guardan los datos reales."""
    return ArchivoJson(os.environ.get("GESTION_DATOS") or RAIZ / "datos" / "Tu-Estilo-Junin.json")


def almacen():
    return S.ejemplo if "ejemplo" in S else _archivo()


def datos():
    return almacen().leer()


def usuario():
    return (S.get("usuario") or "").strip()[:40]


def quien(u):
    if not u:
        return ""
    if "ejemplo" in S and u in ejemplo.NOMBRES:
        return ejemplo.NOMBRES[u]
    return "Otra persona" if len(u) > 40 or u.startswith("user_") else u


def ver_ejemplo():
    limpiar()
    S.ejemplo = Memoria(ejemplo.cargar())


def salir_ejemplo():
    limpiar()
    S.pop("ejemplo", None)


def limpiar():
    S.car_v, S.car_c = [], []
    for k in ("vc", "vd", "cc"):
        S.pop(k, None)


# ---------- avisos y ventanas ----------

def avisar(texto, op=None, mal=False):
    """Se muestra una vez, arriba. Con una operación, ofrece deshacerla."""
    S.aviso = (texto, op["id"] if op else None, mal)


def deshacer(ref):
    try:
        operaciones.anular(almacen(), usuario(), ref, "Deshecho al momento")
        avisar("Se deshizo la operación.")
    except Aviso as e:
        avisar(str(e), mal=True)


def mostrar_aviso():
    if not (a := S.pop("aviso", None)):
        return
    texto, ref, mal = a
    with st.container(horizontal=True, vertical_alignment="center", key="aviso_"):
        (st.error if mal else st.success)(texto, icon=":material/error:" if mal else ":material/check_circle:",
                                          width="stretch")
        if ref:
            st.button("Deshacer", on_click=deshacer, args=(ref,), icon=":material/undo:")


def abrir(ventana, **args):
    """Deja pedida una ventana; app.py la abre al final. El número hace que cada una empiece en blanco."""
    S.n_ventana = S.get("n_ventana", 0) + 1
    S.abrir = (ventana, args)


def boton(texto, ventana, icono=None, estilo="secondary", clave=None, ancho="content", **args):
    st.button(texto, on_click=abrir, args=(ventana,), kwargs=args, icon=icono, type=estilo, width=ancho,
              key=clave or f"b_{ventana}_{texto}_{sorted(args.items())}")


def elegir(clave, valor):
    """Para cambiar un filtro desde un botón."""
    S[clave] = valor


# ---------- carritos ----------

def al_carrito(k, p, q=None, x=None):
    """k: "v" venta, "c" compra. Si ya está, suma uno o deja la cantidad pedida."""
    car = S.setdefault("car_" + k, [])
    i = next((i for i in car if i["p"] == p["id"]), None)
    if i:
        n = operaciones.leer_cantidad(i["q"])
        i["q"] = q or cant((n if n == n else 0) + 1).replace(".", "")
        S.pop(i["k"] + "q", None)
    else:
        x = p.get("precio") if k == "v" else datos().calculo.costo.get(p["id"], 0)
        S.n_car = S.get("n_car", 0) + 1
        car.append({"k": f"{k}{S.n_car}", "p": p["id"], "q": q or "1", "x": editable_pesos(x)})


# ---------- piezas ----------

def titulo(texto, clave, chico=""):
    """Franja de título. Devuelve el lugar donde van los botones."""
    c = st.container(key="ban_" + clave, horizontal=True, vertical_alignment="center")
    c.markdown(f"## {texto}" + (f" :small[:gray[{chico}]]" if chico else ""), width="stretch")
    return c


def caja(clave, texto="", alto="content"):
    c = st.container(key="caj_" + clave, height=alto)
    if texto:
        c.markdown(f"### {texto}")
    return c


def html(s):
    st.html(s)


def nota(s):
    st.html(f'<p class="m" style="margin:0">{E(s)}</p>')


def fila(a, b, mal=False):
    return f'<div class="fila"><span>{E(a)}</span><b class="{"mal" if mal else ""}">{E(b)}</b></div>'


def barra(texto, valor, parte, tono=""):
    return (f'<div class="niv"><div><span>{E(texto)}</span><b class="{"mal" if tono == "x" else ""}">{E(valor)}</b></div>'
            f'<span class="pista {tono}"><i style="width:{max(0, min(100, parte * 100)):.1f}%"></i></span></div>')


def ficha(texto, valor, chico, mal=False, tono=""):
    return (f'<div><span>{E(texto)}</span><b class="{"mal" if mal else ""}">{E(valor)}</b>'
            f'<small class="{tono}">{E(chico)}</small></div>')


def curva(serie, color, n):
    """Línea de tendencia chica, para acompañar un número."""
    a, b = min(serie), max(serie)
    pts = " L".join(f"{i * 200 / (len(serie) - 1):.1f},{30 if a == b else 38 - (x - a) / (b - a) * 30:.1f}"
                    for i, x in enumerate(serie))
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 46" preserveAspectRatio="none"><defs><linearGradient id="g{n}" x2="0" y2="1">'
            f'<stop stop-color="{color}" stop-opacity=".6"/><stop offset="1" stop-color="{color}" stop-opacity="0"/></linearGradient></defs>'
            f'<path d="M0,46 L{pts} L200,46Z" fill="url(#g{n})"/><path d="M{pts}" fill="none" stroke="{color}" stroke-width="2.2" '
            'vector-effect="non-scaling-stroke"/></svg>')
    return f'<img alt="" src="data:image/svg+xml;base64,{b64encode(svg.encode()).decode()}">'


def tabla(filas, clave, formato=None, mal=None, acciones=None, columnas=None, vacio="", alto="auto"):
    """filas: lista de dict. formato: {columna: función}. mal: {columna: función(fila) -> se pinta de rojo}.
    acciones: función(n° de fila, texto del botón); los textos van en la columna "Acciones" de cada fila.
    Los números quedan como números, así que se puede ordenar tocando el título de la columna."""
    if not filas:
        nota(vacio)
        return
    df = pd.DataFrame(filas)
    conf = {c: st.column_config.Column(alignment="right") for c in (formato or {})}
    if "Fecha" in df:
        conf["Fecha"] = st.column_config.DatetimeColumn(format="DD/MM HH:mm")
    conf |= columnas or {}
    if acciones:
        k = clave + "_clic"

        def clic():
            if x := S.get(k):
                acciones(x["row"], x["label"])
        conf["Acciones"] = st.column_config.ButtonColumn("", type="tertiary", on_click=clic, key=k, alignment="right")
    estilo = df.style.format(formato or {}, na_rep="")
    if mal:
        rojo = pd.DataFrame("", index=df.index, columns=df.columns)
        for c, f in mal.items():
            rojo[c] = ["color:#ff8fa0;font-weight:600" if f(x) else "" for x in filas]
        estilo = estilo.apply(lambda _: rojo, axis=None)
    st.dataframe(estilo, hide_index=True, column_config=conf, key=clave, height=alto, placeholder="")


def reloj(ts):
    return fecha(ts).replace(tzinfo=None, microsecond=0)


def tabla_operaciones(lista, clave, vacio):
    d = datos()
    nula = d.calculo.nula
    filas = [{"Fecha": reloj(o["ts"]), "Operación": nombre_op(o) + (" (anulada)" if o["id"] in nula else ""),
              "Detalle": detalle(d, o), "Quién": quien(o.get("u")), "Monto": (monto_op(o) or 0) / 100
              if monto_op(o) is not None else None, "Acciones": ["Ver"]} for o in lista]
    tabla(filas, clave, {"Monto": plata}, acciones=lambda n, _: abrir("ver", i=lista[n]["id"]), vacio=vacio,
          columnas={"Detalle": st.column_config.TextColumn(width="large")}, alto=430)


def plata(x):
    return "" if x is None or x != x else pesos(x * 100)


def coincide(busca, *textos):
    return llano(busca) in llano(" ".join(t for t in textos if t))


def opciones_contacto(tipo, etiqueta, clave):
    d = datos()
    l = {c["id"]: c["nombre"] for c in d.lista_contactos(tipo)}
    return st.selectbox(etiqueta, list(l), index=None, format_func=l.get, placeholder="Sin identificar", key=clave,
                        filter_mode="contains")


def medio_texto(m):
    return MEDIOS.get(m, "")
