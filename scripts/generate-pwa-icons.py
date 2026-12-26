#!/usr/bin/env python3
"""Generate PWA PNG icons from the Ramnagar Eats mark.

Uses only Pillow so it works in this project's local tooling.
Draws the same R + cloche mark as public/logo-mark.svg in the 512 viewbox.
"""

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "apps" / "customer-web" / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

SS = 4  # supersampling factor


def gradient(size: int) -> Image.Image:
    stops = [(0.0, (255, 194, 102)), (0.45, (255, 122, 24)), (1.0, (217, 56, 10))]
    image = Image.new("RGB", (size, size))
    pixels = image.load()
    for y in range(size):
        t = y / max(1, size - 1)
        for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
            if p0 <= t <= p1:
                local = (t - p0) / (p1 - p0)
                color = tuple(round(a + (b - a) * local) for a, b in zip(c0, c1))
                break
        else:
            color = stops[-1][1]
        for x in range(size):
            pixels[x, y] = color
    return image


def thick_line(draw: ImageDraw.ImageDraw, points, width, fill):
    draw.line(points, fill=fill, width=width, joint="curve")
    r = width / 2
    for x, y in (points[0], points[-1]):
        draw.ellipse((x - r, y - r, x + r, y + r), fill=fill)


def draw_mark(draw: ImageDraw.ImageDraw, scale: float, size: int):
    """Draw the white mark at its original 512 coordinates times scale, centered."""
    s = size / 512.0
    c = size / 2

    def pt(x, y):
        return (c + (x - 256) * scale * s, c + (y - 256) * scale * s)

    def w(value):
        return max(1, round(value * scale * s))

    white = (255, 255, 255, 255)

    # R stem, loop, leg, crossbar, and speed lines.
    thick_line(draw, [pt(208, 384), pt(208, 198)], w(54), white)
    # Loop: 3/4 circle centered at (312, 198), radius 104, from left to bottom.
    cx, cy, r = 312, 198, 104
    bbox = (*pt(cx - r, cy - r), *pt(cx + r, cy + r))
    draw.arc(bbox, start=180, end=450, fill=white, width=w(54))
    for px, py in ((cx - r, cy), (cx, cy + r)):
        rad = w(54) / 2
        x, y = pt(px, py)
        draw.ellipse((x - rad, y - rad, x + rad, y + rad), fill=white)
    thick_line(draw, [pt(372, 262), pt(446, 380)], w(54), white)
    thick_line(draw, [pt(208, 262), pt(432, 262)], w(30), white)
    thick_line(draw, [pt(56, 324), pt(161, 324)], w(24), white)
    thick_line(draw, [pt(56, 366), pt(125, 366)], w(24), white)
    thick_line(draw, [pt(56, 408), pt(89, 408)], w(24), white)

    # Cloche dome and knob inside the R counter.
    bx0, by0 = pt(272, 213)
    bx1, by1 = pt(352, 281)
    draw.pieslice((bx0, by0, bx1, by1), start=180, end=360, fill=white)
    kx, ky = pt(312, 211)
    kr = 12 * scale * s
    draw.ellipse((kx - kr, ky - kr, kx + kr, ky + kr), fill=white)


def make_icon(size: int, scale: float, rounded: bool, filename: str):
    canvas = size * SS
    background = gradient(canvas).convert("RGBA")
    if rounded:
        mask = Image.new("L", (canvas, canvas), 0)
        md = ImageDraw.Draw(mask)
        radius = round(116 / 512 * canvas)
        md.rounded_rectangle((0, 0, canvas - 1, canvas - 1), radius=radius, fill=255)
        background.putalpha(mask)
    draw = ImageDraw.Draw(background)
    draw_mark(draw, scale, canvas)
    result = background.resize((size, size), Image.LANCZOS)
    result.save(OUT / filename, "PNG", optimize=True)
    print(f"wrote {filename} ({size}x{size})")


# Rounded "any" icons match the app logo tile. Maskable icons are full-bleed
# with the mark smaller so it stays inside the central safe zone.
make_icon(192, 0.88, True, "icon-192.png")
make_icon(512, 0.88, True, "icon-512.png")
make_icon(192, 0.66, False, "icon-maskable-192.png")
make_icon(512, 0.66, False, "icon-maskable-512.png")
make_icon(180, 0.82, False, "apple-touch-icon.png")
