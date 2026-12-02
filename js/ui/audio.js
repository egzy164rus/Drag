/**
 * Микро-звук интерфейса: щелчок стика переключения, «клац» привода, задув нитро.
 * Всё синтезируется через WebAudio — никаких файлов, вес нулевой.
 * Контекст создаётся при первом касании (иначе браузер его блокирует).
 */
let ac = null;

function audio() {
  if (ac) {
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    ac = new Ctx();
  } catch {
    return null;
  }
  return ac;
}

function noiseBuffer(ctx, seconds) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

/** Короткий металлический щелчок: стик нажат. */
function click(ctx, { freq = 2100, gain = 0.16, dur = 0.05, q = 1.1 } = {}) {
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, dur);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  bp.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, now);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  src.connect(bp).connect(g).connect(ctx.destination);
  src.start(now);
  src.stop(now + dur + 0.02);
}

/** Низкий «тук» — глубина нажатия. */
function thud(ctx, { freq = 118, gain = 0.2, dur = 0.11 } = {}) {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.55, now + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, now);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

/** Стик переключения: щелчок + низкий удар (глубина хода). */
export function sfxShift(quality = 'good') {
  const ctx = audio();
  if (!ctx) return;
  if (quality === 'perfect') {
    click(ctx, { freq: 2900, gain: 0.18, dur: 0.055 });
    thud(ctx, { freq: 150, gain: 0.22 });
    setTimeout(() => click(ctx, { freq: 1800, gain: 0.1, dur: 0.04 }), 34);
  } else if (quality === 'bad') {
    click(ctx, { freq: 1100, gain: 0.15, dur: 0.07, q: 0.7 });
    thud(ctx, { freq: 92, gain: 0.18, dur: 0.16 });
  } else {
    click(ctx, { freq: 2100, gain: 0.15, dur: 0.05 });
    thud(ctx, { freq: 120, gain: 0.16 });
  }
}

/** Нажатие стика без результата (старт, промах) — только механика. */
export function sfxPress() {
  const ctx = audio();
  if (!ctx) return;
  click(ctx, { freq: 2400, gain: 0.09, dur: 0.035 });
  thud(ctx, { freq: 105, gain: 0.1, dur: 0.07 });
}

/** Нитро: задув на полсекунды. */
export function sfxNitro() {
  const ctx = audio();
  if (!ctx) return;
  const now = ctx.currentTime;
  const dur = 0.55;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, dur);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(420, now);
  lp.frequency.exponentialRampToValueAtTime(3400, now + dur * 0.55);
  lp.frequency.exponentialRampToValueAtTime(900, now + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(0.19, now + 0.06);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  src.connect(lp).connect(g).connect(ctx.destination);
  src.start(now);
  src.stop(now + dur + 0.05);
}

/** Готовность: разбудить аудио на первом жесте (загрузка/тап по экрану). */
export function primeAudio() {
  audio();
}

/* ---------- двигатель: непрерывный тон, следит за оборотами ---------- */
let engine = null;

export function engineStart() {
  const ctx = audio();
  if (!ctx || engine) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = 48;
  const osc2 = ctx.createOscillator();          // расстроенная копия — «шершавость»
  osc2.type = 'sawtooth';
  osc2.frequency.value = 48.6;
  osc2.detune.value = 9;
  const sub = ctx.createOscillator();           // суб-октава, даёт тело
  sub.type = 'square';
  sub.frequency.value = 24;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 520;
  lp.Q.value = 7;
  const hp = ctx.createBiquadFilter();          // убираем бубнёж ниже 40 Гц
  hp.type = 'highpass';
  hp.frequency.value = 38;
  const shaper = ctx.createWaveShaper();        // лёгкий гроул
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) {
    const x = (i / 1023) * 2 - 1;
    curve[i] = Math.tanh(x * 2.6) * 0.82;
  }
  shaper.curve = curve;
  shaper.oversample = '2x';
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.058, t + 0.35);
  const mix = ctx.createGain();
  mix.gain.value = 0.55;
  osc.connect(mix);
  osc2.connect(mix);
  sub.connect(mix);
  mix.connect(shaper).connect(lp).connect(hp).connect(g).connect(ctx.destination);
  osc.start(t); osc2.start(t); sub.start(t);
  engine = { osc, osc2, sub, lp, g, mix, limiter: 0 };
}

export function engineRpm(t, limiter = 0) {
  if (!engine) return;
  const ctx = audio();
  if (!ctx) return;
  const now = ctx.currentTime;
  const n = Math.max(0, Math.min(1.05, t));
  const f = 44 + n * 96;
  const wob = limiter ? Math.sin(now * 62) * 2.5 : 0;   // тряска на отсечке
  engine.osc.frequency.setTargetAtTime(f + wob, now, 0.04);
  engine.osc2.frequency.setTargetAtTime(f * 1.012 + wob, now, 0.045);
  engine.sub.frequency.setTargetAtTime(f * 0.5, now, 0.05);
  engine.lp.frequency.setTargetAtTime(430 + n * 1700 + (limiter ? Math.sin(now * 62) * 260 : 0), now, 0.06);
  // на отсечке усиление рвётся — слышно, как мотор «трещит» в ограничителе
  const base = 0.045 + n * 0.032;
  const gate = limiter ? 0.55 + 0.45 * Math.abs(Math.sin(now * 46)) : 1;
  engine.g.gain.setTargetAtTime(base * gate, now, 0.02);
}

export function engineStop() {
  if (!engine) return;
  const ctx = audio();
  const e = engine;
  engine = null;
  if (!ctx) return;
  const now = ctx.currentTime;
  e.g.gain.setTargetAtTime(0.0001, now, 0.1);
  setTimeout(() => {
    try { e.osc.stop(); e.osc2.stop(); e.sub.stop(); } catch { /* уже остановлен */ }
  }, 420);
}

/* ---------- визг покрышек: петля, громкость от пробуксовки ---------- */
let screech = null;

export function burnout(intensity) {
  const ctx = audio();
  if (!ctx) return;
  const level = Math.min(0.085, Math.max(0, intensity) * 0.1);
  if (!screech) {
    if (level < 0.004) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 1.5);
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1350;
    bp.Q.value = 5.5;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 13;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 220;
    lfo.connect(lfoGain).connect(bp.frequency);
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    src.connect(bp).connect(g).connect(ctx.destination);
    src.start();
    lfo.start();
    screech = { src, lfo, g };
  }
  screech.g.gain.setTargetAtTime(level, ctx.currentTime, 0.08);
}

export function screechStop() {
  if (!screech) return;
  const ctx = audio();
  const s = screech;
  screech = null;
  if (!ctx) return;
  s.g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.15);
  setTimeout(() => {
    try { s.src.stop(); s.lfo.stop(); } catch { /* уже */ }
  }, 500);
}

/* ---------- отсчёт перед стартом ---------- */
export function sfxBeep(high = false) {
  const ctx = audio();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = high ? 'triangle' : 'sine';
  osc.frequency.setValueAtTime(high ? 1180 : 620, now);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(high ? 0.16 : 0.12, now + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, now + (high ? 0.42 : 0.16));
  osc.connect(g).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + (high ? 0.45 : 0.2));
  if (high) click(ctx, { freq: 2400, gain: 0.1, dur: 0.12, q: 2 });
}

/* ---------- хлопок выхлопа на переключении ---------- */
export function sfxPop() {
  const ctx = audio();
  if (!ctx) return;
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, 0.16);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(320, now);
  bp.frequency.exponentialRampToValueAtTime(140, now + 0.1);
  bp.Q.value = 1.6;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.16, now);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
  src.connect(bp).connect(g).connect(ctx.destination);
  src.start(now);
  src.stop(now + 0.14);
}

/* ---------- старт: раскрутка + срыв в пробуксовку ---------- */
export function sfxLaunch(quality = 1) {
  const ctx = audio();
  if (!ctx) return;
  const now = ctx.currentTime;
  const dur = quality >= 0.9 ? 0.62 : 0.44;
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(48, now);
  osc.frequency.exponentialRampToValueAtTime(quality >= 0.9 ? 132 : 96, now + dur * 0.7);
  osc.frequency.exponentialRampToValueAtTime(70, now + dur);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(600, now);
  lp.frequency.exponentialRampToValueAtTime(2400, now + dur * 0.6);
  lp.frequency.exponentialRampToValueAtTime(900, now + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(0.13, now + 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(lp).connect(g).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.05);
  // срыв покрышек
  click(ctx, { freq: 1500, gain: 0.12, dur: 0.18, q: 3 });
  thud(ctx, { freq: 78, gain: 0.24, dur: 0.22 });
}
