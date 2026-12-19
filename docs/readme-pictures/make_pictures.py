#!/usr/bin/env python3
"""Draw the pictures in the root README, each as a light and a dark SVG.

Run it from the repository root:

    python3 docs/readme-pictures/make_pictures.py

It writes eighteen files beside itself and needs nothing but Python 3.
The same words and numbers always give the same bytes, so a picture only
changes when what it says, or how it is drawn, changes.

Every number below is also written in the root README. Change both.
"""

import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
W = 840  # the README column is 838 wide on a desktop

# ---------------------------------------------------------------------------
# The words and numbers, all in one place
# ---------------------------------------------------------------------------

STEPS = [
    ("1 · Films", ["drop in up to", "four X-rays"]),
    ("2 · Find", ["every vertebra", "outlined and named"]),
    ("3 · 3D", ["one fitted spine,", "with measurements"]),
    ("4 · Place", ["screws and rods, then", "tried under load"]),
]
STEP_LEVELS = ["T1", "T6", "T12", "L5"]  # the names shown on the Find film
STEP_ANGLE = "40° ± 4°"

PROBLEM = [
    # (big number, word after it, caption lines, little drawing)
    ("18° → 6°", "", ["the same upper back,", "on the side X-ray", "and in true 3D"], "two-angles"),
    ("10°", "", ["how far a curve", "must change to be", "95% sure it is real"], "one-angle"),
    ("10", "vertebrae", ["how far apart", "32 surgeons chose", "to start the rods"], "span"),
    ("3.5°–4.7°", "", ["how far a research", "simulator landed from", "10 real operations"], "miss"),
    ("69%", "", ["of 399 AO Spine", "members want", '"prediction', 'algorithms" studied'], "meter"),
]

ATTEMPTS_TITLE = "Each attempt on the same 112 test films"
ATTEMPTS = [("hb", "Hand-built search"), ("mn", "Main network"), ("fp", "Full pipeline")]
ATTEMPTS_SHIPS = "ships"
ATTEMPT_PANELS = [
    # (first line, quiet second line, values in the order above, the whole or None)
    ("Vertebrae found,", "of 1,904", [1067, 1738, 1768], 1904),
    ("Outlines drawn on nothing", "fewer is better", [950, 140, 136], None),
    ("Films with all 17 in order,", "of 112", [0, 19, 44], 112),
]

PIPELINE_TITLE = "What ships"
PIPELINE = [
    ("Main network", ["2,625,987 weights", "finds each vertebra"]),
    ("Framing", ["crops to the spine", "and reads again"]),
    ("Chain", ["keeps up to 17 and", "names them T1 to L5"]),
    ("Corner network", ["93,812 weights", "nudges each corner"]),
]

FULL_LENGTH_TITLE = "On 62 full-length films: vertebrae found, of 1,054"
FULL_LENGTH_WHOLE = 1054
FULL_LENGTH = [
    ("hb", "Hand-built search", 766),
    ("mn", "Main network alone", 726),
    ("mnf", "Main network with framing", 935),
    ("fp", "Full pipeline", 953),
]

LEARNING_TITLE = "The main network learning: vertebrae found on 48 held-back films, of 816"
LEARNING_X_TITLE = "Passes over the training films"
LEARNING_PASSES = list(range(5, 121, 5))
LEARNING_FOUND = [616, 626, 733, 752, 759, 759, 758, 759, 772, 759, 790, 783,
                  783, 792, 773, 775, 778, 787, 779, 781, 784, 786, 784, 785]
LEARNING_KEPT = 90
LEARNING_KEPT_WORDS = "pass 90, the one kept"
LEARNING_ALL = 816
LEARNING_ALL_WORDS = "all 816"
LEARNING_FLOOR = 600

SPLIT_TITLE = "609 labelled front films"
SPLIT = [
    ("teach", 433, ["teach the main network"]),
    ("held", 48, ["held back to choose the", "pass and the threshold"]),
    ("scored", 112, ["scored: children with no", "film in training"]),
    ("left", 16, ["left out: the child also", "has a film in training"]),
]
SPLIT_GROUPS = [("481 training films", 0, 2), ("128 test films", 2, 4)]

ARCH_TAB = "Inside your browser tab"
ARCH_LAYERS = [
    ("What you see and click", "TypeScript, React, three.js"),
    ("Background workers", ""),
    ("The engine", "Rust, compiled to WebAssembly"),
]
ARCH_CLI = "The command line"
ARCH_CLI_COMMAND = "cargo spine"
ARCH_CLI_WORDS = ["the same Rust,", "run directly"]
ARCH_LINK = ["same code,", "same answers"]

SOURCES_TITLE = "What the reading was about"
SOURCES_CENTRE = ["published", "sources"]
SOURCES = [
    ("Loads in everyday life", 21),
    ("Pedicle and screw sizes", 18),
    ("Curve names, rod start and stop", 14),
    ("How much a screw or hook holds", 14),
    ("How stiff a spine is", 11),
    ("Checks on a placement", 9),
    ("Rod metal, thickness and bend", 8),
    ("What rods are made of", 5),
    ("How many screws, and hooks", 3),
    ("Wear over many cycles", 3),
]

# ---------------------------------------------------------------------------
# Colours. One table for each GitHub theme. The page behind is #ffffff or
# #0d1117; every picture leaves it showing and draws its own cards.
# ---------------------------------------------------------------------------

THEMES = {
    "light": {
        "ink": "#1f2328",
        "ink2": "#59636e",
        "card": "#f7f8fa",
        "edge": "#e1e5ea",
        "pane": "#ffffff",  # the glass panels inside the browser window
        "chrome": "#eceff3",
        "knob": "#cfd6de",
        "grid": "#e6e9ee",
        "axis": "#c4ccd5",
        "track": "#e9ecf0",
        "faint": 0.42,  # opacity of drawing that sits back
        "glow": "#dbe6f6",
        "film_edge": 0.14,
        "look": "#f5a524",
        "blue": "#0a7cff",
        "pink": "#ff3d8f",
        "bone_hi": "#faf8f4",
        "bone": "#ece7df",
        "bone_lo": "#cbc1b2",
        "bone_edge": "#b3a794",
        "shadow": 0.22,
        "metal": "#6e7781",
        "term": "#1f2328",
        "term_text": "#f0f6fc",
        "term_dim": "#9198a1",
        # what each attempt is, the same in every chart
        "series": {"hb": "#6e7781", "mn": "#0a7cff", "mnf": "#eb6834", "fp": "#ff3d8f"},
        # the four parts of the 609 films; the left-out part sits back in grey
        "split": {"teach": "#0a7cff", "held": "#1baf7a", "scored": "#6250d6", "left": "#b1bac4"},
        # the reading, by size: biggest first
        "ramp": ["#0d366b", "#184f95", "#256abf", "#3987e5", "#6da7ec"],
    },
    "dark": {
        "ink": "#f0f6fc",
        "ink2": "#9198a1",
        "card": "#151b23",
        "edge": "#2a313c",
        "pane": "#1b222c",
        "chrome": "#10151c",
        "knob": "#3d444d",
        "grid": "#242b35",
        "axis": "#3d444d",
        "track": "#262d37",
        "faint": 0.5,
        "glow": "#1c3150",
        "film_edge": 0.16,
        "look": "#f5a524",
        "blue": "#0a7cff",
        "pink": "#ff3d8f",
        "bone_hi": "#f4f1ec",
        "bone": "#e2dcd2",
        "bone_lo": "#b4a998",
        "bone_edge": "#8f8473",
        "shadow": 0.5,
        "metal": "#8b949e",
        "term": "#010409",
        "term_text": "#f0f6fc",
        "term_dim": "#9198a1",
        "series": {"hb": "#8b949e", "mn": "#0a7cff", "mnf": "#d95926", "fp": "#fa378b"},
        "split": {"teach": "#0a7cff", "held": "#199e70", "scored": "#9085e9", "left": "#4b545f"},
        "ramp": ["#b7d3f6", "#86b6ef", "#5598e7", "#2a78d6", "#1c5cab"],
    },
}

SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif'
MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"

# One family: the same corner, gap and type everywhere.
R = 14  # card corner
GAP = 12  # between cards
PAD = 16  # inside a card
TITLE_Y = 18  # baseline of a picture's title
TOP = 34  # where cards start under a title

# ---------------------------------------------------------------------------
# A small SVG writer
# ---------------------------------------------------------------------------


def num(v):
    """A coordinate, written short and always the same way."""
    if isinstance(v, str):
        return v
    v = round(v, 2)
    if v == 0:
        return "0"
    if v == int(v):
        return str(int(v))
    return f"{v:.2f}".rstrip("0").rstrip(".")


def wide(s, size):
    """How wide words can be in a wide face. Text is never fitted tighter than this."""
    return len(s) * 0.54 * size


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def attrs(a):
    out = []
    for k, v in a.items():
        if v is None:
            continue
        out.append(f'{k.replace("_", "-")}="{esc(num(v))}"')
    return " ".join(out)


class Picture:
    def __init__(self, name, mode, height, title, desc):
        self.name, self.mode, self.h = name, mode, height
        self.t = THEMES[mode]
        self.title, self.desc = title, desc
        self.defs, self.body = [], []

    def id(self, key):
        return f"{self.name}-{self.mode}-{key}"

    def define(self, key, make):
        """Add a gradient or clip once, and give back its id."""
        gid = self.id(key)
        if not any(f'id="{gid}"' in d for d in self.defs):
            self.defs.append(make(gid))
        return gid

    def el(self, tag, content=None, **a):
        s = f"<{tag} {attrs(a)}"
        s += "/>" if content is None else f">{content}</{tag}>"
        self.body.append(s)

    def raw(self, s):
        self.body.append(s)

    def text(self, x, y, s, size=13, fill=None, weight=None, anchor=None, mono=False, opacity=None):
        self.el("text", esc(s), **{"class": "m" if mono else "s"}, x=x, y=y, font_size=size,
                font_weight=weight, text_anchor=anchor, fill=fill or self.t["ink"], opacity=opacity)

    def render(self):
        t = esc(self.title)
        d = esc(self.desc)
        head = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {num(self.h)}" '
                f'role="img" aria-labelledby="{self.id("title")} {self.id("desc")}">\n'
                f'<title id="{self.id("title")}">{t}</title>\n'
                f'<desc id="{self.id("desc")}">{d}</desc>\n'
                f"<style>.s{{font-family:{SANS}}}.m{{font-family:{MONO}}}</style>\n")
        defs = "<defs>\n" + "\n".join(self.defs) + "\n</defs>\n" if self.defs else ""
        return head + defs + "\n".join(self.body) + "\n</svg>\n"


# ---------------------------------------------------------------------------
# Shared drawing
# ---------------------------------------------------------------------------


def card(p, x, y, w, h):
    p.el("rect", **{"class": "card"}, x=x + 0.5, y=y + 0.5, width=w - 1, height=h - 1, rx=R,
         fill=p.t["card"], stroke=p.t["edge"])


def title(p, s):
    p.text(0, TITLE_Y, s, size=16, weight=600)


def chevron(p, cx, cy):
    p.el("path", d=f"M{num(cx - 3)} {num(cy - 6)}L{num(cx + 3)} {num(cy)}L{num(cx - 3)} {num(cy + 6)}",
         fill="none", stroke=p.t["ink2"], stroke_width=1.5, stroke_linecap="round",
         stroke_linejoin="round", opacity=0.6)


def glow(p, cx, cy, rx, ry):
    c = p.t["glow"]
    gid = p.define("glow", lambda i: f'<radialGradient id="{i}"><stop offset="0" stop-color="{c}"/>'
                                     f'<stop offset="0.55" stop-color="{c}" stop-opacity="0.6"/>'
                                     f'<stop offset="1" stop-color="{c}" stop-opacity="0"/></radialGradient>')
    p.el("ellipse", cx=cx, cy=cy, rx=rx, ry=ry, fill=f"url(#{gid})")


def film(p, x, y, w, h, r=8):
    """A dark film tile with its lit inner edge."""
    p.el("rect", x=x, y=y, width=w, height=h, rx=r, fill="#000000")
    p.el("rect", x=x + 0.5, y=y + 0.5, width=w - 1, height=h - 1, rx=r - 0.5, fill="none",
         stroke="#ffffff", stroke_opacity=p.t["film_edge"])


def product_mark(p, x, y):
    """Three short bars, the middle one set to the left and pink. 20 across."""
    for i, dx in enumerate((0, -1.5, 0)):
        bx, by = x + 5.5 + dx, y + 3.25 + i * 5.5
        if i == 1:
            p.el("rect", x=bx, y=by, width=9, height=3.5, rx=1.25, fill=p.t["pink"], stroke=p.t["pink"])
        else:
            p.el("rect", x=bx, y=by, width=9, height=3.5, rx=1.25, fill="none", stroke=p.t["ink"])


def hbar(x, y, length, thick, r=4):
    """A bar from a square baseline to a rounded data end."""
    if length <= 0:
        return None
    r = min(r, length / 2, thick / 2)
    x1 = x + length
    return (f"M{num(x)} {num(y)}H{num(x1 - r)}A{num(r)} {num(r)} 0 0 1 {num(x1)} {num(y + r)}"
            f"V{num(y + thick - r)}A{num(r)} {num(r)} 0 0 1 {num(x1 - r)} {num(y + thick)}H{num(x)}Z")


def smooth(points):
    """A smooth path through points (Catmull-Rom, written as cubic curves)."""
    d = f"M{num(points[0][0])} {num(points[0][1])}"
    for i in range(len(points) - 1):
        p0 = points[max(i - 1, 0)]
        p1, p2 = points[i], points[i + 1]
        p3 = points[min(i + 2, len(points) - 1)]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        d += f"C{num(c1[0])} {num(c1[1])} {num(c2[0])} {num(c2[1])} {num(p2[0])} {num(p2[1])}"
    return d


# The spine every scene draws: T1 to L5, a gentle S. The upper curve runs
# from T5 to T11 and bends to the right; the lower one bends back. The bend is
# sized so the end plates of T5 and T11 meet at 40 degrees, the angle the 3D
# scene labels.
LEVELS = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12",
          "L1", "L2", "L3", "L4", "L5"]
UPPER_END, LOWER_END = 4, 10  # T5 and T11
COBB = 40


def spine(top, pitch, xc, w0, w1, h0, h1, lean=1.0):
    """Each vertebra as (x, y, tilt in degrees, width, height), T1 first."""
    n = len(LEVELS)
    height = (n - 1) * pitch
    t_a, t_b = UPPER_END / (n - 1), LOWER_END / (n - 1)
    period = 2 * (t_b - t_a)
    amp = math.tan(math.radians(COBB / 2)) * period * height / (2 * math.pi) * lean
    out = []
    for i in range(n):
        t = i / (n - 1)
        phase = 2 * math.pi * (t - t_a) / period
        x = xc + amp * math.sin(phase)
        slope = amp * 2 * math.pi / period * math.cos(phase) / height
        out.append((x, top + i * pitch, -math.degrees(math.atan(slope)),
                    w0 + (w1 - w0) * t, h0 + (h1 - h0) * t))
    return out


def axes_of(v):
    """The across and down directions of a tilted vertebra."""
    a = math.radians(v[2])
    return (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))


def vertebra(p, v, r=1.4, **paint):
    x, y, a, w, h = v
    p.el("rect", x=x - w / 2, y=y - h / 2, width=w, height=h, rx=r,
         transform=f"rotate({num(a)} {num(x)} {num(y)})", **paint)


def soft_bones(p, verts, opacity=0.16):
    """The bones as a film shows them: pale, with no outline."""
    for v in verts:
        vertebra(p, v, r=1.6, fill="#ffffff", fill_opacity=opacity)


def outlines(p, verts, look):
    """Thin white outlines, as Find draws them; the one at `look` is amber."""
    for i, v in enumerate(verts):
        colour = p.t["look"] if i == look else "#ffffff"
        vertebra(p, v, fill=colour, fill_opacity=0.1 if i == look else 0.06,
                 stroke=colour, stroke_opacity=1 if i == look else 0.9, stroke_width=1)


def bone_blocks(p, verts):
    t = p.t
    gid = p.define("bone", lambda i: f'<linearGradient id="{i}" x1="0" x2="1" y1="0" y2="0.4">'
                                     f'<stop offset="0" stop-color="{t["bone_hi"]}"/>'
                                     f'<stop offset="0.55" stop-color="{t["bone"]}"/>'
                                     f'<stop offset="1" stop-color="{t["bone_lo"]}"/></linearGradient>')
    for v in verts:
        vertebra(p, v, r=1.8, fill=f"url(#{gid})", stroke=p.t["bone_edge"], stroke_width=0.6)


def spine_shadow(p, cx, cy, rx, ry):
    o = p.t["shadow"]
    gid = p.define("shadow", lambda i: f'<radialGradient id="{i}"><stop offset="0" stop-color="#141820" '
                                       f'stop-opacity="{o}"/><stop offset="1" stop-color="#141820" '
                                       f'stop-opacity="0"/></radialGradient>')
    p.el("ellipse", cx=cx, cy=cy, rx=rx, ry=ry, fill=f"url(#{gid})")


def step_cards(p, y, items, scenes):
    """Four cards in a row, a scene in each, joined by chevrons."""
    cw, gap, ch = 192, 24, 218
    for i, ((name, lines), scene) in enumerate(zip(items, scenes)):
        x = i * (cw + gap)
        card(p, x, y, cw, ch)
        scene(p, x, y + 12, cw, 126)
        p.text(x + cw / 2, y + 164, name, size=15, weight=600, anchor="middle")
        for j, line in enumerate(lines):
            p.text(x + cw / 2, y + 184 + j * 17, line, size=13, fill=p.t["ink2"], anchor="middle")
        if i < len(items) - 1:
            chevron(p, x + cw + gap / 2, y + 12 + 63)


# ---------------------------------------------------------------------------
# 1. The four steps
# ---------------------------------------------------------------------------


def scene_films(p, x, y, w, h):
    # the place films are dropped on, then four films: front, side, bending
    # left and bending right, each with its own faint spine
    p.el("rect", x=x + 14.5, y=y + 6.5, width=w - 29, height=h - 13, rx=12, fill="none",
         stroke=p.t["ink2"], stroke_opacity=p.t["faint"], stroke_dasharray="3 4")
    tw, th = 34, 56
    total = 4 * tw + 3 * 8
    x0 = x + (w - total) / 2
    leans = [(1.0, 0), (0.0, 1), (2.2, 0), (-1.4, 0)]  # S bend; side film curves front to back
    tilts = [-3, 2, -1.5, 3]
    drops = [2, -4, 5, -1]
    for i in range(4):
        fx, fy = x0 + i * (tw + 8), y + (h - th) / 2 + drops[i]
        cx, cy = fx + tw / 2, fy + th / 2
        p.raw(f'<g transform="rotate({num(tilts[i])} {num(cx)} {num(cy)})">')
        film(p, fx, fy, tw, th, r=5)
        lean, side = leans[i]
        verts = spine(fy + 8, 2.4, cx, 4.2, 6.2, 1.7, 2.1, lean=lean)
        if side:
            verts = [(cx + 4 * math.sin(math.pi * (vy - fy - 8) / 40) - 1, vy, 0, vw, vh)
                     for (_, vy, _, vw, vh) in verts]
        p.el("ellipse", cx=cx, cy=cy + 2, rx=tw / 2 - 5, ry=th / 2 - 6, fill="#ffffff", fill_opacity=0.05)
        soft_bones(p, verts, opacity=0.42)
        p.raw("</g>")


def scene_find(p, x, y, w, h):
    tw, th = 104, h
    fx, fy = x + (w - tw) / 2, y
    film(p, fx, fy, tw, th)
    verts = spine(fy + 10, 6.6, fx + 44, 10, 16, 4.4, 5.2)
    soft_bones(p, verts, opacity=0.18)
    outlines(p, verts, look=8)
    for name in STEP_LEVELS:
        v = verts[LEVELS.index(name)]
        p.text(v[0] + v[3] / 2 + 7, v[1] + 4, name, size=12, fill="#ffffff", mono=True, opacity=0.92)


def scene_3d(p, x, y, w, h):
    xc = x + 136
    verts = spine(y + 14, 5.9, xc, 12, 19, 4.3, 5.1)
    glow(p, xc - 22, y + h / 2, 92, 70)
    spine_shadow(p, xc, y + h - 6, 30, 6)
    bone_blocks(p, verts)
    # the end plates of T5 and T11, drawn on to where they meet
    up, lo = verts[UPPER_END], verts[LOWER_END]
    (u1, v1), (u2, v2) = axes_of(up), axes_of(lo)
    a1 = (up[0] - v1[0] * up[4] / 2, up[1] - v1[1] * up[4] / 2)
    a2 = (lo[0] + v2[0] * lo[4] / 2, lo[1] + v2[1] * lo[4] / 2)
    det = u1[0] * (-u2[1]) - u1[1] * (-u2[0])
    s = ((a2[0] - a1[0]) * (-u2[1]) - (a2[1] - a1[1]) * (-u2[0])) / det
    px, py = a1[0] + u1[0] * s, a1[1] + u1[1] * s
    blue = p.t["blue"]
    for a, u, v in ((a1, u1, up), (a2, u2, lo)):
        ex, ey = a[0] + u[0] * v[3] / 2, a[1] + u[1] * v[3] / 2  # the far edge of the plate
        p.el("line", x1=ex, y1=ey, x2=px, y2=py, stroke=blue, stroke_width=1.2, stroke_linecap="round")
    ra = 15
    ang1 = math.atan2(a1[1] - py, a1[0] - px)
    ang2 = math.atan2(a2[1] - py, a2[0] - px)
    p.el("path", d=f"M{num(px + ra * math.cos(ang1))} {num(py + ra * math.sin(ang1))}"
                   f"A{ra} {ra} 0 0 1 {num(px + ra * math.cos(ang2))} {num(py + ra * math.sin(ang2))}",
         fill="none", stroke=blue, stroke_width=1.5, stroke_linecap="round")
    p.text(px - 7, py + 4, STEP_ANGLE, size=12, anchor="end", mono=True, weight=500)


def rods_and_screws(p, verts, first, last, screwed):
    """Two rods beside the bodies from first to last, and a screw into
    each of the screwed levels on both sides."""
    metal = p.t["metal"]
    for side in (-1, 1):
        pts = []
        for v in verts[first:last + 1]:
            u, _ = axes_of(v)
            pts.append((v[0] + side * u[0] * (v[3] / 2 + 3.6), v[1] + side * u[1] * (v[3] / 2 + 3.6)))
        for i in screwed:
            v, (rx, ry) = verts[i], pts[i - first]
            u, _ = axes_of(v)
            ix, iy = v[0] + side * u[0] * 2, v[1] + side * u[1] * 2
            p.el("line", x1=rx, y1=ry, x2=ix, y2=iy, stroke=metal, stroke_width=1.4, stroke_linecap="round")
        p.el("path", d=smooth(pts), fill="none", stroke=metal, stroke_width=2.4, stroke_linecap="round")
        for i in screwed:
            rx, ry = pts[i - first]
            p.el("circle", cx=rx, cy=ry, r=2.1, fill=metal)


def scene_place(p, x, y, w, h):
    xc = x + w / 2
    verts = spine(y + 6, 5.4, xc, 11, 17, 3.9, 4.7)
    glow(p, xc, y + 52, 70, 58)
    spine_shadow(p, xc, y + 98, 26, 5)
    bone_blocks(p, verts)
    rods_and_screws(p, verts, 3, 12, (3, 4, 6, 8, 10, 12))
    # the five load moments, with the pink marker under the one shown
    dy, line_y = y + h - 14, y + h - 3
    p.el("line", x1=xc - 58, y1=line_y - 0.5, x2=xc + 58, y2=line_y - 0.5, stroke=p.t["edge"], stroke_width=1)
    for i in range(5):
        cx = xc + (i - 2) * 24
        if i == 2:
            p.el("circle", cx=cx, cy=dy, r=4, fill=p.t["ink"])
            p.el("rect", x=cx - 8, y=line_y - 3, width=16, height=3, rx=1.5, fill=p.t["pink"])
        else:
            p.el("circle", cx=cx, cy=dy, r=3.5, fill="none", stroke=p.t["ink2"], stroke_width=1.2)


def draw_steps(mode):
    desc = " ".join(f"{name}: {' '.join(lines)}." for name, lines in STEPS)
    p = Picture("steps", mode, 220, "The four steps", desc)
    step_cards(p, 1, STEPS, [scene_films, scene_find, scene_3d, scene_place])
    return p


# ---------------------------------------------------------------------------
# 2. The problem, in five numbers
# ---------------------------------------------------------------------------


def wedge(p, x, y, length, degrees, colour, width=1.5, opacity=None, arc=None, fill=False):
    """A ray from (x, y), rising to the right by the given angle."""
    a = math.radians(degrees)
    ex, ey = x + length * math.cos(a), y - length * math.sin(a)
    if fill:
        p.el("path", d=f"M{num(x)} {num(y)}L{num(x + length)} {num(y)}L{num(ex)} {num(ey)}Z",
             fill=colour, fill_opacity=0.14)
    p.el("line", x1=x, y1=y, x2=ex, y2=ey, stroke=colour, stroke_width=width, stroke_linecap="round",
         opacity=opacity)
    if arc:
        p.el("path", d=f"M{num(x + arc)} {num(y)}A{arc} {arc} 0 0 0 {num(x + arc * math.cos(a))} "
                       f"{num(y - arc * math.sin(a))}", fill="none", stroke=colour, stroke_width=width,
             opacity=opacity)


def tile_drawing(p, kind, cx, cy):
    ink2, blue = p.t["ink2"], p.t["blue"]
    base = dict(stroke=ink2, stroke_width=1.5, stroke_linecap="round")
    if kind in ("two-angles", "one-angle", "miss"):
        x0, y0, length = cx - 50, cy + 14, 100
        p.el("line", x1=x0, y1=y0, x2=x0 + length, y2=y0, **base)
        if kind == "two-angles":
            wedge(p, x0, y0, length, 18, ink2, opacity=p.t["faint"], arc=58)
            wedge(p, x0, y0, length, 6, blue, arc=82)
        elif kind == "one-angle":
            wedge(p, x0, y0, length, 10, blue, arc=70, fill=True)
        else:
            a1, a2 = math.radians(3.5), math.radians(4.7)
            p.el("path", d=f"M{num(x0)} {num(y0)}L{num(x0 + length * math.cos(a1))} "
                           f"{num(y0 - length * math.sin(a1))}L{num(x0 + length * math.cos(a2))} "
                           f"{num(y0 - length * math.sin(a2))}Z", fill=blue, fill_opacity=0.3)
            wedge(p, x0, y0, length, 3.5, blue, width=1)
            wedge(p, x0, y0, length, 4.7, blue, width=1)
    elif kind == "span":
        bw, step = 5, 7
        x0 = cx - (17 * step - 2) / 2
        for i in range(17):
            inside = 3 <= i < 13
            p.el("rect", x=x0 + i * step, y=cy, width=bw, height=11, rx=1.5,
                 fill=blue if inside else ink2, fill_opacity=0.85 if inside else 0.28)
        left, right = x0 + 3 * step, x0 + 12 * step + bw
        p.el("path", d=f"M{num(left)} {num(cy - 4)}V{num(cy - 9)}H{num(right)}V{num(cy - 4)}",
             fill="none", stroke=blue, stroke_width=1.5, stroke_linecap="round", stroke_linejoin="round")
    elif kind == "meter":
        tw = 104
        p.el("rect", x=cx - tw / 2, y=cy + 2, width=tw, height=8, rx=4, fill=blue, fill_opacity=0.16)
        p.el("rect", x=cx - tw / 2, y=cy + 2, width=tw * 0.69, height=8, rx=4, fill=blue)


def draw_problem(mode):
    desc = " ".join(f"{big}{' ' + word if word else ''}: {' '.join(lines)}." for big, word, lines, _ in PROBLEM)
    p = Picture("problem", mode, 190, "The problem, in five numbers", desc)
    tw, gap, th = 160, 10, 188
    for i, (big, word, lines, kind) in enumerate(PROBLEM):
        x = i * (tw + gap)
        card(p, x, 1, tw, th)
        cx = x + tw / 2
        tile_drawing(p, kind, cx, 30)
        if word:
            # the number in the number face and its word beside it, centred together
            nw, ww = len(big) * 0.6 * 26, len(word) * 0.56 * 15
            left = cx - (nw + 6 + ww) / 2
            p.text(left, 92, big, size=26, weight=600, mono=True)
            p.text(left + nw + 6, 92, word, size=15, weight=600)
        else:
            p.text(cx, 92, big, size=26, weight=600, anchor="middle", mono=True)
        for j, line in enumerate(lines):
            p.text(cx, 118 + j * 17, line, size=13, fill=p.t["ink2"], anchor="middle")
    return p


# ---------------------------------------------------------------------------
# Bar charts
# ---------------------------------------------------------------------------


def legend_swatch(p, x, y, colour):
    p.el("rect", x=x, y=y - 9, width=10, height=10, rx=3, fill=colour)


def draw_attempts(mode):
    desc = ATTEMPTS_TITLE + ". " + " ".join(
        f"{a} {b}: " + ", ".join(f"{name} {vals[i]:,}" for i, (_, name) in enumerate(ATTEMPTS)) + "."
        for a, b, vals, _ in ATTEMPT_PANELS) + " The full pipeline ships."
    # no title drawn: the README's own heading above it says the same
    p = Picture("attempts", mode, 218, ATTEMPTS_TITLE, desc)
    s = p.t["series"]
    # the legend: what each colour is, and the one that ships
    x = 0
    for key, name in ATTEMPTS:
        legend_swatch(p, x, 13, s[key])
        p.text(x + 16, 13, name, size=13)
        x += 16 + wide(name, 13)
        if key == "fp":
            p.el("rect", x=x + 8.5, y=0.5, width=44, height=17, rx=6, fill="none", stroke=p.t["ink2"],
                 stroke_opacity=0.6)
            p.text(x + 30.5, 13, ATTEMPTS_SHIPS, size=12, fill=p.t["ink2"], anchor="middle")
        x += 26
    pw = (W - 2 * GAP) / 3
    y0, ph = 30, 186
    for k, (line1, line2, vals, whole) in enumerate(ATTEMPT_PANELS):
        px = k * (pw + GAP)
        card(p, px, y0, pw, ph)
        p.text(px + PAD, y0 + 28, line1, size=14, weight=600)
        p.text(px + PAD, y0 + 46, line2, size=13, fill=p.t["ink2"])
        bx, bw = px + PAD, pw - 2 * PAD - 58
        top = max(vals) if whole is None else whole
        for i, ((key, _), v) in enumerate(zip(ATTEMPTS, vals)):
            by = y0 + 72 + i * 36
            if whole is not None:
                p.el("path", d=hbar(bx, by, bw, 16), fill=p.t["track"])
            d = hbar(bx, by, bw * v / top, 16)
            if d:
                p.el("path", d=d, fill=s[key])
            p.text(px + pw - PAD, by + 13, f"{v:,}", size=14, anchor="end", mono=True,
                   weight=600 if key == "fp" else None)
    return p


def draw_full_length(mode):
    desc = FULL_LENGTH_TITLE + ". " + " ".join(f"{name}: {v:,}." for _, name, v in FULL_LENGTH)
    p = Picture("full-length", mode, 186, FULL_LENGTH_TITLE, desc)
    s = p.t["series"]
    title(p, FULL_LENGTH_TITLE)
    ch = 150
    card(p, 0, TOP, W, ch)
    bx, bw = 232, W - 232 - PAD - 70
    for i, (key, name, v) in enumerate(FULL_LENGTH):
        cy = TOP + 30 + i * 30
        p.text(PAD + 4, cy + 5, name, size=14)
        p.el("path", d=hbar(bx, cy - 8, bw, 16), fill=p.t["track"])
        p.el("path", d=hbar(bx, cy - 8, bw * v / FULL_LENGTH_WHOLE, 16), fill=s[key])
        p.text(W - PAD - 4, cy + 5, f"{v:,}", size=14, anchor="end", mono=True,
               weight=600 if key == "fp" else None)
    return p


# ---------------------------------------------------------------------------
# 4. What ships
# ---------------------------------------------------------------------------


def scene_network(p, x, y, w, h):
    tw = 104
    fx = x + (w - tw) / 2
    film(p, fx, y, tw, h)
    verts = spine(y + 10, 6.6, fx + tw / 2, 10, 16, 4.4, 5.2)
    soft_bones(p, verts, opacity=0.13)
    # what the network sees: a soft spot of light on each vertebra
    gid = p.define("dot", lambda i: f'<radialGradient id="{i}">'
                                    f'<stop offset="0" stop-color="#ffffff" stop-opacity="0.95"/>'
                                    f'<stop offset="0.35" stop-color="#ffffff" stop-opacity="0.55"/>'
                                    f'<stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>')
    for v in verts:
        p.el("circle", cx=v[0], cy=v[1], r=6, fill=f"url(#{gid})")


def scene_framing(p, x, y, w, h):
    tw = 104
    fx = x + (w - tw) / 2
    film(p, fx, y, tw, h)
    cx = fx + tw / 2
    # a whole film: shoulders, the spine and the hips, with the spine small
    p.el("path", d=f"M{num(cx - 34)} {num(y + h)}C{num(cx - 34)} {num(y + 40)} {num(cx - 30)} {num(y + 22)} "
                   f"{num(cx - 14)} {num(y + 16)}L{num(cx + 14)} {num(y + 16)}C{num(cx + 30)} {num(y + 22)} "
                   f"{num(cx + 34)} {num(y + 40)} {num(cx + 34)} {num(y + h)}Z", fill="#ffffff", fill_opacity=0.06)
    verts = spine(y + 30, 3.7, cx, 5.6, 8.6, 2.5, 2.9)
    soft_bones(p, verts, opacity=0.34)
    hy = verts[-1][1] + 13
    for s in (-1, 1):  # the two wings of the pelvis
        p.el("ellipse", cx=cx + s * 14, cy=hy, rx=13, ry=7.5, fill="#ffffff", fill_opacity=0.12,
             transform=f"rotate({-s * 24} {num(cx + s * 14)} {num(hy)})")
    # the crop, as four blue corners round the spine
    left, right = cx - 17, cx + 17
    top, bottom = verts[0][1] - 9, verts[-1][1] + 8
    k = 8
    blue = p.t["blue"]
    for (cx_, cy_, sx, sy) in ((left, top, 1, 1), (right, top, -1, 1), (left, bottom, 1, -1), (right, bottom, -1, -1)):
        p.el("path", d=f"M{num(cx_)} {num(cy_ + sy * k)}V{num(cy_)}H{num(cx_ + sx * k)}", fill="none",
             stroke=blue, stroke_width=2, stroke_linecap="round", stroke_linejoin="round")


def scene_chain(p, x, y, w, h):
    xc = x + 82
    verts = spine(y + 10, 6.6, xc, 10, 16, 4.4, 5.2)
    pts = [(v[0], v[1]) for v in verts]
    # peaks the chain did not keep
    for (dx, i) in ((-17, 2), (15, 6), (-15, 9), (18, 13), (-19, 15)):
        p.el("circle", cx=pts[i][0] + dx, cy=pts[i][1] + 3, r=2.6, fill="none", stroke=p.t["ink2"],
             stroke_width=1.2, opacity=p.t["faint"])
    p.el("path", d=smooth(pts), fill="none", stroke=p.t["ink"], stroke_width=1.5, stroke_linecap="round")
    for (px, py) in pts:
        p.el("circle", cx=px, cy=py, r=2.9, fill=p.t["ink"], stroke=p.t["card"], stroke_width=1.5)
    for name in STEP_LEVELS:
        px, py = pts[LEVELS.index(name)]
        p.text(px + 26, py + 4, name, size=12, fill=p.t["ink2"], mono=True)


def scene_corners(p, x, y, w, h):
    cx, cy, r = x + w / 2, y + h / 2, 60
    gid = p.define("loupe", lambda i: f'<clipPath id="{i}"><circle cx="{num(cx)}" cy="{num(cy)}" r="{r}"/></clipPath>')
    p.el("circle", cx=cx, cy=cy, r=r, fill="#000000")
    p.raw(f'<g clip-path="url(#{gid})">')
    # the vertebra above and below, and this one, large
    for dy, op in ((-54, 0.12), (54, 0.12)):
        p.el("rect", x=cx - 30, y=cy + dy - 16, width=60, height=32, rx=7, fill="#ffffff", fill_opacity=op,
             transform=f"rotate(-6 {num(cx)} {num(cy)})")
    p.el("rect", x=cx - 32, y=cy - 19, width=64, height=38, rx=8, fill="#ffffff", fill_opacity=0.18,
         transform=f"rotate(-6 {num(cx)} {num(cy)})")
    p.raw("</g>")
    a = math.radians(-6)
    corners = []
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        lx, ly = sx * 30, sy * 18
        corners.append((cx + lx * math.cos(a) - ly * math.sin(a), cy + lx * math.sin(a) + ly * math.cos(a)))
    d = "M" + "L".join(f"{num(px)} {num(py)}" for px, py in corners) + "Z"
    p.el("path", d=d, fill="#ffffff", fill_opacity=0.06, stroke="#ffffff", stroke_opacity=0.9,
         stroke_width=1.5, stroke_linejoin="round")
    blue = p.t["blue"]
    # where each corner was first read, and the nudge that settles it
    nudges = ((-13, -9), (13, -8), (12, 10), (-13, 9))
    for (px, py), (dx, dy) in zip(corners, nudges):
        sx, sy = px + dx, py + dy
        length = math.hypot(dx, dy)
        ux, uy = -dx / length, -dy / length  # from where it was towards the corner
        tx, ty = px - ux * 6, py - uy * 6
        p.el("circle", cx=sx, cy=sy, r=2.2, fill="none", stroke="#ffffff", stroke_opacity=0.6, stroke_width=1.2)
        p.el("path", d=f"M{num(sx + ux * 3.5)} {num(sy + uy * 3.5)}L{num(tx)} {num(ty)}"
                       f"M{num(tx - ux * 3.5 - uy * 2.8)} {num(ty - uy * 3.5 + ux * 2.8)}L{num(tx)} {num(ty)}"
                       f"L{num(tx - ux * 3.5 + uy * 2.8)} {num(ty - uy * 3.5 - ux * 2.8)}",
             fill="none", stroke="#ffffff", stroke_opacity=0.8, stroke_width=1.3, stroke_linecap="round",
             stroke_linejoin="round")
        p.el("circle", cx=px, cy=py, r=3.6, fill=blue, stroke="#000000", stroke_width=1.5)
    p.el("circle", cx=cx, cy=cy, r=r - 0.5, fill="none", stroke="#ffffff", stroke_opacity=p.t["film_edge"])


def draw_pipeline(mode):
    desc = PIPELINE_TITLE + ". " + " ".join(f"{name}: {', '.join(lines)}." for name, lines in PIPELINE)
    # no title drawn: the README's own heading above it says "What ships"
    p = Picture("pipeline", mode, 220, PIPELINE_TITLE, desc)
    step_cards(p, 1, PIPELINE, [scene_network, scene_framing, scene_chain, scene_corners])
    return p


# ---------------------------------------------------------------------------
# 6. Learning
# ---------------------------------------------------------------------------


def draw_learning(mode):
    desc = (LEARNING_TITLE + ". A line over passes 5 to 120 in fives: "
            + ", ".join(str(v) for v in LEARNING_FOUND) + f". Pass {LEARNING_KEPT} is marked, "
            + f"{LEARNING_FOUND[LEARNING_PASSES.index(LEARNING_KEPT)]}: {LEARNING_KEPT_WORDS}.")
    p = Picture("learning", mode, 318, LEARNING_TITLE, desc)
    title(p, LEARNING_TITLE)
    ch = 284
    card(p, 0, TOP, W, ch)
    left, right = 62, W - 28
    top, bottom = TOP + 40, TOP + ch - 58

    def X(v):
        return left + (right - left) * v / 120

    def Y(v):
        return bottom - (bottom - top) * (v - LEARNING_FLOOR) / (LEARNING_ALL - LEARNING_FLOOR)

    for v in (650, 700, 750, 800):
        p.el("line", x1=left, y1=Y(v), x2=right, y2=Y(v), stroke=p.t["grid"])
    for v in (600, 650, 700, 750, 800):
        p.text(left - 10, Y(v) + 4, str(v), size=12, fill=p.t["ink2"], anchor="end", mono=True)
    p.el("line", x1=left, y1=Y(600), x2=right, y2=Y(600), stroke=p.t["axis"])
    for v in range(0, 121, 20):
        p.el("line", x1=X(v), y1=bottom, x2=X(v), y2=bottom + 4, stroke=p.t["axis"])
        p.text(X(v), bottom + 20, str(v), size=12, fill=p.t["ink2"], anchor="middle", mono=True)
    p.text((left + right) / 2, bottom + 44, LEARNING_X_TITLE, size=13, fill=p.t["ink2"], anchor="middle")
    # everything there is to find, as a quiet line at the top
    p.el("line", x1=left, y1=Y(LEARNING_ALL), x2=right, y2=Y(LEARNING_ALL), stroke=p.t["axis"])
    p.text(right, Y(LEARNING_ALL) - 8, LEARNING_ALL_WORDS, size=13, fill=p.t["ink2"], anchor="end")
    blue = p.t["series"]["mn"]
    pts = [(X(a), Y(b)) for a, b in zip(LEARNING_PASSES, LEARNING_FOUND)]
    p.el("path", d="M" + "L".join(f"{num(x)} {num(y)}" for x, y in pts), fill="none", stroke=blue,
         stroke_width=2, stroke_linejoin="round", stroke_linecap="round")
    kx, ky = pts[LEARNING_PASSES.index(LEARNING_KEPT)]
    kept = LEARNING_FOUND[LEARNING_PASSES.index(LEARNING_KEPT)]
    p.el("line", x1=kx, y1=ky + 8, x2=kx, y2=ky + 40, stroke=p.t["ink2"], stroke_width=1, opacity=0.7)
    p.el("circle", cx=kx, cy=ky, r=5.5, fill=blue, stroke=p.t["card"], stroke_width=2)
    p.text(kx, ky + 58, LEARNING_KEPT_WORDS, size=13, anchor="middle", weight=600)
    p.text(kx, ky + 76, f"{kept}", size=13, fill=p.t["ink2"], anchor="middle", mono=True)
    return p


# ---------------------------------------------------------------------------
# 7. The 609 films
# ---------------------------------------------------------------------------


def draw_films_split(mode):
    desc = SPLIT_TITLE + ". " + " ".join(f"{n}: {' '.join(lines)}." for _, n, lines in SPLIT) + " " + \
        " ".join(f"{g}." for g, _, _ in SPLIT_GROUPS)
    p = Picture("films-split", mode, 186, SPLIT_TITLE, desc)
    title(p, SPLIT_TITLE)
    ch = 150
    card(p, 0, TOP, W, ch)
    total = sum(n for _, n, _ in SPLIT)
    x0, span, gap = PAD + 4, W - 2 * PAD - 8, 2
    usable = span - gap * (len(SPLIT) - 1)
    by, bh = TOP + 46, 28
    edges, x = [], x0
    for key, n, _ in SPLIT:
        wpart = usable * n / total
        edges.append((x, x + wpart))
        x += wpart + gap
    # the bar carries no numbers: the list under it gives each one
    for (key, n, _), (a, b) in zip(SPLIT, edges):
        p.el("rect", x=a, y=by, width=b - a, height=bh, rx=4, fill=p.t["split"][key])
    # brackets over the two groups
    for words, i, j in SPLIT_GROUPS:
        a, b = edges[i][0], edges[j - 1][1]
        yb = by - 8
        p.el("path", d=f"M{num(a + 0.5)} {num(yb + 4)}V{num(yb)}H{num(b - 0.5)}V{num(yb + 4)}", fill="none",
             stroke=p.t["axis"], stroke_width=1)
        p.text((a + b) / 2, yb - 7, words, size=13, anchor="middle", weight=600)
    # each part named, in the same order as the bar
    cw = span / 4
    for k, (key, n, lines) in enumerate(SPLIT):
        lx = x0 + k * cw
        ly = by + bh + 28
        legend_swatch(p, lx, ly, p.t["split"][key])
        p.text(lx + 16, ly, f"{n}", size=14, mono=True, weight=600)
        for j, line in enumerate(lines):
            p.text(lx + 16, ly + 18 + j * 16, line, size=13, fill=p.t["ink2"])
    return p


# ---------------------------------------------------------------------------
# 8. How it is built
# ---------------------------------------------------------------------------


def two_way(p, x, y1, y2):
    ink2 = p.t["ink2"]
    p.el("line", x1=x, y1=y1 + 2, x2=x, y2=y2 - 2, stroke=ink2, stroke_width=1.5, stroke_linecap="round")
    for y, s in ((y1, 1), (y2, -1)):
        p.el("path", d=f"M{num(x - 4)} {num(y + s * 5)}L{num(x)} {num(y)}L{num(x + 4)} {num(y + s * 5)}",
             fill="none", stroke=ink2, stroke_width=1.5, stroke_linecap="round", stroke_linejoin="round")


def draw_architecture(mode):
    desc = (f"{ARCH_TAB}: " + ", ".join(f"{a}{' (' + b + ')' if b else ''}" for a, b in ARCH_LAYERS)
            + ", each joined to the next both ways. Beside it, " + f"{ARCH_CLI} ({ARCH_CLI_COMMAND}), "
            + " ".join(ARCH_CLI_WORDS) + ", joined to the engine: " + " ".join(ARCH_LINK) + ".")
    H = 300
    p = Picture("architecture", mode, H, "How it is built", desc)
    t = p.t
    ww, bar = 520, 40
    # the window: its bar, three knobs and one tab
    p.el("rect", **{"class": "card"}, x=0.5, y=0.5, width=ww - 1, height=H - 1, rx=R, fill=t["card"],
         stroke=t["edge"])
    p.el("path", d=f"M0.5 {bar}V{R + 0.5}A{R - 0.5} {R - 0.5} 0 0 1 {R} 0.5H{ww - R}"
                   f"A{R - 0.5} {R - 0.5} 0 0 1 {ww - 0.5} {R + 0.5}V{bar}Z", fill=t["chrome"])
    p.el("line", x1=0.5, y1=bar + 0.5, x2=ww - 0.5, y2=bar + 0.5, stroke=t["edge"])
    for i in range(3):
        p.el("circle", cx=20 + i * 15, cy=bar / 2 + 0.5, r=4.5, fill=t["knob"])
    tab_x, tab_w = 74, 236
    p.el("path", d=f"M{tab_x} {bar + 1}V{16}A8 8 0 0 1 {tab_x + 8} 8H{tab_x + tab_w - 8}"
                   f"A8 8 0 0 1 {tab_x + tab_w} 16V{bar + 1}Z", fill=t["card"], stroke=t["edge"])
    p.el("rect", x=tab_x + 1, y=bar - 1, width=tab_w - 2, height=3, fill=t["card"])
    product_mark(p, tab_x + 12, 14)
    p.text(tab_x + 38, 29, ARCH_TAB, size=13, weight=600)
    # three layers inside, over the glow
    glow(p, ww / 2, (bar + H) / 2 + 4, 230, 120)
    lx, lw, lh, step = 28, ww - 56, 54, 84
    ly0 = bar + 22
    tops = [ly0 + i * step for i in range(3)]
    for (name, sub), ly in zip(ARCH_LAYERS, tops):
        p.el("rect", **{"class": "card"}, x=lx + 0.5, y=ly + 0.5, width=lw - 1, height=lh - 1, rx=12,
             fill=t["pane"], stroke=t["edge"])
        if sub:
            p.text(lx + 20, ly + 23, name, size=14, weight=600)
            p.text(lx + 20, ly + 41, sub, size=13, fill=t["ink2"])
        else:
            p.text(lx + 20, ly + 32, name, size=14, weight=600)
    # the workers: a few lanes side by side, at the right of their layer
    wy = tops[1] + lh / 2
    for i in range(3):
        yy = wy - 9 + i * 9
        p.el("line", x1=lx + lw - 118, y1=yy, x2=lx + lw - 22, y2=yy, stroke=t["ink2"], stroke_width=1.5,
             stroke_linecap="round", opacity=0.3)
        p.el("rect", x=lx + lw - 108 + i * 26, y=yy - 2.5, width=22, height=5, rx=2.5, fill=t["blue"],
             opacity=0.85)
    for i in range(2):
        two_way(p, ww / 2, tops[i] + lh + 6, tops[i + 1] - 6)
    # the command line, beside the window
    # its card runs from the workers' row to the foot of the window, and its
    # terminal sits level with the engine
    engine_mid = tops[2] + lh / 2
    cx0, cw = 650, W - 650
    term_h = 40
    term_y = engine_mid - term_h / 2
    cy0 = tops[1]
    ch = H - cy0
    card(p, cx0, cy0, cw, ch)
    p.text(cx0 + PAD, cy0 + 28, ARCH_CLI, size=14, weight=600)
    for j, line in enumerate(ARCH_CLI_WORDS):
        p.text(cx0 + PAD, cy0 + 48 + j * 17, line, size=13, fill=t["ink2"])
    p.el("rect", **{"class": "card"}, x=cx0 + PAD, y=term_y, width=cw - 2 * PAD, height=term_h, rx=8,
         fill=t["term"],
         stroke=t["edge"] if mode == "dark" else None)
    p.text(cx0 + PAD + 12, term_y + 25, "$", size=13, fill=t["term_dim"], mono=True)
    p.text(cx0 + PAD + 28, term_y + 25, ARCH_CLI_COMMAND, size=13, fill=t["term_text"], mono=True)
    p.el("rect", x=cx0 + PAD + 28 + len(ARCH_CLI_COMMAND) * 7.9 + 4, y=term_y + 13, width=7, height=15,
         rx=1, fill=t["term_text"], opacity=0.55)
    # same code, same answers: a dotted line from the engine to the command line
    p.el("line", x1=lx + lw + 6, y1=engine_mid, x2=cx0 - 6, y2=engine_mid, stroke=t["ink2"], stroke_width=2,
         stroke_linecap="round", stroke_dasharray="0.1 6")
    mid = (lx + lw + cx0) / 2 + 4
    for j, line in enumerate(ARCH_LINK):
        p.text(mid, engine_mid - 30 + j * 16, line, size=13, fill=t["ink2"], anchor="middle")
    return p


# ---------------------------------------------------------------------------
# 9. What the reading was about
# ---------------------------------------------------------------------------


def ring_slice(cx, cy, r_out, r_in, a0, a1, gap):
    """One slice of a ring, its sides pulled in so slices sit a gap apart.
    Angles are clockwise from the top, in radians."""
    def pt(r, a):
        return cx + r * math.sin(a), cy - r * math.cos(a)

    do, di = math.asin(gap / 2 / r_out), math.asin(gap / 2 / r_in)
    p1, p2 = pt(r_out, a0 + do), pt(r_out, a1 - do)
    p3, p4 = pt(r_in, a1 - di), pt(r_in, a0 + di)
    big_o = 1 if (a1 - a0 - 2 * do) > math.pi else 0
    big_i = 1 if (a1 - a0 - 2 * di) > math.pi else 0
    return (f"M{num(p1[0])} {num(p1[1])}A{r_out} {r_out} 0 {big_o} 1 {num(p2[0])} {num(p2[1])}"
            f"L{num(p3[0])} {num(p3[1])}A{r_in} {r_in} 0 {big_i} 0 {num(p4[0])} {num(p4[1])}Z")


def draw_sources(mode):
    total = sum(n for _, n in SOURCES)
    desc = (SOURCES_TITLE + f": {total} {' '.join(SOURCES_CENTRE)}. "
            + " ".join(f"{name}: {n}." for name, n in SOURCES))
    H = 340
    p = Picture("sources", mode, H, SOURCES_TITLE, desc)
    title(p, SOURCES_TITLE)
    ch = H - TOP - 1
    card(p, 0, TOP, W, ch)
    cx, cy, ro, ri = 414, TOP + ch / 2, 112, 72
    # one blue, stepping from strong to pale as the count falls
    sizes = sorted({n for _, n in SOURCES}, reverse=True)
    biggest, smallest = sizes[0], sizes[-1]
    ramp = p.t["ramp"]

    def colour(n):
        return ramp[round((biggest - n) / (biggest - smallest) * (len(ramp) - 1))]

    a = 0.0
    mids = []
    for name, n in SOURCES:
        sweep = 2 * math.pi * n / total
        p.el("path", d=ring_slice(cx, cy, ro, ri, a, a + sweep, 2), fill=colour(n))
        mids.append(a + sweep / 2)
        a += sweep
    p.text(cx, cy - 4, str(total), size=30, weight=600, anchor="middle", mono=True)
    for j, line in enumerate(SOURCES_CENTRE):
        p.text(cx, cy + 18 + j * 16, line, size=13, fill=p.t["ink2"], anchor="middle")
    # labels: right of the ring for slices on the right, left for the rest,
    # spread so they never touch, each joined to its slice by a fine line
    pitch = 25
    right = [(i, m) for i, m in enumerate(mids) if m < math.pi]
    left = [(i, m) for i, m in enumerate(mids) if m >= math.pi]
    lo, hi = TOP + 24, TOP + ch - 16

    def place(items):
        """Each label as near its slice as it can be, a pitch apart, top to bottom."""
        want = [cy - (ro + 18) * math.cos(m) for _, m in items]
        order = sorted(range(len(items)), key=lambda k: want[k])
        ys = [0.0] * len(items)
        prev = lo - pitch
        for k in order:  # down from the top, pushing apart
            ys[k] = prev = max(want[k], prev + pitch)
        nxt = hi + pitch
        for k in reversed(order):  # then up from the bottom, so none falls off
            ys[k] = nxt = min(ys[k], nxt - pitch)
        return ys

    count_w = 2 * 0.62 * 14
    for side, items in ((1, right), (-1, left)):
        ys = place(items)
        edge = cx + side * (ro + 34)
        for (i, m), ly in zip(items, ys):
            name, n = SOURCES[i]
            sx, sy = cx + (ro + 4) * math.sin(m), cy - (ro + 4) * math.cos(m)
            ex = edge - side * 6
            p.el("path", d=f"M{num(sx)} {num(sy)}L{num(ex - side * 10)} {num(ly - 4)}H{num(ex)}", fill="none",
                 stroke=p.t["axis"], stroke_width=1)
            if side == 1:
                p.text(edge, ly, str(n), size=14, mono=True, weight=600)
                p.text(edge + count_w + 8, ly, name, size=14)
            else:
                p.text(edge, ly, str(n), size=14, mono=True, weight=600, anchor="end")
                p.text(edge - count_w - 8, ly, name, size=14, anchor="end")
    return p


# ---------------------------------------------------------------------------

PICTURES = {
    "steps": draw_steps,
    "problem": draw_problem,
    "attempts": draw_attempts,
    "pipeline": draw_pipeline,
    "full-length": draw_full_length,
    "learning": draw_learning,
    "films-split": draw_films_split,
    "architecture": draw_architecture,
    "sources": draw_sources,
}


def main():
    for name, draw in PICTURES.items():
        for mode in ("light", "dark"):
            svg = draw(mode).render()
            (HERE / f"{name}-{mode}.svg").write_text(svg, encoding="utf-8", newline="\n")
            print(f"{name}-{mode}.svg  {len(svg.encode('utf-8')):,} bytes")


if __name__ == "__main__":
    main()
