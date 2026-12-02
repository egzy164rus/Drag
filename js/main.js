// Точка входа: экраны, экономика, связка UI ↔ симуляция.
import { mountSeg } from './ui/seg.js';
import { sfxShift, sfxNitro, sfxPress, sfxPop, primeAudio } from './ui/audio.js';
import { CARS, carById, carsByTier } from './data/cars.js';
import { CAREERS, careerById } from './data/careers.js';
import { RaceView } from './ui/race.js';
import { carSvg } from './ui/carSvg.js';
import { artOf, artImage, artSrc, loadArt } from './ui/carArt.js';
import { simulateRace } from './sim/engine.js';
import {
  PARTS, MAX_STAGE, newSave, readSave, writeSave, clearSave,
  upgradeCost, fullUpgradeCost, specFor, payout, fmtMoney,
} from './state.js';

const $ = (id) => document.getElementById(id);
const app = { save: null, career: null, race: null, lastRace: { mode: 'regulation', distance: 402 } };

// ============ ЭКРАНЫ ============
function showScreen(id) {
  const next = $(`screen-${id}`);
  const cur = document.querySelector('.screen.is-active');
  if (cur === next) return;
  if (cur) {
    cur.classList.add('is-leaving');
    setTimeout(() => cur.classList.remove('is-active', 'is-leaving'), 190);
  }
  next.classList.add('is-active');
  next.scrollTop = 0;
}

// ============ PWA / ПОЛНЫЙ ЭКРАН ============
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  const ok = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!ok) return;

  const hadController = !!navigator.serviceWorker.controller;
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || refreshing) return;
    refreshing = true;
    location.reload();
  });

  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
      if (!reg) return;                       // воркеры отключены (приватный режим, тесты)
      const check = () => reg.update?.().catch(() => {});
      setTimeout(check, 4000);
      setInterval(check, 30 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
    } catch { /* офлайн недоступен */ }
  });
  showBuildVersion();
}

async function showBuildVersion() {
  try {
    const res = await fetch('./version.json', { cache: 'no-store' });
    if (!res.ok) return;
    const { commit, builtAt } = await res.json();
    const foot = document.querySelector('.load-foot');
    if (!foot || !commit || commit === 'dev') return;
    const d = new Date(builtAt);
    const stamp = Number.isNaN(d.getTime()) ? '' : ` · ${d.toLocaleDateString('ru-RU')}`;
    foot.textContent += ` · сборка ${commit}${stamp}`;
  } catch { /* локальная разработка */ }
}

async function goFullscreen() {
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    }
  } catch { /* iOS */ }
  try { await screen.orientation?.lock?.('landscape'); } catch { /* не критично */ }
}

async function toggleFullscreen() {
  if (document.fullscreenElement) {
    try { await document.exitFullscreen(); } catch { /* ignore */ }
  } else await goFullscreen();
}

// ============ ТОСТЫ ============
function toast(text, kind = '') {
  const stack = $('toasts');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = text;
  stack.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }, 1900);
}

// ============ ЗАГРУЗКА ============
const LOAD_STEPS = [
  ['Чтение конфигов автопарка', 14],
  ['Инициализация продольной физики', 30],
  ['Расчёт кривых момента и передач', 46],
  ['Построение ночного города', 62],
  ['Компиляция материалов дороги', 76],
  ['Прогрев интерфейса', 90],
  ['Готово', 100],
];

function runLoading() {
  const fill = $('load-fill');
  const status = $('load-status');
  const pct = $('load-pct');
  const list = $('load-checks');
  let i = 0;

  const tick = () => {
    if (i >= LOAD_STEPS.length) {
      const saved = readSave();
      const btn = $('load-go');
      btn.classList.remove('hidden');
      btn.textContent = saved ? 'ПРОДОЛЖИТЬ КАРЬЕРУ' : 'ВЫБРАТЬ КАРЬЕРУ';
      btn.onclick = () => {
        goFullscreen();
        if (saved) { adoptSave(saved); renderGarage(); showScreen('garage'); }
        else { renderCareers(); showScreen('career'); }
      };
      return;
    }
    const [text, value] = LOAD_STEPS[i];
    status.textContent = `${text}…`;
    fill.style.width = `${value}%`;
    pct.textContent = `${value}%`;
    const li = document.createElement('li');
    li.textContent = text;
    list.appendChild(li);
    i += 1;
    setTimeout(tick, 210 + Math.random() * 260);
  };
  tick();
}

// ============ КАРЬЕРА ============
function renderCareers() {
  const grid = $('career-grid');
  grid.innerHTML = '';
  const saved = readSave();
  $('career-save-slot').textContent = saved ? 'текущее сохранение будет перезаписано' : '';

  for (const c of CAREERS) {
    const car = carById(c.startCar);
    const el = document.createElement('button');
    el.className = 'career-card';
    el.style.setProperty('--card-accent', c.color);
    el.style.setProperty('--card-glow', `${c.color}44`);
    el.innerHTML = `
      <div class="career-tag">${c.tag}</div>
      <div class="career-name">${c.name}</div>
      ${c.lines.map((l) => `<div class="career-line">${l}</div>`).join('')}
      <ul class="career-perks">${c.perks.map((p) => `<li>${p.text}</li>`).join('')}</ul>
      <div class="career-start">
        <span><b>${car.name}</b></span>
        <span>$${fmtMoney(c.startCash)}</span>
        <span>◆ ${c.startGold}</span>
        <span class="career-cta">НАЧАТЬ →</span>
      </div>`;
    el.onclick = () => {
      if (readSave() && !confirm('Сохранение будет перезаписано. Начать новую карьеру?')) return;
      goFullscreen();
      app.save = newSave(c.id);
      writeSave(app.save);
      adoptSave(app.save);
      renderGarage();
      showScreen('garage');
      toast(`Карьера: ${c.name}`, 'ok');
    };
    grid.appendChild(el);
  }
}

function adoptSave(save) {
  app.save = save;
  app.career = careerById(save.careerId);
}

function activeOwned() {
  return app.save.cars.find((c) => c.carId === app.save.activeCarId) ?? app.save.cars[0];
}

// ============ ГАРАЖ ============
/** Гараж: фотореалистичный рендер 3/4 спереди; векторный силуэт — только если спрайт не загрузился. */
function renderCarHero(spec) {
  const wrap = $('car-visual');
  if (!wrap) return;
  const cls = artOf(spec);
  const hero = artImage(cls, 'hero');
  if (!hero) {
    wrap.innerHTML = carSvg(spec.color, spec.tier);
    loadArt([cls]).then(() => {
      if (!app.save) return;
      if (artOf(specFor(activeOwned(), app.career)) === cls) renderCarHero(specFor(activeOwned(), app.career));
    });
    return;
  }
  wrap.innerHTML = '';
  const img = document.createElement('img');
  img.className = 'car-hero';
  img.src = hero.src;
  img.alt = spec.name;
  img.draggable = false;
  img.addEventListener('error', () => { wrap.innerHTML = carSvg(spec.color, spec.tier); }, { once: true });
  wrap.appendChild(img);
}

function renderGarage() {
  const s = app.save;
  if (!s) return;

  setMoney($('w-cash'), s.cash);
  $('w-gold').textContent = s.gold;

  const owned = activeOwned();
  const spec = specFor(owned, app.career);
  const base = carById(owned.carId);
  const t402 = simulateRace(spec, { distance: 402, launchQuality: 1 });
  const t804 = simulateRace(spec, { distance: 804, launchQuality: 1 });

  renderCarHero(spec);
  $('car-name').textContent = spec.name;
  $('car-chips').innerHTML = `
    <span class="pill pill--amber">Тир ${spec.tier}</span>
    <span class="pill pill--teal">${driveLabel(spec.drive)}</span>
    <span class="pill">${spec.archetype.length > 34 ? spec.archetype.slice(0, 32) + '…' : spec.archetype}</span>`;
  $('car-note').textContent = spec.note;

  $('car-stats').innerHTML = statBlocks(spec, t402, base);

  renderParts(owned, base);
  renderTune(owned);
  renderPredict(spec, t404(t402, t804));

  $('parts-total').textContent = `полный пакет $${fmtMoney(fullUpgradeCost(base, app.career))}`;
}

const t404 = (a, b) => ({ q: a, h: b });

/** Шкалы нормализуются по своему тиру — иначе полоски всегда почти пустые. */
function refsFor(spec) {
  const peers = CARS.filter((c) => c.tier === spec.tier);
  const max = (key) => Math.max(...peers.map((c) => c[key]));
  return {
    power: max('powerHp') * 1.35,
    mass: max('mass') * 1.25,
    grip: max('gripMu') * 1.15,
    time: 22,
  };
}

function statBlocks(spec, t402, base) {
  const ref = refsFor(spec);
  const speedScore = Math.max(0, Math.min(1, (ref.time - t402.time) / (ref.time - 7.5)));
  return [
    statRow('Мощность', spec.powerHp, ref.power, `${spec.powerHp} л.с.`, spec.powerHp - base.powerHp),
    statRow('Масса', spec.mass, ref.mass, `${spec.mass} кг`, spec.mass - base.mass, true),
    statRow('Сцепление', spec.gripMu, ref.grip, spec.gripMu.toFixed(2)),
    statRow('1/4 мили', speedScore * 100, 100, `${t402.time.toFixed(2)} с`, 0, true),
  ].join('');
}

function statRow(name, value, max, label, delta = 0, invert = false) {
  const pct = Math.max(4, Math.min(100, (value / max) * 100));
  const mod = `${invert ? ' stat-fill--amber' : ''}`;
  const deltaHtml = delta ? `<em>${delta > 0 ? '+' : ''}${Math.round(delta)}</em>` : '';
  return `<div class="stat-row">
    <span class="stat-name">${name}</span>
    <span class="stat-track"><i class="stat-fill${mod}" style="width:${pct}%"></i></span>
    <span class="stat-val">${label}${deltaHtml}</span>
  </div>`;
}

function driveLabel(d) {
  return { RWD: 'задний привод', AWD: 'полный привод', FWD: 'передний привод' }[d] ?? d;
}

function renderParts(owned, base) {
  const s = app.save;
  const wrap = $('parts');
  wrap.innerHTML = '';
  for (const p of PARTS) {
    const stage = owned.upgrades[p.id] ?? 0;
    const maxed = stage >= MAX_STAGE;
    const cost = maxed ? 0 : upgradeCost(base, p.id, stage, app.career);
    const row = document.createElement('div');
    row.className = 'part';
    row.innerHTML = `
      <div>
        <div class="part-name">${p.name}</div>
        <div class="part-desc">${p.desc}</div>
        <div class="part-stages">${Array.from({ length: MAX_STAGE }, (_, i) =>
          `<span class="pip ${i < stage ? 'on' : ''}"></span>`).join('')}</div>
      </div>
      <button class="part-buy ${maxed ? 'max' : ''}" ${maxed || s.cash < cost ? 'disabled' : ''}>
        ${maxed ? 'MAX' : `$${fmtMoney(cost)}`}
      </button>`;
    if (!maxed) {
      row.querySelector('button').onclick = () => {
        if (s.cash < cost) { toast('Не хватает денег — нужен ещё заезд', 'warn'); return; }
        s.cash -= cost;
        owned.upgrades[p.id] = stage + 1;
        writeSave(s);
        renderGarage();
        row.classList.add('part--pulse');
        toast(`${p.name} → стадия ${stage + 1}`, 'ok');
      };
    }
    wrap.appendChild(row);
  }
}

function renderTune(owned) {
  const el = $('tune');
  el.innerHTML = `
    <div class="tune-row">
      <label>Нитро · мощность ↔ длина <b id="tn-v"></b></label>
      <input type="range" min="0" max="100" value="${owned.tuned.nitro * 100}" id="tn-nitro">
    </div>
    <div class="tune-row">
      <label>Редуктор · разгон ↔ скорость <b id="td-v"></b></label>
      <input type="range" min="0" max="100" value="${owned.tuned.drive * 100}" id="tn-drive">
    </div>
    <div class="tune-row">
      <label>Шины · сцепление ↔ разгон <b id="tt-v"></b></label>
      <input type="range" min="0" max="100" value="${owned.tuned.tire * 100}" id="tn-tire">
    </div>`;

  const refresh = () => {
    const baseCar = carById(owned.carId);
    owned.tuned.nitro = +$('tn-nitro').value / 100;
    owned.tuned.drive = +$('tn-drive').value / 100;
    owned.tuned.tire = +$('tn-tire').value / 100;
    $('tn-v').textContent = `${Math.round(100 - owned.tuned.nitro * 100)} / ${Math.round(owned.tuned.nitro * 100)}`;
    $('td-v').textContent = `${Math.round(100 - owned.tuned.drive * 100)} / ${Math.round(owned.tuned.drive * 100)}`;
    $('tt-v').textContent = `${Math.round(100 - owned.tuned.tire * 100)} / ${Math.round(owned.tuned.tire * 100)}`;

    const spec = specFor(owned, app.career);
    const q = simulateRace(spec, { distance: 402, launchQuality: 1 });
    const h = simulateRace(spec, { distance: 804, launchQuality: 1 });
    $('car-stats').innerHTML = statBlocks(spec, q, baseCar);
    renderPredict(spec, { q, h });
    writeSave(app.save);
  };

  ['tn-nitro', 'tn-drive', 'tn-tire'].forEach((id) => $(id).addEventListener('input', refresh));
  refresh();
}

function renderPredict(spec, { q, h }) {
  $('predict').innerHTML = `
    <div class="box"><div class="k">1/4 мили</div><div class="v">${q.time.toFixed(2)}<small>с</small></div></div>
    <div class="box"><div class="k">1/2 мили</div><div class="v">${h.time.toFixed(2)}<small>с</small></div></div>
    <div class="box"><div class="k">Максималка</div><div class="v">${Math.round(h.topSpeedKmh)}<small>км/ч</small></div></div>
    <div class="box"><div class="k">Привод</div><div class="v" style="font-size:12px">${spec.drive}</div></div>`;
}

function setMoney(el, value) {
  el.textContent = value.toLocaleString('ru-RU');
}

// ============ ГОНКА ============
const raceEls = {
  canvas: $('race-canvas'),
  speed: $('hud-speed'),
  gear: $('hud-gear'),
  dist: $('dist-fill'),
  distRival: $('dist-rival'),
  nitroPad: $('pad-nitro'),
  shiftPad: $('pad-shift'),
  gap: $('hud-gap'),
  time: $('hud-time'),
  flash: $('race-flash'),
  needle: $('tach-needle'),
  zone: $('tach-zone'),
  fill: $('tach-fill'),
  ticks: $('tach-ticks'),
  leds: $('tach-leds'),
  shiftLamp: $('shift-lamp'),
  speedSeg: $('hud-speed-seg'),
  nosBar: $('hud-nos-bar'),
  distKm: $('hud-dist'),
  distTotal: $('hud-dist-total'),
  gearSeg: $('hud-gear-seg'),
  tach: $('tach'),
  raceScreen: $('screen-race'),
};

function initRace() {
  app.race = new RaceView(raceEls);
  app.race.onFinish = onRaceFinish;
}

function opponentFor(spec) {
  const pool = carsByTier(spec.tier).filter((c) => c.id !== spec.id);
  // по возможности ставим соперника другого класса кузова — две одинаковые машины в кадре смотрятся браком
  const other = pool.filter((c) => artOf(c) !== artOf(spec));
  const from = other.length ? other : pool;
  const pick = from[Math.floor(Math.random() * from.length)] ?? spec;
  const progress = Math.min(1, app.save.races / 30);
  const upMul = 0.86 + progress * 0.26 + Math.random() * 0.06;
  return {
    spec: { ...pick, powerHp: Math.round(pick.powerHp * upMul) },
    driver: { accuracy: 0.80 + progress * 0.16, earlyShift: 0.5 },
    name: pick.name,
  };
}

function startRace(mode, distance) {
  goFullscreen();
  const owned = activeOwned();
  const spec = specFor(owned, app.career);
  const opp = opponentFor(spec);
  app.lastRace = { mode, distance, opponentName: opp.name };
  showScreen('race');
  requestAnimationFrame(() => {
    app.race.resize();
    app.race.start({
      playerSpec: spec,
      opponentSpec: opp.spec,
      opponentDriver: opp.driver,
      distance,
      opponentName: opp.name,
    });
  });
}

function onRaceFinish(r) {
  const owned = activeOwned();
  const base = carById(owned.carId);
  const cash = payout({
    car: base, mode: app.lastRace.mode, perfectShifts: r.perfectShifts, won: r.won, career: app.career,
  });

  app.save.cash += cash;
  app.save.races += 1;
  if (r.won) app.save.wins += 1;
  writeSave(app.save);

  $('result-badge').textContent = app.lastRace.distance === 402 ? '1/4 МИЛИ' : '1/2 МИЛИ';
  $('result-title').textContent = r.won ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ';
  $('result-title').className = `result-title ${r.won ? 'win' : 'lose'}`;
  const diff = r.playerTime - r.opponentTime;
  $('result-diff').textContent = `${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(2)} с от соперника`;
  $('result-times').innerHTML = `
    <div class="box"><div class="k">Твоё время</div><div class="v">${r.playerTime.toFixed(2)}<small>с</small></div></div>
    <div class="box"><div class="k">Соперник</div><div class="v">${r.opponentTime.toFixed(2)}<small>с</small></div></div>`;
  $('result-stats').innerHTML = `
    <div>Perfect shift: <b>${r.perfectShifts}</b> · промахи: <b>${r.badShifts}</b></div>
    <div>Скорость на финише: <b>${Math.round(r.playerSpeedAtFinish)} км/ч</b></div>
    <div>Соперник: <b>${app.lastRace.opponentName}</b></div>
    <div>Всего заездов: <b>${app.save.races}</b></div>`;
  $('result-payout').textContent = `+ $${cash.toLocaleString('ru-RU')}`;

  setTimeout(() => showScreen('result'), 80);
}

// ============ ДИЛЕРШИП ============
// ---- Дилершип: шоурум с витриной, статами, ценой и лентой машин тира ----
const dealer = { tier: 1, index: 0 };

function dealerPool(tier) {
  const s = app.save;
  const maxTier = Math.max(...s.cars.map((c) => carById(c.carId).tier));
  return CARS.filter((c) => !c.locked && c.tier === tier && c.tier <= maxTier + 1);
}

function stockSpec(car) {
  return specFor({
    carId: car.id,
    upgrades: Object.fromEntries(PARTS.map((p) => [p.id, 0])),
    tuned: { nitro: 0.5, drive: 0.5, tire: 0.5 },
  }, app.career);
}

function dealerOpenedTiers() {
  const s = app.save;
  const maxTier = Math.max(...s.cars.map((c) => carById(c.carId).tier));
  return [1, 2, 3, 4, 5].filter((t) => t <= maxTier + 1);
}

function renderDealer(tier) {
  const s = app.save;
  if (!s) return;
  $('d-cash').textContent = s.cash.toLocaleString('ru-RU');

  const tiers = dealerOpenedTiers();
  if (tier !== undefined) dealer.tier = tier;
  if (!tiers.includes(dealer.tier)) dealer.tier = tiers[0];

  // табы тиров
  $('dlr-tabs').innerHTML = `
    <span class="dlr-tabs-label">Тир</span>
    ${tiers.map((t) => `<button class="dlr-tab${t === dealer.tier ? ' is-on' : ''}" data-tier="${t}">Т${t}</button>`).join('')}
    <span class="dlr-tabs-hint">Машины открываются с ростом гаража</span>`;
  $('dlr-tabs').querySelectorAll('.dlr-tab').forEach((b) => {
    b.onclick = () => { dealer.tier = Number(b.dataset.tier); dealer.index = 0; renderDealer(); };
  });

  const pool = dealerPool(dealer.tier);
  if (!pool.length) return;
  dealer.index = Math.max(0, Math.min(pool.length - 1, dealer.index));
  const car = pool[dealer.index];
  const owned = s.cars.some((c) => c.carId === car.id);
  const isActive = s.activeCarId === car.id;

  // шоурум
  const wrap = $('dlr-visual');
  wrap.innerHTML = '';
  const img = document.createElement('img');
  img.className = 'car-hero';
  img.src = artSrc(artOf(car), 'hero');
  img.alt = car.name;
  img.draggable = false;
  wrap.appendChild(img);

  $('dlr-name').textContent = car.name;
  $('dlr-chips').innerHTML = `
    <span class="pill pill--amber">Тир ${car.tier}</span>
    <span class="pill pill--teal">${driveLabel(car.drive)}</span>
    <span class="pill">${car.archetype}</span>`;
  $('dlr-note').textContent = car.note;
  $('dlr-index').textContent = dealer.index + 1;
  $('dlr-total').textContent = pool.length;

  // статы: сток против твоей машины
  const cur = specFor(activeOwned(), app.career);
  const curTime = simulateRace(cur, { distance: 402, launchQuality: 1 }).time;
  const spec = stockSpec(car);
  const t402 = simulateRace(spec, { distance: 402, launchQuality: 1 }).time;
  const ref = refsFor(spec);
  $('dlr-stats').innerHTML = [
    dlrStatRow('Мощность', spec.powerHp, ref.power, `${spec.powerHp} л.с.`, spec.powerHp - cur.powerHp, 0),
    dlrStatRow('Масса', spec.mass, ref.mass, `${spec.mass} кг`, spec.mass - cur.mass, 0, true),
    dlrStatRow('Сцепление', spec.gripMu, ref.grip, spec.gripMu.toFixed(2), spec.gripMu - cur.gripMu, 2),
    dlrStatRow('1/4 мили', 100 - (t402 - 6) * 6.5, 100, `${t402.toFixed(2)} с`, t402 - curTime, 2, true),
  ].join('');

  // цена и кнопка
  $('dlr-price').textContent = `$${fmtMoney(car.price)}`;
  const buy = $('dlr-buy');
  if (isActive) {
    buy.textContent = 'В гараже';
    buy.disabled = true;
    buy.className = 'btn btn-ghost dlr-buy-btn';
  } else if (owned) {
    buy.textContent = 'Сделать активной';
    buy.disabled = false;
    buy.className = 'btn btn-ghost dlr-buy-btn';
  } else {
    const afford = s.cash >= car.price;
    buy.textContent = afford ? 'Купить' : 'Не хватает денег';
    buy.disabled = !afford;
    buy.className = `btn ${afford ? 'btn-primary' : 'btn-ghost'} dlr-buy-btn`;
  }
  buy.onclick = () => {
    if (owned) {
      s.activeCarId = car.id;
      writeSave(s);
      renderDealer();
      renderGarage();
      toast(`${car.name} — активная машина`, 'ok');
      return;
    }
    if (s.cash < car.price) { toast('Не хватает денег', 'warn'); return; }
    s.cash -= car.price;
    s.cars.push({
      carId: car.id,
      upgrades: Object.fromEntries(PARTS.map((p) => [p.id, 0])),
      tuned: { nitro: 0.5, drive: 0.5, tire: 0.5 },
    });
    s.activeCarId = car.id;
    writeSave(s);
    renderDealer();
    renderGarage();
    toast(`${car.name} — в гараже`, 'ok');
  };

  // лента машин тира
  $('dlr-strip').innerHTML = pool.map((c, i) => {
    const own = s.cars.some((x) => x.carId === c.id);
    const active = s.activeCarId === c.id;
    return `<button class="dlr-tile${i === dealer.index ? ' is-on' : ''}${active ? ' is-active-car' : ''}" data-i="${i}">
      <img src="${artSrc(artOf(c), 'hero')}" alt="" loading="lazy" draggable="false">
      <span class="dlr-tile-name">${c.name}</span>
      <span class="dlr-tile-price">${active ? 'в гараже' : own ? 'куплена' : `$${fmtMoney(c.price)}`}</span>
    </button>`;
  }).join('');
  $('dlr-strip').querySelectorAll('.dlr-tile').forEach((el) => {
    el.onclick = () => { dealer.index = Number(el.dataset.i); renderDealer(); };
  });

  const step = (d) => { dealer.index = (dealer.index + d + pool.length) % pool.length; renderDealer(); };
  $('dlr-prev').onclick = () => step(-1);
  $('dlr-next').onclick = () => step(1);
}

/**
 * Строка характеристики в дилершипе: бар + значение + дельта к текущей машине.
 * invert=true — меньше значит лучше (масса, время), такая дельта красится в зелёный.
 */
function dlrStatRow(name, value, max, label, delta = 0, digits = 0, invert = false) {
  const pct = Math.max(4, Math.min(100, (value / max) * 100));
  const good = invert ? delta < 0 : delta > 0;
  const shown = Math.abs(delta) >= (digits ? 0.005 : 0.5);
  const tag = shown
    ? `<em class="${good ? 'dlr-good' : 'dlr-bad'}">${delta > 0 ? '+' : '−'}${Math.abs(delta).toFixed(digits)}</em>`
    : '';
  return `<div class="stat-row">
    <span class="stat-name">${name}</span>
    <span class="stat-track"><i class="stat-fill${invert ? ' stat-fill--amber' : ''}" style="width:${pct}%"></i></span>
    <span class="stat-val">${label}${tag}</span>
  </div>`;
}

// ============ СОБЫТИЯ ============
function poke(el, ms = 150) {
  if (!el) return;
  el.classList.add('pressed');
  clearTimeout(el._pokeTimer);
  el._pokeTimer = setTimeout(() => el.classList.remove('pressed'), ms);
}

function wire() {
  $('btn-race-402').onclick = () => startRace('regulation', 402);
  $('btn-race-804').onclick = () => startRace('regulation', 804);
  $('btn-testrun').onclick = () => {
    const spec = specFor(activeOwned(), app.career);
    const q = simulateRace(spec, { distance: 402, launchQuality: 1 });
    const h = simulateRace(spec, { distance: 804, launchQuality: 1 });
    toast(`Стенд: ${q.time.toFixed(2)} с / ${h.time.toFixed(2)} с · ${Math.round(h.topSpeedKmh)} км/ч`);
  };
  $('btn-dealer').onclick = () => {
    dealer.tier = carById(activeOwned().carId).tier;
    dealer.index = 0;
    renderDealer();
    showScreen('dealer');
  };
  $('btn-dealer-back').onclick = () => { renderGarage(); showScreen('garage'); };
  $('btn-result-ok').onclick = () => { app.race.stop(); renderGarage(); showScreen('garage'); };
  $('btn-fs').onclick = () => toggleFullscreen();
  $('rotate-close').onclick = () => $('rotate-hint').classList.add('dismissed');
  $('btn-reset').onclick = () => {
    if (!confirm('Удалить сохранение и выбрать карьеру заново?')) return;
    clearSave();
    app.save = null;
    renderCareers();
    showScreen('career');
  };

  const shiftPad = $('pad-shift');
  const nitroPad = $('pad-nitro');
  const vib = (pattern) => { try { navigator.vibrate?.(pattern); } catch { /* нет вибро */ } };
  const fireShift = () => {
    primeAudio();
    if (app.race.phase === 'launch') {
      // на старте лапка — это газ: держим, чтобы вывести стрелку в зелёную зону
      app.race.setThrottle(true);
      return;
    }
    const q = app.race.tapShift();
    if (!q) { sfxPress(); vib(8); return; }
    sfxShift(q);
    if (q === 'perfect' || q === 'good') sfxPop();
    // вибрация отвечает на качество переключения
    if (q === 'perfect') vib([0, 16, 26, 14, 20, 12]);
    else if (q === 'good') vib([0, 14, 18, 10]);
    else vib([0, 30, 46, 26]);
  };
  shiftPad.addEventListener('pointerdown', (e) => { e.preventDefault(); poke(shiftPad, 150); fireShift(); });
  const releaseGas = () => {
    shiftPad.classList.remove('pressed');
    if (app.race.phase === 'launch') app.race.setThrottle(false);
  };
  shiftPad.addEventListener('pointerup', releaseGas);
  shiftPad.addEventListener('pointercancel', releaseGas);
  shiftPad.addEventListener('pointerleave', releaseGas);

  nitroPad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    primeAudio();
    poke(nitroPad, 170);
    const fired = app.race.tapNitro();
    if (fired) { sfxNitro(); vib([0, 12, 18, 20, 26]); }
  });
  nitroPad.addEventListener('pointerup', () => nitroPad.classList.remove('pressed'));
  window.addEventListener('pointerdown', primeAudio, { once: true });

  // iOS/Safari: долгое нажатие на лапку не должно открывать меню «выделить/скопировать»
  const noCallout = (e) => {
    if (e.target.closest?.('.pad, .dash, #screen-race, #race-canvas')) e.preventDefault();
  };
  document.addEventListener('contextmenu', noCallout);
  document.addEventListener('selectstart', (e) => {
    if (e.target.closest?.('.pad, .dash, #race-canvas')) e.preventDefault();
  });
  // гасим «долгое нажатие» на самой сцене — иначе Safari включает лупу
  document.addEventListener('touchstart', (e) => {
    if (e.target.closest?.('.pad, #race-canvas') && e.touches.length > 1) e.preventDefault();
  }, { passive: false });

  // если Safari всё же успел начать выделение — тут же снимаем его и закрываем меню
  const killSelection = () => {
    const sel = window.getSelection?.();
    if (sel && !sel.isCollapsed) sel.removeAllRanges();
  };
  document.addEventListener('selectionchange', killSelection);
  document.addEventListener('touchend', () => setTimeout(killSelection, 0), { passive: true });
  document.addEventListener('contextmenu', killSelection);

  window.addEventListener('keyup', (e) => {
    if (e.code !== 'Space') return;
    $('pad-shift').classList.remove('pressed');
    if (app.race.phase === 'launch') app.race.setThrottle(false);
  });

  window.addEventListener('keydown', (e) => {
    if (!$('screen-race').classList.contains('is-active')) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (e.repeat) return;
      const el = $('pad-shift');
      el.classList.add('pressed');
      if (app.race.phase === 'launch') {
        app.race.setThrottle(true);
      } else {
        setTimeout(() => el.classList.remove('pressed'), 150);
        const q = app.race.tapShift();
        if (q) {
          sfxShift(q);
          vib(q === 'perfect' ? [0, 16, 26, 14, 20, 12] : q === 'good' ? [0, 14, 18, 10] : [0, 30, 46, 26]);
        } else {
          sfxPress();
          vib(8);
        }
      }
    }
    if (e.code === 'KeyN') {
      const fired = app.race.tapNitro();
      const el = $('pad-nitro');
      el.classList.add('pressed');
      setTimeout(() => el.classList.remove('pressed'), 170);
      if (fired) { sfxNitro(); vib([0, 12, 18, 20, 26]); }
    }
  });
}

// ============ СТАРТ ============
registerSW();
loadArt();   // фотореалистичные рендеры: 10 webp ≈ 450 КБ, грузим на загрузочном экране
initRace();
mountSeg(raceEls.speedSeg, 3);
mountSeg(raceEls.gearSeg, 2);
wire();
runLoading();

window.__app = app;
