"""Build seamless material masks from small, subject-free patches of the source PNG.
Run from the project root: python3 production/paint_detail.py (NumPy + Pillow).
The generated RGB values are data, not sRGB albedo. No view is projected on the level.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

source = np.asarray(Image.open(next(Path('references').glob('ref-001-image*.png'))).convert('L'), float)
out = Path('app/assets/painted')
rng = np.random.default_rng(4308)
N = 512
y, x = np.indices((N, N)) / N


def field(w, h):
    # Periodic, bicubic value noise. Crop the middle repeat after filtering.
    tile = np.tile(rng.standard_normal((h, w)).astype('f'), (3, 3))
    image = Image.fromarray(tile).resize((3*N, 3*N), Image.Resampling.BICUBIC)
    return np.asarray(image)[N:2*N, N:2*N]


def strokes(boxes):
    # Overlap-add real luminance strokes, removing the camera's broad lighting.
    size = 64
    window = np.outer(np.hanning(size), np.hanning(size))
    result = np.zeros((N, N))
    for j in range(0, N, size//2):
        for i in range(0, N, size//2):
            left, top, right, bottom = boxes[rng.integers(len(boxes))]
            u, v = rng.integers(left, right-size), rng.integers(top, bottom-size)
            patch = source[v:v+size, u:u+size]
            if rng.random() < 0.5:
                patch = np.fliplr(patch)
            base = Image.fromarray(patch.astype('uint8')).filter(ImageFilter.GaussianBlur(6))
            detail = patch - np.asarray(base)
            idx = np.arange(size)
            result[np.ix_((idx+j) % N, (idx+i) % N)] += window * detail / max(5, detail.std())
    return np.clip(result, -2.5, 2.5)


def save(name, *channels):
    data = np.clip(np.stack(channels, axis=2)*255 + .5, 0, 255).astype('uint8')
    Image.fromarray(data).save(out / name, optimize=True)


# Red: broken edges of the wake. Green: rolling, larger swirls. Blue: angular
# light/dark streaks isolated from the water and aerated parts of the reference.
wash = strokes([(209, 487, 475, 643), (566, 512, 758, 639), (177, 438, 335, 573)])
large = field(8, 6)
curl = field(22, 17)
small = field(55, 42)
breakup = .50 + .095*large + .13*curl + .09*small + .11*wash
swash = .5 + .15*large + .09*field(13, 25) + .06*curl
save('whitewater.png', breakup, swash, .5 + .19*wash + .095*field(19, 68))

# Outcrop seams. Interrupted bedding with a sunward edge and a darker undercut;
# shear splits are offset by bed, rather than a rectangular brick pattern.
rock = strokes([(176, 131, 373, 245), (325, 187, 448, 269), (948, 179, 1141, 321)])
warp = field(6, 3)*.019 + field(13, 7)*.004 + rock*.0012
bedding = y + warp
fault = x + .019*field(5, 4) + .008*field(9, 9) + rock*.0008
face = .5 + field(7, 6)*.09 + field(15, 15)*.04
fracture = np.zeros_like(face)
for count, strength in [(7, 1), (17, .48), (31, .18)]:
    d = (bedding*count + .17*field(4, 3) + .5) % 1 - .5
    band = np.clip(.6 + field(6, count)*.44, 0, 1) * strength
    fracture += band * (np.exp(-((d+.077)/.048)**2)*.46 - np.exp(-(d/.05)**2)*.62)
    face += band * .085 * np.tanh(d*10)
for count in (5, 12):
    d = (fault*count + .12*field(4, 3) + .5) % 1 - .5
    band = np.clip(.45 + .56*field(count, 5), 0, 1)
    fracture -= band * np.exp(-(d/.027)**2)*.56
    fracture += band * np.exp(-((d-.04)/.025)**2)*.24
save('sandstone.png', .5 + fracture, face, .5 + .18*rock + field(45, 10)*.052)
