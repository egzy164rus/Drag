// Фотореалистичные рендеры автомобилей.
// Один класс кузова = пара спрайтов: rear (вид строго сзади — заезд) и hero (3/4 спереди — гараж).
// Исходники — студийные рендеры 1408×768 (assets_raw), вырезка и сжатие — tools/cutout.py.

const BASE = 'assets/cars/';

export const ART = {
  retro: { rear: 'rear-t1.webp', hero: 'hero-t1.webp', label: 'Ретро-седан' },
  hatch: { rear: 'rear-t2.webp', hero: 'hero-t2.webp', label: 'Хот-хэтч' },
  sedan: { rear: 'rear-t3.webp', hero: 'hero-t3.webp', label: 'Спорт-седан' },
  muscle: { rear: 'rear-t4.webp', hero: 'hero-t4.webp', label: 'Маслкар' },
  hyper: { rear: 'rear-t5.webp', hero: 'hero-t5.webp', label: 'Гиперкар' },
};

// Класс кузова по умолчанию для каждого тира — страховка, если у машины нет явного класса.
const TIER_FALLBACK = { 1: 'retro', 2: 'hatch', 3: 'sedan', 4: 'muscle', 5: 'hyper' };

// Соответствие «машина → класс кузова». Подбиралось по реальному прототипу (поле proto).
const BY_CAR = {
  // тир 1
  ladna2107: 'retro',
  moskvich2140: 'retro',
  volga24: 'retro',
  ladna2110: 'sedan',
  nivka4x4: 'retro',
  // тир 2
  vesta: 'sedan',
  civicek: 'hatch',
  golfgt: 'hatch',
  focusst: 'hatch',
  // тир 3
  bavaria46: 'sedan',
  merkur32: 'sedan',
  audas4: 'sedan',
  impresa: 'sedan',
  silvie: 'sedan',
  // тир 4
  bavaria60: 'muscle',
  merkur63: 'muscle',
  audars6: 'muscle',
  stallion: 'muscle',
  skylane34: 'muscle',
  // тир 5
  gtx35: 'hyper',
  porsha991: 'hyper',
  torro: 'hyper',
  veyra: 'hyper',
  spectre: 'hyper',
};

const images = new Map(); // 'rear:retro' → HTMLImageElement | null
const night = new Map();  // 'retro' → canvas с ночным грейдингом

export function artOf(car) {
  if (!car) return 'sedan';
  return BY_CAR[car.id] ?? TIER_FALLBACK[car.tier] ?? 'sedan';
}

export function artSrc(cls, view = 'hero') {
  const group = ART[cls] ?? ART.sedan;
  return BASE + group[view];
}

function loadOne(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Предзагрузка спрайтов. Возвращает Promise, резолвится даже при сбое сети (fallback — вектор). */
export async function loadArt(classes = Object.keys(ART), views = ['hero', 'rear']) {
  await Promise.all(
    classes.flatMap((cls) =>
      views.map(async (view) => {
        const key = `${view}:${cls}`;
        if (images.has(key)) return;
        images.set(key, await loadOne(artSrc(cls, view)));
      })
    )
  );
}

export function artImage(cls, view = 'hero') {
  const img = images.get(`${view}:${cls}`);
  return img instanceof HTMLImageElement ? img : null;
}

/**
 * Спрайт заднего вида с ночным грейдингом под сцену заезда.
 * Готовится один раз на класс и кешируется в offscreen-канвасе (стоимость кадра — один drawImage).
 */
export function raceSprite(cls) {
  const key = cls;
  if (night.has(key)) return night.get(key);
  const img = artImage(cls, 'rear');
  if (!img) return null;

  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);

  g.globalCompositeOperation = 'source-atop';
  // холодный верх (ночное небо), тёплый низ (отражения дороги), общее приглушение
  const lg = g.createLinearGradient(0, 0, 0, c.height);
  lg.addColorStop(0, 'rgba(126,172,255,.16)');
  lg.addColorStop(0.55, 'rgba(16,24,40,.14)');
  lg.addColorStop(1, 'rgba(255,146,86,.07)');
  g.fillStyle = lg;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = 'rgba(8,12,20,.16)';
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'source-over';

  night.set(key, c);
  return c;
}
