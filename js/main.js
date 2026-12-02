// Точка входа: экраны, экономика, связка UI ↔ симуляция.
import { CARS, carById, carsByTier } from './data/cars.js';
import { CAREERS, careerById } from './data/careers.js';
import { RaceView } from './ui/race.js';
import { simulateRace } from './sim/engine.js';
import {
  PARTS, MAX_STAGE, newSave, readSave, writeSave, clearSave,
  upgradeCost, specFor, payout, fmtMoney,
} from './state.js';

const $ = (id) => document.getElementById(id);
const app = {
  save: null,
  career: null,
  race: null,
  lastRace: { mode: 'regulation', distance: 402 },
};

// ---------------- PWA / ПОЛНЫЙ ЭКРАН ----------------
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  const https = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!https) return;

  const hadController = !!navigator.serviceWorker.controller;
  let refreshing = false;
  // новый воркер забрал управление → перезагружаемся один раз, без цикла
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || refreshing) return;
    refreshing = true;
    location.reload();
  });

  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
      const check = () => reg.update().catch(() => {});
      setTimeout(check, 4000);              // проверка обновления после запуска
      setInterval(check, 30 * 60 * 1000);   // и раз в полчаса
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
    } catch { /* офлайн-режим недоступен — не критично */ }
  });

  showBuildVersion();
}

/** Показывает версию сборки в подвале загрузочного экрана (файл пишет CI). */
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
  } catch { /* локальная разработка без version.json */ }
}

/** Полный экран + попытка зафиксировать альбомную ориентацию (Android). */
async function goFullscreen() {
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    }
  } catch { /* iOS Safari не поддерживает — работает режим PWA */ }
  try { await screen.orientation?.lock?.('landscape'); } catch { /* не критично */ }
}

async function toggleFullscreen() {
  if (document.fullscreenElement) {
    try { await document.exitFullscreen(); } catch { /* ignore */ }
  } else {
    await goFullscreen();
  }
}

// ---------------- ЭКРАНЫ ----------------
function showScreen(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  $(`screen-${id}`).classList.add('active');
}

// ---------------- ЗАГРУЗКА ----------------
const LOAD_STEPS = [
  ['Чтение конфигов машин…', 12],
  ['Инициализация продольной физики (60 Гц)…', 26],
  ['Расчёт кривых момента и передач…', 42],
  ['Генерация ночного города…', 58],
  ['Компиляция шейдеров дороги…', 72],
  ['Проверка сохранения…', 88],
  ['Готово', 100],
];

function runLoading() {
  const fill = $('load-fill');
  const status = $('load-status');
  const checks = $('load-checks');
  let i = 0;
  const tick = () => {
    if (i >= LOAD_STEPS.length) {
      const saved = readSave();
      const btn = $('load-go');
      btn.classList.remove('hidden');
      btn.textContent = saved ? 'ПРОДОЛЖИТЬ КАРЬЕРУ →' : 'ВЫБРАТЬ КАРЬЕРУ →';
      btn.onclick = () => {
        goFullscreen();
        if (saved) { adoptSave(saved); renderGarage(); showScreen('garage'); }
        else { renderCareers(); showScreen('career'); }
      };
      return;
    }
    const [text, pct] = LOAD_STEPS[i];
    status.textContent = text;
    fill.style.width = `${pct}%`;
    const line = document.createElement('div');
    line.className = 'ok';
    line.textContent = `✓ ${text.replace('…', '')}`;
    checks.appendChild(line);
    i += 1;
    setTimeout(tick, 240 + Math.random() * 260);
  };
  tick();
}

// ---------------- КАРЬЕРА ----------------
function renderCareers() {
  const grid = $('career-grid');
  grid.innerHTML = '';
  const saved = readSave();
  $('career-save-slot').textContent = saved ? 'есть сохранение — оно будет перезаписано' : '';
  for (const c of CAREERS) {
    const car = carById(c.startCar);
    const el = document.createElement('button');
    el.className = 'career-card';
    el.innerHTML = `
      <div class="career-tag" style="color:${c.color}">${c.tag}</div>
      <div class="career-name">${c.name}</div>
      ${c.lines.map((l) => `<div class="career-line">${l}</div>`).join('')}
      <ul class="career-perks">${c.perks.map((p) => `<li>${p.text}</li>`).join('')}</ul>
      <div class="career-start">
        Старт: <span style="color:${c.color}">${car.name}</span> ·
        ${fmtMoney(c.startCash)} денег · ${c.startGold} золота
      </div>`;
    el.onclick = () => {
      if (readSave() && !confirm('Сохранение будет перезаписано. Начать новую карьеру?')) return;
      goFullscreen();
      app.save = newSave(c.id);
      writeSave(app.save);
      adoptSave(app.save);
      renderGarage();
      showScreen('garage');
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

// ---------------- ГАРАЖ ----------------
function renderGarage() {
  const s = app.save;
  if (!s) return;
  $('garage-career').textContent = app.career.name;
  $('w-cash').textContent = `$${fmtMoney(s.cash)}`;
  $('w-gold').textContent = `◆ ${s.gold}`;

  const owned = activeOwned();
  const spec = specFor(owned, app.career);
  const base = carById(owned.carId);

  $('car-visual').innerHTML = carSvg(spec.color);
  $('car-name').textContent = spec.name;
  $('car-arch').textContent = `Тир ${spec.tier} · ${spec.archetype}`;
  $('car-note').textContent = spec.note;

  const t402 = simulateRace(spec, { distance: 402, launchQuality: 1 });
  const t804 = simulateRace(spec, { distance: 804, launchQuality: 1 });

  $('car-stats').innerHTML = [
    stat('Мощность', `${spec.powerHp} л.с.`, '', spec.powerHp - base.powerHp),
    stat('Масса', `${spec.mass} кг`, spec.mass < base.mass ? '−' : '', spec.mass - base.mass),
    stat('Сцепление', spec.gripMu.toFixed(2), '', 0),
    stat('1/4 мили', `${t402.time.toFixed(2)} с`, '', 0),
  ].join('');

  // апгрейды
  const partsEl = $('parts');
  partsEl.innerHTML = '';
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
        if (s.cash < cost) return;
        s.cash -= cost;
        owned.upgrades[p.id] = stage + 1;
        writeSave(s);
        renderGarage();
      };
    }
    partsEl.appendChild(row);
  }

  // тюнинг
  renderTune(owned);
  renderPredict(spec);
  $('btn-dealer').disabled = false;
}

function stat(k, v, sign, delta) {
  const dd = delta !== 0 && Number.isFinite(delta) ? `<span style="color:${delta > 0 ? 'var(--green)' : 'var(--red)'};font-size:10px"> ${delta > 0 ? '+' : ''}${delta}</span>` : '';
  return `<div class="stat"><div class="stat-k">${k}</div><div class="stat-v">${v}${dd}</div></div>`;
}

function driveLabel(d) {
  return { RWD: 'задний привод', AWD: 'полный привод', FWD: 'передний привод' }[d] ?? d;
}

function renderTune(owned) {
  const el = $('tune');
  el.innerHTML = `
    <div class="tune-row">
      <label>Нитро: мощность ↔ длительность <b id="tn-v"></b></label>
      <input type="range" min="0" max="100" value="${owned.tuned.nitro * 100}" id="tn-nitro">
    </div>
    <div class="tune-row">
      <label>Редуктор: разгон ↔ максималка <b id="td-v"></b></label>
      <input type="range" min="0" max="100" value="${owned.tuned.drive * 100}" id="tn-drive">
    </div>
    <div class="tune-row">
      <label>Давление в шинах: сцепление ↔ разгон <b id="tt-v"></b></label>
      <input type="range" min="0" max="100" value="${owned.tuned.tire * 100}" id="tn-tire">
    </div>`;

  const refresh = () => {
    const baseCar = carById(owned.carId);
    owned.tuned.nitro = +$('tn-nitro').value / 100;
    owned.tuned.drive = +$('tn-drive').value / 100;
    owned.tuned.tire = +$('tn-tire').value / 100;
    $('tn-v').textContent = `${Math.round(100 - owned.tuned.nitro * 100)}% / ${Math.round(owned.tuned.nitro * 100)}%`;
    $('td-v').textContent = `${Math.round(100 - owned.tuned.drive * 100)} / ${Math.round(owned.tuned.drive * 100)}`;
    $('tt-v').textContent = `${Math.round(100 - owned.tuned.tire * 100)} / ${Math.round(owned.tuned.tire * 100)}`;
    const spec = specFor(owned, app.career);
    renderPredict(spec);
    $('car-stats').innerHTML = [
      stat('Мощность', `${spec.powerHp} л.с.`, '', spec.powerHp - baseCar.powerHp),
      stat('Масса', `${spec.mass} кг`, '', spec.mass - baseCar.mass),
      stat('Сцепление', spec.gripMu.toFixed(2), '', 0),
      stat('1/4 мили', `${simulateRace(spec, { distance: 402, launchQuality: 1 }).time.toFixed(2)} с`, '', 0),
    ].join('');
    writeSave(app.save);
  };
  ['tn-nitro', 'tn-drive', 'tn-tire'].forEach((id) => $(id).addEventListener('input', refresh));
  refresh();
}

function renderPredict(spec) {
  const q = simulateRace(spec, { distance: 402, launchQuality: 1 });
  const h = simulateRace(spec, { distance: 804, launchQuality: 1 });
  $('predict').innerHTML = [
    '<div class="stat"><div class="stat-k">1/4 мили</div><div class="stat-v">' + q.time.toFixed(2) + ' с</div></div>',
    '<div class="stat"><div class="stat-k">1/2 мили</div><div class="stat-v">' + h.time.toFixed(2) + ' с</div></div>',
    '<div class="stat"><div class="stat-k">Максималка</div><div class="stat-v">' + Math.round(h.topSpeedKmh) + ' км/ч</div></div>',
    '<div class="stat"><div class="stat-k">Привод</div><div class="stat-v" style="font-size:13px">' + spec.drive + '</div></div>',
  ].join('');
}

function carSvg(color) {
  return `<svg viewBox="0 0 240 90" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${color}"/>
        <stop offset="1" stop-color="#000" stop-opacity=".75"/>
      </linearGradient>
    </defs>
    <ellipse cx="120" cy="76" rx="92" ry="7" fill="#000" opacity=".45"/>
    <path d="M28 62 Q30 44 52 42 L74 30 Q86 22 108 21 L150 21 Q172 23 184 34 L204 46 Q214 50 213 62 L213 66 Q213 70 208 70 L34 70 Q28 70 28 66 Z"
      fill="url(#g)" stroke="rgba(255,255,255,.10)"/>
    <path d="M84 33 Q92 26 110 25 L148 25 Q164 27 174 36 L96 36 Z" fill="rgba(150,200,235,.30)"/>
    <circle cx="66" cy="70" r="15" fill="#0b0d11" stroke="#2a313a" stroke-width="3"/>
    <circle cx="66" cy="70" r="6" fill="#39424e"/>
    <circle cx="172" cy="70" r="15" fill="#0b0d11" stroke="#2a313a" stroke-width="3"/>
    <circle cx="172" cy="70" r="6" fill="#39424e"/>
    <rect x="196" y="50" width="14" height="7" rx="2" fill="#ff4b3a" opacity=".85"/>
    <rect x="34" y="66" width="26" height="4" rx="2" fill="#2a313a"/>
  </svg>`;
}

// ---------------- ГОНКА ----------------
const raceEls = {
  canvas: $('race-canvas'),
  needle: $('tach-needle'),
  zone: $('tach-zone'),
  speed: $('hud-speed'),
  gear: $('hud-gear'),
  dist: $('dist-fill'),
  nitro: $('nitro-fill'),
  nitroBar: document.querySelector('.nitro-bar'),
  gap: $('hud-gap'),
  flash: $('race-flash'),
};

function initRace() {
  app.race = new RaceView(raceEls);
  app.race.onFinish = onRaceFinish;
}

function opponentFor(spec, distance) {
  const pool = carsByTier(spec.tier).filter((c) => c.id !== spec.id);
  const pick = pool[Math.floor(Math.random() * pool.length)] ?? spec;
  const progress = Math.min(1, app.save.races / 30);
  // соперник слабее на старте тира и сильнее к концу — без читов, просто его апгрейды
  const upMul = 0.86 + progress * 0.26 + Math.random() * 0.06;
  const oppSpec = {
    ...pick,
    powerHp: Math.round(pick.powerHp * upMul),
    color: pick.color,
  };
  return {
    spec: oppSpec,
    driver: { accuracy: 0.80 + progress * 0.16, earlyShift: 0.5 },
    name: pick.name,
  };
}

function startRace(mode, distance) {
  goFullscreen();
  const owned = activeOwned();
  const spec = specFor(owned, app.career);
  const opp = opponentFor(spec, distance);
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
  const spec = specFor(owned, app.career);
  const base = carById(owned.carId);
  const cash = payout({
    car: base, mode: app.lastRace.mode, perfectShifts: r.perfectShifts, won: r.won, career: app.career,
  });

  app.save.cash += cash;
  app.save.races += 1;
  if (r.won) app.save.wins += 1;
  writeSave(app.save);

  $('result-title').textContent = r.won ? 'ПОБЕДА' : 'ПРОИГРЫШ';
  $('result-title').className = `result-title ${r.won ? 'win' : 'lose'}`;
  $('result-times').innerHTML = `
    <div class="stat"><div class="stat-k">Твоё время</div><div class="stat-v">${r.playerTime.toFixed(2)} с</div></div>
    <div class="stat"><div class="stat-k">Соперник</div><div class="stat-v">${r.opponentTime.toFixed(2)} с</div></div>`;
  const diff = r.playerTime - r.opponentTime;
  $('result-stats').innerHTML = `
    <div>Разница: <b>${diff > 0 ? '+' : ''}${diff.toFixed(2)} с</b></div>
    <div>Perfect shift: <b>${r.perfectShifts}</b> · промахи: <b>${r.badShifts}</b></div>
    <div>Скорость на финише: <b>${Math.round(r.playerSpeedAtFinish)} км/ч</b></div>
    <div>Дистанция: <b>${app.lastRace.distance} м</b> · соперник: <b>${app.lastRace.opponentName}</b></div>`;
  $('result-payout').textContent = `+ $${cash.toLocaleString('ru-RU')}`;

  setTimeout(() => showScreen('result'), 60);
}

// ---------------- ДИЛЕРШИП ----------------
function renderDealer() {
  const s = app.save;
  $('d-cash').textContent = `$${fmtMoney(s.cash)}`;
  const grid = $('dealer-grid');
  grid.innerHTML = '';
  const maxTier = Math.max(...s.cars.map((c) => carById(c.carId).tier));
  for (const car of CARS.filter((c) => !c.locked && c.tier <= maxTier + 1)) {
    const ownedAlready = s.cars.some((c) => c.carId === car.id);
    const locked = car.tier > maxTier + 1;
    const el = document.createElement('div');
    el.className = 'dealer-item';
    el.innerHTML = `
      <div>
        <div class="dealer-name">${car.name} <span class="muted">тир ${car.tier}</span></div>
        <div class="dealer-sub">${car.archetype} · ${driveLabel(car.drive)} · ${car.powerHp} л.с. · ${car.mass} кг</div>
      </div>
      ${ownedAlready
        ? '<div class="dealer-owned">в гараже</div>'
        : `<button class="dealer-buy" ${s.cash < car.price ? 'disabled' : ''}>$${fmtMoney(car.price)}</button>`}`;
    if (!ownedAlready) {
      el.querySelector('button').onclick = () => {
        if (s.cash < car.price) return;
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
      };
    }
    grid.appendChild(el);
  }
}

// ---------------- СОБЫТИЯ ----------------
function wire() {
  $('load-go').addEventListener('click', () => {});
  $('btn-race-402').onclick = () => startRace('regulation', 402);
  $('btn-race-804').onclick = () => startRace('regulation', 804);
  $('btn-testrun').onclick = () => {
    const spec = specFor(activeOwned(), app.career);
    const q = simulateRace(spec, { distance: 402, launchQuality: 1 });
    const h = simulateRace(spec, { distance: 804, launchQuality: 1 });
    alert(`Стенд (идеальное вождение):\n1/4 мили: ${q.time.toFixed(2)} с\n1/2 мили: ${h.time.toFixed(2)} с\nМаксималка: ${Math.round(h.topSpeedKmh)} км/ч`);
  };
  $('btn-fs').onclick = () => toggleFullscreen();
  $('rotate-close').onclick = () => $('rotate-hint').classList.add('dismissed');
  $('btn-dealer').onclick = () => { renderDealer(); showScreen('dealer'); };
  $('btn-dealer-back').onclick = () => { renderGarage(); showScreen('garage'); };
  $('btn-result-ok').onclick = () => { app.race.stop(); renderGarage(); showScreen('garage'); };
  $('btn-reset').onclick = () => {
    if (!confirm('Удалить сохранение и выбрать карьеру заново?')) return;
    clearSave();
    app.save = null;
    renderCareers();
    showScreen('career');
  };

  $('pad-shift').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (app.race.phase === 'launch') app.race.tapLaunch();
    else app.race.tapShift();
  });
  $('pad-nitro').addEventListener('pointerdown', (e) => { e.preventDefault(); app.race.tapNitro(); });

  window.addEventListener('keydown', (e) => {
    if (!$('screen-race').classList.contains('active')) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (app.race.phase === 'launch') app.race.tapLaunch();
      else app.race.tapShift();
    }
    if (e.code === 'KeyN') app.race.tapNitro();
  });
}

// ---------------- СТАРТ ----------------
registerSW();
initRace();
wire();
runLoading();

// для отладки в консоли
window.__app = app;
