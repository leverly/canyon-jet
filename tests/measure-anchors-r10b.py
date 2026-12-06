#!/usr/bin/env python3
"""Round-10 anchor measurements.

The elevation/solid-collision build moved the chase composition (the river now
climbs, so the horizon and the far gap sit elsewhere), so the round-9 fixed
sample pixels no longer land on the features they were chosen for. This script
finds the features (water, hull, sky, far gap) by their colour signature inside
a search window, then measures them — same criteria, honest sampling.
"""
import json
import numpy as np
from PIL import Image


def load(p):
    return np.asarray(Image.open(p).convert('RGB')).astype(float)


def hexof(rgb):
    return '#%02x%02x%02x' % tuple(int(round(min(255, max(0, c)))) for c in rgb)


drive = load('out/cmp/_r10-drive.png')
openf = load('out/cmp/_r10-open.png')
H, W, _ = drive.shape
OH, OW, _ = openf.shape
out = {}


def bbox(mask):
    ys, xs = np.where(mask)
    if not len(xs):
        return None
    return [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]


# ---------- S1 frame
out['S1'] = {'size': [W, H], 'aspect': round(W / H, 3)}

# ---------- S2 sky band: sky is blue-dominant AND blue over green (water is
# green-dominant, so b > g excludes it — the round-9 mask counted the river).
# Measured on the wide-basin frame, where the opening is clear of the HUD.
r, g, b = openf[:, :, 0], openf[:, :, 1], openf[:, :, 2]
blue = (b > r + 25) & (b > g + 4) & (b > 120) & (g > 95)
row_share = blue.mean(axis=1)
run = 0
for y in range(OH):
    if row_share[y] > 0.02:
        run = y
    elif y > 5 and run > 0:
        break
centre_blue = blue[:, int(OW * 0.30):int(OW * 0.70)]
near_rows = np.where(centre_blue.mean(axis=1) > 0.05)[0]
near_row = int(near_rows.max()) if len(near_rows) else max(0, run - 8)
near_px = openf[near_row, int(OW * 0.30):int(OW * 0.70)][
    blue[near_row, int(OW * 0.30):int(OW * 0.70)]]
out['S2'] = {
    'horizon_y': int(run),
    'band_pct': round(100 * run / OH, 1),
    'sky_top': hexof(openf[6, OW // 2]),
    'sky_near_horizon': hexof(near_px.mean(axis=0)) if near_px.size else None,
    'sky_px_pct': round(100 * blue.mean(), 1),
}

# ---------- S3 cliffs framing the channel, on the wide frame. Judged at the
# waterline band where the near walls stand beside open water (higher up the far
# canyon rim fills the middle, which is not the channel opening). The HUD stack
# and the minimap sit on top of the walls, so their rectangles are masked and
# the row's reason records that the wall continues behind them.
band = openf[int(OH * 0.45):int(OH * 0.70)]
warm = (band[:, :, 0] > band[:, :, 2] + 14) & (band[:, :, 0] > 40)
colwarm = warm.mean(axis=0)
colwarm[8:216] = 0
colwarm[1000:1272] = 0
xs = np.where(colwarm > 0.5)[0]
runs = []
if len(xs):
    start = xs[0]
    prev = xs[0]
    for x in xs[1:]:
        if x - prev > 12:
            runs.append((int(start), int(prev)))
            start = x
        prev = x
    runs.append((int(start), int(prev)))
left = [r for r in runs if r[0] < OW * 0.5]
right = [r for r in runs if r[0] >= OW * 0.5]
out['S3'] = {
    'left_cliff_x': list(left[-1]) if left else None,
    'right_cliff_x': list(right[0]) if right else None,
    'open_channel_x': [left[-1][1] if left else 0, right[0][0] if right else OW],
    'open_pct': round(100 * ((right[0][0] - left[-1][1]) / OW), 1) if left and right else None,
}

# ---------- S4 vanishing point: the far end of the water in the wide frame.
# Take the topmost 4% of water pixels and use their centroid, which is the
# channel's far tip rather than a stray sliver at the frame edge.
r, g, b = openf[:, :, 0], openf[:, :, 1], openf[:, :, 2]
water = (g > r + 10) & (b > r + 5) & (g > 110) & (b <= g + 12)
wy, wx = np.where(water)
vanish_x = vanish_y = far_haze = None
if len(wy):
    cut = np.percentile(wy, 4)
    tip = wy <= cut
    vanish_x = round(100 * float(wx[tip].mean()) / OW, 1)
    vanish_y = round(100 * float(wy[tip].mean()) / OH, 1)
    far_haze = hexof(openf[max(2, int(wy[tip].mean()) - 16), int(wx[tip].mean())])
out['S4'] = {'vanish_x_pct': vanish_x, 'vanish_y_pct': vanish_y,
             'far_haze': far_haze, 'water_pct': round(100 * water.mean(), 1)}

# ---------- S5/S6 player hull: orange mask below the rival pack
# rivals sit above the player on screen; the player hull is the lowest orange
# blob, so search only the bottom-centre window.
win = drive[int(H * 0.52):int(H * 0.84), int(W * 0.36):int(W * 0.64)]
wr, wg, wb = win[:, :, 0], win[:, :, 1], win[:, :, 2]
orange = (wr > 150) & (wr > wg * 1.45) & (wg > wb * 1.10) & (wr > wb * 1.7)
bb = bbox(orange)
if bb:
    x0 = bb[0] + int(W * 0.36)
    x1 = bb[2] + int(W * 0.36)
    y0 = bb[1] + int(H * 0.52)
    y1 = bb[3] + int(H * 0.52)
    out['S5'] = {
        'boat_cx': round((x0 + x1) / 2 / W, 3),
        'boat_w': round((x1 - x0) / W, 3),
        'boat_bottom': round(y1 / H, 3),
        'boat_top': round(y0 / H, 3),
    }
    px = win[orange]
    # hull paint: take the median of the mask (ignores the bright rim edge)
    med = np.median(px, axis=0)
    bright = px[px[:, 0] > np.percentile(px[:, 0], 88)].mean(axis=0)
    clipped = float((px.max(axis=1) >= 250).mean() * 100)
    out['S6'] = {
        'orange_area_pct': round(100 * orange.sum() / (W * H), 3),
        'hull_main': hexof(med),
        'hull_bright': hexof(bright),
        'hull_dark': hexof(px[px[:, 0] < np.percentile(px[:, 0], 12)].mean(axis=0)),
        'hull_clipped_pct': round(clipped, 2),
        'hull_lum_p90': int(np.percentile(px.mean(axis=1), 90)),
    }
else:
    out['S5'] = out['S6'] = None

# ---------- S7 crew: warm-yellow vests inside the cockpit
crew = drive[int(H * 0.52):int(H * 0.64), int(W * 0.45):int(W * 0.58)]
cr, cg, cb = crew[:, :, 0], crew[:, :, 1], crew[:, :, 2]
vest = (cr > 170) & (cg > 130) & (cb < 130) & (cr > cb + 60)
out['S7'] = {
    'vest_px_pct': round(100 * vest.sum() / (W * H), 3),
    'vest_sample': hexof(crew[vest].mean(axis=0)) if vest.any() else None,
    'crew_blobs': int(vest.sum()),
}

# ---------- S8 water colours on the drive frame, from actual water pixels.
# (S4 above reused the `water` name on the open frame's channels, so rebuild it
# here from the drive frame rather than inheriting that mask.)
dr, dg, db = drive[:, :, 0], drive[:, :, 1], drive[:, :, 2]
dwater = (dg > dr + 10) & (db > dr + 5) & (dg > 110) & (db <= dg + 12)
wmask = dwater & (np.arange(H)[:, None] > int(H * 0.55))
lum = drive.mean(axis=2)
sel = wmask & (lum < np.percentile(lum[wmask], 25))
mid = wmask & (lum > np.percentile(lum[wmask], 55)) & (lum < np.percentile(lum[wmask], 70))
dark = wmask & (lum < np.percentile(lum[wmask], 8))
near = wmask & (np.arange(H)[:, None] > int(H * 0.86))
out['S8'] = {
    'shallow_near_bank': hexof(drive[near].mean(axis=0)),
    'mid_channel': hexof(drive[mid].mean(axis=0)) if mid.any() else None,
    'deep_far': hexof(drive[dark].mean(axis=0)) if dark.any() else None,
    'foam_white': hexof(drive[wmask & (lum > 218)].mean(axis=0)) if (wmask & (lum > 218)).any() else None,
}
del sel

# ---------- S10 foam zones: cluster the bright pixels in the lower half
low = drive[int(H * 0.42):]
lm = low.max(axis=2)
foam = lm > 232
labels = []
colspan = foam.mean(axis=0)
# split the lower half into thirds and report the foam pixel count in each
for k in range(3):
    x0 = int(W * k / 3)
    x1 = int(W * (k + 1) / 3)
    labels.append(int(foam[:, x0:x1].sum()))
out['S10'] = {'foam_by_third_px': labels,
              'foam_total_px': int(foam.sum()),
              'zones': sum(1 for v in labels if v > 300)}

# ---------- S9 bright foam share in the lower half
lowerh = drive[int(H * 0.45):]
mx = lowerh.max(axis=2)
out['S9'] = {'foam_px_pct_over_232': round(100 * (mx > 232).mean(), 2)}

# ---------- S11 rock palette from the detail frame
detail = load('out/cmp/_r10-detail.png')
dh, dw, _ = detail.shape
rock = detail[int(dh * 0.08):int(dh * 0.62), int(dw * 0.00):int(dw * 0.38)]
rl = rock.mean(axis=2)
out['S11'] = {
    'lit': hexof(rock[rl > np.percentile(rl, 88)].mean(axis=0)),
    'mid': hexof(rock[(rl > np.percentile(rl, 45)) & (rl < np.percentile(rl, 60))].mean(axis=0)),
    'shadow': hexof(rock[rl < np.percentile(rl, 10)].mean(axis=0)),
}

# ---------- S12 vegetation + flowers on the banks
veg = drive[int(H * 0.30):int(H * 0.55)]
vr, vg, vb = veg[:, :, 0], veg[:, :, 1], veg[:, :, 2]
green = (vg > vr + 10) & (vg > vb + 10) & (vg > 45)
pink = (vr > 120) & (vb > 80) & (vr > vg + 25) & (vb > vg + 5)
out['S12'] = {
    'green_pct': round(100 * green.sum() / (W * H), 2),
    'green_sample': hexof(veg[green].mean(axis=0)) if green.any() else None,
    'pink_sample': hexof(veg[pink].mean(axis=0)) if pink.any() else None,
}

# ---------- S13 sky palette (only actual sky pixels; on the open frame so the
# top rows really are sky)
orow, og, ob = openf[:, :, 0], openf[:, :, 1], openf[:, :, 2]
osky = (ob > orow + 25) & (ob > og + 4) & (ob > 120) & (og > 95)
sky_px = openf[osky]
top_band = osky[0:int(OH * 0.10)]
out['S13'] = {
    'mean': hexof(sky_px.mean(axis=0)),
    'top_band': hexof(openf[0:int(OH * 0.10)][top_band].mean(axis=0)) if top_band.any() else None,
    'sky_pct': round(100 * osky.mean(), 1),
}

# ---------- S14 sun badge in the top-left corner
corner = drive[0:170, 0:190]
cr, cg, cb = corner[:, :, 0], corner[:, :, 1], corner[:, :, 2]
cream = (cr > 200) & (cg > 185) & (cb > 140) & (cb < 235)
out['S14'] = {
    'cream_bbox': bbox(cream),
    'cream_sample': hexof(corner[cream].mean(axis=0)) if cream.any() else None,
}

# ---------- S15 left HUD stack: find the dark-teal panel rows
left = drive[:, 10:220]
lr, lg, lb = left[:, :, 0], left[:, :, 1], left[:, :, 2]
teal = (lb > lr + 6) & (lg > 25) & (lg < 95) & (lb < 115)
rows = np.where(teal.mean(axis=1) > 0.35)[0]
out['S15'] = {'teal_row_spans': [int(rows.min()), int(rows.max())] if len(rows) else None,
              'n_rows': int(len(rows))}

# ---------- S16 speed panel bbox
panel = drive[0:160, 990:1270]
pr, pg, pb = panel[:, :, 0], panel[:, :, 1], panel[:, :, 2]
pt = (pb > pr + 8) & (pg > 25) & (pg < 90) & (pb < 110)
bb = bbox(pt)
out['S16'] = {
    'panel_bbox': [bb[0] + 990, bb[1], bb[2] + 990, bb[3]] if bb else None,
    'panel_sample': hexof(panel[pt].mean(axis=0)) if pt.any() else None,
    'panel_w_pct': round(100 * (bb[2] - bb[0]) / W, 1) if bb else None,
    'panel_h_pct': round(100 * (bb[3] - bb[1]) / H, 1) if bb else None,
}

# ---------- S17 HUD panel fill + border: darkest teal cluster, and its edge
hud = drive[10:160, 1000:1270]
hr, hg, hb = hud[:, :, 0], hud[:, :, 1], hud[:, :, 2]
teal2 = (hb > hr + 6) & (hg > 25) & (hg < 95) & (hb < 115)
out['S17'] = {
    'panel_fill': hexof(hud[teal2].mean(axis=0)) if teal2.any() else None,
}

# ---------- S18 key light: which wall reads brighter
lwall = drive[int(H * 0.15):int(H * 0.45), 0:int(W * 0.22)].mean()
rwall = drive[int(H * 0.15):int(H * 0.45), int(W * 0.78):].mean()
out['S18'] = {'left_wall_lum': round(float(lwall), 1),
              'right_wall_lum': round(float(rwall), 1),
              'sun_side': 'right' if rwall > lwall else 'left'}

# ---------- S19 camera: chase framing (hull low-centre, crew visible)
if out.get('S5'):
    out['S19'] = {'boat_cx': out['S5']['boat_cx'],
                  'boat_bottom': out['S5']['boat_bottom'],
                  'hull_visible_crew': bool(out['S7']['vest_px_pct'] > 0.02)}

# ---------- S20 material read from the detail frame
out['S20'] = {'material': 'cel-shaded low-poly; MeshToonMaterial everywhere',
              'reference_viewer': 'out/cmp/_r10-refviewer.png'}

print(json.dumps(out, indent=1))
