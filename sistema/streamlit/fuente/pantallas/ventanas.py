"""Ventanas para cargar y corregir. Cada una se pide con comun.abrir(nombre, ...) y se dibuja al final de app.py."""
import streamlit as st

from nucleo import operaciones as op
from nucleo.almacen import ErrorDatos, de_json
from nucleo.calculo import CUENTAS, IVA, MEDIOS, UNIDADES, costo_estimado, costo_unidad, cuenta, detalle, escalar, gasto, monto_op, nombre_op
from nucleo.formato import (Aviso, cant, dia_mes, editable, editable_pesos, fecha_hora, leer_cantidad, leer_numero, leer_pesos, pesos, r3,
                            redondear)

from .comun import E, S, abrir, almacen, avisar, datos, fila, html, nota, plata, quien, reloj, tabla, usuario


def K(n):
    return f"w{S.n_ventana}_{n}"


def ventana(titulo, cuerpo, ancho="small"):
    st.dialog(titulo, width=ancho)(cuerpo)()


def hacer(f, texto, con_deshacer=True):
    """Ejecuta la carga. Si hay algo para corregir lo dice acá; si no, cierra la ventana."""
    try:
        o = f()
    except Aviso as e:
        st.error(str(e))
        return
    avisar(texto, o if con_deshacer and isinstance(o, dict) else None)
    st.rerun()


def ir(nombre, **args):
    abrir(nombre, **args)
    st.rerun()


def texto(n, etiqueta, valor="", **kw):
    return st.text_input(etiqueta, valor or "", key=K(n), autocomplete="off", **kw)


def elegir(n, etiqueta, opciones, valor=None, **kw):
    l = list(opciones)
    return st.selectbox(etiqueta, l, index=l.index(valor) if valor in l else 0, format_func=opciones.get, key=K(n), filter_mode=None, **kw)


def formulario(boton, campos, enviar):
    """campos() dibuja los casilleros y devuelve sus valores; enviar(*valores) los guarda. Enter también guarda."""
    with st.form(K("f"), border=False):
        v = campos()
        if st.form_submit_button(boton, type="primary", width="stretch"):
            enviar(*v)


# ---------- productos ----------

def producto(i=None, clase="venta"):
    d = datos()
    p = d.productos.get(i) or {}

    def campos():
        nombre = texto("n", "Nombre", p.get("nombre"), max_chars=120)
        a, b = st.columns(2)
        with a:
            codigo = texto("c", "Código", p.get("cod"), max_chars=40)
            unidad = elegir("u", "Se cuenta en", UNIDADES, p.get("uni"))
            costo = texto("k", "Costo", editable_pesos(d.calculo.costo.get(i, 0)))
        with b:
            tipo = elegir("t", "Tipo", {"venta": "Producto para vender", "insumo": "Materia prima"}, p.get("clase") or clase)
            precio = texto("p", "Precio de venta", editable_pesos(p.get("precio")))
            minimo = texto("m", "Avisar cuando queden", editable(p.get("min") or 0))
        cantidad = "" if p else texto("q", "Cantidad que hay hoy")
        return nombre, codigo, tipo, unidad, precio, costo, minimo, cantidad

    def cuerpo():
        formulario("Guardar", campos, lambda *v: hacer(lambda: op.guardar_producto(almacen(), usuario(), i, *v), "Producto guardado."))
        if p and st.button("Dejar de usar este producto", type="tertiary", icon=":material/delete:"):
            ir("retirar", i=i)

    ventana("Editar producto" if p else "Agregar materia prima" if clase == "insumo" else "Agregar producto", cuerpo)


def retirar(i):
    def cuerpo():
        st.write("Ya no aparecerá para vender ni en Stock. Sus operaciones anteriores se conservan.")
        if st.button("Dejar de usar", type="primary", width="stretch"):
            hacer(lambda: op.retirar_producto(almacen(), i), "Producto retirado.")

    ventana("Dejar de usar " + datos().nombre_producto(i), cuerpo)


def ajuste(i):
    d = datos()
    hay = f"El sistema dice que hay {cant(d.calculo.stock.get(i, 0))} {d.unidad(i)}."

    def cuerpo():
        st.write(hay)
        formulario("Guardar", lambda: (texto("q", "Cantidad contada"), texto("n", "Motivo", placeholder="Rotura, conteo, consumo propio", max_chars=200)),
                   lambda *v: hacer(lambda: op.ajustar(almacen(), usuario(), i, *v), "Stock ajustado."))

    ventana("Ajustar " + d.nombre_producto(i), cuerpo)


# ---------- clientes y proveedores ----------

def contacto(i=None, tipo="cliente"):
    c = datos().contactos.get(i) or {}
    tipo = c.get("tipo") or tipo
    cliente = tipo == "cliente"

    def campos():
        nombre = texto("n", "Nombre o razón social", c.get("nombre"), max_chars=120)
        a, b, e = st.columns(3)
        with a:
            cuit = texto("c", "CUIT o DNI", c.get("cuit"), max_chars=20)
            email = texto("e", "Email", c.get("email"), max_chars=120)
        with b:
            tel = texto("t", "Teléfono", c.get("tel"), max_chars=40)
            web = texto("w", "Website", c.get("web"), max_chars=200)
        with e:
            dom = texto("d", "Domicilio", c.get("dom"), placeholder="Calle, número y localidad", max_chars=200)
            iva = elegir("v", "Condición frente al IVA", {x: x for x in IVA}, c.get("iva") or IVA[0 if cliente else 1])
        deuda = "" if c else texto("m", "Deuda que ya tenía contigo" if cliente else "Deuda que ya tienes con este proveedor")
        return nombre, cuit, tel, dom, email, web, iva, deuda

    ventana(("Editar " if c else "Agregar ") + tipo, lambda: formulario("Guardar", campos, lambda *v: hacer(
        lambda: op.guardar_contacto(almacen(), usuario(), i, tipo, *v), "Guardado.")), "large")


def ver_cuenta(i):
    d = datos()
    c, l = d.contactos[i], cuenta(d, i)
    cliente = c["tipo"] == "cliente"

    def cuerpo():
        w, mail = op.enlace_web(c.get("web")), c.get("email") or ""
        dato = lambda t, x: f'<div class="fila"><span class="m">{t}</span><span>{x}</span></div>' if x else ""
        html(dato("CUIT o DNI", E(c.get("cuit") or "")) + dato("Teléfono", E(c.get("tel") or "")) + dato("Domicilio", E(c.get("dom") or ""))
             + dato("Email", f'<a href="mailto:{E(mail)}">{E(mail)}</a>' if mail else "")
             + dato("Website", f'<a href="{E(w)}" target="_blank" rel="noopener noreferrer">{E(c["web"])}</a>' if w else E(c.get("web") or "")))
        s = l[-1][2] if l else 0
        html(f'<div class="tot"><span>{"A favor" if s < 0 else "Debe"}</span><span>{pesos(abs(s))}</span></div>')
        tabla([{"Fecha": reloj(o["ts"]), "Operación": nombre_op(o), "Monto": m / 100, "Saldo": x / 100} for o, m, x in l[::-1]], K("t"),
              {"Monto": plata, "Saldo": plata}, vacio="Sin movimientos a cuenta corriente.")
        with st.container(horizontal=True):
            if st.button("Registrar cobro" if cliente else "Registrar pago", type="primary"):
                ir("saldar", i=i)
            if st.button("Editar datos"):
                ir("contacto", i=i)

    ventana(c["nombre"], cuerpo, "medium")


def saldar(i):
    d = datos()
    c, s = d.contactos[i], d.calculo.deuda.get(i, 0)
    cliente = c["tipo"] == "cliente"

    def cuerpo():
        html(fila("Saldo", pesos(s)))
        formulario("Registrar cobro" if cliente else "Registrar pago", lambda: (
            texto("m", "Monto", editable_pesos(max(0, s))),
            elegir("c", "Entra en" if cliente else "Sale de", {k: v for k, v in CUENTAS.items() if cliente or k != "tarjeta"})),
            lambda *v: hacer(lambda: op.saldar(almacen(), usuario(), i, *v), "Cobro registrado." if cliente else "Pago registrado."))

    ventana(("Cobrar a " if cliente else "Pagar a ") + c["nombre"], cuerpo)


# ---------- caja ----------

def mov(sentido=1):
    ingreso = sentido > 0
    ventana("Anotar un ingreso" if ingreso else "Anotar un gasto", lambda: formulario("Guardar", lambda: (
        texto("m", "Monto"), elegir("c", "Cuenta", CUENTAS),
        texto("n", "Concepto", placeholder="Saldo inicial, aporte" if ingreso else "Alquiler, luz, retiro", max_chars=200)),
        lambda *v: hacer(lambda: op.movimiento(almacen(), usuario(), sentido, *v), "Ingreso anotado." if ingreso else "Gasto anotado.")))


def transf():
    def cuerpo():
        formulario("Guardar", lambda: (texto("m", "Monto"), elegir("d", "Sale de", CUENTAS, "tarjeta"), elegir("a", "Entra en", CUENTAS, "banco"),
                                       texto("n", "Nota", max_chars=200)),
                   lambda *v: hacer(lambda: op.pasar(almacen(), usuario(), *v), "Pase anotado."))
        nota("Cuando se acredita una tarjeta, pasa el monto que entró y anota la comisión como gasto de Tarjeta por acreditar.")

    ventana("Pasar entre cuentas", cuerpo)


def cierre():
    v = datos().calculo.caja["efectivo"]

    def cuerpo():
        html(fila("Debería haber en efectivo", pesos(v)))
        formulario("Cerrar caja", lambda: (texto("k", "Efectivo contado"), texto("n", "Si hay diferencia, explícala", max_chars=200)),
                   lambda *x: hacer(lambda: op.cerrar_caja(almacen(), usuario(), v, *x), "Caja cerrada."))

    ventana("Cerrar caja", cuerpo)


# ---------- producción ----------

def receta(i=None):
    d = datos()
    ed, ps = d.productos.get(i), {p["id"]: p for p in d.lista_productos()}
    r = (ed or {}).get("receta") or {}
    sin = [p for p in ps if not ps[p].get("receta")]
    nombre = lambda p: ps[p]["nombre"] if p in ps else d.nombre_producto(p)
    S[K("l")] = [{"k": n, "p": x["p"], "q": editable(x["q"])} for n, x in enumerate(r.get("items", []))] or [{"k": 0, "p": None, "q": ""}]

    def cuerpo():
        if len(ps) < 2:
            st.write("Carga primero el producto que fabricas y su materia prima. Los dos se agregan igual; en Tipo eliges cuál es.")
            with st.container(horizontal=True):
                if st.button("Agregar producto", type="primary"):
                    ir("producto")
                if st.button("Agregar materia prima"):
                    ir("producto", clase="insumo")
            return
        if not ed and not sin:
            st.write("Todos los productos ya tienen su materia prima cargada. Agrega un producto nuevo o edita uno de la lista.")
            return
        fabrica = i or st.selectbox("Producto que se fabrica", sin, index=None, format_func=nombre, placeholder="Elegir", key=K("p"), filter_mode="contains")
        rinde = texto("r", "Cantidad que sale de una tanda", editable(r.get("rinde") or 0))
        st.markdown("**Materia prima para una tanda**")
        lineas, orden = S[K("l")], sorted(ps, key=lambda p: ps[p].get("clase") != "insumo")
        for x in list(lineas):
            a, b, u, z = st.columns([5, 2, .7, .7], vertical_alignment="center")
            ops = orden + ([x["p"]] if x["p"] and x["p"] not in ps else [])
            x["p"] = a.selectbox("Materia prima", ops, index=ops.index(x["p"]) if x["p"] else None, format_func=nombre, key=K(f"lp{x['k']}"),
                                 label_visibility="collapsed", placeholder="Elegir materia prima", filter_mode="contains")
            x["q"] = b.text_input("Cantidad", x["q"], key=K(f"lq{x['k']}"), label_visibility="collapsed", placeholder="Cantidad")
            u.markdown(f":gray[{d.unidad(x['p'])}]")
            z.button("", icon=":material/close:", type="tertiary", key=K(f"lx{x['k']}"), on_click=lineas.remove, args=(x,), help="Quitar")
        st.button("Agregar otra materia prima", type="tertiary", icon=":material/add:",
                  on_click=lambda: lineas.append({"k": max([y["k"] for y in lineas], default=0) + 1, "p": None, "q": ""}))
        otros = texto("o", "Mano de obra y otros gastos de una tanda, en pesos", editable_pesos(r.get("otros")))
        n, o = leer_numero(rinde), leer_pesos(otros)
        t = sum((q if (q := leer_numero(x["q"])) == q else 0) * d.calculo.costo.get(x["p"], 0) for x in lineas) + (o if o == o else 0)
        if n > 0 and t:
            nota(f"Costo por unidad con los costos de hoy: {pesos(t / n)}.")
        if st.button("Guardar", type="primary", width="stretch"):
            hacer(lambda: op.guardar_receta(almacen(), fabrica, rinde, lineas, otros), "Materia prima guardada.")
        if ed and r and st.button("Quitar esta lista", type="tertiary", icon=":material/delete:"):
            ir("receta_baja", i=i)

    ventana("Materia prima de " + ed["nombre"] if ed else "Materia prima por producto", cuerpo, "medium")


def receta_baja(i):
    def cuerpo():
        st.write("El producto sigue en Stock. Las órdenes ya creadas conservan la suya.")
        if st.button("Quitar", type="primary", width="stretch"):
            hacer(lambda: op.quitar_receta(almacen(), i), "Lista quitada.")

    ventana("Quitar la materia prima de " + datos().nombre_producto(i), cuerpo)


def orden(i=None, q=None):
    d = datos()
    ps = {p["id"]: p["nombre"] for p in d.lista_productos() if p.get("receta")}
    if not ps:
        return receta()

    def cuerpo():
        l = list(ps)
        p = st.selectbox("Producto", l, index=l.index(i) if i in ps else 0, format_func=ps.get, key=K("p"), filter_mode="contains")
        a, b = st.columns(2)
        with a:
            cantidad = texto("q", "Cantidad a fabricar", editable(q) if q else "")
        para = b.date_input("Para cuándo", None, format="DD/MM/YYYY", key=K("d"))
        resp, nota_ = texto("r", "Responsable", max_chars=80), texto("n", "Nota", max_chars=200)
        n, x = leer_numero(cantidad), d.productos[p]
        if n > 0:
            nota("Lleva " + ", ".join(f"{cant(y['q'])} {d.unidad(y['p'])} de {y['n']}" for y in escalar(d, x["receta"]["items"], n / x["receta"]["rinde"]))
                 + f". Costo estimado: {pesos(costo_estimado(d, x) * n)}.")
        if st.button("Crear orden", type="primary", width="stretch"):
            hacer(lambda: op.crear_orden(almacen(), usuario(), p, cantidad, para.isoformat() if para else "", resp, nota_), "Orden creada.")

    ventana("Nueva orden de producción", cuerpo, "medium")


def producir(i=None, ref=""):
    d = datos()
    x = d.calculo.ordenes[ref] if ref else None
    i = x.o["p"] if x else i
    p = d.productos.get(i) or {}
    nombre = d.nombre_producto(i, x.o.get("n") if x else "")
    base, tanda, otros0 = ((x.o["items"], x.o["q"], x.o.get("otros") or 0) if x
                           else (p["receta"]["items"], p["receta"]["rinde"], p["receta"].get("otros") or 0))
    kq, km, ko = K("q"), K("m"), K("o")
    S[K("tocado")] = set()

    def calcular():
        """La materia prima y los otros gastos siguen a la cantidad, menos lo que la persona ya corrigió."""
        num = lambda k: v if (v := leer_numero(S.get(k))) == v else 0
        k = (num(kq) + num(km)) / tanda
        for n, y in enumerate(base):
            if n not in S[K("tocado")]:
                S[K(f"i{n}")] = editable(r3(y["q"] * k)) or "0"
        if "o" not in S[K("tocado")]:
            S[ko] = editable_pesos(redondear(otros0 * k))

    tocar = lambda n: S[K("tocado")].add(n)
    S[kq], S[km] = editable(r3(x.o["q"] - x.hecho) if x else tanda), ""
    calcular()

    def cuerpo():
        if x:
            st.write(f"Pedido: {cant(x.o['q'])}. Hecho hasta ahora: {cant(x.hecho)}.")
        a, b = st.columns(2)
        q = a.text_input("Unidades buenas", key=kq, on_change=calcular)
        m = b.text_input("Merma (salieron mal)", key=km, on_change=calcular, placeholder="0")
        st.markdown("**Materia prima usada**  \n:small[:gray[Se calcula sola. Corrígela si usaste otra cantidad.]]")
        usado, sin_costo, total = [], False, 0
        for n, y in enumerate(base):
            a, b, u = st.columns([5, 2, .7], vertical_alignment="center")
            t = b.text_input("Cantidad usada", key=K(f"i{n}"), on_change=tocar, args=(n,), label_visibility="collapsed")
            v, hay, co = leer_cantidad(t), d.calculo.stock.get(y["p"], 0), d.calculo.costo.get(y["p"], 0)
            a.html(f'{E(d.nombre_producto(y["p"], y.get("n", "")))} <span class="{"mal" if v > hay else "m"}">hay {cant(hay)}</span>')
            u.markdown(f":gray[{d.unidad(y['p'])}]")
            usado.append((y["p"], t))
            sin_costo, total = sin_costo or not co, total + (v * co if v == v else 0)
        otros = st.text_input("Mano de obra y otros gastos, en pesos", key=ko, on_change=tocar, args=("o",))
        nota_ = texto("n", "Nota", max_chars=200)
        buenas, o = leer_cantidad(q), leer_pesos(otros)
        if sin_costo:
            nota("Hay materia prima sin costo cargado, así que el costo queda incompleto.")
        elif buenas > 0 and o == o:
            nota(f"Costo por unidad buena: {pesos((total + o) / buenas)}.")
        if st.button("Registrar producción", type="primary", width="stretch"):
            hacer(lambda: op.producir(almacen(), usuario(), i, q, m, usado, otros, nota_, ref, x.hecho if x else None), "Producción registrada.")

    ventana("Registrar producción de " + nombre, cuerpo, "medium")


def cerrar_orden(ref):
    x = datos().calculo.ordenes[ref]

    def cuerpo():
        st.write(f"Se hicieron {cant(x.hecho)} de {cant(x.o['q'])}. Lo que falta deja de contar como pendiente.")
        formulario("Cerrar orden", lambda: (texto("n", "Motivo", max_chars=200),),
                   lambda n: hacer(lambda: op.cerrar_orden(almacen(), usuario(), ref, n), "Orden cerrada."))

    ventana("Cerrar la orden", cuerpo)


# ---------- ver y anular ----------

def detalle_venta(o):
    return "\n".join([f"Detalle de compra {fecha_hora(o['ts'])}", *(f"{cant(i['q'])} × {i['n']}: {pesos(redondear(i['q'] * i['pr']))}" for i in o["items"]),
                      *(["Descuento: " + pesos(-o["desc"])] if o.get("desc") else []), "Total: " + pesos(o["tot"]), "No válido como factura"])


def _ver_produccion(d, o):
    c, pr = d.calculo, o["t"] == "produccion"
    y = c.ordenes.get(o["id"])
    if pr:
        s = fila("Unidades buenas", cant(o["q"])) + fila("Merma", cant(o.get("merma") or 0))
    else:
        s = (fila("Pedido", cant(o["q"])) + (fila("Hecho", cant(y.hecho)) + fila("Merma", cant(y.merma)) if y else "")
             + (fila("Para el", dia_mes(o["para"])) if o.get("para") else ""))
    html(s)
    st.markdown("**Materia prima usada**" if pr else "**Materia prima prevista**")
    html("".join(fila(i["n"], f"{cant(i['q'])} {d.unidad(i['p'])}" + (f" · {pesos(i['q'] * i.get('co', 0))}" if pr else "")) for i in o["items"])
         + (fila("Mano de obra y otros", pesos(o["otros"])) if o.get("otros") else "")
         + (f'<div class="tot"><span>Costo por unidad</span><span>{pesos(costo_unidad(o))}</span></div>' if pr else ""))
    tandas = [a for a in c.validas if a["t"] == "produccion" and a.get("ref") == o["id"]]
    if tandas:
        st.markdown("**Tandas registradas**")
        html("".join(fila(fecha_hora(a["ts"]), f"{cant(a['q'])} buenas" + (f", {cant(a['merma'])} de merma" if a.get("merma") else "")) for a in tandas))
    return bool(y and not y.fin and y.n and y.hecho < o["q"])


def ver(i):
    d = datos()
    o, x = d.calculo.ops[i], d.calculo.nula.get(i)
    produccion = o["t"] in ("orden", "produccion")

    def cuerpo():
        cerrable = False
        if produccion:
            cerrable = _ver_produccion(d, o)
        elif o.get("items"):
            campo = "pr" if o["t"] == "venta" else "co"
            tabla([{"Producto": y["n"], "Cantidad": float(y["q"]), "Unidad": y[campo] / 100, "Subtotal": redondear(y["q"] * y[campo]) / 100}
                   for y in o["items"]], K("t"), {"Cantidad": cant, "Unidad": plata, "Subtotal": plata})
            if o.get("desc"):
                html(fila("Descuento", pesos(-o["desc"])))
        else:
            html(f"<p>{E(detalle(d, o))}</p>")
        if not produccion and monto_op(o) is not None:
            html(f'<div class="tot"><span>Total</span><span>{pesos(monto_op(o))}</span></div>')
        pie = [fecha_hora(o["ts"]), MEDIOS.get(o.get("medio") or o.get("cta"), ""), d.nombre_contacto(o.get("c")), o.get("resp"),
               o.get("nota") if produccion else "", quien(o.get("u"))]
        nota(" · ".join(t for t in pie if t))
        if o["t"] == "venta":
            with st.expander("Detalle para mandarle al cliente"):
                st.code(detalle_venta(o), language=None, wrap_lines=True)
        if x:
            st.warning(f"Anulada el {fecha_hora(x['ts'])}: {x.get('nota') or ''}")
        elif o["t"] != "anula":
            with st.container(horizontal=True):
                if cerrable and st.button("Cerrar sin completar"):
                    ir("cerrar_orden", ref=i)
                if st.button("Anular", icon=":material/block:"):
                    ir("anular", i=i)

    ventana(f"{nombre_op(o)} · {d.nombre_producto(o['p'], o.get('n')) if produccion else fecha_hora(o['ts'])}", cuerpo, "medium")


def anular(i):
    d = datos()
    o = d.calculo.ops[i]
    m = monto_op(o)

    def cuerpo():
        html(f"<p>{E(detalle(d, o))} {pesos(m) if m is not None else ''}</p>")
        st.write("Se revierte su efecto en stock, caja y deudas. La operación queda a la vista como anulada.")
        formulario("Anular", lambda: (texto("n", "Motivo", max_chars=200),),
                   lambda n: hacer(lambda: op.anular(almacen(), usuario(), i, n), nombre_op(o) + " anulada."))

    ventana("Anular " + nombre_op(o).lower(), cuerpo)


# ---------- traer datos ----------

def traer():
    def cuerpo():
        st.write("Elige el archivo .json del sistema en HTML, o una copia de seguridad hecha acá.")
        f = st.file_uploader("Archivo .json", type="json", key=K("f"), label_visibility="collapsed")
        if not f:
            return
        try:
            d = de_json(f.getvalue())
        except ErrorDatos as e:
            st.error(f"{e} No se cambió nada.")
            return
        html(fila("Productos", cant(len(d.productos))) + fila("Clientes y proveedores", cant(len(d.contactos)))
             + fila("Operaciones", cant(len(d.operaciones)))
             + (fila("Última operación", fecha_hora(max(o["ts"] for o in d.operaciones))) if d.operaciones else ""))
        hay = datos()
        if hay.productos or hay.operaciones:
            st.warning(f"Reemplaza lo que hay ahora: {len(hay.productos)} productos y {len(hay.operaciones)} operaciones. "
                       "Antes se guarda una copia en la carpeta «copias».")
        if st.button("Usar estos datos", type="primary", width="stretch"):
            hacer(lambda: almacen().reemplazar(d), "Datos cargados.")

    ventana("Traer datos", cuerpo)


VENTANAS = {"producto": producto, "retirar": retirar, "ajuste": ajuste, "contacto": contacto, "cuenta": ver_cuenta, "saldar": saldar, "mov": mov,
            "transf": transf, "cierre": cierre, "receta": receta, "receta_baja": receta_baja, "orden": orden, "producir": producir,
            "cerrar_orden": cerrar_orden, "ver": ver, "anular": anular, "traer": traer}
