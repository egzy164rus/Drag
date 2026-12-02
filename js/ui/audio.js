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
