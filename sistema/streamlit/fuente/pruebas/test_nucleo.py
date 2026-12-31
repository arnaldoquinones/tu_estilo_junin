"""Se corren con: python -m pytest pruebas"""
import json
import sys
import threading
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from nucleo import ejemplo, operaciones as op  # noqa: E402
from nucleo.almacen import ArchivoJson, ErrorDatos, a_json, de_json  # noqa: E402
from nucleo.calculo import panel_produccion, panel_stock, reporte, resumen_hoy, ventas_csv  # noqa: E402
from nucleo.formato import Aviso, leer_numero, pesos  # noqa: E402


@pytest.fixture
def alm(tmp_path):
    a = ArchivoJson(tmp_path / "d.json")
    op.guardar_producto(a, "Ana", None, "Remera", "R1", "venta", "u", "1.500", "0", "2", "10")
    op.guardar_producto(a, "Ana", None, "Tela", "T1", "insumo", "m", "", "100", "5", "50")
    op.guardar_contacto(a, "Ana", None, "cliente", "Club", deuda="100")
    op.guardar_contacto(a, "Ana", None, "proveedor", "Telar")
    return a


def ids(a):
    d = a.leer()
    p = {x["nombre"]: x["id"] for x in d.productos.values()}
    c = {x["nombre"]: x["id"] for x in d.contactos.values()}
    return p["Remera"], p["Tela"], c["Club"], c["Telar"]


def test_numeros():
    assert [leer_numero(x) for x in ("1.500", "1.234,50", "1234.5", "$ 20", "")] == [1500, 1234.5, 1234.5, 20, 0]
    assert all(leer_numero(x) != leer_numero(x) for x in ("abc", "1,2,3", "--1", "²"))
    assert (pesos(123456), pesos(-100000)) == ("$ 1.234,56", "-$ 1.000")


def test_venta_y_anulacion(alm):
    r, _, club, _ = ids(alm)
    o, neg = op.vender(alm, "Ana", [{"p": r, "q": "2", "x": "1500"}], "cc", club, "500")
    c = alm.leer().calculo
    assert (o["tot"], neg, c.stock[r], c.deuda[club]) == (250000, None, 8, 260000)
    op.anular(alm, "Ana", o["id"], "error")
    c = alm.leer().calculo
    assert (c.stock[r], c.deuda[club]) == (10, 10000)
    with pytest.raises(Aviso, match="ya la anuló"):
        op.anular(alm, "Ana", o["id"], "otra vez")
    assert op.vender(alm, "", [{"p": r, "q": "11", "x": "1"}], "efectivo")[1] == "Remera"


def test_lo_invalido_no_se_guarda(alm):
    r, t, club, _ = ids(alm)
    antes = alm.ruta.read_bytes()
    malas = [lambda: op.vender(alm, "", [], "efectivo"), lambda: op.vender(alm, "", [{"p": r, "q": "0", "x": "1"}], "efectivo"),
             lambda: op.vender(alm, "", [{"p": r, "q": "1", "x": "1"}], "cc"), lambda: op.vender(alm, "", [{"p": r, "q": "1", "x": "1"}], "banco", "", "2"),
             lambda: op.comprar(alm, "", [{"p": t, "q": "1", "x": "0"}], "banco"), lambda: op.movimiento(alm, "", 1, "x", "banco", "a"),
             lambda: op.pasar(alm, "", "1", "banco", "banco"), lambda: op.cerrar_caja(alm, "", 0, "5"), lambda: op.ajustar(alm, "", r, "10", "conteo"),
             lambda: op.guardar_producto(alm, "", None, "REMERA", "", "venta", "u", "1", "1", ""),
             lambda: op.guardar_producto(alm, "", None, "Otra", "R1", "venta", "u", "1", "1", ""),
             lambda: op.guardar_contacto(alm, "", None, "cliente", "X", email="sin arroba"), lambda: op.guardar_contacto(alm, "", None, "cliente", "X", web="javascript:alert(1)"),
             lambda: op.guardar_receta(alm, r, "10", [{"p": r, "q": "1"}], "")]
    for f in malas:
        with pytest.raises(Aviso):
            f()
    assert alm.ruta.read_bytes() == antes


def test_compra_caja_y_cuentas(alm):
    r, t, club, telar = ids(alm)
    op.movimiento(alm, "", 1, "10.000", "efectivo", "inicial")
    op.comprar(alm, "", [{"p": t, "q": "10", "x": "120"}], "cc", telar)
    op.saldar(alm, "", telar, "200", "efectivo")
    op.saldar(alm, "", club, "100", "banco")
    op.pasar(alm, "", "1000", "efectivo", "banco")
    op.cerrar_caja(alm, "", 880000, "8790", "vuelto")
    c = alm.leer().calculo
    assert (c.stock[t], c.costo[t], c.deuda[telar], c.deuda[club]) == (60, 12000, 100000, 0)
    assert (c.caja["efectivo"], c.caja["banco"]) == (879000, 110000)
    with pytest.raises(Aviso, match="mientras contabas"):
        op.cerrar_caja(alm, "", 880000, "8800")


def test_produccion(alm):
    r, t, *_ = ids(alm)
    op.guardar_receta(alm, r, "10", [{"p": t, "q": "20"}, {"p": None, "q": ""}], "1000")
    o = op.crear_orden(alm, "", r, "30", "2030-01-05", "Taller")
    c = alm.leer().calculo
    assert (c.necesita[t], c.abiertas[0].falta[0]["q"]) == (60, 10)
    op.iniciar_orden(alm, "", o["id"])
    op.producir(alm, "", r, "10", "1", [(t, "22")], "1100", ref=o["id"], hecho=0)
    c = alm.leer().calculo
    assert (c.stock[r], c.stock[t], c.costo[r], c.ordenes[o["id"]].hecho) == (20, 28, 33000, 10)
    with pytest.raises(Aviso, match="Otra persona"):
        op.producir(alm, "", r, "5", "", [(t, "10")], "", ref=o["id"], hecho=0)
    with pytest.raises(Aviso, match="Anula primero"):
        op.anular(alm, "", o["id"], "x")
    op.cerrar_orden(alm, "", o["id"], "no hace falta")
    assert not alm.leer().calculo.abiertas


def test_cargas_a_la_vez_no_se_pisan(alm):
    r = ids(alm)[0]
    hilos = [threading.Thread(target=op.vender, args=(alm, "", [{"p": r, "q": "1", "x": "1"}], "efectivo")) for _ in range(20)]
    [h.start() for h in hilos]
    [h.join() for h in hilos]
    assert ArchivoJson(alm.ruta).leer().calculo.stock[r] == -10


def test_archivo(alm):
    otro = ArchivoJson(alm.ruta)
    r = ids(alm)[0]
    otro.leer()
    op.vender(alm, "", [{"p": r, "q": "1", "x": "1"}], "efectivo")
    assert otro.leer().calculo.stock[r] == 9  # se entera de lo que cambió afuera
    assert len(list((alm.ruta.parent / "copias").iterdir())) == 1
    alm.reemplazar(ejemplo.cargar())
    assert list((alm.ruta.parent / "copias").glob("antes-de-traer-*.json"))
    bien = alm.ruta.read_bytes()
    alm.ruta.write_bytes(bien[:500])
    for a in (otro, ArchivoJson(alm.ruta)):
        with pytest.raises(ErrorDatos):
            op.vender(a, "", [{"p": r, "q": "1", "x": "1"}], "efectivo")
    assert alm.ruta.read_bytes() == bien[:500]
    alm.ruta.unlink()
    with pytest.raises(ErrorDatos, match="No se encuentra"):
        alm.leer()


def test_ejemplo_y_formato_del_html():
    d = ejemplo.cargar()
    assert [json.loads(a_json(d))[k] for k in ("productos", "operaciones")] == [list(d.productos.values()), d.operaciones]
    assert de_json(b"\xef\xbb\xbf" + a_json(d)).calculo.caja == d.calculo.caja
    s, p, h, r = panel_stock(d), panel_produccion(d), resumen_hoy(d), reporte(d, "todo")
    assert s.serie[-1][1] == pytest.approx(s.total)
    assert h.efectivo[-1] == d.calculo.caja["efectivo"] and p.terminado > 0
    assert r.total == sum(o["tot"] for o in r.ventas) and len(ventas_csv(d, "todo").splitlines()) > 100
    for malo in (b"{}", b"no", b'{"productos":[{"id":"a"}],"contactos":[],"operaciones":[]}', b'{"productos":[],"contactos":[],"operaciones":[{"id":"a","t":"venta","ts":1}]}'):
        with pytest.raises(ErrorDatos):
            de_json(malo)
