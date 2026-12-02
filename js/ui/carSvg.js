// Векторная карточка машины для гаража: один каркас, разные силуэты по тирам.
// Стиль: тёмный шоурум, контровой свет, отражение на полу.

const SHAPES = {
  // классика / городской тюнинг — выше кузов, короче база
  boxy: {
    body: 'M24 88 C24 76 30 67 44 64 L98 56 C114 42 134 33 160 32 L206 32 C230 33 246 42 259 57 L288 63 C302 66 308 73 308 84 L308 90 C308 95 304 98 298 98 L30 98 C26 98 24 95 24 90 Z',
    glass: 'M106 57 C118 46 136 39 160 38 L204 38 C224 39 237 46 248 58 Z',
    roofY: 32, rearWing: false, wheelR: 27, frontX: 250, rearX: 80,
  },
  // спорт / седаны — ниже, длиннее
  sport: {
    body: 'M18 90 C18 78 26 70 42 67 L104 57 C122 42 142 33 168 32 L212 32 C238 33 254 43 266 58 L296 65 C310 68 316 76 316 86 L316 92 C316 96 312 99 306 99 L24 99 C20 99 18 96 18 91 Z',
    glass: 'M112 58 C126 46 144 39 168 38 L210 38 C230 39 244 47 254 59 Z',
    roofY: 32, rearWing: false, wheelR: 28, frontX: 256, rearX: 76,
  },
  // суперкар — очень низко, широко, антикрыло
  hyper: {
    body: 'M14 92 C14 82 22 75 38 71 L96 60 C116 45 140 36 168 35 L214 35 C242 36 258 46 272 60 L300 68 C314 71 320 79 320 88 L320 93 C320 97 316 100 310 100 L20 100 C16 100 14 97 14 93 Z',
    glass: 'M104 61 C120 49 142 42 168 41 L212 41 C234 42 248 50 258 62 Z',
    roofY: 35, rearWing: true, wheelR: 30, frontX: 260, rearX: 72,
  },
};

function shapeFor(tier) {
  if (tier >= 5) return SHAPES.hyper;
  if (tier >= 3) return SHAPES.sport;
  return SHAPES.boxy;
}

function shade(hex, amt) {
  const c = hex.replace('#', '');
  const full = c.length === 3 ? c.split('').map((x) => x + x).join('') : c;
  const num = parseInt(full, 16);
  const cl = (v) => Math.max(0, Math.min(255, v));
  const r = cl((num >> 16) + amt);
  const g = cl(((num >> 8) & 0xff) + amt);
  const b = cl((num & 0xff) + amt);
  return `rgb(${r},${g},${b})`;
}

export function carSvg(color = '#c8b48a', tier = 1) {
  const s = shapeFor(tier);
  const id = Math.random().toString(36).slice(2, 8);
  const light = shade(color, 46);
  const dark = shade(color, -70);

  const wing = s.rearWing
    ? `<path d="M34 62 L16 60 L14 66 L34 68 Z" fill="${shade(color, -20)}" stroke="rgba(255,255,255,.14)" stroke-width="1"/>
       <path d="M30 66 L30 74" stroke="${shade(color, -40)}" stroke-width="3"/>`
    : '';

  const wheel = (cx) => `
    <circle cx="${cx}" cy="99" r="${s.wheelR}" fill="#05070a"/>
    <circle cx="${cx}" cy="99" r="${s.wheelR - 3}" fill="none" stroke="rgba(255,255,255,.10)" stroke-width="2"/>
    <circle cx="${cx}" cy="99" r="${s.wheelR - 9}" fill="url(#rim-${id})"/>
    <circle cx="${cx}" cy="99" r="${s.wheelR - 9}" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="1"/>
    <g stroke="rgba(255,255,255,.16)" stroke-width="1.6">
      <line x1="${cx - s.wheelR + 12}" y1="99" x2="${cx + s.wheelR - 12}" y2="99"/>
      <line x1="${cx}" y1="${99 - s.wheelR + 12}" x2="${cx}" y2="${99 + s.wheelR - 12}"/>
    </g>
    <circle cx="${cx}" cy="99" r="4" fill="#0b1017" stroke="rgba(255,255,255,.25)" stroke-width="1"/>`;

  return `<svg viewBox="0 0 340 132" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Автомобиль">
  <defs>
    <linearGradient id="body-${id}" x1="0" y1="0" x2="0.2" y2="1">
      <stop offset="0" stop-color="${light}"/>
      <stop offset="0.38" stop-color="${color}"/>
      <stop offset="0.78" stop-color="${shade(color, -38)}"/>
      <stop offset="1" stop-color="${dark}"/>
    </linearGradient>
    <linearGradient id="glass-${id}" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="#bfe2f5" stop-opacity=".55"/>
      <stop offset="0.5" stop-color="#2b4358" stop-opacity=".85"/>
      <stop offset="1" stop-color="#0d1620"/>
    </linearGradient>
    <linearGradient id="rim-${id}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8f9aa8"/>
      <stop offset="0.5" stop-color="#3b444f"/>
      <stop offset="1" stop-color="#6d7885"/>
    </linearGradient>
    <radialGradient id="glow-${id}" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#fff7e0" stop-opacity=".9"/>
      <stop offset="1" stop-color="#fff7e0" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="floor-${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${color}" stop-opacity=".22"/>
      <stop offset="1" stop-color="${color}" stop-opacity="0"/>
    </linearGradient>
  </defs>

  <ellipse cx="170" cy="124" rx="150" ry="9" fill="#000" opacity=".55"/>

  ${wing}
  <path d="${s.body}" fill="url(#body-${id})" stroke="rgba(255,255,255,.16)" stroke-width="1.4"/>
  <path d="${s.glass}" fill="url(#glass-${id})" stroke="rgba(255,255,255,.16)" stroke-width="1.2"/>
  <path d="M${s.rearX + 12} 96 L${s.frontX - 6} 96" stroke="rgba(0,0,0,.35)" stroke-width="3"/>

  <!-- блик по борту -->
  <path d="M40 72 C120 60 220 58 300 70" stroke="rgba(255,255,255,.30)" stroke-width="2" fill="none" stroke-linecap="round"/>
  <path d="M52 80 C130 70 214 69 288 78" stroke="rgba(255,255,255,.10)" stroke-width="1.4" fill="none"/>

  <!-- зеркало и ручка -->
  <rect x="${s.frontX - 32}" y="${s.roofY + 26}" width="13" height="6" rx="3" fill="${shade(color, -26)}" stroke="rgba(255,255,255,.14)" stroke-width=".8"/>
  <rect x="${s.frontX - 96}" y="${s.roofY + 44}" width="22" height="4" rx="2" fill="rgba(255,255,255,.22)"/>

  ${wheel(s.rearX)}
  ${wheel(s.frontX)}

  <!-- оптика -->
  <rect x="${s.frontX + 28}" y="70" width="24" height="9" rx="4" fill="#eaf6ff" opacity=".95"/>
  <ellipse cx="${s.frontX + 40}" cy="74" rx="34" ry="18" fill="url(#glow-${id})" opacity=".55"/>
  <rect x="${s.rearX - 40}" y="72" width="22" height="8" rx="3" fill="#ff5a45" opacity=".95"/>
  <ellipse cx="${s.rearX - 30}" cy="76" rx="24" ry="13" fill="#ff5a45" opacity=".22"/>

  <!-- отражение на полу -->
  <path d="${s.body}" fill="url(#floor-${id})" transform="translate(0, 196) scale(1, -1)" opacity=".5"/>
</svg>`;
}
