// Deep Bean: camera, controls, sound, HUD and the boat. The rules live in sim.js.
(async () => {
  const S = Sim, A = Art, { T, W, H } = S;
  const $ = id => document.getElementById(id), cv = $('view'), g = await startRenderer(cv);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const RUN = /[?&]run\b/.test(location.search), NEAR = /[?&]almost\b/.test(location.search), KEY = storagePrefix + (RUN ? 'run.v1' : NEAR ? 'almost.v1' : 'save.v1'); // ?run: a second save from nothing, with its times written down

  // ------------------------------------------------------------ save
  let save = S.newSave();
  if (NEAR) save = S.nearly(); // ?almost: a third save, one minnow away from everything
  if (/[?&](run|almost)=new\b/.test(location.search)) { try { localStorage.removeItem(KEY); history.replaceState(null, '', location.pathname + (RUN ? '?run' : '?almost') + (previewSlot ? '&slot=native' : '')); } catch (e) { /* no storage: it is new anyway */ } } // start the run again
  const adopt = d => { if (d && d.gear) {
    save = { ...S.newSave(), ...d, gear: { ...S.newSave().gear, ...d.gear }, fit: d.fit }; S.refit(save);
    if (!d.kit) { const i = d.gear.bag || 0, was = i < 5 ? [16, 26, 40, 58, 80][i] : 80 + 18 * (i - 4); while (S.level('bag', save.gear.bag) < was) save.gear.bag++; } // there are more bags now: nobody's shrinks
  } };
  try { adopt(window.deepBeanSave || JSON.parse(localStorage.getItem(KEY))); } catch (e) { /* no storage: play without it */ }
  if (NEAR && !save.topped) { save.topped = true; save.money += 100000; } // begun when it came with half as much
  const app = window.webkit && window.webkit.messageHandlers; // set when running inside the iPhone app
  const buzz = k => { if (app && app.buzz) app.buzz.postMessage(k); };
  const marks = () => { // everything worth a time: bosses, guardians, gear, pets
    const o = {}; if (save.won) o['Beat The Old Gulper'] = 1; for (const k in save.slain) if (save.slain[k]) o['Beat ' + S.layer(+k).boss + (k > S.LAYERS.length ? ' again, layer ' + k : '')] = 1;
    for (const k in save.felled) if (save.felled[k]) o['Beat ' + S.FISH[k].name] = 1; for (const k in save.gear) for (let i = 1; i <= save.gear[k]; i++) o[`${S.GEAR[k].name} ${i}`] = 1; for (const k in save.kit) if (save.kit[k]) o[S.KIT[k].name] = 1; for (const k in save.pets) if (save.pets[k]) o['Pet ' + k + ' ' + S.petLv(save, k)] = 1; return o;
  };
  const jot = () => { if (!RUN) return; save.log = save.log || []; const had = new Set(save.log.map(q => q.what)); for (const what in marks()) if (!had.has(what)) save.log.push({ min: +((save.clock || 0) / 60).toFixed(1), dive: save.dives, money: save.money, what }); };
  const store = () => { jot(); if (app && app.save) app.save.postMessage(JSON.stringify(save)); try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* same */ } };

  // ------------------------------------------------------------ sound
  let ac = null, muted = false;
  const wake = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume().catch(() => {}); } catch (e) { ac = null; } };
  function tone(f0, f1, dur, type = 'sine', vol = 0.15, wait = 0) {
    if (!ac || muted) return;
    const o = ac.createOscillator(), v = ac.createGain(), t = ac.currentTime + wait;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(vol, t + 0.008); v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(v).connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  let hiss = null;
  function noise(dur, freq, vol) {
    if (!ac || muted) return;
    if (!hiss) { hiss = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const n = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain(), t = ac.currentTime;
    n.buffer = hiss; f.type = 'lowpass'; f.frequency.value = freq; v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f).connect(v).connect(ac.destination); n.start(t, Math.random() * 0.4, dur);
  }

  // ------------------------------------------------------------ view
  let redraw = true, vw = 1, vh = 1, dpr = 1, base = 1, zoom = 1;
  const cam = { x: W * T / 2, y: 0 };
  const tiles = new VectorBatch(g.renderer), chunks = new Map();
  const evicted = [], visible = new Set();
  let tileSize;
  // Release only after submitting the frame. A mining event or the ghost's
  // occlusion pass may invalidate a chunk that a sprite still references.
  function discard(k) {
    const target = chunks.get(k);
    if (target) { evicted.push(target); chunks.delete(k); }
  }
  function clearTiles() { for (const k of chunks.keys()) discard(k); }
  function releaseTiles() {
    // At wide boss zoom the visible set can exceed the usual memory budget.
    // Trim only the older entries, never a tile we need again next frame.
    const budget = Math.min(60, Math.floor(12000000 / (tileSize * tileSize)));
    while (chunks.size > Math.max(visible.size, budget)) discard(chunks.keys().next().value);
    for (const target of evicted) target.destroy(true);
    evicted.length = 0;
  }
  const CH = 11, // goes into 110, so tiles land on the same pixels when the map changes
     PAD = 12;
  function resize() {
    vw = Math.max(1, innerWidth); vh = Math.max(1, innerHeight);
    // Keep the physical pixel count within a 4K framebuffer on high-DPI monitors.
    dpr = Math.min(2, devicePixelRatio || 1, Math.sqrt(8294400 / (vw * vh)));
    redraw = true;
    g.renderer.resize(Math.round(vw * dpr), Math.round(vh * dpr));
    base = Math.max(0.6, Math.sqrt(vw * vh / (860 * 530))); clearTiles();
    tileSize = Math.ceil((CH * T + PAD * 2) * Math.min(1.75, base * dpr));
  }
  addEventListener('resize', resize); resize();
  // Safari keeps the shop cards at their old height after a turn of the phone, so lay them out afresh.
  const relay = () => { const g = document.getElementById('gear'), y = g.parentElement.scrollTop; g.style.display = 'none'; void g.offsetHeight; g.style.display = ''; g.parentElement.scrollTop = y; };
  addEventListener('resize', () => { relay(); setTimeout(relay, 350); });
  function chunk(cx, cy) {
    const k = cx + ',' + cy;
    visible.add(k);
    let q = chunks.get(k);
    if (!q) {
      const size = tileSize;
      const res = size / (CH * T + PAD * 2);
      q = PIXI.RenderTexture.create({ width: size, height: size });
      const x = tiles;
      x.begin(); x.scale(res, res); x.translate(PAD - cx * CH * T, PAD - cy * CH * T);
      for (let j = cy * CH; j < Math.min(H, cy * CH + CH); j++) for (let i = cx * CH; i < Math.min(W, cx * CH + CH); i++) A.tile(x, s.g, i, j);
      x.capture(q); A.use(g);
      chunks.set(k, q);
    }
    else { chunks.delete(k); chunks.set(k, q); }
    return q;
  }
  const dirty = (x, y) => { for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) discard(Math.floor((x + i) / CH) + ',' + Math.floor((y + j) / CH)); };

  // ------------------------------------------------------------ state
  let s = S.startDive(save, 20261228), mode = 'home', t = 0, shake = 0, tilt = 0, stabT = 0, ghost = null, last = null;
  let bag = { x: 0, y: 0, vx: 0, vy: 0 }, heft = 0, parts = [], words = [], toastT = 0, beat = 0, freeze = 0, lastWarn = {};
  // What you see eases toward where he is really aiming; hits still use the exact direction.
  let aimA = 0, turn = 1, sway = 0, gunA = 0, glint = 0;
  function easeAim(dt) {
    const p = s.p, d = Math.atan2(Math.sin(Math.atan2(p.ay, p.ax) - aimA), Math.cos(Math.atan2(p.ay, p.ax) - aimA));
    aimA += d * (1 - Math.exp(-dt * (stabT > 0 ? 30 : 10)));
    const h = s.shot, to = h ? Math.atan2(h.y - p.y, h.x - p.x) : aimA; // the gun follows its line until the spear is back
    gunA += Math.atan2(Math.sin(to - gunA), Math.cos(to - gunA)) * (1 - Math.exp(-dt * (h ? 30 : 14)));
    glint = Math.max(0, glint - dt * 3.2);
    const c = Math.cos(aimA), side = Math.abs(c) < 0.12 ? Math.sign(turn) || 1 : Math.sign(c); // no flickering when aiming straight up
    turn += (side - turn) * (1 - Math.exp(-dt * 16));
    sway += (Math.min(shake, 16) - sway) * (1 - Math.exp(-dt * 14)); // a swell, not a jolt
  }
  function tow(dt) { // the sack swings on its rope behind you
    const p = s.p, full = S.strain(s);
    heft += (full - heft) * Math.min(1, dt * 5);
    const L = 20 + A.sackSize(heft) * 0.35, drag = Math.max(0, 1 - 2.2 * dt);
    bag.vx *= drag; bag.vy = bag.vy * drag + (60 + 200 * heft) * dt;
    const ox = bag.x, oy = bag.y;
    bag.x += bag.vx * dt; bag.y += bag.vy * dt;
    const dx = bag.x - p.x, dy = bag.y - p.y, d = Math.hypot(dx, dy) || 1;
    if (d > L) { bag.x = p.x + dx / d * L; bag.y = p.y + dy / d * L; }
    if (dt > 0) { bag.vx = Math.max(-400, Math.min(400, (bag.x - ox) / dt)); bag.vy = Math.max(-400, Math.min(400, (bag.y - oy) / dt)); }
  }
  const bubble = (x, y, n = 1, sp = 8) => { for (let i = 0; i < n; i++) parts.push({ x: x + (Math.random() - 0.5) * sp, y: y + (Math.random() - 0.5) * sp, vx: (Math.random() - 0.5) * 20, vy: -40 - Math.random() * 40, r: 1.5 + Math.random() * 3, life: 1.6, b: 1 }); };
  const chips = (x, y, col, n) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 40 + Math.random() * 130; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 2 + Math.random() * 4, life: 0.5 + Math.random() * 0.4, col }); } };
  const word = (x, y, text, col, size = 15) => words.push({ x, y, text, col, size, life: 0.9 });
  function toast(text, secs = 1.8) { $('toast').textContent = text; $('toast').classList.add('on'); toastT = secs; }
  function warn(key, text, every = 8) { if (t - (lastWarn[key] || -99) > every) { lastWarn[key] = t; toast(text); } }

  // Everyday, good, great, rare: each step up is brighter, bigger and climbs further up the scale.
  const PRIZE = [
    { col: '#ffffff', size: 13, life: 0.8, sparks: 0, notes: [392] },
    { col: '#8dffa0', size: 16, life: 1, sparks: 4, notes: [523, 659] },
    { col: '#dba6ff', size: 19, life: 1.3, sparks: 8, notes: [587, 740, 880] },
    { col: '#ffd65c', size: 23, life: 1.8, sparks: 14, notes: [659, 831, 988, 1319] },
  ];
  function took(e) {
    const k = S.TIER[e.item.name] || 0, P = PRIZE[k], lift = 1 + 0.12 * Math.min(1, e.item.value / 340); // within a step, worth more is a touch higher
    if (e.many && k < 3) { tone(P.notes[0] * lift, P.notes[0] * lift, 0.07, 'sine', 0.09); chips(e.x, e.y, P.col, 3); return; } // the haul has one label for all of it
    if (e.many) e.y -= 46;
    word(e.x, e.y - 14 - k * 3, `${e.item.name} $${e.item.value.toLocaleString()}, ${e.item.kg}kg`, P.col, P.size);
    words[words.length - 1].life = P.life;
    P.notes.forEach((f, i) => tone(f * lift, f * lift, i === P.notes.length - 1 ? 0.12 + k * 0.07 : 0.09, 'sine', 0.13, i * 0.075));
    chips(e.x, e.y, P.col, P.sparks);
    if (k > 1) buzz(k > 2 ? 'medium' : 'light');
  }

  const BUZZ = { crit: 'medium', hurt: 'heavy', kill: 'light', break: 'light', slam: 'heavy', felled: 'win', bossdead: 'win', found: 'light', clink: 'soft' };
  function handle(e) {
    if (e.pet) { if (e.amount) { word(e.x + 14, e.y - 24, e.amount, '#8fe3ff', 13); chips(e.x, e.y, '#8fe3ff', 3); tone(320, 180, 0.05, 'square', 0.05); } if (!/hit|crit|dig/.test(e.e)) handle({ ...e, pet: false }); return; }
    if (BUZZ[e.e]) buzz(BUZZ[e.e]);
    if (e.e === 'fetch') { tone(660, 990, 0.09, 'sine', 0.09); bubble(e.x, e.y, 4, 12); }
    else if (e.e === 'spot') { [880, 1175].forEach((f, i) => tone(f, f, 0.09, 'sine', 0.06, i * 0.09)); warn(e.gold ? 'gold' + Math.round(e.tx) : e.trap ? 'trap' : 'spot', save.pet === 'gold' ? (e.gold ? 'Goldie has found one of her own! Follow her' : e.trap ? 'Goldie is nervous. Something is hiding here' : 'Goldie has found something') : e.trap ? 'Your cuttlefish is wary. Something is hiding here' : 'Your cuttlefish found something', 40); }
    else if (e.e === 'breath') { bubble(e.x, e.y, 18, 26); word(e.x, e.y - 40, 'Air +25', '#9ff7ff', 18); tone(300, 900, 0.3, 'sine', 0.12); toast('Your cuttlefish brought you air', 2.4); }
    else if (e.e === 'grab') { bubble(e.x, e.y, 6, 18); tone(260, 150, 0.12, 'triangle', 0.12); warn('grab', 'Your shark has hold of it. Hit it now', 40); }
    else if (e.e === 'guard') { word(e.x, e.y - 22, 'Blocked', '#8fe3ff', 16); bubble(e.x, e.y, 9, 26); tone(180, 320, 0.12, 'triangle', 0.14); }
    else if (e.e === 'tore') { word(e.x, e.y - 18, 'Tore free', '#ffb3a0', 14); noise(0.12, 1800, 0.1); warn('tore' + e.name, `${e.name} tore through. You need net level ${e.lv}`, 25); }
    else if (e.e === 'cower') { bubble(e.x, e.y, 6, 26); warn('cower', 'Your shark scared it off for now', 40); }
    else if (e.e === 'plug') { word(e.x, e.y - 60, 'Plugged!', '#ffe45c', 22); shake = 6; noise(0.3, 700, 0.2); tone(300, 90, 0.3, 'square', 0.08); }
    else if (e.e === 'knot') { shake = 6; freeze = 0.05; chips(e.x, e.y, '#8ff7ff', 26); bubble(e.x, e.y, 10, 30); tone(1175, 520, 0.24, 'triangle', 0.13); word(e.x, e.y - 26, e.left ? `${e.left} left` : 'His heart is bare!', '#8ff7ff', e.left ? 17 : 22); if (!e.left) toast('Now cut his heart!', 2); }
    else if (e.e === 'veiled') { word(e.x, e.y - 26, 'Guarded', '#8ff7ff', 15); chips(e.x, e.y, '#8ff7ff', 4); tone(900, 700, 0.09, 'sine', 0.09); warn('veiled', 'The glowing knots guard his heart. Low ones first, before the acid', 7); }
    else if (e.e === 'scene') { const c = e.c, feast = c.kind === 'feast'; [392, 523, 784].forEach((f, i) => tone(f, f, 0.14, 'triangle', 0.1, i * 0.1)); toast(feast ? (save.gear.net ? 'A feeding frenzy! Net them while they’re busy' : 'A feeding frenzy! They’re worth a lot, and too busy to notice you') : `${c.name}${/s$/.test(c.name) ? '’' : '’s'} treasure! Beat all ${c.n} to break the chains`, 4.2); }
    else if (e.e === 'eaten') { if (Math.hypot(e.x - s.p.x, e.y - s.p.y) < 700) toast('Nothing left but bones. The frenzy is over', 2.6); }
    else if (e.e === 'gang') { const q = e.c; chips(q.x, q.y - 16, '#9fb0bd', 14); [1900, 1250, 2300].forEach((f, i) => tone(f, f * 0.6, 0.07, 'square', 0.035, i * 0.05)); if (q.left) { word(e.x, e.y - 40, q.left === 1 ? 'One lock left' : `${q.left} locks left`, '#ffb3a0', 18); shake = Math.max(shake, 3); } else { chips(q.x, q.y - 24, '#ffd65c', 40); shake = 7; buzz('win'); [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.16, 'triangle', 0.13, i * 0.09)); toast(`The chest is open! $${q.worth.toLocaleString()} if you get it home`, 3.4); } }
    else if (e.e === 'stab') { stabT = 1; A.FIT.hand = !A.FIT.hand; noise(0.1, 1800, 0.05); }
    else if (e.e === 'fire') { noise(0.14, 2600, 0.16); tone(520, 130, 0.14, 'triangle', 0.16); bubble(e.x + s.p.ax * 24, e.y + s.p.ay * 24, 6, 8); }
    else if (e.e === 'hit' && e.mini && SHRUG[e.kind]) { word(e.x, e.y - 16, e.amount, '#c9b3c0', 13); tone(120, 70, 0.09, 'triangle', 0.18); warn(e.kind, SHRUG[e.kind], 9); }
    else if (e.e === 'hit' && e.mini) { word(e.x, e.y - 16, e.amount, '#c9b3c0', 13); tone(120, 70, 0.09, 'triangle', 0.18); warn('tough', 'It shrugs that off. Hit it while it’s dizzy', 10); }
    else if (e.e === 'hit' && e.worm) { word(e.x, e.y - 16, e.amount, '#c9b3c0', 13); chips(e.x, e.y, '#b9604f', 4); tone(120, 70, 0.09, 'triangle', 0.18); warn('worm', 'Its skin is too thick. Shoot down its throat when it opens', 12); }
    else if (e.e === 'hit' && e.hide) { word(e.x, e.y - 16, e.amount, '#c9b3c0', 13); chips(e.x, e.y, '#7d3357', 4); tone(120, 70, 0.09, 'triangle', 0.18); warn('hide', 'Its hide is too thick. Hit the eye when it glows yellow', 14); }
    else if (e.e === 'hit') { word(e.x, e.y - 16, e.amount, '#ff9a5c'); chips(e.x, e.y, '#ff8d7a', 5); tone(230, 90, 0.1, 'triangle', 0.2); freeze = 0.03; }
    else if (e.e === 'hit' && e.soft) chips(e.x, e.y, '#ff7d9a', 4);
    else if (e.e === 'crit') { word(e.x, e.y - 20, e.amount, '#ff6a2b', 24); chips(e.x, e.y, '#ffe45c', 10); tone(520, 120, 0.16, 'square', 0.1); shake = 5; freeze = 0.05; }
    else if (e.e === 'kill') { chips(e.x, e.y, '#ffd0a8', 10); bubble(e.x, e.y, 6, 20); tone(420, 160, 0.14, 'triangle', 0.18); }
    else if (e.e === 'chip') { chips(e.x, e.y, rockCol(e), 4); noise(0.08, 900, 0.18); }
    else if (e.e === 'break') { chips(e.x, e.y, rockCol(e), 12); noise(0.18, 600, 0.3); dirty(e.tx, e.ty); }
    else if (e.e === 'found') { chips(e.x, e.y, '#ffe9b0', 14); bubble(e.x, e.y, 8, 20); [660, 880, 1100].forEach((f, i) => tone(f, f, 0.12, 'triangle', 0.13, i * 0.07)); if (e.kind === 'idol') { shake = 12; tone(75, 40, 1.6, 'sawtooth', 0.2); } }
    else if (e.e === 'woke') { word(e.x, e.y - 26, '!', '#ff4460', 30); words[words.length - 1].life = 1.8; }
    else if (e.e === 'veil') { noise(0.8, 1200, 0.08); [740, 622, 554].forEach((f, i) => tone(f, f * 0.97, 0.5, 'sine', 0.06, i * 0.12)); }
    else if (e.e === 'caught') { shake = 6; freeze = 0.08; word(e.x, e.y - 40, 'Found her!', '#ffe45c', 22); chips(e.x, e.y, '#ffb75c', 18); [523, 784, 1047].forEach((f, i) => tone(f, f, 0.12, 'triangle', 0.11, i * 0.07)); }
    else if (e.e === 'fake') { word(e.x, e.y - 30, 'Not her', '#9ff0ff', 16); chips(e.x, e.y, '#cfe6ea', 18); noise(0.2, 2400, 0.14); tone(900, 200, 0.25, 'sine', 0.1); warn('fake', 'Only the real one breathes. Look for bubbles', 8); }
    else if (e.e === 'chink') { word(e.x, e.y - 46, e.left > 0 ? 'Crack!' : 'Shattered!', '#ffe45c', 22); chips(e.x, e.y, '#b8a5ff', 22); chips(e.x, e.y, '#ffffff', 8); shake = 7; freeze = 0.06; tone(1900, 700, 0.18, 'square', 0.08); }
    else if (e.e === 'cut') { word(e.x, e.y - 26, e.left ? `${e.left} left` : 'All cut!', '#ffe45c', 20); chips(e.x, e.y, '#4f9a4c', 20); bubble(e.x, e.y, 10, 30); tone(420, 120, 0.2, 'square', 0.1); noise(0.12, 900, 0.16); }
    else if (e.e === 'bloom') { shake = 8; chips(e.x, e.y - 20, '#ff5a9a', 26); [392, 523, 659].forEach((f, i) => tone(f, f, 0.16, 'triangle', 0.12, i * 0.08)); toast('She’s open! Get in there', 2.2); }
    else if (e.e === 'leap') { sparks.push({ x0: e.x, y0: e.y, x1: e.tx, y1: e.ty, t: 0.22, seed: Math.random() }); tone(1500, 500, 0.09, 'sawtooth', 0.05); noise(0.05, 3400, 0.07); }
    else if (e.e === 'bleed') { word(e.x + (Math.random() - 0.5) * 20, e.y - 14, e.n, '#ff8f9c', 13); chips(e.x, e.y, '#d8455a', 3); }
    else if (e.e === 'tied') { word(e.x, e.y - 26, 'tied up!', '#ffe9b0', 16); tone(260, 160, 0.14, 'triangle', 0.12); }
    else if (e.e === 'sip') { word(e.x, e.y - 34, '+' + e.n, '#8ff0a4', 13); tone(500, 760, 0.07, 'sine', 0.05); }
    else if (e.e === 'braced') { tone(220, 180, 0.12, 'square', 0.06); chips(e.x, e.y, '#8fd694', 8); }
    else if (e.e === 'tide') { noise(0.35, 700, 0.24); tone(120, 300, 0.25, 'sine', 0.13); bubble(e.x, e.y, 12, 40); }
    else if (e.e === 'laser') { if (e.big) { shake = Math.max(shake, 5); tone(180, 60, 0.4, 'sawtooth', 0.13); tone(1400, 200, 0.35, 'square', 0.05); buzz('medium'); } else tone(1700, 420, 0.1, 'sawtooth', 0.045); chips(e.tx, e.ty, '#b6ff8a', e.big ? 16 : 5); }
    else if (e.e === 'swell2') { word(e.x, e.y - 34, 'Puff!', '#ffd04a', 18); bubble(e.x, e.y, 18, 60); tone(150, 520, 0.16, 'sine', 0.16); noise(0.14, 800, 0.16); }
    else if (e.e === 'gulped') { word(e.x, e.y - 52, e.n > 1 ? `Gulp! ${e.n} fish` : 'Gulp!', '#ff9fd0', 17); bubble(e.x, e.y, 9, 22); tone(300, 90, 0.18, 'sine', 0.2); tone(120, 200, 0.1, 'sine', 0.14, 0.18); }
    else if (e.e === 'burp') { word(e.x, e.y - 24, 'Burp!', '#ff9fd0', 18); bubble(e.x, e.y, 12, 26); bubble(e.tx, e.ty, 16, 50); shake = Math.max(shake, 4); tone(95, 60, 0.35, 'sawtooth', 0.16); }
    else if (e.e === 'curse') toast(e.n ? `The idol is cursed! ${e.n === 1 ? 'A hunter is' : e.n + ' hunters are'} coming for you` : 'The idol is cursed, but nothing was close enough to notice', 3.6);
    else if (e.e === 'puff') { bubble(e.x, e.y, 8, 24); tone(140, 420, 0.18, 'sine', 0.12); }
    else if (e.e === 'mimic') { shake = 6; tone(700, 160, 0.3, 'square', 0.08); }
    else if (e.e === 'shove') { bubble(e.x, e.y, 10, 26); tone(150, 60, 0.18, 'square', 0.1); shake = Math.max(shake, 4); }
    else if (e.e === 'cast') { noise(0.3, 900, 0.16); tone(240, 90, 0.22, 'triangle', 0.16); bubble(e.x + s.p.ax * 24, e.y + s.p.ay * 24, 9, 14); }
    else if (e.e === 'snag') { bubble(e.x, e.y, 3, 14); tone(380 + Math.min(12, e.n) * 55, 480 + Math.min(12, e.n) * 55, 0.06, 'triangle', 0.09); }
    else if (e.e === 'netted') { tone(210, 150, 0.07, 'triangle', 0.1); if (e.fry) word(e.x, e.y - 34, `${e.fry} piranhas!`, '#ffe45c', 18 + Math.min(8, e.fry)); else if (e.n > 2) { word(e.x, e.y - 34, `${e.n} caught, $${e.worth.toLocaleString()}`, '#ffe45c', 18 + Math.min(8, e.n)); [523, 659, 784].forEach((f, i) => tone(f, f, 0.08, 'triangle', 0.08, i * 0.06)); } }
    else if (e.e === 'crank') { if (armed()) noise(0.03, 2400, 0.035); if (s.shot && s.shot.haul) bubble(e.x, e.y, 2, 14); }
    else if (e.e === 'scatter') { if (Math.hypot(e.x - s.p.x, e.y - s.p.y) < 420) { noise(0.16, 1500, 0.07); bubble(e.x, e.y, 7, 70); } }
    else if (e.e === 'dock') { if (armed()) tone(210, 150, 0.07, 'triangle', 0.1); }
    else if (e.e === 'ready') { if (armed()) { glint = 1; tone(880, 1320, 0.07, 'square', 0.045); } }
    else if (e.e === 'grab') tone(420, 620, 0.09, 'triangle', 0.14);
    else if (e.e === 'clink' && e.kraken) { chips(e.x, e.y, '#4a5288', 4); tone(130, 85, 0.12, 'sine', 0.2); warn('hide', 'His hide is too thick. Cut his arms', 10); }
    else if (e.e === 'clink' && e.gate) { chips(e.x, e.y, '#a9b9cc', 4); tone(900, 700, 0.12, 'square', 0.05); warn('gate', 'Locked. Beat the guardian above it', 5); }
    else if (e.e === 'clink' && e.armour) { chips(e.x, e.y, '#ffffff', 5); tone(1500, 1100, 0.07, 'square', 0.05); warn(e.armour, { shellback: 'Its shell is too hard. Dodge, then stab', puffer: 'Too spiky. Wait until it tires', pill: 'Curled up tight. Wait for it to peek', clam: 'Wait for the clam to open' }[e.armour], 6); }
    else if (e.e === 'clink' && armed() && !digging) { chips(e.x, e.y, '#ffffff', 3); tone(1900, 1500, 0.06, 'square', 0.04); if (Math.hypot(e.x - s.p.x, e.y - s.p.y) > 60) warn('mine', `The ${netting() ? 'net' : 'harpoon'} can’t mine from here. Swim up close to use your pick`, 10); }
    else if (e.e === 'clink') { chips(e.x, e.y, '#ffffff', 3); tone(1900, 1500, 0.06, 'square', 0.04); if (e.need !== undefined) warn('need', `${S.ORES[e.need].name} needs a better pick. Upgrade your knife and pick`, 3); }
    else if (e.e === 'take') took(e);
    else if (e.e === 'dump') { word(e.x, e.y + 34, `Dropped ${e.item.name}`, '#e9d3a0', 13); tone(260, 150, 0.12, 'triangle', 0.1); }
    else if (e.e === 'full') warn('full', 'Bag full. Head up to sell');
    else if (e.e === 'hurt') { shake = 10; chips(e.x, e.y, '#ff5d5d', 8); word(e.x, e.y - 24, '-' + e.amount, '#ff4460', 20); tone(160, 50, 0.25, 'sawtooth', 0.16); }
    else if (e.e === 'wind') tone(180, 340, 0.3, 'sawtooth', 0.05);
    else if (e.e === 'air') { bubble(e.x, e.y, 16, 30); word(e.x, e.y - 40, 'Air +25', '#9ff7ff', 18); tone(300, 900, 0.3, 'sine', 0.12); }
    else if (e.e === 'zone') { toast(S.ZONES[e.z].name, 2.4); tone([330, 262, 196, 131, 82][e.z], [330, 262, 196, 131, 60][e.z], 0.9, 'triangle', 0.12); }
    else if (e.e === 'glimpse' && mini()) return;
    else if (e.e === 'glimpse') { const d = Math.random() < 0.5 ? 1 : -1; ghost = { x: e.x - d * 620, y: e.y + 70, dir: d, t: 0 }; shake = 4; tone(55, 34, 3, 'sawtooth', 0.14); }
    else if (e.e === 'roar') { ghost = null; shake = 14; tone(90, 38, 1, 'sawtooth', 0.22); noise(0.8, 300, 0.25); }
    else if (e.e === 'worm') toast(save.gear.harpoon ? 'Swim! Shoot back down its throat' : 'Swim! Stab its throat when it runs out of breath', 4);
    else if (e.e === 'zapped') { chips(e.x, e.y, '#ffe45c', 14); noise(0.14, 3200, 0.16); tone(1800, 300, 0.14, 'sawtooth', 0.07); warn('zapped', 'Don’t touch it while it’s sparking', 12); }
    else if (e.e === 'scald') { chips(e.x, e.y, '#ff9a2e', 8); noise(0.2, 2600, 0.1); warn('scald', s.harpoon || s.trident ? 'Too hot for a knife. Keep your distance' : 'Too hot for a knife', 14); }
    else if (e.e === 'barb') { chips(e.x, e.y, '#d5f0f7', 6); warn('barb', 'Its tail stings. Get in front of it', 14); }
    else if (e.e === 'dodge') { bubble(e.x, e.y, 9, 60); tone(500, 1100, 0.09, 'sine', 0.07); warn('dodge', 'It saw that coming. Shoot again, or get close', 14); }
    else if (e.e === 'swat') { chips(e.x, e.y, '#e4ff9a', 9); tone(420, 900, 0.08, 'square', 0.08); }
    else if (e.e === 'bonk') { shake = Math.max(shake, 5); chips(e.x, e.y, '#c9bd9c', 14); tone(170, 60, 0.25, 'square', 0.12); warn('bonk', 'It’s seeing stars. Now’s your chance!', 14); }
    else if (e.e === 'ink') { for (let i = 0; i < 22; i++) { const a = Math.random() * 6.28, v = 12 + Math.random() * 48; parts.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 9 + Math.random() * 13, life: 1.5 + Math.random() * 1.3, col: i % 3 ? '#1a1430' : '#2c2350' }); } noise(0.25, 700, 0.1); }
    else if (e.e === 'bolted') { chips(e.x, e.y + 8, '#e8c27e', 12); noise(0.12, 900, 0.08); }
    else if (e.e === 'rattle') { chips(e.x, e.y, '#f1ead4', e.up ? 6 : 12); [0, 1, 2, 3].forEach(i => tone(820 + i * (e.up ? 90 : -90), 500, 0.05, 'square', 0.05, i * 0.05)); if (!e.up) warn('bones', 'It’s only in pieces. Hit it again!', 14); }
    else if (e.e === 'fuse') { tone(300, 1300, 0.85, 'square', 0.05); warn('fuse', 'It’s going to blow. Back off!', 14); }
    else if (e.e === 'boom') { if (Math.hypot(e.x - s.p.x, e.y - s.p.y) < 700) { shake = 13; chips(e.x, e.y, '#ffb03a', 34); chips(e.x, e.y, '#ffffff', 12); bubble(e.x, e.y, 30, 110); noise(0.6, 420, 0.45); tone(130, 32, 0.6, 'sawtooth', 0.2); } }
    else if (e.e === 'kraken') { shake = 22; toast('THE KRAKEN', 3); tone(46, 30, 3.4, 'sawtooth', 0.26); tone(69, 41, 3.2, 'square', 0.07, 0.2); noise(2.6, 160, 0.4); bubble(e.x || 30 * T, s.boss.y - 260, 60, 500); }
    else if (e.e === 'stir') { tone(70, 150, 0.6, 'sawtooth', 0.09); noise(0.4, 300, 0.12); }
    else if (e.e === 'lash') { noise(0.22, 1100, 0.32); tone(210, 45, 0.26, 'sawtooth', 0.16); shake = Math.max(shake, 7); }
    else if (e.e === 'sever') { shake = 10; freeze = 0.05; chips(e.x, e.y, '#7a5cff', 26); chips(e.x, e.y, '#1e2440', 16); tone(300, 60, 0.35, 'square', 0.12); word(e.x, e.y - 26, e.left ? `${e.left} more` : 'Now!', '#ffe45c', 22); }
    else if (e.e === 'eye') { shake = 14; freeze = 0.1; tone(90, 420, 0.6, 'sawtooth', 0.16); noise(0.7, 500, 0.25); word(s.p.x, s.p.y - 46, 'Air +30', '#9ff7ff', 18); toast(e.first ? 'His eye is open! Hit it with everything' : 'His eye is open!', e.first ? 3.4 : 1.6); }
    else if (e.e === 'shut') { tone(200, 80, 0.4, 'sawtooth', 0.14); noise(0.4, 300, 0.2); }
    else if (e.e === 'round') { shake = 20; toast(e.n === 1 ? 'He’s putting out the light' : 'He’s done playing', 3); tone(55, 34, 2.4, 'sawtooth', 0.22); }
    else if (e.e === 'grip') { shake = 9; tone(180, 70, 0.4, 'sawtooth', 0.15); noise(0.3, 700, 0.2); toast(e.first ? 'He’s got you! Attack to cut yourself loose' : 'Cut yourself loose!', e.first ? 3 : 1.4); }
    else if (e.e === 'squeeze') { shake = Math.max(shake, 9); chips(e.x, e.y, '#ff5d5d', 6); word(e.x, e.y - 24, '-' + e.amount, '#ff4460', 20); tone(110, 50, 0.2, 'square', 0.14); }
    else if (e.e === 'k reach') { if (e.first) toast('Get off the red lines, then cut the arms they leave behind', 4.4); }
    else if (e.e === 'k sweep') { tone(60, 140, 1, 'sawtooth', 0.14); if (e.first) toast('He’s winding up. Get up high, out of its reach', 3.4); }
    else if (e.e === 'k hand') { noise(0.6, 260, 0.2); if (e.first) toast('That one can chase you. Cut it before it grabs you', 3.4); }
    else if (e.e === 'k sink') { noise(1.4, 200, 0.3); tone(120, 32, 1.6, 'sawtooth', 0.16); }
    else if (e.e === 'eyes') { [311, 294, 277].forEach((f, i) => tone(f, f * 0.94, 0.8, 'sine', 0.07, i * 0.28)); warn('gaze', 'Only the real eye is looking at you', 25); }
    else if (e.e === 'wrong') { shake = 8; tone(500, 90, 0.3, 'square', 0.12); word(e.x, e.y - 40, 'Not that one', '#ff9aa6', 18); }
    else if (e.e === 'found eye') { shake = 16; word(e.x, e.y - 50, 'Found him!', '#ffe45c', 24); [523, 784, 1047].forEach((f, i) => tone(f, f, 0.14, 'triangle', 0.12, i * 0.07)); }
    else if (e.e === 'k pull') { noise(5.6, 360, 0.3); tone(44, 78, 5.4, 'sawtooth', 0.14); if (e.first) toast('He’s swallowing the sea! Swim away from him', 3.4); }
    else if (e.e === 'bitten') { shake = 24; freeze = 0.12; bubble(e.x, e.y, 30, 60); tone(130, 34, 0.5, 'square', 0.22); noise(0.3, 500, 0.4); word(e.x, e.y - 46, 'Bitten!', '#ff4460', 24); }
    else if (e.e === 'choke2') { shake = 15; bubble(e.x, e.y, 50, 160); tone(160, 60, 0.6, 'square', 0.14); toast('He’s choking! Hit his eye', 2.2); }
    else if (e.e === 'free') { clearTiles(); bellIn = 1; shake = 8; toast('A way out. Ride the bell home', 4); }
    else if (e.e === 'whale') toast('Swim over his head and make him blow', 4.5);
    else if (e.e === 'song') { shake = Math.max(shake, 5); tone(70, 150, 1.3, 'sine', 0.2); tone(210, 95, 1.7, 'sine', 0.1, 0.5); tone(105, 48, 1.8, 'triangle', 0.12, 0.7); }
    else if (e.e === 'wave') { const k = e.note === undefined ? 1 : 0.75 + e.note * 0.9; tone(190 * k, 420 * k, 0.45, 'sine', 0.13); tone(285 * k, 630 * k, 0.45, 'sine', 0.05); } // the higher the opening, the higher the note
    else if (e.e === 'choir') toast('Follow the gaps in his song', 3.5);
    else if (e.e === 'echo') { tone(420, 190, 0.4, 'sine', 0.1); tone(640, 300, 0.4, 'triangle', 0.04); }
    else if (e.e === 'spout') { shake = 9; for (let i = 0; i < 46; i++) parts.push({ x: e.x + (Math.random() - 0.5) * 26, y: e.y, vx: (Math.random() - 0.5) * 90, vy: -260 - Math.random() * 380, r: 2 + Math.random() * 5, life: 0.7 + Math.random() * 0.6, b: 1 }); noise(0.9, 1100, 0.34); }
    else if (e.e === 'crack') { word(e.x, e.y - 22, e.left ? (e.left === 1 ? 'One more!' : 'Crack!') : 'He’s choking!', '#ffe45c', 22); chips(e.x, e.y, '#ff5a7a', 14); tone(640, 150, 0.16, 'square', 0.11); shake = 6; freeze = 0.05; }
    else if (e.e === 'blubber') { chips(e.x, e.y, '#c6d8de', 3); tone(110, 80, 0.12, 'sine', 0.2); warn('blubber', 'Solid blubber. Hit his blowhole after he blows', 9); }
    else if (e.e === 'gag') { shake = 16; freeze = 0.14; bubble(e.x + s.boss.dir * 300, e.y + 20, 46, 130); word(s.p.x, s.p.y - 40, 'Air +45', '#9ff7ff', 18); tone(130, 60, 0.5, 'sawtooth', 0.2); noise(0.7, 500, 0.3); toast('His mouth is open. Swim in!', 3); }
    else if (e.e === 'swallow') { shake = 8; noise(0.8, 260, 0.35); tone(120, 45, 0.9, 'sine', 0.24); toast(S.knots(s.boss).length ? 'Burst the glowing knots, then cut his heart' : e.early ? 'Swallowed! Go for his heart' : 'Go for his heart, then get out', 3.4); }
    else if (e.e === 'convulse') { shake = 20; freeze = 0.12; chips(e.x, e.y, '#ff7d9a', 34); tone(95, 30, 1.2, 'sawtooth', 0.22); noise(0.9, 320, 0.35); toast('The acid is flooding in. Get out!', 2.6); }
    else if (e.e === 'acid') { tone(300, 520, 0.5, 'square', 0.06); toast('He’s closing his mouth. Get out!', 2.4); }
    else if (e.e === 'escape') { bubble(e.x, e.y, 26, 60); tone(400, 900, 0.25, 'triangle', 0.13); }
    else if (e.e === 'belch') { shake = 14; bubble(e.x, e.y, 50, 90); chips(e.x, e.y, '#8fd12a', 26); tone(90, 170, 0.6, 'sawtooth', 0.2); noise(0.6, 380, 0.35); toast('He spat you out', 1.8); }
    else if (e.e === 'swarm') toast(save.gear.net ? 'They share one mind. The gold one. Your net helps too' : 'They share one mind. It’s the gold one', 4.5);
    else if (e.e === 'shred') { for (const q of e.at) { chips(q.x, q.y, '#e2503c', 4); bubble(q.x, q.y, 2, 14); } if (t - arcT > 0.05) { arcT = t; tone(330, 120, 0.1, 'square', 0.08); noise(0.08, 1400, 0.14); } }
    else if (e.e === 'mind') { shake = 12; freeze = 0.1; chips(e.x, e.y, '#ffe45c', 34); bubble(e.x, e.y, 20, 160); word(s.p.x, s.p.y - 46, 'Air +20', '#9ff7ff', 18); [1319, 988, 740, 523].forEach((f, i) => tone(f, f * 0.8, 0.16, 'square', 0.07, i * 0.07)); toast(save.gear.net ? 'They’re dazed! Net them, or cut them down' : 'They’re dazed! Cut them down', 2.4); }
    else if (e.e === 'think') { chips(e.x, e.y, '#ffe45c', 16); tone(400, 1200, 0.35, 'triangle', 0.1); warn('think', 'A new one is doing the thinking', 20); }
    else if (e.e === 'wise') { word(e.x, e.y - 40, 'They saw it coming', '#ffb3a0', 15); warn('wise', 'They’re wary of the net for a few seconds', 14); }
    else if (e.e === 'darts') { noise(0.5, 1800, 0.12); if (e.first) toast('They’re lining up. Get off the red lines', 3); }
    else if (e.e === 'form') { shake = 6; tone(60, 130, 1.2, 'sawtooth', 0.17); noise(1, 300, 0.2); if (e.first) toast('They’re making something big…', 2.6); }
    else if (e.e === 'curtain') { noise(1.2, 700, 0.2); tone(90, 170, 1, 'sawtooth', 0.11); toast(e.first ? (save.gear.net ? 'A wall! Find the gap, or net your own' : 'A wall! Find the gap') : 'Another wall!', e.first ? 3.6 : 1.6); }
    else if (e.e === 'ring') { noise(1.1, 900, 0.22); tone(120, 260, 1, 'sawtooth', 0.11); if (e.first) toast('You’re surrounded. Watch for the red lines', 3); }
    else if (e.e === 'pant') { bubble(e.x, e.y, 14, 160); tone(220, 110, 0.5, 'sine', 0.12); warn('eye', 'It’s worn out. Go for its golden eye!', 12); }
    else if (e.e === 'hiss') { if (t - arcT > 0.1) noise(0.18, 4200, 0.06); }
    else if (e.e === 'dart') { noise(0.16, 1500, 0.14); tone(480, 190, 0.14, 'sawtooth', 0.05); }
    else if (e.e === 'nip') { noise(0.06, 2200, 0.2); tone(700, 300, 0.05, 'square', 0.07); }
    else if (e.e === 'rout') { toast('They’ve lost their nerve. Finish them!', 3); tone(500, 200, 0.6, 'triangle', 0.12); }
    else if (e.e === 'alone') { toast('Just one left…', 3); tone(880, 700, 0.4, 'sine', 0.08); }
    else if (e.e === 'eel') toast('It wants to wrap itself around you', 3);
    else if (e.e === 'loop') { noise(1.3, 520, 0.26); tone(70, 190, 1.4, 'sawtooth', 0.12); bubble(e.x, e.y, 16, 80); }
    else if (e.e === 'coil') { shake = 7; tone(95, 60, 0.5, 'sawtooth', 0.14); toast(e.first ? `It’s squeezing! Hit all ${e.n} glowing spots to break free` : `Hit all ${e.n}!`, e.first ? 4 : 1.8); }
    else if (e.e === 'organ') { word(e.x, e.y - 24, e.left ? `${e.left} left` : e.tail ? 'Got it!' : 'Free!', '#ffe45c', 22); chips(e.x, e.y, '#ffe45c', 16); chips(e.x, e.y, '#9ffcff', 8); const up = 1 + (6 - Math.min(6, e.left)) * 0.12; tone(520 * up, 780 * up, 0.13, 'square', 0.1); noise(0.12, 3000, 0.14); shake = 6; freeze = 0.05; }
    else if (e.e === 'hunt') { noise(0.8, 420, 0.24); tone(80, 240, 1.1, 'sawtooth', 0.14); shake = 6; toast(e.first ? `It’s charging up! Hit its glowing tail ${e.n} times` : `Hit its tail ${e.n} times!`, e.first ? 4.5 : 2); }
    else if (e.e === 'brim') { toast('It’s almost charged!', 1.8); tone(300, 1200, 4.6, 'sawtooth', 0.04); }
    else if (e.e === 'weave') toast(e.first ? 'It’s going into the walls! Get off the pink line' : 'Watch the walls!', e.first ? 4 : 1.8);
    else if (e.e === 'breach' || e.e === 'burrow') { shake = Math.max(shake, 9); chips(e.x, e.y, '#8f8ae0', 18); chips(e.x, e.y, '#8fd8ff', 8); noise(0.35, e.e === 'breach' ? 700 : 380, 0.32); tone(e.e === 'breach' ? 240 : 130, 50, 0.3, 'sawtooth', 0.12); }
    else if (e.e === 'overload') { shake = 20; freeze = 0.12; chips(e.x, e.y, '#9ffcff', 40); noise(0.7, 3000, 0.4); tone(1400, 40, 0.8, 'sawtooth', 0.2); word(e.x, e.y - 48, 'Overload!', '#ff4460', 22); }
    else if (e.e === 'waking') { tone(110, 900, 1.4, 'sawtooth', 0.07); if (e.loop) toast('Get out of the loop!', 1.5); }
    else if (e.e === 'limp') { shake = 12; freeze = 0.12; bubble(e.x, e.y, 34, 180); word(s.p.x, s.p.y - 46, 'Air +30', '#9ff7ff', 18); tone(420, 60, 0.9, 'sawtooth', 0.16); noise(0.5, 700, 0.24); toast(e.stuck ? 'Its head is stuck! Hit it now!' : 'It’s gone limp. Hit it now!', 2.4); }
    else if (e.e === 'rubber') { chips(e.x, e.y, '#2a8a90', 3); tone(150, 95, 0.1, 'sine', 0.16); warn('rubber', e.hunt ? 'Its skin is like rubber. Go for the tail' : e.coil ? 'Its skin is like rubber. Hit the glowing spots' : 'Its skin is like rubber. Wait until it coils around you', 9); }
    else if (e.e === 'shock') { chips(e.x, e.y, '#9ffcff', 10); noise(0.12, 3400, 0.13); warn('skin', 'Its body stings. Don’t touch the sides', 12); }
    else if (e.e === 'crush') { shake = 18; freeze = 0.12; chips(e.x, e.y, '#9ffcff', 30); bubble(e.x, e.y, 30, 60); noise(0.5, 300, 0.45); tone(120, 32, 0.7, 'sawtooth', 0.22); word(e.x, e.y - 48, 'Crushed!', '#ff4460', 22); }
    else if (e.e === 'charge') { tone(700, 1500, 0.8, 'sawtooth', 0.025); }
    else if (e.e === 'arc') { if (t - arcT > 0.1) { arcT = t; shake = Math.max(shake, 6); noise(0.22, 3600, 0.22); tone(1500, 90, 0.2, 'sawtooth', 0.08); } }
    else if (e.e === 'nova') { shake = 10; noise(0.3, 2800, 0.24); tone(900, 80, 0.35, 'sawtooth', 0.1); chips(e.x, e.y, '#9ffcff', 16); if (e.R) for (let i = 0; i < 9; i++) chips(e.cx + Math.cos(i * 2.4) * e.R * 0.6, e.cy + Math.sin(i * 2.4) * e.R * 0.6, '#9ffcff', 5); }
    else if (e.e === 'squid') toast('Too hot to touch. Lure it through the cold water', 4.5);
    else if (e.e === 'sizzle') { bubble(e.x, e.y, 6, 16); chips(e.x, e.y, '#ffb03a', 3); noise(0.22, 3200, 0.1); if (!e.floor) warn('hot', 'Too hot to hurt. Make it charge through the cold water', 9); }
    else if (e.e === 'rumble') { bubble(e.x, e.y, 14, 50); noise(1.1, 220, 0.16); }
    else if (e.e === 'geyser') { bubble(e.x, e.y, 24, 60); noise(0.9, 1500, 0.16); tone(180, 520, 0.4, 'sine', 0.07); }
    else if (e.e === 'jet') { noise(0.4, 1000, 0.28); tone(260, 70, 0.35, 'sawtooth', 0.12); bubble(e.x, e.y, 20, 90); }
    else if (e.e === 'whip') { noise(0.12, 2000, 0.16); }
    else if (e.e === 'thud') { shake = Math.max(shake, 5); chips(e.x, e.y, '#ff9a3d', 5); tone(110, 50, 0.12, 'triangle', 0.18); }
    else if (e.e === 'splash') { shake = Math.max(shake, 9); chips(e.x, e.y, '#ffb03a', 26); chips(e.x, e.y, '#f0601c', 14); noise(0.5, 420, 0.32); }
    else if (e.e === 'swell') { tone(60, 110, 0.6, 'sawtooth', 0.13); noise(0.6, 300, 0.18); }
    else if (e.e === 'freeze') { shake = 10; freeze = 0.12; bubble(e.x, e.y, 40, 200); chips(e.x, e.y, '#d8f6ff', 30); [1568, 1175, 1976, 1319].forEach((f, i) => tone(f, f * 0.98, 0.25, 'sine', 0.07, i * 0.05)); noise(0.5, 5200, 0.14); toast('Frozen solid! Dig in', 2); }
    else if (e.e === 'dig') { word(e.x, e.y - 16, e.amount, e.spear ? '#c9b3c0' : '#ff9a5c', e.spear ? 13 : 16); chips(e.x, e.y, '#a9bcc6', 7); noise(0.09, 900, 0.22); if (e.spear) warn('chisel', touch ? 'Stone needs a knife. Tap the harpoon to swap' : 'Stone needs a knife. Press E to swap', 6); }
    else if (e.e === 'gem') { chips(e.x, e.y, '#ffd65c', 10); tone(1047, 1568, 0.12, 'triangle', 0.1); }
    else if (e.e === 'heat') { tone(90, 360, 1.1, 'sawtooth', 0.1); noise(1.1, 1300, 0.12); toast('It’s heating up. Get clear!', 1.4); }
    else if (e.e === 'burst') { shake = 16; chips(e.x, e.y, '#8498a4', 30); chips(e.x, e.y, '#ffb03a', 24); noise(0.6, 420, 0.5); tone(140, 36, 0.7, 'sawtooth', 0.2); }
    else if (e.e === 'shell') setTimeout(() => { if (mode === 'dive') toast(s.boss.fish ? (e.left === 1 ? 'They’re desperate now' : 'You’re thinning them out') : s.boss.body ? (e.left === 1 ? 'Last round! It’s furious' : 'You made it angry') : s.boss.waves ? (e.left === 1 ? 'His heart is failing. Once more!' : 'You hurt him. Now he’s angry') : e.left === 1 ? 'Its heart is showing! The lava is rising' : 'One shell gone. Now it’s angry', 3.5); }, 700);
    else if (e.e === 'lair') { clearTiles(); bellIn = 1; toast(S.below(s).length ? 'The bell is on its way. It can take you further down' : 'The bell is on its way. Ride home, or swim on down', 4); }
    else if (e.e === 'shift') shifted(e.dy);
    else if (e.e === 'enter') { toast(s.place, 3.5); tone(98, 65, 2.2, 'sine', 0.16); tone(147, 98, 2.2, 'sine', 0.08, 0.15); }
    else if (e.e === 'moored') { tone(150, 70, 0.25, 'triangle', 0.14); noise(0.12, 500, 0.1); }
    else if (e.e === 'growl') { tone(130, 70, 0.4, 'sawtooth', 0.12); noise(0.3, 260, 0.12); }
    else if (e.e === 'swish') { shake = 6; noise(0.45, 900, 0.3); bubble(e.x, e.y, 22, 200); }
    else if (e.e === 'choke') toast('Right down the throat! Hit its eye', 2);
    else if (e.e === 'chomp') { const k = Math.max(0, 1 - e.gap / 650); if (k) { tone(110, 48, 0.09, 'square', 0.02 + 0.1 * k); noise(0.05, 900, 0.03 + 0.12 * k); } } // louder the closer it is
    else if (e.e === 'snap') { shake = 9; tone(150, 40, 0.16, 'square', 0.16); noise(0.1, 700, 0.25); }
    else if (e.e === 'crunch') { if (Math.hypot(e.x - s.p.x, e.y - s.p.y) < 520) { chips(e.x, e.y, e.rock ? '#a5809a' : '#8a68d6', 8); noise(0.07, 1600, 0.08); } }
    else if (e.e === 'inhale') noise(2.2, 700, 0.22);
    else if (e.e === 'slam') { shake = 18; chips(e.x, e.y, '#a8527e', 20); noise(0.5, 260, 0.5); }
    else if (e.e === 'cough') { bubble(e.x, e.y, 22, 60); tone(140, 60, 0.4, 'square', 0.1); }
    else if (e.e === 'mini') { ghost = null; shake = 8; toast(OPENER[e.kind] || S.FISH[e.kind].name, OPENER[e.kind] ? 3.6 : 2.2); tone(120, 55, 0.8, 'sawtooth', 0.18); noise(0.5, 400, 0.2); }
    else if (e.e === 'spit') { tone(620, 210, 0.16, 'square', 0.06); bubble(e.x, e.y, 5, 30); }
    else if (e.e === 'land') { shake = 6; chips(e.x, e.y, '#dcb274', 12); noise(0.25, 300, 0.35); }
    else if (e.e === 'felled') { clearTiles(); shake = 12; freeze = 0.12; chips(e.x, e.y, '#ffe45c', 46); [392, 523, 659, 784].forEach((f, i) => tone(f, f, 0.18, 'triangle', 0.14, i * 0.1)); toast(`${S.FISH[e.kind].name} is beaten. The gate is open`, 4); }
    else if (e.e === 'hole') { clearTiles(); bellIn = 1; shake = 14; noise(1.2, 240, 0.4); tone(70, 30, 1.6, 'sawtooth', 0.16); chips(e.x, e.y, '#7ff0ff', 40); toast('The floor gave way. Swim on down, or ride the bell home', 4); }
    else if (e.e === 'bossdead') { const k = s.lair ? S.TROPHIES.length - 1 : S.trophyOf(s.deep); if (s.lair ? save.kraken !== 2 : s.deep ? !(save.slain && save.slain[s.deep]) : !save.won) relic = { k, x: e.x, y: e.y, t: 0, got: false }; shake = 24; freeze = 0.3; tone(200, 24, 3, 'sawtooth', 0.25); chips(e.x, e.y, '#ffe45c', 60); }
  }
  let arcT = -9; // several bolts can land at once, but only one bang
  const rockCol = e => e.tile > 1 && e.tile < 7 ? A.ORE[e.tile - 2][1] : A.rock(e.y / T);

  // ------------------------------------------------------------ controls
  let dropHeld = false;
  // One attack button for both weapons: it uses whichever he is holding.
  const owned = () => ['knife', 'trident', 'harpoon', 'net'].filter(k => k === 'knife' || save.gear[k]);
  const held = () => owned().includes(save.held) ? save.held : owned().pop();
  const netting = () => held() === 'net', armed = () => held() === 'harpoon' || netting(), gunLv = () => netting() ? -save.gear.net : armed() ? save.gear.harpoon : 0;
  function label() { $('swap').hidden = mode !== 'dive' || owned().length < 2; $('swap').textContent = S.GEAR[held()].name + (touch ? '' : ' (E)'); }
  function swap(to) { // the next weapon he owns, or a particular one
    const all = owned(), next = to || all[(all.indexOf(held()) + 1) % all.length];
    if (mode !== 'dive' || !all.includes(next) || next === held()) return;
    save.held = next; store(); label();
    words = words.filter(w => !w.swap); word(s.p.x, s.p.y - 42, S.GEAR[held()].name, '#ffffff', 16); words[words.length - 1].swap = true; tone(armed() ? 300 : 520, armed() ? 520 : 300, 0.09, 'square', 0.05);
  }
  const keys = {}, mouse = { x: 0, y: 0, down: false, on: false };
  const press = e => { mouse.down = !!(e.buttons & 1); };
  let sticks = {}, touch = matchMedia('(pointer: coarse)').matches, face = [1, 0];
  const MOVE = { KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0], KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1] };
  addEventListener('keydown', e => {
    if (e.target.tagName === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter')) return;
    if (MOVE[e.code] || e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    if (!$('book').hidden) { if (e.code === 'Escape') closeBook(); return; }
    keys[e.code] = true; wake(); hurry();
    if (e.code === 'Space' || e.code === 'KeyJ') mouse.on = false;
    if (e.code === 'KeyE') swap();
    if (/^Digit[1234]$/.test(e.code)) swap(['knife', 'trident', 'harpoon', 'net'][e.code[5] - 1]);
    if (e.code === 'KeyM') setMute(!muted);
    if (e.code === 'KeyP' || e.code === 'Escape') { if (mode === 'dive') pause(); else if (mode === 'pause') resume(); else if (mode === 'ask') answer('stay'); }
    if (e.code === 'Enter' && mode === 'home') dive();
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('pointerdown', e => {
    wake(); hurry();
    if (e.pointerType === 'mouse') { Object.assign(mouse, { x: e.clientX, y: e.clientY, on: true }); press(e); return; }
    touch = true;
    const side = e.clientX < vw / 2 ? 'L' : 'R';
    if (!sticks[side]) sticks[side] = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 };
    try { cv.setPointerCapture(e.pointerId); } catch (_) { /* already gone */ }
  });
  addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') { if (e.target === cv) press(e); if (e.movementX || e.movementY) Object.assign(mouse, { x: e.clientX, y: e.clientY, on: true }); return; }
    for (const k in sticks) if (sticks[k].id === e.pointerId) { const q = sticks[k]; q.x = e.clientX - q.x0; q.y = e.clientY - q.y0; const d = Math.hypot(q.x, q.y); if (d > 48) { q.x *= 48 / d; q.y *= 48 / d; } }
  });
  const lift = e => { if (e.pointerType === 'mouse') mouse.down = false; for (const k in sticks) if (sticks[k].id === e.pointerId) delete sticks[k]; };
  addEventListener('pointerup', lift); addEventListener('pointercancel', lift);

  function nearest() { // a little help for players with no mouse
    if (armed()) { const f = (netting() ? S.shoal : S.target)(s, ...face); return f && (netting() ? [f.x - s.p.x, f.y - s.p.y] : S.lead(s, f)); }
    let best = null, d = 82;
    if (s.lair) { let low = 130; for (const q of S.soft(s, s.boss)) { const r = Math.hypot(q.x - s.p.x, q.y - s.p.y); if (r < low) { low = r; best = q; } } return best && [best.x - s.p.x, best.y - s.p.y]; }
    if (s.boss.trait === 'swarm' && !/sleep|dead/.test(s.boss.st)) { const b = s.boss; let low = 92; for (const q of b.fish) { const r = Math.hypot(q.x - s.p.x, q.y - s.p.y) - (q === b.mind ? 40 : 0); if (r < low) { low = r; best = q; } } if (best) return [best.x - s.p.x, best.y - s.p.y]; }
    if (s.boss.st === 'coil' || s.boss.st === 'hunt') { let low = 125; for (const q of S.organs(s.boss)) { const r = Math.hypot(q.x - s.p.x, q.y - s.p.y); if (r < low) { low = r; best = q; } } if (best) return [best.x - s.p.x, best.y - s.p.y]; }
    for (const f of s.fish) { const q = S.near(f, s.p.x, s.p.y); if (q.gap < d) { d = q.gap; best = q; } for (const o of S.bits(f)) { const r = Math.hypot(o.x - s.p.x, o.y - s.p.y) - 24; if (r < d) { d = r; best = o; } } }
    return best && [best.x - s.p.x, best.y - s.p.y];
  }
  const sparks = []; // the storm tip, jumping
  const SHRUG = { bertha: 'Her shell is too thick. Hit her while she’s on her back', kettle: 'Solid iron. Wait until he boils dry', mirror: 'Solid crystal. Knock his shards back at him', thorn: 'Shut tight. Cut off her heads first' };
  const OPENER = { bertha: 'Big Bertha. Don’t stand still', kettle: 'Old Kettle. Swim round with the gaps', widow: 'The Pale Widow. Only the real one breathes', mirror: 'Sir Shard. Hit his crystals back at him', thorn: 'Mother Thorn. Cut off her heads' };
  const picking = (x, y) => mode === 'dive' && (digging || stabT > 0 && s.p.tool === 'knife') && S.atRock(s, x, y); // rock gets the pickaxe
  let digging = false; // with a gun in hand, this press belongs to the knife until he lets go
  function input() {
    let mx = 0, my = 0;
    for (const k in MOVE) if (keys[k]) { mx += MOVE[k][0]; my += MOVE[k][1]; }
    if (sticks.L) { mx = sticks.L.x / 40; my = sticks.L.y / 40; }
    if (Math.hypot(mx, my) > 0.3) face = [mx, my];
    let [ax, ay] = face, hit = !!(keys.Space || keys.KeyJ);
    const gun = armed(), ready = !gun || (!s.shot && s.reload <= 0);
    const pull = sticks.R && Math.hypot(sticks.R.x, sticks.R.y) > 14, aimed = !sticks.R && mouse.on && !touch;
    const [rx, ry] = pull ? [sticks.R.x, sticks.R.y] : aimed ? [(mouse.x - vw / 2) / zoom + cam.x - s.p.x, (mouse.y - vh / 2) / zoom + cam.y - s.p.y] : face;
    if (!gun || !(hit || sticks.R || aimed && mouse.down)) digging = false;
    else if (!s.shot && S.atRock(s, rx, ry)) digging = true;
    if (digging) return { mx, my, ax: rx, ay: ry, stab: true, fire: false, net: false, plain: true, drop: !!keys.KeyQ || dropHeld };
    if (sticks.R) { hit = true; if (Math.hypot(sticks.R.x, sticks.R.y) > 14) { ax = sticks.R.x; ay = sticks.R.y; } else if (ready) [ax, ay] = nearest() || face; }
    else if (mouse.on && !touch) { ax = (mouse.x - vw / 2) / zoom + cam.x - s.p.x; ay = (mouse.y - vh / 2) / zoom + cam.y - s.p.y; hit = hit || mouse.down; }
    else if (hit && ready) [ax, ay] = nearest() || face;
    return { mx, my, ax, ay, stab: hit && !gun, fire: hit && gun, net: netting(), plain: held() === 'knife', drop: !!keys.KeyQ || dropHeld };
  }

  // ------------------------------------------------------------ drawing
  function guardLights(q, lights) { // enough to see what is coming, and never which widow is real
    if (q.st === 'sleep') { if (q.kind !== 'bertha') lights.push([q.x, q.y, 120, 0.7]); return; }
    const r = q.room, lit = (x, y, size, k) => { if (x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1) lights.push([x, y, size, k]); }; if (r) lights.push([(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 330, 0.55], [r.x0 + 130, (r.y0 + r.y1) / 2, 260, 0.45], [r.x1 - 130, (r.y0 + r.y1) / 2, 260, 0.45]);
    if (q.wisps && q.wisps.length) for (const o of q.wisps) lights.push([o.x, o.y, 105, 0.9]); else lights.push(q.under ? [q.x, r.y1 - 20, 150, 1] : [q.x, q.y, 190, 0.95]);
    for (const o of q.heads || []) if (o.st !== 'cut') { lights.push([o.x, o.y, 90, 0.9]); if (o.st === 'rear' && o.gx !== undefined) lights.push([o.gx, o.gy, 70, 0.9]); }
    if (q.kind === 'kettle' && /boil|steam/.test(q.st)) for (const j of S.jets(q)) for (let i = 60; i < 430; i += 70) lit(j.x + j.ux * i, j.y + j.uy * i, 70, 0.8);
    if (q.lane) for (let i = 0; i < 600; i += 90) lit(q.lane.x + q.lane.ux * i, q.lane.y + q.lane.uy * i, 75, 0.7);
  }
  function krakenLights(b, lights, e) { // black on black: only what you need to see is lit
    const on = 1 - b.dark; if (b.st === 'sleep') return;
    lights.push([b.x, b.y - 60, 430, 0.9 * on], [e.x, e.y, 170, Math.max(on, 0) * (0.5 + 0.5 * b.lid)]);
    for (const l of b.limbs) { const n = Math.ceil(l.len / 95), out = l.st === 'warn' ? l.len : l.out; for (let i = 0; i <= n; i++) if (l.len * i / n <= out + 60) lights.push([l.x + l.ux * l.len * i / n, l.y + l.uy * l.len * i / n, l.st === 'warn' ? 70 : 105, l.st === 'warn' ? 0.8 : l.st === 'gone' ? 0.3 : 0.75]); }
    if (b.sweep) for (let i = 1; i < 7; i++) { const w = b.sweep, r = w.r * i / 6; lights.push([b.x + Math.cos(w.a) * r, b.y - 40 + Math.sin(w.a) * r, 125, 0.8]); if (w.t < w.warn) { const a = -Math.PI * i / 7; lights.push([b.x + Math.cos(a) * w.r, b.y - 40 + Math.sin(a) * w.r, 120, 0.6]); } }
    for (const h of b.hands) lights.push([h.x, h.y, 120, 0.9], [(h.x + h.bx) / 2, (h.y + h.by) / 2, 110, 0.55]);
    for (const q of b.eyes) if (q.open > 0.05) lights.push([q.x, q.y, 74 * q.open, 1]);
    for (const q of b.junk) if (q.x) lights.push([q.x, q.y, 46, 0.8]);
    if (b.pull > 0) lights.push([b.x, b.y + 30, 190, b.pull]);
  }
  const ocean = window.createOcean?.(g, S);
  const drawLighting = createLighting(g, S);
  let see = 0; // how far Gravebelly's side has faded
  function draw(dt) {
    visible.clear(); g.begin();
    const p = s.p, home = mode === 'home', fight = mode !== 'ride' && ((s.boss.st !== 'sleep' && !(s.boss.st === 'dead' && s.boss.t > 3)) || !!mini());
    A.FIT.gilt = save.gilt && !save.plain; A.base = home ? 0 : s.base; A.lair = !home && s.lair && s.boss; const riding = mode === 'ride' ? ride : null, sea = home ? 0 : s.base * T; // sea: how far this map is below the surface
    const effects = ocean ? ocean.begin(dt) : 0; A.effects = effects;
    easeAim(dt); const lx = Math.cos(aimA), ly = Math.sin(aimA); let me = null;
    const want = base * (home || !fight ? 1 : s.boss.trait === 'worm' && s.boss.st !== 'sleep' ? 0.66 : s.boss.trait === 'squid' ? 0.64 : s.lair ? (s.boss.st === 'pull' ? 0.5 : 0.6) : s.boss.trait === 'eel' || s.boss.trait === 'swarm' ? 0.66 : s.boss.trait === 'whale' ? (s.boss.in ? 0.94 : 0.6) : 0.72);
    see += ((s.boss.in || s.boss.trait === 'whale' && s.boss.st === 'dead' || s.corpse && s.corpse.in ? 1 : 0) - see) * Math.min(1, dt * 4.5); if (see < 0.004) see = 0;
    zoom += (want - zoom) * Math.min(1, dt * 2.5);
    const hw = vw / 2 / zoom, hh = vh / 2 / zoom;
    let tx = home ? W * T / 2 : p.x + lx * 40, ty = home ? hh - Math.max(60, Math.min(vh * 0.46, document.querySelector('.dock').getBoundingClientRect().top - 34)) / zoom : p.y + ly * 30;
    if (s.boss.in) { tx += (s.boss.x - p.x) * 0.3; ty = s.boss.y - (vh < 500 ? 44 : 0) / zoom; }
    else if (s.lair && s.boss.st !== 'dead') { tx += Math.max(-250, Math.min(250, (30 * T - p.x) * 0.4)); ty += (s.boss.st === 'pull' ? (s.boss.y - 20 - p.y) * 0.5 - 50 / zoom : Math.max(-150, Math.min(260, (s.boss.y - 60 - p.y) * 0.38))); } // his arms come from everywhere, so show as much of the room as will fit
    else if (s.boss.st === 'coil') { tx = p.x + (s.boss.cx - p.x) * 0.75; ty = p.y + (s.boss.cy - p.y) * 0.75 - (vh < 500 ? 22 : 52) / zoom; } // the whole loop, with you in it, clear of the health bar
    else if (fight && (s.boss.body || s.boss.arms || s.boss.waves || s.boss.fish) && s.boss.st !== 'dead') { tx += Math.max(-190, Math.min(190, (s.boss.x - p.x) * 0.32)); ty += Math.max(-90, Math.min(90, (s.boss.y - p.y) * 0.25)); } // keep both of you in view
    const f = (home && glide <= 0) || snap ? 1 : Math.min(1, dt * (home ? 5 : 6)); snap = false; glide -= dt;
    if (film) { cam.x = film.cx; cam.y = film.cy; }
    else if (riding) { const k = smooth(riding.t / (riding.pre + 0.7)); cam.x = riding.from.x + (p.x - riding.from.x) * k; cam.y = riding.from.y + (p.y - riding.from.y) * k; }
    else { cam.x += (tx - cam.x) * f; cam.y += (ty - cam.y) * f; }
    const sx = calm ? 0 : Math.sin(t * 23) * sway * 0.16, sy = calm ? 0 : Math.sin(t * 19 + 1) * sway * 0.22;
    const K = zoom * dpr, X0 = cam.x - hw, Y0 = cam.y - hh, X1 = cam.x + hw, Y1 = cam.y + hh, depth = cam.y / T;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;

    const wg = g.createLinearGradient(0, 0, 0, cv.height);
    for (const q of [0, 0.5, 1]) wg.addColorStop(q, A.water((Y0 + (Y1 - Y0) * q) / T));
    g.fillStyle = wg; g.fillRect(0, 0, cv.width, cv.height);
    g.setTransform(K, 0, 0, K, cv.width / 2 + (sx - cam.x) * K, cv.height / 2 + (sy - cam.y) * K);
    A.use(g);

    if (Y0 < 0) { // sky, sun and hills
      const sky = g.createLinearGradient(0, -420, 0, 0); sky.addColorStop(0, '#8fe0ee'); sky.addColorStop(1, '#fff0c2');
      g.fillStyle = sky; g.fillRect(X0 - 20, Y0 - 20, X1 - X0 + 40, -Y0 + 20);
      if (effects) ocean.sky(cam.x, hw);
      A.poly('#ffd65c', ...ring(cam.x + hw * 0.8, -150, 46, 9)); A.poly('#ffe99a', ...ring(cam.x + hw * 0.8 - 6, -156, 32, 7));
      for (let i = -9; i < 10; i++) { const x = W * T / 2 + i * 190 + cam.x * 0.0, h = 34 + A.hash(i + 20, 3, 1) * 70; A.poly('#8ccfae', x - 150, 0, x, -h, x + 20, 0); A.poly('#6bb79a', x, -h, x + 150, 0, x + 20, 0); }
      for (let i = 0; i < 6; i++) { const x = X0 + ((i * 330 + t * 7) % (X1 - X0 + 300)) - 150, y = -190 - (i % 3) * 60; A.poly('#ffffff', x - 44, y, x - 18, y - 20, x + 10, y - 26, x + 40, y - 10, x + 54, y); A.poly('#e2f4f2', x - 44, y, x + 54, y, x + 24, y + 9, x - 24, y + 8); }
    }
    if (!effects && depth < 50) { // sunbeams
      g.fillStyle = '#ffffff'; g.globalAlpha = 0.09 * Math.max(0, 1 - Math.max(0, depth) / 50);
      for (let i = 0; i < 7; i++) { const x = X0 + ((i * 260 - cam.x * 0.3) % (X1 - X0 + 400) + X1 - X0 + 400) % (X1 - X0 + 400) - 100, w = 40 + Math.sin(t * 0.5 + i) * 14; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + w, 0); g.lineTo(x + w - 260, 1100); g.lineTo(x - 340, 1100); g.fill(); }
      g.globalAlpha = 1;
    }
    // far rocks drift slower than the near ones
    const fc = A.shade(A.water(depth + 6), -0.11);
    for (let i = -1; i < 9; i++) for (let j = -1; j < 5; j++) {
      const ox = Math.floor(cam.x * 0.45 / 260) + i - 3, oy = Math.floor((cam.y + sea) * 0.45 / 260) + j - 1, h = A.hash(ox, oy, 6);
      if (h > 0.55 || oy < 1) continue;
      const x = ox * 260 - cam.x * 0.45 + cam.x + h * 200, y = oy * 260 - (cam.y + sea) * 0.45 + cam.y - 100, r = 70 + h * 160;
      if (y + sea - r > 520) A.poly(fc, x - r, y + r * 0.3, x - r * 0.5, y - r * 0.5, x + r * 0.3, y - r * 0.6, x + r, y, x + r * 0.5, y + r * 0.6, x - r * 0.4, y + r * 0.7);
    }
    if (effects) ocean.water(s, cam, hw, hh, dt, sea, fight);
    if (ghost) { g.save(); g.globalAlpha = 0.6 * Math.sin(Math.min(1, ghost.t / 7) * Math.PI); g.translate(ghost.x, ghost.y); g.scale(1.9, 1.9); A.boss(g, { x: 0, y: 0, dir: ghost.dir, st: 'drift' }, t * 0.6, true); g.restore(); }

    const ty0 = Math.max(0, Math.floor(Y0 / T) - 1), ty1 = Math.min(H - 1, Math.ceil(Y1 / T) + 6), tx0 = Math.max(0, Math.floor(X0 / T) - 1), tx1 = Math.min(W - 1, Math.ceil(X1 / T) + 1), lights = [];
    for (let y = Math.max(1, ty0); y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
      const v = s.g[S.idx(x, y)];
      if (v && v !== S.GATE && !s.g[S.idx(x, y - 1)]) A.plant(g, x, y, t);
      if (v >= 4 && v <= 6) lights.push([(x + 0.5) * T, (y + 0.5) * T, 34, 0.5]);
    }
    if (X0 < 0) { g.fillStyle = A.shade(A.rock(Math.max(0, depth)), -0.35); g.fillRect(X0 - 20, Math.max(0, Y0 - 20), -X0 + 24, Y1 - Y0 + 60); }
    if (X1 > W * T) { g.fillStyle = A.shade(A.rock(Math.max(0, depth)), -0.35); g.fillRect(W * T - 4, Math.max(0, Y0 - 20), X1 - W * T + 24, Y1 - Y0 + 60); }
    for (let cy = Math.floor(ty0 / CH); cy <= Math.floor(ty1 / CH); cy++) for (let cx = Math.floor(tx0 / CH); cx <= Math.floor(tx1 / CH); cx++)
      g.drawImage(chunk(cx, cy), cx * CH * T - PAD, cy * CH * T - PAD, CH * T + PAD * 2, CH * T + PAD * 2);

    if (effects) ocean.terrain(s, cam, hw, hh, dt, K, mode === 'dive', sea);
    const gap = s.hole && !riding && s.p.y < s.hole.y + 40 ? s.hole : s.corpse && !riding && s.corpse.t < 90 && p.y < (S.LAIR + 1) * T ? { x: 30 * T, y: (S.LAIR - 0.4) * T } : null; // the way on
    if (gap) { lights.push([gap.x, gap.y, 190, 1], [gap.x, gap.y + 150, 150, 0.7]); if (Math.random() < dt * 5) bubble(gap.x, gap.y + 60, 1, 90); }
    if (s.corpse && s.corpse.t < 7 && !home) A.boss(g, s.corpse, t, true, see);
    const rope = Math.max(Y0 - 30, s.lair && !riding ? 60 * T : 13 - sea); // the bell's rope goes all the way up to the boat
    if (riding) {
      const y = riding.at; g.save();
      if (riding.y < 200) { g.beginPath(); g.rect(X0 - 20, 13, X1 - X0 + 40, Y1 + 40); g.clip(); } // it comes out from under the boat
      A.bell(g, 30 * T, y, t, riding.door, riding.in ? q => A.bean(q, 0, 4, 0, 0.9, 0.4, 0, t, 0, false, 0, save.gear.tank) : null, rope); g.restore();
      lights.push([30 * T, y, 150, 1]);
    } else if (s.bell && !home) { A.bell(g, s.bell.x, s.bell.y - 900 * Math.max(0, bellIn) ** 2, t, 1, null, rope); lights.push([s.bell.x, s.bell.y, 150, 1]); }
    for (const v of s.vents) if (v.y > Y0 - 60 && v.y < Y1 + 60) {
      A.poly('#3b2a2a', v.x - 16, v.y + 18, v.x - 7, v.y + 2, v.x + 7, v.y + 2, v.x + 16, v.y + 18); A.poly(v.cd > 0 ? '#54606a' : '#9ff7ff', v.x - 7, v.y + 2, v.x + 7, v.y + 2, v.x, v.y + 8);
      if (v.cd <= 0) { lights.push([v.x, v.y - 10, 80, 0.8]); if (Math.random() < dt * 9) bubble(v.x, v.y, 1, 12); }
    }
    for (const o of s.finds) if (o.x > X0 - 40 && o.x < X1 + 40 && o.y > Y0 - 40 && o.y < Y1 + 40) {
      const open = o.kind === 'clam' && S.clamOpen(s, o);
      A.find(g, o, open, t); if (open || o.kind === 'idol') lights.push([o.x, o.y, o.kind === 'idol' ? 85 : 45, 0.8]);
    }
    const kraken = s.boss.trait === 'squid' && s.boss.arms && !home && Y1 > 175 * T ? s.boss : null, bed = S.ARENA.y1 * T, roof = S.ARENA.y0 * T;
    if (kraken && kraken.col) { const q = kraken.col, down = kraken.phase === 2, low = Math.min(bed, kraken.lava); A.geyser(g, q, roof - 6, low + 4, down, t); if (q.on) for (let y = roof + 60; y < low; y += 150) lights.push([q.x, y, 150, 0.85]); else lights.push([q.x, down ? roof : low, 120, 0.9]); }
    if (Y1 > 175 * T && !home && !(s.boss.st === 'dead' && s.boss.t > 7)) { A.boss(g, s.boss, t, s.boss.st === 'sleep' || s.boss.st === 'dead', see); const e = S.bossEye(s.boss);
      if (s.lair) krakenLights(s.boss, lights, e);
      else if (s.boss.trait === 'worm') { // it lights its own way, and the spikes glow enough to dodge
        if (s.boss.st !== 'sleep') { lights.push([e.x, e.y, 260, 1]); for (let k = 160; k < s.boss.len; k += 190) { const q = S.track(s.boss.u - s.boss.w * k); lights.push([q.x, q.y, 170, 0.5]); } }
        if (s.boss.st !== 'sleep' && s.boss.st !== 'dead') { const at = S.locate(p.x, p.y).u; for (const k of [0, 170, 340, 510, 680]) { const q = S.track(at + s.boss.w * k); lights.push([q.x, q.y, 210, 0.62 - k / 2600]); } } // enough to see the next bend
        for (const m of s.mines) { A.mine(g, m, t); lights.push([m.x, m.y, 62, 1]); }
      } else if (kraken) { if (!kraken.under && kraken.st !== 'sleep') { lights.push([e.x, e.y, 330, 1]); if (kraken.st !== 'dead') for (const a of kraken.arms) lights.push([a.x, a.y, 105, 0.7]); } }
      else if (s.boss.waves) { const b = s.boss, h = S.heart(b); if (b.st !== 'sleep') { // he shines, faintly, and his insides more
        for (const x of [-420, -230, -60, 110, 270]) lights.push([b.x + x * b.dir, b.y, 230, (b.in ? 0.55 + see * 0.4 : 0.8) * S.veiled(b)]); if (see) lights.push([h.x, h.y, 190, see]); else if (b.raw > 0) lights.push([e.x, e.y, 130, 1]);
        for (const q of b.waves) { A.wave(g, q, t); for (let y = S.ARENA.y0 * T; y < S.ARENA.y1 * T; y += 110) if (Math.abs(y - q.y) > q.gap) lights.push([q.x, y, 110, 0.8]); } } }
      else if (s.boss.body) { const b = s.boss, on = b.st === 'sleep' ? 0.35 : 0.8; // it is its own light
        for (let i = 0; i < b.body.length; i += 5) lights.push([b.body[i].x, b.body[i].y + (b.st === 'dead' ? b.y - b.body[0].y : 0), 125 + 60 * b.live, on]); for (const q of S.organs(b)) lights.push([q.x, q.y, 95, 1]);
        for (const q of b.arcs) { A.arc(g, q, t); const n = Math.ceil(Math.hypot(q.x1 - q.x0, q.y1 - q.y0) / 80); for (let i = 0; i <= n; i++) lights.push([q.x0 + (q.x1 - q.x0) * i / n, q.y0 + (q.y1 - q.y0) * i / n, q.t < q.warn ? 55 : 130, 0.9]); }
        if (b.lane) { const q = b.lane; A.lane(g, q, t); if (!q.out) for (let i = 0; i <= 12; i++) lights.push([q.x0 + (q.x1 - q.x0) * i / 12, q.y0 + (q.y1 - q.y0) * i / 12, 85, 0.8]); lights.push([q.x0, q.y0, 150, 1]); }
        if (b.path) { A.current(g, b.path, t); for (let i = 0; i < b.path.length; i += 4) lights.push([b.path[i].x, b.path[i].y, 90, 0.8]); } }
      else if (s.boss.fish) { const b = s.boss, on = b.st === 'sleep' ? 0.3 : 0.85; for (let i = 0; i < b.fish.length; i += 5) lights.push([b.fish[i].x, b.fish[i].y, 95, on]); if (b.mind) lights.push([b.mind.x, b.mind.y, 130, b.st === 'sleep' ? 0.5 : 1]); if (b.st === 'dead') lights.push([b.x, b.y, 200, 1]); for (const d of b.darts) for (const m of d.m) lights.push([m.x, m.y, 60, 1]);
        if (b.path) { A.current(g, b.path, t); for (let i = 0; i < b.path.length; i += 4) lights.push([b.path[i].x, b.path[i].y, 90, 0.8]); } }
      else if (s.boss.st !== 'sleep') lights.push([s.boss.x, s.boss.y, 330, 0.85], [e.x, e.y, 130, 1]); }
    if (kraken && kraken.path) { const q = kraken.path; A.reach(g, q, { x: kraken.x, y: kraken.y + 30 }, Math.min(1, kraken.t / 0.6), t); for (let i = 0; i < q.length; i += 4) lights.push([q[i].x, q[i].y, 90, 0.8]); }
    if (kraken && kraken.lava < bed + 30) { A.lava(g, S.ARENA.x0 * T - 6, S.ARENA.x1 * T + 6, kraken.lava, bed + 8, t, kraken); for (let x = S.ARENA.x0 + 2; x < S.ARENA.x1; x += 5) lights.push([x * T, Math.min(bed, kraken.lava), 210, 0.9]); }
    for (const c of s.scenes) if (!home && c.y > Y0 - 160 && c.y < Y1 + 160) { A.scene(g, c, t); lights.push(c.kind === 'feast' ? [c.x, c.y, 190, 0.85] : [c.x, c.y - 30, 150, 0.9]); }
    for (const d of s.drops) { A.item(g, d.item, d.x, d.y, t); lights.push([d.x, d.y, 30, 0.7]); }
    for (const q of [...s.fish].sort((a, b) => (a.z || 0) - (b.z || 0))) if (q.x > X0 - 130 && q.x < X1 + 130 && q.y > Y0 - 130 && q.y < Y1 + 130) {
      if (effects) ocean.glow(q, depth + sea / T);
      A.fish(g, q, t, s.t);
      if (q.kind === 'angler') lights.push([q.x + q.dir * 27, q.y - 21, 62, 0.9]); else if (q.kind === 'lantern') lights.push([q.x, q.y, 60, 0.8]); else if (q.kind === 'mimic' && q.st === 'hide') lights.push([q.x, q.y + 5, 34, 0.5]); else if (q.kind === 'shrimp') lights.push([q.x, q.y, 34, 0.6]); else if (q.kind === 'squid') lights.push([q.x, q.y, 46, 0.6]);
      const glow = S.FISH[q.kind].glow; if (glow && !(q.show < 0.5)) lights.push([q.x, q.y, glow * (q.st === 'wind' ? 1.5 : 1), 0.75]);
      if (S.FISH[q.kind].deep) guardLights(q, lights); else if (S.isMini(q.kind)) lights.push([q.x, q.y, 190, 0.9]); else if (q.kind === 'ember' || q.kind === 'spitter') lights.push([q.x, q.y, 50, 0.7]); else if (q.kind === 'dread') lights.push([q.x + q.dir * 16, q.y - 9, 34, 0.8]);
      if (q.st === 'wind') lights.push([q.x, q.y, 70, 0.9]);
    }
    if (riding && riding.kind === 'down' && !riding.board && riding.t < 0.6) { const k = riding.t / 0.6; A.bean(g, W * T / 2 + 62 * (1 - k), -48 - Math.sin(k * 3.14) * 34 + k * 46, 0, -0.8, 0.6, 0, t, 0, false, 0, save.gear.tank); } // hops into the hatch
    if (Y0 < 60 && (home || film) && save.pet) A.pet(g, { kind: save.pet, lv: S.petLv(save, save.pet), x: W * T / 2 + 134 + Math.sin(t * 0.7) * 10, y: 5 + Math.sin(t * 1.9) * 3, vx: Math.cos(t * 0.7) * 20, vy: 0, dir: -1, st: 'heel', glow: 0 }, t); // waiting by the boat
    if (Y0 < 60) { A.boat(g, W * T / 2, t, S.trophies(save), save.kraken === 2 && !(film && film.kind === 'gold' && film.t < film.turn)); if (home) A.bean(g, W * T / 2 + 62, -48 + Math.sin(t * 1.3) * 2.5, 0, 0.8, 0.6, 0, t, 0, false, 0, save.gear.tank, gunLv(), 1, held() === 'trident' ? save.gear.trident : 0); }
    if (!home && !(riding && riding.in)) {
      const sp = Math.hypot(p.vx, p.vy) / S.swim(s), go = sp > 0.42 ? Math.atan2(p.vy, p.vx) + Math.PI / 2 : 0;
      let dA = go - tilt; while (dA > Math.PI) dA -= 6.283; while (dA < -Math.PI) dA += 6.283;
      if (mode !== 'dying') tilt += dA * Math.min(1, dt * 7); else if (!calm) tilt += dt * (turn < 0 ? -0.75 : 0.75) * Math.min(1, limp * 1.5); // rolls over as he sinks
      if (s.shot) { if (s.shot.net) { if (s.shot.fry) A.fry(g, s.shot.fry, t); A.net(g, s.shot, ...(armed() ? A.muzzle(p.x, p.y, gunA) : [p.x, p.y]), t); } else A.shot(g, s.shot, ...(armed() ? A.muzzle(p.x, p.y, gunA) : [p.x, p.y]), save.gear.harpoon); lights.push([s.shot.x, s.shot.y, s.shot.net ? 95 : 60, 0.8]); }
      const aim = armed() && !digging && !S.atRock(s, ...face) && mode === 'dive' && !s.shot && s.reload <= 0 && (touch || !mouse.on) && (netting() ? S.shoal : S.target)(s, ...face);
      if (aim) { g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.globalAlpha = 0.75; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(aim.x, aim.y, netting() ? S.GEAR.net.wide[save.gear.net] : 24, i * 1.571 + 0.35, i * 1.571 + 1.22); g.stroke(); } g.globalAlpha = 1; } // what Space will shoot
      if (s.pet && !s.pet.away && !riding) { const q = s.pet;
        if (q.spot && q.glow > 0.2) { const o = q.spot, col = o.st && S.FISH[o.kind].dmg ? '#ff7a8a' : '#ffe45c'; lights.push([o.x, o.y, 74, 0.85 * q.glow]); g.strokeStyle = col; g.lineWidth = 2; g.globalAlpha = q.glow * (0.45 + 0.35 * Math.sin(t * 4)); g.beginPath(); g.arc(o.x, o.y, 26 + 3 * Math.sin(t * 4), 0, 7); g.stroke(); g.globalAlpha = 1; }
        if (q.beams && q.beams.length) { A.beams(g, q, t); for (const z of q.beams) for (const k of [0.25, 0.6, 1]) lights.push([z.x0 + (z.x1 - z.x0) * k, z.y0 + (z.y1 - z.y0) * k, z.big ? 130 : 60, 0.8]); }
        A.pet(g, q, t); if (q.load) A.item(g, q.load.item, q.x + q.dir * 19, q.y + 3, t);
        lights.push([q.x, q.y, q.kind === 'cuttle' ? 84 + q.glow * 50 : 40, 0.8]); }
      A.sack(g, p.x, p.y + 4, bag.x, bag.y, heft, s.bag, t);
      for (const k in S.KIT) A.FIT[k] = S.kitOn(save, k);
      me = q => A.bean(q, p.x, p.y, tilt, lx, ly, stabT, t, Math.min(1, sp), p.safe > 0 , heft, save.gear.tank, digging || picking(lx, ly) || stabT > 0 && !s.shot ? 0 : gunLv(), s.shot ? -1 : s.reload > 0 ? 1 - s.reload / s.seat : 1, picking(lx, ly) ? -1 - save.gear.knife : held() !== 'trident' || (stabT > 0 && p.tool === 'knife') ? 0 : save.gear.trident, turn, gunA, s.shot ? s.shot.crank * 6.283 : s.reload * 14, glint, mode === 'dying'); if (film && film.hold > 0) A.coil(g, p.x, p.y + 17, 24, 3, t, false, 1 + (1 - film.hold) * 1.6); me(g);
      if (film && film.arm > 0) { A.limb(g, film.path(), 44, 9, t, 0.9); if (film.hold > 0) A.coil(g, p.x, p.y + 17, 24, 3, t, true, 1 + (1 - film.hold) * 1.6); lights.push([p.x, p.y, 240, 0.9]); }
    }
    if (relic && !relic.got && !home) { const k = Math.min(1, relic.t * 2); A.trophy(g, relic.k, relic.x, relic.y + Math.sin(t * 2) * 4, 34 * k, t); lights.push([relic.x, relic.y, 170 * k, 1]); }
    for (const b of s.bolts) { A.bolt(g, b, t); lights.push([b.x, b.y, 52, 1]); }
    for (const f of s.fish) if (f.tied > 0) A.ropes(g, f, S.FISH[f.kind].r * 1.25);
    if (s.brace > 0 && !home) { g.save(); g.translate(p.x, p.y); g.rotate(Math.atan2(p.ay, p.ax)); g.globalAlpha = Math.min(1, s.brace) * 0.6; g.strokeStyle = '#8fd694'; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 40, -0.8, 0.8); g.stroke(); g.restore(); }
    for (const h of s.side) { A.side(g, h, save.gear.harpoon, ...(armed() ? A.muzzle(p.x, p.y, gunA) : [p.x, p.y])); lights.push([h.x, h.y, 50, 0.8]); }
    for (const q of s.tides) { A.tide(g, q, t); lights.push([q.x, q.y, 120, 0.9]); }
    for (let i = sparks.length - 1; i >= 0; i--) { const q = sparks[i]; q.t -= dt; if (q.t <= 0) { sparks.splice(i, 1); continue; } A.arc(g, { x0: q.x0, y0: q.y0, x1: q.x1, y1: q.y1, t: 0.3, warn: 0.1, seed: q.seed }, t); lights.push([q.x1, q.y1, 80, 1]); }
    if (Y0 < 0) { // the waterline
      g.globalAlpha = 0.45;
      for (let x = Math.floor(X0 / 40) * 40; x < X1; x += 40) { const y = Math.sin(x * 0.02 + t * 1.6) * 3; A.poly('#ffffff', x, y - 2, x + 40, Math.sin((x + 40) * 0.02 + t * 1.6) * 3 - 2, x + 40, 5, x, 4); }
      g.globalAlpha = 1;
    }
    for (const q of parts) { g.globalAlpha = Math.min(1, q.life * 2) * (q.b ? 0.7 : 1); if (q.b) { g.strokeStyle = '#e6feff'; g.lineWidth = 1.4; g.beginPath(); g.arc(q.x, q.y, q.r, 0, 7); g.stroke(); } else A.poly(q.col, q.x - q.r, q.y, q.x, q.y - q.r, q.x + q.r * 0.8, q.y + q.r * 0.7); }
    g.globalAlpha = 1;

    // darkness, with holes cut in it by anything that glows
    const D = depth, gloom = A.gloom(D);
    if (gloom > 0.01 && !home) {
      const lit = s.light * (s.lair ? 1 - 0.5 * s.boss.dark : 1);
      drawLighting(s, lights, gloom, A.night(D), lit, aimA, !(riding && riding.in),
        effects, X0 - sx, Y0 - sy, zoom, dpr);
      if (ghost) glare(K, me);
    }
    for (const f of s.fish) { // how hurt is it?
      const full = f.max || S.FISH[f.kind].hp; if (f.hp >= full || home || S.isMini(f.kind)) continue;
      const wide = full > 90 ? 46 : 30, x = f.x - wide / 2, y = f.y + S.FISH[f.kind].r + 12;
      g.fillStyle = '#04161fd9'; g.fillRect(x - 1.5, y - 1.5, wide + 3, 7); g.fillStyle = '#ff7d6b'; g.fillRect(x, y, wide * f.hp / full, 4);
    }
    g.textAlign = 'center';
    const sign = (x, y, text) => { g.font = '16px "Lilita One", sans-serif'; g.lineWidth = 4; g.strokeStyle = '#04161fcc'; g.strokeText(text, x, y); g.fillStyle = '#ffffff'; g.fillText(text, x, y); };
    const point = (q, col) => { // which way it is, when it is off the screen
      const m = 34 / zoom, x = Math.max(X0 + m, Math.min(X1 - m, q.x)), y = Math.max(Y0 + (vh < 500 ? 150 : 175) / zoom, Math.min(Y1 - 80 / zoom, q.y));
      if (q.x < X0 || q.x > X1 || q.y < Y0 || q.y > Y1) { const a = Math.atan2(q.y - y, q.x - x), k = (1 + 0.12 * Math.sin(t * 9)) / zoom, X = Math.cos(a) * k, Y = Math.sin(a) * k; A.poly('#04161f', x + X * 22, y + Y * 22, x - X * 15 - Y * 18, y - Y * 15 + X * 18, x - X * 15 + Y * 18, y - Y * 15 - X * 18); A.poly(col, x + X * 16, y + Y * 16, x - X * 11 - Y * 12, y - Y * 11 + X * 12, x - X * 11 + Y * 12, y - Y * 11 - X * 12); }
    };
    if (s.boss.st === 'hunt' && !home) point(s.boss.body[S.EEL.tail], '#ffe45c');
    if (!home && !fight) for (const c of s.scenes) if (c.seen && (c.left > 0 || c.purse && s.drops.includes(c.purse)) && Math.hypot(c.x - s.p.x, c.y - s.p.y) < 1000) point(c, c.kind === 'feast' ? '#7fe0a8' : c.left ? '#ff6a5c' : '#ffd65c');
    if (gap && !home) sign(gap.x, gap.y - 40, 'Deeper');
    if (s.bell && !home && !riding && bellIn <= 0) sign(s.bell.x, s.bell.y - 80, s.out ? (S.below(s).length ? 'Ride up or down' : 'Ride home') : 'Air');
    for (const q of words) { g.globalAlpha = Math.min(1, q.life * 2.5); g.font = `${q.size}px "Lilita One", sans-serif`; g.lineWidth = 4; g.strokeStyle = '#04161fcc'; g.strokeText(q.text, q.x, q.y); g.fillStyle = q.col; g.fillText(q.text, q.x, q.y); }
    g.globalAlpha = 1; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (mode === 'dying') { // dim, darker at the edges, then all the way
      const e = Math.min(1, limp / 1.2), end = Math.max(0, (limp - LIMP + 0.6) / 0.6), x = (s.p.x - cam.x) * zoom + vw / 2, y = (s.p.y - cam.y) * zoom + vh / 2;
      const q = g.createRadialGradient(x, y, 30, x, y, Math.max(vw, vh) * 0.6); q.addColorStop(0, `rgba(2,6,14,${0.18 * e})`); q.addColorStop(1, `rgba(2,6,14,${0.82 * e})`);
      g.fillStyle = q; g.fillRect(0, 0, vw, vh); g.fillStyle = '#020308'; g.globalAlpha = Math.min(1, end); g.fillRect(0, 0, vw, vh); g.globalAlpha = 1;
    }
    if (film && film.dim > 0) { g.fillStyle = '#060a1c'; g.globalAlpha = film.dim; g.fillRect(0, 0, vw, vh); g.globalAlpha = 1; }
    if (film && film.black > 0) { g.fillStyle = '#020308'; g.globalAlpha = Math.min(1, film.black); g.fillRect(0, 0, vw, vh); g.globalAlpha = 1; }
    if (veil > 0) { g.fillStyle = '#020308'; g.globalAlpha = Math.min(1, veil); g.fillRect(0, 0, vw, vh); g.globalAlpha = 1; veil -= dt * 1.4; }
    if (mode === 'dive' || mode === 'dying') {
      const low = (mode === 'dying' ? Math.max(0, 1 - limp * 1.6) : 1) * Math.max(s.air < 10 ? 1 - s.air / 10 : 0, s.crush ? 0.7 : 0, s.hp < s.maxHp * 0.25 ? 0.5 : 0);
      if (low) { const q = g.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.3, vw / 2, vh / 2, Math.max(vw, vh) * 0.7); q.addColorStop(0, 'rgba(160,0,20,0)'); q.addColorStop(1, `rgba(160,0,20,${0.75 * low})`); g.fillStyle = q; g.fillRect(0, 0, vw, vh); }
      for (const k in sticks) { const q = sticks[k]; g.strokeStyle = '#ffffff66'; g.lineWidth = 3; g.beginPath(); g.arc(q.x0, q.y0, 50, 0, 7); g.stroke(); g.fillStyle = k === 'L' ? '#ffffff88' : '#ff8a3dcc'; g.beginPath(); g.arc(q.x0 + q.x, q.y0 + q.y, 22, 0, 7); g.fill(); }
    }
    g.present();
    releaseTiles();
    // Compilation errors can be reported only through WebGL. Check each new
    // combination once, avoiding a CPU/GPU synchronization on steady frames.
    const pass = 1 << (effects + (gloom > 0.01 && !home ? 3 : 0));
    if (!(checked & pass)) {
      const gl = g.renderer.gl;
      if (gl.getError() !== gl.NO_ERROR && !gl.isContextLost()) throw new Error('WebGL pass failed');
      checked |= pass;
    }
  }
  // The eye of the thing in the background. It shines through the dark, so it is painted after it,
  // which means everything nearer than it (rock, plants, fish, you) has to be cut out of it first.
  const eye = PIXI.RenderTexture.create({width: 1, height: 1}), eyeBatch = new VectorBatch(g.renderer);
  function glare(K, me) {
    const x = ghost.x + ghost.dir * 133, y = ghost.y - 95, r = 34, n = Math.ceil(r * 2 * K), e = eyeBatch;
    if (eye.width !== n) eye.resize(n, n);
    e.begin();
    e.setTransform(K, 0, 0, K, (r - x) * K, (r - y) * K); A.use(e);
    A.poly('#e0355c', ...ring(x, y, 30, 9)); A.poly('#16040a', x, y - 24, x + 8, y, x, y + 24, x - 8, y);
    e.globalCompositeOperation = 'destination-out';
    const S1 = CH * T, x0 = Math.floor((x - r) / T), x1 = Math.floor((x + r) / T), y0 = Math.floor((y - r) / T), y1 = Math.floor((y + r) / T);
    for (let cy = Math.floor((y - r - PAD) / S1); cy <= Math.floor((y + r + PAD) / S1); cy++) for (let cx = Math.floor((x - r - PAD) / S1); cx <= Math.floor((x + r + PAD) / S1); cx++)
      if (cx >= 0 && cy >= 0 && cx * CH < W && cy * CH < H) e.drawImage(chunk(cx, cy), cx * S1 - PAD, cy * S1 - PAD, S1 + PAD * 2, S1 + PAD * 2);
    e.fillRect(-999, y - r, 1003, r * 2); e.fillRect(W * T - 4, y - r, 1003, r * 2);
    for (let j = Math.max(1, y0); j <= Math.min(H - 1, y1 + 3); j++) for (let i = Math.max(0, x0 - 1); i <= Math.min(W - 1, x1 + 1); i++) { const v = s.g[S.idx(i, j)]; if (v && v !== S.GATE && !s.g[S.idx(i, j - 1)]) A.plant(e, i, j, t); }
    for (const q of s.fish) if (Math.hypot(q.x - x, q.y - y) < 170) A.fish(e, q, t);
    if (me && Math.hypot(s.p.x - x, s.p.y - y) < 110) me(e);
    e.capture(eye);
    A.use(g); g.globalAlpha = 0.9 * Math.sin(Math.min(1, ghost.t / 7) * Math.PI); g.drawImage(eye, x - r, y - r, n / K, n / K); g.globalAlpha = 1;
  }
  const ring = (x, y, r, n) => { const o = []; for (let i = 0; i < n; i++) o.push(x + Math.cos(i / n * 6.283) * r, y + Math.sin(i / n * 6.283) * r); return o; };

  // ------------------------------------------------------------ HUD and boat
  const m = tiles => Math.round(tiles * S.M_PER_TILE);
  const mini = () => mode !== 'home' && s.fish.find(f => S.isMini(f.kind) && f.st !== 'sleep');
  function hud() {
    const bar = (id, v, max, text) => { const b = $(id); b.firstElementChild.style.transform = `scaleX(${Math.max(0, v / max)})`; b.lastElementChild.textContent = text; b.classList.toggle('low', v < max * 0.25); };
    bar('air', s.air, s.maxAir, `Air ${Math.ceil(s.air)}s`); bar('hp', s.hp, s.maxHp, `Health ${Math.ceil(s.hp)}`);
    $('depth').textContent = Math.max(0, m(film ? film.depth : mode === 'ride' ? ride.depth : s.p.y / T + s.base)).toLocaleString() + 'm'; $('zone').textContent = film && film.black > 0.8 ? '' : s.lair ? s.place : s.deep && s.p.y > S.LAIR * T ? s.place : s.deep ? (s.deep > 1 ? S.layer(s.deep - 1).name : S.ZONES[4].name) : S.ZONES[s.zone].name;
    const kg = S.load(s); $('bagn').textContent = `${kg}/${s.cap} kg`; $('load').firstElementChild.style.transform = `scaleX(${kg / s.cap})`; $('drop').hidden = !kg || mode === 'ride'; $('load').classList.toggle('heavy', kg > s.cap * 0.7); $('bagv').textContent = '$' + Math.round(s.bag.reduce((n, i) => n + i.value, 0) * S.perk(save));
    const small = mini(), b = small ? { name: S.FISH[small.kind].name, hp: small.hp, maxHp: small.max, st: small.st === 'rest' ? 'stun' : small.st } : s.boss, on = b.st !== 'sleep' && (b.st !== 'dead' || b.t < 3);
    $('bossbar').hidden = !on;
    if (on) {
      const left = Math.max(0, b.hp) / b.maxHp;
      for (const i of $('bossbar').querySelectorAll('i')) i.style.transform = `scaleX(${left})`; // the pale one trails behind
      $('bossname').textContent = b.name; $('bossbar').style.opacity = b.st === 'sing' && innerHeight < 500 ? 0.3 : ''; // the openings can be behind it on a phone
      $('bosshp').textContent = b.fish ? `${b.fish.length} left` : `${Math.ceil(Math.max(0, b.hp)).toLocaleString()} / ${b.maxHp.toLocaleString()}`;
      $('bossbar').classList.toggle('open', b.st === 'stun' || b.st === 'stone' || b.st === 'gape' || (b.in && !b.sated) || b.raw > 0);
    }
  }
  const EFFECT = {
    knife: v => `${v} damage`, tank: (v, i) => `${RIGS[Math.min(4, i)]}, ${v}s of air`, bag: v => `Holds ${v} kg`, fins: v => `${Math.round(v / 1.5)}% speed`,
    light: v => `${Math.round(v / 1.2)}% glow`, suit: (v, i) => `Safe to ${m(v).toLocaleString()}m` + (i ? `, +${S.suitHp(i) - 100} health` : ''),
    health: v => `${S.suitHp(save.gear.suit) + v} health`,
    harpoon: (v, i) => v ? `${v} damage, reaches ${m(S.GEAR.harpoon.range[Math.min(4, i)] / T)}m, reloads in ${+S.reloads(i).toFixed(2)}s` : 'Grabs loot, clams and small fish from afar',
    net: (v, i) => i > 4 ? `Holds ${v}, wider and longer, and netted fish sell for ${Math.round(S.GEAR.net.gain[i] * 100)}% more` : v ? `Holds ${v}, ${['', 'for small fish', 'strong enough for Sardines', 'strong enough for Blinkfish', 'strong enough for Glimmerfins'][i]}` : 'Scoops up whole schools of little fish',
    trident: v => v ? `+${v} damage to fish, shoves them off` : 'Fights big fish up close',
  };
  const RIGS = ['Stubby bottle', 'Full tank', 'Twin tanks', 'Triple steel', 'Deep rig'];
  const CUTS = ['', 'silver', 'gold', 'voidstone', 'starstone'];
  function boat() {
    const first = save.dives === 0;
    $('tag').textContent = first ? 'Swim down, stab fish, mine ore, and get back up before your air runs out.' : save.kraken === 2 ? `100%. The whole ocean is yours. Deepest dive ${m(save.best).toLocaleString()}m.` : save.won ? `You beat the Old Gulper, and it keeps going down. Deepest dive ${m(save.best).toLocaleString()}m.` : `Deepest dive ${m(save.best)}m. Something is waiting at the bottom.`;
    if (first) $('pets').hidden = $('arms').hidden = $('armn').hidden = true; $('sum').hidden = $('gear').hidden = $('finds').hidden = first; $('finds').textContent = `Discoveries ${found()}`; $('home').classList.toggle('shop', !first);
    $('keys').textContent = touch ? 'Left thumb swims. Hold the right side to attack, and drag to aim. Drop lightens your bag.' : 'WASD or arrows to swim. Aim with the mouse and click to attack, or press Space. Hold Q to drop loot.';
    if (owned().length > 1) $('keys').textContent += touch ? ' The weapon button swaps weapons.' : ' E swaps weapons, or press 1 to 4.';
    if (first) return;
    $('res').textContent = !last ? 'Back on the boat' : last.over === 'dead' ? 'You drowned your bag' : last.beat.length ? `${last.beat[last.beat.length - 1]} is beaten` : 'Back on the boat';
    if (last && last.over === 'dead') $('res').textContent = 'You didn’t make it back';
    $('resp').textContent = !last ? 'Buy gear, then go deeper.' : last.over === 'dead' && last.lair ? `The Kraken got you, ${m(last.at).toLocaleString()}m down.${last.haul ? '' : ' You lost nothing.'} He’ll be waiting whenever you want him.` : last.over === 'dead' ? `Killed by ${last.killer} at ${m(last.at).toLocaleString()}m. Lost $${last.haul} of loot. Your gear and money are safe.` + (last.prize ? ` You still earned $${last.prize.toLocaleString()} for ${last.beat.join(' and ')}.` : '') : (last.n ? `Sold ${last.n} ${last.n === 1 ? 'thing' : 'things'} for $${last.haul.toLocaleString()}.` : 'Nothing to sell this time.') + ` Reached ${m(last.max).toLocaleString()}m.` + (last.prize ? ` Bounty $${last.prize.toLocaleString()} for ${last.beat.join(' and ')}.` : '') + (last.fresh ? ` ${last.fresh} new ${last.fresh === 1 ? 'discovery' : 'discoveries'}.` : '');
    if (last && last.won) $('resp').textContent += ' New trophy on the boat.';
    if (last && last.beat.includes('The Kraken')) $('resp').textContent += ' There is nothing down there left to be afraid of.';
    const say = a => a.zone === undefined ? `${a.name}! ${a.gives}.` : `You found everything in ${place(a.zone)}: $${a.pay.toLocaleString()}.`; for (const a of last && last.awards || []) $('resp').textContent += ' ' + say(a);
    const news = last && last.news || []; if (news.length) $('resp').textContent += ` New in the shop: ${news.map(k => wares(k).toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' and $1')}.`;
    $('cash').textContent = '$' + save.money.toLocaleString();
    const fresh = k => news.includes(k) ? '<i>New</i>' : '', shut = RACK.filter(k => !S.shown(save, k)).sort((a, b) => Object.keys(S.OPEN).indexOf(a) - Object.keys(S.OPEN).indexOf(b));
    const rank = n => n ? `<small class="lv">Level ${n}</small>` : ''; // what you start with is level 1, and what you have not bought has none
    const card = k => {
      const G = S.GEAR[k], i = save.gear[k], p = S.price(save, k), max = p === undefined, arm = S.ARMS.includes(k);
      const next = max ? 'Fully upgraded' : 'Next: ' + EFFECT[k](S.level(k, i + 1), i + 1) + (k === 'knife' && CUTS[i + 1] ? `, cuts ${CUTS[i + 1]}` : '');
      return `<button data-k="${k}" class="${!max && save.money >= p ? 'can' : ''}" ${max || save.money < p ? 'aria-disabled="true"' : ''}>${arm ? '<canvas width="168" height="104"></canvas><span>' : ''}<b><span>${k === 'knife' ? 'Knife & pick' : G.name}${fresh(k)}</span><em>${max ? 'Max' : '$' + p.toLocaleString()}</em></b>${rank(arm && k !== 'knife' ? i : i + 1)}<small>${EFFECT[k](S.level(k, i), i)}</small><small>${next}</small>${arm ? '</span>' : ''}</button>`;
    };
    // A weapon and its paths are one thing: the paths hang from its card, and the one it is wearing is lit all the way down.
    const path = k => {
      const K = S.KIT[k], lv = S.kitLv(save, k), on = S.kitOn(save, k) > 0, base = S.GEAR[K.of].name.toLowerCase();
      if (!S.kitShown(save, k)) return `<li class="un" data-p="${k}"><div class="in"><canvas width="144" height="92"></canvas><span><b>???</b><small>${S.kitHint(k)} to find out</small></span></div></li>`;
      const can = lv ? !on : save.money >= K.cost, up = S.rung(k, lv), rich = up && save.money >= up.cost, has = S.rung(k, lv - 1);
      return `<li data-p="${k}" class="${on ? 'on' : ''}"><button class="in ${can ? 'can' : ''}" data-x="${k}" ${lv ? `aria-pressed="${on}"` : ''} ${can || on ? '' : 'aria-disabled="true"'}><canvas width="144" height="92"></canvas><span><b><span>${K.name}${fresh(k)}</span><em>${lv ? (on ? 'On' : 'Put on') : '$' + K.cost.toLocaleString()}</em></b>${rank(lv)}<small>${K.about}</small>${has ? `<small>${has.about}</small>` : ''}</span></button>` +
        (up ? `<button class="hone ${rich ? 'can' : ''}" data-h="${k}" ${rich ? '' : 'aria-disabled="true"'}><b><span>Improve</span><em>$${up.cost.toLocaleString()}</em></b><small>${up.about}</small></button>` : '') + '</li>';
    };
    $('gear').innerHTML = RACK.filter(k => !S.ARMS.includes(k) && S.shown(save, k)).map(card).join('') + shut.slice(0, 2).map(k => `<div class="un"><b>???</b><small>${S.hint(k)} to find out</small></div>`).join(''); // only what is next, so there is always something to swim for
    const open = save.felled.pincher || save.won || Object.keys(save.kit || {}).length;
    $('arms').innerHTML = S.ARMS.filter(k => S.shown(save, k)).map(k => { const has = open && (k === 'knife' || save.gear[k] > 0); return `<section class="arm" data-of="${k}">${card(k)}${has ? `<ul aria-label="${S.GEAR[k].name} paths, one at a time">${S.paths(k).map(path).join('')}</ul>` : ''}</section>`; }).join('');
    $('armn').hidden = $('arms').hidden = false; $('armp').hidden = !open;
    for (const el of $('arms').children) {
      const of = el.dataset.of, lv = Math.max(1, save.gear[of]), now = (save.fit || {})[of], paint = (cv, path, plv, k) => paintIcon(cv, x => { x.setTransform(k, 0, 0, k, of === 'trident' ? cv.width * 0.3 : of === 'knife' ? cv.width * 0.28 : cv.width * 0.34, cv.height * 0.5); A.arm(x, of, lv, path, plv, 0.6); });
      paint(el.querySelector('[data-k] canvas'), now, now ? S.kitLv(save, now) : 0, of === 'trident' ? 1.55 : 2);
      for (const li of el.querySelectorAll('li')) paint(li.querySelector('canvas'), li.dataset.p, Math.max(1, S.kitLv(save, li.dataset.p)), of === 'trident' ? 1.4 : 1.75);
    }
    $('pets').hidden = !save.felled.pincher && !Object.keys(S.PETS).some(k => S.shown(save, k));
    $('pets').innerHTML = Object.keys(S.PETS).filter(k => !S.PETS[k].prize || S.shown(save, k) || S.progress(save, S.AWARDS.find(a => a.id === k))[0]).map(k => {
      const P = S.PETS[k], lv = S.petLv(save, k), on = lv && save.pet === k, can = !lv && !P.prize && save.money >= P.cost, up = lv && P.more[lv - 1];
      if (!S.shown(save, k)) return `<div class="pet un" data-of="${k}"><span class="own"><canvas width="128" height="104"></canvas><span><b>???</b><small>${S.hint(k)} to meet it</small></span></span></div>`;
      return `<div class="pet" data-of="${k}"><button data-p="${k}" class="own ${can ? 'can' : on ? 'on' : ''}" ${lv ? `aria-pressed="${!!on}"` : can ? '' : 'aria-disabled="true"'}><canvas width="128" height="104"></canvas><span><b><span>${S.petName(k, lv)}${fresh(k)}</span><em>${lv ? (on ? 'Coming along' : 'Bring') : '$' + P.cost.toLocaleString()}</em></b>${P.more.length ? rank(lv) : ''}${[P, ...P.more.slice(0, Math.max(0, lv - 1))].map(q => `<small>${q.about}</small>`).join('')}</span></button>` +
        (up ? `<button data-up="${k}" class="up ${save.money >= up.cost ? 'can' : ''}" ${save.money >= up.cost ? '' : 'aria-disabled="true"'}><b>Train<em>$${up.cost.toLocaleString()}</em></b><small>${up.about}</small></button>` : '') + '</div>';
    }).join('');
    for (const b of $('pets').children) { const k = b.dataset.of; paintIcon(b.querySelector('canvas'), x => { x.setTransform(1.9, 0, 0, 1.9, 64, 54); A.pet(x, { kind: k, lv: S.petLv(save, k) || 1, x: 0, y: 0, vx: 0, vy: 0, dir: 1, st: 'heel', glow: 0 }, 0.6); }); }
    flushIcons(g);
    const stops = S.stops(save), rivals = S.foes(save), places = stops.map(q => q.id > 3 ? S.layer(q.id - 3).name : q.id ? S.ZONES[q.id].name : 'The top');
    if (![...stops, ...rivals].some(q => q.id === save.drop && q.safe)) save.drop = 0;
    if (foeTab === null || !rivals.length) foeTab = save.drop < 0;
    const rival = rivals.find(q => q.id === save.drop);
    $('bell').hidden = stops.length < 2; $('dive').innerHTML = save.drop ? `${save.drop === S.KRAKEN ? 'Let it take you' : 'Take the bell'}<small>${rival ? rival.id === S.KRAKEN ? 'down to the Kraken' : `to fight ${rival.name.replace(/^The /, 'the ')}` : `to ${places[stops.findIndex(q => q.id === save.drop)]}`}</small>` : 'Dive';
    $('belln').innerHTML = rivals.length ? `<button data-f="" aria-pressed="${!foeTab}">Start at</button><button data-f="1" aria-pressed="${foeTab}">Fight again</button>` : 'Start at';
    $('drops').innerHTML = (foeTab ? rivals : stops).map((q, i) => `<button data-d="${q.id}" aria-pressed="${q.id === save.drop}" ${q.safe ? '' : 'aria-disabled="true"'}><b>${foeTab ? q.name : places[i]}</b><small>${q.safe ? (q.id ? m(q.row).toLocaleString() + 'm' : 'Swim from the boat') : 'Needs a better suit'}</small></button>`).join('');
    const on = $('drops').querySelector('[aria-pressed=true]'); $('drops').scrollLeft = on ? on.offsetLeft - $('drops').offsetLeft - 60 : foeTab ? 1e5 : 0;
  }
  let open0 = []; // what the shop had when this dive began
  const RACK = ['tank', 'bag', 'fins', 'suit', 'light', 'health', 'knife', 'harpoon', 'net', 'trident'], wares = k => (S.GEAR[k] || S.PETS[k] || S.KIT[k]).name, onShow = () => [...S.unlocked(save), ...Object.keys(S.KIT).filter(k => S.kitShown(save, k))]; // keeps you alive first, weapons after
  let foeTab = null; // which list the bell shows: places, or bosses to fight again
  $('belln').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    wake(); foeTab = !!b.dataset.f; boat(); $('belln').querySelector('[aria-pressed=true]').focus({ preventScroll: true }); tone(300, 360, 0.07, 'triangle', 0.1);
  });
  $('drops').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    wake();
    if (b.getAttribute('aria-disabled')) { tone(140, 110, 0.12, 'square', 0.05); return; }
    save.drop = +b.dataset.d; store(); boat(); $('drops').querySelector('[aria-pressed=true]').focus({ preventScroll: true }); tone(330, 440, 0.1, 'triangle', 0.12);
  });
  // ------------------------------------------------------------ discoveries
  const known = n => save.sold[n] > 0, ALL = S.AWARDS.find(a => a.id === 'all').names, place = z => z > 3 ? S.layer(z - 3).name : S.ZONES[z].name;
  const found = () => `${ALL.filter(known).length}/${ALL.length}`;
  let bookFrom = null;
  function portrait(el, it) {
    paintIcon(el, x => {
      const r = it.kind ? S.FISH[it.kind].r : 10, k = 2 * Math.min(1.9, 24 / r);
      x.setTransform(k, 0, 0, k, el.width / 2, el.height / 2);
      if (it.kind) A.fish(x, { kind: it.kind, x: 0, y: 0, vx: 1, vy: 0, dir: 1, st: 'idle', seed: 0, flash: 0 }, 0); else A.item(x, it, 0, 0, 0);
    });
  }
  function openBook() {
    bookFrom = document.activeElement;
    $('found').textContent = `${found()} found. Sell something once and its price stays here.`;
    const got = S.trophies(save), seen = z => save.won && (save.abyss || 1) >= z - 3;
    const card = i => known(i.name) ? `<li><canvas width="144" height="112"></canvas><b>${i.name}</b><em style="color:${PRIZE[S.TIER[i.name]].col}">$${i.value.toLocaleString()}</em><small>${i.kg} kg, sold ${save.sold[i.name]}</small></li>` : '<li class="un"><canvas width="144" height="112"></canvas><b>???</b><small>Not sold yet</small></li>';
    const goals = S.AWARDS.filter(a => a.zone === undefined).map(a => { const [n, of] = S.progress(save, a), done = (save.awards || {})[a.id]; return `<li class="${done ? 'done' : ''}"><b>${a.name}<i>${done ? 'Done' : `${n}/${of}`}</i></b><div class="bar"><i style="transform:scaleX(${n / of})"></i></div><small>${a.gives}</small>${done && a.id === 'fish' ? `<button id="suit">${save.plain ? 'Wear it' : 'Take it off'}</button>` : ''}</li>`; }).join('') + `<li class="${save.kraken === 2 ? 'done' : ''}"><b>${save.kraken ? 'Beat the Kraken' : '???'}<i>${save.kraken === 2 ? 'Done' : '0/1'}</i></b><div class="bar"><i style="transform:scaleX(${save.kraken === 2 ? 1 : 0})"></i></div><small>${save.kraken ? 'A golden boat, and 100%' : 'Find everything there is, and it will find you'}</small></li>`;
    $('pages').innerHTML = `<section><h3>Achievements<span>Sell one of everything</span></h3><ul class="goals">${goals}</ul></section><section><h3>The golden nine<span>One in every zone. Rare, and quick to run</span></h3><ul>${S.GILDED.map(card).join('')}</ul></section><section><h3>Trophies<span>Beat a boss and it’s yours for good</span></h3><ul>` + S.TROPHIES.map((name, k) => got[k] ? `<li><canvas data-t="${k}" width="144" height="112"></canvas><b>${name}</b><small>From ${k === S.TROPHIES.length - 1 ? 'The Kraken' : k ? S.layer(k).boss : 'The Old Gulper'}${got[k] > 1 ? `, beaten ${got[k]} times` : ''}</small></li>` : `<li class="un"><canvas data-t="${k}" width="144" height="112"></canvas><b>???</b><small>Still out there</small></li>`).join('') + '</ul></section>' + S.CATALOG.map((set, z) => `<section><h3>${z > 3 ? (seen(z) ? S.layer(z - 3).name : '???') : S.ZONES[z].name}<span>${z > 3 ? (seen(z) ? 'Worth more the deeper you go' : 'Nobody has been this far down') : `${m(S.ZONES[z].top)}m to ${m(S.ZONES[z].bottom)}m`}${z > 3 && !seen(z) ? '' : (a => (save.awards || {})[a.id] ? '. Complete!' : `. ${S.progress(save, a).join('/')}, $${a.pay.toLocaleString()} for them all`)(S.AWARDS[z])}</span></h3><ul>` + set.map(card).join('') + '</ul></section>').join('');
    for (const el of $('pages').querySelectorAll('canvas[data-t]')) paintIcon(el, x => A.trophy(x, +el.dataset.t, 72, 56, 46, 0));
    const cs = $('pages').querySelectorAll('canvas:not([data-t])'); [...S.GILDED, ...S.CATALOG.flat()].forEach((i, n) => portrait(cs[n], i));
    flushIcons(g);
    $('book').hidden = false; $('book').scrollTop = 0; $('shut').focus({ preventScroll: true });
  }
  function closeBook() { $('book').hidden = true; bookFrom?.focus({ preventScroll: true }); }
  $('pages').addEventListener('click', e => { if (e.target.id !== 'suit') return; save.plain = !save.plain; store(); e.target.textContent = save.plain ? 'Wear it' : 'Take it off'; tone(400, 620, 0.1, 'triangle', 0.12); });
  $('shut').onclick = closeBook; $('finds').onclick = $('worth').onclick = openBook;

  const refuse = () => tone(140, 110, 0.12, 'square', 0.05);
  const shopping = e => {
    const b = e.target.closest('button'); if (!b) return; wake(); const k = b.dataset.k, x = b.dataset.x || b.dataset.h; let back;
    if (k) {
      if (!S.buy(save, k)) return refuse();
      if (/trident|harpoon|net/.test(k)) save.held = k; if (/tank|harpoon|trident|health|net/.test(k)) { chips(W * T / 2 + 62, -48, '#ffe45c', 22); words = []; word(W * T / 2 + 160, -56, k === 'tank' ? RIGS[Math.min(4, save.gear.tank)] + '!' : S.GEAR[k].name + '!', '#ffd65c', 18); }
      tone(440, 440, 0.08, 'square', 0.06); tone(660, 880, 0.16, 'square', 0.06, 0.08); back = `[data-k=${k}]`;
    } else {
      const got = b.dataset.h ? S.hone(save, x) && 'new' : S.outfit(save, x); if (!got) return refuse();
      save.held = S.KIT[x].of; back = `[data-x=${x}]`;
      if (got === 'new') { chips(W * T / 2 + 62, -48, '#ffe45c', 26); words = []; word(W * T / 2 + 160, -56, S.KIT[x].name + '!', '#ffd65c', 20); [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.1, 'square', 0.05, i * 0.08)); } else tone(400, 620, 0.1, 'triangle', 0.12);
    }
    store(); boat(); (e.currentTarget || $('arms')).querySelector(back).focus({ preventScroll: true });
  };
  $('gear').addEventListener('click', shopping); $('arms').addEventListener('click', shopping);

  $('pets').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    wake(); const up = b.dataset.up, k = up || b.dataset.p, got = up ? S.raise(save, k) && 'new' : S.tame(save, k);
    if (!got) { tone(140, 110, 0.12, 'square', 0.05); return; }
    if (got === 'new') { chips(W * T / 2 + 134, 0, '#ffe45c', 22); words = []; word(W * T / 2 + 150, -56, S.petName(k, S.petLv(save, k)) + '!', '#ffd65c', 18); [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.1, 'triangle', 0.1, i * 0.08)); } else tone(save.pet ? 440 : 300, save.pet ? 660 : 220, 0.1, 'triangle', 0.1);
    store(); boat(); ($('pets').querySelector(`[data-up=${up || 'none'}]`) || $('pets').querySelector(`[data-p=${k}]`)).focus({ preventScroll: true });
  });

  // A beaten boss leaves its trophy. It is already yours when it appears; this is only it coming to you.
  function stepRelic(dt) {
    const q = relic, dx = s.p.x - q.x, dy = s.p.y - 6 - q.y, d = Math.hypot(dx, dy); q.t += dt;
    if (!q.got) {
      if (q.t < 1.6) q.y -= 34 * dt * (1.6 - q.t);
      if (Math.random() < dt * 14) parts.push({ x: q.x + (Math.random() - 0.5) * 50, y: q.y + (Math.random() - 0.5) * 50, vx: 0, vy: -30, r: 2 + Math.random() * 2, life: 0.8, col: '#ffe45c' });
      if (q.t > 4.4) { const v = Math.min(d, (160 + (q.t - 4.4) * 420) * dt); q.x += dx / (d || 1) * v; q.y += dy / (d || 1) * v; }
      if (q.t > 1.2 && d < 40) { q.got = true; chips(q.x, q.y, '#ffe45c', 34); word(s.p.x, s.p.y - 50, 'Trophy!', '#ffd65c', 26); buzz('win'); [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.12, i * 0.09)); }
    } else if (q.t > 5.7) { toast(`${S.TROPHIES[q.k]}. It’s on your boat for good`, 4.5); relic = null; }
  }
  let relic = null, felled = [], prize = 0, veil = 0, snap = false;
  let haul0 = 0; // trophies you had when you left
  const roll = () => Math.floor(Math.random() * 2 ** 31);
  function arrive() { // a fresh stretch of water around you
    clearTiles(); parts = []; ghost = null; acc = 0; snap = true; veil = 1.2; bag = { x: s.p.x, y: s.p.y + 20, vx: 0, vy: 0 };
  }
  // Riding the bell. Nothing here changes the rules: it carries you along the shaft that really is in the
  // map, from the boat, through the zones and the empty lairs, to the stop. It is all one ocean, so q.y is
  // simply how far below the surface you are, and the sim swaps maps under you as it does when you swim.
  const smooth = k => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
  let ride = null, glide = 0, bellIn = 0;
  function shifted(dy) { // the map changed under us; everything we drew has to move with it
    cam.y += dy; bag.y += dy; if (ghost) ghost.y += dy; if (relic) relic.y += dy; clearTiles();
    for (const q of parts) q.y += dy; for (const q of words) q.y += dy;
    if (ride) { ride.from.y += dy; ride.me.y += dy; ride.at += dy; }
  }
  function travel(kind, a, b, times, board, done) {
    const D = Math.abs(b - a), [pre, T0, post] = times;
    ride = { kind, a, b, pre, T: Math.max(T0, Math.min(6, 1.6 + D / 1700) + D / 25000), post, t: 0, rate: 1, y: a, at: a - s.base * T, in: false, door: kind === 'down' && !board ? 0 : 1, from: { x: cam.x, y: cam.y }, me: { x: s.p.x, y: s.p.y }, board, done, depth: Math.max(0, a / T) };
    mode = 'ride'; $('hold').hidden = $('swap').hidden = $('drop').hidden = true; words = []; mouse.down = false;
    if (!save.toldRide) { save.toldRide = true; toast(touch ? 'Tap to hurry the bell' : 'Press any key to hurry the bell', 3); }
  }
  function hurry() { if (film && film.t > 1.6) film.rate = 2.6; if (mode === 'ride') { ride.hold = false; if (ride.t > 0.5) ride.rate = 3; } }
  function climb(q, hit) { // in through the door, and it shuts behind you
    const e = smooth(q.t / 0.35), p = s.p;
    if (q.t < 0.7) q.door = 1 - smooth((q.t - 0.35) / 0.35);
    if (q.t <= 0.35) { q.in = false; p.x = q.me.x + (30 * T - q.me.x) * e; p.y = q.me.y + (q.at - q.me.y) * e; }
    if (hit(0.65)) { tone(300, 140, 0.16, 'triangle', 0.16); noise(0.08, 500, 0.15); }
  }
  function stepRide(dt) {
    const q = ride, was = q.t; q.t += dt * q.rate;
    const hit = n => was < n && q.t >= n, k = smooth((q.t - q.pre) / q.T), out = q.t - q.pre - q.T, y = q.a + (q.b - q.a) * k, vy = dt ? (y - q.y) / dt : 0, p = s.p;
    S.drift(s, dt);
    q.y = y; q.depth = Math.max(0, y / T); p.x = 30 * T; p.y = y - s.base * T;
    const dy = S.settle(s); if (dy) shifted(dy);
    q.at = p.y; s.zone = S.zoneAt(Math.max(0, p.y / T));
    if (q.kind === 'down') {
      q.in = out < 0.4; q.door = smooth(out / 0.4);
      if (q.board) climb(q, hit);
      else if (hit(0.55)) { noise(0.5, 1200, 0.3); bubble(30 * T, 30, 20, 40); }
      if (hit(q.pre + q.T)) { shake = 3; tone(150, 70, 0.25, 'triangle', 0.2); noise(0.12, 500, 0.15); }
      if (hit(q.pre + q.T + 0.1)) { tone(420, 640, 0.18, 'triangle', 0.08); bubble(30 * T, q.at, 16, 26); }
      if (!q.in) { p.y = q.at + 44 * smooth((out - 0.4) / (q.post - 0.4)); bag.x = p.x; bag.y = p.y + 20; }
    } else {
      q.in = true; q.door = 0; climb(q, hit);
    }
    Object.assign(p, { vx: 0, vy: 0, safe: 0 });
    if (Math.random() < dt * Math.min(40, 5 + Math.abs(vy) * 0.02)) bubble(p.x + (Math.random() - 0.5) * 90, p.y + 30, 1, 10);
    if (k > 0 && k < 1 && Math.floor(q.t / 0.9) !== Math.floor(was / 0.9)) tone(62, 55, 0.5, 'sine', 0.09); // the winch
    if (s.lair) veil = Math.max(veil, smooth((q.t - q.pre - q.T + 0.9) / 0.9) * 1.04);
    hud();
    if (out >= q.post) { const go = q.done, hold = q.hold; ride = null; go(); if (hold && mode === 'dive') pause(); }
  }
  function goDown(stop, from, land) {
    travel('down', from ?? -40, stop, [0.75, from ? 2 : 2.6, 1], !!land, () => { if (land) land(); S.heel(s); s.out = false; s.left = true; s.maxDepth = Math.max(s.maxDepth, stop / T); mode = 'dive'; $('hold').hidden = false; label(); acc = 0; mouse.down = false; toast('Come back to the bell for air, or to ride home', 3); });
  }
  // Climbing into a bell in the water, with somewhere open below it: up or down?
  let asked = 0;
  function ask(ids) {
    s.over = null; mode = 'ask'; asked = performance.now(); mouse.down = false; sticks = {}; for (const k in keys) keys[k] = false;
    $('hold').hidden = $('swap').hidden = $('drop').hidden = true;
    const n = s.bag.length, worth = s.bag.reduce((q, i) => q + i.value, 0);
    $('ways').innerHTML = (ids.length > 3 ? [ids[0], ...ids.slice(-2)] : ids).map(id => `<button class="go" data-w="${id}">Down to ${S.layer(id - 3).name}</button>`).join('') + `<button class="quiet" data-w="home">${n ? `Ride home and sell ($${worth.toLocaleString()})` : 'Ride home'}</button><button class="quiet" data-w="stay">Keep swimming</button>`;
    $('ask').hidden = false; $('askt').focus();
  }
  function answer(w) {
    $('ask').hidden = true; document.activeElement?.blur(); $('hold').hidden = false; label();
    if (w === 'stay') { s.out = false; mode = 'dive'; acc = 0; return; }
    if (w === 'home') { s.over = 'home'; endDive(); return; }
    const from = s.bell.y + s.base * T, stop = S.sink(s, +w); clearTiles(); S.moor(save, +w); store();
    const land = () => { s.bell = { x: 30 * T, y: stop - s.base * T }; s.air = s.maxAir; };
    if (calm) { s.p.x = 30 * T; s.p.y = stop - s.base * T; S.settle(s); land(); s.p.y += 44; S.heel(s); s.out = false; mode = 'dive'; arrive(); return; }
    goDown(stop, from, land);
  }
  $('ways').addEventListener('click', e => { const b = e.target.closest('button'); if (b && mode === 'ask' && performance.now() - asked > 350) answer(b.dataset.w); });
  function goUp() { const a = s.bell.y + s.base * T; travel('up', a, s.lair ? a - 90 * T : -40, [0.75, 2.2, 0.1], null, () => { glide = 1; ashore(); }); }

  // The one time the ocean comes up to you. Three short films: the grab, the quick version of it for a rematch, and the golden boat.
  let film = null;
  const HOOK = W * T / 2 + 62; // where he stands on deck
  const grand = (big, small) => { $('grand').hidden = !big && !small; $('grandt').textContent = big || ''; $('grandp').textContent = small || ''; };
  function screen(kind) {
    wake(); const first = kind === 'first', stop = first ? S.stops(save).filter(q => q.id).pop() : null;
    if (kind !== 'gold') { save.kraken = save.kraken || 1; save.drop = S.KRAKEN; store(); felled = []; prize = 0; haul0 = S.trophies(save).reduce((a, b) => a + b, 0); open0 = onShow(); foeTab = null; }
    s = S.stack(save, roll(), stop ? stop.id : 0); s.pet = null; s.p.x = HOOK; s.p.y = -48 - s.base * T; S.settle(s); relic = null;
    clearTiles(); parts = []; words = []; ghost = null; lastWarn = {}; sticks = {}; tilt = 0; aimA = -0.9; turn = 1; sway = shake = 0; acc = 0; veil = kind === 'again' ? 0 : 0.6; heft = 0; bag = { x: s.p.x, y: s.p.y + 20, vx: 0, vy: 0 }; bellIn = 0;
    mode = 'film'; document.activeElement?.blur(); $('home').hidden = true; $('hud').hidden = $('hold').hidden = $('swap').hidden = $('drop').hidden = true; $('toast').classList.remove('on');
    const at = kind === 'gold' ? { turn: 1.7, end: 7.6 } : calm ? (first ? { talk: 4.8, drag: 99, dark: 5, end: 8.2 } : { talk: 0, drag: 99, dark: 0, end: 0.6 }) : first ? { talk: 4.8, rise: 6.4, grab: 8.6, drag: 9.7, dark: 15.2, end: 18.2 } : { talk: 0, rise: -1, grab: 0.5, drag: 1.1, dark: 1.9, end: 2.9 };
    film = { kind, t: 0, rate: 1, ...at, cx: W * T / 2, cy: -95, arm: 0, hold: 0, dim: 0, black: 0, depth: 0, goal: stop ? stop.row * T : 420, tip: [HOOK + 150, 80], path: () => {
      const f = film, p = s.p, down = smooth((f.t - f.drag) / 0.5), w = Math.sin(t * 2.1) * 16, up = f.arm, mixed = (a, b) => a + (b - a) * down;
      const P = [[mixed(HOOK + 190, p.x + 40 + Math.sin(t * 1.7) * 90), mixed(p.y + 900, p.y + 900)], [mixed(HOOK + 270 + w, p.x - 90 + w * 3), mixed(-20 - 130 * up, p.y + 470)], [mixed(HOOK + 235 - w, p.x + 70 - w * 2), mixed(-40 - 330 * up, p.y + 190)], f.tip], out = [];
      for (let i = 0; i <= 22; i++) { const k = i / 22, n = 1 - k; out.push([0, 1].map(j => n * n * n * P[0][j] + 3 * n * n * k * P[1][j] + 3 * n * k * k * P[2][j] + k * k * k * P[3][j])); } return out; } };
    if (kind === 'first') { grand('You found everything', `All ${S.AWARDS.find(a => a.id === 'all').names.length} of ${S.AWARDS.find(a => a.id === 'all').names.length}. Every fish, every ore, every golden one.`); [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.3, 'triangle', 0.13, i * 0.13)); buzz('win'); }
  }
  function stepFilm(dt) {
    const q = film, was = q.t, p = s.p; q.t += dt * q.rate; const hit = n => was < n && q.t >= n, k = (a, b) => smooth((q.t - a) / (b - a));
    p.vx = p.vy = 0; p.safe = 0; s.t += dt;
    if (q.kind === 'gold') {
      p.y = -48 + Math.sin(t * 1.3) * 2.5; q.cy = -80;
      if (hit(q.turn)) { veil = 0; shake = 6; for (let i = 0; i < 6; i++) chips(W * T / 2 - 75 + i * 30, -20, '#ffe45c', 22); [392, 523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, f, 0.34, 'triangle', 0.14, i * 0.1)); buzz('win'); grand('100%', 'You beat the whole ocean. The golden boat is yours.'); }
      if (q.t > q.turn && Math.random() < dt * 26) parts.push({ x: W * T / 2 + (Math.random() - 0.5) * 420, y: -270 + Math.random() * 90, vx: 0, vy: 50 + Math.random() * 50, r: 2 + Math.random() * 3, life: 1.8, col: Math.random() < 0.5 ? '#ffe45c' : '#fff6c9' });
      if (q.t >= q.end) { film = null; grand(); ashore(); }
      return;
    }
    const first = q.kind === 'first'; q.dim = 0.5 * k(q.talk, q.talk + 1.6) * (1 - k(q.drag, q.drag + 0.6));
    if (first && q.t < q.talk - 0.4 && Math.random() < dt * 30) parts.push({ x: W * T / 2 + (Math.random() - 0.5) * 460, y: -290 + Math.random() * 90, vx: (Math.random() - 0.5) * 30, vy: 40 + Math.random() * 60, r: 2 + Math.random() * 3, life: 2, col: ['#ffe45c', '#ff8a7a', '#8ff6ff', '#ffffff'][Math.floor(Math.random() * 4)] });
    if (first && hit(q.talk)) { grand('', 'Something down there noticed.'); tone(52, 34, 3.6, 'sawtooth', 0.2); noise(3, 130, 0.3); }
    if (first && hit(q.talk + 2.6)) grand();
    if (!calm) {
      if (q.t > q.talk + 0.3 && q.t < q.drag) { shake = Math.max(shake, 3 + 4 * k(q.talk, q.drag)); if (Math.random() < dt * 40) bubble(HOOK + 150, 30, 1, 150); }
      if (hit(q.rise)) { tone(70, 180, 1.3, 'sawtooth', 0.16); noise(1.2, 700, 0.35); shake = 12; for (let i = 0; i < 40; i++) parts.push({ x: HOOK + 150 + (Math.random() - 0.5) * 90, y: 0, vx: (Math.random() - 0.5) * 160, vy: -150 - Math.random() * 260, r: 2 + Math.random() * 4, life: 0.9, b: 1 }); }
      q.arm = q.t < q.rise ? 0 : k(q.rise, q.rise + 1.3); const g0 = k(q.grab, q.grab + 0.32); q.hold = q.t < q.grab + 0.2 ? 0 : k(q.grab + 0.2, q.grab + 0.6);
      if (hit(q.grab + 0.3)) { shake = 16; tone(240, 60, 0.4, 'square', 0.16); noise(0.25, 900, 0.3); }
      if (hit(q.drag)) { shake = 20; $('hud').hidden = false; noise(1, 1100, 0.4); tone(300, 40, 1.4, 'sawtooth', 0.18); bubble(HOOK + 90, 20, 50, 120); }
      const go = Math.max(0, q.t - q.drag), run = q.dark + 0.8 - q.drag, e = Math.min(1, go / run), y = go ? Math.min(q.goal, -48 + (q.goal + 48) * (first ? e * e * (1.6 - 0.6 * e) : e * e)) : -48 + Math.sin(t * 1.3) * 2.5;
      if (go) { const side = smooth(go / 0.3), under = smooth((y - 60) / 260); p.x = HOOK + 80 * side * (1 - under) - 62 * under + Math.sin(t * 3) * 10 * under; } else p.x = HOOK;
      const lift = go ? 0 : Math.sin(Math.min(1, Math.max(0, (q.t - q.grab - 0.35) / 0.9)) * 2.2) * 70 * (q.t > q.grab + 0.35 ? 1 : 0); // up off the deck first
      p.y = y - lift - s.base * T; const dy = S.settle(s); if (dy) { cam.y += dy; clearTiles(); for (const z of parts) z.y += dy; } s.zone = S.zoneAt(Math.max(0, p.y / T));
      const loom = [HOOK + 110 + Math.sin(t * 2) * 12, 90 - 350 * q.arm + Math.sin(t * 2.6) * 8]; q.tip = [loom[0] + (p.x + 20 - loom[0]) * g0, loom[1] + (p.y + 8 - loom[1]) * g0];
      const f = smooth(go / 0.45); const side0 = Math.max(0, Math.min(115, 340 - vw / 2 / zoom)) * (first ? k(q.talk, q.rise) : 1); q.cx = W * T / 2 + side0 + (p.x - W * T / 2 - side0) * f; q.cy = -95 + (p.y + 40 + 95) * f; q.depth = Math.max(0, y / T);
      bag.x = p.x; bag.y = p.y + 20; if (go && Math.random() < dt * 60) bubble(p.x, p.y + 10, 1, 60); if (go && Math.floor(q.t * 1.6) !== Math.floor(was * 1.6)) tone(58, 44, 0.5, 'sine', 0.14);
    }
    q.black = k(q.dark, q.dark + (first ? 0.9 : 0.5)); if (q.t > q.dark + 0.6) q.depth += (S.KR.base + S.KR.y0 + 6 - q.depth) * k(q.dark + 0.6, q.end - 0.3); // and still going
    if (!calm) hud();
    if (q.t >= q.end) {
      grand(); film = null; const hold = q.pause; s = S.stack(save, roll(), S.KRAKEN); arrive(); lastWarn = {}; aimA = 0; mode = 'dive'; $('hud').hidden = $('hold').hidden = false; label(); mouse.down = false; toast(s.place, 1.6); hud(); if (hold) pause();
    }
  }

  function dive(seed) {
    if (save.drop === S.KRAKEN && save.kraken) { screen('again'); return; }
    wake();
    felled = []; prize = 0; relic = null; const had = S.trophies(save); haul0 = had.reduce((a, b) => a + b, 0);
    foeTab = null; open0 = onShow(); const deep = S.deepOf(save.drop), from = typeof seed === 'number' ? seed : roll();
    s = S.stack(save, from, save.drop);
    const stop = deep ? (S.dropRow(save.drop) - 1) * T : s.bell ? s.bell.y : 0;
    clearTiles(); parts = []; words = []; ghost = null; lastWarn = {}; sticks = {}; tilt = Math.PI; aimA = 0; turn = 1; sway = shake = 0; acc = 0; veil = 0;
    bag = { x: s.p.x, y: s.p.y + 20, vx: 0, vy: 0 }; heft = 0;
    mode = 'dive'; $('home').hidden = true; $('hud').hidden = $('hold').hidden = false; label(); document.activeElement?.blur(); bellIn = 0;
    if (stop) {
      if (owned().length > 1) save.toldSwap3 = true;
      if (!calm) { goDown(stop); return; }
      s.p.x = 30 * T; s.p.y = stop; S.settle(s); s.p.y += 44; S.heel(s); s.left = true; arrive();
    }
    noise(0.5, 1200, 0.3); bubble(s.p.x, s.p.y, 24, 40);
    toast(s.bell ? 'Come back to the bell for air, or to ride home' : save.dives === 0 ? 'Swim down. Come back up to sell.' : owned().length > 1 && !save.toldSwap3 ? (touch ? 'Tap the weapon button to swap' : 'E swaps weapons') : 'Dive ' + (save.dives + 1), 3);
    if (owned().length > 1) save.toldSwap3 = true;
  }
  // Dying takes a moment: he goes limp and sinks, the water darkens, then the boat.
  const LIMP = 2.3;
  let limp = 0;
  function die() {
    mode = 'dying'; limp = 0; freeze = 0; shake = 0; s.shot = null; sticks = {}; mouse.down = false; dropHeld = false;
    const p = s.p, n = turn < 0 ? -1 : 1; p.ax = n * 0.5; p.ay = 0.87; p.safe = 0; // the arm drops
    $('hud').classList.add('gone'); $('hold').hidden = $('drop').hidden = $('swap').hidden = true; $('toast').classList.remove('on');
    tone(196, 62, 1.9, 'sine', 0.2); tone(98, 41, 2.1, 'triangle', 0.12, 0.1); bubble(p.x, p.y - 10, 9, 16);
  }
  function endDive() {
    const at = s.p.y / T + s.base, n = s.bag.length, fresh = s.over === 'dead' ? 0 : new Set(s.bag.map(i => i.name).filter(q => !known(q))).size, haul = S.finish(save, s), won = S.award(save);
    last = { lair: !!s.lair && !felled.length, awards: won, over: s.over, killer: /^[A-Z]/.test(s.killer || '') && s.killer !== s.boss.name && ![...S.MINIS, ...S.WARDENS].some(k => S.FISH[k].name === s.killer) ? (/^[AE]/.test(s.killer) ? 'an ' : 'a ') + s.killer : (s.killer === 'empty air tank' ? 'an empty air tank' : s.killer), at, haul, n, fresh, max: s.maxDepth, beat: felled, prize, won: S.trophies(save).reduce((a, b) => a + b, 0) > haul0, news: onShow().filter(k => !open0.includes(k)) };
    if (s.over === 'home' && s.bell && s.p.y > 6 * T) { const id = S.berth(s); if (id) S.moor(save, id); }
    store(); // sold and saved before the ride, so nothing can be lost on the way
    if (s.over === 'home' && s.bell && s.p.y > 6 * T && !calm) goUp(); else ashore();
  }
  function ashore() {
    const dead = last.over === 'dead', up = s.lair || film; if (s.lair) { s = S.startDive(save, roll()); clearTiles(); relic = null; }
    if (save.kraken === 2 && !save.gilded) { save.gilded = true; if (save.drop === S.KRAKEN) save.drop = 0; store(); screen('gold'); return; }
    if (!dead && S.summons(save)) { screen('first'); return; }
    mode = 'home'; shake = 0; ghost = null; $('home').hidden = false; $('home').scrollTop = 0; $('hud').hidden = $('hold').hidden = $('drop').hidden = $('swap').hidden = true; $('toast').classList.remove('on');
    $('hud').classList.remove('gone'); $('home').classList.toggle('soft', dead); veil = dead || up ? 1 : 0;
    if (!dead) [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.16, 'triangle', 0.12, i * 0.09));
    boat();
  }
  function pause() { mode = 'pause'; $('pause').hidden = false; $('resume').focus(); }
  function resume() { mode = 'dive'; $('pause').hidden = true; document.activeElement?.blur(); }
  function setMute(v) { muted = v; if (mode === 'dive') $('mute').blur(); $('mute').textContent = v ? 'Sound off' : 'Sound on'; }
  $('dive').onclick = () => dive(); $('resume').onclick = resume; $('hold').onclick = pause; $('mute').onclick = () => setMute(!muted);
  $('quit').onclick = () => { $('pause').hidden = true; s.over = 'dead'; s.killer = 'cold feet'; endDive(); };
  $('drop').addEventListener('pointerdown', e => { e.preventDefault(); dropHeld = true; });
  $('swap').addEventListener('pointerdown', e => { e.preventDefault(); wake(); swap(); });
  for (const id of ['drop', 'swap']) $(id).addEventListener('click', () => $(id).blur()); // or Space would press the button, not attack
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { dropHeld = false; });
  const away = () => { dropHeld = false; for (const k in keys) keys[k] = false; mouse.down = false; sticks = {}; if (mode === 'dive') pause(); else if (mode === 'ride') ride.hold = true; else if (film) film.pause = true; };
  addEventListener('focus', () => { if (ride) ride.hold = false; if (film) film.pause = false; }); addEventListener('blur', away); document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });

  // ------------------------------------------------------------ loop
  const STEP = 1 / 60;
  let acc = 0, prev = 0;
  function tick(dt) {
    t += dt;
    shake = Math.max(0, shake - dt * 30); bellIn = Math.max(0, bellIn - dt / 1.8); stabT = Math.max(0, stabT - dt * 5);
    if (mode === 'dive') {
      if (freeze > 0) freeze -= dt;
      else {
        acc += dt;
        const inp = bot ? bot(s) : input();
        while (acc >= STEP && !s.over) { acc -= STEP; S.step(s, inp, STEP); for (const e of s.events) handle(e); s.events.length = 0; }
      }
      tow(dt);
      if (heft > 0.7) warn('heavy', touch ? 'Heavy bag. Hold Drop to lighten it' : 'Heavy bag. Hold Q to drop some', 60);
      if (Math.random() < dt * (1.6 + heft * 7) && s.p.y > 40) bubble(s.p.x + s.p.ax * 8, s.p.y - 8, 1, 4);
      if (s.air < 10 && (beat -= dt) <= 0) { beat = 0.35 + s.air * 0.07; tone(70, 42, 0.14, 'sine', 0.4); }
      if (s.air < s.maxAir * 0.35 && s.p.y > 5 * T) warn('air', 'Air is low. Head up', 12);
      if (s.crush) warn('crush', 'Too deep for your suit', 5);
      if (s.feats.length) { // paid and saved on the spot, whatever happens next
        for (const w of s.feats) felled.push(w.mini ? S.FISH[w.mini].name : s.boss.name);
        const paid = S.claim(save, s); prize += paid; store(); word(s.p.x, s.p.y - 50, `Bounty $${paid.toLocaleString()}`, '#ffd65c', 24);
      }
      hud();
      if (s.over === 'dead') die();
      else if (s.over) { const ways = s.bell && Math.hypot(s.p.x - s.bell.x, s.p.y - s.bell.y) < 60 ? S.below(s) : []; if (ways.length) ask(ways); else endDive(); }
    } else if (mode === 'film') stepFilm(dt);
    else if (mode === 'ride') stepRide(dt);
    else if (mode === 'dying') {
      limp += dt; S.drift(s, dt); tow(dt);
      if (Math.random() < dt * 5 * (1 - limp / LIMP)) bubble(s.p.x, s.p.y - 12, 1, 6);
      if (limp >= LIMP) endDive();
    }
    if (mode !== 'pause' && mode !== 'ask') {
      if (relic && mode !== 'home') stepRelic(dt);
      if (ghost) { ghost.t += dt; ghost.x += ghost.dir * 150 * dt; if (ghost.t > 7) ghost = null; }
      for (const q of parts) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; if (!q.b) { q.vx *= 1 - 3 * dt; q.vy = q.vy * (1 - 3 * dt) + 40 * dt; } }
      parts = parts.filter(q => q.life > 0 && !(q.b && q.y < 2)).slice(-260);
      for (const q of words) { q.life -= dt; q.y -= 34 * dt; } words = words.filter(q => q.life > 0);
      if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('on');
    }
  }
  let lost = false, checked = 0;
  // The paused image is static. Redraw on quality, viewport or motion changes.
  const invalidate = () => { redraw = true; };
  $('effects').addEventListener('click', invalidate);
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', invalidate);
  cv.addEventListener('webglcontextlost', event => {
    event.preventDefault(); lost = true; away();
  });
  cv.addEventListener('webglcontextrestored', () => {
    clearTiles(); checked = 0; lost = false; redraw = true;
    if (document.hasFocus()) {
      if (ride) ride.hold = false;
      if (film) film.pause = false;
    }
  });
  let sorry = 0; const oops = e => { if (sorry++ < 5) console.error(e); };
  function frame(now) {
    const dt = Math.min(0.05, (now - prev) / 1000 || 0); prev = now;
    if (RUN && !lost && mode !== 'pause' && mode !== 'ask' && !document.hidden) save.clock = (save.clock || 0) + dt;
    requestAnimationFrame(frame); // booked first: whatever goes wrong below, the next frame still comes
    if (lost) return;
    if (mode === 'pause' && !redraw) return;
    try { tick(dt); } catch (e) { oops(e); }
    redraw = mode !== 'pause';
    try { draw(mode === 'pause' || mode === 'ask' ? 0 : dt); } catch (e) { lost = true; window.nativeFailure(e); }
  }

  let bot = null;
  // For testing from the console: look at or drive the game without playing it.
  window.DeepBean = { get s() { return s; }, get look() { return { aimA, turn, sway }; }, set shake(v) { shake = v; }, set ghost(v) { ghost = v; }, get ghost() { return ghost; }, frame(dt) { tick(dt); draw(dt); }, get save() { return save; }, get mode() { return mode; }, set bot(f) { bot = f; }, dive, boat, run(sec) { for (let i = 0; i < sec * 60 && mode !== 'home'; i++) tick(STEP); for (let i = 0; i < 90; i++) draw(0.05); } };

  const start = d => { adopt(d && d.save); boat(); requestAnimationFrame(frame); };
  window.claude?.hot?.snapshot(() => ({ save }));
  if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data);
})().catch(window.nativeFailure);
