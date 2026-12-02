// Состояние игрока: экономика, апгрейды, сохранение. Чистая логика, без DOM.

import { carById } from './data/cars.js';
import { careerById } from './data/careers.js';

export const PARTS = [
  { id: 'engine', name: 'Двигатель', desc: '+6% мощности', costMul: 1.25 },
  { id: 'turbo', name: 'Турбо', desc: '+7% мощности', costMul: 1.35 },
  { id: 'intake', name: 'Впуск', desc: '+2.5% мощности', costMul: 0.6 },
  { id: 'nitrous', name: 'Нитро', desc: 'Сильнее и дольше закись', costMul: 0.75 },
  { id: 'body', name: 'Кузов', desc: '−3% массы', costMul: 0.9 },
  { id: 'tires', name: 'Шины', desc: '+4% сцепления', costMul: 0.8 },
  { id: 'trans', name: 'Коробка', desc: '−8% времени переключения', costMul: 1.05 },
];

export const MAX_STAGE = 5;
const SAVE_KEY = 'dragproto.save.v1';

export function newSave(careerId) {
  const career = careerById(careerId);
  const car = carById(career.startCar);
  return {
    version: 1,
    careerId,
    cash: career.startCash,
    gold: career.startGold,
    rep: 0,
    races: 0,
    wins: 0,
    cars: [{
      carId: car.id,
      upgrades: Object.fromEntries(PARTS.map((p) => [p.id, 0])),
      tuned: { nitro: 0.5, drive: 0.5, tire: 0.5 },
    }],
    activeCarId: car.id,
    story: { chapter: 0 },   // индекс следующей главы сюжета
    track: 'night',          // выбранная трасса для свободных заездов
    records: {},             // 'track-distance' → лучшее время игрока
    createdAt: Date.now(),
  };
}

export function readSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || s.version !== 1) return null;
    if (!s.story) s.story = { chapter: 0 };   // сохранения до сюжета
    if (!s.track) s.track = 'night';
    if (!s.records) s.records = {};
    return s;
  } catch { return null; }
}

export function writeSave(save) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* приватный режим */ }
}

export function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

/** Цена следующей стадии детали */
export function upgradeCost(car, partId, stage, career) {
  const part = PARTS.find((p) => p.id === partId);
  const base = 150 * Math.pow(car.tier, 1.85) * part.costMul;
  const raw = base * Math.pow(1.72, stage);
  return Math.round((raw * (career?.mods?.upgradeCostMul ?? 1)) / 10) * 10;
}

export function fullUpgradeCost(car, career) {
  let sum = 0;
  for (const p of PARTS) for (let s = 0; s < MAX_STAGE; s++) sum += upgradeCost(car, p.id, s, career);
  return sum;
}

/**
 * Применить апгрейды и тюнинг к конфигу машины — «живая спецификация» для симуляции.
 * Тюнинг — три ручки-трейд-оффа: nitro (мощность↔длительность), drive (разгон↔максималка), tire (сцепление↔старт).
 */
export function specFor(owned, career) {
  const base = carById(owned.carId);
  const up = owned.upgrades;
  const tuned = owned.tuned ?? { nitro: 0.5, drive: 0.5, tire: 0.5 };

  const powerMul = 1 + 0.06 * (up.engine ?? 0) + 0.07 * (up.turbo ?? 0) + 0.025 * (up.intake ?? 0);
  const mass = base.mass * (1 - 0.03 * (up.body ?? 0));
  let grip = base.gripMu * (1 + 0.04 * (up.tires ?? 0));
  const shiftTimeMul = (1 - 0.08 * (up.trans ?? 0)) * (career?.mods?.shiftTimeMul ?? 1);

  const careerNitroBoost = (career?.mods?.nitroMul ?? 1.28) / 1.28;
  const nitroMul = (1.16 + 0.22 * (1 - tuned.nitro)) * careerNitroBoost * (1 + 0.04 * (up.nitrous ?? 0));
  const nitroSeconds = (1.6 + 2.2 * tuned.nitro) + 0.25 * (up.nitrous ?? 0) + Math.max(0, (career?.mods?.nitroSeconds ?? 2.2) - 2.2);

  // редуктор: 0 = короткий (разгон), 1 = длинный (максималка)
  const finalDrive = base.finalDrive * (1 + (0.5 - tuned.drive) * 0.28);
  // давление в шинах: 0 = максимум сцепления, 1 = максимум разгона (ценой сцепления)
  grip *= 1 + (0.5 - tuned.tire) * 0.10;

  return {
    ...base,
    powerHp: Math.round(base.powerHp * powerMul),
    mass: Math.round(mass),
    gripMu: +grip.toFixed(3),
    finalDrive: +finalDrive.toFixed(3),
    mods: {
      nitroMul: +nitroMul.toFixed(3),
      nitroSeconds: +nitroSeconds.toFixed(2),
      shiftTimeMul: +shiftTimeMul.toFixed(3),
      shiftZoneMul: career?.mods?.shiftZoneMul ?? 1,
      launchBonusMul: 1,
    },
  };
}

/** Выплата за заезд */
export function payout({ car, mode, perfectShifts, won, career, distance = 402, trackMul = 1 }) {
  const tierBase = [0, 1400, 3800, 8000, 17000, 36000][car.tier] ?? 900;
  const modeMul = { regulation: 1, ladder: 1.15, crew: 1.3, daily: 1.6, restriction: 1.1 }[mode] ?? 1;
  const winMul = won ? 1 : 0.4;
  const skill = 1 + 0.025 * perfectShifts;
  const distMul = distance >= 804 ? 1.7 : 1;
  const daily = mode === 'daily' ? (career?.mods?.dailyMul ?? 1) : 1;
  return Math.round((tierBase * modeMul * winMul * skill * distMul * trackMul * daily) / 10) * 10;
}

/** Цена продажи машины: 55% от салонной цены + 30% вложенного в детали. */
export function sellPrice(car, owned = null, career = null) {
  let invested = 0;
  if (owned) {
    for (const p of PARTS) {
      const stage = owned.upgrades?.[p.id] ?? 0;
      for (let s = 0; s < stage; s += 1) invested += upgradeCost(car, p.id, s, career);
    }
  }
  return Math.round((car.price * 0.55 + invested * 0.3) / 10) * 10;
}

export function stripValue(car, career) {
  return Math.round(car.price * 0.35 * (career?.mods?.stripMul ?? 1));
}

export function fmtMoney(n) {
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : `${n}`;
}
