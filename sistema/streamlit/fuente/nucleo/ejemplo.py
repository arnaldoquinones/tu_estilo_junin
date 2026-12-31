"""Un comercio textil inventado, con tres meses de movimientos. Las fechas se corren para que terminen hoy."""
import json
from datetime import date, timedelta
from pathlib import Path

from .almacen import de_json
from .formato import ahora_ms, fecha, hoy, inicio

ARCHIVO = Path(__file__).with_name("ejemplo.json")
NOMBRES = {"demo1": "Administración", "demo2": "Ventas", "demo3": "Taller"}


def cargar():
    x = json.loads(ARCHIVO.read_text("utf-8"))
    corre = (hoy() - date.fromisoformat(x["dia"])).days
    for o in x["operaciones"]:
        o["ts"] += corre * 86_400_000
        if o.get("para"):
            o["para"] = (date.fromisoformat(o["para"]) + timedelta(days=corre)).isoformat()
    for p in x["productos"]:
        p["costoTs"] += corre * 86_400_000
    # Lo de hoy se reparte antes de la hora actual, para que nada quede en el futuro
    hoy_ = [o for o in x["operaciones"] if fecha(o["ts"]).date() == hoy()]
    ahora = ahora_ms()
    desde = max(inicio(hoy()), min(inicio(hoy()) + 8 * 3_600_000, ahora - len(hoy_) * 60_000))
    paso = min(1_200_000, max(0, ahora - desde) / max(1, len(hoy_)))
    for n, o in enumerate(hoy_):
        o["ts"] = int(desde + n * paso)
    return de_json(json.dumps(x))
