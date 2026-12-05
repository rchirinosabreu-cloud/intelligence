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
INK = (43, 34, 51, 255)
WALL_CAP = (59, 51, 80, 255)
WALL_CAP_LIGHT = (84, 74, 110, 255)
WALL_FACE = (240, 229, 208, 255)
WALL_FACE_SHADE = (224, 209, 184, 255)
BASEBOARD = (176, 144, 112, 255)
WOOD = [(222, 170, 112, 255), (214, 160, 102, 255), (228, 178, 122, 255)]
WOOD_SEAM = (186, 132, 82, 255)
DESK_TOP = (240, 214, 172, 255)
DESK_TOP_LIGHT = (250, 230, 196, 255)
DESK_FACE = (190, 146, 100, 255)
DESK_FACE_DARK = (160, 118, 78, 255)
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
        self.w, self.h = tiles_w * T, tiles_h * T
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

    def box(self, x, y, w, h, fill, ink=INK):
        """Rectángulo con contorno y esquinas recortadas, como los avatares."""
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

def floor_wood(s, x0, y0, x1, y1):
    for row, y in enumerate(range(y0, y1, 8)):
        tone = WOOD[row % 3]
        s.rect(x0, y, x1 - x0, min(8, y1 - y), tone)
        s.rect(x0, y, x1 - x0, 1, WOOD_SEAM if row else tone)
        offset = (row * 19) % 40
        for x in range(x0 + offset, x1, 40):
            s.rect(x, y, 1, min(8, y1 - y), WOOD_SEAM)
        for _ in range(max(1, (x1 - x0) // 60)):
            gx = s.rng.randrange(x0, max(x0 + 1, x1 - 6))
            s.rect(gx, y + 3 + s.rng.randrange(3), s.rng.randrange(3, 7), 1, shade(tone, 0.95))


def floor_carpet(s, x0, y0, x1, y1, color):
    s.rect(x0, y0, x1 - x0, y1 - y0, color)
    dark, light = shade(color, 0.93), shade(color, 1.06)
    for y in range(y0, y1):
        for x in range(x0, x1):
            if (x + y * 3) % 7 == 0:
                s.px(x, y, dark)
            elif (x * 5 + y) % 11 == 0:
                s.px(x, y, light)


def floor_concrete(s, x0, y0, x1, y1, color=(118, 122, 136, 255)):
    s.rect(x0, y0, x1 - x0, y1 - y0, color)
    for y in range(y0, y1, T):
        s.rect(x0, y, x1 - x0, 1, shade(color, 0.9))
    for x in range(x0, x1, T):
        s.rect(x, y0, 1, y1 - y0, shade(color, 0.9))
    for _ in range((x1 - x0) * (y1 - y0) // 90):
        s.px(s.rng.randrange(x0, x1), s.rng.randrange(y0, y1), shade(color, s.rng.choice([0.92, 1.07])))


def walls(s, face=WALL_FACE, top=30, door=None):
    """Pared de fondo con zócalo, muros laterales y muro de abajo con puerta opcional (x, ancho)."""
    w, h = s.w, s.h
    s.rect(0, 0, w, top, face)
    s.rect(0, top - 9, w, 5, WALL_FACE_SHADE if face == WALL_FACE else shade(face, 0.93))
    s.rect(0, top - 4, w, 4, BASEBOARD)
    s.rect(0, top - 4, w, 1, shade(BASEBOARD, 0.8))
    s.rect(0, top, w, 2, (0, 0, 0, 40))
    s.rect(0, 0, w, 5, WALL_CAP)
    s.rect(0, 4, w, 1, WALL_CAP_LIGHT)
    for x in (0, w - 5):
        s.rect(x, 0, 5, h, WALL_CAP)
    s.rect(4, 5, 1, h - 10, WALL_CAP_LIGHT)
    s.rect(w - 5, 5, 1, h - 10, WALL_CAP_LIGHT)
    s.rect(0, h - 5, w, 5, WALL_CAP)
    s.rect(5, h - 5, w - 10, 1, WALL_CAP_LIGHT)
    if door:
        dx, dw = door
        s.rect(dx, h - 5, dw, 5, (150, 108, 70, 255))
        s.rect(dx, h - 5, 1, 5, INK)
        s.rect(dx + dw - 1, h - 5, 1, 5, INK)
        s.rect(dx + 3, h - 12, dw - 6, 6, (88, 96, 112, 255))
        s.rect(dx + 4, h - 11, dw - 8, 4, (110, 118, 134, 255))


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
    base = (126, 196, 112, 255)
    s.rect(x0, y0, x1 - x0, y1 - y0, base)
    for _ in range((x1 - x0) * (y1 - y0) // 28):
        x, y = s.rng.randrange(x0, x1), s.rng.randrange(y0, y1)
        c = s.rng.choice([shade(base, 0.9), shade(base, 1.08), shade(base, 0.84)])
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
    s.box(x, y, w, 8, (176, 124, 80, 255))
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
    floor_wood(s, 5, 30, s.w - 5, s.h - 5)
    walls(s, door=(s.w // 2 - 14, 28))
    for x in (22, 110, 244, 332):
        window(s, x)
    whiteboard(s, 166, 7, 52, 17)
    clock(s, 70)
    frame_art(s, 290, 9, 16, 12, [CORAL, YELLOW, CYAN])
    bookshelf(s, 8, 4, 12, 26)
    rug(s, 150, 208, 84, 20, (64, 150, 170, 255), (240, 229, 208, 255))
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
    s = Scene('juntas', 9, 5, 22)
    floor_carpet(s, 5, 30, s.w - 5, s.h - 5, (92, 132, 168, 255))
    walls(s, face=(232, 236, 240, 255), door=(18, 26))
    tv(s, s.w // 2 - 22)
    frame_art(s, 18, 9, 16, 12, [CYAN, GREEN, YELLOW])
    frame_art(s, s.w - 34, 9, 16, 12, [CORAL, MAGENTA, YELLOW])
    tx, ty, tw = 44, 58, 128
    seats = [{'x': tx + 20 + i * 29, 'y': ty + 10} for i in range(4)]
    meeting_table(s, tx, ty, tw)
    for i in range(4):
        seats.append({'x': tx + 20 + i * 29, 'y': ty + 52, 'front': True})
    seats.append({'x': tx - 16, 'y': ty + 34, 'front': True})
    seats.append({'x': tx + tw + 16, 'y': ty + 34, 'front': True})
    s.on('base')
    plant(s, 16, 60)
    plant(s, s.w - 16, 60)
    return s, seats, []


def room_foco():
    s = Scene('foco', 9, 5, 33)
    floor_carpet(s, 5, 30, s.w - 5, s.h - 5, (70, 126, 118, 255))
    walls(s, face=(226, 232, 226, 255), door=(s.w - 46, 26))
    window(s, 20)
    window(s, s.w - 52)
    frame_art(s, s.w // 2 - 20, 8, 40, 14, [GREEN, CYAN, (226, 232, 226, 255), YELLOW, GREEN])
    seats = []
    for row in range(2):
        for col in range(3):
            x = 22 + col * 62
            y = 50 + row * 36
            partition(s, x - 3, y - 14, 52, [(60, 98, 112, 255), (88, 78, 120, 255), (112, 84, 72, 255)][col])
            desk(s, x, y, 46, lamp=True, color=(232, 222, 204, 255))
            seats.append({'x': x + 23, 'y': y + 8})
    return s, seats, []


def room_produccion():
    s = Scene('produccion', 9, 5, 44)
    floor_concrete(s, 5, 30, s.w - 5, s.h - 5)
    walls(s, face=(70, 72, 90, 255), door=(18, 26))
    # Ciclorama: el papel baja de la pared y sigue por el piso.
    cx, cw = 58, 100
    s.box(cx - 3, 5, cw + 6, 5, METAL)
    s.rect(cx, 9, cw, 22, CORAL)
    s.rect(cx, 9, cw, 3, shade(CORAL, 1.12))
    s.d.polygon([(cx, 30), (cx + cw - 1, 30), (cx + cw + 9, 84), (cx - 10, 84)], fill=shade(CORAL, 0.94))
    s.d.line([(cx, 30), (cx - 10, 84)], fill=shade(CORAL, 0.7))
    s.d.line([(cx + cw - 1, 30), (cx + cw + 9, 84)], fill=shade(CORAL, 0.7))
    s.rect(cx - 10, 84, cw + 20, 1, shade(CORAL, 0.7))
    for x in (cx + 22, cx + 52, cx + 82):
        s.rect(x - 4, 74, 8, 1, WHITE)
        s.rect(x, 71, 1, 7, WHITE)
    softbox(s, 30, 92)
    softbox(s, s.w - 30, 92, flip=True)
    s.on('front')
    camera(s, cx + cw // 2, 116)
    s.on('base')
    stool(s, 28, 108, CYAN)
    s.box(s.w - 46, 96, 30, 16, (46, 48, 62, 255))
    s.rect(s.w - 44, 98, 26, 3, (78, 82, 100, 255))
    s.rect(s.w - 42, 104, 6, 5, YELLOW)
    s.rect(s.w - 33, 104, 6, 5, METAL)
    seats = [{'x': cx + 22, 'y': 80}, {'x': cx + 52, 'y': 80}, {'x': cx + 82, 'y': 80},
             {'x': cx + 14, 'y': 112, 'front': True}, {'x': cx + 88, 'y': 112, 'front': True}, {'x': 28, 'y': 112, 'front': True}]
    return s, seats, []


def room_permiso():
    s = Scene('permiso', 7, 5, 55)
    sand = (244, 224, 172, 255)
    s.rect(0, 0, s.w, s.h, sand)
    for _ in range(s.w * s.h // 26):
        s.px(s.rng.randrange(s.w), s.rng.randrange(30, s.h), s.rng.choice([shade(sand, 0.93), shade(sand, 1.04), shade(sand, 0.88)]))
    sea = (64, 178, 214, 255)
    s.rect(0, 0, s.w, 24, sea)
    s.rect(0, 0, s.w, 8, shade(sea, 0.86))
    for y, off in ((11, 0), (17, 9)):
        for x in range(off, s.w, 22):
            s.rect(x, y, 9, 1, (190, 232, 244, 255))
    for x in range(0, s.w, 6):
        s.rect(x, 24 + (x // 6) % 2, 6, 3, WHITE)
    s.rect(0, 27, s.w, 2, shade(sand, 0.9))
    s.d.rectangle([0, 0, s.w - 1, s.h - 1], outline=shade(sand, 0.72))
    umbrella(s, 40, 76, CORAL)
    lounger(s, 50, 78, CYAN)
    umbrella(s, 126, 70, YELLOW)
    lounger(s, 96, 96, CORAL)
    palm(s, 150, 112)
    # Maleta y balón: se fue de viaje.
    s.box(12, 98, 14, 12, MAGENTA)
    s.rect(16, 95, 6, 3, INK)
    s.rect(13, 103, 12, 1, shade(MAGENTA, 0.7))
    s.d.ellipse([84, 44, 94, 54], fill=INK)
    s.d.ellipse([85, 45, 93, 53], fill=WHITE)
    s.d.pieslice([85, 45, 93, 53], 0, 120, fill=CORAL)
    s.d.pieslice([85, 45, 93, 53], 180, 300, fill=CYAN)
    seats = [{'x': 24, 'y': 70, 'front': True}, {'x': 76, 'y': 74, 'front': True}, {'x': 110, 'y': 60, 'front': True},
             {'x': 36, 'y': 112, 'front': True}, {'x': 78, 'y': 114, 'front': True}, {'x': 122, 'y': 112, 'front': True}]
    return s, seats, []


def room_fuera():
    s = Scene('fuera', 9, 5, 66)
    grass(s, 0, 0, s.w, s.h)
    path(s, 0, 70, s.w, 96)
    path(s, 96, 0, 122, 70)
    # La entrada de la oficina, arriba: de ahí sale el camino.
    s.box(84, 0, 50, 14, WALL_CAP)
    s.rect(98, 2, 22, 12, (150, 108, 70, 255))
    s.rect(108, 2, 1, 12, INK)
    s.rect(100, 4, 6, 5, (150, 214, 240, 255))
    s.rect(111, 4, 6, 5, (150, 214, 240, 255))

    def door(d):
        d.rectangle([100, 4, 105, 8], fill=(255, 226, 150, 255))
        d.rectangle([111, 4, 116, 8], fill=(255, 226, 150, 255))
    s.light(door)
    tree(s, 24, 46)
    tree(s, 190, 50, 16)
    tree(s, 60, 28, 11)
    bench(s, 140, 50)
    streetlamp(s, 80, 68)
    streetlamp(s, 172, 116)
    flowers(s, 12, 60, CORAL)
    flowers(s, 150, 30, YELLOW)
    flowers(s, 200, 104, MAGENTA)
    flowers(s, 44, 106, WHITE)
    s.d.rectangle([0, 0, s.w - 1, s.h - 1], outline=(86, 150, 84, 255))
    seats = [{'x': 18 + i * 26, 'y': 92, 'front': True} for i in range(8)]
    seats += [{'x': 30 + i * 28, 'y': 116, 'front': True} for i in range(5)]
    seats += [{'x': 150, 'y': 64, 'front': True}, {'x': 170, 'y': 64, 'front': True}]
    return s, seats, []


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
    if '--hoja' in sys.argv:
        sheet = Image.new('RGBA', (600 * 2 + 30, 370 * 2), (30, 30, 40, 255))
        for col, light in enumerate(['dia', 'noche']):
            spots = {'central': (0, 0), 'juntas': (384, 0), 'foco': (384, 120), 'produccion': (0, 240), 'permiso': (216, 240), 'fuera': (384, 240)}
            for name, (x, y) in spots.items():
                for suffix in ('', '-frente'):
                    im = Image.open(os.path.join(OUT, f'{name}-{light}{suffix}.png'))
                    sheet.alpha_composite(im, (x + col * 630, y))
        sheet.resize((sheet.width * 2, sheet.height * 2), Image.NEAREST).save('/tmp/look/office.png')


if __name__ == '__main__':
    main()
