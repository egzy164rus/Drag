// Прогон баланса: времена стока и полной прокачки по тирам + экономика
import { CARS, carById } from '../js/data/cars.js';
import { CAREERS } from '../js/data/careers.js';
import { simulateRace } from '../js/sim/engine.js';
import { specFor, fullUpgradeCost, PARTS, upgradeCost } from '../js/state.js';

const career = CAREERS[0];
const owned = (id) => ({ carId: id, upgrades: Object.fromEntries(PARTS.map(p => [p.id, 0])), tuned: { nitro: 0.5, drive: 0.5, tire: 0.5 } });
const ownedMax = (id) => ({ carId: id, upgrades: Object.fromEntries(PARTS.map(p => [p.id, 5])), tuned: { nitro: 0.5, drive: 0.5, tire: 0.5 } });

console.log('car'.padEnd(24), 'hp  mass drive  1/4     1/2    vmax | 1/4max  1/2max  vmaxMax | upgrade');
for (const c of CARS) {
  const s = specFor(owned(c.id), career);
  const m = specFor(ownedMax(c.id), career);
  const q = simulateRace(s, { distance: 402, launchQuality: 1 });
  const h = simulateRace(s, { distance: 804, launchQuality: 1 });
  const qm = simulateRace(m, { distance: 402, launchQuality: 1 });
  const hm = simulateRace(m, { distance: 804, launchQuality: 1 });
  console.log(
    c.name.padEnd(24),
    String(s.powerHp).padStart(4), String(s.mass).padStart(5), s.drive,
    q.time.toFixed(2).padStart(6), h.time.toFixed(2).padStart(6), String(Math.round(h.topSpeedKmh)).padStart(5), '|',
    qm.time.toFixed(2).padStart(6), hm.time.toFixed(2).padStart(7), String(Math.round(hm.topSpeedKmh)).padStart(5), '|',
    `$${(fullUpgradeCost(c, career)/1000).toFixed(0)}K / car $${(c.price/1000).toFixed(0)}K`
  );
}
