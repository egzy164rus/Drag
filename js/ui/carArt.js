// Фотореалистичные рендеры автомобилей.
// Один класс кузова = пара спрайтов: side (профиль — заезд) и hero (3/4 спереди — гараж).
// Исходники — студийные рендеры 1408×768 (assets_raw), вырезка и сжатие — tools/cutout.py.

const BASE = 'assets/cars/';

export const ART = {
  retro: { side: 'side-t1.webp', hero: 'hero-t1.webp', label: 'Ретро-седан' },
  hatch: { side: 'side-t2.webp', hero: 'hero-t2.webp', label: 'Хот-хэтч' },
  sedan: { side: 'side-t3.webp', hero: 'hero-t3.webp', label: 'Спорт-седан' },
  muscle: { side: 'side-t4.webp', hero: 'hero-t4.webp', label: 'Маслкар' },
  hyper: { side: 'side-t5.webp', hero: 'hero-t5.webp', label: 'Гиперкар' },
};

// Класс кузова по умолчанию для каждого тира — страховка, если у машины нет явного класса.
const TIER_FALLBACK = { 1: 'retro', 2: 'hatch', 3: 'sedan', 4: 'muscle', 5: 'hyper' };

// Класс кузова: у машины есть явное поле cls, спрайты — по пяти классам.
const CLS_TO_ART = { retro: 'retro', hatch: 'hatch', sedan: 'sedan', muscle: 'muscle', hyper: 'hyper', suv: 'retro' };

const images = new Map(); // 'side:retro' → HTMLImageElement | null
const night = new Map();  // 'retro' → canvas с ночным грейдингом

export function artOf(car) {
  if (!car) return 'sedan';
  if (car.cls && CLS_TO_ART[car.cls]) return CLS_TO_ART[car.cls];
  return car.id && ART[car.id] ? car.id : (TIER_FALLBACK[car.tier] ?? 'sedan');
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
export async function loadArt(classes = Object.keys(ART), views = ['hero', 'side']) {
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

/* ---------- рендеры по конкретной машине ----------
   assets/cars/<view>-<id>.webp. Если файла нет (или он ещё не загружен) — тихий откат
   на класс кузова: игра остаётся играбельной даже с неполным набором рендеров. */
const carImgs = new Map(); // 'hero:lada2107' → HTMLImageElement | null
let manifest = null;       // assets/cars/index.json: {hero:[id…], side:[id…]} — чтобы не ловить 404

async function getManifest() {
  if (manifest) return manifest;
  try {
    const res = await fetch(BASE + 'index.json', { cache: 'no-cache' });
    if (res.ok) manifest = await res.json();
  } catch { /* офлайн или файла ещё нет */ }
  manifest = manifest ?? { hero: [], side: [] };
  return manifest;
}

export const carArtSrc = (car, view = 'hero') => `${BASE}${view}-${car?.id ?? car}.webp`;

export async function loadCarArt(cars, views = ['hero']) {
  const man = await getManifest();
  await Promise.all(
    cars.flatMap((car) =>
      views.map(async (view) => {
        const id = car?.id ?? car;
        const key = `${view}:${id}`;
        if (carImgs.has(key)) return;
        if (!(man[view] ?? []).includes(id)) { carImgs.set(key, null); return; }
        carImgs.set(key, await loadOne(carArtSrc(car, view)));
      })
    )
  );
}

/** Рендер конкретной машины с откатом на класс кузова. */
export function carImage(car, view = 'hero') {
  const img = carImgs.get(`${view}:${car?.id ?? car}`);
  return img instanceof HTMLImageElement ? img : artImage(artOf(car), view);
}

export const hasCarArt = (car, view = 'hero') =>
  carImgs.get(`${view}:${car?.id ?? car}`) instanceof HTMLImageElement;

/**
 * Спрайт профиля с ночным грейдингом под сцену заезда.
 * Готовится один раз на класс и кешируется в offscreen-канвасе (стоимость кадра — один drawImage).
 */
export function raceSprite(car) {
  const key = `night:${car?.id ?? car ?? 'sedan'}`;
  if (night.has(key)) return night.get(key);
  const img = carImage(car, 'side');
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
