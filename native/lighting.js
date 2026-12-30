// A low-resolution light map covering the viewport. Alpha stores cumulative
// illumination, red isolates the flashlight's cool scatter for the final pass.
function createLighting(g, S) {
  const P = window.PIXI, { T, W, H } = S;
  const map = P.RenderTexture.create({ width: 1, height: 1, scaleMode: 'linear', antialias: false });
  const stage = new P.Container();
  const pass = { container: stage, target: map, clear: true, clearColor: [0, 0, 0, 0] };

  // Each quad holds one radial light or two adjacent triangles of the beam.
  // A busy boss fight can flush another batch without growing the buffers.
  const capacity = 256, data = new Float32Array(capacity * 4 * 5);
  const indices = new Uint16Array(capacity * 6);
  for (let i = 0; i < capacity; i++) {
    const v = i * 4;
    indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
  }
  const buffer = new P.Buffer({ data, usage: P.BufferUsage.VERTEX | P.BufferUsage.COPY_DST });
  const geometry = new P.Geometry({
    attributes: {
      aPosition: { buffer, format: 'float32x2', stride: 20, offset: 0 },
      aLight: { buffer, format: 'float32x3', stride: 20, offset: 8 }
    },
    indexBuffer: indices
  });
  const lightsShader = P.Shader.from({ gl: {
    vertex: `
      in vec2 aPosition;
      in vec3 aLight;
      out vec3 light;
      void main() {
        light = aLight;
        // Render textures use bottom-left clip space for the first texel.
        gl_Position = vec4(aPosition * 2.0 - 1.0, 0.0, 1.0);
      }`,
    fragment: `
      precision mediump float;
      in vec3 light;
      out vec4 finalColor;
      void main() {
        float d = length(light.xy);
        // Preserve the original 75% stop at 45% of the light's radius.
        float falloff = max(0.0, min(1.0 - d * (0.25 / 0.45), (1.0 - d) * (0.75 / 0.55)));
        float a = falloff * abs(light.z);
        float scatter = 0.0;
        if (light.z < 0.0) {
          // Cone coordinates are relative to the point 0.55 radii ahead
          // of the diver, with the lamp's forward axis along positive X.
          float forward = light.x + 0.55 / 0.8;
          float edge = 1.37 * forward - abs(light.y);
          a *= smoothstep(0.0, 0.28 * forward + 0.015, edge);
          scatter = a * falloff;
        }
        finalColor = vec4(scatter, 0.0, 0.0, a);
      }`
  }, resources: {} });
  stage.addChild(new P.Mesh({ geometry, shader: lightsShader }));

  const tint = new Float32Array(4);
  const shader = P.Shader.from({ gl: {
    vertex: `
      in vec2 aPosition;
      uniform mat3 uProjectionMatrix;
      uniform mat3 uWorldTransformMatrix;
      uniform mat3 uTransformMatrix;
      out vec2 uv;
      void main() {
        uv = aPosition;
        vec3 p = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0);
        gl_Position = vec4(p.xy, 0.0, 1.0);
      }`,
    fragment: `
      precision mediump float;
      in vec2 uv;
      uniform sampler2D uLight;
      uniform vec4 uNight;
      out vec4 finalColor;
      void main() {
        vec4 glow = texture(uLight, uv);
        float dark = uNight.a * (1.0 - glow.a);
        float mist = glow.r * 0.105 * (1.0 - dark);
        finalColor = vec4(uNight.rgb * dark + vec3(0.69, 0.96, 1.0) * mist, dark + mist);
      }`
  }, resources: {
    uLight: map.source, atmosphere: { uNight: { type: 'vec4<f32>', value: tint } }
  } });
  const overlay = new P.Mesh({ geometry: new P.MeshGeometry(), shader });

  let n = 0, left, top, width, height;
  function flush() {
    geometry.indexCount = n / 20 * 6;
    buffer.update(n * 4);
    g.renderer.render(pass);
    pass.clear = false;
    n = 0;
  }
  function vertex(x, y, u, v, strength) {
    data[n++] = (x - left) / width;
    data[n++] = (y - top) / height;
    data[n++] = u;
    data[n++] = v;
    data[n++] = strength;
  }
  function spot(x, y, r, a) {
    if (!(r > 0 && a > 0) || x + r < left || x - r > left + width ||
        y + r < top || y - r > top + height) return;
    if (n === data.length) flush();
    vertex(x - r, y - r, -1, -1, a);
    vertex(x + r, y - r,  1, -1, a);
    vertex(x + r, y + r,  1,  1, a);
    vertex(x - r, y + r, -1,  1, a);
  }

  // Step exactly between tile boundaries. Look up live terrain every draw so
  // a mined gap admits light immediately. Leave a lit rim on the rock face.
  function trace(s, x, y, dx, dy, limit) {
    let col = Math.floor(x / T), row = Math.floor(y / T);
    const ix = dx > 0 ? 1 : -1, iy = dy > 0 ? 1 : -1;
    const stepX = T / Math.abs(dx), stepY = T / Math.abs(dy);
    let tx = dx ? ((col + (dx > 0 ? 1 : 0)) * T - x) / dx : Infinity;
    let ty = dy ? ((row + (dy > 0 ? 1 : 0)) * T - y) / dy : Infinity;
    let d = 0;
    while (d < limit) {
      if (col < 0 || col >= W || row >= H || (row >= 0 && s.g[S.idx(col, row)])) return d + 12;
      if (tx < ty) { d = tx; tx += stepX; col += ix; }
      else { d = ty; ty += stepY; row += iy; }
    }
    return limit;
  }
  function cone(s, angle, lit, rays) {
    const { x, y } = s.p, c = Math.cos(angle), sn = Math.sin(angle);
    for (let i = 0; i <= rays; i++) {
      const a = (i / rays - 0.5) * 1.88, u = Math.cos(a), v = Math.sin(a);
      const dx = c * u - sn * v, dy = sn * u + c * v;
      const d = trace(s, x, y, dx, dy, lit * 1.38);
      const scale = d / (lit * 0.8);
      if (i > 0) vertex(x + dx * d, y + dy * d, u * scale - 0.6875, v * scale, -0.8);
      if (i % 2 === 0 && i < rays) {
        if (n === data.length) flush();
        vertex(x, y, -0.6875, 0, -0.8);
        vertex(x + dx * d, y + dy * d, u * scale - 0.6875, v * scale, -0.8);
      }
    }
  }

  return function draw(s, lights, gloom, night, lit, angle, directional, effects, X0, Y0, zoom, dpr) {
    const w = g.canvas.width, h = g.canvas.height;
    if (!w || !h || gloom <= 0.01) return;
    left = X0; top = Y0;
    width = w / (zoom * dpr); height = h / (zoom * dpr);
    const divisor = dpr * (effects === 2 ? 3 : 4);
    const mw = Math.ceil(w / divisor), mh = Math.ceil(h / divisor);
    if (map.width !== mw || map.height !== mh) map.resize(mw, mh);
    pass.clear = true;
    spot(s.p.x, s.p.y, lit, 1);
    for (const l of lights) spot(l[0], l[1], l[2], l[3]);
    if (directional && lit > 0) {
      if (effects) cone(s, angle, lit, effects === 2 ? 96 : 48);
      else spot(s.p.x + Math.cos(angle) * lit * 0.55, s.p.y + Math.sin(angle) * lit * 0.55, lit * 0.8, 0.8);
    }
    if (n) flush();
    else g.renderer.clear({ target: map, clearColor: pass.clearColor });
    const rgb = parseInt(night.slice(1), 16);
    tint[0] = (rgb >> 16) / 255;
    tint[1] = ((rgb >> 8) & 255) / 255;
    tint[2] = (rgb & 255) / 255;
    tint[3] = gloom;
    overlay.scale.set(w, h);
    g.add(overlay);
  };
}
