// Экран заезда: ночная трасса, премиальный рендер на Canvas 2D + HUD в DOM.
import { engineStart, engineRpm, engineStop, burnout, screechStop, sfxLaunch, sfxBeep, sfxPop } from './audio.js';
import { setSeg } from './seg.js';
import { DragSim, DT, LAUNCH_ZONE } from '../sim/engine.js';
import { artOf, raceSprite } from './carArt.js';
import { trackById } from '../data/tracks.js';

// Геометрия сцены задаётся в долях высоты кадра и метрах мира (вид строго сбоку).
const DASH_M = 9;      // шаг разметки между полосами, м
const LAMP_M = 26;     // шаг фонарей вдоль трассы, м
const RAIL_M = 3;      // шаг стоек ограждения, м
const REFL_M = 4.5;    // шаг светоотражающих столбиков, м
const COUNT_S = 3.0;  // отсчёт перед стартом: 3…2…1…GO
const LIMIT_T = 0.965; // упор отсечки на тахометре

export class RaceView {
  constructor(els) {
    this.els = els;
    this.canvas = els.canvas;
    this.ctx = this.canvas.getContext('2d');
    this.phase = 'idle';
    this.raf = null;
    this.acc = 0;
    this.last = 0;
    this.onFinish = null;
    this.noise = this.makeNoise();
    this.buildTicks();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  // ---------- подготовка статики ----------
  /** Плитка «зернистого асфальта»: тайлится по X и уезжает вместе с дорогой. */
  makeAsphalt() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 128;
    const x = c.getContext('2d');
    // мелкая крошка: короткие горизонтальные штрихи — на скорости читаются как смаз
    for (let i = 0; i < 5200; i++) {
      const px = Math.random() * c.width;
      const py = Math.random() * c.height;
      const a = 0.004 + Math.random() * 0.022;
      x.fillStyle = Math.random() < 0.48 ? `rgba(224,234,248,${a})` : `rgba(0,0,0,${a * 1.6})`;
      x.fillRect(px, py, 1 + Math.random() * 3, 1);
    }
    // редкие светлые вкрапления (гравий) — «искры» на скорости
    for (let i = 0; i < 70; i++) {
      x.fillStyle = `rgba(214,228,248,${0.03 + Math.random() * 0.05})`;
      x.fillRect(Math.random() * c.width, Math.random() * c.height, 1 + Math.random() * 4, 1);
    }
    return c;
  }

  makeNoise() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const nctx = c.getContext('2d');
    const img = nctx.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 120 + Math.random() * 90;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = Math.random() * 26;
    }
    nctx.putImageData(img, 0, 0);
    return c;
  }

  buildTicks() {
    const g = this.els.ticks;
    if (!g) return;
    g.innerHTML = '';
    const SVGNS = 'http://www.w3.org/2000/svg';
    const cx = 100, cy = 100, START = 193, SWEEP = 153;   // как на циферблате CSR: сжатая дуга
    const STEPS = 45;                       // девять интервалов 1…10 по пять делений
    const RED_T = 0.777;                    // красная зона: 8…10
    const pt = (r, ang) => `${(cx + Math.cos(ang) * r).toFixed(2)} ${(cy + Math.sin(ang) * r).toFixed(2)}`;
    const a0 = (START + SWEEP * RED_T) * Math.PI / 180;
    const a1 = (START + SWEEP) * Math.PI / 180;
    // полоса красной зоны со штриховкой — как на циферблате оригинала
    const band = document.createElementNS(SVGNS, 'path');
    band.setAttribute('d', `M ${pt(77, a0)} A 77 77 0 0 1 ${pt(77, a1)} L ${pt(92, a1)} A 92 92 0 0 0 ${pt(92, a0)} Z`);
    band.setAttribute('fill', 'rgba(186,26,14,.62)');
    g.appendChild(band);
    for (const rr of [77, 92]) {
      const arc = document.createElementNS(SVGNS, 'path');
      arc.setAttribute('d', `M ${pt(rr, a0)} A ${rr} ${rr} 0 0 1 ${pt(rr, a1)}`);
      arc.setAttribute('fill', 'none');
      arc.setAttribute('stroke', '#ff3a24');
      arc.setAttribute('stroke-width', '1.4');
      g.appendChild(arc);
    }
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      const ang = (START + SWEEP * t) * Math.PI / 180;
      const major = i % 5 === 0;
      const red = t > RED_T;
      const r1 = major ? 74 : 82;
      const r2 = 92;
      const ln = document.createElementNS(SVGNS, 'line');
      ln.setAttribute('x1', cx + Math.cos(ang) * r1);
      ln.setAttribute('y1', cy + Math.sin(ang) * r1);
      ln.setAttribute('x2', cx + Math.cos(ang) * r2);
      ln.setAttribute('y2', cy + Math.sin(ang) * r2);
      ln.setAttribute('class', `${major ? 'major' : ''}${red ? ' hatch' : ''}`.trim());
      g.appendChild(ln);
      if (major) {
        const txt = document.createElementNS(SVGNS, 'text');
        txt.setAttribute('x', cx + Math.cos(ang) * 66);
        txt.setAttribute('y', cy + Math.sin(ang) * 66 + 5.6);
        txt.textContent = String(i / 5 + 1);
        g.appendChild(txt);
      }
    }
    this.leds = [...document.querySelectorAll('#tach-leds i')];
  }

  /** Лампочки подсказывают момент переключения: подход — зелёные, зона — все, перекрут — красные. */
  setShiftLights(rpmNorm, zone) {
    const z = zone || { start: 0.82, end: 0.97 };
    const span = Math.max(0.02, z.end - z.start);
    const inZone = rpmNorm >= z.start && rpmNorm <= z.end;
    const lamp = this.els.shiftLamp;
    if (lamp) lamp.setAttribute('opacity', inZone ? Math.min(1, 0.55 + 0.45 * (rpmNorm - z.start) / span).toFixed(2) : '0');
    this.els.tach?.classList.toggle('ready', inZone);
    this.els.shiftPad?.classList.toggle('ready', inZone);
    if (this.leds) {
      const lit = rpmNorm > z.end ? 4 : inZone ? 3 : rpmNorm > z.start - 0.34 ? 1 + Math.floor(((rpmNorm - z.start + 0.34) / 0.34) * 2) : 0;
      this.leds.forEach((c, i) => {
        c.classList.toggle('on', i < lit);
        c.classList.toggle('hot', i < lit && rpmNorm > z.end);
      });
    }
  }

  /** Фоновые слои (небо, звёзды, два плана города) — пересобираются при ресайзе. */
  buildBackground() {
    const W = this.W, H = this.H;
    const horizon = Math.round(H * 0.46);
    this.horizon = horizon;
    const rnd = mulberry(1337);
    const P = this.pal ?? trackById('night').pal;

    // небо + звёзды
    const sky = document.createElement('canvas');
    sky.width = W; sky.height = horizon + 2;
    const sctx = sky.getContext('2d');
    const grad = sctx.createLinearGradient(0, 0, 0, horizon);
    for (const [stop, color] of P.sky) grad.addColorStop(stop, color);
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, W, horizon);
    for (let i = 0; i < P.stars.count; i++) {
      const x = rnd() * W, y = rnd() * horizon * 0.75, r = rnd() * 1.3 + 0.3;
      sctx.globalAlpha = (0.15 + rnd() * 0.55) * (P.stars.alpha / 0.55);
      sctx.fillStyle = i % 9 === 0 ? '#9fe8ff' : '#ffffff';
      sctx.beginPath();
      sctx.arc(x, y, r, 0, Math.PI * 2);
      sctx.fill();
    }
    sctx.globalAlpha = 1;
    this.sky = sky;

    // два плана города
    this.cityFar = this.makeCityLayer(W * 2, horizon, P.cityFar);
    this.cityNear = this.makeCityLayer(W * 2, horizon, P.cityNear);
    // воздушная перспектива: дальний план мягче, чем ближний
    this.cityFar = this.preblur(this.cityFar, 1.2);
    this.cityNear = this.preblur(this.cityNear, 0.45);
  }

  makeCityLayer(width, horizon, o) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(width));
    c.height = horizon;
    const ctx = c.getContext('2d');
    const rnd = mulberry(o.seed);
    let x = 0;
    while (x < width) {
      const w = o.width[0] + rnd() * (o.width[1] - o.width[0]);
      const h = horizon * (o.minH + rnd() * (o.maxH - o.minH));
      const y = horizon - h;
      const grad = ctx.createLinearGradient(0, y, 0, horizon);
      grad.addColorStop(0, o.faceTop);
      grad.addColorStop(1, o.face);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      // антенна
      if (rnd() > 0.82) {
        ctx.fillStyle = o.faceTop;
        ctx.fillRect(x + w / 2 - 0.7, y - 12 - rnd() * 14, 1.4, 14);
      }
      // окна
      const cols = Math.floor(w / 8);
      const rows = Math.floor(h / 11);
      for (let cx = 0; cx < cols; cx++) {
        for (let cy = 0; cy < rows; cy++) {
          if (rnd() > 0.42) continue;
          const a = o.winAlpha * (0.25 + rnd() * 0.75);
          ctx.fillStyle = `${o.window}${a.toFixed(2)})`;
          ctx.fillRect(x + 3 + cx * 8, y + 5 + cy * 11, 3.2, 5);
        }
      }
      x += w + o.gap[0] + rnd() * (o.gap[1] - o.gap[0]);
    }
    return c;
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = this.canvas.getBoundingClientRect();
    this.W = Math.max(320, Math.round(r.width));
    this.H = Math.max(320, Math.round(r.height));
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.buildBackground();
    this.renderFrame();
  }

  // ---------- ЖИЗНЕННЫЙ ЦИКЛ ----------
  start(opts) {
    this.opts = opts;
    this.distance = opts.distance;

    // трасса: своя палитра неба/города/асфальта; при смене — пересобираем фон
    const trackId = opts.track?.id ?? opts.track ?? 'night';
    if (this.trackId !== trackId) {
      this.trackId = trackId;
      this.pal = trackById(trackId).pal;
      if (this.W) this.buildBackground();
    }
    this.player = null;
    this.opponent = new DragSim(opts.opponentSpec, {
      distance: opts.distance,
      driver: opts.opponentDriver ?? { accuracy: 0.88, earlyShift: 0.3 },
    });
    // плашка соперника и трассы под полосой прогресса
    if (this.els.rival) {
      const track = opts.track?.name ?? '';
      const pp = opts.opponentPP ? `PP ${opts.opponentPP}` : '';
      this.els.rival.querySelector('span').textContent = [track, opts.opponentName, pp].filter(Boolean).join(' · ');
    }
    this.phase = 'launch';
    this.launchT = 0;          // обороты на старте: растут, пока держишь газ
    this.gas = false;          // газ нажат
    this.limiter = 0;          // 1 — упёрлись в отсечку
    this.countdown = COUNT_S;  // 3…2…1…GO
    this.lastBeep = 9;
    this.lightPhase = 0;       // 0 красный, 1 жёлтый, 2 зелёный
    this.launchStartedAt = performance.now();
    this.finishedAt = null;
    this.playerResult = null;
    this.last = performance.now();
    this.acc = 0;
    this.pan = null;         // мягкий сдвиг кадра за соперником
    this.kick = 0;           // толчок кадра на переключении
    this.exhaust = 0;        // вспышка выхлопа
    this.smoke = [];         // частицы дыма (живут в мировых координатах)
    this.marks = [];         // свежие следы резины на асфальте (мировые координаты)
    this.prevV = 0;          // для наклона кузова при разгоне
    this.setGap(null);
    this.updateHudLaunch();
    this.els.raceScreen?.classList.add('is-active');
    engineStart();
    if (!this.raf) this.raf = requestAnimationFrame(this.loop.bind(this));
  }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    this.phase = 'idle';
    engineStop();
    screechStop();
  }

  // ---------- ВВОД ----------
  tapShift() {
    if (this.phase !== 'racing' || !this.player) return;
    const q = this.player.shift();
    if (!q) return null;
    const label = { perfect: 'PERFECT', good: 'GOOD', early: 'РАНО', late: 'ПОЗДНО' }[q];
    this.flash(label, q === 'perfect' ? 'perfect' : q === 'good' ? 'launch' : 'bad');
    // переключение — рывок: кадр дёргается, из глушителя бьёт вспышка
    this.kick = q === 'perfect' ? 2.4 : 3.6;
    this.exhaust = q === 'perfect' ? 0.16 : 0.26;
    return q;
    if (q === 'perfect') this.buzz(12);
  }

  /** Понижение передачи: свой звук и вспышка, но без «перфекта» — это не апшифт. */
  tapDownshift() {
    if (this.phase !== 'racing' || !this.player) return null;
    const q = this.player.downshift();
    if (!q) return null;
    this.flash(q === 'over' ? 'ПЕРЕКРУТ' : 'ВНИЗ', q === 'over' ? 'bad' : 'launch');
    this.kick = q === 'over' ? 3.2 : 1.6;
    this.exhaust = q === 'over' ? 0.3 : 0.2;
    this.buzz(q === 'over' ? 26 : 10);
    return q;
  }

  tapNitro() {
    if (this.phase !== 'racing' || !this.player) return false;
    if (this.player.fireNitro()) {
      this.flash('NITRO', 'launch');
      this.buzz(22);
      this.nitroBurst = 0.5;
      return true;
    }
    return false;
  }

  /** Газ: на старте держим лапку — обороты ползут вверх, отпускаем — падают. */
  setThrottle(on) {
    if (this.phase !== 'launch') return;
    this.gas = !!on;
  }

  doLaunch() {
    if (this.phase !== 'launch') return;
    const n = this.launchT;
    const ideal = 0.76;                    // сладкая точка: чуть ниже красной зоны
    let quality;
    if (n > LAUNCH_ZONE.end) quality = 0.55;               // перекрут — пробуксовка и дым
    else if (Math.abs(n - ideal) <= 0.06) quality = 1;      // идеальный старт
    else if (n >= LAUNCH_ZONE.start) quality = Math.abs(n - ideal) <= 0.14 ? 0.9 : 0.75;
    else quality = Math.max(0, 0.4 * (n / LAUNCH_ZONE.start));

    this.player = new DragSim(this.opts.playerSpec, {
      distance: this.distance,
      launchQuality: quality,
      modifiers: this.opts.playerSpec.mods,
    });
    this.phase = 'racing';
    this.raceStart = performance.now();
    const label = quality === 1 ? 'ИДЕАЛЬНЫЙ СТАРТ' : quality >= 0.9 ? 'ХОРОШИЙ СТАРТ'
      : quality >= 0.5 ? 'ПРОБУКСОВКА' : quality > 0.15 ? 'ВЯЛЫЙ СТАРТ' : 'ПРОСПАЛ СТАРТ';
    this.flash(label, quality >= 0.9 ? 'perfect' : quality >= 0.5 ? 'launch' : 'bad');
    this.buzz(quality >= 0.9 ? 18 : 30);
    sfxLaunch(quality);
    burnout(Math.min(1, 0.35 + this.launchT * 0.75));
    this.els.tach?.classList.remove('overrev');
  }

  /** Совместимость: тап по лапке на старте — короткий «газ в пол». */
  tapLaunch() {
    if (this.phase !== 'launch') return;
    this.launchT = Math.min(1, this.launchT + 0.18);
  }

  // ---------- ЦИКЛ ----------
  loop(now) {
    this.raf = requestAnimationFrame(this.loop.bind(this));
    const dtMs = Math.min(80, now - this.last);
    this.last = now;

    if (this.phase === 'launch') {
      const dt = dtMs / 1000;
      this.countdown = Math.max(0, this.countdown - dt);
      // обороты: газ поднимает, без газа падают; на упоре — отсечка
      if (this.gas) this.launchT = Math.min(1, this.launchT + dt * 0.9);
      else this.launchT = Math.max(0, this.launchT - dt * 0.36);
      this.limiter = this.launchT >= LIMIT_T - 0.001 ? 1 : 0;
      // отсечка бьётся: стрелка дрожит у предела
      this.revDisplay = this.limiter
        ? LIMIT_T + Math.sin(now / 26) * 0.016 + Math.sin(now / 11) * 0.006
        : this.launchT;
      // звук: отсчёт 3-2-1, потом ГО
      const sec = Math.ceil(this.countdown);
      if (sec < this.lastBeep && sec > 0) { sfxBeep(false); this.lastBeep = sec; }
      if (this.countdown === 0 && this.lightPhase !== 2) sfxBeep(true);
      this.lightPhase = this.countdown > 0.7 ? 0 : this.countdown > 0 ? 1 : 2;
      engineRpm(0.12 + this.revDisplay * 0.62, this.limiter);
      this.updateHudLaunch();
      if (this.countdown === 0) this.doLaunch();
      this.renderFrame(dt);
      return;
    }

    if (this.phase === 'racing' || this.phase === 'done') {
      this.acc += dtMs / 1000;
      let guard = 0;
      while (this.acc >= DT && guard < 6) {
        this.player.step({ shift: false, nitro: false });
        this.opponent.step(null);
        this.acc -= DT;
        guard++;
      }
      this.updateHud();
      engineRpm(this.player.rpmNorm);
      burnout(this.player.wheelspin || 0);
      if (this.phase === 'racing' && this.player.finished) {
        // линию пересекли — но камера и машина продолжают катиться
        this.playerResult = this.player;
        this.phase = 'done';
        this.finishedAt = now;
        engineStop();
        screechStop();
      }
    }

    if (this.phase === 'done' && now - this.finishedAt > 850) {
      this.phase = 'shown';
      const r = this.buildResult();
      this.onFinish?.(r);
    }

    if (this.nitroBurst > 0) this.nitroBurst = Math.max(0, this.nitroBurst - dtMs / 1000);
    this.renderFrame(dtMs / 1000);
  }

  buildResult() {
    const p = this.player;
    const o = this.opponent;
    let guard = 0;
    while (!o.finished && guard < 60 * 15) { o.step(null); guard++; }
    return {
      playerTime: p.finishTime ?? 99,
      opponentTime: o.finishTime ?? 99,
      won: (p.finishTime ?? 99) < (o.finishTime ?? 99),
      perfectShifts: p.perfectShifts,
      badShifts: p.badShifts,
      topSpeedKmh: p.topSpeed * 3.6,
      playerSpeedAtFinish: p.v * 3.6,
    };
  }

  // ---------- HUD ----------
  /** Записать цифры в семисегментные табло (и в скрытый текст для доступности). */
  setReadouts(speed, gear) {
    this.els.speed.textContent = speed;
    this.els.gear.textContent = gear;
    setSeg(this.els.speedSeg, speed);
    setSeg(this.els.gearSeg, gear);
  }

  updateHudLaunch() {
    const rev = this.revDisplay ?? this.launchT;
    this.setNeedle(rev);
    this.setZone(LAUNCH_ZONE.start, LAUNCH_ZONE.end);
    this.setShiftLights(rev, LAUNCH_ZONE);
    // упёрлись в отсечку — циферблат аварийно пульсирует, лапка дрожит
    this.els.tach?.classList.toggle('overrev', !!this.limiter);
    this.els.shiftPad?.classList.toggle('limiter', !!this.limiter);
    this.setReadouts(0, '1');   // на старте драг-кар уже стоит на первой
    this.els.dist.style.width = '0%';
    if (this.els.distRival) this.els.distRival.style.left = '0%';
    if (this.els.time) this.els.time.textContent = '0.00';
    this.setNitro(1);
    this.els.nitroPad?.classList.remove('dead');
  }

  updateHud() {
    const p = this.player;
    const z = p.shiftZone;
    this.setNeedle(p.rpmNorm);
    this.setZone(z.start, z.end);
    this.setFill(p.rpmNorm);
    this.setShiftLights(p.rpmNorm, z);
    this.els.tach?.classList.toggle('overrev', p.rpmNorm >= z.end - 0.005);
    const inZone = p.rpmNorm >= z.start && p.rpmNorm <= z.end;
    this.els.shiftPad?.classList.toggle('ready', inZone);
    this.els.tach?.classList.toggle('ready', inZone);
    this.setReadouts(Math.round(p.speedKmh), String(p.gear + 1));
    this.els.dist.style.width = `${Math.min(100, (p.x / this.distance) * 100)}%`;
    if (this.els.time) this.els.time.textContent = (p.finishTime ?? p.t).toFixed(2);
    const maxN = this.opts.playerSpec.mods.nitroSeconds ?? 2.2;
    this.setNitro(Math.max(0, Math.min(1, p.nitroLeft / maxN)));
    this.els.nitroPad?.classList.toggle('dead', p.nitroLeft <= 0.1);
    if (this.els.distRival && this.opponent) {
      this.els.distRival.style.left = `${Math.min(100, (this.opponent.x / this.distance) * 100)}%`;
    }
    this.setGap(p.x - this.opponent.x);
    if (this.els.distKm) this.els.distKm.textContent = String(Math.max(0, Math.round(p.x)));
  }

  setNeedle(t) {
    const deg = -77 + 153 * Math.max(0, Math.min(1, t));
    this.els.needle.style.transform = `rotate(${deg}deg)`;
  }

  /** Угол (в SVG) для доли шкалы 0…1 — та же дуга, что у насечек. */
  angAt(t) {
    return (193 + 153 * Math.max(0, Math.min(1, t))) * Math.PI / 180;
  }

  /** Зелёная зона на шкале — куда вывести стрелку перед стартом и когда жать переключение. */
  setZone(start, end) {
    const el = this.els.zone;
    if (!el) return;
    const a0 = this.angAt(start), a1 = this.angAt(end);
    const p = (r, a) => `${(100 + Math.cos(a) * r).toFixed(2)} ${(100 + Math.sin(a) * r).toFixed(2)}`;
    el.setAttribute('d', `M ${p(74, a0)} A 74 74 0 0 1 ${p(74, a1)} L ${p(92, a1)} A 92 92 0 0 0 ${p(92, a0)} Z`);
    return;
    this.els.zone.setAttribute('stroke-dasharray', `${(end - start) * 100} 100`);
    this.els.zone.setAttribute('stroke-dashoffset', `${-start * 100}`);
  }

  setFill(t) {
    if (!this.els.fill) return;
    this.els.fill.setAttribute('stroke-dasharray', `${Math.max(0, Math.min(1, t)) * 100} 100`);
  }

  setNitro(ratio) {
    this.els.nitroPad?.style.setProperty('--nos', `${(ratio * 100).toFixed(1)}%`);
    const bar = this.els.nosBar;
    if (bar) {
      bar.style.width = `${(ratio * 100).toFixed(1)}%`;
      bar.parentElement?.classList.toggle('low', ratio <= 0.25);
    }
  }

  setGap(gap) {
    const el = this.els.gap;
    if (!el) return;
    if (gap === null) { el.textContent = '—'; el.classList.remove('behind'); return; }
    const ahead = gap >= 0;
    el.textContent = `${ahead ? '+' : '−'}${Math.abs(gap).toFixed(1)} м`;
    el.classList.toggle('behind', !ahead);
  }

  flash(text, cls) {
    const el = this.els.flash;
    el.textContent = text;
    el.className = `race-flash ${cls}`;
    void el.offsetWidth;
    el.classList.add('show');
  }

  buzz(ms) { try { navigator.vibrate?.(ms); } catch { /* ignore */ } }

  // ---------- РЕНДЕР ----------
  /**
   * Сцена заезда — вид сбоку, как в оригинале: своя машина в ближней полосе,
   * соперник в дальней, камера едет за игроком и сдвигается, чтобы обе машины
   * оставались в кадре. Город и обочина уезжают назад с параллаксом.
   */
  renderFrame(dtRaw = 0.016) {
    const dt = Math.max(0.001, Math.min(0.05, dtRaw));
    const P = this.pal ?? trackById('night').pal;
    const ctx = this.ctx;
    const W = this.W, H = this.H;
    const p = this.player;
    const camX = p ? p.x : 0;
    const speed = p ? p.v : 0;
    const speedKmh = p ? p.speedKmh : 0;
    const t = performance.now() / 1000;

    // ---- геометрия полос (всё в долях высоты кадра) ----
    const horizon = this.horizon;
    const isLand = W > H;
    // глубина дороги: в ландшафте — половина кадра, в портрете ограничена шириной
    const roadDepth = isLand ? H * 0.41 : Math.min(H * 0.34, W * 0.82);
    const k = roadDepth / (H * 0.48);   // масштаб декораций (в ландшафте = 1)
    // в портрете нижняя треть занята кнопками — дорогу поднимаем над ними
    const roadBottom = isLand ? H * 0.87 : H * 0.84;
    const roadTop = roadBottom - roadDepth;      // дальний край асфальта
    const laneDiv = roadTop + roadDepth * 0.47;  // разделитель полос
    const nearBase = roadBottom - roadDepth * 0.11; // пятно контакта своей машины
    const farBase = laneDiv - roadDepth * 0.018;    // пятно контакта соперника
    const pxm = Math.max(3.2, (W / 402) * 2.4); // пикселей на метр

    // размер машины игрока: по ширине кадра, но не выше полосы
    const aspect = this.sideAspect(this.opts?.playerSpec);
    const carH = Math.min((isLand ? W * 0.34 : W * 0.5) / aspect, roadDepth * 0.62);

    // ---- камера ----
    // Дорога прокручивается в своём масштабе (иначе на скорости разметка ползёт),
    // а разрыв между машинами — в «игровом»: так отрыв читается, но мир летит.
    const pxmRoad = pxm * 4.2;
    const oppX = this.opponent ? this.opponent.x : camX;
    const gapM = oppX - camX;
    // мягкий сдвиг кадра за соперником, но не больше 10% ширины — своя машина не уползает
    const panTarget = Math.max(-W * 0.10, Math.min(W * 0.10, gapM * pxm * 0.22));
    if (this.pan == null) this.pan = panTarget;
    this.pan += (panTarget - this.pan) * 0.09;
    const baseX = W * (isLand ? 0.33 : 0.34);
    const playerX = baseX - this.pan;
    const toX = (worldX) => playerX + (worldX - camX) * pxm;        // машины
    const toRoadX = (worldX) => playerX + (worldX - camX) * pxmRoad; // дорога и декор
    this.pxmRoad = pxmRoad;

    // ---- небо и город ----
    if (this.sky) ctx.drawImage(this.sky, 0, 0, W, horizon + 2);
    this.drawStrip(this.cityFar, camX * pxmRoad * 0.16, horizon + 1);
    this.drawStrip(this.cityNear, camX * pxmRoad * 0.42, horizon + 1);

    // тёплое свечение над горизонтом
    const glow = ctx.createLinearGradient(0, horizon - H * 0.2, 0, horizon + H * 0.06);
    glow.addColorStop(0, P.glow[0]);
    glow.addColorStop(0.6, P.glow[1]);
    glow.addColorStop(1, P.glow[2]);
    ctx.fillStyle = glow;
    ctx.fillRect(0, horizon - H * 0.2, W, H * 0.26);

    // тряска камеры на скорости — всё, что ниже горизонта, дрожит сильнее
    const vib = Math.min(1, speedKmh / 110);
    // тряски экрана нет: заезд должен читаться, а не дрожать.
    // «толчок» переключения уходит в подвеску машины, а не в камеру.
    this.kick = (this.kick || 0) * Math.pow(0.80, dt * 60);
    if (Math.abs(this.kick) < 0.05) this.kick = 0;
    ctx.save();

    // ---- обочина за дорогой ----
    const verge = ctx.createLinearGradient(0, horizon, 0, roadTop);
    verge.addColorStop(0, P.verge[0]);
    verge.addColorStop(1, P.verge[1]);
    ctx.fillStyle = verge;
    ctx.fillRect(0, horizon, W, roadTop - horizon + 1);

    // ---- полотно: дальняя полоса (темнее) и ближняя (светлее) ----
    let g = ctx.createLinearGradient(0, roadTop, 0, laneDiv);
    g.addColorStop(0, P.roadFar[0]);
    g.addColorStop(1, P.roadFar[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, roadTop, W, laneDiv - roadTop);

    g = ctx.createLinearGradient(0, laneDiv, 0, roadBottom);
    g.addColorStop(0, P.roadNear[0]);
    g.addColorStop(1, P.roadNear[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, laneDiv, W, H - laneDiv);

    // воздушная дымка на дальней полосе: она «уходит» вглубь кадра
    const haze = ctx.createLinearGradient(0, roadTop, 0, laneDiv + roadDepth * 0.1);
    haze.addColorStop(0, P.haze);
    haze.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, roadTop, W, (laneDiv - roadTop) + roadDepth * 0.1);

    // зернистая фактура асфальта — одна готовая полоса, сдвигается по X
    if (this.asphalt) {
      const strip = this.asphaltStrip(W, roadBottom - roadTop);
      const off = ((camX * pxmRoad) % 512 + 512) % 512;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, roadTop, W, roadBottom - roadTop);
      ctx.clip();
      ctx.globalAlpha = 0.6;
      ctx.drawImage(strip, -off, roadTop);
      ctx.restore();
    }

    // кромка асфальта сверху
    ctx.fillStyle = P.edge;
    ctx.fillRect(0, roadTop, W, Math.max(1, H * 0.004));

    // разметка между полосами
    const firstDash = Math.floor((camX - playerX / pxmRoad) / DASH_M) - 1;
    const lastDash = camX + (W - playerX) / pxmRoad + DASH_M * 2;
    const dashW = Math.max(2, H * 0.007);
    ctx.fillStyle = P.dash;
    for (let w = firstDash * DASH_M; w < lastDash; w += DASH_M) {
      const x1 = toRoadX(w);
      const x2 = toRoadX(w + DASH_M * 0.58);
      if (x2 < -20 || x1 > W + 20) continue;
      ctx.fillRect(x1, laneDiv - dashW / 2, Math.max(2, x2 - x1), dashW);
    }

    // фактура асфальта: светлые и тёмные полосы, уезжающие назад — дают ощущение скорости
    for (let w = firstDash * DASH_M; w < lastDash; w += DASH_M) {
      const x1 = toRoadX(w);
      const x2 = toRoadX(w + DASH_M * 0.62);
      if (x2 < -20 || x1 > W + 20) continue;
      ctx.fillStyle = Math.round(w / DASH_M) % 2 ? 'rgba(255,255,255,.018)' : 'rgba(0,0,0,.05)';
      ctx.fillRect(x1, roadTop, Math.max(2, x2 - x1), laneDiv - roadTop);
      ctx.fillRect(x1, laneDiv, Math.max(2, x2 - x1), roadBottom - laneDiv);
    }
    // тонкая кромка асфальта внизу кадра
    ctx.fillStyle = P.edge;
    ctx.fillRect(0, roadBottom - Math.max(1, H * 0.004), W, Math.max(1, H * 0.004));
    if (roadBottom < H) {
      ctx.fillStyle = P.bottom;
      ctx.fillRect(0, roadBottom, W, H - roadBottom);
    }

    // отражения фонарей на мокром асфальте
    const firstLampRef = Math.floor((camX - playerX / pxmRoad) / LAMP_M) - 1;
    const lastLampRef = camX + (W - playerX) / pxmRoad + LAMP_M;
    for (let w = firstLampRef * LAMP_M; w < lastLampRef; w += LAMP_M) {
      const x = toRoadX(w);
      if (x < -160 || x > W + 160) continue;
      const rg = ctx.createLinearGradient(0, roadTop, 0, H);
      rg.addColorStop(0, P.lampRef[0]);
      rg.addColorStop(0.55, P.lampRef[1]);
      rg.addColorStop(1, P.lampRef[2]);
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(x - H * 0.05 * k, roadTop);
      ctx.lineTo(x + H * 0.05 * k, roadTop);
      ctx.lineTo(x + H * 0.14 * k, roadBottom);
      ctx.lineTo(x - H * 0.14 * k, roadBottom);
      ctx.closePath();
      ctx.fill();
    }

    // тёмные следы шин вдоль полос
    ctx.fillStyle = 'rgba(0,0,0,.14)';
    ctx.fillRect(0, laneDiv + (roadBottom - laneDiv) * 0.42, W, Math.max(2, H * 0.012));
    ctx.fillRect(0, roadTop + (laneDiv - roadTop) * 0.55, W, Math.max(1.5, H * 0.008));

    // ---- свежие следы резины от пробуксовки: два штриха под задними колёсами ----
    this.marks = this.marks || [];
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const mk = this.marks[i];
      mk.life -= dt * 0.3;
      if (mk.life <= 0) { this.marks.splice(i, 1); continue; }
      const x1 = toRoadX(mk.x);
      const x2 = toRoadX(mk.x + 1.4);
      if (x2 < -40 || x1 > W + 40) continue;
      const a = Math.min(0.5, mk.a) * Math.min(1, mk.life * 1.6);
      ctx.fillStyle = `rgba(12,10,14,${a})`;
      const yy = mk.y;
      ctx.fillRect(x1, yy, Math.max(1, x2 - x1), mk.h);
    }

    // светоотражающие столбики у ближней кромки — «тик-так» скорости
    const firstRefl = Math.floor((camX - playerX / pxmRoad) / REFL_M) - 1;
    const lastRefl = camX + (W - playerX) / pxmRoad + REFL_M;
    for (let w = firstRefl * REFL_M; w < lastRefl; w += REFL_M) {
      const x = toRoadX(w);
      if (x < -20 || x > W + 20) continue;
      const hh = H * 0.016 * k;
      const gg = ctx.createLinearGradient(x, roadBottom - hh, x, roadBottom);
      gg.addColorStop(0, P.reflector[0]);
      gg.addColorStop(1, P.reflector[1]);
      ctx.fillStyle = gg;
      ctx.fillRect(x, roadBottom - hh - H * 0.012 * k, Math.max(1.5, W * 0.0016), hh);
    }

    // указатели дистанции у обочины: 60 футов, 100/200/300 м — как на настоящем стрипе
    for (const dm of [18, 100, 200, 300]) {
      const bx = toRoadX(dm);
      if (bx < -80 || bx > W + 80) continue;
      const bw = H * 0.075 * k;
      const bh = H * 0.036 * k;
      const by = roadTop - bh * 0.55;
      ctx.fillStyle = 'rgba(16,22,30,.9)';
      ctx.fillRect(bx - bw / 2, by, bw, bh);
      ctx.strokeStyle = 'rgba(200,214,232,.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx - bw / 2, by, bw, bh);
      ctx.fillStyle = 'rgba(224,236,252,.62)';
      ctx.font = `600 ${Math.max(6, bh * 0.62)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(dm === 18 ? '60 ft' : `${dm} м`, bx, by + bh * 0.54);
      // стойка
      ctx.fillStyle = 'rgba(120,134,152,.35)';
      ctx.fillRect(bx - Math.max(1, W * 0.0008), by + bh, Math.max(1, W * 0.0016), roadTop - by - bh + H * 0.004);
    }

    // ---- ограждение и фонари вдоль дальней обочины ----
    const railTop = roadTop - H * 0.055 * k;
    ctx.strokeStyle = 'rgba(150,164,184,.22)';
    ctx.lineWidth = Math.max(1, H * 0.006);
    ctx.beginPath();
    ctx.moveTo(0, railTop);
    ctx.lineTo(W, railTop);
    ctx.stroke();

    const firstPost = Math.floor((camX - playerX / pxmRoad) / RAIL_M) - 1;
    const lastPost = camX + (W - playerX) / pxmRoad + RAIL_M;
    ctx.fillStyle = 'rgba(120,134,152,.30)';
    for (let w = firstPost * RAIL_M; w < lastPost; w += RAIL_M) {
      const x = toRoadX(w);
      if (x < -10 || x > W + 10) continue;
      ctx.fillRect(x, railTop - H * 0.012 * k, Math.max(1, W * 0.0015), H * 0.018 * k);
    }

    const firstLamp = Math.floor((camX - playerX / pxmRoad) / LAMP_M) - 1;
    const lastLamp = camX + (W - playerX) / pxmRoad + LAMP_M;
    for (let w = firstLamp * LAMP_M; w < lastLamp; w += LAMP_M) {
      const x = toRoadX(w);
      if (x < -140 || x > W + 140) continue;
      const poleH = H * 0.34 * k;
      const headY = railTop - poleH * 0.72;
      ctx.strokeStyle = 'rgba(128,142,160,.45)';
      ctx.lineWidth = Math.max(1.4, W * 0.0022);
      ctx.beginPath();
      ctx.moveTo(x, roadTop);
      ctx.lineTo(x, headY);
      ctx.stroke();

      const flare = H * 0.11 * k;
      const rg = ctx.createRadialGradient(x, headY, 0, x, headY, flare);
      rg.addColorStop(0, 'rgba(255,238,205,.85)');
      rg.addColorStop(0.35, 'rgba(255,190,120,.26)');
      rg.addColorStop(1, 'rgba(255,170,80,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, headY, flare, 0, Math.PI * 2);
      ctx.fill();

      // конус света на дальнюю полосу
      const cone = ctx.createLinearGradient(x, headY, x + H * 0.1 * k, laneDiv);
      cone.addColorStop(0, 'rgba(255,214,150,.13)');
      cone.addColorStop(1, 'rgba(255,214,150,0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(x, headY);
      ctx.lineTo(x + H * 0.26 * k, laneDiv + H * 0.06 * k);
      ctx.lineTo(x - H * 0.16 * k, laneDiv + H * 0.06 * k);
      ctx.closePath();
      ctx.fill();
    }

    // ---- стартовая арка/финишная линия в мире ----
    this.drawStartGate(ctx, toRoadX(0), roadTop, laneDiv, H * k);
    this.drawFinish(ctx, toRoadX(this.distance), roadTop, H * k, roadBottom);

    // ---- дым от пробуксовки: частицы живут в мировых координатах и тянутся позади ----
    this.smoke = this.smoke || [];
    const carHp = carH;
    // на старте дым идёт всегда: первые ~0.7 с машина буксует даже без срыва в симуляции
    const burnP = p ? Math.max(p.wheelspin || 0, p.t < 1.15 ? (1 - p.t / 1.15) * 0.95 : 0) : 0;
    const spinP = burnP;
    const spinO = this.opponent ? (this.opponent.wheelspin || 0) : 0;
    // длина машины в метрах — чтобы клуб дыма рождался строго за кормой, а не внутри кузова
    const carLenM = Math.max(3.2, carHp * aspect / Math.max(1, pxm));
    const puff = (worldX, base, src) => {
      if (this.smoke.length > 130) return;
      this.smoke.push({
        x: worldX - carLenM * 0.3 - Math.random() * 0.9,
        base,
        r: carHp * (0.045 + Math.random() * 0.05),
        a: Math.min(0.3, src * 0.42),
        life: 1,
        drift: 2.6 + Math.random() * 1.6,
        rise: 0.14 + Math.random() * 0.16,
      });
    };
    if (spinP > 0.25) {
      for (let i = 0; i < 5; i++) puff(p.x - i * 0.18, nearBase - carHp * 0.005 - Math.random() * carHp * 0.06, spinP);
    }
    if (spinO > 0.25 && this.opponent) puff(this.opponent.x, farBase - carHp * 0.015, spinO * 0.55);
    // ---- соперник в дальней полосе ----
    const shake = speed > 20 ? Math.sin(t * 26) * Math.min(2, speed / 70) : 0;
    if (this.opponent) {
      const rx = toX(this.opponent.x);
      if (rx > -W * 0.25 && rx < W * 1.25) {
        const rivalBob = Math.sin(t * 41 + 1.7) * carH * 0.004 * vib;
        this.drawCar(ctx, rx, farBase, carH * 0.74, this.opts.opponentSpec, true, {
          spin: this.opponent.x * 2.2,
          spinAlpha: Math.min(0.26, (this.opponent.speedKmh ?? 0) / 320),
          smear: Math.min(0.8, Math.max(0, ((this.opponent.speedKmh ?? 0) - 90) / 200)),
          bob: rivalBob,
        });
      }
    }

    // ---- дым от пробуксовки (задние колёса своей машины) ----
    const carW = carH * aspect;
    const rearWheelX = playerX - carW * 0.28;

    // чёрные штрихи резины: пока буксуем — кладём отметку в мир под каждым задним колесом
    if (p && ((p.wheelspin || 0) > 0.3 || burnP > 0.35)) {
      if (this.marks.length > 140) this.marks.shift();
      const worldRear = camX + (rearWheelX - playerX) / pxm;
      const a = Math.min(0.62, Math.max(p.wheelspin || 0, burnP) * 0.72);
      this.marks.push({ x: worldRear - 0.15, y: nearBase - carH * 0.008, h: Math.max(2.5, carH * 0.042), a, life: 1 });
    }
    if (p && p.wheelspin > 0.15) {
      const a = Math.min(0.4, p.wheelspin * 0.45);
      for (let i = 0; i < 5; i++) {
        const rx = rearWheelX - i * carW * 0.06;
        const ry = nearBase - carH * 0.05 - i * H * 0.006;
        const rad = carH * (0.16 + i * 0.03);
        const sgr = ctx.createRadialGradient(rx, ry, 0, rx, ry, rad);
        sgr.addColorStop(0, `rgba(198,208,222,${a})`);
        sgr.addColorStop(1, 'rgba(198,208,222,0)');
        ctx.fillStyle = sgr;
        ctx.beginPath();
        ctx.arc(rx, ry, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // ---- задние фонари соперника: красные отсветы и красная полоса на асфальте ----
    if (this.opponent) {
      const rx2 = toX(this.opponent.x);
      if (rx2 > -W * 0.25 && rx2 < W * 1.25) {
        const rH = carH * 0.74;
        const rW = rH * this.sideAspect(this.opts.opponentSpec);
        const pulse = 0.82 + Math.sin(t * 7.1) * 0.06 + Math.min(0.3, (this.opponent.speedKmh ?? 0) / 900);
        for (const off of [0.475, 0.428]) {
          const lx = rx2 - rW * off;
          const ly = farBase - rH * 0.52;
          const R = rH * 0.115;
          const tg = ctx.createRadialGradient(lx, ly, 0, lx, ly, R);
          tg.addColorStop(0, `rgba(255,64,48,${0.85 * pulse})`);
          tg.addColorStop(0.35, `rgba(255,44,36,${0.34 * pulse})`);
          tg.addColorStop(1, 'rgba(255,30,30,0)');
          ctx.fillStyle = tg;
          ctx.beginPath();
          ctx.arc(lx, ly, R, 0, Math.PI * 2);
          ctx.fill();
        }
        // блик на асфальте под кормой
        ctx.save();
        ctx.translate(rx2 - rW * 0.44, farBase + rH * 0.02);
        ctx.scale(1.8, 0.22);
        const pg = ctx.createRadialGradient(0, 0, 0, 0, 0, rW * 0.14);
        pg.addColorStop(0, `rgba(255,60,48,${0.22 * pulse})`);
        pg.addColorStop(1, 'rgba(255,40,40,0)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(0, 0, rW * 0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // ---- своя машина: наклон кузова при разгоне, вибрация, вращение колёс ----
    const accel = p ? Math.max(-9, Math.min(13, (p.v - this.prevV) / 0.016)) : 0;
    this.prevV = p ? p.v : 0;
    const pitch = Math.max(-0.018, Math.min(0.022, accel * 0.0024));
    const bobY = Math.sin(t * 43) * carH * 0.0035 * vib + (this.kick || 0);
    this.drawCar(ctx, playerX, nearBase + bobY, carH, this.opts?.playerSpec, false, {
      pitch: -pitch,
      spin: camX * 2.2,
      spinAlpha: Math.min(0.30, speedKmh / 280),
      smear: Math.min(1, Math.max(0, (speedKmh - 90) / 170)),
      bob: 0,
    });

    // ---- вспышка нитро из выхлопа (сзади = слева) ----
    if (this.nitroBurst > 0 && p) {
      const a = Math.min(1, this.nitroBurst / 0.5);
      const ex = playerX - carW * 0.47;
      const ey = nearBase - carH * 0.19;
      const fg = ctx.createRadialGradient(ex, ey, 0, ex, ey, carH * 0.5 * a);
      fg.addColorStop(0, `rgba(160,240,255,${0.9 * a})`);
      fg.addColorStop(0.35, `rgba(70,170,255,${0.4 * a})`);
      fg.addColorStop(1, 'rgba(60,170,255,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(ex, ey, carH * 0.5 * a, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${0.5 * a})`;
      ctx.beginPath();
      ctx.ellipse(ex, ey, carW * 0.16 * a, carH * 0.06 * a, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // ---- вспышка выхлопа на переключении ----
    if ((this.exhaust || 0) > 0) {
      this.exhaust = Math.max(0, this.exhaust - dt);
      const ea = Math.min(1, this.exhaust / 0.2);
      const ex2 = playerX - carW * 0.455;
      const ey2 = nearBase - carH * 0.12;
      const fg2 = ctx.createRadialGradient(ex2, ey2, 0, ex2, ey2, carH * 0.22);
      fg2.addColorStop(0, `rgba(255,214,140,${0.85 * ea})`);
      fg2.addColorStop(0.4, `rgba(255,138,60,${0.45 * ea})`);
      fg2.addColorStop(1, 'rgba(255,110,40,0)');
      ctx.fillStyle = fg2;
      ctx.beginPath();
      ctx.arc(ex2, ey2, carH * 0.22, 0, Math.PI * 2);
      ctx.fill();
      // отсвет на асфальте
      ctx.save();
      ctx.translate(ex2 - carW * 0.02, nearBase + carH * 0.01);
      ctx.scale(1.7, 0.35);
      const pg2 = ctx.createRadialGradient(0, 0, 0, 0, 0, carW * 0.14);
      pg2.addColorStop(0, `rgba(255,168,90,${0.4 * ea})`);
      pg2.addColorStop(1, 'rgba(255,150,70,0)');
      ctx.fillStyle = pg2;
      ctx.beginPath();
      ctx.arc(0, 0, carW * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const sm = this.smoke[i];
      sm.life -= dt * 1.0;
      sm.r += carHp * dt * 0.72;
      sm.x -= dt * (sm.drift ?? 3.1);
      if (sm.life <= 0) { this.smoke.splice(i, 1); continue; }
      const sx = toX(sm.x);
      if (sx < -120 || sx > W + 120) continue;
      const rad = sm.r;
      const cy2 = sm.base - rad * 0.25 - (1 - sm.life) * carHp * (sm.rise ?? 0.22);
      const g2 = ctx.createRadialGradient(sx, cy2, 0, sx, cy2, rad);
      g2.addColorStop(0, `rgba(208,216,228,${sm.a * sm.life})`);
      g2.addColorStop(0.55, `rgba(198,208,222,${sm.a * sm.life * 0.5})`);
      g2.addColorStop(1, 'rgba(198,208,222,0)');
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.arc(sx, cy2, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // ---- пыль и мелкий мусор из-под задних колёс ----
    if (p && speedKmh > 35 && !this.phase.includes('launch')) {
      const a = Math.min(0.3, (speedKmh - 35) / 220);
      for (let i = 0; i < 6; i++) {
        const seed = (Math.floor(camX * 6) + i * 13) % 100 / 100;
        const dx = rearWheelX - carW * (0.04 + seed * 0.5);
        const dy = nearBase - carH * (0.02 + seed * 0.09);
        const rr = carH * (0.05 + seed * 0.07);
        const dg = ctx.createRadialGradient(dx, dy, 0, dx, dy, rr);
        dg.addColorStop(0, `rgba(170,178,192,${a})`);
        dg.addColorStop(1, 'rgba(170,178,192,0)');
        ctx.fillStyle = dg;
        ctx.beginPath();
        ctx.arc(dx, dy, rr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // ---- смазанные полосы у кромок асфальта: усиливают ощущение хода ----
    if (speedKmh > 25) {
      const ba = Math.min(0.22, (speedKmh - 25) / 400);
      for (const yy of [roadTop + 2, laneDiv - 1, roadBottom - 3]) {
        const bg = ctx.createLinearGradient(0, yy - 3, 0, yy + 3);
        bg.addColorStop(0, 'rgba(190,210,235,0)');
        bg.addColorStop(0.5, `rgba(196,214,238,${ba})`);
        bg.addColorStop(1, 'rgba(190,210,235,0)');
        ctx.fillStyle = bg;
        ctx.fillRect(0, yy - 3, W, 6);
      }
    }

    // ---- скоростные штрихи ----
    if (speed > 12) {
      const a = Math.min(0.46, speedKmh / 260);
      ctx.strokeStyle = `rgba(190,222,255,${a})`;
      for (let i = 0; i < 26; i++) {
        const lane = i % 3;
        const yBase = lane === 0 ? roadTop + (laneDiv - roadTop) * (0.3 + (i % 4) * 0.15)
          : lane === 1 ? laneDiv + (roadBottom - laneDiv) * (0.25 + (i % 5) * 0.14)
            : roadTop + (laneDiv - roadTop) * (0.6 + (i % 3) * 0.12);
        const len = (26 + speedKmh * 2.6) * (0.6 + (i % 3) * 0.4);
        const sx = (((i * 191 + camX * pxmRoad) % (W + len + 120)) - len - 60);
        ctx.lineWidth = 1 + (i % 3) * 0.6;
        ctx.beginPath();
        ctx.moveTo(sx, yBase);
        ctx.lineTo(sx + len, yBase);
        ctx.stroke();
      }
    }

    ctx.restore();

    // ---- вспышка нитро: синий отсвет по краям кадра + усиленный смаз ----
    if (this.nitroBurst > 0) {
      const na = Math.min(1, this.nitroBurst / 0.6) * 0.34;
      const ng = ctx.createRadialGradient(W * 0.5, H * 0.62, H * 0.18, W * 0.5, H * 0.62, H * 1.02);
      ng.addColorStop(0, 'rgba(70,190,255,0)');
      ng.addColorStop(0.65, `rgba(56,170,255,${na * 0.5})`);
      ng.addColorStop(1, `rgba(90,220,255,${na})`);
      ctx.fillStyle = ng;
      ctx.fillRect(0, 0, W, H);
    }

    // виньетка и зерно плёнки — статичные CSS-слои поверх канваса (дешевле по кадрам)
  }

  /** Полоса асфальта с фактурой: собирается один раз под текущий размер кадра. */
  asphaltStrip(w, h) {
    const key = `${Math.round(w)}x${Math.round(h)}`;
    if (this._stripKey === key) return this._strip;
    const c = document.createElement('canvas');
    c.width = Math.round(w) + 512;
    c.height = Math.max(1, Math.round(h));
    const cx = c.getContext('2d');
    const pat = cx.createPattern(this.asphalt, 'repeat');
    if (pat) {
      cx.fillStyle = pat;
      cx.fillRect(0, 0, c.width, c.height);
    }
    this._strip = c;
    this._stripKey = key;
    return c;
  }

  /** Размыть слой один раз при сборке (с переносом по X, чтобы не было шва на стыке тайлов). */
  preblur(src, px) {
    if (!src) return src;
    const w = src.width;
    const h = src.height;
    const big = document.createElement('canvas');
    big.width = w * 3;
    big.height = h;
    const bc = big.getContext('2d');
    for (const o of [-w, 0, w]) bc.drawImage(src, o, 0);
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const oc = out.getContext('2d');
    if (!('filter' in oc)) return src;
    oc.filter = `blur(${px}px)`;
    oc.drawImage(big, -w, 0);
    return out;
  }

  /** Горизонтальная лента фона (тайлится по X), прижатая низом к bottomY. */
  drawStrip(layer, offset, bottomY) {
    if (!layer) return;
    const ctx = this.ctx;
    const w = layer.width;
    let ox = -(((offset % w) + w) % w);
    const y = bottomY - layer.height;
    for (let x = ox; x < this.W; x += w) ctx.drawImage(layer, x, y);
  }

  /** Светофор драг-стрипа на старте: три лампы, во время заезда горит зелёная. */
  drawStartGate(ctx, x, roadTop, laneDiv, H) {
    if (x < -H * 0.6 || x > this.W + H * 0.6) return;
    const boxW = H * 0.085;
    const boxH = H * 0.24;
    const boxBottom = roadTop - H * 0.02;
    const boxTop = boxBottom - boxH;
    const bx = x - boxW / 2;

    // стойка
    ctx.strokeStyle = 'rgba(150,164,184,.45)';
    ctx.lineWidth = Math.max(2, H * 0.011);
    ctx.beginPath();
    ctx.moveTo(x, boxBottom);
    ctx.lineTo(x, roadTop + H * 0.03);
    ctx.stroke();

    // корпус
    ctx.fillStyle = 'rgba(10,14,20,.94)';
    ctx.beginPath();
    this.roundRect(ctx, bx, boxTop, boxW, boxH, H * 0.014);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,136,156,.45)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // какая лампа горит: на старте — по таймингу, в заезде — зелёная
    let lit = 2;
    if (this.phase === 'launch') lit = this.lightPhase ?? 0;
    const colors = [
      ['#ff5340', 'rgba(58,22,20,.95)'],
      ['#ffb03a', 'rgba(58,42,18,.95)'],
      ['#3ee07f', 'rgba(20,54,36,.95)'],
    ];
    for (let i = 0; i < 3; i++) {
      const cy = boxTop + boxH * (0.2 + i * 0.3);
      const [on, off] = colors[i];
      ctx.fillStyle = i === lit ? on : off;
      if (i === lit) {
        ctx.shadowColor = on;
        ctx.shadowBlur = H * 0.06;
      }
      ctx.beginPath();
      ctx.arc(x, cy, boxW * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  /** Финиш: шашечная полоса по асфальту и ферма с шашечным баннером над трассой. */
  drawFinish(ctx, x, roadTop, H, roadBottom = this.H) {
    const W = this.W;
    if (x < -H * 0.6 || x > W + H * 0.6) return;

    // шашечная полоса поперёк обеих полос
    const cell = Math.max(4, H * 0.026);
    const cols = 2;
    const rows = Math.ceil((roadBottom - roadTop) / cell);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((r + c) % 2) continue;
        ctx.fillStyle = 'rgba(232,240,252,.34)';
        ctx.fillRect(x - (cols * cell) / 2 + c * cell, roadTop + r * cell, cell, cell);
      }
    }

    // ферма: две стойки и баннер
    const top = roadTop - H * 0.19;
    ctx.strokeStyle = 'rgba(150,164,184,.5)';
    ctx.lineWidth = Math.max(2, H * 0.01);
    for (const dx of [-H * 0.17, H * 0.17]) {
      ctx.beginPath();
      ctx.moveTo(x + dx, roadTop + H * 0.02);
      ctx.lineTo(x + dx, top);
      ctx.stroke();
    }
    const bw = H * 0.4;
    const bc = H * 0.031;
    const bh = bc * 2;
    const bx = x - bw / 2;
    ctx.fillStyle = 'rgba(12,17,24,.92)';
    ctx.fillRect(bx, top, bw, bh);
    for (let c = 0; c < Math.ceil(bw / bc); c++) {
      for (let r = 0; r < 2; r++) {
        if ((r + c) % 2) continue;
        ctx.fillStyle = 'rgba(238,245,255,.78)';
        ctx.fillRect(bx + c * bc, top + r * bc, bc, bc);
      }
    }
  }

  /** Соотношение сторон спрайта машины (нужно для расстановки эффектов). */
  sideAspect(spec) {
    const sprite = raceSprite(spec);
    return sprite ? sprite.width / sprite.height : 2.7;
  }

  /**
   * Машина в кадре: фотореалистичный спрайт в профиль, колёсами на baseY.
   * Если спрайт не загрузился — простой силуэт в профиль (офлайн без кеша).
   */
  drawCar(ctx, cx, baseY, h, spec, isFar, fx = {}) {
    const cls = artOf(spec);
    const sprite = raceSprite(spec);
    const w = h * (sprite ? sprite.width / sprite.height : 2.7);
    const x = cx - w / 2;
    const y = baseY - h;

    // тень под машиной — считается каждый кадр, поэтому машина «стоит» на асфальте
    const sg = ctx.createRadialGradient(cx, baseY, 0, cx, baseY, w * 0.52);
    sg.addColorStop(0, `rgba(0,0,0,${isFar ? 0.55 : 0.72})`);
    sg.addColorStop(0.6, `rgba(0,0,0,${isFar ? 0.28 : 0.38})`);
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.ellipse(cx, baseY - h * 0.01, w * 0.52, Math.max(4, h * 0.075), 0, 0, Math.PI * 2);
    ctx.fill();

    // контактные пятна под колёсами: держат машину на асфальте
    for (const fx2 of [0.195, 0.785]) {
      const wx2 = x + w * fx2;
      const cg = ctx.createRadialGradient(wx2, baseY, 0, wx2, baseY, w * 0.085);
      cg.addColorStop(0, `rgba(0,0,0,${isFar ? 0.5 : 0.66})`);
      cg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = cg;
      ctx.save();
      ctx.translate(wx2, baseY);
      ctx.scale(1.35, 0.42);
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.085, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // ---- фары: конус света вперёд (все спрайты профиля смотрят вправо) ----
    if (fx.lights !== false) {
      const lightA = isFar ? 0.11 : 0.26;
      const hx = cx + w * 0.43;
      const hy = baseY - h * 0.34;
      const reach = w * (isFar ? 0.52 : 0.95);
      const beam = ctx.createLinearGradient(hx, hy, hx + reach, hy + h * 0.2);
      beam.addColorStop(0, `rgba(255,242,208,${lightA})`);
      beam.addColorStop(0.5, `rgba(255,236,190,${lightA * 0.42})`);
      beam.addColorStop(1, 'rgba(255,232,180,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(hx, hy - h * 0.015);
      ctx.lineTo(hx + reach, hy + h * 0.10);
      ctx.lineTo(hx + reach, hy + h * 0.26);
      ctx.lineTo(hx, hy + h * 0.05);
      ctx.closePath();
      ctx.fill();

      // пятно света на асфальте перед машиной
      ctx.save();
      ctx.translate(hx + reach * 0.52, baseY - h * 0.01);
      ctx.scale(1.6, 0.3);
      const pg = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.45);
      pg.addColorStop(0, `rgba(255,238,202,${isFar ? 0.12 : 0.24})`);
      pg.addColorStop(1, 'rgba(255,238,202,0)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // блик на самой фаре
      const fl = ctx.createRadialGradient(hx, hy, 0, hx, hy, h * 0.1);
      fl.addColorStop(0, `rgba(255,252,238,${isFar ? 0.42 : 0.75})`);
      fl.addColorStop(0.45, `rgba(255,246,214,${isFar ? 0.14 : 0.3})`);
      fl.addColorStop(1, 'rgba(255,246,214,0)');
      ctx.fillStyle = fl;
      ctx.beginPath();
      ctx.arc(hx, hy, h * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // ---- отражение в мокром асфальте: у обеих машин, у ближней слабее (низ кадра всё равно съедает приборка) ----
    if (sprite) {
      const strips = 7;
      const sh = sprite.height / strips;
      const dh = (h * (isFar ? 0.42 : 0.3)) / strips;
      const baseA = isFar ? 0.16 : 0.12;
      for (let i = 0; i < strips; i++) {
        ctx.globalAlpha = baseA * (1 - i / strips);
        ctx.save();
        ctx.translate(0, baseY + i * dh + dh);
        ctx.scale(1, -1);
        ctx.drawImage(sprite, 0, i * sh, sprite.width, sh, x, 0, w, dh);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    // кузов живой: наклон вокруг задней точки контакта + вибрация
    ctx.save();
    if (fx.pitch) {
      const pivot = cx - w * 0.3;
      ctx.translate(pivot, baseY);
      ctx.rotate(fx.pitch);
      ctx.translate(-pivot, -baseY);
    }
    if (fx.bob) ctx.translate(0, fx.bob);

    if (sprite) {
      // скоростной шлейф: две полупрозрачные копии позади кузова — кузов «плывёт» на скорости
      const smear = fx.smear || 0;
      if (smear > 0.05) {
        for (const [off, a] of [[0.016, 0.2], [0.034, 0.1]]) {
          ctx.globalAlpha = a * smear;
          ctx.drawImage(sprite, x - w * off, y, w, h);
        }
        ctx.globalAlpha = 1;
      }
      ctx.globalAlpha = isFar ? 0.94 : 1;
      ctx.drawImage(sprite, x, y, w, h);
      ctx.globalAlpha = 1;
    } else {
      this.drawSideSilhouette(ctx, x, y, w, h, spec?.color ?? '#8b2a2a', isFar);
    }
    if (fx.spinAlpha > 0.02) this.drawWheelSpin(ctx, x, baseY, w, h, fx.spin, fx.spinAlpha);
    ctx.restore();

    // отсвет стоп-сигналов на асфальте под своей машиной
    if (!isFar) {
      const gx = cx - w * 0.44;
      const gy = baseY + h * 0.02;
      const rl = ctx.createRadialGradient(gx, gy, 0, gx, gy, w * 0.16);
      rl.addColorStop(0, 'rgba(255,74,48,.22)');
      rl.addColorStop(1, 'rgba(255,74,48,0)');
      ctx.save();
      ctx.translate(gx, gy);
      ctx.scale(1.6, 0.5);
      ctx.fillStyle = rl;
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /**
   * Иллюзия вращения колёс: внутри колеса спрайта проезжают светлые дуги-спицы.
   * Режим lighter + прозрачность от скорости — колесо blur-ится, но не превращается в заливку.
   */
  drawWheelSpin(ctx, x, baseY, w, h, spin, alpha) {
    const r = h * 0.168;
    for (const fx of [0.195, 0.785]) {
      const wx = x + w * fx;
      const wy = baseY - r * 0.98;
      ctx.save();
      ctx.beginPath();
      ctx.arc(wx, wy, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(0.5, alpha * 1.8);
      ctx.strokeStyle = 'rgba(186,202,224,.55)';
      ctx.lineWidth = Math.max(1, r * 0.12);
      for (let i = 0; i < 3; i++) {
        const a0 = spin + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(wx, wy, r * 0.62, a0, a0 + 1.15);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(wx, wy, r * 0.33, a0 + 0.55, a0 + 1.7);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /** Простой силуэт в профиль — только на случай, если спрайт недоступен. */
  drawSideSilhouette(ctx, x, y, w, h, color, isFar) {
    const body = ctx.createLinearGradient(0, y, 0, y + h);
    body.addColorStop(0, shade(color, 40));
    body.addColorStop(0.5, color);
    body.addColorStop(1, shade(color, -55));
    ctx.fillStyle = body;
    this.roundRect(ctx, x + w * 0.02, y + h * 0.34, w * 0.96, h * 0.44, h * 0.16);
    ctx.fill();
    this.roundRect(ctx, x + w * 0.26, y + h * 0.06, w * 0.44, h * 0.4, h * 0.14);
    ctx.fill();
    ctx.fillStyle = 'rgba(18,26,38,.92)';
    this.roundRect(ctx, x + w * 0.3, y + h * 0.12, w * 0.36, h * 0.26, h * 0.08);
    ctx.fill();
    for (const wx of [0.2, 0.78]) {
      ctx.fillStyle = '#07090d';
      ctx.beginPath();
      ctx.arc(x + w * wx, y + h * 0.86, h * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(170,182,198,.25)';
      ctx.beginPath();
      ctx.arc(x + w * wx, y + h * 0.86, h * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }
    if (isFar) {
      ctx.fillStyle = 'rgba(6,10,16,.25)';
      ctx.fillRect(x, y, w, h);
    }
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

function shade(hex, amt) {
  const c = hex.replace('#', '');
  const full = c.length === 3 ? c.split('').map((x) => x + x).join('') : c;
  const num = parseInt(full, 16);
  const cl = (v) => Math.max(0, Math.min(255, v));
  return `rgb(${cl((num >> 16) + amt)},${cl(((num >> 8) & 0xff) + amt)},${cl((num & 0xff) + amt)})`;
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
