"""Вырезка и сжатие рендеров по конкретной машине: assets_raw/hero-<id>.png → assets/cars/hero-<id>.webp

Отличие от cutout.py: имя файла — идентификатор машины из data/cars.js, ширина 760 px,
результат сразу WebP. Скрипт идемпотентный: уже готовые файлы пропускает, если не передан --force.

    python tools/carart.py            # все отсутствующие hero-*
    python tools/carart.py --force    # пересобрать всё
"""
import glob
import os
import sys

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage
from rembg import new_session, remove

_session = None


def session():
    global _session
    if _session is None:
        _session = new_session('u2net')
    return _session


def cutout(src, dst, target_w=760, feather=0.9, pad=0.02):
    im = Image.open(src).convert('RGB')
    raw = np.asarray(remove(im, session=session(), post_process_mask=True)).astype(np.uint8)
    a = raw[..., 3].astype(np.float32) / 255.0
    a = np.clip((a - 0.45) / 0.25, 0, 1)
    mask = a > 0.5
    mask = ndimage.binary_opening(mask, iterations=1)
    mask = ndimage.binary_closing(mask, iterations=2)
    lab, n = ndimage.label(mask)
    if n > 1:
        sizes = ndimage.sum(mask, lab, range(1, n + 1))
        mask = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > sizes.max() * 0.005])
    mask = ndimage.binary_fill_holes(mask)

    interior = ndimage.binary_erosion(mask, iterations=3)
    rgb = raw[..., :3].astype(np.float32)
    _, (iy, ix) = ndimage.distance_transform_edt(~interior, return_indices=True)
    clean = rgb[iy, ix]

    soft = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(feather))
    alpha = np.asarray(soft).astype(np.uint8)
    out = Image.fromarray(np.dstack([clean.clip(0, 255).astype(np.uint8), alpha]), 'RGBA')
    out = out.crop(out.getbbox())

    w, h = out.size
    m = int(max(w, h) * pad)
    canvas = Image.new('RGBA', (w + 2 * m, h + 2 * m), (0, 0, 0, 0))
    canvas.paste(out, (m, m))
    canvas = canvas.resize((target_w, max(1, round(canvas.height * target_w / canvas.width))), Image.LANCZOS)
    canvas.save(dst, 'WEBP', quality=90, method=6)
    return canvas.size


def write_manifest(root):
    """assets/cars/index.json — какие машины уже имеют готовые рендеры."""
    import json
    dst_dir = os.path.join(root, 'assets', 'cars')
    man = {'hero': [], 'side': []}
    for view in ('hero', 'side'):
        for path in glob.glob(os.path.join(dst_dir, f'{view}-*.webp')):
            name = os.path.basename(path)[len(view) + 1:-5]
            if name.startswith('t') and name[1:].isdigit():
                continue
            man[view].append(name)
        man[view].sort()
    with open(os.path.join(dst_dir, 'index.json'), 'w') as f:
        json.dump(man, f, separators=(',', ':'))
    return man


if __name__ == '__main__':
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    force = '--force' in sys.argv
    src_dir = os.path.join(os.path.dirname(root), 'assets_raw')
    dst_dir = os.path.join(root, 'assets', 'cars')
    os.makedirs(dst_dir, exist_ok=True)

    views = [v for v in ('hero', 'side') if glob.glob(os.path.join(src_dir, f'{v}-*.png')) and '--all' in sys.argv]
    for path in sorted(glob.glob(os.path.join(src_dir, 'hero-*.png'))):
        name = os.path.basename(path)[:-4]
        dst = os.path.join(dst_dir, f'{name}.webp')
        if os.path.exists(dst) and not force:
            print(f'{name}: есть, пропуск', flush=True)
            continue
        print(name, cutout(path, dst), flush=True)

    print('manifest', write_manifest(root), flush=True)
