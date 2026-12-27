// Contramão: corrida arcade urbana em three.js, sem build.
// Mundo procedural em pedaços reciclados ao longo de uma avenida; cada mapa é um conjunto
// de parâmetros (traçado, céu, luz, cenário). Carrocerias são superfícies modeladas por seções.
import * as THREE from 'three';

const $ = (id) => document.getElementById(id);
const frame = $('frame'), canvas = $('c');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function rng(seed) { let s = seed * 9301 + 49297; return () => { s = (s * 16807 + 12345) % 2147483647; return (s & 0xffffff) / 0x1000000; }; }

// ---------------------------------------------------------------- mapas
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const MAPS = {
  centro: {
    name: 'Centro', sub: 'Noite, asfalto molhado', W: 8, curve: [[20, .0085, 0], [9, .021, 1.7]], kind: 'city', bH: [34, 150], win: 1.5, wet: .85, lamp: 1.6, lot: [.05, .05, .06],
    sky: { zen: [.008, .012, .035], mid: [.03, .035, .08], hor: [.22, .12, .16], sun: [.5, .6, 1], sunI: .25, cloud: .35, stars: 1 }, sunDir: V3(.4, .5, -.6),
    fog: [0x0c0e16, .0042], hemi: [0x4c5262, 0x2a2420, .65], sunL: [0x9aa2b4, .4], env: 1.0, expo: 1.15, shadows: false, head: 1,
  },
  orla: {
    name: 'Orla', sub: 'Pôr do sol na beira-mar', W: 7.5, curve: [[26, .0075, .4], [8, .019, 2.1]], kind: 'coast', bH: [9, 34], win: .35, wet: .1, lamp: .25, lot: [.42, .36, .27],
    sky: { zen: [.10, .18, .42], mid: [.46, .40, .60], hor: [1.05, .62, .40], sun: [1.6, .9, .45], sunI: 1, cloud: .55, stars: 0 }, sunDir: V3(-.62, .2, -.76),
    fog: [0xd6a88e, .0026], hemi: [0x88a6f0, 0xffc09a, .75], sunL: [0xffae6a, 3], env: .7, expo: .95, shadows: true, head: .5,
  },
  viaduto: {
    name: 'Viaduto', sub: 'Amanhecer com neblina', W: 7, curve: [[30, .006, 1.1], [7, .017, .3]], kind: 'bridge', bH: [70, 190], win: .5, wet: .25, lamp: .5, lot: [.16, .17, .2],
    sky: { zen: [.22, .36, .66], mid: [.62, .60, .74], hor: [1.0, .72, .62], sun: [1.3, .95, .7], sunI: .8, cloud: .4, stars: 0 }, sunDir: V3(.55, .24, -.8),
    fog: [0xc3b9c6, .0062], hemi: [0xa9bff0, 0xd8b8a8, .9], sunL: [0xffd2a6, 2.2], env: .8, expo: .95, shadows: true, head: .4,
  },
  porto: {
    name: 'Porto', sub: 'Chuva entre contêineres', W: 8, curve: [[15, .011, 2.2], [11, .024, .9]], kind: 'port', bH: [10, 22], win: .8, wet: 1, lamp: 1.1, lot: [.09, .09, .1],
    sky: { zen: [.10, .12, .15], mid: [.20, .22, .25], hor: [.34, .36, .38], sun: [1, 1, 1], sunI: 0, cloud: 1, stars: 0 }, sunDir: V3(.3, .8, -.4),
    fog: [0x4a5058, .0058], hemi: [0x9aa6b8, 0x4a4640, 1.0], sunL: [0xcfd8e6, .7], env: 1, expo: 1.1, shadows: false, head: .9, rain: true,
  },
};
let M = MAPS.centro, mapKey = 'centro';

// s = distância percorrida; o carro anda no sentido -z, então z = -s.
const STAGE = 5000;
const roadX = (s) => { let x = 0; for (const [a, f, p] of M.curve) x += a * (Math.sin(s * f + p) - Math.sin(p)); return sstep(60, 300, s) * x; };
const roadDX = (s) => (roadX(s + 1) - roadX(s - 1)) / 2;
const roadCurv = (s) => (roadX(s + 4) - 2 * roadX(s) + roadX(s - 4)) / 16;
const roadYaw = (s) => Math.atan(-roadDX(s));
function groundH(u, s) {
  const a = Math.abs(u), W = M.W;
  if (M.kind === 'bridge') return a < W + 1.5 ? 0 : -sstep(W + 1.5, W + 1.8, a) * 36;
  const walk = sstep(W, W + .25, a) * .16;
  if (M.kind === 'coast' && u < 0) return walk - sstep(W + 4.5, W + 22, a) * 2.6;
  return walk;
}
const worldH = (x, z) => groundH(x - roadX(-z), -z);

// ---------------------------------------------------------------- render
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
catch (e) { $('err').style.display = 'flex'; $('err').textContent = 'Seu navegador não conseguiu iniciar o WebGL. Tenta no Chrome ou Safari atualizado.'; throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0, .004);
const camera = new THREE.PerspectiveCamera(60, 2, .3, 1600);
const NOISE_GLSL = /* glsl */`
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}
`;
const skyU = { uSun: { value: V3(0, 1, 0) }, uZen: { value: V3(0, 0, 0) }, uMid: { value: V3(0, 0, 0) }, uHor: { value: V3(0, 0, 0) }, uSunC: { value: V3(1, 1, 1) }, uSunI: { value: 1 }, uCloud: { value: .5 }, uStars: { value: 0 } };
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
  vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w; }`,
  fragmentShader: NOISE_GLSL + /* glsl */`
    varying vec3 vD; uniform vec3 uSun,uZen,uMid,uHor,uSunC; uniform float uSunI,uCloud,uStars;
    void main(){
      vec3 d=normalize(vD); float y=max(d.y,0.);
      vec3 c=mix(uHor,uMid,smoothstep(0.,.2,y)); c=mix(c,uZen,smoothstep(.12,.7,y));
      float sd=max(dot(d,uSun),0.);
      c+=uSunC*uSunI*(pow(sd,6.)*.5+pow(sd,200.)*4.+smoothstep(.9992,.9997,sd)*24.);
      c+=vec3(1.)*uStars*step(.9975,h21(floor(d.xz/(y+.3)*220.)))*smoothstep(.1,.4,y)*.8;
      vec2 cp=d.xz/(y+.18)*1.4; float cl=smoothstep(.75-uCloud*.5,.95-uCloud*.35,fbm(cp+vec2(3.,7.))+uCloud*.25)*smoothstep(.02,.22,y);
      vec3 cc=mix(uMid*.75,uHor*1.25+uSunC*uSunI*.3,pow(sd,2.));
      c=mix(c,cc,cl*.7);
      if(d.y<0.) c=mix(c,uHor*.55,smoothstep(0.,-.2,d.y));
      gl_FragColor=vec4(c,1.);
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat); sky.frustumCulled = false; scene.add(sky);
const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1); sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 10, far: 420 }); sun.shadow.bias = -.0005; sun.shadow.normalBias = .3; sun.shadow.radius = 4;
scene.add(sun, sun.target);
let envTex = null;

function radialTexture(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([o, col]) => g.addColorStop(o, col));
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const SOFT = radialTexture([[0, 'rgba(255,255,255,1)'], [.4, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)']]);

// ---------------------------------------------------------------- mundo
const world = new THREE.Group(); scene.add(world);
const CH_LEN = 60, CH_ROWS = 16, CH_COUNT = 9, BOX_N = 44, LAMP_N = 4, PROP_N = 20;
let U_COLS = [], chunks = [], mats = {};
const dummy = new THREE.Object3D(), tmpC = new THREE.Color(), f3 = (v) => v.map((n) => n.toFixed(3)).join(',');

function makeMaterials() {
  const W = M.W.toFixed(2), key = mapKey;
  const ground = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9 });
  ground.customProgramCacheKey = () => 'g' + key;
  ground.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aU; varying float vU; varying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvU=aU; vWP=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vU; varying vec3 vWP; float gR; vec3 gE;' + NOISE_GLSL)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        float a=abs(vU), s=-vWP.z, W=${W};
        float n=fbm(vWP.xz*1.6), big=fbm(vWP.xz*.09);
        vec3 asp=mix(vec3(.030,.032,.037),vec3(.085,.085,.09),n*.7+big*.3);
        float dash=step(abs(a-W*.5),.075)*step(.45,fract(s/9.));
        float edge=step(abs(a-(W-.4)),.07);
        float cen=step(abs(a-.16),.055);
        asp=mix(asp,vec3(.70,.70,.66),clamp(dash+edge,0.,1.)*(.55+.45*n));
        asp=mix(asp,vec3(.75,.55,.08),cen*(.6+.4*n));
        float wet=${M.wet.toFixed(2)}*smoothstep(.25,.6,big+n*.35);
        vec2 t=abs(fract(vec2(vU,s)/1.3)-.5); float joint=step(.47,max(t.x,t.y));
        vec3 walk=vec3(.30,.29,.28)*(.75+.5*n)*(1.-joint*.45);
        vec3 lot=vec3(${f3(M.lot)})*(.7+.6*big)*(.8+.4*n);
        float road=1.-step(W,a), isWalk=(1.-road)*(1.-step(W+4.2,a));
        vec3 alb=mix(lot,walk,isWalk); alb=mix(alb,asp,road);
        alb=mix(alb,vec3(.5,.5,.48),step(W,a)*(1.-step(W+.3,a)));
        diffuseColor.rgb*=alb;
        gR=mix(.92,mix(.8,.1,wet),road);
        float e1=(mod(s,30.)-15.)/8., e2=(a-W)/8.;
        gE=vec3(1.,.72,.42)*${M.lamp.toFixed(2)}*exp(-e1*e1-e2*e2)*alb*2.2;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=gR;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=gE;');
  };
  // Prédios (janelas) e contêineres (ranhuras) saem do mesmo material instanciado.
  const box = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .75, metalness: .15 });
  box.customProgramCacheKey = () => 'b' + key;
  box.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSize; varying vec3 vBP; varying vec3 vLN; varying float vSeed;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBP=position*aSize.xyz; vLN=normal; vSeed=aSize.w;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBP; varying vec3 vLN; varying float vSeed; float gWin; vec3 gEm;' + NOISE_GLSL)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        gWin=0.; gEm=vec3(0.);
        vec2 uv=abs(vLN.x)>.5?vBP.zy:vBP.xy;
        if(vSeed<0.){ diffuseColor.rgb*=.78+.22*step(.5,fract(uv.x*2.6)); }
        else if(abs(vLN.y)<.5){
          float sd=floor(vSeed+.5); vec2 g=uv/vec2(3.1,3.6); vec2 c=floor(g), f=fract(g);
          gWin=step(.13,f.x)*step(f.x,.87)*step(.24,f.y)*step(f.y,.82)*step(3.6,uv.y);
          float r=h21(c+sd); float lit=step(.76,r);
          vec3 wc=mix(vec3(1.,.72,.40),vec3(.55,.8,1.),step(.9,r));
          float lod=clamp(max(fwidth(g.x),fwidth(g.y))*1.6,0.,1.);
          gEm=(wc*gWin*lit*(.2+.9*h21(c+sd+31.))*(1.-lod)+vec3(1.,.75,.48)*.06*lod)*${M.win.toFixed(2)};
          float shop=step(uv.y,3.4)*step(.08,fract(uv.x/5.))*step(.9,uv.y);
          gEm+=mix(vec3(1.,.5,.2),vec3(.3,.8,1.),h21(vec2(floor(uv.x/5.),sd)))*shop*step(.45,h21(vec2(floor(uv.x/5.)+3.,sd)))*${(M.win * .8).toFixed(2)};
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.07,.10),gWin);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.08,gWin);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=gEm;');
  };
  return { ground, box, pole: new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: .6, metalness: .6 }), head: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .75, .45).multiplyScalar(1 + M.lamp * 3), fog: false }), prop: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }) };
}
function mergeGeos(list) { // [geometry, [r,g,b]]
  const pos = [], col = [], idx = []; let base = 0;
  for (const [g, c] of list) { const p = g.attributes.position, ix = g.index; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); col.push(...c); } for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + base); base += p.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const BOX_GEO = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
const LAMP_GEO = mergeGeos([[new THREE.CylinderGeometry(.07, .11, 7.4, 6).translate(0, 3.7, 0), [1, 1, 1]], [new THREE.BoxGeometry(2.2, .09, .12).translate(1.0, 7.4, 0), [1, 1, 1]]]);
const HEAD_GEO = new THREE.BoxGeometry(.7, .09, .26).translate(1.9, 7.32, 0);
const PALM_GEO = (() => {
  const parts = [], trunk = new THREE.CylinderGeometry(.14, .24, 8, 6, 6); const p = trunk.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 4; p.setY(i, y); p.setX(i, p.getX(i) + y * y * .012); }
  parts.push([trunk, [.32, .24, .17]]);
  for (let i = 0; i < 9; i++) { const f = new THREE.ConeGeometry(.42, 3.6, 4, 3); f.scale(1, 1, .18); f.translate(0, 1.8, 0); f.rotateZ(-1.15 - (i % 3) * .28); f.rotateY(i / 9 * 6.28); f.translate(.77, 8, 0); parts.push([f, [.10, .24, .12]]); }
  return mergeGeos(parts);
})();
const BARRIER_GEO = mergeGeos([[new THREE.BoxGeometry(.32, .95, CH_LEN / 10 + .35).translate(0, .47, 0), [.55, .55, .56]], [new THREE.BoxGeometry(.1, .12, CH_LEN / 10 + .35).translate(0, 1.25, 0), [.3, .32, .36]]]);
const CONE_GEO = mergeGeos([[new THREE.CylinderGeometry(.3, .34, .95, 8).translate(0, .47, 0), [.85, .3, .06]], [new THREE.CylinderGeometry(.31, .32, .2, 8).translate(0, .62, 0), [.9, .9, .9]]]);

class Chunk {
  constructor() {
    const nC = U_COLS.length, n = nC * CH_ROWS, geo = this.geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const au = new Float32Array(n), idx = []; for (let r = 0; r < CH_ROWS; r++) for (let c = 0; c < nC; c++) au[r * nC + c] = U_COLS[c];
    for (let r = 0; r < CH_ROWS - 1; r++) for (let c = 0; c < nC - 1; c++) { const a = r * nC + c, b = a + 1, d = a + nC, e = d + 1; idx.push(a, b, d, b, e, d); }
    geo.setAttribute('aU', new THREE.BufferAttribute(au, 1)); geo.setIndex(idx);
    this.ground = new THREE.Mesh(geo, mats.ground); this.ground.receiveShadow = true;
    const bg = BOX_GEO.clone(); this.size = new THREE.InstancedBufferAttribute(new Float32Array(BOX_N * 4), 4); bg.setAttribute('aSize', this.size);
    this.boxes = new THREE.InstancedMesh(bg, mats.box, BOX_N); this.boxes.castShadow = M.shadows; this.boxes.receiveShadow = true;
    this.lamps = new THREE.InstancedMesh(LAMP_GEO, mats.pole, LAMP_N); this.heads = new THREE.InstancedMesh(HEAD_GEO, mats.head, LAMP_N);
    const pg = M.kind === 'coast' ? PALM_GEO : M.kind === 'bridge' ? BARRIER_GEO : CONE_GEO;
    this.props = new THREE.InstancedMesh(pg, mats.prop, PROP_N); this.props.castShadow = M.shadows;
    this.glowGeo = new THREE.BufferGeometry(); this.glowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LAMP_N * 3), 3));
    this.glow = new THREE.Points(this.glowGeo, new THREE.PointsMaterial({ map: SOFT, color: 0xffb060, size: 3.6, transparent: true, opacity: Math.min(1, M.lamp * .6), depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    for (const m of [this.ground, this.boxes, this.lamps, this.heads, this.props, this.glow]) { m.frustumCulled = false; world.add(m); }
    this.index = null;
  }
  put(mesh, i, s, u, y, yawAdd, sx, sy, sz) { dummy.position.set(roadX(s) + u, y, -s); dummy.rotation.set(0, roadYaw(s) + yawAdd, 0); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); }
  build(index) {
    this.index = index; const s0 = index * CH_LEN, nC = U_COLS.length, W = M.W, r = rng(index + 21);
    const p = this.geo.attributes.position.array, nr = this.geo.attributes.normal.array;
    for (let row = 0; row < CH_ROWS; row++) {
      const s = s0 + row * (CH_LEN / (CH_ROWS - 1)), cx = roadX(s);
      for (let c = 0; c < nC; c++) {
        const i = (row * nC + c) * 3, u = U_COLS[c], x = cx + u, z = -s, e = .15;
        p[i] = x; p[i + 1] = groundH(u, s); p[i + 2] = z;
        const nx = worldH(x - e, z) - worldH(x + e, z), nz = worldH(x, z - e) - worldH(x, z + e), ny = 2 * e, l = Math.hypot(nx, ny, nz);
        nr[i] = nx / l; nr[i + 1] = ny / l; nr[i + 2] = nz / l;
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true;
    // Blocos: prédios ou contêineres.
    let k = 0; const box = (s, u, y, w, h, d, yaw, seed, hsl) => { if (k >= BOX_N) return; this.put(this.boxes, k, s, u, y, yaw, w, h, d); this.size.array.set([w, h, d, seed], k * 4); this.boxes.setColorAt(k, tmpC.setHSL(...hsl)); k++; };
    if (M.kind === 'port') {
      for (const side of [-1, 1]) for (let j = 0; j < 6; j++) { const s = s0 + 5 + j * 10 + r() * 3, a = W + 7 + r() * 26, turn = r() < .3 ? Math.PI / 2 : 0, n = 1 + Math.floor(r() * 3); for (let l = 0; l < n; l++) box(s, side * a, .16 + l * 2.6, 2.44, 2.6, 12.2, turn, -1, [[.02, .58, .08, .12, .0][Math.floor(r() * 5)], .55, .22 + r() * .14]); }
      for (const side of [-1, 1]) box(s0 + 30, side * (W + 62 + r() * 10), 0, 40, M.bH[0] + r() * (M.bH[1] - M.bH[0]), 52, 0, r() * 90, [.6, .05, .2]);
    } else {
      const base = M.kind === 'bridge' ? -36 : .16, off = M.kind === 'bridge' ? W + 12 : W + 5.5;
      for (const side of [-1, 1]) {
        if (M.kind === 'coast' && side < 0) continue;
        for (let row = 0; row < 2; row++) for (let j = 0; j < 3; j++) {
          const w = 15 + r() * 4, d = 14 + r() * 8, h = M.bH[0] + r() * r() * (M.bH[1] - M.bH[0]) * (row ? 1 : .6) + (M.kind === 'bridge' ? 36 : 0);
          box(s0 + 10 + j * 20, side * (off + d / 2 + row * (d + 9) + r() * 2), base, d, h, w, 0, 1 + r() * 90, [.58 + r() * .08, .1 + r() * .1, M.kind === 'coast' ? .5 + r() * .25 : .12 + r() * .16]);
        }
      }
    }
    for (; k < BOX_N; k++) { dummy.position.set(0, -500, 0); dummy.scale.setScalar(.001); dummy.updateMatrix(); this.boxes.setMatrixAt(k, dummy.matrix); }
    this.boxes.instanceMatrix.needsUpdate = true; this.boxes.instanceColor.needsUpdate = true; this.size.needsUpdate = true;
    // Postes a cada 30 m, alternando os lados.
    const gp = this.glowGeo.attributes.position.array;
    for (let i = 0; i < LAMP_N; i++) {
      const s = s0 + 15 + Math.floor(i / 2) * 30, side = i % 2 ? 1 : -1, u = side * (W + (M.kind === 'bridge' ? 1.1 : .9)), yaw = side > 0 ? Math.PI : 0;
      this.put(this.lamps, i, s, u, 0, yaw, 1, 1, 1); this.put(this.heads, i, s, u, 0, yaw, 1, 1, 1);
      const c = Math.cos(roadYaw(s)), sn = Math.sin(roadYaw(s)), lx = -side * 1.9; gp.set([roadX(s) + u + lx * c, 7.2, -s - lx * sn], i * 3);
    }
    this.lamps.instanceMatrix.needsUpdate = true; this.heads.instanceMatrix.needsUpdate = true; this.glowGeo.attributes.position.needsUpdate = true;
    // Adereços do mapa.
    for (let i = 0; i < PROP_N; i++) {
      if (M.kind === 'bridge') this.put(this.props, i, s0 + (Math.floor(i / 2) + .5) * (CH_LEN / 10), (i % 2 ? 1 : -1) * (W + .75), 0, 0, 1, 1, 1);
      else if (M.kind === 'coast' && i < 8) { const sc = .8 + r() * .5; this.put(this.props, i, s0 + 4 + Math.floor(i / 2) * 15 + r() * 4, (i % 2 ? 1 : -1) * (W + 2.6 + r()), .1, r() * 6.28, sc, sc, sc); }
      else if (M.kind !== 'coast' && i < 6 && r() < .6) this.put(this.props, i, s0 + r() * CH_LEN, (r() < .5 ? -1 : 1) * (W + .9 + r() * 2.5), .16, 0, 1, 1, 1);
      else { dummy.position.set(0, -500, 0); dummy.scale.setScalar(.001); dummy.updateMatrix(); this.props.setMatrixAt(i, dummy.matrix); }
    }
    this.props.instanceMatrix.needsUpdate = true;
  }
}
let sea = null;
function loadMap(key) {
  mapKey = key; M = MAPS[key];
  world.traverse((o) => { if (o.geometry && ![LAMP_GEO, HEAD_GEO, PALM_GEO, BARRIER_GEO, CONE_GEO].includes(o.geometry)) o.geometry.dispose(); }); world.clear(); Object.values(mats).forEach((m) => m.dispose());
  const W = M.W; U_COLS = [...new Set([-130, -80, -50, -(W + 22), -(W + 12), -(W + 4.5), -(W + 1.8), -(W + 1.5), -(W + .25), -W, -W / 2, 0].flatMap((v) => [v, -v]))].sort((a, b) => a - b);
  mats = makeMaterials(); chunks = Array.from({ length: CH_COUNT }, () => new Chunk());
  sea = null; if (M.kind === 'coast') { sea = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0b4250, roughness: .12, metalness: .35 })); sea.position.y = -1.7; world.add(sea); }
  const k = M.sky; skyU.uZen.value.set(...k.zen); skyU.uMid.value.set(...k.mid); skyU.uHor.value.set(...k.hor); skyU.uSunC.value.set(...k.sun); skyU.uSunI.value = k.sunI; skyU.uCloud.value = k.cloud; skyU.uStars.value = k.stars; skyU.uSun.value.copy(M.sunDir).normalize();
  scene.fog.color.set(M.fog[0]); scene.fog.density = M.fog[1];
  hemi.color.set(M.hemi[0]); hemi.groundColor.set(M.hemi[1]); hemi.intensity = M.hemi[2];
  sun.color.set(M.sunL[0]); sun.intensity = M.sunL[1]; sun.castShadow = M.shadows;
  if (envTex) envTex.dispose(); const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(); es.add(new THREE.Mesh(sky.geometry, skyMat));
  skyU.uStars.value = 0; envTex = pm.fromScene(es, 0, .1, 2000).texture; skyU.uStars.value = k.stars; scene.environment = envTex; scene.environmentIntensity = M.env; pm.dispose();
  rain.visible = !!M.rain; headLight.intensity = 320 * M.head; post.material.uniforms.uExpo.value = M.expo;
  for (const c of allCars) c.beams.forEach((b) => { b.visible = M.head > .6; });
}
function updateChunks(s) {
  const first = Math.floor(s / CH_LEN) - 1, want = new Set(); for (let i = 0; i < CH_COUNT; i++) want.add(first + i);
  const free = chunks.filter((c) => !want.has(c.index)); chunks.forEach((c) => want.delete(c.index));
  for (const i of want) free.pop().build(i);
}

// ---------------------------------------------------------------- carros
// Casca modelada por seções: cada estação define largura e alturas, e o contorno é uma superelipse.
function loft(st, n = 4, RING = 20) {
  const pos = [], idx = [];
  for (const q of st) for (let j = 0; j < RING; j++) {
    const a = j / RING * Math.PI * 2, cx = Math.cos(a), sy = Math.sin(a), ex = Math.sign(cx) * Math.abs(cx) ** (2 / n), ey = Math.sign(sy) * Math.abs(sy) ** (2 / n), t = (ey + 1) / 2;
    pos.push(ex * q.w / 2 * lerp(1, q.tw ?? .9, t), lerp(q.y0, q.y1, t), q.z);
  }
  for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < RING; j++) { const a = i * RING + j, b = i * RING + (j + 1) % RING, c = a + RING, d = b + RING; idx.push(a, b, c, b, d, c); }
  for (const [i, flip] of [[0, false], [st.length - 1, true]]) { const q = st[i], c = pos.length / 3; pos.push(0, (q.y0 + q.y1) / 2, q.z); for (let j = 0; j < RING; j++) { const a = i * RING + j, b = i * RING + (j + 1) % RING; flip ? idx.push(c, a, b) : idx.push(c, b, a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const CARS = {
  cupe: { name: 'Cupê', sub: 'Mais rápido, traseira solta', L: 4.45, W: 1.92, y0: .2, hood: .7, belt: .86, roof: 1.2, deck: .9, fA: .38, fB: .9, slope: .26, rw: .35, vmax: 63, acc: 17, grip: 3.2 },
  sedan: { name: 'Sedã', sub: 'Equilibrado', L: 4.75, W: 1.86, y0: .24, hood: .86, belt: 1.0, roof: 1.43, deck: 1.02, fA: .31, fB: .82, slope: .15, rw: .34, vmax: 58, acc: 15, grip: 3.9 },
  suv: { name: 'SUV', sub: 'Mais lento, gruda no chão', L: 4.65, W: 1.96, y0: .34, hood: 1.1, belt: 1.22, roof: 1.72, deck: 1.24, fA: .29, fB: .97, slope: .06, rw: .4, vmax: 54, acc: 14, grip: 4.7 },
};
const COLORS = [0xc8102e, 0x1456d8, 0xe8e9ec, 0x14161b, 0xf2a900, 0x1f8a4c];
const tireMat = new THREE.MeshStandardMaterial({ color: 0x0d0e11, roughness: .9 });
const rimMat = new THREE.MeshStandardMaterial({ color: 0xb9c0cc, roughness: .25, metalness: .95 });
const blackMat = new THREE.MeshStandardMaterial({ color: 0x08090b, roughness: .65 });
const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x05070a, roughness: .04, metalness: .9, clearcoat: 1 });
const tailMat = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1408, emissiveIntensity: 2.4 });
const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xfff0d0, emissiveIntensity: 4 });
const beamMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  vertexShader: `varying float vT; varying vec3 vN; varying vec3 vV; void main(){ vT=uv.y; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `varying float vT; varying vec3 vN; varying vec3 vV; void main(){ float rim=abs(dot(normalize(vN),normalize(vV))); float t=clamp(vT,0.,1.); float a=t*t*rim*sqrt(rim)*.35; gl_FragColor=vec4(vec3(1.,.9,.72)*a,a); }`,
});
const WHEEL_GEO = { tire: new THREE.TorusGeometry(.72, .28, 10, 26), rim: new THREE.CylinderGeometry(.62, .62, .3, 20), hub: new THREE.CylinderGeometry(.16, .16, .36, 10), spoke: new THREE.BoxGeometry(.08, .52, .12), disc: new THREE.CylinderGeometry(.5, .5, .1, 18) };
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const allCars = [];

function buildCar(type, hex) {
  const d = CARS[type], car = new THREE.Group(), body = new THREE.Group(); car.add(body);
  const paint = new THREE.MeshPhysicalMaterial({ color: hex, roughness: .34, metalness: .55, clearcoat: 1, clearcoatRoughness: .06, side: THREE.DoubleSide });
  const { L, W } = d, z = (f) => (f - .5) * L, add = (geo, mat, x = 0, y = 0, zz = 0, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, zz); m.castShadow = true; parent.add(m); return m; };
  // Casco: bico baixo, capô subindo até a linha de cintura, traseira fechando.
  add(loft([
    { z: z(0), w: W * .74, y0: d.y0 + .2, y1: d.hood - .2 }, { z: z(.025), w: W * .9, y0: d.y0 + .06, y1: d.hood - .08 }, { z: z(.1), w: W * .975, y0: d.y0, y1: d.hood },
    { z: z(d.fA - .04), w: W, y0: d.y0, y1: d.belt - .02 }, { z: z(.55), w: W, y0: d.y0, y1: d.belt }, { z: z(d.fB - .06), w: W, y0: d.y0, y1: d.belt },
    { z: z(Math.min(.94, d.fB + .04)), w: W * .985, y0: d.y0 + .01, y1: d.deck }, { z: z(.975), w: W * .93, y0: d.y0 + .06, y1: d.deck - .04 }, { z: z(1), w: W * .8, y0: d.y0 + .2, y1: d.deck - .2 },
  ], 5), paint);
  // Cabine envidraçada com inclinação de para-brisa e vidro traseiro.
  const gw = W * .88, fS = d.fA + .13, fE = d.fB - d.slope;
  add(loft([{ z: z(d.fA), w: gw, y0: d.belt - .06, y1: d.belt - .02, tw: 1 }, { z: z(d.fA + .03), w: gw, y0: d.belt - .06, y1: d.belt + .1, tw: .95 }, { z: z(fS), w: gw, y0: d.belt - .06, y1: d.roof, tw: .78 }, { z: z(fE), w: gw, y0: d.belt - .06, y1: d.roof - .02, tw: .78 }, { z: z(d.fB - .02), w: gw, y0: d.belt - .06, y1: d.belt + .06, tw: .95 }, { z: z(d.fB), w: gw, y0: d.belt - .06, y1: d.belt - .02, tw: 1 }], 5), glassMat);
  // Teto e colunas na cor do carro.
  add(loft([{ z: z(fS - .015), w: gw * .8, y0: d.roof - .07, y1: d.roof - .005, tw: .96 }, { z: z(fS + .03), w: gw * .81, y0: d.roof - .06, y1: d.roof + .022, tw: .96 }, { z: z(fE - .03), w: gw * .81, y0: d.roof - .06, y1: d.roof + .012, tw: .96 }, { z: z(fE + .015), w: gw * .8, y0: d.roof - .08, y1: d.roof - .02, tw: .96 }], 6), paint);
  for (const sx of [-1, 1]) { const pl = add(new THREE.BoxGeometry(.05, d.roof - d.belt + .02, .09), paint, sx * gw * .445, (d.roof + d.belt) / 2, z((fS + fE) / 2 + .02)); pl.rotation.z = sx * .2; }
  // Frente: grade, faróis e lâmina inferior.
  add(new THREE.BoxGeometry(W * .5, (d.hood - d.y0) * .32, .06), blackMat, 0, d.y0 + (d.hood - d.y0) * .34, z(.006));
  add(new THREE.BoxGeometry(W * .86, .05, .3), blackMat, 0, d.y0 + .03, z(.03));
  add(new THREE.BoxGeometry(W * .8, .06, .34), blackMat, 0, d.y0 + .04, z(.975));
  const lights = [];
  for (const sx of [-1, 1]) {
    const h = add(new THREE.BoxGeometry(W * .2, .085, .1), lampMat, sx * W * .32, d.hood - .13, z(.022)); h.rotation.y = sx * -.35;
    const t = add(new THREE.BoxGeometry(W * .3, .08, .07), tailMat, sx * W * .29, d.deck - .14, z(.99)); t.rotation.y = sx * .3;
    const m = add(new THREE.SphereGeometry(.09, 8, 6), paint, sx * (W / 2 + .05), d.belt + .04, z(d.fA + .05)); m.scale.set(1.3, .8, 1);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(2.4, 15, 14, 1, true), beamMat); beam.rotation.x = Math.PI / 2; beam.position.set(sx * W * .3, d.hood - .13, z(.02) - 7.6); body.add(beam); lights.push(beam);
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: SOFT, color: 0xff2a12, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .5, fog: false })); gl.scale.setScalar(.6); gl.position.set(sx * W * .29, d.deck - .14, z(1) + .06); body.add(gl);
  }
  add(new THREE.BoxGeometry(W * .22, .07, .05), tailMat, 0, d.deck - .14, z(.997));
  if (type === 'cupe') { add(new THREE.BoxGeometry(W * .86, .035, .3), blackMat, 0, d.deck + .2, z(.955)); for (const sx of [-1, 1]) add(new THREE.BoxGeometry(.05, .2, .16), blackMat, sx * W * .32, d.deck + .1, z(.955)); }
  if (type === 'suv') for (const sx of [-1, 1]) add(new THREE.BoxGeometry(.05, .05, L * .34), blackMat, sx * gw * .32, d.roof + .05, z(.56));
  // Rodas com aro, raios e disco; caixa de roda escura por trás.
  const wheels = [], r = d.rw;
  for (const [sx, f, front] of [[-1, .17, 1], [1, .17, 1], [-1, .8, 0], [1, .8, 0]]) {
    const arch = add(new THREE.CircleGeometry(r + .075, 22), blackMat, sx * (W / 2 + .004), r + .01, z(f)); arch.rotation.y = sx * Math.PI / 2; arch.castShadow = false;
    const pivot = new THREE.Group(); pivot.position.set(sx * (W / 2 - .05), r, z(f)); car.add(pivot);
    const w = new THREE.Group(); w.scale.setScalar(r); pivot.add(w);
    const tire = add(WHEEL_GEO.tire, tireMat, 0, 0, 0, w); tire.rotation.y = Math.PI / 2; tire.scale.z = 1.25;
    add(WHEEL_GEO.disc, blackMat, sx * .2, 0, 0, w).rotation.z = Math.PI / 2; add(WHEEL_GEO.hub, rimMat, sx * .16, 0, 0, w).rotation.z = Math.PI / 2;
    const ring = add(new THREE.TorusGeometry(.56, .06, 6, 22), rimMat, sx * .27, 0, 0, w); ring.rotation.y = Math.PI / 2;
    for (let k = 0; k < 5; k++) { const ang = k / 5 * Math.PI * 2, sp = add(WHEEL_GEO.spoke, rimMat, sx * .27, Math.cos(ang) * .3, Math.sin(ang) * .3, w); sp.rotation.x = ang; }
    wheels.push({ pivot, w, front });
  }
  const shadow = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ map: SOFT, color: 0x000000, transparent: true, opacity: .6, depthWrite: false })); shadow.scale.set(W * 1.7, 1, L * 1.35); shadow.position.y = .03; car.add(shadow);
  scene.add(car); const obj = { car, body, wheels, spin: 0, type, def: d, beams: lights }; allCars.push(obj); return obj;
}
function disposeCar(c) { scene.remove(c.car); allCars.splice(allCars.indexOf(c), 1); }

let carType = 'cupe', carColor = COLORS[0];
const player = { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, steer: 0, speed: 0, slip: 0, s: 0, u: 0 };
const headLight = new THREE.SpotLight(0xffe8c4, 300, 70, .55, .7, 1.5);
function setPlayerCar() { if (player.car) { player.car.remove(headLight, headLight.target); disposeCar(player); } Object.assign(player, buildCar(carType, carColor)); headLight.position.set(0, .9, -2); headLight.target.position.set(0, 0, -24); player.car.add(headLight, headLight.target); player.beams.forEach((b) => { b.visible = M.head > .6; }); }
const RIVALS = [['sedan', 0xe8e9ec, 60, 47.5, -5.2], ['suv', 0x14161b, 130, 49, 1.9], ['cupe', 0x1456d8, 210, 51, -1.8], ['sedan', 0xf2a900, 300, 53, 5.0]].map(([type, hex, s0, v, lane]) => ({ ...buildCar(type, hex), s0, v, lane, s: s0, x: 0, z: 0, speed: 0, u: lane }));

// Pórticos.
const arches = new THREE.Group(); scene.add(arches);
function labelTexture(text) { const c = document.createElement('canvas'); c.width = 1024; c.height = 96; const x = c.getContext('2d'); x.fillStyle = '#0c0e12'; x.fillRect(0, 0, 1024, 96); x.fillStyle = '#ffd24a'; x.font = '800 italic 66px Manrope, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 512, 52); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const ARCH_TEX = [labelTexture('LARGADA'), labelTexture('CHEGADA')];
function buildArches() {
  arches.clear();
  [[20, 0], [STAGE, 1]].forEach(([s, i]) => { const g = new THREE.Group(), W = M.W; for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.45, 7.5, .45), blackMat); p.position.set(sx * (W + .6), 3.75, 0); g.add(p); } const b = new THREE.Mesh(new THREE.BoxGeometry(W * 2 + 1.6, 1.4, .3), new THREE.MeshBasicMaterial({ map: ARCH_TEX[i] })); b.position.y = 7; g.add(b); g.position.set(roadX(s), 0, -s); g.rotation.y = roadYaw(s); arches.add(g); });
}

// ---------------------------------------------------------------- partículas
const SPRAY_N = 300, spray = { pos: new Float32Array(SPRAY_N * 3), vel: new Float32Array(SPRAY_N * 3), life: new Float32Array(SPRAY_N), size: new Float32Array(SPRAY_N), next: 0 };
const sprayGeo = new THREE.BufferGeometry(); sprayGeo.setAttribute('position', new THREE.BufferAttribute(spray.pos, 3)); sprayGeo.setAttribute('aLife', new THREE.BufferAttribute(spray.life, 1)); sprayGeo.setAttribute('aSize', new THREE.BufferAttribute(spray.size, 1));
const sprayMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { uMap: { value: SOFT }, uScale: { value: 600 }, uCol: { value: new THREE.Color(.8, .8, .82) } },
  vertexShader: `attribute float aLife; attribute float aSize; uniform float uScale; varying float vA; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; float l=clamp(aLife,0.,1.); vA=l*smoothstep(1.,.8,l); gl_PointSize=aLife>0.?min(aSize*(2.2-l*1.2)*uScale/max(-mv.z,.1),uScale*.3):0.; }`,
  fragmentShader: `uniform sampler2D uMap; uniform vec3 uCol; varying float vA; void main(){ float a=texture2D(uMap,gl_PointCoord).a*vA*.32; if(a<.01) discard; gl_FragColor=vec4(uCol,a); }`,
});
const sprayPts = new THREE.Points(sprayGeo, sprayMat); sprayPts.frustumCulled = false; sprayPts.renderOrder = 3; scene.add(sprayPts);
function emit(x, y, z, vx, vy, vz, size) { const i = spray.next = (spray.next + 1) % SPRAY_N; spray.pos.set([x, y, z], i * 3); spray.vel.set([vx, vy, vz], i * 3); spray.life[i] = 1; spray.size[i] = size; }
function carSmoke(c, yaw, speed, slip, dt) { // fumaça de pneu na derrapada, borrifo no molhado
  const amt = Math.max(0, Math.abs(slip) - 3.5) * 2.2 + Math.max(0, M.wet - .5) * speed * .5; let n = Math.floor(amt * dt + Math.random()); if (n <= 0) return;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = -fz, rz = fx, d = c.def;
  while (n-- > 0) { const side = Math.random() < .5 ? -1 : 1; emit(c.car.position.x - fx * d.L * .3 + rx * side * d.W * .42, .2, c.car.position.z - fz * d.L * .3 + rz * side * d.W * .42, fx * speed * .12 + (Math.random() - .5) * 2, .6 + Math.random() * 1.6, fz * speed * .12 + (Math.random() - .5) * 2, .3 + Math.random() * .5); }
}
function updateSpray(dt) {
  for (let i = 0; i < SPRAY_N; i++) { if (spray.life[i] <= 0) continue; const j = i * 3; spray.life[i] -= dt * 1.3; spray.pos[j] += spray.vel[j] * dt; spray.pos[j + 1] += spray.vel[j + 1] * dt; spray.pos[j + 2] += spray.vel[j + 2] * dt; spray.vel[j] *= 1 - 1.5 * dt; spray.vel[j + 2] *= 1 - 1.5 * dt; }
  for (const a of ['position', 'aLife', 'aSize']) sprayGeo.attributes[a].needsUpdate = true;
}
const rainMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uCam: { value: V3(0, 0, 0) }, uScale: { value: 600 } },
  vertexShader: `uniform float uT; uniform vec3 uCam; uniform float uScale; varying float vA; void main(){ vec3 p=position+vec3(uT*2.,-uT*26.,uT*3.); p=mod(p-uCam,40.)-20.+uCam; vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; vA=smoothstep(20.,10.,length(p-uCam)); gl_PointSize=min(.05*uScale/max(-mv.z,.1),uScale*.008); }`,
  fragmentShader: `varying float vA; void main(){ gl_FragColor=vec4(vec3(.75,.8,.88),vA*.5); }`,
});
const rain = (() => { const N = 1400, p = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) p[i] = Math.random() * 40; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const pts = new THREE.Points(g, rainMat); pts.frustumCulled = false; pts.renderOrder = 4; pts.visible = false; scene.add(pts); return pts; })();

// ---------------------------------------------------------------- passe final
let rt = null, renderScale = Math.min(window.devicePixelRatio || 1, 1.75);
const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false, toneMapped: false,
  uniforms: { tScene: { value: null }, uBlur: { value: 0 }, uCenter: { value: new THREE.Vector2(.5, .4) }, uAspect: { value: 1 }, uT: { value: 0 }, uFlash: { value: 0 }, uExpo: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tScene; uniform float uBlur, uAspect, uT, uFlash, uExpo; uniform vec2 uCenter; varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    void main(){
      vec2 dir=vUv-uCenter; float dist=length(dir*vec2(uAspect,1.));
      float amt=uBlur*smoothstep(.16,.8,dist)*.13;
      float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+uT)*43758.5453);
      vec3 c=vec3(0.); for(int i=0;i<10;i++){ float t=(float(i)+j)/10.; c+=texture2D(tScene,vUv-dir*amt*t).rgb; }
      c=clamp(c/10.,0.,60.)*uExpo; c=aces(c);
      float l=dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(l),c,1.12);
      c+=vec3(-.008,.004,.02)*(1.-smoothstep(0.,.5,l));
      c*=mix(vec3(1.),vec3(1.05,1.,.93),smoothstep(.45,1.,l));
      c=(c-.5)*1.1+.5;
      vec2 q=vUv-.5; c*=1.-dot(q,q)*.5;
      c=pow(max(c,0.),vec3(1./2.2)); c+=(j-.5)*.02;
      c=mix(c,vec3(1.),uFlash);
      gl_FragColor=vec4(c,1.);
    }`,
}));
post.frustumCulled = false;
const postScene = new THREE.Scene(); postScene.add(post); const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
function resize() {
  // Em tela em pé, o jogo inteiro gira 90 graus pra ser jogado com o aparelho de lado.
  const iw = window.innerWidth, ih = window.innerHeight, st = frame.style;
  if (ih > iw) { st.width = ih + 'px'; st.height = iw + 'px'; st.left = (iw - ih) / 2 + 'px'; st.top = (ih - iw) / 2 + 'px'; st.transform = 'rotate(90deg)'; }
  else { st.width = '100%'; st.height = '100%'; st.left = st.top = '0'; st.transform = 'none'; }
  const w = frame.clientWidth, h = frame.clientHeight; if (!w || !h) return;
  const W = Math.round(w * renderScale), H = Math.round(h * renderScale);
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  if (rt) rt.dispose(); rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4, depthBuffer: true });
  post.material.uniforms.tScene.value = rt.texture; post.material.uniforms.uAspect.value = w / h;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  sprayMat.uniforms.uScale.value = rainMat.uniforms.uScale.value = H / (2 * Math.tan(THREE.MathUtils.degToRad(30)));
}
addEventListener('resize', resize);

// ---------------------------------------------------------------- controles
const keys = {}, pedal = { gas: false, brake: false }; let wheelAng = 0, wheelDrag = null;
addEventListener('keydown', (e) => { keys[e.code] = true; if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault(); if (e.code === 'Enter' && state !== 'race' && state !== 'count') startRace(); });
addEventListener('keyup', (e) => { keys[e.code] = false; });
const wheelEl = $('wheel'), WMAX = 2.0;
const angAt = (e) => { const r = wheelEl.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)); };
wheelEl.addEventListener('pointerdown', (e) => { e.preventDefault(); wheelDrag = { id: e.pointerId, a: angAt(e) }; wheelEl.setPointerCapture(e.pointerId); });
wheelEl.addEventListener('pointermove', (e) => { if (!wheelDrag || e.pointerId !== wheelDrag.id) return; const a = angAt(e); let d = a - wheelDrag.a; d = Math.atan2(Math.sin(d), Math.cos(d)); wheelDrag.a = a; wheelAng = clamp(wheelAng + d, -WMAX, WMAX); });
for (const ev of ['pointerup', 'pointercancel']) wheelEl.addEventListener(ev, (e) => { if (wheelDrag && e.pointerId === wheelDrag.id) wheelDrag = null; });
for (const [id, k] of [['bGas', 'gas'], ['bBrake', 'brake']]) { const el = $(id), set = (v) => (e) => { e.preventDefault(); pedal[k] = v; el.classList.toggle('hit', v); }; el.addEventListener('pointerdown', set(true)); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, set(false)); }

// ---------------------------------------------------------------- som
let audio = null, muted = false;
function initAudio() {
  if (audio) return; try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)(), master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.connect(master);
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(); o1.type = 'sawtooth'; o2.type = 'square'; const g2 = ctx.createGain(); g2.gain.value = .3; o1.connect(lp); o2.connect(g2); g2.connect(lp); o1.start(); o2.start();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = ctx.createBufferSource(); n.buffer = buf; n.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 1.2; const ng = ctx.createGain(); ng.gain.value = 0; n.connect(bp); bp.connect(ng); ng.connect(master); n.start();
    audio = { ctx, master, o1, o2, lp, ng };
  } catch (e) { audio = null; }
}
function updateAudio(speed, slip, gas, on) {
  if (!audio) return; const t = audio.ctx.currentTime, gear = Math.min(5, Math.floor(speed / 11)), rpm = (speed - gear * 11) / 11, f = 58 + gear * 7 + rpm * 70;
  audio.o1.frequency.setTargetAtTime(f, t, .05); audio.o2.frequency.setTargetAtTime(f * .5, t, .05); audio.lp.frequency.setTargetAtTime(380 + speed * 18 + (gas ? 500 : 0), t, .1);
  audio.ng.gain.setTargetAtTime(Math.min(.6, Math.max(0, Math.abs(slip) - 3) * .09 + speed * .002), t, .08); audio.master.gain.setTargetAtTime(on && !muted ? .1 : 0, t, .15);
}
$('mute').addEventListener('click', () => { muted = !muted; $('mute').textContent = 'som: ' + (muted ? 'off' : 'on'); });

// ---------------------------------------------------------------- estado
let state = 'title', raceTime = 0, countT = 0, lastPos = 5, finishPos = 0, flash = 0, toastT = 0, titleT = 0;
function toast(a, b, secs = 2.4) { const t = $('toast'); t.children[0].textContent = a; t.children[1].textContent = b || ''; t.classList.add('on'); toastT = secs; }
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const camPos = V3(0, 3, 9), camLook = V3(0, 1, -10), tmp = V3(0, 0, 0), tmp2 = V3(0, 0, 0);
function resetWorld() {
  Object.assign(player, { x: 3, z: 0, yaw: 0, vx: 0, vz: 0, steer: 0, speed: 0, slip: 0, s: 0, u: 3 }); wheelAng = 0;
  RIVALS.forEach((r) => { r.s = r.s0; r.speed = 0; r.u = r.lane; }); raceTime = 0; lastPos = 5; spray.life.fill(0); camPos.set(3, 3, 9);
}
function startRace() {
  initAudio(); if (audio && audio.ctx.state === 'suspended') audio.ctx.resume();
  resetWorld(); state = 'count'; countT = 0; flash = 1;
  $('title').classList.add('hide'); $('result').classList.add('hide'); $('hud').style.opacity = 1; $('pad').classList.add('on');
}
function finish() {
  state = 'done'; finishPos = lastPos; $('pad').classList.remove('on');
  $('rpos').textContent = finishPos + 'º'; $('rtitle').textContent = finishPos === 1 ? 'Venceu' : finishPos === 2 ? 'Quase' : 'Dá pra mais';
  $('rtext').textContent = `${M.name}, ${player.def.name}. Tempo: ${fmt(raceTime)}. ` + (finishPos === 1 ? 'De último a primeiro.' : 'Alivia o acelerador antes da curva e volta a pisar na saída.');
  $('result').classList.remove('hide');
}
$('go').addEventListener('click', startRace); $('again').addEventListener('click', startRace);
$('menu').addEventListener('click', () => { state = 'title'; resetWorld(); $('result').classList.add('hide'); $('title').classList.remove('hide'); $('hud').style.opacity = 0; });
function chips(id, items, current, onPick) {
  const el = $(id); items.forEach(([k, html, style]) => { const b = document.createElement('button'); b.innerHTML = html; if (style) b.style.background = style; if (k === current) b.classList.add('on'); b.addEventListener('click', () => { [...el.children].forEach((o) => o.classList.toggle('on', o === b)); onPick(k); }); el.appendChild(b); });
}
chips('maps', Object.entries(MAPS).map(([k, m]) => [k, `${m.name}<small>${m.sub}</small>`]), mapKey, (k) => { loadMap(k); buildArches(); resetWorld(); updateChunks(0); });
chips('cars', Object.entries(CARS).map(([k, c]) => [k, `${c.name}<small>${c.sub}</small>`]), carType, (k) => { carType = k; setPlayerCar(); });
chips('colors', COLORS.map((c) => [c, '', '#' + c.toString(16).padStart(6, '0')]), carColor, (c) => { carColor = c; setPlayerCar(); });

// ---------------------------------------------------------------- física
function drivePlayer(dt, steerIn, gas, brake) {
  const p = player, d = p.def; p.steer = lerp(p.steer, steerIn, 1 - Math.exp(-10 * dt));
  const sp = Math.hypot(p.vx, p.vz);
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw); let fwd = p.vx * fx + p.vz * fz, lx = p.vx - fx * fwd, lz = p.vz - fz * fwd;
  p.yaw += p.steer * 2.1 * clamp(sp / 9, 0, 1) / (1 + sp * .016) * Math.sign(fwd || 1) * dt;
  if (brake) fwd = fwd > .5 ? Math.max(0, fwd - 30 * dt) : Math.max(-7, fwd - 6 * dt);
  else if (gas) fwd += d.acc * Math.max(0, 1 - Math.max(fwd, 0) / d.vmax) * dt + (fwd < 0 ? 12 * dt : 0);
  else fwd -= fwd * .35 * dt;
  fwd -= fwd * (.015 + Math.abs(p.steer) * .06) * dt;
  const grip = d.grip * (1 - M.wet * .22) + (brake ? .8 : 0), k = Math.exp(-grip * dt); lx *= k; lz *= k;
  p.vx = fx * fwd + lx; p.vz = fz * fwd + lz; p.x += p.vx * dt; p.z += p.vz * dt; p.s = -p.z; p.u = p.x - roadX(p.s);
  const lim = M.W - d.W / 2 - .05;
  if (Math.abs(p.u) > lim) { // meio-fio ou mureta: empurra de volta e rouba velocidade
    const sg = Math.sign(p.u); p.u = sg * lim; p.x = roadX(p.s) + p.u; const tx = roadDX(p.s), vout = p.vx + tx * p.vz;
    if (vout * sg > 0) { p.vx -= vout * 1.3; if (Math.abs(vout) > 3) flash = Math.max(flash, .12); }
    p.vx *= .98; p.vz *= .98; p.yaw = lerp(p.yaw, roadYaw(p.s), .05);
  }
  if (p.z > 6) { p.z = 6; p.vz = Math.min(p.vz, 0); }
  p.speed = Math.hypot(p.vx, p.vz); p.slip = lx * -fz + lz * fx;
  for (const r of RIVALS) {
    const ds = r.s - p.s, dx = p.x - r.x, wd = (d.W + r.def.W) / 2 + .1, ln = (d.L + r.def.L) / 2 - .2;
    if (Math.abs(ds) < ln && Math.abs(dx) < wd) { const sg = dx >= 0 ? 1 : -1; p.x += sg * (wd - Math.abs(dx)) * .6; p.vx += sg * 2; if (ds > 0 && fwd > r.speed) { const cut = (fwd - r.speed) * .5; p.vx -= fx * cut; p.vz -= fz * cut; } }
  }
}
function autoSteer() { const p = player, ts = p.s + 28, dx = roadX(ts) + 2.5 - p.x, dz = -ts - p.z; let d = Math.atan2(-dx, -dz) - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); return clamp(d * 2.6, -1, 1); }
function placeCar(c, x, z, yaw, speed, steer, roll, pitch, dt) {
  c.car.position.set(x, 0, z); c.car.rotation.set(0, yaw, 0);
  c.body.rotation.z = lerp(c.body.rotation.z, roll, 1 - Math.exp(-6 * dt)); c.body.rotation.x = lerp(c.body.rotation.x, pitch, 1 - Math.exp(-5 * dt));
  c.body.position.y = Math.sin(performance.now() * .021 + x) * .006 * Math.min(1, speed / 20);
  c.spin -= speed / c.def.rw * dt; for (const w of c.wheels) { w.w.rotation.x = c.spin; if (w.front) w.pivot.rotation.y = steer * .45; }
}
function updateRivals(dt, moving) {
  for (const r of RIVALS) {
    const lane = clamp(r.lane, -(M.W - 2), M.W - 2), target = moving ? r.v * (1 - Math.min(.3, Math.abs(roadCurv(r.s + 25)) * 30)) * (1 - M.wet * .05) : 0;
    r.speed = lerp(r.speed, target, 1 - Math.exp(-.8 * dt)); r.s += r.speed * dt; r.u = lane + Math.sin(r.s * .011 + r.s0) * 1.2; r.x = roadX(r.s) + r.u; r.z = -r.s;
    placeCar(r, r.x, r.z, roadYaw(r.s), r.speed, -roadCurv(r.s + 8) * 60, roadCurv(r.s) * 26, 0, dt);
    if (Math.abs(r.s - player.s) < 150) carSmoke(r, roadYaw(r.s), r.speed, 0, dt);
  }
}

// ---------------------------------------------------------------- câmera
function chaseCam(dt, snap) {
  const p = player, sp = p.speed, vyaw = sp > 3 ? Math.atan2(-p.vx, -p.vz) : p.yaw; let d = vyaw - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); const cyaw = p.yaw + d * .5;
  const dist = 4.1 + sp * .02 + p.def.L * .22;
  tmp.set(p.x + Math.sin(cyaw) * dist, 1.35 + p.def.roof * .4, p.z + Math.cos(cyaw) * dist); camPos.lerp(tmp, snap ? 1 : 1 - Math.exp(-7 * dt));
  const k = (sp / 60) ** 2 * .045; camera.position.copy(camPos).add(tmp2.set((Math.random() - .5) * k, (Math.random() - .5) * k, 0));
  tmp.set(p.x - Math.sin(p.yaw) * 6, .6, p.z - Math.cos(p.yaw) * 6); camLook.lerp(tmp, snap ? 1 : 1 - Math.exp(-10 * dt)); camera.lookAt(camLook);
  camera.fov = lerp(camera.fov, 52 + 18 * (sp / 60) ** 2, 1 - Math.exp(-4 * dt)); camera.updateProjectionMatrix();
}
const SHOTS = [(t) => [[4.6, 1.0, -5.2 + t * .25], [-.6, .7, 0], 34], (t) => [[-4.4, .7, 4.4 - t * .2], [.6, .7, -.6], 38], (t) => [[5.6 - t * .2, 1.5, 1.2], [-.8, .6, -.2], 30], (t) => [[-3.2, 2.2, -7 - t * .3], [.8, .6, 0], 40]];
function titleCam(dt) {
  titleT += dt; const len = 5, i = Math.floor(titleT / len) % SHOTS.length, t = titleT % len, p = player, [o, l, fov] = SHOTS[i](t), c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  const loc = (v, out) => out.set(p.x + v[0] * c + v[2] * s, v[1], p.z - v[0] * s + v[2] * c);
  loc(o, camera.position); loc(l, camLook); camera.lookAt(camLook); camera.fov = fov; camera.updateProjectionMatrix(); camPos.copy(camera.position); if (t < dt * 1.5) flash = .3;
}

// ---------------------------------------------------------------- laço
let last = performance.now(), fpsT = 0, fpsN = 0, hudT = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(.05, (now - last) / 1000); last = now; if (dt <= 0) return; const p = player;
  let gas = false;
  if (state === 'title' || state === 'done') { if (p.s > STAGE - 300 && state === 'title') resetWorld(); drivePlayer(dt, autoSteer(), p.speed < (state === 'done' ? 22 : 30), false); updateRivals(dt, true); }
  else if (state === 'count') { const prev = Math.floor(countT); countT += dt; const cur = Math.floor(countT); if (cur !== prev || countT === dt) { const el = $('count'); el.textContent = cur >= 3 ? 'VAI' : 3 - cur; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } updateRivals(dt, countT >= 3); if (countT >= 3) state = 'race'; }
  if (state === 'race') {
    raceTime += dt;
    const kSteer = ((keys.ArrowLeft || keys.KeyA) ? 1 : 0) - ((keys.ArrowRight || keys.KeyD) ? 1 : 0);
    if (!wheelDrag) wheelAng = kSteer ? clamp(wheelAng - kSteer * 6 * dt, -WMAX * .8, WMAX * .8) : wheelAng * Math.exp(-7 * dt);
    gas = pedal.gas || keys.ArrowUp || keys.KeyW; const brake = pedal.brake || keys.ArrowDown || keys.KeyS || keys.Space;
    drivePlayer(dt, clamp(-wheelAng / (WMAX * .8), -1, 1), gas, brake); updateRivals(dt, true);
    const pos = 1 + RIVALS.filter((r) => r.s > p.s).length;
    if (pos < lastPos) { toast(pos + 'º lugar', pos === 1 ? 'Liderança. Agora segura.' : 'Ultrapassagem limpa.'); flash = .2; } else if (pos > lastPos) toast(pos + 'º lugar', 'Perdeu a posição.');
    lastPos = pos; if (p.s >= STAGE) finish();
  } else wheelAng *= Math.exp(-7 * dt);
  wheelEl.style.transform = `rotate(${wheelAng}rad)`;

  placeCar(p, p.x, p.z, p.yaw, p.speed, p.steer, clamp(-p.slip * .02 - p.steer * p.speed * .0012, -.07, .07), gas ? -.012 : .008, dt);
  carSmoke(p, p.yaw, p.speed, p.slip, dt); updateSpray(dt); updateChunks(p.s);
  if (state === 'title') titleCam(dt); else chaseCam(dt, state === 'count' && countT < .1);

  sky.position.copy(camera.position); if (sea) sea.position.set(camera.position.x, -1.7, camera.position.z);
  sun.target.position.set(p.x, 0, p.z - 25); sun.position.copy(sun.target.position).addScaledVector(skyU.uSun.value, 200);
  rainMat.uniforms.uT.value = now / 1000; rainMat.uniforms.uCam.value.copy(camera.position);

  const u = post.material.uniforms; tmp.set(p.x, .8, p.z).project(camera); u.uCenter.value.set(clamp(tmp.x * .5 + .5, .25, .75), clamp(tmp.y * .5 + .5, .2, .7));
  u.uBlur.value = state === 'title' ? .12 : sstep(22, 62, p.speed); u.uT.value = now / 1000 % 10; flash = Math.max(0, flash - dt * 1.6); u.uFlash.value = flash * flash;
  renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.render(postScene, postCam);
  updateAudio(p.speed, p.slip, gas, state === 'race' || state === 'count');

  hudT += dt; if (hudT > .08) { hudT = 0; $('pos').firstChild.nodeValue = state === 'done' ? finishPos : lastPos; $('spd').firstChild.nodeValue = Math.round(p.speed * 3.6); $('timer').textContent = fmt(raceTime); $('prog').firstChild.style.width = clamp(p.s / STAGE, 0, 1) * 100 + '%'; }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.remove('on'); }
  fpsT += dt; fpsN++; if (fpsT > 1.5) { const fps = fpsN / fpsT; fpsT = fpsN = 0; if (fps < 42 && renderScale > .7) { renderScale = Math.max(.7, renderScale - .2); resize(); } }
}
resize(); setPlayerCar(); loadMap('centro'); buildArches(); resetWorld(); updateChunks(0);
window.__game = { player, RIVALS, get state() { return state; }, startRace, loadMap(k) { loadMap(k); buildArches(); resetWorld(); updateChunks(0); }, setCar(t, c) { carType = t; carColor = c; setPlayerCar(); }, warp(s2) { player.z = -s2; player.x = roadX(s2) + 2; player.yaw = roadYaw(s2); player.vx = 0; player.vz = -40; } };
requestAnimationFrame(tick);
