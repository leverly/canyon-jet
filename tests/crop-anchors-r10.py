#!/usr/bin/env python3
"""Cut one evidence crop per [S] anchor from the round-10 capture frames and
print the measurements each verdict row needs."""
import json
import os
from PIL import Image

CMP = 'out/cmp'
SRC = {
    'drive': f'{CMP}/_r10-drive.png',
    'open': f'{CMP}/_r10-open.png',
    'detail': f'{CMP}/_r10-detail.png',
    'ramp': f'{CMP}/_r10-ramp.png',
    'night': f'{CMP}/_r10-night.png',
    'rain': f'{CMP}/_r10-rain.png',
    'title': f'{CMP}/_r10-title.png',
    'ref': f'{CMP}/_r10-refviewer.png',
}

# name: (source, box in pixels of the 1280x720 frame, or None for full)
CROPS = {
    'S1':  ('drive', None),
    'S2':  ('open', (0, 0, 1280, 230)),
    'S3':  ('open', (0, 280, 1280, 620)),
    'S4':  ('open', (300, 200, 950, 400)),
    'S5':  ('drive', (540, 350, 840, 560)),
    'S6':  ('drive', (560, 380, 800, 540)),
    'S7':  ('drive', (600, 395, 740, 470)),
    'S8':  ('drive', (0, 500, 1280, 720)),
    'S9':  ('drive', (380, 470, 900, 720)),
    'S10': ('drive', (0, 360, 1280, 720)),
    'S11': ('detail', (0, 40, 520, 460)),
    'S12': ('drive', (0, 330, 430, 470)),
    'S13': ('drive', (300, 0, 1000, 200)),
    'S14': ('drive', (14, 18, 130, 120)),
    'S15': ('drive', (14, 18, 210, 360)),
    'S16': ('drive', (1000, 10, 1270, 145)),
    'S17': ('drive', (1000, 250, 1270, 700)),
    'S18': ('drive', (0, 40, 1280, 430)),
    'S19': ('drive', None),
    'S20': ('ref', None),
}

os.makedirs(CMP, exist_ok=True)
out = {}
for aid, (src, box) in CROPS.items():
    im = Image.open(SRC[src]).convert('RGB')
    if box:
        im = im.crop(box)
    name = f'{CMP}/{aid}_r10_{src}.png'
    im.save(name)
    out[aid] = {'file': name, 'box': box, 'size': im.size}
print(json.dumps(out, indent=1))
