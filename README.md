# Tu Estilo Junín

Sistema de gestión y web para compradores.

| Carpeta | Qué hay |
|---|---|
| `sistema/nube` | El sistema en línea, con usuarios y datos compartidos. Es el que se publica. |
| `sistema/index.html` | Las pantallas del sistema. |
| `sistema/independiente` | El programa para Windows, sin internet. También guarda la letra y el logo que usa el sistema en línea. |
| `sistema/streamlit` | La versión en Python. |
| `web/fuente` | La web para compradores. Todavía con productos y precios de ejemplo. |

## Cómo se publica

Cloudflare mira la rama `master`. Cada cambio que llega ahí se publica solo.

- **Sistema:** Worker `tuestilojunin-sistema`, configurado en `wrangler.jsonc`.
- **Web:** Worker `tuestilojunin-web`, configurado en `web/fuente/wrangler.jsonc` (Root directory: `web/fuente`).

Los nombres en Cloudflare tienen que ser exactamente esos.

## Qué no va acá

Contraseñas, claves y copias de los datos del negocio. Los datos viven en la base de Cloudflare y el código `CODIGO_INICIAL` se carga como secreto en su panel.

`sistema/index.html` y `sistema/independiente/fuente/web/index.html` son el mismo archivo: si cambia uno, se copia al otro.

## Pruebas del sistema

Con Chrome y Node instalados, desde `sistema/nube/fuente/pruebas`: `npm ci` la primera vez y después `npm test`. Tardan menos de un minuto y usan una base de prueba en la computadora: no tocan los datos reales.
