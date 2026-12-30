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
    uniform float uEntry;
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
      // Expanding fronts at the entry point, anchored to the boat as the camera follows the diver.
      float foam = 0.;
      if (uEntry >= 0. && uEntry < 1.65 && depth < 300.) {
        vec2 fromBoat = vec2(p.x - uGrid.x*uGrid.z*.5,depth*1.38);
        float radius = length(fromBoat);
        float d = radius - 185.*uEntry + 32.*uEntry*uEntry + drift*2.;
        float wave = exp(-abs(d)*.13) + .52*exp(-abs(d+18.)*.19);
        foam = wave * (1.-smoothstep(.1,1.65,uEntry));
        offset += fromBoat/max(radius,1.) * foam * 7.;
      }
      vec3 rgb = texture(uSea,clamp(uv + offset/uView.zw,0.,1.)).rgb;
      if (depth < 1700.) {
        rgb += vec3(.44,.76,.8) * foam * (.45+.29*drift);
        // Broken path of sunlight across the waves, aligned with the polygonal sun.
        float shimmer = (uv.x - .9) * uView.z + 19.*sin(depth*.74+t*2.6) + drift*12.;
        float sparkle = pow(max(0.,sin(.57*depth+1.9*t+sin(.11*p.x-t))),8.);
        rgb += vec3(1.,.82,.44)*sparkle*exp(-.024*abs(shimmer)-.022*abs(depth))*.74;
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

  // A distant whale shark and its escorts, drawn before the sun shafts and terrain.
  // The tail sweep travels down the narrowing body. Phase offsets lag towards the tips.
  function passage(g, cam, hw, hh, t, centre) {
    const y = 70 + Math.max(0,cam.y) * .49 + 6 * Math.sin(t * .57);
    const span = Math.max(hw, 420), distance = span * 2 + 510;
    const start = Math.min(240, hw * .53);
    const x = cam.x + (centre - cam.x) * .5 + (t * 54 + distance / 2 - start) % distance - distance / 2;
    if (Math.abs(cam.y - y) > hh + 84 || Math.abs(cam.x - x) > hw + 230) return;
    const beat = t * 1.95, stroke = Math.sin(beat), tip = Math.sin(beat - .78);
    const tail = -126 + 14 * stroke, lift = 3 + 8 * stroke;
    g.save(); g.translate(x,y); g.rotate(.044 * Math.cos(t * .57));
    const size = Math.min(1.04, .53 + hw / 900, hh / 250);
    g.scale(size,size);
    // Keep the palette close to the water so the silhouette reads as distant.
    const ink = '#207f97', blue = '#258ca2', shade = '#176d87', pale = '#65bfc1';
    const poly = Art.poly;
    Art.use(g);
    g.globalAlpha = .72;
    poly(ink, tail+8,lift, tail-9,lift-6, tail-39+tip*11,lift-55, tail-36,lift-18, tail-22,lift, tail-42+tip*8,lift+33, tail-13,lift+14);
    poly(shade, tail-22,lift, tail-42+tip*8,lift+33, tail-13,lift+14, tail+5,lift);
    poly(blue, tail-9,lift-6, tail-39+tip*11,lift-55, tail-25,lift-15);
    poly(ink, -49,-12, -42,-21, -38,-49+stroke*2, -26,-41, -6,-16);
    poly(blue, -42,-21, -38,-49+stroke*2, -30,-28, -6,-16);
    poly(ink, -98,lift-3, -91,lift-19, -76,lift-6);
    poly(ink, -84,8, -101,21, -96,8);
    poly(ink, tail-7,lift-4, -57,-13, 1,-25, 61,-24, 93,-16, 110,-5, 106,8, 74,20, 16,24, -36,15, -83,8+lift*.45, tail-7,lift+5);
    poly(blue, tail-6,lift-3, -57,-13, 1,-25, 61,-24, 93,-16, 110,-5, 58,-12, -8,-12);
    poly(shade, -78,0, -20,-7, 53,-5, 106,5, 38,17, -16,12);
    poly(pale, -61,7, 22,13, 82,12, 108,3, 106,8, 74,20, 16,24);
    poly(blue, -60,10, -76,27, -44,14);
    const fin = 12 * Math.sin(beat*.71 - .6);
    poly(ink, 14,6, -26,28+fin*.5, -49,52+fin, -19,44+fin, 33,12);
    poly(shade, 14,6, -26,28+fin*.5, -49,52+fin, -7,27+fin*.6);
    g.fillStyle = '#b5faf0'; g.globalAlpha = .48; g.beginPath();
    for (let i = 0; i < 18; i++) {
      const X = 83 - i * 9, radius = 1.55 - i * .037;
      for (let j = 0; j < (i > 13 ? 2 : 3); j++) {
        const Y = (j * 8 - 14 + Math.sin(i*.51 + j)*2) * (i > 10 ? .66 : 1) + (i > 10 ? lift*.33 : 0);
        const px = X + j * 2;
        g.moveTo(px + radius,Y); g.arc(px,Y,radius,0,7);
      }
    }
    g.fill();
    g.globalAlpha = .65; g.fillStyle = shade;
    for (let i=0;i<4;i++) g.fillRect(35+i*4,-4+i,1.5,11-i);
    g.beginPath(); g.arc(97,-4,2.3,0,7); g.fill();
    // The smaller fish match its pace with a quicker tail beat.
    for (let i = 0; i < 6; i++) {
      const X = -87 + i*22 + Math.sin(t*1.42+i)*6, Y = 32 + i%2*9 + Math.cos(t*1.7+i)*4 + (i>1 ? 18 : 0);
      const w = Math.sin(t*10+i)*2;
      poly(shade, X+8,Y, X,Y-2, X-6,Y, X-10,Y-3+w, X-10,Y+3+w, X-6,Y, X,Y+2);
    }
    g.restore();
  }

  const lamp = new Float32Array(3);
  const canvasOcean = window.createOcean;
  window.createOcean = (g, S) => {
    const fx = canvasOcean(g,S), begin = fx.begin, water = fx.water, terrain = fx.terrain;
    const status = document.getElementById('renderer'), toggle = document.getElementById('gpu');
    let enabled = true, ready = false, failed = false, level = 0, time = 0, gpu;
    let verifyDraw = true;
    let renderer, sea, map, pixels, stage, world, dive, flow, uniforms;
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
          uEntry:{value:-1,type:'f32'},
          uLamp:{value:lamp,type:'vec3<f32>'},
          uView:{value:world,type:'vec4<f32>'}, uDive:{value:dive,type:'vec4<f32>'},
          uFlow:{value:flow,type:'vec4<f32>'}, uGrid:{value:new Float32Array([S.W,S.H,S.T]),type:'vec3<f32>'}
        }
      }});
      uniforms = shader.resources.waterUniforms.uniforms;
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
      uniforms.uEntry =
        !base && !s.bell && (diving || window.DeepBean.mode === 'pause') ? s.t : -1;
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
    fx.water = (s,cam,hw,hh,dt,base,fight) => {
      if (enabled && ready && level === 2 && !base && !fight && !s.lair && cam.y-hh < 600) {
        passage(g, cam, hw, hh, time, S.W * S.T / 2);
      }
      water(s,cam,hw,hh,dt,base,fight);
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
