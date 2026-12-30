window.nativeFailure = error => {
  console.error(error);
  document.getElementById('renderer').textContent = 'WebGL unavailable';
  document.getElementById('unsupported').hidden = false;
};
// Stream the original procedural facets into Pixi meshes. Vertices are in
// target pixels, so render textures, sprites and stencil masks share one space.
class Facets extends PIXI.Geometry {
  constructor() {
    const buffer = new PIXI.Buffer({ data: new Float32Array(4096),
      usage: PIXI.BufferUsage.VERTEX | PIXI.BufferUsage.COPY_DST });
    super({ attributes: {
      aPosition: { buffer, format: 'float32x2', stride: 24, offset: 0 },
      aRGBA: { buffer, format: 'float32x4', stride: 24, offset: 8 }
    } });
    this.stream = buffer;
    this.data = buffer.data;
    this.used = 0;
  }
  get vertexCount() { return this.used / 6; }
  reserve(n) {
    if (this.used + n * 6 <= this.data.length) return;
    const next = new Float32Array(Math.max(this.used + n * 6, this.data.length * 2));
    next.set(this.data);
    this.data = next;
  }
  upload() { this.stream.setDataWithSize(this.data, this.used, true); }
}

const facetShader = {
  vertex: `
    in vec2 aPosition;
    in vec4 aRGBA;
    uniform mat3 uProjectionMatrix;
    out vec4 color;
    void main() {
      color = aRGBA;
      gl_Position = vec4((uProjectionMatrix * vec3(aPosition, 1.)).xy, 0., 1.);
    }`,
  fragment: `
    in vec4 color;
    void main() { gl_FragColor = color; }`
};

const palette = new Map();
function rgba(value) {
  let col = palette.get(value);
  if (!col) {
    const v = PIXI.Color.shared.setValue(value);
    col = [v.red, v.green, v.blue, v.alpha];
    if (palette.size >= 4096) palette.clear();
    palette.set(value, col);
  }
  return col;
}

class Ramp {
  constructor(x, y, dx, dy, radius) {
    Object.assign(this, { x, y, dx, dy, radius });
    this.stops = [];
  }
  addColorStop(at, color) { this.stops.push({ at, col: rgba(color) }); }
}

const stateKeys = ['a','b','c','d','e','f','globalAlpha','fillStyle','strokeStyle',
  'lineWidth','lineJoin','lineCap','dash','lineDashOffset','parent','globalCompositeOperation'];

class VectorBatch {
  constructor(renderer) {
    this.renderer = renderer;
    this.canvas = renderer.canvas;
    this.root = new PIXI.Container();
    this.shader = PIXI.Shader.from({ gl: facetShader, resources: {} });
    this.meshes = [];
    this.sprites = [];
    this.labels = [];
    this.masks = [];
    this.states = [];
    this.paths = [];
    this.circle = [];
    this.begin();
  }
  begin() {
    this.root.removeChildren();
    this.parent = this.root;
    this.layer = null;
    this.depth = this.mi = this.si = this.ti = this.ci = 0;
    this.originX = this.originY = 0;
    this.setTransform(1, 0, 0, 1, 0, 0);
    this.globalAlpha = this.lineWidth = 1;
    this.dash = null;
    this.lineCap = 'butt'; this.lineJoin = 'miter';
    this.lineDashOffset = 0;
    this.fillStyle = this.strokeStyle = '#000000';
    this.globalCompositeOperation = 'source-over';
    this.beginPath();
  }
  get blend() { return this.globalCompositeOperation === 'destination-out' ? 'erase' : 'normal'; }
  batch() {
    if (this.layer && this.layer.blendMode === this.blend) return this.layer.geometry;
    this.flush();
    const mesh = this.meshes[this.mi++] ??= new PIXI.Mesh({ geometry: new Facets(), shader: this.shader });
    mesh.blendMode = this.blend;
    mesh.geometry.used = 0;
    this.layer = mesh;
    return mesh.geometry;
  }
  flush() {
    if (!this.layer) return;
    const geom = this.layer.geometry;
    if (geom.used) {
      geom.upload();
      this.parent.addChild(this.layer);
    }
    this.layer = null;
  }
  add(object) { this.flush(); this.parent.addChild(object); }
  capture(target) {
    this.flush();
    this.renderer.render({ container: this.root, target, clear: true, clearColor: [0, 0, 0, 0] });
    this.root.removeChildren();
  }
  present() { this.capture(undefined); }
  save() {
    const state = this.states[this.depth++] ??= {};
    for (const k of stateKeys) state[k] = this[k];
  }
  restore() {
    if (!this.depth) return;
    const state = this.states[--this.depth];
    if (this.parent !== state.parent || this.globalCompositeOperation !== state.globalCompositeOperation) this.flush();
    for (const k of stateKeys) this[k] = state[k];
  }
  setTransform(a,b,c,d,e,f) {
    if (typeof a === 'object') ({a,b,c,d,e,f} = a);
    this.a = a; this.b = b; this.c = c; this.d = d;
    this.e = e + this.originX; this.f = f + this.originY;
  }
  getTransform() {
    const {a,b,c,d,e,f} = this;
    return {a,b,c,d,e,f};
  }
  translate(x,y) {
    this.e += x*this.a + y*this.c;
    this.f += x*this.b + y*this.d;
  }
  scale(x,y) { this.a *= x; this.b *= x; this.c *= y; this.d *= y; }
  rotate(angle) {
    const x = Math.cos(angle), y = Math.sin(angle), {a,b,c,d} = this;
    this.a = a*x + c*y; this.b = b*x + d*y;
    this.c = c*x - a*y; this.d = d*x - b*y;
  }
  place(obj, x, y, sx, sy) {
    const m = this.matrix ??= new PIXI.Matrix();
    obj.setFromMatrix(m.set(this.a*sx, this.b*sx, this.c*sy, this.d*sy,
      x*this.a + y*this.c + this.e, x*this.b + y*this.d + this.f));
    obj.alpha = Math.max(0, Math.min(1, this.globalAlpha));
    obj.blendMode = this.blend;
    this.add(obj);
  }
  drawImage(texture, x, y, w = texture.width, h = texture.height) {
    const sp = this.sprites[this.si++] ??= new PIXI.Sprite();
    sp.texture = texture;
    this.place(sp, x, y, w / texture.width, h / texture.height);
  }
  strokeText() { /* All labels are outlined. Pixi combines fill and stroke in one Text. */ }
  fillText(text, x, y) {
    const label = this.labels[this.ti++] ??= new PIXI.Text({ text: '', resolution: 2, anchor: { x: 0.5, y: 0.8 } });
    const key = this.font + this.fillStyle + this.strokeStyle + this.lineWidth;
    if (label.facetStyle !== key) {
      label.facetStyle = key;
      label.style = { fontFamily: 'Lilita One', fontSize: parseFloat(this.font),
        fill: this.fillStyle, stroke: { color: this.strokeStyle, width: this.lineWidth, join: 'round' } };
    }
    label.text = text;
    this.place(label, x, y, 1, 1);
  }
  clip(rule) {
    this.flush();
    const mask = this.masks[this.ci++] ??= { shape: new PIXI.Graphics(), group: new PIXI.Container() };
    const {shape,group} = mask;
    group.removeChildren();
    shape.clear();
    for (let i = 0; i < this.count; i++) {
      shape.poly(this.paths[i].slice());
      if (i && rule === 'evenodd') shape.cut(); else shape.fill(0xffffff);
    }
    this.parent.addChild(shape, group);
    group.mask = shape;
    this.parent = group;
  }
  beginPath() { this.count = 0; this.path = null; }
  moveTo(x,y) {
    this.path = this.paths[this.count++] ??= [];
    this.path.length = 0;
    this.lineTo(x,y);
  }
  lineTo(x,y) {
    if (!this.path) return this.moveTo(x,y);
    this.path.push(this.a*x + this.c*y + this.e, this.b*x + this.d*y + this.f);
  }
  closePath() {
    const p = this.path;
    if (p?.length) p.push(p[0], p[1]);
    this.path = null;
  }
  rect(x,y,w,h) {
    this.moveTo(x,y); this.lineTo(x+w,y); this.lineTo(x+w,y+h); this.lineTo(x,y+h);
    this.closePath();
  }
  arc(x,y,r,start,end) { this.ellipse(x,y,r,r,0,start,end); }
  ellipse(x,y,rx,ry,rotation,start,end) {
    const span = Math.min(2*Math.PI, end-start);
    const size = Math.max(rx,ry) * Math.hypot(this.a,this.b);
    const u = Math.cos(rotation), v = Math.sin(rotation);
    const n = Math.max(6, Math.min(96, Math.ceil(span * Math.sqrt(size + 1))));
    for (let i=0; i<=n; i++) {
      const t = start + span*i/n;
      const X = rx*Math.cos(t), Y = ry*Math.sin(t);
      this.lineTo(x + X*u - Y*v, y + X*v + Y*u);
    }
  }
  quadraticCurveTo(x1,y1,x,y) {
    const p = this.path, a = p.at(-2), b = p.at(-1);
    const u = this.a*x1 + this.c*y1 + this.e, v = this.b*x1 + this.d*y1 + this.f;
    const X = this.a*x + this.c*y + this.e, Y = this.b*x + this.d*y + this.f;
    for (let j=1; j<=12; j++) {
      const t=j/12, k=1-t;
      p.push(k*k*a+2*t*k*u+t*t*X, k*k*b+2*t*k*v+t*t*Y);
    }
  }
  bezierCurveTo(x1,y1,x2,y2,x,y) {
    const p = this.path, a = p.at(-2), b = p.at(-1);
    for (let j=1; j<=18; j++) {
      const t=j/18, k=1-t;
      const X=3*k*k*t*x1+3*k*t*t*x2+t*t*t*x, Y=3*k*k*t*y1+3*k*t*t*y2+t*t*t*y;
      p.push(k*k*k*(a-this.e)+this.a*X+this.c*Y+this.e, k*k*k*(b-this.f)+this.b*X+this.d*Y+this.f);
    }
  }
  transform(a,b,c,d,e,f) {
    const m=this.getTransform();
    this.translate(e,f);
    this.a=m.a*a+m.c*b; this.b=m.b*a+m.d*b;
    this.c=m.a*c+m.c*d; this.d=m.b*c+m.d*d;
  }
  // Only vertical ramps and concentric vignettes are used in the art.
  createLinearGradient(x,y,x1,y1) {
    return new Ramp(this.e+this.a*x+this.c*y, this.f+this.b*x+this.d*y, 0, this.d*(y1-y), null);
  }
  createRadialGradient(x,y,r,x1,y1,r1) {
    return new Ramp(this.e+x*this.a, this.f+y*this.d, 0, r1*this.a, r*this.a);
  }
  vertex(geom, x, y, color) {
    let r,g,b,a;
    if (color instanceof Ramp) {
      const t = color.radius == null ? (y-color.y)/color.dy :
        (Math.hypot(x-color.x,y-color.y)-color.radius)/(color.dy-color.radius);
      const s=color.stops;
      let i=1;
      while (i+1<s.length && s[i].at<t) i++;
      const u=s[i-1], v=s[i], k=Math.min(1,Math.max(0,(t-u.at)/(v.at-u.at)));
      r=u.col[0]+(v.col[0]-u.col[0])*k; g=u.col[1]+(v.col[1]-u.col[1])*k;
      b=u.col[2]+(v.col[2]-u.col[2])*k; a=u.col[3]+(v.col[3]-u.col[3])*k;
    } else {
      r=color[0]; g=color[1]; b=color[2]; a=color[3];
    }
    const data=geom.data, n=geom.used;
    a*=Math.min(1, Math.max(0, this.globalAlpha));
    data[n]=x; data[n+1]=y; data[n+2]=r*a; data[n+3]=g*a; data[n+4]=b*a; data[n+5]=a;
    geom.used+=6;
  }
  face(p, color, holes) {
    let len = p.length;
    if (!holes && p[0]===p[len-2] && p[1]===p[len-1]) len-=2;
    if (len<6 || this.globalAlpha<=0) return;
    const geom = this.batch(), col = color instanceof Ramp ? color : rgba(color);
    if (len===6) {
      geom.reserve(3);
      for (let i=0; i<6; i+=2) this.vertex(geom,p[i],p[i+1],col);
      return;
    }
    if (len===8 && !holes) {
      const ax=p[4]-p[0], ay=p[5]-p[1], bx=p[6]-p[2], by=p[7]-p[3];
      const d=ax*by-ay*bx, u=(p[2]-p[0])*by-(p[3]-p[1])*bx;
      const v=(p[2]-p[0])*ay-(p[3]-p[1])*ax;
      if (u*(d-u)>=0 && v*(d-v)>=0 && d!==0) {
        this.quad(geom,p[0],p[1],p[2],p[3],p[4],p[5],p[6],p[7],col);
        return;
      }
    }
    const indices=PIXI.earcut(p,holes);
    geom.reserve(indices.length);
    for (let i=0; i<indices.length; i++) {
      const j=indices[i]*2;
      this.vertex(geom,p[j],p[j+1],col);
    }
  }
  // Eyes, bubbles and luminous spots are convex. Reuse unit circles instead
  // of running a general polygon triangulator for each of them.
  disc(x,y,r,color) {
    if (r<=0 || this.globalAlpha<=0) return;
    const n=Math.max(8, Math.min(80, Math.ceil(5*Math.sqrt(r*Math.hypot(this.a,this.b)))));
    if (!this.circle[n]) {
      const p=this.circle[n]=new Float32Array(n*2);
      for (let i=0; i<n; i++) {
        p[i*2]=Math.cos(i*2*Math.PI/n); p[i*2+1]=Math.sin(i*2*Math.PI/n);
      }
    }
    const unit=this.circle[n], geom=this.batch(), col=rgba(color);
    geom.reserve((n-2)*3);
    const X=this.a*x+this.c*y+this.e, Y=this.b*x+this.d*y+this.f;
    const ax=X+this.a*r, ay=Y+this.b*r;
    let bx=ax, by=ay;
    for(let i=2; i<unit.length; i+=2) {
      const cx=X+(this.a*unit[i]+this.c*unit[i+1])*r;
      const cy=Y+(this.b*unit[i]+this.d*unit[i+1])*r;
      if(i>2) {
        this.vertex(geom,ax,ay,col); this.vertex(geom,bx,by,col); this.vertex(geom,cx,cy,col);
      }
      bx=cx; by=cy;
    }
  }
  polygon(p,color) {
    for (let i=0; i<p.length; i+=2) {
      const x=p[i], y=p[i+1];
      p[i]=this.a*x+this.c*y+this.e;
      p[i+1]=this.b*x+this.d*y+this.f;
    }
    this.face(p,color);
  }
  fill(rule) {
    if (rule==='evenodd' && this.count===2) {
      const p=this.paths[0];
      this.face(p.concat(this.paths[1]),this.fillStyle,[p.length/2]);
    } else for(let i=0; i<this.count; i++) this.face(this.paths[i],this.fillStyle);
  }
  quad(geom,x0,y0,x1,y1,x2,y2,x3,y3,col) {
    geom.reserve(6);
    this.vertex(geom,x0,y0,col); this.vertex(geom,x1,y1,col); this.vertex(geom,x2,y2,col);
    this.vertex(geom,x0,y0,col); this.vertex(geom,x2,y2,col); this.vertex(geom,x3,y3,col);
  }
  fillRect(x,y,w,h) {
    const geom=this.batch(), color=this.fillStyle;
    if (color instanceof Ramp && color.radius != null) {
      // A ring fan covers the viewport, with two extra rings at the stops.
      const cx=color.x, cy=color.y;
      let r=0;
      for (const R of [color.radius,color.dy,Math.max(w*this.a,h*this.d)*3]) {
        for (let i=0; i<64; i++) {
          const a=i*Math.PI/32, b=a+Math.PI/32;
          const u=Math.cos(a), v=Math.sin(a), U=Math.cos(b), V=Math.sin(b);
          this.quad(geom,cx+r*u,cy+r*v,cx+R*u,cy+R*v,cx+R*U,cy+R*V,cx+r*U,cy+r*V,color);
        }
        r=R;
      }
      return;
    }
    const col=color instanceof Ramp ? color : rgba(color);
    const X=this.a*x+this.c*y+this.e, Y=this.b*x+this.d*y+this.f;
    const u=w*this.a, v=w*this.b, U=h*this.c, V=h*this.d;
    let t=0;
    do {
      const k=color instanceof Ramp && color.stops.length===3 && t===0 ? color.stops[1].at : 1;
      this.quad(geom,X+t*U,Y+t*V,X+u+t*U,Y+v+t*V,X+u+k*U,Y+v+k*V,X+k*U,Y+k*V,col);
      t=k;
    } while (t<1);
  }
  cap(geom,x,y,u,v,r,col) {
    let ax=x-v*r, ay=y+u*r;
    geom.reserve(18);
    for (let i=1; i<=6; i++) {
      const a=i*Math.PI/6, k=r*Math.cos(a), l=r*Math.sin(a);
      const bx=x-v*k+u*l, by=y+u*k+v*l;
      this.vertex(geom,x,y,col); this.vertex(geom,ax,ay,col); this.vertex(geom,bx,by,col);
      ax=bx; ay=by;
    }
  }
  setLineDash(pair) { this.dash=pair.length ? pair : null; }
  stroke() {
    const geom=this.batch(), col=rgba(this.strokeStyle), scale=Math.hypot(this.a,this.b);
    if (!scale) return;
    const r=this.lineWidth*scale/2;
    const step=this.dash ? scale*(this.dash[0]+this.dash[1]) : 0;
    for(let i=0; i<this.count; i++) {
      const p=this.paths[i];
      let offset=this.lineDashOffset*scale;
      for(let j=2; j<p.length; j+=2) {
        const x=p[j-2], y=p[j-1], dx=p[j]-x, dy=p[j+1]-y, l=Math.hypot(dx,dy);
        if (l<0.001) continue;
        const u=dx/l, v=dy/l, rx=-r*v, ry=r*u;
        const start=step ? -((offset%step+step)%step) : 0;
        for(let at=start; at<l; at+=step || l) {
          const from=Math.max(0,at), to=step ? Math.min(l,at+scale*this.dash[0]) : l;
          if (to<=from) continue;
          const X=x+from*u, Y=y+from*v, A=x+to*u, B=y+to*v;
          if (this.lineCap==='round' && r>=1.2) {
            this.cap(geom,X,Y,-u,-v,r,col);
            this.cap(geom,A,B,u,v,r,col);
          }
          this.quad(geom,X+rx,Y+ry,A+rx,B+ry,A-rx,B-ry,X-rx,Y-ry,col);
        }
        offset+=l;
      }
    }
  }
}

async function startRenderer(canvas) {
  const renderer = new PIXI.WebGLRenderer();
  await renderer.init({ canvas, width: 1, height: 1, resolution: 1,
    antialias: true, backgroundAlpha: 1, preference: 'webgl', preferWebGLVersion: 2 });
  if (renderer.context.webGLVersion !== 2) throw new Error('WebGL 2 required');
  document.getElementById('renderer').textContent = 'PixiJS · WebGL 2';
  return new VectorBatch(renderer);
}
