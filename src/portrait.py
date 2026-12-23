"""Turn the cut-out portrait into dots for the hero (assets/portrait.bin).

Usage:  python src/portrait.py [--dots 16000]
Needs:  pip install Pillow numpy

Each dot is 3 bytes: x, y (0-255 across the image) and brightness (0-255).
Dots are denser on edges (eyes, mouth, jaw, hair line) so the face stays readable
with fewer points. The page reads the file and gives each dot a depth from its
brightness and its distance to the centre of the face.
"""
import argparse
import os

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--image', default=os.path.join(ROOT, 'src', 'MyID.png'))
    ap.add_argument('--out', default=os.path.join(ROOT, 'assets', 'portrait.bin'))
    ap.add_argument('--dots', type=int, default=16000)
    ap.add_argument('--preview', default='')
    a = ap.parse_args()

    src = Image.open(a.image).convert('RGBA')
    w, h = src.size
    # Head and shoulders only, so the face is big enough to read in dots.
    im = src.crop((int(w * 0.12), 0, int(w * 0.88), int(h * 0.76))).resize((512, 512), Image.LANCZOS)
    alpha = np.asarray(im.split()[3], dtype=np.float32) / 255
    from PIL import ImageOps
    gray = ImageOps.autocontrast(im.convert('L'), cutoff=1, mask=im.split()[3].point(lambda v: 255 if v > 128 else 0))
    lum = np.asarray(gray, dtype=np.float32) / 255
    # Lift the shadows a little: the photo is dark and dots need light to be seen.
    lum = np.clip(lum ** 0.75, 0, 1)
    edges = np.asarray(gray.filter(ImageFilter.FIND_EDGES).filter(ImageFilter.GaussianBlur(1.2)), dtype=np.float32) / 255

    # Halftone: bright skin and highlights get many dots, dark hair and jacket few.
    weight = alpha * (0.04 + 1.6 * lum ** 2.2 + 1.1 * edges)
    weight[alpha < 0.5] = 0
    p = weight.ravel() / weight.sum()
    rng = np.random.default_rng(7)
    idx = rng.choice(p.size, size=a.dots, replace=False, p=p)
    ys, xs = np.divmod(idx, 512)
    out = np.stack([(xs // 2).astype(np.uint8), (ys // 2).astype(np.uint8), (lum.ravel()[idx] * 255).astype(np.uint8)], 1)
    out.astype(np.uint8).tofile(a.out)
    print(f'{a.dots} dots, {out.nbytes} bytes -> {a.out}')

    if a.preview:
        pv = Image.new('RGB', (512, 512), (14, 12, 19))
        from PIL import ImageDraw
        d = ImageDraw.Draw(pv)
        for x, y, l in out:
            c = int(70 + l * 0.72)
            d.point([(int(x) * 2, int(y) * 2), (int(x) * 2 + 1, int(y) * 2)], fill=(c, c, min(255, c + 40)))
        pv.save(a.preview)


if __name__ == '__main__':
    main()
