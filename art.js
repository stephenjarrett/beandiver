// Deep Bean: every shape in the game, drawn as flat facets. Light comes from the upper left.
(function (root) {
  'use strict';
  const S = root.Sim, { T, W, H } = S;
  let c; // current 2D context
  let effects = 0; // 0 keeps the original motion, 1 adds cues, 2 also draws wakes

  let gild = false; const GILT = {}; // while on, everything is drawn in gold: the same shapes, lit the same way
  const gilt = h => { if (h[0] !== '#' || h.length !== 7) { const u = /^hsl\(([\d.]+)/.exec(h); return u ? mix('#d99014', '#fff3b0', Math.abs(u[1] / 180 - 1)) : h; } if (GILT[h]) return GILT[h]; const [r, g, b] = rgb(h), k = (r * 0.4 + g * 0.45 + b * 0.15) / 255; return GILT[h] = k < 0.22 ? h : k < 0.6 ? mix('#8a5408', '#f7b21c', (k - 0.22) / 0.38) : mix('#f7b21c', '#fff7c9', (k - 0.6) / 0.4); };
  const poly = (col, ...p) => {
    c.fillStyle = gild ? gilt(col) : col; c.beginPath(); c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
    c.closePath(); c.fill();
  };
  const dot = (col, x, y, r) => { c.fillStyle = gild ? gilt(col) : col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  const hash = (x, y, k) => { let h = Math.imul(x + 101, 374761393) ^ Math.imul(y + 57, 668265263) ^ Math.imul(k + 7, 2147483647 / 3 | 0); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  const shade = (h, k) => k > 0 ? mix(h, '#ffffff', k) : mix(h, '#000000', -k);

  const WATERS = [[0, '#58dcd6'], [22, '#23abc6'], [45, '#1c8088'], [82, '#1b4c78'], [110, '#1b2a5e'], [140, '#23184a'], [182, '#2a0c24'], [210, '#1c0612']];
  // Abyss layers swap these colours in: water at the top and bottom, stone, its lit edge, plants.
  const LOOKS = [null,
    { water: ['#3a130c', '#1c0708'], stone: '#6e3224', cap: '#e8753a', plant: '#ff8a3d' },
    { water: ['#1c3644', '#0c1a26'], stone: '#4f6b78', cap: '#c4e2e6', plant: '#e4f6f4' },
    { water: ['#1b1650', '#0c0a30'], stone: '#45429a', cap: '#8fd8ff', plant: '#a98bff' },
    { water: ['#0c2a1e', '#04120d'], stone: '#26453a', cap: '#58b86a', plant: '#c2f04e' },
    { water: ['#4a3040', '#5e3a4c'], stone: '#75504a', cap: '#d99a7a', plant: '#e8b79a' }];
  // Every colour comes from how deep a row really is, so where one layer meets the next they melt together.
  let below = 0; // rows between the surface and the top of this map
  const SEAM = 91, MELT = 12;
  const VOID = { water: ['#1b2c62', '#22397a'], stone: '#1c2140', cap: '#46538e', plant: '#4a3d85' }; let abyssal = false; // the Kraken's chamber
  function layers(y) { // the look here, and how far it has turned into the next one down
    if (abyssal) return { r: y, look: VOID, next: null, t: 0 };
    let k = Math.round(below / 110), r = y;
    while (r >= 110 + SEAM) { k++; r -= 110; }
    while (k > 0 && r < SEAM) { k--; r += 110; }
    const L = n => n ? LOOKS[S.layer(n).look] : null;
    return k > 0 && r < SEAM + MELT ? { r: r + 110, look: L(k - 1), next: L(k), t: (r - SEAM) / MELT } : { r, look: L(k), next: null, t: 0 };
  }
  const melt = (y, f) => { const q = layers(y), a = f(q.r, q.look); return q.next ? mix(a, f(q.r - 110, q.next), Math.max(0, q.t)) : a; };
  const gloom = y => { // 0 is broad daylight
    if (abyssal) return 0.74 + 0.2 * abyssal.dark;
    const f = D => D < 32 ? 0 : D < 60 ? (D - 32) / 28 * 0.5 : D < 100 ? 0.5 + (D - 60) / 40 * 0.4 : D < 175 ? 0.94 : 0.8, q = layers(y), a = f(q.r);
    return q.next ? a + (0.9 - a) * q.t : a;
  };
  const night = y => abyssal ? '#03050f' : melt(y, (r, look) => look ? (r > 130 ? '#0a0208' : '#020a18') : r > 130 ? '#0a0208' : '#020a18');
  const water = y => melt(y, wet);
  function wet(d, deep) {
    if (deep) return mix(deep.water[0], deep.water[1], Math.max(0, Math.min(1, (d - 97) / 110)));
    if (d <= 0) return WATERS[0][1];
    for (let i = 1; i < WATERS.length; i++) if (d < WATERS[i][0]) return mix(WATERS[i - 1][1], WATERS[i][1], (d - WATERS[i - 1][0]) / (WATERS[i][0] - WATERS[i - 1][0]));
    return WATERS[WATERS.length - 1][1];
  }
  const STONE = ['#dcb274', '#5d8a69', '#4d5b96', '#6b3557', '#4a1a2e'];
  const CAP = ['#f7dfa0', '#8fc46e', '#7f93d8', '#a8527e', '#7c2c48'];
  const ORE = [['#c8642c', '#ffa05e', '#ffd0a0'], ['#8fa6b8', '#d5e6ef', '#ffffff'], ['#d99512', '#ffd042', '#fff2b0'], ['#7a2ee0', '#c07bff', '#f0d8ff'], ['#1c8fb8', '#6fe9ff', '#ffffff']];
  const stone = (y, list) => melt(y, (r, look) => rock(r, look, list));
  function rock(y, deep, list) { // blend across each zone border
    if (deep) return list === CAP ? deep.cap : deep.stone;
    const z = S.zoneAt(y), b = S.ZONES[z].bottom - y;
    return b < 6 && z < 4 ? mix(list[z], list[z + 1], (6 - b) / 7) : list[z];
  }

  // Shared corners are nudged by the same amount, so tiles meet with no gaps.
  const jx = (x, y) => x * T + (hash(x, y + below, 1) - 0.5) * 15, jy = (x, y) => y * T + (hash(x, y + below, 2) - 0.5) * 15;
  function tile(ctx, g, x, y) {
    c = ctx;
    const v = g[S.idx(x, y)];
    if (!v) return;
    if (v === S.GATE) { // bars you can see through
      const X = x * T, Y = y * T;
      poly('#141c26', X, Y + 11, X + T, Y + 11, X + T, Y + 21, X, Y + 21); poly('#7d8ea3', X, Y + 11, X + T, Y + 11, X + T, Y + 15, X, Y + 15);
      for (const k of [6, 22]) { poly('#4c5b70', X + k - 4, Y - 6, X + k + 4, Y - 6, X + k + 4, Y + 34, X + k, Y + 42, X + k - 4, Y + 34); poly('#a9b9cc', X + k - 4, Y - 6, X + k - 1, Y - 6, X + k - 1, Y + 38, X + k - 4, Y + 34); dot('#ffd65c', X + k, Y + 16, 2.4); }
      return;
    }
    const base = stone(y, STONE), k = v === S.BEDROCK ? -0.3 : 0;
    const a = [jx(x, y), jy(x, y)], b = [jx(x + 1, y), jy(x + 1, y)], d = [jx(x + 1, y + 1), jy(x + 1, y + 1)], e = [jx(x, y + 1), jy(x, y + 1)];
    const s1 = shade(base, k + (hash(x, y + below, 3) - 0.45) * 0.22), s2 = shade(base, k - 0.1 + (hash(x, y + below, 4) - 0.6) * 0.22);
    c.lineWidth = 1; c.lineJoin = 'round';
    const tri = (col, p, q, r) => { poly(col, ...p, ...q, ...r); c.strokeStyle = col; c.stroke(); };
    if (hash(x, y + below, 5) > 0.5) { tri(s1, a, b, e); tri(s2, b, d, e); } else { tri(s1, a, b, d); tri(s2, a, d, e); }
    const open = (i, j) => y + j >= 0 && y + j < H && x + i >= 0 && x + i < W && !g[S.idx(x + i, y + j)];
    if (open(0, -1)) poly(shade(stone(y, CAP), k), ...a, ...b, b[0] - 3, b[1] + 7, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 11, a[0] + 3, a[1] + 6);
    if (open(0, 1)) poly(shade(base, -0.42), ...e, ...d, d[0] - 4, d[1] - 6, e[0] + 5, e[1] - 7);
    if (v > 1 && v < 7) {
      const [lo, mid, hi] = ORE[v - 2], mx = (x + 0.5) * T, my = (y + 0.5) * T;
      [[-5, 3, 9], [7, -5, 7], [6, 8, 5]].forEach(([ox, oy, r]) => {
        const X = mx + ox, Y = my + oy;
        poly(lo, X - r, Y, X, Y - r * 1.2, X + r, Y, X, Y + r);
        poly(mid, X - r, Y, X, Y - r * 1.2, X, Y + r);
        poly(hi, X - r, Y, X, Y - r * 1.2, X - r * 0.15, Y - r * 0.1);
      });
    }
  }

  function plant(ctx, x, y, t) { // decoration on a floor tile, chosen by position
    c = ctx;
    const at = layers(y), deep = at.next && at.t > hash(x, y + below, 7) ? at.next : at.look, h = hash(x, y + below, 9), z = S.zoneAt(deep === at.look ? at.r : at.r - 110), X = (x + 0.3 + hash(x, y + below, 8) * 0.4) * T, Y = y * T + 5;
    if (h > [0.42, 0.62, 0.3, 0.2, 0][z]) return;
    const sway = n => Math.sin(t * 1.1 + x + n * 0.6) * n * 1.8;
    if (z < 2 && h < (z ? 0.5 : 0.14)) { // kelp
      const n = 3 + Math.floor(h * 97 % (z ? 7 : 4)), col = z ? '#3f7d3f' : '#4fa65c';
      for (let i = 0; i < n; i++) {
        const a = X + sway(i), b = X + sway(i + 1), y0 = Y - i * 15, y1 = Y - (i + 1) * 15;
        poly(i % 2 ? col : shade(col, 0.12), a - 3, y0, a + 3, y0, b + 2.5, y1, b - 2.5, y1);
        poly(shade(col, 0.2), a, y0 - 4, a + (i % 2 ? 13 : -13), y0 - 12, a + (i % 2 ? 4 : -4), y0 - 15);
      }
    } else if (z < 2) { // coral
      const col = ['#ff7f8e', '#ffb14e', '#c77be0'][Math.floor(h * 131) % 3];
      for (const [dx, dy, w] of [[-9, -14, 4], [0, -21, 5], [9, -13, 4]]) {
        poly(shade(col, -0.15), X - 3, Y, X + 3, Y, X + dx + w, Y + dy, X + dx, Y + dy - 4);
        poly(col, X - 3, Y, X, Y, X + dx, Y + dy - 4, X + dx - w, Y + dy);
      }
    } else { // crystals, then spines
      const col = deep ? deep.plant : z === 2 ? '#6f8bdc' : '#8a3a60';
      for (const [dx, r] of [[-6, 11], [2, 19], [9, 9]]) {
        poly(shade(col, -0.25), X + dx, Y - r, X + dx + 4, Y, X + dx, Y);
        poly(col, X + dx, Y - r, X + dx, Y, X + dx - 4, Y);
      }
    }
  }

  // Fish are drawn facing right around (0,0).
  const DRAW = {
    sardine(f, w, m, t) {
      const g = Math.sin(t * 4 + f.seed * 25) > 0.7; poly('#4d7fa8', -9, 0, -16, -5 + w, -13, 0, -16, 5 + w); poly('#3f74a3', 13, -1, 4, -6, -6, -4, -10, 0); poly(g ? '#ffffff' : '#d5e6f0', 13, -1, -10, 0, -5, 4, 5, 5); for (const x of [-4, 0, 4]) dot('#2c5578', x, 0.6, 1); eye(8, -1.5, 1.9);
    },
    pennant(f, w, m, t) {
      const k = Math.sin(t * 3 + f.seed * 9) * 4; poly('#ffffff', -2, -10, 3, -11, -8, -20 + k * 0.4, -24, -25 + k); // a long white streamer
      poly('#ffd23f', -10, 0, -18, -6 + w, -18, 6 + w); poly('#fff7df', 14, 1, 3, -12, -8, -9, -11, 0, -8, 9, 3, 11); poly('#2b2b3a', 6, -9, 3, -12, -1, -11, 2, 0, -1, 10.5, 3, 11, 6, 8, 8, 0); poly('#2b2b3a', -5, -10, -8, -9, -11, 0, -8, 9, -5, 9.5, -6, 0); poly('#ffb52e', 14, 1, 9, -3, 9, 4); eye(8, -2, 2.1);
    },
    blink(f, w, m, t) {
      const on = Math.sin(t * 2.2) > -0.2; poly('#26315a', -8, 0, -17, -7 + w, -14, 0, -17, 7 + w); poly('#3b4a80', 13, 0, 4, -10, -7, -7, -10, 0); poly('#222c52', 13, 0, -10, 0, -6, 7, 4, 9); poly('#56669f', 4, -10, -5, -15, -7, -7); // the whole school winks together
      dot(on ? '#eaffc2' : '#1a2140', 7, 3.6, on ? 4 : 2.4); if (on) { c.globalAlpha *= 0.3; dot('#c8ff7a', 7, 3.6, 8); c.globalAlpha /= 0.3; } eye(7, -3, 2.8);
    },
    needle(f, w, m, t) {
      poly('#3a5b66', -19, 0, -29, -8 + w, -25, 0, -29, 8 + w); poly('#6f97a3', 34, -1, 15, -3, 8, -6, -12, -4, -21, 0); poly('#d9e7ea', 34, 1, 15, 3, 6, 6, -12, 4, -21, 0, 14, -1); poly('#3a5b66', -4, -5, -13, -12, -14, -4); poly('#3a5b66', -4, 5, -12, 11, -13, 4); for (let i = 0; i < 5; i++) poly('#3a5b66', -13 + i * 5, -4, -11 + i * 5, -4.6, -12 + i * 5, 1); eye(12, -1.6, 2.3, '#ffe45c');
    },
    tetra(f, w, m, t) { // no eyes at all
      const g = 0.5 + 0.5 * Math.sin(t * 3 + f.seed * 12); poly('#e58fa4', -8, 0, -16, -7 + w, -13, 0, -16, 7 + w); poly('#ffd3d6', 12, 0, 4, -8, -6, -6, -10, 0); poly('#f0a3b0', 12, 0, -10, 0, -6, 6, 4, 7); poly(mix('#ff6f8f', '#fff0f2', g), 8, -1, -9, -1.6, -9, 1, 8, 1.2); poly('#e58fa4', 0, -8, -7, -12, -6, -6);
    },
    sprat(f, w, m, t) {
      const h = 0.5 + 0.5 * Math.sin(t * 6 + f.seed * 20); poly(mix('#ff5a1f', '#ffd65c', h), -9, 0, -19, -6 + w, -14, 0, -19, 6 + w); poly('#43302f', 13, 0, 4, -7, -7, -5, -11, 0); poly('#2b1f22', 13, 0, -11, 0, -6, 5, 4, 7); poly(mix('#ff7a1f', '#ffe08a', h), 9, 0.5, 1, -2, -9, 0, 1, 2.6); eye(8, -2.6, 1.9, '#ffe45c');
    },
    herring(f, w, m, t) {
      c.globalAlpha *= 0.62 + 0.3 * Math.sin(t * 1.7 + (f.slot || 0) * 0.6); // a slow shimmer runs down the line
      poly('#9cc6d6', -14, 0, -25, -8 + w, -20, 0, -25, 8 + w); poly('#eefcff', 17, 0, 6, -8, -9, -6, -16, 0); poly('#b7dbe6', 17, 0, -16, 0, -9, 6, 6, 8); poly('#9cc6d6', 0, -7.5, -8, -13, -8, -6); for (let i = 0; i < 4; i++) poly('#8fb9c9', -9 + i * 5, -3, -7 + i * 5, -3, -8 + i * 5, 4); dot('#1f3a46', 11, -2, 2.8); dot('#7ff0ff', 11, -2, 1.3);
    },
    glimmer(f, w, m, t) {
      const h = Math.sin(t * 5 + f.seed * 30), hi = mix('#8fd8ff', '#ffffff', Math.max(0, h)); poly('#7f8fff', -8, 0, -18, -9 + w, -12, 0, -18, 9 + w); poly(hi, 13, 0, 3, -10, -2, 0); poly('#a9b8ff', 3, -10, -10, 0, -2, 0); poly('#6fc3f0', 13, 0, 3, 9, -2, 0); poly('#7f8fff', 3, 9, -10, 0, -2, 0);
      if (h > 0.8) poly('#ffffff', -1, -4, 1, -5, 2, -11, 3, -5, 9, -4, 3, -3, 2, 3, 1, -3); eye(7, -1.5, 2.2);
    },
    petal(f, w, m, t) {
      const k = Math.sin(t * 5 + f.seed * 9) * 3; poly('#ff8fc0', -7, 0, -19, -10 + w, -15, 0, -19, 10 + w); poly('#ffc4de', 2, -5, -3, -15 - k, -10, -11 - k, -7, -2); poly('#ffa6cd', 2, 5, -3, 15 + k, -10, 11 + k, -7, 2); poly('#fff1f7', 12, 0, 3, -7, -7, -4, -9, 0); poly('#ffb7d6', 12, 0, -9, 0, -7, 4, 3, 7); dot('#ffd65c', -1, 0, 2.6); eye(7, -1.5, 2);
    },
    flounder(f, w) {
      const flat = f.st === 'hide', k = flat ? 0.45 : 1, y = flat ? 9 : 0; // the colour of the sand it lies on
      poly('#b98f55', -13, y, -23, y - 6 * k + w * 0.4, -23, y + 6 * k + w * 0.4); poly('#e8c27e', 17, y, 4, y - 11 * k, -9, y - 9 * k, -15, y); poly('#c99e60', 17, y, -15, y, -9, y + 9 * k, 4, y + 10 * k);
      for (const [x, v] of [[-6, -4], [1, -6], [-2, 3], [6, 3]]) dot('#a87c44', x, y + v * k, 2); eye(9, y - 4 * k, 2.3); eye(13, y - 2 * k - 1, 2);
    },
    seahorse(f, w, m, t) {
      const s = Math.sin(t * 2 + f.seed * 9) * 2; c.strokeStyle = '#e08a2e'; c.lineWidth = 4; c.beginPath(); c.moveTo(-1, 6); c.quadraticCurveTo(-7, 14, -1 + s, 18); c.quadraticCurveTo(5 + s, 20, 4 + s, 14); c.stroke();
      poly('#ffd06a', 1, -12, 6, -3, 3, 8, -3, 9, -7, 0, -5, -9); poly('#f0a63c', 1, -12, 6, -3, 3, 8, 0, 0); poly('#ffe6a6', -7, -2, -13, -5 + w * 0.6, -12, 4 + w * 0.6, -5, 4);
      poly('#ffd06a', -6, -12, 0, -19, 7, -16, 7, -11, 0, -9); poly('#f0a63c', 6, -15, 15, -12, 15, -9.5, 6, -11); poly('#ff9a5c', -4, -16, -5, -22, 0, -18, 3, -22, 4, -16); eye(3, -14, 2);
    },
    cuttle(f, w, m, t) {
      const h = Math.sin(t * 1.6 + f.seed * 9) * 0.5 + 0.5, A1 = mix('#e08fb0', '#8fb0e0', h), B1 = mix('#b0607f', '#5f7fb0', h); // its skin ripples from one colour to another
      for (let i = -2; i < 3; i++) poly(B1, 9, i * 2.4 - 1.5, 9, i * 2.4 + 1.5, 23, i * 3.4 + Math.sin(t * 6 + i) * 2);
      poly(mix(A1, '#ffffff', 0.45), -20, 0, -10, -13 + w * 0.5, 7, -10 - w * 0.4, 7, 10 + w * 0.4, -10, 13 - w * 0.5); poly(A1, -19, 0, -8, -9, 11, -7, 13, 0); poly(B1, -19, 0, 13, 0, 11, 7, -8, 9);
      for (let i = 0; i < 4; i++) poly('#fff0f6', -12 + i * 5, -7, -10 + i * 5, -7, -8 + i * 5, 6, -10 + i * 5, 6); eye(8, -2, 2.8);
    },
    hatchet(f, w, m, t) {
      const flash = Math.sin(t * 3 + f.seed * 20) > 0.75; poly('#7a94a6', -7, -2, -16, -7 + w, -14, 0, -16, 5 + w); poly(flash ? '#ffffff' : '#dcebf2', 11, -3, 1, -11, -8, -3, -4, 5, 4, 11); poly('#9fb8c6', 11, -3, -8, -3, -4, 5, 4, 11); poly('#5d7a8f', 1, -11, -8, -3, 2, -5);
      for (const x of [-3, 0, 3]) dot('#7ff0ff', x, 5 + x * 0.4, 1.4); eye(6, -4, 3.2);
    },
    pill(f, w, m, t) {
      if (f.st === 'curl') { dot('#5f6f8f', 0, 0, 13); for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + 0.2; poly(i % 2 ? '#8fa2c4' : '#a9bad6', 0, 0, Math.cos(a) * 13, Math.sin(a) * 13, Math.cos(a + 0.8) * 13, Math.sin(a + 0.8) * 13); } dot('#5f6f8f', 0, 0, 3.4); return; }
      const k = Math.sin(t * 13 + f.seed * 9) * 2; for (let i = 0; i < 5; i++) poly('#46536e', -10 + i * 5, 5, -7 + i * 5, 5, -10 + i * 5 + (i % 2 ? k : -k), 12);
      for (let i = 0; i < 5; i++) { const x = -14 + i * 5.6; poly(i % 2 ? '#8fa2c4' : '#a9bad6', x, 6, x + 1, -6 - Math.sin((i + 0.6) / 5 * 3.14) * 5, x + 6.5, -6 - Math.sin((i + 1.4) / 5 * 3.14) * 4, x + 7, 6); }
      c.strokeStyle = '#46536e'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(14, -3); c.lineTo(23, -10 + k); c.moveTo(14, -1); c.lineTo(24, -3 + k); c.stroke(); eye(11, -2, 2.4, '#ffe45c');
    },
    sandeel(f, w, m, t) {
      const o = f.out ?? 1; if (o < 0.12) { dot('#2a1a20', 0, 14, 5); return; }
      poly('#2a1a20', -8, 23, 8, 23, 5, 18, -5, 18); let x = 0, y = 22;
      for (let i = 0; i < 7; i++) { const X = Math.sin(t * 2.1 + i * 0.6 + f.seed * 9) * i * 1.2, Y = 22 - (i + 1) * 6 * o, W1 = 4.6 - i * 0.2; poly(i % 2 ? '#fff2dc' : '#f08a4a', x - W1, y, x + W1, y, X + W1, Y, X - W1, Y); x = X; y = Y; }
      poly('#fff2dc', x - 5, y + 1, x + 1, y - 7, x + 10, y - 2, x + 4, y + 3); eye(x + 3, y - 2.5, 2.2);
    },
    snapjaw(f, w, m, t) {
      if (f.st === 'idle') { for (const v of [-1, 0, 1]) { c.strokeStyle = ['#ff6fae', '#8fe3ff', '#ffd65c'][v + 1]; c.lineWidth = 2.4; c.beginPath(); c.moveTo(v * 4, 2); c.quadraticCurveTo(v * 9, -8, v * 13 + Math.sin(t * 2 + v) * 4, -14); c.stroke(); } poly('#7a4a5c', -13, 6, -8, -2, 8, -2, 13, 6); return; }
      const o = f.st === 'rest' ? 3 : 8 + m * 9;
      poly('#c94f8a', -14, -8, 2, -13, 6, -o * 0.4, -6, 0); poly('#8f2f66', -14, 8, 2, 13, 6, o * 0.4, -6, 0);
      for (const v of [-1, 1]) { poly('#ffe9c4', 0, 10 * v, 14, (o + 7) * v, 26, (o - 2) * v, 13, (o - 1) * v); poly('#d9b88a', 14, (o + 7) * v, 26, (o - 2) * v, 18, (o + 1) * v); }
      for (const v of [-1, 1]) { c.strokeStyle = '#8fe3ff'; c.lineWidth = 2; c.beginPath(); c.moveTo(-4, 11 * v); c.lineTo(-13, (22 + w) * v); c.stroke(); } dot('#ffe45c', -4, -5, 2.6); dot('#ffe45c', -4, 5, 2.6);
    },
    kiln(f, w, m, t) {
      const k = Math.sin(t * 14 + f.seed * 9) * 2, hot = f.lit ? 1 : 0.5 + 0.2 * Math.sin(t * 3 + f.seed * 9);
      for (const q of [-1, 1]) { for (const i of [0, 1, 2]) poly('#3a2226', q * (6 + i * 3), 4, q * (9 + i * 3), 4, q * (14 + i * 4), 13 + (i % 2 ? k : -k)); poly('#7a3a30', q * 11, 0, q * 23, -7 + k * 0.5, q * 25, 1, q * 14, 4); poly('#3a2226', q * 23, -7 + k * 0.5, q * 18, -12, q * 15, -5); }
      poly('#4a2a2c', -16, 4, -9, -14, -5, -17, 5, -17, 9, -14, 16, 4, 10, 9, -10, 9); poly('#6e4040', -16, 4, -9, -14, -5, -17, -1, -17, -3, 4); // a chimney of a shell
      dot(mix('#a83412', '#ffd65c', hot), 0, -16, 5); poly(mix('#e0481f', '#ffe08a', hot), -9, -5, -5, -9, -6, -1, -9, 3); poly(mix('#e0481f', '#ffe08a', hot), 5, -10, 8, -4, 5, 0, 7, 4, 3, -2); eye(-4, 5, 2.2, '#ffe45c'); eye(5, 5, 2.2, '#ffe45c');
    },
    boom(f, w, m, t) {
      const fuse = f.st === 'wind', k = fuse ? 1.1 + (0.85 - Math.max(0, f.t)) * 0.5 : 1 + 0.04 * Math.sin(t * 4), hot = fuse ? (Math.sin(t * 34) > 0 ? 1 : 0.35) : 0.25, r = 14 * k;
      poly('#5a2018', -r * 0.8, 0, -r - 10, -8 + w, -r - 7, 0, -r - 10, 8 + w); const A1 = mix('#c23b1e', '#fff0a0', hot), B1 = mix('#7d1f14', '#ff9a2e', hot);
      poly(A1, r, 0, r * 0.7, -r * 0.7, 0, -r, -r * 0.7, -r * 0.7, -r, 0); poly(B1, r, 0, -r, 0, -r * 0.7, r * 0.7, 0, r, r * 0.7, r * 0.7);
      for (const [x, y] of [[-6, -6], [2, -8], [-3, 5], [5, 5], [-9, 1]]) dot(mix('#ff7a1f', '#ffffff', hot), x * k, y * k, 2.4 * k); // embers under its skin
      c.strokeStyle = '#3a2226'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(-1, -r); c.quadraticCurveTo(2, -r - 9, 9, -r - 10); c.stroke(); dot(fuse ? '#ffffff' : '#ffd65c', 9, -r - 10, fuse ? 4.5 : 2.6); eye(r * 0.5, -r * 0.25, 3.4, '#ffe45c'); poly('#3a0f0a', r * 0.95, 3, r * 0.4, 3, r * 0.6, 7);
    },
    wraith(f, w, m, t) {
      const q = Math.sin(t * 3 + f.seed * 9) * 9; c.globalAlpha *= f.show ?? 1; c.strokeStyle = '#bfe8ee'; c.lineWidth = 2; for (const v of [-4, 0, 4]) { c.beginPath(); c.moveTo(-12, v * 0.5); c.quadraticCurveTo(-32, v + w, -56, v * 2 - w * 1.6); c.stroke(); }
      poly('#8fb8c8', 20, 0, -2, 6, -18, 1, -9, 20 - q); poly('#e9fbff', 22, 0, 2, -7, -9, -25 + q, -18, 0); poly('#c3e6ee', 22, 0, -18, 0, -2, 7); poly('#ffffff', 20, 0, 3, -6, -3, -13 + q * 0.5, -2, -1); dot('#22424e', 10, -3, 3.4); dot('#7ff0ff', 10, -3, 1.6);
    },
    bone(f, w, m, t) {
      const B1 = '#f1ead4', D1 = '#c9bd9c'; if (f.st === 'bones') { // in pieces, twitching when it is about to get up
        const j = f.t < 0.9 ? Math.sin(t * 50) * 1.6 : 0; for (const [x, y, a] of [[-16, 6, 0.5], [-6, 10, -0.3], [4, 7, 0.9], [-10, 0, 1.4]]) { c.save(); c.translate(x + j, y); c.rotate(a); poly(B1, -7, -1.5, 7, -1.5, 7, 1.5, -7, 1.5); c.restore(); } poly(B1, 8 + j, 0, 20 + j, 4, 18 + j, 12, 7 + j, 11); dot('#1a2a30', 13 + j, 6, 2.6); return; }
      poly(D1, -20, 0, -32, -11 + w, -27, 0, -32, 11 + w); poly(B1, -22, -1.6, 6, -1.6, 6, 1.6, -22, 1.6); for (let i = 0; i < 5; i++) { const h = 11 - Math.abs(i - 3) * 2; poly(i % 2 ? B1 : D1, -17 + i * 5, 0, -15 + i * 5, 0, -18 + i * 5, -h + w * 0.2); poly(i % 2 ? B1 : D1, -17 + i * 5, 0, -15 + i * 5, 0, -18 + i * 5, h + w * 0.2); }
      poly(B1, 4, -9, 14, -9, 25, -2 - m * 6, 12, 1, 4, 3); poly(D1, 4, 5, 12, 3, 23, 5 + m * 6, 11, 10); for (let i = 0; i < 3; i++) poly('#ffffff', 23 - i * 4, -2 - m * 5 + i * 0.6, 20 - i * 4, -1 - m * 4, 21 - i * 4, 4 - m * 5); dot('#12202c', 12, -4, 3.6); dot('#7ff0ff', 12.5, -4, 1.8);
    },
    veil(f, w, m, t) {
      const p = Math.sin(t * 1.6 + f.seed * 9) * 3; c.globalAlpha *= 0.82;
      for (let i = -3; i <= 3; i++) { c.strokeStyle = i % 2 ? '#a9dfe8' : '#e6fbff'; c.lineWidth = i % 2 ? 2 : 3; c.beginPath(); c.moveTo(i * 5.5, 0); c.bezierCurveTo(i * 6 + Math.sin(t * 1.5 + i) * 9, 18, i * 5 + Math.sin(t * 1.5 + i + 1.5) * 11, 34, i * 6 + Math.sin(t * 1.5 + i + 3) * 9, 54); c.stroke(); }
      poly('#dff7fb', -24 - p, 4, -21, -10, -9, -20 + p, 2, -22 + p, 0, 6); poly('#a5ced8', 24 + p, 4, 21, -10, 9, -20 + p, 2, -22 + p, 0, 6); poly('#ffffff', -17, -8, -9, -16, -2, -17, -6, -7); for (let i = -2; i <= 2; i++) poly('#8fc4d0', i * 9 - 5, 4, i * 9 + 5, 4, i * 9, 11 + p); dot('#7ff0ff', 0, -7, 5 + p * 0.4); dot('#ffffff', 0, -7, 2.4);
    },
    prism(f, w, m, t) {
      const h = (t * 0.12 + f.seed) % 1, col = k => `hsl(${(h * 360 + k) % 360} 85% 72%)`; poly(col(200), -13, 0, -25, -10 + w, -20, 0, -25, 10 + w); poly(col(0), 17, 0, 2, -16, -3, 0); poly(col(60), 2, -16, -14, 0, -3, 0); poly(col(130), 17, 0, 2, 15, -3, 0); poly(col(260), 2, 15, -14, 0, -3, 0); poly('#ffffff', 2, -16, 7, -8, 0, -4); eye(9, -2, 2.6);
    },
    shard(f, w, m, t) { const h = (t * 0.2 + f.seed) * 360, k = x => `hsl(${(h + x) % 360} 85% 75%)`; poly(k(180), -7, 0, -14, -6 + w, -14, 6 + w); poly(k(0), 11, 0, 0, -8, -8, 0); poly(k(80), 11, 0, -8, 0, 0, 7); eye(5, -1, 1.8); },
    gem(f, w, m, t) {
      const [lo, mid, hi] = ORE[4]; if (f.st === 'hide') { for (const [x, y, r] of [[-8, 5, 12], [6, 1, 14], [15, 9, 7]]) { poly(lo, x - r, y, x, y - r * 1.25, x + r, y, x, y + r); poly(mid, x - r, y, x, y - r * 1.25, x, y + r); poly(hi, x - r, y, x, y - r * 1.25, x - r * 0.15, y - r * 0.1); } if (Math.sin(t * 0.8 + f.seed * 6) > 0.94) dot('#ff3b3b', 6, 1, 2.2); return; }
      for (const x of [-12, -2, 8]) poly('#274a66', x, 10, x + 7, 10, x + 2, 20 + w * 0.6); poly('#4f7f9c', 22, -3 - m * 7, 6, -11, -16, -8, -20, 4, 4, 2); poly('#274a66', 21, 6 + m * 7, 4, 2, -20, 4, -10, 14, 8, 14);
      for (const [x, h, k] of [[-14, 19, 6], [-4, 28, 8], [7, 20, 6]]) { poly(lo, x - k, -7, x, -h, x + k, -8); poly(mid, x - k, -7, x, -h, x, -7); poly(hi, x - k * 0.4, -h * 0.6, x, -h, x, -h * 0.55); } for (let i = 0; i < 3; i++) poly('#e9fbff', 21 - i * 5, -2 - m * 6, 17 - i * 5, -1 - m * 5, 18 - i * 5, 5 - m * 5); eye(9, -4, 3, '#ff5a5a');
    },
    moth(f, w, m, t) {
      const k = Math.abs(Math.sin(t * 9 + f.seed * 9)); poly('#5a4a7a', 9, 0, -3, -3, -10, 0, -3, 3); for (const v of [-1, 1]) { const C1 = v < 0 ? ['#f2d6ff', '#c79af0'] : ['#c79af0', '#9a6fd0']; poly(C1[0], 4, 0, 1, (6 + 11 * k) * v, -9, (5 + 9 * k) * v, -4, 0); poly(C1[1], -2, 0, -9, (4 + 7 * k) * v, -15, (2 + 5 * k) * v); dot('#ffe45c', -3, (3 + 6 * k) * v, 2); }
      c.strokeStyle = '#f2d6ff'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(8, -1); c.lineTo(15, -6); c.moveTo(8, 1); c.lineTo(15, 5); c.stroke(); eye(6, -0.5, 1.8);
    },
    vine(f, w, m, t) {
      const o = f.st === 'rest' ? 2 : f.st === 'idle' ? 5 + Math.sin(t * 2 + f.seed * 9) * 2 : 8 + m * 10; for (let i = -1; i < 2; i += 2) poly('#3f7a35', -10, 0, -22, (12 + w) * i, -4, 8 * i);
      for (const v of [-1, 1]) { poly(v < 0 ? '#8fd14a' : '#5a9a34', -13, 0, -6, 15 * v, 10, (o + 9) * v, 24, o * v, 6, 2 * v); poly('#e0457a', -5, 1 * v, 8, (o + 3) * v, 21, o * v, 5, 1 * v); for (let i = 0; i < 4; i++) { const x = 22 - i * 5, y = o + i * 1.2; poly('#fdf6da', x, y * v, x - 4, (y + 1) * v, x - 1, (y - 8) * v); } }
      dot('#ffe45c', 2, 0, 3 + m * 2); // the bait
    },
    dragon(f, w, m, t) {
      const s = k => Math.sin(t * 1.5 + k) * 3; const leaf = (x, y, a, z) => { c.save(); c.translate(x, y); c.rotate(a + s(x) * 0.06); poly('#a8d44a', 0, 0, z * 0.5, -5, z, 0); poly('#6f9e2c', 0, 0, z, 0, z * 0.5, 5); c.restore(); };
      leaf(-18, 2, 2.7, 20); leaf(-12, -5, -2.2, 18); leaf(-3, -8, -1.7, 21); leaf(-14, 6, 2, 17); leaf(0, 8, 1.4, 20); leaf(9, -9, -1.1, 14);
      poly('#e6c64a', 14, -5, 2, -9, -16, -3, -27, 5 + s(1), -14, 4, 4, 7, 13, 1); poly('#b8942c', 13, 1, 4, 7, -14, 4, -27, 5 + s(1), -4, 1); poly('#e6c64a', 11, -6, 18, -8, 33, -3, 33, -1, 18, 0, 12, 0); for (const x of [-8, -2, 4]) dot('#7ff0ff', x, 0, 1.6); eye(17, -4.5, 2.4);
    },
    glutton(f, w, m, t) { const b = Math.sin(t * 13 + f.seed * 20) > 0 ? 3 : 0; poly('#2f8f6a', -8, 0, -17, -6 + w, -14, 0, -17, 6 + w); poly('#7fe0a8', 11, -1 - b, 3, -10, -7, -7, -10, 0); poly('#43b583', 11, 1 + b, -10, 0, -7, 8, 3, 9); poly('#1a3a30', 11, -1 - b, 4, 0, 11, 1 + b); poly('#ffffff', 10, -1 - b, 8, -0.6 - b * 0.7, 9, 1.4 - b); poly('#2f8f6a', -1, -9, -6, -14, -7, -7); eye(3, -4, 2.8); }, // a little round belly with a mouth on it
    ember(f, w) { body('#ffb03a', '#e0481f', 18, 10, w); poly('#fff0a0', -4, -9, 3, -17, 7, -7); poly('#ff7a2a', -12, -6, -8, -16, -2, -9); },
    dread(f, w, m) {
      poly('#2c1838', -30, 0, -52, -22 + w, -42, 0, -50, 18 + w); poly('#7a4aa8', 40, -4 - m * 10, 4, -23, -32, -2, 10, 3); poly('#4b2a70', 34, 11 + m * 11, 10, 3, -32, -2, -4, 22);
      for (const [x, h] of [[-16, 32], [-4, 40], [8, 33]]) poly('#b07ce0', x - 6, -16, x - 4, -h, x + 6, -18);
      for (let i = 0; i < 5; i++) poly('#fff', 36 - i * 6, -4 - m * 9 + i, 31 - i * 6, -3 - m * 8 + i, 33 - i * 6, 8 - m * 8); eye(16, -9, 4, '#7ff0ff');
    },
    spitter(f, w, m) {
      poly('#2f7a3a', -14, 0, -27, -10 + w, -22, 0, -27, 10 + w); poly('#a6e04a', 13, -5 - m * 3, 0, -16, -16, 0, 4, 1); poly('#5fa83a', 13, 6 + m * 3, 4, 1, -16, 0, -2, 14);
      poly('#e4ff9a', 12, -5 - m * 3, 23, -5 - m * 3, 23, 6 + m * 3, 12, 6 + m * 3); dot('#1c3a10', 23, 0.5, 4 + m * 3); eye(2, -6, 3);
    },
    minnow(f, w) { body('#ffe27a', '#f0b429', 11, 6, w); },
    sunny(f, w) {
      poly('#ff7b54', -14, 0, -22, -9 + w, -20, 9 + w); poly('#ffc93c', 15, 0, 0, -14, -14, 0); poly('#f79a2e', 15, 0, -14, 0, 0, 14);
      poly('#fff3c4', 3, -11, 7, -7, 5, 9, 1, 12); eye(9, -2, 2.4);
    },
    bass(f, w) { body('#7fc06a', '#4a8f58', 18, 9, w); poly('#b6e08c', -8, -8, 0, -15, 6, -7); },
    lantern(f, w) { body('#5f8fd0', '#3a5fa6', 14, 8, w); for (const x of [-7, 0, 7]) dot('#9ff7ff', x, 4, 2); },
    snapper(f, w, m) {
      poly('#a8322a', -14, 0, -25, -10 + w, -20, 0, -25, 9 + w); poly('#e8543f', 16, -3 - m * 5, -2, -13, -15, 0, 6, 1); poly('#b93a2f', 16, 4 + m * 5, 6, 1, -15, 0, -2, 11);
      poly('#fff', 14, -2 - m * 4, 11, 3 - m * 3, 9, -1 - m * 2); poly('#fff', 14, 4 + m * 4, 11, -1 + m * 3, 9, 3 + m * 2); eye(4, -5, 2.6, '#ffe45c');
    },
    angler(f, w, m) {
      poly('#3a2a4e', -18, 0, -31, -12 + w, -26, 0, -31, 12 + w); poly('#6a4b86', 20, -6 - m * 7, 2, -21, -20, -3, 4, 0); poly('#4a345f', 18, 9 + m * 7, 4, 0, -20, -3, -6, 19);
      for (let i = 0; i < 3; i++) { poly('#f6f0da', 18 - i * 6, -5 - m * 6 + i, 14 - i * 6, -4 - m * 5 + i, 15 - i * 6, 4 - m * 5); poly('#f6f0da', 17 - i * 6, 8 + m * 6 - i, 13 - i * 6, 8 + m * 5 - i, 14 - i * 6, -1 + m * 6); }
      c.strokeStyle = '#6a4b86'; c.lineWidth = 2; c.beginPath(); c.moveTo(4, -19); c.quadraticCurveTo(16, -36, 27, -22); c.stroke(); dot('#d4ff7a', 27, -21, 4.5); eye(6, -9, 3, '#ff5a5a');
    },
    eel(f, w, m, t) {
      for (let i = 6; i >= 0; i--) { const x = 14 - i * 8, y = Math.sin(t * 9 - i * 0.8) * (i * 0.9), r = 8 - i * 0.8; poly(i % 2 ? '#3aa38a' : '#2b8573', x + 6, y - r, x + 6, y + r, x - 6, y + r * 0.8, x - 6, y - r * 0.8); }
      poly('#55c9a8', 26, -2 - m * 5, 14, -9, 8, 0); poly('#2b8573', 26, 3 + m * 5, 8, 0, 14, 8); eye(15, -3, 2.2, '#ffe45c');
    },
    jelly(f, w, m, t) {
      const p = Math.sin(t * 3 + f.seed * 9) * 2;
      c.globalAlpha *= 0.85;
      for (const x of [-8, -3, 3, 8]) { c.strokeStyle = '#ff9fd0'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, 2); c.quadraticCurveTo(x + Math.sin(t * 2 + x) * 7, 14, x + Math.sin(t * 2 + x + 1) * 5, 25); c.stroke(); }
      poly('#ff7fc0', -15 - p, 4, -9, -12, 0, -16 + p, 0, 4); poly('#e05aa8', 15 + p, 4, 9, -12, 0, -16 + p, 0, 4); poly('#ffc4e4', -9, -3, -5, -11, -1, -12, -3, -3);
    },
    squid(f, w, m, t) {
      for (let i = -2; i < 3; i++) poly('#cfd6f5', -6, i * 3 - 1.5, -6, i * 3 + 1.5, -27, i * 5 + Math.sin(t * 7 + i) * 4);
      poly('#f1f3ff', 27, 0, 4, -11, -9, -6, -9, 0); poly('#aeb8e8', 27, 0, -9, 0, -9, 6, 4, 11); poly('#cfd6f5', 22, -2, 14, -13, 10, -6); eye(-3, -2, 3, '#7af0ff');
    },
    crab(f, w, m, t) {
      const k = Math.sin(t * 14 + f.seed * 9) * 2;
      for (const q of [-1, 1]) { for (const i of [0, 1, 2]) poly('#b8402c', q * (6 + i * 3), 3, q * (9 + i * 3), 3, q * (12 + i * 4), 11 + (i % 2 ? k : -k)); poly('#ff8a66', q * 10, -2, q * 20, -10 + k * 0.5, q * 21, -3, q * 14, 1); poly('#d9543a', q * 20, -10 + k * 0.5, q * 16, -14, q * 14, -8); }
      poly('#ff7a55', -13, 2, -8, -8, 8, -8, 13, 2); poly('#d9543a', -13, 2, 13, 2, 7, 8, -7, 8); poly('#ffb092', -8, -8, 0, -8, -5, -1); eye(-4, -11, 2.6); eye(5, -11, 2.6);
    },
    goldie(f, w, m, t) { body('#fff2a8', '#ffc21f', 12, 6.5, w); if (Math.sin(t * 5 + f.seed * 9) > 0.4) poly('#ffffff', 2, -13, 4, -9, 8, -8, 4, -7, 2, -3, 0, -7, -4, -8, 0, -9); },
    puffer(f, w, m) {
      const big = f.st === 'puff', r = big ? 22 : 12;
      if (big) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; poly('#fff0c0', Math.cos(a - 0.12) * r, Math.sin(a - 0.12) * r, Math.cos(a) * (r + 9), Math.sin(a) * (r + 9), Math.cos(a + 0.12) * r, Math.sin(a + 0.12) * r); }
      poly('#c98a1e', -r * 0.8, 0, -r - 9, -6 + w, -r - 9, 6 + w);
      poly('#ffcf4a', r, 0, r * 0.7, -r * 0.7, 0, -r, -r * 0.7, -r * 0.7, -r, 0); poly('#fff0c0', r, 0, -r, 0, -r * 0.7, r * 0.7, 0, r, r * 0.7, r * 0.7); poly('#ffe28a', 0, -r, r * 0.7, -r * 0.7, 0, -r * 0.2);
      if (f.st === 'tired') { c.strokeStyle = '#12202c'; c.lineWidth = 2; c.beginPath(); c.moveTo(3, -4); c.lineTo(9, -4); c.stroke(); } else eye(r * 0.5, -r * 0.25, 3);
    },
    ray(f, w, m, t) {
      const q = Math.sin(t * 4 + f.seed * 9) * 8;
      c.strokeStyle = '#3f6f86'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(-14, 0); c.quadraticCurveTo(-30, w, -44, -w); c.stroke();
      poly('#3f6f86', 18, 0, -2, 5, -16, 0, -8, 16 - q); poly('#6fa8bd', 20, 0, 2, -6, -8, -20 + q, -16, 0); poly('#8cc4d6', 20, 0, 2, -6, -4, 0); poly('#5a8fa6', 20, 0, -16, 0, -2, 6);
      dot('#d5f0f7', -2, -7, 1.8); dot('#d5f0f7', -7, -10, 1.5); eye(12, -3, 2.2);
    },
    shrimp(f, w, m, t) {
      c.globalAlpha *= 0.9; c.strokeStyle = '#ffd9ec'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(8, -3); c.lineTo(20, -10 + w); c.moveTo(8, -2); c.lineTo(21, -3 + w); c.stroke();
      for (let i = 0; i < 4; i++) poly(i % 2 ? '#ffb3d6' : '#ffd9ec', 8 - i * 5, -5 + i, 3 - i * 5, -4 + i * 1.6, 3 - i * 5, 4 + i * 1.2, 8 - i * 5, 4 + i * 0.5);
      poly('#ff8fc2', -11, 2, -19, -1 + w * 0.5, -17, 8 + w * 0.5); eye(6, -2, 1.8);
    },
    mimic(f, w, m, t) {
      if (f.st === 'hide') { const [lo, mid, hi] = ORE[2]; for (const [x, y, r] of [[-7, 6, 10], [6, 3, 12], [13, 10, 6]]) { poly(lo, x - r, y, x, y - r * 1.2, x + r, y, x, y + r); poly(mid, x - r, y, x, y - r * 1.2, x, y + r); poly(hi, x - r, y, x, y - r * 1.2, x - r * 0.15, y - r * 0.1); } if (Math.sin(t * 0.9 + f.seed * 6) > 0.93) dot('#ff3b3b', 5, 2, 2); return; }
      for (const i of [-1, 0, 1]) poly('#7a4a12', -8, 4 + i * 4, -8, 8 + i * 4, -24, 6 + i * 9 + w);
      poly('#ffd042', 17, -4 - m * 7, 4, -17, -12, -10, -16, 1, 2, 0); poly('#d99512', 17, 5 + m * 7, 2, 0, -16, 1, -8, 15, 6, 15); poly('#fff2b0', 4, -17, -12, -10, -2, -6);
      for (let i = 0; i < 3; i++) { poly('#fff', 16 - i * 5, -3 - m * 6, 12 - i * 5, -2 - m * 5, 13 - i * 5, 4 - m * 5); poly('#fff', 15 - i * 5, 5 + m * 6, 11 - i * 5, 5 + m * 5, 12 - i * 5, -1 + m * 5); } eye(4, -8, 3, '#ff5a5a');
    },
    leech(f, w, m, t) {
      for (let i = 4; i >= 0; i--) { const x = 6 - i * 6, y = Math.sin(t * 12 - i + f.seed * 9) * (1 + i), r = 6 - i * 0.8; poly(i % 2 ? '#a3264e' : '#7c1a3c', x + 4, y - r, x + 4, y + r, x - 5, y + r * 0.8, x - 5, y - r * 0.8); }
      dot('#d14a72', 10, 0, 6 + m); dot('#1c0612', 12, 0, 3 + m * 1.5); poly('#fff', 13, -4 - m, 15, -1, 11, -2); poly('#fff', 13, 4 + m, 15, 1, 11, 2);
    },
    shellback(f, w, m) {
      poly('#4a3550', -26, 2, -40, -11 + w, -40, 13 + w); for (const x of [-12, 6]) poly('#4a3550', x, 14, x + 9, 14, x + 1, 25 + w * 0.5);
      poly('#c56a86', -8, 6, -26, 8, -30, -4, -18, -14); // the soft back
      poly('#8f9bb8', 26, -8, 12, -25, -10, -22, -18, -8, 4, -2); poly('#b9c4dc', 12, -25, -10, -22, 0, -10); poly('#6a7594', 28, 6, 26, -8, 4, -2, -18, -8, -14, 14, 10, 18);
      poly('#d9e2f2', 26, -8, 40, -14 - m * 4, 30, -1); poly('#d9e2f2', 28, 4, 41, 7 + m * 4, 27, 10); eye(16, -4, 3, f.st === 'rest' ? '#8a8f9c' : '#ffe45c');
    },
    shark(f, w, m) {
      poly('#5c2436', -28, 0, -47, -18 + w, -39, 0, -45, 13 + w); poly('#a04358', 36, -2 - m * 8, 6, -18, -30, -2, 10, 2); poly('#74293e', 30, 9 + m * 9, 10, 2, -30, -2, -4, 17);
      poly('#87364b', 4, -16, -7, -34, -13, -12); poly('#5c2436', 2, 11, -9, 26, -10, 12);
      for (let i = 0; i < 4; i++) poly('#fff', 32 - i * 6, -2 - m * 7 + i, 27 - i * 6, -1 - m * 6 + i, 29 - i * 6, 7 - m * 6); eye(16, -8, 3, '#ffe45c');
    },
  };
  function body(hi, lo, a, b, w) {
    poly(lo, -a * 0.7, 0, -a * 1.5, -b + w, -a * 1.5, b + w); poly(hi, a, 0, 0, -b, -a, 0); poly(lo, a, 0, -a, 0, 0, b); eye(a * 0.5, -b * 0.2, Math.max(1.8, b * 0.25));
  }
  function eye(x, y, r, col) { dot(col || '#fff', x, y, r); dot('#12202c', x + r * 0.3, y, r * 0.55); }

  const NOW = { t: 0 }; // the sim's own clock, so sparks are drawn exactly when they bite
  function fish(ctx, f, t, clock) {
    if (clock !== undefined) NOW.t = clock;
    c = ctx; c.save(); c.translate(f.x, f.y);
    const F = S.FISH[f.kind];
    if (effects && F.mini !== undefined && f.room && !f.under && f.kind !== 'widow') {
      if (f.st === 'lunge') wake(0, 0, Math.atan2(f.vy, f.vx), F.r, t);
      if (f.st === 'wind' || f.st === 'boil') ripple(0, 0, F.r * 1.4, Math.min(1, f.t), '#ffad94');
      if (f.flash > 0) ripple(0, 0, F.r * 1.5, 1 - Math.min(1, f.flash * 9));
    }
    if (F.deep) { c.restore(); warden(ctx, f, t); return; }
    const big = F.big || 1, warn = f.st === 'wind' || f.st === 'volley', gape = warn || f.st === 'lunge' ? 1 : 0;
    if (warn) c.translate(Math.sin(t * 70) * 1.6, 0);
    if (big > 1) c.scale(big, big); else if (f.z) c.scale(1 + f.z * 0.14, 1 + f.z * 0.14); // the far side of a school looks smaller
    if (F.tether && f.hx !== undefined && !(f.kind === 'snapjaw' && f.st === 'idle')) { // the neck, from the ground to the head
      const X = f.hx - f.x, Y = f.hy + 15 - f.y, v = f.kind === 'vine', n = 9, b1 = (v ? 1 : 0.6) * Math.max(10, 60 - Math.abs(X) * 0.3), P = i => { const k = i / n, q = 1 - k; return [X * q * q + X * 0.9 * 2 * q * k * (v ? 1 : 0.6), Y * q * q + (Y - b1) * 2 * q * k * 0.5 + Math.sin(t * 3 + i) * 1.5]; };
      for (let i = 0; i < n; i++) { const [x0, y0] = P(i), [x1, y1] = P(i + 1), l = Math.hypot(x1 - x0, y1 - y0) || 1, z = v ? 4.5 : 9 - i * 0.2, nx = -(y1 - y0) / l * z, ny = (x1 - x0) / l * z; poly(v ? (i % 2 ? '#4f8f3a' : '#3f7a35') : (i % 2 ? '#c94f8a' : '#a33a72'), x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny); if (v && i % 3 === 1) poly('#8fd14a', x0, y0, x0 + 13 * (i % 2 ? 1 : -1), y0 - 7, x0 + 3, y0 - 9); }
    }
    if (F.walk || F.level || f.kind === 'pincher') c.scale(f.dir, 1);
    else if (!F.up && f.kind !== 'zap') { c.scale(f.dir, 1); c.rotate(Math.max(-0.7, Math.min(0.7, f.vy / (Math.abs(f.vx) + 60)))); }
    if (f.flash > 0) c.globalAlpha = 0.45;
    gild = !!F.gold; try { DRAW[F.look || f.kind](f, Math.sin(t * 11 + f.seed * 9) * 4, gape, t); } finally { gild = false; }
    if (effects && clock !== undefined && !F.gold && f.st !== 'hide') {
      const pulse = 0.5 + 0.5 * Math.sin(t * 3 + f.seed * 9);
      if (f.kind === 'angler') dot('#fcffd2', 27, -21, 1.6 + pulse * 2);
      if (f.kind === 'lantern' || f.kind === 'squid' || f.kind === 'jelly') {
        const jelly = f.kind === 'jelly', squid = f.kind === 'squid';
        for (let i = -1; i <= 1; i++) dot(jelly ? '#ffdfed' : '#daffff', squid ? 9 + i * 5 : i * 7, jelly ? -4 + i * i : 4, 0.85 + pulse);
      }
    }
    if (f.camp) { poly('#d8243c', 3, -F.r * 0.72, 8, -F.r * 0.66, 5, F.r * 0.66, 0, F.r * 0.72); poly('#ff6a5c', 3, -F.r * 0.72, 8, -F.r * 0.66, 7, -F.r * 0.2, 2, -F.r * 0.2); poly('#d8243c', 2, -F.r * 0.7, -9, -F.r * 0.95 + Math.sin(t * 9) * 2, -7, -F.r * 0.66); } // gang colours
    c.restore();
    if (F.gold && f.st !== 'hide') for (let i = 0; i < 3; i++) { const u = (t * 0.7 + i / 3) % 1, a = i * 2.1 + Math.floor(t * 0.7 + i / 3) * 1.7, X = f.x + Math.cos(a) * (F.r + 5), Y = f.y + Math.sin(a) * (F.r + 1), z = 7 * Math.sin(u * 3.14); poly('#fffbe0', X, Y - z, X + z * 0.22, Y - z * 0.22, X + z, Y, X + z * 0.22, Y + z * 0.22, X, Y + z, X - z * 0.22, Y + z * 0.22, X - z, Y, X - z * 0.22, Y - z * 0.22); }
    const up = f.y - (big > 1 ? F.r + 8 : 35);
    if (warn) { poly('#ffe45c', f.x - 3, up - 17, f.x + 3, up - 17, f.x + 2, up - 5, f.x - 2, up - 5); dot('#ffe45c', f.x, up, 2.6); }
    if (F.live && f.max && S.sparking(NOW, f)) { ctx.strokeStyle = Math.sin(t * 60) > 0 ? '#ffffff' : '#ffe45c'; ctx.lineWidth = 2; for (let i = 0; i < 4; i++) { let x = f.x + (i * 13 - 26) * f.dir, y = f.y; ctx.beginPath(); ctx.moveTo(x, y); for (let k = 1; k < 4; k++) { x += Math.sin(t * 47 + i * 5 + k * 3) * 9; y += (i % 2 ? 7 : -7); ctx.lineTo(x, y); } ctx.stroke(); } }
    if (f.kind === 'dread' && f.st === 'daze' || big > 1 && f.st === 'rest') for (let i = 0; i < 4; i++) { // dizzy: hit it now
      const a = t * 4 + i * 1.571, X = f.x + Math.cos(a) * 34, Y = up + Math.sin(a) * 9; poly('#ffe45c', X - 6, Y, X - 1.5, Y - 1.5, X, Y - 6, X + 1.5, Y - 1.5, X + 6, Y, X + 1.5, Y + 1.5, X, Y + 6, X - 1.5, Y + 1.5);
    }
  }

  // ---- the guardians below the Gulper. Each is drawn at its true size, facing right.
  const stars = (x, y, wide, t) => { for (let i = 0; i < 4; i++) { const a = t * 4 + i * 1.571, X = x + Math.cos(a) * wide, Y = y + Math.sin(a) * 9; poly('#ffe45c', X - 6, Y, X - 1.5, Y - 1.5, X, Y - 6, X + 1.5, Y - 1.5, X + 6, Y, X + 1.5, Y + 1.5, X, Y + 6, X - 1.5, Y + 1.5); } };
  // Water pushed aside by a fast swimmer, or drawn in towards an open mouth.
  // Work in its own frame. Phase offsets keep the strokes moving without a particle list.
  function wake(x, y, angle, width, t, inward = false) {
    if (effects < 2) return;
    c.save(); c.translate(x, y); c.rotate(angle);
    c.strokeStyle = '#c7f5ff'; c.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      const u = (t * (inward ? 1.2 : 2.1) + i * 0.618) % 1;
      const s = (i % 2 ? 1 : -1) * width * (0.65 + hash(i, 3, 5) * 0.45);
      const d = inward ? 1 - u : u, X = (inward ? 1 : -1) * d * width * 3;
      const Y = s * (inward ? 0.12 + d * 1.6 : 0.85 + d * 0.52);
      c.globalAlpha = 0.4 * Math.sin(u * Math.PI); c.lineWidth = i % 3 ? 1.5 : 2.5;
      c.beginPath(); c.moveTo(X, Y); c.lineTo(X + width * 0.54, Y + s * (inward ? 0.27 : -0.08)); c.stroke();
    }
    c.restore();
  }
  // A broken pressure ring. Use the state clock so the burst never outlives the event.
  function ripple(x, y, r, u, colour = '#c7f5ff') {
    if (u < 0 || u >= 1) return;
    c.save(); c.strokeStyle = colour; c.lineWidth = 1 + 3 * (1 - u);
    c.globalAlpha *= 0.65 * (1 - u); c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = 1.047 * i + u * 0.4, R = r * (0.5 + 0.65 * u);
      c.moveTo(x + Math.cos(a) * R, y + Math.sin(a) * R); c.arc(x, y, R, a, a + 0.76);
    }
    c.stroke(); c.restore();
  }
  function redlane(ctx, q, r, t) { // the strip something is about to come down
    c = ctx; const px = -q.uy * q.half, py = q.ux * q.half, k = Math.min(1, q.k); c.save(); c.beginPath(); c.rect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0); c.clip();
    c.globalAlpha = 0.05 + 0.13 * k; poly('#ff4a5c', q.x + px, q.y + py, q.x + q.ux * q.len + px, q.y + q.uy * q.len + py, q.x + q.ux * q.len - px, q.y + q.uy * q.len - py, q.x - px, q.y - py);
    if (effects) { // chevrons converge on the far end as the lane locks
      c.save(); c.translate(q.x, q.y); c.rotate(Math.atan2(q.uy, q.ux));
      c.globalAlpha = 0.25 + 0.45 * k;
      for (let i = 0; i < 3; i++) {
        const x = (0.15 + k * 0.5 + i * 0.12) * q.len;
        poly('#ffd0c6', x - 10, -10, x + 4, 0, x - 10, 10, x - 4, 0);
      }
      c.restore();
    }
    c.globalAlpha = 0.4 + 0.3 * k; c.strokeStyle = '#ff9aa6'; c.lineWidth = q.held ? 4 : 2.5; c.setLineDash([16, 12]); c.lineDashOffset = -t * 90; for (const v of [-1, 1]) { c.beginPath(); c.moveTo(q.x + px * v, q.y + py * v); c.lineTo(q.x + q.ux * q.len + px * v, q.y + q.uy * q.len + py * v); c.stroke(); } c.restore();
  }
  const WARDEN = {
    bertha(f, t) {
      const low = f.room ? f.room.y1 : f.y + 42, up = f.st === 'lunge', down = f.st === 'dive', out = f.st === 'rest';
      if (f.under) { // only the ground moving over her
        const hot = f.st === 'brace', n = hot ? 9 : 5; if (hot) { c.globalAlpha = 0.14 + 0.08 * Math.sin(t * 30); poly('#ff4a5c', f.x - 50, low, f.x + 50, low, f.x + 34, low - 330, f.x - 34, low - 330); c.globalAlpha = 1; }
        for (let i = 0; i < n; i++) { const x = f.x + (i - (n - 1) / 2) * 13, h = (hot ? 24 : 13) * (1 - Math.abs(i - (n - 1) / 2) / n * 1.6) + Math.sin(t * 34 + i * 2.1) * (hot ? 6 : 3); poly('#6b3b22', x - 11, low + 3, x + 11, low + 3, x + 3, low - h); poly('#a9673a', x - 11, low + 3, x, low + 3, x + 1, low - h); }
        return;
      }
      c.translate(f.x, f.y); c.scale(f.dir, 1);
      if (up) c.rotate(f.vy < 0 ? -1.35 : 1.25 * Math.min(1, f.vy / 260)); else if (down) c.rotate(1.35 * Math.min(1, (0.5 - f.t) * 6)); else if (out) { c.scale(1, -1); c.rotate(Math.sin(t * 5) * 0.06); } else c.rotate(Math.sin(t * 3) * 0.03);
      const kick = Math.sin(t * (out ? 13 : 9)) * 6;
      for (let i = 0; i < 4; i++) poly(i % 2 ? '#7a3a2a' : '#94472f', -22 + i * 13, 16, -14 + i * 13, 16, -20 + i * 13 + (i % 2 ? kick : -kick), 36);
      for (let i = 3; i >= 0; i--) { const x = -34 - i * 13, y = 5 + i * i * 1.6, r = 21 - i * 3.4; poly('#8f3f2a', x + 11, y - r, x + 11, y + r * 0.8, x - 6, y + r * 0.7, x - 6, y - r * 0.8); poly('#c9623c', x + 11, y - r, x + 11, y - 2, x - 6, y - 2, x - 6, y - r * 0.8); }
      poly('#e88a55', -84, 22, -106, 8 + kick * 0.5, -104, 24, -110, 38 + kick * 0.5, -82, 32); // tail fan
      poly('#8f3f2a', 34, 2, 30, 22, -12, 27, -36, 18, -34, -2); poly('#d97045', 34, 2, 18, -25, -12, -32, -36, -20, -34, -2); poly('#f0965f', 18, -25, -12, -32, -20, -16, 10, -12);
      if (out) poly('#ffd3a0', 28, 18, -8, 23, -30, 16, -24, 8, 22, 8); // her soft side, now on top
      const w = t * (up || down ? 26 : 5); poly('#7d8a92', 72, 0, 32, -17, 32, 17); for (let i = 0; i < 4; i++) { const u = (i / 4 + w / 6.283) % 1, x = 34 + u * 36, h = 16 * (1 - u); poly('#dfe9ee', x, -h, x + 5, -h * 0.85, x + 1, h * 0.85, x - 4, h); } poly('#ffffff', 72, 0, 60, -5, 60, 0); // the drill
      const cl = out ? Math.sin(t * 11) * 8 : 0; for (const [y, z] of [[24, 1], [-4, 0]]) if (z || out) { poly('#a34a30', 20, y - 6, 42, y + 3 + cl, 38, y + 13 + cl, 16, y + 6); poly('#e88a55', 40, y + 2 + cl, 62, y - 5 + cl, 56, y + 6 + cl, 64, y + 14 + cl, 40, y + 15 + cl); }
      poly('#f4c542', 12, -26, 24, -25, 30, -13, 8, -14); dot('#2a1a12', 18, -20, 4.4); dot(out ? '#8a8f9c' : '#fff4b0', 18, -20, 3); // the lamp on her hard hat
      dot('#ffffff', 25, -7, 5); if (out) { c.strokeStyle = '#12202c'; c.lineWidth = 2; c.beginPath(); c.moveTo(22, -10); c.lineTo(28, -4); c.moveTo(28, -10); c.lineTo(22, -4); c.stroke(); } else dot('#12202c', 26.5, -7, 3);
    },
    kettle(f, t) {
      const hot = f.st === 'boil' || f.st === 'steam', out = f.st === 'rest', k = f.st === 'boil' ? 1 - Math.max(0, f.t) / 1.05 : 1;
      if (hot && f.room) { const r = f.room; c.save(); c.beginPath(); c.rect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0); c.clip(); for (const j of S.jets(f)) {
        const L = S.JET.long, w = f.st === 'boil' ? 0 : S.JET.wide, nx = -j.uy, ny = j.ux; c.lineCap = 'round';
        if (!w) { c.globalAlpha = 0.25 + 0.4 * k; c.strokeStyle = '#ffd0a0'; c.lineWidth = 3; c.setLineDash([12, 12]); c.lineDashOffset = -t * 130; c.beginPath(); c.moveTo(j.x, j.y); c.lineTo(j.x + j.ux * L, j.y + j.uy * L); c.stroke(); c.setLineDash([]); }
        else { c.globalAlpha = 0.5; poly('#ff9a4a', j.x + nx * 7, j.y + ny * 7, j.x + j.ux * L + nx * w * 1.4, j.y + j.uy * L + ny * w * 1.4, j.x + j.ux * L - nx * w * 1.4, j.y + j.uy * L - ny * w * 1.4, j.x - nx * 7, j.y - ny * 7); c.globalAlpha = 0.85; poly('#fff3e0', j.x + nx * 3, j.y + ny * 3, j.x + j.ux * L + nx * 5, j.y + j.uy * L + ny * 5, j.x + j.ux * L - nx * 5, j.y + j.uy * L - ny * 5, j.x - nx * 3, j.y - ny * 3); for (let i = 0; i < 8; i++) { const u = (i / 8 + t * 1.7) % 1, z = Math.sin(i * 4 + t * 9) * w; c.globalAlpha = 0.5 * (1 - u * 0.6); dot('#ffffff', j.x + j.ux * L * u + nx * z, j.y + j.uy * L * u + ny * z, 5 + u * 9); } }
      } c.restore(); }
      c.translate(f.x + (f.st === 'boil' ? Math.sin(t * 60) * 2.5 : 0), f.y); c.scale(f.dir, 1); if (out) c.translate(0, 8); const s2 = f.st === 'walk' ? Math.sin(t * 9) * 6 : 0;
      for (let i = 0; i < 4; i++) { const x = -30 + i * 20, z = i % 2 ? s2 : -s2; poly('#8c3b3b', x - 5, 28, x + 5, 28, x + 9 + z, 48, x + z, 58, x - 1 + z, 46); }
      poly('#5c4a52', -38, -30, -26, -48, 24, -48, 36, -30, 36, 26, 22, 40, -26, 40, -38, 24); poly('#a8745a', -38, -30, -26, -48, 24, -48, 36, -30, 10, -26, -30, -22); poly('#8a5c4c', -38, -30, -30, -22, -28, 34, -38, 24); poly('#7a4f45', -30, -22, 10, -26, 12, 38, -28, 34); // the old boiler
      for (const y of [-20, 20]) for (let i = 0; i < 5; i++) dot('#d9a986', -26 + i * 13, y, 2.2); poly('#4a3a42', -20, -48, -6, -48, -7, -72, -19, -72); poly('#6d5660', -22, -72, -4, -72, -4, -66, -22, -66); // chimney
      const heat = f.st === 'boil' ? k : f.st === 'steam' ? 1 : out ? 0 : 0.35; dot('#33242b', -8, -2, 13); dot('#f4ead8', -8, -2, 10.5); c.strokeStyle = '#d2382e'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(-8, -2); c.lineTo(-8 + Math.cos(-2.9 + heat * 2.7) * 9, -2 + Math.sin(-2.9 + heat * 2.7) * 9); c.stroke(); // the gauge climbs before he blows
      for (let i = 0; i < 4; i++) { const a = f.dir < 0 ? 3.1416 - (f.spin || 0) - i * 1.571 : (f.spin || 0) + i * 1.571; if (hot) { const x = Math.cos(a), y = Math.sin(a); poly('#c9d3d8', x * 32 - y * 7, y * 32 + x * 7, x * 48 - y * 9, y * 48 + x * 9, x * 48 + y * 9, y * 48 - x * 9, x * 32 + y * 7, y * 32 - x * 7); } }
      if (out) { poly('#2a1418', 8, -22, 36, -18, 36, 24, 10, 30); poly('#ff8f6a', 12, -8, 30, -14, 44, 2, 30, 22, 12, 22); poly('#ffc0a0', 12, -8, 30, -14, 36, -2, 16, 4); poly('#b98a70', 36, -24, 62, -34, 66, -6, 38, 2); } // the hatch has blown open
      const hx = out ? 40 : 42; poly('#c24c42', hx - 8, -6, hx + 12, -10, hx + 18, 4, hx + 8, 16, hx - 10, 14); poly('#e87a5f', hx - 8, -6, hx + 12, -10, hx + 18, 4, hx, 4);
      for (const [x, y] of [[hx + 2, -20], [hx + 14, -18]]) { poly('#c24c42', x - 2, y, x + 2, y, x + 1, y + 13, x - 2, y + 13); dot('#ffffff', x, y, 5); dot('#12202c', x + (out ? Math.cos(t * 7) * 2 : 1.6), y + (out ? Math.sin(t * 7) * 2 : 0), 2.6); }
      const cl = out ? 14 : Math.sin(t * 2.4) * 4; poly('#a33c36', 34, 14, 58, 14 + cl, 54, 26 + cl, 30, 26); poly('#e87a5f', 54, 12 + cl, 84, -2 + cl, 74, 14 + cl, 88, 24 + cl, 56, 32 + cl); poly('#ffb59a', 54, 12 + cl, 84, -2 + cl, 70, 9 + cl);
      if (out) for (let i = 0; i < 4; i++) { const u = (t * 0.6 + i / 4) % 1; c.globalAlpha = 0.5 * (1 - u); dot('#ffffff', -13 + Math.sin(i * 3 + t) * 7, -76 - u * 60, 5 + u * 10); }
    },
    widow(f, t) {
      const list = f.wisps && f.wisps.length ? f.wisps : [{ x: f.x, y: f.y, dir: f.dir, real: true, st: f.st }], hurt = f.st === 'rest';
      for (const q of list) { // the same veil on all of them. Only one has breath in it
        const T0 = t + q.x * 0.01, aim = q.st === 'aim', dash = q.st === 'dash';
        if (effects && dash) wake(q.x, q.y, Math.atan2(q.uy, q.ux), 28, t);
        if (aim && q.ux !== undefined) { const k = Math.min(1, q.t / 0.75); c.save(); c.globalAlpha = 0.25 + 0.5 * k; c.strokeStyle = '#ff6a78'; c.lineWidth = 3; c.setLineDash([12, 10]); c.lineDashOffset = -t * 120; c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x + q.ux * 400, q.y + q.uy * 400); c.stroke(); c.restore(); }
        c.save(); c.translate(q.x + (aim ? Math.sin(t * 60) * 2 : 0), q.y + Math.sin(T0 * 2.2) * 3); if (dash) c.rotate(Math.max(-0.9, Math.min(0.9, Math.atan2(q.uy, Math.abs(q.ux)))) * (q.ux < 0 ? -1 : 1)); c.scale(q.dir || 1, 1); if (hurt) c.rotate(0.5); if (f.flash > 0) c.globalAlpha = 0.5;
        const w = k => Math.sin(T0 * 3 + k * 1.3) * 5, back = dash ? 34 : 0;
        c.globalAlpha *= 0.5; for (let i = 0; i < 5; i++) poly(i % 2 ? '#8fb3bf' : '#c9e2e6', -20 + i * 8, 8, -11 + i * 8, 8, -22 + i * 8 - back + w(i), 48 + (i % 2) * 14 - back * 0.4); c.globalAlpha /= 0.5; // tatters
        poly('#7f9fae', -26, 16, -20, -16, 0, -34, 18, -20, 24, 14, 6, 10, -10, 18); poly('#cfe6ea', -26, 16, -20, -16, 0, -34, 2, -8, -8, 14); poly('#e9f6f6', -20, -16, 0, -34, 12, -26, 0, -16);
        poly('#22343f', -4, -20, 14, -18, 17, -2, 8, 7, -4, 2); // under the hood
        const col = hurt ? '#8a8f9c' : dash || aim ? '#ff6a78' : '#9ff0ff'; for (const x of [2, 11]) { poly(col, x - 3.4, -11, x + 3, -9, x + 1, -5, x - 2.6, -6); }
        for (const v of [0, 1]) { const y = 4 + v * 9, r = dash ? 14 : 4; poly('#a9c6cf', 10, y, 26 + r, y - 5 + w(v + 7) * 0.6, 34 + r, y + 4 + w(v + 7) * 0.6, 25 + r, y + 2 + w(v + 7) * 0.6, 10, y + 5); }
        if (hurt) { dot('#ffb75c', 0, 8, 12); dot('#fff0c0', 0, 8, 6.5); } c.restore();
        if (q.real && !hurt) for (let i = 0; i < 4; i++) { const u = (t * 0.55 + i / 4) % 1; c.globalAlpha = 0.9 * (1 - u); c.strokeStyle = '#eafcff'; c.lineWidth = 1.7; c.beginPath(); c.arc(q.x + (q.dir || 1) * 12 + Math.sin(u * 9 + i) * 5, q.y - 14 - u * 62, 3 + u * 4, 0, 7); c.stroke(); c.globalAlpha = 1; } // her breath
      }
    },
    mirror(f, t) {
      const out = f.st === 'rest', go = f.st === 'lunge', arm = f.st === 'volley' ? Math.max(0, 1 - f.t * 2) : 0;
      c.translate(f.x + (f.st === 'aim' ? Math.sin(t * 60) * 2.5 : 0), f.y); c.scale(f.dir, 1); if (go || f.st === 'aim') { const l = f.lane, a = l ? Math.atan2(l.uy, Math.abs(l.ux)) : Math.atan2(f.vy, Math.abs(f.vx) + 1); c.rotate(Math.max(-1.2, Math.min(1.2, a))); } else c.rotate(out ? 0.45 : Math.sin(t * 2) * 0.05);
      const w = Math.sin(t * (go ? 22 : 7)) * 9;
      poly('#4a55b8', -42, 0, -84, -30 + w, -68, 0, -84, 28 + w); poly('#8f9cff', -42, 0, -84, -30 + w, -68, 0); // tail
      poly('#5a4fc0', -6, -26, -22, -58, -42, -46, -38, -18); poly('#b8a5ff', -6, -26, -22, -58, -26, -22); poly('#5a4fc0', -10, 24, -28, 48, -40, 38, -36, 14); // crystal fins
      poly('#3d6fb0', 40, 0, 16, 28, -24, 27, -52, 0); poly('#7fd0ff', 40, 0, 18, -28, -22, -29, -52, 0); poly('#c9f1ff', 18, -28, -22, -29, -10, -8, 24, -8); poly('#5fa3dd', -52, 0, -22, -29, -10, -8, -14, 10); poly('#2f5796', -14, 10, 16, 28, -24, 27, -52, 0);
      poly('#dff7ff', 16, -30, 42, -20, 52, 2, 40, 20, 14, 24, 8, -4); poly('#9fc7ea', 40, 20, 14, 24, 8, -4, 52, 2); poly('#ff5a7a', 14, -30, 2, -56, -22, -50 + w * 0.5, -10, -40, -24, -34 + w * 0.5, 0, -28); // helm and plume
      if (out) { poly('#1b1650', 26, -12, 48, -8, 48, 8, 26, 10); dot('#ffe45c', 37, 0, 7); dot('#fff8d0', 37, 0, 3.6); } else { poly('#1b1650', 24, -10, 50, -5, 50, 1, 24, -3); poly('#ffe45c', 36, -7.4, 43, -6, 43, -1.6, 36, -2.6); }
      const lx = out ? -10 : go ? 14 : arm * -8; c.save(); c.translate(26 + lx, 18); c.rotate(out ? 0.9 : 0); poly('#ffd65c', -22, -3, 18, -3, 18, 3, -22, 3); poly('#dff7ff', 16, -10, 70, 0, 16, 0); poly('#7fd0ff', 16, 10, 70, 0, 16, 0); c.restore(); // the lance
      poly('#4a55b8', 0, 4, 22, 2, 24, 22, 11, 36, 0, 22); poly('#8f9cff', 0, 4, 11, 3, 11, 36, 0, 22); poly('#ffe45c', 11, 10, 15, 18, 11, 26, 7, 18); // his shield
      const hurt = out ? 3 : f.cracks || 0; if (hurt) { c.strokeStyle = '#1b1650'; c.lineWidth = 2.6; for (let i = 0; i < hurt; i++) { const x = -34 + i * 19; c.beginPath(); c.moveTo(x, -20); c.lineTo(x + 7, -9); c.lineTo(x - 2, 0); c.lineTo(x + 8, 14); c.stroke(); } }
    },
    thorn(f, t) {
      const heads = f.heads || [], out = f.st === 'rest' || f.st === 'sleep' && 0, mad = f.max && f.hp < f.max * 0.5, bx = f.x, by = f.y;
      for (const q of heads) if (q.st !== 'cut') { // where it will bite, then the vine back to her
        if (q.st === 'rear' && q.gx !== undefined) { const k = Math.min(1, q.t / 0.8); c.globalAlpha = 0.18 + 0.2 * k; dot('#ff4a5c', q.gx, q.gy, 34 - 8 * k); c.globalAlpha = 0.9; c.strokeStyle = '#ff9aa6'; c.lineWidth = q.t > 0.4 ? 4 : 2.5; c.beginPath(); c.arc(q.gx, q.gy, 34 - 8 * k, 0, 7); c.stroke(); c.globalAlpha = 0.35; c.setLineDash([12, 10]); c.lineDashOffset = -t * 120; c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.gx, q.gy); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; }
        const X = q.x - bx, Y = q.y - by + 20, sag = Math.max(0, 90 - Math.hypot(X, Y) * 0.25), P = i => { const k = i / 11; return [bx + X * k + Math.sin(k * 3.14) * (q.i - 1) * sag * 0.7 + Math.sin(t * 3 + i * 0.8 + q.i) * 3 * Math.sin(k * 3.14), by - 20 + Y * k - Math.sin(k * 3.14) * sag * 0.3]; };
        for (let i = 0; i < 11; i++) { const [x0, y0] = P(i), [x1, y1] = P(i + 1), l = Math.hypot(x1 - x0, y1 - y0) || 1, z = 9 - i * 0.35, nx = -(y1 - y0) / l * z, ny = (x1 - x0) / l * z; poly(i % 2 ? '#3f7a45' : '#2f6238', x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny); if (i % 2) poly('#d8f28a', x0 + nx, y0 + ny, x0 + nx * 2.1, y0 + ny * 2.1, x1 + nx, y1 + ny); }
      }
      c.save(); c.translate(bx, by); const p = out ? 1 : 0.12 + 0.05 * Math.sin(t * 2);
      for (const v of [-1, 1]) { poly('#24502f', v * 8, 30, v * 74, 46, v * 40, 46, v * 6, 46); poly('#3f7a45', v * 10, 26, v * 58, 14, v * 80, 40, v * 26, 46); }
      if (out) { dot('#ffb03a', 0, -8, 30 + Math.sin(t * 9) * 3); dot('#ffe45c', 0, -8, 21); dot('#fffbe0', 0, -8, 10); }
      for (const [v, z] of [[-1, 1], [1, 1], [-1, 0.45], [1, 0.45]]) { const sp = p * 62 * z; poly('#8f2352', v * 6, 40, v * (30 + sp), 14, v * (22 + sp * 1.2), -26 + p * 14, v * (p * 34), -52 + p * 18); poly(mad ? '#ff5a7a' : '#d9447f', v * 6, 40, v * (18 + sp * 0.7), 6, v * (16 + sp), -26 + p * 14, v * (p * 34), -52 + p * 18); }
      if (!out) { poly('#ffc0dc', -3, 34, 3, 34, 2, -46, -2, -46); for (const v of [-1, 1]) { poly('#1d0f1a', v * 5, -8, v * 17, -15, v * 16, -4); dot('#e4ff6a', v * 12, -9, 2.4); } } c.restore();
      for (const q of heads) if (q.st !== 'cut') {
        if (effects && q.st === 'stuck') ripple(q.x, q.y, 68, q.t * 2.5);
        const open = q.st === 'rear' ? 1 : q.st === 'bite' ? 0.8 : q.st === 'stuck' ? 0.1 : 0.35 + 0.15 * Math.sin(t * 3 + q.i), a = q.gx !== undefined && q.st !== 'sway' ? Math.atan2(q.gy - by, Math.abs(q.gx - bx)) : 0;
        c.save(); c.translate(q.x + (q.st === 'rear' ? Math.sin(t * 60) * 1.6 : 0), q.y); c.scale(q.dir < 0 ? -1 : 1, 1); c.rotate(Math.max(-1.1, Math.min(1.1, a))); if (q.flash > 0) c.globalAlpha = 0.45;
        for (const v of [-1, 1]) { c.save(); c.scale(1, v); c.rotate(-open * 0.55); poly(v < 0 ? '#2f6238' : '#4f9a4c', -16, 0, -10, -18, 12, -21, 33, -6, 30, 0); poly('#ff6f9f', -8, -2, 8, -10, 28, -3, 28, 0); for (let i = 0; i < 4; i++) poly('#fff6d8', 6 + i * 7, -3, 11 + i * 7, -2, 9 + i * 7, 7); c.restore(); }
        dot(q.st === 'stuck' ? '#8a8f9c' : '#e4ff6a', -1, -12, 4); dot('#12202c', 0, -12, 2.2); c.restore();
        if (q.st === 'stuck') stars(q.x, q.y - 34, 20, t);
        if (q.hp < S.HEAD) { poly('#1d0f1a', q.x - 21, q.y + 27, q.x + 21, q.y + 27, q.x + 21, q.y + 32, q.x - 21, q.y + 32); poly('#ff7a8a', q.x - 20, q.y + 28, q.x - 20 + 40 * q.hp / S.HEAD, q.y + 28, q.x - 20 + 40 * q.hp / S.HEAD, q.y + 31, q.x - 20, q.y + 31); }
      }
    },
  };
  function warden(ctx, f, t) {
    if (f.lane && f.room) redlane(ctx, f.lane, f.room, t);
    c = ctx; c.save(); if (f.flash > 0 && f.kind !== 'widow') c.globalAlpha = 0.5; WARDEN[f.kind](f, t); c.restore(); c.globalAlpha = 1;
    if (f.st === 'rest') stars(f.x, f.y - S.FISH[f.kind].r - 16, 36, t);
  }

  // The pets, facing right. Rounder, bigger eyed and brighter than anything wild, with a collar each.
  // Turning round works like the diver: nothing is ever flat. D runs from 1 (facing right) through 0 (looking
  // straight at you) to -1, and N is how much of the front you see. The body is a solid lump, the markings slide
  // across it, the tail swings behind, and there really are two eyes and two of every fin.
  let D = 1, N = 0;
  const flank = fn => { c.save(); c.scale(Math.abs(D) < 0.03 ? 0.03 : D, 1); fn(); c.restore(); }; // things flat against its flank
  const lump = (hi, lo, w, h, x = 0, y = 0) => { const X = x * D, o = [[-1, 0], [-0.8, -0.6], [-0.35, -1], [0.35, -1], [0.8, -0.6], [1, 0]]; poly(hi, ...o.flatMap(([a, b]) => [X + a * w, y + b * h])); poly(lo, ...o.flatMap(([a, b]) => [X + a * w, y - b * h])); };
  const near = () => D < 0 ? -1 : 1;
  const fin = (z, lo, hi, ...p) => { const q = []; for (let i = 0; i < p.length; i += 3) q.push(p[i] * D - z * p[i + 2] * N, p[i + 1]); poly(mix(lo, hi, 0.5 + 0.5 * z * D), ...q); }; // x, y and how far out from its side
  const spot3 = (col, x, y, z, r) => { for (const g of [-near(), near()]) { const deep = x * N + z * g * D; if (deep > 0) dot(col, x * D - z * g * N, y, r * Math.min(1, deep / 3)); } };
  const eyes = (x, y, z, r, r2, lid) => { for (const g of [-near(), near()]) { const deep = x * N + z * g * D, m = Math.min(1, deep / 3); if (deep <= 0) continue; const X = x * D - z * g * N; dot('#ffffff', X, y, r * m); dot('#12202c', X + 1.3 * D, y + 0.3, r2 * m); dot('#ffffff', X + 2.2 * D - 0.5 * N, y - 1.1, 1.15 * m); if (lid) lid(X, g, m); } };
  const collar = (col, x, top, low, front) => { const w = near() * (front ? 1 : -1), r = (low - top) / 2, y = (low + top) / 2; c.strokeStyle = col; c.lineWidth = 3; c.beginPath(); for (let i = 0; i <= 8; i++) { const a = -1.571 + i * 0.3927; c.lineTo(x * D - w * Math.cos(a) * r * N, y + Math.sin(a) * r); } c.stroke(); };
  const front = (x, y, fn) => { if (N < 0.12) return; c.save(); c.translate(x * D, y); c.scale(N, 1); fn(); c.restore(); }; // only seen from the front
  // How far through its strokes a pet is. The extra from swimming fast is added up as it goes (stepPet): multiplying the
  // clock by a speed that keeps changing makes fins jump about, and worse the longer you play.
  const beat = (q, t, rest, fast) => t * rest + (q.swum || 0) * fast;
  function pet(ctx, q, t) {
    c = ctx; D = Math.max(-1, Math.min(1, q.dir)); N = Math.sqrt(1 - D * D); c.save(); c.translate(q.x, q.y); const go = Math.min(1, Math.hypot(q.vx, q.vy) / 260), big = sized(q);
    c.rotate(tilt(q)); c.scale(big, big); ({ shark: pup, puff: ball, gulp: maw, gold: goldie, turtle: shelly }[q.kind] || squirt)(q, t, go); c.restore();
  }
  const BAND = lv => ['#e0453a', '#e0453a', '#7a4fe0', '#ffc02e'][lv || 1];
  function ball(q, t, go) { // a baby puffer: all cheeks, until it isn't
    const p = Math.min(1, (q.puffed || 0) * 4), r = 11 + p * 11, w = Math.sin(beat(q, t, 8, 9)) * 3;
    flank(() => poly('#e8952a', -r + 2, 0, -r - 10, -7 + w, -r - 7, 0, -r - 10, 7 + w));
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283 + 0.2, l = r + 2 + p * 9; poly('#fff3c9', Math.cos(a - 0.12) * r * 0.95, Math.sin(a - 0.12) * r * 0.95, Math.cos(a) * l, Math.sin(a) * l, Math.cos(a + 0.12) * r * 0.95, Math.sin(a + 0.12) * r * 0.95); }
    fin(-near(), '#c97a1c', '#e8952a', -2, 1, r * 0.8, -10, 6 + w * 0.6, r + 6, -9, -3 + w * 0.6, r + 6);
    const o = k => [Math.cos(k * 0.785) * r, Math.sin(k * 0.785) * r]; poly('#ffd04a', ...[4, 5, 6, 7, 8].flatMap(o)); poly('#fff2c4', ...[0, 1, 2, 3, 4].flatMap(o)); flank(() => poly('#ffe07f', ...o(5), ...o(6), 0, -r * 0.35));
    fin(near(), '#c97a1c', '#e8952a', -2, 1, r * 0.8, -10, 6 + w * 0.6, r + 6, -9, -3 + w * 0.6, r + 6); for (const [x, y] of [[-5, -6], [0, -8], [-8, -2]]) dot('#e8952a', x * D, y, 1.5);
    poly(BAND(q.lv), -r * 0.35, r * 0.93, r * 0.35, r * 0.93, r * 0.3, r * 0.93 + 3, -r * 0.3, r * 0.93 + 3); dot('#ffd042', 0, r + 4, 2.6);
    spot3('#ff9fc0', r * 0.45, 3.6, r * 0.62, 2); eyes(r * 0.5, -3, r * 0.45, 4.8, 3.2, p > 0.3 ? (X, g) => { const k = D + g * N; poly('#a3541a', X - 5, -8.5 - 1.5 * k, X + 5, -8.5 + 1.5 * k, X + 5, -6.7 + 1.3 * k, X - 5, -6.7 - 1.3 * k); } : null); dot('#a3541a', r * 0.88 * D, 2.4, 1.8);
  }
  function maw(q, t, go) { // a baby of the big one, and just as greedy
    const w = Math.sin(beat(q, t, 6, 10)) * 3.5, bite = q.st === 'bite' ? 9 : q.chew > 0 ? 2 + Math.sin(t * 22) * 2 : 2.5 + Math.sin(t * 2) * 0.8, fat = q.chew > 0 ? 1.18 : 1;
    flank(() => { poly('#6a3560', -13, 0, -27, -10 + w, -22, 0, -27, 9 + w); poly('#a85f97', -13, 0, -27, -10 + w, -22, 0); poly('#7d4372', -3, -11, -8, -20, -14, -8); }); front(-6, 0, () => poly('#7d4372', -2, -10, 0, -20, 2, -10));
    collar(BAND(q.lv), -4, -11 * fat, 11.5 * fat, false); lump('#a85f97', '#7d4372', 11.5, 11.5 * fat);
    flank(() => {
      poly('#a85f97', -15, 0, -9, -10 * fat, 6, -12, 15, -4 - bite * 0.3, 2, 0); poly('#cf8abd', -9, -10 * fat, 6, -12, 2, -5); poly('#2a0c1e', 2, 0, 15, -4 - bite * 0.3, 15, 4 + bite, 3, 6); poly('#ff8fa8', 4, 4, 13, 4 + bite * 0.8, 5, 6);
      poly('#7d4372', -15, 0, 2, 0, 4, 5, 16, 4 + bite, 8, 12 + bite * 0.4, -6, 11 * fat); poly('#e6c6da', -8, 6 * fat, 4, 6, 8, 11, -5, 11 * fat);
      for (let i = 0; i < 3; i++) { poly('#ffffff', 14 - i * 4, -3.5 - bite * 0.3 + i * 0.6, 11 - i * 4, -3 - bite * 0.3 + i * 0.6, 12.4 - i * 4, 0.6 - bite * 0.3); poly('#ffffff', 14.5 - i * 4, 4 + bite * (1 - i * 0.25), 11.5 - i * 4, 4.4 + bite * (0.8 - i * 0.25), 13 - i * 4, 0.6 + bite * (0.9 - i * 0.25)); }
    });
    front(5, 0, () => { const l = 4 + bite * 0.8; poly('#7d4372', -10, 0, 10, 0, 8, l + 4, -8, l + 4); poly('#2a0c1e', -8.5, -0.5, 8.5, -0.5, 6.5, l + 1.5, -6.5, l + 1.5); poly('#ff8fa8', -4.5, l + 1.5, 0, l - 1.5, 4.5, l + 1.5); for (let i = -2; i < 3; i++) { poly('#ffffff', i * 3.2 - 1.4, -0.5, i * 3.2 + 1.4, -0.5, i * 3.2, 3); if (i % 2) poly('#ffffff', i * 3.6 - 1.4, l + 1.5, i * 3.6 + 1.4, l + 1.5, i * 3.6, l - 2); } });
    collar(BAND(q.lv), -4, -11 * fat, 11.5 * fat, true); dot('#ffd042', -4 * D, 12.5 * fat, 2.6); eyes(5, -7, 5, 4.6, 3.1);
  }
  function shelly(q, t, go) { // a baby sea turtle with a job to do
    const b = Math.sin(beat(q, t, 2, 1.8) - 1) * 4, f = Math.sin(beat(q, t, 2, 1.8)) * 7, G = '#5cc27f', K = '#3f9a63';
    const flip = z => { fin(z, K, G, 8, 4, 8, 1, 5, 14, -7, 17 + f, 20, 1, 18 + f, 16, 9, 9, 8); fin(z, G, '#8fe3a4', 8, 4, 8, 1, 5, 14, -7, 17 + f, 20); };
    for (const z of [-1, 1]) fin(z, K, K, -12, 2, 6, -16, 0, 8, -25, 7 + b, 14, -19, 9 + b, 12); // back flippers
    flank(() => poly(G, -15, 1, -22, 0, -21, 4, -14, 5)); flip(-near());
    poly('#e9d9a0', -13, 3, 13, 3, 9, 8, -9, 8); poly('#cdb872', -10, 8, 9, 8, 11, 5.4, -12, 5.4);
    poly('#1f7a72', -14, 4, -12, -5, -5, -11.5, 5, -11.5, 12, -5, 14, 4); poly('#36a596', -14, 4, -12, -5, -5, -11.5, 0, -4, 0, 4); front(4, 0, () => { poly('#36a596', -12, 4, -10, -5, -4, -11, 4, -11, 10, -5, 12, 4); poly('#5fcfb8', -4, -11, 4, -11, 5, -4, -5, -4); poly('#2b8f84', 5, -4, 4, -11, 10, -5, 12, 4, 7, 4); });
    flank(() => { poly('#1f7a72', -17, 4, -14, -5, -7, -11, 3, -12, 10, -7, 14, 4); poly('#36a596', -17, 4, -14, -5, -7, -11, -4, -3, -8, 4); poly('#5fcfb8', -7, -11, 3, -12, 5, -4, -4, -3); poly('#2b8f84', 3, -12, 10, -7, 5, -4); poly('#8be8d0', -7, -11, 3, -12, 0, -9.6, -5, -9); });
    { const l = Math.max(14, 18 * Math.abs(D)), r = 14.5; poly('#164f4c', D < 0 ? -r : -l, 3, D < 0 ? l : r, 3, (D < 0 ? l : r) - 2, 6, (D < 0 ? -r : -l) + 2, 6); }
    cannon(q);
    { const w = near(), top = guns(q.lv || 1).at(-1) - 2.9, at = (x, a) => [x * D - w * Math.sin(a) * 13 * N, top + (6.6 - top) * (1 - Math.cos(a)) / 2]; const L = []; for (let i = 0; i <= 6; i++) L.push(at(-4.6, i * 0.5236)); for (let i = 6; i >= 0; i--) L.push(at(-0.4, i * 0.5236)); poly('#3a2a20', ...L.flat()); const [x, y] = at(-2.2, 2.2); poly('#ffd042', x - 2, y - 2.4, x + 2, y - 2.4, x + 2, y + 1.8, x - 2, y + 1.8); } // the strap goes right over the laser, and its buckle
    flip(near());
    // the head: a neck out of the shell, a round skull with a few big scales, and a little hooked beak
    lump('#4fae70', '#d9cf98', 5, 4.8, 12.5, -0.6); flank(() => { poly('#4fae70', 8, -5.4, 13, -6.4, 17, -6, 17, 0, 8, 0); poly('#d9cf98', 8, 0, 17, 0, 16, 4, 8, 4.6); });
    collar(BAND(q.lv), 12.4, -6.4, 4.4, false); collar(BAND(q.lv), 12.4, -6.4, 4.4, true); dot('#ffd042', 12.4 * D, 5.6, 2.1);
    lump('#6fcf8d', '#e4dba6', 6.2, 6, 19, -2.8);
    flank(() => {
      poly('#e4dba6', 14, -0.6, 25.6, 0.2, 24.2, 2.4, 19.4, 3.6, 15, 2.6); // jaw and throat
      poly('#6fcf8d', 13, -3, 14.6, -7, 18, -9.2, 21.8, -8.8, 25.2, -6.4, 26.4, -3.4, 25, 0, 19, 0.6, 14, 0.4); poly('#8fe3a4', 14.6, -7, 18, -9.2, 21.8, -8.8, 25.2, -6.4, 20, -6);
      poly('#d8bf7c', 24.4, -5.2, 26.6, -4, 28, -1.2, 27.5, 1.4, 26.2, 0.2, 23.6, 0.2); poly('#efdca2', 24.4, -5.2, 26.6, -4, 28, -1.2, 25.4, -2); // the beak
      poly('#3f9a63', 15.4, -6.7, 18, -8.4, 19.2, -6.9, 17, -5.6); poly('#3f9a63', 20, -7.9, 22.6, -7.4, 22.4, -6.2, 20.2, -6.5); poly('#3f9a63', 14.4, -4.4, 16.2, -4.2, 16.4, -1.8, 14.6, -1.6);
      c.strokeStyle = '#2f7a4c'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(26, 0.3); c.lineTo(22.6, 0.6); c.lineTo(19.6, -0.2); c.stroke(); // just a hint of a smile
    });
    front(20, 0, () => { poly('#8fe3a4', -4.6, -6.6, -2, -8.7, 2, -8.7, 4.6, -6.6, 0, -5); poly('#3f9a63', -1.5, -8, 1.5, -8, 2, -6.2, 0, -5.4, -2, -6.2); poly('#d8bf7c', -2.6, -2.4, 0, -4, 2.6, -2.4, 2, 0.2, 0, 2.2, -2, 0.2); poly('#efdca2', -2.6, -2.4, 0, -4, 0, 2.2, -2, 0.2); });
    eyes(20.4, -3.6, 4.2, 3.2, 2.3, (X, g, m) => { const k = (D + g * N * 1.3) * 0.8; poly('#4fae70', X - 3.7 * m, -6.4 - k, X + 3.5 * m, -6.4 + k, X + 3.5 * m, -4.8 + k, X - 3.7 * m, -5 - k * 0.7); }); // heavy lids, and a very serious look
  }
  // The laser is strapped to the shell and never swivels: to aim it, the whole turtle turns and tilts. Barrels, bottom one first:
  const guns = lv => lv > 1 ? [-13.8, -18] : [-14.2], sized = q => q.kind === 'turtle' ? 0.86 * (1 + 0.07 * ((q.lv || 1) - 1)) : 1.15 * (1 + 0.13 * ((q.lv || 1) - 1));
  const tilt = q => { const v = Math.atan2(q.vy, Math.abs(q.vx) + 90), tip = q.kind === 'turtle' ? 0.22 : 0.5; return D * (q.pitch !== undefined ? q.pitch : Math.max(-tip, Math.min(tip, v))); };
  function cannon(q) {
    const lv = q.lv || 1, k = q.charge || 0, X = x => x * D, end = (col, x, y, r) => { c.fillStyle = col; c.beginPath(); c.ellipse(X(x), y, Math.max(0.01, r * N), r, 0, 0, 6.3); c.fill(); };
    const tube = (hi, lo, x0, x1, y, r) => { end(lo, x0, y, r); end(lo, x1, y, r); poly(hi, X(x0), y - r, X(x1), y - r, X(x1), y + r, X(x0), y + r); poly(lo, X(x0), y + r * 0.2, X(x1), y + r * 0.2, X(x1), y + r, X(x0), y + r); };
    poly('#2b333b', X(-9) - 3 * N, -10.5, X(-8) - 3 * N, -12.6, X(5) + 3 * N, -12.6, X(6) + 3 * N, -10.5); // the plate it sits on
    for (const y of guns(lv)) { tube('#d5dee4', '#8c9aa5', -10, 6, y, 2.1); if (lv > 2) tube('#fff2b0', '#ffc02e', -12, -8.6, y, 2.5); tube('#ff6a58', '#c93a30', 2.4, 4.4, y, 2.3); tube('#3c4650', '#2b333b', 6, 8.6, y, 2.4); end('#1b2127', 8.6, y, 2.4); dot('#9dff7a', X(8.8), y, 1.3 + k * 1.5); }
    if (k > 0) { c.globalAlpha = 0.35 * k; dot('#9dff7a', X(8.8), guns(lv).reduce((a, b) => a + b) / guns(lv).length, 4 + k * 5); c.globalAlpha = 1; }
  }
  const muzzleOf = (q, k) => { D = Math.max(-1, Math.min(1, q.dir)); const big = sized(q), g = guns(q.lv || 1), a = tilt(q), x = 8.6 * D * big, y = (k === undefined ? g.reduce((m, n) => m + n) / g.length : g[k % g.length]) * big; return [q.x + x * Math.cos(a) - y * Math.sin(a), q.y + x * Math.sin(a) + y * Math.cos(a)]; };
  function beams(ctx, q, t) {
    c = ctx;
    for (const z of q.beams || []) {
      const life = z.big ? 0.42 : 0.2, u = Math.max(0, 1 - z.t / life), w = (z.big ? 26 : 5) * u, [mx, y0] = muzzleOf(q, z.big ? undefined : z.k); c.save(); c.lineCap = 'round';
      for (const [col, k, a] of [['#4dff5e', 2.1, 0.25], ['#8dff6a', 1, 0.95], ['#ffffff', 0.4, 1]]) { c.globalAlpha = a * Math.min(1, u * 2.5); c.strokeStyle = col; c.lineWidth = Math.max(0.5, w * k); c.beginPath(); c.moveTo(mx, y0); c.lineTo(z.x1, z.y1); c.stroke(); }
      c.globalAlpha = u; for (let i = 0; i < 6; i++) { const a = i * 1.047 + z.x1, l = (z.big ? 30 : 14) * (1.2 - u * 0.6); poly('#d8ffb0', z.x1 + Math.cos(a - 0.2) * 4, z.y1 + Math.sin(a - 0.2) * 4, z.x1 + Math.cos(a) * l, z.y1 + Math.sin(a) * l, z.x1 + Math.cos(a + 0.2) * 4, z.y1 + Math.sin(a + 0.2) * 4); } c.restore();
    }
  }
  function goldie(q, t, go) { // small, round and very pleased with itself, trailing long fins
    const w = Math.sin(beat(q, t, 6, 9)) * 4, g = q.glow || 0; c.globalAlpha = 0.16 + 0.14 * g; dot('#fff3a0', 0, 0, 24 + Math.sin(t * 5) * 2 * g); c.globalAlpha = 1;
    flank(() => { poly('#ffb31f', -9, 0, -28, -15 + w, -23, -3 + w * 0.6, -30, 3 + w * 0.5, -23, 6 + w * 0.6, -26, 16 + w); poly('#ffe27a', -9, 0, -28, -15 + w, -23, -3 + w * 0.6); poly('#ffb31f', 4, -9, -3, -19 + w * 0.4, -14, -14 + w * 0.5, -9, -6); }); front(0, 0, () => poly('#ffb31f', -2, -9, 0, -19 + w * 0.4, 2, -9));
    fin(-near(), '#e08a14', '#ff9a1f', 1, 3, 9, -8, 11 + w * 0.5, 17, -7, 2, 15); collar('#e0453a', -2.5, -10.5, 10.5, false); lump('#ffd84a', '#ffb31f', 10.5, 11);
    flank(() => { poly('#ffd84a', 14, 0, 9, -8, 0, -11, -9, -6, -12, 0); poly('#ffb31f', 14, 0, -12, 0, -9, 7, 0, 11, 9, 8); poly('#fff3b8', 9, -8, 0, -11, -9, -6, 0, -5); }); front(0, 0, () => poly('#fff3b8', -6, -8.4, -3.5, -11, 3.5, -11, 6, -8.4, 0, -5.6));
    fin(near(), '#e08a14', '#ff9a1f', 1, 3, 9, -8, 11 + w * 0.5, 17, -7, 2, 15); collar('#e0453a', -2.5, -10.5, 10.5, true); dot('#7ff0ff', -2.5 * D, 12, 2.6);
    front(9, 3.4, () => poly('#c96a10', -2.4, 0, 2.4, 0, 0, 2)); spot3('#ff8f7a', 5.5, 4, 6, 1.8); eyes(7, -2.5, 5, 4.6, 3.1);
  }
  function squirt(q, t, go) {
    const g = q.glow || 0, h = 0.5 + 0.5 * Math.sin(t * (1.5 + g * 7)), hi = mix(mix('#63e6cf', '#7cc4ff', h * 0.6), '#fff3a0', g * h), lo = mix(mix('#2fae9f', '#4a86dd', h * 0.6), '#ffc23f', g * h);
    flank(() => { for (let i = -2; i < 3; i++) poly(lo, 9, i * 2.6 - 1.7, 9, i * 2.6 + 1.7, 17 - Math.abs(i), i * 3.6 + Math.sin(t * 7 + i) * 2.2); }); // a tuft of little arms
    const w = k => Math.sin(beat(q, t, 6, 8) + k) * 2.6; // the frill: along the top and bottom from the side, out to both sides from the front
    flank(() => { for (let i = 0; i < 4; i++) { poly('#e8fffa', -14 + i * 6, -8, -8 + i * 6, -9, -11 + i * 6, -13 - w(i)); poly('#c9f3ec', -14 + i * 6, 8, -8 + i * 6, 9, -11 + i * 6, 13 + w(i + 1)); } });
    for (const z of [-1, 1]) front(0, 0, () => { for (let i = 0; i < 3; i++) poly(i ? '#c9f3ec' : '#e8fffa', z * 8, i * 4 - 7, z * 8, i * 4 - 1, z * (14 + w(i) * 0.7), i * 4 - 4 + w(i + 1) * 0.6); });
    const B = BAND(q.lv); collar(B, 0, -10.5, 10.5, false); lump(hi, lo, 9.8, 10.4);
    flank(() => { poly(hi, -19, 0, -12, -9, 2, -10.5, 11, -6, 13, 0); poly(lo, -19, 0, 13, 0, 11, 6, 2, 10.5, -12, 9); poly(mix(hi, '#ffffff', 0.4), -12, -9, 2, -10.5, -2, -5); }); front(0, 0, () => { poly(mix(hi, '#ffffff', 0.4), -5.6, -8, -3.4, -10.4, 3.4, -10.4, 5.6, -8, 0, -5.8); for (let i = -1; i < 2; i++) poly(mix(lo, '#ffffff', 0.18), i * 3.2 - 1.6, 4.6, i * 3.2 + 1.6, 4.6, i * 4 + Math.sin(t * 7 + i) * 1.2, 11.5 - Math.abs(i)); });
    for (const [x, y] of [[-12, -3], [-7, 4], [-4, -5]]) spot3('#fff3a0', x, y, 7, 1.6 + g);
    collar(B, 0, -10.5, 10.5, true); dot('#ffd042', 0, 11.5, 2.6); spot3('#ff9fc0', 5, 4, 5.6, 1.8); eyes(7, -2.5, 4.8, 4.6, 3.1);
  }
  function pup(q, t, go) {
    const w = Math.sin(beat(q, t, 6, 12)) * (3 + go * 4), m = q.st === 'bite' ? 1 : 0, B = lv => ['#ff7a3a', '#ff7a3a', '#7a4fe0', '#ffc02e'][lv || 1];
    flank(() => poly('#5d7f9e', -14, 0, -26, -11 + w, -21, 0, -24, 8 + w)); flank(() => { poly('#5d7f9e', -1, -11, -7, -22, -9, -9); poly('#ffd9b0', -6.4, -18, -3.6, -17, -5, -13, -8, -14); }); front(-4, 0, () => poly('#5d7f9e', -2.4, -10, 0, -22, 2.4, -10)); // a plaster on its fin
    fin(-near(), '#4a6985', '#5d7f9e', 1, 6, 8, -8, 15 + w * 0.4, 18, -7, 5, 14); collar(B(q.lv), -2, -12, 10, false); lump('#7fa6c4', '#eef6fa', 10, 11.5, 0, -0.5);
    flank(() => { poly('#7fa6c4', 17, -2 - m * 4, 9, -11, -4, -12, -16, 0, 2, 2); poly('#eef6fa', 16, 4 + m * 5, 4, 1, -16, 0, -8, 9, 5, 11); poly('#a8c8de', 9, -11, -4, -12, 1, -5); poly('#8d2f3c', 15, 0 - m * 3, 5, 1.5, 14, 3 + m * 4); poly('#ffffff', 14, -1 - m * 3, 11, -0.5 - m * 2, 12.4, 3 - m * 2); }); // one tooth so far
    front(6, 0, () => { poly('#a8c8de', -5, -9.4, -3, -12, 3, -12, 5, -9.4, 0, -6); poly('#8d2f3c', -5, 1.4 - m, 5, 1.4 - m, 3, 4.4 + m * 4, -3, 4.4 + m * 4); poly('#ffffff', 0.4, 1.4 - m, 3.4, 1.4 - m, 1.9, 4.4 - m); });
    fin(near(), '#4a6985', '#5d7f9e', 1, 6, 8, -8, 15 + w * 0.4, 18, -7, 5, 14); collar(B(q.lv), -2, -12, 10, true); dot('#ffe45c', -2 * D, 11, 2.6);
    eyes(6, -5, 5.4, 4.2, 2.9, m ? (X, g) => { const k = D + g * N; poly('#5d7f9e', X - 5, -9 - k, X + 4, -9 + k, X + 4, -7.3 + k, X - 5, -7.3 - k); } : null);
  }

  // Every air tank upgrade is a different rig on his back. Drawn before the body, which covers x > -9.
  function bottle(x0, x1, top, bot, lo, hi, cap) {
    const m = (x0 + x1) / 2, w = x1 - x0;
    poly(cap, m - 1.6, top - 5, m + 1.6, top - 5, m + 1.6, top, m - 1.6, top);
    poly(lo, x0, top + 2.5, x0 + w * 0.3, top, x1 - w * 0.3, top, x1, top + 2.5, x1, bot, x0, bot);
    poly(hi, x0, top + 2.5, x0 + w * 0.3, top, m, top, m, bot, x0, bot);
  }
  const TANKS = [
    () => { bottle(-13, -7, -5, 5, '#d9b32c', '#ffe07a', '#7d8a92'); }, // one stubby bottle
    () => { bottle(-17, -7, -11, 11, '#d9b32c', '#ffe07a', '#7d8a92'); poly('#3a4a55', -17, -2, -7, -2, -7, 1, -17, 1); }, // a full size one
    () => { // twins, joined at the top
      bottle(-25, -16, -11, 12, '#d8682a', '#ffab5e', '#7d8a92'); bottle(-15, -6, -13, 12, '#d8682a', '#ffab5e', '#7d8a92');
      poly('#aebbc4', -21, -17, -9, -19, -9, -16.5, -21, -14.5); poly('#3a4a55', -25, -1, -6, -1, -6, 2, -25, 2);
    },
    () => { // three steel ones and a gauge
      bottle(-33, -24, -9, 12, '#4f7f9c', '#b6dcee', '#e8543f'); bottle(-24, -15, -13, 14, '#4f7f9c', '#b6dcee', '#e8543f'); bottle(-15, -6, -15, 14, '#4f7f9c', '#b6dcee', '#e8543f');
      poly('#dfe9ee', -29, -14, -10, -20, -10, -17.5, -29, -11.5); poly('#223642', -33, -3, -6, -3, -6, 0, -33, 0); poly('#223642', -33, 6, -6, 6, -6, 9, -33, 9);
      dot('#223642', -20, 3, 4); dot('#ffffff', -20, 3, 2.8); poly('#e8543f', -20.5, 3, -19.5, 3, -18.5, 0.8);
    },
    t => { // the deep rig: big black and gold drums with a glowing core
      bottle(-38, -26, -13, 14, '#2b2440', '#574a80', '#ffd65c'); bottle(-16, -5, -17, 16, '#2b2440', '#574a80', '#ffd65c'); bottle(-28, -14, -20, 18, '#3a3058', '#6f60a3', '#ffd65c');
      poly('#ffd65c', -38, -6, -5, -7, -5, -4, -38, -3); poly('#ffd65c', -38, 8, -5, 9, -5, 12, -38, 11);
      const g = 0.5 + 0.5 * Math.sin(t * 3);
      dot('#143c48', -21, 2, 6.5); dot(mix('#2fb9cf', '#b8fbff', g), -21, 2, 5); poly('#ffffff', -23.5, 1, -21, -1.5, -20, 0, -22, 2.5);
      for (const X of [-34, -9]) poly('#7ff0ff', X, 0, X + 3, 0, X + 3, 5, X, 5);
    },
  ];

  // One weapon on its own, wearing one path or none. For the shop.
  function arm(ctx, of, lv, path, plv, t) {
    const keep = { ...FIT }; for (const k in FIT) delete FIT[k]; FIT.bare = true; if (path) FIT[path] = plv; if (path === 'fang') FIT.hand = 0;
    bean(ctx, 0, 0, 0, 1, 0, 0, t, 0, false, 0, 0, of === 'harpoon' ? lv : of === 'net' ? -lv : 0, 1, of === 'trident' ? lv : 0, 1, 0, 2.4);
    for (const k in FIT) delete FIT[k]; Object.assign(FIT, keep);
  }
  const ropes = (ctx, f, r) => { c = ctx; c.save(); c.translate(f.x, f.y); c.globalAlpha = Math.min(1, f.tied * 2); c.strokeStyle = '#ffe9b0'; c.lineWidth = 2; c.beginPath(); for (let i = -2; i <= 2; i++) { const x = i * r * 0.4, h = r * Math.sqrt(1 - (i * 0.4) ** 2) * 0.8; c.moveTo(x - r * 0.2, -h); c.lineTo(x + r * 0.2, h); c.moveTo(x + r * 0.2, -h); c.lineTo(x - r * 0.2, h); } c.stroke(); c.restore(); };
  const FIT = {}; // the special gear he is wearing, set by the game
  // The bean. tilt: which way the head points; aim: which way the knife points.
  function bean(ctx, x, y, tilt, ax, ay, stabT, t, swim, hurt, load = 0, tank = 0, gun = 0, loaded = 1, tri = 0, turn = ax < 0 ? -1 : 1, gunA = Math.atan2(ay, ax), wind = 0, glint = 0, out = false) {
    c = ctx; c.save(); c.translate(x, y); c.scale(1.22, 1.22);
    if (hurt) c.globalAlpha = Math.sin(t * 40) > 0 ? 0.4 : 1;
    const bare = FIT.bare; if (bare) c.globalAlpha = 0; // only what is in his hands, for the shop
    const side = turn < 0 ? -1 : 1;
    c.save(); c.rotate(tilt + Math.sin(t * 13) * 0.16 * load * swim);
    // Turning round: the body never changes shape. The mask slides across the front of it and the
    // tank swings across behind it, so halfway through (turn = 0) he is looking straight at you.
    const k = Math.sin(t * (swim > 0.25 ? 16 + (load > 0.7 ? 10 : load > 0.4 ? 5 : 0) : 6)) * (3 + swim * (5 + load * 4)); // kicks harder under load
    poly('#17657a', -5, 12, 0, 12, -3 + k * 0.6, 27, -11 + k * 0.6, 26); poly('#1f8ba3', 1, 12, 6, 12, 9 - k * 0.6, 27, 1 - k * 0.6, 27); // flippers
    c.save(); c.scale(side * Math.max(0.05, Math.abs(turn)), 1); TANKS[Math.min(4, tank)](t); c.restore();
    if (tank > 1) { c.strokeStyle = '#26343d'; c.lineWidth = 2; c.beginPath(); c.moveTo(-10 * turn, -17); c.quadraticCurveTo(2 * turn, -24, 11 * turn, -12 + 7 * Math.abs(turn)); c.stroke(); } // air hose
    gild = !!FIT.gilt;
    poly('#ff9b52', -8, -10, 0, -17, 8, -12, 1, 0); poly('#ff8a3d', 8, -12, 10, -2, 1, 0); poly('#e8702a', 10, -2, 8, 9, 1, 0); poly('#cf5c1f', 8, 9, 1, 15, 1, 0);
    poly('#d9651f', 1, 15, -7, 11, 1, 0); poly('#f0803a', -7, 11, -9, 1, 1, 0); poly('#ffb273', -9, 1, -8, -10, 1, 0); gild = false;
    c.save(); c.translate(5.5 * turn, 0);
    const near = 0.5 * turn, e1 = 1.3 * turn - 1.9, e2 = 1.3 * turn + 1.9; // the mask is taller on the side nearer you
    poly('#12303d', -6.5, -11.5 - near, 6.5, -11.5 + near, 6.5, -2.5 - near, -6.5, -2.5 + near);
    poly('#bff4ff', -5, -10.2 - near * 0.7, 5, -10.2 + near * 0.7, 5, -3.7 - near * 0.5, -5, -3.7 + near * 0.5); poly('#ecfdff', -5, -10.2 - near * 0.7, 0, -10.2, -3, -3.6, -5, -3.7 + near * 0.5);
    if (out) { // eyes closed
      c.strokeStyle = '#12202c'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(e1 - 1.6, -6.6); c.lineTo(e1 + 1.6, -6.2); c.moveTo(e2 - 1.6, -6.2); c.lineTo(e2 + 1.6, -6.6); c.stroke();
    } else if (load > 0.7) { // eyes screwed shut, cheeks puffed
      c.strokeStyle = '#12202c'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(e1 - 1.9, -8.5); c.lineTo(e1 + 0.4, -6.8); c.lineTo(e1 - 1.9, -5.2); c.moveTo(e2 + 1.9, -8.5); c.lineTo(e2 - 0.4, -6.8); c.lineTo(e2 + 1.9, -5.2); c.stroke();
      poly('#ff5a4a', turn - 2.6, -0.2, turn + 2.6, -0.2, turn + 2.2, 4.6, turn - 2.2, 4.6);
    } else {
      dot('#12202c', e1, -6.5, 1.5); dot('#12202c', e2, -6.4, 1.5);
      if (load > 0.4) { poly('#12202c', e1 - 1.7, -8.6, e1 + 1.3, -9.6, e1 + 1.3, -8.8, e1 - 1.7, -7.9); poly('#12202c', e2 + 1.7, -8.6, e2 - 1.3, -9.6, e2 - 1.3, -8.8, e2 + 1.7, -7.9); }
    }
    c.restore();
    c.restore();
    if (bare) c.globalAlpha = 1;
    if (gun < 0) { // the net gun: a fat barrel with the net folded in its mouth
      const lv = Math.min(4, -gun), col = FIT.silk ? '#ffd65c' : MESH[lv], ok = loaded >= 1, q = loaded < 0 ? 0 : Math.min(1, loaded);
      c.save(); c.rotate(gunA); c.scale(1, Math.cos(gunA) < 0 ? -1 : 1); c.translate(6, 5);
      if (q > 0) { const z = 15 + 11 * q; for (let i = 0; i < 3; i++) poly(ok ? (i % 2 ? shade(col, -0.2) : col) : i % 2 ? '#5d6c74' : '#6f8088', 14, -6 + i * 4, z, -7 + i * 4.4, z + 2, -4.5 + i * 4.4, 14, -2 + i * 4); for (const y of [-7, 0, 7]) dot(ok ? '#ffe45c' : '#8fa5b1', z + 1, y, 2.2); }
      poly('#e8702a', -7, 3, 2, 0, 4, 4, -5, 7); poly('#26343d', -8, -4, 6, -4, 17, -9, 17, 9, 6, 4, -8, 4); poly('#4d6472', -8, -4, 6, -4, 17, -9, 17, -3, 6, -0.5, -8, -0.5); poly('#26343d', -1, 4, 3, 4, 1, 9, -3, 9);
      poly(ok ? col : '#6f8088', 14, -8, 17, -9, 17, 9, 14, 8); for (let i = 1; i < lv; i++) poly(col, -7 + i * 4, -4, -5 + i * 4, -4, -5 + i * 4, 4, -7 + i * 4, 4); // a band for every upgrade
      if (FIT.winch) { const r = FIT.winch > 1 ? 8 : 6.5; dot('#26343d', -3, -8, r); dot('#ff8a3d', -3, -8, r - 1.6); dot('#26343d', -3, -8, r - 4); poly('#e9f4f7', -3, -8, -3 + Math.cos(wind) * (r + 3), -8 + Math.sin(wind) * (r + 3), -3 + Math.cos(wind + 0.4) * (r + 2), -8 + Math.sin(wind + 0.4) * (r + 2)); }
      if (FIT.snare) for (const k of [-1, 1]) for (let i = 0; i < (FIT.snare > 1 ? 2 : 1); i++) { const x = 13 - i * 8; poly('#d5e6ef', x, 7 * k, x + 5, 8 * k, x + 10, 14 * k, x + 5, 17 * k, x + 6, 13 * k, x + 1, 11 * k); } // hooks round the mouth
      if (FIT.silk > 1) for (let i = 0; i < 2; i++) { const a = 0.5 + 0.5 * Math.sin(t * 3 + i * 3); poly('#fff6c9', 8 + i * 9, -13 - a * 2, 9.5 + i * 9, -10, 12 + i * 9, -9, 9.5 + i * 9, -8, 8 + i * 9, -5 + a * 2, 6.5 + i * 9, -8, 4 + i * 9, -9, 6.5 + i * 9, -10); }
      if (glint > 0) { const r = 13 * Math.sin(glint * Math.PI); poly('#ffffff', 27, -r, 28.5, -1.5, 27 + r, 0, 28.5, 1.5, 27, r, 25.5, 1.5, 27 - r, 0, 25.5, -1.5); }
      c.restore(); c.restore(); return;
    }
    if (gun) { // the harpoon gun takes the knife's place
      c.save(); c.rotate(gunA); c.scale(1, Math.cos(gunA) < 0 ? -1 : 1); c.translate(6, 5);
      const tip = GUN[Math.min(4, gun)];
      // loaded: under 0 the spear is out; 0 to 1 it is being pushed home, grey; at 1 it is ready, in colour
      if (FIT.triple) for (const y of FIT.triple > 1 ? [-12, -6.5, 6.5, 12] : [-6.5, 6.5]) { poly('#26343d', -2, y - 1.6, 15, y - 1.6, 15, y + 1.6, -2, y + 1.6); if (loaded >= 1) { c.save(); c.translate(0, y); spear(tip, 26); c.restore(); } }
      if (FIT.storm) { poly('#3fb4d8', 6, -5.5, 9, -5.5, 9, 5, 6, 5); poly('#b8fbff', 13, -5.5, 16, -5.5, 16, 5, 13, 5); } // coils
      if (FIT.heavy) { poly('#26343d', -6, -5, 18, -5, 18, 4.5, -6, 4.5); poly('#8fa5b1', -6, -5, 18, -5, 18, -2.6, -6, -2.6); if (FIT.heavy > 1) for (let i = 1; i < FIT.heavy; i++) { const x = 19 - i * 5.5; poly('#ffd042', x, -5.6, x + 2.4, -5.6, x + 2.4, 5, x, 5); } // a gold band for each fish it goes through
      if (loaded >= 1) { c.save(); c.translate(26, 0); c.scale(1.7, 1.7); spear(tip, 8); c.restore(); } }
      if (FIT.storm && loaded >= 1) for (let i = 0; i < (FIT.storm > 1 ? 6 : 3); i++) jag(26, 0, 26 + Math.cos(t * 5 + i * 2.1) * 11, Math.sin(t * 5 + i * 2.1) * 11, t, 3, i, '#b8fbff', 1.6);
      if (loaded >= 1) { if (!FIT.heavy) spear(tip, 30); } else if (loaded >= 0) spear('#6f8088', 45 - 15 * (Math.floor(loaded * 4) + Math.min(1, loaded * 4 % 1 * 2)) / 4);
      poly('#e8702a', -7, 3, 2, 0, 4, 4, -5, 7); poly('#26343d', -7, -2.5, 17, -2.5, 17, 2, -7, 2); poly('#4d6472', -7, -2.5, 17, -2.5, 17, -0.6, -7, -0.6); poly('#26343d', -1, 2, 3, 2, 1, 7, -3, 7); poly(loaded >= 1 ? tip : '#6f8088', 11, -4, 14, -4, 14, 3, 11, 3);
      dot('#26343d', 3, -4, 4.6); dot('#8fa5b1', 3, -4, 3.2); poly('#26343d', 3, -4, 3 + Math.cos(wind) * 6.5, -4 + Math.sin(wind) * 6.5, 3 + Math.cos(wind + 0.5) * 5.5, -4 + Math.sin(wind + 0.5) * 5.5); // the reel and its handle
      if (glint > 0) { const r = 13 * Math.sin(glint * Math.PI); poly('#ffffff', 27, -r, 28.5, -1.5, 27 + r, 0, 28.5, 1.5, 27, r, 25.5, 1.5, 27 - r, 0, 25.5, -1.5); }
      c.restore(); c.restore(); return;
    }
    const thrust = stabT > 0 ? Math.sin(Math.min(1, stabT) * Math.PI) * 18 : 0;
    c.rotate(Math.atan2(ay, ax)); c.translate(8 + thrust, 2 * turn); c.scale(1, side);
    poly('#e8702a', -9 - thrust * 0.6, -2.5, 2, -3, 2, 3, -9 - thrust * 0.6, 2.5);
    if (tri < 0) { // the pickaxe swings instead of stabbing
      c.rotate(thrust ? -1.1 + thrust / 18 * 1.5 : -0.5); poly('#8a5a34', -6, -1.8, 22, -1.8, 22, 1.8, -6, 1.8); poly('#b98250', -6, -1.8, 22, -1.8, 22, 0, -6, 0); const col = PICK[Math.min(4, -tri - 1)];
      poly(shade(col, -0.3), 18, 0, 24, 0, 23, 9, 14, 19, 17, 8); poly(col, 18, 0, 24, 0, 23, -9, 14, -19, 17, -8); poly('#26343d', 17, -3.4, 25, -3.4, 25, 3.4, 17, 3.4); c.restore(); return;
    }
    if (tri) {
      if (FIT.tide) for (let i = 0; i < (FIT.tide > 1 ? 2 : 1); i++) { const x = 48 + i * 7 + Math.sin(t * 4 - i) * 1.5, h = 15 - i * 3; poly(i ? '#b8fbff' : '#4fd0ee', x - 7, -h, x + 2, -h * 0.5, x + 5, 0, x + 2, h * 0.5, x - 7, h, x - 1, h * 0.45, x + 1, 0, x - 1, -h * 0.45); } // a wave riding on the prongs
      trident(FIT.leech ? '#ff6b81' : PRONG[Math.min(3, tri)]);
      if (FIT.leech) for (let i = 0; i < (FIT.leech > 1 ? 3 : 2); i++) { const x = 8 + i * 6; dot('#b81f3f', x, 0, 3.2); dot('#ff9fb0', x - 0.8, -1, 1.2); } // it drinks
      if (FIT.guard) { const R = 13; poly('#2f7a4d', 12 - R * 0.55, -R * 0.8, 12 + R * 0.55, -R * 0.8, 12 + R, 0, 12 + R * 0.55, R * 0.8, 12 - R * 0.55, R * 0.8, 12 - R, 0); poly('#58b06f', 12 - R * 0.55, -R * 0.8, 12 + R * 0.55, -R * 0.8, 12 + R * 0.4, -1, 12 - R * 0.4, -1); poly('#8fd694', 8, -4, 16, -4, 18, 1, 14, 5, 9, 5, 6, 1); if (FIT.guard > 1) for (const [x, y] of [[12 - R * 0.6, -R], [12 + R * 0.6, -R], [12 - R * 0.6, R], [12 + R * 0.6, R]]) poly('#fff6e0', x - 2.5, y * 0.78, x + 2.5, y * 0.78, x, y * 1.35); } // a turtle's shell to hide behind
      c.restore(); return;
    }
    if (FIT.fang) { // the hands take turns: one goes in while the other is drawn back
      const lead = FIT.hand ? 1 : 0; c.translate(lead ? 0 : -thrust * 1.3, -2);
      c.save(); c.translate(-2 + (lead ? -thrust * 1.3 : thrust * 1.3), 8); c.rotate(lead ? 0.22 : 0.22 * (1 - thrust / 18)); poly('#e8702a', -9, -2.5, 2, -3, 2, 3, -9, 2.5); poly('#5a3320', 1, -2.5, 7, -2.5, 7, 2.5, 1, 2.5); poly('#fff6e0', 7, -4, 19, -3, 25, 2, 7, 0); poly('#d8caa8', 7, 0, 25, 2, 18, 4, 7, 4); if (FIT.fang > 1) poly('#ffd042', 16, -3.2, 19, -3, 25, 2, 18, 4, 15, 4); c.restore(); }
    poly('#5a3320', 1, -2.5, 7, -2.5, 7, 2.5, 1, 2.5);
    if (FIT.sword) { poly('#d9a02c', 6, -7, 9, -7, 9, 7, 6, 7); poly('#f4fbff', 9, -4.5, 37, -3.5, 45, 1, 9, 0); poly('#a9c3cf', 9, 0, 45, 1, 36, 4, 9, 4.5); if (FIT.sword > 1) poly('#7ff0ff', 10, -1, 36, -0.4, 41, 0.8, 10, 0.8); }
    else {
      poly('#f4fbff', 7, -4, 21, -3, 27, 1, 7, 0); poly('#a9c3cf', 7, 0, 27, 1, 20, 3.5, 7, 4);
      if (FIT.saw) for (let i = 0; i < 5; i++) { const x = 8 + i * 3.2; poly(FIT.saw > 1 ? '#ff5a4a' : '#d5e6ef', x, 3.2, x + 3.2, 3.2, x + 0.6, 7.6); poly('#a9c3cf', x, -3.4, x + 3, -3.3, x + 0.6, -6.4); }
      if (FIT.fang > 1) poly('#ffd042', 18, -3.2, 21, -3, 27, 1, 20, 3.5, 17, 3.7);
    }
    c.restore();
  }

  const PICK = ['#b9c6cd', '#d5e6ef', '#ffd042', '#a98bff', '#7ff0ff'];
  const PRONG = ['', '#d5e6ef', '#ffd042', '#7ff0ff'];
  function trident(col) { // long shaft, three barbed prongs
    const lo = shade(col, -0.25);
    poly('#5a3320', -14, -1.6, 24, -1.6, 24, 1.6, -14, 1.6); poly('#8f6748', -14, -1.6, 24, -1.6, 24, -0.2, -14, -0.2);
    poly(lo, 22, -9, 26, -9, 26, 9, 22, 9); poly(col, 22, -9, 26, -9, 26, 0, 22, 0);
    for (const [y, x] of [[-8, 39], [0, 44], [8, 39]]) { poly(col, 25, y - 1.6, x - 7, y - 1.6, x - 8, y - 4, x, y, 25, y); poly(lo, 25, y, x, y, x - 8, y + 4, x - 7, y + 1.6, 25, y + 1.6); }
  }
  const muzzle = (x, y, a) => { const f = Math.cos(a) < 0 ? -1 : 1, X = 28, Y = 5.8 * f; return [x + Math.cos(a) * X - Math.sin(a) * Y, y + Math.sin(a) * X + Math.cos(a) * Y]; };
  const MESH = ['', '#e9dcb8', '#7fe0c0', '#ffc46a', '#c9a2ff'];
  // The net in the water: a web with a weighted rim that opens as it flies, then draws shut round the catch.
  function net(ctx, h, px, py, t) {
    c = ctx; const R = 16 + (S.GEAR.net.wide[h.net] - 16) * h.open, a = h.back ? Math.atan2(h.y - py, h.x - px) : Math.atan2(h.dy, h.dx), n = 10, col = FIT.silk ? '#ffd65c' : MESH[Math.min(4, h.net)], shut = h.back ? 1 : 0;
    const tail = h.back ? R * 1.05 : R * 0.95, bx = h.x - Math.cos(a) * tail, by = h.y - Math.sin(a) * tail, d = Math.hypot(bx - px, by - py);
    c.strokeStyle = '#e9f4f7'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo((px + bx) / 2, (py + by) / 2 + d * (h.back ? 0.03 : 0.1), bx, by); c.stroke();
    c.save(); c.translate(h.x, h.y); c.rotate(a);
    const at = (i, k) => { const q = i / n * 6.283, w = 1 + 0.05 * Math.sin(t * 9 + i * 2.1); return [Math.cos(q) * R * k * w * (shut ? 0.95 : 0.72), Math.sin(q) * R * k * w]; }, al = c.globalAlpha;
    c.globalAlpha = al * 0.16; const rim = []; for (let i = 0; i < n; i++) rim.push(...at(i, 1)); poly(col, ...rim); c.globalAlpha = al;
    c.strokeStyle = col; c.lineWidth = 1.5; c.beginPath();
    for (let i = 0; i < n; i++) { c.moveTo(-tail * (shut ? 1 : 0.95), 0); const [x, y] = at(i, 1); c.quadraticCurveTo(x * 0.2 - R * 0.3, y * 0.75, x, y); }
    for (const k of [0.4, 0.72, 1]) for (let i = 0; i <= n; i++) { const [x, y] = at(i + (k === 0.72 ? 0.5 : 0), k); if (i) c.lineTo(x, y); else c.moveTo(x, y); }
    c.stroke(); for (let i = 0; i < n; i += 2) { const [x, y] = at(i, 1); dot('#26343d', x, y, 3.4); dot('#ffe45c', x, y, 2.2); }
    c.restore();
  }
  const GUN = ['', '#c3d2da', '#ffa05e', '#ffd042', '#c07bff'];
  function spear(tip, x) { // points along +x, its tip at x
    poly('#a9c3cf', x - 28, -1.1, x - 5, -1.1, x - 5, 1.1, x - 28, 1.1);
    poly(tip, x, 0, x - 9, -4.5, x - 6, 0); poly(shade(tip, -0.25), x, 0, x - 6, 0, x - 9, 4.5);
  }
  function shot(ctx, h, px, py, level) { // the flying spear and its line back to him
    c = ctx; c.strokeStyle = '#e9f4f7'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(px, py);
    // Loose on the way out and at the end of its run, then pulled straight, dipping between cranks.
    const d = Math.hypot(h.x - px, h.y - py), slack = !h.back ? 0.1 : Math.max(0.03 + 0.03 * Math.sin(h.crank * 6.283 + 3.14), 0.16 * (1 - h.t / 0.16));
    const a = h.back ? Math.atan2(h.y - py, h.x - px) + 0.07 * Math.sin(h.crank * 6.283) : Math.atan2(h.dy, h.dx), bx = h.x - Math.cos(a) * 26, by = h.y - Math.sin(a) * 26;
    c.quadraticCurveTo((px + bx) / 2, (py + by) / 2 + slack * d, bx, by); c.stroke();
    c.save(); c.translate(h.x, h.y); c.rotate(a); const big = FIT.heavy ? 2 : 1.22; c.scale(big, big); spear(GUN[Math.min(4, level)], 6); c.restore();
  }

  function side(ctx, h, level, px, py) { // each on a thinner line of its own
    c = ctx; const d = Math.hypot(h.x - px, h.y - py), a = h.back ? Math.atan2(h.y - py, h.x - px) : Math.atan2(h.dy, h.dx), bx = h.x - Math.cos(a) * 26, by = h.y - Math.sin(a) * 26, slack = !h.back ? 0.08 : Math.max(0.03, 0.14 * (1 - h.t / 0.16));
    c.strokeStyle = '#cfe3ea'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo((px + bx) / 2, (py + by) / 2 + slack * d, bx, by); c.stroke();
    c.save(); c.translate(h.x, h.y); c.rotate(a); c.scale(1.22, 1.22); spear(GUN[Math.min(4, level)], 6); c.restore(); }
  function tide(ctx, q, t) { // the trident's wave
    c = ctx; c.save(); c.translate(q.x, q.y); c.rotate(Math.atan2(q.uy, q.ux)); const h = 40 + q.gone * 0.28, a = Math.min(1, (250 - q.gone) / 90); for (let i = 0; i < 3; i++) { const x = -i * 13, z = h * (1 - i * 0.17); c.globalAlpha = a * (0.85 - i * 0.26); poly(['#eafcff', '#7ff0ff', '#3fb4d8'][i], x - 24, -z, x + 4, -z * 0.5, x + 13, 0, x + 4, z * 0.5, x - 24, z, x - 4, z * 0.45, x + 3, 0, x - 4, -z * 0.45); } c.restore();
  }

  // The haul, towed on a rope. It swells with the weight and its contents poke out.
  const sackSize = load => 7 + 21 * Math.sqrt(load);
  function sack(ctx, hx, hy, x, y, load, items, t) {
    c = ctx;
    const r = sackSize(load), a = Math.atan2(y - hy, x - hx) - Math.PI / 2;
    c.strokeStyle = '#e9d3a0'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(hx, hy); c.lineTo(x, y); c.stroke();
    c.save(); c.translate(x, y); c.rotate(a);
    const show = items.slice().sort((p, q) => q.value - p.value).slice(0, load > 0.6 ? 3 : load > 0.25 ? 2 : 1);
    show.forEach((it, i) => item(ctx, it, (i - (show.length - 1) / 2) * r * 0.62, 3 - (i % 2) * 3, t));
    const b = Math.sin(t * 5) * load * 1.2, w = r + b, cy = r * 0.95 + 4;
    poly('#8a5f36', -r * 0.45, 4, r * 0.45, 4, w, cy, r * 0.62, cy + r * 0.85, -r * 0.62, cy + r * 0.85, -w, cy);
    poly('#c99557', -r * 0.45, 4, 0, 4, -r * 0.2, cy, -w, cy); poly('#b57d45', 0, 4, r * 0.45, 4, w, cy, -r * 0.2, cy); poly('#a56f3b', -w, cy, -r * 0.2, cy, -r * 0.62, cy + r * 0.85);
    if (load > 0.35) poly('#d9654a', r * 0.12, cy + r * 0.1, r * 0.5, cy + r * 0.05, r * 0.46, cy + r * 0.45, r * 0.08, cy + r * 0.42); // a patch
    poly('#e9d3a0', -r * 0.5, 2, r * 0.5, 2, r * 0.42, 7, -r * 0.42, 7);
    if (load > 0.85) { c.strokeStyle = '#5c3b1e'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-r * 0.7, cy - r * 0.2); c.lineTo(-r * 0.4, cy); c.lineTo(-r * 0.65, cy + r * 0.25); c.stroke(); } // seams going
    c.restore();
  }

  function trophy(ctx, k, x, y, size, t) {
    c = ctx; c.save(); c.translate(x, y); c.scale(size / 20, size / 20);
    if (k === 0) { // still looking at you
      poly('#5a2440', -20, 0, -11, -14, 6, -16, 19, -5, 17, 9, 3, 17, -13, 13); dot('#fff0e0', 0, 0, 14); dot('#f0355f', 0, 0, 11); dot('#ff7d94', -2, -2, 7);
      const w = 2 + Math.sin(t * 1.7) * 0.7; poly('#14060e', 0, -10, w, 0, 0, 10, -w, 0); dot('#ffffff', -5, -5, 2);
    } else if (k === 1) {
      for (let i = 0; i < 12; i++) { const a = i * 0.5236, b = a + 0.5236, m = a + 0.2618, p = (q, n) => [Math.cos(q) * n, Math.sin(q) * n]; poly(i % 2 ? '#d9688a' : '#b84a70', ...p(a, 20), ...p(b, 20), ...p(b, 14), ...p(a, 14)); poly('#fff6e0', ...p(a + 0.06, 15), ...p(b - 0.06, 15), ...p(m, 5.5)); }
    } else if (k === 2) {
      const b = 1 + Math.max(0, Math.sin(t * 4)) * 0.08; c.scale(b, b);
      poly('#3a1a1a', -19, -8, -9, -18, 0, -11, 9, -18, 19, -8, 13, 8, 0, 20, -13, 8); poly('#ff5a1f', -14, -7, -8, -13, 0, -6, 8, -13, 14, -7, 9, 6, 0, 14, -9, 6); poly('#ffd65c', -7, -5, 0, -1, 7, -5, 4, 4, 0, 9, -4, 4);
      poly('#3a1a1a', -2, -8, 1, -1, -3, 5, 0, 13, 2, 4, -1, -1);
    } else if (k === 3) {
      poly('#7fa6b8', -20, 5, -11, 16, 11, 16, 20, 5, 9, 9, -9, 9); poly('#b9d6e0', -20, 5, -9, 9, 0, 9, 0, 16, -11, 16);
      dot('#bfeef5', 0, -3, 13); dot('#eafcff', -1, -4, 10); dot('#ffffff', -4, -8, 4); dot('#8fb8c8', -4, -2, 1.7); dot('#8fb8c8', 4, -2, 1.7); // a face, if you look long enough
    } else if (k === 6) { // the only thing on him that shone
      for (let i = 0; i < 8; i++) { const a = i * 0.785 + Math.sin(t * 1.4 + i) * 0.08; poly(i % 2 ? '#1e2440' : '#2c3560', Math.cos(a - 0.3) * 11, Math.sin(a - 0.3) * 11, Math.cos(a + 0.25) * 21, Math.sin(a + 0.25) * 21, Math.cos(a + 0.3) * 11, Math.sin(a + 0.3) * 11); }
      dot('#0b0d18', 0, 0, 13); poly('#ffe07a', -10, -5, 1, -12, 11, -3, 4, 1); poly('#c9952c', -10, -5, 4, 1, 8, 11, -4, 5); poly('#fff6c9', -10, -5, 1, -12, 0, -4); dot('#ffffff', -3, -7, 1.6 + Math.sin(t * 5) * 0.5);
    } else if (k === 4) {
      for (let i = 0; i < 9; i++) { const a = i * 0.698 + 0.2, b = a + 0.62, q = 19 - i * 0.5, X = Math.cos, Y = Math.sin; poly(i % 2 ? '#1f5f6b' : '#2f8a90', X(a) * q, Y(a) * q, X(b) * q, Y(b) * q, X(b) * 12.5, Y(b) * 12.5, X(a) * 12.5, Y(a) * 12.5); } // a coil of its hide, still charged
      dot('#ffe45c', 0, 0, 9.5 + Math.sin(t * 7) * 0.6); dot('#fffbe0', -1, -1, 5.5);
      poly('#ffffff', 2, -16, -7, 2, -1, 1, -3, 15, 8, -4, 1, -3); poly('#8ff6ff', 2, -16, -7, 2, -4, 1, 2, -10);
    } else {
      for (let i = 0; i < 7; i++) { const a = i * 0.898 - 1.57, X = Math.cos, Y = Math.sin; poly(i % 2 ? '#d9e6e0' : '#ffffff', X(a - 0.2) * 13, Y(a - 0.2) * 13, X(a) * 20, Y(a) * 20, X(a + 0.2) * 13, Y(a + 0.2) * 13); } // a necklace of teeth, and the one that did the thinking
      dot('#8a1f2c', 0, 0, 14); dot('#c93a3a', -1, -1, 11.5); poly('#ffd23f', -8, -9, 8, -9, 5, 1, 0, 12, -5, 1); poly('#fff0a0', -8, -9, 0, -9, -1, 9, -5, 1); dot('#ffffff', -3, -5, 1.8 + Math.sin(t * 3) * 0.5);
    }
    c.restore();
  }
  function boat(ctx, x, t, won, golden) {
    c = ctx; gild = !!golden; c.save(); c.translate(x, 2 + Math.sin(t * 1.3) * 2.5); c.rotate(Math.sin(t * 0.9) * 0.02);
    poly('#8a4a2a', -3, -92, 2, -92, 2, -20, -3, -20); poly('#ff6b4a', 2, -92, 40, -80, 2, -68); poly('#d94f33', 2, -80, 40, -80, 2, -68);
    poly('#fff8e8', -52, -20, -46, -54, -10, -54, -8, -20); poly('#e3d8bd', -20, -20, -18, -54, -10, -54, -8, -20); poly('#58c4d6', -44, -46, -24, -46, -24, -32, -46, -32); poly('#ff6b4a', -56, -54, -6, -54, -10, -62, -50, -62);
    poly('#ffffff', -84, -22, 92, -26, 86, -14, -80, -14); poly('#e8543f', -80, -14, 86, -14, 60, 16, -58, 16); poly('#b93a2f', -72, 2, 74, 2, 60, 16, -58, 16); gild = false;
    if (golden) for (let i = 0; i < 6; i++) { const a = Math.max(0, Math.sin(t * 1.7 + i * 2.3)), X = [-70, -34, 0, 34, 66, 20][i], Y = [-18, -56, -84, -24, -19, -76][i], q = 9 * a; if (a > 0.2) poly('#fffbe0', X, Y - q, X + q * 0.2, Y - q * 0.2, X + q, Y, X + q * 0.2, Y + q * 0.2, X, Y + q, X - q * 0.2, Y + q * 0.2, X - q, Y, X - q * 0.2, Y - q * 0.2); }
    if (won) { // hung along the side like shields, in the order you meet them
      const have = won.map((n, k) => n ? k : -1).filter(k => k >= 0);
      have.forEach((k, i) => { const X = 1 + (i - (have.length - 1) / 2) * 23; dot('#7a4a12', X, 1.6, 10.6); dot('#ffd65c', X, 0, 10.6); dot('#20404e', X, 0, 8.8); trophy(ctx, k, X, 0, 7.6, t); c = ctx; });
    }
    c.restore();
  }

  function bolt(ctx, b, t) { // a glowing shot, with a tail showing where it came from
    if (b.rock) {
      c = ctx; c.save(); c.translate(b.x + (b.wait > 0 ? Math.sin(t * 50 + b.seed * 9) * 2 : 0), b.y); c.rotate(b.seed * 6 + (b.wait > 0 ? 0 : b.t * 3)); const r = b.r * 1.15;
      poly('#6a4a63', -r, 2, -r * 0.5, -r * 0.9, r * 0.6, -r * 0.8, r, r * 0.2, r * 0.3, r, -r * 0.6, r * 0.8); poly('#a5809a', -r, 2, -r * 0.5, -r * 0.9, r * 0.6, -r * 0.8, 0, 0); poly('#4a3047', r, r * 0.2, r * 0.3, r, -r * 0.6, r * 0.8, 0, 0);
      c.restore(); return;
    }
    if (b.gem) { // Sir Shard's crystal. Gold once it is yours
      c = ctx; c.save(); c.translate(b.x, b.y); const r = b.r, A1 = b.back ? '#fff3b0' : '#d8f6ff', B1 = b.back ? '#ffc02e' : '#8f7bff'; c.globalAlpha = 0.3; dot(B1, 0, 0, r * 1.9 + Math.sin(t * 12) * 2); c.globalAlpha = 1; c.rotate(Math.atan2(b.vy, b.vx)); poly(B1, r * 1.7, 0, 0, r, -r * 1.3, 0); poly(A1, r * 1.7, 0, 0, -r, -r * 1.3, 0); poly('#ffffff', r * 1.7, 0, 0, -r, 0, -r * 0.2); c.restore(); return;
    }
    if (b.acid) { c = ctx; const k = b.wait > 0 ? 0.6 : 1; dot('#6fae1e', b.x, b.y, 8 * k); poly('#d8ff5a', b.x - 5 * k, b.y - 2, b.x, b.y - 15 * k, b.x + 5 * k, b.y - 2); dot('#d8ff5a', b.x - 1, b.y, 5 * k); return; }
    if (b.seek) { c = ctx; const r = b.r; c.globalAlpha = 0.35; dot('#38d6ff', b.x, b.y, r * 1.9); c.globalAlpha = 1; for (let i = 0; i < 4; i++) { const a = i * 1.571 + t * 5; jag(b.x, b.y, b.x + Math.cos(a) * r * 2.1, b.y + Math.sin(a) * r * 2.1, t, 5, i, '#b8fbff', 2.2); } dot('#7ff4ff', b.x, b.y, r); dot('#ffffff', b.x, b.y, r * 0.6); return; }
    c = ctx; const [lo, mid] = b.by === 'Madame Zap' ? ['#ff4fae', '#ffd0ec'] : b.by === 'The Pale Widow' ? ['#5fd0e8', '#eafcff'] : b.by === 'Mother Thorn' ? ['#8fd12a', '#f0ffb0'] : ['#ff7a1f', '#ffe08a'], v = Math.hypot(b.vx, b.vy) || 1, x = b.vx / v, y = b.vy / v, r = b.r + Math.sin(t * 18 + b.x) * 1;
    poly(lo, b.x - x * 26, b.y - y * 26, b.x - y * r * 0.8, b.y + x * r * 0.8, b.x + y * r * 0.8, b.y - x * r * 0.8);
    dot(lo, b.x, b.y, r); dot(mid, b.x, b.y, r * 0.62);
  }
  // The diving bell on its cable. open: how far the door has swung. rider: draws whoever is inside.
  function bell(ctx, x, y, t, open = 1, rider = null, top = y - 900) { // top: where its rope comes from, or as much of that as can be seen
    c = ctx; const hang = x + Math.sin(t * 0.9) * 1.2; if (top < y - 60) poly('#26343d', hang - 2, top, hang + 2, top, hang + 2, y - 60, hang - 2, y - 60);
    c.save(); c.translate(x, y); c.rotate(Math.sin(t * 0.9) * 0.02); c.scale(1.35, 1.35);
    poly('#7d8a92', -7, -50, 7, -50, 7, -38, -7, -38);
    poly('#b98a1e', -14, -40, 14, -40, 30, -14, 36, 26, -36, 26, -30, -14); poly('#ffd65c', -14, -40, 0, -40, -6, 26, -36, 26, -30, -14); poly('#e0ae32', 0, -40, 14, -40, 20, -14, 12, 26, -6, 26);
    poly('#7a5a12', -40, 24, 40, 24, 36, 33, -36, 33); poly('#7a5a12', -18, -26, 18, -26, 18, 24, -18, 24);
    poly('#12303c', -15, -23, 15, -23, 15, 23, -15, 23); poly('#1f5160', -15, -23, 15, -23, 8, -12, -8, -12); dot('#ffe9a8', 0, -18, 3); // a lamp in the roof
    if (rider) { c.save(); c.beginPath(); c.rect(-15, -23, 30, 46); c.clip(); c.scale(0.62, 0.62); rider(ctx); c.restore(); c = ctx; }
    const a = open * 2.3, e = 15 - 30 * Math.cos(a), s = Math.sin(a) * 4, m = (15 + e) / 2, w = Math.abs(15 - e) / 30; // hinged on the right
    c.fillStyle = Math.cos(a) > 0 ? '#c8962a' : '#9a7220'; c.beginPath(); c.moveTo(15, -23); c.lineTo(e, -23 - s); c.lineTo(e, 23 + s); c.lineTo(15, 23); c.closePath(); c.ellipse(m, -3, 11 * w, 11, 0, 0, 7); c.fill('evenodd');
    c.globalAlpha = 0.28; c.fillStyle = '#bff4ff'; c.beginPath(); c.ellipse(m, -3, 11 * w, 11, 0, 0, 7); c.fill(); c.globalAlpha = 1;
    c.strokeStyle = '#7a5a12'; c.lineWidth = 2.5; c.beginPath(); c.ellipse(m, -3, 11 * w, 11, 0, 0, 7); c.stroke(); if (open < 0.3) poly('#ffffff', -7, -6, -1, -12, 2, -11, -6, -2);
    c.restore();
  }
  function hole(ctx, x, y, t) { // the way further down
    c = ctx; c.fillStyle = '#7ff0ff'; c.globalAlpha = 0.35 + Math.sin(t * 3) * 0.12; c.beginPath(); c.ellipse(x, y + 12, 78, 24, 0, 0, 7); c.fill(); c.globalAlpha = 1;
    c.fillStyle = '#020308'; c.beginPath(); c.ellipse(x, y + 13, 62, 17, 0, 0, 7); c.fill();
    for (let i = 0; i < 3; i++) { const k = (t * 0.6 + i / 3) % 1; c.globalAlpha = 1 - k; poly('#7ff0ff', x - 13, y - 58 + k * 40, x + 13, y - 58 + k * 40, x, y - 44 + k * 40); } c.globalAlpha = 1;
  }

  // Hide colours, light to dark, and the eye: the Gulper, then one set for each abyss look.
  const HIDES = [['#7d3357', '#5d2342', '#46182f', '#300f21', '#96446c', '#e0355c'], ['#b5502a', '#87351c', '#5f2214', '#3c140c', '#e07a3a', '#ffb03a'], ['#a9c4cc', '#7f9ca8', '#5a7684', '#3c5360', '#d8ecee', '#7ff0ff'], ['#6b62d0', '#4a43a4', '#353078', '#221e54', '#a7c4ff', '#ff6fd0'], ['#3f7a4a', '#2c5a38', '#1f4229', '#13291b', '#79b84e', '#ff5a5a']];
  // The Ringworm: rings of flesh from wall to wall, drawn tail first, and a mouth as wide as the passage.
  function worm(ctx, b, t) {
    if (b.st === 'sleep') return;
    c = ctx; c.save();
    if (b.st === 'dead') c.globalAlpha = Math.max(0, Math.min(1, 1.8 - b.t * 0.6));
    else if (b.flash > 0) c.globalAlpha = 0.8;
    // A glint runs forward along the ridges as the worm tenses for a bite.
    const squeeze = effects && b.st === 'wind' ? Math.min(1, b.t / 0.7) : 0;
    const step = 42, n = Math.floor(Math.max(0, b.len - 50) / step), at = [];
    for (let i = 0; i <= n; i++) {
      const back = 50 + i * step, left = b.len - back, thin = Math.min(1, 0.16 + left / 420), R = 87 * thin * (1 + 0.045 * Math.sin(t * 5 - i * 0.8));
      const k = b.u - b.w * back, o = S.track(k, R), m = S.track(k, R * 0.25), q = S.track(k, -R * 0.45), e = S.track(k, -R);
      at.push([o, m, q, e]);
    }
    const skin = [['#d98a72', '#b9604f', '#8a3f40'], ['#c9755f', '#a65046', '#793439']];
    for (let i = n - 1; i >= 0; i--) {
      const a = at[i], z = at[i + 1], S1 = skin[i % 2];
      for (let j = 0; j < 3; j++) poly(S1[j], a[j].x, a[j].y, a[j + 1].x, a[j + 1].y, z[j + 1].x, z[j + 1].y, z[j].x, z[j].y);
      if (effects && b.st !== 'dead') {
        const wave = Math.sin(i * 0.65 + t * 4), lit = squeeze && i < 9 ? Math.max(0, 1 - Math.abs(i - 8 * (1 - squeeze)) / 3) : 0;
        const alpha = c.globalAlpha; c.globalAlpha *= 0.15 + 0.12 * wave + 0.6 * lit;
        poly(lit ? '#ffd18a' : '#ffe2cf', a[0].x, a[0].y, z[0].x, z[0].y, a[1].x, a[1].y);
        c.globalAlpha = alpha;
      }
      c.strokeStyle = '#5a2630'; c.lineWidth = 3; c.beginPath(); c.moveTo(a[0].x, a[0].y); c.quadraticCurveTo(a[1].x + (a[1].x - z[1].x) * 0.35, a[1].y + (a[1].y - z[1].y) * 0.35, a[3].x, a[3].y); c.stroke();
    }
    c.translate(b.x, b.y); c.rotate(b.ang); if (Math.cos(b.ang) < 0) c.scale(1, -1);
    if (b.st === 'wind') c.translate(Math.sin(t * 60) * 3, 0);
    const o = Math.max(0, Math.min(1, b.gape)), X = 66 - 34 * o, Y = 8 + 76 * o, hot = b.st === 'stun' || b.st === 'wind';
    poly('#2a0713', -52, -84, X, -Y, X + 4, 0, X, Y, -52, 84); // the way in
    if (o > 0.25) { dot('#7a1626', -14, 0, 44 * o); dot(hot ? '#ff9a3d' : '#d8432f', -20, 0, 27 * o); dot(hot ? '#ffe45c' : '#ff8a5c', -24, 0, 13 * o); }
    for (const v of [-1, 1]) {
      poly('#b9604f', -56, 88 * v, -8, 92 * v, X, Y * v, X - 26, (Y * 0.86) * v, -34, (20 + 34 * o) * v, -56, 40 * v); // jaws
      poly(v < 0 ? '#e39a80' : '#8a3f40', -56, 88 * v, -8, 92 * v, X, Y * v, -20, 74 * v);
      for (let i = 0; i < 5; i++) { // teeth, longest at the lips
        const u = i / 5, x = X - 6 - u * 62, y = (Y - 3) * (1 - u) + (28 + 34 * o) * u, L = (24 - i * 2.6) * (0.55 + 0.45 * o);
        poly(v < 0 ? '#fbf1d6' : '#dccba4', x + 6, y * v, x - 8, (y - 1) * v, x - 5, (y - L) * v);
      }
      for (const [x, y] of [[-40, 70], [-24, 78], [-6, 80]]) dot('#1a0509', x, y * v, 3.4); // rows of tiny blind eyes
    }
    if (hot && b.st === 'stun') { c.strokeStyle = '#ffe45c'; c.lineWidth = 3; c.beginPath(); c.arc(-20, 0, 40 + Math.sin(t * 9) * 5, 0, 7); c.stroke(); }
    c.restore();
  }
  function mine(ctx, m, t) { // a spiked urchin, opening as it grows in
    c = ctx; c.save(); c.translate(m.x, m.y); c.rotate(m.seed * 6 + Math.sin(t * 0.9 + m.seed * 9) * 0.3);
    const k = Math.min(1, m.t / 0.7); c.scale(k, k);
    for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283, R = m.r * (i % 2 ? 1.25 : 1.05); poly(i % 2 ? '#6a4bb0' : '#8a68d6', Math.cos(a - 0.24) * 10, Math.sin(a - 0.24) * 10, Math.cos(a) * R, Math.sin(a) * R, Math.cos(a + 0.24) * 10, Math.sin(a + 0.24) * 10); }
    dot('#3b2670', 0, 0, 11.5); poly('#5a3fa0', -8, -6, 2, -11, 6, -3, -3, 2); dot('#ff7d9a', 1, 2, 3.2);
    c.restore();
  }

  // Cinderjaw: a squid of black glass over fire. Every colour slides to grey as it freezes, and back.
  const FIRE = { a: '#7a4350', b: '#572d3b', c: '#371b28', d: '#9c5c5e', glow: '#ff7a1f', hot: '#ffd65c', plate: '#1d1a26', edge: '#4a4560', eye: '#ffe45c' };
  const COLD = { a: '#8498a4', b: '#667a87', c: '#4a5b68', d: '#a9bcc6', glow: '#3d4c58', hot: '#7f929e', plate: '#56646f', edge: '#8c9ca7', eye: '#5d6d78' };
  function squid(ctx, b, t) {
    if (!b.arms || b.under) return;
    c = ctx; c.save(); if (b.phase === 2) { c.beginPath(); c.rect(-999, -999, W * T + 2000, S.ARENA.y1 * T + 1003); c.clip(); } // the lava hides the rest
    const ice = b.ice || 0, dead = b.st === 'dead', pal = {}; for (const k in FIRE) pal[k] = dead ? mix(FIRE[k], '#2a2530', 0.5) : ice ? mix(FIRE[k], COLD[k], ice) : FIRE[k];
    if (dead) c.globalAlpha = Math.max(0, Math.min(1, 1.8 - b.t * 0.4));
    if (b.st === 'heat' || b.st === 'swell') c.translate(Math.sin(t * 70) * 3 * (1 - ice), 0);
    else if (b.st === 'stone' && b.flash > 0) c.translate(Math.sin(t * 90) * 1.5, 0);
    const live = !ice && !dead;
    if (effects && live) for (const arm of b.arms) {
      if (arm.st === 'rear' && arm.gx !== undefined) ripple(arm.gx, arm.gy, 43, Math.max(0, 1 - arm.t / 0.72), '#ff9aa6');
      if (arm.st === 'stuck') ripple(arm.gx, arm.gy, 98, arm.t * 2);
    }
    // Arms, back ones first. The two long ones end in clubs, like a real squid's.
    for (const i of [0, 7, 2, 5, 1, 6, 3, 4]) {
      const q = S.limb(b, i, 17), arm = b.arms[i], hot = arm.st !== 'idle' || arm.hub > 0.5, back = i % 2 === 0, L = [], R = [], club = i === 1 || i === 6;
      q.forEach((p, k) => {
        const m = q[Math.min(16, k + 1)], n = q[Math.max(0, k - 1)], l = Math.hypot(m.x - n.x, m.y - n.y) || 1, w = p.r * (club && k > 12 ? 1.9 - Math.abs(k - 14) * 0.3 : 1) * (k === 16 ? 0.3 : 1);
        L.push([p.x + (m.y - n.y) / l * w, p.y - (m.x - n.x) / l * w]); R.push([p.x - (m.y - n.y) / l * w, p.y + (m.x - n.x) / l * w]);
      });
      if (hot && live) { c.strokeStyle = arm.st === 'stuck' ? '#ffe45c' : '#ff9a3d'; c.globalAlpha = arm.st === 'rear' ? 0.35 + 0.35 * Math.sin(t * 26) : 0.5; c.lineWidth = 34; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(q[4].x, q[4].y); for (let k = 5; k < 17; k++) c.lineTo(q[k].x, q[k].y); c.stroke(); c.globalAlpha = 1; }
      for (let k = 0; k < 16; k++) {
        const M = [(L[k][0] + R[k][0]) / 2, (L[k][1] + R[k][1]) / 2], N = [(L[k + 1][0] + R[k + 1][0]) / 2, (L[k + 1][1] + R[k + 1][1]) / 2], o = k % 2;
        poly(back ? (o ? pal.b : pal.c) : (o ? pal.a : pal.b), ...L[k], ...L[k + 1], ...N, ...M); poly(back ? pal.c : (o ? pal.b : pal.c), ...M, ...N, ...R[k + 1], ...R[k]);
        if (k > 2 && o) dot(k > 9 ? pal.hot : pal.glow, (M[0] + R[k][0]) / 2, (M[1] + R[k][1]) / 2, q[k].r * (effects && live ? 0.36 + 0.1 * Math.sin(b.clock * 5 - k * 0.64 + i) : 0.34)); // suckers, full of fire
      }
    }
    const pulse = ice ? 0 : Math.sin(b.clock * 4.4), dash = b.st === 'jet' || b.st === 'erupt' ? 0.16 : b.st === 'aim' ? -0.1 : 0;
    c.translate(b.x, b.y); c.rotate(b.ang + Math.PI / 2); c.scale(1 - dash * 0.6 - pulse * 0.025, 1 + dash + pulse * 0.03);
    if (b.flash > 0 && b.st !== 'stone') c.globalAlpha *= 0.8;
    const f = ice ? 0 : pulse * 9 + (effects && live ? 5 * Math.sin(b.clock * 4.4 - 1.3) - dash * 46 : 0);
    for (const v of [-1, 1]) { // fins, beating
      poly(v < 0 ? pal.a : pal.b, 0, -122, 46 * v, -112 + f, 78 * v, -74 + f * 1.6, 34 * v, -58); poly(v < 0 ? pal.d : pal.a, 0, -122, 46 * v, -112 + f, 30 * v, -80);
      poly(pal.glow, 40 * v, -82 + f * 0.7, 74 * v, -75 + f * 1.6, 38 * v, -74 + f * 0.6);
    }
    poly(pal.b, 0, -132, 34, -84, 50, -30, 44, 18, 0, 34); poly(pal.a, 0, -132, -34, -84, -50, -30, -44, 18, 0, 34); poly(pal.d, 0, -132, -34, -84, -50, -30, -24, -50); poly(pal.c, 50, -30, 44, 18, 0, 34, 22, -16);
    // Fire shows through the cracks, and more of it with every shell it loses.
    const lost = b.phase || 0, beat = live ? 1 + 0.12 * Math.sin(t * (4 + lost * 3)) : 1;
    if (lost > 1 || dead) { poly(pal.c, -26, -52, 0, -72, 26, -50, 22, -12, 0, 4, -23, -14); dot(pal.glow, 0, -32, 23 * beat); dot(pal.hot, 0, -32, 14 * beat); poly(ice ? pal.d : '#fff6c9', -5, -42, 4, -40, 1, -29, -6, -31); }
    for (const w of [[-30, -76, -20, -58, -27, -40, -15, -24, -24, -8], [12, -100, 20, -78, 10, -62, 24, -44, 14, -24, 27, -6]]) { c.strokeStyle = pal.glow; c.lineWidth = 5; c.lineJoin = 'miter'; c.beginPath(); c.moveTo(w[0], w[1]); for (let k = 2; k < w.length; k += 2) c.lineTo(w[k], w[k + 1]); c.stroke(); c.strokeStyle = pal.hot; c.lineWidth = 2; c.stroke(); }
    const plate = (...q) => { poly(pal.plate, ...q); poly(pal.edge, q[0], q[1], q[2], q[3], q[2] * 0.86, q[3] + 7, q[0] * 0.86, q[1] + 7); };
    if (lost < 2) { plate(-47, -34, -14, -44, -10, -8, -45, 8); plate(14, -44, 47, -34, 45, 8, 10, -8); }
    if (lost < 1) { plate(-31, -82, 31, -82, 40, -52, 0, -44, -40, -52); plate(-14, -114, 14, -114, 26, -88, 0, -82, -26, -88); }
    // Head, brow and those eyes.
    poly(pal.a, -42, 16, 0, 26, 0, 58, -30, 54); poly(pal.b, 42, 16, 0, 26, 0, 58, 30, 54);
    const wide = b.st === 'aim' || b.st === 'jet' || b.st === 'erupt' ? 1.25 : 1, side = Math.cos(b.ang + Math.PI / 2) * (b.dir || 1) * 3;
    for (const v of [-1, 1]) {
      dot(pal.c, 24 * v, 30, 16); dot(pal.eye, 24 * v, 30, 12.5); if (live) dot('#fff6c9', 21 * v, 27, 4);
      if (!dead) poly(ice > 0.5 ? pal.c : '#1a0a10', 24 * v + side, 30 - 10 * wide, 24 * v + 4.5 + side, 30, 24 * v + side, 30 + 10 * wide, 24 * v - 4.5 + side, 30);
      poly(pal.plate, 8 * v, 24, 42 * v, 10, 44 * v, 19, 10 * v, 31);
    }
    poly(pal.plate, -10, 46, 10, 46, 6, 58, 0, 70, -6, 58); poly(pal.edge, -10, 46, 0, 46, 0, 70, -6, 58); // the beak
    if (ice > 0.3) { // stone, with treasure in it, cracking as you dig
      c.globalAlpha = Math.min(1, ice * 1.3);
      [[-28, -62, 3], [22, -70, 2], [-34, -14, 2], [30, -14, 3], [2, -96, 2], [0, 8, 2]].forEach(([x, y, k], i) => { if (i < (b.gem || 0) / 2) return; const [lo, mid, hi] = ORE[k]; poly(lo, x - 8, y, x - 2, y - 8, x + 7, y - 4, x + 8, y + 5, x - 2, y + 8); poly(mid, x - 8, y, x - 2, y - 8, x + 7, y - 4, x, y + 1); poly(hi, x - 2, y - 8, x + 3, y - 5, x - 2, y - 1); });
      const deep = 1 - (b.hp / b.maxHp * 3 - (2 - lost)); // how far through this shell you are
      c.strokeStyle = b.st === 'heat' ? '#ffb03a' : '#222c35'; c.lineWidth = 3;
      [[0, -120, 6, -92, -8, -70, 4, -48], [-46, -24, -28, -30, -18, -14, -4, -22], [44, -6, 26, -18, 16, -2, 2, -10], [-38, 14, -20, 2, -10, 16, 6, 8], [34, -80, 18, -66, 26, -48, 8, -36]].forEach((w, i) => { if (deep * 5 < i && b.st !== 'heat') return; c.beginPath(); c.moveTo(w[0], w[1]); for (let k = 2; k < 8; k += 2) c.lineTo(w[k], w[k + 1]); c.stroke(); });
    }
    c.restore();
  }
  // One arm, sent up a tunnel after you. path runs from you to the way out; k is how much of it has arrived.
  function reach(ctx, path, from, k, t) {
    c = ctx; const q = path.filter((p, i) => i % 3 === 0 && p.y < S.ARENA.y0 * T + 40).concat(from).reverse(); if (q.length < 2) q.push(path[0]); // you may be right at the mouth of it
    const n = Math.max(2, Math.ceil(q.length * k)); c.lineCap = c.lineJoin = 'round';
    for (const [col, w] of [['#2a1520', 27], ['#5b3442', 20], ['#ff7a1f', 5]]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(q[0].x, q[0].y); for (let i = 1; i < n; i++) { const m = q[i], e = q[i + 1] && i + 1 < n ? { x: (m.x + q[i + 1].x) / 2, y: (m.y + q[i + 1].y) / 2 } : m; c.quadraticCurveTo(m.x + Math.sin(t * 7 - i * 1.6) * 7, m.y + Math.cos(t * 6 - i * 1.6) * 5, e.x, e.y); } c.stroke(); }
    c.lineCap = 'butt'; c.lineJoin = 'miter';
  }
  // A column of icy water. down: it falls from the roof instead of blowing up out of the floor.
  function geyser(ctx, col, y0, y1, down, t) {
    c = ctx; const x = col.x, on = col.on, k = Math.min(1, on ? (col.t - col.wait) * 3 : col.t / col.wait), end = Math.min(1, (col.life - col.t) * 2), from = down ? y0 : y1, dir = down ? 1 : -1, len = (y1 - y0) * (on ? k : 0.12 * k), w = 34 * (on ? end : 0.7);
    c.save();
    for (let i = -2; i <= 2; i++) poly(i % 2 ? '#8fb8c8' : '#b9dbe4', x + i * 15 - 10, from, x + i * 15 + 10, from, x + i * 15 + 2, from + dir * (i % 2 ? 10 : 16)); // frost round the vent
    if (len > 4) {
      c.beginPath(); c.moveTo(x - w * 0.6, from); for (let j = 0; j <= 14; j++) c.lineTo(x - w * (0.75 + 0.25 * j / 14) + Math.sin(j * 1.4 - t * 9) * 4, from + dir * len * j / 14); for (let j = 14; j >= 0; j--) c.lineTo(x + w * (0.75 + 0.25 * j / 14) + Math.sin(j * 1.7 - t * 9) * 4, from + dir * len * j / 14); c.closePath(); c.fillStyle = '#7fd8f0'; c.globalAlpha = 0.42; c.fill(); c.clip();
      for (let i = 0; i < 26; i++) { const u = (hash(i, 3, 5) + t * (0.7 + hash(i, 1, 9) * 0.7)) % 1, X = x + (hash(i, 7, 2) - 0.5) * w * 1.7, Y = from + dir * u * (y1 - y0), s = 14 + hash(i, 2, 2) * 34; c.globalAlpha = 0.55; poly(i % 3 ? '#c9f4ff' : '#ffffff', X, Y - s, X + 4, Y, X, Y + s * 0.4, X - 4, Y); }
    }
    c.restore(); c.globalAlpha = 1;
  }
  function lava(ctx, x0, x1, y, bottom, t, b) {
    c = ctx; const N = 34, lift = x => Math.sin(x * 0.021 + t * 1.3) * 4 + Math.sin(x * 0.047 - t * 2.1) * 3 - (b.st === 'swell' || b.st === 'stalk' ? Math.exp(-(((x - b.x) / 62) ** 2)) * (b.st === 'swell' ? 26 + 5 * Math.sin(t * 40) : 9) : 0);
    const band = (col, dy) => { c.fillStyle = col; c.beginPath(); c.moveTo(x0, bottom); for (let i = 0; i <= N; i++) { const x = x0 + (x1 - x0) * i / N; c.lineTo(x, Math.min(bottom, y + dy + lift(x))); } c.lineTo(x1, bottom); c.fill(); };
    band('#ffe08a', 0); band('#ff9a2e', 5); band('#f0601c', 20); band('#b8340f', 52); band('#7a1c0c', 110);
    for (let i = 0; i < 15; i++) { const x = x0 + ((hash(i, 4, 4) + t * 0.006 * (i % 2 ? 1 : -1) + 9) % 1) * (x1 - x0), w = 16 + hash(i, 5, 5) * 26, Y = y + 8 + lift(x); if (Y < bottom - 12) { poly('#4a1a14', x - w, Y, x - w * 0.4, Y - 5, x + w * 0.6, Y - 4, x + w, Y + 2, x + w * 0.2, Y + 8); poly('#7a3020', x - w, Y, x - w * 0.4, Y - 5, x + w * 0.6, Y - 4, x, Y + 1); } }
    for (let i = 0; i < 9; i++) { const u = (t * 0.5 + hash(i, 8, 1)) % 1, x = x0 + hash(i, 6, 3) * (x1 - x0); c.globalAlpha = 1 - u; dot('#ffd65c', x, y - 4 - u * 46, 3.5 * (1 - u) + 1); } c.globalAlpha = 1;
    if (b.st === 'swell' || b.st === 'stalk') { c.globalAlpha = b.st === 'swell' ? 0.95 : 0.55; for (const v of [-1, 1]) dot('#fff6c9', b.x + 24 * v, y + (b.st === 'swell' ? 10 : 34), 8); c.globalAlpha = 1; } // two eyes, coming up
  }

  // Gravebelly. see: how far his side has faded to show what is in there. He is drawn in slices, so his
  // tail can swim; the cavity is painted first and his skin goes over it, with a window that opens.
  const PALE = ['#eaf4f6', '#c6d8de', '#9db4be', '#6f8896', '#4b6270'];
  const sheet = document.createElement('canvas');
  function whale(ctx, b, t, see) {
    if (b.jaw === undefined || b.st === 'sleep') return;
    const w = b.dir > 0 ? 1 : -1, dead = b.st === 'dead', gone = dead ? Math.max(0, Math.min(1, 1.9 - b.t * 0.42)) : 1;
    // Through stone he is only a pale shape. In the open he is all there.
    const X0 = S.ARENA.x0 * T, X1 = S.ARENA.x1 * T, zone = (x, y, W1, H1, a) => { // see-through parts are painted solid on a spare sheet first, so no seams show
      const clear = a * gone < 0.99, q = clear ? sheet.getContext('2d') : ctx, z = ctx.canvas;
      if (clear) { if (sheet.width !== z.width || sheet.height !== z.height) { sheet.width = z.width; sheet.height = z.height; } q.setTransform(1, 0, 0, 1, 0, 0); q.globalAlpha = 1; q.clearRect(0, 0, sheet.width, sheet.height); q.setTransform(ctx.getTransform()); }
      q.save(); q.beginPath(); q.rect(x, y, W1, H1); q.clip(); hulk(q, b, t, see, w, dead); q.restore();
      if (clear) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a * gone; ctx.drawImage(sheet, 0, 0); ctx.restore(); }
    };
    if (b.x - 620 < X0) zone(b.x - 700, b.y - 400, X0 - b.x + 700, 800, 0.34 * S.veiled(b));
    if (b.x + 620 > X1) zone(X1, b.y - 400, b.x + 700 - X1, 800, 0.34 * S.veiled(b));
    zone(X0, b.y - 500, X1 - X0, 1000, 1);
  }
  const VAULT = (() => { const a = [], z = []; for (let x = S.WHALE.back; x <= 334; x += 15) { const [m, n] = S.cavity(x); a.push([x, m]); z.unshift([x, n]); } return a.concat(z); })();
  const vault = grow => { c.moveTo(VAULT[0][0] - grow, VAULT[0][1]); for (const [x, y] of VAULT) c.lineTo(x + (x < -200 ? -grow : 0), y + (y < 5 ? -grow : grow)); c.closePath(); };
  function hulk(ctx, b, t, see, w, dead) {
    c = ctx; const alpha = 1; c.save(); c.translate(b.x, b.y); c.scale(w, 1);
    const pulse = Math.sin(b.clock * 1.6), shake = b.st === 'spout' && b.t < 0.8 ? Math.sin(t * 70) * 3 : b.flash > 0 ? Math.sin(t * 80) * 3 : 0; c.translate(shake, 0);
    const sway = x => x > -140 ? 0 : Math.sin(b.clock * 2.4 + x * 0.006) * ((-140 - x) / 300) ** 1.4 * (b.st === 'tail' ? 95 : b.in || b.st === 'gape' ? 14 : 40), J = Math.max(0, Math.min(1, b.jaw));
    if (effects && !dead && !b.in) {
      if (b.st === 'gulp') wake(330, 19, 0, 136, t, true);
      if (b.st === 'tail') ripple(-420, 0, 165, Math.abs(b.t - 0.6) / 0.6, b.n ? '#c7f5ff' : '#ff9aa6');
      if (b.st === 'spout') ripple(S.WHALE.hole, -S.girth(S.WHALE.hole), 80, Math.abs(b.t - 0.8) / 0.8, b.n ? '#c7f5ff' : '#ff9aa6');
      if (b.st === 'waves' || b.st === 'sing' || b.st === 'roar') ripple(330, 8, 100, b.t * 1.6 % 1);
      if (b.flash > 0) ripple(S.WHALE.hole, -S.girth(S.WHALE.hole), 75, 1 - Math.min(1, b.flash / 0.15));
    }
    if (see > 0.01) guts(b, t, pulse, dead);
    const skin = () => {
      const up = x => -S.girth(x) + sway(x), low = x => S.girth(x) + sway(x), [A1, B1, C1, D1, E1] = PALE;
      const fy = sway(-440) + (effects && !dead ? Math.sin(b.clock * 2.4 - 3.4) * 14 : 0); // flukes
      poly(D1, -330, sway(-330) - 14, -430, fy - 10, -520, fy - 84, -486, fy - 4, -520, fy + 70, -430, fy + 12, -330, sway(-330) + 20); poly(B1, -330, sway(-330) - 14, -430, fy - 10, -520, fy - 84, -486, fy - 4, -430, fy);
      const xs = [-345, -290, -230, -165, -95, -20, 55, 130, 200, 262, 305, 329];
      for (let i = 0; i < xs.length - 1; i++) { // facets in five bands, light above
        const x = xs[i], z = xs[i + 1], q = [0, 0.26, 0.5, 0.74, 1], at = (v, k) => { const a = x === -345 && v === x ? sway(v) - 14 : up(v), e = x === -345 && v === x ? sway(v) + 20 : low(v); return a + (e - a) * k; };
        for (let j = 0; j < 4; j++) { const col = [A1, B1, C1, D1][j], n = (i + j) % 3; poly(n === 1 ? mix(col, [B1, C1, D1, E1][j], 0.35) : col, x - 0.6, at(x, q[j]), z + 0.6, at(z, q[j]), z + 0.6, at(z, q[j + 1]) + 0.6, x - 0.6, at(x, q[j + 1]) + 0.6); if (n === 2) poly(mix(col, '#ffffff', 0.16), x, at(x, q[j]), z, at(z, q[j]), x, at(x, q[j + 1])); }
      }
      for (let i = 0; i < 6; i++) { c.strokeStyle = E1; c.lineWidth = 2.5; c.beginPath(); c.moveTo(250 - i * 6, 96 + i * 6 - (i > 3 ? 4 : 0)); c.quadraticCurveTo(110, 104 + i * 7, -40 - i * 14, 88 + i * 8); c.stroke(); } // pleats
      c.strokeStyle = '#ffffff'; c.lineWidth = 3; for (const [x, y] of [[-60, -78], [-36, -84], [-12, -86], [96, -30], [116, -24]]) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + 16, y + 46); c.stroke(); } // old scars
      for (const [x, y, q] of [[238, -86, 7], [252, -74, 5], [226, -70, 5], [-150, -40, 6], [-162, -28, 4], [30, 70, 6], [44, 78, 4]]) { dot(E1, x, y, q); dot('#c6d8de', x - 1, y - 1, q * 0.55); } // barnacles
      const f = 34 + pulse * 16; poly(D1, 40, 62, 96, 74, 40, 128 + f, -26, 150 + f, 8, 96); poly(B1, 40, 62, 66, 68, 20, 118 + f, -26, 150 + f, 8, 96); // flipper
      // Mouth: a long line that drops open
      if (J > 0.06) { poly('#1b0a14', 336, -25 * J, 222, -25 * J, 196, 22, 222, 22 + 50 * J, 336, 22 + 52 * J); poly('#7a2b44', 300, 20 + 44 * J, 228, 14 + 42 * J, 206, 24 + 10 * J, 250, 22 + 46 * J, 318, 22 + 52 * J); }
      poly(C1, 334, 22 + 50 * J, 336, 38 + 52 * J, 280, 74 + 44 * J, 170, 78, 190, 40 + 10 * J); poly(E1, 336, 38 + 52 * J, 280, 74 + 44 * J, 170, 78, 230, 60 + 40 * J);
      for (let i = 0; i < 8; i++) { const x = 322 - i * 14; poly('#fffdf0', x, 24 + 50 * J - i * 2 * J, x - 10, 24 + 50 * J - i * 2 * J, x - 5, 24 + 50 * J - i * 2 * J - 15 * (0.35 + 0.65 * J)); }
      if (J <= 0.06) { c.strokeStyle = '#2a3c48'; c.lineWidth = 4; c.beginPath(); c.moveTo(330, 24); c.quadraticCurveTo(250, 40, 176, 18); c.stroke(); }
      // Eye
      const mad = b.st === 'sing' || b.st === 'roar'; dot('#31444f', 158, -14, 17); dot(dead || b.st === 'gape' || b.in ? '#8fa6b0' : '#7ff0ff', 158, -14, 11); if (!dead) { poly('#06222c', 160, -23, 164, -14, 160, -5, 156, -14); dot('#ffffff', 154, -18, 3); } poly(D1, 136, -32 + (mad ? 4 : 0), 182, -26 + (mad ? 8 : 0), 180, -19 + (mad ? 8 : -2), 138, -23 + (mad ? 4 : -2));
      // Blowhole
      const hx = S.WHALE.hole, hy = -S.girth(hx); poly(E1, hx - 26, hy + 5, hx - 14, hy - 9, hx + 14, hy - 9, hx + 26, hy + 6);
      if (b.raw > 0) { const q = 1 + 0.15 * Math.sin(t * 16); dot('#ff5a7a', hx, hy - 4, 17 * q); dot('#ffd65c', hx, hy - 4, 10 * q); c.strokeStyle = '#ffe45c'; c.lineWidth = 3; c.beginPath(); c.arc(hx, hy - 4, 30 + Math.sin(t * 9) * 4, 0, 7); c.stroke(); } else poly('#22333d', hx - 13, hy - 6, hx + 13, hy - 6, hx + 8, hy - 2, hx - 8, hy - 2);
      for (let i = 0; i < (b.cracks || 0); i++) { c.strokeStyle = '#ff5a7a'; c.lineWidth = 3; c.beginPath(); c.moveTo(hx - 8 + i * 14, hy); c.lineTo(hx - 20 + i * 24, hy + 18); c.lineTo(hx - 12 + i * 22, hy + 34); c.stroke(); }
    };
    if (see > 0.01) {
      c.save(); c.beginPath(); c.rect(-700, -500, 1400, 1000); vault(-5); c.clip('evenodd'); skin(); c.restore();
      c.save(); c.beginPath(); vault(-5); c.clip(); c.globalAlpha = alpha * (1 - see) ** 1.4; if (see < 0.98) skin(); c.restore(); c.globalAlpha = alpha;
      c.strokeStyle = '#ffd9c9'; c.globalAlpha = alpha * see * 0.5; c.lineWidth = 3; c.beginPath(); vault(-5); c.stroke();
    } else skin();
    c.restore();
  }
  function guts(b, t, pulse, dead) { // drawn in his own frame, nose to the right
    c.save(); c.beginPath(); vault(4); c.clip();
    c.fillStyle = '#4a1530'; c.fillRect(-300, -130, 660, 270);
    for (let i = 0; i < 13; i++) { const x = -290 + i * 50, k = Math.sin(t * 1.4 + i) * 5; poly(i % 2 ? '#5f1d3c' : '#6e2444', x, -130, x + 54, -130, x + 40 + k, 0, x + 54, 140, x, 140, x - 14 + k, 0); }
    for (let i = 0; i < 6; i++) { const x = -235 + i * 62, [a, z] = S.cavity(x); c.strokeStyle = '#d9b8a8'; c.globalAlpha *= 0.45; c.lineWidth = 9; c.beginPath(); c.moveTo(x, a - 4); c.quadraticCurveTo(x - 30 - pulse * 3, (a + z) / 2, x, z + 4); c.stroke(); c.globalAlpha /= 0.45; } // ribs behind
    for (let i = 0; i < 16; i++) { const x = -262 + i * 38, [a, z] = S.cavity(x), k = 9 + 5 * Math.sin(t * 2 + i * 1.3); poly('#8f3355', x - 21, a - 8, x + 21, a - 8, x + 4, a + k); poly('#8f3355', x - 21, z + 8, x + 21, z + 8, x - 3, z - k); }
    // what he had for dinner: half a boat, a mast, a skeleton of a fish
    poly('#6b4a32', -30, 62, 78, 48, 66, 96, -14, 108); poly('#8f6748', -30, 62, 78, 48, 74, 62, -26, 76); poly('#4c3322', 18, 58, 25, 57, 14, -26, 8, -25); poly('#d8caa8', 12, -22, 50, 8, 16, 16);
    c.strokeStyle = '#e8dcc0'; c.lineWidth = 3; c.beginPath(); c.moveTo(-150, 84); c.lineTo(-86, 78); for (let i = 0; i < 5; i++) { c.moveTo(-140 + i * 11, 74); c.lineTo(-137 + i * 11, 92); } c.stroke(); poly('#e8dcc0', -90, 70, -72, 78, -88, 88);
    // The knots that guard it, each tied to it by a thread of light
    const h0 = S.WHALE.heart, lit = dead ? [] : (b.knots || []).filter(q => !q.out);
    for (const q of lit) { c.strokeStyle = '#8ff7ff'; c.globalAlpha *= 0.55 + 0.25 * Math.sin(t * 5 + q.x); c.lineWidth = 3; c.setLineDash([9, 7]); c.lineDashOffset = -t * 60; c.beginPath(); c.moveTo(q.x, q.y); c.quadraticCurveTo((q.x + h0.x) / 2, (q.y + h0.y) / 2 - 20, h0.x, h0.y); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; }
    for (const q of b.knots || []) { const up = q.y < 0 ? -1 : 1, z = 1 + 0.1 * Math.sin(t * 6 + q.x); poly(q.out ? '#5a2440' : '#3f8fa8', q.x - 22, q.y + up * 34, q.x - 11, q.y, q.x + 11, q.y, q.x + 22, q.y + up * 34); if (q.out || dead) { dot('#3a1530', q.x, q.y, 9); continue; } c.save(); c.translate(q.x, q.y); c.scale(z, z); c.globalAlpha = 0.3; dot('#8ff7ff', 0, 0, 26); c.globalAlpha = 1; poly('#4fd3ea', 0, -17, 15, -6, 13, 11, 0, 18, -13, 11, -15, -6); poly('#c9fbff', 0, -17, -15, -6, -4, 2, 5, -4); poly('#ffffff', -2, -11, -9, -5, -4, -2); c.restore(); }
    // The heart
    const h = S.WHALE.heart, soft = !b.sated && !dead && !lit.length, k = dead ? 0.8 : 1 + 0.13 * Math.max(0, Math.sin(t * (b.sated ? 14 : 5 + (b.phase || 0) * 2.5))) ** 2;
    c.strokeStyle = '#c43a5c'; c.lineWidth = 7; for (const [x, y, u, v] of [[-275, -70, -240, -60], [-280, 24, -250, 10], [-190, -104, -205, -70], [-196, 80, -200, 40]]) { c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(u, v, h.x, h.y); c.stroke(); }
    c.save(); c.translate(h.x, h.y); c.scale(k * 1.12, k * 1.12); if (b.flash > 0) c.translate(Math.sin(t * 90) * 3, 0);
    c.globalAlpha *= 0.3; dot('#ff7d9a', 0, 0, 52); c.globalAlpha /= 0.3;
    poly('#a81f45', 0, 36, -34, 2, -30, -24, -12, -32, 0, -20, 12, -32, 30, -24, 34, 2); poly('#e0355c', 0, 36, -34, 2, -30, -24, -12, -32, 0, -20, -2, 4); poly('#ff7d9a', -28, -20, -13, -28, -6, -16, -20, -4); poly('#7d1433', 0, 36, 34, 2, 14, 6);
    for (let i = 0; i <= (b.phase || 0) * 2; i++) if (i) { c.strokeStyle = '#ffe45c'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(-22 + i * 10, -18); c.lineTo(-14 + i * 8, 0); c.lineTo(-18 + i * 9, 16); c.stroke(); }
    if (soft) { c.strokeStyle = '#ffe45c'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 47 + Math.sin(t * 9) * 4, 0, 7); c.stroke(); } c.restore();
    if (lit.length && !b.sated) { c.save(); c.strokeStyle = '#8ff7ff'; c.globalAlpha = 0.6 + 0.25 * Math.sin(t * 4); c.lineWidth = 4; c.beginPath(); c.arc(h.x, h.y, 50, 0, 7); c.stroke(); c.globalAlpha = 0.22; dot('#8ff7ff', h.x, h.y, 50); c.restore(); }
    // Acid
    const y = S.tide(b), wave = x => y + Math.sin(x * 0.035 + t * 2.4) * 4 + Math.sin(x * 0.08 - t * 3) * 2;
    if (b.in || dead) for (const [col, dy, a] of [['#d8ff5a', 0, 0.9], ['#8fd12a', 5, 0.72], ['#4f9a1c', 40, 0.6]]) { c.globalAlpha = a * (dead ? 0.5 : 1); c.fillStyle = col; c.beginPath(); c.moveTo(-300, 150); for (let x = -300; x <= 350; x += 18) c.lineTo(x, wave(x) + dy); c.lineTo(350, 150); c.fill(); }
    for (let i = 0; i < 16 && b.in; i++) { const u = (t * 0.7 + hash(i, 5, 2)) % 1, x = -270 + hash(i, 2, 7) * 590; c.globalAlpha = 0.8 * (1 - u); dot('#f0ffb0', x, y + 26 - u * 50, 2 + hash(i, 3, 3) * 4); }
    c.restore();
  }
  function wave(ctx, q, t) { // a wall of sound with one way through
    c = ctx; const top = S.ARENA.y0 * T, low = S.ARENA.y1 * T, g = q.gap, a = q.hold && !q.back ? Math.min(1, 0.25 + q.t * 1.7) : 1, hue = q.back ? ['#ffffff', '#e0b8ff', '#a06be0'] : ['#ffffff', '#9feaff', '#4fb6d8']; c.lineCap = 'round';
    for (const [y0, y1] of [[top, q.y - g], [q.y + g, low]]) { if (y1 - y0 < 6) continue; for (let i = 0; i < 3; i++) { c.strokeStyle = hue[i]; c.globalAlpha = a * [0.95, 0.6, 0.35][i]; c.lineWidth = 7 - i * 1.5; c.beginPath(); for (let y = y0; y <= y1; y += 12) { const x = q.x - q.dir * i * 13 + Math.sin(y * 0.05 + t * 14 + i) * 4; y === y0 ? c.moveTo(x, y) : c.lineTo(x, y); } c.stroke(); } }
    c.globalAlpha = a * 0.8; for (const v of [-1, 1]) dot('#ffffff', q.x, q.y + v * g, 6); c.globalAlpha = 1; c.lineCap = 'butt';
  }

  // Lightning between two points. It never holds still, but the same moment always looks the same.
  function jag(x0, y0, x1, y1, t, wide, seed, col, w) {
    const L = Math.hypot(x1 - x0, y1 - y0) || 1, n = Math.max(3, Math.round(L / 24)), nx = -(y1 - y0) / L, ny = (x1 - x0) / L, f = Math.floor(t * 22);
    c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0);
    for (let i = 1; i < n; i++) { const k = i / n, o = (hash(i, f, seed) - 0.5) * 2 * wide; c.lineTo(x0 + (x1 - x0) * k + nx * o, y0 + (y1 - y0) * k + ny * o); }
    c.lineTo(x1, y1); c.stroke();
  }
  function arc(ctx, q, t) {
    c = ctx; c.save(); c.lineJoin = 'miter'; c.lineCap = 'round'; const id = Math.floor(q.seed * 999);
    if (q.t < q.warn) { const k = q.t / q.warn; c.globalAlpha = 0.25 + 0.45 * k; c.setLineDash([10, 9]); c.lineDashOffset = -t * 60; c.strokeStyle = '#9ffcff'; c.lineWidth = 2; c.beginPath(); c.moveTo(q.x0, q.y0); c.lineTo(q.x1, q.y1); c.stroke(); c.setLineDash([]); if (k > 0.45) { c.globalAlpha = (k - 0.45) * 0.9; jag(q.x0, q.y0, q.x1, q.y1, t, 7, id, '#9ffcff', 1.5); } c.globalAlpha = 0.9; for (const [x, y] of [[q.x0, q.y0], [q.x1, q.y1]]) dot('#d8ffff', x, y, 3 + 5 * k); }
    else { const k = Math.max(0, 1 - Math.max(0, q.t - q.warn - 0.22) / 0.12); c.globalAlpha = 0.32 * k; jag(q.x0, q.y0, q.x1, q.y1, t, 10, id, '#38d6ff', 30); c.globalAlpha = k; jag(q.x0, q.y0, q.x1, q.y1, t, 14, id, '#7ff4ff', 10); jag(q.x0, q.y0, q.x1, q.y1, t, 14, id, '#ffffff', 4); jag(q.x0, q.y0, q.x1, q.y1, t + 3, 24, id + 5, '#b8fbff', 2); }
    c.restore();
  }
  // Livewire. Its body is a line of points, and what is drawn is exactly what can be hit. Teal rubber on its
  // back, pale underneath, a fin like a ribbon all down one side, and organs that shine through its hide.
  function eel(ctx, b, t, quiet) {
    if (!b.body) return;
    c = ctx; c.save(); const N = b.body, n = N.length, dead = b.st === 'dead', slack = b.st === 'stun', AR = S.ARENA, live = dead || quiet ? 0 : b.live || 0;
    if (N.some(q => q.x < AR.x0 * T + 8 || q.x > AR.x1 * T - 8 || q.y < AR.y0 * T + 8 || q.y > AR.y1 * T - 8)) { c.beginPath(); c.rect(AR.x0 * T - 7, AR.y0 * T - 7, (AR.x1 - AR.x0) * T + 14, (AR.y1 - AR.y0) * T + 14); c.clip(); } // the rest of it is in the rock
    if (dead) { c.globalAlpha = Math.max(0, Math.min(1, 1.8 - b.t * 0.4)); c.translate(0, b.y - N[0].y); } // sinking
    if (b.st === 'shed') c.translate(Math.sin(t * 75) * 3 * Math.max(0, b.t), 0);
    const grey = dead || quiet ? 0.45 : 0, tone = h => grey ? mix(h, '#10162e', grey) : h;
    const P = N.map((q, i) => { const a = N[Math.max(0, i - 1)], z = N[Math.min(n - 1, i + 1)], x = a.x - z.x, y = a.y - z.y, l = Math.hypot(x, y) || 1, r = S.eelR(i); return { x: q.x, y: q.y, r, nx: y / l, ny: -x / l }; }), roll = b.side; // which way up it is, and halfway round while it rolls over
    const at = (p, k) => [p.x + p.nx * p.r * k * roll, p.y + p.ny * p.r * k * roll], edge = (p, k) => [p.x + p.nx * p.r * k, p.y + p.ny * p.r * k];
    const spread = !effects ? 9 : slack || dead ? 4 : b.st === 'aim' ? 16 : b.st === 'dash' ? 5 : 10 + 2 * Math.sin(b.clock * 2);
    const fin = i => P[i].r * 1.05 + (spread + 5 * Math.sin(b.clock * 7 - i * 0.75)) * Math.min(1, i / 5) * Math.min(1, (n - i) / 6), F = i => [P[i].x + P[i].nx * fin(i) * roll, P[i].y + P[i].ny * fin(i) * roll];
    const hunt = b.st === 'hunt', lit = b.st === 'coil' || slack, spots = S.EEL.organs[b.phase || 0];
    for (let i = n - 2; i >= 0; i--) { // tail first, so its head is always on top
      const p = P[i], q = P[i + 1], o = i % 2;
      poly(tone(o ? '#ff5fb8' : '#d83f9c'), ...at(p, 0.7), ...F(i), ...F(i + 1), ...at(q, 0.7)); if (o) poly(tone('#ff9fd6'), ...at(p, 0.95), ...F(i), ...at(q, 0.95));
      poly(tone(o ? '#2a8a90' : '#237880'), ...edge(p, 1), ...edge(q, 1), ...edge(q, -1), ...edge(p, -1));
      poly(tone(o ? '#1d6673' : '#175463'), ...at(p, 1), ...at(q, 1), ...at(q, 0.25), ...at(p, 0.25));
      poly(tone(o ? '#bfe6c8' : '#9fd0b8'), ...at(p, -0.38), ...at(q, -0.38), ...at(q, -1), ...at(p, -1));
      if (i % 4 === 2) poly(tone('#0f3f4e'), ...at(p, 0.95), ...at(q, 0.5), ...at(p, 0.1)); // stripes
    }
    if (live > 0.04) { // current running through it
      const reach = b.st === 'dash' || b.st === 'aim' ? S.EEL.front : hunt ? n - S.EEL.dull : n - 1, a = c.globalAlpha; c.lineCap = 'round'; c.lineJoin = 'round';
      c.globalAlpha = a * live * 0.4; c.strokeStyle = '#7ff4ff'; c.lineWidth = 62; c.beginPath(); c.moveTo(P[0].x, P[0].y); for (let i = 1; i < reach; i++) c.lineTo(P[i].x, P[i].y); c.stroke();
      c.globalAlpha = a * Math.min(1, live * 1.6); const f = Math.floor(t * 20);
      for (let i = 0; i < reach - 3; i += 3) if (hash(i, f, 3) < 0.35 + live * 0.6) { const u = at(P[i], hash(i, f, 1) * 2.6 - 1.3), v = at(P[i + 3], hash(i, f, 2) * 2.6 - 1.3); jag(u[0], u[1], v[0], v[1], t, 12, i, '#e8ffff', 2.5); }
      c.globalAlpha = a;
    }
    for (const i of spots) { // the organs
      const p = P[i], [x, y] = at(p, -0.15), off = b.out && b.out.includes(i), on = lit && (slack || !off);
      if (on) { const k = 1 + 0.14 * Math.sin(t * 10 + i), a = c.globalAlpha; c.globalAlpha = a * 0.3; dot('#ffe45c', x, y, 32 * k); c.globalAlpha = a; dot('#8a5a10', x, y, 18); dot('#ffb52e', x, y, 15.5); dot('#ffe45c', x, y, 12 * k); dot('#fffde8', x - 2, y - 3, 5); c.strokeStyle = '#ffe45c'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 25 + Math.sin(t * 9 + i) * 3, 0, 7); c.stroke(); }
      else { dot(tone('#0f3f4e'), x, y, 13); dot(tone(off && b.st === 'coil' ? '#2c2f3c' : '#4aa39a'), x, y, 9.5); if (off && b.st === 'coil') { c.strokeStyle = '#0c1620'; c.lineWidth = 3; c.beginPath(); c.moveTo(x - 6, y - 5); c.lineTo(x + 1, y); c.lineTo(x - 2, y + 6); c.moveTo(x + 1, y); c.lineTo(x + 7, y - 3); c.stroke(); } else dot(tone('#8fe0c8'), x - 2, y - 3, 3); }
    }
    if (b.st === 'shed' && b.loop && b.t > 0) { // the whole loop is about to go off
      const a = c.globalAlpha, k = Math.min(1, b.t / S.EEL.wake); c.globalAlpha = a * (0.06 + 0.16 * k); dot('#38d6ff', b.cx, b.cy, b.R - 10); c.globalAlpha = a * k; c.lineCap = 'round';
      for (let i = 0; i < 5; i++) { const f = Math.floor(t * 14), u = N[Math.floor(hash(i, f, 7) * 34)], v = N[Math.floor(hash(i, f, 8) * 34)]; jag(u.x, u.y, v.x, v.y, t, 14, i + 40, '#b8fbff', 1.5 + 2 * k); } c.globalAlpha = a;
    }
    if (hunt) { // the only soft part of it, at the end of its tail
      const p = P[S.EEL.tail], on = !(b.dim > 0), k = 1 + 0.16 * Math.sin(t * 11), a = c.globalAlpha;
      if (on) { c.globalAlpha = a * 0.3; dot('#ffe45c', p.x, p.y, 36 * k); c.globalAlpha = a; dot('#8a5a10', p.x, p.y, 17); dot('#ffb52e', p.x, p.y, 14.5); dot('#ffe45c', p.x, p.y, 11 * k); dot('#fffde8', p.x - 2, p.y - 3, 4.5); c.strokeStyle = '#ffe45c'; c.lineWidth = 3; c.beginPath(); c.arc(p.x, p.y, 27 + Math.sin(t * 9) * 4, 0, 7); c.stroke(); }
      else { dot('#0f3f4e', p.x, p.y, 15); dot('#2c2f3c', p.x, p.y, 11); }
    }
    // Head: flat and broad, with a heavy lower jaw and tiny eyes that burn.
    const h = N[0], bite = b.st === 'dash' || b.st === 'ring' || b.st === 'weave' ? 1 : hunt ? 0.6 + 0.4 * Math.sin(b.clock * 9) : b.st === 'aim' || b.st === 'sparks' ? 0.7 : slack ? 0.45 : b.st === 'coil' ? 0.25 : 0.15, J = bite * 17;
    c.translate(h.x, h.y); c.rotate(b.ang); c.scale(1.12, (roll < 0 ? -1 : 1) * Math.max(0.3, Math.abs(roll)) * 1.12);
    if (b.st === 'aim') c.translate(Math.sin(t * 70) * 2.5, 0);
    if (effects && b.st === 'aim') {
      const k = Math.min(1, b.t / (b.phase === 2 ? 0.72 : 0.85));
      c.save(); c.globalAlpha = 0.4 + k * 0.45;
      for (let i = 0; i < 3; i++) {
        const x = 74 + i * 23 + k * 25;
        poly('#ff9aa6', x, -10, x + 13, 0, x, 10, x + 6, 0);
      }
      c.restore();
    }
    if (b.flash > 0 && slack) c.globalAlpha *= 0.8;
    poly(tone('#d83f9c'), -18, -24, -2, -42, 6, -25); poly(tone('#ff5fb8'), -30, -24, -20, -40, -4, -26); // crest
    poly('#1a0b1e', 4, -4, 60, -6 - J * 0.4, 58, 8 + J, 6, 16); poly('#7a2450', 8, 4, 40, 4 + J * 0.5, 34, 9 + J * 0.6, 8, 13);
    poly(tone('#9fd0b8'), -22, 8, 8, 8, 34, 11 + J * 0.7, 62, 5 + J, 58, 17 + J, 24, 27 + J * 0.5, -20, 25); poly(tone('#bfe6c8'), 8, 8, 34, 11 + J * 0.7, 62, 5 + J, 40, 17 + J * 0.8, 6, 18);
    poly(tone('#237880'), -26, -24, 8, -28, 42, -19 - J * 0.3, 64, -5 - J * 0.4, 34, 1 - J * 0.2, 4, 5, -26, 10); poly(tone('#2f9aa0'), -26, -24, 8, -28, 42, -19 - J * 0.3, 12, -12); poly(tone('#175463'), 34, 1 - J * 0.2, 64, -5 - J * 0.4, 42, -19 - J * 0.3, 20, -8);
    for (let i = 0; i < 5; i++) { const x = 58 - i * 10; poly('#f4fff0', x, -4 - J * 0.38 + i, x - 7, -3 - J * 0.36 + i, x - 4, 4 - J * 0.3 + i + bite * 4); poly('#d2e8d8', x - 3, 7 + J * (1 - i * 0.14), x - 10, 8 + J * (1 - i * 0.14), x - 7, 0 + J * (1 - i * 0.14) - bite * 4); }
    dot('#0b2631', 27, -14, 9); dot(slack || dead ? '#ffe45c' : quiet ? '#28505c' : '#ffffff', 27, -14, 6); if (!quiet && !dead) { if (slack) { c.strokeStyle = '#8a5a10'; c.lineWidth = 2; c.beginPath(); c.arc(27, -14, 3, t * 5, t * 5 + 4.5); c.stroke(); } else { dot('#38d6ff', 28, -14, 3.6); dot('#06222c', 29, -14, 1.8); poly(tone('#175463'), 16, -25, 38, -19, 37, -15, 17, -20); } }
    for (const v of [0, 1]) { c.strokeStyle = tone('#ff5fb8'); c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(56 - v * 8, 12 + J); c.quadraticCurveTo(52 - v * 12, 30 + J, 34 - v * 14 + Math.sin(b.clock * 4 + v) * 8, 40 + J + v * 5); c.stroke(); } // whiskers
    if (slack && !dead) { c.strokeStyle = '#ffe45c'; c.lineWidth = 3; c.beginPath(); c.arc(8, -2, 48 + Math.sin(t * 9) * 4, 0, 7); c.stroke(); }
    c.restore();
  }
  function lane(ctx, q, t) { // where it will burst out of the wall, and the line it will take
    c = ctx; const k = Math.min(1, q.t / 0.9), px = -q.uy, py = q.ux; c.save(); c.lineCap = 'round';
    if (!q.out) { c.globalAlpha = 0.10 + 0.14 * k; c.strokeStyle = '#ff5fb8'; c.lineWidth = 56; c.lineCap = 'butt'; c.beginPath(); c.moveTo(q.x0, q.y0); c.lineTo(q.x1, q.y1); c.stroke(); c.globalAlpha = 0.55 + 0.3 * k; c.strokeStyle = '#ff9fd6'; c.lineWidth = 2.5; c.setLineDash([16, 12]); c.lineDashOffset = -t * 90; for (const v of [-28, 28]) { c.beginPath(); c.moveTo(q.x0 + px * v, q.y0 + py * v); c.lineTo(q.x1 + px * v, q.y1 + py * v); c.stroke(); } c.setLineDash([]); }
    c.globalAlpha = 1; for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 2.6, r = (26 + hash(i, 3, 3) * 26) * k, x = q.ux * Math.cos(a) + px * Math.sin(a), y = q.uy * Math.cos(a) + py * Math.sin(a); jag(q.x0, q.y0, q.x0 + x * r, q.y0 + y * r, t, 5, i, '#ffd6ee', 2.5); } dot('#ffffff', q.x0, q.y0, 5 + 6 * k); // the wall cracking
    c.restore();
  }
  function current(ctx, path, t) { // what drags you out of the way in
    c = ctx; const q = path.filter((p, i) => i % 2 === 0); c.lineCap = 'round'; for (let i = 0; i < q.length - 1; i++) { c.globalAlpha = 0.35; jag(q[i].x, q[i].y, q[i + 1].x, q[i + 1].y, t, 12, i, '#38d6ff', 12); c.globalAlpha = 0.9; jag(q[i].x, q[i].y, q[i + 1].x, q[i + 1].y, t, 14, i, '#e8ffff', 2.5); } c.globalAlpha = 1; c.lineCap = 'butt';
  }

  // One piranha, 24 long. Blunt head, jaw that sticks out, red belly. They are drawn by the hundred, so it is
  // only a few facets each: dark back, belly, tail, teeth, eye.
  function tooth(x, y, vx, vy, dir, seed, t, k, mad, gold, flash, hang, phase = seed * 40) {
    const d = dir < 0 ? -1 : 1, thin = Math.max(0.25, Math.abs(dir)), a = Math.max(-0.7, Math.min(0.7, Math.atan2(vy, Math.abs(vx) + 60))), C = Math.cos(a) * k, D = Math.sin(a) * k, w = Math.sin(t * 17 + phase) * 3 * (hang ? 0.3 : 1), bite = hang ? 0 : 1.2 + Math.sin(t * 13 + seed * 60) * 1.2;
    const P = (col, ...p) => { c.fillStyle = col; c.beginPath(); for (let i = 0; i < p.length; i += 2) { const u = p[i] * thin, X = x + (u * C - p[i + 1] * D) * d, Y = y + u * D + p[i + 1] * C; if (i) c.lineTo(X, Y); else c.moveTo(X, Y); } c.closePath(); c.fill(); };
    const back = flash ? '#ffffff' : gold ? '#ffd23f' : seed < 0.33 ? '#2f5560' : seed < 0.66 ? '#3a6470' : '#274852', belly = flash ? '#ffffff' : gold ? '#fff0a0' : mad ? '#ff3b30' : '#e2503c';
    P(back, -8, 0, -15, -7 + w, -13, w * 0.6, -15, 7 + w); P(back, 11, -1, 6, -7, -2, -9.5, -9, -2, -9, 1, 9, 1); P(belly, 9, 0, -9, 0, -5, 6, 2, 8, 9, 5 + bite); P(gold ? '#fff8d0' : '#557f8a', -2, -9.5, 6, -7, 1, -4);
    P('#fff6e0', 11, 0, 9.4, 4, 7.8, 0.4, 6, 3.6, 4.6, 0.4); P(mad || hang ? '#ffe45c' : '#ffb02e', 7.4, -5, 4, -5, 4, -2, 7.4, -2); P('#14060e', 6.8, -4.3, 5.2, -4.3, 5.2, -2.6, 6.8, -2.6);
  }
  function fry(ctx, list, t) { c = ctx; for (const q of list) tooth(q.x, q.y, 0, 60 * Math.sin(t * 20 + q.seed * 9), Math.sin(t * 9 + q.seed * 30) > 0 ? 1 : -1, q.seed, t, 0.95, false, false, false); }
  function swarm(ctx, b, t, quiet) {
    if (!b.fish) return; c = ctx; c.save(); const F = b.fish, mad = b.phase > 1 && b.st !== 'stun', hang = b.st === 'stun', m = b.mind;
    if (b.st === 'dead') { c.globalAlpha = Math.max(0, Math.min(1, 1.8 - b.t * 0.4)); c.translate(b.x, b.y); c.scale(1, -1); tooth(0, 0, 0, 0, 1, 0.5, 0, 1.5, false, true, false, true); c.restore(); return; }
    if (b.lane) { // where the giant is about to go
const R = S.ARENA; redlane(ctx, b.lane, { x0: R.x0 * T, x1: R.x1 * T, y0: R.y0 * T, y1: R.y1 * T }, t); }
    for (const d of b.darts) if (d.t < d.warn && d.len) { const k = d.t / d.warn; c.save(); c.globalAlpha = 0.2 + 0.5 * k; c.strokeStyle = '#ff6a78'; c.lineWidth = 3; c.setLineDash([12, 10]); c.lineDashOffset = -t * 120; c.beginPath(); c.moveTo(d.x, d.y); c.lineTo(d.x + d.ux * d.len, d.y + d.uy * d.len); c.stroke(); c.restore(); }
    if (m && !quiet && b.st !== 'rout') { // one thought, running out along the shoal
      c.lineCap = 'round'; for (let i = 0; i < 9; i++) { const q = F[Math.floor(hash(i, Math.floor(t * 5 + i * 0.7), 4) * F.length)]; if (!q || q === m || Math.hypot(q.x - m.x, q.y - m.y) > 330) continue; const k = (t * 5 + i * 0.7) % 1; c.globalAlpha = 0.5 * (1 - k); c.strokeStyle = '#ffe89a'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(m.x, m.y); c.lineTo(q.x, q.y); c.stroke(); } c.globalAlpha = 1;
    }
    // During formation a tail beat travels down the giant fish. Out of breath, they lose the rhythm.
    const together = effects && (b.st === 'form' || b.st === 'lunge'), dx = together ? Math.cos(b.ang) : 0, dy = together ? Math.sin(b.ang) : 0;
    const beat = hang ? t * 0.4 : effects && b.st === 'pant' ? t * 0.6 : t;
    for (const q of F) if (q !== m) {
      const phase = together ? ((q.x - b.x) * dx + (q.y - b.y) * dy) * 0.033 : q.seed * 40;
      if (effects && q.flash > 0) ripple(q.x, q.y, 20, 1 - Math.min(1, q.flash * 10));
      tooth(q.x, q.y, q.vx, q.vy, q.dir, q.seed, beat, 1 + q.seed * 0.24, mad, false, q.flash > 0, hang, phase);
    }
    if (m) { const k = 1 + 0.12 * Math.sin(t * 7); c.globalAlpha = quiet ? 0.12 : 0.28; dot('#ffe45c', m.x, m.y, 30 * k); c.globalAlpha = 1; if (!quiet) { c.strokeStyle = '#ffe45c'; c.lineWidth = 2.5; c.beginPath(); c.arc(m.x, m.y, 23 * k, 0, 7); c.stroke(); } tooth(m.x, m.y, m.vx, m.vy, m.dir, 0.5, t, 1.3, false, true, m.flash > 0); }
    if (hang) for (let i = 0; i < F.length; i += 6) { const q = F[i], a = t * 5 + i; for (const z of [0, 2.1, 4.2]) dot('#ffe45c', q.x + Math.cos(a + z) * 11, q.y - 14 + Math.sin(a + z) * 3.5, 1.8); } // seeing stars
    c.restore();
  }

  // An arm: a run of points, thick at the root, thin at the tip, black, with pale cups down one side.
  const HIDE = ['#0b0d18', '#141829', '#1e2440', '#2c3560'];
  function limb(ctx, pts, w0, w1, t, glow = 0, hurt = false, cups = 1) {
    c = ctx; const n = pts.length, N = pts.map((q, i) => { const a = pts[Math.max(0, i - 1)], z = pts[Math.min(n - 1, i + 1)], x = z[0] - a[0], y = z[1] - a[1], l = Math.hypot(x, y) || 1, w = w0 + (w1 - w0) * i / (n - 1); return [q[0], q[1], -y / l, x / l, w]; });
    const at = (q, k) => [q[0] + q[2] * q[4] * k, q[1] + q[3] * q[4] * k], [lo, mid, hi, rim] = hurt ? ['#8c93c9', '#a8aede', '#c4c9ee', '#ffffff'] : HIDE;
    for (let i = 0; i < n - 1; i++) { const a = N[i], z = N[i + 1]; poly(lo, ...at(a, 1), ...at(z, 1), ...at(z, 0.15), ...at(a, 0.15)); poly(i % 2 ? mid : hi, ...at(a, 0.2), ...at(z, 0.2), ...at(z, -1), ...at(a, -1)); poly(rim, ...at(a, -0.82), ...at(z, -0.82), ...at(z, -1), ...at(a, -1)); }
    const e = N[n - 1]; poly(mid, ...at(e, 1), e[0] - e[3] * -1 * 0 + e[3] * e[4] * 2.6, e[1] - e[2] * e[4] * 2.6, ...at(e, -1));
    if (cups) for (let i = 0; i < n - 1; i++) { const q = N[i], [x, y] = at(q, 0.62 * cups), r = q[4] * 0.24; if (r < 0.8) continue; dot('#05060c', x, y, r * 1.35); dot(glow > 0.02 ? mix('#4a4577', '#b7a2ff', Math.min(1, glow * (0.75 + 0.25 * Math.sin(t * 6 + i * 0.7)))) : '#4a4577', x, y, r); }
  }
  // Wound round something, seen from the side: the back halves first, then whatever it holds, then the front ones.
  function coil(ctx, x, y, r, n, t, front, tight = 1) {
    for (let i = 0; i < n; i++) { const Y = y + (i - (n - 1) / 2) * 15, R = r * tight * (1 + 0.06 * Math.sin(t * 5 + i)), p = []; for (let j = 0; j <= 8; j++) { const a = (front ? 0 : Math.PI) + j / 8 * Math.PI; p.push([x + Math.cos(a) * R, Y + Math.sin(a) * R * 0.36 + (front ? 2 : -2)]); } limb(ctx, p, 9 - i * 0.8, 8.4 - i * 0.8, t, 0.3, false, front ? -0.6 : 0); }
  }
  function lidded(x, y, r, open, gx, gy, t, small) { // his eye. The slit goes where he is looking
    if (open < 0.03) { poly('#05060c', x - r, y, x, y - r * 0.09, x + r, y, x, y + r * 0.09); return; }
    const h = r * open * 0.8, p = []; for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; p.push(x + Math.cos(a) * r, y + Math.sin(a) * h); }
    poly('#05060c', ...p.map((v, i) => i % 2 ? y + (v - y) * 1.22 : x + (v - x) * 1.12)); c.save(); c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.clip();
    poly('#d9ffe4', x - r, y - r, x + r, y - r, x + r, y + r, x - r, y + r); const X = x + gx * r * 0.42, Y = y + gy * r * 0.34; dot('#ffcf3a', X, Y, r * 0.56); dot('#ff8a1f', X, Y, r * 0.44); dot('#ffe45c', X, Y, r * 0.3);
    const w = r * (small ? 0.13 : 0.1 + 0.04 * Math.sin(t * 2)); poly('#030308', X, Y - r * 0.5, X + w, Y, X, Y + r * 0.5, X - w, Y); dot('#ffffff', X - r * 0.2, Y - r * 0.2, r * 0.09); c.restore();
  }
  function kraken(ctx, b, t, quiet) {
    c = ctx; if (b.st === 'sleep') return; const L = HIDE, hurt = b.flash > 0, col = i => hurt ? mix(L[i], '#aab0e6', 0.55) : L[i];
    const wave = (l, k0, k1) => { const n = Math.max(4, Math.ceil((k1 - k0) / 46)), p = [], nx = -l.uy, ny = l.ux; for (let i = 0; i <= n; i++) { const k = k0 + (k1 - k0) * i / n, s = Math.sin(k * 0.016 + l.seed * 9 + (l.st === 'lie' ? t * 1.6 : 0)) * 9 * Math.min(1, k / 90); p.push([l.x + l.ux * k + nx * s, l.y + l.uy * k + ny * s]); } return p; };
    // what is about to happen
    for (const l of b.limbs) if (l.st === 'warn') { const R = S.KR; redlane(ctx, { x: l.x, y: l.y, ux: l.ux, uy: l.uy, half: 24, len: l.len, k: l.t / l.warn }, { x0: R.x0 * T, x1: R.x1 * T, y0: R.y0 * T, y1: R.y1 * T }, t); c = ctx; if (!l.eye) limb(ctx, wave(l, -40, 26 + 14 * Math.sin(t * 22)), 20, 9, t, 1); }
    if (b.sweep) { const w = b.sweep, k = Math.min(1, w.t / w.warn); c.save(); if (w.t < w.warn) { c.globalAlpha = 0.05 + 0.1 * k; c.fillStyle = '#ff4a5c'; c.beginPath(); c.arc(b.x, b.y - 40, w.r, Math.PI, 0); c.fill(); c.globalAlpha = 0.4 + 0.35 * k; c.strokeStyle = '#ff9aa6'; c.lineWidth = 3; c.setLineDash([16, 12]); c.lineDashOffset = -t * 90 * w.dir; c.beginPath(); c.arc(b.x, b.y - 40, w.r, Math.PI, 0); c.stroke(); } c.restore(); }
    // the head: a great cowl, with his arms piled round the foot of it
    if (b.dark < 0.98 || b.st === 'stun') {
      c.save(); c.globalAlpha = b.st === 'dead' ? Math.max(0, Math.min(1, 1.7 - b.t * 0.3)) : 1; c.translate(b.x + (b.st === 'stun' ? Math.sin(t * 34) * 1.5 : 0), b.y);
      const strain = effects ? b.beak * 0.7 + (b.st === 'reach' ? 0.45 : b.st === 'stun' ? -0.35 : 0) : 0;
      const br = 1 + 0.018 * Math.sin(t * 1.6), sway = Math.sin(t * 0.8) * (5 + 8 * strain);
      for (let i = 0; i < 8; i++) { const s = i % 2 ? 1 : -1, k = Math.floor(i / 2), p = []; for (let j = 0; j <= 9; j++) { const q = j / 9; p.push([s * (56 + k * 22 + q * (120 + k * 34) + Math.sin(q * 6 + t * 1.3 + i) * (13 + 22 * strain) * q), 74 + k * 5 - Math.sin(q * 2.6 + 0.2) * (62 - k * 17) + q * 52 + Math.cos(q * 5 + t * 1.1 + i * 2) * 9 * q]); } limb(ctx, p, 25 - k * 2, 4, t, 0.25, hurt, s); }
      c.scale(br, 2 - br);
      poly(col(0), -122, 40, -138, -20, -104, -92, -58, -150, sway, -196, 58, -150, 104, -92, 138, -20, 122, 40, 70, 118, 0, 134, -70, 118);
      poly(col(1), -122, 40, -138, -20, -104, -92, -50, -60, -76, 24); poly(col(2), -104, -92, -58, -150, sway, -196, 0, -104, -50, -60); poly(col(1), sway, -196, 58, -150, 104, -92, 50, -60, 0, -104); poly(col(0), 104, -92, 138, -20, 122, 40, 76, 24, 50, -60);
      poly(col(3), -104, -92, -58, -150, sway, -196, sway, -188, -54, -143, -98, -88); poly(col(3), -138, -20, -104, -92, -98, -88, -131, -20); poly(col(2), 58, -150, 104, -92, 98, -88, 52, -143);
      for (const s of [-1, 1]) { poly(col(1), s * 30, -160, s * 58, -150, s * 92, -196 - 6 * Math.sin(t * 2 + s)); poly(col(2), s * 80, -122, s * 104, -92, s * 132, -132 + 5 * Math.sin(t * 2.3)); for (let i = 0; i < 4; i++) poly(col(0), s * (70 + i * 13), -44 + i * 17, s * (84 + i * 12), -50 + i * 17, s * (80 + i * 12), -34 + i * 17); } // horns, and old scars
      lidded(0, S.KR.eye, 52, b.st === 'dead' ? 0 : b.lid, b.gaze[0], b.gaze[1], t);
      if (b.st !== 'stun' && b.st !== 'dead') { poly(col(1), -62, S.KR.eye - 12, 0, S.KR.eye - 40, 62, S.KR.eye - 12, 46, S.KR.eye - 6, 0, S.KR.eye - 14, -46, S.KR.eye - 6); } // a heavy brow
      const k = b.beak; if (k > 0.02) { const h = 62 * k; poly('#3b0713', -66, 44, -40, 44 - h * 0.6, 40, 44 - h * 0.6, 66, 44, 40, 44 + h, -40, 44 + h); poly('#7a1026', -44, 44, 0, 44 - h * 0.34, 44, 44, 0, 44 + h * 0.6); for (let i = 0; i < 7; i++) { const x = -48 + i * 16; poly('#e9e2c6', x - 7, 44 - h * 0.58, x + 7, 44 - h * 0.58, x, 44 - h * 0.58 + 22 * k); poly('#cfc6a4', x - 7, 44 + h * 0.96, x + 7, 44 + h * 0.96, x, 44 + h * 0.96 - 20 * k); } }
      poly('#c9b06a', -30, 36 - 44 * k, 0, 22 - 56 * k, 30, 36 - 44 * k, 0, 66 - 40 * k); poly('#8f7a40', 0, 22 - 56 * k, 30, 36 - 44 * k, 0, 66 - 40 * k); poly('#8f7a40', -22, 58 + 34 * k, 22, 58 + 34 * k, 0, 88 + 40 * k); // the beak
      if (b.st === 'stun') for (let i = 0; i < 5; i++) { const a = t * 3 + i * 1.257; dot('#ffe45c', Math.cos(a) * 88, -178 + Math.sin(a) * 18, 4); }
      c.restore();
    }
    if (b.pull > 0) { c.save(); c.strokeStyle = '#8fa4ff'; c.lineWidth = 2.5; for (let i = 0; i < 26; i++) { const a = Math.PI + (i * 0.618 % 1) * Math.PI, r = 860 - ((t * 420 + i * 97) % 760); c.globalAlpha = 0.3 * b.pull * Math.min(1, (860 - r) / 200); c.beginPath(); c.moveTo(b.x + Math.cos(a) * r, b.y - 30 + Math.sin(a) * r); c.lineTo(b.x + Math.cos(a) * (r + 60), b.y - 30 + Math.sin(a) * (r + 60)); c.stroke(); } c.restore(); }
    for (const q of b.junk) if (q.x) { c.save(); c.translate(q.x, q.y); c.rotate(q.seed * 6 + t * 2.4 * q.spin); // what is left of everyone who came before you
      if (q.k === 0) { poly('#c9c2a6', -20, -4, 20, -4, 20, 4, -20, 4); dot('#e9e2c6', -20, -5, 6); dot('#e9e2c6', -20, 5, 6); dot('#e9e2c6', 20, -5, 6); dot('#e9e2c6', 20, 5, 6); }
      else if (q.k === 1) { poly('#6b4a30', -22, -7, 22, -10, 20, 6, -20, 9); poly('#8a6240', -22, -7, 22, -10, 21, -3, -21, 0); }
      else if (q.k === 2) { poly('#8fa5b1', -3, -20, 3, -20, 3, 14, -3, 14); poly('#6f8088', -18, 4, -12, 14, 0, 20, 12, 14, 18, 4, 14, 20, 0, 27, -14, 20); dot('#8fa5b1', 0, -22, 6); dot('#141829', 0, -22, 3); }
      else { dot('#e9e2c6', 0, -3, 15); poly('#e9e2c6', -9, 6, 9, 6, 7, 17, -7, 17); dot('#1a1420', -6, -3, 4.4); dot('#1a1420', 6, -3, 4.4); }
      c.restore(); }
    for (const l of b.limbs) if (l.st !== 'warn' && l.out > 4) { c.save(); if (l.st === 'gone') c.globalAlpha = Math.max(0, 1 - l.t * 1.2); const fall = l.st === 'gone' ? l.t * 60 : 0; c.translate(0, fall); limb(ctx, wave(l, -40, l.out), 23, 10, t, l.st === 'lie' ? 1 : 0.6, l.flash > 0); c.restore();
      if (effects && l.st === 'lie') ripple(l.x + l.ux * l.out, l.y + l.uy * l.out, 92, l.t * 2);
      if (l.st === 'lie' && l.hp < l.max) { const q = S.limbAt(l, l.out * 0.5); c.fillStyle = '#04161fd9'; c.fillRect(q.x - 31, q.y - 41, 62, 8); c.fillStyle = '#ff7d6b'; c.fillRect(q.x - 29, q.y - 39, 58 * l.hp / l.max, 4); } }
    if (b.sweep && b.sweep.r > 20) { const w = b.sweep, p = []; const lag = w.t > w.warn ? 0.22 * w.dir : 0; for (let i = 0; i <= 16; i++) { const k = i / 16, a = w.a - lag * k * k + Math.sin(t * 3 + k * 4) * 0.03; p.push([b.x + Math.cos(a) * w.r * k, b.y - 40 + Math.sin(a) * w.r * k]); } limb(ctx, p, 34, 13, t, 1); }
    for (const h of b.hands) { c.save(); if (h.st === 'gone') c.globalAlpha = Math.max(0, 1 - h.t * 1.2); const p = [], dx = h.x - h.bx, dy = h.y - h.by, n = Math.max(5, Math.ceil(Math.hypot(dx, dy) / 44)); for (let i = 0; i <= n; i++) { const k = i / n, s = Math.sin(k * 5 + t * 3 + h.seed * 6) * 26 * k * (1 - k) * 2; p.push([h.bx + dx * k * (0.55 + 0.45 * k) + s, h.by + dy * k]); }
      if (h.st === 'hold') coil(ctx, h.x, h.y + 13, 22, 2, t, false); limb(ctx, p, 27, 9, t, 1, h.flash > 0); c = ctx;
      if (h.st === 'hold') coil(ctx, h.x, h.y + 13, 22, 2, t, true); else for (let i = -1; i < 2; i++) { const a = Math.atan2(h.vy, h.vx) + i * (0.6 + 0.15 * Math.sin(t * 9)), q = [[h.x, h.y], [h.x + Math.cos(a) * 15, h.y + Math.sin(a) * 15], [h.x + Math.cos(a + i * 0.5) * 27, h.y + Math.sin(a + i * 0.5) * 27]]; limb(ctx, q, 7, 2.4, t, 1, h.flash > 0, 0); }
      if (h.hp < h.max && h.st !== 'gone') { c.fillStyle = '#04161fd9'; c.fillRect(h.x - 31, h.y - 47, 62, 8); c.fillStyle = '#ff7d6b'; c.fillRect(h.x - 29, h.y - 45, 58 * h.hp / h.max, 4); } c.restore(); }
    for (const q of b.eyes) if (q.open > 0.02) { c.save(); c.translate(q.x, q.y); c.rotate((q.seed - 0.5) * 0.5); lidded(0, 0, 30, q.open, q.gx, q.gy, t, true); c.restore(); }
  }

  // Draw behind the body. Use only simulation state, so nothing persists across dives.
  function pressure(ctx, b, t) {
    c = ctx;
    const st = b.st, x = b.x, y = b.y, age = b.t;
    if (st === 'dead') {
      if (age > 2.4) return;
      ripple(x, y, 360, age / 0.95);
      if (effects < 2) return;
      c.save(); c.lineWidth = 1.8; c.strokeStyle = '#d1f9ff';
      for (let i = 0; i < 36; i++) {
        const u = (age - hash(i, 1, 3) * 0.55) / 1.85;
        if (u < 0 || u > 1) continue;
        const d = (0.25 + hash(i, 1, 5)) * (70 + 180 * Math.sqrt(u));
        const X = x + d * Math.cos(i * 2.4) + 10 * Math.sin(u * 9 + i), Y = y + d * 0.6 * Math.sin(i * 2.4) - 260 * u * u;
        c.globalAlpha = (1 - u) * 0.85;
        c.beginPath(); c.arc(X, Y, 2 + (i % 6) * (1 + u), 0, 7); c.stroke();
      }
      c.restore(); return;
    }
    if (st === 'sleep' || b.under || b.dark > 0.6 || b.trait === 'whale') return;
    if (b.flash > 0) ripple(x, y, 175, 1 - Math.min(1, b.flash / 0.12), '#ffedb2');
    if (st === 'stun' || st === 'rest' || st === 'pant' || st === 'roar') ripple(x, y, 240, age * 1.65);
    if (st === 'charge') wake(x, y, Math.atan2(b.vy, b.vx), 110, t);
    if (st === 'lunge' || st === 'jet' || st === 'erupt' || st === 'dash') wake(x, y, b.ang, st === 'dash' ? 36 : st === 'jet' ? 64 : 108, t);
    if (st === 'inhale') wake(x + b.dir * 135, y + 18, b.dir > 0 ? 0 : Math.PI, 130, t, true);
  }

  function boss(ctx, b, t, quiet, see = 0) {
    if (effects && b.t !== undefined) pressure(ctx, b, t);
    if (b.trait === 'kraken') return kraken(ctx, b, t, quiet);
    if (b.trait === 'swarm') return swarm(ctx, b, t, quiet);
    if (b.trait === 'eel') return eel(ctx, b, t, quiet);
    if (b.trait === 'whale') return whale(ctx, b, t, see);
    if (b.trait === 'squid') return squid(ctx, b, t);
    if (b.trait === 'worm') return worm(ctx, b, t);
    if (!quiet && b.lane) { const R = S.ARENA; redlane(ctx, b.lane, { x0: R.x0 * T, x1: R.x1 * T, y0: R.y0 * T, y1: R.y1 * T }, t); }
    if (!quiet && b.st === 'tail' && !b.left) { // how far round him the tail will reach
      c = ctx; c.save(); c.globalAlpha = 0.06 + 0.12 * b.sweep; dot('#ff4a5c', b.x, b.y, S.TAIL * b.sweep); c.globalAlpha = 0.45 + 0.35 * b.sweep; c.strokeStyle = '#ff9aa6'; c.lineWidth = 3; c.setLineDash([16, 12]); c.lineDashOffset = -t * 90; c.beginPath(); c.arc(b.x, b.y, S.TAIL, 0, 7); c.stroke(); c.restore();
    }
    c = ctx; c.save(); c.translate(b.x, b.y); c.scale(b.dir, 1);
    const st = b.st; let open = st === 'inhale' ? 1 : st === 'aim' ? 0.6 : st === 'charge' || st === 'spit' ? 0.8 : st === 'stun' ? 0.35 : 0.12;
    if (b.jaw !== undefined && st !== 'dead') open = b.jaw; // it opens and shuts, never jumps
    if (!quiet && st !== 'stun') c.rotate(Math.max(-0.2, Math.min(0.2, (b.vy || 0) * 0.0006)) + (st === 'tail' ? (b.left ? Math.sin(Math.min(1, (b.t - 0.95) / 0.5) * 3.14) * 0.32 : -0.16 * b.sweep) : 0));
    if (st === 'aim' || st === 'quake' && b.t < 0.75) c.translate(Math.sin(t * 60) * 4, 0);
    if (b.flash > 0) c.globalAlpha = 0.75;
    if (st === 'dead') { c.rotate(Math.min(1.2, b.t * 0.4)); c.globalAlpha = Math.max(0, Math.min(1, 1.6 - b.t * 0.25)); }
    const flex = !effects || st === 'dead' ? 0 : st === 'tail' ? -34 * (b.sweep || 0) : st === 'aim' ? -22 : st === 'charge' ? 18 : 9 * Math.sin(t * 3.6 - 1.2);
    const w = Math.sin(t * 2.4) * 22 + flex, j = open * 58, [A, B, C, D, E, iris] = HIDES[b.look || 0];
    poly(D, -130, -8, -235, -70 + w, -205, 0 + w * 0.5, -240, 62 + w, -130, 24); poly(C, -130, -8, -235, -70 + w, -205, w * 0.5);
    poly(C, -20, -84, -58 - flex * 0.36, -138 + Math.abs(flex) * 0.32, -98, -62); { const k = Math.sin(t * 1.9 + 1) * 12; poly(D, -30, 78, -70 + k, 128 - Math.abs(k) * 0.7, -96, 56); } // he sculls with it
    poly(B, -150, 4, -96, -66, -20, -18); poly(A, -96, -66, -10, -96, -20, -18); poly(E, -10, -96, 82, -80, 40, -14, -20, -18); poly(A, 82, -80, 150, -22 - j * 0.35, 40, -14);
    poly('#14040c', -20, -18, 40, -14, 150, -22 - j * 0.35, 142, 30 + j, 30, 34, -30, 20); // gullet
    poly(C, -150, 4, -20, -18, -30, 20, -84, 66); poly(D, -84, 66, -30, 20, 30, 34, -4, 95); poly(C, -4, 95, 30, 34, 142, 30 + j, 86, 78 + j * 0.6);
    for (let i = 0; i < 6; i++) { const u = i / 6, X = 142 - u * 92, n = 24 - i * 2; poly('#f3e9cf', X, -21 - j * 0.35 * (1 - u) + u * 6, X - 13, -20 - j * 0.35 * (1 - u) + u * 6, X - 7, -20 + n - j * 0.35 * (1 - u)); poly('#d8caa8', X - 4, 30 + j * (1 - u), X - 17, 31 + j * (1 - u), X - 10, 30 - n + j * (1 - u)); }
    for (const [i, [X, Y]] of [[-58, -24], [-78, -13], [-97, -2]].entries()) { // gills: they open one after another as he breathes, and heave when he is spent
      const out = quiet && st !== 'sleep' ? 0.1 : (0.5 + 0.5 * Math.sin(t * 2.8 - i * 0.75)) * (st === 'stun' ? 1 : st === 'inhale' ? 0.2 : 0.65), k = 3 + out * 13, h = 40 - i * 5;
      poly('#2a0b1b', X + 5, Y - 3, X - 6, Y + h, X - 6 - k, Y + h * 0.8, X - k, Y + 5); poly('#c2334f', X + 2, Y + 4, X - 5, Y + h - 6, X - 4 - k * 0.75, Y + h * 0.72, X - k * 0.7, Y + 9);
      if (out > 0.25) for (let n = 1; n < 4; n++) poly('#ff8a94', X + 1 - n, Y + 2 + n * h * 0.21, X - k * 0.72 - n, Y + 6 + n * h * 0.2, X - k * 0.7 - n, Y + 8 + n * h * 0.2, X - n, Y + 4.5 + n * h * 0.21);
      poly(A, X + 9, Y - 6, X + 4, Y - 5, X - 7, Y + h + 3, X - 2, Y + h + 2); poly(E, X + 9, Y - 6, X + 4, Y - 5, X - 1, Y + h * 0.45, X + 3, Y + h * 0.4); // the flap in front of each
    }
    const soft = st === 'stun';
    dot('#22070f', 70, -50, 27); dot(quiet ? '#3a1220' : soft ? '#ffe45c' : iris, 70, -50, 21);
    if (!quiet) { const [lx, ly] = b.gaze || [0, 0], X = 70 + lx * 7, Y = -50 + ly * 6; poly('#16040a', X, Y - 15, X + 5, Y, X, Y + 15, X - 5, Y); const u = (t + 1.3) % 4.7, lid = soft ? 0 : u < 0.22 ? Math.sin(u / 0.22 * 3.14) : 0; if (lid > 0.05) { poly(B, 43, -78, 97, -78, 97, -76 + 27 * lid, 43, -76 + 27 * lid); poly(D, 43, -24, 97, -24, 97, -24 - 25 * lid, 43, -24 - 25 * lid); } if (soft) { c.strokeStyle = '#ffe45c'; c.lineWidth = 3; c.beginPath(); c.arc(70, -50, 34 + Math.sin(t * 9) * 5, 0, 7); c.stroke(); } }
    c.restore();
  }

  const LOOT = {
    boot() { poly('#6b4a32', -8, -9, 0, -9, 1, 1, 10, 4, 10, 9, -8, 9); poly('#8f6748', -8, -9, -3, -9, -3, 8, -8, 9); poly('#3b2a1e', -8, 9, 10, 9, 10, 12, -8, 12); },
    pearl() { dot('#e9dff2', 0, 0, 7); dot('#ffffff', -2, -2, 3); },
    coins() { for (const [x, y] of [[-5, 4], [5, 5], [0, -3]]) { dot('#c9890f', x, y + 1.5, 6); dot('#ffd65c', x, y, 6); poly('#fff2b0', x - 2, y - 3, x + 1, y - 3, x - 1, y + 3, x - 3, y + 2); } },
    bottle() { poly('#3f9c7c', -5, -3, 5, -3, 5, 11, -5, 11); poly('#8fe0c0', -5, -3, -1, -3, -1, 11, -5, 11); poly('#3f9c7c', -2, -10, 2, -10, 3, -3, -3, -3); poly('#c98f55', -2, -13, 2, -13, 2, -10, -2, -10); },
    fossil() { poly('#b9a98a', -11, 0, -6, -10, 5, -11, 12, -2, 7, 9, -5, 10); poly('#e8dcc0', -11, 0, -6, -10, 5, -11, -1, 0); c.strokeStyle = '#6e5f45'; c.lineWidth = 2; c.beginPath(); for (let a = 0; a < 11; a += 0.4) c.lineTo(Math.cos(a) * a * 0.62, Math.sin(a) * a * 0.62); c.stroke(); },
    purse() { poly('#8a2f3c', -10, 12, -12, 2, -5, -6, 5, -6, 12, 2, 10, 12); poly('#c94a55', -10, 12, -12, 2, -5, -6, 0, -6, -2, 12); poly('#ffd042', -6, -7, 6, -7, 6, -4, -6, -4); poly('#c94a55', -4, -7, -7, -13, 0, -10, 7, -13, 4, -7); dot('#ffd042', 0, 3, 4); dot('#fff2b0', -1, 2, 1.8); },
    idol() { poly('#1f8f86', -8, 12, -9, -2, -5, -13, 5, -13, 9, -2, 8, 12); poly('#5fe0cf', -8, 12, -9, -2, -5, -13, 0, -13, 0, 12); poly('#0b3a38', -6, -6, -1, -5, -6, -2); poly('#0b3a38', 6, -6, 1, -5, 6, -2); poly('#0b3a38', -4, 3, 4, 3, 3, 8, -3, 8); },
  };
  function find(ctx, o, open, t) { // resting on the floor, 16px below (0,0)
    c = ctx; c.save(); c.translate(o.x + (o.flash > 0 ? Math.sin(t * 80) * 2 : 0), o.y);
    if (o.kind === 'clam') {
      const g = open ? 13 : 2;
      poly('#8a5a86', -17, 9, 17, 9, 11, 18, -11, 18); poly('#b57fb0', -17, 9, 0, 9, -4, 18, -11, 18);
      if (open) { poly('#4a2746', -15, 9, 15, 9, 12, 9 - g, -12, 9 - g); LOOT.pearl(); }
      poly('#c99ac4', -17, 9 - g, -9, -3 - g, 9, -3 - g, 17, 9 - g); poly('#e6c4e2', -17, 9 - g, -9, -3 - g, 0, -3 - g, -3, 9 - g);
    } else if (o.kind === 'crate') {
      c.rotate(0.1); poly('#8a5c34', -16, -12, 16, -12, 16, 17, -16, 17); poly('#b57d48', -16, -12, 16, -12, -16, 17); poly('#5f3d20', -16, -1, 16, -1, 16, 3, -16, 3); poly('#d8a266', -16, -12, 16, -12, 16, -8, -16, -8);
    } else if (o.kind === 'idol') { poly('#3a2440', -14, 18, -10, 10, 10, 10, 14, 18); LOOT.idol(); }
    else { c.translate(0, 5); LOOT[o.kind](); }
    c.restore();
  }

  // What a gang guards: a chest chained shut in the ribs of a wreck, with one lock for each of them.
  function hoard(q, t) {
    const open = !q.left, snap = q.snap || 0, u = open ? 1 - snap : 0, lift = open ? Math.min(1, u * 3.2) : 0, rattle = snap > 0.6 ? Math.sin(t * 70) * (snap - 0.6) * 6 : 0;
    c.translate(q.x, q.y + 17); c.scale(1.18, 1.18);
    // the wreck: ribs, a keel and a stump of mast with the gang's lamp on it
    for (const [x, h, w, a] of [[-47, 56, 9, '#3d2c22'], [-29, 72, 8, '#4a3528'], [29, 66, -8, '#4a3528'], [47, 46, -9, '#3d2c22']]) { poly(a, x - 5, 0, x - w - 4, -h * 0.55, x + w * 0.2 - 2, -h, x + w * 0.2 + 3, -h + 4, x - w + 4, -h * 0.5, x + 5, 0); poly('#6b4d38', x - 5, 0, x - w - 4, -h * 0.55, x + w * 0.2 - 2, -h, x - w, -h * 0.5, x - 1, 0); }
    poly('#4a3528', -56, 1, -50, -8, 50, -10, 57, 1); poly('#6b4d38', -56, 1, -50, -8, 50, -10, 40, -5, -44, -3);
    poly('#4f9a6a', -44, -1, -47, -12, -41, -5, -38, -15, -36, -1); poly('#3c7f57', 40, -1, 43, -14, 46, -5, 50, -10, 50, -1);
    c.save(); c.translate(-29, -70); poly('#3a2a20', -2, 2, 0, -2, 15, -6, 15, -3); c.translate(14, -4); c.rotate(Math.sin(t * 1.2) * 0.12);
    poly('#2b333b', -1, 0, 1, 0, 1, 6, -1, 6); poly('#2b333b', -5, 6, 5, 6, 6, 9, -6, 9); poly(open ? '#ffd65c' : '#e2483d', -4.5, 9, 4.5, 9, 5.5, 18, -5.5, 18); poly(open ? '#fff2b0' : '#ff9a7a', -2, 10, 2, 10, 2.5, 17, -2.5, 17); poly('#2b333b', -6, 18, 6, 18, 4, 21, -4, 21); c.restore();
    c.translate(rattle, 0);
    if (open) { // lid up, gold light out of it
      const k = lift * (0.85 + 0.15 * Math.sin(t * 3)); const glow = c.createLinearGradient(0, -28, 0, -104); glow.addColorStop(0, '#ffe27acc'); glow.addColorStop(1, '#ffe27a00'); c.globalAlpha = 0.5 * k; poly(glow, -24, -28, 24, -28, 44, -104, -44, -104); poly(glow, -14, -28, 14, -28, 24, -104, -24, -104); c.globalAlpha = 1;
      const h = 8 + 19 * lift; poly('#4a2a1a', -29, -26, -26, -26 - h, 26, -26 - h, 29, -26); poly('#6e4228', -25, -27, -22, -23 - h, 22, -23 - h, 25, -27); poly('#d9a02c', -29, -26, -26, -26 - h, -22, -26 - h, -24, -26); poly('#d9a02c', 29, -26, 26, -26 - h, 22, -26 - h, 24, -26); poly('#f4c84e', -26, -26 - h, 26, -26 - h, 25, -22 - h, -25, -22 - h);
      poly('#ffd65c', -26, -26, -12, -31, 2, -28, 14, -32, 26, -26); poly('#fff2b0', -14, -29, -8, -31, -6, -28);
    } else {
      poly('#7a4a2b', -30, -26, -26, -39, -14, -46, 14, -46, 26, -39, 30, -26); poly('#a5683d', -30, -26, -26, -39, -14, -46, 6, -46, -8, -26); poly('#c4834f', -26, -39, -14, -46, 6, -46, 2, -41);
      for (const x of [-1, 1]) poly('#d9a02c', x * 30, -26, x * 26, -39, x * 20, -42.5, x * 23, -26);
    }
    poly('#6b3f25', -28, -26, 28, -26, 26, 0, -26, 0); poly('#95603a', -28, -26, 8, -26, -6, 0, -26, 0); poly('#55301b', -27, -13, 27, -13, 27, -11, -27, -11);
    poly('#f4c84e', -30, -28, 30, -28, 30, -23, -30, -23); poly('#c98f1e', -30, -24.5, 30, -24.5, 30, -23, -30, -23);
    for (const x of [-1, 1]) { poly('#d9a02c', x * 28, -23, x * 21, -23, x * 20, 0, x * 26, 0); poly('#f4c84e', x * 27, -6, x * 14, 0, x * 26, 0); }
    // the chains: one goes with each of the gang
    const n = q.n, mid = (n - 1) / 2, link = (x, y, up) => { c.beginPath(); c.ellipse(x, y, up ? 2.6 : 1.3, 3.4, 0, 0, 7); c.stroke(); };
    for (let i = 0; i < n; i++) {
      const x = (i - mid) * (n > 3 ? 13.5 : 18);
      if (i < q.left) {
        for (const [col, w] of [['#10161c', 4.4], ['#9fb0bd', 1.9]]) { c.strokeStyle = col; c.lineWidth = w; for (let j = 0; j < 9; j++) link(x, -46 + Math.abs(i - mid) * 1.6 + j * (42 - Math.abs(i - mid) * 1.6) / 8, j % 2); }
        c.save(); c.translate(x, -24); c.rotate(Math.sin(t * 2 + i) * 0.06 + rattle * 0.12); c.strokeStyle = '#10161c'; c.lineWidth = 5; c.beginPath(); c.arc(0, 1, 4, 3.14, 6.28); c.stroke(); c.strokeStyle = '#d5dee4'; c.lineWidth = 2.4; c.stroke();
        poly('#10161c', -7.5, 0, 7.5, 0, 7.5, 13.5, 0, 16.5, -7.5, 13.5); poly('#c23b33', -6, 1.5, 6, 1.5, 6, 12.5, 0, 15, -6, 12.5); poly('#ec6a55', -6, 1.5, 6, 1.5, -6, 9); dot('#2a0d0d', 0, 6.2, 1.8); poly('#2a0d0d', -0.9, 6.5, 0.9, 6.5, 1.5, 11, -1.5, 11); c.restore();
      } else { // broken: it falls off and lies in the sand
        const v = i === q.left ? 1 - snap : 1, f = Math.min(1, v * 2.2), side = i % 2 ? 1 : -1;
        c.save(); c.translate(x + (side * (36 + i * 4) - x) * f - rattle, -40 + 38 * f * f); c.rotate(side * f * 1.5); for (const [col, w] of [['#10161c', 4.4], ['#7d8d99', 1.9]]) { c.strokeStyle = col; c.lineWidth = w; for (let j = 0; j < 3; j++) link(0, (j - 1) * 5.4, j % 2); } c.restore();
      }
    }
  }

  function scene(ctx, q, t) {
    c = ctx; c.save();
    if (q.kind === 'feast') { // something big came down here. Less of it every second
      const k = Math.max(0, Math.min(1, q.left / 45)), f = Math.sin(t * 0.9) * 3; c.translate(q.x, q.y + f); c.rotate(0.12 + Math.sin(t * 0.6) * 0.03);
      c.strokeStyle = '#efe6d2'; c.lineWidth = 5; c.beginPath(); c.moveTo(-74, 0); c.lineTo(46, 0); c.stroke(); c.lineWidth = 3.4; c.beginPath(); for (let i = 0; i < 8; i++) { const x = -50 + i * 11, l = 11 + 15 * Math.sin((i + 1) / 9 * 3.14); c.moveTo(x, 0); c.quadraticCurveTo(x + 6, -l * 0.6, x - 2, -l); c.moveTo(x, 0); c.quadraticCurveTo(x + 6, l * 0.6, x - 2, l); } c.stroke();
      if (k > 0) { const h = 32 * (0.35 + 0.65 * k), a = -40 + 40 * (1 - k); poly('#5c7284', a, 0, a + 24, -h, 34, -h * 0.95, 52, 0); poly('#7d95a6', a + 24, -h, 34, -h * 0.95, 40, -h * 0.4, a + 14, -h * 0.35); poly('#c9d3d6', a, 0, 52, 0, 34, h * 0.9, a + 24, h); for (let i = 0; i < 4; i++) poly('#a8323f', a + 14 + i * 17, -h * 0.5 + (i % 2) * h * 0.7, a + 24 + i * 17, -h * 0.65 + (i % 2) * h * 0.7, a + 27 + i * 17, -h * 0.2 + (i % 2) * h * 0.7, a + 15 + i * 17, -h * 0.15 + (i % 2) * h * 0.7); }
      poly('#6a8194', 40, -25, 72, -17, 88, 3, 66, 5, 44, 0); poly('#c9d3d6', 44, 0, 66, 7, 80, 10, 60, 23, 40, 22); c.strokeStyle = '#12202c'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(60, -12); c.lineTo(68, -4); c.moveTo(68, -12); c.lineTo(60, -4); c.stroke(); for (let i = 0; i < 4; i++) poly('#ffffff', 84 - i * 6, 4, 80 - i * 6, 4, 82 - i * 6, 9);
      poly('#5c7284', -70, 0, -96, -27, -86, 0, -98, 22);
    } else hoard(q, t);
    c.restore();
  }

  function item(ctx, it, x, y, t) {
    c = ctx; c.save(); c.translate(x, y + Math.sin(t * 3 + x) * 2);
    if (it.ore !== undefined) { const [lo, mid, hi] = ORE[it.ore]; poly(lo, -8, 0, 0, -10, 8, 0, 0, 9); poly(mid, -8, 0, 0, -10, 0, 9); poly(hi, -8, 0, 0, -10, -2, -1); }
    else if (it.find) { c.scale(0.85, 0.85); LOOT[it.find](); }
    else { c.rotate(Math.PI); c.scale(0.7, 0.7); const F = S.FISH[it.kind]; gild = !!F.gold; try { DRAW[F.look || it.kind]({ seed: 0 }, 0, 0, 0); } finally { gild = false; } }
    c.restore();
  }

  root.Art = { set effects(level) { effects = level; }, set base(n) { below = n; }, set lair(v) { abyssal = v || false; }, limb, coil, kraken, rock: y => stone(y, STONE), gloom, night, bolt, bell, hole, tile, plant, fish, pet, beams, bean, arm, ropes, FIT, side, tide, shot, net, muzzle, sack, sackSize, boat, trophy, boss, fry, arc, lane, current, wave, reach, geyser, lava, mine, item, scene, find, water, poly, hash, ORE, STONE, shade, use: ctx => { c = ctx; } };
})(self);
