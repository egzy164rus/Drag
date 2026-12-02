"""Вырезка рендеров автомобилей для игровых спрайтов.

rembg (u2net) -> бинарная маска -> де-контаминация кромки (цвет края берётся у ближайшего
внутреннего пикселя, поэтому нет белого ореола и запечённой студийной тени) -> даунскейл.

Запуск (нужны rembg и onnxruntime: pip install rembg onnxruntime):
    python tools/cutout.py            # читает ../assets_raw/*.png, пишет assets/cars/*.png
Затем WebP:
    python -c "from PIL import Image; import glob;[Image.open(f).save(f.replace('.png','.webp'),'WEBP',quality=90,method=6) for f in glob.glob('assets/cars/*.png')]"
"""
import sys, glob, os
import numpy as np
from PIL import Image, ImageFilter, ImageOps
from scipy import ndimage
from rembg import remove, new_session

MIRROR = {'side-t1', 'side-t4'}   # эти рендеры пришли носом влево — зеркалим

_session = None

def _session_get():
    global _session
    if _session is None:
        _session = new_session('u2net')
    return _session

def cutout(src, dst, target_w, feather=0.9, mirror=False):
    im = Image.open(src).convert('RGB')
    raw = np.asarray(remove(im, session=_session_get(), post_process_mask=True)).astype(np.uint8)
    a = raw[..., 3].astype(np.float32) / 255.0
    # мягкий порог: убираем запечённую студийную тень и полупрозрачную бахрому
    a = np.clip((a - 0.45) / 0.25, 0, 1)
    mask = a > 0.5
    mask = ndimage.binary_opening(mask, iterations=1)
    mask = ndimage.binary_closing(mask, iterations=2)
    # крупнейшая связная область + всё, что больше 0.5% её площади (колёса/спойлер отдельно)
    lab, n = ndimage.label(mask)
    if n > 1:
        sizes = ndimage.sum(mask, lab, range(1, n + 1))
        keep = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > sizes.max() * 0.005])
        mask = keep
    mask = ndimage.binary_fill_holes(mask)
    # де-контаминация: цвет кромки берём у ближайшего внутреннего пикселя (без белого ореола)
    interior = ndimage.binary_erosion(mask, iterations=3)
    rgb = raw[..., :3].astype(np.float32)
    _, (iy, ix) = ndimage.distance_transform_edt(~interior, return_indices=True)
    clean = rgb[iy, ix]
    # мягкая альфа из бинарной маски
    soft = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(feather))
    alpha = np.asarray(soft).astype(np.uint8)
    out = Image.fromarray(np.dstack([clean.clip(0, 255).astype(np.uint8), alpha]), 'RGBA')
    out = out.crop(out.getbbox())
    if mirror:
        out = ImageOps.mirror(out)
    out = out.resize((target_w, max(1, round(out.height * target_w / out.width))), Image.LANCZOS)
    out.save(dst, optimize=True)
    return out.size

if __name__ == '__main__':
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    for path in sorted(glob.glob(os.path.join(root, '..', 'assets_raw', '*.png'))):
        name = os.path.basename(path)[:-4]
        w = 760
        print(name, cutout(path, os.path.join(root, 'assets', 'cars', f'{name}.png'), w, mirror=name in MIRROR), flush=True)
