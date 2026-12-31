"""Dónde se guardan los datos. Para usar otro lugar (por ejemplo una base en línea) alcanza con otra clase
que herede de Almacen y defina _traer y _escribir: las pantallas y las operaciones no cambian."""
import json
import math
import os
import secrets
import threading
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

from .calculo import Datos
from .formato import Aviso, hoy

COPIAS = 60


class ErrorDatos(Exception):
    """Los datos no se pueden leer. No se escribe nada hasta resolverlo."""


def a_json(d: Datos):
    """El mismo formato del archivo que usa la versión en HTML: se puede llevar y traer."""
    return json.dumps({"marca": secrets.token_hex(8), "fecha": datetime.now(timezone.utc).isoformat(),
                       "productos": list(d.productos.values()), "contactos": list(d.contactos.values()),
                       "operaciones": d.operaciones}, ensure_ascii=False, separators=(",", ":")).encode()


def de_json(b):
    try:
        x = json.loads(b.decode("utf-8-sig") if isinstance(b, bytes) else b)
        for k in ("productos", "contactos", "operaciones"):
            if not all(isinstance(o["id"], str) and o["id"] for o in x[k]):
                raise ValueError
        if not all(isinstance(o["t"], str) and math.isfinite(o["ts"]) for o in x["operaciones"]):
            raise ValueError
        d = Datos({p["id"]: p for p in x["productos"]}, {c["id"]: c for c in x["contactos"]}, x["operaciones"])
        d.lista_productos(), d.lista_contactos("cliente"), d.calculo  # si algo no cierra, falla acá y no después
        return d
    except (ValueError, KeyError, TypeError, AttributeError, ZeroDivisionError):
        raise ErrorDatos("El archivo no tiene datos de este sistema o está dañado.") from None


class Almacen:
    def __init__(self):
        self._traba = threading.RLock()

    def _traer(self) -> Datos:
        raise NotImplementedError

    def _escribir(self, d: Datos):
        raise NotImplementedError

    def leer(self) -> Datos:
        with self._traba:
            return self._traer()

    @contextmanager
    def cambiar(self):
        """Entrega una copia de lo último guardado; se guarda solo si todo salió bien. Un cambio por vez."""
        with self._traba:
            d = self._traer().copia()
            yield d
            self._escribir(d)


class Memoria(Almacen):
    """Datos que viven mientras la página está abierta. Se usa para el ejemplo."""

    def __init__(self, d=None):
        super().__init__()
        self._d = d or Datos()

    def _traer(self):
        return self._d

    def _escribir(self, d):
        self._d = d


class ArchivoJson(Almacen):
    """Un solo archivo .json en la computadora, con una copia por día en la carpeta "copias"."""

    def __init__(self, ruta):
        super().__init__()
        self.ruta, self._d, self._sello = Path(ruta), None, None

    def _mirar(self):
        try:
            s = self.ruta.stat()
            return s.st_mtime_ns, s.st_size
        except FileNotFoundError:
            return None

    def _traer(self):
        try:
            sello = self._mirar()
            if sello is None:
                if self._sello:
                    raise ErrorDatos(f"No se encuentra {self.ruta}. Puede que lo hayan movido o borrado. "
                                     "Vuelve a ponerlo en su lugar; hay copias en la carpeta «copias».")
                self._d = self._d or Datos()
            elif self._d is None or sello != self._sello:
                self._d = de_json(self.ruta.read_bytes())
                self._sello = sello
        except OSError as e:
            raise ErrorDatos(f"No se pudo leer {self.ruta}: {e.strerror}.") from e
        return self._d

    def _escribir(self, d):
        nuevo = self.ruta.with_suffix(".nuevo")
        try:
            self.ruta.parent.mkdir(parents=True, exist_ok=True)
            self.copiar(hoy().isoformat())
            with open(nuevo, "wb") as f:
                f.write(a_json(d))
                f.flush()
                os.fsync(f.fileno())
            for i in range(5):  # en Windows, un antivirus puede tener el archivo tomado un instante
                try:
                    os.replace(nuevo, self.ruta)
                    break
                except PermissionError:
                    if i == 4:
                        raise
                    time.sleep(0.2)
        except OSError as e:
            raise Aviso("No se guardó. Revisa que haya espacio y que otro programa no tenga abierto "
                        f"{self.ruta.name}.") from e
        self._d, self._sello = d, self._mirar()

    def copiar(self, nombre):
        """Guarda cómo está el archivo ahora, salvo que ya exista una copia con ese nombre."""
        destino = self.ruta.parent / "copias" / f"{nombre}.json"
        if not self.ruta.exists() or destino.exists():
            return
        destino.parent.mkdir(exist_ok=True)
        parcial = destino.with_suffix(".parcial")
        parcial.write_bytes(self.ruta.read_bytes())
        os.replace(parcial, destino)
        for vieja in sorted(destino.parent.glob("????-??-??.json"))[:-COPIAS]:
            vieja.unlink()

    def reemplazar(self, d):
        """Cambia todos los datos por otros. Lo que había queda antes en la carpeta "copias"."""
        with self._traba:
            self._traer()
            try:
                self.copiar(datetime.now().strftime("antes-de-traer-%Y%m%d-%H%M%S"))
            except OSError as e:
                raise Aviso("No se pudo hacer la copia previa, así que no se cambió nada.") from e
            self._escribir(d)
