"""Compare the same 1150 x 648 crops, including texture lost in global histograms.
Run after canyon-look.cjs: python3 tests/canyon-detail.py final coast.
"""
import sys
from pathlib import Path
import json
from PIL import Image, ImageFilter
import numpy as np


def measure(file):
    image = Image.open(file).convert('RGB')
    assert image.size == (1150, 648)
    r, g, b = np.asarray(image).astype(float).transpose(2, 0, 1)
    y, x = np.indices(r.shape)
    gray = image.convert('L')
    luma = np.asarray(gray).astype(float)
    delta = np.abs(luma - np.asarray(gray.filter(ImageFilter.GaussianBlur(3))))
    areas = {
        'wall': (((x<335)&(y>260)) | ((x>880)&(y>153)) | ((x>200)&(x<400))) & (y<418) & (r>b+16),
        'bank': ((x<285)|(x>855)) & (y>325) & (y<580),
        'wash': (x>339)&(x<904)&(y>476),
        'boat': (x>338)&(x<663)&(y>264)&(y<462),
    }
    stats = {key: round(float(delta[area].mean()), 2) if area.any() else None for key, area in areas.items()}
    stats['water_median'] = int(np.median(luma[areas['wash']]))
    stats['bright_pct'] = round(float((luma[300:] > 232).mean()*100), 2)
    stats['green_pct'] = round(float(((g>r+2)&(g>b+12)&areas['bank']).sum()/areas['bank'].sum()*100),2)
    return stats


print('source', measure(next(Path('references').glob('ref-001-image*.png'))))
for run in sys.argv[1:]:
    folder = Path('out/cmp') / ('look-' + run)
    shots = {k:measure(folder / (k+'-clean.png')) for k in ['bend','gorge','falls','return']}
    print(run, json.dumps(shots, indent=None))
    (folder / 'detail.json').write_text(json.dumps(shots, indent=2)+'\n')
