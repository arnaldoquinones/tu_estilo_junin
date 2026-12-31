"""Junta dist/ en un solo HTML que se abre con doble clic. Uso: npm run build && python3 un-archivo.py DESTINO.html"""
import base64, json, re, sys
from pathlib import Path
D = Path(__file__).parent / 'dist'
MIME = {'.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'}
uri = lambda r: f"data:{MIME[Path(r).suffix]};base64,{base64.b64encode((D / r).read_bytes()).decode()}"
h = (D / 'index.html').read_text()
h = re.sub(r'<link rel="preload"[^>]*>', '', h)
h = re.sub(r'(?<=["(])(?:fotos|letra)/[\w-]+\.(?:webp|woff2)|(?<=")(?:logo\.webp|icono\.svg)', lambda m: uri(m[0]), h)
fotos = {f'fotos/{p.name}': uri(f'fotos/{p.name}') for p in sorted((D / 'fotos').glob('*.webp')) if not p.name.startswith('hero')}
h = h.replace('<script type="application/json" id="datos">', '<script>window.FOTOS=' + json.dumps(fotos) + '</script><script type="application/json" id="datos">', 1)
assert 'window.FOTOS=' in h
Path(sys.argv[1]).write_text(h)
