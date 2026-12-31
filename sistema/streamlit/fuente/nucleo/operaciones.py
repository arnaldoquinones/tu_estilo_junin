"""Todo lo que se puede cargar, con sus controles. Cada función valida contra lo último guardado."""
import re
import secrets
import time
from urllib.parse import urlsplit

from .calculo import CUENTAS, IVA, calcular, escalar, nombre_op
from .formato import (Aviso, ahora_ms, cant, leer_cantidad, leer_numero, leer_pesos, llano, pesos, r3, redondear)


def nuevo_id():
    return f"{time.time_ns() // 1_000_000:x}{secrets.token_hex(4)}"


def _anotar(d, u, **o):
    o = {"id": nuevo_id(), "ts": ahora_ms(), "u": u or None, **o}
    d.operaciones.append(o)
    return o


def _texto(s, falta=None, largo=200):
    s = str(s or "").strip()[:largo]
    if falta and not s:
        raise Aviso(falta)
    return s


def _monto(s):
    m = leer_pesos(s)
    if not m > 0:
        raise Aviso("Escribe un monto mayor que cero.")
    return m


def _producto(d, i):
    p = d.productos.get(i)
    if not p or p.get("baja"):
        raise Aviso("Ese producto ya no está en uso.")
    return p


# ---------- ventas y compras ----------

def subtotal(q, x):
    q, x = leer_numero(q), leer_pesos(x)
    return redondear(q * x) if q == q and x == x else 0


def _carrito(d, carrito, venta):
    if not carrito:
        raise Aviso("Agrega al menos un producto.")
    c, items = calcular(d), []
    for i in carrito:
        p = _producto(d, i["p"])
        q, x, n = leer_cantidad(i["q"]), leer_pesos(i["x"]), p["nombre"]
        if not q > 0:
            raise Aviso(f"Revisa la cantidad de {n}.")
        if not x >= 0 or (not x and not venta):
            raise Aviso(f"Revisa el {'precio' if venta else 'costo'} de {n}.")
        items.append({"p": p["id"], "n": n, "q": q, "pr": x, "co": c.costo.get(p["id"], 0)} if venta
                     else {"p": p["id"], "n": n, "q": q, "co": x})
    return items


def vender(alm, u, carrito, medio, cliente="", descuento=""):
    with alm.cambiar() as d:
        items = _carrito(d, carrito, True)
        s, desc = sum(redondear(i["q"] * i["pr"]) for i in items), leer_pesos(descuento)
        if not 0 <= desc <= s:
            raise Aviso("Revisa el descuento.")
        if medio == "cc" and not cliente:
            raise Aviso("Para cuenta corriente, elige el cliente.")
        o = _anotar(d, u, t="venta", items=items, **({"desc": desc} if desc else {}), tot=s - desc, medio=medio,
                    c=cliente or "")
        c = calcular(d)
        negativo = next((i["n"] for i in items if c.stock.get(i["p"], 0) < 0), None)
    return o, negativo


def comprar(alm, u, carrito, medio, proveedor=""):
    with alm.cambiar() as d:
        items = _carrito(d, carrito, False)
        if medio == "cc" and not proveedor:
            raise Aviso("Para cuenta corriente, elige el proveedor.")
        return _anotar(d, u, t="compra", items=items, tot=sum(redondear(i["q"] * i["co"]) for i in items),
                       medio=medio, c=proveedor or "")


# ---------- productos ----------

def guardar_producto(alm, u, i, nombre, codigo, clase, unidad, precio, costo, minimo, cantidad=""):
    nombre, codigo = _texto(nombre, "Escribe el nombre.", 120), _texto(codigo, largo=40)
    precio, costo, minimo, q = leer_pesos(precio), leer_pesos(costo), leer_cantidad(minimo), leer_cantidad(cantidad)
    if not all(x >= 0 for x in (precio, costo, minimo, q)):
        raise Aviso("Revisa los números.")
    with alm.cambiar() as d:
        p, otros = d.productos.get(i), [x for x in d.lista_productos() if x["id"] != i]
        if codigo and any(x.get("cod") == codigo for x in otros):
            raise Aviso("Otro producto ya usa ese código.")
        if not p and any(llano(x["nombre"]) == llano(nombre) for x in otros):
            raise Aviso("Ya existe un producto con ese nombre.")
        n = {**(p or {"id": nuevo_id()}), "nombre": nombre, "cod": codigo, "clase": clase, "uni": unidad,
             "precio": precio, "min": minimo}
        if not p or costo != calcular(d).costo.get(i, 0):
            n.update(costo=costo, costoTs=ahora_ms())
        d.productos[n["id"]] = n
        if q and not p:
            _anotar(d, u, t="ajuste", p=n["id"], n=nombre, q=q, nota="Stock inicial")


def retirar_producto(alm, i):
    with alm.cambiar() as d:
        d.productos[i] = {**_producto(d, i), "baja": True}


def ajustar(alm, u, i, contado, motivo):
    q = leer_cantidad(contado)
    if not str(contado or "").strip() or not q >= 0:
        raise Aviso("Escribe la cantidad contada.")
    nota = _texto(motivo, "Escribe el motivo.")
    with alm.cambiar() as d:
        p = _producto(d, i)
        dif = r3(q - calcular(d).stock.get(i, 0))
        if not dif:
            raise Aviso("Es la misma cantidad: no hay nada que ajustar.")
        return _anotar(d, u, t="ajuste", p=i, n=p["nombre"], q=dif, nota=nota)


# ---------- clientes y proveedores ----------

def enlace_web(w):
    """Dirección completa si es una página común; si no, vacío."""
    w = str(w or "").strip()
    try:
        x = urlsplit(w if re.match(r"[a-z][a-z\d+.-]*://", w, re.I) else "https://" + w)
        bien = (x.scheme in ("http", "https") and not x.username and
                re.fullmatch(r"[^\s.<>\"']+(\.[^\s.<>\"']+)+", x.hostname or "") and not re.search(r"[\s<>\"']", w))
        return x.geturl() if bien else ""
    except ValueError:
        return ""


def guardar_contacto(alm, u, i, tipo, nombre, cuit="", tel="", dom="", email="", web="", iva=IVA[0], deuda=""):
    nombre, email, web = _texto(nombre, "Escribe el nombre.", 120), _texto(email, largo=120), _texto(web)
    m = leer_pesos(deuda)
    if not m >= 0:
        raise Aviso("Revisa la deuda.")
    if email and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise Aviso("Revisa el email. Tiene que ser como nombre@empresa.com.")
    if web and not enlace_web(web):
        raise Aviso("Revisa el website. Tiene que ser como www.empresa.com.")
    with alm.cambiar() as d:
        c = d.contactos.get(i)
        if not c and any(llano(x["nombre"]) == llano(nombre) for x in d.lista_contactos(tipo)):
            raise Aviso(f"Ya existe un {tipo} con ese nombre.")
        n = {**(c or {"id": nuevo_id(), "tipo": tipo}), "nombre": nombre, "cuit": _texto(cuit, largo=20),
             "tel": _texto(tel, largo=40), "dom": _texto(dom), "email": email, "web": web, "iva": iva}
        d.contactos[n["id"]] = n
        if m and not c:
            _anotar(d, u, t="inicial", c=n["id"], tot=m)


def saldar(alm, u, contacto, monto, cuenta):
    m = _monto(monto)
    with alm.cambiar() as d:
        cliente = d.contactos[contacto]["tipo"] == "cliente"
        return _anotar(d, u, t="cobro" if cliente else "pago", c=contacto, tot=m, medio=cuenta)


# ---------- caja ----------

def movimiento(alm, u, sentido, monto, cuenta, concepto):
    m, nota = _monto(monto), _texto(concepto, "Escribe el concepto.")
    with alm.cambiar() as d:
        return _anotar(d, u, t="mov", dir=sentido, cta=cuenta, tot=m, nota=nota)


def pasar(alm, u, monto, de, a, nota=""):
    m = _monto(monto)
    if de == a or not {de, a} <= set(CUENTAS):
        raise Aviso("Elige dos cuentas distintas.")
    with alm.cambiar() as d:
        return _anotar(d, u, t="transf", de=de, a=a, tot=m, nota=_texto(nota))


def cerrar_caja(alm, u, esperado, contado, nota=""):
    v, nota = leer_pesos(contado), _texto(nota)
    if not str(contado or "").strip() or not v >= 0:
        raise Aviso("Escribe cuánto contaste.")
    with alm.cambiar() as d:
        if calcular(d).caja["efectivo"] != esperado:
            raise Aviso("Entró otra operación mientras contabas. Cancela y vuelve a abrir el cierre.")
        if v != esperado and not nota:
            raise Aviso(f"Hay una diferencia de {pesos(v - esperado)}. Explícala para cerrar.")
        return _anotar(d, u, t="cierre", esperado=esperado, contado=v, nota=nota)


# ---------- producción ----------

def guardar_receta(alm, i, rinde, lineas, otros):
    """Materia prima por producto. lineas: [{"p": id, "q": texto}]"""
    rinde, otros = leer_cantidad(rinde), leer_pesos(otros)
    if not i:
        raise Aviso("Elige qué producto se fabrica.")
    if not rinde > 0:
        raise Aviso("Escribe cuánto sale de una tanda.")
    if not otros >= 0:
        raise Aviso("Revisa los otros gastos.")
    with alm.cambiar() as d:
        p, items = _producto(d, i), []
        for l in lineas:
            if not l["p"] and not str(l["q"] or "").strip():
                continue
            if not l["p"]:
                raise Aviso("Falta elegir una materia prima.")
            if l["p"] == i:
                raise Aviso("Un producto no puede ser materia prima de sí mismo.")
            q = leer_cantidad(l["q"])
            if not q > 0:
                raise Aviso(f"Revisa la cantidad de {d.nombre_producto(l['p'])}.")
            items.append({"p": l["p"], "q": q})
        if not items:
            raise Aviso("Agrega al menos una materia prima.")
        if len({x["p"] for x in items}) < len(items):
            raise Aviso("Hay una materia prima repetida.")
        d.productos[i] = {**p, "receta": {"rinde": rinde, "items": items, "otros": otros}}


def quitar_receta(alm, i):
    with alm.cambiar() as d:
        d.productos[i] = {k: v for k, v in _producto(d, i).items() if k != "receta"}


def crear_orden(alm, u, i, cantidad, para="", responsable="", nota=""):
    q = leer_cantidad(cantidad)
    if not q > 0:
        raise Aviso("Escribe cuánto quieres fabricar.")
    with alm.cambiar() as d:
        p = _producto(d, i)
        if not (r := p.get("receta")):
            raise Aviso("Ese producto ya no tiene materia prima cargada.")
        k = q / r["rinde"]
        return _anotar(d, u, t="orden", p=i, n=p["nombre"], q=q, para=para or "", resp=_texto(responsable, largo=80),
                       nota=_texto(nota), items=escalar(d, r["items"], k), otros=redondear((r.get("otros") or 0) * k))


def _orden_abierta(d, ref):
    x = calcular(d).ordenes.get(ref)
    if not x or x.fin:
        raise Aviso("Esta orden ya se cerró o se anuló.")
    return x


def iniciar_orden(alm, u, ref):
    with alm.cambiar() as d:
        if _orden_abierta(d, ref).ini:
            raise Aviso("Esta orden ya estaba en proceso.")
        return _anotar(d, u, t="opini", ref=ref)


def cerrar_orden(alm, u, ref, motivo):
    nota = _texto(motivo, "Escribe el motivo.")
    with alm.cambiar() as d:
        _orden_abierta(d, ref)
        return _anotar(d, u, t="opfin", ref=ref, nota=nota)


def producir(alm, u, producto, buenas, merma, usado, otros, nota="", ref="", hecho=None):
    """usado: [(id de materia prima, cantidad en texto)]. hecho: lo que mostraba la orden al abrir la ventana."""
    q, merma, otros = leer_cantidad(buenas), leer_cantidad(merma), leer_pesos(otros)
    if not q >= 0 or not merma >= 0 or not q + merma > 0:
        raise Aviso("Escribe cuántas unidades salieron.")
    if not otros >= 0:
        raise Aviso("Revisa los otros gastos.")
    with alm.cambiar() as d:
        nombre = d.nombre_producto(producto)
        if ref:
            x = _orden_abierta(d, ref)
            nombre = nombre or x.o.get("n", "")
            if x.hecho != hecho:
                raise Aviso("Otra persona registró producción en esta orden. Cancela y vuelve a abrirla.")
        c, items = calcular(d), []
        for i, texto in usado:
            cantidad = leer_cantidad(texto)
            if not cantidad >= 0:
                raise Aviso(f"Revisa la cantidad de {d.nombre_producto(i)}.")
            if cantidad:
                items.append({"p": i, "n": d.nombre_producto(i), "q": cantidad, "co": c.costo.get(i, 0)})
        return _anotar(d, u, t="produccion", ref=ref, p=producto, n=nombre, q=q, merma=merma, items=items, otros=otros,
                       nota=_texto(nota))


# ---------- anular ----------

def anular(alm, u, ref, motivo):
    nota = _texto(motivo, "Escribe el motivo.")
    with alm.cambiar() as d:
        c = calcular(d)
        o = c.ops.get(ref)
        if not o or o["t"] == "anula":
            raise Aviso("Esa operación no se puede anular.")
        if ref in c.nula:
            raise Aviso("Otra persona ya la anuló.")
        if o["t"] == "orden" and c.ordenes[ref].n:
            raise Aviso("Esta orden ya tiene producción registrada. Anula primero esa producción o cierra la orden.")
        _anotar(d, u, t="anula", ref=ref, nota=nota)
        return nombre_op(o)
