// Точка входа: экраны, экономика, связка UI ↔ симуляция.
import { mountSeg } from './ui/seg.js';
import { sfxShift, sfxNitro, sfxPress, sfxPop, primeAudio } from './ui/audio.js';
import { CARS, carById, carsByTier, TIER_NAMES } from './data/cars.js';
import { CAREERS, careerById } from './data/careers.js';
import { STORY, chapterAt, storyLength } from './data/story.js';
import { TRACKS, trackById } from './data/tracks.js';
import { RaceView } from './ui/race.js';
import { carSvg } from './ui/carSvg.js';
import { artOf, artImage, artSrc, loadArt, loadCarArt, carImage } from './ui/carArt.js';
import { simulateRace } from './sim/engine.js';
import {
  PARTS, MAX_STAGE, newSave, readSave, writeSave, clearSave,
  upgradeCost, fullUpgradeCost, specFor, payout, fmtMoney, sellPrice,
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
  ['Чтение конфигов автопарка', 12],
  ['Инициализация продольной физики', 26],
  ['Расчёт кривых момента и передач', 40],
  ['Сборка фотореалистичных рендеров', 56],
  ['Построение ночного города', 70],
  ['Компиляция материалов дороги', 82],
  ['Прогрев интерфейса', 92],
  ['Готово', 100],
];

const LOAD_TIPS = [
  'Держи газ в зелёной зоне тахометра — старт получится мягче и быстрее.',
  'Идеальное переключение — стрелка у самой красной зоны. Промахнулся — потерял корпус.',
  'Нитро даёт лишь пару секунд: жми, когда уже держится сцепление.',
  'Полмили — это не рывок, а терпение: первая передача тут живёт дольше.',
  'Апгрейды дешевле у «Гаражной легенды» — там скидка 15% на все детали.',
  'На 1/2 мили выигрывает не мощность, а поздние переключения без потерь.',
  'Каждая глава сюжета даёт деньги, но и соперника сильнее предыдущего.',
  'После финиша машина катится — не сбрасывай газ раньше времени.',
];

function runLoading() {
  const fill = $('load-fill');
  const status = $('load-status');
  const pct = $('load-pct');
  const list = $('load-checks');
  const tip = $('load-tip');
  let i = 0;

  tip.textContent = LOAD_TIPS[Math.floor(Math.random() * LOAD_TIPS.length)];

  const tick = () => {
    if (i >= LOAD_STEPS.length) {
      const saved = readSave();
      const btn = $('load-go');
      btn.classList.remove('hidden');
      btn.textContent = saved ? 'В МЕНЮ' : 'ВЫБРАТЬ КАРЬЕРУ';
      btn.onclick = () => {
        goFullscreen();
        if (saved) { adoptSave(saved); goMenu(); }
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
    li.style.animationDelay = '0ms';
    if (i > 0) list.lastElementChild?.classList.add('done');
    list.appendChild(li);
    i += 1;
    setTimeout(tick, 170 + Math.random() * 220);
  };
  tick();
}

// ============ ГЛАВНОЕ МЕНЮ ============
function goMenu() {
  renderMenu();
  showScreen('menu');
}

function renderMenu() {
  const s = app.save;
  if (!s) return;
  $('m-cash').textContent = s.cash.toLocaleString('ru-RU');
  $('m-gold').textContent = s.gold;
  $('menu-career').textContent = app.career.name;

  const total = storyLength(app.career.id);
  const idx = Math.min(s.story.chapter, total);
  const ch = chapterAt(app.career.id, idx);
  const done = idx >= total;

  $('tile-story-sub').textContent = `${idx} из ${total} глав`;
  $('menu-kicker').textContent = done ? `Сюжет пройден · ${total} из ${total}` : `Глава ${idx + 1} из ${total}`;
  $('menu-title').textContent = done ? app.career.name : ch.title;
  $('menu-sub').textContent = done
    ? 'Все соперники позади. Можно переигрывать главы, прокачивать гараж и гонять свободно.'
    : `Соперник: ${ch.rival} · ${carById(ch.rivalCar).name} · ${ch.distance === 402 ? '1/4' : '1/2'} мили · приз $${ch.reward.toLocaleString('ru-RU')}`;
  $('btn-story').textContent = done ? 'СЮЖЕТ · ВСЕ ГЛАВЫ' : 'ПРОДОЛЖИТЬ СЮЖЕТ';

  // сводка по активной машине — как карточка авто в меню CSR
  const spec = specFor(activeOwned(), app.career);
  const q = simulateRace(spec, { distance: 402, launchQuality: 1 });
  $('menu-stats').innerHTML = `
    <div class="mstat"><span class="mstat-k">Машина</span><b class="mstat-v">${spec.name}</b></div>
    <div class="mstat"><span class="mstat-k">Индекс</span><b class="mstat-v mstat-v--pp">${Math.round(10000 / q.time)}</b></div>
    <div class="mstat"><span class="mstat-k">Мощность</span><b class="mstat-v">${Math.round(spec.powerHp)}<small>л.с.</small></b></div>
    <div class="mstat"><span class="mstat-k">1/4 мили</span><b class="mstat-v">${q.time.toFixed(2)}<small>с</small></b></div>
    <div class="mstat"><span class="mstat-k">Привод</span><b class="mstat-v mstat-v--txt">${spec.drive}</b></div>`;

  // машина на подиуме
  const wrap = $('menu-car');
  const cls = artOf(spec);
  const hero = carImage(spec, 'hero');
  wrap.innerHTML = '';
  if (hero) {
    const img = document.createElement('img');
    img.className = 'car-hero';
    img.src = hero.src;
    img.alt = spec.name;
    img.draggable = false;
    wrap.appendChild(img);
  } else {
    wrap.innerHTML = carSvg(spec.color, spec.tier);
    loadArt([cls]).then(() => { if ($('screen-menu').classList.contains('is-active')) renderMenu(); });
  }
}

// ============ ДИАЛОГ ============
const dlg = { lines: [], i: 0, onGo: null };

function openDialogue({ name, tag, lines, goLabel = 'ДАЛЬШЕ', onGo }) {
  dlg.lines = (lines ?? []).filter(Boolean);
  dlg.i = 0;
  dlg.onGo = onGo;
  $('dlg-name').textContent = name;
  $('dlg-tag').textContent = tag;
  $('dlg-ava').textContent = (name.match(/[A-Za-zА-Яа-яЁё]/) ?? ['К'])[0].toUpperCase();
  $('dlg-go').textContent = goLabel;
  $('dialogue').classList.remove('hidden');
  paintDialogue();
}

function paintDialogue() {
  const text = $('dlg-text');
  text.textContent = dlg.lines[dlg.i] ?? '';
  text.classList.remove('in');
  void text.offsetWidth;
  text.classList.add('in');
  $('dlg-step').textContent = dlg.lines.length > 1 ? `${dlg.i + 1} / ${dlg.lines.length}` : '';
  const last = dlg.i >= dlg.lines.length - 1;
  $('dlg-go').textContent = last ? (dlg._final ?? 'ДАЛЬШЕ') : 'ДАЛЬШЕ';
}

function dlgAdvance() {
  if (dlg.i < dlg.lines.length - 1) {
    dlg.i += 1;
    paintDialogue();
    return;
  }
  closeDialogue();
  const fn = dlg.onGo;
  dlg.onGo = null;
  fn?.();
}

function closeDialogue() { $('dialogue').classList.add('hidden'); }

// ============ СЮЖЕТ ============
function renderStory() {
  const s = app.save;
  if (!s) return;
  const line = STORY[app.career.id];
  $('s-cash').textContent = s.cash.toLocaleString('ru-RU');
  $('story-title').textContent = line?.title ?? 'Сюжет';
  $('story-logline').textContent = line?.logline ?? '';

  const total = storyLength(app.career.id);
  const cur = s.story.chapter;
  const list = $('story-list');
  list.innerHTML = '';

  for (let i = 0; i < total; i += 1) {
    const ch = chapterAt(app.career.id, i);
    const state = i < cur ? 'done' : i === cur ? 'current' : 'locked';
    const rival = carById(ch.rivalCar);
    // прикидка: твоё время против времени соперника этой главы (сток × множитель мощности)
    const mySpec = specFor(activeOwned(), app.career);
    const mine = simulateRace(mySpec, { distance: ch.distance, launchQuality: 1 }).time;
    const theirs = storyOpponent(ch, i, mySpec).time;
    const odds = mine < theirs ? 'fast' : 'slow';
    const el = document.createElement('button');
    el.className = `story-card is-${state}`;
    el.innerHTML = `
      <div class="story-num">${state === 'done' ? '✓' : i + 1}</div>
      <div class="story-main">
        <div class="story-ch-title">${ch.title}</div>
        <div class="story-ch-rival">${ch.rival} · ${rival.name}</div>
        <div class="story-ch-meta">
          <span>${ch.distance === 402 ? '1/4 мили' : '1/2 мили'}</span>
          <span>приз $${ch.reward.toLocaleString('ru-RU')}</span>
          <span class="story-odds story-odds--${odds}">ты ${mine.toFixed(2)} · он ${theirs.toFixed(2)}</span>
        </div>
      </div>
      <div class="story-thumb" data-cls="${artOf(rival)}"></div>
      <div class="story-state"><b>${state === 'locked' ? 'закрыто' : state === 'done' ? 'пройдено' : 'гонка'}</b><i>${trackById(ch.track ?? 'night').name}</i></div>`;
    const art = carImage(rival, 'side');
    const thumb = el.querySelector('.story-thumb');
    if (art) { const im = document.createElement('img'); im.src = art.src; im.alt = rival.name; im.draggable = false; thumb.appendChild(im); }
    el.onclick = () => {
      if (state === 'locked') { toast('Сначала пройди предыдущую главу'); return; }
      playChapter(i);
    };
    list.appendChild(el);
  }
}

function playChapter(index) {
  const ch = chapterAt(app.career.id, index);
  if (!ch) return;
  const rival = carById(ch.rivalCar);
  dlg._final = 'ПОГНАЛИ';
  openDialogue({
    name: ch.rival,
    tag: `${ch.distance === 402 ? '1/4' : '1/2'} мили · ${rival.name}`,
    lines: ch.before,
    goLabel: 'ПОГНАЛИ',
    onGo: () => startStoryRace(index),
  });
}

/**
 * Соперник главы подстраивается под твою машину: без этого сюжет упирается в стену
 * (на стоковой «классике» невозможно проехать против M3). Глава 1 — соперник на 12%
 * медленнее твоего идеального времени, к финалу — на 2% быстрее.
 * Мощность подбирается бинарным поиском по симуляции, так что время честное.
 */
function storyOpponent(ch, index, playerSpec) {
  const rival = carById(ch.rivalCar);
  const base = stockSpec(rival);
  const myIdeal = simulateRace(playerSpec, { distance: ch.distance, launchQuality: 1 }).time;
  const target = myIdeal * (1.12 - 0.02 * index);

  const timeAt = (mul) => simulateRace(
    { ...base, powerHp: Math.round(base.powerHp * mul) },
    { distance: ch.distance, launchQuality: 1 },
  ).time;

  let lo = 0.4;   // совсем «уставшая» машина
  let hi = 2.6;   // машина «с коробки и с прошивкой»
  for (let i = 0; i < 12; i += 1) {
    const mid = (lo + hi) / 2;
    if (timeAt(mid) > target) lo = mid; else hi = mid;
  }
  const mul = (lo + hi) / 2;
  const spec = { ...base, powerHp: Math.round(base.powerHp * mul) };

  return { spec, rival, time: timeAt(mul), mul };
}

function startStoryRace(index) {
  const ch = chapterAt(app.career.id, index);
  if (!ch) return;
  const rival = carById(ch.rivalCar);
  const opp = storyOpponent(ch, index, specFor(activeOwned(), app.career));
  const oppSpec = opp.spec;
  const track = trackById(ch.track ?? app.save.track ?? 'night');
  app.lastRace = {
    mode: 'story', distance: ch.distance, story: true, chapter: index,
    opponentName: `${ch.rival} · ${rival.name}`,
    track: track.id, trackName: track.name,
  };
  goFullscreen();
  showScreen('race');
  requestAnimationFrame(() => {
    app.race.resize();
    app.race.start({
      playerSpec: specFor(activeOwned(), app.career),
      opponentSpec: oppSpec,
      opponentDriver: { accuracy: ch.acc, earlyShift: 0.5 },
      distance: ch.distance,
      opponentName: rival.name,
      opponentPP: carRating(oppSpec),
      track,
    });
  });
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
      goMenu();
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
  const hero = carImage(spec, 'hero');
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
  $('car-pp').textContent = `PP ${carRating(spec)}`;
  $('car-tier-badge').textContent = `Тир ${spec.tier}`;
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
  renderGarageStrip();
  renderTrackRow();
  renderRecords();
}

/** Рекорды на кнопках заезда — видно, к чему стремиться. */
function renderRecords() {
  const tr = app.save.track ?? 'night';
  for (const [btn, dist] of [[$('btn-race-402'), 402], [$('btn-race-804'), 804]]) {
    if (!btn) continue;
    const small = btn.querySelector('small');
    const rec = app.save.records?.[`${tr}-${dist}`];
    small.textContent = `${dist === 402 ? '1/4 мили' : '1/2 мили'}${rec ? ` · рекорд ${rec.toFixed(2)}` : ''}`;
  }
}

/** Выбор трассы: своя палитра сцены у каждой. */
function renderTrackRow() {
  const row = $('track-row');
  if (!row) return;
  row.innerHTML = '';
  const cur = app.save.track ?? 'night';
  for (const t of TRACKS) {
    const el = document.createElement('button');
    el.className = `track-chip${t.id === cur ? ' is-on' : ''}`;
    el.style.setProperty('--track-accent', t.accent);
    el.innerHTML = `<i class="track-dot"></i><b>${t.name}</b><span>${t.sub}</span>`;
    el.onclick = () => {
      app.save.track = t.id;
      writeSave(app.save);
      renderTrackRow();
      toast(`Трасса: ${t.name}`);
    };
    row.appendChild(el);
  }
}

/** Нижняя лента своих машин: переключение активной + вход в магазин. */
function renderGarageStrip() {
  const strip = $('garage-strip');
  if (!strip) return;
  strip.innerHTML = '';

  app.save.cars
    .map((c) => ({ c, car: carById(c.carId) }))
    .sort((a, b) => a.car.tier - b.car.tier || a.car.price - b.car.price)
    .forEach(({ c, car }) => {
      const el = document.createElement('button');
      const active = c.carId === app.save.activeCarId;
      el.className = `gs-car${active ? ' is-active' : ''}`;
      el.style.setProperty('--gs-tier', `var(--t${car.tier})`);
      const art = carImage(car, 'side');
      const pp = Math.round(10000 / simulateRace(specFor(c, app.career), { distance: 402, launchQuality: 1 }).time);
      el.innerHTML = `
        <span class="gs-thumb"></span>
        <span class="gs-txt"><b>${car.name}</b><small>Тир ${car.tier} · PP ${pp}</small></span>`;
      const thumb = el.querySelector('.gs-thumb');
      if (art) { const im = document.createElement('img'); im.src = art.src; im.alt = car.name; im.draggable = false; thumb.appendChild(im); }
      else thumb.innerHTML = carSvg(car.color, car.tier);
      el.onclick = () => {
        if (active) return;
        app.save.activeCarId = c.carId;
        writeSave(app.save);
        renderGarage();
        toast(`Активная машина: ${car.name}`);
      };
      strip.appendChild(el);
    });

  const add = document.createElement('button');
  add.className = 'gs-add';
  add.innerHTML = '<span>+</span><small>МАГАЗИН</small>';
  add.onclick = () => { dealer.tier = carById(activeOwned().carId).tier; dealer.index = 0; renderDealer(); showScreen('dealer'); };
  strip.appendChild(add);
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

/** Индекс машины в духе CSR PP: обратная величина времени на 1/4 мили, ~550 (сток-классика) … 1160 (гиперкар). */
function carRating(spec) {
  return Math.round(10000 / simulateRace(spec, { distance: 402, launchQuality: 1 }).time);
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
  downPad: $('pad-down'),
  gap: $('hud-gap'),
  rival: $('hud-rival'),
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

function startRace(mode, distance, trackId) {
  goFullscreen();
  const owned = activeOwned();
  const spec = specFor(owned, app.career);
  const opp = opponentFor(spec);
  const track = trackById(trackId ?? app.save.track ?? 'night');
  app.lastRace = { mode, distance, opponentName: opp.name, track: track.id, trackName: track.name };
  showScreen('race');
  requestAnimationFrame(() => {
    app.race.resize();
    app.race.start({
      playerSpec: spec,
      opponentSpec: opp.spec,
      opponentDriver: opp.driver,
      distance,
      opponentName: opp.name,
      opponentPP: carRating(opp.spec),
      track,
    });
  });
}

function onRaceFinish(r) {
  const owned = activeOwned();
  const base = carById(owned.carId);
  const story = !!app.lastRace.story;
  const chapter = story ? chapterAt(app.career.id, app.lastRace.chapter) : null;

  let cash;
  if (story) {
    cash = r.won ? chapter.reward : Math.round(chapter.reward * 0.15);
  } else {
    cash = payout({
      car: base, mode: app.lastRace.mode, perfectShifts: r.perfectShifts, won: r.won, career: app.career,
      distance: app.lastRace.distance, trackMul: trackById(app.lastRace.track ?? 'night').payMul,
    });
  }

  app.save.cash += cash;
  app.save.races += 1;
  if (r.won) app.save.wins += 1;

  // личный рекорд на трассе и дистанции
  const recKey = `${app.lastRace.track ?? 'night'}-${app.lastRace.distance}`;
  const prev = app.save.records[recKey];
  const isRecord = !prev || r.playerTime < prev;
  if (isRecord) app.save.records[recKey] = +r.playerTime.toFixed(3);

  // продвижение по сюжету — только вперёд и только за победу
  let advanced = false;
  if (story && r.won && app.lastRace.chapter === app.save.story.chapter) {
    app.save.story.chapter += 1;
    advanced = true;
  }
  writeSave(app.save);

  $('result-badge').textContent = story
    ? `ГЛАВА ${app.lastRace.chapter + 1} · ${app.lastRace.distance === 402 ? '1/4' : '1/2'} МИЛИ`
    : (app.lastRace.distance === 402 ? '1/4 МИЛИ' : '1/2 МИЛИ');
  $('result-title').textContent = r.won ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ';
  $('result-title').className = `result-title ${r.won ? 'win' : 'lose'}`;
  const diff = r.playerTime - r.opponentTime;
  $('result-diff').textContent = `${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(2)} с от соперника`;
  $('result-times').innerHTML = `
    <div class="box"><div class="k">Твоё время</div><div class="v">${r.playerTime.toFixed(2)}<small>с</small></div></div>
    <div class="box"><div class="k">Соперник</div><div class="v">${r.opponentTime.toFixed(2)}<small>с</small></div></div>`;
  $('result-diff').textContent += isRecord ? ' · НОВЫЙ РЕКОРД' : '';
  $('result-stats').innerHTML = `
    <div>Трасса: <b>${app.lastRace.trackName ?? 'Ночной город'}</b>${prev ? ` · рекорд <b>${prev.toFixed(2)} с</b>` : ''}</div>
    <div>Perfect shift: <b>${r.perfectShifts}</b> · промахи: <b>${r.badShifts}</b></div>
    <div>Скорость на финише: <b>${Math.round(r.playerSpeedAtFinish)} км/ч</b></div>
    <div>Соперник: <b>${app.lastRace.opponentName}</b></div>
    <div>Всего заездов: <b>${app.save.races}</b></div>`;
  $('result-payout').textContent = `+ $${cash.toLocaleString('ru-RU')}${story && r.won ? ' · приз за главу' : ''}`;

  const storyEl = $('result-story');
  if (story && r.won) {
    const next = chapterAt(app.career.id, app.save.story.chapter);
    storyEl.className = 'result-story';
    storyEl.textContent = advanced ? (next ? `Глава пройдена. Дальше: «${next.title}» — ${next.rival}.` : 'Сюжет пройден до конца. Теперь ты — тот, кого боятся.') : 'Глава уже была пройдена — приз начислен, прогресс не сдвинулся.';
  } else if (story) {
    storyEl.className = 'result-story';
    storyEl.textContent = 'Глава не пройдена. Прокачай машину или переключись точнее — и попробуй снова.';
  } else {
    storyEl.className = 'result-story hidden';
    storyEl.textContent = '';
  }

  $('btn-result-ok').textContent = story ? 'ПРОДОЛЖИТЬ' : 'В ГАРАЖ';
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

  // табы тиров: все пять на виду, закрытые — с замком и подсказкой
  $('dlr-tabs').innerHTML = `
    <span class="dlr-tabs-label">Тир</span>
    ${[1, 2, 3, 4, 5].map((t) => {
      const open = tiers.includes(t);
      const count = CARS.filter((c) => c.tier === t && !c.locked).length;
      return `<button class="dlr-tab${t === dealer.tier ? ' is-on' : ''}${open ? '' : ' is-locked'}" data-tier="${t}">
        Т${t}<i>${open ? count : '·'}</i></button>`;
    }).join('')}
    <span class="dlr-tabs-hint" id="dlr-tabs-hint">${TIER_NAMES[dealer.tier]} · машины верхних тиров открываются с ростом гаража</span>`;
  $('dlr-tabs').querySelectorAll('.dlr-tab').forEach((b) => {
    b.onclick = () => {
      const t = Number(b.dataset.tier);
      if (!tiers.includes(t)) { toast('Этот тир ещё закрыт — купи машину уровнем выше'); return; }
      dealer.tier = t; dealer.index = 0; renderDealer();
    };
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
  const art = carImage(car, 'hero');
  img.src = art ? art.src : artSrc(artOf(car), 'hero');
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
    buy.textContent = 'Выбрать';
    buy.disabled = false;
    buy.className = 'btn btn-ghost dlr-buy-btn';
  } else {
    const afford = s.cash >= car.price;
    buy.textContent = afford ? 'Купить' : 'Не хватает денег';
    buy.disabled = !afford;
    buy.className = `btn ${afford ? 'btn-primary' : 'btn-ghost'} dlr-buy-btn`;
  }
  const sell = $('dlr-sell');
  const price = sellPrice(car, s.cars.find((x) => x.carId === car.id), app.career);
  const canSell = owned && !isActive && s.cars.length > 1;
  sell.classList.toggle('hidden', !canSell);
  if (canSell) {
    sell.textContent = `Продать за $${fmtMoney(price)}`;
    sell.onclick = () => {
      if (!confirm(`Продать ${car.name} за $${fmtMoney(price)}?`)) return;
      s.cars = s.cars.filter((x) => x.carId !== car.id);
      s.cash += price;
      writeSave(s);
      renderGarage();
      renderDealer();
      toast(`Продано: ${car.name} · +$${fmtMoney(price)}`, 'ok');
    };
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
      <img src="${(carImage(c, 'hero') ?? { src: artSrc(artOf(c), 'hero') }).src}" alt="" loading="lazy" draggable="false">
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
  // ---- меню ----
  $('btn-menu-fs').onclick = () => toggleFullscreen();
  $('tile-garage').onclick = () => { renderGarage(); showScreen('garage'); };
  $('tile-dealer').onclick = () => {
    dealer.tier = carById(activeOwned().carId).tier;
    dealer.index = 0;
    renderDealer();
    showScreen('dealer');
  };
  $('tile-story').onclick = () => { renderStory(); showScreen('story'); };
  $('btn-story').onclick = () => {
    const ch = chapterAt(app.career.id, app.save.story.chapter);
    if (!ch) { renderStory(); showScreen('story'); return; }
    playChapter(app.save.story.chapter);
  };
  $('btn-free-race').onclick = () => { renderGarage(); showScreen('garage'); };

  // ---- сюжет ----
  $('btn-story-back').onclick = () => goMenu();
  $('btn-garage-menu').onclick = () => goMenu();
  $('dlg-go').onclick = () => dlgAdvance();
  $('dialogue').addEventListener('click', (e) => { if (e.target === $('dialogue')) dlgAdvance(); });

  // вкладки магазина/гаража: апгрейд · тюнинг · стенд
  const shopTabs = [...document.querySelectorAll('.shop-tab')];
  const shopBodies = [...document.querySelectorAll('.shop-body')];
  shopTabs.forEach((tab) => {
    tab.onclick = () => {
      shopTabs.forEach((t) => t.classList.toggle('is-on', t === tab));
      shopBodies.forEach((b) => b.classList.toggle('is-hidden', b.dataset.body !== tab.dataset.tab));
    };
  });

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
  $('btn-result-again').onclick = () => {
    const st = app.lastRace;
    app.race.stop();
    if (st.story) startStoryRace(st.chapter);
    else startRace('regulation', st.distance ?? 402);
  };
  $('btn-result-ok').onclick = () => {
    app.race.stop();
    const wasStory = !!app.lastRace.story;
    const ch = wasStory ? chapterAt(app.career.id, app.lastRace.chapter) : null;
    if (wasStory && ch) {
      dlg._final = 'В МЕНЮ';
      openDialogue({ name: ch.rival, tag: 'после заезда', lines: ch.after, onGo: () => goMenu() });
      return;
    }
    renderGarage();
    showScreen('garage');
  };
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

  const fireDown = () => {
    primeAudio();
    const q = app.race.tapDownshift();
    if (!q) { sfxPress(); vib(6); return; }
    sfxShift(q === 'over' ? 'late' : 'early');
    vib(q === 'over' ? [0, 24, 34, 18] : [0, 10, 16, 8]);
  };
  const downPad = $('pad-down');
  downPad.addEventListener('pointerdown', (e) => { e.preventDefault(); poke(downPad, 150); fireDown(); });
  downPad.addEventListener('pointerup', () => downPad.classList.remove('pressed'));

  // жест вниз по лапке переключения — тоже понижение
  let dragStartY = null;
  shiftPad.addEventListener('pointerdown', (e) => { dragStartY = e.clientY; });
  shiftPad.addEventListener('pointermove', (e) => {
    if (dragStartY == null) return;
    if (e.clientY - dragStartY > 26) { dragStartY = null; fireDown(); }
  });
  shiftPad.addEventListener('pointerup', () => { dragStartY = null; });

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
    if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      e.preventDefault();
      if (e.repeat) return;
      fireDown();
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
loadArt();                 // классовые спрайты (страховка, если рендера машины нет)
loadCarArt(CARS, ['hero', 'side']);   // рендеры конкретных машин: assets/cars/<view>-<id>.webp
initRace();
mountSeg(raceEls.speedSeg, 3);
mountSeg(raceEls.gearSeg, 2);
wire();
runLoading();

window.__app = app;
