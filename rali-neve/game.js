// Rali na Neve: jogo de rali arcade em three.js, sem build.
// Estrutura: mundo procedural em pedaços reciclados, carro com modelo de deriva simples,
// três rivais em trilho, e um passe final de tela (desfoque de movimento + correção de cor).
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

const $ = (id) => document.getElementById(id);
const frame = $('frame'), canvas = $('c');

// ---------------------------------------------------------------- utilidades
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), fx), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), fx), fy);
}
function fbm(x, y) { let a = .5, s = 0; for (let i = 0; i < 4; i++) { s += a * vnoise(x, y); x = x * 2.03 + 17; y = y * 2.03 + 17; a *= .5; } return s; }
function rng(seed) { let s = seed * 9301 + 49297; return () => { s = (s * 16807 + 12345) % 2147483647; return (s & 0xffffff) / 0x1000000; }; }

// ---------------------------------------------------------------- pista
// s = distância percorrida. O carro anda no sentido -z, então z = -s.
const STAGE = 4000, LAKE_A = 1750, LAKE_B = 2200;
const roadX = (s) => sstep(40, 220, s) * (22 * Math.sin(s * .0105) + 10 * Math.sin(s * .023 + 1.7) + 1.5 * Math.sin(s * .04 + .6));
const roadDX = (s) => (roadX(s + 1) - roadX(s - 1)) / 2;
const roadCurv = (s) => (roadX(s + 4) - 2 * roadX(s) + roadX(s - 4)) / 16;
const lakeF = (s) => sstep(LAKE_A, LAKE_A + 70, s) * (1 - sstep(LAKE_B - 70, LAKE_B, s));
const LAKE_Y = -.12;
function groundH(u, s) {
  const a = Math.abs(u), x = roadX(s) + u, z = -s;
  const bank = sstep(5.2, 8.5, a) * 1.0;
  const hills = sstep(7, 42, a) * (fbm(x * .02, z * .02) * 9 + fbm(x * .08, z * .08) * 1.6);
  const bumps = (fbm(x * .3, z * .3) - .5) * .14 * sstep(3, 6, a);
  const h = bank + hills + bumps, lk = lakeF(s);
  if (lk <= 0) return h;
  return lerp(h, -.5 + sstep(30, 48, a) * (h + 1.6), lk);
}
const carGroundY = (u, s) => Math.max(groundH(u, s), lakeF(s) > .3 ? LAKE_Y : -9);
const roadLimit = (s) => lerp(7.6, 27, lakeF(s));

// ---------------------------------------------------------------- render
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  $('err').style.display = 'flex'; $('err').textContent = 'Seu navegador não conseguiu iniciar o WebGL. Tenta abrir no Chrome ou Safari atualizado.';
  throw e;
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NoToneMapping; // o tone mapping acontece no passe final

const scene = new THREE.Scene();
const FOG = new THREE.Color(0xd2ac98);
scene.fog = new THREE.FogExp2(FOG, .0040);
const camera = new THREE.PerspectiveCamera(70, 1, .3, 1500);

const SUN = new THREE.Vector3(-.55, .31, -.78).normalize();

const NOISE_GLSL = /* glsl */`
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}
`;

// Céu: gradiente de fim de tarde com sol e nuvens, também usado como mapa de ambiente.
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uSun: { value: SUN } },
  vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_Position.z=gl_Position.w; }`,
  fragmentShader: NOISE_GLSL + /* glsl */`
    varying vec3 vD; uniform vec3 uSun;
    void main(){
      vec3 d=normalize(vD); float y=max(d.y,0.);
      vec3 zen=vec3(.10,.18,.42), mid=vec3(.46,.44,.66), hor=vec3(1.0,.62,.44);
      vec3 c=mix(hor,mid,smoothstep(0.,.22,y)); c=mix(c,zen,smoothstep(.15,.75,y));
      float sd=max(dot(d,uSun),0.);
      c+=vec3(1.6,.9,.45)*pow(sd,6.)*.55 + vec3(6.,4.,2.2)*pow(sd,220.) + vec3(40.,28.,16.)*smoothstep(.9992,.9997,sd);
      vec2 cp=d.xz/(y+.18)*1.4; float cl=smoothstep(.48,.78,fbm(cp+vec2(3.,7.)))*smoothstep(.02,.25,y);
      vec3 cc=mix(vec3(.95,.62,.55),vec3(1.5,1.05,.8),pow(sd,2.));
      c=mix(c,cc,cl*.55);
      if(d.y<0.) c=mix(c,vec3(.75,.72,.78),smoothstep(0.,-.2,d.y));
      gl_FragColor=vec4(c,1.);
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat);
sky.frustumCulled = false; scene.add(sky);
{
  const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene();
  es.add(new THREE.Mesh(sky.geometry, skyMat));
  scene.environment = pm.fromScene(es, 0, .1, 2000).texture;
  scene.environmentIntensity = .55; pm.dispose();
}

scene.add(new THREE.HemisphereLight(0x86a8f0, 0xffc09a, .7));
const sun = new THREE.DirectionalLight(0xffb070, 3.0);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 420 });
sun.shadow.bias = -.0005; sun.shadow.normalBias = .35; sun.shadow.radius = 5;
scene.add(sun, sun.target);

// Montanhas ao fundo (acompanham a câmera, já tingidas de névoa).
const mountains = new THREE.Group();
{
  const r = rng(7), mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  for (let i = 0; i < 16; i++) {
    const ang = i / 16 * Math.PI * 2 + r() * .3, dist = 620 + r() * 160, h = 90 + r() * 150, w = 130 + r() * 130;
    const g = new THREE.ConeGeometry(w, h, 6, 3); const p = g.attributes.position, col = [];
    for (let k = 0; k < p.count; k++) {
      p.setX(k, p.getX(k) + (r() - .5) * w * .22); p.setZ(k, p.getZ(k) + (r() - .5) * w * .22);
      const t = sstep(-.1, .45, p.getY(k) / h); const c = new THREE.Color(0xc3a8ad).lerp(new THREE.Color(0xf6e3d8), t); col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, mat); m.position.set(Math.cos(ang) * dist, h / 2 - 8, Math.sin(ang) * dist); m.rotation.y = r() * 6; mountains.add(m);
  }
}
scene.add(mountains);

// ---------------------------------------------------------------- chão
// Neve com ruído procedural, sulcos de pneu (cor, relevo e brilho) e luz atravessando os barrancos.
const groundMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95, metalness: 0 });
groundMat.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aU; varying float vU; varying vec3 vWP;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvU=aU; vWP=(modelMatrix*vec4(position,1.)).xyz;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vU; varying vec3 vWP; float gH; float gRough; float gBank;' + NOISE_GLSL)
    .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
      float aU_=abs(vU);
      float road=1.-smoothstep(4.6,6.4,aU_);
      float uu=vU+(vn(vec2(vWP.z*.05,3.))-.5)*.7;
      float ra=(abs(uu-1.7)-.85)/.36, rb=(abs(uu+1.7)-.85)/.36; float rut=exp(-ra*ra)+exp(-rb*rb);
      rut*=road*(.5+.5*vn(vec2(vU*2.,vWP.z*.09)));
      float streak=fbm(vec2(vU*2.6,vWP.z*.11));
      float fine=fbm(vWP.xz*1.9), big=fbm(vWP.xz*.13);
      vec3 snow=mix(vec3(.80,.86,.96),vec3(1.),fine*.55+big*.45);
      vec3 packed=mix(vec3(.46,.55,.72),vec3(.90,.93,.98),smoothstep(.25,.75,streak));
      vec3 alb=mix(snow,packed,road*.85);
      alb=mix(alb,vec3(.20,.28,.44),rut*.9);
      diffuseColor.rgb*=alb;
      gH=fine*.07-rut*.07+streak*road*.03;
      gRough=mix(mix(.96,.62,road*streak),.2,rut);
      gBank=smoothstep(5.,9.,aU_);`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=gRough;')
    .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
      { vec3 sp=-vViewPosition; vec3 dpx=dFdx(sp), dpy=dFdy(sp);
        float dhx=dFdx(gH), dhy=dFdy(gH);
        vec3 r1=cross(dpy,normal), r2=cross(normal,dpx); float det=dot(dpx,r1);
        vec3 grad=sign(det)*(dhx*r1+dhy*r2);
        float fade=1./(1.+length(sp)*.04);
        normal=normalize(abs(det)*normal-grad*3.2*fade); }`)
    .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
      totalEmissiveRadiance+=vec3(1.,.52,.38)*.11*gBank;`);
};

// Árvore: tronco + cones empilhados, com neve pintada por vértice.
function treeGeometry() {
  const pos = [], col = [], idx = []; let base = 0;
  const push = (g, c0, c1, h0, h1) => {
    const p = g.attributes.position, ix = g.index;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      const t = sstep(h0, h1, p.getY(i)); const c = c0.clone().lerp(c1, t); col.push(c.r, c.g, c.b);
    }
    for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + base);
    base += p.count;
  };
  const trunk = new THREE.CylinderGeometry(.22, .3, 2.4, 6); trunk.translate(0, 1.2, 0);
  push(trunk, new THREE.Color(0x2a1d18), new THREE.Color(0x2a1d18), 0, 1);
  const green = new THREE.Color(0x1d4028), snowy = new THREE.Color(0xe9eef8);
  for (let i = 0; i < 5; i++) {
    const r = 2.5 - i * .42, h = 2.6, y = 2.2 + i * 1.45;
    const c = new THREE.ConeGeometry(r, h, 8, 2); c.translate(0, y + h / 2, 0);
    push(c, green, snowy, y + h * .15, y + h * .95);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
const TREE_GEO = treeGeometry();
const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, flatShading: true });

function radialTexture(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([o, col]) => g.addColorStop(o, col));
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const SOFT = radialTexture([[0, 'rgba(255,255,255,1)'], [.4, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]);
// Oclusão de ambiente barata: mancha escura no pé de cada árvore.
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const blobMat = new THREE.MeshBasicMaterial({ map: SOFT, color: 0x1c2a4a, transparent: true, opacity: .5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });

const CH_LEN = 60, CH_ROWS = 21, CH_COUNT = 9, TREES = 52;
const U_COLS = [-95, -72, -54, -40, -30, -22, -16, -12, -9.5, -8, -6.8, -5.8, -4.8, -3.2, -1.6, 0, 1.6, 3.2, 4.8, 5.8, 6.8, 8, 9.5, 12, 16, 22, 30, 40, 54, 72, 95];
const dummy = new THREE.Object3D();
function worldH(x, z) { const s = -z; return groundH(x - roadX(s), s); }

class Chunk {
  constructor() {
    const nC = U_COLS.length, n = nC * CH_ROWS;
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const au = new Float32Array(n), idx = [];
    for (let r = 0; r < CH_ROWS; r++) for (let c = 0; c < nC; c++) au[r * nC + c] = U_COLS[c];
    for (let r = 0; r < CH_ROWS - 1; r++) for (let c = 0; c < nC - 1; c++) { const a = r * nC + c, b = a + 1, d = a + nC, e = d + 1; idx.push(a, b, d, b, e, d); }
    this.geo.setAttribute('aU', new THREE.BufferAttribute(au, 1)); this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, groundMat); this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.trees = new THREE.InstancedMesh(TREE_GEO, treeMat, TREES); this.trees.castShadow = true; this.trees.frustumCulled = false;
    this.blobs = new THREE.InstancedMesh(blobGeo, blobMat, TREES); this.blobs.frustumCulled = false; this.blobs.renderOrder = 1;
    scene.add(this.mesh, this.trees, this.blobs); this.index = null;
  }
  build(index) {
    this.index = index; const s0 = index * CH_LEN, nC = U_COLS.length;
    const p = this.geo.attributes.position.array, nr = this.geo.attributes.normal.array;
    for (let r = 0; r < CH_ROWS; r++) {
      const s = s0 + r * (CH_LEN / (CH_ROWS - 1)), cx = roadX(s);
      for (let c = 0; c < nC; c++) {
        const i = (r * nC + c) * 3, u = U_COLS[c], x = cx + u, z = -s, e = .6;
        p[i] = x; p[i + 1] = groundH(u, s); p[i + 2] = z;
        const nx = worldH(x - e, z) - worldH(x + e, z), nz = worldH(x, z - e) - worldH(x, z + e), ny = 2 * e, l = Math.hypot(nx, ny, nz);
        nr[i] = nx / l; nr[i + 1] = ny / l; nr[i + 2] = nz / l;
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true;
    const r = rng(index + 11);
    for (let t = 0; t < TREES; t++) {
      const s = s0 + r() * CH_LEN, side = r() < .5 ? -1 : 1, q = r(), a = 11 + q * q * 62, sc = .75 + r() * .95, rot = r() * 6.28;
      const minA = lerp(11, 36, lakeF(s));
      if (a < minA || s < 0) { dummy.scale.setScalar(0); dummy.position.set(0, -50, 0); dummy.updateMatrix(); this.trees.setMatrixAt(t, dummy.matrix); this.blobs.setMatrixAt(t, dummy.matrix); continue; }
      const u = side * a, y = groundH(u, s);
      dummy.position.set(roadX(s) + u, y - .3, -s); dummy.rotation.set(0, rot, 0); dummy.scale.setScalar(sc); dummy.updateMatrix(); this.trees.setMatrixAt(t, dummy.matrix);
      dummy.position.y = y + .12; dummy.scale.setScalar(sc * 8); dummy.updateMatrix(); this.blobs.setMatrixAt(t, dummy.matrix);
    }
    this.trees.instanceMatrix.needsUpdate = true; this.blobs.instanceMatrix.needsUpdate = true;
  }
}
const chunks = Array.from({ length: CH_COUNT }, () => new Chunk());
function updateChunks(s) {
  const first = Math.floor(s / CH_LEN) - 1; const want = new Set(); for (let i = 0; i < CH_COUNT; i++) want.add(first + i);
  const free = chunks.filter((c) => !want.has(c.index)); chunks.forEach((c) => want.delete(c.index));
  for (const i of want) free.pop().build(i);
}

// ---------------------------------------------------------------- lago (reflexo planar)
const lake = new Reflector(new THREE.PlaneGeometry(260, LAKE_B - LAKE_A + 60), {
  textureWidth: 512, textureHeight: 768, clipBias: .003, multisample: 0,
  shader: {
    name: 'IceShader',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uFog: { value: FOG }, uDens: { value: scene.fog.density } },
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vWP;
      void main(){ vUv=textureMatrix*vec4(position,1.); vec4 w=modelMatrix*vec4(position,1.); vWP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: NOISE_GLSL + /* glsl */`
      uniform sampler2D tDiffuse; uniform vec3 uFog; uniform float uDens; varying vec4 vUv; varying vec3 vWP;
      void main(){
        vec2 p=vWP.xz; float frost=smoothstep(.5,.8,fbm(p*.09)+fbm(p*.9)*.25);
        float scr=smoothstep(.72,.78,vn(vec2(p.x*3.,p.y*.06)))*.25;
        vec2 wob=(vec2(vn(p*.8),vn(p*.8+9.))-.5)*.035;
        vec3 refl=texture2DProj(tDiffuse,vUv+vec4(wob*vUv.w,0.,0.)).rgb;
        vec3 V=normalize(cameraPosition-vWP); float fr=pow(1.-max(V.y,0.),3.);
        vec3 ice=mix(vec3(.07,.11,.20),vec3(.80,.78,.86),clamp(frost+scr,0.,1.));
        vec3 c=mix(ice,refl,mix(.42,.95,fr)*(1.-frost*.82));
        float d=length(cameraPosition-vWP); float f=1.-exp(-uDens*uDens*d*d);
        gl_FragColor=vec4(mix(c,uFog,f),1.);
      }`,
  },
});
lake.rotation.x = -Math.PI / 2;
lake.position.set(roadX((LAKE_A + LAKE_B) / 2), LAKE_Y, -(LAKE_A + LAKE_B) / 2);
scene.add(lake);

// ---------------------------------------------------------------- carros
function labelTexture(text, w, h, bg, fg, font) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = fg; x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, w / 2, h / 2 + 2); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const beamMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  vertexShader: `varying float vT; varying vec3 vN; varying vec3 vV; void main(){ vT=uv.y; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `varying float vT; varying vec3 vN; varying vec3 vV; void main(){ float rim=abs(dot(normalize(vN),normalize(vV))); float t=clamp(vT,0.,1.); float a=t*t*rim*sqrt(rim)*.5; gl_FragColor=vec4(vec3(1.,.86,.6)*a,a); }`,
});
const glowMat = (color) => new THREE.SpriteMaterial({ map: SOFT, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
const tireMat = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: .85 });
const rimMat = new THREE.MeshStandardMaterial({ color: 0xcfd6e4, roughness: .35, metalness: .7 });
const darkMat = new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: .6 });
const glassMat = new THREE.MeshStandardMaterial({ color: 0x0a0d14, roughness: .08, metalness: .6 });
const tailMat = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1a0a, emissiveIntensity: 3.2 });
const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xffd89a, emissiveIntensity: 5 });

function buildCar(hex, name) {
  const car = new THREE.Group(), body = new THREE.Group(); car.add(body);
  // Pintura com neve grudada na parte de baixo.
  const paint = new THREE.MeshPhysicalMaterial({ color: hex, roughness: .32, clearcoat: 1, clearcoatRoughness: .18 });
  paint.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP=position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; float gSn;' + NOISE_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        gSn=smoothstep(.52,.64,fbm(vOP.xz*2.4+vOP.y*3.)*.75+fbm(vOP.zy*7.)*.3+(-vOP.y)*1.1-.1);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.95,1.),gSn);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.95,gSn);');
  };
  const box = (w, h, l, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  box(1.78, .56, 4.0, paint, 0, .68, 0);                       // casco
  box(1.84, .2, 4.06, darkMat, 0, .42, 0);                      // saia e para-choques
  for (const sx of [-1, 1]) for (const sz of [-1.28, 1.28]) box(.2, .34, 1.02, paint, sx * .86, .62, sz); // para-lamas
  const cabGeo = new THREE.BoxGeometry(1.62, .56, 2.25); const cp = cabGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) if (cp.getY(i) > 0) { cp.setX(i, cp.getX(i) * .84); cp.setZ(i, cp.getZ(i) * .74 + .12); }
  cabGeo.computeVertexNormals();
  const cab = new THREE.Mesh(cabGeo, paint); cab.position.set(0, 1.24, .28); cab.castShadow = true; body.add(cab);
  const glass = (w, h, x, y, z, rx, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassMat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0, 'YXZ'); body.add(m); };
  glass(1.3, .46, 0, 1.26, 1.345, -.36, 0);       // traseiro
  glass(1.3, .5, 0, 1.25, -.79, -.62, Math.PI);   // para-brisa
  for (const sx of [-1, 1]) glass(1.75, .38, sx * .765, 1.26, .3, -.21 * 1, sx * Math.PI / 2);
  // Asa traseira com o nome.
  const wing = box(1.74, .07, .44, darkMat, 0, 1.66, 1.82);
  for (const sx of [-1, 1]) box(.06, .32, .3, darkMat, sx * .66, 1.5, 1.8);
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, .2), new THREE.MeshBasicMaterial({ map: labelTexture(name, 512, 64, '#10140f', '#d8ff6a', '800 40px Manrope, Arial, sans-serif') }));
  tag.position.set(0, 1.56, 2.045); body.add(tag); wing.castShadow = true;
  const top = new THREE.Mesh(new THREE.PlaneGeometry(1.6, .34), new THREE.MeshBasicMaterial({ map: labelTexture(name, 512, 108, '#10140f', '#d8ff6a', '800 60px Manrope, Arial, sans-serif') }));
  top.rotation.x = -Math.PI / 2; top.position.set(0, 1.7, 1.82); body.add(top);
  // Luzes.
  for (const sx of [-1, 1]) {
    box(.42, .2, .06, tailMat, sx * .6, .8, 2.0);
    box(.4, .18, .06, lampMat, sx * .6, .78, -2.0);
    const sp = new THREE.Sprite(glowMat(0xff2a12)); sp.scale.setScalar(.55); sp.material.opacity = .55; sp.position.set(sx * .6, .8, 2.08); body.add(sp);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(2.6, 16, 14, 1, true), beamMat); beam.rotation.x = Math.PI / 2; beam.position.set(sx * .5, .78, -10.1); body.add(beam);
    const hs = new THREE.Sprite(glowMat(0xffd9a0)); hs.scale.setScalar(1.3); hs.position.set(sx * .6, .8, -2.1); body.add(hs);
  }
  for (const x of [-.42, -.14, .14, .42]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.11, .11, .08, 12), lampMat); l.rotation.x = Math.PI / 2; l.position.set(x, 1.02, -1.86); body.add(l); }
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(.56, .2), new THREE.MeshBasicMaterial({ map: labelTexture('2020', 128, 48, '#f2f2f2', '#111', '800 34px Manrope, Arial, sans-serif') })); plate.position.set(0, .62, 2.035); body.add(plate);
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, 1.1, 4), darkMat); ant.position.set(.4, 2.0, .3); body.add(ant);
  // Rodas.
  const wheels = [];
  for (const [x, z, front] of [[-.86, -1.28, 1], [.86, -1.28, 1], [-.86, 1.28, 0], [.86, 1.28, 0]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, .4, z); car.add(pivot);
    const w = new THREE.Group(); pivot.add(w);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(.4, .4, .3, 18), tireMat); tire.rotation.z = Math.PI / 2; tire.castShadow = true; w.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .32, 10), rimMat); hub.rotation.z = Math.PI / 2; w.add(hub);
    for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(.32, .07, .3), rimMat); sp.rotation.x = k / 5 * Math.PI; w.add(sp); }
    wheels.push({ pivot, w, front });
  }
  const shadow = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ map: SOFT, color: 0x0a1020, transparent: true, opacity: .55, depthWrite: false })); shadow.scale.set(3.2, 1, 5.6); shadow.position.y = .06; car.add(shadow);
  scene.add(car);
  return { car, body, wheels, spin: 0 };
}

const player = { ...buildCar(0x57d81c, 'ETERNY FILMS'), x: 0, z: 0, yaw: 0, vx: 0, vz: 0, steer: 0, speed: 0, slip: 0, s: 0, u: 0 };
const headLight = new THREE.SpotLight(0xffe2b0, 260, 60, .5, .7, 1.6);
headLight.position.set(0, 1, -1.9); headLight.target.position.set(0, .2, -22); player.car.add(headLight, headLight.target);

const RIVALS = [
  { hex: 0xf4f6fa, name: 'NORDIK', s0: 70, v: 38.5, lane: -1.9 },
  { hex: 0x2459e0, name: 'BOREAL', s0: 150, v: 40.5, lane: 1.8 },
  { hex: 0xe23a2a, name: 'TUNDRA', s0: 240, v: 42, lane: -.6 },
].map((r) => ({ ...r, ...buildCar(r.hex, r.name), s: r.s0, x: 0, z: 0, speed: 0, u: r.lane }));

// Pórticos de largada e chegada.
function arch(s, text) {
  const g = new THREE.Group(), x = roadX(s);
  for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.4, 7, .4), darkMat); p.position.set(sx * 6.6, 3.5, 0); p.castShadow = true; g.add(p); }
  const b = new THREE.Mesh(new THREE.BoxGeometry(13.6, 1.5, .3), new THREE.MeshBasicMaterial({ map: labelTexture(text, 1024, 112, '#10140f', '#7dff8a', '800 76px Manrope, Arial, sans-serif') }));
  b.position.y = 6.6; b.castShadow = true; g.add(b); g.position.set(x, 0, -s); g.rotation.y = -Math.atan(roadDX(s)); scene.add(g);
}
arch(18, 'LARGADA'); arch(STAGE, 'CHEGADA');

// ---------------------------------------------------------------- partículas
const SPRAY_N = 420;
const spray = { pos: new Float32Array(SPRAY_N * 3), vel: new Float32Array(SPRAY_N * 3), life: new Float32Array(SPRAY_N), size: new Float32Array(SPRAY_N), next: 0 };
const sprayGeo = new THREE.BufferGeometry();
sprayGeo.setAttribute('position', new THREE.BufferAttribute(spray.pos, 3));
sprayGeo.setAttribute('aLife', new THREE.BufferAttribute(spray.life, 1));
sprayGeo.setAttribute('aSize', new THREE.BufferAttribute(spray.size, 1));
const sprayMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { uMap: { value: SOFT }, uScale: { value: 600 }, uCol: { value: new THREE.Color(0xfff1e6) } },
  vertexShader: `attribute float aLife; attribute float aSize; uniform float uScale; varying float vA;
    void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; float l=clamp(aLife,0.,1.); vA=l*smoothstep(1.,.85,l); gl_PointSize=aLife>0.?aSize*(1.6-l*.6)*uScale/-mv.z:0.; }`,
  fragmentShader: `uniform sampler2D uMap; uniform vec3 uCol; varying float vA; void main(){ float a=texture2D(uMap,gl_PointCoord).a*vA*.55; if(a<.01) discard; gl_FragColor=vec4(uCol*1.15,a); }`,
});
const sprayPts = new THREE.Points(sprayGeo, sprayMat); sprayPts.frustumCulled = false; sprayPts.renderOrder = 3; scene.add(sprayPts);
function emit(x, y, z, vx, vy, vz, size) {
  const i = spray.next = (spray.next + 1) % SPRAY_N;
  spray.pos.set([x, y, z], i * 3); spray.vel.set([vx, vy, vz], i * 3); spray.life[i] = 1; spray.size[i] = size;
}
function carSpray(c, yaw, speed, slip, dt) {
  const rate = (speed * .9 + Math.abs(slip) * 5) * dt; let n = Math.floor(rate + Math.random());
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = -fz, rz = fx;
  while (n-- > 0) {
    const side = Math.random() < .5 ? -1 : 1, k = .25 + Math.random() * .2;
    emit(c.position.x - fx * 1.7 + rx * side * .86, c.position.y + .25, c.position.z - fz * 1.7 + rz * side * .86,
      fx * speed * k * .35 + rx * (side * 1.5 + slip * .5) + (Math.random() - .5) * 2, 1.2 + Math.random() * 3.2 + speed * .04, fz * speed * k * .35 + rz * (side * 1.5 + slip * .5) + (Math.random() - .5) * 2,
      .16 + Math.random() * .3);
  }
}
function updateSpray(dt) {
  for (let i = 0; i < SPRAY_N; i++) {
    if (spray.life[i] <= 0) continue; const j = i * 3;
    spray.life[i] -= dt * 1.15; spray.vel[j + 1] -= 7 * dt;
    spray.pos[j] += spray.vel[j] * dt; spray.pos[j + 1] += spray.vel[j + 1] * dt; spray.pos[j + 2] += spray.vel[j + 2] * dt;
    spray.vel[j] *= 1 - 1.5 * dt; spray.vel[j + 2] *= 1 - 1.5 * dt;
  }
  sprayGeo.attributes.position.needsUpdate = true; sprayGeo.attributes.aLife.needsUpdate = true; sprayGeo.attributes.aSize.needsUpdate = true;
}
// Neve caindo: os flocos vivem numa caixa que se repete em volta da câmera.
const flakes = (() => {
  const N = 700, p = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) p[i] = Math.random() * 60;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uMap: { value: SOFT }, uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uScale: { value: 600 } },
    vertexShader: `uniform float uT; uniform vec3 uCam; uniform float uScale; varying float vA;
      void main(){ vec3 p=position+vec3(sin(uT*.7+position.y)*.6+uT*1.5,-uT*3.2,0.); p=mod(p-uCam,60.)-30.+uCam;
        vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; vA=smoothstep(30.,18.,length(p-uCam)); gl_PointSize=min(.11*uScale/-mv.z,uScale*.012); }`,
    fragmentShader: `uniform sampler2D uMap; varying float vA; void main(){ gl_FragColor=vec4(vec3(1.2,1.1,1.05),texture2D(uMap,gl_PointCoord).a*vA*.8); }`,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 4; scene.add(pts); return m;
})();

// ---------------------------------------------------------------- passe final
// Desfoque radial de movimento (o carro fica nítido), tone mapping, correção de cor, vinheta e grão.
let rt = null, renderScale = Math.min(window.devicePixelRatio || 1, 1.75);
const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false, toneMapped: false,
  uniforms: { tScene: { value: null }, uBlur: { value: 0 }, uCenter: { value: new THREE.Vector2(.5, .4) }, uAspect: { value: 1 }, uT: { value: 0 }, uFlash: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tScene; uniform float uBlur, uAspect, uT, uFlash; uniform vec2 uCenter; varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    void main(){
      vec2 dir=vUv-uCenter; float dist=length(dir*vec2(uAspect,1.));
      float amt=uBlur*smoothstep(.13,.7,dist)*.16;
      float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+uT)*43758.5453);
      vec3 c=vec3(0.);
      for(int i=0;i<10;i++){ float t=(float(i)+j)/10.; c+=texture2D(tScene,vUv-dir*amt*t).rgb; }
      c/=10.;
      c*=.92; c=aces(c);
      float l=dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(l),c,1.14);
      c+=vec3(-.012,.006,.022)*(1.-smoothstep(0.,.5,l));
      c*=mix(vec3(1.),vec3(1.06,1.,.92),smoothstep(.45,1.,l));
      c=(c-.5)*1.12+.5;
      vec2 q=vUv-.5; c*=1.-dot(q,q)*.55;
      c=pow(max(c,0.),vec3(1./2.2));
      c+=(j-.5)*.022;
      c=mix(c,vec3(1.),uFlash);
      gl_FragColor=vec4(c,1.);
    }`,
}));
post.frustumCulled = false;
const postScene = new THREE.Scene(); postScene.add(post);
const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

function resize() {
  const w = frame.clientWidth, h = frame.clientHeight; if (!w || !h) return;
  renderer.setPixelRatio(1); renderer.setSize(Math.round(w * renderScale), Math.round(h * renderScale), false);
  const W = Math.round(w * renderScale), H = Math.round(h * renderScale);
  if (rt) rt.dispose();
  rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4, depthBuffer: true });
  post.material.uniforms.tScene.value = rt.texture; post.material.uniforms.uAspect.value = w / h;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  sprayMat.uniforms.uScale.value = flakes.uniforms.uScale.value = H / (2 * Math.tan(THREE.MathUtils.degToRad(35)));
}
new ResizeObserver(resize).observe(frame); resize();

// ---------------------------------------------------------------- controles
const keys = {}; const touch = { l: false, r: false, b: false };
addEventListener('keydown', (e) => { keys[e.code] = true; if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault(); if (e.code === 'Enter' && state !== 'race' && state !== 'count') startRace(); });
addEventListener('keyup', (e) => { keys[e.code] = false; });
for (const [id, k] of [['tl', 'l'], ['tr', 'r'], ['tb', 'b']]) {
  const el = $(id); const set = (v) => (e) => { e.preventDefault(); touch[k] = v; el.classList.toggle('hit', v); };
  el.addEventListener('pointerdown', set(true)); el.addEventListener('pointerup', set(false)); el.addEventListener('pointercancel', set(false)); el.addEventListener('pointerleave', set(false));
}
if (matchMedia('(pointer: coarse)').matches) $('touch').classList.add('on');
addEventListener('touchstart', () => $('touch').classList.add('on'), { once: true });

// ---------------------------------------------------------------- som
let audio = null, muted = false;
function initAudio() {
  if (audio) return; try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = ctx.createGain(); master.gain.value = .0; master.connect(ctx.destination);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.connect(master);
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(); o1.type = 'sawtooth'; o2.type = 'square'; const g2 = ctx.createGain(); g2.gain.value = .35;
    o1.connect(lp); o2.connect(g2); g2.connect(lp); o1.start(); o2.start();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = ctx.createBufferSource(); n.buffer = buf; n.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = .6;
    const ng = ctx.createGain(); ng.gain.value = 0; n.connect(bp); bp.connect(ng); ng.connect(master); n.start();
    audio = { ctx, master, o1, o2, lp, ng };
  } catch (e) { audio = null; }
}
function updateAudio(speed, slip, on) {
  if (!audio) return; const t = audio.ctx.currentTime;
  const gear = Math.min(4, Math.floor(speed / 10.5)), rpm = (speed - gear * 10.5) / 10.5, f = 62 + gear * 9 + rpm * 62;
  audio.o1.frequency.setTargetAtTime(f, t, .05); audio.o2.frequency.setTargetAtTime(f * .5, t, .05);
  audio.lp.frequency.setTargetAtTime(500 + speed * 22, t, .1);
  audio.ng.gain.setTargetAtTime(Math.min(.5, speed * .006 + Math.abs(slip) * .03), t, .1);
  audio.master.gain.setTargetAtTime(on && !muted ? .11 : 0, t, .15);
}
$('mute').addEventListener('click', () => { muted = !muted; $('mute').textContent = 'som: ' + (muted ? 'off' : 'on'); });

// ---------------------------------------------------------------- estado do jogo
let state = 'title', raceTime = 0, countT = 0, lastPos = 4, finishPos = 0, flash = 0, toastT = 0, lakeAnnounced = false, titleT = 0;
const bar = $('bar'); for (let i = 0; i < 14; i++) bar.appendChild(document.createElement('i'));
const SEG_COLORS = ['#fff', '#fff', '#fff', '#fff', '#fff', '#fff', '#fff', '#e4ff5a', '#e4ff5a', '#c9ff5a', '#9dff6a', '#7dff8a', '#5dffa0', '#5dffa0'];
function toast(a, b, secs = 2.6) { const t = $('toast'); t.children[0].textContent = a; t.children[1].textContent = b || ''; t.classList.add('on'); toastT = secs; }
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

function resetWorld() {
  Object.assign(player, { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, steer: 0, speed: 0, slip: 0, s: 0, u: 0 });
  RIVALS.forEach((r) => { r.s = r.s0; r.speed = 0; r.u = r.lane; });
  raceTime = 0; lastPos = 4; lakeAnnounced = false; spray.life.fill(0);
  camPos.set(0, 3, 9);
}
function startRace() {
  initAudio(); if (audio && audio.ctx.state === 'suspended') audio.ctx.resume();
  resetWorld(); state = 'count'; countT = 0; flash = 1;
  $('title').classList.add('hide'); $('result').classList.add('hide'); $('hud').style.opacity = 1;
}
$('go').addEventListener('click', startRace); $('again').addEventListener('click', startRace);

function finish() {
  state = 'done'; finishPos = lastPos;
  $('rpos').textContent = 'P' + finishPos;
  $('rtitle').textContent = finishPos === 1 ? 'Venceu.' : finishPos === 2 ? 'Quase.' : 'Dá pra mais.';
  $('rtext').textContent = `Tempo: ${fmt(raceTime)}. ` + (finishPos === 1 ? 'De P4 pra P1 em 4 km de neve.' : 'Freia antes da curva, solta no meio e segura o carro por dentro. No lago, toque leve no volante.');
  $('result').classList.remove('hide');
}

// ---------------------------------------------------------------- física
function drivePlayer(dt, steerIn, brake, throttle) {
  const p = player; p.steer = lerp(p.steer, steerIn, 1 - Math.exp(-9 * dt));
  const sp = Math.hypot(p.vx, p.vz);
  p.yaw += p.steer * 2.0 * clamp(sp / 10, 0, 1) / (1 + sp * .013) * dt;
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
  let fwd = p.vx * fx + p.vz * fz, lx = p.vx - fx * fwd, lz = p.vz - fz * fwd;
  const lk = lakeF(p.s), a = Math.abs(p.u), off = sstep(5.2, 7.5, a) * (1 - lk);
  const VMAX = 49.5 - off * 22;
  if (brake) fwd = Math.max(0, fwd - 26 * dt); else if (throttle) fwd += 15 * Math.max(0, 1 - fwd / VMAX) * dt;
  if (fwd > VMAX) fwd -= (fwd - VMAX) * 2.5 * dt;
  fwd -= fwd * (.02 + Math.abs(p.steer) * .05) * dt;
  const grip = lerp(3.4, 1.35, lk) + off * 2 + (brake ? 1.2 : 0), k = Math.exp(-grip * dt); lx *= k; lz *= k;
  p.vx = fx * fwd + lx; p.vz = fz * fwd + lz;
  p.x += p.vx * dt; p.z += p.vz * dt; p.s = -p.z; p.u = p.x - roadX(p.s);
  const lim = roadLimit(p.s);
  if (Math.abs(p.u) > lim) { // barranco: empurra de volta e rouba velocidade
    const sg = Math.sign(p.u); p.u = sg * lim; p.x = roadX(p.s) + p.u;
    const tx = roadDX(p.s), vout = p.vx + tx * p.vz; if (vout * sg > 0) p.vx -= vout * 1.25;
    p.vx *= .985; p.vz *= .985; p.yaw = lerp(p.yaw, Math.atan(-tx), .04);
  }
  if (p.z > 3) { p.z = 3; p.vz = Math.min(p.vz, 0); }
  p.speed = Math.hypot(p.vx, p.vz); p.slip = lx * -fz + lz * fx; // componente lateral, com sinal
  for (const r of RIVALS) { // encostou em rival
    const ds = r.s - p.s, dx = p.x - r.x;
    if (Math.abs(ds) < 4.1 && Math.abs(dx) < 1.95) {
      const sg = dx >= 0 ? 1 : -1; p.x += sg * (1.95 - Math.abs(dx)) * .6; p.vx += sg * 2.2;
      if (ds > 0 && fwd > r.speed) { const cut = (fwd - r.speed) * .5; p.vx -= fx * cut; p.vz -= fz * cut; }
    }
  }
}
function autoSteer(look = 26) {
  const p = player, ts = p.s + look, dx = roadX(ts) - p.x, dz = -ts - p.z;
  let d = Math.atan2(-dx, -dz) - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); return clamp(d * 2.6, -1, 1);
}
function placeCar(c, x, z, yaw, s, u, speed, steer, roll, dt) {
  const y = carGroundY(u, s), yf = carGroundY(u, s + 1.4), yb = carGroundY(u, s - 1.4);
  c.car.position.set(x, y, z); c.car.rotation.set(Math.atan2(yf - yb, 2.8) * .8, yaw, 0, 'YXZ');
  c.body.rotation.z = lerp(c.body.rotation.z, roll, 1 - Math.exp(-6 * dt));
  c.body.position.y = Math.sin(performance.now() * .02 + x) * .012 * Math.min(1, speed / 20);
  c.spin -= speed / .4 * dt;
  for (const w of c.wheels) { w.w.rotation.x = c.spin; if (w.front) w.pivot.rotation.y = steer * .42; }
}
function updateRivals(dt, moving) {
  for (const r of RIVALS) {
    const target = moving ? r.v * (1 - Math.min(.3, Math.abs(roadCurv(r.s + 20)) * 26)) * (1 - lakeF(r.s) * .07) : 0;
    r.speed = lerp(r.speed, target, 1 - Math.exp(-.9 * dt)); r.s += r.speed * dt;
    r.u = r.lane + Math.sin(r.s * .013 + r.s0) * 1.1;
    r.x = roadX(r.s) + r.u; r.z = -r.s;
    const yaw = Math.atan(-roadDX(r.s));
    placeCar(r, r.x, r.z, yaw, r.s, r.u, r.speed, -roadCurv(r.s + 8) * 60, roadCurv(r.s) * 30, dt);
    if (Math.abs(r.s - player.s) < 160 && r.speed > 4) carSpray(r.car, yaw, r.speed * .6, roadCurv(r.s) * 300, dt);
  }
}

// ---------------------------------------------------------------- câmera
const camPos = new THREE.Vector3(0, 3, 9), camLook = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
function chaseCam(dt, snap) {
  const p = player, sp = p.speed, vyaw = sp > 3 ? Math.atan2(-p.vx, -p.vz) : p.yaw;
  let d = vyaw - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); const cyaw = p.yaw + d * .55;
  const portrait = camera.aspect < 1, dist = (portrait ? 5.7 : 6.6) + sp * .02, y = carGroundY(p.u, p.s);
  tmp.set(p.x + Math.sin(cyaw) * dist, y + (portrait ? 2.9 : 2.5), p.z + Math.cos(cyaw) * dist);
  tmp.y = Math.max(tmp.y, worldH(tmp.x, tmp.z) + 1.2);
  camPos.lerp(tmp, snap ? 1 : 1 - Math.exp(-7 * dt));
  const k = (sp / 50) ** 2 * .05; camera.position.copy(camPos).add(tmp2.set((Math.random() - .5) * k, (Math.random() - .5) * k, 0));
  tmp.set(p.x - Math.sin(p.yaw) * 7, y + (portrait ? 2.7 : 1.3), p.z - Math.cos(p.yaw) * 7);
  camLook.lerp(tmp, snap ? 1 : 1 - Math.exp(-10 * dt)); camera.lookAt(camLook);
  const base = portrait ? 66 : 54; camera.fov = lerp(camera.fov, base + 16 * (sp / 50) ** 2, 1 - Math.exp(-4 * dt)); camera.updateProjectionMatrix();
}
// Câmeras de apresentação na tela inicial.
const SHOTS = [
  (p, t) => [[4.4, .7, 5.6 - t * .3], [0, .9, -1.2], 46],
  (p, t) => [[-.2, 1.7, 5.2 + t * .2], [0, 1.0, -12], 62],
  (p, t) => [[-5.2 + t * .3, 1.1, -8.5], [0, .8, 0], 46],
  (p, t) => [[.6, 9 - t * .4, 9], [0, .6, -4], 52],
];
function titleCam(dt) {
  titleT += dt; const shotLen = 4.2, i = Math.floor(titleT / shotLen) % SHOTS.length, t = titleT % shotLen, p = player;
  const [o, l, fov] = SHOTS[i](p, t), c = Math.cos(p.yaw), s = Math.sin(p.yaw), y = carGroundY(p.u, p.s);
  const loc = (v, out) => out.set(p.x + v[0] * c + v[2] * s, y + v[1], p.z - v[0] * s + v[2] * c);
  loc(o, camera.position); camera.position.y = Math.max(camera.position.y, worldH(camera.position.x, camera.position.z) + .35);
  loc(l, camLook); camera.lookAt(camLook);
  camera.fov = camera.aspect < 1 ? fov + 16 : fov; camera.updateProjectionMatrix(); camPos.copy(camera.position);
  if (t < dt * 1.5) flash = .35;
}

// ---------------------------------------------------------------- laço principal
let last = performance.now(), fpsT = 0, fpsN = 0, hudT = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(.05, (now - last) / 1000); last = now; if (dt <= 0) return;
  const p = player;

  if (state === 'title' || state === 'done') {
    if (p.s > STAGE - 300 && state === 'title') resetWorld();
    drivePlayer(dt, autoSteer(), false, p.speed < (state === 'done' ? 24 : 36));
    updateRivals(dt, true);
  } else if (state === 'count') {
    const prev = Math.floor(countT); countT += dt; const cur = Math.floor(countT);
    if (cur !== prev || countT === dt) { const el = $('count'); el.textContent = cur >= 3 ? 'VAI' : 3 - cur; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
    updateRivals(dt, countT >= 3);
    if (countT >= 3) state = 'race';
  }
  if (state === 'race') {
    raceTime += dt;
    const steerIn = ((keys.ArrowLeft || keys.KeyA || touch.l) ? 1 : 0) - ((keys.ArrowRight || keys.KeyD || touch.r) ? 1 : 0);
    const brake = keys.ArrowDown || keys.KeyS || keys.Space || touch.b || (touch.l && touch.r);
    drivePlayer(dt, steerIn, brake, true); updateRivals(dt, true);
    const pos = 1 + RIVALS.filter((r) => r.s > p.s).length;
    if (pos < lastPos) { toast('P' + pos, pos === 1 ? 'Liderança. Agora segura.' : 'Ultrapassagem limpa.'); flash = .25; }
    else if (pos > lastPos) toast('P' + pos, 'Perdeu a posição.');
    lastPos = pos;
    if (!lakeAnnounced && p.s > LAKE_A - 40) { lakeAnnounced = true; toast('Lago congelado', 'Menos aderência. Volante leve.', 3.4); }
    if (p.s >= STAGE) finish();
  }

  const roll = clamp(-p.slip * .035 - p.steer * p.speed * .0016, -.12, .12);
  placeCar(p, p.x, p.z, p.yaw, p.s, p.u, p.speed, p.steer, roll, dt);
  if (p.speed > 3) carSpray(p.car, p.yaw, p.speed, p.slip, dt);
  updateSpray(dt); updateChunks(p.s);

  if (state === 'title') titleCam(dt); else chaseCam(dt, state === 'count' && countT < .1);

  // Mundo que acompanha a câmera.
  sky.position.copy(camera.position); mountains.position.set(camera.position.x, 0, camera.position.z);
  sun.target.position.set(p.x, 0, p.z - 25); sun.position.copy(sun.target.position).addScaledVector(SUN, 200);
  lake.visible = p.s > LAKE_A - 420 && p.s < LAKE_B + 120;
  flakes.uniforms.uT.value = now / 1000; flakes.uniforms.uCam.value.copy(camera.position);

  // Passe final.
  const u = post.material.uniforms;
  tmp.set(p.x, p.car.position.y + .9, p.z).project(camera); u.uCenter.value.set(clamp(tmp.x * .5 + .5, .2, .8), clamp(tmp.y * .5 + .5, .2, .8));
  u.uBlur.value = state === 'title' ? .25 : sstep(14, 50, p.speed); u.uT.value = now / 1000 % 10;
  flash = Math.max(0, flash - dt * 1.6); u.uFlash.value = flash * flash;
  renderer.setRenderTarget(rt); renderer.render(scene, camera);
  renderer.setRenderTarget(null); renderer.render(postScene, postCam);

  updateAudio(p.speed, p.slip, state === 'race' || state === 'count');

  // HUD.
  hudT += dt; if (hudT > .08) {
    hudT = 0; $('pos').textContent = 'P' + (state === 'done' ? finishPos : lastPos);
    $('spd').firstChild.nodeValue = Math.round(p.speed * 3.6); $('timer').textContent = fmt(raceTime);
    const seg = Math.floor(clamp(p.s / STAGE, 0, 1) * 14 + .001); for (let i = 0; i < 14; i++) bar.children[i].style.background = i < seg ? SEG_COLORS[i] : '';
  }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.remove('on'); }

  // Resolução dinâmica: se o aparelho não segura, baixa a nitidez antes de travar.
  fpsT += dt; fpsN++; if (fpsT > 1.5) {
    const fps = fpsN / fpsT; fpsT = fpsN = 0;
    if (fps < 42 && renderScale > .7) { renderScale = Math.max(.7, renderScale - .2); if (renderScale < 1.05 && sun.shadow.mapSize.x > 1024) { sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; } resize(); }
  }
}
resetWorld(); updateChunks(0); camLook.set(0, 1, -10);
window.__game = { player, RIVALS, warp(s2) { player.z = -s2; player.x = roadX(s2); player.yaw = Math.atan(-roadDX(s2)); player.vx = 0; player.vz = -42; }, get state() { return state; }, startRace };
requestAnimationFrame(tick);
