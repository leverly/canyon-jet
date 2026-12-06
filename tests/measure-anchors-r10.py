#!/usr/bin/env python3
"""Measure the round-10 evidence crops: sky band, cliff extents, boat mask,
palette samples, foam ratio. Prints a JSON dict of measurements."""
import json
import numpy as np
from PIL import Image

def load(p):
    return np.asarray(Image.open(p).convert('RGB')).astype(float)

def hexof(rgb):
    return '#%02x%02x%02x' % tuple(int(round(c)) for c in rgb)

drive = load('out/cmp/_r10-drive.png')
H, W, _ = drive.shape
out = {}

# ---- S1 frame
out['S1'] = {'size': [W, H], 'aspect': round(W / H, 3)}

# ---- S2 sky band: scan the centre column for the first non-sky row
col = drive[:, W // 2, :]
sky_rows = []
for y in range(H):
    r, g, b = col[y]
    if b > r + 18 and b > 90:      # blue-dominant sky
        sky_rows.append(y)
    elif sky_rows:
        break
horizon = sky_rows[-1] if sky_rows else 0
out['S2'] = {'horizon_y': int(horizon), 'band_pct': round(100 * horizon / H, 1),
             'sky_top': hexof(drive[6, W // 2]), 'sky_near_horizon': hexof(drive[max(0, horizon - 20), W // 2])}

# ---- S3 cliff extents at mid-height: warm pixels (r>g>b) in row band
band = drive[int(H * 0.22):int(H * 0.60), :, :]
warm = (band[:, :, 0] > band[:, :, 2] + 22) & (band[:, :, 0] > 70)
colwarm = warm.mean(axis=0)
xs = np.where(colwarm > 0.55)[0]
left = xs[xs < W * 0.5]
right = xs[xs > W * 0.5]
out['S3'] = {'left_cliff_x': [int(left.min()), int(left.max())] if len(left) else None,
             'right_cliff_x': [int(right.min()), int(right.max())] if len(right) else None,
             'open_channel_x': [int(left.max()) if len(left) else 0, int(right.min()) if len(right) else W]}

# ---- S4 vanishing point: brightest sky/water seam near the centre
strip = drive[int(H * 0.30):int(H * 0.52), int(W * 0.30):int(W * 0.75)]
lum = strip.mean(axis=2)
yy, xx = np.unravel_index(np.argmax(lum), lum.shape)
out['S4'] = {'vanish_x_pct': round(100 * (int(W * 0.30) + xx) / W, 1),
             'vanish_y_pct': round(100 * (int(H * 0.30) + yy) / H, 1),
             'far_haze': hexof(drive[int(H * 0.40), int(W * 0.56)])}

# ---- S5/S6 boat: orange mask
sub = drive[int(H * 0.45):int(H * 0.80), int(W * 0.35):int(W * 0.65)]
r, g, b = sub[:, :, 0], sub[:, :, 1], sub[:, :, 2]
orange = (r > 120) & (r > g * 1.35) & (g > b * 1.05) & (r > b * 1.6)
ys, xs = np.where(orange)
if len(xs):
    x0, x1 = xs.min() + int(W * 0.35), xs.max() + int(W * 0.35)
    y0, y1 = ys.min() + int(H * 0.45), ys.max() + int(H * 0.45)
    area_pct = 100 * orange.sum() / (W * H)
    out['S5'] = {'boat_cx': round((x0 + x1) / 2 / W, 3), 'boat_w': round((x1 - x0) / W, 3),
                 'boat_bottom': round(y1 / H, 3), 'boat_top': round(y0 / H, 3)}
    out['S6'] = {'orange_area_pct': round(area_pct, 2),
                 'hull_main': hexof(drive[int((y0 + y1) / 2), int((x0 + x1) / 2)]),
                 'hull_bright': hexof(sub[orange].max(axis=0) if orange.any() else [0, 0, 0])}
else:
    out['S5'] = out['S6'] = None

# ---- S7 crew band (inside the cockpit, above the hull)
crew = drive[int(H * 0.50):int(H * 0.59), int(W * 0.44):int(W * 0.57)]
cr, cg, cb = crew[:, :, 0], crew[:, :, 1], crew[:, :, 2]
vest = (cr > 150) & (cg > 110) & (cb < 120) & (cr > cb + 50)
out['S7'] = {'vest_px_pct': round(100 * vest.sum() / (W * H), 3),
             'vest_sample': hexof(crew[vest].mean(axis=0)) if vest.any() else None}

# ---- S8 water colours: near-bank / mid-channel / far
out['S8'] = {
    'shallow_near_bank': hexof(drive[int(H * 0.88), int(W * 0.12)]),
    'mid_channel': hexof(drive[int(H * 0.80), int(W * 0.50)]),
    'deep_far': hexof(drive[int(H * 0.60), int(W * 0.52)]),
    'foam_white': hexof(drive[int(H * 0.93), int(W * 0.42)]),
}

# ---- S9 bright foam share in the lower half
lower = drive[int(H * 0.45):, :, :]
mx = lower.max(axis=2)
out['S9'] = {'foam_px_pct_over_232': round(100 * (mx > 232).mean(), 2)}

# ---- S11 rock palette from the detail frame
detail = load('out/cmp/_r10-detail.png')
dh, dw, _ = detail.shape
rock = detail[int(dh * 0.10):int(dh * 0.55), int(dw * 0.01):int(dw * 0.35)]
lum = rock.mean(axis=2)
lit = rock[lum > np.percentile(lum, 88)].mean(axis=0)
mid = rock[(lum > np.percentile(lum, 45)) & (lum < np.percentile(lum, 60))].mean(axis=0)
dark = rock[lum < np.percentile(lum, 10)].mean(axis=0)
out['S11'] = {'lit': hexof(lit), 'mid': hexof(mid), 'shadow': hexof(dark)}

# ---- S12 vegetation greens + pink flowers on the banks
veg = drive[int(H * 0.34):int(H * 0.52), :, :]
vr, vg, vb = veg[:, :, 0], veg[:, :, 1], veg[:, :, 2]
green = (vg > vr + 10) & (vg > vb + 10) & (vg > 45)
pink = (vr > 120) & (vb > 80) & (vr > vg + 25) & (vb > vg + 5)
out['S12'] = {'green_pct': round(100 * green.sum() / (W * H), 2),
              'green_sample': hexof(veg[green].mean(axis=0)) if green.any() else None,
              'pink_sample': hexof(veg[pink].mean(axis=0)) if pink.any() else None}

# ---- S13 sky palette
sky = drive[0:int(H * 0.20), int(W * 0.25):int(W * 0.75)]
out['S13'] = {'top': hexof(sky[0:20].reshape(-1, 3).mean(axis=0)),
              'lower': hexof(sky[-25:].reshape(-1, 3).mean(axis=0))}

# ---- S14 sun badge bbox: cream pixels in the top-left corner
corner = drive[0:170, 0:190]
cr, cg, cb = corner[:, :, 0], corner[:, :, 1], corner[:, :, 2]
cream = (cr > 200) & (cg > 185) & (cb > 140) & (cb < 235)
ys, xs = np.where(cream)
out['S14'] = {'cream_bbox': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())] if len(xs) else None,
              'cream_sample': hexof(corner[cream].mean(axis=0)) if cream.any() else None}

# ---- S16 speed panel: dark-teal panel bbox in the top-right
panel = drive[0:160, 990:1270]
pr, pg, pb = panel[:, :, 0], panel[:, :, 1], panel[:, :, 2]
teal = (pb > pr + 8) & (pg > 25) & (pg < 90) & (pb < 110)
ys, xs = np.where(teal)
out['S16'] = {'panel_bbox': [int(xs.min()) + 990, int(ys.min()), int(xs.max()) + 990, int(ys.max())] if len(xs) else None,
              'panel_sample': hexof(panel[teal].mean(axis=0)) if teal.any() else None}

# ---- S17 HUD panel alpha/border sample
out['S17'] = {'panel_mid': hexof(drive[95, 1090]), 'border_sample': hexof(drive[23, 1090])}

# ---- S18 light: which wall is brighter
lwall = drive[int(H * 0.15):int(H * 0.45), 0:int(W * 0.22)].mean()
rwall = drive[int(H * 0.15):int(H * 0.45), int(W * 0.78):W].mean()
out['S18'] = {'left_wall_lum': round(float(lwall), 1), 'right_wall_lum': round(float(rwall), 1),
              'sun_side': 'right' if rwall > lwall else 'left'}

print(json.dumps(out, indent=1))
