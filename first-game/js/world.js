// The place: a ring of standing teeth under a huge moon. Later the upper jaw comes down.
import * as THREE from 'three';
import { sculpt, surface, toothGeo, shared, NOISE, M4, mergeGeos, noise3 } from './sculpt.js';
import { pass } from './engine.js';

export const ARENA = 13.7; // how far from the middle anyone can walk
const rnd = (a, b) => a + Math.random() * (b - a);
const seeded = s => () => { s = Math.imul(s ^ (s >>> 15), 1 | s); s ^= s + Math.imul(s ^ (s >>> 7), 61 | s); return ((s ^ (s >>> 14)) >>> 0) / 4294967296; };

export class World {
  constructor(eng) {
    this.eng = eng; const sc = eng.scene, R = seeded(77); this.uSplash = { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -99, 0)) }; this.si = 0;
    this.moon = new THREE.Vector3(0.10, 0.335, -1).normalize(); eng.moonDir.copy(this.moon);
    sc.fog = new THREE.FogExp2(0x1b2846, 0.0125);
    this.sun = new THREE.DirectionalLight(0xbfd2ff, 2.7); this.sunDir = new THREE.Vector3(0.42, 0.95, -0.72).normalize();
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); const c = this.sun.shadow.camera; c.left = -13; c.right = 13; c.top = 13; c.bottom = -13; c.near = 1; c.far = 60; this.sun.shadow.bias = -0.0009; this.sun.shadow.normalBias = 0.055; this.sun.shadow.radius = 2.5;
    sc.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0x5d7fc4, 0x3a3140, 1.15); sc.add(this.hemi);
    this.glow = new THREE.PointLight(0xffd9a0, 0, 16, 1.6); this.flash = new THREE.PointLight(0xffffff, 0, 18, 1.6); sc.add(this.glow, this.flash);
    this.sky(sc); this.floor(sc); this.teeth(sc, R); this.far(sc, R); this.candles(sc, R); this.air(sc, R);
    this.env();
  }
  env() { // light for the metal to mirror: a dark room with a moon and one warm lamp
    const s = new THREE.Scene(), B = (c, x, y, z, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), new THREE.ShaderMaterial({ side: 1, vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;void main(){float h=normalize(p).y;gl_FragColor=vec4(mix(vec3(.10,.09,.12),mix(vec3(.16,.24,.42),vec3(.03,.05,.13),smoothstep(0.,.8,h)),smoothstep(-.15,.1,h)),1.);}' })));
    B(new THREE.Color(14, 17, 24), 4, 9, -20, 9, 9); B(new THREE.Color(3.2, 4, 7), -18, 7, 6, 3, 14); B(new THREE.Color(5, 2.6, 1.1), 15, -1, 14, 8, 4); B(new THREE.Color(2.4, 3, 5), 16, 9, -4, 2, 12);
    const g = new THREE.PMREMGenerator(this.eng.r); this.eng.scene.environment = g.fromScene(s, 0.02).texture; this.eng.scene.environmentIntensity = 0.55;
  }
  sky(sc) {
    this.skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { ...shared, moon: { value: this.moon } },
      vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
      fragmentShader: `varying vec3 d;uniform vec3 moon;uniform float uTime,uPhase,uDawn;${NOISE}
      float fb(vec3 p){return vn(p)*.5+vn(p*2.1)*.28+vn(p*4.3)*.15+vn(p*9.)*.07;}
      void main(){vec3 r=normalize(d);float h=max(r.y,0.);float md=dot(r,moon);
        vec3 lo=mix(vec3(.105,.165,.32),vec3(.19,.016,.034),uPhase),hi=mix(vec3(.012,.02,.062),vec3(.016,.002,.010),uPhase);
        lo=mix(lo,vec3(1.1,.52,.30),uDawn);hi=mix(hi,vec3(.20,.24,.46),uDawn);
        vec3 c=mix(lo,hi,pow(smoothstep(-.02,.75,h),.65));
        float st=pow(vn(r*170.),22.)*3.5*smoothstep(.05,.4,h);c+=st*(1.-uDawn);
        vec3 mc=mix(vec3(1.,1.02,1.08),vec3(1.05,.30,.20),uPhase);mc=mix(mc,vec3(1.3,1.,.8),uDawn);
        vec3 a=normalize(cross(moon,vec3(0,1,0))),b=cross(a,moon);vec2 q=vec2(dot(r,a),dot(r,b))/.185;float ql=length(q);
        if(md>0.&&ql<1.02){ float z=sqrt(max(0.,1.-ql*ql));vec3 n=vec3(q,z);float m=fb(n*2.6+3.)*.75+fb(n*7.)*.35;float cr=smoothstep(.36,.62,m);
          vec3 sf=mix(vec3(.62,.66,.78),vec3(1.05),cr)*(.72+.28*z);c=mix(c,mc*sf*2.05,smoothstep(1.02,.985,ql)); }
        c+=mc*(.34*exp(-max(ql-1.,0.)*1.5)*step(0.,md)+.10*pow(max(md,0.),6.))*(ql<1.?.3:1.);
        vec2 cp=r.xz/(r.y+.22);float cl=fb(vec3(cp*1.5+uTime*.008,uTime*.012));cl=smoothstep(.46,.86,cl)*smoothstep(.0,.16,h);
        vec3 cc=mix(lo*.5,mc*(.25+.9*pow(max(md,0.),10.)),.45);c=mix(c,cc,cl*.72);
        gl_FragColor=vec4(c,1.);}` });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(180, 48, 32), this.skyMat); this.skyMesh.frustumCulled = false; this.skyMesh.renderOrder = -10; sc.add(this.skyMesh);
  }
  floor(sc) {
    const bake = pass(`${NOISE}
      float ds(vec2 p,out float id,out float edge){ float r=length(p),a=atan(p.y,p.x); float ring,seg,w=1.32; id=0.;
        if(r<2.6){ // the great coin in the middle
          float e=abs(r-2.45); float rim=smoothstep(.13,.04,e)*.5; float t=0.; vec2 q=p*.62; q.y+=.1;
          float body=length(max(abs(q*vec2(1.,1.)-vec2(0.,.22))-vec2(.42,.26),0.))-.28; float r1=length(max(abs(q-vec2(-.36,-.46)-vec2(q.y*.05,0.))-vec2(.03,.36),0.))-.17; float r2=length(max(abs(q-vec2(.36,-.46)+vec2(q.y*.05,0.))-vec2(.03,.36),0.))-.17;
          float d=min(body,min(r1,r2)); d=max(d,-(length((q-vec2(0.,.84))*vec2(1.,1.3))-.24)); t=smoothstep(.05,-.06,d)*.42;
          float ray=smoothstep(.75,1.,cos(a*36.))*smoothstep(1.75,1.9,r)*smoothstep(2.3,2.2,r)*.25; edge=smoothstep(2.6,2.5,r); return (.45+rim+t+ray)*edge; }
        ring=floor((r-2.6)/w); float rr=2.6+(ring+.5)*w; seg=floor(6.2831*rr/1.36); float sa=a/6.2831*seg+ring*.37; id=h31(vec3(ring,floor(mod(sa+seg*4.,seg)),3.));
        vec2 l=vec2((fract(sa)-.5)*6.2831*rr/seg,r-rr); vec2 hs=vec2(6.2831*rr/seg,w)*.5-.045; vec2 q=abs(l)-hs+.26; float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.26;
        edge=smoothstep(0.,-.13,d); float dome=smoothstep(0.,-.42,d);
        vec2 c=abs(l)-vec2(.27,.26); float cusp=exp(-dot(c,c)*13.); float gr=min(abs(l.x+.05*sin(l.y*9.+id*6.)),abs(l.y+.05*sin(l.x*9.)));
        return edge*(.30+.35*dome+cusp*.34-.16*smoothstep(.09,0.,gr)*step(d,-.2)-id*.16); }
      float ht(vec2 p,out float id,out float e){float h=ds(p,id,e);h+=(vn(vec3(p*5.,1.))-.5)*.09+(vn(vec3(p*17.,1.))-.5)*.045*e;
        float ck=abs(vn(vec3(p*1.3,9.))-.5)+abs(vn(vec3(p*3.7,2.))-.5)*.4;h-=smoothstep(.035,0.,ck)*.3*e;return h;}
      void main(){vec2 p=(v-.5)*44.;float id,e,i2,e2;float h=ht(p,id,e);float s=.03;float hx=ht(p+vec2(s,0.),i2,e2),hz=ht(p+vec2(0.,s),i2,e2);
        vec3 n=normalize(vec3((h-hx)*.42/s,1.,(h-hz)*.42/s));
        float lvl=.17+.36*smoothstep(.45,.78,vn(vec3(p*.23,4.))*.7+vn(vec3(p*.6,8.))*.3)*smoothstep(1.9,3.4,length(p));
        float wet=smoothstep(lvl+.03,lvl-.03,h);
        gl_FragColor=vec4(n.xz*.5+.5,clamp(h*.55+.2+id*.3,0.,1.),wet);}`, {});
    const rt = new THREE.WebGLRenderTarget(2048, 2048, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8, depthBuffer: false }); this.eng.draw(bake, rt); this.floorTex = rt.texture;
    const m = this.floorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0 });
    this.uCandle = { value: Array.from({ length: 12 }, () => new THREE.Vector4()) }; this.uRef = { value: 1 }; this.uWho = { value: [new THREE.Vector4(), new THREE.Vector4()] };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, shared, { fT: { value: rt.texture }, mT: { value: this.eng.mir.texture }, rM: this.eng.reflectMatrix, cd: this.uCandle, uRef: this.uRef, spl: this.uSplash, who: this.uWho });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wP;varying vec4 rP;uniform mat4 rM;').replace('#include <project_vertex>', '#include <project_vertex>\nwP=(modelMatrix*vec4(transformed,1.)).xyz;rP=rM*vec4(wP,1.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 wP;varying vec4 rP;uniform sampler2D fT,mT;uniform float uTime,uPhase,uDawn,uRef;uniform vec4 cd[12];uniform vec4 spl[8];uniform vec4 who[2];${NOISE} vec4 fS;float wet;vec3 fN;`)
        .replace('#include <map_fragment>', `fS=texture2D(fT,wP.xz/44.+.5);wet=fS.a;vec2 nn=fS.xy*2.-1.;fN=normalize(vec3(nn.x,sqrt(max(.05,1.-dot(nn,nn))),nn.y));
          float hh=fS.z;vec2 rip=vec2(vn(vec3(wP.xz*2.2,uTime*.5))-.5,vn(vec3(wP.xz*2.2+9.,uTime*.5))-.5)*.05;
          for(int i=0;i<8;i++){float ag=uTime-spl[i].z;if(ag<1.6&&ag>0.){vec2 dv=wP.xz-spl[i].xy;float dl=length(dv)+.001;rip+=dv/dl*sin((dl-ag*4.5)*9.)*exp(-pow(dl-ag*4.5,2.)*2.)*(1.-ag/1.6)*spl[i].w;}}
          fN=normalize(mix(fN,vec3(rip.x,1.,rip.y),wet));
          vec3 st=mix(vec3(.20,.20,.235),vec3(.50,.475,.44),smoothstep(.25,.85,hh))*(.7+.5*vn(vec3(wP.xz*.9,2.)));
          st=mix(st,st*vec3(1.05,.62,.60),uPhase*.75);
          vec3 mk=mix(vec3(.40,.45,.56),vec3(.36,.015,.03),uPhase);
          diffuseColor.rgb=mix(st,mk,wet);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.62-.25*hh,.10,wet);')
        .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(fN,0.)).xyz);')
        .replace('#include <emissivemap_fragment>', `{ vec3 vd=normalize(cameraPosition-wP);float fr=pow(1.-clamp(dot(vd,fN),0.,1.),4.);
          vec2 uv=rP.xy/rP.w+fN.xz*vec2(.09,.13);vec3 rf=texture2D(mT,uv).rgb*.5+texture2D(mT,uv+vec2(.004,.006)).rgb*.25+texture2D(mT,uv-vec2(.004,-.006)).rgb*.25;
          float k=mix(.03+.22*fr,.14+.56*fr,wet)*uRef;totalEmissiveRadiance+=min(rf,vec3(1.25))*k*mix(vec3(1.),vec3(1.1,.6,.6),uPhase);
          float fl=0.;for(int i=0;i<12;i++){vec3 L=vec3(cd[i].x,.7,cd[i].y)-wP;float dd=dot(L,L);fl+=cd[i].w*max(dot(normalize(L),fN),0.)/(1.+dd*.55);}
          totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.50,.17)*fl*3.4;
          totalEmissiveRadiance+=vec3(.5,.02,.03)*wet*uPhase*(.10+.10*sin(uTime*2.1)); }`)
        .replace('#include <opaque_fragment>', '#include <opaque_fragment> for(int i=0;i<2;i++){float q=length(wP.xz-who[i].xy)/who[i].z;gl_FragColor.rgb*=1.-who[i].w*.78*exp(-q*q*1.5);}');
    };
    const g = new THREE.CircleGeometry(21.5, 96); g.rotateX(-Math.PI / 2); this.floorMesh = new THREE.Mesh(g, m); this.floorMesh.receiveShadow = true; sc.add(this.floorMesh); this.eng.noMirror.push(this.floorMesh);
  }
  splash(x, z, k = 1) { this.uSplash.value[this.si].set(x, z, shared.uTime.value, k * 0.35); this.si = (this.si + 1) % 8; }
  teeth(sc, R) {
    const warm = `totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.46,.15)*exp(-max(vWP.y,0.)*.62)*(.55+.1*sin(uTime*7.+vWP.x*3.))*max(0.,1.-max(0.,vWP.y-9.));
      totalEmissiveRadiance+=diffuseColor.rgb*vec3(.8,.08,.10)*uPhase*.12;`;
    const mat = this.toothMat = surface({ rough: 0.36, scale: 2.2, bump: 0.05, grime: 0.42, rim: 0.9, sss: 0.10, extra: warm, streak: 1 });
    const geos = [toothGeo(0, 0.042), toothGeo(1, 0.042), toothGeo(2, 0.045)], N = 26, list = [[], [], []]; this.jaw = [];
    for (let i = 0; i < N; i++) {
      const a = (i + 0.5) / N * Math.PI * 2, fromGap = Math.min(i + 0.5, N - i - 0.5); // 0 = straight at the moon
      if (fromGap < 2) continue; // the missing front teeth
      const kind = fromGap < 4 ? 0 : fromGap < 5 ? 1 : 2, s = kind === 0 ? rnd2(R, 6.4, 7.6) : kind === 1 ? 8.4 : rnd2(R, 5.6, 7.0), rad = 19.3;
      const x = Math.sin(a) * rad, z = -Math.cos(a) * rad; list[kind].push(M4(x, 0.4, z, rnd2(R, -0.07, 0.07), Math.PI - a + rnd2(R, -0.12, 0.12), rnd2(R, -0.06, 0.06), s * (kind === 2 ? 1.0 : 1.12), s * rnd2(R, 0.95, 1.15), s));
    }
    const up = this.upper = new THREE.Group();
    geos.forEach((g, k) => { const im = new THREE.InstancedMesh(g, mat, list[k].length); list[k].forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; sc.add(im);
      const iu = new THREE.InstancedMesh(g, mat, list[k].length); list[k].forEach((m, i) => iu.setMatrixAt(i, m)); iu.frustumCulled = false; up.add(iu); });
    const gumGeo = this.gum(); this.gumMat = surface({ rough: 0.42, scale: 1.7, bump: 0.10, grime: 0.3, rim: 0.7, extraHead: 'float fl;', extra: `
      float pulse=.5+.5*sin(uTime*2.1-vWP.y*.6); totalEmissiveRadiance+=vec3(.55,.03,.05)*uPhase*(.10+.14*pulse); ${warm}` });
    const g1 = new THREE.Mesh(gumGeo, this.gumMat); g1.receiveShadow = true; sc.add(g1); up.add(new THREE.Mesh(gumGeo, this.gumMat)); this.gumMesh = g1;
    up.rotation.z = Math.PI; up.position.y = 70; up.visible = false; sc.add(up);
  }
  gum() {
    const A = 260, S = 14, P = [], I = [], C = [];
    for (let i = 0; i <= A; i++) for (let j = 0; j <= S; j++) {
      const a = i / A * Math.PI * 2, t = j / S, sc = 0.5 + 0.5 * Math.cos(a * 26), r = 16.9 + t * 5.2 + noise3(Math.cos(a) * 9, Math.sin(a) * 9, t * 3) * 0.5;
      const y = Math.pow(Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5), 1.4) * (1.05 + sc * 0.85) - (t > 0.8 ? (t - 0.8) * 7 : 0) + noise3(Math.cos(a) * 14, Math.sin(a) * 14, t * 5) * 0.35 * Math.min(1, t * 4) - 0.06;
      P.push(Math.sin(a) * r, y, -Math.cos(a) * r); const n = 0.7 + 0.3 * noise3(a * 12, t * 6, 1); C.push(0.60 * n, 0.44 * n, 0.46 * n);
    }
    for (let i = 0; i < A; i++) for (let j = 0; j < S; j++) { const o = i * (S + 1) + j; I.push(o, o + 1, o + S + 1, o + 1, o + S + 2, o + S + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
  }
  far(sc, R) { // pillows as mountains, a sea of milk, red threads hanging down
    const pg = new THREE.SphereGeometry(1, 40, 24), p = pg.attributes.position;
    for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const e = v => Math.sign(v) * Math.pow(Math.abs(v), 0.55), m = Math.max(Math.abs(x), Math.abs(z)); x = e(x); z = e(z); const pinch = 1 - 0.5 * Math.pow(Math.min(1, (Math.abs(x) * Math.abs(z))), 3); y = y * 0.42 * pinch + (noise3(x * 4 + 5, y * 3, z * 4) - 0.5) * 0.09; p.setXYZ(i, x * (1 + 0.06 * m), y, z); }
    pg.computeVertexNormals(); const pm = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: 0x59606f, roughness: 1 }), 14);
    for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283 + rnd2(R, -0.15, 0.15), d = rnd2(R, 62, 100), s = rnd2(R, 20, 34); if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.3) pm.setMatrixAt(i, M4(Math.sin(a) * 110, -6, -Math.cos(a) * 110, 0.1, a, 0.1, 22)); else pm.setMatrixAt(i, M4(Math.sin(a) * d, rnd2(R, -4, 3), -Math.cos(a) * d, rnd2(R, -0.35, 0.35), rnd2(R, 0, 3), rnd2(R, -0.35, 0.35), s)); }
    pm.frustumCulled = false; sc.add(pm);
    const sea = new THREE.Mesh(new THREE.RingGeometry(20, 170, 64), new THREE.ShaderMaterial({ uniforms: { ...shared, moon: { value: this.moon }, fc: { value: sc.fog.color } }, vertexShader: 'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
      fragmentShader: `varying vec3 w;uniform float uTime,uPhase,uDawn;uniform vec3 moon,fc;${NOISE} void main(){vec3 vd=w-cameraPosition;float d=length(vd);vd/=d;vec3 n=normalize(vec3(vn(vec3(w.xz*.35,uTime*.25))-.5,2.6,vn(vec3(w.xz*.35+40.,uTime*.25))-.5));vec3 r=reflect(vd,n);float s=pow(max(dot(r,moon),0.),60.);
      vec3 c=mix(vec3(.10,.14,.24),vec3(.16,.02,.04),uPhase)+s*mix(vec3(1.6,1.8,2.2),vec3(2.,.5,.35),uPhase);c=mix(c,vec3(.6,.4,.34),uDawn*.7);gl_FragColor=vec4(mix(c,fc,1.-exp(-d*d*.00012)),1.);}` }));
    sea.rotation.x = -Math.PI / 2; sea.position.y = -1.1; sc.add(sea);
    const th = this.threads = new THREE.Group(), n = 46, line = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 4), new THREE.MeshStandardMaterial({ color: 0xb01020, roughness: 0.6, emissive: 0x7a0612, emissiveIntensity: 0.9 }), n), tm = new THREE.InstancedMesh(toothGeo(2, 0.11), this.toothMat, n);
    for (let i = 0; i < n; i++) { const a = R() * 6.283, d = 5 + Math.sqrt(R()) * 12.5, y = rnd2(R, 6.5, 13.5), x = Math.sin(a) * d, z = Math.cos(a) * d, s = rnd2(R, 0.16, 0.34); line.setMatrixAt(i, M4(x, y + 20, z, 0, 0, 0, 1, 40, 1)); tm.setMatrixAt(i, M4(x, y - s * 0.65, z, rnd2(R, 2.8, 3.4), R() * 6, 0, s)); }
    line.frustumCulled = tm.frustumCulled = false; th.add(line, tm); sc.add(th);
  }
  candles(sc, R) {
    const g = new THREE.CylinderGeometry(0.075, 0.095, 1, 10), pos = [], ms = [];
    for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * 6.283 + rnd2(R, -0.12, 0.12), r = 16.55; this.uCandle.value[i].set(Math.sin(a) * r, -Math.cos(a) * r, 0, 1); this.uCandle.value[i].z = i * 1.7;
      const n = 4 + (R() * 4 | 0); for (let k = 0; k < n; k++) { const x = Math.sin(a) * r + rnd2(R, -0.75, 0.75), z = -Math.cos(a) * r + rnd2(R, -0.75, 0.75), h = rnd2(R, 0.18, 0.75); ms.push(M4(x, h / 2, z, 0, 0, 0, 1, h, 1)); pos.push(x, h + 0.12, z); } }
    const m = new THREE.MeshStandardMaterial({ color: 0xe8dcc4, roughness: 0.5, emissive: 0xff8830, emissiveIntensity: 0.35 }), im = new THREE.InstancedMesh(g, m, ms.length); ms.forEach((x, i) => im.setMatrixAt(i, x)); im.frustumCulled = false; sc.add(im);
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.flames = new THREE.Points(fg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...shared, h: { value: 1080 } }, vertexShader: 'uniform float uTime,h;varying float f;void main(){vec4 p=modelViewMatrix*vec4(position,1.);f=fract(position.x*7.3);gl_Position=projectionMatrix*p;gl_PointSize=h*.62/-p.z;}',
      fragmentShader: 'uniform float uTime,uPhase;varying float f;void main(){vec2 q=gl_PointCoord-.5;q.y=-q.y;q.x+=sin(uTime*9.+f*40.+q.y*9.)*.012*(q.y+.2);float d=length(q*vec2(4.4,1.75)-vec2(0.,.03)+vec2(0.,0.));float c=smoothstep(.16,.02,d);float g=exp(-dot(q,q)*26.);float k=.85+.15*sin(uTime*13.+f*80.);gl_FragColor=vec4((vec3(3.4,1.9,.7)*c+vec3(1.,.38,.10)*g*.40)*k,1.);}' }));
    this.flames.frustumCulled = false; sc.add(this.flames);
  }
  air(sc, R) { // down from the pillows and moonlit dust
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128; const x = cv.getContext('2d'); x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(32, 126); x.quadraticCurveTo(26, 60, 32, 6); x.stroke();
    for (let i = 0; i < 90; i++) { const y = 10 + i * 1.15, w = Math.sin(Math.min(1, i / 88) * 2.9 + 0.2) * 25 * (0.8 + R() * 0.35); x.globalAlpha = 0.75; x.lineWidth = 1.1; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(30, y); x.quadraticCurveTo(30 + s * w * 0.6, y - 2, 30 + s * w, y - 13); x.stroke(); } }
    const n = 90, g = new THREE.InstancedBufferGeometry(); const q = new THREE.PlaneGeometry(0.16, 0.32); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); const s = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) s[i] = R(); g.setAttribute('s', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n;
    this.down = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: 2, uniforms: { ...shared, m: { value: new THREE.CanvasTexture(cv) }, wind: { value: new THREE.Vector3() } }, vertexShader: `attribute vec4 s;varying vec2 u;varying float l;uniform float uTime;uniform vec3 wind;
      void main(){u=uv;float t=uTime*(.35+s.w*.35);vec3 c=vec3((s.x-.5)*32.+sin(t*.9+s.y*20.)*1.6,mod(s.y*15.-t,15.)-.2,(s.z-.5)*32.+cos(t*.7+s.x*20.)*1.6);
      float a=t*1.4+s.x*30.,b=sin(t*1.7+s.y*9.)*1.2;vec3 p=position;p.yz=mat2(cos(b),-sin(b),sin(b),cos(b))*p.yz;p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz;l=.5+.5*abs(sin(a+b));gl_Position=projectionMatrix*viewMatrix*vec4(c+p,1.);}`,
      fragmentShader: 'varying vec2 u;varying float l;uniform sampler2D m;uniform float uPhase;void main(){float a=texture2D(m,u).a;if(a<.05)discard;gl_FragColor=vec4(mix(vec3(.62,.72,.95),vec3(.9,.35,.32),uPhase)*l,a*.85);}' }));
    this.down.frustumCulled = false; sc.add(this.down); this.eng.noMirror.push(this.down);
    const dn = 420, dp = new Float32Array(dn * 3); for (let i = 0; i < dn; i++) { dp[i * 3] = (R() - 0.5) * 36; dp[i * 3 + 1] = R() * 9; dp[i * 3 + 2] = (R() - 0.5) * 36; }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    this.dust = new THREE.Points(dg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: shared, vertexShader: 'uniform float uTime;varying float a;void main(){vec3 p=position;p.x+=sin(uTime*.3+p.y*3.)*.8;p.y=mod(p.y+uTime*(.08+.1*fract(p.x*3.)),9.);p.z+=cos(uTime*.25+p.x)*.8;vec4 q=viewMatrix*vec4(p,1.);a=.5+.5*sin(uTime*1.3+position.x*20.);gl_Position=projectionMatrix*q;gl_PointSize=clamp(34./-q.z,1.,7.);}',
      fragmentShader: 'varying float a;uniform float uPhase;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(mix(vec3(.55,.75,1.3),vec3(1.5,.45,.25),uPhase)*smoothstep(.5,0.,d)*a*.55,1.);}' })); this.dust.frustumCulled = false; sc.add(this.dust); this.eng.noMirror.push(this.dust);
  }
  setPhase(p) { // 0 moonlit stone, 1 the mouth
    shared.uPhase.value = p; const f = this.eng.scene.fog;
    f.color.setRGB(0.012 + p * 0.040, 0.021 - p * 0.012, 0.062 - p * 0.028); f.density = 0.0155 + p * 0.007;
    this.sun.color.setRGB(0.55 + p * 0.45, 0.66 - p * 0.20, 1.0 - p * 0.55); this.sun.intensity = 2.7 - p * 1.3; this.hemi.color.setRGB(0.12 + p * 0.22, 0.22 - p * 0.13, 0.56 - p * 0.42); this.hemi.groundColor.setRGB(0.05 + p * 0.22, 0.035, 0.055); this.hemi.intensity = 1.05 - p * 0.3;
    shared.uRim.value.setRGB(0.35 + p * 0.75, 0.52 - p * 0.30, 1.0 - p * 0.75); this.gumMat.color.setRGB(1 - p * 0.02, 1 - p * 0.72, 1 - p * 0.68);
    this.eng.u.tint.value.setRGB(0.6 + p * 0.5, 0.78 - p * 0.42, 1.2 - p * 0.95); this.eng.u.ph.value = p;
  }
  setDawn(d) { shared.uDawn.value = d; this.eng.u.dawn.value = d; if (d > 0) { const f = this.eng.scene.fog; f.color.lerp(new THREE.Color(0.42, 0.22, 0.16), d * 0.9); this.sun.color.lerp(new THREE.Color(1, 0.72, 0.48), d); this.sun.intensity = 2.7 + d * 0.9; this.hemi.color.lerp(new THREE.Color(0.55, 0.45, 0.55), d); shared.uRim.value.lerp(new THREE.Color(1.1, 0.7, 0.45), d); this.gumMat.color.lerp(new THREE.Color(1, 0.8, 0.75), d); this.eng.u.tint.value.lerp(new THREE.Color(1.3, 0.8, 0.5), d); } }
  update(dt, t, focus) {
    shared.uTime.value = t; this.skyMesh.position.copy(this.eng.cam.position); this.threads.rotation.y = Math.sin(t * 0.05) * 0.12;
    this.sun.target.position.set(focus.x, 0, focus.z); this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 30); this.flames.material.uniforms.h.value = this.eng.main.height; this.uRef.value = this.eng.reflect ? 1 : 0;
    for (const c of this.uCandle.value) c.w = 0.82 + 0.12 * Math.sin(t * 9 + c.z * 5) + 0.08 * Math.sin(t * 23 + c.z * 11);
    this.flash.intensity *= Math.exp(-dt * 11);
  }
  pop(x, y, z, color, k = 60) { this.flash.position.set(x, y, z); this.flash.color.set(color); this.flash.intensity = k; }
}
const rnd2 = (R, a, b) => a + R() * (b - a);
