// Water and light. Everything here belongs to the renderer, including its clock and RNG.
function createOcean(g, S) {
  const { T, W, H } = S, random = S.rng(731), schools = createSchools();
  const key = 'deepbean.effects', modes = ['Auto', 'High', 'Low', 'Off'];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let mode = 0, level = 0, t = 0, elapsed = 0, frames = 0, auto = 2, slow = 0, fast = 0;
  try { mode = Math.max(0, modes.indexOf(localStorage.getItem(key))); } catch (_) {}
  const button = document.getElementById('effects');
  function label() {
    button.textContent = 'Effects · ' + (motion.matches ? 'Reduced motion' : mode ? modes[mode] : 'Auto (' + modes[3 - auto] + ')');
    button.disabled = motion.matches;
  }
  button.hidden = false; label();
  button.onclick = () => {
    mode = (mode + 1) % modes.length;
    try { localStorage.setItem(key, modes[mode]); } catch (_) {}
    auto = 2; elapsed = frames = slow = fast = 0; label();
  };

  function begin(dt) {
    if (motion.matches !== button.disabled) label();
    // Two consecutive slow windows, never a single long frame or a pause.
    if (!mode && dt > 0 && !motion.matches) {
      elapsed += dt; frames++;
      if (elapsed >= 2) {
        const fps = frames / elapsed;
        slow = fps < (auto === 2 ? 49 : 25) ? slow + 1 : 0;
        fast = fps > (auto === 0 ? 29 : 57) ? fast + 1 : 0;
        if (slow >= 2 && auto > 0) { auto--; slow = fast = 0; label(); }
        if (fast >= 5 && auto < 2) { auto++; slow = fast = 0; label(); }
        frames = elapsed = 0;
      }
    }
    level = motion.matches ? 0 : mode ? 3 - mode : auto;
    t += dt;
    return level;
  }

  function canvas(size) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    return c.getContext('2d');
  }
  const halos = new Map();
  function halo(x, y, r, color, opacity) {
    let img = halos.get(color);
    if (!img) {
      const c = canvas(96), grad = c.createRadialGradient(48, 48, 0, 48, 48, 48);
      grad.addColorStop(0, color); grad.addColorStop(0.32, color + '70'); grad.addColorStop(1, color + '00');
      c.fillStyle = grad; c.fillRect(0, 0, 96, 96); img = c.canvas; halos.set(color, img);
    }
    g.globalAlpha = opacity; g.drawImage(img, x - r, y - r, r * 2, r * 2); g.globalAlpha = 1;
  }

  // Cache three independent depths of fine silt. Only the tile origins move each frame.
  const dust = [];
  function sediment(cam, hw, hh, sea) {
    const size = 384;
    for (let i = 0; i < (level === 2 ? 3 : 1); i++) {
      if (!dust[i]) {
        const c = canvas(size);
        for (let n = 0; n < 292; n++) {
          const r = (0.45 + random() * 0.85) * (1 + i * 0.32);
          c.fillStyle = n % 7 ? '#dbfff9' : '#ffeab5'; c.globalAlpha = 0.1 + random() ** 3 * 0.42;
          c.fillRect(random() * size, random() * size, r, r * 0.85);
        }
        dust[i] = c.canvas;
      }
      const z = 0.38 + i * 0.32, dx = cam.x * z - Math.sin(t * 0.48 + i) * 8 - t * (i + 1);
      const dy = (cam.y + sea) * z + (i === 1 ? -3 : 2 + i) * t;
      g.globalAlpha = 0.5 + 0.14 * Math.sin(t * 1.5 + i * 2);
      for (let x = Math.floor((dx - hw) / size) * size - dx; x < hw; x += size)
        for (let y = Math.floor((dy - hh) / size) * size - dy; y < hh; y += size)
          g.drawImage(dust[i], cam.x + x, cam.y + y);
    }
    g.globalAlpha = 1;
  }

  function solid(s, x, y) {
    return x < 0 || x >= W * T || y >= H * T || (y >= 0 && s.g[S.idx(Math.floor(x / T), Math.floor(y / T))]);
  }
  // Trace bundles from the surface, stopping individual strands at the seabed.
  const glints = new Float32Array(3 * 192);
  let glintCount = 0;
  function sun(s, left, top, right, bottom) {
    const reach = 50 * T;
    if (top >= reach || bottom <= 0) return;
    const haze = g.createLinearGradient(0, 0, 0, 600);
    haze.addColorStop(0, '#fffad765'); haze.addColorStop(0.18, '#acfff728'); haze.addColorStop(1, '#abfff900');
    g.fillStyle = haze; g.fillRect(left, 0, right - left, 600);
    for (let i = Math.floor(left / 192) - 1; i * 192 < right + 640; i++) {
      const a = i * 4.7, x = i * 192 + 48 * Math.sin(a) + 11 * Math.sin(t * 0.58 + a);
      const slope = -0.31 + 0.044 * Math.sin(a + t * 0.37), w = 54 + 23 * Math.cos(a + t * 0.64);
      const n = level === 2 ? 12 : 5, h = Math.min(reach, bottom + 12);
      g.save(); g.transform(1, 0, slope, 1, x, 0);
      const shaft = g.createLinearGradient(0, 0, 0, reach);
      shaft.addColorStop(0, '#fffad8'); shaft.addColorStop(0.5, '#d3fff890'); shaft.addColorStop(1, '#ceffff00');
      g.fillStyle = shaft;
      for (let j = 0; j < n; j++) {
        const u = j / n - 0.5, v = u + 1 / n, mid = (u + v) / 2;
        let y = 0;
        while (y < h && !solid(s, x + slope * y + mid * (w + y * 0.082), y)) y += T / 2;
        if (y < top) continue;
        if (level === 2 && y < h && y < reach && glintCount < glints.length && y > 0) {
          glints[glintCount++] = x + slope * y + mid * (w + y * 0.082);
          glints[glintCount++] = y;
          glints[glintCount++] = a + j * 0.52;
        }
        const spread = w + y * 0.082;
        g.globalAlpha = (0.15 + 0.057 * Math.sin(t + a + j * 0.14) + (j === 2 ? 0.095 : 0)) * (1 - Math.abs(mid) * 1.7);
        g.beginPath(); g.moveTo(u * w, 0); g.lineTo(v * w, 0); g.lineTo(v * spread, y); g.lineTo(u * spread, y); g.fill();
      }
      g.restore();
    }
  }

  // A caustic network compressed by perspective just below the ripples.
  function caustics(left, right) {
    g.save(); g.strokeStyle = '#eefff9'; g.lineWidth = 1.5;
    for (let row = 0; row < 6; row++) {
      g.globalAlpha = 0.27 * (1 - row / 6) ** 2; g.beginPath();
      for (let i = Math.floor(left / 66) - 2; i * 66 < right + 66; i++) {
        const x = i * 66 + row % 2 * 33, a = x * 0.044 + t * 1.2 + Math.sin(i * 2.7 + row + t * 0.6);
        const y = 7 + row * 8 + row * row * 1.9, d = Math.sin(a + row) * 7;
        g.moveTo(x + d, y + d * 0.47);
        g.quadraticCurveTo(x + 23, y + 11 + Math.cos(a) * 7, x + 33 + Math.sin(a + 1.45 + row + 1) * 7, y + 10 + row * 3.8);
        g.quadraticCurveTo(x + 46, y + Math.sin(a) * 9, x + 66 + Math.sin(a + 2.904 + row) * 7, y + Math.sin(a + 2.904 + row) * 3.29);
      }
      g.stroke();
    }
    g.restore();
  }
  function water(s, cam, hw, hh, dt, sea, fight) {
    const left = cam.x - hw, top = cam.y - hh;
    g.save();
    if (top < -sea) { g.beginPath(); g.rect(left - 8, -sea, hw * 2 + 16, hh * 2 + 8); g.clip(); }
    glintCount = 0;
    if (!sea) {
      sun(s, left - 8, top, cam.x + hw + 8, cam.y + hh);
      if (top < 120) caustics(left, cam.x + hw);
    }
    if (!fight && !s.lair) schools(g, s, cam, hw, hh, t, dt, level, sea);
    sediment(cam, hw, hh, sea);
    g.restore();
  }
  // Two distant shoals. Offsets and velocities are relative to a moving centre;
  // no fish, targets or random numbers are taken from the simulation.
  function createSchools() {
    function shoal(count, plane, row, phase, size) {
      const fish = [];
      for (let i = 0; i < count; i++) {
        const a = i * 2.4 + 0.14 * Math.sin(i * 13.7), r = Math.sqrt((i + 0.5) / count);
        const x = Math.cos(a) * r * 138, y = Math.sin(a) * r * 40 + 9 * Math.sin(x / 46);
        fish.push({ x, y, vx: 0, vy: 0, ax: 0, ay: 0, phase: a, size: size * (0.86 + 0.26 * r) });
      }
      return { fish, plane, row, phase };
    }
    const groups = [shoal(80, 0.34, 96, 0.9, 3.1), shoal(52, 0.62, 370, 3.6, 4.7)];

    function avoid(f, dx, dy) {
      const d2 = dx * dx + dy * dy;
      if (d2 >= 10000) return;
      const push = 540 * (1 / Math.sqrt(4 + d2) - 0.01);
      f.ax += dx * push; f.ay += dy * push;
    }
    function steer(s, fish, x, y, t, dt) {
      let threat, best = 220 * 220;
      for (const q of s.fish) {
        const d2 = (q.x - x) ** 2 + (q.y - y) ** 2;
        if (d2 < best && S.FISH[q.kind].hunt && q.st !== 'hide' && !(q.show < 0.5)) { best = d2; threat = q; }
      }
      // Gentle pull towards the centre, stronger across the school than along it.
      for (const f of fish) {
        f.ax = -f.x * 0.68 - 2 * f.vx + 21 * Math.sin(t * 1.3 + f.phase);
        f.ay = -(f.y - 12 * Math.sin(f.x / 48 + t * 1.4)) * 3.8 - 2 * f.vy + 34 * Math.sin(t * 2 + f.x * 0.035 + f.phase * 0.05);
        avoid(f, x + f.x - s.p.x, y + f.y - s.p.y);
        if (threat) avoid(f, x + f.x - threat.x, y + f.y - threat.y);
      }
      // Each pair shares one steering calculation. Match nearby headings, part at close quarters.
      for (let i = 0; i < fish.length; i++) {
        const f = fish[i];
        for (let j = 0; j < i; j++) {
          const q = fish[j], dx = f.x - q.x, dy = f.y - q.y, d2 = dx * dx + dy * dy;
          if (d2 >= 900) continue;
          const push = Math.max(0, 180 / Math.sqrt(0.1 + d2) - 10);
          const ax = dx * push + (q.vx - f.vx) * 0.3, ay = dy * push + (q.vy - f.vy) * 0.3;
          f.ax += ax; q.ax -= ax; f.ay += ay; q.ay -= ay;
        }
      }
      for (const f of fish) {
        f.vx += f.ax * dt; f.vy += f.ay * dt; f.x += f.vx * dt; f.y += f.vy * dt;
      }
    }
    return function drawSchools(g, s, cam, hw, hh, t, dt, level, sea) {
      g.save(); g.fillStyle = '#052642';
      for (let i = 0; i < level; i++) {
        const q = groups[i], rate = i ? 0.23 : 0.155, a = t * rate + q.phase;
        const x = cam.x + (S.W * S.T / 2 - cam.x) * q.plane + Math.sin(a) * 275;
        // Fade before recycling the shoal, even when a tall phone can see the whole band.
        const depth = (cam.y + sea) * q.plane - q.row, offset = Math.round(depth / 840) * 840 - depth;
        const y = cam.y + offset + 48 * Math.cos(a);
        if (Math.abs(y - cam.y) > hh + 160 || Math.abs(x - cam.x) > hw + 260) continue;
        if (dt > 0) steer(s, q.fish, x, y, t, Math.min(dt, 0.05));
        const vx = rate * 275 * Math.cos(a), vy = -rate * 48 * Math.sin(a);
        g.globalAlpha = (i ? 0.21 : 0.14) * Math.min(1, (420 - Math.abs(offset)) / 70);
        g.beginPath();
        for (const f of q.fish) {
          const X = x + f.x, Y = y + f.y;
          if (Y + sea < 10 || Math.abs(X - cam.x) > hw + 10 || Math.abs(Y - cam.y) > hh + 10) continue;
          const u = vx + f.vx, v = vy + f.vy, scale = f.size / Math.sqrt(u * u + v * v + 1);
          const dx = u * scale, dy = v * scale, tail = 1.65 + 0.17 * Math.sin(t * 10 + f.phase);
          g.moveTo(X + dx, Y + dy);
          g.lineTo(X - dy * 0.48, Y + dx * 0.48);
          g.lineTo(X - dx, Y - dy);
          g.lineTo(X - dx * tail - dy * 0.46, Y - dy * tail + dx * 0.46);
          g.lineTo(X - dx * tail + dy * 0.46, Y - dy * tail - dx * 0.46);
          g.lineTo(X - dx, Y - dy);
          g.lineTo(X + dy * 0.48, Y - dx * 0.48);
          g.closePath();
        }
        g.fill();
      }
      g.restore();
    };
  }
  // Small patches of the background only. Never resample a target, reticle or HUD.
  const patch = canvas(128), surface = canvas(128);
  surface.canvas.width = 1024;
  function refract(x, y, w, h, k, strength) {
    const m = g.getTransform(), dest = w > 128 ? surface : patch, width = dest.canvas.width;
    dest.clearRect(0, 0, width, 128);
    dest.drawImage(g.canvas, x * k + m.e, y * k + m.f, w * k, h * k, 0, 0, width, 128);
    g.globalAlpha = 0.48;
    for (let j = 0; j < 16; j++) {
      const shift = Math.sin(t * 5 + j * 0.84) * strength * Math.sin(j * 0.21);
      g.drawImage(dest.canvas, 0, 8 * j, width, 8, x + shift, y + h * j / 16, w, h / 16);
    }
    g.globalAlpha = 1;
  }
  const bubbles = Array.from({length: 72}, () => ({ life: 0 }));
  let next = 0, lastMap;
  function emit(x, y, vx, vy) {
    const b = bubbles[next]; next = (next + 1) % bubbles.length;
    b.x = x; b.y = y; b.vx = vx; b.vy = vy; b.life = 1.3 + random(); b.r = 0.9 + random() * 1.9;
  }
  function terrain(s, cam, hw, hh, dt, k, diving, sea, gpu = false) {
    // Sunlight playing on rock faces. Reuse the ray hits from the water pass.
    if (glintCount) {
      g.fillStyle = '#fffee1';
      for (let i = 0; i < glintCount; i += 3) {
        const x = glints[i], y = glints[i + 1], a = glints[i + 2] + t * 2.3;
        const shine = (0.5 + 0.5 * Math.sin(a)) * (1 - y / (50 * T));
        g.globalAlpha = 0.32 * shine;
        g.beginPath(); g.ellipse(x, y + 5 + Math.cos(a) * 3, 3 + shine * 9, 1.6, 0.18 * Math.cos(a), 0, 7); g.fill();
      }
      g.globalAlpha = 1;
    }
    if (s.g !== lastMap) { lastMap = s.g; for (const b of bubbles) b.life = 0; }
    const p = s.p, speed = Math.hypot(p.vx, p.vy);
    if (!gpu && level > 1 && !sea && cam.y - hh < 24 && cam.y + hh > 0) {
      refract(cam.x - hw, -5, 2 * hw, 26, k, 3);
    }
    if (diving && speed > 38 && p.y > 24) {
      const x = p.x - p.vx * 21 / speed, y = p.y - p.vy * 21 / speed;
      if (!gpu && level > 1) refract(x - 28, y - 24, 56, 48, k, 1.8);
      if (dt && random() < dt * Math.min(17, speed * 0.071)) emit(x, y, -p.vx * 0.15, -15 - p.vy * 0.1);
    }
    for (const v of s.vents) {
      if (v.cd > 0 || Math.abs(v.x - cam.x) > hw + 50 || Math.abs(v.y - cam.y) > hh + 110) continue;
      if (!gpu && level > 1) refract(v.x - 24, v.y - 90, 48, 90, k, 2.4);
      halo(v.x, v.y - 8, 59, '#68f6ea', 0.26);
      if (dt && random() < dt * 5) emit(v.x, v.y, 0, -42);
    }
    g.strokeStyle = '#c6fff9'; g.lineWidth = 0.85; g.beginPath();
    for (const b of bubbles) {
      if (b.life <= 0) continue;
      b.life -= dt; b.vy = Math.max(-72, b.vy - dt * (21 + b.r * 6)); b.vx *= 1 - dt * 2;
      b.x += dt * (b.vx + 16 * Math.sin(5 * t + b.r * 8) + 5 * Math.cos(t + b.y * 0.08)); b.y += dt * b.vy;
      if (b.y < 1 || solid(s, b.x, b.y)) { b.life = 0; continue; }
      const r = b.r * Math.min(1, b.life * 2.5);
      if (r > 0) { g.moveTo(b.x + r, b.y); g.arc(b.x, b.y, r, 0, 5.7); }
    }
    g.globalAlpha = 0.62; g.stroke(); g.globalAlpha = 1;
  }

  const colors = {
    angler: '#cbff74', lantern: '#77eaff', jelly: '#ff92cd', shrimp: '#ffad89', squid: '#c4aaff',
    ember: '#ff913d', dread: '#ff7859', kiln: '#ff884a', boom: '#ffa050', wraith: '#aab7ff',
    veil: '#b8a7ff', prism: '#89eaff', shard: '#aebaff', gem: '#b791ff', vine: '#96f474', moth: '#caff7f'
  };
  function glow(f, depth) {
    const kind = f.kind, spec = S.FISH[kind], color = colors[kind] || (spec.gold ? '#ffdc65' : spec.glow && '#79ffe5');
    if (!color || f.st === 'hide' || f.show < 0.5 || f.under) return;
    const pulse = 0.78 + 0.22 * Math.sin(t * (kind === 'jelly' ? 3 : 1.7 + spec.r * 0.065) + f.seed * 9);
    const a = pulse * (0.18 + Math.min(0.27, Math.max(0, depth) * 0.0024));
    const x = f.x + (kind === 'angler' ? f.dir * 27 : 0), y = f.y - (kind === 'angler' ? 21 : 0);
    const r = (spec.glow || spec.r * 3) * (0.85 + pulse * 0.32);
    halo(x, y, r * 1.35, color, a * 0.67);
    if (level > 1 && (kind === 'lantern' || kind === 'squid' || kind === 'glimmer' || kind === 'shard')) {
      for (let i = 1; i <= 4; i++) halo(x - f.vx * i * 0.085, y - f.vy * i * 0.085, r * 0.29, color, a * (1 - i / 5));
    }
  }

  // Keep the diver's ambient safety light. Clip directional light against the
  // live grid so a freshly mined opening admits light on the very next frame.
  function beam(s, dg, hole, angle, lit, k, left, top) {
    const p = s.p, rays = level === 2 ? 72 : 36;
    const fan = new Path2D();
    fan.moveTo(p.x, p.y);
    for (let i = 0; i <= rays; i++) {
      const a = angle + (i / rays - 0.5) * 1.88, dx = Math.cos(a), dy = Math.sin(a);
      let d = 0;
      while (d < lit * 1.38 && !solid(s, p.x + dx * d, p.y + dy * d)) d += 6;
      d += 12; // let the light catch the face of the rock
      fan.lineTo(p.x + dx * d, p.y + dy * d);
    }
    fan.closePath();
    const x = p.x + Math.cos(angle) * lit * 0.55, y = p.y + Math.sin(angle) * lit * 0.55;
    dg.save(); dg.setTransform(k, 0, 0, k, -left * k, -top * k); dg.clip(fan);
    dg.setTransform(1, 0, 0, 1, 0, 0); hole(x, y, lit * 0.8, 0.8); dg.restore();
    g.save(); g.clip(fan);
    halo(x, y, lit * 0.79, '#b0f4ff', 0.09);
    g.restore();
  }
  return { begin, water, terrain, glow, beam };
}
