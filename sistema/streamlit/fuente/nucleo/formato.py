"""Números, importes y fechas como se escriben en Argentina. Los importes se guardan en centavos."""
import math
import re
import unicodedata
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

ZONA = ZoneInfo("America/Argentina/Buenos_Aires")
DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre",
         "octubre", "noviembre", "diciembre"]


class Aviso(Exception):
    """Algo que la persona tiene que corregir. El texto se muestra tal cual."""


def redondear(x):
    return math.floor(x + 0.5)


def r3(x):
    return redondear(x * 1000) / 1000


def numero(x, decimales=2, minimo=0):
    entero, _, dec = f"{abs(x):,.{decimales}f}".partition(".")
    while len(dec) > minimo and dec.endswith("0"):
        dec = dec[:-1]
    texto = entero.replace(",", ".") + ("," + dec if dec else "")
    return ("-" if x < 0 and texto != "0" else "") + texto


def cant(x):
    return numero(x, 3)


def pesos(c):
    c = redondear(c)
    return ("-" if c < 0 else "") + "$ " + numero(abs(c) / 100, 2, 2 if c % 100 else 0)


def pesos_enteros(c):
    return pesos(redondear(c / 100) * 100).replace(" ", "\u00a0")


def corto(c):
    a = abs(c)
    if a >= 1e8:
        return numero(redondear(c / 1e7) / 10) + " M"
    if a >= 1e5:
        return numero(redondear(c / 1e5)) + " mil"
    return numero(redondear(c / 100))


def leer_numero(s):
    """"1.234,50", "1234,5" y "1234.5" valen; "1.500" es mil quinientos. Lo que no es número da nan."""
    s = re.sub(r"[\s$]", "", str(s or ""))
    if not s:
        return 0
    if "," in s:
        s = s.replace(".", "").replace(",", ".", 1)
    elif re.fullmatch(r"-?[0-9]{1,3}(\.[0-9]{3})+", s):
        s = s.replace(".", "")
    return float(s) if re.fullmatch(r"-?([0-9]+\.?[0-9]*|\.[0-9]+)", s) else math.nan


def leer_cantidad(s):
    x = leer_numero(s)
    return x if math.isnan(x) else r3(x)


def leer_pesos(s):
    x = leer_numero(s)
    return x if math.isnan(x) else redondear(x * 100)


def editable(x):
    """Número para poner dentro de un casillero."""
    return f"{x:.3f}".rstrip("0").rstrip(".").replace(".", ",") if x else ""


def editable_pesos(c):
    return editable(c / 100) if c else ""


def llano(s):
    s = unicodedata.normalize("NFD", str(s or "").lower())
    return "".join(c for c in s if not unicodedata.combining(c))


def unidades(n, uno, varios):
    return f"{cant(n)} {uno if n == 1 else varios}"


def ahora_ms():
    return int(datetime.now(ZONA).timestamp() * 1000)


def fecha(ts):
    return datetime.fromtimestamp(ts / 1000, ZONA)


def hoy():
    return datetime.now(ZONA).date()


def inicio(d: date):
    """Milisegundos del comienzo de ese día."""
    return int(datetime(d.year, d.month, d.day, tzinfo=ZONA).timestamp() * 1000)


def hace(n):
    return inicio(hoy() - timedelta(days=n))


def fecha_hora(ts):
    return fecha(ts).strftime("%d/%m %H:%M")


def dia_mes(iso):
    return "/".join(reversed(iso.split("-")[1:])) if iso else ""


def fecha_larga(d: date):
    return f"{DIAS[d.weekday()]}, {d.day} de {MESES[d.month - 1]}"
