"""Dibuja las prendas de ejemplo: relieve + luz de estudio. Uso: python3 prendas.py SALIDA [nombre]"""
import sys, os
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter as gf, distance_transform_edt as edt, zoom, map_coordinates
W, H = 1000, 1250
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)

def pts(cmds, n=24):
    out = []; p = None
    for c in cmds:
        k, a = c[0], np.array(c[1:], float).reshape(-1, 2)
        if k in 'ML': out.append(a[0])
        else:
            t = np.linspace(0, 1, n)[1:, None]
            if k == 'Q': q = (1-t)**2*p + 2*t*(1-t)*a[0] + t*t*a[1]
            else: q = (1-t)**3*p + 3*t*(1-t)**2*a[0] + 3*t*t*(1-t)*a[1] + t**3*a[2]
            out.extend(q)
        p = a[-1]
    return np.array(out)
def mir(P): Q = P.copy(); Q[:, 0] = 1000-Q[:, 0]; return Q
def sym(cmds):  # mitad izquierda, de arriba al centro hasta abajo al centro
    P = pts(cmds); return np.vstack([P, mir(P)[::-1]])
def mask(P):
    im = Image.new('L', (W*3, H*3)); ImageDraw.Draw(im).polygon([tuple(x*3) for x in P], fill=255)
    return np.asarray(im.resize((W, H), Image.BOX), np.float32)/255
def stroke(P, w, dash=None):
    im = Image.new('L', (W*3, H*3)); d = ImageDraw.Draw(im)
    if dash:
        seg = np.hypot(*np.diff(P, axis=0).T); s = np.r_[0, np.cumsum(seg)]
        u = np.arange(0, s[-1], 1.0); q = np.c_[np.interp(u, s, P[:, 0]), np.interp(u, s, P[:, 1])]
        for i in range(0, len(q), sum(dash)):
            g = q[i:i+dash[0]]
            if len(g) > 1: d.line([tuple(x*3) for x in g], fill=255, width=int(w*3))
    else: d.line([tuple(x*3) for x in P], fill=255, width=int(w*3), joint='curve')
    return np.asarray(im.resize((W, H), Image.BOX), np.float32)/255
def noise(seed, s, sy=None):
    r = np.random.default_rng(seed); sy = sy or s
    a = zoom(r.standard_normal((int(H/sy)+4, int(W/s)+4)), (sy, s), order=3)[:H, :W].astype(np.float32)
    return a/a.std()
def fold(h, P, w, amp):
    """pliegue suave que nace y muere a lo largo de la curva P"""
    x0, y0 = np.maximum(P.min(0)-w*4, 0).astype(int); x1, y1 = (P.max(0)+w*4).astype(int)
    X = XX[y0:y1, x0:x1]; Y = YY[y0:y1, x0:x1]
    if X.size == 0: return
    best = np.full(X.shape, 1e9, np.float32); tt = np.zeros_like(best); sg = np.zeros_like(best)
    n = len(P)-1
    for i in range(n):
        a, b = P[i], P[i+1]; v = b-a; L = v@v+1e-6
        t = np.clip(((X-a[0])*v[0]+(Y-a[1])*v[1])/L, 0, 1)
        dx = X-a[0]-t*v[0]; dy = Y-a[1]-t*v[1]; d = dx*dx+dy*dy; m = d < best
        best[m] = d[m]; tt[m] = (i+t[m])/n; sg[m] = np.sign(v[0]*dy-v[1]*dx)[m]
    d = np.sqrt(best); tap = np.clip(np.sin(np.pi*np.clip(tt, 0, 1)), 0, 1)**.8
    ww = w*np.where(sg > 0, 1.5, .75)            # un lado tendido, el otro con quiebre
    h[y0:y1, x0:x1] += amp*tap*np.exp(-(d/ww)**2)
def folds(h, seed, org, ang, spread, n, L, w, amp, bend=.25):
    r = np.random.default_rng(seed)
    for i in range(n):
        a = np.radians(ang+spread*(((i+.5)/n-.5)*2)+r.normal(0, 4)); l = L*r.uniform(.55, 1.1)
        p0 = np.array(org)+r.normal(0, 10, 2); d = np.array([np.cos(a), np.sin(a)]); q = np.array([-d[1], d[0]])
        P = pts([('M', *p0), ('Q', *(p0+d*l*.5+q*l*bend*r.uniform(-1, 1)), *(p0+d*l))], 14)
        fold(h, P, w*r.uniform(.7, 1.3), amp*r.uniform(.6, 1.2)*(1 if i % 3 else -.7))

LUZ = np.array([-.48, -.62, .62]); LUZ /= np.linalg.norm(LUZ)
class Prenda:
    def __init__(s): s.sh = np.zeros((H, W), np.float32); s.al = s.sh.copy(); s.sp = s.sh.copy(); s.tint = np.zeros((H, W, 4), np.float32)
    def capa(s, m, h, R=70, A=34, tex=None, dark=1., sheen=.10, sombra=.45, sd=9):
        """m máscara, h pliegues; R/A redondeo del borde"""
        d = edt(m > .5).astype(np.float32); u = np.clip(d/R, 0, 1)
        red = lambda q: np.sqrt(np.maximum(1-(1-np.clip(d/q, 0, 1))**2, 0))
        if R >= 34:      # el volumen grande va suavizado para que no marque aristas en las esquinas
            b = R*.36; hh = gf(.3*A*red(20), 1.6)+.85*A*gf(red(R)*m, b)/np.maximum(gf(m, b), .02)+gf(h, 2.6)*.85
        else: hh = gf(A*red(R), 1.6)+h
        gy, gx = np.gradient(hh); nz = 1/np.sqrt(gx*gx+gy*gy+1)
        dif = np.clip((-gx*LUZ[0]-gy*LUZ[1]+LUZ[2])*nz, 0, None)
        rel = np.clip(-gx*.75+gy*.25, 0, None)*nz*.12       # rebote desde la derecha
        ao = np.clip((gf(hh, 16)-hh)/16, 0, .5)
        sh = (.26+.98*dif+rel)*(1-ao*.85)*dark
        if tex is not None: sh = sh*(1+tex)
        hz = LUZ+np.array([0, 0, 1]); hz /= np.linalg.norm(hz)
        sp = sheen*np.clip((-gx*hz[0]-gy*hz[1]+hz[2])*nz, 0, 1)**14
        if sombra:
            c = np.roll(gf(m, sd), (int(sd*.9), int(sd*.6)), (0, 1))*(1-m)*sombra; s.sh *= 1-c
        s.sh = s.sh*(1-m)+sh*m; s.sp = s.sp*(1-m)+sp*m; s.tint *= (1-m)[..., None]; s.al = np.maximum(s.al, m)
    def surco(s, P, w=2, a=.3): s.sh *= 1-a*gf(stroke(P, w), .8)
    def costura(s, P, w=1.7, a=.28, dash=(7, 4), col=None):
        k = stroke(P, w, dash)
        s.sh *= 1-.22*gf(stroke(P, w+2.5), 1.5)
        if col is None: s.sh *= 1+a*k
        else: s.pinta(k, col)
    def pinta(s, m, col, sh=None):
        c = np.array(col, np.float32)/255
        s.tint[..., :3] = s.tint[..., :3]*(1-m[..., None])+c*m[..., None]; s.tint[..., 3] = np.maximum(s.tint[..., 3], m)
        if sh is not None: s.sh = s.sh*(1-m)+sh*m
    def escala(s, kx, ky):
        def f(a):
            im = Image.fromarray(a).resize((round(W*kx), round(H*ky)), Image.BICUBIC); o = Image.new('F', (W, H)); o.paste(im, ((W-im.width)//2, (H-im.height)//2)); return np.array(o)
        a = f(s.al).clip(0, 1); k = np.maximum(a, .02); s.sh, s.sp = [np.maximum(f(q*s.al)/k, 0) for q in (s.sh, s.sp)]; s.al = a
        s.tint = np.stack([f(s.tint[..., i]) for i in range(4)], -1).clip(0, 1); return s
    def color(s, rgb, fondo=True):
        c = (np.array(rgb, np.float32)/255)**2.2
        base = np.broadcast_to(c, (H, W, 3)).copy(); t = s.tint[..., 3:]
        base = base*(1-t)+(s.tint[..., :3]**2.2)*t
        o = base*s.sh[..., None]**1.35+s.sp[..., None]*(.35+c.mean())
        o = np.clip(o, 0, 1.6); o = np.where(o > .8, .8+.2*np.tanh((o-.8)/.2), o)**(1/2.2)
        if not fondo: return o, s.al
        r = np.clip(np.hypot((XX-470)/760, (YY-520)/900), 0, 1)[..., None]; r = r*r*(3-2*r)
        bg = np.array([150, 168, 236])/255.*(1-r)+np.array([34, 43, 104])/255.*r
        sm = np.roll(gf(s.al, 30), (34, 22), (0, 1))*.5+np.roll(gf(s.al, 7), (8, 5), (0, 1))*.3
        bg = bg*(1-np.clip(sm, 0, .75))[..., None]
        a = s.al[..., None]; return o*a+bg*(1-a), None

r0 = np.random.default_rng(1)
grano = gf(r0.standard_normal((H, W)).astype(np.float32), .7)
jersey = grano*.045+.018*np.sin(XX*1.9)
frisa = grano*.075+gf(r0.standard_normal((H, W)).astype(np.float32), 2)*.10
denim = grano*.10+.075*np.sin((XX+YY*1.6)*1.25)+noise(5, 3, 40)*.022
rib = lambda P=9, ax=XX: .13*np.sin(ax*2*np.pi/P)
base = lambda sd, a=5: noise(sd, 95, 130)*a+noise(sd+1, 40, 75)*a*.28

def cuello(g, y0, ya, xi, w=26, tex=None):
    """cinta de cuello redondo; y0 altura de los hombros, ya fondo del escote"""
    o = pts([('M', xi, y0), ('C', xi+18, ya, 1000-xi-18, ya, 1000-xi, y0)], 50)
    i = pts([('M', xi+w*.8, y0-7), ('C', xi+w+20, ya-w*1.35, 1000-xi-w-20, ya-w*1.35, 1000-xi-w*.8, y0-7)], 50)
    g.capa(mask(np.vstack([o, i[::-1]])), np.zeros((H, W), np.float32), 13, 7, tex, 1.02, .05, .5, 5)
    g.costura(o+[0, 5], a=.2)
def atras(g, y0, xi, yb, prof):
    P = np.vstack([pts([('M', xi, y0), ('Q', 500, yb, 1000-xi, y0)], 40), pts([('M', 1000-xi, y0), ('C', 980-xi, prof, xi+20, prof, xi, y0)], 40)])
    m = mask(P); g.capa(m, base(77, 2), 20, 5, jersey, .52, 0, 0)
    e = pts([('M', xi, y0+3), ('Q', 500, yb+4, 1000-xi, y0+3)], 40); t = pts([('M', xi+10, y0+24), ('Q', 500, yb+32, 990-xi, y0+24)], 40)
    g.capa(mask(np.vstack([e, t[::-1]])), np.zeros((H, W), np.float32), 12, 5, rib(), .74, 0, .3, 4)

def pliegues_torso(sd, L=1.):
    h = base(sd, 7)
    for sgn, x, a in ((1, 318, 28), (-1, 682, 152)):
        folds(h, sd+3, (x, 470), a, 26, 6, 260*L, 15, 9)
        folds(h, sd+5, (x-18*sgn, 900), a-10*sgn, 30, 5, 210*L, 17, 7)
    folds(h, sd+8, (420, 700), 84, 16, 5, 330, 24, 6); folds(h, sd+9, (590, 690), 96, 16, 5, 330, 24, 6)
    return h

def torso(g, sd, y1=1075, tex=jersey, esc=350, xi=402, bajo=None, R=85, A=42, extra=None):
    C = pts([('M', xi, 212), ('C', xi+18, esc-8, 982-xi, esc-8, 1000-xi, 212)], 61)[:31][::-1]
    P = sym([*[('L', *c) for c in C], ('L', 288, 256), ('C', 318, 330, 326, 410, 306, 490),
             ('C', 312, 700, 306, 900, 300, y1-12), ('Q', 400, y1+12, 500, y1+12)])
    m = mask(P); h = pliegues_torso(sd)
    if extra is not None: h = h+extra
    g.capa(m, h, R, A, tex, sombra=.5); return m

def remera(redondo=True):
    g = Prenda(); atras(g, 212, 402, 236, 352)
    M = pts([('M', 296, 253), ('C', 225, 285, 178, 395, 128, 505), ('Q', 178, 560, 262, 576), ('Q', 292, 530, 316, 470), ('C', 330, 400, 316, 310, 296, 253)])
    for k, P in enumerate((M, mir(M))):
        h = base(11+k, 5); o, a = ((296, 480), 215) if k == 0 else ((704, 480), -35)
        folds(h, 13+k, o, a, 42, 6, 170, 13, 9)
        g.capa(mask(P), h, 60, 36, jersey)
        q = pts([('M', 137, 487), ('Q', 186, 541, 270, 557)], 30); g.costura(mir(q) if k else q); q = q+[-3, 5]; g.costura(mir(q) if k else q)
    torso(g, 21, esc=352); redondo and cuello(g, 212, 352, 402, 27, rib(8))
    for y in (1052, 1059): g.costura(pts([('M', 303, y-12), ('Q', 400, y+10, 500, y+10), ('Q', 600, y+10, 697, y-12)], 40))
    return g

MANGA = [('M', 300, 254), ('C', 222, 282, 196, 380, 178, 520), ('C', 158, 690, 140, 830, 132, 985), ('Q', 176, 1006, 226, 998), ('C', 246, 850, 292, 660, 318, 480), ('C', 330, 400, 318, 310, 300, 254)]
def manga(g, sd, tex, puno=True, R=52, A=38):
    P = pts(MANGA)
    for k in (0, 1):
        Q = mir(P) if k else P; h = base(sd+k, 6); f = lambda x: 1000-x if k else x; an = lambda a: 180-a if k else a
        folds(h, sd+2+k, (f(288), 490), an(205), 40, 5, 150, 13, 9)
        folds(h, sd+4+k, (f(245), 700), an(190), 48, 7, 120, 12, 11)      # codo
        for i in range(5): folds(h, sd+20+i+k*9, (f(232), 850+i*32), an(196), 8, 1, 105, 10, 9, .4)
        g.capa(mask(Q), h, R, A, tex)
        if puno:
            C = pts([('M', 136, 972), ('Q', 176, 992, 224, 984), ('L', 214, 1068), ('Q', 176, 1080, 140, 1066), ('L', 136, 972)])
            C = mir(C) if k else C; g.capa(mask(C), np.zeros((H, W), np.float32), 26, 17, rib(9), .97, .05, .5, 6)
def pretina(g, y=1040, al=74, tex=None):
    P = sym([('M', 500, y+12), ('Q', 390, y+12, 303, y-6), ('L', 314, y+al-10), ('Q', 400, y+al+6, 500, y+al+6)])
    g.capa(mask(P), np.zeros((H, W), np.float32), 30, 19, rib(10) if tex is None else tex, .97, .05, .55, 7)

def larga():
    g = Prenda(); atras(g, 212, 402, 236, 352); manga(g, 131, jersey, False)
    for k in (0, 1):
        for d in (0, -7):
            q = pts([('M', 135, 965+d), ('Q', 178, 986+d, 228, 978+d)], 30); g.costura(mir(q) if k else q)
    torso(g, 141, esc=352); cuello(g, 212, 352, 402, 27, rib(8))
    for y in (1052, 1059): g.costura(pts([('M', 303, y-12), ('Q', 400, y+10, 500, y+10), ('Q', 600, y+10, 697, y-12)], 40))
    return g
def buzo():
    g = Prenda(); atras(g, 212, 402, 236, 334); manga(g, 31, frisa); torso(g, 41, 1050, frisa, 336, R=95, A=52); pretina(g); cuello(g, 212, 336, 402, 36, rib(9))
    for s in (0, 1):
        q = pts([('M', 300, 256), ('C', 326, 330, 332, 410, 312, 488)], 30); g.costura((mir(q) if s else q)+[(-7, 7)[s] * -1, 0])
    v = pts([('M', 462, 338), ('L', 500, 392), ('L', 538, 338)]); g.costura(v)
    return g
def capucha():
    g = Prenda()
    E = sym([('M', 500, 92), ('C', 400, 92, 352, 160, 360, 262), ('Q', 380, 330, 500, 352)])
    h = base(61, 5); folds(h, 62, (420, 130), 70, 40, 5, 150, 16, 10); folds(h, 63, (580, 130), 110, 40, 5, 150, 16, 10)
    manga(g, 51, frisa); torso(g, 64, 1050, frisa, 300, R=95, A=52)
    g.capa(mask(E), h, 80, 56, frisa)
    I = sym([('M', 500, 138), ('C', 432, 138, 404, 190, 414, 262), ('C', 428, 310, 470, 350, 500, 372)])
    g.capa(mask(I), base(66, 5), 40, -22, frisa, .42, 0, 0)
    for k in (0, 1):   # solapas de la capucha cruzadas
        S = pts([('M', 378, 214), ('C', 340, 262, 338, 306, 372, 338), ('C', 420, 372, 474, 398, 522, 402), ('C', 500, 372, 440, 330, 418, 268), ('Q', 404, 216, 408, 186), ('L', 378, 214)])
        hh = base(67+k, 4); folds(hh, 69+k, (360, 300) if not k else (640, 300), 40 if not k else 140, 20, 4, 130, 13, 9)
        g.capa(mask(mir(S) if k else S), hh, 34, 26, frisa, sombra=.6)
        q = pts([('M', 416, 200), ('C', 412, 290, 470, 350, 516, 388)], 40)-[11, -3]; g.costura(mir(q) if k else q)
    B = sym([('M', 500, 770), ('L', 392, 770), ('C', 380, 850, 352, 900, 340, 930), ('L', 340, 1036), ('Q', 420, 1052, 500, 1052)])
    hb = base(71, 5); folds(hb, 72, (400, 1020), -40, 40, 4, 150, 16, 7); g.capa(mask(B), hb, 26, 13, frisa, sombra=.55, sd=7)
    for k in (0, 1):
        q = pts([('M', 402, 780), ('C', 390, 856, 362, 906, 350, 936)], 30); g.costura(mir(q) if k else q); g.costura((mir(q) if k else q)+[(6, -6)[k], 0])
    g.costura(pts([('M', 400, 779), ('L', 600, 779)])); pretina(g)
    for k in (0, 1):
        c = pts([('M', 452, 352), ('C', 446, 430, 462, 500, 450, 590 if k else 566)], 40); c = mir(c) if k else c
        g.capa(mask(np.vstack([c-[4.5, 0], (c+[4.5, 0])[::-1]])), 1.2*np.sin(YY*.9+XX*.5), 5, 5, None, 1.12, .1, .7, 4)
        e = c[-1]; g.pinta(mask(np.array([e+[-5, -3], e+[5, -3], e+[5, 22], e+[-5, 22]])), (190, 194, 202), 1.0+.4*np.sin((XX-e[0])*.45+1.2))
    return g
def campera():
    g = Prenda(); lin = np.arange(330, 1100, 92)
    nylon = grano*.03
    def acolch(cur, amp=30):
        z = (YY+cur); f = np.full((H, W), 1e9, np.float32)
        for y in lin-200: f = np.minimum(f, np.abs(z-y-0))
        for y in lin: f = np.minimum(f, np.abs(z-y))
        p = np.sqrt(np.clip(f/46, 0, 1)*(2-np.clip(f/46, 0, 1)))*amp
        fr = noise(88, 13, 60)*2.1*np.exp(-(f/17)**2)+noise(89, 24, 46)*1.4      # fruncido junto a cada costura
        return gf(p+fr, 1.5), f
    N = pts([('M', 386, 250), ('C', 380, 200, 392, 160, 410, 138), ('Q', 500, 160, 590, 138), ('C', 608, 160, 620, 200, 614, 250), ('Q', 500, 300, 386, 250)])
    g.capa(mask(N), base(80, 2), 30, 14, nylon, .5, .0, 0)
    P = pts(MANGA)
    for k in (0, 1):
        c = (XX-230)*.30 if not k else (770-XX)*.30; ha, f = acolch(c+0, 27); Q = mir(P) if k else P
        g.capa(mask(Q), ha+base(81+k, 3), 58, 44, nylon, sheen=.22)
        g.sh *= 1-.35*np.exp(-(f/2.2)**2)*mask(Q)
        C = pts([('M', 138, 975), ('Q', 176, 992, 222, 986), ('L', 216, 1034), ('Q', 176, 1044, 142, 1030), ('L', 138, 975)])
        g.capa(mask(mir(C) if k else C), np.zeros((H, W), np.float32), 20, 14, rib(8), .8, .05, .5, 6)
    B = sym([('M', 500, 262), ('Q', 440, 262, 392, 222), ('L', 288, 256), ('C', 318, 330, 326, 410, 304, 490), ('C', 308, 700, 304, 900, 300, 1050), ('Q', 400, 1076, 500, 1076)])
    ha, f = acolch(-((XX-500)/200)**2*9+9, 34); m = mask(B)
    zip_ = np.exp(-((XX-500)/13)**2)
    g.capa(m, (ha+base(84, 5))*(1-zip_), 90, 50, nylon, sheen=.24)
    g.sh *= 1-.38*np.exp(-(f/2.2)**2)*m*(1-zip_)
    pretina(g, 1048, 44, nylon)
    for k in (0, 1):   # cuello alto
        S = pts([('M', 392, 232), ('C', 384, 190, 394, 158, 412, 134), ('C', 430, 170, 470, 196, 498, 204), ('L', 498, 300), ('Q', 430, 286, 392, 232)])
        hh = base(85+k, 3); fold(hh, pts([('M', 385, 190), ('Q', 440, 240, 510, 254)]) if not k else mir(pts([('M', 385, 190), ('Q', 440, 240, 510, 254)])), 7, -13)
        g.capa(mask(mir(S) if k else S), hh, 40, 27, nylon, sheen=.22, sombra=.6)
    z = np.array([[500, 206], [500, 1090]]); g.sh *= 1-.55*stroke(z, 17); d = stroke(z, 9)*(.62+.38*np.sign(np.sin(YY*.95+np.where(XX > 500, 1.6, 0))))
    g.pinta(stroke(z, 9), (150, 155, 165), .25+d*.9)
    t = np.array([[494, 250], [506, 250], [508, 302], [492, 302]]); g.capa(mask(t), 0*XX, 6, 5, None, 1, .5, .7, 4); g.pinta(mask(t), (185, 190, 200))
    for k in (0, 1):
        q = np.array([[362, 800], [336, 925]]); q = mir(q) if k else q; g.sh *= 1-.6*gf(stroke(q, 7), 1); g.surco(q+[3, 0], 2, -.5)
    return g

def estampa(g, cy, r):
    """sol en franjas sobre dos lomas: dibujo inventado para la muestra"""
    d = np.hypot((XX-500)/.86, (YY-cy)/1.03); sol = np.clip(r-d, 0, 1)
    for y, w in ((.10, 5), (.34, 9), (.60, 14)): sol = sol*np.clip(np.abs(YY-cy-r*y)-w/2, 0, 1)
    k = np.clip((YY-cy+r)/(2*r), 0, 1)
    for a, b, t in ((0, .5, (255, 150, 66)), (.5, .75, (236, 72, 120)), (.75, 1.01, (128, 58, 214))): g.pinta(sol*((k >= a)&(k < b))*.95, t)
    aro = np.clip(5-np.abs(d-r-20)/1., 0, 1); g.pinta(aro*.95, (66, 104, 240))
    for f, t in ((lambda: cy+r*.62-26*np.sin((XX-430)/62), (44, 74, 200)), (lambda: cy+r*.84-20*np.sin((XX-560)/54+1), (26, 34, 92))): g.pinta(np.clip(YY-f(), 0, 1)*np.clip(r+14-d, 0, 1)*.95, t)
def estampada(): g = remera(); estampa(g, 575, 118); return g
def buzoest():
    g = buzo()
    for y, w, t in ((520, 74, (58, 98, 236)), (606, 40, (240, 242, 248)), (656, 20, (128, 70, 224))):
        m = torso_m(); g.pinta(m*np.clip(w/2-np.abs(YY-y-3*np.sin((XX-300)/64)), 0, 1)*.94, t)
    return g
def torso_m():
    P = sym([('M', 500, 300), ('L', 402, 212), ('L', 288, 256), ('C', 318, 330, 326, 410, 306, 490), ('C', 312, 700, 306, 900, 300, 1038), ('L', 500, 1038)]); return mask(P)
def chomba():
    g = Prenda(); R = remera; g = R(False)
    T = np.array([[474, 334], [526, 334], [526, 520], [474, 520]]); g.capa(mask(T), 0*XX, 14, 7, jersey, 1.0, .04, .5, 5); g.costura(np.array([[480, 345], [480, 514], [520, 514], [520, 345]]))
    for y in (372, 432, 492):
        d = np.hypot(XX-500, YY-y); g.sh *= 1-.4*np.exp(-(np.hypot(XX-503, YY-y-4)/9)**4); g.pinta(np.clip(9-d, 0, 1), (232, 234, 240), .92+.3*np.cos((XX-500+YY-y)*-.2)*(d > 5)-.45*(np.hypot(np.abs(XX-500)-2.6, YY-y) < 1.6))
    for k in (0, 1):
        S = pts([('M', 392, 206), ('C', 402, 262, 450, 312, 499, 334), ('L', 446, 392), ('C', 396, 366, 354, 312, 344, 250), ('Q', 364, 216, 392, 206)])
        g.capa(mask(mir(S) if k else S), base(171+k, 2), 24, 13, rib(7)*.5+jersey, 1.02, .05, .6, 8); q = pts([('M', 352, 254), ('C', 362, 308, 400, 356, 446, 381)]); g.costura(mir(q) if k else q, a=.2)
    esc = pts([('M', 578, 420), ('Q', 604, 430, 630, 420), ('L', 630, 452), ('Q', 628, 480, 604, 492), ('Q', 580, 480, 578, 452), ('L', 578, 420)]); m = mask(esc); hilo = 1.0+.14*np.sin((XX+YY)*1.7)
    g.pinta(m, (240, 242, 248), hilo); i = 604+(esc-[604, 454])*.78+[0, -150]; g.pinta(mask(i), (58, 98, 236), hilo); g.pinta(mask(i)*np.clip(6-np.abs(YY-452+(XX-604)*.5), 0, 1), (240, 242, 248), hilo)
    return g
def delantal():
    g = Prenda(); tela = grano*.06+.05*np.sin((XX+YY)*1.5)
    L = np.vstack([pts([('M', 392, 330), ('C', 372, 60, 628, 60, 608, 330)], 60), pts([('M', 580, 330), ('C', 592, 104, 408, 104, 420, 330)], 60)]); g.capa(mask(L), 0*XX, 12, 7, tela, .95, .05, 0)
    for k in (0, 1):
        t = pts([('M', 290, 640), ('C', 200, 650, 150, 720, 176, 900)], 40); t = mir(t) if k else t
        n = np.gradient(t, axis=0); n = np.c_[-n[:, 1], n[:, 0]]/np.hypot(*n.T)[:, None]*13; g.capa(mask(np.vstack([t-n, (t+n)[::-1]])), 0*XX, 12, 6, tela, .95, .05, .4, 6)
    B = sym([('M', 500, 306), ('L', 378, 306), ('C', 382, 470, 350, 580, 262, 640), ('C', 256, 800, 252, 960, 250, 1130), ('Q', 380, 1152, 500, 1152)])
    h = base(181, 7); folds(h, 182, (330, 640), 78, 14, 5, 420, 22, 9); folds(h, 183, (670, 640), 102, 14, 5, 420, 22, 9); folds(h, 184, (420, 380), 70, 24, 4, 200, 18, 6)
    g.capa(mask(B), h, 60, 22, tela)
    for q in (pts([('M', 390, 330), ('L', 610, 330)]), pts([('M', 262, 1128), ('Q', 380, 1138, 500, 1138), ('Q', 620, 1138, 738, 1128)])): g.costura(q)
    for k in (0, 1):
        q = pts([('M', 390, 318), ('C', 394, 474, 364, 588, 274, 648), ('L', 262, 1126)]); g.costura(mir(q) if k else q)
    K = pts([('M', 352, 760), ('L', 648, 760), ('L', 642, 944), ('Q', 500, 962, 358, 944), ('L', 352, 760)]); g.capa(mask(K), base(185, 4), 20, 11, tela, 1, .04, .55, 7)
    g.costura(np.array([[356, 782], [644, 782]])); g.costura(np.array([[500, 784], [500, 950]])); g.costura(pts([('M', 361, 784), ('L', 367, 934), ('Q', 500, 950, 633, 934), ('L', 639, 784)]))
    for x in (400, 600):
        d = np.hypot(XX-x, YY-352); g.sh *= 1-.4*np.exp(-(np.hypot(XX-x-3, YY-356)/12)**4); g.pinta(np.clip(11-d, 0, 1), (196, 200, 210), .9+.4*np.cos((XX-x+YY-352)*-.16)*(d > 6))
    return g

def piernas(g, sd, tex, cuff, ancho=1., R=80, A=52):
    P = pts([('M', 318, 190), ('C', 276, 380, 262, 560, 268, 720), ('C', 272, 860, 284, 980, 296, cuff), ('Q', 366, cuff+18, 430, cuff), ('C', 452, 900, 478, 700, 503, 480), ('L', 503, 190)])
    for k in (1, 0):
        h = base(sd+k, 8); f = lambda x: 1000-x if k else x; an = lambda a: 180-a if k else a
        folds(h, sd+3+k, (f(490), 440), an(165), 38, 7, 200, 14, 11)
        folds(h, sd+5+k, (f(440), 730), an(180), 34, 6, 165, 14, 10); folds(h, sd+7+k, (f(290), 760), an(5), 30, 4, 130, 14, 8)
        for i in range(5): folds(h, sd+30+i+9*k, (f(424), cuff-150+i*30), an(186+i*3), 8, 1, 135, 11, 10, .4)
        folds(h, sd+9+k, (f(370), 380), 92, 8, 3, 300, 26, 7)
        g.capa(mask(mir(P) if k else P), h, R, A, tex, sombra=.55)
def cintura(g, tex, y=128, al=72, xi=322):
    A = pts([('M', xi, y), ('Q', 500, y-22, 1000-xi, y), ('L', 1000-xi, y+30), ('Q', 500, y+70, xi, y+30)]); g.capa(mask(A), 0*XX, 20, 4, tex, .5, 0, 0)
    P = pts([('M', xi, y), ('Q', 500, y+44, 1000-xi, y), ('L', 1006-xi, y+al), ('Q', 500, y+al+42, xi-6, y+al), ('L', xi, y)], 40)
    g.capa(mask(P), 0*XX, 24, 14, tex, 1, .05, .55, 7); return P
def jogging():
    g = Prenda(); piernas(g, 101, frisa, 1060)
    for k in (0, 1):
        C = pts([('M', 294, 1048), ('Q', 362, 1068, 433, 1048), ('L', 420, 1128), ('Q', 362, 1140, 306, 1126), ('L', 294, 1048)]); g.capa(mask(mir(C) if k else C), 0*XX, 30, 20, rib(9), .97, .05, .55, 7)
        q = pts([('M', 332, 232), ('Q', 318, 330, 283, 390)], 30); q = mir(q) if k else q; g.sh *= 1-.4*gf(stroke(q, 6), 1.5); g.costura(q+[(8, -8)[k], 0]); g.costura(q+[(14, -14)[k], 0])
    cintura(g, rib(10)+noise(9, 9, 60)*.03)
    for k in (0, 1):
        c = pts([('M', 480, 196), ('C', 468, 260, 486, 310, 470, 372 if k else 350)], 40); c = mir(c) if k else c
        g.capa(mask(np.vstack([c-[4.5, 0], (c+[4.5, 0])[::-1]])), 1.2*np.sin(YY*.9+XX*.5), 5, 5, None, 1.1, .1, .7, 4)
    return g
def jean():
    g = Prenda(); oro = (196, 140, 72); piernas(g, 111, denim, 1130, A=46)
    wear = np.exp(-((XX-372)/52)**2-((YY-560)/230)**2)+np.exp(-((XX-628)/52)**2-((YY-560)/230)**2)
    g.sh *= 1+.42*wear*g.al+.05*noise(12, 30, 90)*wear
    for k in (0, 1):
        f = (lambda q: mir(q)) if k else (lambda q: q)
        b = pts([('M', 350, 206), ('Q', 366, 290, 296, 312)], 30); I = np.vstack([b, [[312, 206]]]); g.sh = g.sh*(1-mask(f(I))*.12); g.sh *= 1-.4*gf(stroke(f(b), 4), 1.2)
        for d in (6, 13): g.costura(f(b+[d*.75, d*.7]), 2, col=oro)
        for d in (0, 7): g.costura(f(pts([('M', 297, 1112+d), ('Q', 366, 1130+d, 430, 1112+d)], 30)), 2, col=oro)
        g.costura(f(pts([('M', 306, 330), ('C', 280, 470, 276, 600, 281, 740), ('Q', 286, 900, 306, 1100)], 60)), 1.6, a=.15)
    b = pts([('M', 547, 222), ('L', 545, 370), ('Q', 540, 420, 503, 436)], 30)
    for d in (0, 7): g.costura(b-[d, 0], 2, col=oro)
    g.surco(np.array([[503, 226], [503, 480]]), 3, .5)
    cintura(g, denim, 128, 66)
    for y in (9, 57): g.costura(pts([('M', 320, 128+y), ('Q', 500, 172+y, 680, 128+y)], 60), 2, col=oro)
    for x, y in ((372, 124), (628, 124)):
        L = np.array([[x-9, y+6], [x+9, y+8], [x+9, y+96], [x-9, y+94]]); g.capa(mask(L), 0*XX, 8, 8, denim, 1.05, .05, .7, 5)
    rr = np.hypot(XX-503, YY-184); m = np.clip(14.5-rr, 0, 1); g.sh *= 1-.5*np.exp(-(np.hypot(XX-506, YY-189)/15)**4)*(1-m); g.pinta(m, (176, 128, 78), .85+.35*np.cos((XX-503+YY-184)*-.13)*(rr > 8)+.15)
    return g

def drape(w, h, seed=3, esc=1., gather=(.72, -.5)):
    """tela colgada: pliegues largos que nacen en un punto de agarre"""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32); u = x/h; v = y/h; r = np.random.default_rng(seed)
    def nz(s, sd):
        q = np.random.default_rng(sd); a = zoom(q.standard_normal((int(h/s)+4, int(w/s)+4)), s, order=3)[:h, :w].astype(np.float32); return a/a.std()
    gx = gather[0]*w/h; dx = u-gx; dy = v-gather[1]
    th = np.arctan2(dx, dy); rr = np.hypot(dx, dy)
    th = th+.035*nz(h/2.2, seed)+.010*nz(h/6, seed+1)
    z = np.zeros((h, w), np.float32)
    for fr, a in ((9, 1.), (17, .55), (31, .22), (53, .07)):
        ph = r.uniform(0, 6.28)+.5*nz(h/1.5, seed+int(fr)); s = np.sin(th*fr*esc+ph+.35*np.sin(rr*4+fr)); s = np.where(s > 0, s**1.0, -np.abs(s)**.62*.8); z += a*s*rr*.052*h/esc**.6*(.75+.25*nz(h/1.8, seed+50+int(fr)))
    return gf(z, h/420)
def luz(z, tex, spec=.28, pot=18, L=(-.55, -.35, .62)):
    L = np.array(L)/np.linalg.norm(L); gy, gx = np.gradient(z); nz = 1/np.sqrt(gx*gx+gy*gy+1); H_ = L+[0, 0, 1]; H_ /= np.linalg.norm(H_)
    d = np.clip((-gx*L[0]-gy*L[1]+L[2])*nz, 0, None); s = np.clip((-gx*H_[0]-gy*H_[1]+H_[2])*nz, 0, 1)**pot
    k = z.shape[0]/22; ao = np.clip((gf(z, k)-z)/(k*1.5), 0, .75); return (.13+1.05*d)*(1-ao*.9)*(1+tex), s*spec*(1-ao)
def tinte(sh, sp, rgb, hi=(150, 180, 255)):
    c = (np.array(rgb, np.float32)/255)**2.2; o = c*sh[..., None]**1.3+(np.array(hi)/255.)**2.2*sp[..., None]; o = np.where(o > .8, .8+.2*np.tanh((o-.8)/.2), o); return np.clip(o, 0, 1)**(1/2.2)

COL = dict(negro=(38, 39, 44), blanco=(240, 240, 238), azul=(18, 62, 205), gris=(158, 162, 170), marino=(27, 36, 72), violeta=(88, 48, 196), bordo=(116, 22, 40), arena=(203, 184, 152), verde=(66, 82, 62), indigo=(52, 78, 124), celeste=(120, 152, 196), carbon=(62, 64, 70))
PROD = dict(estampada=(estampada, 'blanco negro gris'), buzoest=(buzoest, 'negro gris marino'), chomba=(chomba, 'marino blanco bordo'), delantal=(delantal, 'negro indigo bordo'), remera=(remera, 'azul blanco negro bordo'), larga=(larga, 'arena negro marino'), capucha=(capucha, 'negro gris azul'), buzo=(buzo, 'gris marino verde'),
            campera=(campera, 'violeta azul negro'), jogging=(jogging, 'carbon marino gris'), jean=(jean, 'indigo celeste negro'))
def save(a, f, q=82, size=None):
    im = Image.fromarray((np.clip(a, 0, 1)*255+.5).astype(np.uint8)); im = im.resize(size, Image.LANCZOS) if size else im; im.save(f, quality=q, method=6)
if __name__ == '__main__':
    out = sys.argv[1]; os.makedirs(out, exist_ok=True); solo = sys.argv[2:] or [*PROD, 'tela', 'hero']
    for n in solo:
        if n in PROD:
            g = PROD[n][0]().escala(*((1.1, .95) if n in ('jogging', 'jean') else (1.0, 1.0) if n == 'delantal' else (1.2, .93)))
            for c in PROD[n][1].split():   # sin fondo: el color de atrás lo pone la página
                o, a = g.color(COL[c], False); Image.fromarray((np.dstack([o, a]).clip(0, 1)*255+.5).astype(np.uint8)).resize((800, 1000), Image.LANCZOS).save(f'{out}/{n}-{c}.webp', quality=82, method=6)
            v = dict(estampada=(236, 238, 244), capucha=(120, 126, 142), campera=COL['violeta']).get(n)
            if v:
                o, a = g.color(v, False); im = Image.fromarray((np.dstack([o, a]).clip(0, 1)*255).astype(np.uint8)); im = im.crop(im.getbbox()); im.resize((im.width*4//5, im.height*4//5), Image.LANCZOS).save(f'{out}/hero-{n}.webp', quality=84, method=6)
        elif n == 'tela':
            z = drape(W, H, 9, 1.25, (.2, -.35)); sh, sp = luz(z, grano*.05+.03*np.sin(XX*1.6)*np.sin(YY*1.6), .10, 10)
            for c in ('azul', 'arena', 'bordo'): save(tinte(sh, sp, COL[c], (255, 255, 255)), f'{out}/tela-{c}.webp', size=(800, 1000), q=78)
        else:
            w, h = 2400, 1350; t = gf(np.random.default_rng(4).standard_normal((h, w)).astype(np.float32), .7)*.05
            sh, sp = luz(drape(w, h, 3), t); save(tinte(sh, sp, (10, 58, 226)), f'{out}/hero.webp', 80)
