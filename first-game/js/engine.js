// Renderer and the picture after it: reflections, bloom, moon shafts, grading. Watches its own speed and adapts.
import * as THREE from 'three';

const quadGeo = new THREE.BufferGeometry();
quadGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
quadGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
const VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
export const pass = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 v;\n' + fs, uniforms, depthTest: false, depthWrite: false });

export class Engine {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: true });
    this.r.outputColorSpace = THREE.LinearSRGBColorSpace; this.r.toneMapping = THREE.NoToneMapping;
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.info.autoReset = false;
    this.r.setPixelRatio(1);
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 400);
    this.mirrorCam = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 400);
    this.qs = new THREE.Scene(); this.qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(quadGeo); this.quad.frustumCulled = false; this.qs.add(this.quad);
    this.scale = 0.85; this.maxScale = 1; this.quality = 'auto'; this.reflect = true; this.ft = 16; this.slow = 0; this.fast = 0;
    const ht = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.main = new THREE.WebGLRenderTarget(4, 4, { ...ht, samples: 4, depthBuffer: true });
    this.mir = new THREE.WebGLRenderTarget(4, 4, { ...ht, depthBuffer: true, generateMipmaps: false });
    this.bl = []; for (let i = 0; i < 6; i++) this.bl.push(new THREE.WebGLRenderTarget(4, 4, { ...ht, depthBuffer: false }));
    this.up = []; for (let i = 0; i < 5; i++) this.up.push(new THREE.WebGLRenderTarget(4, 4, { ...ht, depthBuffer: false }));
    this.ray = new THREE.WebGLRenderTarget(4, 4, { ...ht, depthBuffer: false });
    this.reflectMatrix = { value: new THREE.Matrix4() };
    this.mDown = pass(`uniform sampler2D t;uniform vec2 px;uniform float first;void main(){
      vec3 a=texture2D(t,v+px*vec2(-1,-1)).rgb,b=texture2D(t,v+px*vec2(1,-1)).rgb,c=texture2D(t,v+px*vec2(-1,1)).rgb,d=texture2D(t,v+px*vec2(1,1)).rgb,e=texture2D(t,v).rgb;
      if(first>.5){ a/=1.+max(a.r,max(a.g,a.b))*.25;b/=1.+max(b.r,max(b.g,b.b))*.25;c/=1.+max(c.r,max(c.g,c.b))*.25;d/=1.+max(d.r,max(d.g,d.b))*.25;e/=1.+max(e.r,max(e.g,e.b))*.25; }
      vec3 s=(a+b+c+d)*.2+e*.2; if(first>.5){float l=max(s.r,max(s.g,s.b));s*=smoothstep(.55,1.5,l);} gl_FragColor=vec4(min(s,vec3(40.)),1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.mUp = pass(`uniform sampler2D t,b;uniform vec2 px;uniform float k;void main(){vec3 s=texture2D(t,v).rgb*.25;
      s+=(texture2D(t,v+px*vec2(1,0)).rgb+texture2D(t,v-px*vec2(1,0)).rgb+texture2D(t,v+px*vec2(0,1)).rgb+texture2D(t,v-px*vec2(0,1)).rgb)*.125;
      s+=(texture2D(t,v+px).rgb+texture2D(t,v-px).rgb+texture2D(t,v+px*vec2(1,-1)).rgb+texture2D(t,v+px*vec2(-1,1)).rgb)*.0625;
      gl_FragColor=vec4(texture2D(b,v).rgb+s*k,1.);}`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 0.9 } });
    this.mRay = pass(`uniform sampler2D t;uniform vec2 c;uniform float on;float n(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
      void main(){vec3 s=vec3(0.);vec2 d=(c-v)/22.;vec2 p=v+d*n(gl_FragCoord.xy);float w=1.;for(int i=0;i<22;i++){s+=texture2D(t,p).rgb*w;w*=.93;p+=d;}
      gl_FragColor=vec4(s/11.*on,1.);}`, { t: { value: null }, c: { value: new THREE.Vector2() }, on: { value: 0 } });
    this.fin = pass(`uniform sampler2D t,b,g;uniform float time,hurt,flash,ph,dawn,fade,ca,rb,sat,letter;uniform vec2 res;uniform vec3 tint,fcol;
      float n(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
      void main(){ vec2 q=v-.5; float r2=dot(q,q); vec3 c;
        float k=ca*(.15+r2*2.);
        if(rb>.002){ c=vec3(0.); float jt=n(v*res+fract(time)*37.);for(int i=0;i<10;i++){float f=1.-rb*(float(i)+jt)*.014; c+=texture2D(t,.5+q*f).rgb;} c/=10.; }
        else c=vec3(texture2D(t,v-q*k).r,texture2D(t,v).g,texture2D(t,v+q*k).b);
        // a touch of sharpening so lower render scales stay crisp
        vec2 px=1./res; vec3 bl=(texture2D(t,v+vec2(px.x,0.)).rgb+texture2D(t,v-vec2(px.x,0.)).rgb+texture2D(t,v+vec2(0.,px.y)).rgb+texture2D(t,v-vec2(0.,px.y)).rgb)*.25;
        c=max(c+clamp(c-bl,-.12,.12)*.55,0.);
        c+=texture2D(b,v).rgb*.11; c+=texture2D(g,v).rgb*tint*.20;
        c*=mix(vec3(1.),vec3(1.12,.96,.90),dawn);
        c*=mix(.86,.76,ph); c=aces(c);
        float l=dot(c,vec3(.3,.59,.11));
        vec3 sh=mix(vec3(.92,.98,1.10),vec3(1.06,.93,.98),ph); vec3 hi=mix(vec3(1.04,1.01,.95),vec3(1.05,.98,.95),ph);
        c*=mix(sh,hi,smoothstep(0.,.65,l)); c=mix(vec3(l),c,sat*1.08);
        c=mix(c,c*c*(3.-2.*c),.55);
        c*=1.-r2*mix(.85,1.15,ph); c=mix(c,vec3(.42,.02,.04)*(l+.25),hurt*smoothstep(.06,.55,r2));
        c+=flash*fcol; c+=(n(v*res+fract(time)*61.)-.5)*.013; c*=fade;
        c*=step(letter,v.y)*step(letter,1.-v.y);
        gl_FragColor=vec4(pow(max(c,0.),vec3(1./2.2)),1.);}`, {
      t: { value: null }, b: { value: null }, g: { value: null }, time: { value: 0 }, hurt: { value: 0 }, flash: { value: 0 }, fcol: { value: new THREE.Color(1, 1, 1) }, ph: { value: 0 }, dawn: { value: 0 }, fade: { value: 0 }, ca: { value: 0.004 }, rb: { value: 0 }, sat: { value: 1 }, letter: { value: 0 }, res: { value: new THREE.Vector2(1920, 1080) }, tint: { value: new THREE.Color(0.7, 0.85, 1.2) } });
    this.u = this.fin.uniforms; this.moonDir = new THREE.Vector3(0, 0.3, -1); this.noMirror = []; this.floorY = 0;
    addEventListener('resize', () => this.resize()); this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.applyScale();
  }
  applyScale() {
    const cap = Math.min(1, 1920 / innerWidth), w = Math.max(320, Math.round(innerWidth * this.scale * cap)), h = Math.max(180, Math.round(innerHeight * this.scale * cap));
    if (this.main.width === w && this.main.height === h) return;
    this.main.setSize(w, h); this.mir.setSize(Math.round(w * 0.42), Math.round(h * 0.42));
    let a = w, b = h; for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.bl[i].setSize(a, b); if (i < 5) this.up[i].setSize(a, b); }
    this.ray.setSize(w >> 2, h >> 2); this.u.res.value.set(w, h);
  }
  watch(dt) { // keep it smooth on whatever this runs on
    this.ft += (dt * 1000 - this.ft) * 0.06;
    if (this.quality !== 'auto' || document.hidden) return;
    if (this.ft > 19.5) { this.slow += dt; this.fast = 0; } else if (this.ft < 17.4) { this.fast += dt; this.slow = 0; } else { this.slow = 0; this.fast = 0; }
    if (this.slow > 0.7) { this.slow = 0; if (this.scale > 0.5) { this.scale = Math.max(0.5, this.scale - 0.09); this.maxScale = Math.max(0.5, this.scale + 0.02); this.applyScale(); } else if (this.reflect) this.reflect = false; }
    if (this.fast > 4 && this.scale < this.maxScale) { this.fast = 0; this.scale = Math.min(this.maxScale, this.scale + 0.05); this.applyScale(); }
  }
  setQuality(q) { this.quality = q; if (q === 'high') { this.scale = 1; this.reflect = true; } if (q === 'low') { this.scale = 0.55; this.reflect = false; } if (q === 'auto') { this.maxScale = 1; this.reflect = true; } this.applyScale(); }
  draw(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.qs, this.qc); }
  render(time) {
    const { r, scene, cam } = this; r.info.reset();
    cam.updateMatrixWorld();
    if (this.reflect) {
      const m = this.mirrorCam; m.fov = cam.fov; m.aspect = cam.aspect; m.near = cam.near; m.far = cam.far; m.updateProjectionMatrix();
      const p = cam.getWorldPosition(new THREE.Vector3()), f = cam.getWorldDirection(new THREE.Vector3());
      m.position.set(p.x, 2 * this.floorY - p.y, p.z); m.up.set(0, 1, 0); m.lookAt(p.x + f.x, 2 * this.floorY - p.y - f.y, p.z + f.z);
      m.updateMatrixWorld();
      // stop things under the floor from being mirrored
      const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.floorY + 0.02).applyMatrix4(m.matrixWorldInverse), P = m.projectionMatrix, q = new THREE.Vector4();
      q.x = (Math.sign(pl.normal.x) + P.elements[8]) / P.elements[0]; q.y = (Math.sign(pl.normal.y) + P.elements[9]) / P.elements[5]; q.z = -1; q.w = (1 + P.elements[10]) / P.elements[14];
      const cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant); cp.multiplyScalar(2 / cp.dot(q));
      P.elements[2] = cp.x; P.elements[6] = cp.y; P.elements[10] = cp.z + 1; P.elements[14] = cp.w;
      this.reflectMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(P).multiply(m.matrixWorldInverse);
      const vis = this.noMirror.map(o => o.visible); this.noMirror.forEach(o => { o.visible = false; });
      const au = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.mir); r.clear(); r.render(scene, m); r.shadowMap.autoUpdate = au; r.shadowMap.needsUpdate = true;
      this.noMirror.forEach((o, i) => { o.visible = vis[i]; });
    }
    r.setRenderTarget(this.main); r.clear(); r.render(scene, cam);
    let src = this.main;
    for (let i = 0; i < 6; i++) { const u = this.mDown.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.first.value = i ? 0 : 1; this.draw(this.mDown, this.bl[i]); src = this.bl[i]; }
    let t = this.bl[5];
    for (let i = 4; i >= 0; i--) { const u = this.mUp.uniforms; u.t.value = t.texture; u.b.value = this.bl[i].texture; u.px.value.set(1 / t.width, 1 / t.height); this.draw(this.mUp, this.up[i]); t = this.up[i]; }
    const mp = this.moonDir.clone().multiplyScalar(300).add(cam.position).project(cam), ru = this.mRay.uniforms, off = Math.max(Math.abs(mp.x), Math.abs(mp.y));
    ru.t.value = this.bl[2].texture; ru.c.value.set(mp.x * 0.5 + 0.5, mp.y * 0.5 + 0.5); ru.on.value = mp.z < 1 ? Math.max(0, 1 - Math.max(0, off - 0.8) / 0.9) : 0; this.draw(this.mRay, this.ray);
    this.u.t.value = this.main.texture; this.u.b.value = this.up[0].texture; this.u.g.value = this.ray.texture; this.u.time.value = time; this.draw(this.fin, null);
  }
}
