"""Procedural cel-shaded scorch decals (top view), 512x512 RGBA."""
import math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
N = 512; C = N / 2
rng = np.random.default_rng(7); random.seed(7)
yy, xx = np.mgrid[0:N, 0:N]; dx, dy = xx - C, yy - C
dist = np.hypot(dx, dy); ang = np.arctan2(dy, dx)

def noise(res, seed):
    g = np.random.default_rng(seed).random((res, res))
    return np.asarray(Image.fromarray((g * 255).astype("uint8")).resize((N, N), Image.BICUBIC)).astype("float32") / 255

def polar_profile(base, spikes, seed):
    r = np.full_like(ang, base)
    g = np.random.default_rng(seed)
    for _ in range(spikes):
        a0, w, h = g.uniform(-math.pi, math.pi), g.uniform(0.05, 0.14), g.uniform(0.1, 0.42)
        d = np.angle(np.exp(1j * (ang - a0)))
        r += base * h * np.clip(1 - np.abs(d) / w, 0, 1) ** 1.6
    return r

def bands(t, steps):
    """t: 0 at edge -> 1 deep inside. Hard cel steps of opacity."""
    out = np.zeros_like(t)
    for edge, a in steps:
        out = np.where(t >= edge, a, out)
    return out

def crack_lines(draw, n, length, width, color, seed, start_r=0, jitter=0.35, branch=0.35):
    g = random.Random(seed)
    for _ in range(n):
        a = g.uniform(0, 2 * math.pi); x, y = C + math.cos(a) * start_r, C + math.sin(a) * start_r
        stack = [(x, y, a, length, width)]
        while stack:
            x, y, a, L, w = stack.pop()
            seg = 18
            steps = int(L / seg)
            for i in range(steps):
                a += g.uniform(-jitter, jitter); a0 = a if i == 0 else a0; a = a0 + max(-0.6, min(0.6, a - a0))
                nx, ny = x + math.cos(a) * seg, y + math.sin(a) * seg
                ww = max(1, int(w * (1 - i / max(steps, 1)) + 0.5))
                draw.line([(x, y), (nx, ny)], fill=color, width=ww)
                if g.random() < branch * 0.25 and L > 40:
                    stack.append((nx, ny, a + g.choice([-1, 1]) * g.uniform(0.4, 0.9), L * 0.45, w * 0.6))
                x, y = nx, ny

def finish(rgb, alpha, name):
    im = Image.fromarray(np.dstack([np.clip(rgb, 0, 255), np.clip(alpha * 255, 0, 255)]).astype("uint8"), "RGBA")
    im.save(name); return im

# ── bolt: jagged star burn with branching cracks and white-hot fissures ──
r = polar_profile(150, 16, 3) * (0.88 + 0.24 * noise(9, 4))
t = 1 - dist / r
a = bands(t, [(-0.18, 0.28), (0.0, 0.55), (0.35, 0.8), (0.7, 0.92)])
rgb = np.zeros((N, N, 3), "float32")
col = np.where((t >= 0.35)[..., None], [24, 18, 18], np.where((t >= 0.0)[..., None], [44, 34, 30], [66, 54, 46]))
rgb[:] = col
crk = Image.new("L", (N, N), 0); d = ImageDraw.Draw(crk)
crack_lines(d, 9, 220, 9, 255, 11, start_r=30, jitter=0.55, branch=0.22)
c = np.asarray(crk).astype("float32") / 255
rgb = np.where((c > 0.5)[..., None], [16, 12, 14], rgb); a = np.maximum(a, np.where(c > 0.5, np.clip(1.45 - dist / 230, 0.45, 0.95), 0))
hot = Image.new("L", (N, N), 0); d = ImageDraw.Draw(hot)
crack_lines(d, 6, 95, 5, 255, 23, start_r=4, jitter=0.9, branch=0.5)
h = np.asarray(hot).astype("float32") / 255
glow = np.asarray(hot.filter(ImageFilter.MaxFilter(5))).astype("float32") / 255
rgb = np.where((glow > 0.5)[..., None], [255, 214, 92], rgb); rgb = np.where((h > 0.5)[..., None], [255, 252, 232], rgb)
a = np.maximum(a, np.where(glow > 0.5, 1.0, 0))
finish(rgb, a, "scorch_bolt.png")

# ── fire: round charred patch, flame-tongue rim, ember veins ──
r = polar_profile(150, 46, 5) * (0.92 + 0.14 * noise(7, 6))
t = 1 - dist / r
a = bands(t, [(-0.14, 0.3), (0.0, 0.62), (0.3, 0.86), (0.62, 0.95)])
rgb = np.zeros((N, N, 3), "float32")
rgb[:] = np.where((t >= 0.3)[..., None], [30, 20, 16], np.where((t >= 0.0)[..., None], [54, 34, 24], [84, 52, 30]))
# ember veins: ridges of a cellular noise
pts = np.array([[C + rr * math.cos(q), C + rr * math.sin(q)] for rr, q in ((128 * math.sqrt(random.random()), random.uniform(0, 6.283)) for _ in range(26))])
d1 = np.full((N, N), 1e9, "float32"); d2 = np.full((N, N), 1e9, "float32")
wx = xx + (noise(10, 31) - 0.5) * 26; wy = yy + (noise(10, 32) - 0.5) * 26  # bend the cell walls
for px, py in pts:
    dd = np.hypot(wx - px, wy - py)
    d2 = np.where(dd < d1, d1, np.minimum(d2, dd)); d1 = np.minimum(d1, dd)
ridge = (d2 - d1) * (0.8 + 0.4 * noise(12, 8))
width = 1.2 + 3.2 * np.clip(t, 0, 1)  # thinner towards the rim
vein = (ridge < width) & (t > 0.18)
deep = vein & (t > 0.55); core = (ridge < width * 0.45) & (t > 0.45)
rgb = np.where(vein[..., None], [196, 58, 18], rgb)
rgb = np.where((vein & (t > 0.35))[..., None], [255, 128, 26], rgb)
rgb = np.where(core[..., None], [255, 226, 128], rgb)
a = np.where(vein, 1.0, a)
finish(rgb, a, "scorch_fire.png")

bg = Image.new("RGBA", (1024 * 3, 1024), (0, 0, 0, 255))
for i, base in enumerate([(128, 128, 128), (196, 170, 120), (80, 130, 60)]):
    tile = Image.new("RGBA", (1024, 1024), base + (255,))
    for j, f in enumerate(["scorch_bolt.png", "scorch_fire.png"]):
        tile.alpha_composite(Image.open(f).resize((500, 500)), (j * 512 + 6, 262))
    bg.paste(tile, (i * 1024, 0))
bg.convert("RGB").resize((1800, 600)).save("preview.png")
print("ok")
