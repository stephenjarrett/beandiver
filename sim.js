// Deep Bean: the rules, with no graphics, sound or clock in them.
// Seeded and stepped by an explicit dt, so a bot can play it headlessly.
(function (root) {
  'use strict';

  const T = 32, W = 60, H = 210, M_PER_TILE = 5;
  const WATER = 0, ROCK = 1, GATE = 8, BEDROCK = 9; // 2..6 are ores, tier = value - 2

  const ZONES = [
    { name: 'Sunny shallows', top: 0, bottom: 40, rockHp: 24, open: 0.40 },
    { name: 'Kelp dusk', top: 40, bottom: 85, rockHp: 36, open: 0.45 },
    { name: 'Midnight caves', top: 85, bottom: 135, rockHp: 60, open: 0.47 },
    { name: 'The Maw', top: 135, bottom: 182, rockHp: 90, open: 0.47 },
    { name: 'The Bottom', top: 182, bottom: 210, rockHp: 1e9, open: 0 },
  ];
  const ARENA = { x0: 10, x1: 50, y0: 183, y1: 205 };

  // The Ringworm's lair: a passage in a loop, two straights joined by two half circles. A place in it
  // is u, how far round you are (clockwise from the top middle), and off, how far out from the middle.
  const RING = { cx: 30 * T, cy: 194 * T, half: 9 * T, rad: 7.5 * T, wide: 2.75 * T };
  RING.arc = Math.PI * RING.rad; RING.long = 4 * RING.half + 2 * RING.arc;
  const wrap = u => ((u % RING.long) + RING.long) % RING.long;
  function track(u, off = 0) {
    const { cx, cy, half, rad, arc } = RING, r = rad + off;
    u = wrap(u);
    if (u < half) return { x: cx + u, y: cy - r, a: 0 };
    u -= half;
    if (u < arc) { const a = u / rad; return { x: cx + half + Math.sin(a) * r, y: cy - Math.cos(a) * r, a }; }
    u -= arc;
    if (u < 2 * half) return { x: cx + half - u, y: cy + r, a: Math.PI };
    u -= 2 * half;
    if (u < arc) { const a = u / rad; return { x: cx - half - Math.sin(a) * r, y: cy + Math.cos(a) * r, a: Math.PI + a }; }
    return { x: cx - half + u - arc, y: cy - r, a: 0 };
  }
  function locate(x, y) {
    const { cx, cy, half, rad, arc } = RING, dx = x - cx, dy = y - cy;
    if (Math.abs(dx) <= half) return dy < 0 ? { u: wrap(dx), off: -dy - rad } : { u: half + arc + half - dx, off: dy - rad };
    if (dx > 0) return { u: half + Math.atan2(dx - half, -dy) * rad, off: Math.hypot(dx - half, dy) - rad };
    return { u: 3 * half + arc + Math.atan2(-dx - half, dy) * rad, off: Math.hypot(dx + half, dy) - rad };
  }

  const ORES = [
    { name: 'Copper', value: 10, kg: 2, hp: 24 },
    { name: 'Silver', value: 28, kg: 3, hp: 45 },
    { name: 'Gold', value: 70, kg: 4, hp: 80 },
    { name: 'Voidstone', value: 180, kg: 4, hp: 130 },
    { name: 'Starstone', value: 320, kg: 5, hp: 190 }, // abyss only
  ];

  const ORE_SPAWNS = [[[0, 28]], [[0, 14], [1, 22]], [[1, 14], [2, 20]], [[2, 14], [3, 16]]]; // [ore, how many] by zone

  // Hunters: notice, wind up (your warning), lunge, then rest (your opening).
  const FISH = {
    minnow: { name: 'Minnow', value: 5, kg: 1, hp: 10, r: 9, speed: 95, flee: 110 },
    sunny: { name: 'Sunfish', value: 9, kg: 2, hp: 22, r: 14, speed: 60, flee: 80 },
    bass: { name: 'Kelp bass', value: 18, kg: 3, hp: 34, r: 14, speed: 120, flee: 130 },
    jelly: { name: 'Jelly', value: 20, kg: 1, hp: 30, r: 15, speed: 18, sting: 9, up: true },
    snapper: { name: 'Snapper', value: 26, kg: 2, hp: 44, r: 14, speed: 100, hunt: 210, dmg: 10, wind: 0.5, lunge: 330, lungeT: 0.4, rest: 0.9 },
    lantern: { name: 'Lanternfish', value: 42, kg: 2, hp: 50, r: 12, speed: 140, flee: 140 },
    angler: { name: 'Angler', value: 70, kg: 3, hp: 95, r: 20, speed: 70, hunt: 190, dmg: 20, wind: 0.55, lunge: 390, lungeT: 0.45, rest: 1.1 },
    eel: { name: 'Eel', value: 58, kg: 3, hp: 70, r: 14, speed: 135, hunt: 230, dmg: 15, wind: 0.42, lunge: 450, lungeT: 0.4, rest: 0.9, live: 13 }, // electric, on and off
    squid: { name: 'Ghost squid', value: 105, kg: 2, hp: 100, r: 16, speed: 165, flee: 160, dodge: true }, // sees one spear coming, not two
    // Shallows: harmless. crab walks the floor, goldie is rare and quick.
    crab: { name: 'Crab', value: 14, kg: 2, hp: 24, r: 11, speed: 40, walk: 75 },
    goldie: { name: 'Golden minnow', value: 60, kg: 1, hp: 10, r: 9, speed: 142, flee: 170 },
    // Puffs into spikes when you come close, then tires and can be stabbed.
    puffer: { name: 'Puffer', value: 38, kg: 2, hp: 40, r: 13, speed: 45, puff: 12 },
    ray: { name: 'Ray', value: 34, kg: 4, hp: 60, r: 18, speed: 130, flee: 150, barb: 9 }, // a sting in its tail: come at it from the front
    shrimp: { name: 'Glass shrimp', value: 24, kg: 1, hp: 20, r: 8, speed: 150, flee: 120, pack: 4 },
    // Sits still looking like gold until you reach for it.
    mimic: { name: 'Mimic', value: 120, kg: 4, hp: 90, r: 16, speed: 85, hunt: 200, dmg: 22, wind: 0.6, lunge: 380, lungeT: 0.45, rest: 1.1, hides: true, level: true },
    leech: { name: 'Leech', value: 46, kg: 1, hp: 45, r: 9, speed: 150, hunt: 230, dmg: 11, wind: 0.5, lunge: 400, lungeT: 0.35, rest: 0.9, pack: 3 },
    // Armoured in front: dodge the charge and stab it while it rests, or from behind.
    shellback: { name: 'Shellback', value: 210, kg: 7, hp: 170, r: 24, speed: 75, hunt: 230, dmg: 34, wind: 0.75, lunge: 420, lungeT: 0.55, rest: 1.4, armour: true },
    shark: { name: 'Ripper', value: 170, kg: 6, hp: 190, r: 24, speed: 120, hunt: 280, dmg: 30, wind: 0.55, lunge: 470, lungeT: 0.55, rest: 1.1 },
  };
  // The abyss: only found below the Gulper.
  Object.assign(FISH, {
    ember: { name: 'Emberfin', value: 150, kg: 2, hp: 130, r: 15, speed: 170, flee: 160, hot: 9 }, // too hot for a knife
    dread: { name: 'Dreadfin', value: 280, kg: 6, hp: 320, r: 26, speed: 125, hunt: 280, dmg: 38, wind: 0.5, lunge: 500, lungeT: 0.5, rest: 1, rams: true }, // knocks itself silly if it misses you and hits rock
    spitter: { name: 'Spitter', value: 170, kg: 3, hp: 150, r: 16, speed: 80, hunt: 330, dmg: 22, wind: 0.7, rest: 1.6, spits: true },
    // Locals. Each zone has a few of its own, and shares the rest with its neighbours.
    // Strong schools, one for each zone. mesh: the net level that can hold them. A weaker net just tears.
    sardine: { name: 'Sardine', value: 12, kg: 1, hp: 16, r: 9, speed: 120, flee: 125, mesh: 2 },
    pennant: { name: 'Pennantfish', value: 30, kg: 2, hp: 34, r: 12, speed: 115, flee: 120, mesh: 2 },
    blink: { name: 'Blinkfish', value: 44, kg: 2, hp: 48, r: 11, speed: 125, flee: 130, mesh: 3, glow: 40 },
    needle: { name: 'Needlejack', value: 75, kg: 3, hp: 80, r: 12, speed: 185, flee: 150, mesh: 3 },
    tetra: { name: 'Blind tetra', value: 62, kg: 1, hp: 60, r: 10, speed: 130, flee: 120, mesh: 2, glow: 26 },
    sprat: { name: 'Cinder sprat', value: 95, kg: 2, hp: 85, r: 10, speed: 150, flee: 140, mesh: 3, glow: 34 },
    herring: { name: 'Ghost herring', value: 100, kg: 2, hp: 95, r: 12, speed: 140, flee: 135, mesh: 3, glow: 34 },
    glimmer: { name: 'Glimmerfin', value: 120, kg: 2, hp: 110, r: 11, speed: 150, flee: 140, mesh: 4, glow: 40 },
    petal: { name: 'Petalfish', value: 115, kg: 2, hp: 105, r: 11, speed: 135, flee: 135, mesh: 4, glow: 34 },
    flounder: { name: 'Flounder', value: 16, kg: 2, hp: 20, r: 12, speed: 130, flee: 120, hides: true }, // flat on the sand until you nearly touch it
    seahorse: { name: 'Seahorse', value: 32, kg: 1, hp: 18, r: 12, speed: 42, bob: 80, up: true },
    cuttle: { name: 'Cuttlefish', value: 48, kg: 2, hp: 40, r: 13, speed: 135, flee: 125, ink: true }, // leaves you a cloud of ink
    hatchet: { name: 'Hatchetfish', value: 27, kg: 1, hp: 26, r: 10, speed: 135, flee: 125 },
    pill: { name: 'Pillbug', value: 95, kg: 3, hp: 110, r: 13, speed: 46, walk: 100, curl: true }, // rolls up. Wait for it to peek
    sandeel: { name: 'Sand eel', value: 110, kg: 1, hp: 40, r: 10, speed: 0, root: 100, pack: 4, up: true }, // back down its hole before a knife can reach
    snapjaw: { name: 'Snapjaw', value: 240, kg: 4, hp: 230, r: 17, speed: 0, hunt: 170, dmg: 32, wind: 0.6, rest: 1.5, tether: 175, level: true },
    kiln: { name: 'Kiln crab', value: 190, kg: 4, hp: 170, r: 15, speed: 44, walk: 90, lobs: 260, dmg: 20, glow: 80 },
    boom: { name: 'Boomfish', value: 230, kg: 3, hp: 120, r: 16, speed: 105, hunt: 260, dmg: 40, wind: 0.85, blast: 112, glow: 70 }, // kill it before it goes off
    wraith: { name: 'Wraith ray', value: 180, kg: 3, hp: 130, r: 20, speed: 150, flee: 130, fades: true, glow: 46 },
    bone: { name: 'Bonefin', value: 210, kg: 3, hp: 140, r: 16, speed: 130, hunt: 250, dmg: 26, wind: 0.5, lunge: 440, lungeT: 0.4, rest: 1, pack: 2, bones: true }, // falls apart, then pulls itself together
    veil: { name: 'Veil jelly', value: 160, kg: 2, hp: 170, r: 26, speed: 20, sting: 18, up: true, glow: 95 },
    prism: { name: 'Prismfish', value: 190, kg: 2, hp: 160, r: 16, speed: 145, flee: 135, splits: 'shard', glow: 60 }, // one becomes two
    shard: { name: 'Shardling', value: 80, kg: 1, hp: 45, r: 9, speed: 190, flee: 170, glow: 34 },
    gem: { name: 'Gemback', value: 420, kg: 6, hp: 300, r: 19, speed: 90, hunt: 220, dmg: 36, wind: 0.6, lunge: 400, lungeT: 0.5, rest: 1.3, hides: true, level: true, glow: 48 },
    moth: { name: 'Mothfin', value: 70, kg: 1, hp: 30, r: 9, speed: 150, drawn: 270, pack: 5, glow: 34 }, // loves your light
    vine: { name: 'Snapvine', value: 260, kg: 4, hp: 250, r: 18, speed: 0, hunt: 185, dmg: 34, wind: 0.55, rest: 1.4, tether: 190, stem: 62, level: true, glow: 40 },
    dragon: { name: 'Leaf dragon', value: 600, kg: 3, hp: 110, r: 20, speed: 62, bob: 95 }, // looks like weed. The rarest thing down here
    // Mini bosses: one guards the way out of each zone. Tough except while they rest.
    pincher: { name: 'Old Pincher', hp: 240, r: 58, dmg: 14, mini: 0, bounty: 150, hunt: 260, look: 'crab', big: 3.2 },
    zap: { name: 'Madame Zap', hp: 620, r: 56, dmg: 14, mini: 1, bounty: 450, hunt: 260, look: 'jelly', big: 3.4 },
    tom: { name: 'Long Tom', hp: 1050, r: 44, dmg: 20, mini: 2, bounty: 1000, hunt: 260, look: 'eel', big: 2.5 },
    // And one halfway down every zone under the Gulper, in order. deep: which one.
    bertha: { name: 'Big Bertha', hp: 1900, r: 52, dmg: 24, mini: 0, deep: 1, bounty: 1800, hunt: 260, level: true, big: 2.2 },
    kettle: { name: 'Old Kettle', hp: 2700, r: 60, dmg: 24, mini: 0, deep: 2, bounty: 2600, hunt: 260, level: true, big: 2.2 },
    widow: { name: 'The Pale Widow', hp: 4600, r: 44, dmg: 26, mini: 0, deep: 3, bounty: 3700, hunt: 260, level: true, big: 1.9 },
    mirror: { name: 'Sir Shard', hp: 4300, r: 50, dmg: 28, mini: 0, deep: 4, bounty: 5200, hunt: 260, level: true, big: 2.2 },
    thorn: { name: 'Mother Thorn', hp: 6800, r: 56, dmg: 28, mini: 0, deep: 5, bounty: 7300, hunt: 260, level: true, big: 2.2 },
  });
  // The golden ones: one for each zone, seldom seen. Each is a local with better moves, and no net will hold it.
  const GOLDEN = [['flounder', 'Golden flounder', 150, 30, 138], ['puffer', 'Golden puffer', 350, 110, 70], ['cuttle', 'Golden cuttlefish', 650, 140, 150], ['squid', 'Golden squid', 1100, 220, 175], ['pill', 'Golden pillbug', 1400, 320, 60], ['ember', 'Golden emberfin', 1400, 340, 178], ['wraith', 'Golden wraith', 1400, 360, 162], ['prism', 'Golden prismfish', 1400, 380, 170], ['dragon', 'Golden dragon', 1400, 420, 118]]
    .map(([base, name, value, hp, speed], i) => { const k = 'gold' + i; FISH[k] = { ...FISH[base], name, value, hp, speed, kg: 1, gold: i + 1, look: base, glow: 60 }; delete FISH[k].splits; delete FISH[k].pack; if (base === 'prism') FISH[k].dodge = true; return k; });
  // Little scavengers. Only ever seen round a big dead fish, and too busy eating to mind you until you strike.
  FISH.glutton = { name: 'Glutton', value: 40, kg: 1, hp: 26, r: 10, speed: 150, flee: 125 };
  // No boss takes extra damage from any one weapon. What suits a weapon is how the fight goes: a net sweeps up a crowd
  // and is hard to miss a blowhole with, a spear goes down an open throat from far off, a trident pins what has crashed.
  const MINIS = ['pincher', 'zap', 'tom'], BORDERS = [40, 85, 135], WARDENS = ['bertha', 'kettle', 'widow', 'mirror', 'thorn'];
  const warden = deep => WARDENS[(deep - 1) % WARDENS.length];
  const isMini = k => FISH[k].mini !== undefined;
  // Layer after layer below the Gulper, for ever. Five looks take turns, each boss with its own trick.
  const LAYERS = [
    { name: 'The Burrow', boss: 'The Ringworm', trait: 'worm', look: 5 },
    { name: 'The Ember Trench', boss: 'Cinderjaw', trait: 'squid', look: 1 },
    { name: 'The Ghost Fields', boss: 'Gravebelly', trait: 'whale', look: 2 },
    { name: 'The Crystal Deep', boss: 'Livewire', trait: 'eel', look: 3 },
    { name: 'The Black Garden', boss: 'The Thousand Teeth', trait: 'swarm', look: 4 },
  ];
  const TROPHIES = ['The Gulper’s Eye', 'Ring of Teeth', 'Cinderjaw’s Heart', 'The Ghost Pearl', 'Livewire’s Spark', 'The Golden Tooth', 'The Kraken’s Beak']; // the Gulper, then LAYERS in order, then him
  const trophyOf = deep => deep ? (deep - 1) % LAYERS.length + 1 : 0;
  function trophies(save) { // how many of each
    const n = TROPHIES.map(() => 0); if (save.won) n[0] = 1;
    for (const k in save.slain || {}) if (save.slain[k]) n[trophyOf(+k)]++;
    if (save.kraken === 2) n[TROPHIES.length - 1] = 1;
    return n;
  }
  const layer = n => { const N = LAYERS.length, L = LAYERS[(n - 1) % N], lap = Math.floor((n - 1) / N); return { ...L, name: L.name + (lap ? ' ' + (lap + 1) : '') }; };
  // Who lives where below the Gulper: [upper half, lower half] of each of the LAYERS, in order.
  const LIVES = [
    [{ sandeel: 6, tetra: 10, lantern: 6, pill: 5, snapjaw: 4, leech: 1 }, { tetra: 10, snapjaw: 6, dread: 5, sandeel: 4, leech: 3, pill: 3, shellback: 2 }],
    [{ ember: 6, sprat: 12, kiln: 6, boom: 4, spitter: 3 }, { sprat: 12, ember: 6, boom: 6, dread: 5, kiln: 4, spitter: 4, snapjaw: 2 }],
    [{ wraith: 6, herring: 10, veil: 5, squid: 5, bone: 2, shrimp: 2 }, { herring: 10, bone: 5, wraith: 6, veil: 5, squid: 4, leech: 2, dread: 2 }],
    [{ prism: 6, glimmer: 12, shrimp: 4, gem: 3, lantern: 6, veil: 2 }, { glimmer: 12, prism: 7, gem: 5, shellback: 4, dread: 3, wraith: 3, spitter: 2 }],
    [{ moth: 3, petal: 12, vine: 6, spitter: 4, eel: 4, dragon: 1 }, { petal: 12, vine: 8, spitter: 5, dread: 4, leech: 3, moth: 2, boom: 2, dragon: 1 }],
  ];
  const dwell = deep => [{}, {}, ...LIVES[(deep - 1) % LIVES.length]];
  const DEEP_ORES = [[], [], [[2, 10], [3, 8]], [[3, 10], [4, 16]]], DEEP_FINDS = [{}, {}, { fossil: 3 }, { idol: 2, fossil: 2 }];

  // The shape you can hit, matched to the drawing: a rounded bar from x = back to x = front
  // along the fish, this thick. r above is only its rough size.
  const BODY = {
    minnow: [-6, 4, 7], goldie: [-6, 4, 7], sunny: [-8, 2, 14], bass: [-16, 8, 11], snapper: [-14, 5, 13], lantern: [-12, 3, 11],
    angler: [-14, 4, 19], eel: [-30, 18, 9], squid: [-16, 14, 10], crab: [-10, 10, 10], puffer: [-3, 0, 13], ray: [-10, 8, 13],
    shrimp: [-8, 4, 7], mimic: [-4, 2, 16], leech: [-18, 8, 8], shellback: [-20, 14, 22], shark: [-26, 20, 16], jelly: [0, 14, 13],
    sardine: [-9, 7, 7], pennant: [-8, 5, 11], blink: [-9, 5, 10], needle: [-20, 18, 7], tetra: [-9, 6, 8], sprat: [-9, 7, 8], herring: [-13, 9, 9], glimmer: [-9, 7, 10], petal: [-9, 6, 10], flounder: [-10, 8, 9], seahorse: [-10, 10, 9], cuttle: [-12, 8, 9], hatchet: [-7, 5, 10], pill: [-10, 10, 10], sandeel: [-14, 16, 8], snapjaw: [-6, 10, 15], kiln: [-11, 11, 12], boom: [-8, 6, 15],
    wraith: [-10, 10, 14], bone: [-18, 12, 11], veil: [-6, 34, 19], prism: [-10, 8, 14], shard: [-6, 6, 8], gem: [-8, 8, 17], moth: [-5, 5, 9], vine: [-6, 10, 16], dragon: [-16, 16, 12],
    glutton: [-8, 6, 9], ember: [-14, 6, 12], dread: [-28, 22, 18], spitter: [-10, 8, 14], pincher: [-32, 32, 30], zap: [0, 46, 46], tom: [-72, 44, 22], bertha: [-46, 46, 30], kettle: [-30, 34, 44], widow: [-14, 16, 26], mirror: [-50, 44, 28], thorn: [-20, 20, 44],
  };
  for (const k of GOLDEN) BODY[k] = BODY[FISH[k].look];
  const YOU = 10; // your own body, a touch smaller than drawn so near misses go your way
  const SPAWNS = [
    { minnow: 23, sardine: 14, sunny: 8, crab: 7, flounder: 5, goldie: 2 },
    { bass: 10, pennant: 8, snapper: 8, jelly: 7, puffer: 6, ray: 5, seahorse: 5, cuttle: 4, crab: 2 },
    { lantern: 9, blink: 10, angler: 6, eel: 6, shrimp: 3, mimic: 4, hatchet: 10, cuttle: 3 },
    { squid: 7, needle: 8, shark: 6, angler: 3, leech: 3, shellback: 4, pill: 5, eel: 2 },
  ];

  // Who swims together, and how. of: school sizes, biggest first. ball: a turning bait ball.
  // ring: a slow halo. cruise: a loose line that roams the open water. r: how wide it likes to be.
  // tower: a tall spinning column. snake: one long line, following the leader. pulse: a ball that
  // breathes in and out, so wait for it to bunch up. eight: two loops that cross in the middle.
  const SCHOOL = {
    sardine: { of: [14], style: 'tower', r: 96 }, sprat: { of: [12], style: 'tower', r: 96 },
    pennant: { of: [8], style: 'snake', r: 40, need: 150 }, herring: { of: [10], style: 'snake', r: 44, need: 170 },
    blink: { of: [10], style: 'pulse', r: 96 }, glimmer: { of: [12], style: 'pulse', r: 104 },
    tetra: { of: [10], style: 'eight', r: 92 }, petal: { of: [12], style: 'eight', r: 100 },
    needle: { of: [4, 4], style: 'cruise', r: 46 },
    glutton: { of: [12], style: 'ball', r: 78 }, minnow: { of: [16, 7], style: 'ball', r: 92 }, shrimp: { of: [8, 4], style: 'ball', r: 58 },
    lantern: { of: [6, 3], style: 'ring', r: 84 }, ember: { of: [6], style: 'ring', r: 96 },
    bass: { of: [4, 3, 3], style: 'cruise', r: 40 }, ray: { of: [3, 2], style: 'cruise', r: 56 }, hatchet: { of: [6, 4], style: 'cruise', r: 30 }, wraith: { of: [3, 3], style: 'cruise', r: 62 }, prism: { of: [3, 2, 2], style: 'ring', r: 78 },
  };

  // Things resting on the sea floor. Stab one open and its loot floats out.
  const FINDS = {
    boot: { name: 'Old boot', hp: 1, loot: [['Old boot', 3, 'boot', 1]] },
    clam: { name: 'Clam', hp: 1, loot: [['Pearl', 35, 'pearl', 1]] }, // only while it is open
    crate: { name: 'Lost crate', hp: 60, loot: [['Old coins', 40, 'coins', 3], ['Bottle', 18, 'bottle', 1]] },
    fossil: { name: 'Fossil', hp: 90, loot: [['Fossil', 130, 'fossil', 5]] },
    idol: { name: 'Idol', hp: 1, loot: [['Idol', 340, 'idol', 8]] }, // taking it wakes every hunter nearby
  };
  const FIND_SPAWNS = [{ boot: 2, clam: 5 }, { crate: 4, clam: 2 }, { fossil: 3, crate: 1 }, { idol: 2, fossil: 1 }];
  const clamOpen = (s, o) => Math.sin(s.t * 1.3 + o.seed * 6.28) > -0.1;

  const GEAR = {
    knife: { more: 18, name: 'Knife', levels: [12, 20, 32, 50, 75], cost: [60, 240, 750, 1900] },
    tank: { more: 22, name: 'Air tank', levels: [45, 65, 90, 120, 155], cost: [50, 190, 600, 1500] },
    bag: { more: 26, name: 'Bag', levels: [16, 24, 34, 46, 60, 78, 100], cost: [40, 130, 340, 800, 1700, 3200] },
    // Stops at 190%: any faster and almost nothing can catch you, so there is nothing left to dodge.
    fins: { more: 15, extra: 3, name: 'Fins', levels: [150, 180, 210, 240], cost: [70, 320, 1100] },
    light: { name: 'Light', levels: [120, 180, 250, 330], cost: [60, 280, 850] },
    suit: { more: 110, grow: 1.75, name: 'Suit', levels: [40, 85, 135, 320], hp: [100, 130, 170, 220], cost: [120, 700, 2300] },
    health: { more: 50, name: 'Health', levels: [0, 25, 50, 80, 115, 160], cost: [80, 260, 700, 1500, 3000] }, // on top of the suit's
    // For fighting up close: added to the knife's damage, but only against fish and the monster.
    trident: { more: 35, name: 'Trident', levels: [0, 30, 60, 100], cost: [250, 900, 2200] },
    // Reaches what the knife cannot, but one slow shot at a time and it never mines.
    harpoon: { more: 28, name: 'Harpoon', levels: [0, 30, 45, 65, 95], range: [0, 230, 270, 310, 350], reload: [1.75, 1.75, 1.6, 1.45, 1.3], cost: [150, 500, 1300, 2600] },
    // For crowds of little fish: whoever fits is caught alive, up to this many. Anything bigger is only scratched.
    // Level 4 already holds the biggest school there is, so past that it is about what the catch is worth (gain).
    net: { more: 2, extra: 5, name: 'Net gun', levels: [0, 6, 9, 13, 18], size: [0, 12, 14, 15, 16, 16, 16, 16, 16, 16], wide: [0, 60, 68, 76, 84, 88, 92, 96, 100, 104], range: [0, 210, 235, 260, 285, 295, 305, 315, 325, 335], nick: [0, 5, 8, 11, 14, 16, 18, 20, 22, 24], gain: [0, 0, 0, 0, 0, 0.1, 0.2, 0.3, 0.4, 0.5], seat: 0.5, cost: [400, 1200, 2800, 5500] },
  };

  // Beating the Gulper unlocks upgrades past the end of each list, as long as you can pay
  // (fins only get a few).
  const level = (k, i) => { const G = GEAR[k], n = G.levels.length; return i < n ? G.levels[i] : G.levels[n - 1] + G.more * (i - n + 1); };
  const reloads = i => i < 5 ? GEAR.harpoon.reload[i] : Math.max(1.1, 1.3 - 0.05 * (i - 4)); // every harpoon upgrade winds a little faster, but it never gets quick
  const suitHp = i => i < 4 ? GEAR.suit.hp[i] : 220 + 40 * (i - 3);

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const idx = (x, y) => y * W + x;
  const zoneAt = ty => { for (let i = 0; i < 5; i++) if (ty < ZONES[i].bottom) return i; return 4; };

  // ---------------------------------------------------------------- the ocean

  // The bell's shaft: straight down under the boat, four tiles wide, through every world.
  function bore(g, y0, y1) { for (let y = y0; y < y1; y++) for (let x = 28; x < 32; x++) g[idx(x, y)] = WATER; }
  const STEP_DOWN = 110, BORE = 94; // where it comes into an abyss layer, through the floor of the lair above

  // opts.gates: which borders are still locked. opts.start: the row a diving bell hangs at. opts.deep: an abyss layer.
  function generate(seed, opts = {}) {
    const deep = opts.deep, top = deep ? 97 : 11;
    const R = rng(seed), g = new Uint8Array(W * H);
    const edge = (x, y) => x < 2 || x >= W - 2 || y >= H - 3;

    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let v = WATER;
      if (edge(x, y) || y >= 182 || (deep && y < top)) v = BEDROCK;
      else if (y >= 11) v = R() < ZONES[zoneAt(y)].open ? ROCK : WATER;
      g[idx(x, y)] = v;
    }
    for (let k = 0; k < 4; k++) {
      const p = g.slice();
      for (let y = top; y < 182; y++) for (let x = 2; x < W - 2; x++) {
        let n = 0;
        for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if ((i || j) && p[idx(x + i, y + j)]) n++;
        g[idx(x, y)] = n > 4 ? ROCK : n < 4 ? WATER : p[idx(x, y)];
      }
    }
    // A thick floor closes each zone; only the carved shaft goes through it.
    for (const b of [40, 85, 135, 180]) if (b > top) for (let y = b - 2; y < b + 2; y++)
      for (let x = 2; x < W - 2; x++) g[idx(x, y)] = ROCK;

    const carve = (cx, cy, r) => {
      for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++)
        if (x > 1 && x < W - 2 && y > (deep ? top : 0) && y < 184 && (x - cx) ** 2 + (y - cy) ** 2 <= r * r) g[idx(x, y)] = WATER;
    };
    // The guaranteed way down: a winding shaft from the seabed to the arena.
    let x = 15 + R() * 30, y = deep ? 100 : 9, drift = (R() - 0.5) * 2;
    const shaft = [];
    while (y < 184) {
      carve(x, y, 2.2);
      shaft.push([x, y]);
      drift = Math.max(-1.6, Math.min(1.6, drift + (R() - 0.5) * 0.9));
      if (x < 12) drift = Math.abs(drift);
      if (x > W - 12) drift = -Math.abs(drift);
      x += drift; y += 0.75;
    }
    for (let k = 0; k < 16; k++) {
      let [a, b] = shaft[Math.floor(R() * shaft.length * 0.95)], ang = R() < 0.5 ? 0 : Math.PI;
      for (let n = 0; n < 22; n++) {
        ang += (R() - 0.5) * 0.7;
        a += Math.cos(ang); b += Math.sin(ang) * 0.7;
        if (a < 4 || a > W - 4 || b < top + 1 || b > 176) break;
        carve(a, b, 1.5);
      }
    }
    if (opts.ring) { // solid, then the loop cut out of it, then one way in from wherever the shaft ends up
      const ex = Math.max(4, Math.min(W - 5, Math.round(shaft[shaft.length - 1][0])));
      for (let yy = 183; yy < H; yy++) for (let xx = 0; xx < W; xx++) g[idx(xx, yy)] = !edge(xx, yy) && Math.abs(locate((xx + 0.5) * T, (yy + 0.5) * T).off) < RING.wide ? WATER : BEDROCK;
      for (let yy = 179; yy < 182; yy++) for (let xx = Math.min(ex, 29) - 1; xx <= Math.max(ex, 30) + 1; xx++) g[idx(xx, yy)] = WATER;
      for (let yy = 182; yy < 185; yy++) for (let xx = 2; xx < W - 2; xx++) if (xx > 27 && xx < 32) g[idx(xx, yy)] = WATER; else if (yy < 184) g[idx(xx, yy)] = BEDROCK;
    } else for (let yy = ARENA.y0; yy < ARENA.y1; yy++) for (let xx = ARENA.x0; xx < ARENA.x1; xx++) g[idx(xx, yy)] = WATER;

    // A clear chamber above each border, where its guardian lives.
    const at = row => shaft.reduce((q, w) => Math.abs(w[1] - row) < Math.abs(q[1] - row) ? w : q);
    const rooms = deep ? (opts.gates && opts.gates[0] ? [135] : []).map(b => {
      const cx = Math.max(15, Math.min(W - 15, Math.round(at(b - 4)[0])));
      for (let yy = b - 14; yy < b - 3; yy++) for (let xx = cx - 12; xx < cx + 12; xx++) g[idx(xx, yy)] = WATER;
      return { x0: (cx - 12) * T, x1: (cx + 12) * T, y0: (b - 14) * T, y1: (b - 3) * T };
    }) : BORDERS.map(b => {
      const cx = Math.max(12, Math.min(W - 12, Math.round(at(b - 4)[0])));
      for (let yy = b - 12; yy < b - 3; yy++) for (let xx = cx - 9; xx < cx + 9; xx++) g[idx(xx, yy)] = WATER;
      return { x0: (cx - 9) * T, x1: (cx + 9) * T, y0: (b - 12) * T, y1: (b - 3) * T };
    });
    let bell = null;
    if (opts.start) { const q = at(opts.start); carve(30, opts.start, 3); bore(g, deep ? BORE : 11, opts.start);
      for (let xx = Math.min(30, q[0]); xx <= Math.max(30, q[0]); xx++) carve(xx, opts.start, 2.2); // a way from it to everywhere else
      bell = { x: 30 * T, y: (opts.start - 1) * T }; }

    // Fill anything the player could never swim to.
    const seen = flood(g, deep ? Math.floor(shaft[0][0]) : 30, deep ? 100 : 2);
    for (let i = 0; i < g.length; i++) if (!g[i] && seen[i] < 0) g[i] = ROCK;

    const place = (z, tier, count) => {
      const c = [];
      for (let yy = Math.max(12, ZONES[z].top + 1); yy < ZONES[z].bottom - 1; yy++) for (let xx = 2; xx < W - 2; xx++) {
        const i = idx(xx, yy);
        if (g[i] === ROCK && (!g[i - 1] || !g[i + 1] || !g[i - W] || !g[i + W])) c.push(i);
      }
      for (let k = 0; k < count && c.length; k++) g[c.splice(Math.floor(R() * c.length), 1)[0]] = 2 + tier;
    };
    (deep ? DEEP_ORES : ORE_SPAWNS).forEach((set, z) => set.forEach(([tier, count]) => place(z, tier, count)));

    const vents = [];
    const floors = (y0, y1) => {
      const c = [];
      for (let yy = y0; yy < y1; yy++) for (let xx = 3; xx < W - 3; xx++)
        if (!g[idx(xx, yy)] && !g[idx(xx, yy - 1)] && g[idx(xx, yy + 1)] === (yy > 182 ? BEDROCK : ROCK)) c.push([xx, yy]);
      return c;
    };
    (deep ? [[104, 134, 3], [137, 178, 5]] : [[42, 84, 3], [87, 134, 4], [137, 178, 5]]).forEach(([a, b, n]) => {
      const c = floors(a, b);
      for (let k = 0; k < n && c.length; k++) {
        const [vx, vy] = c.splice(Math.floor(R() * c.length), 1)[0];
        vents.push({ x: (vx + 0.5) * T, y: (vy + 0.5) * T, cd: 0 });
      }
    });
    for (const vx of opts.ring ? [23, 36] : [14, 45]) vents.push({ x: (vx + 0.5) * T, y: (ARENA.y1 - (opts.ring ? 1.5 : 0.5)) * T, cd: 0 });
    // A locked border is one solid row: bars across the water, unbreakable stone everywhere else.
    const locks = rooms.map((r, k) => {
      if (!opts.gates || !opts.gates[k]) return null;
      const row = (deep ? 135 : BORDERS[k]) - 3, bars = [], stone = [];
      for (let xx = 2; xx < W - 2; xx++) { const i = idx(xx, row); if (g[i]) { stone.push([i, g[i]]); g[i] = BEDROCK; } else { bars.push(i); g[i] = GATE; } }
      return { bars, stone };
    });
    return { g, vents, R, rooms, bell, locks };
  }

  // Breadth-first distance in tiles from (sx, sy) through open water; -1 = no way.
  function flood(g, sx, sy) {
    const d = new Int32Array(W * H).fill(-1), q = [idx(sx, sy)];
    d[q[0]] = 0;
    for (let h = 0; h < q.length; h++) {
      const i = q[h], x = i % W;
      for (const j of [i - W, i + W, x ? i - 1 : -1, x < W - 1 ? i + 1 : -1])
        if (j >= 0 && j < d.length && !g[j] && d[j] < 0) { d[j] = d[i] + 1; q.push(j); }
    }
    return d;
  }

  // -------------------------------------------------------------- the save file

  const newSave = () => ({ money: 0, gear: { knife: 0, tank: 0, bag: 0, fins: 0, light: 0, suit: 0, health: 0, trident: 0, harpoon: 0, net: 0 }, sold: {}, felled: {}, slain: {}, abyss: 0, drop: 0, best: 0, dives: 0, won: false, pets: {}, pet: null, kit: {}, fit: {} });
  // One minnow short of everything, starting gear, and the money to choose a build: for seeing the ending the way it is meant to be seen.
  function nearly() {
    const save = Object.assign(newSave(), { won: true, abyss: 6, dives: 60, best: 860, slain: { 1: true, 2: true, 3: true, 4: true, 5: true }, toldRide: true });
    for (const k of [...MINIS, ...WARDENS]) save.felled[k] = true;
    for (const n of AWARDS.find(a => a.id === 'all').names) if (n !== FISH.minnow.name) save.sold[n] = 1;
    award(save); save.money = 200000; save.topped = true; return save;
  }
  const stat = (save, k) => level(k, save.gear[k]);
  const toughness = save => suitHp(save.gear.suit) + (stat(save, 'health') || 0);
  function price(save, k) { // undefined once maxed
    const c = GEAR[k].cost, i = save.gear[k];
    return i < c.length ? c[i] : save.won && GEAR[k].more && i < c.length + (GEAR[k].extra || Infinity) ? Math.round(c[c.length - 1] * (GEAR[k].grow || 1.4) ** (i - c.length + 1) / 50) * 50 : undefined;
  }
  // Where the diving bell can take you. 0 is the surface, 1 to 3 below each guardian, 4 and up the abyss.
  // Below 0 are rematches: the bell hangs just above someone you have beaten, awake again. REMATCH is the Gulper,
  // the ones after it the bosses under him in order, and from -101 the guardians. They are only ever chosen: a
  // beaten boss never comes back by itself.
  // KRAKEN is under all of it, and only comes for you once you have found everything there is.
  const REMATCH = -1, KRAKEN = -100, GUARD = -101;
  const summons = save => !!(save.awards || {}).all && !save.kraken; // 1 once you have met him, 2 once you have beaten him
  const again = d => d < 0 && d > KRAKEN, guardOf = d => d <= GUARD ? GUARD - d : -1, deepOf = d => again(d) ? REMATCH - d : guardOf(d) > 2 ? guardOf(d) - 2 : Math.max(0, d - 3);
  function foes(save) { // everyone you can fight again
    const out = MINIS.map((k, i) => save.felled[k] && { id: GUARD - i, name: FISH[k].name }).filter(Boolean);
    if (save.won) out.push({ id: REMATCH, name: 'The Old Gulper' });
    for (const n of Object.keys(save.slain || {}).map(Number).filter(n => n > 0 && save.slain[n]).sort((a, b) => a - b)) out.push({ id: REMATCH - n, name: layer(n).boss });
    WARDENS.forEach((k, i) => { if (save.felled[k]) out.push({ id: GUARD - 3 - i, name: FISH[k].name }); });
    if (save.kraken) out.push({ id: KRAKEN, name: 'The Kraken' });
    return out.map(q => q.id === KRAKEN ? { ...q, row: dropRow(q.id), safe: true } : ({ ...q, row: dropRow(q.id), safe: dropRow(q.id) < stat(save, 'suit') })).sort((a, b) => a.row - b.row);
  }
  const dropRow = d => d === KRAKEN ? KR.base + 180 : again(d) ? 170 + 110 * deepOf(d) : guardOf(d) > 2 ? 119 + 110 * deepOf(d) : d <= GUARD ? BORDERS[guardOf(d)] - 16 : d > 3 ? 101 + 110 * (d - 3) : d ? BORDERS[d - 1] + 6 : 0;
  function stops(save) {
    const out = [0];
    MINIS.forEach((k, i) => { if (save.felled[k]) out.push(i + 1); });
    for (let n = 1; n <= Math.max(save.abyss || 0, save.won ? 1 : 0); n++) out.push(3 + n);
    return out.map(id => ({ id, row: dropRow(id), safe: dropRow(id) < stat(save, 'suit') }));
  }
  // The bell remembers: save.drop is where it will take you next, as long as your suit can stand it.
  function moor(save, id) { if (stops(save).some(q => q.id === id && q.safe)) save.drop = id; }
  // Which stop a bell in the water counts as. In a beaten boss's lair, that is the one just below.
  const berth = s => s.lair ? null : s.bell && s.bell.y > 110 * T && s.bell.y < ARENA.y0 * T ? null : s.bell && s.bell.y > ARENA.y0 * T ? 4 + s.deep : s.deep ? 3 + s.deep : null;
  // Bosses beaten count from the moment they fall, even if you never make it home.
  function claim(save, s) {
    let paid = 0;
    for (const w of s.feats.splice(0)) {
      if (w.kraken) { paid += save.kraken === 2 ? Math.round(w.bounty / 4) : w.bounty; save.kraken = 2; continue; }
      const first = w.mini ? !save.felled[w.mini] : w.deep ? (save.abyss || 0) <= w.deep : !save.won;
      paid += first ? w.bounty : Math.round(w.bounty / 4);
      if (w.mini) save.felled[w.mini] = true;
      else { if (w.deep) (save.slain = save.slain || {})[w.deep] = true; save.won = true; save.abyss = Math.max(save.abyss || 0, w.deep + 1); }
      moor(save, !w.mini ? w.deep + 4 : FISH[w.mini].deep ? 3 + FISH[w.mini].deep : MINIS.indexOf(w.mini) + 1); // the way you just opened is where the bell goes next
    }
    save.money += paid;
    return paid;
  }
  // The shop opens up as you do. at: how deep you must have been (tiles). foe: which guardian must be beaten.
  // Whatever you already own is always there.
  const OPEN = { health: { at: 12 }, suit: { at: 20 }, harpoon: { foe: 0 }, light: { foe: 0 }, net: { at: 60 }, trident: { foe: 1 }, cuttle: { at: 100 }, shark: { foe: 2 }, puff: { at: 150 }, gulp: { won: true }, turtle: { slain: 2 } }; // slain: which boss below the Gulper
  const shown = (save, k) => { if (k === 'gold') return petLv(save, k) > 0; const o = OPEN[k]; if (o && o.slain) return petLv(save, k) > 0 || !!(save.slain || {})[o.slain]; return !o || save.won || save.gear[k] > 0 || petLv(save, k) > 0 || !o.won && (o.at ? save.best >= o.at : !!(save.felled || {})[MINIS[o.foe]]); };
  const unlocked = save => [...Object.keys(OPEN)].filter(k => shown(save, k));
  const hint = k => k === 'gold' ? 'Catch all nine golden fish' : OPEN[k].slain ? `Beat ${LAYERS[OPEN[k].slain - 1].boss}` : OPEN[k].won ? 'Beat the Old Gulper' : OPEN[k].at ? `Reach ${OPEN[k].at * M_PER_TILE}m` : `Beat ${FISH[MINIS[OPEN[k].foe]].name}`;
  // Paths: every weapon has three, and wears one at a time. Each changes how the weapon plays instead of making
  // a number bigger, and can be honed once, which adds a second trick. They all grow with the weapon itself.
  const KIT = {
    sword: { name: 'Long blade', of: 'knife', cost: 900, foe: 0, about: 'Reaches half as far again and cuts 40% deeper', more: { cost: 4000, about: 'Also cuts shots out of the water' } },
    fang: { name: 'Twin fangs', of: 'knife', cost: 1500, foe: 1, about: 'Two knives. Stabs twice as fast', more: { cost: 6000, about: 'Every fourth stab hits twice as hard' } },
    saw: { name: 'Jagged edge', of: 'knife', cost: 2400, foe: 2, about: 'Cuts bleed, for almost as much again', more: { cost: 7000, about: 'Bleeding fish swim at half speed' } },
    triple: { name: 'Triple barrel', of: 'harpoon', cost: 2600, foe: 1, about: 'Fires three spears at once', more: { cost: 8000, about: 'Two more spears, five in all' } },
    heavy: { name: 'Heavy bolt', of: 'harpoon', cost: 3200, foe: 2, about: 'One big spear that hits 70% harder', more: { cost: 9000, about: 'Goes straight through the first fish and brings both back' }, then: [{ cost: 18000, about: 'Goes through two fish and into a third' }, { cost: 32000, about: 'Goes through three fish and into a fourth' }, { cost: 55000, about: 'Goes through four fish and into a fifth' }] },
    storm: { name: 'Storm tip', of: 'harpoon', cost: 5200, won: true, about: 'Lightning jumps from what you hit to three more fish', more: { cost: 14000, about: 'Jumps to six, and leaves hunters dazed' } },
    guard: { name: 'Shell guard', of: 'trident', cost: 2800, foe: 1, about: 'Each stab braces you: a third less harm for three seconds', more: { cost: 7500, about: 'Fish that bite you while you are braced get stabbed back' } },
    tide: { name: 'Tidebreaker', of: 'trident', cost: 3400, foe: 2, about: 'Every third stab throws a wave that knocks everything back', more: { cost: 9000, about: 'The wave comes every second stab instead' } },
    leech: { name: 'Thirsty prongs', of: 'trident', cost: 5600, won: true, about: 'Every hit gives you a little health back', more: { cost: 13000, about: 'Every kill gives you four seconds of air' } },
    winch: { name: 'Quick winch', of: 'net', cost: 1200, foe: 0, about: 'Flies faster and hauls back twice as fast', more: { cost: 4500, about: 'Holds six more fish' } },
    snare: { name: 'Snare', of: 'net', cost: 2200, foe: 1, about: 'Hunters too big for the net are tied up for three seconds', more: { cost: 6500, about: 'Tied up hunters take double damage' } },
    silk: { name: 'Silk mesh', of: 'net', cost: 3600, foe: 2, about: 'Netted fish sell for a quarter more', more: { cost: 9000, about: 'They also weigh half as much' } },
  };
  const ARMS = ['knife', 'harpoon', 'net', 'trident'], paths = of => Object.keys(KIT).filter(k => KIT[k].of === of);
  const rung = (k, lv) => lv < 1 ? undefined : [KIT[k].more, ...(KIT[k].then || [])][lv - 1]; // what a path at this level can become next
  const kitLv = (save, k) => +(save.kit || {})[k] || 0;
  const kitShown = (save, k) => kitLv(save, k) > 0 || (KIT[k].of === 'knife' || save.gear[KIT[k].of] > 0) && (save.won || !KIT[k].won && !!(save.felled || {})[MINIS[KIT[k].foe]]);
  const kitHint = k => KIT[k].won ? 'Beat the Old Gulper' : `Beat ${FISH[MINIS[KIT[k].foe]].name}`;
  const kitOn = (save, k) => (save.fit || {})[KIT[k].of] === k ? kitLv(save, k) : 0; // 0 when it is not on the weapon
  function refit(save) { // saves from when there was one path each
    if (save.fit) return; save.fit = {}; const kit = save.kit || {};
    if (kit.fang) save.fit.knife = 'fang'; if (kit.tide) save.fit.trident = 'tide';
    const head = save.head && kit[save.head] ? save.head : kit.triple ? 'triple' : kit.storm ? 'storm' : null; if (head) save.fit.harpoon = head;
  }
  function outfit(save, k) { // buy it, or put it back on the weapon
    refit(save); save.kit = save.kit || {}; if (kitLv(save, k)) { if (kitOn(save, k)) return false; save.fit[KIT[k].of] = k; return 'swap'; }
    if (!kitShown(save, k) || save.money < KIT[k].cost) return false;
    save.money -= KIT[k].cost; save.kit[k] = 1; save.fit[KIT[k].of] = k; return 'new';
  }
  function hone(save, k) {
    const lv = kitLv(save, k), up = rung(k, lv); if (!up || save.money < up.cost) return false;
    refit(save); save.money -= up.cost; save.kit[k] = lv + 1; save.fit[KIT[k].of] = k; return true;
  }
  function buy(save, k) {
    const p = price(save, k);
    if (!shown(save, k) || p === undefined || save.money < p) return false;
    save.money -= p; save.gear[k]++;
    return true;
  }
  // Pets. You can own them all, but only one comes along on a dive. Nothing can hurt them.
  const PETS = {
    cuttle: { name: 'Baby cuttlefish', cost: 1200, about: 'Inks hunters so they lose you, and fetches loot', more: [
      { cost: 2500, name: 'Young cuttlefish', about: 'Brings you air once a dive, when you’re nearly out' },
      { cost: 6000, name: 'Clever cuttlefish', about: 'Polishes what it fetches: worth half as much again' }] },
    shark: { name: 'Baby shark', cost: 2200, about: 'Bites what you fight and scares small hunters', more: [
      { cost: 3500, name: 'Young shark', about: 'Grabs a fish and holds it still for you' },
      { cost: 8000, name: 'Loyal shark', about: 'Takes a bite for you every 20 seconds' }] },
    puff: { name: 'Baby puffer', cost: 3000, about: 'Blows up when hunters crowd you, and knocks them silly', more: [
      { cost: 4500, name: 'Young puffer', about: 'Bursts shots that come near you' },
      { cost: 9000, name: 'Brave puffer', about: 'Soaks up one hit from anything, every 30 seconds' }] },
    gulp: { name: 'Baby Gulper', cost: 6000, about: 'Swallows little fish whole, straight into your bag', more: [
      { cost: 8000, name: 'Hungry Gulper', about: 'Swallows twice as many at a time' },
      { cost: 14000, name: 'Greedy Gulper', about: 'Burps at whatever you’re fighting, hard' }] },
    turtle: { name: 'Laser turtle', cost: 30000, about: 'Circles you and lasers whatever you fight, or whatever hunts you', more: [
      { cost: 25000, name: 'Twin laser turtle', about: 'A second laser: hits two in a row, or one twice' },
      { cost: 50000, name: 'Mega laser turtle', about: 'Every fourth shot is a huge beam that goes through everything' }] },
  };
  PETS.gold = { name: 'Little Goldie', prize: true, about: 'Leads you to golden fish and hidden things, and twice as many golden fish turn up', more: [] }; // never for sale
  const petLv = (save, k) => { const v = (save.pets || {})[k]; return v === true ? 1 : v || 0; }; // the first saves only said yes
  const petName = (k, lv) => lv > 1 ? PETS[k].more[lv - 2].name : PETS[k].name;
  function raise(save, k) { // teach it the next trick
    const lv = petLv(save, k), up = lv && PETS[k].more[lv - 1];
    if (!up || save.money < up.cost) return false;
    save.money -= up.cost; save.pets[k] = lv + 1; return true;
  }
  function tame(save, k) { // buy it, or choose whether it comes along
    if (!save.pets) save.pets = {};
    if (save.pets[k]) { save.pet = save.pet === k ? null : k; return 'swap'; }
    if (!shown(save, k) || save.money < PETS[k].cost) return false;
    save.money -= PETS[k].cost; save.pets[k] = 1; save.pet = k; return 'new';
  }
  // The one death rule: the bag is lost, money and gear are never touched.
  function finish(save, s) {
    const held = s.pet && s.pet.load; if (held && s.over !== 'dead') { s.pet.load = null; collect(s, held); }
    const haul = Math.round(s.bag.reduce((n, i) => n + i.value, 0) * perk(save));
    save.dives++;
    save.best = Math.max(save.best, s.maxDepth);
    claim(save, s);
    if (s.over !== 'dead') {
      save.money += haul;
      for (const i of s.bag) save.sold[i.name] = (save.sold[i.name] || 0) + 1; // what the discoveries page knows
    }
    return haul;
  }

  // Everything that can be sold, zone by zone, best paid first.
  const CATALOG = [...SPAWNS, ...LIVES.map(([a, b]) => ({ ...a, ...b, ...(a.prism && { shard: 1 }) }))].map((set, z) => [
    ...Object.keys(set).map(kind => ({ name: FISH[kind].name, value: FISH[kind].value, kg: FISH[kind].kg, kind })),
    ...(ORE_SPAWNS[z] || (z === 4 ? [[2], [3], [4]] : [])).map(([ore]) => ({ name: ORES[ore].name, value: ORES[ore].value, kg: ORES[ore].kg, ore })),
    ...Object.keys(FIND_SPAWNS[z] || (z === 4 ? { fossil: 1, idol: 1 } : {})).flatMap(k => FINDS[k].loot.map(([name, value, find, kg]) => ({ name, value, kg, find }))),
    ...(z === 1 ? [{ name: FISH.glutton.name, value: FISH.glutton.value, kg: 1, kind: 'glutton' }] : []),
  ].filter((i, n, all) => all.findIndex(j => j.name === i.name) === n).sort((a, b) => b.value - a.value));

  // How excited to be about it: 0 everyday, 1 good, 2 great, 3 rare. Fixed for each thing, so its
  // color can be learned. The golden minnow is cheap next to deep loot, but there are only two.
  const TIER = {};
  for (const i of CATALOG.flat()) TIER[i.name] = i.kind === 'goldie' || i.value >= 200 ? 3 : i.value >= 70 ? 2 : i.value >= 25 ? 1 : 0;
  const GILDED = GOLDEN.map(kind => ({ name: FISH[kind].name, value: FISH[kind].value, kg: FISH[kind].kg, kind })); for (const i of GILDED) TIER[i.name] = 3; TIER['Bounty purse'] = 3;

  // Goals you can see on the discoveries page. Worked out from what you have sold, so old saves count too.
  const uniq = list => [...new Set(list.map(i => i.name))];
  const AWARDS = [
    ...CATALOG.map((set, z) => ({ id: 'z' + z, zone: z, pay: [150, 500, 1200, 2500, 4000, 5500, 7500, 10000, 13000][z], names: uniq(set) })),
    { id: 'gold', name: 'The golden nine', gives: 'Little Goldie, a pet you can’t buy', names: uniq(GILDED) },
    { id: 'fish', name: 'Every fish', gives: 'A golden suit', names: uniq(CATALOG.flat().filter(i => i.kind)) },
    { id: 'all', name: 'Everything there is', gives: 'All you sell is worth a quarter more', names: uniq([...CATALOG.flat(), ...GILDED]) },
  ];
  const progress = (save, a) => [a.names.filter(n => save.sold[n] > 0).length, a.names.length];
  function award(save) { // hands over whatever has been earned since last time
    const out = []; save.awards = save.awards || {};
    for (const a of AWARDS) { const [n, of] = progress(save, a); if (save.awards[a.id] || n < of) continue; save.awards[a.id] = true; out.push(a); if (a.pay) save.money += a.pay; if (a.id === 'gold') { save.pets = save.pets || {}; save.pets.gold = 1; } if (a.id === 'fish') save.gilt = true; }
    return out;
  }
  const perk = save => (save.awards || {}).all ? 1.25 : 1;

  // -------------------------------------------------------------------- a dive

  function startDive(save, seed, drop = 0) {
    const deep = deepOf(drop), look = deep ? layer(deep) : null;
    const { g, vents, R, rooms, bell, locks } = generate(seed, { deep, gates: deep ? [!save.felled[warden(deep)] && !again(drop) || guardOf(drop) > 2] : MINIS.map((k, i) => !save.felled[k] || i === guardOf(drop)), start: dropRow(drop) - STEP_DOWN * deep, ring: !!look && look.trait === 'worm' });
    const s = {
      save, called: false, met: !!bell, up: null, down: null, corpse: null, way: null,
      g, vents, R, rooms, bell, locks, deep, base: STEP_DOWN * deep, place: look && look.name, out: false, hole: null, feats: [], scenes: [], schools: [], bolts: [], mines: [],
      mul: { hp: 1.3 ** Math.max(0, deep - 1), dmg: 1.15 ** Math.max(0, deep - 1), value: 1.25 ** Math.max(0, deep - 1) },
      dmg: new Map(), t: 0, over: null, left: false, events: [], drops: [], bag: [],
      kit: Object.fromEntries(Object.keys(KIT).map(k => [k, kitOn(save, k)])), side: [], tides: [], beat: 0, cuts: 0, brace: 0, bleeds: [],
      cap: stat(save, 'bag'), knife: stat(save, 'knife'), knifeLv: save.gear.knife, speed: stat(save, 'fins'),
      trident: stat(save, 'trident') || 0, harpoon: stat(save, 'harpoon') || 0, range: GEAR.harpoon.range[Math.min(4, save.gear.harpoon || 0)], net: save.gear.net || 0, shot: null, reload: 0, slow: reloads(save.gear.harpoon || 0), seat: 1,
      light: stat(save, 'light'), rated: stat(save, 'suit'), maxAir: stat(save, 'tank'), air: stat(save, 'tank'),
      maxHp: toughness(save), hp: toughness(save),
      p: { x: 30 * T, y: 2.2 * T, vx: 0, vy: 0, ax: 1, ay: 0, cd: 0, safe: 0 },
      zone: 0, maxDepth: 0, crush: false, fish: [], finds: [],
      glimpses: [55 + R() * 20, 98 + R() * 25, 150 + R() * 18].filter(d => !deep && d > dropRow(drop)),
      boss: { x: 30 * T, y: 196 * T, hp: 2000, maxHp: 2000, st: 'sleep', t: 0, dir: 1, vx: 0, vy: 0, calls: 0, name: look ? look.boss : 'The Old Gulper', trait: look && look.trait, look: look ? look.look : 0, bounty: deep ? Math.round(3000 * 1.4 ** (deep - 1) / 50) * 50 : 2000 },
    };
    s.boss.hp = s.boss.maxHp = Math.round(2000 * 1.35 ** deep * (s.boss.trait === 'worm' ? WORM.hp : s.boss.trait === 'squid' ? SQUID.hp : s.boss.trait === 'eel' ? EEL.hp : s.boss.trait === 'swarm' ? SWARM.hp : 1));
    if (s.boss.trait === 'squid') kindle(s.boss); else if (s.boss.trait === 'whale') beach(s.boss); else if (s.boss.trait === 'eel') curl(s.boss); else if (s.boss.trait === 'swarm') teem(s.boss);
    if (save.pet && save.pets && save.pets[save.pet]) s.pet = { kind: save.pet, lv: petLv(save, save.pet), latch: 0, ink: 0, guard: 0, gave: false, x: s.p.x, y: s.p.y, vx: 0, vy: 0, dir: 1, st: 'heel', t: 0, bite: 0, load: null, prey: null, spot: null, glow: 0, trail: [], from: null, shy: new Map(), look: 0 };
    if (bell) { s.p.x = bell.x; s.p.y = bell.y + 44; s.maxDepth = s.base + s.p.y / T; s.zone = zoneAt(s.p.y / T); }
    (deep ? dwell(deep) : SPAWNS).forEach((set, z) => {
      const spots = [], floor = [];
      const y0 = z ? ZONES[z].top + 3 : 5, y1 = ZONES[z].bottom - 3;
      for (let y = y0; y < y1; y++) for (let x = 3; x < W - 3; x++) {
        let ok = true;
        for (let j = -1; j < 2 && ok; j++) for (let i = -1; i < 2; i++) if (g[idx(x + i, y + j)]) { ok = false; break; }
        if (ok) spots.push([x, y]);
        if (y > 11 && !g[idx(x, y)] && !g[idx(x, y - 1)] && g[idx(x, y + 1)]) floor.push([x, y]);
      }
      for (const kind in set) if (SCHOOL[kind]) {
        let left = set[kind] * (FISH[kind].pack || 1);
        for (let k = 0; left > 0 && spots.length; k++) { const n = Math.min(left, SCHOOL[kind].of[k % SCHOOL[kind].of.length]); addSchool(s, kind, n, spots); left -= n; }
      } else for (let k = 0; k < set[kind] && spots.length; k++) {
        const F = FISH[kind], from = (F.walk || F.hides || F.root || F.tether || kind === 'dragon') && floor.length ? floor : spots;
        const [x, y] = from[Math.floor(R() * from.length)];
        if (F.root) { // a little colony, wherever there is sand under it
          for (let n = 0; n < F.pack; n++) { const X = (x + 0.5) * T + (n - 1.5) * 25, i = Math.floor(X / T); if (!g[idx(i, y)] && g[idx(i, y + 1)]) addFish(s, kind, X, (y + 0.5) * T); }
        } else for (let n = 0; n < (F.pack || 1); n++) addFish(s, kind, (x + 0.5) * T + n * 5, (y + (kind === 'dragon' ? -0.3 : 0.5)) * T);
      }
      const finds = (deep ? DEEP_FINDS : FIND_SPAWNS)[z];
      for (const kind in finds) for (let k = 0; k < finds[kind] && floor.length; k++) {
        const [x, y] = floor.splice(Math.floor(R() * floor.length), 1)[0];
        s.finds.push({ kind, x: (x + 0.5) * T, y: (y + 0.5) * T, hp: FINDS[kind].hp, seed: R(), flash: 0 });
      }
    });
    const gold = s.fish.find(f => f.kind === 'goldie'), crowd = s.schools.find(q => q.kind === 'minnow');
    if (gold && crowd) join(crowd, gold, crowd.n++); // one golden minnow hides in the biggest crowd
    if (bell) s.fish = s.fish.filter(f => Math.hypot(f.x - bell.x, f.y - bell.y) > 300); // a calm arrival
    (deep ? [warden(deep)] : MINIS).forEach((kind, k) => {
      if (!locks[k]) return;
      const r = rooms[k];
      s.fish = s.fish.filter(f => f.x < r.x0 - 30 || f.x > r.x1 + 30 || f.y < r.y0 - 30 || f.y > r.y1);
      const hx = (r.x0 + r.x1) / 2, hy = kind === 'pincher' ? r.y1 - 34 : PERCH[kind] ? r.y1 - PERCH[kind] : (r.y0 + r.y1) / 2;
      s.fish.push({ kind, x: hx, y: hy, hx, hy, room: r, vx: 0, vy: 0, hp: FISH[kind].hp, max: FISH[kind].hp, st: 'sleep', t: 0, n: 0, dir: 1, seed: 0, flash: 0 });
    });
    happen(s);
    return s;
  }

  // Something out of the ordinary, in some zones on some dives. Never in the way: you can always swim past.
  // feast: a big dead fish with gluttons all over it. They ignore you until the first blow, and it only lasts so long.
  // bounty: a gang of tougher hunters guarding a chained chest, with a lock for each of them. Beat one and a chain breaks.
  // Beat them all and it opens: the purse inside is yours, if you get it home.
  const GANGS = { snapper: [4, 'The Snapper Gang'], angler: [3, 'The Lamplighters'], shark: [3, 'The Ripper Pack'], dread: [3, 'The Dread Crew'], spitter: [3, 'The Spitfires'], bone: [4, 'The Bone Gang'], gem: [3, 'The Gemback Guard'] };
  const WANTED = [null, ['snapper', 200], ['angler', 480], ['shark', 1000]], DEEPER = ['dread', 'spitter', 'bone', 'gem', 'dread'], FEAST = { secs: 45, worth: [0, 1, 1.8, 3, 4] };
  function happen(s) {
    const { R, g, deep } = s, lucky = s.save.pet === 'gold' ? 2 : 1;
    const spot = (z, wide, floor) => { // open water, clear of guardians' rooms, bells, borders and each other
      let best = null, most = 0; const y0 = deep && z === 2 ? 113 : ZONES[z].top + 6, y1 = ZONES[z].bottom - 7;
      for (let i = 0; i < 60 && most < wide; i++) {
        const tx = 4 + Math.floor(R() * (W - 8)), ty = Math.max(8, y0) + Math.floor(R() * (y1 - Math.max(8, y0))), x = (tx + 0.5) * T, y = (ty + 0.5) * T;
        if (g[idx(tx, ty)] || floor && !(g[idx(tx, ty + 1)] && g[idx(tx - 1, ty + 1)] && g[idx(tx + 1, ty + 1)]) || s.scenes.some(q => Math.hypot(q.x - x, q.y - y) < 700) || s.bell && Math.hypot(s.bell.x - x, s.bell.y - y) < 500 || s.rooms.some((r, k) => s.locks[k] && x > r.x0 - 200 && x < r.x1 + 200 && y > r.y0 - 200 && y < r.y1 + 100)) continue;
        const r = room4(s, x, floor ? y - 60 : y, wide); if (r > most) { most = r; best = [x, y]; }
      }
      return best;
    };
    for (let z = deep ? 2 : 0; z < 4; z++) {
      if (R() < 0.22 * lucky) { const q = spot(z, 50, false); if (q) addFish(s, GOLDEN[deep ? 4 + (deep - 1) % LAYERS.length : z], q[0], q[1]); }
      if (!z) continue;
      const roll = R();
      if (roll < 0.2) {
        const q = spot(z, 104, false); if (!q) continue;
        const c = { kind: 'feast', x: q[0], y: q[1], left: FEAST.secs, seen: false }; s.scenes.push(c);
        s.fish = s.fish.filter(f => f.sc || isMini(f.kind) || !FISH[f.kind].hunt || Math.hypot(f.x - c.x, f.y - c.y) > 170);
        addSchool(s, 'glutton', 12, [[Math.floor(c.x / T), Math.floor(c.y / T)]]); const sc = s.schools[s.schools.length - 1]; sc.feast = c;
        for (const f of s.fish) if (f.sc === sc) f.worth = FEAST.worth[deep ? 4 : z];
      } else if (roll < 0.4) {
        const q = spot(z, 80, true); if (!q) continue;
        const [kind, worth] = deep ? [DEEPER[(deep - 1) % LAYERS.length], 1800] : WANTED[z], [n, name] = GANGS[kind], c = { kind: 'bounty', x: q[0], y: q[1], n, left: n, name, fish: kind, worth: Math.round(worth * s.mul.value / 50) * 50, seen: false, lx: q[0], ly: q[1] - 20 };
        s.scenes.push(c);
        for (let i = 0; i < n; i++) { addFish(s, kind, c.x + (i - (n - 1) / 2) * 46, c.y - 34 - (i % 2) * 34); const f = s.fish[s.fish.length - 1]; if (blocked(s, f.x, f.y, 14)) { f.x = c.x; f.y = c.y - 12; } f.st = 'idle'; f.camp = c; f.hp = f.max = Math.round(f.max * 1.8); }
      }
    }
  }
  function stepScenes(s, dt) {
    for (const c of s.scenes) {
      if (c.kind === 'bounty') { if (c.snap > 0) c.snap = Math.max(0, c.snap - dt); if (!solidAt(s, c.x, c.y + 17)) c.y += 70 * dt; } // sinks if you dig under it
      const d = Math.hypot(c.x - s.p.x, c.y - s.p.y); if (d > 1500 && !(c.n > c.left)) continue;
      if (!c.seen && d < 560) { c.seen = true; s.events.push({ e: 'scene', c }); }
      if (c.kind === 'feast') { if (c.seen && c.left > 0 && (c.left -= dt) <= 0) s.events.push({ e: 'eaten', x: c.x, y: c.y }); }
      else if (c.left) {
        const all = s.fish.filter(f => f.camp === c); if (all.length) { c.lx = all[0].x; c.ly = all[0].y; }
        if (all.length < c.left) { c.left = all.length; c.snap = 1; s.events.push({ e: 'gang', x: c.lx, y: c.ly, c }); if (!c.left) s.drops.push(c.purse = { x: c.x, y: c.y - 34, item: { name: 'Bounty purse', value: c.worth, kg: 1, find: 'purse' }, t: 0 }); }
      }
    }
  }

  // One ocean. Each layer's map starts 110 rows below the last, and the top of it is the bottom of the
  // one above, copied tile for tile. So the two can be swapped while you swim and nothing on screen moves.
  const LAIR = 95; // rows of a layer that belong to the lair above it
  const WORLD = ['g', 'vents', 'R', 'rooms', 'bell', 'locks', 'deep', 'base', 'place', 'met', 'hole', 'schools', 'bolts', 'mines', 'mul', 'fish', 'finds', 'glimpses', 'boss', 'corpse', 'drops', 'scenes', 'way', 'zone', 'called', 'up', 'down'];
  function share(hi, lo) { // hi and lo agree about the rows they both hold
    lo.g.set(hi.g.subarray(STEP_DOWN * W, (STEP_DOWN + LAIR) * W), 0);
    hi.g.set(lo.g.subarray(LAIR * W, (H - STEP_DOWN) * W), (STEP_DOWN + LAIR) * W);
  }
  function dock(hi, lo) { bore(lo.g, LAIR, 101); share(hi, lo); hi.down = lo; lo.up = hi; }
  function cross(s, dir) {
    const to = dir > 0 ? s.down : s.up, here = {}, dy = -dir * STEP_DOWN * T;
    for (const k of WORLD) here[k] = s[k];
    if (dir > 0) { to.g.set(here.g.subarray(STEP_DOWN * W), 0); to.up = here; } else { to.g.set(here.g.subarray(0, (H - STEP_DOWN) * W), STEP_DOWN * W); to.down = here; }
    const goes = y => dir > 0 ? y > (STEP_DOWN + 2) * T : y < LAIR * T, slide = q => { q.y += dy; if (q.hy !== undefined) q.hy += dy; return q; };
    const crowd = new Set(here.schools.filter(q => goes(q.feast ? q.feast.y : q.y)));
    for (const [k, test] of [['schools', q => crowd.has(q)], ['fish', q => q.camp ? goes(q.camp.y) : q.sc ? crowd.has(q.sc) : !isMini(q.kind) && goes(q.y)], ['finds', q => goes(q.y)], ['drops', q => goes(q.y)], ['vents', q => goes(q.y)], ['scenes', q => goes(q.y)]]) {
      const [go, stay] = [here[k].filter(test), here[k].filter(q => !test(q))];
      here[k] = stay; to[k] = to[k].concat(go.map(slide));
    }
    here.bolts = []; here.mines = []; to.bolts = []; to.mines = [];
    if (here.bell) { to.bell = { ...here.bell, y: here.bell.y + dy }; if (to.bell.to) to.bell.to += dy; } // there is only one bell
    if (dir > 0) to.corpse = here.boss.st === 'dead' ? { ...here.boss, y: here.boss.y + dy } : null;
    else if (here.corpse && to.boss.st === 'dead') to.boss.t = here.corpse.t;
    for (const k of WORLD) s[k] = to[k];
    s.p.y += dy; if (s.shot) s.shot.y += dy; for (const q of [...s.side, ...s.tides]) q.y += dy; if (s.pet) { s.pet.y += dy; for (const q of s.pet.trail) q.y += dy; if (s.pet.from) s.pet.from.y += dy; for (const z of s.pet.beams || []) { z.y0 += dy; z.y1 += dy; } s.pet.spot = null; if (s.pet.prey && !to.fish.includes(s.pet.prey)) s.pet.prey = null; }
    s.zone = zoneAt(s.p.y / T);
    return dy;
  }
  function settle(s) { // which map are we in? Returns how far everything was moved to stay put
    let dy = 0;
    while (s.down && s.p.y > 180 * T) dy += cross(s, 1);
    while (s.up && s.p.y < 66 * T) dy += cross(s, -1);
    return dy;
  }
  // A dive, from the surface or a bell stop, with everything you have already opened joined up below it.
  // A boss you have beaten stays beaten: its lair is empty and its floor is open.
  const slain = (save, k) => k ? !!(save.slain && save.slain[k]) : save.won;
  function stack(save, seed, drop) {
    if (drop === KRAKEN) return lair(save, seed);
    const n = deepOf(drop), all = [];
    for (let k = 0; k < 40; k++) {
      const w = startDive(save, seed + k * 7919, k === n ? drop : k ? 3 + k : 0); all.push(w);
      if (k > n || (k < n)) w.bell = null;
      if (k > n) w.met = false;
      if (k >= n && (again(drop) || !slain(save, k))) break;
      empty(w); w.called = k < n;
      if (k < n) { w.met = true; bore(w.g, k ? LAIR : 11, H); } else bore(w.g, ARENA.y1 - 1, H); // the bell only cuts its shaft where it goes
    }
    for (let k = 1; k < all.length; k++) dock(all[k - 1], all[k]);
    return all[0];
  }
  function empty(w) { Object.assign(w.boss, { st: 'dead', t: 99 }); w.hole = { x: 30 * T, y: (ARENA.y1 - 0.4) * T }; }
  function clear(s) { for (let w = s; w.up; w = w.up) { bore(w.g, 0, BORE); bore(w.up.g, w.up.deep ? BORE : 11, H); } } // the rope needs open water all the way to the boat
  function callBell(s) { // swam down to an empty lair: the bell comes to find you there
    const up = s.up; up.called = true;
    bore(up.g, up.deep ? BORE : 11, ARENA.y0); bore(s.g, 0, ARENA.y0 - STEP_DOWN); clear(up);
    s.bell = { x: 30 * T, y: (ARENA.y0 + 2 - STEP_DOWN) * T }; s.out = false; s.events.push({ e: 'lair' });
  }
  // The floor gives way: the next layer has been under it all along.
  function openFloor(s) {
    const lo = startDive(s.save, Math.floor(s.R() * 2 ** 31), 4 + s.deep);
    lo.bell = null; lo.met = false; s.called = true; dock(s, lo);
    if (slain(s.save, lo.deep)) { empty(lo); bore(lo.g, ARENA.y1 - 1, H); openFloor(lo); lo.called = false; } // after a rematch, what was open below still is
  }

  // From a bell in the water: the stops further down that are already open, nearest first.
  function below(s) {
    const out = [];
    for (let w = s; w; w = w.down) if (w.deep && (w !== s || s.bell.y < 98 * T)) out.push(3 + w.deep);
    return out.filter(id => dropRow(id) < s.rated);
  }
  function sink(s, id) { // clears the bell's shaft from here to there
    for (let w = s; w && w.deep < id - 3; w = w.down) { bore(w.g, w.deep ? BORE : 11, H); w.called = true; if (w.down) bore(w.down.g, 0, 101); }
    return (dropRow(id) - 1) * T;
  }

  function addFish(s, kind, x, y) {
    const a = s.R() * 6.28, hp = Math.round(FISH[kind].hp * s.mul.hp);
    s.fish.push({ kind, x, y, vx: 0, vy: 0, hp, max: hp, st: FISH[kind].hides ? 'hide' : 'idle', t: s.R() * 2, wa: a, dir: 1, seed: s.R(), flash: 0, hx: x, hy: y });
  }

  // A school is a point that moves, and every fish in it keeps its own place around that point.
  function addSchool(s, kind, n, spots) {
    const want = SCHOOL[kind].need || SCHOOL[kind].r * (0.6 + 0.4 * n / SCHOOL[kind].of[0]);
    const open = spots.filter(([x, y]) => !s.rooms.some((r, k) => s.locks[k] && x * T > r.x0 - 130 && x * T < r.x1 + 130 && y * T > r.y0 - 130 && y * T < r.y1 + 100)); // never in a guardian's room
    if (open.length) spots = open;
    let best = null, wide = -1e9;
    for (let i = 0; i < 30 && wide < want; i++) { // looks for open water big enough to turn in
      const [tx, ty] = spots[Math.floor(s.R() * spots.length)], x = (tx + 0.5) * T, y = (ty + 0.5) * T, r = room4(s, x, y, want) - (s.schools.some(o => Math.hypot(o.x - x, o.y - y) < o.r + want + 170) ? 60 : 0); // and not on top of another school
      if (r > wide) { wide = r; best = [x, y]; }
    }
    const [x, y] = best, q = { kind, x, y, hx: x, hy: y, r: Math.max(24, Math.min(SCHOOL[kind].r, room4(s, x, y, want))), a: s.R() * 6.28, spin: s.R() < 0.5 ? -1 : 1, head: s.R() < 0.5 ? 0 : 3.14, turn: 0, scare: 0, calm: 0, n };
    s.schools.push(q);
    for (let i = 0; i < n; i++) { addFish(s, kind, x, y); const f = s.fish[s.fish.length - 1]; join(q, f, i); const [px, py] = place(q, f); if (!blocked(s, px, py, 9)) { f.x = px; f.y = py; } }
  }
  // In a ball, places are spread evenly over it, like points on a globe.
  function join(q, f, i) { f.sc = q; f.slot = i; f.lost = 0; f.ph = i * 2.4 + f.seed * 0.4; f.lay = /ball|tower|pulse/.test(SCHOOL[q.kind].style) && i < q.n ? ((i + 0.5) / q.n * 2 - 1) * 0.88 : 0; f.x = q.x; f.y = q.y; }
  function room4(s, x, y, most) { // how far it is to rock, up to most
    for (let r = 20; r <= most; r += 12) for (let i = 0; i < 12; i++) if (solidAt(s, x + Math.cos(i / 12 * 6.283) * (r + 12), y + Math.sin(i / 12 * 6.283) * (r * 0.8 + 12))) return r - 12;
    return most;
  }
  // Where this fish belongs. Circles are drawn lying flat, seen from the side, so z is near or far.
  function place(q, f) {
    const how = SCHOOL[q.kind].style;
    if (how === 'cruise') {
      const back = Math.ceil(f.slot / 2) * q.r * 0.75, side = (f.slot % 2 ? 1 : -1) * Math.ceil(f.slot / 2) * q.r * 0.42, c = Math.cos(q.head), n = Math.sin(q.head);
      f.z = 0; return [q.x - c * back - n * side, q.y - n * back + c * side + Math.sin(q.a * 2 + f.seed * 6) * 5];
    }
    if (how === 'snake') {
      const tr = q.trail, k = tr && tr.length ? tr[Math.max(0, tr.length - 1 - f.slot * 3)] : q; f.z = 0; return [k.x, k.y + Math.sin(q.a * 3 + f.slot) * 3];
    }
    if (how === 'eight') { const a = q.a + f.slot * 6.283 / q.n; f.z = Math.sin(a); return [q.x + Math.cos(a) * q.r, q.y + Math.sin(a * 2) * q.r * 0.42]; }
    if (how === 'tower') { const a = q.a * 1.7 + f.ph, w = q.r * (0.42 - f.lay * 0.16); f.z = Math.sin(a); return [q.x + Math.cos(a) * w + Math.sin(q.a + f.lay * 2) * 9, q.y + f.lay * q.r + f.z * w * 0.2]; }
    if (how === 'pulse') { const a = q.a * 0.6 + f.ph, b = q.r * (0.62 + 0.38 * Math.sin(q.a * 1.6)), w = b * Math.sqrt(1 - f.lay * f.lay); f.z = Math.sin(a); return [q.x + Math.cos(a) * w, q.y + f.lay * b * 0.8 + f.z * w * 0.3]; }
    const a = q.a + (how === 'ring' ? f.slot * 6.283 / q.n : f.ph), w = q.r * Math.sqrt(1 - f.lay * f.lay);
    f.z = Math.sin(a);
    return [q.x + Math.cos(a) * w, q.y + f.lay * q.r * 0.75 + f.z * w * (how === 'ring' ? 0.42 : 0.3)];
  }
  function alarm(s, q, x, y) { // flash: the whole school bursts away, then finds itself again
    if (q.scare > 0) return;
    q.scare = 2.4; q.fx = x; q.fy = y;
    for (const f of s.fish) if (f.sc === q) {
      const a = Math.atan2(f.y - y, f.x - x) + (s.R() - 0.5) * 1.5, v = FISH[f.kind].speed * (1.3 + s.R() * 0.6);
      f.vx = Math.cos(a) * v; f.vy = Math.sin(a) * v; f.burst = 0.35 + s.R() * 0.35;
    }
    s.events.push({ e: 'scatter', x: q.x, y: q.y });
  }
  function stepSchool(s, q, dt) {
    const p = s.p, F = FISH[q.kind], how = SCHOOL[q.kind].style, d = Math.hypot(p.x - q.x, p.y - q.y) || 1;
    if (d > 900) return;
    q.scare = Math.max(0, q.scare - dt); q.calm -= dt;
    q.a += q.spin * F.speed * (how === 'ring' ? 0.45 : 0.6) / q.r * dt;
    if (q.calm <= 0 && !q.feast) for (const h of s.fish) if (FISH[h.kind].hunt && h.st !== 'hide' && Math.hypot(h.x - q.x, h.y - q.y) < q.r + 40) { alarm(s, q, h.x, h.y); q.calm = 7; break; }
    let vx = 0, vy = 0; const busy = q.feast && q.feast.left > 0;
    if (!busy && (q.scare > 0 || d < F.flee)) { const t = d < F.flee + q.r ? p : { x: q.fx, y: q.fy }, e = Math.hypot(q.x - t.x, q.y - t.y) || 1; vx = (q.x - t.x) / e * F.speed * 0.7; vy = (q.y - t.y) / e * F.speed * 0.4; }
    else if (how === 'cruise' || how === 'snake') {
      const sp = F.speed * 0.45, reach = q.r + 30, sway = how === 'snake' ? Math.sin(s.t * 1.1 + q.r) * 0.85 : Math.sin(s.t * 0.5 + q.r) * 0.3;
      if (q.turn > 0) { q.turn -= dt; q.head += q.way * 3.1 * dt; } // a wide U turn, everyone following round
      else {
        const c = Math.cos(q.head) < 0 ? 3.1416 : 0, off = Math.atan2(Math.sin(c + sway - q.head), Math.cos(c + sway - q.head));
        q.head += off * dt;
        if (solidAt(s, q.x + Math.cos(q.head) * reach, q.y + Math.sin(q.head) * reach)) { q.turn = 1.02; q.way = s.R() < 0.5 ? -1 : 1; }
      }
      vx = Math.cos(q.head) * sp; vy = Math.sin(q.head) * sp;
    } else { vx = (q.hx + Math.sin(s.t * 0.23 + q.hx) * 22 - q.x) * 0.5; vy = (q.hy + Math.sin(s.t * 0.31 + q.hy) * 10 - q.y) * 0.5; const v = Math.hypot(vx, vy), m = F.speed * 0.3; if (v > m) { vx *= m / v; vy *= m / v; } }
    if (!blocked(s, q.x + vx * dt, q.y, 16)) q.x += vx * dt;
    if (!blocked(s, q.x, q.y + vy * dt, 16)) q.y = Math.max(4 * T, q.y + vy * dt);
    if (how === 'snake') { // where the leader has been
      const tr = q.trail || (q.trail = []), e = tr[tr.length - 1], g = e ? Math.hypot(e.x - q.x, e.y - q.y) : 0;
      if (g > 60) tr.length = 0; if (!tr.length || g > 9) tr.push({ x: q.x, y: q.y }); if (tr.length > q.n * 3 + 3) tr.shift();
    }
  }

  const solidAt = (s, px, py) => {
    const x = Math.floor(px / T), y = Math.floor(py / T);
    return x < 0 || x >= W || y >= H ? BEDROCK : y < 0 ? 0 : s.g[idx(x, y)];
  };
  const blocked = (s, x, y, r) => solidAt(s, x - r, y - r) || solidAt(s, x + r, y - r) || solidAt(s, x - r, y + r) || solidAt(s, x + r, y + r)
    || solidAt(s, x, y - r) || solidAt(s, x, y + r) || solidAt(s, x - r, y) || solidAt(s, x + r, y);
  function move(s, e, r, dt) {
    let hit = false;
    const nx = e.x + e.vx * dt, ny = e.y + e.vy * dt;
    if (!blocked(s, nx, e.y, r)) e.x = nx; else { e.vx = 0; hit = true; }
    if (!blocked(s, e.x, ny, r)) e.y = ny; else { e.vy = 0; hit = true; }
    return hit;
  }
  function sees(s, a, b) {
    const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / 14);
    for (let i = 1; i < n; i++) if (solidAt(s, a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n)) return false;
    return true;
  }

  function hurt(s, amount, fx, fy, by) {
    const p = s.p;
    if (p.safe > 0) return;
    const pal = s.pet; // a loyal shark gets in the way of a wild fish. Never of a boss, a guardian or a shot
    if (pal && pal.kind === 'shark' && pal.lv > 2 && !pal.away && s.t >= pal.guard && Math.hypot(pal.x - p.x, pal.y - p.y) < 240 && s.fish.some(f => FISH[f.kind].name === by && f.st === 'lunge' && !isMini(f.kind))) {
      pal.guard = s.t + 20; p.safe = 0.8; pal.x += (p.x + (fx - p.x) * 0.6 - pal.x) * 0.7; pal.y += (p.y + (fy - p.y) * 0.6 - pal.y) * 0.7; s.events.push({ e: 'guard', x: pal.x, y: pal.y }); return;
    }
    if (pal && pal.kind === 'puff' && pal.lv > 2 && !pal.away && s.t >= pal.guard && !/tank|pressure/.test(by)) { pal.guard = s.t + 30; pal.puffed = 1; pal.x = p.x + (fx > p.x ? 26 : -26); pal.y = p.y; p.safe = 0.9; s.events.push({ e: 'guard', x: pal.x, y: pal.y }); return; }
    const braced = s.brace > 0 && !/tank|pressure/.test(by); if (braced) s.events.push({ e: 'braced', x: p.x, y: p.y });
    amount = Math.round(amount * s.mul.dmg * (braced ? 0.67 : 1));
    s.hp -= amount; p.safe = 0.8; s.killer = by;
    const d = Math.hypot(p.x - fx, p.y - fy) || 1;
    p.vx += (p.x - fx) / d * 260; p.vy += (p.y - fy) / d * 260;
    s.events.push({ e: 'hurt', x: p.x, y: p.y, amount });
    if (braced && s.kit.guard > 1) { const f = s.fish.find(q => FISH[q.kind].name === by && !isMini(q.kind) && q.hp > 0 && near(q, p.x, p.y).gap < 50 && !sparking(s, q)); if (f) { f.steady = 0; strike(s, f, s.trident, true, true); if (f.hp <= 0) f.gone = true; } }
  }

  // How much you are hauling, and what it does to you. A full bag costs 40% of your
  // speed; a bigger bag makes the same weight easier, since only the fraction counts.
  const load = s => s.bag.reduce((n, i) => n + (i.kg || 1), 0);
  const strain = s => Math.min(1, load(s) / s.cap);
  const swim = s => s.speed * (1 - 0.4 * strain(s) ** 1.3);

  // Which things to tip out to make room: [] if it fits, null if it is not worth it.
  function room(s, item) {
    let over = load(s) + item.kg - s.cap, lost = 0;
    if (over <= 0) return [];
    const out = [];
    for (const it of s.bag.slice().sort((a, b) => a.value / (a.kg || 1) - b.value / (b.kg || 1))) {
      out.push(it); over -= it.kg || 1; lost += it.value;
      if (over <= 0) return lost < item.value ? out : null;
    }
    return null;
  }
  function collect(s, d) {
    const out = room(s, d.item);
    if (!out) return false;
    s.bag = s.bag.filter(i => !out.includes(i));
    s.bag.push(d.item);
    for (const item of out) s.drops.push({ x: d.x, y: d.y, item, t: 0 });
    s.events.push({ e: 'take', x: d.x, y: d.y, item: d.item, many: d.many });
    return true;
  }

  // Weight has to be a choice, so you can always tip out the worst value for its weight.
  function dump(s) {
    if (!s.bag.length) return;
    const it = s.bag.reduce((a, b) => b.value / (b.kg || 1) < a.value / (a.kg || 1) ? b : a);
    s.bag.splice(s.bag.indexOf(it), 1);
    s.drops.push({ x: s.p.x, y: s.p.y + 14, item: it, t: 0, left: true, tossed: true });
    s.events.push({ e: 'dump', x: s.p.x, y: s.p.y, item: it });
  }

  const bossEye = b => b.trait === 'worm' ? { x: b.x + Math.cos(b.ang || 0) * 14, y: b.y + Math.sin(b.ang || 0) * 14, vx: b.vx, vy: b.vy } : b.trait === 'kraken' ? { x: b.x, y: b.y + KR.eye, vx: b.vx, vy: b.vy } : b.trait === 'squid' || b.trait === 'eel' || b.trait === 'swarm' ? { x: b.x, y: b.y, vx: b.vx, vy: b.vy } : b.trait === 'whale' ? { ...(b.in ? heart(b) : blow(b)), vx: b.vx, vy: b.vy } : ({ x: b.x + b.dir * 70, y: b.y - 50 });
  const bossMouth = b => ({ x: b.x + b.dir * 135, y: b.y + 18 });
  const BRX = 150, BRY = 95;

  // The point of a fish's body closest to (x, y), and the gap from there to its skin.
  // mouth: only its front half, since a tail cannot bite.
  function near(f, x, y, mouth) {
    const [back, front, thick] = BODY[f.kind], a = mouth ? 0 : back;
    let ux = f.dir, uy = 0;
    if (f.out < 0.4 || f.under) return { x: 1e6, y: 1e6, gap: 1e6 }; // down its hole
    if (FISH[f.kind].up || f.kind === 'zap') { ux = 0; uy = 1; }
    else if (!FISH[f.kind].walk && !FISH[f.kind].level && f.kind !== 'pincher') { const q = Math.max(-0.7, Math.min(0.7, f.vy / (Math.abs(f.vx) + 60))); ux = f.dir * Math.cos(q); uy = Math.sin(q); }
    const k = Math.max(a, Math.min(front, (x - f.x) * ux + (y - f.y) * uy)), px = f.x + ux * k, py = f.y + uy * k;
    return { x: px, y: py, gap: Math.hypot(px - x, py - y) - thick };
  }
  const touches = (s, f, mouth) => near(f, s.p.x, s.p.y, mouth).gap < YOU;

  // One blow to one fish, from the knife or the harpoon. A spear goes through a puffer's spikes.
  const sparking = (s, f) => FISH[f.kind].live && f.st !== 'rest' && (s.t * 0.42 + f.seed) % 1 < 0.42;
  function strike(s, f, power, spear, trident) {
    const F = FISH[f.kind], p = s.p, dx = f.x - p.x, dy = f.y - p.y, d = Math.hypot(dx, dy) || 1;
    s.foe = f; f.fought = s.t;
    if (sparking(s, f)) { f.flash = 0.12; hurt(s, F.live, f.x, f.y, F.name); s.events.push({ e: 'zapped', x: f.x, y: f.y }); return null; } // straight up the blade, or the line
    if (F.hot && !spear && !trident) { hurt(s, F.hot, f.x, f.y, F.name); s.events.push({ e: 'scald', x: f.x, y: f.y }); }
    if (F.barb && !spear && (p.x - f.x) * f.dir < -6) { hurt(s, F.barb, f.x, f.y, F.name); s.events.push({ e: 'barb', x: f.x, y: f.y }); }
    if (f.st === 'daze' || f.tied > 0 && s.kit.snare > 1) power *= 2;
    if (s.t - (f.born ?? -9) < 0.25) return null; // only just split off
    const front = f.st === 'curl' || F.armour && f.st !== 'rest' && (p.x - f.x) * f.dir > 0;
    const tough = F.mini !== undefined && f.st !== 'rest';
    const amount = tough ? Math.ceil(power * (F.deep ? 0.12 : 0.3)) : f.st === 'puff' && !spear ? 0 : front ? Math.ceil(power * 0.15) : power;
    if (f.st === 'hide') { f.st = F.wind ? 'wind' : 'idle'; f.t = F.wind || 0; }
    if (F.drawn) for (const q of s.fish) if (q.kind === f.kind && Math.hypot(q.x - f.x, q.y - f.y) < 190) q.shy = 2.5;
    if (spear && F.hunt && f.st === 'idle') { f.st = 'chase'; f.t = 6; }
    f.hp -= amount; f.flash = 0.12;
    if (F.mini !== undefined) { // a trident holds Bertha down, and a spear plugs the Kettle
      if (f.kind === 'bertha' && s.using === 'trident' && f.st === 'rest' && f.pinned !== f.n) { f.pinned = f.n; f.t += 1; }
      if (f.kind === 'kettle' && s.using === 'harpoon' && f.st === 'boil') { f.st = 'rest'; f.t = 2.6; s.events.push({ e: 'plug', x: f.x, y: f.y }); }
    }
    if (f.sc) alarm(s, f.sc, s.p.x, s.p.y);
    if (tough && f.kind === 'widow' && f.wisps && f.wisps.length) { f.wisps = []; f.st = 'rest'; f.t = 2.4; f.vx = f.vy = 0; s.events.push({ e: 'caught', x: f.x, y: f.y }); }
    const k = F.mini !== undefined ? 0 : (F.r > 18 ? 90 : 190) * (trident ? 2.4 : 1);
    // The trident gets a fish off you: it breaks an attack, but not twice in a row.
    if (trident && F.mini === undefined && !F.blast && (f.st === 'wind' || f.st === 'lunge' || f.st === 'chase') && s.t > (f.steady || 0)) { f.st = 'rest'; f.t = 0.7; f.steady = s.t + 2.5; s.events.push({ e: 'shove', x: f.x, y: f.y }); }
    f.vx += dx / d * k; f.vy += dy / d * k;
    s.events.push(tough ? { e: 'hit', x: f.x, y: f.y, amount, hide: true, mini: true, kind: f.kind } : amount < power ? { e: 'clink', x: f.x, y: f.y, armour: f.kind } : { e: 'hit', x: f.x, y: f.y, amount });
    return f.hp > 0 ? null : slay(s, f);
  }
  function slay(s, f) { // out of health: what that means depends on the fish
    const F = FISH[f.kind];
    if (F.bones && !f.fallen) { f.fallen = true; f.hp = 1; f.st = 'bones'; f.t = 2.8; s.events.push({ e: 'rattle', x: f.x, y: f.y }); return null; }
    if (F.mini !== undefined) { fell(s, f); return null; }
    s.events.push({ e: 'kill', x: f.x, y: f.y, kind: f.kind });
    const drop = { x: f.x, y: f.y, item: { name: F.name, value: Math.round(F.value * (f.worth || 1) * s.mul.value), kg: F.kg, kind: f.kind }, t: 0 };
    s.drops.push(drop);
    if (F.splits) for (const k of [-1, 1]) { addFish(s, F.splits, f.x + k * 8, f.y); const q = s.fish[s.fish.length - 1]; q.born = s.t; q.burst = 0.5; q.vx = k * 260; q.vy = -90; }
    return drop;
  }
  // One blow to something on the sea floor. Returns its best loot if that opened it.
  function crack(s, o, power) {
    if (o.kind === 'clam' && !clamOpen(s, o)) { s.events.push({ e: 'clink', x: o.x, y: o.y, armour: 'clam' }); return null; }
    o.hp -= power; o.flash = 0.12;
    if (o.hp > 0) { s.events.push({ e: 'chip', x: o.x, y: o.y, tile: 1 }); return null; }
    s.events.push({ e: 'found', x: o.x, y: o.y, kind: o.kind });
    const loot = FINDS[o.kind].loot.map(([name, value, find, kg], i) => ({ x: o.x + i * 14, y: o.y - 6, item: { name, value, kg, find }, t: 0 }));
    s.drops.push(...loot);
    if (o.kind === 'idol') { let n = 0; for (const f of s.fish) if (FISH[f.kind].hunt && !isMini(f.kind) && !FISH[f.kind].tether && f.st !== 'bones' && Math.hypot(f.x - o.x, f.y - o.y) < 620) { f.st = 'chase'; f.t = 6; f.called = true; n++; s.events.push({ e: 'woke', x: f.x, y: f.y }); } s.events.push({ e: 'curse', x: o.x, y: o.y, n }); }
    return loot[0];
  }
  function fell(s, f) { // a guardian is beaten: the way down opens
    const F = FISH[f.kind], lock = s.locks[F.mini];
    s.feats.push({ mini: f.kind, bounty: F.bounty });
    if (lock) { for (const i of lock.bars) s.g[i] = WATER; for (const [i, v] of lock.stone) if (s.g[i] === BEDROCK) s.g[i] = v; s.locks[F.mini] = null; }
    s.bolts = [];
    s.events.push({ e: 'felled', x: f.x, y: f.y, kind: f.kind });
  }
  // True if a blade from (x0, y0) to (x1, y1) landed on it. Anywhere along the blade counts.
  function strikeBoss(s, x0, y0, x1, y1, power, spear) { const did = landBoss(s, x0, y0, x1, y1, power, spear); if (did && s.using !== 'pet') s.boss.fought = s.t; return did; } // fought: when you last hit it yourself
  function landBoss(s, x0, y0, x1, y1, power, spear) {
    const b = s.boss;
    if (b.st === 'sleep' || b.st === 'dead') return false;
    if (b.trait === 'whale') return strikeWhale(s, x0, y0, x1, y1, power, spear);
    if (b.trait === 'squid') return strikeSquid(s, x0, y0, x1, y1, power, spear);
    if (b.trait === 'kraken') return strikeKraken(s, x0, y0, x1, y1, power, spear);
    if (b.trait === 'eel') return strikeEel(s, x0, y0, x1, y1, power, spear);
    if (b.trait === 'swarm') return strikeSwarm(s, x0, y0, x1, y1, power, spear);
    if (b.trait === 'worm') {
      for (let i = 0; i <= 8; i++) {
        const x = x0 + (x1 - x0) * i / 8, y = y0 + (y1 - y0) * i / 8, at = locate(x, y), back = wrap(b.w * (b.u - at.u) + 40); // 0 at its lips
        if (Math.abs(at.off) > RING.wide + 6 || back > b.len + 40) continue;
        const front = back < 130, open = front && b.gape > 0.35;
        // Down the throat is the soft spot, and a harpoon reaches it without you having to be there.
        wound(s, b, Math.round(power * (open ? WORM.open : front ? 0.3 : 0.1)), x, y, open);
        return true;
      }
      return false;
    }
    const eye = bossEye(b), open = b.st === 'stun' && s.p.y > ARENA.y0 * T, lx = x1 - x0, ly = y1 - y0;
    const k = Math.max(0, Math.min(1, ((eye.x - x0) * lx + (eye.y - y0) * ly) / (lx * lx + ly * ly || 1)));
    const onEye = Math.hypot(x0 + lx * k - eye.x, y0 + ly * k - eye.y) < 42;
    let tx = eye.x, ty = eye.y, on = onEye;
    for (let i = 0; i <= 8 && !on; i++) {
      tx = x0 + lx * i / 8; ty = y0 + ly * i / 8;
      const tail = (tx - b.x) * -b.dir; // how far behind its middle
      on = ((tx - b.x) / (BRX + 6)) ** 2 + ((ty - b.y) / (BRY + 6)) ** 2 < 1 || (tail > 130 && tail < 232 && Math.abs(ty - b.y) < (tail - 110) * 0.55);
    }
    const m = bossMouth(b); // a spear down the throat while it is drinking makes it choke
    if (spear && b.st === 'inhale' && [0, 0.25, 0.5, 0.75, 1].some(k => Math.hypot(x0 + lx * k - m.x, y0 + ly * k - m.y) < 58)) {
      b.st = 'stun'; b.t = 0; b.rest = 2.6; wound(s, b, Math.round(power * 0.6), m.x, m.y, true); if (b.st !== 'dead') s.events.push({ e: 'cough', x: m.x, y: m.y }, { e: 'choke' }); return true;
    }
    if (!on) return false;
    if (s.using === 'trident' && open && !b.pin) { b.pin = true; b.rest = (b.rest || (b.hp < b.maxHp * 0.5 ? 2.1 : 2.6)) + 0.7; }
    wound(s, b, Math.round(power * (open ? (onEye ? 1 : 0.4) : 0.12)), tx, ty, open && onEye, !open);
    return true;
  }
  function wound(s, b, amount, x, y, crit, hide = !crit) {
    b.hp -= amount; b.flash = 0.12;
    s.events.push({ e: crit ? 'crit' : 'hit', x, y, amount, hide, worm: b.trait === 'worm' });
    if (b.hp <= 0) { b.st = 'dead'; b.t = 0; s.bolts = []; s.feats.push(b.trait === 'kraken' ? { kraken: true, bounty: b.bounty } : { deep: s.deep, bounty: b.bounty }); s.mines = []; s.fish = s.fish.filter(f => !f.called); s.events.push({ e: 'bossdead', x: b.x, y: b.y }); }
  }

  // The spear flies out on a line, then is wound back in with whatever it killed. Winding has
  // weight: the line goes slack, bites, then comes in crank by crank, slower with a heavy catch.
  // It always gets back in time to be loaded, so the reload you see is the reload there is.
  const SPEAR = 760, WIND = 400, SEAT = 0.22;
  const still = (f, t) => { const F = FISH[f.kind]; if (f.hp <= 0 || !F.hunt || F.mini !== undefined || F.blast || F.tether || !/^(idle|wind|lunge|chase|rest)$/.test(f.st)) return false; f.t = f.st === 'rest' ? Math.max(f.t, t) : t; f.st = 'rest'; f.vx *= 0.2; f.vy *= 0.2; return true; }; // an ordinary hunter stops what it is doing
  function arcs(s, f) { // the storm tip: from what it hit to its neighbours, one after another
    const done = new Set([f]); let at = f;
    for (let i = 0; i < (s.kit.storm > 1 ? 6 : 3); i++) {
      let q = null, near2 = 175; for (const o of s.fish) { const d = Math.hypot(o.x - at.x, o.y - at.y); if (!done.has(o) && d < near2 && o.hp > 0 && !o.under && !(o.out < 0.4) && o.st !== 'hide' && !FISH[o.kind].live && sees(s, at, o)) { near2 = d; q = o; } }
      if (!q) break;
      s.events.push({ e: 'leap', x: at.x, y: at.y, tx: q.x, ty: q.y }); done.add(q); strike(s, q, Math.round(s.harpoon * 0.7), true); at = q;
    }
    if (s.kit.storm > 1) for (const q of done) still(q, 1.2);
    s.fish = s.fish.filter(o => o.hp > 0);
  }
  function stepKit(s, dt) { // the two extra spears, and the trident's wave
    s.using = 'harpoon';
    s.side = s.side.filter(h => {
      if (h.back) { // wound in on its own line, with whatever it killed
        const p = s.p, dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy) || 1, go = (h.v += (Math.max(WIND, (d - 34) / Math.max(0.08, s.reload - SEAT - 0.1)) - h.v) * Math.min(1, 9 * dt)) * dt; h.t += dt; h.crank += dt * 5.5;
        if (d <= go + 34) { if (h.haul) { h.haul.netted = false; h.haul.t = 0.3; if (!s.drops.includes(h.haul)) s.drops.push(h.haul); } return false; }
        h.x += dx / d * go; h.y += dy / d * go; if (h.haul) { h.haul.x = h.x; h.haul.y = h.y; } return true;
      }
      const end = haul => { h.back = true; h.t = 0; h.v = 0; h.crank = 0; if (haul) { h.haul = haul; haul.netted = true; } return true; };
      for (let left = SPEAR * dt; left > 0; left -= 6) {
        h.x += h.dx * 6; h.y += h.dy * 6; h.gone += 6;
        const f = s.fish.find(q => near(q, h.x, h.y).gap < 5);
        if (f) { const got = strike(s, f, Math.round(s.harpoon * 0.6), true); s.fish = s.fish.filter(q => q.hp > 0); return end(got); }
        if (strikeBoss(s, h.x, h.y, h.x + h.dx, h.y + h.dy, Math.round(s.harpoon * 0.3), true) || strikeBit(s, h.x, h.y, h.x, h.y, s.harpoon * 0.5) || popMine(s, h.x, h.y, 6)) return end();
        if (solidAt(s, h.x, h.y) || h.gone >= s.range || h.y < 8) return end();
      }
      return true;
    });
    s.using = 'trident';
    s.tides = s.tides.filter(q => {
      q.gone += 430 * dt; q.x += q.ux * 430 * dt; q.y += q.uy * 430 * dt;
      for (const f of s.fish.slice()) { const dx = f.x - q.x, dy = f.y - q.y; if (q.hit.has(f) || f.under || Math.abs(dx * q.ux + dy * q.uy) > 30 || Math.abs(dx * -q.uy + dy * q.ux) > 40 + q.gone * 0.28) continue; q.hit.add(f); f.steady = 0; strike(s, f, Math.round(s.trident * 0.7), true, true); f.vx += q.ux * 260; f.vy += q.uy * 260; }
      s.fish = s.fish.filter(f => f.hp > 0); s.bolts = s.bolts.filter(b => b.rock || b.back || b.gem || Math.abs((b.x - q.x) * q.ux + (b.y - q.y) * q.uy) > 26 || Math.abs((b.x - q.x) * -q.uy + (b.y - q.y) * q.ux) > 40 + q.gone * 0.28);
      return q.gone < 250 && !solidAt(s, q.x, q.y);
    });
  }
  function stepWounds(s, dt) { // cuts from a jagged edge keep going, and a tied up fish works itself loose
    s.brace = Math.max(0, s.brace - dt);
    for (const f of s.fish) if (f.tied > 0) f.tied -= dt;
    s.bleeds = s.bleeds.filter(q => {
      const f = q.f; if (f.hp <= 0 || !s.fish.includes(f) || (q.t += dt) > 3) return false;
      if (s.kit.saw > 1 && FISH[f.kind].mini === undefined && !FISH[f.kind].tether) { const x = f.x - (f.vx || 0) * dt * 0.5, y = f.y - (f.vy || 0) * dt * 0.5; if (q === s.bleeds.find(o => o.f === f) && !solidAt(s, x, y)) { f.x = x; f.y = y; } }
      if (q.t < (q.n + 1) * 0.5) return true; q.n++;
      const tough = FISH[f.kind].mini !== undefined && f.st !== 'rest', n = Math.max(1, Math.round(q.dps * 0.5 * (tough ? (FISH[f.kind].deep ? 0.12 : 0.3) : 1)));
      if (f.st === 'bones' || f.st === 'curl') return true;
      s.events.push({ e: 'bleed', x: f.x, y: f.y, n }); f.hp -= n; if (f.hp <= 0) { slay(s, f); if (f.hp <= 0) s.fish = s.fish.filter(o => o !== f); return false; }
      return true;
    });
  }
  function fire(s) {
    const p = s.p;
    s.reload = s.slow;
    s.shot = { x: p.x + p.ax * 14, y: p.y + p.ay * 14, dx: p.ax, dy: p.ay, gone: 0, back: false, haul: null, t: 0, v: 0, sink: 0, crank: 0 };
    if (s.kit.triple) for (const a of s.kit.triple > 1 ? [-0.4, -0.2, 0.2, 0.4] : [-0.2, 0.2]) { const c = Math.cos(a), n = Math.sin(a), dx = p.ax * c - p.ay * n, dy = p.ax * n + p.ay * c; s.side.push({ x: p.x + dx * 14, y: p.y + dy * 14, dx, dy, gone: 0 }); }
    p.vx -= p.ax * 70; p.vy -= p.ay * 70;
    s.events.push({ e: 'fire', x: p.x, y: p.y });
  }
  // The net. Small fish only: not guardians, not anything rooted, and no biters bigger than a leech.
  const fits = (kind, lv) => { const F = FISH[kind]; return F.mini === undefined && !F.gold && !F.tether && lv >= (F.mesh || 0) && F.r <= GEAR.net.size[lv] && (!F.dmg || F.r < 10); };
  const CAST = 470;
  function cast(s) {
    const p = s.p; s.reload = 0;
    s.shot = { net: s.net, x: p.x + p.ax * 14, y: p.y + p.ay * 14, dx: p.ax, dy: p.ay, gone: 0, back: false, haul: null, got: [], hit: [], near: [], t: 0, v: 0, crank: 0, open: 0 };
    p.vx -= p.ax * 90; p.vy -= p.ay * 90; s.events.push({ e: 'cast', x: p.x, y: p.y });
  }
  function stepNet(s, dt) {
    const h = s.shot, p = s.p, G = GEAR.net, wide = G.wide[h.net], most = level('net', h.net) + (s.kit.winch > 1 ? 6 : 0), quick = s.kit.winch ? 2 : 1;
    h.t += dt;
    if (h.back) { // drawn shut and hauled in, slower the fuller it is
      const dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy) || 1, kg = h.got.reduce((n, q) => n + q.item.kg, 0) + (h.fry || []).length;
      h.open += (0.3 + 0.35 * Math.min(1, h.got.length / 8) - h.open) * Math.min(1, 9 * dt); h.crank += dt * 4;
      h.v += (430 * quick / (1 + kg / 40) - h.v) * Math.min(1, 6 * dt); const go = h.v * dt;
      if (d <= go + 34) { s.shot = null; s.reload = s.seat = G.seat / quick; h.got.forEach((q, i) => { q.t = 0.2 - i * Math.min(0.07, 0.8 / h.got.length); q.netted = false; q.home = true; q.many = h.got.length > 2; }); s.events.push({ e: 'netted', x: h.x, y: h.y, n: h.got.length, fry: (h.fry || []).length, worth: h.got.reduce((n, q) => n + q.item.value, 0) }); return; }
      h.x += dx / d * go; h.y += dy / d * go;
    } else for (let left = CAST * (quick > 1 ? 1.5 : 1) * (1 - 0.45 * h.gone / G.range[h.net]) * dt; left > 0 && !h.back; left -= 6) {
      h.x += h.dx * 6; h.y += h.dy * 6; h.gone += 6; h.open = Math.min(1, h.gone / 110);
      const R = 16 + (wide - 16) * h.open;
      for (const f of s.fish) {
        if (h.hit.includes(f) || near(f, h.x, h.y).gap > R || !sees(s, h, f)) continue;
        if (FISH[f.kind].mesh > h.net) { h.hit.push(f); if (!h.tore) { h.tore = true; s.events.push({ e: 'tore', x: f.x, y: f.y, name: FISH[f.kind].name, lv: FISH[f.kind].mesh }); } if (f.sc && !h.near.includes(f.sc)) h.near.push(f.sc); continue; } // through the mesh and away
        if (!fits(f.kind, h.net)) { h.hit.push(f); strike(s, f, G.nick[h.net], true); if (s.kit.snare && still(f, 3)) { f.tied = 3; s.events.push({ e: 'tied', x: f.x, y: f.y }); } continue; }
        if (h.got.length >= most) { h.back = true; break; }
        if (sparking(s, f)) { h.hit.push(f); strike(s, f, 1, true); continue; }
        const F = FISH[f.kind], q = { x: f.x, y: f.y, item: { name: F.name, value: Math.round(F.value * (f.worth || 1) * s.mul.value * (1 + G.gain[h.net] + (s.kit.silk ? 0.25 : 0))), kg: s.kit.silk > 1 ? F.kg / 2 : F.kg, kind: f.kind }, t: 0, netted: true };
        f.hp = 0; h.got.push(q); s.drops.push(q); s.events.push({ e: 'snag', x: f.x, y: f.y, n: h.got.length }); if (f.sc && !h.near.includes(f.sc)) h.near.push(f.sc);
      }
      for (const f of s.fish) if (f.wisps) { // pretend widows cannot burst in a net
        const n = f.wisps.length; f.wisps = f.wisps.filter(q => q.real || q.st === 'dash' || Math.hypot(q.x - h.x, q.y - h.y) > R + 22);
        if (f.wisps.length < n) { f.turn = Math.max(0, f.turn - n + f.wisps.length); s.events.push({ e: 'snag', x: h.x, y: h.y, n: n - f.wisps.length }); }
      }
      s.fish = s.fish.filter(f => f.hp > 0);
      if ((s.boss.trait === 'swarm' ? netSwarm(s, h, R) : strikeBoss(s, h.x, h.y, h.x + h.dx, h.y + h.dy, G.nick[h.net], true)) || popMine(s, h.x, h.y, R * 0.6) || solidAt(s, h.x, h.y) || h.gone >= G.range[h.net] || h.y < 8) h.back = true;
      if (h.back) for (const q of h.near) alarm(s, q, h.x, h.y); // the rest only bolt once it snaps shut
    }
    [...h.got, ...(h.fry || [])].forEach((q, i) => { const a = i * 2.4, r = Math.sqrt((i + 0.5) / (h.got.length + (h.fry || []).length)) * wide * h.open * 0.62, k = Math.min(1, 14 * dt); q.x += (h.x + Math.cos(a) * r - q.x) * k; q.y += (h.y + Math.sin(a) * r * 0.8 - q.y) * k; });
  }
  // Points at the thickest part of a crowd, for players without a mouse.
  function shoal(s, fx, fy) {
    const G = GEAR.net, n = Math.hypot(fx, fy) || 1, all = s.fish.filter(f => fits(f.kind, s.net) && !(f.out < 0.4) && Math.hypot(f.x - s.p.x, f.y - s.p.y) < G.range[s.net] + 30); if (s.boss.trait === 'swarm' && !/sleep|dead/.test(s.boss.st)) all.push(...s.boss.fish.filter(f => Math.hypot(f.x - s.p.x, f.y - s.p.y) < G.range[s.net] + 30)); let best = null, low = 1e9;
    for (const f of all) {
      const dx = f.x - s.p.x, dy = f.y - s.p.y, d = Math.hypot(dx, dy) || 1, off = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dy * fy) / d / n))); if (off > 0.7) continue;
      const score = off * 200 + d * 0.2 - 45 * all.filter(q => Math.hypot(q.x - f.x, q.y - f.y) < G.wide[s.net]).length;
      if (score < low && sees(s, s.p, f)) { low = score; best = f; }
    }
    return best;
  }

  // Loot lying around that the harpoon can fetch: not what you dropped, not what won't fit.
  const loose = (s, d) => !d.left && !d.netted && Math.hypot(d.x - s.p.x, d.y - s.p.y) > 60 && !!room(s, d.item);
  // Where to point to hit something that is swimming: ahead of it, by the spear's travel time.
  function lead(s, f) {
    const d = Math.hypot(f.x - s.p.x, f.y - s.p.y) / SPEAR;
    return [f.x + (f.vx || 0) * d - s.p.x, f.y + (f.vy || 0) * d - s.p.y];
  }
  // What a spear fired the way you are facing should go for: the best lined up target, with
  // closeness only breaking near ties. null if nothing is roughly ahead.
  function target(s, fx, fy) {
    const n = Math.hypot(fx, fy) || 1, b = s.boss;
    if (b.trait === 'worm' && b.st !== 'sleep' && b.st !== 'dead') { const m = bossEye(b); if (Math.hypot(m.x - s.p.x, m.y - s.p.y) < s.range + 50 && sees(s, s.p, m)) return m; }
    let best = null, low = 1e9;
    const all = [...s.fish.filter(f => !f.under), ...s.fish.flatMap(bits), ...s.finds.filter(o => o.kind !== 'clam' || clamOpen(s, o))];
    if (b.trait === 'squid') { for (const a of b.arms) if (a.st === 'stuck') all.push(a); } // the only part a spear can hurt
    else if (b.trait === 'kraken') all.push(...soft(s, b));
    else if (b.trait === 'eel') all.push(...organs(b));
    else if (b.trait === 'swarm') { if (b.st !== 'sleep' && b.st !== 'dead') all.push(...(b.mind ? [b.mind] : b.fish)); }
    else if (b.trait === 'whale' && b.in && knots(b).length) all.push(...knots(b));
    else if (b.trait === 'whale' ? b.in || b.raw > 0 : b.st !== 'sleep' && b.st !== 'dead') all.push(bossEye(b));
    all.push(...s.drops.filter(d => loose(s, d)));
    for (const f of all) {
      const dx = f.x - s.p.x, dy = f.y - s.p.y, d = Math.hypot(dx, dy) || 1;
      if (d > s.range) continue;
      const off = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dy * fy) / d / n)));
      if (off > 0.7) continue;
      const score = off * 300 + d * 0.25;
      if (score < low && sees(s, s.p, f)) { low = score; best = f; }
    }
    return best;
  }
  function stepShot(s, dt) {
    const h = s.shot, p = s.p; s.using = h.net ? 'net' : 'harpoon';
    if (h.net) return stepNet(s, dt);
    (h.strung || []).forEach((q, i, all) => { const k = 16 * (all.length - i); q.x = h.x - h.dx * k; q.y = h.y - h.dy * k; }); // threaded along the line, the first one last
    if (h.back) {
      const dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy) || 1, was = Math.floor(h.crank);
      h.t += dt;
      if (h.t > 0.1) {
        const easy = WIND / (1 + (h.haul ? h.haul.item.kg : 0) / 14), due = (d - 34) / Math.max(0.08, s.reload - SEAT - 0.1);
        h.crank += dt * 5.5;
        h.v += (Math.max(easy, due) - h.v) * Math.min(1, 9 * dt);
        if (Math.floor(h.crank) > was) s.events.push({ e: 'crank', x: h.x, y: h.y });
      }
      h.sink += ((d > 90 ? 34 : 0) - h.sink) * Math.min(1, 5 * dt); // hangs a little on a long line
      const go = h.v * (1 + 0.45 * Math.sin(h.crank * 6.283)) * dt;
      if (d <= go + 34) { for (const q of h.strung || []) { q.netted = false; q.t = 0.2; q.home = true; } s.shot = null; s.reload = s.seat = Math.max(s.reload, SEAT); s.events.push({ e: 'dock', x: h.x, y: h.y }); }
      else { h.x += dx / d * go; h.y += dy / d * go + h.sink * dt; }
      if (h.haul) { h.haul.x = h.x; h.haul.y = h.y; if (!s.shot) h.haul.t = Math.max(h.haul.t, 0.3); }
      return;
    }
    const power = Math.round(s.harpoon * (s.kit.heavy ? 1.7 : 1));
    for (let left = SPEAR * dt; left > 0 && !h.back; left -= 6) { // short hops, so nothing is skipped over
      h.x += h.dx * 6; h.y += h.dy * 6; h.gone += 6;
      const f = s.fish.find(q => !(h.past && (h.past.includes(q) || s.t - (q.born ?? -9) < 0.25)) && near(q, h.x, h.y).gap < 5);
      const shy = s.fish.find(q => FISH[q.kind].dodge && s.t > (q.wary || 0) && Math.hypot(q.x - h.x, q.y - h.y) < 62 && h.gone > 40);
      if (shy) { const k = (shy.y - h.y) * h.dx - (shy.x - h.x) * h.dy < 0 ? -1 : 1; shy.wary = s.t + 4; shy.burst = 0.35; shy.vx = -h.dy * k * 520; shy.vy = h.dx * k * 520; s.events.push({ e: 'dodge', x: shy.x, y: shy.y }); }
      if (f && f !== shy) {
        const got = strike(s, f, power, true); if (f.hp <= 0) s.fish = s.fish.filter(q => q !== f);
        if (s.kit.heavy > 1 && (h.past || []).length < s.kit.heavy - 1 && FISH[f.kind].mini === undefined) { (h.past = h.past || []).push(f); if (got) { got.netted = true; (h.strung = h.strung || []).push(got); } } // on through
        else { h.haul = got; h.back = true; if (s.kit.storm) arcs(s, f); }
      }
      else if (strikeBoss(s, h.x, h.y, h.x + h.dx * (s.boss.st === 'stun' ? 45 : 1), h.y + h.dy * (s.boss.st === 'stun' ? 45 : 1), power, true)) h.back = true;
      else if (popMine(s, h.x, h.y, 6) || strikeBit(s, h.x, h.y, h.x, h.y, power)) h.back = true;
      else {
        const o = s.finds.find(q => Math.hypot(q.x - h.x, q.y - h.y) < 17);
        const d = !o && s.drops.find(q => Math.hypot(q.x - h.x, q.y - h.y) < 16 && loose(s, q));
        if (d) { h.haul = d; h.back = true; s.events.push({ e: 'grab', x: d.x, y: d.y }); }
        if (o) { h.haul = crack(s, o, s.harpoon); h.back = true; s.finds = s.finds.filter(q => q.hp > 0); }
      }
      if (h.back) break;
      if (solidAt(s, h.x, h.y)) { h.back = true; s.events.push({ e: 'clink', x: h.x, y: h.y }); }
      else if (h.gone >= s.range || h.y < 8) h.back = true;
    }
  }

  // Is there something for the knife right in front of him: rock, ore, or a find he can reach? Whatever he is
  // holding, that is a job for the knife. Not while something is after him, or a fish is in the way.
  function atRock(s, ax, ay) {
    const p = s.p, n = Math.hypot(ax, ay) || 1, b = s.boss; ax /= n; ay /= n;
    if (b.st === 'stone') return [14, 24, 36].some(r => hide(b, p.x + ax * r, p.y + ay * r).gap < 5);
    if (b.st !== 'sleep' && b.st !== 'dead') return false;
    for (const f of s.fish) {
      const q = near(f, p.x, p.y), dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (q.gap < 12 || q.gap < 60 && (dx * ax + dy * ay) / d > 0.5 || (f.st === 'chase' || f.st === 'wind' || f.st === 'lunge') && d < 220 && sees(s, p, f)) return false;
    }
    if (s.finds.some(o => { const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy) || 1; return d < 58 && ((dx * ax + dy * ay) / d > 0.5 || d < 22); })) return true;
    for (const r of [14, 24, 36]) {
      const x = Math.floor((p.x + ax * r) / T), y = Math.floor((p.y + ay * r) / T);
      if (x < 0 || x >= W || y < 0 || y >= H) return false;
      const v = s.g[idx(x, y)]; if (v) return v !== BEDROCK && v !== GATE;
    }
    return false;
  }
  function stab(s, plain) { // plain: he is holding the knife, even if he owns a trident
    s.bit = false; const p = s.p, reach = 46, tri = s.trident > 0 && !plain, long = tri ? 74 : s.kit.sword ? 76 : 50, bonus = tri ? s.trident : 0, edge = tri ? 1 : s.kit.sword ? 1.4 : s.kit.fang > 1 && ++s.cuts % 4 === 0 ? 2 : 1, power = Math.round((s.knife + bonus) * edge), was = s.fish.length;
    s.using = tri ? 'trident' : 'knife'; p.cd = s.kit.fang && !tri ? 0.16 : 0.32; p.tool = tri ? 'trident' : 'knife';
    s.events.push({ e: 'stab', x: p.x, y: p.y });
    let hit = false;
    for (const f of s.fish) {
      const n = near(f, p.x, p.y), dx = n.x - p.x, dy = n.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (n.gap > long || ((dx * p.ax + dy * p.ay) / d < 0.5 && n.gap > 12)) continue;
      hit = true;
      strike(s, f, power, false, tri); if (s.kit.saw && !tri && f.hp > 0) s.bleeds.push({ f, dps: power * 0.3, t: 0, n: 0 });
    }
    s.fish = s.fish.filter(f => f.hp > 0);
    if (strikeBit(s, p.x, p.y, p.x + p.ax * long, p.y + p.ay * long, power)) hit = true;
    for (const q of s.bolts) if (q.seek && Math.hypot(q.x - p.x, q.y - p.y) < long + 10 && (q.x - p.x) * p.ax + (q.y - p.y) * p.ay > -12) { q.t = 99; hit = true; s.events.push({ e: 'swat', x: q.x, y: q.y }); } // a blade bursts these
    if (s.kit.sword > 1 && !tri) s.bolts = s.bolts.filter(q => { const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1; if (q.rock || q.back || q.from || q.wait > 0 || d > long + q.r || (dx * p.ax + dy * p.ay) / d < 0.35) return true; hit = true; s.events.push({ e: 'swat', x: q.x, y: q.y }); return false; });
    for (const q of s.bolts) { // swat a shot straight back where it came from
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1; if (!q.from || q.back || d > long + (q.gem ? 30 : 8) || (dx * p.ax + dy * p.ay) / d < 0.35) continue;
      const ex = q.from.x - q.x, ey = q.from.y - q.y, e = Math.hypot(ex, ey) || 1; q.back = true; q.vx = ex / e * 430; q.vy = ey / e * 430; q.grav = 0; hit = true; s.events.push({ e: 'swat', x: q.x, y: q.y });
    }
    if (strikeBoss(s, p.x, p.y, p.x + p.ax * long, p.y + p.ay * long, Math.round((s.knife + bonus / 2) * edge * (s.kit.saw && !tri ? 1.8 : 1))) || popMine(s, p.x + p.ax * 36, p.y + p.ay * 36, 26)) hit = true; // too thick skinned for the full bonus
    if (hit && tri && p.tool === 'trident') p.cd = 0.42;
    if (tri && s.kit.guard) s.brace = 3;
    if (tri && s.kit.leech && hit) { if (s.hp < s.maxHp && (!s.lair || s.bit)) { const n = Math.max(1, Math.round(s.maxHp * (s.lair ? 0.004 : 0.015))); s.hp = Math.min(s.maxHp, s.hp + n); s.events.push({ e: 'sip', x: p.x, y: p.y, n }); } if (s.kit.leech > 1) s.air = Math.min(s.maxAir, s.air + 4 * (was - s.fish.length)); }
    if (tri && s.kit.tide && (hit || s.fish.some(f => FISH[f.kind].hunt && Math.hypot(f.x - p.x, f.y - p.y) < 260)) && ++s.beat % (s.kit.tide > 1 ? 2 : 3) === 0) { s.tides.push({ x: p.x, y: p.y, ux: p.ax, uy: p.ay, gone: 0, hit: new Set() }); s.events.push({ e: 'tide', x: p.x, y: p.y }); }

    // Digging and opening things is still the knife's job, so he pulls it out by himself.
    if (!hit) for (const o of s.finds) {
      const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (d > reach + 12 || ((dx * p.ax + dy * p.ay) / d < 0.5 && d > 22)) continue;
      hit = true; p.tool = 'knife';
      crack(s, o, s.knife);
      break;
    }
    s.finds = s.finds.filter(o => o.hp > 0);

    if (!hit) for (const r of [14, 24, 36]) {
      const x = Math.floor((p.x + p.ax * r) / T), y = Math.floor((p.y + p.ay * r) / T);
      if (x < 0 || x >= W || y < 0 || y >= H) break;
      const i = idx(x, y), v = s.g[i];
      if (!v) continue;
      p.tool = 'knife';
      const cx = (x + 0.5) * T, cy = (y + 0.5) * T, ore = v >= 2 && v <= 6 ? v - 2 : -1;
      if (v === BEDROCK || v === GATE) s.events.push({ e: 'clink', x: cx, y: cy, gate: v === GATE });
      else if (ore > s.knifeLv) s.events.push({ e: 'clink', x: cx, y: cy, need: ore });
      else {
        const full = ore >= 0 ? ORES[ore].hp : ZONES[zoneAt(y)].rockHp;
        const left = (s.dmg.has(i) ? s.dmg.get(i) : full) - s.knife;
        if (left > 0) { s.dmg.set(i, left); s.events.push({ e: 'chip', x: cx, y: cy, tile: v }); }
        else {
          s.g[i] = WATER; s.dmg.delete(i);
          s.events.push({ e: 'break', x: cx, y: cy, tile: v, tx: x, ty: y });
          if (ore >= 0) s.drops.push({ x: cx, y: cy, item: { name: ORES[ore].name, value: Math.round(ORES[ore].value * s.mul.value), kg: ORES[ore].kg, ore }, t: 0 });
        }
      }
      break;
    }
    if (hit) { const k = s.kit.fang && !tri ? 40 : 90; p.vx -= p.ax * k; p.vy -= p.ay * k; } // the shove that helps you back off
  }

  // Shots in the water: slow enough to swim between, gone when they hit rock.
  function bolt(s, x, y, a, v, dmg, by) { s.bolts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 9, dmg, by, t: 0 }); }
  function fan(s, x, y, n, spread, v, dmg, by, rock) {
    const a = Math.atan2(s.p.y - y, s.p.x - x);
    for (let i = 0; i < n; i++) bolt(s, x, y, a + (i - (n - 1) / 2) * spread, v, dmg, by);
    if (rock) for (const q of s.bolts.slice(-n)) { q.rock = true; q.seed = s.R(); q.r = 11; }
    s.events.push({ e: 'spit', x, y });
  }
  function stepBolts(s, dt) {
    s.using = null;
    s.bolts = s.bolts.filter(b => {
      b.t += dt; if (b.wait > 0) { b.wait -= dt; return true; } if (b.wait !== undefined) b.vy = Math.min(430, b.vy + 520 * dt); // loosened from the roof: trembles, then drops
      if (b.grav) b.vy += b.grav * dt;
      if (b.seek) { const v = Math.hypot(b.vx, b.vy), a = Math.atan2(b.vy, b.vx), q = angle(Math.atan2(s.p.y - b.y, s.p.x - b.x) - a), k = a + Math.max(-b.seek * dt, Math.min(b.seek * dt, q)); b.vx = Math.cos(k) * v; b.vy = Math.sin(k) * v; }
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.back && b.from.kind === 'mirror' && near(b.from, b.x, b.y).gap < b.r + 8) { splinter(s, b.from); return false; }
      if (b.back) { const q = s.fish.find(f => !isMini(f.kind) && near(f, b.x, b.y).gap < b.r); if (q) { strike(s, q, 110, true); if (q.hp <= 0) q.gone = true; return false; } }
      if (b.t > 5 || solidAt(s, b.x, b.y)) { if (b.rock) s.events.push({ e: 'crunch', x: b.x, y: b.y, rock: true }); return false; }
      if (b.back || Math.hypot(b.x - s.p.x, b.y - s.p.y) > b.r + YOU) return true;
      hurt(s, b.dmg, b.x, b.y, b.by); return false;
    });
  }

  function stepMini(s, f, dt) {
    const F = FISH[f.kind], p = s.p, r = f.room, dx = p.x - f.x, dy = p.y - f.y, d = Math.hypot(dx, dy) || 1, angry = f.hp < f.max * 0.5;
    const go = (st, t) => { f.st = st; f.t = t; };
    f.t -= dt; f.flash = Math.max(0, f.flash - dt);
    const inside = p.x > r.x0 - 10 && p.x < r.x1 + 10 && p.y > r.y0 && p.y < r.y1 + 20;
    if (f.st === 'sleep') { if (inside) { go('wake', 1.2); s.events.push({ e: 'mini', x: f.x, y: f.y, kind: f.kind }); } return; }
    if (Math.hypot(p.x - f.hx, p.y - f.hy) > 620) { Object.assign(f, { x: f.hx, y: f.hy, vx: 0, vy: 0, hp: f.max, st: 'sleep', n: 0 }); s.bolts = []; return; } // you left: it heals
    const ease = (vx, vy, k) => { f.vx += (vx - f.vx) * Math.min(1, k * dt); f.vy += (vy - f.vy) * Math.min(1, k * dt); };
    const mx = f.kind === 'pincher' ? 66 : 62, floor = r.y1 - (f.kind === 'pincher' ? 34 : f.kind === 'zap' ? 100 : 40);
    if (f.kind === 'pincher') { // stalks along the floor, crouches, leaps on you, lands dizzy
      f.vy += 640 * dt;
      if (f.st === 'wake') { f.vx = 0; if (f.t <= 0) go('walk', 1); }
      else if (f.st === 'walk') { f.vx = Math.sign(dx) * 80; if (f.t <= 0) { go('wind', angry ? 0.5 : 0.7); s.events.push({ e: 'wind', x: f.x, y: f.y }); } }
      else if (f.st === 'wind') { f.vx = 0; if (f.t <= 0) { go('lunge', 3); f.vx = Math.max(-430, Math.min(430, dx * 1.2)); f.vy = -Math.min(560, 340 + Math.max(0, -dy) * 1.1); } }
      else if (f.st === 'rest') { f.vx = 0; if (f.t <= 0) go('walk', angry ? 0.7 : 1.3); }
    } else if (f.kind === 'zap') { // keeps away and fills the water with sparks: weave through, then strike while she is spent
      if (f.st === 'wake' || f.st === 'drift') {
        const k = d < 210 ? -90 : d > 300 ? 60 : 0; ease(dx / d * k + Math.cos(s.t * 1.1) * 50, dy / d * k + Math.sin(s.t * 1.7) * 40, 3);
        if (f.t <= 0) { go('wind', 0.8); s.events.push({ e: 'wind', x: f.x, y: f.y }); }
      } else if (f.st === 'wind') { ease(0, 0, 5); if (f.t <= 0) { f.n++; f.left = f.n % 2 ? (angry ? 4 : 3) : (angry ? 3 : 2); go('volley', 0); } }
      else if (f.st === 'volley') {
        ease(0, 0, 5);
        if (f.t <= 0 && f.left > 0) {
          f.left--; f.t = f.n % 2 ? 0.55 : 0.85;
          if (f.n % 2) fan(s, f.x, f.y, 5, 0.34, 190, F.dmg, F.name);
          else { const a = s.R() * 6.28; for (let i = 0; i < 12; i++) bolt(s, f.x, f.y, a + i * 0.5236, 140, F.dmg, F.name); s.events.push({ e: 'spit', x: f.x, y: f.y }); }
        } else if (f.t <= 0) go('rest', 2.5);
      } else if (f.st === 'rest') { ease(0, 26, 3); if (f.t <= 0) go('drift', angry ? 0.8 : 1.5); }
    } else { // Long Tom circles, then dashes two or three times and has to catch his breath
      if (f.st === 'wake' || f.st === 'circle') {
        const a = Math.atan2(-dy, -dx) + 0.7; ease(p.x + Math.cos(a) * 200 - f.x, (p.y + Math.sin(a) * 130 - f.y), 4);
        if (f.t <= 0) { f.n = 0; go('wind', 0.6); s.events.push({ e: 'wind', x: f.x, y: f.y }); }
      } else if (f.st === 'wind') { ease(-dx / d * 40, -dy / d * 40, 6); if (f.t <= 0) { go('lunge', 0.55); f.vx = dx / d * 460; f.vy = dy / d * 460; } }
      else if (f.st === 'lunge') { if (f.t <= 0) { f.n++; if (f.n < (angry ? 3 : 2)) { go('wind', 0.5); s.events.push({ e: 'wind', x: f.x, y: f.y }); } else go('rest', 2.3); } }
      else if (f.st === 'rest') { ease(0, 14, 3); if (f.t <= 0) go('circle', angry ? 0.8 : 1.4); }
    }
    f.x += f.vx * dt; f.y += f.vy * dt;
    if (f.x < r.x0 + mx) { f.x = r.x0 + mx; f.vx = 0; } if (f.x > r.x1 - mx) { f.x = r.x1 - mx; f.vx = 0; }
    if (f.y < r.y0 + 44) { f.y = r.y0 + 44; f.vy = Math.max(0, f.vy); }
    if (f.y >= floor) { f.y = floor; f.vy = Math.min(0, f.vy); if (f.kind === 'pincher' && f.st === 'lunge' && f.t < 2.9) { go('rest', angry ? 1.6 : 1.9); s.events.push({ e: 'land', x: f.x, y: f.y + 30 }); } }
    if (f.st !== 'rest' && (f.st !== 'lunge' || Math.abs(f.vx) < 20) || !f.vx) f.dir = dx > 0 ? 1 : -1; else f.dir = f.vx > 0 ? 1 : -1;
    if (f.st === 'lunge' ? touches(s, f, f.kind === 'tom') : f.kind === 'zap' && f.st !== 'rest' && f.st !== 'wake' && touches(s, f)) hurt(s, F.dmg, f.x, f.y, F.name);
  }

  // ---- the guardians further down. Each asks for something different, and none is hurt much until you have done it.
  const PERCH = { bertha: 42, kettle: 58, thorn: 46 }; // how far off the floor each one sits
  const JET = { n: 4, long: 430, wide: 13 }, HEAD = 260;
  // The parts of a guardian you can hit that are not its body: pretend widows, and Mother Thorn's heads.
  function bits(f) { return f.wisps ? f.wisps.filter(q => !q.real) : f.heads ? f.heads.filter(q => q.st !== 'cut') : []; }
  function strikeBit(s, x0, y0, x1, y1, power) {
    for (const f of s.fish) for (const q of bits(f)) for (let i = 0; i <= 6; i++) {
      if (Math.hypot(x0 + (x1 - x0) * i / 6 - q.x, y0 + (y1 - y0) * i / 6 - q.y) > (f.wisps ? 30 : 27)) continue;
      if (f.wisps) { f.wisps = f.wisps.filter(o => o !== q); if (f.turn > 0) f.turn--; for (let k = 0; k < 7; k++) bolt(s, q.x, q.y, k * 0.8976, 165, 18, FISH.widow.name); s.events.push({ e: 'fake', x: q.x, y: q.y }); return true; }
      power = Math.round(power); q.hp -= power; q.flash = 0.1; s.events.push({ e: 'hit', x: q.x, y: q.y, amount: power });
      if (q.hp <= 0) {
        q.st = 'cut'; const left = bits(f).length; f.hp = Math.max(1, f.hp - Math.round(f.max * 0.04)); s.events.push({ e: 'cut', x: q.x, y: q.y, left });
        if (!left) { f.st = 'rest'; f.t = 4.2; s.events.push({ e: 'bloom', x: f.x, y: f.y }); }
      }
      return true;
    }
    return false;
  }
  function splinter(s, f) { // its own crystal, straight back at it
    if (f.st === 'rest') return;
    f.cracks++; f.flash = 0.12; const need = f.hp < f.max * 0.5 ? 3 : 2, left = need - f.cracks; s.events.push({ e: 'chink', x: f.x, y: f.y, left });
    if (left <= 0) { f.cracks = 0; f.lane = null; f.st = 'rest'; f.t = 3.4; f.vx = f.vy = 0; s.bolts = s.bolts.filter(b => b.from !== f || b.back); }
  }
  const jets = f => Array.from({ length: JET.n }, (_, i) => { const a = f.spin + i / JET.n * 6.2832; return { x: f.x + Math.cos(a) * 46, y: f.y + Math.sin(a) * 46, ux: Math.cos(a), uy: Math.sin(a) }; });
  const lie = f => Object.assign(f, { under: false, wisps: null, heads: null, lane: null, cracks: 0, spin: 0, n: 0, turn: 0, lob: 1 });
  function stepWarden(s, f, dt) {
    const F = FISH[f.kind], p = s.p, r = f.room, dx = p.x - f.x, dy = p.y - f.y, d = Math.hypot(dx, dy) || 1, angry = f.hp < f.max * 0.5, k0 = f.kind, low = r.y1;
    const go = (st, t) => { f.st = st; f.t = t; }, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), say = (e, x = f.x, y = f.y, more) => s.events.push({ e, x, y, ...more });
    f.t -= dt; f.flash = Math.max(0, f.flash - dt);
    if (f.st === 'sleep') { if (p.x > r.x0 - 10 && p.x < r.x1 + 10 && p.y > r.y0 && p.y < r.y1 + 20) { lie(f); go('wake', 1.3); say('mini', f.x, f.y, { kind: k0 }); } return; }
    if (Math.hypot(p.x - f.hx, p.y - f.hy) > 700) { lie(f); Object.assign(f, { x: f.hx, y: f.hy, vx: 0, vy: 0, hp: f.max, st: 'sleep' }); s.bolts = []; return; }
    const ease = (vx, vy, k) => { f.vx += (vx - f.vx) * Math.min(1, k * dt); f.vy += (vy - f.vy) * Math.min(1, k * dt); }, X = m => clamp(f.x, r.x0 + m, r.x1 - m);
    f.dir = Math.abs(dx) > 12 && f.st !== 'lunge' && f.st !== 'rest' ? (dx > 0 ? 1 : -1) : f.dir;

    if (k0 === 'bertha') { // digs under you and comes up through the floor. Miss, and she lands on her back
      if (f.st === 'wake') { if (f.t <= 0) { f.n = 0; go('dive', 0.5); say('burrow', f.x, low); } }
      else if (f.st === 'dive') { f.vx = 0; f.vy = 320; if (f.t <= 0) { f.under = true; go('dig', angry ? 0.75 : 1.1); } }
      else if (f.st === 'dig') { f.y = low + 90; f.vy = 0; f.vx = clamp((p.x + p.vx * 0.2 - f.x) * 6, -320, 320); if (f.t <= 0) { f.vx = 0; go('brace', angry ? 0.55 : 0.7); say('rumble', f.x, low); } }
      else if (f.st === 'brace') { f.vx = 0; if (f.t <= 0) { f.under = false; go('lunge', 4); f.vx = clamp(dx * 1.1, -170, 170); f.vy = -Math.min(760, Math.sqrt(1500 * Math.max(170, low + 90 - Math.max(r.y0 + 40, p.y - 20)))); say('breach', f.x, low); for (const a of [-2.5, -2, -1.14, -0.64]) { bolt(s, f.x, low - 24, a, 320, 14, F.name); const q = s.bolts[s.bolts.length - 1]; q.grav = 430; q.rock = true; q.seed = s.R(); } } }
      else if (f.st === 'lunge') { f.vy += 750 * dt; if (touches(s, f)) hurt(s, F.dmg, f.x, f.y, F.name); if (f.vy > 0 && f.y > low - 42) { f.y = low - 42; f.vy = 0; f.n++; say('land', f.x, low); if (f.n < (angry ? 3 : 2)) go('dive', 0.5); else go('rest', 2.5); } }
      else if (f.st === 'rest') { f.vx = f.vy = 0; if (f.t <= 0) { f.n = 0; go('dive', 0.5); say('burrow', f.x, low); } }
      if (f.st === 'dive' && f.t > 0.42) f.vy = -60;
      f.x += f.vx * dt; f.y += f.vy * dt; f.x = X(60);
    } else if (k0 === 'kettle') { // four jets of steam that sweep round. Swim with them until it boils dry
      f.y = low - PERCH.kettle;
      if (f.st === 'wake' || f.st === 'walk') {
        f.vx = f.st === 'walk' ? clamp(dx, -95, 95) : 0; f.lob -= dt;
        if (f.st === 'walk' && f.lob <= 0) { f.lob = angry ? 0.6 : 0.85; s.bolts.push({ x: f.x, y: f.y - 60, vx: clamp(dx / 1.2, -300, 300), vy: -260 + clamp(dy * 0.6, -170, 40), r: 10, dmg: 16, by: F.name, t: 0, grav: 430 }); say('spit', f.x, f.y - 60); }
        if (f.t <= 0) { if (f.st === 'wake') go('walk', 2.2); else { f.vx = 0; f.spin = Math.atan2(dy, dx) + 0.785; f.twist = s.R() < 0.5 ? 1 : -1; go('boil', 1.05); say('charge'); } }
      } else if (f.st === 'boil') { f.vx = 0; if (f.t <= 0) { go('steam', angry ? 5.4 : 4.4); f.n = 0; say('geyser'); } }
      else if (f.st === 'steam') {
        f.vx = 0; if (angry && !f.n && f.t < 2.7) { f.n = 1; f.twist = -f.twist; say('hiss'); }
        f.spin += f.twist * (angry ? 0.72 : 0.6) * dt;
        for (const j of jets(f)) { const u = clamp((p.x - j.x) * j.ux + (p.y - j.y) * j.uy, 0, JET.long); if (Math.hypot(j.x + j.ux * u - p.x, j.y + j.uy * u - p.y) < JET.wide + YOU - 3) hurt(s, F.dmg, j.x, j.y, F.name); }
        if (f.t <= 0) { go('rest', 3); say('cough'); }
      } else if (f.st === 'rest') { f.vx = 0; if (f.t <= 0) go('walk', angry ? 1.4 : 2); }
      f.x += f.vx * dt; f.x = X(70); if (f.st !== 'rest' && f.st !== 'wake' && touches(s, f)) hurt(s, 18, f.x, f.y, F.name); // hot iron
    } else if (k0 === 'widow') { // many of her, and one is real. Only the real one breathes
      const cx = clamp(p.x, r.x0 + 215, r.x1 - 215), cy = clamp(p.y, r.y0 + 130, r.y1 - 130), at = q => ({ x: clamp(f.cx + Math.cos(q.a) * 230, r.x0 + 34, r.x1 - 34), y: clamp(f.cy + Math.sin(q.a) * 140, r.y0 + 34, r.y1 - 34) });
      const split = () => { const n = angry ? 5 : 4, me = Math.floor(s.R() * n), a = s.R() * 6.28; f.cx = cx; f.cy = cy; f.wisps = Array.from({ length: n }, (_, i) => ({ a: a + i / n * 6.2832, real: i === me, x: f.x, y: f.y, dir: 1, st: 'orbit', t: 0 })); f.turn = 0; go('haunt', 1.7); say('veil'); };
      if (f.st === 'wake') { f.x = f.hx; if (f.t <= 0) split(); }
      else if (f.st === 'rest') { f.y += 16 * dt; if (f.t <= 0) split(); }
      else {
        f.cx += (cx - f.cx) * Math.min(1, 0.9 * dt); f.cy += (cy - f.cy) * Math.min(1, 0.9 * dt);
        if (f.st === 'haunt' && f.t <= 0) { const q = f.wisps[f.turn]; if (!q) split(); else { q.st = 'aim'; q.t = 0; go('hunt', 9); say('wind', q.x, q.y); } }
        for (const q of f.wisps) {
          q.t += dt; q.a += 0.42 * dt; const o = at(q), k = Math.min(1, 5 * dt);
          if (q.st === 'orbit') { q.x += (o.x - q.x) * k; q.y += (o.y - q.y) * k; q.dir = p.x > q.x ? 1 : -1; }
          else if (q.st === 'aim') { const X1 = p.x - q.x, Y1 = p.y - q.y, l = Math.hypot(X1, Y1) || 1; if (q.t < 0.35) { q.ux = X1 / l; q.uy = Y1 / l; q.dir = X1 > 0 ? 1 : -1; } if (q.t > 0.75) { q.st = 'dash'; q.t = 0; say('dart', q.x, q.y); } }
          else { q.x += q.ux * 640 * dt; q.y += q.uy * 640 * dt; if (Math.hypot(q.x - p.x, q.y - p.y) < 22 + YOU) hurt(s, F.dmg, q.x, q.y, F.name); if (q.t > 0.62 || q.x < r.x0 + 20 || q.x > r.x1 - 20 || q.y < r.y0 + 20 || q.y > r.y1 - 20) { q.st = 'orbit'; q.a = Math.atan2((q.y - f.cy) / 140, (q.x - f.cx) / 230); f.turn++; go('haunt', angry ? 0.3 : 0.55); } }
        }
        const me = f.wisps.find(q => q.real); if (me) { f.x = me.x; f.y = me.y; f.dir = me.dir; }
      }
    } else if (k0 === 'mirror') { // throws crystal at you. Knock it back
      if (f.st === 'wake') { ease(0, 0, 4); if (f.t <= 0) go('drift', 0.6); }
      else if (f.st === 'drift') { const k = d < 250 ? -130 : d > 330 ? 120 : 0; ease(dx / d * k + Math.cos(s.t * 1.3) * 45, dy / d * k + Math.sin(s.t * 1.9) * 45, 3); if (f.t <= 0) { f.turn = angry ? 4 : 3; go('volley', 0.5); say('wind'); } }
      else if (f.st === 'volley') {
        ease(0, 0, 5);
        if (f.t <= 0 && f.turn > 0) { f.turn--; f.t = angry ? 0.8 : 0.95; bolt(s, f.x + f.dir * 40, f.y, Math.atan2(p.y - f.y, p.x - f.x - f.dir * 40), 235, 22, F.name); Object.assign(s.bolts[s.bolts.length - 1], { r: 13, gem: true, from: f, seed: s.R() }); say('spit', f.x + f.dir * 40, f.y); }
        else if (f.t <= 0) { go('aim', 0.95); say('growl'); }
      } else if (f.st === 'aim') { ease(0, 0, 6); if (f.t > 0.5 || !f.lane) f.lane = { x: f.x, y: f.y, ux: dx / d, uy: dy / d, half: 34, len: 700, k: 0 }; Object.assign(f.lane, { x: f.x, y: f.y, k: 1 - f.t / 0.95 }); if (f.t <= 0) { f.vx = f.lane.ux * 680; f.vy = f.lane.uy * 680; f.dir = f.vx > 0 ? 1 : -1; f.lane = null; go('lunge', 0.8); say('jet'); } }
      else if (f.st === 'lunge') { if (touches(s, f)) hurt(s, F.dmg, f.x, f.y, F.name); if (f.t <= 0) go('drift', angry ? 0.5 : 0.9); }
      else if (f.st === 'rest') { ease(0, 20, 4); if (f.t <= 0) go('drift', 0.8); }
      f.x += f.vx * dt; f.y += f.vy * dt; const x = X(56), y = clamp(f.y, r.y0 + 40, low - 40); if (f.st === 'lunge' && (x !== f.x || y !== f.y)) { f.vx = f.vy = 0; f.t = Math.min(f.t, 0.1); say('land', x, y); } f.x = x; f.y = y;
    } else { // Mother Thorn never moves. Her heads do: dodge one, and it is stuck where it bit
      f.x = f.hx; f.y = low - PERCH.thorn; f.vx = f.vy = 0;
      const home = i => ({ x: f.x + (i - 1) * 120 + Math.sin(s.t * 1.2 + i * 2) * 16, y: f.y - 150 - (i === 1 ? 45 : 0) + Math.cos(s.t * 1.5 + i * 2) * 14 }), grow = () => { f.heads = [0, 1, 2].map(i => ({ i, x: f.x, y: f.y - 20, st: 'sway', t: 0, hp: HEAD, dir: 1, flash: 0 })); f.lob = 1.4; };
      if (f.st === 'wake') { if (f.t <= 0) { grow(); go('fight', 0); } }
      else if (f.st === 'rest') { if (f.t <= 0) { grow(); go('fight', 0); say('growl'); } }
      else {
        f.lob -= dt; const up = f.heads.filter(q => q.st === 'sway');
        if (f.lob <= 0 && up.length) { const q = up[Math.floor(s.R() * up.length)]; q.st = 'rear'; q.t = 0; f.lob = angry ? 0.75 : 1.15; if (angry && ++f.n % 3 === 0) fan(s, f.x, f.y - 40, 3, 0.5, 150, 14, F.name); say('wind', q.x, q.y); }
        for (const q of f.heads) {
          q.t += dt; q.flash = Math.max(0, q.flash - dt); const h = home(q.i), to = (x, y, k) => { q.x += (x - q.x) * Math.min(1, k * dt); q.y += (y - q.y) * Math.min(1, k * dt); };
          if (q.st === 'sway') { to(h.x, h.y, 4); q.dir = p.x > q.x ? 1 : -1; }
          else if (q.st === 'rear') { if (q.t < 0.4) { const X1 = p.x + p.vx * 0.12 - f.x, Y1 = p.y + p.vy * 0.12 - f.y, l = Math.hypot(X1, Y1) || 1, m = Math.min(440, l + 14); q.gx = clamp(f.x + X1 / l * m, r.x0 + 16, r.x1 - 16); q.gy = clamp(f.y + Y1 / l * m, r.y0 + 16, low - 16); q.dir = q.gx > q.x ? 1 : -1; } to(h.x - (q.gx - h.x) * 0.12, h.y - (q.gy - h.y) * 0.12, 7); if (q.t > 0.8) { q.st = 'bite'; q.t = 0; say('dart', q.x, q.y); } }
          else if (q.st === 'bite') { to(q.gx, q.gy, 17); if (Math.hypot(q.x - p.x, q.y - p.y) < 20 + YOU) hurt(s, F.dmg, q.x, q.y, F.name); if (q.t > 0.24) { q.st = 'stuck'; q.t = 0; say('thud', q.x, q.y); } }
          else if (q.st === 'stuck' && q.t > 1.25) { q.st = 'sway'; q.t = 0; }
        }
      }
    }
  }

  function boom(s, f) { // takes everything near it along, other boomfish included
    const F = FISH[f.kind]; f.hp = 0; f.gone = true; s.events.push({ e: 'boom', x: f.x, y: f.y });
    if (Math.hypot(s.p.x - f.x, s.p.y - f.y) < F.blast) hurt(s, F.dmg, f.x, f.y, F.name);
    for (const q of s.fish) { if (q === f || q.gone || isMini(q.kind) || q.out < 0.4 || Math.hypot(q.x - f.x, q.y - f.y) > F.blast + 20) continue;
      if (FISH[q.kind].blast) { if (q.st !== 'wind') { q.st = 'wind'; q.t = 0.3; } continue; }
      q.hp -= 120; q.flash = 0.12; if (q.hp <= 0) { const Q = FISH[q.kind]; q.gone = true; s.drops.push({ x: q.x, y: q.y, item: { name: Q.name, value: Math.round(Q.value * s.mul.value), kg: Q.kg, kind: q.kind }, t: 0 }); s.events.push({ e: 'kill', x: q.x, y: q.y, kind: q.kind }); } }
  }
  function stepFish(s, f, dt) {
    if (isMini(f.kind)) return FISH[f.kind].deep ? stepWarden(s, f, dt) : stepMini(s, f, dt);
    const F = FISH[f.kind], p = s.p, dx = p.x - f.x, dy = p.y - f.y, d = Math.hypot(dx, dy) || 1;
    if (d > 800) return;
    f.flash = Math.max(0, f.flash - dt);
    if (f.held > s.t) { f.vx = f.vy = 0; return; } // a shark has it by the tail
    f.t -= dt; let tx = 0, ty = 0, grip = 3;
    const wander = k => {
      if (f.t <= 0) { f.t = 1 + s.R() * 2; f.wa = s.R() * 6.28; }
      tx = Math.cos(f.wa) * F.speed * k; ty = Math.sin(f.wa) * F.speed * k * 0.6;
    };
    if (F.root) { // sways in the current, and is gone the moment you come near
      const want = d < F.root ? 0 : 1; f.out = (f.out ?? 1) + (want - (f.out ?? 1)) * Math.min(1, (want ? 1.4 : 13) * dt);
      f.x = f.hx + Math.sin(s.t * 1.3 + f.hx * 0.02) * 4 * f.out; f.y = f.hy + 14 - f.out * 20; f.vx = f.vy = 0; f.dir = dx > 0 ? 1 : -1; return;
    }
    if (F.tether) { // rooted to the spot, but its neck is not. Strikes as far as it reaches, then hangs there
      const top = (F.stem || -6), rx = f.hx + (F.stem ? Math.sin(s.t * 0.9 + f.seed * 6) * 9 : 0), ry = f.hy + 6 - top; f.vx = f.vy = 0;
      if (f.st === 'wind') { f.dir = dx > 0 ? 1 : -1; if (f.t <= 0) { const X = p.x + p.vx * 0.12 - f.hx, Y = p.y + p.vy * 0.12 - f.hy, l = Math.hypot(X, Y) || 1, m = Math.min(F.tether, l + 18); f.gx = f.hx + X / l * m; f.gy = Math.min(f.hy, f.hy + Y / l * m); f.st = 'lunge'; f.t = 0.32; } }
      else if (f.st === 'lunge') { const k = Math.min(1, 15 * dt); f.x += (f.gx - f.x) * k; f.y += (f.gy - f.y) * k; if (touches(s, f, true)) { hurt(s, F.dmg, f.x, f.y, F.name); f.st = 'rest'; f.t = F.rest; } else if (f.t <= 0) { f.st = 'rest'; f.t = F.rest; } }
      else if (f.st === 'rest') { if (f.t < 0.6) { const k = Math.min(1, 5 * dt); f.x += (rx - f.x) * k; f.y += (ry - f.y) * k; } if (f.t <= 0) { f.st = 'idle'; f.t = 0.5; } }
      else { const k = Math.min(1, 6 * dt); f.x += (rx - f.x) * k; f.y += (ry - f.y) * k; f.dir = dx > 0 ? 1 : -1; if (d < F.hunt && f.t <= 0 && sees(s, { x: f.hx, y: f.hy - 8 }, p)) { f.st = 'wind'; f.t = F.wind; s.events.push({ e: 'wind', x: f.x, y: f.y }); } }
      return;
    }
    if (f.st === 'bones') { f.vx *= 1 - Math.min(1, 3 * dt); f.vy = 26; move(s, f, 9, dt); if (f.t <= 0) { f.st = 'chase'; f.t = 6; f.fallen = false; f.hp = Math.round(f.max * 0.6); s.events.push({ e: 'rattle', x: f.x, y: f.y, up: true }); } return; }
    if (F.curl) { if (f.st === 'curl') { if (f.t <= 0) { f.st = 'idle'; f.t = 0; f.open = 1.3; } } else { f.open = (f.open || 0) - dt; if (d < F.walk && f.open <= 0) { f.st = 'curl'; f.t = 1.5; } } if (f.st === 'curl') { f.vx = 0; f.vy = Math.min(220, f.vy + 420 * dt); move(s, f, 9, dt); return; } }
    if (F.lobs) { f.lob = (f.lob ?? 1 + f.seed) - dt; if (f.lob <= 0.45 && !f.lit && d < F.lobs && sees(s, f, p)) { f.lit = true; s.events.push({ e: 'wind', x: f.x, y: f.y }); } if (f.lob <= 0) { if (f.lit) { f.lit = false; s.bolts.push({ x: f.x, y: f.y - 16, vx: Math.max(-260, Math.min(260, dx / 1.15)), vy: -300 + Math.max(-130, Math.min(60, dy * 0.7)), r: 9, dmg: F.dmg, by: F.name, t: 0, grav: 430, from: f }); s.events.push({ e: 'spit', x: f.x, y: f.y - 16 }); f.lob = 2.6; } else f.lob = 0.5; } }
    if (F.walk) { // scuttles along the floor and turns back at walls and ledges
      const away = d < F.walk, sp = F.curl ? F.speed * 0.5 : away ? F.speed * 1.9 : F.speed * 0.5;
      if (away) f.wd = dx > 0 ? -1 : 1; else if (!f.wd || f.t <= 0) { f.wd = s.R() < 0.5 ? -1 : 1; f.t = 1 + s.R() * 3; }
      if (blocked(s, f.x, f.y + 3, 9) && !solidAt(s, f.x + f.wd * 14, f.y + 18)) { if (away) f.vx = 0; else f.wd = -f.wd; }
      else f.vx += (f.wd * sp - f.vx) * Math.min(1, 6 * dt);
      f.vy = Math.min(220, f.vy + 420 * dt);
      const vx = f.vx; move(s, f, 9, dt);
      if (!f.vx && vx && !away) f.wd = -f.wd;
      f.dir = f.wd; return;
    }
    if (f.st === 'hide') {
      f.vx = f.vy = 0; f.dir = dx > 0 ? 1 : -1;
      if (F.flee) { if (d < 66) { f.st = 'idle'; f.burst = 0.55; f.vx = -dx / d * F.speed * 2; f.vy = -Math.abs(dy / d) * F.speed - 60; s.events.push({ e: 'bolted', x: f.x, y: f.y }); } return; }
      if (d < 74 && sees(s, f, p)) { f.st = 'wind'; f.t = F.wind; s.events.push({ e: 'mimic', x: f.x, y: f.y }); }
      return;
    }
    if (F.fades) f.show = (f.show || 0) + ((d < 170 ? 1 : 0.16 + 0.1 * Math.sin(s.t * 0.8 + f.seed * 6)) - (f.show || 0)) * Math.min(1, 3 * dt);
    if (F.ink) { f.inky = (f.inky || 0) - dt; if (d < F.flee && f.inky <= 0) { f.inky = 7; f.burst = 0.5; f.vx = -dx / d * F.speed * 2.2; f.vy = -dy / d * F.speed * 1.6; s.events.push({ e: 'ink', x: f.x, y: f.y }); } }
    if (F.bob) { // drifts upright through the weed, in no hurry at all
      ty = Math.sin(s.t * 1.7 + f.seed * 6) * 16; tx = Math.cos(f.wa) * 9; if (f.t <= 0) { f.t = 3 + s.R() * 3; f.wa = s.R() * 6.28; }
      if (d < F.bob) { tx = -dx / d * F.speed; ty = -dy / d * F.speed; }
    } else if (F.drawn) { // a moth, and you are the lamp
      f.shy = (f.shy || 0) - dt;
      if (f.shy > 0 && d < 300) { tx = -dx / d * F.speed * 1.3; ty = -dy / d * F.speed * 1.3; }
      else if (d < F.drawn && sees(s, f, p)) { const a = s.t * (1.1 + f.seed * 0.7) + f.seed * 40, R = 58 + f.seed * 42, gx = p.x + Math.cos(a) * R - f.x, gy = p.y + Math.sin(a * 1.3) * R * 0.7 - f.y, g = Math.hypot(gx, gy) || 1, v = Math.min(F.speed * 1.5, g * 3); tx = gx / g * v; ty = gy / g * v; grip = 5; }
      else wander(0.35);
    } else if (F.blast) { // follows you about, swells, and goes off
      if (f.st === 'wind') { tx = dx / d * 34; ty = dy / d * 34; if (f.t <= 0) { boom(s, f); return; } }
      else if (d < 74 && sees(s, f, p)) { f.st = 'wind'; f.t = F.wind; s.events.push({ e: 'fuse', x: f.x, y: f.y }); }
      else if ((d < F.hunt || f.called) && sees(s, f, p)) { f.st = 'chase'; tx = dx / d * F.speed; ty = dy / d * F.speed; } else { f.st = 'idle'; wander(0.35); }
    } else if (F.puff) {
      if (f.st === 'idle') { wander(0.6); if (d < 105) { f.st = 'puff'; f.t = 2; s.events.push({ e: 'puff', x: f.x, y: f.y }); } }
      else if (f.t <= 0) { f.st = f.st === 'puff' ? 'tired' : 'idle'; f.t = f.st === 'tired' ? 2.2 : 0; }
      if (f.st === 'puff' && d < F.r * 1.7 + 11) hurt(s, F.puff, f.x, f.y, F.name);
    } else if (F.flee) {
      const q = f.sc;
      f.burst = (f.burst || 0) - dt;
      const busy = q && q.feast && q.feast.left > 0 && q.scare <= 0;
      if (q && !busy && d < FISH[q.kind].flee) alarm(s, q, p.x, p.y);
      if (f.burst > 0) { tx = f.vx; ty = f.vy; }
      else if (d < F.flee && !busy) { tx = -dx / d * F.speed; ty = -dy / d * F.speed; }
      else if (q && f.lost <= 0) { // swim to its place in the school, keeping pace with it
        const [x, y] = place(q, f), gx = (x - f.x) * 2.6, gy = (y - f.y) * 2.6, g = Math.hypot(gx, gy), m = F.speed * 0.9;
        tx = g > m ? gx / g * m : gx; ty = g > m ? gy / g * m : gy; grip = 7;
      } else { wander(0.4); f.lost = (f.lost || 0) - dt; }
    } else if (F.sting) {
      ty = Math.sin(s.t * 1.4 + f.seed * 6) * F.speed; tx = Math.cos(f.wa) * 6;
      if (touches(s, f)) hurt(s, F.dmg || F.sting, f.x, f.y, F.name);
    } else if (f.st === 'idle') {
      wander(0.35);
      if ((d < F.hunt || f.called) && sees(s, f, p)) { f.st = 'chase'; f.t = 6; }
    } else if (f.st === 'chase' && s.pet && s.pet.kind === 'shark' && F.r <= 14 && !f.called && s.t > (f.bold || 0) && Math.hypot(f.x - s.pet.x, f.y - s.pet.y) < 170) { // a shark! It thinks again, for a while
      f.bold = s.t + 11; f.cower = s.t + 3.6; s.events.push({ e: 'cower', x: f.x, y: f.y });
    } else if (f.st === 'chase') {
      tx = dx / d * F.speed; ty = dy / d * F.speed;
      if (f.cower > s.t) { tx *= -0.9; ty *= -0.9; } else
      if (d > F.hunt * 1.7 && !f.called) { f.st = 'idle'; f.t = 0; }
      else if (d < (F.spits ? 230 : 105 + F.r) && sees(s, f, p)) { f.st = 'wind'; f.t = F.wind; s.events.push({ e: 'wind', x: f.x, y: f.y }); }
    } else if (f.st === 'wind') {
      tx = -dx / d * 30; ty = -dy / d * 30; grip = 6;
      if (f.t <= 0 && F.spits) { f.st = 'rest'; f.t = F.rest; fan(s, f.x, f.y, 3, 0.3, 210, F.dmg, F.name); for (const q of s.bolts.slice(-3)) q.from = f; }
      else if (f.t <= 0) { f.st = 'lunge'; f.t = F.lungeT; f.vx = dx / d * F.lunge; f.vy = dy / d * F.lunge; }
    } else if (f.st === 'lunge') {
      grip = 0;
      if (touches(s, f, true)) { hurt(s, F.dmg, f.x, f.y, F.name); f.st = 'rest'; f.t = F.rest; }
      else if (f.t <= 0) { f.st = 'rest'; f.t = F.rest; }
    } else { // rest, or seeing stars
      grip = 4;
      if (f.t <= 0) f.st = 'chase';
    }
    const k = Math.min(1, grip * dt);
    f.vx += (tx - f.vx) * k; f.vy += (ty - f.vy) * k;
    if (f.y < 3 * T && f.vy < 0) f.vy = 20;
    const quick = Math.hypot(f.vx, f.vy), bump = move(s, f, Math.min(F.r * 0.7, 14), dt);
    if (bump && F.rams && f.st === 'lunge' && quick > 200) { f.st = 'daze'; f.t = 2.6; f.vx *= -0.3; f.vy *= -0.3; s.events.push({ e: 'bonk', x: f.x + f.dir * 26, y: f.y }); }
    if (bump && f.st === 'idle') { f.wa += 2 + s.R(); if (f.sc && f.burst <= 0) f.lost = 0.5; }
    if (f.st === 'chase' || f.st === 'wind') f.dir = dx > 0 ? 1 : -1;
    else if (Math.abs(f.vx) > 8) f.dir = f.vx > 0 ? 1 : -1;
  }

  // The Ringworm fills its passage wall to wall, so there is only forward. It is always a little slower
  // than you are right now, whatever you wear or carry: what gets you caught is spikes, corners and nerves.
  const WORM = { hp: 0.95, open: 2.2, len: 1350, bite: 40, near: 62 };
  function stepWorm(s, b, dt) {
    const p = s.p, L = RING.long, at = locate(p.x, p.y), inside = Math.abs(at.off) < RING.wide + 4;
    const go = st => { b.st = st; b.t = 0; }, rage = b.hp < b.maxHp * 0.5;
    const pin = (u, off) => { const q = track(u, Math.max(-70, Math.min(70, off))); p.x = q.x; p.y = q.y; };
    const shove = v => { const a = track(at.u).a + (b.w < 0 ? Math.PI : 0); p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; };
    if (b.st === 'sleep') {
      if (!inside) return;
      b.w = s.R() < 0.5 ? -1 : 1; b.u = wrap(at.u - b.w * 760); b.len = 0; b.gape = 0; b.beat = 0; b.runs = 0; s.mines = []; b.next = 0;
      go('wake');
      const q = track(b.u); b.x = q.x; b.y = q.y; b.ang = q.a + (b.w < 0 ? Math.PI : 0);
      s.events.push({ e: 'roar', x: b.x, y: b.y }, { e: 'worm' });
    }
    if (!inside && p.y < (ARENA.y0 - 6) * T) { Object.assign(b, { st: 'sleep', hp: b.maxHp }); s.mines = []; return; }
    const gap = wrap(b.w * (at.u - b.u)), pace = swim(s), tail = L - b.len;
    let v = 0, want = 0;
    if (b.st === 'wake') { want = 0.8; v = pace * 0.35 * Math.min(1, b.t); if (b.t > 1.7) { go('chase'); b.wait = 2.2; } }
    else if (b.st === 'chase') {
      b.beat += dt * (rage ? 7 : 6);
      want = Math.cos(b.beat) > 0.6 ? 0 : 0.85; // snaps shut, then gapes
      if (Math.floor(b.beat / 6.283) > Math.floor((b.beat - dt * 7) / 6.283)) s.events.push({ e: 'chomp', x: b.x, y: b.y, gap });
      const k = gap < 150 ? 0.78 : gap < 205 ? (rage ? 0.98 : 0.93) : gap < 340 ? 1.15 : gap < 480 ? 1.5 : 2; // breathing down your neck, never quite on you
      v = pace * (inside ? k : Math.max(0, Math.min(1.2, (gap - 700) / 300))); // climb out and it keeps its distance
      if (inside && gap > 165 && (b.wait -= gap < 260 ? dt : 0) <= 0) // never from so close that swimming flat out would not save you
        { go('wind'); s.events.push({ e: 'wind', x: b.x, y: b.y }); }
    } else if (b.st === 'wind') { want = 1; v = pace * 0.45; if (b.t > 0.7) go('lunge'); }
    else if (b.st === 'lunge') {
      want = b.t < 0.55 ? 1 : 0; v = Math.min(pace * 2.15, pace + 260);
      if (b.t > 0.65) { s.events.push({ e: 'snap', x: b.x, y: b.y }); b.runs++; if (rage && b.runs % 2) { go('chase'); b.wait = 0.5; } else { go('stun'); s.events.push({ e: 'cough', x: b.x, y: b.y }); } }
    } else if (b.st === 'stun') { // out of breath, mouth hanging open
      want = 1; v = pace * 0.08;
      if (b.t > (rage ? 1.7 : 2.1)) { // and then it blows you clear before it starts again
        go('roar'); s.events.push({ e: 'roar', x: b.x, y: b.y }); if (inside && gap < 300) shove(520);
      }
    } else if (b.st === 'roar') { want = 0.9; if (b.t > 0.6) { go('chase'); b.wait = rage ? 1.4 : 2.2; } }
    else if (b.st === 'chew') { want = 0.3 + 0.3 * Math.sin(b.t * 22); if (b.t > 1.1) { go('chase'); b.wait = 2; } }
    b.gape += (want - b.gape) * Math.min(1, 16 * dt);

    const was = { x: b.x, y: b.y };
    b.u = wrap(b.u + b.w * v * dt); b.len = Math.min(WORM.len, b.len + v * dt); // pours out of its hole until all of it is in the ring
    const q = track(b.u); b.x = q.x; b.y = q.y; b.ang = q.a + (b.w < 0 ? Math.PI : 0); b.dir = Math.cos(b.ang) < 0 ? -1 : 1;
    if (dt > 0) { b.vx = (b.x - was.x) / dt; b.vy = (b.y - was.y) / dt; }

    if (inside && b.st !== 'wake') {
      const g = wrap(b.w * (at.u - b.u));
      if (g < (b.st === 'stun' || b.st === 'roar' ? 30 : WORM.near) || g > L - 150) {
        if (b.st === 'stun' || b.st === 'roar' || b.st === 'chew' || p.safe > 0) pin(b.u + b.w * (b.st === 'stun' ? 31 : WORM.near + 2), at.off); // its lips are solid
        else { pin(b.u + b.w * 90, at.off); hurt(s, WORM.bite, b.x, b.y, b.name); shove(560); go('chew'); s.events.push({ e: 'snap', x: b.x, y: b.y }); }
      } else if (g > tail - 14) {
        if (at.off > 62 && g > tail + 60) { const o = track(at.u, RING.wide + 16); p.x = o.x; p.y = o.y; } // came down on its back
        else pin(b.u + b.w * (tail - 15), at.off);
      }
    }

    // Spiked urchins grow in your way, well ahead of you. The worm eats whatever it reaches.
    b.next -= dt;
    if (inside && b.next <= 0 && b.st !== 'wake') {
      const ahead = 520 + s.R() * 260;
      b.next = 0.3;
      if (gap + ahead < tail - 40 && s.mines.length < (rage ? 9 : 7)) {
        const u = wrap(at.u + b.w * ahead);
        if (s.mines.every(m => { const d = wrap(m.u - u); return Math.min(d, L - d) > (rage ? 150 : 185); })) { b.side = -(b.side || 1); s.mines.push({ u, off: b.side * (12 + s.R() * 44), r: 19, t: 0, seed: s.R() }); }
      }
    }
    s.mines = s.mines.filter(m => {
      m.t += dt; Object.assign(m, track(m.u, m.off + Math.sin(m.t * 1.4 + m.seed * 6) * 8));
      const d = wrap(b.w * (m.u - b.u));
      if (d < 30 || d > tail) { s.events.push({ e: 'crunch', x: m.x, y: m.y }); return false; }
      if (m.t > 0.7 && Math.hypot(m.x - p.x, m.y - p.y) < m.r + YOU) { hurt(s, 14, m.x, m.y, 'a spiky urchin'); s.events.push({ e: 'crunch', x: m.x, y: m.y }); return false; }
      return true;
    });
  }
  function popMine(s, x, y, r) {
    const m = s.mines.find(m => Math.hypot(m.x - x, m.y - y) < m.r + r);
    if (!m) return false;
    s.mines = s.mines.filter(q => q !== m); s.events.push({ e: 'crunch', x: m.x, y: m.y });
    return true;
  }

  // Up in the way in, a boss that does not fit can still draw you down it. Returns the way down, as points.
  function lure(s, dt, pull) {
    const p = s.p, W0 = s.way || (s.way = flood(s.g, 30, 187)), v = swim(s) * 2 + 200, path = [{ x: p.x, y: p.y }];
    let x = Math.floor(p.x / T), y = Math.floor(p.y / T);
    for (let n = 0; n < 80 && W0[idx(x, y)] !== 0; n++) {
      const here = W0[idx(x, y)], q = [[0, 1], [1, 0], [-1, 0], [0, -1]].find(([i, k]) => { const m = W0[idx(x + i, y + k)]; return m >= 0 && (here < 0 || m < here); });
      if (!q) break;
      x += q[0]; y += q[1]; path.push({ x: (x + 0.5) * T, y: (y + 0.5) * T });
    }
    if (pull && path[1]) { const dx = path[1].x - p.x, dy = path[1].y - p.y, l = Math.hypot(dx, dy) || 1, k = Math.min(1, 10 * dt); p.vx += (dx / l * v - p.vx) * k; p.vy += (dy / l * v - p.vy) * k; }
    return path;
  }
  // Cinderjaw, the molten squid. Too hot to hurt: get it to jet through a column of cold water and it
  // turns to stone, then mine it apart before it heats up and bursts. Three shells, then lava comes up.
  const SQUID = { hp: 1.2, arms: 8, reach: 450, shells: 3, stone: 6.5, heat: 1.2, blast: 205, gems: 12, vents: [17, 30, 43], cold: 34 };
  const DRY = ARENA.y1 * T + 40; // where the lava waits, out of sight
  function kindle(b) { // whole again, and asleep
    Object.assign(b, { st: 'sleep', t: 0, hp: b.maxHp, x: 30 * T, y: 194 * T, vx: 0, vy: 0, ang: -Math.PI / 2, clock: 0, phase: 0, ice: 0, spin: 0, since: 0, last: '', col: null, lava: DRY, up: 0, hid: 0, path: null, gem: b.gem || 0 });
    b.arms = Array.from({ length: SQUID.arms }, () => ({ st: 'idle', t: 0, x: b.x, y: b.y + 150, hub: 0 }));
  }
  const stem = (b, i) => { // where an arm grows from. Spinning, they all come from the middle
    const a = b.arms[i], c = Math.cos(b.ang), s = Math.sin(b.ang), side = (i - 3.5) * 9.5 * (1 - a.hub), back = -44 * (1 - a.hub);
    return { x: b.x + c * back - s * side, y: b.y + s * back + c * side };
  };
  // An arm as a line of points, body to tip. The game draws exactly these, so what you see is what hits you.
  function limb(b, i, n = 14) {
    const a = b.arms[i], r = stem(b, i), dx = a.x - r.x, dy = a.y - r.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
    const w = b.ang + Math.PI - (i - 3.5) * 0.24, h = a.hub, ox = Math.cos(w) * (1 - h) + ux * h, oy = Math.sin(w) * (1 - h) + uy * h, k1 = Math.min(120, L * 0.45);
    const amp = 4 + 17 * Math.max(0, 1 - L / 360), pts = [];
    for (let j = 0; j < n; j++) {
      const k = j / (n - 1), q = 1 - k, A = q * q * q, B = 3 * q * q * k, C = 3 * q * k * k, D = k * k * k;
      const v = Math.sin(b.clock * 3.6 - k * 5.5 + i * 1.7) * amp * Math.sin(k * Math.PI * 0.85);
      pts.push({ x: r.x * A + (r.x + ox * k1) * B + (a.x - ux * L * 0.25) * C + a.x * D - uy * v, y: r.y * A + (r.y + oy * k1) * B + (a.y - uy * L * 0.25) * C + a.y * D + ux * v, r: 5 + 14 * q });
    }
    return pts;
  }
  // How far a point is outside its mantle, and which way is out.
  function hide(b, x, y) {
    const c = Math.cos(b.ang), s = Math.sin(b.ang), along = Math.max(-28, Math.min(72, (x - b.x) * c + (y - b.y) * s)), dx = x - b.x - c * along, dy = y - b.y - s * along, d = Math.hypot(dx, dy) || 0.01;
    return { gap: d - 50 + Math.max(0, along - 20) * 0.35, x: dx / d, y: dy / d };
  }
  // Is any of its body, nose to eyes, in the cold water? Matched to the drawing, so a touch is a touch.
  function soaked(b, col) {
    for (let k = -50; k <= 125; k += 12) if (Math.abs(b.x + Math.cos(b.ang) * k - col.x) < SQUID.cold - 4 + (k < 40 ? 46 : 46 - (k - 40) * 0.45)) return true;
    return false;
  }
  const shell = b => Math.round(b.maxHp * (1 - (b.phase + 1) / SQUID.shells)); // this shell is spent at this much health
  function strikeSquid(s, x0, y0, x1, y1, power, spear) {
    const b = s.boss, stone = b.st === 'stone';
    for (let j = 0; j <= 8; j++) {
      const x = x0 + (x1 - x0) * j / 8, y = y0 + (y1 - y0) * j / 8;
      if (hide(b, x, y).gap < 5) {
        if (!stone) { s.events.push({ e: 'sizzle', x, y }); return true; }
        if (!spear) { s.p.tool = 'knife'; if (s.using !== 'pet') { s.using = 'knife'; } }
        const cut = Math.max(1, Math.round(spear ? power * 0.3 : s.knife)), left = Math.max(shell(b), b.hp - cut);
        s.events.push({ e: 'dig', x, y, amount: cut, spear });
        if (left <= 0) { wound(s, b, b.hp, x, y, true); return true; }
        b.hp = left; b.flash = 0.08;
        while (b.gem < SQUID.gems && 1.002 - b.hp / b.maxHp >= (b.gem + 1) / SQUID.gems) { // it is full of treasure
          const o = ORES[++b.gem % 4 ? 2 : 3], n = hide(b, x, y);
          s.drops.push({ x: x + n.x * 16, y: y + n.y * 16, item: { name: o.name, value: Math.round(o.value * s.mul.value), kg: o.kg, ore: ORES.indexOf(o) }, t: 0 });
          s.events.push({ e: 'gem', x, y });
        }
        if (b.hp <= shell(b)) { b.st = 'heat'; b.t = 0; s.events.push({ e: 'heat', x: b.x, y: b.y }); }
        return true;
      }
      for (let i = 0; i < SQUID.arms; i++) if (b.arms[i].st === 'stuck' && limb(b, i).slice(5).some(q => Math.hypot(q.x - x, q.y - y) < q.r + 9)) { // an arm stuck in the ground is tender
        const cut = Math.max(1, Math.round(power * 0.35)); b.hp = Math.max(shell(b) + 1, b.hp - cut); b.flash = 0.1; b.arms[i].t = Math.max(b.arms[i].t, 0.75);
        s.events.push({ e: 'hit', x, y, amount: cut }); return true;
      }
    }
    return false;
  }
  function stepSquid(s, b, dt) {
    const p = s.p, inside = p.y > (ARENA.y0 + 1) * T, top = ARENA.y0 * T, X0 = ARENA.x0 * T, X1 = ARENA.x1 * T;
    if (!b.arms) kindle(b);
    if (b.st === 'sleep') { if (inside) { b.st = 'wake'; b.t = 0; s.events.push({ e: 'roar', x: b.x, y: b.y }, { e: 'squid' }); } return; }
    if (!inside && p.y < (ARENA.y0 - 6) * T) { kindle(b); s.bolts = []; return; }
    const go = (st, t = 0) => { b.st = st; b.t = t; }, dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 1, last = b.phase === 2, still = b.st === 'stone' || b.st === 'heat';
    const ease = (vx, vy, k) => { b.vx += (vx - b.vx) * Math.min(1, k * dt); b.vy += (vy - b.vy) * Math.min(1, k * dt); };
    const turn = (a, k) => { const q = ((a - b.ang + Math.PI) % 6.2832 + 6.2832) % 6.2832 - Math.PI; b.ang += q * Math.min(1, k * dt); };
    const UP = -Math.PI / 2, deck = Math.min(ARENA.y1 * T, b.lava), y0 = top + 105, y1 = deck - 125, x0 = X0 + 90, x1 = X1 - 90;
    if (!still) b.clock += dt; // stone does not wriggle
    b.dir = dx > 0 ? 1 : -1; b.under = b.st === 'stalk' || b.st === 'swell' || b.st === 'plunge' && b.y > b.lava;
    b.ice = b.st === 'stone' ? Math.min(1, b.ice + dt * 7) : b.st === 'heat' ? 1 - Math.min(1, b.t / SQUID.heat) : 0;

    // The cold water: up out of the floor, or down from the roof once the floor is lava.
    if (!still && b.st !== 'wake' && b.st !== 'roar') {
      const c = b.col;
      if (!c || c.t > c.life) {
        const all = SQUID.vents.map(v => (v + 0.5) * T).filter(x => !c || x !== c.x), reach = x => Math.abs(Math.abs(x - p.x) - 200); // opens near you, never on top of you
        b.col = { x: all.sort((m, n) => reach(m) - reach(n))[0], t: 0, wait: 1.2, life: 12, on: false }; s.events.push({ e: 'rumble', x: b.col.x, y: last ? top : ARENA.y1 * T });
      } else { if (!c.on || c.t < c.life - 0.7 || !/aim|jet|plunge|stalk|swell|erupt/.test(b.st)) c.t += dt; /* never runs dry halfway through a charge */ if (!c.on && c.t > c.wait) { c.on = true; s.events.push({ e: 'geyser', x: c.x, y: last ? top : ARENA.y1 * T }); } }
    }
    const cold = b.col && b.col.on ? b.col : null;
    if (cold && inside && Math.abs(p.x - cold.x) < SQUID.cold && p.y < b.lava) s.air = Math.min(s.maxAir, s.air + 9 * dt); // it is full of air, too

    // Lava, in the last fight only.
    b.up = last && !b.over ? b.up + dt : 0;
    const level = last ? (200.5 - Math.min(3.5, b.up / 14)) * T + Math.sin(b.clock * 0.9) * 10 : DRY;
    b.lava += Math.max(-70 * dt, Math.min(70 * dt, level - b.lava));
    if (inside && p.y > b.lava - 8) { p.y = b.lava - 8; p.vy = -300; hurt(s, 14, p.x, b.lava + 20, 'lava'); s.events.push({ e: 'sizzle', x: p.x, y: b.lava, floor: true }); }
    for (const q of s.drops) if (q.y > b.lava - 12 && q.y > top && q.y < ARENA.y1 * T) q.y = b.lava - 12; // treasure floats on it

    b.hid = p.y < top + 20 ? b.hid + dt : 0;
    const lead = q => { const x = p.x + p.vx * q, y = p.y + p.vy * q; return { x: Math.max(X0 + 8, Math.min(X1 - 8, x)), y: Math.max(top + 8, Math.min(deck - 6, y)) }; };
    const swat = (i, from, dmg) => limb(b, i).slice(from).some(q => Math.hypot(q.x - p.x, q.y - p.y) < q.r + YOU - 2) && hurt(s, dmg, b.x, b.y, b.name);
    const chill = () => {
      go('stone'); b.vx = b.vy = 0; b.ice = 0; b.col = null; s.bolts = []; b.y = Math.max(y0, Math.min(deck - 95, b.y)); for (const a of b.arms) a.st = 'idle';
      s.events.push({ e: 'freeze', x: b.x, y: b.y });
    };
    const fling = b.st === 'jet' || b.st === 'erupt';

    if (b.st === 'wake' || b.st === 'roar') { ease(0, (y0 + 60 - b.y) * 1.2, 3); turn(UP, 6); if (b.t > (b.st === 'wake' ? 1.7 : 1.1)) { go('drift'); b.wait = 0.5; } }
    else if (b.st === 'drift') {
      const side = dx > 0 ? -1 : 1, gx = Math.max(x0, Math.min(x1, p.x + side * 340)) - b.x, gy = Math.max(y0, Math.min(y1, p.y - 70)) + Math.sin(b.clock * 1.7) * 28 - b.y, g = Math.hypot(gx, gy) || 1, v = Math.min(170, g * 1.5) * (0.75 + 0.45 * Math.sin(b.clock * 4.4)); // swims in pulses
      ease(gx / g * v, gy / g * v, 3); turn(UP + Math.max(-0.5, Math.min(0.5, b.vx * 0.003)), 4);
      if (b.hid > 0.7) { go('grab'); s.events.push({ e: 'growl', x: b.x, y: b.y }); }
      else if (b.t > b.wait) {
        const rush = last ? 'plunge' : 'aim', odds = { slap: 4, whirl: d < 420 ? 3 : 1.5, embers: b.phase ? 2.5 : 1, [rush]: cold && b.since ? 5 : 0 };
        delete odds[b.last]; let pick = rush;
        if (!(cold && b.since > 1)) { let roll = s.R() * Object.values(odds).reduce((n, q) => n + q, 0); for (const k in odds) if (odds[k]) { pick = k; if ((roll -= odds[k]) <= 0) break; } }
        b.since = pick === rush ? 0 : b.since + 1; b.last = pick; b.n = 0; b.rush = b.phase; b.wait = (b.phase ? 0.35 : 0.6) + s.R() * 0.5; b.twist = s.R() < 0.5 ? -1 : 1; b.spin = Math.atan2(dy, dx) + 0.628;
        go(pick); s.events.push({ e: 'growl', x: b.x, y: b.y });
      }
    } else if (b.st === 'slap') { // one arm after another rears back, then comes down where you are
      const near = d > 390 ? 130 : 0; ease(dx / d * near, dy / d * near * 0.6, 3); turn(UP, 5);
      const n = 2 + b.phase;
      if (b.n < n && b.t > b.n * 0.5) {
        let i = 0, low = 1e9; b.arms.forEach((a, k) => { const r = stem(b, k), q = Math.hypot(r.x - p.x, r.y - p.y); if (a.st === 'idle' && q < low) { low = q; i = k; } });
        Object.assign(b.arms[i], { st: 'rear', t: 0 }); b.n++; s.events.push({ e: 'wind', x: b.x, y: b.y });
      }
      if (b.t > n * 0.5 + 1.4) go('drift');
    } else if (b.st === 'whirl') { // a slow wheel of arms: swim round with the gap, or get out of reach
      ease(dx / d * 45, dy / d * 30, 2); turn(UP, 5);
      b.spin += b.twist * 0.8 * Math.max(0, Math.min(1, (b.t - 0.7) / 0.6)) * dt;
      if (b.t > 0.95 && b.t < 3.9) for (let i = 0; i < 5; i++) swat(i, 3, 18);
      if (b.t > 4.2) go('drift');
    } else if (b.st === 'embers') { // throws rings of fire: slip between two of them
      ease(0, 0, 3); turn(UP, 5);
      if (b.n < 2 + (b.phase > 0) && b.t > 0.75 + b.n * 0.65) {
        const N = 12, a = Math.atan2(dy, dx) + (b.n % 2 ? 0.5 : 0) / N * 6.2832; b.n++;
        for (let k = 0; k < N; k++) bolt(s, b.x, b.y, a + k / N * 6.2832, 190, 14, b.name);
        s.events.push({ e: 'spit', x: b.x, y: b.y });
      }
      if (b.t > 1.4 + 0.65 * (1 + (b.phase > 0))) go('drift');
    } else if (b.st === 'aim') { // points its mantle at you and bunches up its arms. This is your moment
      ease(-dx / d * 35, -dy / d * 35, 4);
      if (b.t < 0.7) { turn(Math.atan2(dy, dx), 9); b.to = Math.atan2(dy + p.vy * 0.1, dx + p.vx * 0.1); } else turn(b.to, 14);
      if (b.t > 0.95) { go('jet'); b.ang = b.to; b.vx = Math.cos(b.to) * 690; b.vy = Math.sin(b.to) * 690; s.events.push({ e: 'jet', x: b.x, y: b.y }); }
    } else if (b.st === 'jet') {
      if (b.x < x0 - 25 || b.x > x1 + 25 || b.y < top + 70 || b.y > deck - 60 || b.t > 1.5) {
        if (b.t < 1.4) s.events.push({ e: 'slam', x: b.x + Math.cos(b.ang) * 90, y: b.y + Math.sin(b.ang) * 90 }); b.vx *= -0.12; b.vy *= -0.12;
        if (b.rush-- > 0 && cold) go('aim', 0.1); else { go('rest'); }
      }
    } else if (b.st === 'rest') { ease(0, 0, 3); turn(UP, 4); if (b.t > 0.9) go('drift'); }
    else if (b.st === 'plunge') { // under the lava it goes
      turn(-UP, 7); ease(0, b.t < 0.45 ? -70 : 520, b.t < 0.45 ? 5 : 6);
      if (b.y > b.lava + 130) { go('stalk'); b.vx = b.vy = 0; } else if (b.t > 0.45 && !b.n && b.y > b.lava - 30) { b.n = 1; s.events.push({ e: 'splash', x: b.x, y: b.lava }); }
    } else if (b.st === 'stalk') { b.y = b.lava + 130; ease(Math.max(-430, Math.min(430, dx * 5)), 0, 8); b.ang = UP; if (b.t > 1.3) { go('swell'); s.events.push({ e: 'swell', x: b.x, y: b.lava }); } }
    else if (b.st === 'swell') { b.y = b.lava + 130; b.vx = b.vy = 0; if (b.t > 0.6) { go('erupt'); b.vy = -780; s.events.push({ e: 'splash', x: b.x, y: b.lava }, { e: 'jet', x: b.x, y: b.y }); } }
    else if (b.st === 'erupt') { b.ang = UP; if (b.y < y0 - 30) { s.events.push({ e: 'slam', x: b.x, y: top }); b.vy = 60; go('rest'); } }
    else if (b.st === 'grab') { // you are up in the way in, where it does not fit. An arm does
      const gx = 30 * T - b.x, gy = y0 + 40 - b.y; ease(Math.max(-240, Math.min(240, gx * 2)), Math.max(-240, Math.min(240, gy * 2)), 4); turn(UP, 4);
      b.path = lure(s, dt, b.t > 0.7);
      if (p.y > top + 60 || b.t > 5) { b.path = null; go('drift'); b.wait = 0.7; }
    } else if (b.st === 'stone') {
      if (b.t > SQUID.stone) { go('heat'); s.events.push({ e: 'heat', x: b.x, y: b.y }); }
    } else if (b.st === 'heat' && b.t > SQUID.heat) { // and it bursts out of what is left of its shell
      s.events.push({ e: 'burst', x: b.x, y: b.y });
      if (d < SQUID.blast) hurt(s, 28, b.x, b.y, b.name);
      p.vx += dx / d * 300 * (d < 320); p.vy += dy / d * 300 * (d < 320);
      if (b.hp <= shell(b) && b.phase < 2) { b.phase++; b.since = 1; b.last = ''; s.events.push({ e: 'shell', left: SQUID.shells - b.phase }); if (b.phase === 2) s.events.push({ e: 'lava', x: b.x, y: ARENA.y1 * T }); }
      for (let k = 0; k < 9; k++) { bolt(s, b.x, b.y, k / 9 * 6.2832 + s.R() * 0.4, 190 + s.R() * 70, 10, 'a chunk of hot rock'); const q = s.bolts[s.bolts.length - 1]; q.rock = true; q.seed = s.R(); q.r = 10; }
      go('roar');
    }

    b.x += b.vx * dt; b.y += b.vy * dt;
    if (cold && (fling || b.st === 'jet' || b.st === 'erupt' || b.st === 'rest') && b.y < b.lava - 70 && soaked(b, cold)) chill();
    else if (b.col && !still && !b.under && b.st !== 'jet' && b.st !== 'erupt') { // the rest of the time it knows better, and keeps well clear
      const off = b.x - b.col.x, side = off < 0 ? -1 : 1, need = 165 - Math.abs(off); if (need > 0) { b.x += side * Math.min(need, 260 * dt); if (b.vx * side < 0) b.vx = 0; }
    }
    b.x = Math.max(x0 - 30, Math.min(x1 + 30, b.x)); if (!b.under && b.st !== 'plunge' && b.st !== 'erupt') b.y = Math.max(top + 60, Math.min(deck - 60, b.y));

    // Arms. Left alone they trail and curl; each attack tells the ones it needs where to be.
    if (b.st !== 'stone' && b.st !== 'heat') b.arms.forEach((a, i) => {
      a.t += dt;
      const r = stem(b, i), wheel = b.st === 'whirl' && i < 5, up = b.st === 'embers', f = i - 3.5; let k = 5, tx, ty;
      a.hub += ((wheel ? 1 : 0) - a.hub) * Math.min(1, 5 * dt);
      const out = (w, L) => { tx = r.x + Math.cos(w) * L; ty = r.y + Math.sin(w) * L; };
      if (a.st === 'rear') {
        if (a.t < 0.5) { const q = lead(0.16), qx = q.x - r.x, qy = q.y - r.y, l = Math.hypot(qx, qy) || 1, m = Math.min(SQUID.reach, l + 24); a.gx = r.x + qx / l * m; a.gy = r.y + qy / l * m; }
        const w = Math.atan2(a.gy - r.y, a.gx - r.x), away = Math.cos(w) > 0 ? -1 : 1; out(w + away * 1.5, 190); k = 9;
        if (a.t > 0.72) { a.st = 'hit'; a.t = 0; s.events.push({ e: 'whip', x: a.gx, y: a.gy }); }
      } else if (a.st === 'hit') { tx = a.gx; ty = a.gy; k = 26; swat(i, 5, 22); if (a.t > 0.17) { a.st = 'stuck'; a.t = 0; s.events.push({ e: 'thud', x: a.gx, y: a.gy }); } }
      else if (a.st === 'stuck') { tx = a.gx; ty = a.gy; k = 20; if (a.t > 1.1) a.st = 'idle'; }
      else if (wheel) { out(b.spin + i / 5 * 6.2832, 320 * Math.min(1, b.t / 0.8) * Math.min(1, Math.max(0.3, (4.2 - b.t) * 2))); k = 12; }
      else if (up) out(b.ang + f * 0.33 + (f > 0 ? 0.55 : -0.55), 200 + 16 * Math.sin(b.clock * 9 + i));
      else if (b.st === 'aim' || fling || b.st === 'plunge') out(b.ang + Math.PI - f * 0.05, b.st === 'aim' ? 120 : 250);
      else out(b.ang + Math.PI - f * 0.27 + 0.22 * Math.sin(b.clock * 1.3 + i * 2.1), 185 + 40 * Math.sin(b.clock * 0.9 + i * 1.9));
      const q = Math.min(1, k * dt); a.x += (tx - a.x) * q; a.y += (ty - a.y) * q;
    });

    // Its body: solid once it is stone, a hot stove the rest of the time.
    const h = b.under ? { gap: 99 } : hide(b, p.x, p.y);
    if (h.gap < YOU && b.st !== 'grab') {
      if (fling) hurt(s, 34, b.x, b.y, b.name); else if (!still && b.st !== 'wake' && b.st !== 'roar') hurt(s, 12, b.x, b.y, b.name);
      const nx = p.x + h.x * (YOU - h.gap), ny = p.y + h.y * (YOU - h.gap); if (!blocked(s, nx, ny, 10)) { p.x = nx; p.y = ny; }
    }
  }

  // Gravebelly, the ghost whale. He swims through stone and nothing gets through his blubber. Bait him into
  // blowing, hit the open blowhole until he chokes, swim in through his mouth, and cut at his heart before
  // the acid comes up. A place in him is measured from his middle: ahead towards his nose, and down.
  const WHALE = { gone: 720, hp: 1, cracks: 3, knots: [[[-10, 62], [-110, -78]], [[45, 60], [-60, -86], [-135, 58]], [[50, -76], [5, 64], [-85, -88], [-130, 58]]], nose: 330, tail: -330, tall: 145, hole: 175, heart: { x: -212, y: -22 }, back: -272, gullet: 130, gape: 8, shut: 13, gap: 74 };
  const veiled = b => Math.max(0, Math.min(1, (700 - Math.max(ARENA.x0 * T - b.x, b.x - ARENA.x1 * T)) / 230)); // how much of him still shows through the stone
  const inner = b => (b.dir > 0 ? 1 : -1);
  const within = (b, x, y) => ({ x: (x - b.x) * inner(b), y: y - b.y }), beyond = (b, x, y) => ({ x: b.x + x * inner(b), y: b.y + y });
  const girth = x => { const k = Math.abs(x - 60) / (x > 60 ? 270 : 390); return k >= 1 ? 0 : WHALE.tall * Math.sqrt(1 - k ** (x > 60 ? 4 : 2.4)); }; // half as tall as he is, this far along
  function cavity(x) { // roof and floor of his insides, this far along
    if (x >= WHALE.gullet) return [-25, 70];
    const r = Math.sqrt(Math.max(0, 1 - Math.abs((x + 75) / 205) ** 3)), top = -2 - 108 * r, low = 2 + 110 * r;
    return x > 85 ? [Math.min(top, -25), Math.max(low, 70)] : [top, low];
  }
  const blow = b => beyond(b, WHALE.hole, -girth(WHALE.hole) - 4), heart = b => beyond(b, WHALE.heart.x, WHALE.heart.y);
  // What guards his heart: glowing knots all over his insides. Every one has to go out before it can be cut, and
  // the acid reaches the low ones first. A knot stays out until he heals.
  const knots = b => (b.knots || []).filter(q => !q.out).map(q => ({ ...beyond(b, q.x, q.y), q })), tie = n => WHALE.knots[n].map(([x, y]) => ({ x, y, out: false }));
  function beach(b) { Object.assign(b, { knots: tie(0), st: 'sleep', t: 0, hp: b.maxHp, x: (ARENA.x0 - 17) * T, y: 194 * T, dir: 1, vx: 0, vy: 0, clock: 0, phase: 0, cracks: 0, raw: 0, in: false, acid: 0, jaw: 0, last: '', since: 0, hid: 0, waves: [], drip: 0, visits: b.visits || 0, sated: false }); }
  function strikeWhale(s, x0, y0, x1, y1, power, spear) {
    const b = s.boss, soft = b.in ? heart(b) : blow(b);
    for (let j = 0; j <= 8; j++) {
      const x = x0 + (x1 - x0) * j / 8, y = y0 + (y1 - y0) * j / 8, d = Math.hypot(x - soft.x, y - soft.y);
      if (b.in) {
        const k = knots(b), hit = k.find(o => Math.hypot(o.x - x, o.y - y) < 34);
        if (hit) { hit.q.out = true; b.flash = 0.12; s.events.push({ e: 'knot', x: hit.x, y: hit.y, left: k.length - 1 }); return true; }
        if (d > 42) continue;
        if (k.length && !b.sated) { s.events.push({ e: 'veiled', x, y }); return true; }
        const floor = shell(b), cut = Math.round(power * 1.4);
        if (b.sated) { s.events.push({ e: 'hit', x, y, amount: 0, hide: true, soft: true }); return true; }
        if (b.hp - cut <= 0) { wound(s, b, b.hp, x, y, true); return true; }
        s.events.push({ e: 'crit', x, y, amount: Math.min(cut, b.hp - floor) }); b.flash = 0.12; b.hp = Math.max(floor, b.hp - cut);
        if (b.hp <= floor) { b.sated = true; b.t = Math.max(b.t, WHALE.shut - 4.2); s.events.push({ e: 'convulse', x, y }); } // enough for one visit: get out
        return true;
      }
      if (d < (s.using === 'net' ? 74 : 36) && b.raw > 0) {
        b.cracks++; b.flash = 0.15; s.events.push({ e: 'crack', x, y, left: Math.max(0, WHALE.cracks - b.cracks) }); // a net is wide, so it is the easiest to land from afar
        if (b.cracks >= WHALE.cracks) { b.st = 'gape'; b.t = 0; b.cracks = 0; b.raw = 0; b.waves = []; s.bolts = []; s.air = Math.min(s.maxAir, s.air + 45); s.events.push({ e: 'gag', x: b.x, y: b.y }); }
        return true;
      }
      const q = within(b, x, y); if (Math.abs(q.y) < girth(q.x)) { s.events.push({ e: 'blubber', x, y }); return true; }
    }
    return false;
  }
  // His song. The openings make a pattern you can read from across the room, and every one is within a swim of the
  // one before, whatever fins you have on. In later rounds the openings drift, and then the last walls echo back.
  const SONG = { leap: [0.72, 0.8, 0.86], walls: [6, 8, 10], every: [1.15, 1.05, 0.95], gap: [74, 70, 66], sway: [0, 26, 34], echo: [0, 0, 3], hold: 0.45, speed: 285 };
  function compose(s, b) {
    const r = b.phase, n = SONG.walls[r], lo = ARENA.y0 * T + 95 + SONG.sway[r], hi = ARENA.y1 * T - 95 - SONG.sway[r], clamp = y => Math.max(lo, Math.min(hi, y));
    const step = Math.min(hi - lo, Math.max(110, Math.min(250, swim(s))) * SONG.every[r] * SONG.leap[r]), tunes = ['stairs', 'zigzag', 'snake', 'leaps'].filter(k => k !== b.tune), y0 = clamp(s.p.y), mid = (lo + hi) / 2, out = [];
    b.tune = tunes[Math.floor(s.R() * tunes.length)]; let y = y0, d = y0 < mid ? 1 : -1; const tall = Math.min((hi - lo) / 2, step * 1.3), turn = step / tall, from = Math.asin(Math.max(-1, Math.min(1, (y0 - mid) / tall)));
    for (let i = 0; i < n; i++) {
      out.push(clamp(y));
      if (b.tune === 'stairs') { if (y + d * step * 0.7 > hi || y + d * step * 0.7 < lo) d = -d; y += d * step * 0.7; } // down the steps and up again
      else if (b.tune === 'zigzag') { y += d * step * (d === (y0 < mid ? 1 : -1) ? 1 : 0.72); d = -d; } // to and fro, creeping across the room
      else if (b.tune === 'snake') y = mid + tall * Math.sin(from + (i + 1) * turn * 0.9);
      else { if (i % 3 !== 1) { d = y + step > hi ? -1 : y - step < lo ? 1 : s.R() < 0.5 ? 1 : -1; y += d * step; } } // two the same, then a leap
      y = clamp(y);
    }
    return out;
  }
  function stepWhale(s, b, dt) {
    const p = s.p, inside = p.y > (ARENA.y0 + 1) * T, top = ARENA.y0 * T, deck = ARENA.y1 * T, X0 = ARENA.x0 * T, X1 = ARENA.x1 * T;
    if (b.jaw === undefined || !b.waves) beach(b);
    if (b.st === 'sleep') { if (inside) { b.st = 'wake'; b.t = 0; s.events.push({ e: 'song', x: b.x, y: b.y }, { e: 'whale' }); } return; }
    if (!inside && p.y < (ARENA.y0 - 6) * T) { beach(b); s.bolts = []; return; }
    const go = (st, t = 0) => { b.st = st; b.t = t; b.n = 0; }, w = inner(b), at = within(b, p.x, p.y), rage = b.phase, y0 = top + 152, y1 = deck - 150, far = WHALE.gone; // he only turns round once nobody can see him
    const ease = (vx, vy, k) => { b.vx += (vx - b.vx) * Math.min(1, k * dt); b.vy += (vy - b.vy) * Math.min(1, k * dt); }, level = y => Math.max(-150, Math.min(150, (Math.max(y0, Math.min(y1, y)) - b.y) * 1.8));
    const berthed = 195.5 * T + Math.max(-50, Math.min(50, (p.y - 194 * T) * 0.3)); // floats low, so there is always room over his head
    let jaw = 0.05; b.clock += dt; b.raw = Math.max(0, b.raw - dt); b.hid = p.y < top + 20 && !b.in ? b.hid + dt : 0;

    if (b.st === 'wake') { ease(b.x < 17 * T ? 260 : 0, 0, 1.5); if (b.t > 3) { go('drift'); b.wait = 0.8; } }
    else if (b.st === 'drift') { // hangs across from you, his nose a little below you, daring you to swim over him
      const gx = Math.max(X0 + 70, Math.min(X1 - 70, p.x - w * 470)) - b.x;
      ease(Math.max(-70, Math.min(130, gx * w)) * w, level(berthed) + 12 * Math.sin(b.clock * 1.3), 2);
      const over = at.x > 40 && at.x < 330 && at.y < -90; b.over = over ? (b.over || 0) + dt : 0;
      if (b.hid > 0.7) { go('draw'); s.events.push({ e: 'inhale', x: b.x, y: b.y }); }
      else if (at.x < -40) { go(b.last !== 'tail' && at.x > -520 ? 'tail' : 'leave'); b.last = b.st; b.sing = false; s.events.push({ e: 'growl', x: b.x, y: b.y }); }
      else if (b.over > 0.35 || b.t > b.wait) {
        const odds = { spout: 1.5 + b.since * 1.5, leave: 3.5, waves: 1.5, gulp: rage ? 3 : 1.5 }; delete odds[b.last];
        let pick = 'spout'; if (b.over <= 0.35 && b.since < 2) { let roll = s.R() * Object.values(odds).reduce((n, q) => n + q, 0); for (const k in odds) { pick = k; if ((roll -= odds[k]) <= 0) break; } }
        b.since = pick === 'spout' ? 0 : b.since + 1; b.last = pick; b.wait = 0.6 + s.R() * 0.5 - rage * 0.15; b.sing = true; b.gy = p.y;
        go(pick); s.events.push({ e: pick === 'gulp' ? 'inhale' : 'growl', x: b.x, y: b.y });
      }
    } else if (b.st === 'spout') { // trembles, blows, and is left with his blowhole wide open
      ease(0, b.t < 0.75 ? 20 : 0, 3);
      if (!b.n && b.t > 0.8) { b.n = 1; b.raw = 3.4 - rage * 0.35; const q = blow(b); s.events.push({ e: 'spout', x: q.x, y: q.y }); }
      if (b.t > 0.8 && b.t < 1.45) { const q = blow(b); if (Math.abs(p.x - q.x) < 40 && p.y < q.y + 10) { hurt(s, 20, p.x, q.y, b.name); p.vy = -420; } }
      if (b.t > 0.8 && b.raw <= 0) go('drift');
    } else if (b.st === 'waves') { // sings walls of sound. Each has one way through
      ease(0, level(194 * T) * 0.5, 2); jaw = 0.3;
      if (b.n < 3 + rage && b.t > 0.7 + b.n * (1.05 - rage * 0.08)) {
        b.n++; b.gy = Math.max(top + 95, Math.min(deck - 95, b.gy + (s.R() - 0.5) * 380));
        b.waves.push({ x: b.x + w * 300, dir: w, y: b.gy, at: b.gy, gap: WHALE.gap, t: 0 }); s.events.push({ e: 'wave', x: b.x + w * 300, y: b.gy });
      }
      if (b.t > 0.7 + (3 + rage) * 1.05 + 0.6) go('drift');
    } else if (b.st === 'tail') { ease(0, 0, 4); if (b.t > 0.6 && !b.n) { b.n = 1; s.events.push({ e: 'swish', x: b.x - w * 420, y: b.y }); if (at.x < -240 && at.x > -560 && Math.abs(at.y) < 150) { hurt(s, 20, b.x, b.y, b.name); p.vx = -w * 620; p.vy = Math.sign(at.y || 1) * 260; } } if (b.t > 1.1) go('leave'); }
    else if (b.st === 'leave') { // out through the wall
      ease(w * 520, 0, 2.2); if (w > 0 ? b.x > X1 + far : b.x < X0 - far) { go(b.sing ? 'sing' : 'enter'); b.dir = -w; b.y = 194 * T; b.vx = b.vy = 0; }
    } else if (b.st === 'sing') { // his face comes back through the stone, and the walls of sound come out of it one after another
      const x = w > 0 ? X0 - 230 : X1 + 230; ease((x - b.x) * 3, 0, 6); if (!b.n && !b.told) { b.told = true; s.events.push({ e: 'choir', x: b.x, y: b.y }); }
      if (b.t < dt * 1.5) { b.song = compose(s, b); s.events.push({ e: 'song', x: b.x, y: b.y }); }
      const n = b.song.length; jaw = b.n < n ? 0.3 + 0.25 * Math.max(0, Math.sin(b.clock * 6)) : 0.1;
      if (b.n < n && b.t > 1 + b.n * SONG.every[rage]) {
        const q = { x: w > 0 ? X0 - 10 : X1 + 10, dir: w, at: b.song[b.n], y: b.song[b.n], gap: SONG.gap[rage], sway: SONG.sway[rage], hold: SONG.hold, echo: b.n >= n - SONG.echo[rage], t: 0 };
        if (q.sway) q.y = q.at + q.sway * Math.sin(q.at); b.waves.push(q); b.n++; s.events.push({ e: 'wave', x: q.x, y: q.y, note: 1 - (q.at / T - ARENA.y0) / (ARENA.y1 - ARENA.y0) });
      }
      if (b.hid > 1.2) { b.waves = []; go('enter'); b.wait = 0; } // no sitting it out in the way in
      else if (b.n >= n && b.waves.length < 2 && !b.waves.some(q => q.echo || q.back)) go('enter');
    }
    else if (b.st === 'enter') { ease(w * ((w > 0 ? X0 - b.x : b.x - X1) > 380 ? 520 : 230), level(berthed), 2); if (w > 0 ? b.x > X0 + 90 : b.x < X1 - 90) go('drift'); }
    else if (b.st === 'gulp') { // drinks the whole room. Go down his throat and you are in there early, and the acid is already up
      jaw = 1; ease(0, level(p.y - 20) * 0.3, 2);
      const m = beyond(b, 300, 22), mx = m.x - p.x, my = m.y - p.y, d = Math.hypot(mx, my) || 1;
      if (at.x > 200 && b.t > 0.5) { const f = 560 * Math.max(0.3, 1 - d / 1100); p.vx += mx / d * f * dt; p.vy += my / d * f * dt; }
      if (b.t > 3) go('drift');
      else if (d < 62) { hurt(s, 18, b.x, b.y, b.name); swallow(true); }
    } else if (b.st === 'draw') { // you are up in the way in: he gets under it and drinks you out
      jaw = 1; ease(Math.max(-300, Math.min(300, (30 * T - w * 330 - b.x) * 2)), level(y0 + 40), 3); if (b.t > 0.7) lure(s, dt, true); if (p.y > top + 60 || b.t > 5) { go('drift'); b.wait = 0.8; }
    } else if (b.st === 'gape') { // choking. His mouth falls open, and that is your way in
      jaw = Math.min(1, b.t * 1.6); ease((Math.max(X0 + 360, Math.min(X1 - 360, b.x)) - b.x) * 2.2, (deck - 172 - b.y) * 1.6, 4);
      if (b.t > 0.6 && at.x < 318 && at.x > 180 && at.y > -25 && at.y < 74) swallow(false);
      else if (b.t > WHALE.gape) { go('roar'); s.events.push({ e: 'song', x: b.x, y: b.y }); }
    } else if (b.st === 'belly') {
      const left = WHALE.shut - b.t; jaw = Math.min(1, Math.max(0.1, left * 0.8));
      ease(Math.cos(b.clock * 0.9) * 20 + (Math.max(X0 + 360, Math.min(X1 - 360, b.x)) - b.x) * 1.5, Math.sin(b.clock * 1.4) * 14 + (deck - 172 - b.y), 3);
      b.acid += dt * (b.sated ? 3 : 1) / 16 * (1 + rage * 0.12);
      if (b.n < 1 && left < 4) { b.n = 1; s.events.push({ e: 'acid', x: p.x, y: p.y }); }
      s.bolts = s.bolts.filter(q => within(b, q.x, q.y).y < tide(b));
      if (rage) { b.drip -= dt; if (b.drip <= 0) { b.drip = rage > 1 ? 0.45 : 0.75; const x = -240 + s.R() * 330, q = beyond(b, x, cavity(x)[0] + 8); bolt(s, q.x, q.y, Math.PI / 2, 40, 9, 'stomach acid'); const o = s.bolts[s.bolts.length - 1]; o.wait = 0.6; o.acid = true; o.r = 7; } }
      if (left <= 0) { // he cannot keep you down
        const m = beyond(b, 375, 22); p.x = Math.max(X0 + 14, Math.min(X1 - 14, m.x)); p.y = m.y; p.vx = w * 560; p.vy = -60; b.in = false; hurt(s, 12, b.x, b.y, 'stomach acid'); s.events.push({ e: 'belch', x: m.x, y: m.y }); out();
      }
    } else if (b.st === 'roar') { ease(0, level(b.y - 60), 2); jaw = 0.5; if (b.t > 1.2) { go('leave'); b.sing = true; b.last = 'leave'; b.since = 1; } }

    function swallow(early) { go('belly'); b.in = true; b.visits++; b.sated = false; b.acid = early ? 0.25 : 0; s.bolts = []; b.waves = []; if (early) { const q = beyond(b, 150, 22); p.x = q.x; p.y = q.y; p.vx = -w * 200; p.vy = 0; }
      if (b.visits < 4) for (const [k, x] of [[2, -60], [3, 20], [2, 60]]) { const o = ORES[k], q = beyond(b, x, cavity(x)[1] - 14); s.drops.push({ x: q.x, y: q.y, item: { name: o.name, value: Math.round(o.value * s.mul.value), kg: o.kg, ore: k }, t: 0, eaten: true }); } // other divers' treasure
      s.events.push({ e: 'swallow', x: b.x, y: b.y, early }); }
    function out() { b.in = false; s.bolts = []; if (b.hp <= shell(b) && b.phase < 2) { b.phase++; b.knots = tie(b.phase); s.events.push({ e: 'shell', left: 3 - b.phase }); } b.sated = false; go('roar'); s.events.push({ e: 'song', x: b.x, y: b.y }); }

    const ox = b.x, oy = b.y; b.x += b.vx * dt; b.y += b.vy * dt; b.jaw += (jaw - b.jaw) * Math.min(1, 8 * dt);
    if (b.in) { // you, the loot and the drips all ride along with him
      const mx = b.x - ox, my = b.y - oy; p.x += mx; p.y += my; for (const q of s.bolts) { q.x += mx; q.y += my; }
      for (const q of s.drops) if (q.eaten) { q.x += mx; q.y += my; }
      const q = within(b, p.x, p.y);
      if (q.x > 335) { s.events.push({ e: 'escape', x: p.x, y: p.y }); out(); }
      else {
        q.x = Math.max(WHALE.heart.x + 36, q.x); /* his heart fills the back */ const [a, z] = cavity(q.x), y = Math.max(a + YOU + 3, Math.min(z - YOU - 3, q.y)); if (y !== q.y) p.vy *= 0.5;
        const to = beyond(b, q.x, y); p.x = to.x; p.y = to.y;
        if (y + 6 > tide(b)) hurt(s, 13, p.x, p.y + 30, 'stomach acid');
      }
    } else { // blubber: it shoves you aside, and hits like a train when he means it
      const q = within(b, p.x, p.y), g = girth(q.x) + YOU, mouth = b.jaw > 0.5 && q.x > 170 && q.y > -30 && q.y < 80;
      if (!mouth && Math.abs(q.y) < g && g > YOU + 2) {
        if (b.st === 'leave' && Math.abs(b.vx) > 300) hurt(s, 20, b.x, b.y, b.name);
        const side = q.y < 0 ? -1 : 1, nose = q.x > 250 ? 330 + YOU - q.x : 1e9, up = g - Math.abs(q.y), nx = p.x + (nose < up ? w * nose : 0), ny = p.y + (nose < up ? 0 : side * up), k = Math.min(1, 14 * dt), X = p.x + (nx - p.x) * k, Y = p.y + (ny - p.y) * k;
        if (!blocked(s, X, Y, 10)) { p.x = X; p.y = Y; }
      }
    }
    b.waves = b.waves.filter(q => {
      q.t += dt; const was = q.x; if (!q.hold || q.t > q.hold) q.x += q.dir * SONG.speed * dt;
      if (q.sway) q.y = q.at + q.sway * Math.sin(q.t * 1.5 + q.at);
      if (q.echo && (q.dir > 0 ? q.x > X1 - 12 : q.x < X0 + 12)) { q.x = q.dir > 0 ? X1 - 12 : X0 + 12; q.dir = -q.dir; q.echo = false; q.back = true; q.hold = q.t + 0.3; s.events.push({ e: 'echo', x: q.x, y: q.y }); }
      if ((was - p.x) * (q.x - p.x) <= 0 && was !== q.x && Math.abs(p.y - q.y) > q.gap - 6 && inside) { hurt(s, 17, q.x - q.dir * 30, p.y, b.name); s.events.push({ e: 'shove', x: p.x, y: p.y }); }
      return q.x > X0 - 30 && q.x < X1 + 30;
    });
  }
  const tide = b => 112 - 175 * Math.min(1, b.acid); // how high the acid is, on the same scale as cavity()

  // Livewire, the electric eel. It loops its whole body around you and squeezes. Its hide is like rubber, but
  // while it squeezes the organs that power it light up: put them all out before the loop closes and it drops
  // limp, which is the only time it can really be hurt. The second round it hunts you instead, live from nose to
  // tail and charging up, and only the tip of its tail is soft. Or it dives into the walls and stitches the room, until it gets its head stuck. It never does the
  // same one twice running. Its hide evens blades out, and a limp eel always stays limp.
  const EEL = { hp: 0.86, tough: 460, thick: 55, pass: 960, tail: 54, cuts: 3, charge: 20, blast: 60, dull: 15, open: 205, bend: 4.5, n: 58, gap: 27, wide: 235, tight: 52, wrap: 48, organs: [[7, 18, 29, 40], [5, 14, 23, 32, 41], [4, 12, 20, 28, 36, 44]], time: [9.5, 9.5, 9.5], stun: 5.2, wake: 1.5, crush: 60, front: 13, rounds: 3, box: 270 };
  const angle = a => ((a + Math.PI) % 6.2832 + 6.2832) % 6.2832 - Math.PI;
  const eelR = i => 25 * (1 - 0.8 * (i / (EEL.n - 1)) ** 2.4); // half as thick as it is drawn, head to tail
  // Where every part of it belongs when coiled: a spiral, head innermost, so it winds round itself as it tightens.
  function spiral(b) {
    const out = [], wrap = 8 + (EEL.wrap - 8) * Math.max(0, Math.min(1, (EEL.wide - b.R) / 30)); let th = 0;
    for (let i = 0; i < EEL.n; i++) { const r = b.R + wrap * th / 6.2832, a = b.turn - b.w * th; out.push({ x: b.cx + Math.cos(a) * r, y: b.cy + Math.sin(a) * r, th }); th += EEL.gap / r; }
    return out;
  }
  // Limp, the coil falls open: most of a circle, then its tail curls away outwards, leaving a way out by its head.
  function slackened(b) {
    const out = []; let h = b.turn - b.w * Math.PI / 2, x = b.cx + Math.cos(b.turn) * b.R, y = b.cy + Math.sin(b.turn) * b.R, th = 0, far = 0;
    for (let i = 0; i < EEL.n; i++) { out.push({ x, y }); if (th < EEL.bend) { const q = EEL.gap / b.R; th += q; h -= b.w * q; } else { far += EEL.gap; h += b.w * EEL.gap / Math.max(48, 92 - far * 0.07); } x += Math.cos(h) * EEL.gap; y += Math.sin(h) * EEL.gap; }
    return out;
  }
  function curl(b) { // whole again, and asleep in a coil
    Object.assign(b, { st: 'sleep', t: 0, hp: b.maxHp, vx: 0, vy: 0, clock: 0, phase: 0, w: 1, side: 1, up: 1, R: EEL.tight + 6, turn: 0, cx: 30 * T, cy: 196 * T, spin: 0, rev: 1, v: 0, live: 0, since: 1, last: '', n: 0, hid: 0, coils: 0, cuts: 0, dim: 0, loop: false, big: '', out: [], arcs: [], path: null, road: null, lane: null, wait: 1 });
    b.body = spiral(b).map(q => ({ x: q.x, y: q.y })); b.x = b.body[0].x; b.y = b.body[0].y; b.trail = null; b.ang = Math.PI / 2;
  }
  // The organs that are lit right now, as things to aim at.
  const organs = b => b.st === 'coil' ? EEL.organs[b.phase].filter(i => !b.out.includes(i)).map(i => b.body[i]) : b.st === 'hunt' ? (b.dim > 0 ? [] : [b.body[EEL.tail]]) : b.st === 'stun' ? [bossEye(b), ...EEL.organs[b.phase].map(i => b.body[i]).filter(q => q.x > ARENA.x0 * T && q.x < ARENA.x1 * T && q.y > ARENA.y0 * T && q.y < ARENA.y1 * T)] : [];
  function strikeEel(s, x0, y0, x1, y1, power, spear) {
    const b = s.boss, soft = b.st === 'stun', at = []; { const c = b.maxHp / EEL.thick * (spear ? 2 : 1); power = c * Math.pow(power / c, 0.55); } // thick hide: a better blade is always better, but never by as much as it says
    for (let j = 0; j <= 8; j++) at.push([x0 + (x1 - x0) * j / 8, y0 + (y1 - y0) * j / 8]);
    const lit = EEL.organs[b.phase].filter(i => !b.out.includes(i));
    let bump = null, hot = -1, low = 34; // the blade itself on an organ, or on the loop right in front of one
    for (const [x, y] of at) { if (!bump && b.body.some((q, i) => Math.hypot(q.x - x, q.y - y) < eelR(i) + (i < 2 ? 14 : 5))) bump = [x, y]; if (b.st === 'coil') for (const i of lit) { const d = Math.hypot(b.body[i].x - x, b.body[i].y - y); if (d < low) { low = d; hot = i; } } }
    if (hot < 0 && !bump) return false;
    if (b.st === 'coil' && hot < 0) { low = 98; const l = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / l, uy = (y1 - y0) / l; for (const i of lit) { const x = b.body[i].x - bump[0], y = b.body[i].y - bump[1], d = x * ux + y * uy; if (d > -24 && d < low && Math.abs(x * uy - y * ux) < 36) { low = d; hot = i; } } }
    if (b.st === 'coil' && hot >= 0) {
      const q = b.body[hot], cut = Math.round(power * 0.4); b.out.push(hot); b.hp = Math.max(1, b.hp - cut); b.flash = 0.12; b.R = Math.min(EEL.wide, b.R + 7); if (b.phase === 2) b.rev = -b.rev;
      s.events.push({ e: 'organ', x: q.x, y: q.y, amount: cut, left: lit.length - 1 });
      let left = lit.length - 1;
      if (left && s.using === 'trident') { // a trident earths it: the nearest one goes out as well
        const o = lit.filter(i => i !== hot).sort((i, j) => Math.abs(i - hot) - Math.abs(j - hot))[0], w = b.body[o]; b.out.push(o); left--; s.events.push({ e: 'leap', x: q.x, y: q.y, tx: w.x, ty: w.y }, { e: 'organ', x: w.x, y: w.y, amount: 0, left });
      }
      if (!left) { b.st = 'stun'; b.t = 0; b.loop = true; { const f = b.turn - b.w * EEL.bend, to = b.cx < 30 * T ? 0 : Math.PI; b.swing = angle(to - f); } b.arcs = []; b.live = 0; s.air = Math.min(s.maxAir, s.air + 30); s.events.push({ e: 'limp', x: b.cx, y: b.cy }); }
      return true;
    }
    if (b.st === 'hunt') {
      const q = b.body[EEL.tail]; if (b.dim > 0 || !at.some(([x, y]) => Math.hypot(q.x - x, q.y - y) < 32)) { if (!bump) return false; s.events.push({ e: 'rubber', x: bump[0], y: bump[1], hunt: true }); return true; }
      const cut = Math.round(power * 0.4); b.hp = Math.max(1, b.hp - cut); b.flash = 0.12; b.cuts++; b.dim = 1.8; s.events.push({ e: 'organ', x: q.x, y: q.y, amount: cut, left: EEL.cuts - b.cuts, tail: true });
      if (b.cuts >= EEL.cuts) { b.st = 'stun'; b.t = 0; b.loop = false; b.live = 0; b.dim = 0; s.air = Math.min(s.maxAir, s.air + 30); s.events.push({ e: 'limp', x: b.x, y: b.y }); }
      return true;
    }
    if (!soft) { s.events.push({ e: 'rubber', x: bump[0], y: bump[1], coil: b.st === 'coil' }); return true; }
    const [x, y] = bump, tender = organs(b).some(q => at.some(([m, n]) => Math.hypot(q.x - m, q.y - n) < 40)), cut = Math.max(1, Math.round(power * (tender ? 1 : 0.4)));
    if (b.hp - cut <= 0) { wound(s, b, cut, x, y, true); b.arcs = []; return true; }
    b.hp -= cut; b.flash = 0.1; s.events.push({ e: tender ? 'crit' : 'hit', x, y, amount: cut });
    return true;
  }
  function stepEel(s, b, dt) {
    const p = s.p, inside = p.y > (ARENA.y0 + 1) * T, top = ARENA.y0 * T, low = ARENA.y1 * T, X0 = ARENA.x0 * T, X1 = ARENA.x1 * T, N = b.body, H0 = N[0];
    if (b.st === 'sleep') { if (inside) { b.st = 'wake'; b.t = 0; s.events.push({ e: 'roar', x: b.x, y: b.y }, { e: 'eel' }); } return; }
    if (!inside && p.y < (ARENA.y0 - 6) * T) { curl(b); s.bolts = []; return; }
    const go = (st, t = 0) => { b.st = st; b.t = t; }, last = b.phase === 2, dx = p.x - b.x, dy = p.y - b.y, clamp = (v, a, z) => Math.max(a, Math.min(z, v));
    b.clock += dt; b.dir = Math.cos(b.ang) < 0 ? -1 : 1; b.hid = p.y < top + 20 ? b.hid + dt : 0;
    if (Math.abs(Math.cos(b.ang)) > 0.3) b.up = b.dir; const side = /ring|coil|stun|shed/.test(b.st) ? b.w : b.up; b.side += clamp(side - b.side, -5 * dt, 5 * dt); // rolls to keep its belly down, or towards you
    let live = 0; const jolt = (s, n, ...at) => hurt(s, Math.round(n * Math.max(1, Math.pow(s.maxHp / EEL.tough, 0.8))), ...at); // a diver built like a tank still feels it
    const rope = (from = 1) => { for (let i = from; i < N.length; i++) { const a = N[i - 1], q = N[i], x = q.x - a.x, y = q.y - a.y, l = Math.hypot(x, y) || 1; q.x = a.x + x / l * EEL.gap; q.y = a.y + y / l * EEL.gap; } };
    const inRoom = q => q.x > X0 && q.x < X1 && q.y > top && q.y < low;
    const lead = (from = 1) => { // its body swims the very path its head took, so its tail can never stall
      H0.x = b.x; H0.y = b.y; let q = b.trail;
      if (!q || Math.abs(b.clock - b.led) > dt * 1.5) { // it was lying some other way: carry on from there
        q = b.trail = N.map(o => ({ x: o.x, y: o.y })); b.ease = 0; const e = N[N.length - 1], f = N[N.length - 3], l = Math.hypot(e.x - f.x, e.y - f.y) || 1, was = inRoom(e);
        for (let n = 1; n <= 30; n++) { const o = { x: e.x + (e.x - f.x) / l * n * 20, y: e.y + (e.y - f.y) / l * n * 20 }; if (was && !inRoom(o)) break; q.push(o); }
      }
      b.led = b.clock; b.ease += 2.5 * dt; q[0].x = b.x; q[0].y = b.y; if (Math.hypot(b.x - q[1].x, b.y - q[1].y) >= 5) q.unshift({ x: b.x, y: b.y });
      const k = Math.min(1, b.ease); let at = 0, n = 1, i = 1; for (; n < q.length && i < N.length; n++) { const u = q[n - 1], v = q[n], l = Math.hypot(v.x - u.x, v.y - u.y); while (i < N.length && at + l >= i * EEL.gap) { if (i >= from) { const f = (i * EEL.gap - at) / l; N[i].x += (u.x + (v.x - u.x) * f - N[i].x) * k; N[i].y += (u.y + (v.y - u.y) * f - N[i].y) * k; } i++; } at += l; }
      if (i >= N.length) q.length = Math.min(q.length, n + 40); else rope(Math.max(i, from)); if (from > 1) rope(from);
    };
    const swimTo = (x, y, v, rate, sway = 0.45) => { // always moving, always weaving
      b.ang += clamp(angle(Math.atan2(y - b.y, x - b.x) - b.ang), -rate * dt, rate * dt); b.v += (v - b.v) * Math.min(1, 4 * dt);
      const a = b.ang + Math.sin(b.clock * 6.5) * sway, ox = b.x, oy = b.y; b.x = clamp(b.x + Math.cos(a) * b.v * dt, X0 + 34, X1 - 34); b.y = clamp(b.y + Math.sin(a) * b.v * dt, top + 34, low - 34);
      b.vx = (b.x - ox) / dt; b.vy = (b.y - oy) / dt; lead();
    };
    const orbit = (far, v) => { const a = Math.atan2(b.y - p.y, b.x - p.x) + b.w * 0.8; swimTo(clamp(p.x + Math.cos(a) * far, X0 + 70, X1 - 70), clamp(p.y + Math.sin(a) * far, top + 70, low - 70), v, 3.4); };
    const touching = (more, n = 99) => N.some((q, i) => i < n && Math.hypot(q.x - p.x, q.y - p.y) < eelR(i) + YOU + more);

    if (b.st === 'wake') { swimTo(30 * T, top + 170, 150, 3); if (b.t > 1.7) { go('drift'); b.wait = 0.6; } }
    else if (b.st === 'drift') {
      orbit(275, 215 + 25 * b.phase);
      if (b.hid > 0.7) { go('fetch'); s.events.push({ e: 'growl', x: b.x, y: b.y }); }
      else if (b.t > b.wait) {
        const all = b.phase ? ['ring', 'hunt', 'weave'] : ['ring', 'weave']; // each round opens with something new, then anything but the last one
        let pick = !b.big ? ['ring', 'hunt', 'weave'][b.phase] : 'ring'; if (b.big) { const rest = all.filter(k => k !== b.big); pick = rest[Math.floor(s.R() * rest.length)]; }
        if (b.since < 1 + (b.phase < 1)) { const odds = { aim: 3, storm: b.phase ? 2.5 : 1.5, sparks: 2 }; delete odds[b.last]; let roll = s.R() * Object.values(odds).reduce((n, q) => n + q, 0); for (const k in odds) { pick = k; if ((roll -= odds[k]) <= 0) break; } b.last = pick; b.since++; }
        else if (b.big = pick, b.since = 0, pick === 'hunt') { b.cuts = 0; b.dim = 0; s.events.push({ e: 'hunt', x: b.x, y: b.y, n: EEL.cuts, first: !b.told2 }); b.told2 = true; }
        else if (pick === 'weave') { b.road = null; b.lane = null; s.events.push({ e: 'weave', x: b.x, y: b.y, first: !b.told3 }); b.told3 = true; }
        else { b.out = []; b.wound = -1; b.cx = clamp(p.x, X0 + EEL.box, X1 - EEL.box); b.cy = clamp(p.y, top + EEL.box, low - EEL.box); b.R = EEL.wide; b.spin = 0; b.rev = 1; }
        b.n = 0; b.wait = 0.3 + s.R() * 0.4; go(pick); s.events.push({ e: pick === 'ring' ? 'loop' : pick === 'weave' ? 'jet' : 'growl', x: b.x, y: b.y });
      }
    } else if (b.st === 'aim') { // gathers itself, crackling. Get off its line
      live = 0.35 + 0.35 * Math.sin(b.clock * 40); const set = last ? 0.72 : 0.85; swimTo(p.x + p.vx * 0.12, p.y + p.vy * 0.12, 26, b.t < set - 0.3 ? 9 : 0, 0); // then holds its line, so you can leave it
      if (b.t > set) { go('dash'); b.n++; b.v = 660; s.events.push({ e: 'jet', x: b.x, y: b.y }); }
    } else if (b.st === 'dash') { // and the front of it is live until it stops
      live = 1; const ox = b.x, oy = b.y; swimTo(b.x + Math.cos(b.ang) * 200, b.y + Math.sin(b.ang) * 200, 660, 0, 0.12);
      if (touching(-3, EEL.front)) jolt(s, 24, H0.x, H0.y, b.name);
      const wall = Math.hypot(b.x - ox, b.y - oy) < 660 * dt * 0.5;
      if (wall || b.t > 0.85) { if (wall) s.events.push({ e: 'slam', x: b.x, y: b.y }); if (b.n < 2 + b.phase) go('aim', 0.12); else go('drift'); }
    } else if (b.st === 'storm') { // hangs under the roof and calls lightning down in columns
      live = b.t > 0.8 ? 0.5 + 0.3 * Math.sin(b.clock * 30) : 0; swimTo(30 * T + Math.cos(b.clock * 1.4) * 170, top + 85 + Math.sin(b.clock * 2.8) * 30, 230, 4, 0.2);
      const n = 3 + b.phase;
      if (b.n < n && b.t > 1 + b.n * 1.2) { b.n++; const how = b.phase === 0 ? 0 : (b.n + b.phase) % 3; // columns, then rows from wall to wall, then a net of both
        if (how !== 1) for (let k = -6; k <= 6; k++) { const x = p.x + k * 185; if (x > X0 + 12 && x < X1 - 12) b.arcs.push({ x0: x, y0: top, x1: x, y1: low, t: 0, warn: how === 2 ? 1.05 : 0.9, seed: s.R() }); }
        if (how) for (let k = -5; k <= 5; k++) { const y = p.y + k * 165; if (y > top + 12 && y < low - 12) b.arcs.push({ x0: X0, y0: y, x1: X1, y1: y, t: 0, warn: how === 2 ? 1.05 : 0.9, seed: s.R() }); } s.events.push({ e: 'charge', x: b.x, y: b.y }); }
      if (b.t > 1 + n * 1.2 + 0.4) go('drift');
    } else if (b.st === 'sparks') { // spits balls of lightning that come after you
      orbit(300, 130); live = 0.25;
      if (b.n < 3 + b.phase && b.t > 0.7 + b.n * 0.4) { b.n++; bolt(s, b.x, b.y, Math.atan2(dy, dx) + (s.R() - 0.5) * 1.6, 165, 15, b.name); Object.assign(s.bolts[s.bolts.length - 1], { seek: 1.7, r: 11 }); s.events.push({ e: 'spit', x: b.x, y: b.y }); }
      if (b.t > 1.5 + b.phase * 0.4 + 0.7) go('drift');
    } else if (b.st === 'ring') { // races right round you, dragging the water with it
      const c = EEL.box, gx = clamp(p.x, X0 + c, X1 - c), gy = clamp(p.y, top + c, low - c), k = Math.min(1, 4 * dt); b.cx += (gx - b.cx) * k; b.cy += (gy - b.cy) * k;
      if (b.wound < 0) b.turn = Math.atan2(b.y - b.cy, b.x - b.cx); else { const q = 4.1 * dt; b.turn += b.w * q; b.wound += q; }
      const hx = b.cx + Math.cos(b.turn) * b.R - b.x, hy = b.cy + Math.sin(b.turn) * b.R - b.y, h = Math.hypot(hx, hy) || 1, m = Math.min(h, 1250 * dt); b.x += hx / h * m; b.y += hy / h * m; b.vx = b.vy = 0;
      b.ang += angle((b.wound < 0 ? Math.atan2(hy, hx) : b.turn + b.w * Math.PI / 2) - b.ang) * Math.min(1, 12 * dt); if (b.wound < 0 && h < 26) b.wound = 0;
      H0.x = b.x; H0.y = b.y; let i = 1; if (b.wound > 0) { const q = spiral(b); for (; i < N.length && q[i].th < b.wound; i++) { N[i].x += (q[i].x - N[i].x) * Math.min(1, 16 * dt); N[i].y += (q[i].y - N[i].y) * Math.min(1, 16 * dt); } } lead(i);
      const ex = b.cx - p.x, ey = b.cy - p.y, e = Math.hypot(ex, ey) || 1, keep = b.R - 70;
      if (b.t > 0.35 && e > keep) { const v = swim(s) * 1.5 + 160, z = Math.min(1, 7 * dt); p.vx += (ex / e * v - p.vx) * z; p.vy += (ey / e * v - p.vy) * z; }
      if (b.wound > 6 && e < b.R - 45) { go('coil'); s.events.push({ e: 'coil', x: b.cx, y: b.cy, n: EEL.organs[b.phase].length, first: !b.told }); b.told = true; b.zap = 1.6; b.coils++; } else if (b.t > 5) go('drift');
    } else if (b.st === 'coil') { // and squeezes
      b.R -= (EEL.wide - EEL.tight) / EEL.time[b.phase] * dt; b.spin += ((0.42 + 0.14 * b.phase) * b.rev - b.spin) * Math.min(1, 4 * dt); b.turn += b.w * b.spin * dt;
      const q = spiral(b), k = Math.min(1, 16 * dt); N.forEach((m, i) => { m.x += (q[i].x - m.x) * k; m.y += (q[i].y - m.y) * k; }); b.x = H0.x; b.y = H0.y; b.vx = b.vy = 0; b.ang += angle(b.turn + b.w * Math.PI / 2 - b.ang) * k;
      const ex = p.x - b.cx, ey = p.y - b.cy, e = Math.hypot(ex, ey) || 1, most = Math.max(4, b.R - 25 - YOU); live = 0.12 + 0.3 * (1 - (b.R - EEL.tight) / (EEL.wide - EEL.tight));
      if (e > most) { p.x = b.cx + ex / e * most; p.y = b.cy + ey / e * most; const out = (p.vx * ex + p.vy * ey) / e; if (b.R > 85 && out > 40) { if (p.safe <= 0) s.events.push({ e: 'shock', x: p.x + ex / e * 20, y: p.y + ey / e * 20 }); jolt(s, 7, p.x + ex, p.y + ey, b.name); } else if (out > 0) { p.vx -= ex / e * out; p.vy -= ey / e * out; } } // it stings, and it does not let you through
      b.zap -= dt;
      if (b.coils > 1 && b.zap <= 0 && b.R > 115) { // after the first time, sparks jump across the loop, right through where you are
        b.zap = 2.3; const a = s.R() * 3.1416, ux = Math.cos(a), uy = Math.sin(a), fx = p.x - b.cx, fy = p.y - b.cy, along = fx * ux + fy * uy, half = Math.sqrt(Math.max(1, along * along - (fx * fx + fy * fy - b.R * b.R)));
        b.arcs.push({ x0: p.x + ux * (-along - half), y0: p.y + uy * (-along - half), x1: p.x + ux * (-along + half), y1: p.y + uy * (-along + half), t: 0, warn: 0.85, seed: s.R() }); s.events.push({ e: 'charge', x: p.x, y: p.y });
      }
      if (b.R <= EEL.tight) { p.safe = 0; jolt(s, EEL.crush, b.cx, b.cy, b.name); b.arcs = []; s.events.push({ e: 'crush', x: p.x, y: p.y }); go('drift'); b.wait = 1.6; b.v = 300; }
    } else if (b.st === 'hunt') { // comes after you, all of it live but the end of its tail, and its charge builds
      const full = Math.min(1, b.t / EEL.charge), v = clamp(swim(s) * 0.98, 175, 275) * (0.92 + 0.07 * b.cuts) * Math.min(1, 0.45 + b.t * 0.5) * (b.dim > 1.1 ? 0.55 : 1); live = 0.3 + 0.6 * full; b.dim -= dt; // always a shade slower than you
      if (b.t >= EEL.charge - 5 && b.t - dt < EEL.charge - 5) s.events.push({ e: 'brim', x: b.x, y: b.y });
      swimTo(p.x, p.y, v, 2.1 + 0.25 * b.cuts, 0.3);
      if (b.t > 0.8 && touching(-4, N.length - EEL.dull)) jolt(s, 13, H0.x, H0.y, b.name);
      if (b.t > EEL.charge) { p.safe = 0; jolt(s, EEL.blast, b.x, b.y, b.name); s.events.push({ e: 'overload', x: p.x, y: p.y }); go('drift'); b.wait = 1.6; }
    } else if (b.st === 'weave') { // into the wall, round through the rock and back across the room, again and again
      const most = 4 + b.phase, wall = (x, y, ux, uy) => { // from a point inside, how far to the wall this way
        return Math.min(ux > 0 ? (X1 - x) / ux : ux < 0 ? (X0 - x) / ux : 1e9, uy > 0 ? (low - y) / uy : uy < 0 ? (top - y) / uy : 1e9); };
      const go2 = (pts, T0) => { b.road = { p: pts, t: 0, T: T0 }; };
      if (!b.road) { const w = b.x > 30 * T ? 1 : -1, x = w > 0 ? X1 : X0, l = 220; go2([[b.x, b.y], [b.x + Math.cos(b.ang) * l, b.y + Math.sin(b.ang) * l], [x - w * 160, clamp(b.y, top + 90, low - 90)], [x + w * 130, clamp(b.y, top + 90, low - 90)]], Math.max(0.7, (Math.abs(x - b.x) + 200) / 620)); b.leg = 'in'; b.n = 0; }
      const q = b.road; q.t += dt; const k = Math.min(1, q.t / q.T), i = 1 - k, [P0, P1, P2, P3] = q.p, f = j => P0[j] * i * i * i + 3 * P1[j] * i * i * k + 3 * P2[j] * i * k * k + P3[j] * k * k * k, ox = b.x, oy = b.y;
      b.x = f(0); b.y = f(1); if (Math.hypot(b.x - ox, b.y - oy) > 0.5) b.ang = Math.atan2(b.y - oy, b.x - ox); b.vx = (b.x - ox) / dt; b.vy = (b.y - oy) / dt; lead(); live = b.leg === 'in' && b.n === 0 ? 0.3 : 1;
      if (live > 0.5 && touching(-3)) jolt(s, 20, p.x - b.vx * 0.1, p.y - b.vy * 0.1, b.name);
      if (b.lane) { b.lane.t += dt; if (b.leg === 'over' && inRoom(b) && !b.lane.out) { b.lane.out = true; s.events.push({ e: 'breach', x: b.x, y: b.y }); } }
      if (k >= 1) {
        if (b.leg === 'over' && b.n >= most) { // one too many: its head is stuck fast
          b.st = 'stun'; b.t = 0; b.loop = false; b.live = 0; b.lane = null; b.road = null; s.air = Math.min(s.maxAir, s.air + 30); s.events.push({ e: 'slam', x: b.x, y: b.y }, { e: 'limp', x: b.x, y: b.y, stuck: true });
        } else if (b.leg === 'over' || b.n === 0 && b.leg === 'in') { // in the rock. Where will it come out? It lines up on you
          if (b.leg === 'over') s.events.push({ e: 'burrow', x: clamp(b.x, X0, X1), y: clamp(b.y, top, low) });
          const side = b.x < X0 ? 0 : b.x > X1 ? 1 : b.y < top ? 2 : 3, flat = side < 2, at = flat ? b.y : b.x, a0 = (flat ? top : X0) + 60, a1 = (flat ? low : X1) - 60, off = 190 + s.R() * 190; let to = at + (s.R() < 0.5 ? -1 : 1) * off; if (to < a0 || to > a1) to = at < (a0 + a1) / 2 ? at + off : at - off; to = clamp(to, a0, a1);
          const ex = side === 0 ? X0 : side === 1 ? X1 : to, ey = side === 2 ? top : side === 3 ? low : to; let tx = clamp(p.x, X0 + 30, X1 - 30), ty = clamp(p.y, top + 30, low - 30); if ((flat ? Math.abs(tx - ex) : Math.abs(ty - ey)) < 130) { tx = 30 * T; ty = 194 * T; } // pressed up against its wall, you are not on the line
          let ux = tx - ex, uy = ty - ey; const l = Math.hypot(ux, uy); ux /= l; uy /= l; const len = wall(ex + ux, ey + uy, ux, uy), gx = Math.cos(b.ang) * 260, gy = Math.sin(b.ang) * 260;
          b.lane = { x0: ex, y0: ey, x1: ex + ux * len, y1: ey + uy * len, t: 0, warn: 9, seed: s.R(), ux, uy, len }; b.n++; b.leg = 'round'; s.events.push({ e: 'charge', x: ex, y: ey, rock: true });
          go2([[b.x, b.y], [b.x + gx, b.y + gy], [ex - ux * 330, ey - uy * 330], [ex - ux * 60, ey - uy * 60]], 1.05 - 0.07 * b.phase);
        } else { const L = b.lane, end = b.n >= most ? L.len - 46 : L.len + 130, S0 = [L.x0 - L.ux * 60, L.y0 - L.uy * 60], at = z => [L.x0 + L.ux * z, L.y0 + L.uy * z]; b.leg = 'over'; go2([S0, at(-60 + (end + 60) / 3), at(-60 + (end + 60) * 2 / 3), at(end)], (end + 60) / EEL.pass); }
      }
    } else if (b.st === 'stun') { // slack in the water. Now
      if (b.loop) {
        const k = Math.min(1, 3.2 * dt), turn = b.swing * k; b.turn += turn; b.swing -= turn; b.R += (EEL.open - b.R) * k;
        const q = slackened(b), m = Math.min(1, (2 + b.t * 9) * dt); N.forEach((o, i) => { o.x += (clamp(q[i].x, X0 + 24, X1 - 24) - o.x) * m; o.y += (clamp(q[i].y + Math.sin(b.clock * 1.3 + i * 0.35) * 3, top + 24, low - 24) - o.y) * m; });
      } else N.forEach((q, i) => { if (!i || !inRoom(q)) return; q.x += Math.sin(b.clock * 1.3 + i * 0.35) * 5 * dt; if (q.y < low - 26) q.y += 6 * dt; });
      b.x = H0.x; b.y = H0.y; b.ang += angle(Math.atan2(H0.y - N[1].y, H0.x - N[1].x) - b.ang) * Math.min(1, 10 * dt);
      if (b.t > EEL.stun) { go('shed'); if (b.phase < EEL.rounds - 1 && b.hp <= b.maxHp * (1 - (b.phase + 1) / EEL.rounds)) { b.phase++; b.out = []; b.last = ''; b.big = ''; s.events.push({ e: 'shell', left: EEL.rounds - b.phase }); } s.events.push({ e: 'waking', x: b.x, y: b.y, loop: b.loop }); }
    } else if (b.st === 'shed') { // comes to with a jolt. Be out of the loop, and off its skin
      live = b.t < 0 ? 0 : 0.3 + 0.7 * Math.min(1, b.t) * Math.abs(Math.sin(b.clock * 24));
      if (b.t > EEL.wake) { if (touching(30) || b.loop && Math.hypot(p.x - b.cx, p.y - b.cy) < b.R) jolt(s, 34, H0.x, H0.y, b.name); s.events.push({ e: 'nova', x: b.x, y: b.y, cx: b.cx, cy: b.cy, R: b.loop ? b.R : 0 }); b.loop = false; go('drift'); b.v = 120; b.wait = 0.8; }
    } else if (b.st === 'fetch') { // you are up in the way in, where it does not fit. A current does
      swimTo(30 * T, top + 120, 330, 5); live = 0.6; b.path = lure(s, dt, b.t > 0.7);
      if (p.y > top + 60 || b.t > 5) { b.path = null; go('drift'); b.wait = 0.5; }
    }
    // Its body is solid. It nudges you aside, unless there is nowhere to go.
    if (!/ring|coil|hunt|wake|fetch|weave/.test(b.st)) for (let n = 0; n < 3; n++) {
      let hit = null, deep = 0; N.forEach((q, i) => { const over = eelR(i) + YOU - 3 - Math.hypot(q.x - p.x, q.y - p.y); if (over > deep) { deep = over; hit = q; } }); if (!hit) break;
      const x = p.x - hit.x, y = p.y - hit.y, l = Math.hypot(x, y) || 1, nx = p.x + x / l * deep, ny = p.y + y / l * deep; if (blocked(s, nx, ny, 10)) break; p.x = nx; p.y = ny; const into = (p.vx * x + p.vy * y) / l; if (into < 0) { p.vx -= x / l * into; p.vy -= y / l * into; }
    }
    if (b.st !== 'fetch') b.path = null;
    b.live += (live - b.live) * Math.min(1, 14 * dt);
    b.arcs = b.arcs.filter(q => { // a thin flicker shows where each one will be
      const was = q.t; q.t += dt; if (was < q.warn && q.t >= q.warn) s.events.push({ e: 'arc', x: (q.x0 + q.x1) / 2, y: p.y });
      if (q.t >= q.warn && q.t < q.warn + 0.22) { const lx = q.x1 - q.x0, ly = q.y1 - q.y0, k = clamp(((p.x - q.x0) * lx + (p.y - q.y0) * ly) / (lx * lx + ly * ly || 1), 0, 1), x = q.x0 + lx * k, y = q.y0 + ly * k; if (Math.hypot(p.x - x, p.y - y) < 14 + YOU) jolt(s, 22, x, y, b.name); }
      return q.t < q.warn + 0.34;
    });
  }

  // The Thousand Teeth: a hundred and eighty piranhas and one mind. The bar is simply how many are left. They
  // take shapes: a cloud, a giant fish, a wall with one way through, a ring. One of them glows gold: it does the
  // thinking. Hit that one and for a few seconds the rest forget what they were doing. Each shape puts it
  // somewhere you can reach if you are good: it is the giant's eye, it rides the edge of the gap, it runs with the ring.
  // The net takes a bite out of any shape, but for a while after they see the next one coming. A daze makes them
  // forget that too, and they bunch up worse than ever.
  const SWARM = { hp: 1.1, n: 180, thick: 145, tough: 460, daze: 4, catch: [0, 5, 7, 9, 11, 12, 13, 14, 15, 16], wary: 6, gap: 80, marks: [120, 60], few: 5 };
  // Points inside a fish, spread so that the first few already make the whole shape. Facing right; 1 is half its body.
  const GIANT = (() => {
    const out = [], van = (i, b) => { let f = 1, q = 0; while (i) { f /= b; q += f * (i % b); i = Math.floor(i / b); } return q; };
    for (let i = 1; out.length < SWARM.n; i++) {
      const x = van(i, 2) * 2.6 - 1.6, y = van(i, 3) * 1.5 - 0.75, body = x * x + (y / 0.56) ** 2 < 1, tail = x < -0.8 && Math.abs(y) < (-x - 0.72) * 0.72, fin = x > -0.45 && x < 0.3 && y < -0.4 && y > -0.72 + (0.3 - x) * -0.05 && y > -0.75 + Math.abs(x + 0.2) * 0.5;
      if ((body || tail || fin) && Math.hypot(x - 0.48, y + 0.17) > 0.16 && !(x > 0.45 && Math.abs(y - 0.1) < 0.03)) out.push([x, y]);
    }
    return out;
  })();
  function teem(b) { // all of them, asleep in the middle of the room
    Object.assign(b, { st: 'sleep', t: 0, vx: 0, vy: 0, x: 30 * T, y: 196 * T, clock: 0, phase: 0, w: 1, ang: 0, jaw: 0, live: 0, wait: 1, big: '', wary: 0, hid: 0, n: 0, passes: 0, gapY: 0, tears: [], darts: [], path: null, lane: null, spin: 0, told: {} });
    const each = Math.ceil(b.maxHp / SWARM.n); b.maxHp = b.hp = each * SWARM.n;
    b.fish = Array.from({ length: SWARM.n }, (_, i) => { const r = Math.sqrt((i + 0.5) / SWARM.n) * 150, a = i * 2.4; return { x: b.x + Math.cos(a) * r, y: b.y + Math.sin(a) * r * 0.8, vx: 0, vy: 0, hp: each, seed: (i * 0.618) % 1, dir: i % 2 ? 1 : -1, flash: 0 }; });
    b.mind = b.fish[7];
  }
  function gnash(s, b, list, x, y) { // takes the dead out, and counts what is left
    const n = list.length, last = b.fish.filter(m => !list.includes(m)); b.fish = last; b.darts.forEach(d => { d.m = d.m.filter(m => !list.includes(m)); });
    if (n) s.events.push({ e: 'shred', x, y, n, left: last.length, at: list.slice(0, 8).map(m => ({ x: m.x, y: m.y })) });
    if (!last.length) { b.x = x; b.y = y; wound(s, b, Math.max(1, b.hp), x, y, true); }
  }
  function stagger(s, b) { // the mind is hit. It jumps to another fish, but that takes a moment
    s.events.push({ e: 'mind', x: b.mind.x, y: b.mind.y, first: !b.told.mind }); b.told.mind = true; b.mind = null; b.st = 'stun'; b.t = 0; b.darts = []; b.lane = null; b.path = null; b.live = 0; b.wary = 0; s.air = Math.min(s.maxAir, s.air + 20);
    for (const m of b.fish) { const a = m.seed * 6.283 + m.x; m.vx += Math.cos(a) * 130; m.vy += Math.sin(a) * 130; }
  }
  function strikeSwarm(s, x0, y0, x1, y1, power, spear) {
    const b = s.boss, c = b.maxHp / SWARM.thick; let left = c * Math.pow(power / c, 0.4) * (b.st === 'stun' ? 1.6 : 1); // cuts through as many as it has strength for
    const lx = x1 - x0, ly = y1 - y0, L = lx * lx + ly * ly || 1, off = m => { const k = Math.max(0, Math.min(1, ((m.x - x0) * lx + (m.y - y0) * ly) / L)); return Math.hypot(x0 + lx * k - m.x, y0 + ly * k - m.y); }, mind = b.mind, rout = b.st === 'rout';
    if (mind && !rout && off(mind) < (spear ? 20 : 27)) { stagger(s, b); mind.flash = 0.2; return true; }
    const h = spear && s.shot && !s.shot.net ? s.shot : null; if (h) h.hit = h.hit || [];
    const near = b.fish.filter(m => (m !== mind || rout) && off(m) < (spear ? 14 : 19) && !(h && h.hit.includes(m))).sort((p, q) => Math.hypot(p.x - x0, p.y - y0) - Math.hypot(q.x - x0, q.y - y0)); if (!near.length) return false;
    const dead = []; let cut = 0; const [fx, fy] = [near[0].x, near[0].y];
    for (const m of h ? near.slice(0, 1) : near) { if (left <= 0) break; const k = rout ? m.hp : Math.min(m.hp, Math.ceil(left)); m.hp -= k; left -= k; cut += k; m.flash = 0.12; const d = Math.hypot(m.x - s.p.x, m.y - s.p.y) || 1; m.vx += (m.x - s.p.x) / d * 260; m.vy += (m.y - s.p.y) / d * 260; if (h) h.hit.push(m); if (m.hp <= 0) dead.push(m); }
    b.hp -= cut; b.flash = 0; s.events.push({ e: 'hit', x: fx, y: fy, amount: cut, swarm: true }); gnash(s, b, dead, fx, fy);
    return !h || h.hit.length >= 3; // a spear goes through three of them
  }
  function netSwarm(s, h, R) {
    const b = s.boss; if (/sleep|dead/.test(b.st)) return false;
    if (h.most === undefined) { h.shy = b.wary > 0 && b.st !== 'rout'; h.most = h.shy ? Math.ceil(SWARM.catch[h.net] / 4) : Math.ceil(SWARM.catch[h.net] * (b.st === 'stun' ? 1.4 : 1)); h.fry = []; }
    const got = b.fish.filter(m => (m !== b.mind || b.st === 'rout') && Math.hypot(m.x - h.x, m.y - h.y) < R).slice(0, h.most - h.fry.length); if (!got.length) return h.fry.length >= h.most;
    for (const m of got) { b.hp -= m.hp; h.fry.push({ x: m.x, y: m.y, seed: m.seed }); }
    const full = h.fry.length >= h.most; if (h.fry.length === got.length) { if (h.shy) s.events.push({ e: 'wise', x: h.x, y: h.y }); b.wary = SWARM.wary; if (b.st === 'curtain') b.tears.push({ y: h.y, half: R * 0.9 }); }
    s.events.push({ e: 'snag', x: h.x, y: h.y, n: h.fry.length }); gnash(s, b, got, h.x, h.y); return full;
  }
  function stepSwarm(s, b, dt) {
    const p = s.p, F = b.fish, inside = p.y > (ARENA.y0 + 1) * T, top = ARENA.y0 * T, low = ARENA.y1 * T, X0 = ARENA.x0 * T, X1 = ARENA.x1 * T, clamp = (v, a, z) => Math.max(a, Math.min(z, v)), n = F.length;
    if (b.st === 'sleep') { if (inside) { b.st = 'wake'; b.t = 0; s.events.push({ e: 'roar', x: b.x, y: b.y }, { e: 'swarm' }); } return; }
    if (!inside && p.y < (ARENA.y0 - 6) * T) { teem(b); s.bolts = []; return; }
    const go = st => { b.st = st; b.t = 0; b.n = 0; b.darts = []; b.lane = null; b.tears = []; b.live = 0; }, jolt = (k, x, y) => hurt(s, Math.round(k * Math.max(1, Math.pow(s.maxHp / SWARM.tough, 0.8))), x, y, b.name);
    b.clock += dt; b.wary -= dt; b.hid = p.y < top + 20 ? b.hid + dt : 0; b.spin += dt * (b.st === 'stun' ? 0.3 : b.st === 'wake' ? 3 : 1.1 + 0.25 * b.phase);
    const R = 11.6 * Math.sqrt(n) + 8, cloud = (cx, cy, size = 1) => (m, i) => { if (m === b.mind && b.st !== 'wake') { const q = Math.hypot(cx - p.x, cy - p.y) || 1, a = Math.atan2(cy - p.y, cx - p.x) + Math.sin(b.clock * 1.3) * 0.7; return [cx + Math.cos(a) * R * 0.55, cy + Math.sin(a) * R * 0.47]; } // loose, they keep it on the far side of you
      const r = Math.sqrt((i + 0.5) / n) * R * size * (1 + 0.07 * Math.sin(b.clock * 2.2 + i)), a = i * 2.4 + b.spin * (1.5 - 0.6 * r / R); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.86]; };
    const drift = (far, v) => { // the whole cloud keeps its distance, circling
      const a = Math.atan2(b.y - p.y, b.x - p.x) + b.w * 0.5, gx = clamp(p.x + Math.cos(a) * far, X0 + R, X1 - R), gy = clamp(p.y + Math.sin(a) * far, top + R * 0.86, low - R * 0.86), dx = gx - b.x, dy = gy - b.y, d = Math.hypot(dx, dy) || 1, k = Math.min(1, 2.5 * dt); if (d < 30) b.w = -b.w;
      const sp = Math.min(v, d * 2); b.vx += (dx / d * sp - b.vx) * k; b.vy += (dy / d * sp - b.vy) * k; b.x += b.vx * dt; b.y += b.vy * dt;
    };
    const dart = (x, y, warn) => { // a handful peel off and line up on you
      const free = F.filter(m => !m.d && m !== b.mind).sort((q, z) => Math.hypot(q.x - x, q.y - y) - Math.hypot(z.x - x, z.y - y)).slice(0, 8); if (!free.length) return;
      const d = { x, y, ux: 1, uy: 0, t: 0, warn, len: 0, m: free }; for (const m of free) m.d = d; b.darts.push(d); s.events.push({ e: 'hiss', x, y });
    };
    let slot = cloud(b.x, b.y), sp = 420, bite = 14, stiff = 7;
    if (b.st !== 'stun' && b.st !== 'rout' && n <= SWARM.few) { go('rout'); s.events.push({ e: 'rout', x: b.x, y: b.y, n }); }
    if (b.st === 'wake') { bite = 0; sp = 520; if (b.t > 1.8) { go('drift'); b.wait = 0.5; } }
    else if (b.st === 'drift') {
      drift(R + 175, 175 + 20 * b.phase);
      const want = n <= SWARM.marks[1] ? 2 : n <= SWARM.marks[0] ? 1 : 0; if (want > b.phase) { b.phase++; b.big = ''; b.wait = b.t + 1; s.events.push({ e: 'shell', left: 3 - b.phase }, { e: 'growl', x: b.x, y: b.y }); }
      if (b.hid > 0.7) { go('whirl'); s.events.push({ e: 'growl', x: b.x, y: b.y }); }
      else if (b.t > b.wait) { // each round opens with something new, then anything but the last one
        const all = [['darts', 'form'], ['darts', 'form', 'curtain'], ['form', 'curtain', 'ring']][b.phase].filter(k => k !== b.big), pick = b.big ? all[Math.floor(s.R() * all.length)] : ['form', 'curtain', 'ring'][b.phase];
        go(pick); b.big = pick; b.wait = 0.8 + s.R() * 0.6; b.passes = 0; const first = !b.told[pick]; b.told[pick] = true; s.events.push({ e: pick, x: b.x, y: b.y, first });
        if (pick === 'form') b.ang = Math.atan2(p.y - b.y, p.x - b.x); if (pick === 'curtain') { b.side = b.x > 30 * T ? 1 : -1; b.gapY = clamp(p.y + (s.R() < 0.5 ? -1 : 1) * 190, top + 130, low - 130); }
      }
    } else if (b.st === 'darts') { // the cloud hangs back and throws handfuls of itself at you
      drift(R + 210, 120); const most = 4 + b.phase * 2; if (b.n < most && b.t > 0.35 + b.n * (0.56 - 0.06 * b.phase)) { b.n++; const a = Math.atan2(p.y - b.y, p.x - b.x) + (b.n % 3 - 1) * 0.9; dart(clamp(b.x + Math.cos(a) * R, X0 + 20, X1 - 20), clamp(b.y + Math.sin(a) * R * 0.86, top + 20, low - 20), 0.64); }
      if (b.n >= most && !b.darts.length) go('drift');
    } else if (b.st === 'form' || b.st === 'lunge' || b.st === 'pant') { // one giant fish, and the mind is its eye
      const A = 180 * Math.max(0.62, Math.sqrt(n / SWARM.n)), set = b.passes ? 0.85 - 0.06 * b.phase : 1.35, turn = (to, rate) => { b.ang += clamp(angle(to - b.ang), -rate * dt, rate * dt); };
      if (b.st === 'form') {
        bite = b.t > 0.6 ? 12 : 0; if (b.t - dt <= 0) b.side = b.x < p.x ? (p.x - X0 > 330 ? 1 : -1) : X1 - p.x > 330 ? -1 : 1; // side on, so you can see what it is
        const pitch = clamp(Math.atan2(p.y - b.y, Math.abs(p.x - b.x)), -0.45, 0.45); if (b.t < set - 0.32) turn(b.side > 0 ? pitch : Math.PI - pitch, 9); const gx = clamp(p.x - b.side * 420, X0 + A, X1 - A), gy = clamp(p.y, top + A * 0.6, low - A * 0.6), k = Math.min(1, 3.2 * dt); if (b.t < set - 0.32) { b.x += (gx - b.x) * k; b.y += (gy - b.y) * k; }
        b.jaw += (0.85 - b.jaw) * Math.min(1, 5 * dt); b.lane = { x: b.x, y: b.y, ux: Math.cos(b.ang), uy: Math.sin(b.ang), half: A * 0.55, k: b.t / set, len: 900 };
        if (b.phase && b.n < b.passes + b.phase && b.t > 0.3) { b.n++; const a = b.n * 2.2; dart(clamp(b.x + Math.cos(a) * A * 0.8, X0 + 20, X1 - 20), clamp(b.y + Math.sin(a) * A * 0.9, top + 20, low - 20), 0.6); } // and from the second round, handfuls come off it as it aims
        if (b.t > set) { b.st = 'lunge'; b.t = 0; b.lane = null; s.events.push({ e: 'jet', x: b.x, y: b.y }); }
      } else if (b.st === 'lunge') {
        bite = 27; const v = 740 + 60 * b.phase, ox = b.x, oy = b.y; b.x = clamp(b.x + Math.cos(b.ang) * v * dt, X0 + A * 0.75, X1 - A * 0.75); b.y = clamp(b.y + Math.sin(b.ang) * v * dt, top + A * 0.5, low - A * 0.5); for (const m of F) { m.x += b.x - ox; m.y += b.y - oy; }
        if (b.t > 0.5) b.jaw += (0 - b.jaw) * Math.min(1, 22 * dt); if (b.t > 0.62 && b.t - dt <= 0.62) s.events.push({ e: 'snap', x: b.x + Math.cos(b.ang) * A, y: b.y + Math.sin(b.ang) * A });
        if (b.t > 0.95 || Math.hypot(b.x - ox, b.y - oy) < v * dt * 0.3 && b.t > 0.63) { b.passes++; b.t = 0; b.st = b.passes < 2 + b.phase ? 'form' : 'pant'; if (b.st === 'pant') s.events.push({ e: 'pant', x: b.x, y: b.y }); }
      } else { bite = 0; b.jaw = 0.25 + 0.2 * Math.sin(b.clock * 9); if (b.t > 1.7) { go('drift'); } }
      const flip = b.side < 0 ? -1 : 1, ca = Math.cos(b.ang), sa = Math.sin(b.ang); stiff = 11; sp = 640;
      slot = (m, i) => { let [x, y] = m === b.mind ? [0.48, -0.17] : GIANT[i]; if (x > 0.05) { const up = y < 0.1 ? -1 : 1, q = b.jaw * 0.42 * up * Math.min(1, (x - 0.05) / 0.3), ox = x - 0.05, oy = y - 0.1; x = 0.05 + ox * Math.cos(q) - oy * Math.sin(q); y = 0.1 + ox * Math.sin(q) + oy * Math.cos(q); } else y += Math.sin(b.clock * 9 + x * 3) * 0.07 * -x; y *= flip; return [b.x + (x * ca - y * sa) * A, b.y + (x * sa + y * ca) * A]; };
    } else if (b.st === 'curtain') { // a wall of teeth from roof to floor, with one way through. Or make your own
      const ready = 1.35, v = 215 + 25 * b.phase, from = b.side > 0 ? X1 - 30 : X0 + 30, go2 = Math.max(0, b.t - ready) * v; const x = from - b.side * go2; b.x = x; b.y = b.gapY; bite = b.t > 0.7 ? 21 : 0; stiff = 10; sp = 900;
      const gy = b.gapY = clamp(b.gapY + Math.cos(b.t * 1.5) * 40 * b.phase * dt, top + 100, low - 100), holes = [{ a: gy - SWARM.gap, z: gy + SWARM.gap }, ...b.tears.map(q => ({ a: q.y - q.half, z: q.y + q.half }))].map(q => ({ a: clamp(q.a, top, low), z: clamp(q.z, top, low) })).sort((q, z) => q.a - z.a), open = []; for (const q of holes) { const l = open[open.length - 1]; if (l && q.a <= l.z) l.z = Math.max(l.z, q.z); else open.push({ ...q }); }
      const walls = []; let at = top + 8; for (const q of open) { if (q.a > at + 6) walls.push([at, q.a]); at = q.z; } if (low - 8 > at + 6) walls.push([at, low - 8]); const all = walls.reduce((k, [a, z]) => k + z - a, 0) || 1;
      slot = (m, i) => { if (m === b.mind) return [x, gy - SWARM.gap - 2]; let k = (i + 0.5) / n * all; for (const [a, z] of walls) { if (k <= z - a) return [x + ((i % 3) - 1) * 13 + Math.sin(b.clock * 6 + i) * 4, a + k]; k -= z - a; } return [x, low - 12]; };
      if (Math.abs(x - from) > X1 - X0 - 60) { b.passes++; b.side = -b.side; b.t = 0; b.tears = []; b.gapY = clamp(p.y + (s.R() < 0.5 ? -1 : 1) * 210, top + 130, low - 130); if (b.passes > 1) go('drift'); else s.events.push({ e: 'growl', x, y: gy }); }
    } else if (b.st === 'ring') { // all round you, and across the middle by handfuls
      const k = Math.min(1, 1.5 * dt), far = 235; b.x += (clamp(p.x, X0 + far, X1 - far) - b.x) * k; b.y += (clamp(p.y, top + far, low - far) - b.y) * k; stiff = 9; sp = 720; bite = b.t > 0.9 ? 10 : 0;
      slot = (m, i) => { const a = i / n * 6.283 + b.spin * 1.15, r = far + (i % 3 - 1) * 15; return m === b.mind ? [b.x + Math.cos(a) * (far - 34), b.y + Math.sin(a) * (far - 34)] : [b.x + Math.cos(a) * r, b.y + Math.sin(a) * r]; };
      const most = 9; if (b.n < most && b.t > 1 + b.n * 0.5) { b.n++; const a = b.n * 2.4 + b.spin; dart(b.x + Math.cos(a) * far, b.y + Math.sin(a) * far, 0.55); } if (b.n >= most && !b.darts.length) go('drift');
    } else if (b.st === 'whirl') { // you are up in the way in. They spin until the water drags you out
      const k = Math.min(1, 3 * dt); b.x += (30 * T - b.x) * k; b.y += (top + 190 - b.y) * k; b.spin += dt * 4; sp = 700; b.path = lure(s, dt, b.t > 0.7); if (p.y > top + 60 || b.t > 5) { b.path = null; go('drift'); b.wait = 0.4; }
    } else if (b.st === 'stun') { // no idea what they were doing
      bite = 0; b.x = F.reduce((q, m) => q + m.x, 0) / (n || 1); b.y = F.reduce((q, m) => q + m.y, 0) / (n || 1); slot = (m, i) => { const a = m.seed * 40 + b.clock * (0.7 + m.seed) * (i % 2 ? 1 : -1); return [m.x + Math.cos(a) * 40 + (b.x - m.x) * 0.12, m.y + Math.sin(a) * 40 + (b.y - m.y) * 0.12]; }; sp = 60; stiff = 2.2;
      if (b.t > SWARM.daze) { b.mind = F.slice().sort((q, z) => Math.hypot(z.x - p.x, z.y - p.y) - Math.hypot(q.x - p.x, q.y - p.y))[0]; go('drift'); b.wait = 0.9; b.live = -1.1; s.events.push({ e: 'think', x: b.mind.x, y: b.mind.y }); }
    } else if (b.st === 'rout') { // too few to be anything but frightened
      bite = 0; if (!b.mind) b.mind = F[0]; sp = clamp(swim(s) * 0.62, 110, 190); stiff = 4; b.x = F[0].x; b.y = F[0].y; slot = (m, i) => { const dx = m.x - p.x, dy = m.y - p.y, d = Math.hypot(dx, dy) || 1, k = d < 330 ? 120 : 0, a = b.clock + m.seed * 6.283; return [m.x + dx / d * k + Math.cos(a) * 45 + (30 * T - m.x) * 0.05, m.y + dy / d * k + Math.sin(a) * 45 + (194 * T - m.y) * 0.08]; };
      if (n === 1 && !b.told.one) { b.told.one = true; s.events.push({ e: 'alone', x: F[0].x, y: F[0].y }); }
    }
    b.live = Math.min(1, b.live + dt * 1.5); let worst = 0, by = null;
    b.darts = b.darts.filter(d => { const was = d.t; d.t += dt; if (d.t < d.warn - 0.24 || !d.len) { const q = Math.hypot(p.x - d.x, p.y - d.y) || 1; d.ux = (p.x - d.x) / q; d.uy = (p.y - d.y) / q; d.len = Math.min(d.ux > 0 ? (X1 - d.x) / d.ux : d.ux < 0 ? (X0 - d.x) / d.ux : 1e9, d.uy > 0 ? (low - d.y) / d.uy : d.uy < 0 ? (top - d.y) / d.uy : 1e9); d.len = Math.min(d.len - 12, q + 330); } if (was < d.warn && d.t >= d.warn) s.events.push({ e: 'dart', x: d.x, y: d.y }); const on = d.m.length && (d.t - d.warn) * 640 < d.len + 60; if (!on) for (const m of d.m) m.d = null; return on; });
    for (const m of F) if (m.d && !b.darts.includes(m.d)) m.d = null;
    F.forEach((m, i) => {
      let [gx, gy] = slot(m, i), v = sp, k = stiff, hot = bite; if (m.d) { const d = m.d, j = d.m.indexOf(m), go3 = clamp(Math.max(0, d.t - d.warn) * 640 - j * 16, d.t < d.warn ? -j * 16 : -200, d.len); gx = d.x + d.ux * go3; gy = d.y + d.uy * go3; v = d.t < d.warn ? 520 : 1000; k = 16; hot = d.t < d.warn ? 0 : 18; }
      const dx = gx - m.x, dy = gy - m.y, d = Math.hypot(dx, dy) || 1, z = Math.min(v, d * k), e = Math.min(1, 12 * dt); m.vx += (dx / d * z - m.vx) * e; m.vy += (dy / d * z - m.vy) * e; m.flash = Math.max(0, m.flash - dt);
      m.x = clamp(m.x + m.vx * dt, X0 + 10, X1 - 10); m.y = clamp(m.y + m.vy * dt, top + 10, low - 10); const turn = b.st === 'lunge' || b.st === 'form' || b.st === 'pant' ? Math.cos(b.ang) : m.vx; if (Math.abs(turn) > (b.st === 'form' ? 0 : 12)) m.dir += (Math.sign(turn) - m.dir) * Math.min(1, 10 * dt);
      if (b.st === 'curtain' && (Math.abs(m.y - b.gapY) < SWARM.gap - 14 || b.tears.some(q => Math.abs(m.y - q.y) < q.half - 14))) hot = 0; // only passing
      if (hot > worst && b.live > 0 && Math.hypot(m.x - p.x, m.y - p.y) < 8 + YOU) { worst = hot; by = m; }
    });
    if (by) { if (p.safe <= 0) s.events.push({ e: 'nip', x: by.x, y: by.y }); jolt(worst, by.x, by.y); }
  }

  // ------------------------------------------------------------------ the Kraken
  // Under everything. He does not chase you: the whole chamber is his, and his arms come out of the walls.
  // Round one, arms: cut enough of them and he opens his eye. Round two, the dark: he puts your light out, and of
  // the eyes that open only the real one is looking at you. Round three, the maw: swim against it until he chokes.
  const KR = { x0: 6, x1: 54, y0: 172, y1: 205, base: 2200, hp: 11200, eye: -74, rx: 138, ry: 132, sweep: 620, cuts: [3, 4, 5], stun: [4.6, 4.6, 4.8] };
  const KX0 = KR.x0 * T, KX1 = KR.x1 * T, KY0 = KR.y0 * T, KY1 = KR.y1 * T, KHOME = KY1 - 92;
  function lair(save, seed) { // one great black chamber, and nothing else
    const s = startDive(save, seed, 0), g = s.g; g.fill(BEDROCK);
    for (let y = KR.y0; y < KR.y1; y++) for (let x = KR.x0; x < KR.x1; x++) g[idx(x, y)] = WATER;
    for (let x = KR.x0; x < KR.x1; x++) { const h = Math.floor(1.6 * s.R() + 0.8 * (1 + Math.sin(x * 0.7))); for (let j = 1; j <= h; j++) g[idx(x, KR.y0 - j)] = WATER; } // a ragged roof
    Object.assign(s, { lair: true, bell: null, met: true, base: KR.base, place: 'The Bottom of Everything', fish: [], schools: [], finds: [], drops: [], scenes: [], vents: [], rooms: [], locks: [], glimpses: [], rated: Infinity, left: true });
    s.p.x = 30 * T; s.p.y = (KR.y0 + 6) * T; s.zone = zoneAt(s.p.y / T); s.maxDepth = s.base + s.p.y / T; if (s.pet) { s.pet.x = s.p.x - 40; s.pet.y = s.p.y; }
    s.boss = { trait: 'kraken', name: 'The Kraken', st: 'sleep', t: 0, x: 30 * T, y: KY1 + 230, vx: 0, vy: 0, dir: 1, hp: KR.hp, maxHp: KR.hp, bounty: 50000, look: 0, phase: 0, clock: 0, flash: 0, limbs: [], hands: [], eyes: [], junk: [], sweep: null, cut: 0, dark: 0, beak: 0, lid: 0, step: 0, wait: 0.9, told: {}, gaze: [0, 0], n: 0, floor: false };
    return s;
  }
  const meat = (p, c = 70) => p < c ? p : c * Math.pow(p / c, 0.65); // too much of him for any one blow to matter that much
  const least = b => Math.round(b.maxHp * (2 - b.phase) / 3);
  const gapTo = (q, x0, y0, x1, y1) => { const lx = x1 - x0, ly = y1 - y0, k = Math.max(0, Math.min(1, ((q.x - x0) * lx + (q.y - y0) * ly) / (lx * lx + ly * ly || 1))); return Math.hypot(x0 + lx * k - q.x, y0 + ly * k - q.y); };
  const limbAt = (l, k) => ({ x: l.x + l.ux * k, y: l.y + l.uy * k }); // k: how far along it
  const along = (l, x, y) => Math.max(0, Math.min(l.out, (x - l.x) * l.ux + (y - l.y) * l.uy));
  function soft(s, b) { // everything on him worth aiming at
    if (b.st === 'sleep' || b.st === 'dead' || b.st === 'wake') return [];
    const out = b.hands.filter(h => h.st !== 'gone').map(h => ({ ...h, y: h.y + 2 })); if (b.st === 'stun') out.push(bossEye(b));
    for (const e of b.eyes) if (e.open > 0.6 && !e.shut) out.push(e);
    for (const l of b.limbs) if (l.st === 'lie') { const q = limbAt(l, along(l, s.p.x, s.p.y)); out.push({ ...q, vx: 0, vy: 0 }); }
    return out;
  }
  function gouge(s, b, n, x, y, crit) { // each round has to be won before the next: he does not skip one
    const lo = b.phase < 2 ? least(b) : 0; n = Math.max(1, Math.round(n)); s.bit = true; // blood, not hide
    if (b.hp - n <= lo && !lo) { wound(s, b, b.hp, x, y, true); return; }
    b.flash = 0.12; b.hp = Math.max(lo, b.hp - n); s.events.push({ e: crit ? 'crit' : 'hit', x, y, amount: n, hide: false });
  }
  function sever(s, b, q, x, y) {
    q.st = 'gone'; q.t = 0; b.cut++; s.air = Math.min(s.maxAir, s.air + 8); s.events.push({ e: 'sever', x, y, left: Math.max(0, KR.cuts[b.phase] - b.cut) }); gouge(s, b, b.maxHp * 0.015, x, y, false);
  }
  function strikeKraken(s, x0, y0, x1, y1, power, spear) {
    const b = s.boss, c = spear ? 260 : 70; if (s.using === 'knife' && s.kit.fang) power *= 0.5; if (b.st === 'wake') return false; const cut = (q, x, y) => { const n = Math.round(meat(power, c)); q.hp -= n; q.flash = 0.12; s.bit = true; if (q.hp <= 0) sever(s, b, q, x, y); else s.events.push({ e: 'hit', x, y, amount: n }); return true; };
    for (const h of b.hands) if (h.st === 'hold' || h.st !== 'gone' && gapTo(h, x0, y0, x1, y1) < 32) return cut(h, h.x, h.y);
    const e = bossEye(b);
    if (b.st === 'stun' && gapTo(e, x0, y0, x1, y1) < (spear ? 56 : 66)) { gouge(s, b, meat(power, c), e.x, e.y, true); return true; }
    for (const q of b.eyes) if (q.open > 0.6 && !q.shut && gapTo(q, x0, y0, x1, y1) < 40) {
      if (q.real) { find(s, b, q); gouge(s, b, meat(power, c), q.x, q.y, true); }
      else { q.shut = true; s.events.push({ e: 'wrong', x: q.x, y: q.y }); thrust(s, b, 0.55, q); }
      return true;
    }
    for (const l of b.limbs) if (l.st === 'lie') for (let i = 0; i <= 8; i++) { const x = x0 + (x1 - x0) * i / 8, y = y0 + (y1 - y0) * i / 8, q = limbAt(l, along(l, x, y)); if (Math.hypot(q.x - x, q.y - y) < 27) return cut(l, q.x, q.y); }
    for (let i = 0; i <= 8; i++) { const x = x0 + (x1 - x0) * i / 8, y = y0 + (y1 - y0) * i / 8; if (b.dark < 0.5 && ((x - b.x) / KR.rx) ** 2 + ((y - b.y) / KR.ry) ** 2 < 1) { s.events.push({ e: 'clink', x, y, kraken: true }); return true; } }
    return false;
  }
  function gape(s, b) { // the eye opens. Everything else lets go
    for (const l of b.limbs) if (l.st !== 'gone') { l.st = 'back'; l.t = 0; } for (const h of b.hands) if (h.st !== 'gone') { h.st = 'gone'; h.t = 0; }
    b.st = 'stun'; b.t = 0; b.cut = 0; b.sweep = null; b.junk = []; b.pull = 0; b.vx = b.vy = 0; s.air = Math.min(s.maxAir, s.air + 30); s.events.push({ e: 'eye', x: b.x, y: b.y + KR.eye, first: !b.told.eye }); b.told.eye = true;
  }
  function find(s, b, q) { // that one was him
    b.x = Math.max(KX0 + KR.rx, Math.min(KX1 - KR.rx, q.x)); b.y = q.y - KR.eye; b.eyes = []; gape(s, b); s.events.push({ e: 'found eye', x: q.x, y: q.y });
  }
  function thrust(s, b, warn, from) { // an arm, out of the wall and right across the room
    const p = s.p, tx = p.x + p.vx * 0.3, ty = p.y + p.vy * 0.3; let a = s.R() * 6.283, x, y;
    if (from) { x = from.x; y = from.y; a = Math.atan2(ty - y, tx - x); }
    else {
      const last = b.limbs[b.limbs.length - 1]; for (let i = 0; i < 8 && last && Math.abs(Math.sin(a - last.a)) < 0.45; i++) a = s.R() * 6.283; // never two the same way
      const ux = Math.cos(a), uy = Math.sin(a), k = Math.min(ux > 0 ? (tx - KX0) / ux : ux < 0 ? (tx - KX1) / ux : 1e9, uy > 0 ? (ty - KY0) / uy : uy < 0 ? (ty - KY1) / uy : 1e9); x = tx - ux * k; y = ty - uy * k;
    }
    const ux = Math.cos(a), uy = Math.sin(a), len = Math.min(ux > 0 ? (KX1 - x) / ux : ux < 0 ? (KX0 - x) / ux : 1e9, uy > 0 ? (KY1 - y) / uy : uy < 0 ? (KY0 - y) / uy : 1e9), hp = Math.round(b.maxHp * 0.019);
    b.limbs.push({ x, y, ux, uy, a, len, out: 0, st: 'warn', t: 0, warn, hp, max: hp, flash: 0, seed: s.R(), eye: !!from }); s.events.push({ e: 'stir', x, y });
  }
  function stepKraken(s, b, dt) {
    const p = s.p, clamp = (v, a, z) => Math.max(a, Math.min(z, v)), tough = Math.max(1, s.maxHp / 590), hit = (n, x, y) => hurt(s, Math.round(n * tough), x, y, b.name), go = st => { b.st = st; b.t = 0; b.n = 0; }, wide = b.phase;
    b.clock += dt; const e = bossEye(b), ed = Math.hypot(p.x - e.x, p.y - e.y) || 1; { const k = Math.min(1, 6 * dt); b.gaze[0] += ((p.x - e.x) / ed - b.gaze[0]) * k; b.gaze[1] += ((p.y - e.y) / ed - b.gaze[1]) * k; }
    if (b.st === 'dead') { // he sinks back into the hole he came out of
      b.y += 26 * dt * Math.min(1, b.t); b.dark = Math.max(0, b.dark - dt); b.limbs = []; b.hands = []; b.eyes = [];
      if (b.t > 3.4 && !s.bell) { bore(s.g, 60, KR.y0 + 1); s.bell = { x: 30 * T, y: (KR.y0 + 8) * T }; s.out = Math.hypot(p.x - s.bell.x, p.y - s.bell.y) > 80; s.air = s.maxAir; s.events.push({ e: 'free', x: s.bell.x, y: s.bell.y }); }
      return;
    }
    const ease = (gx, gy, v) => { const dx = gx - b.x, dy = gy - b.y, d = Math.hypot(dx, dy) || 1, sp = Math.min(v, d * 3), k = Math.min(1, 4 * dt); b.vx += (dx / d * sp - b.vx) * k; b.vy += (dy / d * sp - b.vy) * k; b.x += b.vx * dt; b.y += b.vy * dt; return d; };
    const lid = b.st === 'stun' ? 1 : b.st === 'wake' ? Math.min(1, Math.max(0, b.t - 0.5)) : 0.16; b.lid += (lid - b.lid) * Math.min(1, 8 * dt);
    b.beak += ((b.st === 'pull' ? (b.t > 0.2 ? 1 : 0) : 0) - b.beak) * Math.min(1, 4 * dt); const night = b.st === 'dark' || b.st === 'sink'; b.dark = clamp(b.dark + (night ? 0.9 : -1.6) * dt, 0, 1);
    if (b.st === 'sleep') { if (b.t > 1.3) { go('wake'); s.events.push({ e: 'roar', x: b.x, y: b.y }, { e: 'kraken' }); } return; }
    if (b.st === 'wake') { ease(30 * T, KHOME, 260); if (b.t > 2.6) { go('loom'); b.wait = 0.5; } return; }

    // arms: warned, thrown, left lying across the room, drawn back
    for (const l of b.limbs) {
      l.t += dt; l.flash = Math.max(0, l.flash - dt);
      if (l.st === 'warn') { if (l.t > l.warn) { l.st = 'out'; l.t = 0; s.events.push({ e: 'lash', x: l.x, y: l.y }); } }
      else if (l.st === 'out') { l.out = Math.min(l.len, l.out + 1750 * dt); const q = limbAt(l, along(l, p.x, p.y)); if (Math.hypot(q.x - p.x, q.y - p.y) < 19 + YOU) hit(56, q.x, q.y); if (l.out >= l.len) { l.st = 'lie'; l.t = 0; s.events.push({ e: 'thud', x: l.x + l.ux * l.len, y: l.y + l.uy * l.len }); } }
      else if (l.st === 'lie') { // solid, and it does not mind you touching it
        const k = along(l, p.x, p.y), q = limbAt(l, k), dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 1, r = 19 + YOU;
        if (d < r) { const x = p.x + dx / d * (r - d), y = p.y + dy / d * (r - d); if (!blocked(s, x, y, 10)) { p.x = x; p.y = y; const v = (p.vx * dx + p.vy * dy) / d; if (v < 0) { p.vx -= dx / d * v; p.vy -= dy / d * v; } } }
        if (l.t > 2.1) { l.st = 'back'; l.t = 0; }
      } else if (l.st === 'back') l.out = Math.max(0, l.out - 1500 * dt);
    }
    b.limbs = b.limbs.filter(l => !(l.st === 'back' && l.out <= 0) && !(l.st === 'gone' && l.t > 0.9));

    // hands: they come after you, and they hold on
    for (const h of b.hands) {
      h.t += dt; h.flash = Math.max(0, h.flash - dt);
      if (h.st === 'chase') {
        const dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy) || 1, v = Math.min(1, h.t / 0.9) * (222 + 16 * b.phase), k = Math.min(1, 2.7 * dt); h.vx += (dx / d * v - h.vx) * k; h.vy += (dy / d * v - h.vy) * k; h.x = clamp(h.x + h.vx * dt, KX0 + 10, KX1 - 10); h.y = Math.max(KY0 + 6, h.y + h.vy * dt);
        if (d < 25 && h.t > 0.8 && p.safe <= 0 && !b.hands.some(q => q.st === 'hold')) { h.st = 'hold'; h.t = 0; h.n = 0; s.events.push({ e: 'grip', x: p.x, y: p.y, first: !b.told.grip }); b.told.grip = true; }
        else if (h.t > 7) { h.st = 'gone'; h.t = 0; }
      } else if (h.st === 'hold') { // cut yourself loose
        h.x += (h.bx - h.x) * 0.1 * dt; h.y += Math.sin(b.clock * 7) * 26 * dt; h.y = clamp(h.y, KY0 + 30, KY1 - 40); p.x += (h.x - p.x) * Math.min(1, 14 * dt); p.y += (h.y - p.y) * Math.min(1, 14 * dt); p.vx = p.vy = 0;
        if (h.t > 0.55 * (h.n + 1)) { h.n++; const n = Math.round(17 * tough); s.hp -= n; s.killer = b.name; s.events.push({ e: 'squeeze', x: p.x, y: p.y, amount: n }); }
        if (h.t > 4.4) { h.st = 'gone'; h.t = 0; p.safe = 0.8; }
      }
    }
    b.hands = b.hands.filter(h => !(h.st === 'gone' && h.t > 0.9));

    const w = b.sweep; // one arm, right round over his head
    if (w) {
      w.t += dt; const turn = w.t - w.warn; w.a = w.dir > 0 ? -Math.PI + 0.06 + clamp(turn / w.time, 0, 1) * (Math.PI - 0.12) : -0.06 - clamp(turn / w.time, 0, 1) * (Math.PI - 0.12); w.r = KR.sweep * Math.min(1, w.t / (w.warn * 0.7));
      if (turn > 0 && turn < w.time) { if (!w.sung) { w.sung = true; s.events.push({ e: 'lash', x: b.x, y: b.y }); } const q = { x: b.x, y: b.y - 40, ux: Math.cos(w.a), uy: Math.sin(w.a), out: KR.sweep }, k = along(q, p.x, p.y), z = limbAt(q, k); if (Math.hypot(z.x - p.x, z.y - p.y) < 24 + YOU) hit(64, z.x, z.y); }
      if (turn > w.time) { if (w.again) b.sweep = { t: 0, warn: 0.45, time: w.time * 0.92, dir: -w.dir, a: w.a, r: w.r }; else { const hp = Math.round(b.maxHp * 0.019); b.limbs.push({ x: b.x, y: b.y - 40, ux: Math.cos(w.a), uy: Math.sin(w.a), a: w.a, len: KR.sweep, out: KR.sweep, st: 'lie', t: 0, warn: 0, hp, max: hp, flash: 0, seed: 0.4 }); s.events.push({ e: 'thud', x: b.x + Math.cos(w.a) * 500, y: KY1 - 30 }); b.sweep = null; } }
    }

    // he is solid, and he does not like to be touched
    const X = (p.x - b.x) / KR.rx, Y = (p.y - b.y) / KR.ry, inn = Math.hypot(X, Y);
    if (inn < 1 && !night && b.st !== 'pull' && !b.hands.some(h => h.st === 'hold')) { const k = 1 / (inn || 1), x = b.x + (inn ? X : 0) * k * KR.rx, y = b.y + (inn ? Y : -1) * k * KR.ry; if (!blocked(s, x, y, 10)) { p.x = x; p.y = y; } if (b.st !== 'stun') hit(36, b.x, b.y); }

    if (b.cut >= KR.cuts[b.phase] && !night && b.st !== 'stun' && b.st !== 'pull' && !b.limbs.some(l => l.st === 'out')) { gape(s, b); return; }
    if (b.st === 'stun') { if (b.t > KR.stun[b.phase]) { go('rise'); s.events.push({ e: 'shut', x: e.x, y: e.y }); } }
    else if (b.st === 'rise') { if (ease(clamp(b.x, KX0 + 260, KX1 - 260), KHOME, 420) < 14 || b.t > 3) { go('loom'); b.wait = 0.6; } }
    else if (b.st === 'loom') {
      ease(clamp(p.x, KX0 + 330, KX1 - 330), KHOME + Math.sin(b.clock * 1.3) * 10, 90);
      if (b.phase < 2 && b.hp <= least(b)) { b.phase++; b.step = 0; b.cut = 0; b.wait = b.t + 1.1; s.events.push({ e: 'round', n: b.phase }, { e: 'roar', x: b.x, y: b.y }); }
      else if (b.t > b.wait && !b.hands.some(h => h.st === 'hold')) {
        const plan = [['reach', 'sweep', 'reach', 'hand', 'reach'], ['sink', 'reach', 'hand', 'sweep', 'reach'], ['pull', 'reach', 'sweep', 'hand', 'reach']][b.phase], pick = plan[b.step++ % plan.length]; go(pick); b.wait = [0.75, 0.55, 0.4][b.phase]; const first = !b.told[pick]; b.told[pick] = true; s.events.push({ e: 'k ' + pick, x: b.x, y: b.y, first });
        if (pick === 'sweep') b.sweep = { t: 0, warn: first ? 1.35 : 1.05, time: 1.35 - 0.1 * b.phase, dir: p.x < b.x ? 1 : -1, a: 0, r: 0, again: b.phase > 1 };
        if (pick === 'hand') for (let i = 0; i < (b.phase > 1 ? 2 : 1); i++) { const x = clamp(p.x + (i ? -1 : 1) * (p.x < 30 * T ? 420 : -420), KX0 + 60, KX1 - 60), hp = Math.round(b.maxHp * 0.026); b.hands.push({ x, y: KY1 - 6, bx: x, by: KY1 + 40, vx: 0, vy: -120, st: 'chase', t: -0.5 * i, hp, max: hp, flash: 0, n: 0, seed: s.R() }); }
      }
    } else if (b.st === 'reach') { const n = 3 + b.phase, gap = 0.44 - 0.06 * b.phase; if (b.n < n && b.t > b.n * gap) { b.n++; thrust(s, b, [0.95, 0.82, 0.74][b.phase]); } if (b.n >= n && b.t > n * gap + 1.5) go('loom'); }
    else if (b.st === 'sweep') { if (!b.sweep) go('loom'); }
    else if (b.st === 'hand') { if (b.t > 2.2) go('loom'); }
    else if (b.st === 'sink') { // down he goes, and the light with him
      ease(b.x, KY1 + 260, 520);
      if (b.t > 1.5) {
        go('dark'); const real = Math.floor(s.R() * 5), cols = [0, 1, 2, 3, 4].map(i => KX0 + 190 + i * (KX1 - KX0 - 380) / 4);
        b.eyes = cols.map((cx, i) => { let x, y, n = 0; do { x = cx + (s.R() - 0.5) * 120; y = KY0 + 90 + s.R() * (KY1 - KY0 - 330); } while (Math.hypot(x - p.x, y - p.y) < 190 && n++ < 20); return { x, y, vx: 0, vy: 0, real: i === real, open: 0, shut: false, a: s.R() * 6.283, gx: 0, gy: 0, seed: s.R() }; }); s.events.push({ e: 'eyes' });
      }
    } else if (b.st === 'dark') {
      for (const q of b.eyes) {
        q.open = clamp(q.open + (q.shut ? -5 : b.t > 0.4 + q.seed * 0.5 ? 2.2 : 0) * dt, 0, 1); const at = Math.atan2(p.y - q.y, p.x - q.x); if (q.real) q.a = at; else { q.a += Math.sin(b.clock * 0.9 + q.seed * 9) * 0.5 * dt; const off = angle(q.a - at); if (Math.abs(off) < 1.1) q.a += (off < 0 ? -1 : 1) * 2.4 * dt; } // the others look anywhere else
        const k = Math.min(1, 9 * dt); q.gx += (Math.cos(q.a) - q.gx) * k; q.gy += (Math.sin(q.a) - q.gy) * k;
      }
      if (b.n < 4 && b.t > 2.2 + b.n * 1.9) { b.n++; thrust(s, b, 0.95); }
      if (b.t > 9.5) { b.eyes = []; b.x = 30 * T; go('rise'); for (let i = 0; i < 3; i++) thrust(s, b, 0.9 + i * 0.3); s.events.push({ e: 'growl', x: p.x, y: p.y }); }
    } else if (b.st === 'pull') { // drinks the room. Swim away from him, and mind what goes past
      ease(30 * T, KHOME - 30, 160); const mx = b.x, my = b.y - 30, dx = mx - p.x, dy = my - p.y, d = Math.hypot(dx, dy) || 1, on = clamp((b.t - 1.2) / 0.5, 0, 1) * clamp((6 - b.t) / 0.4, 0, 1); b.pull = on;
      const f = (70 + 105 * clamp(1 - (d - 200) / 700, 0, 1)) * 5 * on * Math.min(1.25, s.speed / 190); p.vx += dx / d * f * dt; p.vy += dy / d * f * dt;
      if (b.t > 0.9 && b.n < 13 && b.t > 0.9 + b.n * 0.3) { b.n++; b.junk.push({ a: Math.PI + 0.2 + s.R() * (Math.PI - 0.4), r: 860, k: b.n % 4, spin: s.R() < 0.5 ? -1 : 1, x: 0, y: 0, seed: s.R() }); }
      for (const q of b.junk) { q.r -= (170 + (860 - q.r) * 0.32) * dt; q.a += q.spin * 0.34 * dt; q.x = mx + Math.cos(q.a) * q.r; q.y = my + Math.sin(q.a) * q.r; if (Math.hypot(q.x - p.x, q.y - p.y) < 17 + YOU) hit(40, q.x, q.y); } b.junk = b.junk.filter(q => q.r > 70);
      if (d < 150 && on > 0.3) { hit(105, mx, my); p.vx = -dx / d * 620; p.vy = -dy / d * 620; s.events.push({ e: 'bitten', x: p.x, y: p.y }); }
      if (b.t > 6.3) { b.pull = 0; s.events.push({ e: 'choke2', x: mx, y: my }); gape(s, b); }
    }
  }

  const TAIL = 215; // how far round him his tail reaches
  function stepBoss(s, dt) {
    const b = s.boss, p = s.p;
    b.t += dt; b.flash = Math.max(0, (b.flash || 0) - dt);
    if (b.trait === 'kraken') return stepKraken(s, b, dt);
    if (b.trait === 'worm' && b.st !== 'dead') return stepWorm(s, b, dt);
    if (b.trait === 'squid' && b.st !== 'dead') return stepSquid(s, b, dt);
    if (b.trait === 'whale' && b.st !== 'dead') return stepWhale(s, b, dt);
    if (b.trait === 'eel' && b.st !== 'dead') return stepEel(s, b, dt);
    if (b.trait === 'swarm' && b.st !== 'dead') return stepSwarm(s, b, dt);
    if (b.st === 'dead') {
      if (b.lava < DRY) b.lava += 90 * dt; b.col = null; // the lava drains away with it // the floor gives way, and a bell comes down for anyone who has had enough
      if (b.t < 6) b.y += 14 * dt;
      if (b.t > 1.5 && !s.hole) { s.hole = { x: 30 * T, y: (ARENA.y1 - 0.4) * T }; s.bell = { x: 30 * T, y: (ARENA.y0 + 2) * T }; s.out = false; bore(s.g, s.deep ? BORE : 11, ARENA.y0); clear(s); bore(s.g, ARENA.y1 - 1, H); openFloor(s); s.events.push({ e: 'hole', x: s.hole.x, y: s.hole.y }); }
      return;
    }
    const inside = p.y > (ARENA.y0 + 1) * T;
    if (b.st === 'sleep') { if (inside) { b.st = 'wake'; b.t = 0; s.events.push({ e: 'roar', x: b.x, y: b.y }); } return; }
    if (!inside && p.y < (ARENA.y0 - 6) * T) { // left the fight: it heals and goes back to sleep
      Object.assign(b, { st: 'sleep', hp: b.maxHp, x: 30 * T, y: 196 * T, calls: 0, vx: 0, vy: 0, hid: 0 }); s.bolts = []; return;
    }
    const x0 = ARENA.x0 * T + BRX, x1 = ARENA.x1 * T - BRX, y0 = ARENA.y0 * T + 66, y1 = ARENA.y1 * T - BRY, top = ARENA.y0 * T;
    const go = (st, rest = 0) => { b.st = st; b.t = 0; b.rest = rest; };
    const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 1, rage = b.hp < b.maxHp * 0.5, me = b.name === 'The Old Gulper' ? 'the Old Gulper' : b.name;
    { const g = b.gaze || (b.gaze = [0, 0]), k = Math.min(1, 6 * dt); g[0] += (Math.max(-1, Math.min(1, (p.x - b.x) * b.dir / d)) - g[0]) * k; g[1] += (dy / d - g[1]) * k; } // his eye follows you
    const face = () => { if (Math.abs(dx) > 45) b.dir = dx > 0 ? 1 : -1; };
    const ease = (vx, vy, k) => { b.vx += (vx - b.vx) * Math.min(1, k * dt); b.vy += (vy - b.vy) * Math.min(1, k * dt); b.x += b.vx * dt; b.y += b.vy * dt; };
    const bites = (r, dmg) => { const m = bossMouth(b); if (Math.hypot(m.x - p.x, m.y - p.y) < r) hurt(s, dmg, b.x, b.y, me); };
    let jaw = 0.12; if (b.st !== 'aim' && b.st !== 'snap') b.lane = null;
    // Tucked up in the way in, where it does not fit? It has other ways of getting you out.
    b.hid = p.y < top + 20 ? (b.hid || 0) + dt : 0;
    if (b.st === 'wake') { if (b.t > 1.6) { go('drift'); b.wait = 0.8; } }
    else if (b.st === 'drift') { // circles at arm's length, sizing you up
      face();
      const side = dx > 0 ? -1 : 1, gx = p.x + side * 285 - b.x, gy = p.y - 30 + Math.sin(s.t * 1.7) * 75 - b.y, g = Math.hypot(gx, gy) || 1, v = Math.min(rage ? 200 : 155, g * 1.6);
      ease(gx / g * v, gy / g * v, 2.4);
      if (b.hid > 0.7) { go('slurp'); s.events.push({ e: 'inhale', x: b.x, y: b.y }); }
      else if (b.t > (b.wait || 1.2)) {
        b.left = 0; b.wait = (0.7 + s.R() * 0.9) * (rage ? 0.7 : 1);
        // What it does depends on where you are, and it never does the same thing twice running.
        const odds = { aim: d > 330 ? 4 : 2, inhale: b.trait === 'hungry' ? 7 : 2.5, snap: d < 430 ? 3 : 1, quake: (rage ? 2.5 : 0.8) + (p.y < top + 130 ? 3 : 0), tail: d < 215 ? 4 : 0, spit: b.trait ? 3 : 0 };
        delete odds[b.last];
        let roll = s.R() * Object.values(odds).reduce((n, q) => n + q, 0), pick = 'aim';
        for (const k in odds) { pick = k; if ((roll -= odds[k]) <= 0) break; }
        go(pick); b.last = pick; b.vol = 0; b.feint = pick === 'aim' && s.R() < (rage ? 0.45 : 0.25);
        s.events.push({ e: pick === 'inhale' ? 'inhale' : pick === 'snap' || pick === 'tail' ? 'growl' : 'roar', x: b.x, y: b.y });
        if (pick === 'inhale' && b.trait === 'hungry' && s.fish.filter(f => f.called).length < 4) for (const q of [-1, 1]) { addFish(s, 'leech', b.x + q * 170, b.y); s.fish[s.fish.length - 1].called = true; }
        const due = b.hp < b.maxHp * 0.3 ? 2 : b.hp < b.maxHp * 0.6 ? 1 : 0;
        if (b.calls < due) {
          b.calls++;
          for (const q of [-1, 1]) { addFish(s, 'snapper', b.x + q * 60, top + 40); s.fish[s.fish.length - 1].called = true; }
        }
      }
    } else if (b.st === 'aim') { // draws back, then goes for where you are heading
      const set = rage ? 1.15 : 1.35, lock = rage ? 0.5 : 0.6; jaw = 0.6;
      if (b.t < set - lock || !b.lane) { face(); const l = d; b.lane = { x: b.x, y: b.y, ux: dx / l, uy: dy / l, half: 78, k: 0, len: 1100 }; ease(-dx / d * 60, -dy / d * 60, 4); } else { ease(-b.lane.ux * 40, -b.lane.uy * 40, 4); b.lane.held = true; }
      Object.assign(b.lane, { x: b.x, y: b.y, k: b.t / set });
      if (b.t > set) { const q = b.lane; b.lane = null; go('charge'); b.vx = q.ux * 700; b.vy = q.uy * 700; }
    } else if (b.st === 'spit') { // rears back, then volleys; the last one leaves it gasping
      face(); jaw = 0.8; ease(0, 0, 3);
      const m = bossMouth(b), shots = b.vol || (rage ? 6 : 5);
      if (b.t > (b.vol ? 0.45 : 0.9) + b.left * 0.5) {
        if (b.left < shots) { b.left++; fan(s, m.x, m.y, b.left % 2 ? 5 : 4, 0.3, 230, b.vol ? 15 : 24, b.name, !!b.vol); } else { go('stun'); s.events.push({ e: 'cough', x: m.x, y: m.y }); }
      }
    } else if (b.st === 'charge') {
      jaw = 0.8; b.x += b.vx * dt; b.y += b.vy * dt;
      if ((dx / (BRX + 6)) ** 2 + (dy / (BRY + 6)) ** 2 < 1) hurt(s, 38, b.x, b.y, me); else bites(66, 38);
      const wall = b.x < x0 || b.x > x1 || (Math.abs(b.vx) < 260 && (b.y < y0 || b.y > y1)); // slides along the floor and roof
      if (b.feint && b.t > 0.2) { b.feint = false; go('aim'); b.t = 0.25; s.events.push({ e: 'growl', x: b.x, y: b.y }); }
      else if (wall || b.t > 1.4) { go('stun'); s.events.push({ e: 'slam', x: b.x + b.dir * 120, y: b.y }); }
    } else if (b.st === 'snap') { // three quick bites, turning after you between each
      const n = Math.floor(b.t / 1.2), u = b.t - n * 1.2;
      if (n >= (rage ? 3 : 2)) go('stun', 1.8);
      else if (u < 0.88) { jaw = 0.9; ease(0, 0, 9); if (u < 0.33) { face(); b.lx = dx / d; b.ly = dy / d; } b.lane = { x: b.x, y: b.y, ux: b.lx, uy: b.ly, half: 58, k: u / 0.88, len: 330, held: u >= 0.33 }; } // looks, commits, bites
      else { b.lane = null; if (b.left <= n) { b.left = n + 1; s.events.push({ e: 'chomp', x: b.x, y: b.y, gap: 0 }); } jaw = u < 1.05 ? 0.8 : 0; ease(b.lx * 600, b.ly * 600, 16); bites(54, 22); }
    } else if (b.st === 'tail') { // coils, then swings its tail right round
      jaw = 0; ease(0, 0, 6);
      b.sweep = Math.min(1, b.t / 0.95); if (b.t > 0.95 && !b.left) { b.left = 1; b.dir = -b.dir; s.events.push({ e: 'swish', x: b.x, y: b.y }); if (d < TAIL) { hurt(s, 18, b.x, b.y, me); p.vx = dx / d * 620; p.vy = dy / d * 620; } }
      if (b.t > 1.5) go('drift');
    } else if (b.st === 'quake') { // rams the roof and brings it down
      jaw = 0.4; ease(Math.max(-220, Math.min(220, dx)), b.t < 0.75 ? 70 : -900, b.t < 0.75 ? 3 : 9); face();
      if (b.t > 0.75 && b.y <= y0 + 2) {
        const n = rage ? 9 : 7; s.events.push({ e: 'slam', x: b.x, y: top });
        for (let k = 0; k < n; k++) { const x = p.x + (k - (n - 1) / 2) * 112 + (s.R() - 0.5) * 50; if (x > ARENA.x0 * T + 14 && x < ARENA.x1 * T - 14) s.bolts.push({ x, y: top + 12, vx: 0, vy: 0, r: 13, dmg: 17, by: 'a falling rock', t: 0, rock: true, wait: 0.8 + s.R() * 0.5, seed: s.R() }); }
        b.vx = b.vy = 0; go('stun', 2.4);
      } else if (b.t > 2) go('drift');
    } else if (b.st === 'inhale') {
      jaw = 1; ease(0, 0, 3);
      const m = bossMouth(b), mx = m.x - p.x, my = m.y - p.y, md = Math.hypot(mx, my) || 1;
      const pull = 620 * Math.max(0.25, 1 - md / 900);
      p.vx += mx / md * pull * dt; p.vy += my / md * pull * dt;
      if (md < 46) { hurt(s, 44, b.x, b.y, me); p.vx = b.dir * 420; go('drift'); }
      else if (b.t > 2.3) { if (s.R() < 0.55) { go('spit'); b.vol = rage ? 3 : 2; b.left = 0; } else { go('stun'); s.events.push({ e: 'cough', x: m.x, y: m.y }); } } // a mouthful of sea floor: sometimes it chokes, sometimes you get it back
    } else if (b.st === 'slurp') { // gets under the way in and drinks you out of it
      jaw = 1; ease(Math.max(-260, Math.min(260, dx * 2)), (top + 175 - b.y) * 2, 4); face();
      if (b.t > 0.6) {
        lure(s, dt, true);
      }
      if (p.y > top + 45 || b.t > 4.5) { go('drift'); b.wait = 0.45; b.last = ''; }
    } else if (b.st === 'stun') {
      jaw = 0.35; ease(0, 18, 3); if (b.t < 0.03) b.pin = false;
      if (b.t > (b.rest || (rage ? 2.1 : 2.6))) { b.left = 0; if (d < 190 && s.R() < 0.4) { go('tail'); b.last = 'tail'; s.events.push({ e: 'growl', x: b.x, y: b.y }); } else go('drift'); }
    }
    b.jaw = (b.jaw || 0) + (jaw - (b.jaw || 0)) * Math.min(1, 14 * dt);
    b.x = Math.max(x0, Math.min(x1, b.x)); b.y = Math.max(y0, Math.min(y1, b.y));

    // Its body is solid: slide the player out rather than hurting them.
    const ex = (p.x - b.x) / (BRX + 6), ey = (p.y - b.y) / (BRY + 6), q = Math.hypot(ex, ey);
    if (q < 1 && b.st !== 'charge' && b.st !== 'snap') {
      const k = 1 / Math.max(q, 0.05), nx = b.x + (p.x - b.x) * k, ny = b.y + (p.y - b.y) * k;
      if (!blocked(s, nx, ny, 10)) { p.x = nx; p.y = ny; }
    }
  }

  // ---- the pet. It keeps to your wake, so it always knows a way back, and never blocks or gets hurt.
  const heel = s => { if (s.pet) Object.assign(s.pet, { x: s.p.x, y: s.p.y, vx: 0, vy: 0, st: 'heel', prey: null, spot: null, from: null, trail: [] }); };
  // The turtle's laser. It only ever joins a fight: whatever you hit last, or whatever is after you. A guardian
  // or a boss must have felt your own weapon in the last few seconds, and a boss has to be open too. Hiding wins nothing.
  const LASER = { loyal: 5, range: 400, every: 1.3, power: 0.6, big: 2.4, wide: 26 };
  function softest(s, q) { // where on an open boss to shoot, from here
    const b = s.boss, near = list => list.sort((m, n) => Math.hypot(m.x - q.x, m.y - q.y) - Math.hypot(n.x - q.x, n.y - q.y))[0];
    if (s.t - (b.fought ?? -99) > LASER.loyal) return null; if (b.trait === 'whale') return !b.in && b.raw > 0 ? blow(b) : null;
    if (b.st !== 'stun' && b.st !== 'stone') return null; if (b.trait === 'worm') return { x: b.x, y: b.y };
    if (b.trait === 'swarm') return near(b.fish.slice()); if (b.trait === 'eel') return near(organs(b).slice());
    if (b.trait === 'squid') { for (let i = 1; i <= 24; i++) { const x = q.x + (b.x - q.x) * i / 24, y = q.y + (b.y - q.y) * i / 24; if (hide(b, x, y).gap < 4) return { x, y }; } return null; }
    return bossEye(b);
  }
  function lasers(s, q, dt) {
    const p = s.p, far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    q.beams = (q.beams || []).filter(z => (z.t += dt) < (z.big ? 0.42 : 0.2)); q.charge = 0;
    const ok = f => f && s.fish.includes(f) && f.hp > 0 && (FISH[f.kind].mini === undefined || s.t - (f.fought ?? -99) < LASER.loyal) && f.st !== 'hide' && f.st !== 'bones' && f.st !== 'curl' && f.st !== 'puff' && !(f.out < 0.4) && !FISH[f.kind].blast && !sparking(s, f) && far(f, p) < LASER.range && far(f, q) < LASER.range && sees(s, q, f);
    if (q.look <= 0) {
      q.look = 0.1; const after = s.fish.filter(f => f !== s.foe && FISH[f.kind].hunt && (f.st === 'chase' || f.st === 'wind' || f.st === 'lunge') && ok(f)).sort((a, b) => far(a, p) - far(b, p));
      q.marks = (ok(s.foe) ? [s.foe] : []).concat(after).slice(0, 2); q.prey = q.marks[0] || null;
    }
    const soft = softest(s, q), mark = q.then && ok(q.then) ? q.then : q.prey && ok(q.prey) ? q.prey : soft && far(soft, q) < LASER.range * 1.25 && sees(s, q, soft) ? soft : null, boss = mark && mark === soft;
    // The laser is strapped on, so aiming it means turning and tilting the whole turtle until its nose points there.
    if (q.pitch === undefined) q.pitch = 0; q.face = 0; let want = Math.max(-0.22, Math.min(0.22, Math.atan2(q.vy, Math.abs(q.vx) + 90)));
    if (mark) { const dx = mark.x - q.x, d = far(mark, q) || 1, now = Math.sign(q.dir) || 1; q.face = dx * now < -0.25 * d ? -now : now; want = Math.atan2(mark.y - q.y, dx * q.face) + Math.asin(Math.min(0.5, 12 / d)); }
    q.pitch += (want - q.pitch) * Math.min(1, (mark ? 16 : 6) * dt);
    if (!mark) { q.then = null; q.second = false; q.bite = Math.max(q.bite, 0.35); return; }
    q.charge = Math.max(0, 1 - Math.max(0, q.bite) / 0.35); if (q.bite > 0 || Math.abs(want - q.pitch) > 0.2 || q.dir * q.face < 0.85) return;
    const again = q.second; q.second = false; q.then = null; if (!again) q.shots = (q.shots || 0) + 1; q.bite = again ? LASER.every - 0.3 : LASER.every; const big = !again && q.lv > 2 && q.shots % 4 === 0, power = Math.max(6, Math.round(s.knife * LASER.power * (big ? LASER.big : 1)));
    const burn = (f, amount) => {
      const F = FISH[f.kind], tough = F.mini !== undefined && f.st !== 'rest', shell = F.armour && f.st !== 'rest' && (q.x - f.x) * f.dir > 0; amount = Math.ceil(amount * (f.st === 'daze' ? 2 : tough ? (F.deep ? 0.12 : 0.3) : shell ? 0.5 : 1));
      f.hp -= amount; f.flash = 0.12; if (f.sc) alarm(s, f.sc, q.x, q.y); s.events.push({ e: 'hit', x: f.x, y: f.y, amount, pet: true }); if (f.hp <= 0) slay(s, f);
    };
    const sear = (m, amount) => { const n = s.events.length, d = far(m, q) || 1, ux = (m.x - q.x) / d, uy = (m.y - q.y) / d; strikeBoss(s, m.x - ux * 30, m.y - uy * 30, m.x, m.y, amount, s.boss.trait === 'squid'); for (const e of s.events.slice(n)) e.pet = true; };
    const beam = (m, k) => { q.beams.push({ x0: q.x, y0: q.y, x1: m.x, y1: m.y, t: 0, big, k }); s.events.push({ e: 'laser', x: q.x, y: q.y, tx: m.x, ty: m.y, big }); };
    if (big) { // as far as the rock lets it
      const d = far(mark, q) || 1, ux = (mark.x - q.x) / d, uy = (mark.y - q.y) / d; let l = d; while (l < LASER.range * 1.3 && !solidAt(s, q.x + ux * l, q.y + uy * l)) l += 12;
      beam({ x: q.x + ux * l, y: q.y + uy * l }, 0); if (boss) sear(mark, power);
      for (const f of s.fish.slice()) { const m = (f.x - q.x) * ux + (f.y - q.y) * uy; if (m > 0 && m < l && Math.abs((f.x - q.x) * uy - (f.y - q.y) * ux) < LASER.wide + FISH[f.kind].r * 0.6 && (f === mark || ok(f) && !FISH[f.kind].gold)) burn(f, power); }
    } else {
      beam(mark, again ? 1 : 0); boss ? sear(mark, power) : burn(mark, power);
      if (q.lv > 1 && !again) { q.second = true; q.bite = 0.3; q.then = boss ? null : q.marks && q.marks.find(f => f !== mark && ok(f)) || mark; } // then the other barrel, at somebody else if there is anybody
    }
    s.fish = s.fish.filter(f => f.hp > 0);
  }
  function stepPet(s, dt) {
    const q = s.pet, p = s.p, away = s.boss.in; s.using = 'pet';
    q.t += dt; q.swum = (q.swum || 0) + dt * Math.min(1, Math.hypot(q.vx, q.vy) / 260); q.bite -= dt; q.look -= dt; q.away = !!away;
    if (away || Math.hypot(q.x - p.x, q.y - p.y) > 1700) { heel(s); return; } // it waits outside a whale
    const last = q.trail[q.trail.length - 1]; if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 26) { q.trail.push({ x: p.x, y: p.y }); if (q.trail.length > 90) q.trail.shift(); }
    const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), top = Math.max(340, swim(s) * 1.35);
    let goal = null, sp = top, stop = 0;
    if (q.kind === 'cuttle') {
      if (q.lv > 1 && !q.gave && s.air > 0 && s.air < 12 && far(q, p) < 260) { q.gave = true; s.air = Math.min(s.maxAir, s.air + 25); s.events.push({ e: 'breath', x: p.x, y: p.y }); }
      if (s.t >= q.ink && far(q, p) < 260) {
        const near = s.fish.filter(f => { const F = FISH[f.kind]; return F.hunt && !isMini(f.kind) && !F.tether && !F.blast && (f.st === 'chase' || f.st === 'wind') && far(f, p) < 150; });
        if (near.length) { q.ink = s.t + 14; for (const f of near) { f.st = 'chase'; f.t = 6; f.cower = s.t + 3.5; } s.events.push({ e: 'ink', x: (near[0].x + p.x) / 2, y: (near[0].y + p.y) / 2 }); }
      }
      if (!q.load && q.look <= 0) {
        q.look = 0.2; q.prey = null; let near = 1e9;
        for (const d of s.drops) { if (d.t < 0.6 || d.left || d.tossed || d.netted || d.eaten || s.shot && s.shot.haul === d || (q.shy.get(d) || 0) > s.t) continue;
          const r = far(d, p); if (r < 70 || r > 430 || far(d, q) > near || !room(s, d.item) || !sees(s, q, d)) continue; near = far(d, q); q.prey = d; }
        let best = 1e9; const was = q.spot; q.spot = null; // hidden things nearby make its skin light up
        for (const o of [...s.fish.filter(f => f.st === 'hide' || f.kind === 'dragon'), ...s.finds.filter(o => o.kind !== 'boot')]) { const r = far(o, p); if (r < 360 && r > 50 && r < best) { best = r; q.spot = o; } }
        if (q.spot && q.spot !== was && !q.spot.shown) { q.spot.shown = true; s.events.push({ e: 'spot', x: q.x, y: q.y, tx: q.spot.x, ty: q.spot.y, trap: !!q.spot.st && !!FISH[q.spot.kind].dmg }); }
      }
      if (q.prey && !q.load) {
        if (q.st !== 'fetch') { q.st = 'fetch'; q.t = 0; q.from = { x: q.x, y: q.y }; }
        goal = q.prey; sp = 380; stop = 0;
        if (far(q, goal) < 16) { s.drops = s.drops.filter(d => d !== goal); q.load = goal; if (q.lv > 2 && !goal.shine) { goal.shine = true; goal.item = { ...goal.item, value: Math.round(goal.item.value * 1.5) }; } q.prey = null; q.st = 'bring'; q.t = 0; s.events.push({ e: 'fetch', x: q.x, y: q.y }); }
        else if (q.t > 3) { q.shy.set(q.prey, s.t + 8); q.prey = null; q.st = 'heel'; }
      } else if (q.st === 'fetch') q.st = 'heel';
      if (q.load && far(q, p) < 34) { const d = q.load; q.load = null; q.st = 'heel'; Object.assign(d, { x: p.x, y: p.y - 8, t: 0.3 }); if (!collect(s, d)) { d.t = 0; q.shy.set(d, s.t + 20); s.drops.push(d); } }
    } else if (q.kind === 'gold') { // swims a little way ahead towards what it has found
      if (q.look <= 0) {
        q.look = 0.3; const was = q.spot, find = list => list.filter(o => far(o, p) > 60).sort((a, b) => far(a, p) - far(b, p))[0];
        q.spot = find(s.fish.filter(f => FISH[f.kind].gold && far(f, p) < 1500)) || find([...s.finds.filter(o => o.kind !== 'boot' && far(o, p) < 420), ...s.fish.filter(f => f.st === 'hide' && far(f, p) < 420)]) || null;
        if (q.spot && q.spot !== was && !q.spot.shown) { q.spot.shown = true; s.events.push({ e: 'spot', x: q.x, y: q.y, tx: q.spot.x, ty: q.spot.y, gold: !!(q.spot.st && FISH[q.spot.kind].gold), trap: !!q.spot.st && !!FISH[q.spot.kind].dmg }); }
      }
      if (q.spot && far(q, p) < 200) { const d = far(q.spot, p) || 1, m = Math.min(86, d * 0.6), g = { x: p.x + (q.spot.x - p.x) / d * m, y: p.y + (q.spot.y - p.y) / d * m }; if (!solidAt(s, g.x, g.y) && sees(s, q, g)) { goal = g; sp = top; } }
    } else if (q.kind === 'puff') {
      q.puffed = Math.max(0, (q.puffed || 0) - dt);
      const crowd = s.fish.filter(f => FISH[f.kind].hunt && !isMini(f.kind) && !FISH[f.kind].tether && (f.st === 'chase' || f.st === 'wind' || f.st === 'lunge') && far(f, p) < 135);
      if (crowd.length && s.t >= q.latch && far(q, p) < 200) {
        q.latch = s.t + 9; q.puffed = 1.1; s.events.push({ e: 'swell2', x: q.x, y: q.y });
        for (const f of s.fish.slice()) { const r = far(f, q); if (r > 190 || !FISH[f.kind].hunt || isMini(f.kind) || FISH[f.kind].tether) continue; const l = far(f, p) || 1; f.hp -= Math.round(s.knife * 0.4); f.flash = 0.12; f.st = FISH[f.kind].blast ? f.st : 'rest'; f.t = Math.max(f.t, 1.8); f.vx = (f.x - p.x) / l * 330; f.vy = (f.y - p.y) / l * 330; if (f.hp <= 0) slay(s, f); }
        s.fish = s.fish.filter(f => f.hp > 0);
      }
      if (q.lv > 1) s.bolts = s.bolts.filter(b => { if (b.back || b.rock || b.gem || far(b, p) > 70 || s.t < q.ink) return true; q.ink = s.t + 1.6; q.puffed = 0.5; s.events.push({ e: 'swat', x: b.x, y: b.y }); return false; });
    } else if (q.kind === 'gulp') {
      const most = q.lv > 1 ? 6 : 3; q.chew = Math.max(0, (q.chew || 0) - dt);
      if (s.t >= q.latch && q.look <= 0) { q.look = 0.25; const food = s.fish.filter(f => fits(f.kind, 2) && !(f.out < 0.4) && f.st !== 'hide' && far(f, p) < 330 && far(f, q) < 330 && room(s, { value: FISH[f.kind].value, kg: FISH[f.kind].kg }) && sees(s, q, f)); q.prey = food.sort((a, b) => far(a, q) - far(b, q))[0] || null; }
      if (q.prey && s.t >= q.latch) {
        if (!s.fish.includes(q.prey)) q.prey = null; else {
          goal = q.prey; sp = 480; q.st = 'bite';
          if (far(q, goal) < 34) { let n = 0; for (const f of s.fish.filter(o => fits(o.kind, 2) && !(o.out < 0.4) && far(o, q) < 95).sort((a, b) => far(a, q) - far(b, q)).slice(0, most)) { const F = FISH[f.kind], item = { name: F.name, value: Math.round(F.value * (f.worth || 1) * s.mul.value), kg: F.kg, kind: f.kind }; if (!room(s, item)) continue; f.hp = 0; n++; collect(s, { x: q.x, y: q.y - n * 5, item, many: n > 1 }); if (f.sc) alarm(s, f.sc, q.x, q.y); } s.fish = s.fish.filter(f => f.hp > 0); q.prey = null; q.st = 'heel'; q.chew = 1.2; q.latch = s.t + (n ? 7 : 1.5); if (n) s.events.push({ e: 'gulped', x: q.x, y: q.y, n }); }
        }
      } else q.st = 'heel';
      const foe = s.foe && s.fish.includes(s.foe) && !s.foe.under && s.foe.st !== 'hide' ? s.foe : null;
      if (q.lv > 2 && foe && FISH[foe.kind].hunt && s.t >= q.ink && far(foe, q) < 300 && sees(s, q, foe)) { q.ink = s.t + 8; q.chew = 0.6; s.events.push({ e: 'burp', x: q.x, y: q.y, tx: foe.x, ty: foe.y }); strike(s, foe, Math.round(s.knife * 1.6), true, true); s.fish = s.fish.filter(f => f.hp > 0); }
    } else if (q.kind === 'turtle') {
      const a = s.t * 1.7, r = 78, at = { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r * 0.8 }; // round and round you go
      if (far(q, p) < 240 && !solidAt(s, at.x, at.y) && sees(s, q, at)) { goal = at; sp = top; }
      lasers(s, q, dt);
    } else {
      if (q.look <= 0) { // whoever you hit last, or whoever is coming for you
        q.look = 0.15; const ok = f => f && s.fish.includes(f) && f.hp > 0 && f.st !== 'hide' && f.st !== 'bones' && f.st !== 'curl' && f.st !== 'puff' && !(f.out < 0.4) && !FISH[f.kind].blast && far(f, p) < 330 && sees(s, q, f);
        if (!ok(q.prey)) q.prey = ok(s.foe) ? s.foe : s.fish.filter(f => (f.st === 'chase' || f.st === 'wind' || f.st === 'lunge') && FISH[f.kind].hunt && far(f, p) < 260 && ok(f)).sort((a, b) => far(a, q) - far(b, q))[0] || null;
      }
      const power = Math.max(5, Math.round(s.knife * 0.35)), b = s.boss, open = b.st === 'stun' || b.st === 'stone';
      if (q.prey && q.prey.hp > 0) {
        const f = q.prey, F = FISH[f.kind], n = near(f, q.x, q.y); if (sparking(s, f) || q.bite > 0.45) { goal = { x: f.x - Math.sign(f.x - q.x || 1) * 85, y: f.y - 34 }; }
        else { goal = n; sp = 470; q.st = 'bite'; if (n.gap < 12 && q.bite <= 0) {
          const tough = F.mini !== undefined && f.st !== 'rest', shell = F.armour && f.st !== 'rest' && (q.x - f.x) * f.dir > 0, amount = Math.ceil(power * (f.st === 'daze' ? 2 : tough ? (F.deep ? 0.12 : 0.3) : shell ? 0.15 : 1));
          f.hp -= amount; f.flash = 0.12; q.bite = 1.1; q.st = 'heel'; q.vx = -q.vx * 0.5; q.vy = -120; s.events.push({ e: 'hit', x: f.x, y: f.y, amount, pet: true });
          if (f.hp <= 0) { slay(s, f); s.fish = s.fish.filter(o => o.hp > 0); q.prey = null; }
          else if (q.lv > 1 && F.mini === undefined && !F.tether && s.t >= q.latch) { q.latch = s.t + 10; f.held = s.t + 2.2; if (f.st === 'wind' || f.st === 'lunge') { f.st = 'rest'; f.t = 0.6; } s.events.push({ e: 'grab', x: f.x, y: f.y }); } } }
        if (f.held > s.t) { goal = { x: f.x - Math.sign(f.x - q.x || 1) * 16, y: f.y }; sp = 470; q.st = 'bite'; }
      } else if (open && far(b, p) < 420) { // and a boss, but only once you have opened it up
        goal = { x: b.x, y: b.y }; sp = 420; const a = Math.atan2(b.y - q.y, b.x - q.x);
        if (q.bite <= 0 && far(b, q) < 190) { const n = s.events.length; if (strikeBoss(s, q.x, q.y, q.x + Math.cos(a) * 30, q.y + Math.sin(a) * 30, power)) { q.bite = 1.1; q.vx = -Math.cos(a) * 220; q.vy = -Math.sin(a) * 220 - 40; } for (const e of s.events.slice(n)) e.pet = true; }
        if (q.bite > 0.5) goal = { x: b.x - Math.cos(a) * 170, y: b.y - Math.sin(a) * 170 };
      } else q.st = 'heel';
    }
    if (!goal) { // home: beside you if it can see you, else back along your wake
      const side = p.ax < 0 ? 1 : -1, by = { x: p.x + side * 62, y: p.y - 44 + Math.sin(s.t * 2.1) * 6 }, d = far(q, p);
      if (sees(s, q, p)) { goal = q.load ? p : solidAt(s, by.x, by.y) || !sees(s, p, by) ? { x: p.x, y: p.y - 20 } : by; q.from = null; }
      else { for (let i = q.trail.length - 1; i >= 0 && !goal; i -= 2) if (sees(s, q, q.trail[i])) goal = q.trail[i]; goal = goal || q.from || p; sp = top * 1.4; }
      sp = Math.min(sp * (d > 260 ? 1.5 : 1), far(q, goal) * 3.4 + (q.load ? 120 : 0));
    }
    const dx = goal.x - q.x, dy = goal.y - q.y, d = Math.hypot(dx, dy) || 1, k = Math.min(1, 5.5 * dt), v = Math.min(sp, d * 9);
    q.vx += (dx / d * v - q.vx) * k; q.vy += (dy / d * v - q.vy) * k; q.x += q.vx * dt; q.y = Math.max(6, q.y + q.vy * dt);
    const face = q.kind === 'turtle' ? q.face || (Math.abs(q.vx) > 30 ? q.vx : q.dir) : q.st === 'heel' && Math.abs(q.vx) < 40 ? (q.spot ? q.spot.x - q.x : p.ax) : q.vx; q.dir += (Math.sign(face || 1) - q.dir) * Math.min(1, (q.face ? 11 : 7) * dt);
    q.glow += ((q.spot ? 1 : 0) - q.glow) * Math.min(1, 3 * dt);
  }

  // input: { mx, my } swim direction, { ax, ay } knife direction, stab, fire and drop: held?
  function step(s, input, dt) {
    if (s.over) return;
    s.t += dt;
    const p = s.p;
    p.cd -= dt; p.safe -= dt;
    let m = Math.hypot(input.mx, input.my), k = m > 1 ? 1 / m : 1;
    const heavy = strain(s), v = swim(s), f = Math.min(1, (6 - 2.5 * heavy) * dt); // slower to turn, too
    p.vx += (input.mx * k * v - p.vx) * f; p.vy += (input.my * k * v + 26 * heavy * heavy - p.vy) * f;
    const a = Math.hypot(input.ax, input.ay);
    if (a > 0.01) { p.ax = input.ax / a; p.ay = input.ay / a; }
    move(s, p, 10, dt);
    if (p.y < 0.5 * T) { p.y = 0.5 * T; p.vy = Math.max(0, p.vy); }
    if (input.stab && p.cd <= 0) stab(s, input.plain);
    const busy = s.reload > 0;
    s.reload = Math.max(0, s.reload - dt);
    if (busy && s.reload <= 0 && !s.shot) s.events.push({ e: 'ready', x: p.x, y: p.y });
    if (input.fire && !s.shot && s.reload <= 0) { if (input.net) { if (s.net) cast(s); } else if (s.harpoon) fire(s); }
    if (s.shot) stepShot(s, dt);
    if (s.side.length || s.tides.length) stepKit(s, dt);
    p.dump = (p.dump || 0) - dt;
    if (!input.drop) p.dump = 0; else if (p.dump <= 0) { dump(s); p.dump = 0.22; }

    const depth = p.y / T, real = depth + s.base;
    s.maxDepth = Math.max(s.maxDepth, real);
    const z = zoneAt(depth);
    if (z !== s.zone) { s.zone = z; if (!s.deep) s.events.push({ e: 'zone', z }); }
    if (s.glimpses.length && depth > s.glimpses[0]) { s.glimpses.shift(); s.events.push({ e: 'glimpse', x: p.x, y: p.y }); }

    if (depth > 5) s.left = true;
    if (depth < 1.3 && !s.deep) { s.air = s.maxAir; if (s.left) { s.over = 'home'; return; } }
    else s.air = Math.max(0, s.air - dt);
    if (s.air <= 0) { s.hp -= 14 * dt; s.killer = 'empty air tank'; }
    if (s.bell) { // hang on to it for air; swim off and come back to ride it home
      const q = Math.hypot(p.x - s.bell.x, p.y - s.bell.y);
      if (q < 75) s.air = s.maxAir;
      if (q > 170) s.out = true; else if (s.out && q < 36 && !s.bell.to) { s.over = 'home'; return; }
    }
    if (s.bell && s.deep && !s.bell.to && s.bell.y < (LAIR - 1) * T && p.y > 99 * T) s.bell.to = 100 * T; // it follows you down through the floor
    if (s.bell && s.bell.to) { s.bell.y = Math.min(s.bell.to, s.bell.y + 190 * dt); if (s.bell.y === s.bell.to) { s.bell.to = 0; s.events.push({ e: 'moored', x: s.bell.x, y: s.bell.y }); } }
    if (s.deep && !s.met && p.y > 98 * T) { s.met = true; s.hp = Math.min(s.maxHp, s.hp + s.maxHp * 0.4); s.air = s.maxAir; s.events.push({ e: 'enter' }); }
    if (s.up && !s.up.called && p.y > (ARENA.y0 + 1.5 - STEP_DOWN) * T && p.y < LAIR * T) callBell(s);
    if (s.corpse) { s.corpse.t += dt; if (s.corpse.t < 6) s.corpse.y += 14 * dt; }
    s.crush = real > s.rated;
    if (s.crush) { s.hp -= (4 + (real - s.rated) * 0.4) * dt; s.killer = 'the pressure'; }

    for (const v of s.vents) {
      v.cd -= dt;
      if (v.cd <= 0 && Math.abs(v.x - p.x) < 26 && Math.abs(v.y - 14 - p.y) < 40 && s.air < s.maxAir - 5) {
        v.cd = 25; s.air = Math.min(s.maxAir, s.air + 25); s.events.push({ e: 'air', x: v.x, y: v.y });
      }
    }
    for (const q of s.schools) stepSchool(s, q, dt);
    for (const q of s.fish) if (!q.gone) stepFish(s, q, dt);
    if (s.fish.some(q => q.gone)) s.fish = s.fish.filter(q => !q.gone);
    if (p.y > 170 * T) stepBoss(s, dt);
    stepWounds(s, dt);
    if (s.pet) stepPet(s, dt);
    if (s.scenes.length) stepScenes(s, dt);
    if (s.bolts.length) stepBolts(s, dt);

    for (const o of s.finds) { // sinks if the rock under it is dug away
      o.flash = Math.max(0, o.flash - dt);
      if (!solidAt(s, o.x, o.y + 17)) o.y += 70 * dt;
    }
    const gone = new Set();
    for (const d of s.drops.slice()) {
      d.t += dt;
      if (d.netted || s.shot && s.shot.haul === d) continue; // still on the line
      const dx = p.x - d.x, dy = p.y - d.y, r = Math.hypot(dx, dy) || 1;
      if (d.left) { if (r > 130) d.left = false; if (!solidAt(s, d.x, d.y + 10)) d.y += 60 * dt; continue; } // dropped on purpose: leave it be until you come back
      if (d.eaten && !s.boss.in && !solidAt(s, d.x, d.y + 10)) d.y += 60 * dt; // out of the whale, it sinks
      if (d.home) { // your own catch, brought all the way: it comes to you wherever you go, and only a full bag stops it
        if (!room(s, d.item)) { d.home = false; if (!d.told) { d.told = true; s.events.push({ e: 'full' }); } }
        else if (d.t > 0.25) { const go = Math.min(r, (460 + Math.hypot(p.vx, p.vy)) * dt); d.x += dx / r * go; d.y += dy / r * go; if (r - go < 20 && collect(s, d)) gone.add(d); continue; }
      }
      const wanted = r < 80 && room(s, d.item);
      if (d.t > 0.25 && r < 80 && wanted) { d.x += dx / r * 260 * dt; d.y += dy / r * 260 * dt; }
      if (d.t > 0.25 && r < 20) {
        if (collect(s, d)) gone.add(d);
        else if (!d.told) { d.told = true; s.events.push({ e: 'full' }); }
      }
    }
    if (gone.size) s.drops = s.drops.filter(d => !gone.has(d));
    if (s.hp <= 0) { s.hp = 0; s.over = 'dead'; }
    const dy = settle(s); if (dy) s.events.push({ e: 'shift', dy });
  }

  // The moments after you die. No rules left to run: the fish lose interest and the body sinks.
  function drift(s, dt) {
    const p = s.p, k = Math.min(1, 1.8 * dt);
    p.vx -= p.vx * k; p.vy += (24 - p.vy) * k;
    move(s, p, 10, dt);
    for (const f of s.fish) {
      if (Math.hypot(f.x - p.x, f.y - p.y) > 900) continue;
      if (isMini(f.kind)) { f.vx -= f.vx * k; f.vy -= f.vy * k; continue; }
      if (FISH[f.kind].root || FISH[f.kind].tether) continue;
      if (f.st !== 'hide') f.st = 'idle';
      const v = f.st === 'hide' ? 0 : FISH[f.kind].speed * 0.35;
      f.vx += (f.dir * v - f.vx) * k; f.vy -= f.vy * k;
      if (move(s, f, Math.min(FISH[f.kind].r * 0.7, 14), dt)) f.dir = -f.dir;
    }
    for (const b of s.bolts) { b.x += b.vx * dt; b.y += b.vy * dt; }
    s.bolts = s.bolts.filter(b => !solidAt(s, b.x, b.y));
  }

  const api = { rung, SONG, compose, reloads, nearly, KRAKEN, KR, summons, soft, limbAt, ARMS, paths, kitLv, refit, hone, GOLDEN, GILDED, GANGS, AWARDS, progress, award, perk, knots, KIT, kitShown, kitHint, kitOn, outfit, WARDENS, warden, bits, jets, JET, HEAD, TAIL, SWARM, EEL, organs, eelR, atRock, OPEN, shown, unlocked, hint, petLv, petName, raise, PETS, tame, heel, fits, shoal, strike, sparking, veiled, soaked, WHALE, cavity, girth, within, beyond, tide, blow, heart, SQUID, limb, hide, moor, berth, TROPHIES, trophyOf, trophies, REMATCH, GUARD, foes, deepOf, dropRow, below, sink, drift, bore, stack, settle, cross, LAIR, STEP_DOWN, RING, WORM, track, locate, wrap, LAYERS, GATE, MINIS, BORDERS, isMini, layer, level, suitHp, stops, claim, LIVES, dwell, T, W, H, M_PER_TILE, ZONES, ARENA, ORES, FISH, FINDS, SCHOOL, SPAWNS, FIND_SPAWNS, CATALOG, TIER, clamOpen, load, strain, swim, GEAR, BEDROCK, BRX, BRY, idx, zoneAt, rng, generate, flood, newSave, stat, toughness, price, buy, finish, startDive, step, near, BODY, YOU, target, lead, solidAt, sees, bossEye, bossMouth };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Sim = api;
})(typeof self !== 'undefined' ? self : this);
