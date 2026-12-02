// Экран заезда: ночная трасса, премиальный рендер на Canvas 2D + HUD в DOM.
import { DragSim, DT, LAUNCH_ZONE } from '../sim/engine.js';
import { artOf, raceSprite } from './carArt.js';

const Z_NEAR = 8;
const DASH_SPACING = 12;
const LAMP_GAP = 55;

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
    const cx = 100, cy = 100, r1 = 64, r2 = 70;
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const ang = Math.PI * (1 + t); // 180° → 360°
      const major = i % 4 === 0;
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', cx + Math.cos(ang) * r1);
      line.setAttribute('y1', cy + Math.sin(ang) * r1);
      line.setAttribute('x2', cx + Math.cos(ang) * r2);
      line.setAttribute('y2', cy + Math.sin(ang) * r2);
      if (major) line.setAttribute('class', 'major');
      g.appendChild(line);
    }
  }

  /** Фоновые слои (небо, звёзды, два плана города) — пересобираются при ресайзе. */
  buildBackground() {
    const W = this.W, H = this.H;
    const horizon = Math.round(H * 0.42);
    this.horizon = horizon;
    const rnd = mulberry(1337);

    // небо + звёзды
    const sky = document.createElement('canvas');
    sky.width = W; sky.height = horizon + 2;
    const sctx = sky.getContext('2d');
    const grad = sctx.createLinearGradient(0, 0, 0, horizon);
    grad.addColorStop(0, '#04060b');
    grad.addColorStop(0.45, '#0a1020');
    grad.addColorStop(0.78, '#182238');
    grad.addColorStop(1, '#3a2a3a');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, W, horizon);
    for (let i = 0; i < 90; i++) {
      const x = rnd() * W, y = rnd() * horizon * 0.75, r = rnd() * 1.3 + 0.3;
      sctx.globalAlpha = 0.15 + rnd() * 0.55;
      sctx.fillStyle = i % 9 === 0 ? '#9fe8ff' : '#ffffff';
      sctx.beginPath();
      sctx.arc(x, y, r, 0, Math.PI * 2);
      sctx.fill();
    }
    sctx.globalAlpha = 1;
    this.sky = sky;

    // два плана города
    this.cityFar = this.makeCityLayer(W * 2, horizon, {
      seed: 21, minH: 0.18, maxH: 0.62, width: [22, 52], gap: [5, 14],
      face: '#0a1220', faceTop: '#101c2e', window: 'rgba(255,196,120,', winAlpha: 0.5,
    });
    this.cityNear = this.makeCityLayer(W * 2, horizon, {
      seed: 77, minH: 0.1, maxH: 0.4, width: [34, 78], gap: [4, 20],
      face: '#05080e', faceTop: '#0a1018', window: 'rgba(255,210,140,', winAlpha: 0.75,
    });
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
    this.player = null;
    this.opponent = new DragSim(opts.opponentSpec, {
      distance: opts.distance,
      driver: opts.opponentDriver ?? { accuracy: 0.88, earlyShift: 0.3 },
    });
    this.phase = 'launch';
    this.launchT = 0;
    this.launchStartedAt = performance.now();
    this.finishedAt = null;
    this.playerResult = null;
    this.last = performance.now();
    this.acc = 0;
    this.setGap(null);
    this.updateHudLaunch();
    this.els.raceScreen?.classList.add('is-active');
    if (!this.raf) this.raf = requestAnimationFrame(this.loop.bind(this));
  }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    this.phase = 'idle';
  }

  // ---------- ВВОД ----------
  tapShift() {
    if (this.phase !== 'racing' || !this.player) return;
    const q = this.player.shift();
    if (!q) return;
    const label = { perfect: 'PERFECT', good: 'GOOD', early: 'РАНО', late: 'ПОЗДНО' }[q];
    this.flash(label, q === 'perfect' ? 'perfect' : q === 'good' ? 'launch' : 'bad');
    if (q === 'perfect') this.buzz(12);
  }

  tapNitro() {
    if (this.phase !== 'racing' || !this.player) return;
    if (this.player.fireNitro()) {
      this.flash('NITRO', 'launch');
      this.buzz(22);
      this.nitroBurst = 0.5;
    }
  }

  tapLaunch() {
    if (this.phase !== 'launch') return;
    const n = this.launchT;
    let quality;
    if (n >= LAUNCH_ZONE.start && n <= LAUNCH_ZONE.end) quality = n >= 0.84 ? 1 : 0.9;
    else if (n < LAUNCH_ZONE.start) quality = 0;
    else quality = 0.55;

    this.player = new DragSim(this.opts.playerSpec, {
      distance: this.distance,
      launchQuality: quality,
      modifiers: this.opts.playerSpec.mods,
    });
    this.phase = 'racing';
    this.raceStart = performance.now();
    const label = quality === 1 ? 'ИДЕАЛЬНЫЙ СТАРТ' : quality >= 0.9 ? 'ХОРОШИЙ СТАРТ' : quality === 0 ? 'ФАЛЬСТАРТ' : 'ПОЗДНИЙ СТАРТ';
    this.flash(label, quality >= 0.9 ? 'perfect' : quality === 0 ? 'bad' : 'launch');
    this.buzz(quality >= 0.9 ? 18 : 30);
  }

  // ---------- ЦИКЛ ----------
  loop(now) {
    this.raf = requestAnimationFrame(this.loop.bind(this));
    const dtMs = Math.min(80, now - this.last);
    this.last = now;

    if (this.phase === 'launch') {
      this.launchT = Math.min(1.02, ((now - this.launchStartedAt) % 1650) / 1650 * 1.02);
      this.updateHudLaunch();
      this.renderFrame(dtMs / 1000);
      return;
    }

    if (this.phase === 'racing') {
      this.acc += dtMs / 1000;
      let guard = 0;
      while (this.acc >= DT && guard < 6) {
        this.player.step({ shift: false, nitro: false });
        this.opponent.step(null);
        this.acc -= DT;
        guard++;
        if (this.player.finished) break;
      }
      this.updateHud();
      if (this.player.finished) {
        this.playerResult = this.player;
        this.phase = 'done';
        this.finishedAt = now;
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
  updateHudLaunch() {
    this.setNeedle(this.launchT);
    this.setZone(LAUNCH_ZONE.start, LAUNCH_ZONE.end);
    this.els.speed.textContent = '0';
    this.els.gear.textContent = 'N';
    this.els.dist.style.width = '0%';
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
    this.els.speed.textContent = Math.round(p.speedKmh);
    this.els.gear.textContent = p.gear + 1;
    this.els.dist.style.width = `${Math.min(100, (p.x / this.distance) * 100)}%`;
    if (this.els.time) this.els.time.textContent = (p.finishTime ?? p.t).toFixed(2);
    const maxN = this.opts.playerSpec.mods.nitroSeconds ?? 2.2;
    this.setNitro(Math.max(0, Math.min(1, p.nitroLeft / maxN)));
    this.els.nitroPad?.classList.toggle('dead', p.nitroLeft <= 0.1);
    this.setGap(p.x - this.opponent.x);
  }

  setNeedle(t) {
    const deg = -100 + 200 * Math.max(0, Math.min(1, t));
    this.els.needle.style.transform = `rotate(${deg}deg)`;
  }

  setZone(start, end) {
    this.els.zone.setAttribute('stroke-dasharray', `${(end - start) * 100} 100`);
    this.els.zone.setAttribute('stroke-dashoffset', `${-start * 100}`);
  }

  setFill(t) {
    this.els.fill.setAttribute('stroke-dasharray', `${Math.max(0, Math.min(1, t)) * 100} 100`);
  }

  setNitro(ratio) {
    this.els.nitroPad?.style.setProperty('--nos', `${(ratio * 100).toFixed(1)}%`);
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
  renderFrame() {
    const ctx = this.ctx;
    const W = this.W, H = this.H;
    const horizon = this.horizon;
    const p = this.player;
    const v = p ? p.v : 0;
    const xPos = p ? p.x : 0;
    const t = performance.now() / 1000;

    // небо и город с параллаксом
    if (this.sky) ctx.drawImage(this.sky, 0, 0, W, horizon + 2);
    this.drawLayer(this.cityFar, xPos * 0.55, horizon);
    this.drawLayer(this.cityNear, xPos * 1.5, horizon);

    // свечение на горизонте
    const glow = ctx.createLinearGradient(0, horizon - H * 0.22, 0, horizon + H * 0.05);
    glow.addColorStop(0, 'rgba(255,150,80,0)');
    glow.addColorStop(0.55, 'rgba(255,138,60,.16)');
    glow.addColorStop(1, 'rgba(120,60,30,.03)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, horizon - H * 0.22, W, H * 0.27);

    // земля
    const ground = ctx.createLinearGradient(0, horizon, 0, H);
    ground.addColorStop(0, '#070a10');
    ground.addColorStop(1, '#03050a');
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizon - 1, W, H - horizon);

    const roadHalfAt = (z) => (W * 0.52) * (Z_NEAR / z);
    const yAt = (z) => horizon + (H - horizon) * (Z_NEAR / z);

    // полотно
    ctx.beginPath();
    ctx.moveTo(W / 2 - roadHalfAt(Z_NEAR), yAt(Z_NEAR));
    ctx.lineTo(W / 2 + roadHalfAt(Z_NEAR), yAt(Z_NEAR));
    ctx.lineTo(W / 2 + roadHalfAt(230), yAt(230));
    ctx.lineTo(W / 2 - roadHalfAt(230), yAt(230));
    ctx.closePath();
    const roadGrad = ctx.createLinearGradient(0, horizon, 0, H);
    roadGrad.addColorStop(0, '#10151c');
    roadGrad.addColorStop(0.5, '#1d232b');
    roadGrad.addColorStop(1, '#2b323c');
    ctx.fillStyle = roadGrad;
    ctx.fill();

    // асфальтовые полосы
    for (let i = 0; i < 24; i++) {
      const z1 = Z_NEAR + i * DASH_SPACING * 1.7 - (xPos % (DASH_SPACING * 1.7));
      if (z1 < Z_NEAR * 0.95) continue;
      const z2 = z1 + DASH_SPACING * 0.9;
      const y1 = yAt(z1), y2 = yAt(z2);
      if (y1 - y2 < 0.5) continue;
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.014)' : 'rgba(0,0,0,.06)';
      ctx.beginPath();
      ctx.moveTo(W / 2 - roadHalfAt(z1), y1);
      ctx.lineTo(W / 2 + roadHalfAt(z1), y1);
      ctx.lineTo(W / 2 + roadHalfAt(z2), y2);
      ctx.lineTo(W / 2 - roadHalfAt(z2), y2);
      ctx.closePath();
      ctx.fill();
    }

    // отбойники
    for (const side of [-1, 1]) {
      const steps = 20;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const z = Z_NEAR + Math.pow(i / steps, 2) * 250;
        const x = W / 2 + side * roadHalfAt(z) * 1.05;
        const y = yAt(z) - Math.max(0.8, 22 * (Z_NEAR / z));
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      for (let i = steps; i >= 0; i--) {
        const z = Z_NEAR + Math.pow(i / steps, 2) * 250;
        const x = W / 2 + side * roadHalfAt(z) * 1.05;
        ctx.lineTo(x, yAt(z));
      }
      ctx.closePath();
      const railGrad = ctx.createLinearGradient(0, horizon, 0, H);
      railGrad.addColorStop(0, 'rgba(120,135,155,.05)');
      railGrad.addColorStop(1, 'rgba(150,165,185,.20)');
      ctx.fillStyle = railGrad;
      ctx.fill();
    }

    // фонари с конусами света
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = Z_NEAR + i * LAMP_GAP - (xPos % LAMP_GAP) * 0.2;
      if (z < Z_NEAR * 1.15) continue;
      const x = W / 2 + side * roadHalfAt(z) * 1.18;
      const yBase = yAt(z);
      const poleH = 74 * (Z_NEAR / z);
      const headY = yBase - poleH;
      ctx.strokeStyle = 'rgba(130,145,165,.4)';
      ctx.lineWidth = Math.max(1, 2.4 * (Z_NEAR / z));
      ctx.beginPath();
      ctx.moveTo(x, yBase);
      ctx.lineTo(x, headY);
      ctx.stroke();

      const flare = Math.max(7, poleH * 0.9);
      const g = ctx.createRadialGradient(x, headY, 0, x, headY, flare);
      g.addColorStop(0, 'rgba(255,236,200,.85)');
      g.addColorStop(0.35, 'rgba(255,190,120,.28)');
      g.addColorStop(1, 'rgba(255,170,80,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, headY, flare, 0, Math.PI * 2);
      ctx.fill();

      // конус света на асфальт
      const coneR = roadHalfAt(z) * 0.55;
      const cone = ctx.createLinearGradient(x, headY, x - side * coneR * 0.4, yBase);
      cone.addColorStop(0, 'rgba(255,214,150,.16)');
      cone.addColorStop(1, 'rgba(255,214,150,0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(x, headY);
      ctx.lineTo(x - side * coneR, yBase);
      ctx.lineTo(x + side * coneR * 0.4, yBase);
      ctx.closePath();
      ctx.fill();
    }

    // разметка
    const offset = xPos % DASH_SPACING;
    ctx.fillStyle = 'rgba(232,242,255,.6)';
    for (let i = 0; i < 34; i++) {
      const z1 = Z_NEAR + i * DASH_SPACING - offset;
      const z2 = z1 + DASH_SPACING * 0.45;
      if (z1 < Z_NEAR * 0.9) continue;
      const y1 = yAt(z1), y2 = yAt(z2);
      if (y1 - y2 < 0.6) continue;
      const w1 = roadHalfAt(z1) * 0.02, w2 = roadHalfAt(z2) * 0.02;
      ctx.beginPath();
      ctx.moveTo(W / 2 - w1, y1);
      ctx.lineTo(W / 2 + w1, y1);
      ctx.lineTo(W / 2 + w2, y2);
      ctx.lineTo(W / 2 - w2, y2);
      ctx.closePath();
      ctx.fill();
    }

    // скоростные штрихи
    if (v > 12) {
      const a = Math.min(0.3, v / 200);
      ctx.strokeStyle = `rgba(170,215,255,${a})`;
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 16; i++) {
        const yy = horizon + ((i * 53 + (xPos * 34) % 53) % (H - horizon));
        const len = 26 + v * 1.4;
        const side = i % 2 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(side > 0 ? W - 8 : 8, yy);
        ctx.lineTo(side > 0 ? W - 8 - len : 8 + len, yy + 2);
        ctx.stroke();
      }
    }

    // масштаб и позиция машин
    const isLandscape = W > H;
    const carScale = isLandscape
      ? Math.max(0.95, Math.min(1.85, H / 285))
      : Math.max(0.85, Math.min(1.7, Math.min(W / 560, H / 330) * 1.15));
    const playerY = H - (isLandscape ? Math.max(118, H * 0.30) : 118);

    if (this.opponent && this.phase !== 'launch') {
      const gap = this.opponent.x - xPos;
      const norm = Math.max(-0.55, Math.min(1, gap / 38));
      const lerp = (a, b, t2) => a + (b - a) * t2;
      const baseY = playerY - 14 * carScale;
      const y = norm < 0 ? lerp(baseY, H + 26, -norm / 0.55) : lerp(baseY, horizon + 30, norm);
      const scale = carScale * lerp(0.86, 0.22, Math.max(0, norm));
      const cx = W / 2 + Math.min(W * 0.16, 165) * (carScale / 1.5);
      const tooFarBehind = gap < -22;
      if (!tooFarBehind && y > horizon + 6) this.drawCar(ctx, cx, y, scale, this.opts.opponentSpec, true);
    }

    // дым от пробуксовки
    if (p && p.wheelspin > 0.15) {
      const a = Math.min(0.35, p.wheelspin * 0.4);
      for (let i = 0; i < 4; i++) {
        const rx = W / 2 + (i - 1.5) * 26 * carScale;
        const rg = ctx.createRadialGradient(rx, playerY, 0, rx, playerY, 40 * carScale);
        rg.addColorStop(0, `rgba(190,200,215,${a})`);
        rg.addColorStop(1, 'rgba(190,200,215,0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(rx, playerY + 6 * carScale, 40 * carScale, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const shake = v > 20 ? Math.sin(t * 26) * Math.min(2.2, v / 60) : 0;
    // композиция как в жанре: своя машина слева от центра, соперник — справа и впереди
    const playerX = W / 2 - Math.min(W * 0.05, 54) * (carScale / 1.5);
    this.drawCar(ctx, playerX, playerY + shake, carScale, this.opts?.playerSpec, false);

    // вспышка нитро из выхлопа
    if (this.nitroBurst > 0 && p) {
      const a = this.nitroBurst / 0.5;
      const ex = playerX;
      for (const dx of [-30, 30]) {
        const g2 = ctx.createRadialGradient(ex + dx * carScale, playerY - 4, 0, ex + dx * carScale, playerY - 4, 46 * carScale * a);
        g2.addColorStop(0, `rgba(120,235,255,${0.9 * a})`);
        g2.addColorStop(0.4, `rgba(60,170,255,${0.35 * a})`);
        g2.addColorStop(1, 'rgba(60,170,255,0)');
        ctx.fillStyle = g2;
        ctx.beginPath();
        ctx.arc(ex + dx * carScale, playerY - 4, 46 * carScale * a, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // пост-обработка
    const vg = ctx.createRadialGradient(W / 2, H * 0.52, H * 0.28, W / 2, H * 0.52, H * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.72)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    if (this.noise) {
      ctx.globalAlpha = 0.05;
      const pat = ctx.createPattern(this.noise, 'repeat');
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }

  drawLayer(layer, offset, horizon) {
    if (!layer) return;
    const ctx = this.ctx;
    const w = layer.width;
    const ox = -(offset % w);
    ctx.drawImage(layer, ox, horizon - layer.height + 1);
    ctx.drawImage(layer, ox + w, horizon - layer.height + 1);
  }

  /**
   * Машина в кадре. Фотореалистичный спрайт заднего вида; если рендер не загрузился —
   * векторный силуэт (защита от офлайна без кеша ассетов).
   */
  drawCar(ctx, cx, baseY, s, spec, isOpponent) {
    const cls = artOf(spec);
    const sprite = raceSprite(cls);
    if (!sprite) return this.drawVectorCar(ctx, cx, baseY, s, spec?.color ?? '#8b2a2a', isOpponent);

    const w = 128 * s;
    const h = (w * sprite.height) / sprite.width;
    const x = cx - w / 2;
    const y = baseY - h;
    const glow = isOpponent ? 0.66 : 1;

    // контактная тень: считается каждый кадр, поэтому машина «стоит» на асфальте
    const sh = ctx.createRadialGradient(cx, baseY, 0, cx, baseY, w * 0.66);
    sh.addColorStop(0, 'rgba(0,0,0,.8)');
    sh.addColorStop(0.55, 'rgba(0,0,0,.42)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(cx, baseY - h * 0.015, w * 0.66, Math.max(5, h * 0.085), 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.drawImage(sprite, x, y, w, h);

    // отражение стоп-сигналов на мокром асфальте — два мягких пятна под фонарями
    ctx.save();
    ctx.translate(cx, baseY + h * 0.06);
    ctx.scale(1, 0.42);
    for (const sx of [-0.33, 0.33]) {
      const rg = ctx.createRadialGradient(w * sx, 0, 0, w * sx, 0, w * 0.26);
      rg.addColorStop(0, `rgba(255,58,40,${0.22 * glow})`);
      rg.addColorStop(0.5, `rgba(255,48,32,${0.09 * glow})`);
      rg.addColorStop(1, 'rgba(255,48,32,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(w * sx, 0, w * 0.26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawVectorCar(ctx, cx, baseY, s, color, isOpponent) {
    const w = 118 * s;
    const h = 56 * s;
    const y = baseY - h;
    ctx.save();
    ctx.translate(cx, y);

    ctx.fillStyle = 'rgba(0,0,0,.6)';
    ctx.beginPath();
    ctx.ellipse(0, h + 7 * s, w * 0.53, 10 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    for (const sx of [-1, 1]) {
      const wx = sx * (w / 2 - 12 * s) - 10 * s;
      ctx.fillStyle = '#06070a';
      this.roundRect(ctx, wx, h - 17 * s, 20 * s, 24 * s, 4 * s);
      ctx.fill();
      ctx.fillStyle = 'rgba(160,172,188,.22)';
      this.roundRect(ctx, wx + 4 * s, h - 12 * s, 12 * s, 12 * s, 3 * s);
      ctx.fill();
    }

    const body = ctx.createLinearGradient(0, 0, 0, h);
    body.addColorStop(0, shade(color, 34));
    body.addColorStop(0.42, color);
    body.addColorStop(0.85, shade(color, -36));
    body.addColorStop(1, shade(color, -60));
    ctx.fillStyle = body;
    this.roundRect(ctx, -w / 2, 0, w, h - 8 * s, 11 * s);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,.13)';
    this.roundRect(ctx, -w / 2 + 6 * s, 2.5 * s, w - 12 * s, 5 * s, 3 * s);
    ctx.fill();

    const glass = ctx.createLinearGradient(0, 0, 0, h * 0.45);
    glass.addColorStop(0, 'rgba(30,44,64,.96)');
    glass.addColorStop(1, 'rgba(10,16,26,.96)');
    ctx.fillStyle = glass;
    this.roundRect(ctx, -w * 0.33, 4 * s, w * 0.66, h * 0.34, 7 * s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.07)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const yy = 4 * s + (h * 0.34 * i) / 4;
      ctx.beginPath();
      ctx.moveTo(-w * 0.28, yy);
      ctx.lineTo(w * 0.28, yy);
      ctx.stroke();
    }

    // спойлер-губа
    ctx.fillStyle = shade(color, -52);
    this.roundRect(ctx, -w * 0.44, h * 0.44, w * 0.88, 3.5 * s, 2 * s);
    ctx.fill();

    const glow = isOpponent ? 0.78 : 1;
    const fy = h * 0.55;
    for (const sx of [-1, 1]) {
      const bx = sx < 0 ? -w / 2 + 7 * s : w / 2 - 43 * s;
      ctx.shadowColor = `rgba(255,55,40,${0.85 * glow})`;
      ctx.shadowBlur = 22 * s;
      ctx.fillStyle = `rgba(255,72,52,${0.95 * glow})`;
      this.roundRect(ctx, bx, fy, 36 * s, 9 * s, 3 * s);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,190,170,.6)';
      this.roundRect(ctx, bx + 3 * s, fy + 2 * s, 12 * s, 4 * s, 2 * s);
      ctx.fill();
      ctx.fillStyle = 'rgba(140,22,16,.92)';
      this.roundRect(ctx, bx + 20 * s, fy + 2 * s, 12 * s, 4 * s, 2 * s);
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(232,236,242,.75)';
    this.roundRect(ctx, -13 * s, h * 0.70, 26 * s, 9 * s, 2 * s);
    ctx.fill();
    ctx.fillStyle = shade(color, -64);
    this.roundRect(ctx, -w * 0.44, h * 0.84, w * 0.88, 8 * s, 4 * s);
    ctx.fill();

    ctx.fillStyle = 'rgba(0,0,0,.55)';
    this.roundRect(ctx, -w * 0.22, h * 0.86, w * 0.44, 7 * s, 3 * s);
    ctx.fill();
    ctx.fillStyle = '#3a4048';
    this.roundRect(ctx, -w * 0.18, h * 0.90, 11 * s, 5 * s, 2 * s);
    ctx.fill();
    this.roundRect(ctx, w * 0.07, h * 0.90, 11 * s, 5 * s, 2 * s);
    ctx.fill();

    const refl = ctx.createLinearGradient(0, h, 0, h + 26 * s);
    refl.addColorStop(0, `rgba(255,60,40,${0.2 * glow})`);
    refl.addColorStop(1, 'rgba(255,60,40,0)');
    ctx.fillStyle = refl;
    ctx.fillRect(-w * 0.42, h, w * 0.84, 26 * s);

    ctx.restore();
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
