// Экран гонки: canvas-рендер заднего вида + логика таймингов.
import { DragSim, DT, LAUNCH_ZONE } from '../sim/engine.js';

const Z_NEAR = 8;      // метров до «камеры»
const DASH_SPACING = 12;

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
    this.buildings = this.makeSkyline();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  makeSkyline() {
    const arr = [];
    let x = -40;
    let seed = 7;
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    while (x < 620) {
      const w = 26 + rnd() * 54;
      arr.push({ xRoss: x, w, h: 40 + rnd() * 130, lit: rnd() });
      x += w + 6 + rnd() * 14;
    }
    return arr;
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = this.canvas.getBoundingClientRect();
    this.W = Math.max(320, r.width);
    this.H = Math.max(400, r.height);
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.renderFrame(0);
  }

  /**
   * @param opts { playerSpec, opponentSpec, opponentDriver, distance, modifiers, opponentName }
   */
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
    this.setGapText('—');
    this.updateHudLaunch();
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
      this.launchT = Math.min(1.05, ((now - this.launchStartedAt) % 1650) / 1650 * 1.05);
      if ((now - this.launchStartedAt) % 1650 > 1650) this.launchStartedAt = now;
      this.updateHudLaunch();
      this.renderFrame(dtMs / 1000, 0);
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
      } else if (this.opponent.finished && !this.player.finished) {
        // соперник финишировал — даём доехать, но фиксируем проигрыш по времени
      }
    }

    if (this.phase === 'done' && now - this.finishedAt > 850) {
      this.phase = 'shown';
      const r = this.buildResult();
      this.onFinish?.(r);
    }

    this.renderFrame(dtMs / 1000);
  }

  buildResult() {
    const p = this.player;
    const o = this.opponent;
    // если игрок финишировал раньше — досчитываем соперника, чтобы сравнить честные времена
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
    const needle = this.els.needle;
    needle.style.left = `${Math.min(100, this.launchT * 100)}%`;
    this.els.zone.style.left = `${LAUNCH_ZONE.start * 100}%`;
    this.els.zone.style.width = `${(LAUNCH_ZONE.end - LAUNCH_ZONE.start) * 100}%`;
    this.els.speed.textContent = '0';
    this.els.gear.textContent = 'N';
    this.els.dist.style.width = '0%';
    this.els.nitro.style.width = '100%';
    this.els.nitroBar.classList.remove('dead');
  }

  updateHud() {
    const p = this.player;
    const z = p.shiftZone;
    this.els.needle.style.left = `${Math.min(100, p.rpmNorm * 100)}%`;
    this.els.zone.style.left = `${z.start * 100}%`;
    this.els.zone.style.width = `${(z.end - z.start) * 100}%`;
    this.els.speed.textContent = Math.round(p.speedKmh);
    this.els.gear.textContent = p.gear + 1;
    this.els.dist.style.width = `${Math.min(100, (p.x / this.distance) * 100)}%`;
    const nitroPct = Math.max(0, (p.nitroLeft / (this.opts.playerSpec.mods.nitroSeconds ?? 2.2)) * 100);
    this.els.nitro.style.width = `${Math.min(100, nitroPct)}%`;
    this.els.nitroBar.classList.toggle('dead', p.nitroLeft <= 0.1);
    const gap = p.x - this.opponent.x;
    this.setGapText(`${gap >= 0 ? '+' : ''}${gap.toFixed(1)} м`);
  }

  setGapText(t) { if (this.els.gap) this.els.gap.textContent = t; }

  flash(text, cls) {
    const el = this.els.flash;
    el.textContent = text;
    el.className = `race-flash show ${cls}`;
    clearTimeout(this._flashT);
    this._flashT = setTimeout(() => { el.className = 'race-flash'; }, 520);
  }

  buzz(ms) { try { navigator.vibrate?.(ms); } catch { /* ignore */ } }

  // ---------- РЕНДЕР ----------
  renderFrame(dt, speed = null) {
    const ctx = this.ctx;
    const W = this.W, H = this.H;
    const horizon = H * 0.44;
    const p = this.player;
    const v = p ? p.v : 0;
    const xPos = p ? p.x : 0;

    // небо
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#070a12');
    sky.addColorStop(0.65, '#141a2a');
    sky.addColorStop(1, '#2b2233');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizon + 2);

    // город
    ctx.save();
    ctx.translate(-(xPos % 60) * 0.6, 0);
    for (const b of this.buildings) {
      ctx.fillStyle = '#0d1320';
      ctx.fillRect(b.xRoss, horizon - b.h, b.w, b.h);
      ctx.fillStyle = `rgba(255, 190, 110, ${0.10 + b.lit * 0.25})`;
      for (let wy = horizon - b.h + 8; wy < horizon - 6; wy += 12) {
        for (let wx = b.xRoss + 5; wx < b.xRoss + b.w - 5; wx += 9) {
          if ((wx * wy) % 7 > 2) ctx.fillRect(wx, wy, 3, 5);
        }
      }
    }
    ctx.restore();

    // свечение города на горизонте
    const glow = ctx.createLinearGradient(0, horizon - 90, 0, horizon + 40);
    glow.addColorStop(0, 'rgba(255,150,80,0)');
    glow.addColorStop(0.6, 'rgba(255,140,70,.10)');
    glow.addColorStop(1, 'rgba(255,120,50,.02)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, horizon - 90, W, 130);

    // земля
    const ground = ctx.createLinearGradient(0, horizon, 0, H);
    ground.addColorStop(0, '#0b0f16');
    ground.addColorStop(1, '#05070b');
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizon, W, H - horizon);

    // дорога
    const roadHalfAt = (z) => (W * 0.52) * (Z_NEAR / z);
    const yAt = (z) => horizon + (H - horizon) * (Z_NEAR / z);

    ctx.beginPath();
    ctx.moveTo(W / 2 - roadHalfAt(Z_NEAR), yAt(Z_NEAR));
    ctx.lineTo(W / 2 + roadHalfAt(Z_NEAR), yAt(Z_NEAR));
    ctx.lineTo(W / 2 + roadHalfAt(220), yAt(220));
    ctx.lineTo(W / 2 - roadHalfAt(220), yAt(220));
    ctx.closePath();
    const roadGrad = ctx.createLinearGradient(0, horizon, 0, H);
    roadGrad.addColorStop(0, '#14171d');
    roadGrad.addColorStop(1, '#22262e');
    ctx.fillStyle = roadGrad;
    ctx.fill();

    // обочины
    ctx.strokeStyle = 'rgba(200,215,230,.20)';
    ctx.lineWidth = 1.5;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(W / 2 + s * roadHalfAt(Z_NEAR) * 0.94, yAt(Z_NEAR));
      ctx.lineTo(W / 2 + s * roadHalfAt(240) * 0.94, yAt(240));
      ctx.stroke();
    }

    // разметка
    const offset = xPos % DASH_SPACING;
    ctx.fillStyle = 'rgba(230,240,255,.55)';
    for (let i = 0; i < 40; i++) {
      const z1 = Z_NEAR + i * DASH_SPACING - offset;
      const z2 = z1 + DASH_SPACING * 0.45;
      if (z1 < Z_NEAR * 0.9) continue;
      const y1 = yAt(z1), y2 = yAt(z2);
      if (y1 - y2 < 0.6) continue;
      const w1 = roadHalfAt(z1) * 0.022, w2 = roadHalfAt(z2) * 0.022;
      ctx.beginPath();
      ctx.moveTo(W / 2 - w1, y1);
      ctx.lineTo(W / 2 + w1, y1);
      ctx.lineTo(W / 2 + w2, y2);
      ctx.lineTo(W / 2 - w2, y2);
      ctx.closePath();
      ctx.fill();
    }
    // боковые штрихи скорости
    if (v > 12) {
      ctx.strokeStyle = `rgba(150,200,255,${Math.min(0.28, v / 220)})`;
      for (let i = 0; i < 14; i++) {
        const yy = horizon + ((i * 37 + (xPos * 26) % 37) % (H - horizon));
        const len = 20 + v * 1.2;
        ctx.beginPath();
        ctx.moveTo(i % 2 ? 6 : W - 6, yy);
        ctx.lineTo(i % 2 ? 6 + len : W - 6 - len, yy + 3);
        ctx.stroke();
      }
    }

    // соперник: положение на экране привязано к разрыву в метрах (читаемость важнее перспективы)
    if (this.opponent && this.phase !== 'launch') {
      const gap = this.opponent.x - xPos;                 // >0 — соперник впереди
      const norm = Math.max(-0.55, Math.min(1, gap / 38));
      const lerp = (a, b, t) => a + (b - a) * t;
      const yTop = lerp(H * 0.70, horizon + 34, Math.max(0, norm));
      const y = norm < 0 ? lerp(H * 0.70, H + 30, -norm / 0.55) : yTop;
      const scale = lerp(0.92, 0.22, Math.max(0, norm)) * (W / 420);
      const cx = W / 2 - 40 * (W / 420);
      if (y > horizon + 6) this.drawCar(ctx, cx, y, scale, this.opts.opponentSpec.color ?? '#8b2a2a', true);
    }

    // машина игрока
    const shake = v > 20 ? Math.sin(performance.now() / 40) * Math.min(2.2, v / 60) : 0;
    this.drawCar(ctx, W / 2 + 34, H - 186 + shake, (W / 420) * 1.18, this.opts?.playerSpec?.color ?? '#cccccc', false, true);

    // виньетка
    const vg = ctx.createRadialGradient(W / 2, H * 0.55, H * 0.25, W / 2, H * 0.55, H * 0.85);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.62)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  drawCar(ctx, cx, baseY, s, color, isOpponent, isPlayer) {
    const w = 118 * s;
    const h = 52 * s;
    const y = baseY - h;
    ctx.save();
    ctx.translate(cx, y);

    // тень
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.beginPath();
    ctx.ellipse(0, h + 8 * s, w * 0.52, 9 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // колёса
    ctx.fillStyle = '#0a0c10';
    ctx.fillRect(-w / 2 + 2 * s, h - 16 * s, 20 * s, 22 * s);
    ctx.fillRect(w / 2 - 22 * s, h - 16 * s, 20 * s, 22 * s);

    // кузов
    const body = ctx.createLinearGradient(0, 0, 0, h);
    body.addColorStop(0, shade(color, 22));
    body.addColorStop(0.55, color);
    body.addColorStop(1, shade(color, -42));
    ctx.fillStyle = body;
    this.roundRect(ctx, -w / 2, 0, w, h - 6 * s, 9 * s);
    ctx.fill();

    // крыша/стекло
    ctx.fillStyle = 'rgba(18,26,38,.92)';
    this.roundRect(ctx, -w * 0.32, 5 * s, w * 0.64, h * 0.36, 6 * s);
    ctx.fill();

    // стопы
    const glow = isOpponent ? 0.6 : 1;
    ctx.fillStyle = `rgba(255,60,40,${0.55 * glow})`;
    ctx.fillRect(-w / 2 + 8 * s, h * 0.52, 24 * s, 8 * s);
    ctx.fillRect(w / 2 - 32 * s, h * 0.52, 24 * s, 8 * s);
    ctx.shadowColor = 'rgba(255,60,40,.9)';
    ctx.shadowBlur = 18 * s;
    ctx.fillStyle = `rgba(255,80,60,${0.9 * glow})`;
    ctx.fillRect(-w / 2 + 8 * s, h * 0.52, 24 * s, 8 * s);
    ctx.fillRect(w / 2 - 32 * s, h * 0.52, 24 * s, 8 * s);
    ctx.shadowBlur = 0;

    // шильдик-заглушка
    ctx.fillStyle = 'rgba(220,230,240,.25)';
    ctx.fillRect(-9 * s, h * 0.40, 18 * s, 4 * s);

    // выхлоп
    ctx.fillStyle = '#2a2f36';
    ctx.fillRect(-w * 0.18, h - 9 * s, 10 * s, 5 * s);
    ctx.fillRect(w * 0.10, h - 9 * s, 10 * s, 5 * s);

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
  const num = parseInt(c.length === 3 ? c.split('').map((x) => x + x).join('') : c, 16);
  let r = (num >> 16) + amt;
  let g = ((num >> 8) & 0xff) + amt;
  let b = (num & 0xff) + amt;
  r = Math.max(0, Math.min(255, r));
  g = Math.max(0, Math.min(255, g));
  b = Math.max(0, Math.min(255, b));
  return `rgb(${r},${g},${b})`;
}
