/**
 * Семисегментные табло скорости и передачи — как на цифровых приборах.
 * Каждая цифра — набор из семи полигонов; включённые получают класс .on.
 */

const SEGMENTS = {
  a: '5,1 19,1 16,4 8,4',
  b: '20,2 20,20 17,17 17,5',
  c: '20,24 20,42 17,39 17,27',
  d: '5,43 19,43 16,40 8,40',
  e: '4,24 4,42 7,39 7,27',
  f: '4,2 4,20 7,17 7,5',
  g: '5,22 19,22 16,19 8,19',
};

const DIGITS = {
  0: 'abcdef',
  1: 'bc',
  2: 'abged',
  3: 'abgcd',
  4: 'fgbc',
  5: 'afgcd',
  6: 'afgedc',
  7: 'abc',
  8: 'abcdefg',
  9: 'abcdfg',
  '-': 'g',
  ' ': '',
  N: 'ceg',
};

const SVG = 'http://www.w3.org/2000/svg';

/** Построить табло на `count` разрядов внутри элемента. */
export function mountSeg(el, count = 3) {
  if (!el) return;
  el.innerHTML = '';
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${count * 26 - 4} 46`);
  svg.setAttribute('class', 'seg');
  svg.setAttribute('aria-hidden', 'true');
  const digits = [];
  for (let i = 0; i < count; i++) {
    const g = document.createElementNS(SVG, 'g');
    g.setAttribute('transform', `translate(${i * 26}, 0)`);
    const parts = {};
    for (const [key, d] of Object.entries(SEGMENTS)) {
      const poly = document.createElementNS(SVG, 'polygon');
      poly.setAttribute('points', d);
      g.appendChild(poly);
      parts[key] = poly;
    }
    svg.appendChild(g);
    digits.push(parts);
  }
  el.appendChild(svg);
  el._segDigits = digits;
}

/** Показать значение: строка выравнивается по правому краю разрядов. */
export function setSeg(el, value) {
  if (!el || !el._segDigits) return;
  const text = String(value);
  const n = el._segDigits.length;
  const padded = text.length >= n ? text.slice(-n) : ' '.repeat(n - text.length) + text;
  el._segDigits.forEach((parts, i) => {
    const on = DIGITS[padded[i]] ?? '';
    for (const [key, poly] of Object.entries(parts)) {
      poly.setAttribute('class', on.includes(key) ? 'on' : '');
    }
  });
}
