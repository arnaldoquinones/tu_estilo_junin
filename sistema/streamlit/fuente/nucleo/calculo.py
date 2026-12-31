"""Stock, caja, deudas, costos y producción, calculados a partir de las operaciones.

Las operaciones no se modifican: una equivocación se corrige con otra operación que la anula.
Este módulo no sabe nada de Streamlit ni de dónde se guardan los datos.
"""
import math
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta
from functools import cached_property
from types import SimpleNamespace

from .formato import (cant, dia_mes, fecha, fecha_hora, hace, hoy, inicio, llano, pesos, r3, redondear)

CUENTAS = {"efectivo": "Efectivo", "banco": "Banco", "billetera": "Billetera virtual",
           "tarjeta": "Tarjeta por acreditar"}
MEDIOS = {**CUENTAS, "cc": "Cuenta corriente"}
TIPOS = {"venta": "Venta", "compra": "Compra", "cobro": "Cobro a cliente", "pago": "Pago a proveedor",
         "mov": "Movimiento", "transf": "Entre cuentas", "cierre": "Cierre de caja",
         "ajuste": "Ajuste de stock", "inicial": "Deuda anterior", "orden": "Orden de producción",
         "opini": "Inicio de orden", "opfin": "Cierre de orden", "produccion": "Producción", "anula": "Anulación"}
IVA = ["Consumidor final", "Responsable inscripto", "Monotributista", "Exento", "No alcanzado"]
UNIDADES = {"u": "Unidades", "kg": "Kilos", "m": "Metros", "l": "Litros"}
SIEMPRE = math.inf


@dataclass
class Datos:
    productos: dict = field(default_factory=dict)
    contactos: dict = field(default_factory=dict)
    operaciones: list = field(default_factory=list)

    def copia(self):
        return Datos(dict(self.productos), dict(self.contactos), list(self.operaciones))

    @cached_property
    def calculo(self):
        """Para leer en las pantallas. Dentro de un cambio se usa calcular(datos), que no queda guardado."""
        return calcular(self)

    def lista_productos(self):
        return sorted((p for p in self.productos.values() if not p.get("baja")), key=lambda p: llano(p["nombre"]))

    def lista_contactos(self, tipo):
        return sorted((c for c in self.contactos.values() if c["tipo"] == tipo and not c.get("baja")),
                      key=lambda c: llano(c["nombre"]))

    def nombre_producto(self, i, otro=""):
        return self.productos.get(i, {}).get("nombre") or otro

    def nombre_contacto(self, i):
        return self.contactos.get(i, {}).get("nombre", "")

    def unidad(self, i):
        return self.productos.get(i, {}).get("uni", "")


def gasto(o):
    """Costo de una tanda: materia prima usada más mano de obra y otros gastos."""
    return sum(i["q"] * (i.get("co") or 0) for i in o["items"]) + (o.get("otros") or 0)


def costo_unidad(o):
    return redondear(gasto(o) / o["q"]) if o["q"] > 0 else 0


def escalar(datos, items, k):
    return [{"p": i["p"], "n": datos.nombre_producto(i["p"], i.get("n", "")), "q": r3(i["q"] * k)} for i in items]


def calcular(d: Datos):
    ops = {o["id"]: o for o in d.operaciones}
    lista = sorted(ops.values(), key=lambda o: (o["ts"], o["id"]))
    nula = {o["ref"]: o for o in lista if o["t"] == "anula"}
    st, deuda = defaultdict(float), defaultdict(int)
    caja = dict.fromkeys(CUENTAS, 0)
    costo = {p["id"]: (p.get("costo") or 0, p.get("costoTs") or 0) for p in d.productos.values()}
    flujo, mov_deuda, ordenes = [], [], {}

    def stock(p, q):
        st[p] = r3(st[p] + q)

    def plata(o, cuenta, m):
        if cuenta in caja:
            caja[cuenta] += m
            flujo.append((o, cuenta, m))

    def debe(o, m):
        deuda[o["c"]] += m
        mov_deuda.append((o["ts"], o["c"], m))

    def costear(p, c, ts):
        if c and (p not in costo or ts > costo[p][1]):
            costo[p] = (c, ts)

    for o in lista:
        if o["id"] in nula:
            continue
        t, tot, medio = o["t"], o.get("tot", 0), o.get("medio")
        if t == "venta":
            for i in o["items"]:
                stock(i["p"], -i["q"])
            debe(o, tot) if medio == "cc" else plata(o, medio, tot)
        elif t == "compra":
            for i in o["items"]:
                stock(i["p"], i["q"])
                costear(i["p"], i.get("co"), o["ts"])
            debe(o, tot) if medio == "cc" else plata(o, medio, -tot)
        elif t == "cobro":
            debe(o, -tot)
            plata(o, medio, tot)
        elif t == "pago":
            debe(o, -tot)
            plata(o, medio, -tot)
        elif t == "mov":
            plata(o, o["cta"], o["dir"] * tot)
        elif t == "transf":
            plata(o, o["de"], -tot)
            plata(o, o["a"], tot)
        elif t == "cierre":
            if o["contado"] != o["esperado"]:
                plata(o, "efectivo", o["contado"] - o["esperado"])
        elif t == "orden":
            ordenes[o["id"]] = SimpleNamespace(o=o, hecho=0, merma=0, ini=0, fin=0, n=0, falta=[])
        elif t in ("opini", "opfin"):
            if x := ordenes.get(o["ref"]):
                setattr(x, "ini" if t == "opini" else "fin", o["ts"])
        elif t == "produccion":
            for i in o["items"]:
                stock(i["p"], -i["q"])
            stock(o["p"], o["q"])
            costear(o["p"], costo_unidad(o), o["ts"])
            if x := ordenes.get(o.get("ref")):
                x.hecho, x.merma, x.n = r3(x.hecho + o["q"]), r3(x.merma + (o.get("merma") or 0)), x.n + 1
                x.ini = x.ini or o["ts"]
        elif t == "ajuste":
            stock(o["p"], o["q"])
        elif t == "inicial":
            debe(o, tot)

    # La materia prima se reparte entre las órdenes abiertas, primero las de fecha más próxima
    abiertas = sorted((x for x in ordenes.values() if not x.fin and x.hecho < x.o["q"]),
                      key=lambda x: (x.o.get("para") or "9", x.o["ts"]))
    queda, necesita = dict(st), {}
    for x in abiertas:
        for i in escalar(d, x.o["items"], (x.o["q"] - x.hecho) / x.o["q"]):
            necesita[i["p"]] = r3(necesita.get(i["p"], 0) + i["q"])
            h = max(0, queda.get(i["p"], 0))
            if h < i["q"]:
                x.falta.append({**i, "q": r3(i["q"] - h)})
            queda[i["p"]] = h - i["q"]

    return SimpleNamespace(ops=ops, lista=lista, nula=nula, stock=dict(st), caja=caja, deuda=dict(deuda),
                           costo={p: c for p, (c, _) in costo.items()}, flujo=flujo, mov_deuda=mov_deuda,
                           ordenes=ordenes, abiertas=abiertas, necesita=necesita,
                           validas=[o for o in lista if o["id"] not in nula])


# ---------- textos de una operación ----------

def nombre_op(o):
    if o["t"] == "mov":
        return "Ingreso" if o["dir"] > 0 else "Gasto"
    return TIPOS.get(o["t"], "Operación")


def monto_op(o):
    if o["t"] == "produccion":
        return gasto(o)
    return o["tot"] if o.get("tot") is not None else o.get("contado")


def detalle(d, o):
    c, t, nota = d.calculo, o["t"], o.get("nota") or ""
    con_nota = " · " + nota if nota else ""
    if t == "orden":
        return (f"{cant(o['q'])} × {d.nombre_producto(o['p'], o.get('n'))}"
                + (" para el " + dia_mes(o["para"]) if o.get("para") else "")
                + (" · " + o["resp"] if o.get("resp") else "") + con_nota)
    if t == "produccion":
        return (f"{cant(o['q'])} × {d.nombre_producto(o['p'], o.get('n'))}"
                + (" · Merma " + cant(o["merma"]) if o.get("merma") else "") + con_nota)
    if t in ("opini", "opfin"):
        x = c.ops.get(o["ref"])
        return (detalle(d, x) if x else "") + con_nota
    if o.get("items"):
        return (", ".join(f"{cant(i['q'])} × {i['n']}" for i in o["items"])
                + (" · " + d.nombre_contacto(o["c"]) if o.get("c") else ""))
    if t in ("cobro", "pago", "inicial"):
        return d.nombre_contacto(o["c"])
    if t == "transf":
        return f"{CUENTAS[o['de']]} a {CUENTAS[o['a']]}{con_nota}"
    if t == "cierre":
        dif = o["contado"] - o["esperado"]
        return "Diferencia " + pesos(dif) + con_nota if dif else "Sin diferencia"
    if t == "ajuste":
        return f"{'+' if o['q'] > 0 else ''}{cant(o['q'])} {d.nombre_producto(o['p'], o.get('n'))}{con_nota}"
    if t == "anula":
        r = c.ops.get(o["ref"])
        return (f"{TIPOS[r['t']]} del {fecha_hora(r['ts'])}" if r else "") + con_nota
    return nota


# ---------- producción y stock ----------

def costo_estimado(d, p):
    """Costo de hacer una unidad con los costos de hoy."""
    r, c = p["receta"], d.calculo.costo
    return redondear((sum(i["q"] * c.get(i["p"], 0) for i in r["items"]) + (r.get("otros") or 0)) / r["rinde"])


def alcanza(d, p):
    r, st = p["receta"], d.calculo.stock
    return max(0, math.floor(min(st.get(i["p"], 0) / i["q"] for i in r["items"]) * r["rinde"] + 1e-6))


def para_reponer(d):
    st = d.calculo.stock
    return [p for p in d.lista_productos() if st.get(p["id"], 0) <= (p.get("min") or 0)]


def falta_comprar(d):
    """Materia prima que piden las órdenes abiertas, no alcanza y no se fabrica acá: [(producto, cantidad)]."""
    c, l = d.calculo, []
    for i, q in c.necesita.items():
        p, f = d.productos.get(i), r3(q - max(0, c.stock.get(i, 0)))
        if p and not p.get("receta") and f > 0:
            l.append((p, f))
    return l


def ritmo(d):
    """Cuánto salió de cada producto en los últimos 30 días."""
    c, desde = d.calculo, hace(29)
    mov, sale, visto = [], defaultdict(float), {}
    for o in c.validas:
        t = o["t"]
        l = {"venta": lambda: [(i["p"], -i["q"], True) for i in o["items"]],
             "compra": lambda: [(i["p"], i["q"], False) for i in o["items"]],
             "ajuste": lambda: [(o["p"], o["q"], False)],
             "produccion": lambda: [(i["p"], -i["q"], True) for i in o["items"]] + [(o["p"], o["q"], False)],
             }.get(t, list)()
        for p, q, salida in l:
            mov.append((o["ts"], p, q))
            visto.setdefault(p, o["ts"])
            if salida and o["ts"] >= desde:
                sale[p] -= q
    dias = min(30, (hoy() - fecha(mov[0][0]).date()).days + 1) if mov else 0
    pendiente = defaultdict(float)
    for x in c.abiertas:
        pendiente[x.o["p"]] += x.o["q"] - x.hecho
    quieto = [p for p in d.lista_productos()
              if c.stock.get(p["id"], 0) > 0 and not sale.get(p["id"]) and visto.get(p["id"], SIEMPRE) < desde]
    return SimpleNamespace(mov=mov, dias=dias, pendiente=pendiente, quieto=quieto,
                           por_dia=lambda p: sale.get(p, 0) / (dias or 1))


def panel_stock(d):
    c, r, ps = d.calculo, ritmo(d), d.lista_productos()
    hay = lambda p: max(0, c.stock.get(p["id"], 0))
    valor = lambda p: hay(p) * c.costo.get(p["id"], 0)
    suma = lambda l: sum(map(valor, l))
    venta, reponer = [p for p in ps if p.get("clase") != "insumo"], para_reponer(d)
    # Valor de cada día: se parte de lo que hay hoy y se descuentan los movimientos posteriores, a costo actual
    st, k, serie = dict(c.stock), len(r.mov), []
    for i in range(30):
        fin = hace(i - 1) if i else SIEMPRE
        while k and r.mov[k - 1][0] >= fin:
            k -= 1
            _, p, q = r.mov[k]
            st[p] = st.get(p, 0) - q
        serie.insert(0, (hoy() - timedelta(days=i),
                         sum(max(0, r3(st.get(p["id"], 0))) * c.costo.get(p["id"], 0) for p in ps)))
    acaba = sorted(((p, c.stock.get(p["id"], 0) / r.por_dia(p["id"])) for p in ps if r.por_dia(p["id"]) > 0),
                   key=lambda x: x[1])[:6]
    return SimpleNamespace(
        total=suma(ps), para_vender=suma(venta), a_precio=sum(hay(p) * (p.get("precio") or 0) for p in venta),
        reponer=reponer, agotados=sum(c.stock.get(p["id"], 0) <= 0 for p in reponer), quieto=r.quieto,
        parado=suma(r.quieto), serie=serie, acaba=acaba, dias=r.dias,
        mayores=sorted(((p, valor(p)) for p in ps if valor(p) > 0), key=lambda x: -x[1])[:6])


def panel_produccion(d):
    c, r, hoy_iso, d30, d60 = d.calculo, ritmo(d), hoy().isoformat(), hace(29), hace(59)
    pr = [o for o in c.validas if o["t"] == "produccion"]
    ult, ant = [o for o in pr if o["ts"] >= d30], [o for o in pr if d60 <= o["ts"] < d30]

    def terminado(l):  # sin contar los semielaborados
        return r3(sum(o["q"] for o in l if d.productos.get(o["p"], {}).get("clase") != "insumo"))

    def merma(l):
        m, q = sum(o.get("merma") or 0 for o in l), sum(o["q"] for o in l)
        return m / (q + m) * 100 if q + m else 0

    tarde = lambda x: bool(x.o.get("para")) and x.o["para"] < hoy_iso
    carga = {}
    for x in c.abiertas:
        y = carga.setdefault(x.o.get("resp") or "Sin asignar", SimpleNamespace(q=0, tarde=0))
        y.q, y.tarde = r3(y.q + x.o["q"] - x.hecho), y.tarde + tarde(x)
    por_dia = []
    for i in range(13, -1, -1):
        a, b = hace(i), hace(i - 1) if i else SIEMPRE
        por_dia.append((hoy() - timedelta(days=i), terminado([o for o in pr if a <= o["ts"] < b])))
    # Conviene fabricar: con lo que hay y lo que ya está en órdenes no se llega a 15 días, o se está en el mínimo
    conviene = []
    for p in d.lista_productos():
        if not p.get("receta"):
            continue
        h, s, rinde = c.stock.get(p["id"], 0) + r.pendiente.get(p["id"], 0), r.por_dia(p["id"]), p["receta"]["rinde"]
        q = r3(math.ceil((max(s * 30, (p.get("min") or 0) * 2) - h) / rinde - 1e-6) * rinde)
        dias = h / s if s else SIEMPRE
        if q > 0 and (dias < 15 or h <= (p.get("min") or 0)):
            conviene.append(SimpleNamespace(p=p, hay=h, dias=dias, q=q))
    antes, ahora, falta = terminado(ant), terminado(ult), falta_comprar(d)
    return SimpleNamespace(
        hay=bool(c.abiertas or pr or any(p.get("receta") for p in d.lista_productos())),
        terminado=ahora, variacion=redondear((ahora / antes - 1) * 100) if antes else None,
        abiertas=len(c.abiertas), atrasadas=sum(map(tarde, c.abiertas)), merma=merma(ult),
        merma_antes=merma(ant) if ant else None,
        perdido=sum(gasto(o) * o["merma"] / (o["q"] + o["merma"]) for o in ult if o.get("merma")),
        falta=falta, falta_plata=sum(f * c.costo.get(p["id"], 0) for p, f in falta), por_dia=por_dia,
        carga=sorted(carga.items(), key=lambda x: -x[1].q)[:6],
        conviene=sorted(conviene, key=lambda x: x.dias)[:5])


# ---------- Hoy ----------

def saldo_total(d, tipo):
    return sum(max(0, d.calculo.deuda.get(x["id"], 0)) for x in d.lista_contactos(tipo))


def resumen_hoy(d):
    c = d.calculo
    dias = [hoy() - timedelta(days=13 - i) for i in range(14)]
    desde = [inicio(x) for x in dias]
    hasta = desde[1:] + [SIEMPRE]
    ventas = [o for o in c.validas if o["t"] == "venta"]
    margen = lambda o: o["tot"] - sum(i["q"] * (i.get("co") or 0) for i in o["items"])
    por_dia = []
    for dia, a, b in zip(dias, desde, hasta):
        l = [o for o in ventas if a <= o["ts"] < b]
        por_dia.append((dia, sum(o["tot"] for o in l), sum(map(margen, l)), len(l)))

    def atras(total, movs):  # saldo al final de cada día: el de hoy menos lo que se movió después
        return [total - sum(m for ts, m in movs if ts >= f) for f in hasta]

    flujo = lambda *cu: [(o["ts"], m) for o, x, m in c.flujo if x in cu]
    clientes = {x["id"] for x in d.lista_contactos("cliente")}
    deben = saldo_total(d, "cliente")
    pago, top = defaultdict(int), defaultdict(float)
    for o in ventas:
        if o["ts"] < desde[0]:
            continue
        pago[o["medio"]] += o["tot"]
        sub = sum(i["q"] * i["pr"] for i in o["items"])
        for i in o["items"]:
            top[i["p"]] += i["q"] * i["pr"] * o["tot"] / sub if sub else 0
    return SimpleNamespace(
        por_dia=por_dia, deben=deben,
        efectivo=atras(c.caja["efectivo"], flujo("efectivo")),
        banco=atras(c.caja["banco"] + c.caja["billetera"], flujo("banco", "billetera")),
        deuda=atras(deben, [(ts, m) for ts, x, m in c.mov_deuda if x in clientes]),
        pagos=sorted(((m, x) for m, x in pago.items() if x > 0), key=lambda x: -x[1]),
        top=sorted(top.items(), key=lambda x: -x[1])[:5])


# ---------- Cuentas y reportes ----------

def cuenta(d, contacto):
    """Movimientos a cuenta corriente, del más viejo al más nuevo, con el saldo después de cada uno."""
    l, saldo = [], 0
    for o in d.calculo.validas:
        if o.get("c") == contacto and (o.get("medio") == "cc" or o["t"] in ("cobro", "pago", "inicial")):
            m = -o["tot"] if o["t"] in ("cobro", "pago") else o["tot"]
            saldo += m
            l.append((o, m, saldo))
    return l


PERIODOS = {"mes": "Este mes", "hoy": "Hoy", "7": "Últimos 7 días", "ant": "Mes pasado", "todo": "Todo"}


def rango(periodo):
    h = hoy()
    mes = date(h.year, h.month, 1)
    if periodo == "ant":
        return inicio((mes - timedelta(days=1)).replace(day=1)), inicio(mes)
    return {"hoy": hace(0), "7": hace(6), "todo": 0, "mes": inicio(mes)}[periodo], SIEMPRE


def reporte(d, periodo):
    a, b = rango(periodo)
    l = [o for o in d.calculo.validas if a <= o["ts"] < b]
    ventas = [o for o in l if o["t"] == "venta"]
    total = costo = 0
    pagos, prod, hecho = defaultdict(int), {}, {}
    for o in ventas:
        total += o["tot"]
        pagos[o["medio"]] += o["tot"]
        sub = sum(redondear(i["q"] * i["pr"]) for i in o["items"])
        k = o["tot"] / sub if sub else 0  # el descuento se reparte entre los productos
        for i in o["items"]:
            x = prod.setdefault(i["p"], SimpleNamespace(n=d.nombre_producto(i["p"], i["n"]), q=0, v=0, c=0,
                                                        sin_costo=False))
            co = i.get("co") or 0
            x.q, x.v, x.c = x.q + i["q"], x.v + i["q"] * i["pr"] * k, x.c + i["q"] * co
            costo += i["q"] * co
            x.sin_costo = x.sin_costo or not co
    otros = 0
    for o in l:
        if o["t"] == "produccion":
            x = hecho.setdefault(o["p"], SimpleNamespace(n=d.nombre_producto(o["p"], o.get("n")), q=0, m=0, c=0))
            x.q, x.m, x.c = x.q + o["q"], x.m + (o.get("merma") or 0), x.c + gasto(o)
            otros += o.get("otros") or 0
    gastos = sum(o["tot"] for o in l if o["t"] == "mov" and o["dir"] < 0)
    return SimpleNamespace(
        ventas=ventas, total=total, costo=costo, margen=total - costo, gastos=gastos, queda=total - costo - gastos,
        sin_costo=any(x.sin_costo for x in prod.values()), pagos=sorted(pagos.items(), key=lambda x: -x[1]),
        productos=sorted(prod.values(), key=lambda x: -x.v), hecho=list(hecho.values()), otros=otros)


def ventas_csv(d, periodo):
    def texto(s):
        s = str(s or "")
        if s[:1] in "=+-@\t" and s:  # que Excel no lo tome como fórmula
            s = "'" + s
        return '"' + s.replace('"', '""') + '"'

    num = lambda x: f"{x:.3f}".rstrip("0").rstrip(".").replace(".", ",")
    filas = ["Fecha;Cliente;Producto;Cantidad;Precio;Subtotal;Descuento de la venta;Pago"]
    for o in reporte(d, periodo).ventas:
        for k, i in enumerate(o["items"]):
            filas.append(";".join([
                texto(fecha(o["ts"]).strftime("%d/%m/%Y %H:%M")), texto(d.nombre_contacto(o.get("c"))), texto(i["n"]),
                num(i["q"]), num(i["pr"] / 100), num(redondear(i["q"] * i["pr"]) / 100),
                "0" if k else num((o.get("desc") or 0) / 100), texto(MEDIOS.get(o["medio"], ""))]))
    return ("\ufeff" + "\r\n".join(filas)).encode()
