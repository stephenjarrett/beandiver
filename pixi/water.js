// Preview-only PixiJS 8.24 water pass. Draw between the terrain and gameplay layers.
// The Canvas renderer owns the clock, transforms, input and all collision geometry.
(() => {
  const vertex = `
    in vec2 aPosition;
    out vec2 uv;
    void main() {
      uv = aPosition;
      gl_Position = vec4(2.0 * uv.x - 1.0, 1.0 - 2.0 * uv.y, 0., 1.);
    }`;
  const fragment = `
    precision highp float;
    in vec2 uv;
    out vec4 finalColor;
    uniform sampler2D uSea;
    uniform sampler2D uRock;
    uniform vec4 uView; // origin and span, in local world units
    uniform vec4 uDive; // clock, vertical offset, player position
    uniform vec4 uFlow; // diver velocity and nearest active vent
    uniform vec3 uGrid;
    uniform vec3 uLamp;
    float rock(vec2 p) {
      return texture(uRock, p / (uGrid.xy * uGrid.z)).r;
    }
    float saturate(float x) { return clamp(x, 0., 1.); }
    // Fold three travelling wave fronts into narrow, moving lines of focus.
    float lattice(vec2 p, float t) {
      vec2 q = p * vec2(.043,.076);
      q += 1.05 * sin(q.yx * .87 + vec2(.6,-.5)*t + sin(q*.59));
      q += .35 * cos(q.yx * 1.85 + vec2(.72,.56)*t);
      float d = sin(q.x+.31*t) + sin(q.y-.23*t) + .8*sin(q.y-q.x+.42*t);
      return 1. / (1. + d*d*68.);
    }
    void main() {
      vec2 p = uView.xy + uv * uView.zw;
      float t = uDive.x, depth = p.y + uDive.y;
      if (depth < -4.) { finalColor = texture(uSea,uv); return; }
      float sun = exp(-.00165 * max(0.,depth));
      float surf = exp(-.027 * abs(depth));
      float drift = sin(.014*p.x + .017*depth + .89*t);
      vec2 delta = p - uDive.zw;
      float wake = saturate(length(uFlow.xy)*.007) * exp(-.024*length(delta+uFlow.xy*.23));
      vec2 vent = (p-uFlow.zw+vec2(0.,52.))/vec2(22.,57.);
      float steam = exp(-dot(vent,vent));
      vec2 offset = vec2(sin(.073*depth+1.5*t+drift),cos(p.x*.052+.96*t+drift)) * (.32+sun*.42);
      offset.x += sin(.27*depth+2.8*t+drift) * (2.8*steam + 2.6*surf);
      offset.y += sin(p.x*.071 + t*2.1) * surf * 1.8;
      offset += normalize(delta+vec2(.01)) * sin(length(delta)*.33-t*8.)*wake*1.8;
      vec3 rgb = texture(uSea,clamp(uv + offset/uView.zw,0.,1.)).rgb;
      if (depth < 1700.) {
        float shaft = p.x + depth*(.31 + .013*sin(.32*t)) + drift*4.;
        float bands = .49+.23*sin(shaft*.026 + .47*t) + .18*cos(shaft*.084 - .67*t) + .10*sin(shaft*.191 + drift);
        float path = 1.;
        for (int j=1; j<=12; j++) {
          float dy = float(j)*min(28.,max(0.,p.y)/12.);
          path *= 1.-.74*rock(p+vec2(.31,-1.)*dy);
        }
        float direct = path*sun*(1.-smoothstep(1230.,1700.,depth));
        float focus = lattice(p,t) * (.55+.45*drift);
        float shafts = pow(max(0.,bands),3.) * (.39+.1*sin(.57*t+shaft*.01));
        float glints = focus * (.14 + .53*rock(p) + .45*surf);
        vec3 scatter = vec3(1.,.99,.79) * (shafts + glints) * direct;
        rgb += scatter * (1.-rgb*.7);
        rgb *= 1.-vec3(.14,.065,.04)*sun*(1.-path);
        float crest = abs(depth - 1.9*sin(.053*p.x+t*1.77)-drift);
        rgb += vec3(.55,.84,.84) * exp(-.33*crest) * (.32+.22*drift);
      }
      if (uLamp.z > 0. && depth > 900. && dot(delta,uLamp.xy) > 0. && length(delta) < 1.22*uLamp.z) {
        float along = dot(delta,uLamp.xy);
        float crossBeam = dot(delta,vec2(-uLamp.y,uLamp.x));
        float spread = crossBeam / (max(0.,along)*.38 + 14.);
        float lobe = exp(-spread*spread) * smoothstep(0.,28.,along);
        float falloff = 1.-smoothstep(0.,1.22,length(delta)/uLamp.z);
        float pass = 1.;
        for (int j=1; j<=8; j++) pass *= 1.-.77*rock(uDive.zw+delta*float(j)/9.);
        float flicker = .8+.13*sin(14.*spread + t*.63)+.07*sin(29.*spread-t*.84);
        float shine = lobe*falloff*pass*smoothstep(900.,1900.,depth);
        rgb += vec3(.105,.22,.24) * shine * (flicker + .54*lattice(p,t));
      }
      // Fine backscatter in the wake. Avoid lifting the black level in boss rooms.
      rgb += vec3(.055,.124,.13)*(steam + .41*wake)*(.64+.36*drift);
      finalColor = vec4(rgb,1.);
    }`;

  const lamp = new Float32Array(3);
  const canvasOcean = window.createOcean;
  window.createOcean = (g, S) => {
    const fx = canvasOcean(g,S), begin = fx.begin, terrain = fx.terrain;
    const status = document.getElementById('renderer'), toggle = document.getElementById('gpu');
    let enabled = true, ready = false, failed = false, level = 0, time = 0, gpu;
    let verifyDraw = true;
    let renderer, sea, map, pixels, stage, world, dive, flow;
    function label() {
      const active = enabled && ready && level === 2;
      status.textContent = active ? 'PixiJS · WebGL' : 'Canvas · ' + (failed ? 'WebGL unavailable' : level !== 2 ? 'reduced effects' : enabled ? 'loading' : 'selected');
      toggle.textContent = 'Water · ' + (active ? 'PixiJS' : !ready || !enabled ? 'Canvas' : 'Canvas (High for GPU)');
      toggle.disabled = !ready || level !== 2;
    }
    toggle.onclick = () => { enabled = !enabled; label(); };
    function fallback(error) {
      ready = false; failed = true; label();
      console.warn('Using Canvas water', error.message);
    }
    async function start() {
      const P = window.PIXI;
      if (!P) throw Error('PixiJS unavailable');
      renderer = new P.WebGLRenderer();
      await renderer.init({ width: 2, height: 2, resolution: 1, antialias: false, backgroundAlpha: 1 });
      renderer.canvas.addEventListener('webglcontextlost', () => { ready = false; label(); });
      renderer.canvas.addEventListener('webglcontextrestored', () => { verifyDraw = true; ready = !failed; label(); });
      sea = new P.CanvasSource({resource:g.canvas, resolution:1});
      pixels = new Uint8Array(S.W*S.H*4).fill(255);
      map = new P.BufferImageSource({resource:pixels, width:S.W, height:S.H, format:'rgba8unorm', scaleMode:'linear'});
      world = new Float32Array(4); dive = new Float32Array(4); flow = new Float32Array(4);
      const shader = P.Shader.from({gl:{vertex,fragment}, resources:{
        uSea:sea, uRock:map,
        waterUniforms:{
          uLamp:{value:lamp,type:'vec3<f32>'},
          uView:{value:world,type:'vec4<f32>'}, uDive:{value:dive,type:'vec4<f32>'},
          uFlow:{value:flow,type:'vec4<f32>'}, uGrid:{value:new Float32Array([S.W,S.H,S.T]),type:'vec3<f32>'}
        }
      }});
      stage = new P.Container();
      stage.addChild(new P.Mesh({geometry:new P.MeshGeometry(),shader}));
      ready = true; label();
    }
    function render(s, cam, hw, hh, k, diving, base) {
      const w = g.canvas.width, h = g.canvas.height;
      if (!w || !h) return;
      if (w !== renderer.width || h !== renderer.height) {
        renderer.resize(w,h); sea.resize(w,h); verifyDraw = true;
      }
      const m = g.getTransform();
      world[0]=-m.e/k; world[1]=-m.f/k; world[2]=w/k; world[3]=h/k;
      dive[0]=time; dive[1]=base; dive[2]=s.p.x; dive[3]=s.p.y;
      flow[0]=diving?s.p.vx:0; flow[1]=diving?s.p.vy:0; flow[2]=flow[3]=-1e4;
      let best=Infinity;
      for(const v of s.vents) {
        const dist=(cam.x-v.x)**2+(cam.y-v.y)**2;
        if(v.cd<=0 && dist<best){ best=dist; flow[2]=v.x; flow[3]=v.y; }
      }
      const angle = diving ? window.DeepBean.look.aimA : 0;
      lamp[0]=Math.cos(angle); lamp[1]=Math.sin(angle); lamp[2]=diving && !s.lair ? s.light : 0;
      if (lamp[2] || (!base && cam.y-hh<1700)) {
        // Upload only after a visible change to terrain occupancy.
        let dirty = false;
        for (let i = 0; i < S.W * S.H; i++) {
          const occupied = s.g[i] ? 255 : 0;
          if (pixels[i * 4] !== occupied) { pixels[i * 4] = occupied; dirty = true; }
        }
        if (dirty) map.update();
      }
      sea.update();
      renderer.render(stage);
      // A failed program may report a GL error without throwing in Pixi.
      // Check only when initializing or rebuilding the drawing surface.
      if (verifyDraw) {
        verifyDraw = false;
        if (renderer.gl.getError() !== renderer.gl.NO_ERROR) throw Error('WebGL water pass unavailable');
      }
      g.save(); g.setTransform(1,0,0,1,0,0); g.drawImage(renderer.canvas,0,0); g.restore();
    }
    fx.begin = dt => {
      time += dt;
      const quality = begin(dt);
      if (quality !== level) { level = quality; label(); }
      if (quality === 2 && !gpu) gpu = start().catch(fallback);
      return quality;
    };
    fx.terrain = (s,cam,hw,hh,dt,k,diving,base) => {
      const active = enabled && ready && level === 2;
      terrain(s,cam,hw,hh,dt,k,diving,base,active);
      if (!active) return;
      try { render(s,cam,hw,hh,k,diving,base); } catch (error) { fallback(error); }
    };
    label();
    return fx;
  };
})();
