#!/usr/bin/env python3
"""Dibuja la oficina virtual de Actividad en pixel art (5 de diciembre de 2026).

Cada sala sale en dos capas (fondo y frente: lo que tapa a quien está detrás de un escritorio) y en dos luces
(día y noche; las salas con lámparas tienen además la noche a oscuras, para cuando están vacías). Un píxel del dibujo son dos píxeles de las hojas de avatares de `team-pixel/anim`, así que un
avatar mide unos 45 píxeles de dibujo. Para regenerar: `python3 scripts/draw-activity-office.py` (requiere Pillow).
Las medidas y los puestos de cada sala viven en `src/lib/activityOffice.js`; si se mueve un mueble aquí, se mueve
el puesto allá.
"""
import json
import math
import os
import random
import sys
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'activity-office')
T = 24
INK = (86, 82, 118, 255)
WALL_CAP = (132, 134, 178, 255)
WALL_CAP_LIGHT = (164, 166, 204, 255)
WALL_FACE = (222, 224, 242, 255)
WALL_FACE_SHADE = (208, 210, 234, 255)
BASEBOARD = (182, 184, 216, 255)
WOOD = [(222, 170, 112, 255), (214, 160, 102, 255), (228, 178, 122, 255)]
WOOD_SEAM = (186, 132, 82, 255)
DESK_TOP = (250, 250, 253, 255)
DESK_TOP_LIGHT = (255, 255, 255, 255)
DESK_FACE = (212, 216, 232, 255)
DESK_FACE_DARK = (190, 194, 214, 255)
CYAN = (0, 155, 191, 255)
GREEN = (49, 170, 138, 255)
MAGENTA = (168, 17, 140, 255)
CORAL = (255, 106, 104, 255)
YELLOW = (252, 210, 0, 255)
WHITE = (252, 250, 245, 255)
LEAF = [(46, 125, 84, 255), (66, 160, 104, 255), (110, 196, 130, 255)]
POT = (198, 110, 78, 255)
POT_DARK = (160, 82, 58, 255)
METAL = (150, 158, 172, 255)
METAL_DARK = (96, 104, 120, 255)
METAL_LIGHT = (206, 212, 222, 255)
SCREEN = (120, 220, 235, 255)


def shade(color, factor):
    return tuple(max(0, min(255, int(c * factor))) for c in color[:3]) + (255,)


class Scene:
    def __init__(self, name, tiles_w, tiles_h, seed):
        self.name = name
        self.w, self.h = int(tiles_w * T), int(tiles_h * T)
        self.base = Image.new('RGBA', (self.w, self.h), (0, 0, 0, 0))
        self.front = Image.new('RGBA', (self.w, self.h), (0, 0, 0, 0))
        self.lights = []      # (capa, función) que se pinta después de oscurecer: pantallas, lámparas, ventanas
        self.glows = []       # (x, y, radio, color, fuerza) halos de luz de noche
        self.rng = random.Random(seed)
        self.layer = self.base

    @property
    def d(self):
        return ImageDraw.Draw(self.layer)

    def on(self, layer):
        self.layer = self.front if layer == 'front' else self.base
        return self

    def rect(self, x, y, w, h, fill, outline=None):
        self.d.rectangle([x, y, x + w - 1, y + h - 1], fill=fill, outline=outline)

    def box(self, x, y, w, h, fill, ink=None):
        """Rectángulo con contorno suave (un tono más oscuro del relleno) y esquinas recortadas."""
        ink = ink or shade(fill, 0.62)
        d = self.d
        d.rectangle([x + 1, y, x + w - 2, y + h - 1], fill=ink)
        d.rectangle([x, y + 1, x + w - 1, y + h - 2], fill=ink)
        d.rectangle([x + 1, y + 1, x + w - 2, y + h - 2], fill=fill)

    def px(self, x, y, fill):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.layer.putpixel((x, y), fill)

    def light(self, fn, layer=None, always=False):
        """`always`: se ve aunque la sala esté vacía y a oscuras (el cielo de la ventana)."""
        self.lights.append((self.layer if layer is None else layer, fn, always))

    def glow(self, x, y, radius, color, strength=0.55):
        self.glows.append((x, y, radius, color, strength))


# ---------- suelos y paredes ----------

def floor_wood(s, x0, y0, x1, y1, a=(240, 244, 252, 255), b=(228, 234, 247, 255)):
    """Baldosa clara en damero, como el piso de una oficina abierta."""
    for y in range(y0, y1, 12):
        for x in range(x0, x1, 12):
            s.rect(x, y, min(12, x1 - x), min(12, y1 - y), a if ((x - x0) // 12 + (y - y0) // 12) % 2 == 0 else b)


def floor_carpet(s, x0, y0, x1, y1, color):
    s.rect(x0, y0, x1 - x0, y1 - y0, color)
    light = shade(color, 1.04)
    for y in range(y0 + 6, y1, 12):
        s.rect(x0, y, x1 - x0, 1, light)


def floor_concrete(s, x0, y0, x1, y1, color=(214, 216, 226, 255)):
    s.rect(x0, y0, x1 - x0, y1 - y0, color)
    for y in range(y0, y1, T):
        s.rect(x0, y, x1 - x0, 1, shade(color, 0.95))
    for x in range(x0, x1, T):
        s.rect(x, y0, 1, y1 - y0, shade(color, 0.95))


def walls(s, face=WALL_FACE, top=30, door=None):
    """Sala abierta: pared de fondo con zócalo y dos muros bajos a los lados; el frente da al pasillo."""
    w, h = s.w, s.h
    s.rect(0, 0, w, top, face)
    s.rect(0, top - 8, w, 4, shade(face, 0.95))
    s.rect(0, top - 4, w, 4, shade(face, 0.86))
    s.rect(0, top, w, 2, (0, 0, 0, 22))
    s.rect(0, 0, w, 5, WALL_CAP)
    s.rect(0, 4, w, 1, WALL_CAP_LIGHT)
    for x in (0, w - 3):
        s.rect(x, 0, 3, h, WALL_CAP)
    s.rect(2, 5, 1, h - 5, WALL_CAP_LIGHT)
    s.rect(w - 3, 5, 1, h - 5, WALL_CAP_LIGHT)
    s.rect(0, h - 2, 3, 2, shade(WALL_CAP, 0.85))
    s.rect(w - 3, h - 2, 3, 2, shade(WALL_CAP, 0.85))


def window(s, x, y=8, w=30, h=14):
    s.box(x, y, w, h, WHITE)
    s.rect(x + 2, y + 2, w - 4, h - 4, (150, 214, 240, 255))
    s.rect(x + 2, y + 2, w - 4, 3, (176, 226, 246, 255))
    s.rect(x + 5, y + 5, 7, 2, WHITE)
    s.rect(x + 7, y + 4, 4, 1, WHITE)
    s.rect(x + w // 2 + 3, y + 7, 6, 2, WHITE)
    s.rect(x + w // 2, y + 1, 1, h - 2, WHITE)
    s.rect(x - 1, y + h, w + 2, 2, shade(WHITE, 0.86))
    s.rect(x - 1, y + h + 1, w + 2, 1, INK)

    def night(d, x=x, y=y, w=w, h=h, seed=x):
        r = random.Random(seed)
        d.rectangle([x + 2, y + 2, x + w - 3, y + h - 3], fill=(22, 30, 66, 255))
        d.rectangle([x + 2, y + h - 6, x + w - 3, y + h - 3], fill=(34, 44, 88, 255))
        for _ in range(7):
            d.point((x + 3 + r.randrange(w - 6), y + 3 + r.randrange(h - 7)), fill=(255, 250, 220, 255))
        if (seed // 2) % 5 == 0:
            mx, my = x + w - 11, y + 3
            d.rectangle([mx + 1, my, mx + 3, my + 4], fill=(255, 244, 196, 255))
            d.rectangle([mx, my + 1, mx + 4, my + 3], fill=(255, 244, 196, 255))
            d.point((mx + 3, my + 1), fill=(226, 212, 160, 255))
        d.rectangle([x + w // 2, y + 1, x + w // 2, y + h - 2], fill=(150, 156, 190, 255))
    s.light(night, always=True)


def frame_art(s, x, y, w, h, colors):
    s.box(x, y, w, h, WHITE)
    step = max(1, (w - 4) // len(colors))
    for i, c in enumerate(colors):
        s.rect(x + 2 + i * step, y + 2 + (i % 2) * 2, step, h - 4 - (i % 2) * 2, c)


def whiteboard(s, x, y=7, w=40, h=17):
    s.box(x, y, w, h, METAL_LIGHT)
    s.rect(x + 2, y + 2, w - 4, h - 5, WHITE)
    for i, c in enumerate([CYAN, CORAL, GREEN]):
        s.rect(x + 4, y + 4 + i * 3, 8 + (i * 5) % 9, 1, c)
    s.rect(x + w - 15, y + 4, 9, 7, YELLOW)
    s.rect(x + w - 14, y + 6, 5, 1, shade(YELLOW, 0.7))
    s.rect(x + 3, y + h - 3, 6, 2, CORAL)
    s.rect(x + 11, y + h - 3, 6, 2, CYAN)


def tv(s, x, y=6, w=44, h=19):
    s.box(x, y, w, h, (38, 40, 54, 255))

    def screen(d, x=x, y=y, w=w, h=h):
        d.rectangle([x + 2, y + 2, x + w - 3, y + h - 3], fill=(18, 60, 84, 255))
        bars = [5, 8, 6, 10, 12]
        for i, b in enumerate(bars):
            d.rectangle([x + 5 + i * 5, y + h - 4 - b, x + 7 + i * 5, y + h - 4], fill=[CYAN, GREEN, YELLOW, CORAL, GREEN][i])
        d.rectangle([x + w - 14, y + 5, x + w - 6, y + 6], fill=WHITE)
        d.rectangle([x + w - 14, y + 8, x + w - 9, y + 9], fill=SCREEN)
    screen(s.d)
    s.light(screen)
    s.glow(x + w // 2, y + h + 30, 60, (200, 240, 255), 0.7)


def bookshelf(s, x, y=4, w=30, h=26):
    s.box(x, y, w, h, (150, 108, 70, 255))
    colors = [CYAN, CORAL, YELLOW, GREEN, MAGENTA, WHITE, (90, 110, 160, 255)]
    for row in range(3):
        sy = y + 2 + row * 8
        s.rect(x + 2, sy, w - 4, 6, (96, 66, 44, 255))
        bx = x + 2
        while bx < x + w - 4:
            bw = s.rng.choice([2, 2, 3])
            if s.rng.random() < 0.85:
                bh = s.rng.choice([4, 5, 6])
                s.rect(bx, sy + 6 - bh, min(bw, x + w - 3 - bx), bh, s.rng.choice(colors))
            bx += bw + (0 if s.rng.random() < 0.7 else 1)


def clock(s, x, y=9):
    s.box(x, y, 11, 11, WHITE)
    s.rect(x + 5, y + 3, 1, 3, INK)
    s.rect(x + 5, y + 5, 3, 1, CORAL)


# ---------- muebles ----------

def plant(s, x, y, big=False):
    """(x, y) es el centro de la base de la maceta."""
    pw, ph = (12, 9) if big else (10, 7)
    s.rect(x - pw // 2 + 1, y, pw - 2, 2, (0, 0, 0, 46))
    s.box(x - pw // 2, y - ph, pw, ph, POT)
    s.rect(x - pw // 2 + 1, y - ph + 1, pw - 2, 2, shade(POT, 1.15))
    s.rect(x - pw // 2 + 1, y - 3, pw - 2, 2, POT_DARK)
    rad = 11 if big else 8
    cy = y - ph - rad + 3
    blobs = [(-rad + 4, 2, rad - 2), (rad - 4, 1, rad - 2), (0, -rad + 4, rad - 1), (-3, 3, rad - 3), (4, -2, rad - 3)]
    for bx, by, br in blobs:
        s.d.ellipse([x + bx - br, cy + by - br, x + bx + br, cy + by + br], fill=INK)
    for bx, by, br in blobs:
        s.d.ellipse([x + bx - br + 1, cy + by - br + 1, x + bx + br - 1, cy + by + br - 1], fill=LEAF[1])
    for bx, by, br in blobs:
        s.d.ellipse([x + bx - br + 2, cy + by - br + 2, x + bx + 1, cy + by + 1], fill=LEAF[2])
        s.d.ellipse([x + bx, cy + by + br // 3, x + bx + br - 2, cy + by + br - 2], fill=LEAF[0])
    for _ in range(rad):
        s.px(x + s.rng.randrange(-rad + 3, rad - 2), cy + s.rng.randrange(-rad + 4, rad - 2), LEAF[s.rng.choice([0, 2])])


def rug(s, x, y, w, h, color, accent):
    s.box(x, y, w, h, color, ink=shade(color, 0.6))
    s.rect(x + 3, y + 3, w - 6, h - 6, shade(color, 1.1))
    s.d.rectangle([x + 3, y + 3, x + w - 4, y + h - 4], outline=accent)
    for i in range(x + 8, x + w - 8, 8):
        s.rect(i, y + h // 2 - 1, 3, 2, accent)
    for i in range(x + 2, x + w - 2, 3):
        s.px(i, y - 1, shade(color, 0.6))
        s.px(i, y + h, shade(color, 0.6))


def desk_items(s, x, y, w, kind, lamp):
    """Lo que hay sobre el escritorio; la pantalla da la espalda a quien mira (la persona se sienta detrás)."""
    cx = x + w // 2
    if kind == 'laptop':
        lx = cx - 9
        s.box(lx, y - 7, 18, 12, METAL_LIGHT)
        s.rect(lx + 1, y - 6, 16, 1, WHITE)
        s.rect(lx + 7, y - 2, 4, 3, CYAN)
        s.rect(lx - 1, y + 5, 20, 2, METAL)
        s.rect(lx - 1, y + 6, 20, 1, METAL_DARK)
    else:
        mx = cx - 12
        s.box(mx, y - 11, 24, 15, (52, 56, 72, 255))
        s.rect(mx + 1, y - 10, 22, 1, (84, 90, 110, 255))
        s.rect(mx + 10, y - 5, 4, 3, GREEN)
        s.rect(cx - 2, y + 4, 4, 3, METAL_DARK)
        s.rect(cx - 6, y + 7, 12, 2, METAL_DARK)
    extra = s.rng.choice(['mug', 'plant', 'papers', 'mug'])
    ex = x + w - 11
    if extra == 'mug':
        c = s.rng.choice([CORAL, CYAN, YELLOW, WHITE, GREEN])
        s.box(ex, y + 1, 6, 6, c)
        s.rect(ex + 6, y + 3, 1, 2, INK)
        s.rect(ex + 2, y + 2, 2, 1, (92, 60, 40, 255))
    elif extra == 'plant':
        s.box(ex, y + 3, 6, 5, POT)
        s.rect(ex - 1, y - 2, 8, 5, LEAF[1])
        s.rect(ex + 1, y - 4, 4, 2, LEAF[2])
        s.rect(ex - 1, y + 1, 3, 2, LEAF[0])
    else:
        s.rect(ex - 2, y + 2, 9, 6, WHITE)
        s.rect(ex - 1, y + 4, 6, 1, METAL)
        s.rect(ex - 1, y + 6, 4, 1, METAL)
        s.rect(ex + 5, y + 1, 2, 2, YELLOW)
    if lamp:
        lx = x + 5
        s.rect(lx + 2, y + 2, 1, 6, INK)
        s.rect(lx, y + 8, 5, 1, INK)
        s.box(lx - 2, y - 3, 9, 6, YELLOW)
        s.rect(lx - 1, y + 1, 7, 1, shade(YELLOW, 0.8))
        s.glow(lx + 8, y + 4, 30, (255, 232, 170), 0.95)
    else:
        s.rect(x + 4, y + 3, 7, 4, s.rng.choice([CYAN, CORAL, GREEN, MAGENTA]))
        s.rect(x + 5, y + 4, 5, 1, WHITE)


def desk(s, x, y, w=46, kind=None, lamp=False, color=None):
    """Escritorio visto de frente y desde arriba. (x, y) es su esquina de atrás; va en la capa del frente."""
    s.on('base')
    s.rect(x + 2, y + 24, w - 4, 3, (0, 0, 0, 46))
    s.on('front')
    top = color or DESK_TOP
    s.box(x, y, w, 24, DESK_FACE)
    s.rect(x + 1, y + 1, w - 2, 14, top)
    s.rect(x + 1, y + 1, w - 2, 2, DESK_TOP_LIGHT if not color else shade(top, 1.1))
    s.rect(x + 1, y + 15, w - 2, 1, INK)
    s.rect(x + 1, y + 16, w - 2, 2, shade(DESK_FACE, 1.08))
    s.rect(x + 4, y + 19, w - 8, 4, DESK_FACE_DARK)
    s.rect(x + w // 2 - 3, y + 20, 6, 1, METAL_LIGHT)
    desk_items(s, x, y, w, kind or s.rng.choice(['laptop', 'monitor']), lamp)
    s.on('base')


def chair_top(s, x, y, color=(70, 78, 98, 255)):
    """Silla detrás de un puesto: asoma el espaldar."""
    s.box(x - 8, y - 14, 16, 16, color)
    s.rect(x - 7, y - 13, 14, 2, shade(color, 1.25))
    s.rect(x - 6, y + 2, 2, 5, INK)
    s.rect(x + 4, y + 2, 2, 5, INK)


def stool(s, x, y, color):
    s.rect(x - 6, y + 4, 12, 2, (0, 0, 0, 46))
    s.box(x - 7, y - 4, 14, 9, color)
    s.rect(x - 6, y - 3, 12, 2, shade(color, 1.2))


def sofa(s, x, y, w, color):
    s.rect(x + 2, y + 22, w - 4, 3, (0, 0, 0, 46))
    s.box(x, y, w, 12, shade(color, 0.82))
    s.rect(x + 1, y + 1, w - 2, 2, color)
    s.box(x, y + 8, 7, 15, shade(color, 0.9))
    s.box(x + w - 7, y + 8, 7, 15, shade(color, 0.9))
    s.box(x + 6, y + 10, w - 12, 12, color)
    s.rect(x + 7, y + 11, w - 14, 2, shade(color, 1.18))
    s.rect(x + w // 2, y + 11, 1, 10, shade(color, 0.75))
    s.rect(x + 9, y + 12, 7, 6, YELLOW)
    s.rect(x + 10, y + 13, 5, 1, shade(YELLOW, 1.1))


def water_cooler(s, x, y):
    s.rect(x - 5, y, 12, 2, (0, 0, 0, 46))
    s.box(x - 6, y - 16, 12, 17, WHITE)
    s.rect(x - 5, y - 8, 10, 1, METAL)
    s.rect(x - 3, y - 6, 2, 2, CYAN)
    s.rect(x + 1, y - 6, 2, 2, CORAL)
    s.box(x - 5, y - 28, 10, 13, (150, 214, 240, 255))
    s.rect(x - 4, y - 27, 2, 9, (200, 236, 250, 255))


def coffee_counter(s, x, y, w=44):
    s.box(x, y, w, 20, (236, 232, 224, 255))
    s.rect(x + 1, y + 1, w - 2, 9, WHITE)
    s.rect(x + 1, y + 10, w - 2, 1, INK)
    s.rect(x + 4, y + 13, 10, 5, shade(WHITE, 0.86))
    s.rect(x + 17, y + 13, 10, 5, shade(WHITE, 0.86))
    s.box(x + 4, y - 9, 13, 14, (60, 64, 80, 255))
    s.rect(x + 6, y - 7, 9, 3, CORAL)
    s.rect(x + 8, y - 1, 5, 4, WHITE)
    s.rect(x + 9, y, 3, 1, (92, 60, 40, 255))
    for i, c in enumerate([CYAN, YELLOW, CORAL]):
        s.box(x + 22 + i * 7, y + 1, 6, 6, c)


def softbox(s, x, y, flip=False):
    """Luz de estudio sobre trípode; (x, y) es el pie."""
    s.rect(x - 6, y, 13, 2, (0, 0, 0, 46))
    s.rect(x, y - 30, 1, 30, INK)
    s.rect(x - 5, y - 1, 11, 1, INK)
    s.rect(x - 3, y - 4, 1, 3, INK)
    s.rect(x + 3, y - 4, 1, 3, INK)
    bx = x - 9
    s.box(bx, y - 46, 18, 18, (40, 42, 56, 255))

    def lit(d, bx=bx, y=y):
        d.rectangle([bx + 2, y - 44, bx + 15, y - 31], fill=(255, 248, 220, 255))
        d.rectangle([bx + 2, y - 44, bx + 15, y - 42], fill=WHITE)
        d.line([bx + 8, y - 44, bx + 8, y - 31], fill=(240, 226, 180, 255))
        d.line([bx + 2, y - 38, bx + 15, y - 38], fill=(240, 226, 180, 255))
    lit(s.d)
    s.light(lit)
    s.glow(x + (30 if not flip else -30), y - 20, 62, (255, 246, 220), 0.95)


def camera(s, x, y):
    """Cámara en trípode de espaldas a quien mira (graba hacia el fondo)."""
    s.rect(x - 8, y, 17, 2, (0, 0, 0, 46))
    for dx in (-7, 0, 7):
        s.d.line([x, y - 20, x + dx, y], fill=INK)
    s.box(x - 9, y - 32, 18, 13, (46, 48, 62, 255))
    s.rect(x - 8, y - 31, 16, 2, (78, 82, 100, 255))
    s.box(x - 5, y - 37, 7, 6, (46, 48, 62, 255))
    s.rect(x + 4, y - 28, 3, 3, CORAL)

    def rec(d, x=x, y=y):
        d.rectangle([x - 6, y - 28, x + 1, y - 23], fill=(30, 90, 110, 255))
        d.rectangle([x + 4, y - 28, x + 6, y - 26], fill=(255, 70, 70, 255))
    rec(s.d)
    s.light(rec, s.front)


def meeting_table(s, x, y, w, h=30):
    s.on('base')
    s.rect(x + 3, y + h, w - 6, 3, (0, 0, 0, 46))
    s.on('front')
    s.box(x, y, w, h, DESK_FACE)
    s.rect(x + 1, y + 1, w - 2, h - 9, DESK_TOP)
    s.rect(x + 1, y + 1, w - 2, 2, DESK_TOP_LIGHT)
    s.rect(x + 1, y + h - 8, w - 2, 1, INK)
    s.rect(x + 1, y + h - 7, w - 2, 2, shade(DESK_FACE, 1.08))
    for i in range(3):
        lx = x + 14 + i * ((w - 28) // 2) - 7
        s.box(lx, y + 6, 14, 9, METAL_LIGHT)
        s.rect(lx + 5, y + 9, 4, 3, [CYAN, GREEN, CORAL][i])
    s.box(x + w // 2 - 18, y + 16, 8, 4, WHITE)
    s.box(x + w // 2 + 12, y + 15, 5, 5, CORAL)
    s.on('base')


def partition(s, x, y, w, color):
    """Panel acústico detrás de un puesto de foco."""
    s.box(x, y, w, 20, color)
    s.rect(x + 1, y + 1, w - 2, 2, shade(color, 1.18))
    for i in range(x + 5, x + w - 4, 6):
        s.rect(i, y + 5, 1, 12, shade(color, 0.88))


# ---------- exteriores ----------

def grass(s, x0, y0, x1, y1):
    base = (168, 218, 150, 255)
    s.rect(x0, y0, x1 - x0, y1 - y0, base)
    for _ in range((x1 - x0) * (y1 - y0) // 60):
        x, y = s.rng.randrange(x0, x1), s.rng.randrange(y0, y1)
        c = s.rng.choice([shade(base, 0.94), shade(base, 1.05)])
        s.px(x, y, c)
        if s.rng.random() < 0.4:
            s.px(x + 1, y - 1, c)


def flowers(s, x, y, color):
    for dx, dy in [(0, 0), (4, 2), (-3, 3), (2, 5)]:
        s.px(x + dx, y + dy, color)
        s.px(x + dx + 1, y + dy, color)
        s.px(x + dx, y + dy + 1, shade(color, 0.8))
        s.px(x + dx + 1, y + dy + 1, YELLOW)


def tree(s, x, y, r=15):
    s.d.ellipse([x - r + 2, y - 3, x + r - 2, y + 4], fill=(0, 0, 0, 50))
    s.box(x - 3, y - 12, 7, 14, (140, 96, 62, 255))
    s.rect(x - 2, y - 11, 2, 12, (168, 120, 80, 255))
    cy = y - 12 - r + 4
    blobs = [(0, 0, r), (-r + 5, 5, r - 5), (r - 5, 4, r - 5), (0, -6, r - 4)]
    for bx, by, br in blobs:
        s.d.ellipse([x + bx - br, cy + by - br, x + bx + br, cy + by + br], fill=INK)
    for bx, by, br in blobs:
        s.d.ellipse([x + bx - br + 1, cy + by - br + 1, x + bx + br - 1, cy + by + br - 1], fill=LEAF[1])
    for bx, by, br in blobs:
        s.d.ellipse([x + bx - br + 2, cy + by - br + 2, x + bx, cy + by], fill=LEAF[2])
    s.d.ellipse([x - 4, cy + 4, x + r - 3, cy + r - 2], fill=LEAF[0])
    for _ in range(r * 2):
        s.px(x + s.rng.randrange(-r + 4, r - 3), cy + s.rng.randrange(-r + 4, r - 3), LEAF[s.rng.choice([0, 2, 2])])


def bench(s, x, y, w=40):
    s.rect(x + 2, y + 14, w - 4, 2, (0, 0, 0, 50))
    s.box(x, y, w, 8, (214, 170, 122, 255))
    s.rect(x + 1, y + 1, w - 2, 2, (204, 152, 104, 255))
    s.rect(x + 1, y + 4, w - 2, 1, INK)
    s.box(x + 1, y + 7, w - 2, 5, (190, 138, 92, 255))
    s.rect(x + 3, y + 12, 2, 4, INK)
    s.rect(x + w - 5, y + 12, 2, 4, INK)


def streetlamp(s, x, y):
    s.rect(x - 3, y, 8, 2, (0, 0, 0, 50))
    s.rect(x, y - 40, 2, 40, INK)
    s.rect(x - 2, y - 2, 6, 2, INK)
    s.box(x - 4, y - 48, 10, 9, (60, 64, 80, 255))

    def lit(d, x=x, y=y):
        d.rectangle([x - 2, y - 46, x + 3, y - 42], fill=(255, 236, 160, 255))
    s.rect(x - 2, y - 46, 6, 5, (230, 230, 220, 255))
    s.light(lit)
    s.glow(x + 1, y - 12, 48, (255, 236, 170), 0.9)


def path(s, x0, y0, x1, y1):
    base = (214, 204, 186, 255)
    s.rect(x0, y0, x1 - x0, y1 - y0, base)
    s.rect(x0, y0, x1 - x0, 1, shade(base, 0.8))
    s.rect(x0, y1 - 1, x1 - x0, 1, shade(base, 0.8))
    for row, y in enumerate(range(y0 + 1, y1 - 1, 9)):
        for x in range(x0 - (row % 2) * 9, x1, 18):
            s.d.rectangle([max(x0, x), y, min(x1 - 1, x + 17), min(y1 - 2, y + 8)], outline=shade(base, 0.9))


def palm(s, x, y):
    s.d.ellipse([x - 12, y - 3, x + 14, y + 4], fill=(0, 0, 0, 44))
    for i in range(9):
        s.box(x - 3 + (i // 3), y - 6 - i * 5, 7, 6, (170, 122, 78, 255))
    top = y - 50
    for ang in range(0, 360, 45):
        ex = x + int(math.cos(math.radians(ang)) * 20)
        ey = top + int(math.sin(math.radians(ang)) * 11) + 3
        s.d.line([x + 2, top, ex, ey], fill=INK, width=7)
    for ang in range(0, 360, 45):
        ex = x + int(math.cos(math.radians(ang)) * 19)
        ey = top + int(math.sin(math.radians(ang)) * 10) + 3
        s.d.line([x + 2, top, ex, ey], fill=LEAF[1], width=5)
        s.d.line([x + 2, top - 1, ex, ey - 1], fill=LEAF[2], width=1)
    s.d.ellipse([x - 2, top - 2, x + 5, top + 5], fill=(120, 84, 52, 255))


def umbrella(s, x, y, color):
    s.d.ellipse([x - 18, y - 2, x + 18, y + 6], fill=(0, 0, 0, 40))
    s.rect(x, y - 30, 2, 32, INK)
    s.d.pieslice([x - 22, y - 46, x + 23, y - 12], 180, 360, fill=INK)
    s.d.pieslice([x - 21, y - 45, x + 22, y - 13], 180, 360, fill=color)
    for i in (-14, 0, 14):
        s.d.pieslice([x + i - 4, y - 45, x + i + 5, y - 13], 180, 360, fill=WHITE)
    s.rect(x - 21, y - 30, 44, 1, INK)


def lounger(s, x, y, color):
    s.rect(x + 2, y + 12, 30, 2, (0, 0, 0, 40))
    s.box(x, y, 34, 11, WHITE)
    for i in range(x + 2, x + 31, 6):
        s.rect(i, y + 1, 3, 9, color)
    s.box(x, y - 6, 10, 9, shade(color, 0.9))
    s.rect(x + 3, y + 11, 2, 3, INK)
    s.rect(x + 29, y + 11, 2, 3, INK)


# ---------- salas ----------

def room_central():
    s = Scene('central', 16, 10, 11)
    floor_wood(s, 3, 30, s.w - 3, s.h)
    walls(s)
    for x in (22, 110, 244, 332):
        window(s, x)
    whiteboard(s, 166, 7, 52, 17)
    clock(s, 70)
    frame_art(s, 290, 9, 16, 12, [CORAL, YELLOW, CYAN])
    bookshelf(s, 8, 4, 12, 26)
    rug(s, 150, 208, 84, 20, (120, 196, 214, 255), WHITE)
    seats = []
    for row in range(3):
        y = 56 + row * 56
        for col in range(5):
            x = 22 + col * 70
            desk(s, x, y, 46, lamp=False)
            seats.append({'x': x + 23, 'y': y + 8})
    s.on('base')
    plant(s, 370, 62, big=True)
    plant(s, 14, 226)
    plant(s, 370, 226, big=True)
    water_cooler(s, 368, 158)
    return s, seats, []


def room_juntas():
    s = Scene('juntas', 10, 5.5, 22)
    floor_wood(s, 3, 30, s.w - 3, s.h, (245, 241, 253, 255), (234, 229, 248, 255))
    walls(s)
    window(s, 22)
    window(s, s.w - 52)
    tv(s, s.w // 2 - 22)
    frame_art(s, 66, 9, 16, 12, [CYAN, GREEN, YELLOW])
    frame_art(s, s.w - 82, 9, 16, 12, [CORAL, MAGENTA, YELLOW])
    tx, ty, tw = 56, 64, 128
    rug(s, tx - 20, ty - 12, tw + 40, 72, (196, 190, 240, 255), WHITE)
    seats = [{'x': tx + 20 + i * 29, 'y': ty + 10} for i in range(4)]
    meeting_table(s, tx, ty, tw)
    for i in range(4):
        seats.append({'x': tx + 20 + i * 29, 'y': ty + 54, 'front': True})
    seats.append({'x': tx - 14, 'y': ty + 36, 'front': True})
    seats.append({'x': tx + tw + 14, 'y': ty + 36, 'front': True})
    s.on('base')
    plant(s, 16, 62, big=True)
    plant(s, s.w - 16, 62, big=True)
    plant(s, 14, 124)
    plant(s, s.w - 14, 124)
    return s, seats, []


def room_foco():
    s = Scene('foco', 10, 5.5, 33)
    floor_wood(s, 3, 30, s.w - 3, s.h, (238, 249, 245, 255), (225, 241, 235, 255))
    walls(s)
    window(s, 22)
    window(s, s.w - 52)
    frame_art(s, s.w // 2 - 20, 8, 40, 14, [GREEN, CYAN, (226, 232, 226, 255), YELLOW, GREEN])
    clock(s, 70)
    seats = []
    for row in range(2):
        for col in range(3):
            x = 18 + col * 64
            y = 56 + row * 44
            partition(s, x - 3, y - 14, 52, (168, 206, 198, 255))
            desk(s, x, y, 46, lamp=True)
            seats.append({'x': x + 23, 'y': y + 8})
    s.on('base')
    plant(s, s.w - 18, 62, big=True)
    plant(s, s.w - 16, 124)
    return s, seats, []


def room_produccion():
    s = Scene('produccion', 10, 5.5, 44)
    floor_wood(s, 3, 30, s.w - 3, s.h, (243, 243, 248, 255), (231, 232, 241, 255))
    walls(s)
    window(s, 20)
    frame_art(s, s.w - 44, 9, 16, 12, [CORAL, YELLOW, CYAN])
    # Ciclorama: el papel baja de la pared y sigue por el piso.
    cx, cw = 70, 100
    s.box(cx - 3, 5, cw + 6, 5, METAL)
    s.rect(cx, 9, cw, 22, CORAL)
    s.rect(cx, 9, cw, 3, shade(CORAL, 1.12))
    s.d.polygon([(cx, 30), (cx + cw - 1, 30), (cx + cw + 9, 90), (cx - 10, 90)], fill=shade(CORAL, 0.94))
    s.d.line([(cx, 30), (cx - 10, 90)], fill=shade(CORAL, 0.7))
    s.d.line([(cx + cw - 1, 30), (cx + cw + 9, 90)], fill=shade(CORAL, 0.7))
    s.rect(cx - 10, 90, cw + 20, 1, shade(CORAL, 0.7))
    for x in (cx + 22, cx + 52, cx + 82):
        s.rect(x - 4, 80, 8, 1, WHITE)
        s.rect(x, 77, 1, 7, WHITE)
    softbox(s, 40, 100)
    softbox(s, s.w - 40, 100, flip=True)
    s.on('front')
    camera(s, cx + cw // 2, 126)
    s.on('base')
    stool(s, 30, 116, CYAN)
    s.box(s.w - 46, 106, 30, 16, (46, 48, 62, 255))
    s.rect(s.w - 44, 108, 26, 3, (78, 82, 100, 255))
    s.rect(s.w - 42, 114, 6, 5, YELLOW)
    s.rect(s.w - 33, 114, 6, 5, METAL)
    plant(s, s.w - 16, 62, big=True)
    plant(s, 14, 62)
    seats = [{'x': cx + 22, 'y': 86}, {'x': cx + 52, 'y': 86}, {'x': cx + 82, 'y': 86},
             {'x': cx + 14, 'y': 122, 'front': True}, {'x': cx + 88, 'y': 122, 'front': True}, {'x': 30, 'y': 120, 'front': True}]
    return s, seats, []


def room_permiso():
    """Terraza de vacaciones al final del jardín: quien está de permiso descansa bajo una sombrilla."""
    s = Scene('permiso', 10, 10, 55)
    grass(s, 0, 0, s.w, s.h)
    sand = (246, 230, 184, 255)
    s.d.rounded_rectangle([14, 30, s.w - 15, s.h - 16], radius=26, fill=shade(sand, 0.9))
    s.d.rounded_rectangle([15, 31, s.w - 16, s.h - 17], radius=25, fill=sand)
    for _ in range(160):
        s.px(s.rng.randrange(24, s.w - 24), s.rng.randrange(40, s.h - 26), shade(sand, s.rng.choice([0.94, 1.03])))
    umbrella(s, 62, 112, CORAL)
    lounger(s, 74, 116, CYAN)
    umbrella(s, 170, 104, YELLOW)
    lounger(s, 140, 178, CORAL)
    palm(s, 204, 206)
    tree(s, 22, 28, 11)
    s.box(34, 180, 14, 12, MAGENTA)
    s.rect(38, 177, 6, 3, INK)
    s.d.ellipse([118, 74, 128, 84], fill=shade(WHITE, 0.6))
    s.d.ellipse([119, 75, 127, 83], fill=WHITE)
    s.d.pieslice([119, 75, 127, 83], 0, 120, fill=CORAL)
    s.d.pieslice([119, 75, 127, 83], 180, 300, fill=CYAN)
    flowers(s, 8, 120, CORAL)
    flowers(s, 226, 60, YELLOW)
    seats = [{'x': 40, 'y': 108, 'front': True}, {'x': 116, 'y': 122, 'front': True}, {'x': 150, 'y': 96, 'front': True},
             {'x': 70, 'y': 172, 'front': True}, {'x': 118, 'y': 204, 'front': True}, {'x': 180, 'y': 160, 'front': True}]
    return s, seats, []


def room_fuera():
    """El jardín de la entrada: aquí está quien no está en la oficina."""
    s = Scene('fuera', 10, 12.5, 66)
    grass(s, 0, 0, s.w, s.h)
    path(s, 0, 150, s.w, 178)
    path(s, 150, 178, 178, s.h)
    tree(s, 34, 60, 17)
    tree(s, 206, 70, 16)
    tree(s, 120, 40, 12)
    tree(s, 60, 276, 14)
    tree(s, 214, 250, 13)
    bench(s, 60, 110)
    bench(s, 150, 110)
    streetlamp(s, 126, 148)
    streetlamp(s, 200, 232)
    flowers(s, 14, 104, CORAL)
    flowers(s, 176, 34, YELLOW)
    flowers(s, 100, 250, MAGENTA)
    flowers(s, 20, 220, WHITE)
    seats = [{'x': 24 + i * 32, 'y': 172, 'front': True} for i in range(7)]
    seats += [{'x': 40 + i * 32, 'y': 214, 'front': True} for i in range(4)]
    seats += [{'x': 80, 'y': 124, 'front': True}, {'x': 170, 'y': 124, 'front': True}, {'x': 30, 'y': 262, 'front': True}, {'x': 110, 'y': 286, 'front': True}]
    return s, seats, []


def plan_background():
    """El piso continuo de la oficina: pasillos, la sala de estar, la entrada y la pared de vidrio al jardín."""
    s = Scene('plano', 40, 22.5, 77)
    floor = (248, 238, 220, 255)
    s.rect(0, 0, s.w, s.h, floor)
    for y in range(0, s.h, 24):
        s.rect(0, y, 720, 1, shade(floor, 0.97))
    for x in range(0, 720, 24):
        s.rect(x, 0, 1, s.h, shade(floor, 0.97))
    grass(s, 720, 0, s.w, s.h)
    # Borde del edificio y pared de vidrio con puerta al jardín.
    s.rect(0, 0, 720, 4, WALL_CAP)
    s.rect(0, 0, 4, s.h, WALL_CAP)
    s.rect(0, s.h - 4, 720, 4, WALL_CAP)
    s.rect(714, 0, 6, s.h, WALL_CAP)
    for y in range(8, s.h - 8, 40):
        s.rect(715, y, 4, 30, (190, 226, 244, 255))
    s.rect(714, 150, 6, 30, floor)
    s.rect(330, s.h - 4, 44, 4, (190, 226, 244, 255))
    rug(s, 334, s.h - 22, 36, 14, (120, 196, 214, 255), WHITE)
    # Sala de estar.
    rug(s, 330, 384, 150, 96, (250, 214, 206, 255), WHITE)
    sofa(s, 352, 366, 60, CORAL)
    sofa(s, 420, 366, 44, (120, 196, 214, 255))
    s.box(376, 420, 54, 22, DESK_TOP)
    s.rect(377, 421, 52, 2, WHITE)
    s.box(386, 425, 8, 6, YELLOW)
    s.box(404, 426, 14, 9, METAL_LIGHT)
    stool(s, 350, 436, YELLOW)
    stool(s, 456, 436, GREEN)
    plant(s, 322, 390, big=True)
    plant(s, 492, 390, big=True)
    # Mesa de ping-pong y cocina.
    s.rect(548, 426, 92, 3, (0, 0, 0, 30))
    s.box(544, 378, 100, 48, (84, 170, 140, 255))
    s.rect(546, 401, 96, 1, WHITE)
    s.rect(593, 376, 2, 52, WHITE)
    s.rect(545, 379, 98, 1, WHITE)
    s.rect(545, 424, 98, 1, WHITE)
    coffee_counter(s, 548, 476, 60)
    water_cooler(s, 630, 498)
    plant(s, 692, 512, big=True)
    plant(s, 20, 500, big=True)
    plant(s, 438, 300)
    bookshelf(s, 290, 488, 44, 26)
    bench(s, 262, 300, 44)
    return s


# Salas que de noche y vacías se dibujan con la luz apagada.
UNLIT = {'juntas', 'foco', 'produccion'}
ROOMS = [room_central, room_juntas, room_foco, room_produccion, room_permiso, room_fuera]


def darken(img, tint=(0.34, 0.40, 0.66)):
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if a:
                px[x, y] = (int(r * tint[0]) + 6, int(g * tint[1]) + 8, int(b * tint[2]) + 18, a)
    return img


def apply_glows(img, day, glows):
    """Halos de luz: dentro del halo vuelve el color de día, entibiado, en escalones y con el borde punteado."""
    px, src = img.load(), day.load()
    for gx, gy, radius, color, strength in glows:
        for y in range(max(0, gy - radius), min(img.height, gy + radius + 1)):
            for x in range(max(0, gx - radius), min(img.width, gx + radius + 1)):
                r, g, b, a = px[x, y]
                if not a:
                    continue
                dist = math.hypot(x - gx, (y - gy) * 1.25) / radius
                if dist >= 1:
                    continue
                level = 3 - min(2, int(dist * 3))
                if level == 1 and (x + y) % 2:
                    continue
                k = strength * level / 3
                dr, dg, db, _ = src[x, y]
                lit = (dr * color[0] / 255, dg * color[1] / 255, db * color[2] / 255)
                px[x, y] = (int(r + (lit[0] - r) * k), int(g + (lit[1] - g) * k), int(b + (lit[2] - b) * k), a)
    return img


def render(build):
    s, seats, _ = build()
    out = {}
    out['dia'] = (s.base.copy(), s.front.copy())
    base, front = darken(s.base.copy()), darken(s.front.copy())
    dark_base, dark_front = base.copy(), front.copy()
    apply_glows(base, s.base, s.glows)
    apply_glows(front, s.front, s.glows)
    for layer, fn, always in s.lights:
        fn(ImageDraw.Draw(front if layer is s.front else base))
        if always:
            fn(ImageDraw.Draw(dark_front if layer is s.front else dark_base))
    out['noche'] = (base, front)
    if s.name in UNLIT:
        out['oscuro'] = (dark_base, dark_front)
    return s, seats, out


def save(img, path):
    img.save(path, optimize=True)


def main():
    os.makedirs(OUT, exist_ok=True)
    layout = {}
    for build in ROOMS:
        s, seats, out = render(build)
        for light, (base, front) in out.items():
            save(base, os.path.join(OUT, f'{s.name}-{light}.png'))
            save(front, os.path.join(OUT, f'{s.name}-{light}-frente.png'))
        layout[s.name] = {'width': s.w, 'height': s.h, 'seats': seats}
    with open(os.path.join(OUT, 'puestos.json'), 'w') as fh:
        json.dump(layout, fh, indent=1)
        fh.write('\n')
    plan = plan_background()
    save(plan.base, os.path.join(OUT, 'plano-dia.png'))
    night = darken(plan.base.copy())
    save(night, os.path.join(OUT, 'plano-noche.png'))
    if '--hoja' in sys.argv:
        spots = {'central': (36, 40), 'juntas': (456, 40), 'foco': (456, 218), 'produccion': (36, 340), 'fuera': (720, 0), 'permiso': (720, 300)}
        sheet = Image.new('RGBA', (960, 1090), (30, 30, 40, 255))
        for row, light in enumerate(['dia', 'noche']):
            sheet.alpha_composite(Image.open(os.path.join(OUT, f'plano-{light}.png')), (0, row * 550))
            for name, (x, y) in spots.items():
                for suffix in ('', '-frente'):
                    sheet.alpha_composite(Image.open(os.path.join(OUT, f'{name}-{light}{suffix}.png')), (x, y + row * 550))
        sheet.resize((sheet.width * 2, sheet.height * 2), Image.NEAREST).save('/tmp/look/office.png')


if __name__ == '__main__':
    main()
