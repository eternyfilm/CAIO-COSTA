// Última Linha: jogo de luta um contra um em three.js, sem build.
// Lutadores são bonecos articulados feitos de formas simples, animados por poses
// (cada pose é um conjunto de ângulos de junta; o boneco interpola entre elas).
import * as THREE from 'three';

const $ = (id) => document.getElementById(id);
const frame = $('frame'), canvas = $('c');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
function rng(seed) { let s = seed * 9301 + 49297; return () => { s = (s * 16807 + 12345) % 2147483647; return (s & 0xffffff) / 0x1000000; }; }

// ---------------------------------------------------------------- render
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
catch (e) { $('err').style.display = 'flex'; $('err').textContent = 'Seu navegador não conseguiu iniciar o WebGL. Tenta no Chrome ou Safari atualizado.'; throw e; }
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0e1018, .006);
const camera = new THREE.PerspectiveCamera(60, 1, .2, 1500);

const NOISE_GLSL = /* glsl */`
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}
`;

// Céu de tempestade com a fenda girando atrás da arena.
const RIFT = new THREE.Vector3(0, .52, -1).normalize();
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uT: { value: 0 }, uRift: { value: 1 }, uFlash: { value: 0 }, uR: { value: RIFT } },
  vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w; }`,
  fragmentShader: NOISE_GLSL + /* glsl */`
    varying vec3 vD; uniform float uT, uRift, uFlash; uniform vec3 uR;
    void main(){
      vec3 d=normalize(vD); float y=d.y;
      vec3 c=mix(vec3(.5,.18,.07),vec3(.02,.03,.055),smoothstep(-.2,.2,y));
      float cl=fbm(d.xz/(abs(y)+.25)*1.6+vec2(uT*.012,0.));
      c=mix(c,vec3(.012,.016,.026),smoothstep(.35,.75,cl)*smoothstep(-.05,.2,y));
      c+=vec3(.8,.6,1.)*uFlash*smoothstep(.4,.8,cl)*.45;
      vec3 rt=normalize(cross(uR,vec3(0.,1.,0.))), up=cross(rt,uR);
      float ang=acos(clamp(dot(d,uR),-1.,1.)), az=atan(dot(d,up),dot(d,rt));
      float sw=fbm(vec2(az*1.9+ang*9.-uT*.5,ang*11.-uT*.9));
      float e=(ang-.13)/.02; float ring=exp(-e*e);
      float halo=exp(-ang*12.)*.3;
      vec3 rc=vec3(1.,.22,.62)*ring*(.08+sw*sw*.9)+vec3(.42,.12,.58)*halo*(.3+sw*1.3)+vec3(1.,.8,.95)*ring*sw*sw*sw*.7;
      c=mix(c,vec3(.012,0.,.014),smoothstep(.13,.08,ang)*uRift);
      c+=rc*uRift;
      gl_FragColor=vec4(c,1.);
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), skyMat); sky.frustumCulled = false; scene.add(sky);
{
  const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(); es.add(new THREE.Mesh(sky.geometry, skyMat));
  scene.environment = pm.fromScene(es, 0, .1, 2000).texture; scene.environmentIntensity = .3; pm.dispose();
}
scene.add(new THREE.HemisphereLight(0x6f86c0, 0x35201a, 1.15));
const key = new THREE.DirectionalLight(0xffe2c4, 2.8); key.position.set(2.5, 4, 6); scene.add(key);
const rim = new THREE.DirectionalLight(0xff6ad0, 1.15); rim.position.set(-.5, 2.5, -6); scene.add(rim);

// ---------------------------------------------------------------- cenário
// Prédios ao fundo com janelas acesas desenhadas no shader.
{
  const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), N = 90, r = rng(5), dummy = new THREE.Object3D(), col = new THREE.Color();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8, metalness: .2 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSeed; varying vec3 vLP; varying vec3 vLN; varying float vSeed;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP=(instanceMatrix*vec4(transformed,1.)).xyz; vLN=normal; vSeed=aSeed;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLP; varying vec3 vLN; varying float vSeed; float gWin; vec3 gEm;' + NOISE_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        gWin=0.; gEm=vec3(0.);
        if(abs(vLN.y)<.5){
          vec2 uv=abs(vLN.x)>.5?vec2(vLP.z,vLP.y):vec2(vLP.x,vLP.y);
          vec2 g=uv/vec2(3.2,3.7); vec2 c=floor(g), f=fract(g);
          gWin=step(.14,f.x)*step(f.x,.86)*step(.24,f.y)*step(f.y,.8);
          float r=h21(c+vSeed*17.3); float lit=step(.76,r);
          vec3 wc=mix(vec3(1.,.70,.36),vec3(.5,.8,1.),step(.92,r));
          gEm=wc*gWin*lit*(.15+.7*h21(c*1.7+vSeed));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.04,.06),gWin);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.15,gWin);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=gEm;');
  };
  const seed = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); geo.setAttribute('aSeed', seed);
  const city = new THREE.InstancedMesh(geo, mat, N); city.frustumCulled = false;
  for (let i = 0; i < N; i++) {
    const z = -48 - r() * 170, x = (r() - .5) * (110 + -z * 1.6), w = 14 + r() * 12, top = -34 + r() * 46 + (Math.abs(x) > 30 ? r() * 30 : 0);
    dummy.position.set(x, -120, z); dummy.scale.set(w, 120 + top, 14 + r() * 10); dummy.updateMatrix(); city.setMatrixAt(i, dummy.matrix);
    city.setColorAt(i, col.setHSL(.62, .14, .09 + r() * .14)); seed.array[i] = r() * 100;
  }
  scene.add(city);
}
// Terraço: piso molhado com linhas e uma borda de luz.
const ARENA = 4.6;
{
  const mat = new THREE.MeshStandardMaterial({ color: 0x15171d, roughness: .5, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; float gWet;' + NOISE_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 p=vWP.xz; vec2 t=abs(fract(p/1.5)-.5);
        float joint=step(.485,max(t.x,t.y));
        gWet=smoothstep(.38,.68,fbm(p*.45));
        diffuseColor.rgb*=.55+.7*fbm(p*2.2);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.02),joint*.8);
        float ring=smoothstep(.06,.0,abs(length(p-vec2(0.,.2))-3.4));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.5,.4),ring*.5);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(.9,.42,gWet);');
  };
  const floor = new THREE.Mesh(new THREE.BoxGeometry(26, 1, 12), mat); floor.position.set(0, -.5, -1); scene.add(floor);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(26, .06, .08), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, .5, 1.3), fog: false })); edge.position.set(0, .02, -6.9); scene.add(edge);
  const dark = new THREE.MeshStandardMaterial({ color: 0x0c0d11, roughness: .7 });
  for (const x of [-9, -5.5, 6.5, 10]) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1 + Math.abs(x) * .08, 1.4), dark); b.position.set(x, .55, -5.6); scene.add(b); }
  for (const x of [-7.2, 8.2]) { const a = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 5, 5), dark); a.position.set(x, 2.5, -6.2); scene.add(a); const l = new THREE.Mesh(new THREE.SphereGeometry(.07, 6, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, .3, .3), fog: false })); l.position.set(x, 5, -6.2); scene.add(l); }
}

function radialTexture(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([o, col]) => g.addColorStop(o, col));
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const SOFT = radialTexture([[0, 'rgba(255,255,255,1)'], [.35, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)']]);

// ---------------------------------------------------------------- partículas e brilhos
const PART_N = 500, part = { pos: new Float32Array(PART_N * 3), vel: new Float32Array(PART_N * 3), col: new Float32Array(PART_N * 3), life: new Float32Array(PART_N), size: new Float32Array(PART_N), next: 0 };
const GLOW_N = 40, glow = { pos: new Float32Array(GLOW_N * 3), col: new Float32Array(GLOW_N * 3), size: new Float32Array(GLOW_N), n: 0 };
function pointCloud(buf) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(buf.pos, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(buf.col, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(buf.size, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, uniforms: { uMap: { value: SOFT }, uScale: { value: 600 } },
    vertexShader: `attribute vec3 aCol; attribute float aSize; uniform float uScale; varying vec3 vC;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; vC=aCol; gl_PointSize=min(aSize*uScale/max(-mv.z,.1),uScale*.3); }`,
    fragmentShader: `uniform sampler2D uMap; varying vec3 vC; void main(){ float a=texture2D(uMap,gl_PointCoord).a; gl_FragColor=vec4(vC*a,a); }`,
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 5; scene.add(p); return p;
}
const partPts = pointCloud(part), glowPts = pointCloud(glow);
function emit(x, y, z, vx, vy, vz, c, size, life = 1) { const i = part.next = (part.next + 1) % PART_N; part.pos.set([x, y, z], i * 3); part.vel.set([vx, vy, vz], i * 3); part.col.set(c, i * 3); part.life[i] = life; part.size[i] = size; }
function burst(x, y, c, n, speed, size, dir = 0) { for (let i = 0; i < n; i++) { const a = rnd(6.28), b = rnd(-1, 1), s = speed * rnd(.25, 1), q = Math.sqrt(1 - b * b); emit(x, y, rnd(-.2, .2), Math.cos(a) * q * s + dir * speed * .6, b * s + 1.5, Math.sin(a) * q * s * .5, c, size * rnd(.5, 1.3), rnd(.4, 1)); } }
function addGlow(x, y, z, c, size) { if (glow.n >= GLOW_N) return; const i = glow.n++; glow.pos.set([x, y, z], i * 3); glow.col.set(c, i * 3); glow.size[i] = size; }
function updateParticles(dt) {
  for (let i = 0; i < PART_N; i++) {
    const j = i * 3; if (part.life[i] <= 0) { part.size[i] = 0; continue; }
    part.life[i] -= dt * 2; part.vel[j + 1] -= 9 * dt; part.pos[j] += part.vel[j] * dt; part.pos[j + 1] += part.vel[j + 1] * dt; part.pos[j + 2] += part.vel[j + 2] * dt;
    if (part.pos[j + 1] < .03) { part.pos[j + 1] = .03; part.vel[j + 1] *= -.4; }
    const k = 1 - 2.4 * dt; part.col[j] *= k; part.col[j + 1] *= k; part.col[j + 2] *= k; if (part.life[i] <= 0) part.size[i] = 0;
  }
  for (const a of ['position', 'aCol', 'aSize']) partPts.geometry.attributes[a].needsUpdate = true;
}

// ---------------------------------------------------------------- lutadores
// Quatro personagens originais: mesma estrutura de juntas, silhueta e energia próprias.
const DEFS = {
  vertice: { name: 'Vértice', suit: 0x34405c, accent: 0x8f9bb0, lit: [.4, 1.2, 2.2] },
  aurea: { name: 'Áurea', suit: 0xe9e4d8, accent: 0xc9a24a, lit: [2.2, 1.4, .4] },
  nimbo: { name: 'Nimbo', suit: 0x3a2466, accent: 0x2fd3b0, lit: [.3, 2, 1.4] },
  arauto: { name: 'O Arauto', suit: 0x0d0e13, accent: 0x3a3d48, lit: [2.6, .35, 1.2], scale: 1.16 },
};
const TH = .46, SH = .46, UA = .3, FA = .3; // coxa, canela, braço, antebraço
const POSE = {
  idle: { to: -.12, hd: .05, sF: .75, eF: 1.55, sB: .35, eB: 1.75, hF: .42, kF: -.6, hB: -.36, kB: -.42 },
  punchW: { to: .06, hd: 0, sF: .2, eF: 2.2, sB: .5, eB: 1.8, hF: .4, kF: -.55, hB: -.36, kB: -.42 },
  punch: { to: -.4, hd: .1, sF: 1.52, eF: .04, sB: -.25, eB: 1.9, hF: .62, kF: -.75, hB: -.6, kB: -.25 },
  kickW: { to: .12, hd: 0, sF: .6, eF: 1.6, sB: .6, eB: 1.6, hF: 1.0, kF: -1.8, hB: -.1, kB: -.28 },
  kick: { to: .45, hd: -.2, sF: -.35, eF: .8, sB: .9, eB: 1.3, hF: 1.5, kF: -.04, hB: -.04, kB: -.2 },
  block: { to: -.02, hd: -.16, sF: 1.38, eF: 2.15, sB: 1.22, eB: 2.2, hF: .46, kF: -.8, hB: -.42, kB: -.62 },
  stun: { to: .5, hd: .38, sF: -.4, eF: .7, sB: -.6, eB: .5, hF: .2, kF: -.5, hB: -.5, kB: -.5 },
  specW: { to: .26, hd: 0, sF: -.6, eF: 1.6, sB: -.7, eB: 1.5, hF: .5, kF: -.85, hB: -.5, kB: -.62 },
  spec: { to: -.3, hd: .1, sF: 1.5, eF: .05, sB: 1.42, eB: .1, hF: .7, kF: -.85, hB: -.62, kB: -.3 },
  ko: { to: .12, hd: .3, sF: -1.2, eF: .3, sB: 1.9, eB: .3, hF: .3, kF: -.3, hB: -.2, kB: -.6 },
  win: { to: .05, hd: -.22, sF: 2.9, eF: .15, sB: .25, eB: .5, hF: .08, kF: -.08, hB: -.1, kB: -.1 },
};
const ATK = {
  punch: { w: .08, a: .1, r: .15, dmg: 6, reach: 1.25, stun: .26, push: 2.2, y: 1.45, pre: 'punchW', hit: 'punch' },
  kick: { w: .2, a: .12, r: .3, dmg: 11, reach: 1.65, stun: .42, push: 5, y: 1.25, pre: 'kickW', hit: 'kick' },
  spec: { w: .32, a: .1, r: .42, dmg: 22, reach: 0, stun: .55, push: 6.5, y: 1.35, pre: 'specW', hit: 'spec' },
};

class Fighter {
  constructor(key) {
    const d = this.def = DEFS[key]; this.key = key;
    this.root = new THREE.Group(); this.tilt = new THREE.Group(); this.root.add(this.tilt); scene.add(this.root);
    const suit = new THREE.MeshStandardMaterial({ color: d.suit, roughness: .42, metalness: .55 });
    const acc = new THREE.MeshStandardMaterial({ color: d.accent, roughness: .3, metalness: .85 });
    const lit = this.lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(...d.lit), fog: false });
    const visor = new THREE.MeshStandardMaterial({ color: 0x07090d, roughness: .1, metalness: .8 });
    const mesh = (geo, mat, parent, x = 0, y = 0, z = 0, s) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (s) m.scale.set(...s); parent.add(m); return m; };
    const limb = (r, len, mat, parent) => mesh(new THREE.CapsuleGeometry(r, Math.max(.01, len - r * 2), 4, 10), mat, parent, 0, -len / 2, 0);
    const J = this.J = {}, grp = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
    J.hips = grp(this.tilt, 0, .95, 0);
    mesh(new THREE.CapsuleGeometry(.17, .14, 4, 10), suit, J.hips, 0, 0, 0, [1, 1, 1.25]);
    J.to = grp(J.hips, 0, .08, 0);
    mesh(new THREE.CapsuleGeometry(.2, .3, 4, 10), suit, J.to, 0, .32, 0, [.9, 1, 1.35]);
    mesh(new THREE.BoxGeometry(.05, .26, .2), lit, J.to, .17, .36, 0);
    J.hd = grp(J.to, 0, .68, 0);
    mesh(new THREE.SphereGeometry(.15, 14, 10), suit, J.hd, 0, .12, 0);
    mesh(new THREE.SphereGeometry(.125, 12, 8), visor, J.hd, .05, .13, 0);
    for (const [s, z] of [['F', 1], ['B', -1]]) {
      J['s' + s] = grp(J.to, 0, .52, z * .3); mesh(new THREE.SphereGeometry(.11, 10, 8), acc, J['s' + s]); limb(.075, UA, suit, J['s' + s]);
      J['e' + s] = grp(J['s' + s], 0, -UA, 0); limb(.07, FA, suit, J['e' + s]); mesh(new THREE.SphereGeometry(.095, 10, 8), acc, J['e' + s], 0, -FA, 0);
      J['h' + s] = grp(J.hips, 0, -.05, z * .13); limb(.1, TH, suit, J['h' + s]);
      J['k' + s] = grp(J['h' + s], 0, -TH, 0); limb(.085, SH, suit, J['k' + s]); mesh(new THREE.BoxGeometry(.26, .09, .13), acc, J['k' + s], .06, -SH, 0);
    }
    this.extra = null;
    if (key === 'vertice') for (const z of [-1, 1]) { const f = mesh(new THREE.BoxGeometry(.05, .5, .2), acc, J.to, -.2, .5, z * .16); f.rotation.z = .5; mesh(new THREE.BoxGeometry(.06, .5, .03), lit, J.to, -.24, .5, z * .16).rotation.z = .5; }
    if (key === 'aurea') { this.extra = mesh(new THREE.TorusGeometry(.42, .022, 8, 36), lit, J.to, -.3, .5, 0); this.extra.rotation.y = Math.PI / 2; }
    if (key === 'nimbo') { const g = new THREE.PlaneGeometry(1.3, .16, 10, 1); g.translate(-.65, 0, 0); this.scarf = mesh(g, new THREE.MeshStandardMaterial({ color: d.accent, roughness: .7, side: THREE.DoubleSide, emissive: d.accent, emissiveIntensity: .3 }), J.to, -.12, .64, .05); mesh(new THREE.TorusGeometry(.13, .045, 6, 14), acc, J.to, 0, .64, 0).rotation.x = Math.PI / 2; }
    if (key === 'arauto') {
      mesh(new THREE.IcosahedronGeometry(.11, 0), lit, J.to, .2, .34, 0);
      for (const z of [-1, 1]) { const sp = mesh(new THREE.ConeGeometry(.09, .42, 4), acc, J.to, -.02, .68, z * .32); sp.rotation.x = z * .5; }
      mesh(new THREE.OctahedronGeometry(.2, 0), acc, J.hd, 0, .14, 0, [.9, 1.25, .9]); mesh(new THREE.BoxGeometry(.04, .035, .2), lit, J.hd, .15, .15, 0);
      this.extra = mesh(new THREE.TorusGeometry(.5, .018, 6, 36), lit, J.to, 0, .36, 0); this.root.scale.setScalar(d.scale);
    }
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: SOFT, color: 0x000000, transparent: true, opacity: .6, depthWrite: false })); this.shadow.position.y = .01; scene.add(this.shadow);
    this.pose = { ...POSE.idle }; this.reset(0, 1);
  }
  reset(x, facing) { Object.assign(this, { x, vx: 0, facing, hp: 100, state: 'idle', t: 0, atk: null, hitDone: false, blockT: 0, walk: 0, fall: 0, ai: { t: 0, move: 0, block: 0 }, flash: 0 }); }
  dispose() { scene.remove(this.root, this.shadow); }
  draw(dt, t) {
    let target = POSE.idle, rate = 14;
    if (this.state === 'atk') { const a = this.atk; target = this.t < a.w ? POSE[a.pre] : this.t < a.w + a.a + a.r * .35 ? POSE[a.hit] : POSE.idle; rate = this.t < a.w ? 22 : 34; }
    else if (this.state === 'block') { target = POSE.block; rate = 26; }
    else if (this.state === 'stun') { target = POSE.stun; rate = 24; }
    else if (this.state === 'ko') { target = POSE.ko; rate = 10; }
    else if (this.state === 'win') { target = POSE.win; rate = 8; }
    const k = 1 - Math.exp(-rate * dt), p = this.pose; for (const n in target) p[n] = lerp(p[n], target[n], k);
    const J = this.J, sw = this.state === 'walk' ? Math.sin(this.walk * 9) * .45 : 0, br = Math.sin(t * 2.4 + this.x) * .03;
    J.to.rotation.z = p.to + br; J.hd.rotation.z = p.hd; J.sF.rotation.z = p.sF; J.eF.rotation.z = p.eF + br * 2; J.sB.rotation.z = p.sB; J.eB.rotation.z = p.eB - br * 2;
    const hF = p.hF + sw, hB = p.hB - sw; J.hF.rotation.z = hF; J.kF.rotation.z = p.kF; J.hB.rotation.z = hB; J.kB.rotation.z = p.kB;
    // Altura do quadril sai da perna mais esticada, pra planta do pé encostar no chão.
    const reach = (h, kn) => TH * Math.cos(h) + SH * Math.cos(h + kn);
    J.hips.position.y = lerp(J.hips.position.y, Math.max(reach(hF, p.kF), reach(hB, p.kB)) + .1, 1 - Math.exp(-20 * dt));
    this.fall = lerp(this.fall, this.state === 'ko' ? 1 : 0, 1 - Math.exp(-(this.state === 'ko' ? 5 : 12) * dt));
    this.tilt.rotation.z = this.fall * 1.5; this.tilt.position.y = this.fall * .18;
    this.root.position.set(this.x, 0, 0); this.root.rotation.y = this.facing > 0 ? 0 : Math.PI;
    this.shadow.position.x = this.x - this.facing * this.fall * .7; this.shadow.scale.x = 1 + this.fall * .6;
    if (this.extra) this.extra.rotation.z = t * 1.6;
    if (this.scarf) { const sp = this.scarf.geometry.attributes.position; for (let i = 0; i < sp.count; i++) { const d = -sp.getX(i); sp.setZ(i, Math.sin(t * 6 + d * 5) * .1 * d); sp.setY(i, (sp.getY(i) > 0 ? .08 : -.08) + Math.sin(t * 4 + d * 4) * .06 * d - d * d * .12); } sp.needsUpdate = true; }
    this.flash = Math.max(0, this.flash - dt * 5); const c = this.def.lit, f = 1 + this.flash * 3 + (this.meter >= 100 ? .5 + .5 * Math.sin(t * 10) : 0); this.lit.color.setRGB(c[0] * f, c[1] * f, c[2] * f);
    addGlow(this.x + this.facing * .15, J.hips.position.y * (this.def.scale || 1) + .45, .1, c.map((v) => v * .22), 2.2);
  }
}

// ---------------------------------------------------------------- passe final
let rt = null, renderScale = Math.min(window.devicePixelRatio || 1, 1.75);
const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false, toneMapped: false,
  uniforms: { tScene: { value: null }, uBlur: { value: 0 }, uCenter: { value: new THREE.Vector2(.5, .4) }, uAspect: { value: 1 }, uT: { value: 0 }, uFlash: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tScene; uniform float uBlur, uAspect, uT, uFlash; uniform vec2 uCenter; uniform vec3 uTint; varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    void main(){
      vec2 dir=vUv-uCenter; float amt=uBlur*.12+.004;
      float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+uT)*43758.5453);
      vec3 c=vec3(0.);
      for(int i=0;i<8;i++){ float t=(float(i)+j)/8.; vec2 u=vUv-dir*amt*t; c+=vec3(texture2D(tScene,u+dir*.005).r,texture2D(tScene,u).g,texture2D(tScene,u-dir*.005).b); }
      c/=8.; c=clamp(c,0.,60.)*1.05; c=aces(c);
      float l=dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(l),c,1.16);
      c+=vec3(.008,-.004,.02)*(1.-smoothstep(0.,.45,l));
      c*=mix(vec3(1.),vec3(1.08,1.,.9),smoothstep(.5,1.,l));
      c=(c-.5)*1.12+.5;
      vec2 q=vUv-.5; c*=1.-dot(q,q)*.8;
      c=pow(max(c,0.),vec3(1./2.2)); c+=(j-.5)*.024;
      c=mix(c,uTint,uFlash);
      gl_FragColor=vec4(c,1.);
    }`,
}));
post.frustumCulled = false;
const postScene = new THREE.Scene(); postScene.add(post); const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
function resize() {
  const w = frame.clientWidth, h = frame.clientHeight; if (!w || !h) return;
  const W = Math.round(w * renderScale), H = Math.round(h * renderScale);
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  if (rt) rt.dispose(); rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
  post.material.uniforms.tScene.value = rt.texture; post.material.uniforms.uAspect.value = w / h;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  partPts.material.uniforms.uScale.value = glowPts.material.uniforms.uScale.value = H / (2 * Math.tan(THREE.MathUtils.degToRad(30)));
}
new ResizeObserver(resize).observe(frame); resize();

// ---------------------------------------------------------------- controles
const keys = {}, held = { l: false, r: false, b: false }, tap = { p: false, k: false, s: false };
const KEYMAP = { KeyJ: 'p', KeyK: 'k', Space: 's' };
addEventListener('keydown', (e) => { if (e.repeat) return; keys[e.code] = true; if (KEYMAP[e.code]) tap[KEYMAP[e.code]] = true; if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault(); if (e.code === 'Enter' && (state === 'title' || state === 'result')) startMatch(state === 'title'); });
addEventListener('keyup', (e) => { keys[e.code] = false; });
for (const [id, k] of [['bL', 'l'], ['bR', 'r'], ['bB', 'b']]) {
  const el = $(id), set = (v) => (e) => { e.preventDefault(); held[k] = v; el.classList.toggle('hit', v); };
  el.addEventListener('pointerdown', set(true)); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, set(false));
}
for (const [id, k] of [['bP', 'p'], ['bK', 'k'], ['bS', 's']]) { const el = $(id); el.addEventListener('pointerdown', (e) => { e.preventDefault(); tap[k] = true; el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 110); }); }
let heroKey = 'vertice';
document.querySelectorAll('#pick button').forEach((b) => b.addEventListener('click', () => { document.querySelectorAll('#pick button').forEach((o) => o.classList.toggle('on', o === b)); heroKey = b.dataset.h; showcase(); }));

// ---------------------------------------------------------------- som
let audio = null, muted = false;
function initAudio() {
  if (audio) return; try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)(), master = ctx.createGain(); master.gain.value = .5; master.connect(ctx.destination);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220; const pg = ctx.createGain(); pg.gain.value = .1; lp.connect(pg); pg.connect(master);
    for (const f of [55, 55.5, 82.4]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); }
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    audio = { ctx, master, buf };
  } catch (e) { audio = null; }
}
function sfx(kind) {
  if (!audio || muted) return; const { ctx, master, buf } = audio, t = ctx.currentTime, g = ctx.createGain(); g.connect(master);
  if (kind === 'spec') { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(900, t + .25); o.frequency.exponentialRampToValueAtTime(60, t + .7); g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + .7); o.connect(g); o.start(t); o.stop(t + .75); return; }
  const cfg = { hit: [900, .16, .5], heavy: [500, .3, .7], block: [2600, .08, .3], parry: [4000, .25, .45], ko: [300, .9, .8] }[kind];
  const n = ctx.createBufferSource(); n.buffer = buf; const f = ctx.createBiquadFilter(); f.type = kind === 'block' || kind === 'parry' ? 'bandpass' : 'lowpass'; f.frequency.setValueAtTime(cfg[0], t); f.frequency.exponentialRampToValueAtTime(Math.max(60, cfg[0] * .15), t + cfg[1]);
  g.gain.setValueAtTime(cfg[2], t); g.gain.exponentialRampToValueAtTime(.001, t + cfg[1]); n.connect(f); f.connect(g); n.start(t); n.stop(t + cfg[1] + .05);
  if (kind !== 'block' && kind !== 'parry') { const o = ctx.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + .15); const og = ctx.createGain(); og.gain.setValueAtTime(.5, t); og.gain.exponentialRampToValueAtTime(.001, t + .18); o.connect(og); og.connect(master); o.start(t); o.stop(t + .2); }
}
$('mute').addEventListener('click', () => { muted = !muted; $('mute').textContent = 'som: ' + (muted ? 'off' : 'on'); if (audio) audio.master.gain.value = muted ? 0 : .5; });

// ---------------------------------------------------------------- estado
let state = 'title', F = [null, null], ladder = [], stageI = 0, wins = [0, 0], round = 1, timeLeft = 60, phaseT = 0, hitstop = 0, slow = 0, shake = 0, flash = 0, flashTint = [1, 1, 1], toastT = 0, lightning = 0;
const shots = [];
const shotMesh = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(.2, 12, 10), new THREE.MeshBasicMaterial({ fog: false })); m.visible = false; scene.add(m); return m; });
function toast(a, b = '', secs = 1.2) { const t = $('toast'); t.children[0].textContent = a; t.children[1].textContent = b; t.classList.add('on'); toastT = secs; }
function doFlash(v, tint = [1, 1, 1]) { flash = Math.max(flash, v); flashTint = tint; }
function setFighters(a, b) { F.forEach((f) => f && f.dispose()); F = [new Fighter(a), new Fighter(b)]; F[0].meter = F[1].meter = 0; $('n0').textContent = F[0].def.name; $('n1').textContent = F[1].def.name; }
function showcase() { const others = Object.keys(DEFS).filter((k) => k !== heroKey && k !== 'arauto'); setFighters(heroKey, 'arauto'); F[0].reset(-1.5, 1); F[1].reset(1.7, -1); ladder = [...others, 'arauto']; }
function startMatch(fresh) {
  initAudio(); if (audio && audio.ctx.state === 'suspended') audio.ctx.resume();
  if (fresh) stageI = 0; wins = [0, 0]; round = 1;
  setFighters(heroKey, ladder[stageI]);
  $('title').classList.add('hide'); $('result').classList.add('hide'); $('hud').style.opacity = 1; $('pad').classList.add('on');
  startRound();
}
function startRound() {
  F[0].reset(-2.2, 1); F[1].reset(2.2, -1); shots.length = 0; timeLeft = 60; state = 'intro'; phaseT = 0; doFlash(.8);
  toast('Round ' + round, `${F[0].def.name} x ${F[1].def.name}`, 1.3);
}
function endRound(winner) {
  state = 'roundEnd'; phaseT = 0; if (winner >= 0) { wins[winner]++; F[winner].state = 'win'; }
}
$('go').addEventListener('click', () => startMatch(true)); $('again').addEventListener('click', () => startMatch(stageI >= ladder.length));
function showResult(won) {
  state = 'result'; $('pad').classList.remove('on');
  $('rtitle').innerHTML = won ? 'Fenda<br><em>fechada</em>' : 'Você<br><em>caiu</em>';
  $('rtext').textContent = won ? 'O Arauto ficou no chão. Três lutas, três vitórias.' : `${F[1].def.name} levou essa. Segura a defesa e pune quando ele errar o golpe.`;
  $('again').textContent = won ? 'Jogar de novo' : 'Revanche';
  $('result').classList.remove('hide');
}

// ---------------------------------------------------------------- luta
function startAtk(f, kind) { f.state = 'atk'; f.atk = ATK[kind]; f.kind = kind; f.t = 0; f.hitDone = false; if (kind === 'spec') { f.meter = 0; sfx('spec'); doFlash(.25, f.def.lit.map((v) => Math.min(1, v))); slow = Math.max(slow, .25); } }
function applyHit(att, def, a, isShot) {
  const dir = att.x < def.x ? 1 : -1, hx = def.x - dir * .3, c = att.def.lit;
  if (def.state === 'block') {
    if (def.blockT < .2 && !isShot) { // defesa perfeita: sem dano e o atacante fica aberto
      att.state = 'stun'; att.t = .7; att.vx = -dir * 2.5; def.meter = Math.min(100, def.meter + 18); toast('Defesa perfeita', '', .7); sfx('parry'); hitstop = .1; doFlash(.25);
      burst(hx, a.y, [1.6, 1.8, 2.2], 22, 6, .5, -dir); return;
    }
    def.hp -= a.dmg * .15; def.vx = dir * a.push * .5; def.meter = Math.min(100, def.meter + 3); sfx('block'); burst(hx, a.y, [1, 1.1, 1.4], 8, 4, .35, -dir); hitstop = .03;
  } else {
    def.hp -= a.dmg; def.state = 'stun'; def.t = a.stun; def.vx = dir * a.push; def.flash = 1; att.meter = Math.min(100, att.meter + (isShot ? 0 : 10)); def.meter = Math.min(100, def.meter + 6);
    const heavy = a.dmg > 8; sfx(heavy ? 'heavy' : 'hit'); hitstop = heavy ? .1 : .055; shake = Math.max(shake, heavy ? .35 : .15);
    burst(hx, a.y, c, heavy ? 30 : 14, heavy ? 9 : 6, heavy ? .7 : .45, dir); burst(hx, a.y, [2, 1.6, 1], 6, 4, .4, dir);
  }
  if (def.hp <= 0) { def.hp = 0; def.state = 'ko'; def.vx = dir * 7; slow = 1.4; doFlash(.9); shake = .6; sfx('ko'); toast('K.O.', '', 1.6); burst(hx, a.y, c, 60, 12, .9, dir); endRound(F.indexOf(att)); }
}
function stepFighter(f, opp, inp, dt) {
  f.x = clamp(f.x + f.vx * dt, -ARENA, ARENA); f.vx *= Math.exp(-7 * dt);
  if (f.state === 'ko' || f.state === 'win') return;
  if (f.state === 'stun') { f.t -= dt; if (f.t <= 0) f.state = 'idle'; return; }
  if (f.state === 'atk') {
    const a = f.atk; f.t += dt;
    if (f.t >= a.w && !f.hitDone) {
      f.hitDone = true;
      if (f.kind === 'spec') shots.push({ x: f.x + f.facing * .7, dir: f.facing, owner: f, t: 0 });
      else { f.vx += f.facing * (f.kind === 'kick' ? 2.2 : 1.4); if (Math.abs(opp.x - f.x) < a.reach && opp.state !== 'ko') applyHit(f, opp, a, false); }
    }
    if (f.t > a.w + a.a + a.r) f.state = 'idle';
    else if (f.kind === 'punch' && f.hitDone && f.t > a.w + a.a && (inp.p || inp.k)) startAtk(f, inp.k ? 'kick' : 'punch'); // soco emenda em outro golpe
    return;
  }
  f.facing = opp.x >= f.x ? 1 : -1;
  if (inp.s && f.meter >= 100) return startAtk(f, 'spec');
  if (inp.p) return startAtk(f, 'punch');
  if (inp.k) return startAtk(f, 'kick');
  if (inp.b) { if (f.state !== 'block') f.blockT = 0; f.state = 'block'; f.blockT += dt; return; }
  if (inp.m) { f.state = 'walk'; f.walk += dt; f.x = clamp(f.x + inp.m * (inp.m === f.facing ? 3.3 : 2.5) * dt, -ARENA, ARENA); } else f.state = 'idle';
}
// Adversário: decide a cada "tempo de reação", que encurta conforme a escada sobe.
function think(f, opp, dt) {
  const lvl = stageI, ai = f.ai, d = Math.abs(opp.x - f.x), out = { m: 0, p: false, k: false, s: false, b: ai.block > 0 };
  ai.block -= dt; ai.t -= dt;
  const threat = (opp.state === 'atk' && !opp.hitDone && d < opp.atk.reach + .3 && opp.kind !== 'spec') || shots.some((s) => s.owner === opp && Math.abs(s.x - f.x) < 2.2);
  if (threat && ai.block <= 0 && !ai.saw) { ai.saw = true; if (Math.random() < [.22, .42, .62][lvl]) ai.block = rnd(.3, .5); } if (!threat) ai.saw = false;
  if (ai.block > 0) { out.b = true; return out; }
  if (ai.t <= 0) {
    ai.t = [.46, .34, .24][lvl] * rnd(.7, 1.3); const r = Math.random(), agg = [.55, .7, .85][lvl];
    ai.move = 0; ai.do = null;
    if (f.meter >= 100 && d > 2 && r < .6) ai.do = 's';
    else if (opp.state === 'stun' && d < 1.6) ai.do = r < .5 ? 'k' : 'p';
    else if (d < 1.2) ai.do = r < agg * .6 ? 'p' : r < agg ? 'k' : r < agg + .1 ? 'b' : null, ai.move = ai.do ? 0 : -f.facing;
    else if (d < 1.6) ai.do = r < agg * .55 ? 'k' : null, ai.move = ai.do ? 0 : r < .8 ? f.facing : -f.facing;
    else ai.move = r < agg + .1 ? f.facing : r < .95 ? 0 : -f.facing;
    if (ai.do === 'b') { ai.block = .35; ai.do = null; }
  }
  if (ai.do) { out[ai.do] = true; if (ai.do !== 'p' || Math.random() < .5) ai.do = null; }
  out.m = ai.move; return out;
}
function stepFight(dt) {
  const kb = (c) => !!keys[c], p = F[0], e = F[1];
  const inp = { m: ((held.r || kb('KeyD') || kb('ArrowRight')) ? 1 : 0) - ((held.l || kb('KeyA') || kb('ArrowLeft')) ? 1 : 0), p: tap.p, k: tap.k, s: tap.s, b: held.b || kb('KeyL') || kb('KeyS') || kb('ArrowDown') };
  const fighting = state === 'fight', none = { m: 0 };
  stepFighter(p, e, fighting ? inp : none, dt); stepFighter(e, p, fighting ? think(e, p, dt) : none, dt);
  tap.p = tap.k = tap.s = false;
  // Não deixa um atravessar o outro.
  const gap = .85, dx = e.x - p.x; if (Math.abs(dx) < gap && p.state !== 'ko' && e.state !== 'ko') { const push = (gap - Math.abs(dx)) / 2 * (dx >= 0 ? 1 : -1); p.x = clamp(p.x - push, -ARENA, ARENA); e.x = clamp(e.x + push, -ARENA, ARENA); }
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i], tgt = s.owner === p ? e : p; s.x += s.dir * 13 * dt; s.t += dt;
    emit(s.x, 1.35 + rnd(-.1, .1), rnd(-.1, .1), -s.dir * 3, rnd(-1, 1), 0, s.owner.def.lit, .5, .5);
    if (Math.abs(s.x - tgt.x) < .5 && tgt.state !== 'ko' && state === 'fight') { applyHit(s.owner, tgt, ATK.spec, true); shots.splice(i, 1); } else if (Math.abs(s.x) > ARENA + 4) shots.splice(i, 1);
  }
  if (fighting) { timeLeft -= dt; if (timeLeft <= 0) { timeLeft = 0; toast('Tempo', '', 1.4); endRound(p.hp === e.hp ? -1 : p.hp > e.hp ? 0 : 1); } }
}

// ---------------------------------------------------------------- laço
const camPos = new THREE.Vector3(0, 1.6, 9), camLook = new THREE.Vector3(0, 1.3, 0), tmp = new THREE.Vector3();
let last = performance.now(), fpsT = 0, fpsN = 0, hudT = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const real = Math.min(.05, (now - last) / 1000); last = now; if (real <= 0) return;
  const t = now / 1000; slow = Math.max(0, slow - real); hitstop = Math.max(0, hitstop - real);
  const dt = hitstop > 0 ? 0 : real * (slow > 0 ? .28 : 1);

  if (state === 'intro') { phaseT += real; stepFight(dt); if (phaseT > 1.5) { state = 'fight'; toast('Luta!', '', .7); } }
  else if (state === 'fight') stepFight(dt);
  else if (state === 'roundEnd') {
    phaseT += real; stepFight(dt);
    if (phaseT > 3) {
      if (wins[0] >= 2) { stageI++; if (stageI >= ladder.length) showResult(true); else { wins = [0, 0]; round = 1; setFighters(heroKey, ladder[stageI]); startRound(); toast(stageI === ladder.length - 1 ? 'Luta final' : 'Próxima luta', `${F[0].def.name} x ${F[1].def.name}`, 1.6); } }
      else if (wins[1] >= 2) showResult(false); else { round++; startRound(); }
    }
  } else if (state === 'title') { F[0].facing = 1; F[1].facing = -1; }

  updateParticles(dt || real * .2);
  F.forEach((f) => f.draw(dt, t));
  shotMesh.forEach((m, i) => { const s = shots[i]; m.visible = !!s; if (s) { m.position.set(s.x, 1.35, 0); m.scale.setScalar(1 + Math.sin(t * 30) * .15); m.material.color.setRGB(...s.owner.def.lit); addGlow(s.x, 1.35, 0, s.owner.def.lit.map((v) => v * .6), 5); } });
  for (let i = glow.n; i < GLOW_N; i++) glow.size[i] = 0; glow.n = 0; for (const a of ['position', 'aCol', 'aSize']) glowPts.geometry.attributes[a].needsUpdate = true;

  // Câmera lateral: afasta o suficiente pra caber os dois, com leve balanço.
  const mid = (F[0].x + F[1].x) / 2, sep = Math.abs(F[0].x - F[1].x), hh = camera.aspect * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  let dist = clamp((sep / 2 + 1.25) / hh, camera.aspect < 1 ? 6.3 : 5.2, 22); if (state === 'title') dist *= .92;
  shake = Math.max(0, shake - real * 2.2);
  tmp.set(mid + Math.sin(t * .4) * .5 + rnd(-1, 1) * shake * .3, 1.45 + dist * .035 + rnd(-1, 1) * shake * .3, dist); camPos.lerp(tmp, 1 - Math.exp(-5 * real)); camera.position.copy(camPos);
  tmp.set(mid, camera.aspect < 1 ? 1.15 + dist * .06 : 1.2, 0); camLook.lerp(tmp, 1 - Math.exp(-6 * real)); camera.lookAt(camLook);
  sky.position.copy(camera.position);
  if (Math.random() < real * .15) lightning = 1; lightning = Math.max(0, lightning - real * 3.5);
  skyMat.uniforms.uT.value = t; skyMat.uniforms.uFlash.value = lightning * (Math.random() < .7 ? 1 : .3); rim.intensity = 1.15 + lightning * 3;

  const u = post.material.uniforms; u.uBlur.value = slow > 0 ? .5 : 0; u.uT.value = t % 10; flash = Math.max(0, flash - real * 2.2); u.uFlash.value = flash * flash; u.uTint.value.set(...flashTint);
  renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.render(postScene, postCam);

  hudT += real; if (hudT > .06) {
    hudT = 0; for (const i of [0, 1]) { $('h' + i).style.width = clamp(F[i].hp, 0, 100) + '%'; $('m' + i).style.width = clamp(F[i].meter, 0, 100) + '%'; [...$('p' + i).children].forEach((el, k) => el.classList.toggle('on', k < wins[i])); }
    $('timer').textContent = Math.ceil(timeLeft); $('bS').classList.toggle('ready', F[0].meter >= 100 && state === 'fight');
  }
  if (toastT > 0) { toastT -= real; if (toastT <= 0) $('toast').classList.remove('on'); }
  fpsT += real; fpsN++; if (fpsT > 1.5) { const fps = fpsN / fpsT; fpsT = fpsN = 0; if (fps < 42 && renderScale > .7) { renderScale = Math.max(.7, renderScale - .2); resize(); } }
}
showcase();
window.__game = { player: { get s() { return Math.round(F[0].hp); }, get speed() { return Math.round(F[1].hp); } }, get F() { return F; }, tap, held, get state() { return state; }, startRace: () => startMatch(true) };
requestAnimationFrame(tick);
