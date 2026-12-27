// Costa Run: cidade aberta em three.js, sem build.
// Quarteirões infinitos gerados por hash, semáforos, trânsito, polícia, corrida por checkpoints,
// modo livre, modo online (presença em sala) e garagem.
import * as THREE from 'three';
import { makeVehicle, stepVehicle, impact } from './physics.js';
import { buildTrack } from './track.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { CARS, FINISHES, PAINTS, RIM_COLORS, RIM_NAMES, NEONS, STRIPES, SOFT, buildCar, disposeCar, carStats, defaultCfg } from './car.js';

const $ = (id) => document.getElementById(id);
const frame = $('frame'), canvas = $('c');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const angDiff = (a, b) => { const d = a - b; return Math.atan2(Math.sin(d), Math.cos(d)); };
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const store = {
  get(k, d) { try { const v = localStorage.getItem('cm_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('cm_' + k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } },
};
function safeCfg(c) {
  const d = defaultCfg(), o = Object.assign({}, d, c && typeof c === 'object' ? c : {});
  if (!CARS[o.type] || !CARS[o.type].glb) o.type = d.type; if (!FINISHES[o.finish]) o.finish = d.finish;
  for (const k of ['paint', 'rimColor', 'neon', 'stripe']) o[k] = Number.isFinite(+o[k]) ? clamp(+o[k] | 0, 0, 0xffffff) : d[k];
  o.rim = clamp(+o.rim | 0, 0, 2); o.height = clamp(+o.height || 0, -1, 1); o.wing = !!o.wing;
  for (const k of ['eng', 'tires', 'brk']) o[k] = clamp(+o[k] | 0, 0, 3);
  return o;
}
let cfg = safeCfg(store.get('cfg', null));
const opt = Object.assign({ vol: .8, sfx: true, eng: true, ctrl: 'volante', inv: false, gear: 'auto', gfx: 'auto' }, store.get('opt', {}));

// ---------------------------------------------------------------- mapas
const MAPS = {
  costa: {
    name: 'Costa', sub: 'Estrada litorânea: mar, serra, ponte e túnel', track: true, skyKey: 'norte', seed: 2.2, bH: [10, 20], park: 0, tree: 1, win: 0, wet: 0, lamp: 0, lot: [.3, .3, .3], bloomT: 1.6, bgI: 1.1,
    sky: { zen: [.10, .26, .70], mid: [.36, .56, .92], hor: [.78, .86, 1.0], sun: [1.5, 1.35, 1.1], sunI: 1, cloud: .4, stars: 0 }, sunDir: V3(.554, .743, .376),
    fog: [0xb6c6d8, .00085], hemi: [0xcfe0ff, 0x8c8672, .7], sunL: [0xfff1dc, 3.5], env: 1.0, expo: .8, shadows: true, night: false,
  },
  norte: {
    name: 'Zona Norte', sub: 'Dia claro, bairro arborizado', seed: 4.2, bH: [10, 62], park: .2, tree: 0, win: .05, wet: 0, lamp: 0, lot: [.3, .29, .27], bloomT: 1.7, bgI: 1.15,
    sky: { zen: [.10, .26, .70], mid: [.36, .56, .92], hor: [.78, .86, 1.0], sun: [1.5, 1.35, 1.1], sunI: 1, cloud: .4, stars: 0 }, sunDir: V3(.554, .743, .376),
    fog: [0xb4c2d6, .0022], hemi: [0xcfe0ff, 0x9a9488, .75], sunL: [0xfff1dc, 3.4], env: 1.0, expo: .82, shadows: true, night: false,
  },
  centro: {
    name: 'Centro', sub: 'Fim de tarde entre os prédios', seed: 1.7, bH: [22, 150], park: .06, tree: 0, win: .1, wet: .12, lamp: 0, lot: [.26, .25, .24], bloomT: 1.6, bgI: 1.2,
    sky: { zen: [.12, .24, .6], mid: [.4, .52, .8], hor: [.9, .8, .7], sun: [1.6, 1.2, .8], sunI: 1, cloud: .3, stars: 0 }, sunDir: V3(.777, .295, .556),
    fog: [0xb8bcc6, .0024], hemi: [0xd6e0f4, 0xa09684, .9], sunL: [0xffe0b4, 3.2], env: 1.0, expo: .9, shadows: true, night: false,
  },
  orla: {
    name: 'Orla', sub: 'Pôr do sol e palmeiras', seed: 9.1, bH: [8, 38], park: .22, tree: 1, win: .35, wet: .06, lamp: .25, lot: [.4, .35, .28], bloomT: 1.5, bgI: 1.1,
    sky: { zen: [.10, .18, .42], mid: [.46, .40, .60], hor: [1.05, .62, .40], sun: [1.6, .9, .45], sunI: 1, cloud: .55, stars: 0 }, sunDir: V3(.802, .17, .596),
    fog: [0xd8a078, .0026], hemi: [0xa8b8ec, 0xffc09a, .6], sunL: [0xff9a50, 2.6], env: 1.0, expo: .85, shadows: true, night: false,
  },
  porto: {
    name: 'Porto', sub: 'Chuva entre contêineres', seed: 6.6, bH: [10, 30], park: .04, tree: 0, win: .5, wet: .6, lamp: .8, lot: [.2, .2, .21], bloomT: 1.3, bgI: .8, port: true,
    sky: { zen: [.10, .12, .15], mid: [.20, .22, .25], hor: [.34, .36, .38], sun: [1, 1, 1], sunI: 0, cloud: 1, stars: 0 }, sunDir: V3(.802, .586, -.114),
    fog: [0x8a8e94, .0048], hemi: [0x9aa6b8, 0x4a4640, .35], sunL: [0xcfd8e6, .5], env: .8, expo: .8, shadows: false, night: true, rain: true,
  },
};
let mapKey = store.get('map', 'costa'); if (!MAPS[mapKey]) mapKey = 'costa'; if (!store.get('costaSeen', 0)) { mapKey = 'costa'; store.set('costaSeen', 1); }
let track = null;
let M = MAPS[mapKey];

// Malha da cidade: ruas em x = k*P e z = k*P; o quarteirão (i, j) fica centrado em ((i+.5)P, (j+.5)P).
const P = 120, W = 8, SWK = 4, HB = P / 2 - W - SWK, HC = 45, R_CITY = 4;
const hash = (i, j, k = 0) => { const h = Math.sin(i * 127.1 + j * 311.7 + k * 74.7 + M.seed) * 43758.5453; return h - Math.floor(h); };
const isPark = (i, j) => hash(i, j, 1) < M.park;
function groundY(x, z) { if (track) return track.roadY(x, z); const i = Math.floor(x / P), j = Math.floor(z / P), m = Math.max(Math.abs(x - (i + .5) * P), Math.abs(z - (j + .5) * P)); return .16 * sstep(52.3, 51.8, m); }
let simT = 0;
// Semáforo: 0 verde, 1 amarelo, 2 vermelho. Eixo 0 = rua vertical (norte e sul), 1 = horizontal.
function sig(i, j, axis) { const ph = (simT + hash(i, j, 9) * 23) % 23, t = axis === 0 ? ph : (ph + 11.5) % 23; return t < 9 ? 0 : t < 11.5 ? 1 : 2; }

// ---------------------------------------------------------------- render
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
catch (e) { $('err').style.display = 'flex'; $('err').textContent = 'Seu navegador não conseguiu iniciar o WebGL. Tenta no Chrome ou Safari atualizado.'; throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping; renderer.setClearColor(0x0a0b0e);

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
      vec3 cc=mix(uMid*.75,uHor*1.25+uSunC*uSunI*.3,sd*sd);
      c=mix(c,cc,cl*.7);
      if(d.y<0.) c=mix(c,uHor*.55,smoothstep(0.,-.2,d.y));
      gl_FragColor=vec4(c,1.);
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat); sky.frustumCulled = false; scene.add(sky);
const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1); sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 10, far: 480 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .12; sun.shadow.radius = 3;
scene.add(sun, sun.target);
let envTex = null;
// Ambiente de estúdio para a garagem: caixas de luz dão o reflexo na pintura.
const studioEnv = (() => {
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer);
  s.add(new THREE.Mesh(new THREE.SphereGeometry(40, 16, 8), new THREE.MeshBasicMaterial({ color: 0x08090c, side: THREE.BackSide })));
  const panel = (w, h, x, y, z, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(i, i, i * 1.05), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  panel(26, 7, 0, 16, 0, 7); panel(4, 16, 22, 5, 6, 5); panel(4, 16, -22, 5, -6, 5); panel(14, 3, 0, 6, 24, 3); panel(14, 3, 0, 7, -24, 4);
  const t = pm.fromScene(s, .03).texture; pm.dispose(); return t;
})();

// Céus e texturas fotográficos (Poly Haven, CC0). O céu em shader fica só de reserva enquanto carregam.
const asset = (p) => new URL(p, import.meta.url).href, texLoader = new THREE.TextureLoader();
const tile = (name, srgb) => { const t = texLoader.load(asset(`tex/${name}.jpg`)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const TEX = { sand: tile('sand', true), grass: tile('grass', true), rock: tile('rock', true), gravel: tile('gravel', true), asphalt: tile('asphalt', true), asphaltN: tile('asphalt_n', false), pave: tile('pave', true), wall: tile('wall', true) };
const skyCache = {};
function loadSky(key) {
  if (!skyCache[key]) skyCache[key] = Promise.all([new Promise((ok, no) => texLoader.load(asset(`tex/${key}_sky.jpg`), ok, undefined, no)), new Promise((ok) => new HDRLoader().load(asset(`tex/${key}_env.hdr`), ok, undefined, () => ok(null)))]).then(([bg, hdr]) => {
    bg.mapping = THREE.EquirectangularReflectionMapping; bg.colorSpace = THREE.SRGBColorSpace; if (hdr) hdr.mapping = bg.mapping;
    const pm = new THREE.PMREMGenerator(renderer), env = pm.fromEquirectangular(hdr || bg).texture; pm.dispose(); if (hdr) hdr.dispose(); return { bg, env };
  });
  return skyCache[key];
}

// ---------------------------------------------------------------- cidade
const world = new THREE.Group(); scene.add(world);
const dummy = new THREE.Object3D(), tmpC = new THREE.Color(), HSL = {};
function mergeGeos(list) {
  const pos = [], col = [], idx = []; let base = 0;
  for (const [g, c] of list) { const p = g.attributes.position, ix = g.index; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); col.push(...c); } for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + base); base += p.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const indexed = (g) => { if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); return g; };
const BOX_GEO = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
const LAMP_GEO = mergeGeos([[new THREE.CylinderGeometry(.07, .11, 7.4, 6).translate(0, 3.7, 0), [1, 1, 1]], [new THREE.BoxGeometry(2.2, .09, .12).translate(1.0, 7.4, 0), [1, 1, 1]]]);
const HEAD_GEO = new THREE.BoxGeometry(.7, .09, .26).translate(1.9, 7.32, 0);
const SIG_GEO = mergeGeos([[new THREE.CylinderGeometry(.09, .12, 6.2, 6).translate(0, 3.1, 0), [1, 1, 1]], [new THREE.BoxGeometry(5.8, .1, .1).translate(-2.9, 6.15, 0), [1, 1, 1]], [new THREE.BoxGeometry(.36, 1.1, .26).translate(-5.8, 5.65, 0), [1, 1, 1]]]);
const BULB_GEO = new THREE.SphereGeometry(.13, 8, 6);
const PALM_GEO = (() => {
  const parts = [], trunk = new THREE.CylinderGeometry(.14, .24, 8, 6, 6), p = trunk.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 4; p.setY(i, y); p.setX(i, p.getX(i) + y * y * .012); }
  parts.push([trunk, [.32, .24, .17]]);
  for (let i = 0; i < 9; i++) { const f = new THREE.ConeGeometry(.42, 3.6, 4, 3); f.scale(1, 1, .18); f.translate(0, 1.8, 0); f.rotateZ(-1.15 - (i % 3) * .28); f.rotateY(i / 9 * 6.28); f.translate(.77, 8, 0); parts.push([f, [.10, .24, .12]]); }
  return mergeGeos(parts);
})();
const TREE_GEO = (() => {
  const parts = [[new THREE.CylinderGeometry(.13, .2, 2.6, 6).translate(0, 1.3, 0), [.24, .18, .13]]];
  [[0, 3.9, 0, 1.9, .16], [1.1, 3.3, .3, 1.3, .13], [-.9, 3.4, -.5, 1.4, .19], [.1, 4.9, .4, 1.2, .21]].forEach(([x, y, z, s, g]) => {
    const b = indexed(new THREE.IcosahedronGeometry(s, 1)), p = b.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 1 + Math.sin(p.getX(i) * 5 + p.getY(i) * 7 + p.getZ(i) * 3) * .09; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * .85, p.getZ(i) * k); }
    parts.push([b.translate(x, y, z), [.07, g + .1, .06]]);
  });
  return mergeGeos(parts);
})();
const SHARED_GEO = new Set([LAMP_GEO, HEAD_GEO, SIG_GEO, BULB_GEO, PALM_GEO, TREE_GEO]);

function makeMaterials() {
  const key = mapKey, lampC = `vec3(1.,.72,.42)*${M.lamp.toFixed(2)}`;
  const ground = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9 });
  ground.customProgramCacheKey = () => 'g' + key;
  ground.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz;');
    Object.assign(sh.uniforms, { tAsp: { value: TEX.asphalt }, tAspN: { value: TEX.asphaltN } });
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; float gR; vec3 gE; uniform sampler2D tAsp, tAspN;' + NOISE_GLSL)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ vec3 nt=texture2D(tAspN,vWP.xz*.21).xyz*2.-1.; normal=normalize((viewMatrix*vec4(nt.x*.7,nt.z,-nt.y*.7,0.)).xyz); }')
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        vec2 p=vWP.xz; vec2 l=mod(p+60.,120.)-60.; vec2 q=abs(l); float W=8.;
        bool vr=q.x<W;
        float a=vr?q.x:q.y, d=vr?q.y:q.x, along=vr?p.y:p.x, across=vr?p.x:p.y;
        float n=fbm(p*1.6), big=fbm(p*.07);
        vec3 asp=texture2D(tAsp,p*.21).rgb*mix(.8,1.2,big)*mix(.9,1.1,texture2D(tAsp,p*.037).g*2.);
        float w1=(a-2.)/.9, w2=(a-6.)/.9; asp*=1.-.12*exp(-w1*w1)-.12*exp(-w2*w2);
        float seg=step(W+5.4,d);
        float yel=seg*step(abs(a-.17),.055);
        float mark=seg*step(abs(a-W*.5),.07)*step(.5,fract(along/8.))+seg*step(abs(a-(W-.3)),.06)*.8;
        mark+=step(W+1.4,d)*step(d,W+4.2)*step(a,W-.4)*step(.5,fract(across/1.1));
        float side=vr?l.x*l.y:-l.x*l.y;
        mark+=step(W+4.7,d)*step(d,W+5.15)*step(0.,side)*step(a,W-.3);
        asp=mix(asp,vec3(.62,.62,.58),clamp(mark,0.,1.)*(.45+.5*n));
        asp=mix(asp,vec3(.62,.44,.06),yel*(.5+.45*n));
        float wet=${M.wet.toFixed(2)}*smoothstep(.28,.62,big+n*.3);
        diffuseColor.rgb*=asp*(1.-wet*.45);
        gR=mix(.82,.2,wet);
        float e1=(d-45.)/10., e2=(a-(W+2.))/9.;
        gE=${lampC}*exp(-e1*e1-e2*e2)*asp*2.2;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=gR;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=gE;');
  };
  // Um material instanciado para tudo que é bloco: quadra (calçada), contêineres e prédios.
  const box = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .75, metalness: .12 });
  box.customProgramCacheKey = () => 'b' + key;
  box.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tPave: { value: TEX.pave }, tWall: { value: TEX.wall } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSize; varying vec3 vBP; varying vec3 vLN; varying vec3 vSz; varying float vSeed;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBP=position*aSize.xyz; vLN=normal; vSz=aSize.xyz; vSeed=aSize.w;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBP; varying vec3 vLN; varying vec3 vSz; varying float vSeed; float gWin; float gRo; vec3 gEm; uniform sampler2D tPave, tWall;' + NOISE_GLSL)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        gWin=0.; gRo=-1.; gEm=vec3(0.);
        vec2 uv=abs(vLN.x)>.5?vBP.zy:vBP.xy;
        if(vSeed<-1.5){
          if(vLN.y>.5){
            vec2 m=abs(vBP.xz); float ring=step(48.,max(m.x,m.y));
            vec2 t=abs(fract(vBP.xz/1.25)-.5); float joint=step(.47,max(t.x,t.y));
            float n=fbm(vBP.xz*1.3);
            vec3 walk=texture2D(tPave,vBP.xz*.26).rgb*(.8+.3*n)*(1.-joint*.25);
            vec3 lotc=diffuseColor.g>diffuseColor.r*1.4?diffuseColor.rgb*(.45+.9*fbm(vBP.xz*.35))*(.7+.6*fbm(vBP.xz*4.)):texture2D(tPave,vBP.xz*.11).rgb*diffuseColor.rgb*2.2;
            diffuseColor.rgb=mix(lotc,walk,ring);
            vec2 d1=vec2(m.x-51.,m.y-15.), d2=vec2(m.y-51.,m.x-15.);
            gEm=${lampC}*(exp(-dot(d1,d1)/50.)+exp(-dot(d2,d2)/50.))*diffuseColor.rgb*1.6; gRo=.92;
          } else diffuseColor.rgb=vec3(.42,.42,.40);
        } else if(vSeed<0.){
          vec3 cs=vSz.x>vSz.z?vec3(12.2,2.6,2.44):vec3(2.44,2.6,12.2);
          vec3 g3=(vBP-vLN*.05+vec3(vSz.x*.5,0.,vSz.z*.5))/cs; vec3 cell=floor(g3), f=fract(g3);
          float hh=h21(cell.xz+cell.y*7.+3.);
          vec3 pal=hh<.25?vec3(.5,.09,.07):hh<.5?vec3(.08,.2,.42):hh<.68?vec3(.1,.32,.2):hh<.85?vec3(.62,.32,.06):vec3(.4,.41,.43);
          float rib=.8+.2*step(.5,fract(uv.x*3.2));
          vec3 e=min(f,1.-f)*cs+abs(vLN)*9.; float gap=step(.06,min(e.x,min(e.y,e.z)));
          diffuseColor.rgb=pal*rib*(.5+.5*gap); gRo=.6;
        } else if(vLN.y<.5){
          float sd=floor(vSeed+.5), style=mod(sd,3.);
          vec2 g=uv/vec2(3.1,3.6); vec2 c=floor(g), f=fract(g);
          float wx=style<.5?step(.13,f.x)*step(f.x,.87):style<1.5?1.:step(.04,f.x)*step(f.x,.96);
          float wy=style<1.5?step(.24,f.y)*step(f.y,.82):step(.07,f.y)*step(f.y,.93);
          gWin=wx*wy*step(3.6,uv.y);
          float r=h21(c+sd); float lit=step(.76,r);
          vec3 wc=mix(vec3(1.,.72,.40),vec3(.55,.8,1.),step(.9,r));
          float lod=clamp(max(fwidth(g.x),fwidth(g.y))*1.6,0.,1.);
          gEm=(wc*gWin*lit*(.2+.9*h21(c+sd+31.))*(1.-lod)+vec3(1.,.75,.48)*.06*lod)*${M.win.toFixed(2)};
          float shop=step(uv.y,3.4)*step(.08,fract(uv.x/5.))*step(.9,uv.y);
          gEm+=mix(vec3(1.,.5,.2),vec3(.3,.8,1.),h21(vec2(floor(uv.x/5.),sd)))*shop*step(.45,h21(vec2(floor(uv.x/5.)+3.,sd)))*${(M.win * .8).toFixed(2)};
          vec3 wallc=diffuseColor.rgb*texture2D(tWall,uv*.09).rgb*1.9*(.86+.14*step(.5,fract(uv.y/3.6)))*mix(.72,1.,smoothstep(0.,7.,uv.y));
          diffuseColor.rgb=mix(wallc,mix(vec3(.5,.56,.62),vec3(.62,.68,.74),style*.5),gWin);
        } else diffuseColor.rgb*=.5;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=gRo>0.?gRo:mix(.88,.05,gWin);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=gRo>0.?metalnessFactor:mix(0.,.95,gWin);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=gEm;');
  };
  return {
    ground, box, pole: new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: .6, metalness: .6 }),
    head: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .75, .45).multiplyScalar(.25 + M.lamp * 3), fog: false }),
    tree: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), bulb: new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }),
  };
}
let city = null, mats = {}, sigList = [], cityKey = '';
const N_BOX = 81 * 14, N_TREE = 49 * 16, N_LAMP = 25 * 8, N_SIG = 25 * 4;
const SIGC = [new THREE.Color(9, .5, .25), new THREE.Color(8, 4.5, .3), new THREE.Color(.3, 8, 1.6)], SIGG = [[1, .08, .04], [1, .6, .05], [.05, 1, .25]], SIGOFF = new THREE.Color(.04, .04, .04);
function loadMap(key) {
  mapKey = key; M = MAPS[key]; store.set('map', key);
  world.traverse((o) => { if (o.geometry && !SHARED_GEO.has(o.geometry)) o.geometry.dispose(); }); world.clear(); Object.values(mats).forEach((m) => m.dispose());
  mats = makeMaterials(); if (track) { track.dispose(); track = null; }
  camera.far = M.track ? 4200 : 1600; camera.updateProjectionMatrix(); ROUTE = CITY_ROUTE;
  if (M.track) { track = buildTrack(TEX); world.add(track.group); ROUTE = track.route; city = { key, ground: new THREE.Object3D(), track }; cityKey = ''; return; }
  const inst = (geo, mat, n, shadow) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.castShadow = !!shadow && M.shadows; m.receiveShadow = true; m.count = 0; world.add(m); return m; };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1700, 1700).rotateX(-Math.PI / 2), mats.ground); ground.receiveShadow = true; ground.frustumCulled = false; world.add(ground);
  const bg = BOX_GEO.clone(), size = new THREE.InstancedBufferAttribute(new Float32Array(N_BOX * 4), 4); bg.setAttribute('aSize', size);
  const pts = (n, sz, color, op) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); const p = new THREE.Points(g, new THREE.PointsMaterial({ map: SOFT, color, size: sz, vertexColors: true, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); p.frustumCulled = false; world.add(p); return p; };
  city = {
    key, ground, size, boxes: inst(bg, mats.box, N_BOX, true), trees: inst(M.tree ? PALM_GEO : TREE_GEO, mats.tree, N_TREE, true), lamps: inst(LAMP_GEO, mats.pole, N_LAMP), heads: inst(HEAD_GEO, mats.head, N_LAMP),
    sigs: inst(SIG_GEO, mats.pole, N_SIG), bulbs: inst(BULB_GEO, mats.bulb, N_SIG * 3), glow: pts(N_LAMP, 3.6, 0xffb060, Math.min(1, M.lamp * .6)), sglow: pts(N_SIG, 1.6, 0xffffff, .9),
  };
  for (let i = 0; i < N_SIG * 3; i++) city.bulbs.setColorAt(i, SIGOFF);
  cityKey = '';
}
function applyLook(inCity) {
  world.visible = sky.visible = actors.visible = inCity; garage.visible = !inCity;
  if (inCity) {
    const k = M.sky; skyU.uZen.value.set(...k.zen); skyU.uMid.value.set(...k.mid); skyU.uHor.value.set(...k.hor); skyU.uSunC.value.set(...k.sun); skyU.uSunI.value = k.sunI; skyU.uCloud.value = k.cloud; skyU.uSun.value.copy(M.sunDir).normalize();
    scene.fog.color.set(M.fog[0]); scene.fog.density = M.fog[1]; hemi.color.set(M.hemi[0]); hemi.groundColor.set(M.hemi[1]); hemi.intensity = M.hemi[2];
    sun.color.set(M.sunL[0]); sun.intensity = M.sunL[1]; sun.castShadow = M.shadows;
    if (envTex) envTex.dispose(); const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(); es.add(new THREE.Mesh(sky.geometry, skyMat));
    skyU.uStars.value = 0; envTex = pm.fromScene(es, 0, .1, 2000).texture; skyU.uStars.value = k.stars; pm.dispose();
    scene.environment = envTex; scene.environmentIntensity = M.env; scene.background = null; sky.visible = true;
    const key = mapKey; loadSky(M.skyKey || key).then((s) => { if (world.visible && mapKey === key) { scene.background = s.bg; scene.backgroundIntensity = M.bgI; scene.environment = s.env; sky.visible = false; } }).catch(() => {});
    rain.visible = !!M.rain; U.uExpo.value = M.expo; U.uBloom.value = .4; bright.uniforms.uThr.value = M.bloomT;
    lightsOn = M.night; setLights();
  } else {
    scene.fog.color.set(0x0a0b0e); scene.fog.density = .012; hemi.color.set(0x8a94aa); hemi.groundColor.set(0x1c1c20); hemi.intensity = .55;
    sun.color.set(0xffffff); sun.intensity = 1.5; sun.castShadow = true; scene.background = null; scene.environment = studioEnv; scene.environmentIntensity = 1.15; rain.visible = false; U.uExpo.value = 1.05; U.uBloom.value = .35; bright.uniforms.uThr.value = 1.3;
    lightsOn = false; setLights();
  }
}
function buildCity(force) {
  if (track) return;
  const p = player, ci = Math.floor(p.x / P), cj = Math.floor(p.z / P), ni = Math.round(p.x / P), nj = Math.round(p.z / P), key = ci + ',' + cj + ',' + ni + ',' + nj;
  if (key === cityKey && !force) return; cityKey = key;
  let k = 0, t = 0, l = 0; const { boxes, size, trees, lamps, heads, sigs, bulbs, glow, sglow } = city, gp = glow.geometry.attributes.position.array;
  const box = (x, y, z, w, h, d, seed, cr, cg, cb, isHsl) => { if (k >= N_BOX) return; dummy.position.set(x, y, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(w, h, d); dummy.updateMatrix(); boxes.setMatrixAt(k, dummy.matrix); size.array.set([w, h, d, seed], k * 4); boxes.setColorAt(k, isHsl ? tmpC.setHSL(cr, cg, cb) : tmpC.setRGB(cr, cg, cb)); k++; };
  const tree = (x, z, s, yaw, shade) => { if (t >= N_TREE) return; dummy.position.set(x, groundY(x, z), z); dummy.rotation.set(0, yaw, 0); dummy.scale.setScalar(s); dummy.updateMatrix(); trees.setMatrixAt(t, dummy.matrix); trees.setColorAt(t, tmpC.setScalar(shade)); t++; };
  for (let di = -R_CITY; di <= R_CITY; di++) for (let dj = -R_CITY; dj <= R_CITY; dj++) {
    const i = ci + di, j = cj + dj, cx = (i + .5) * P, cz = (j + .5) * P, park = isPark(i, j), near = Math.max(Math.abs(di), Math.abs(dj));
    if (park) box(cx, 0, cz, 104, .16, 104, -2, .1, .21, .07); else box(cx, 0, cz, 104, .16, 104, -2, ...M.lot);
    if (park) { if (near <= 3) for (let n = 0; n < 15; n++) tree(cx + (hash(i * 31 + n, j, 5) - .5) * 86, cz + (hash(i, j * 31 + n, 6) - .5) * 86, .9 + hash(i + n, j - n, 7) * .9, n, .7 + hash(n, i + j, 8) * .5); }
    else if (M.port && hash(i, j, 2) < .6) {
      const alongX = hash(i, j, 3) < .5;
      for (let a = 0; a < 2; a++) for (let b = 0; b < 4; b++) { const h0 = hash(i * 5 + a, j * 5 + b, 4); if (h0 < .15) continue; const len = 36.6, wid = 2.44 * (2 + Math.floor(h0 * 3)), hgt = 2.6 * (1 + Math.floor(hash(a + i, b + j, 5) * 4)), u = (a - .5) * 42, v = (b - 1.5) * 21; box(cx + (alongX ? u : v), .16, cz + (alongX ? v : u), alongX ? len : wid, hgt, alongX ? wid : len, -1, .5, .5, .5); }
    } else {
      const n = hash(i, j, 3) < .45 ? 2 : 3, cell = 2 * HC / n, dn = .5 + .5 * Math.sin(i * .7 + 1.3 + M.seed) * Math.cos(j * .6 + .4);
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
        const h0 = hash(i * 7 + a, j * 7 + b, 4), h1 = hash(i * 7 + a, j * 7 + b, 5), hgt = h0 < .08 ? 4.5 : M.bH[0] + (M.bH[1] - M.bH[0]) * h0 * h0 * (.3 + 1.0 * dn);
        const w = cell - 1.6 - (h1 < .3 ? 5 : 0), d = cell - 1.6 - (h1 > .75 ? 6 : 0), x = cx - HC + (a + .5) * cell, z = cz - HC + (b + .5) * cell, seed = 1 + Math.floor(h1 * 89), ch = h1 < .5 ? .08 + h1 * .08 : .56 + h1 * .08, cs = .03 + h0 * .1, cl = M.night ? .3 + h1 * .2 : .5 + h1 * .3;
        box(x, .16, z, w, hgt, d, seed, ch, cs, cl, true);
        if (hgt > 55 && h1 > .35) box(x, .16 + hgt, z, w * .62, hgt * .26, d * .62, seed, ch, cs, cl, true);
      }
    }
    // Árvores na calçada e postes.
    if (!park && near <= 3) for (let s = 0; s < 4; s++) for (const o of [-33, 0, 33]) { if (hash(i * 3 + s, j * 3 + o, 6) < .35) continue; const e = HB + 1.5, x = s < 2 ? (s ? e : -e) : o, z = s < 2 ? o : (s === 2 ? e : -e); tree(cx + x, cz + z, M.tree ? .75 + hash(i + o, j + s, 7) * .3 : .8 + hash(i + o, j + s, 7) * .5, o + s, .75 + hash(o, s + i, 8) * .4); }
    if (near <= 2) for (let s = 0; s < 4; s++) for (const o of [-15, 15]) {
      if (l >= N_LAMP) break; const e = HB + SWK - .7, x = cx + (s < 2 ? (s ? e : -e) : o), z = cz + (s < 2 ? o : (s === 2 ? e : -e)), yaw = [Math.PI, 0, -Math.PI / 2, Math.PI / 2][s];
      dummy.position.set(x, .16, z); dummy.rotation.set(0, yaw, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); lamps.setMatrixAt(l, dummy.matrix); heads.setMatrixAt(l, dummy.matrix);
      gp.set([x + Math.cos(yaw) * 1.9, 7.4, z - Math.sin(yaw) * 1.9], l * 3); l++;
    }
  }
  boxes.count = k; trees.count = t; lamps.count = heads.count = l; glow.geometry.setDrawRange(0, l);
  for (const m of [boxes, trees, lamps, heads]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  size.needsUpdate = true; glow.geometry.attributes.position.needsUpdate = true;
  // Semáforos: um por aproximação, no canto direito antes da faixa.
  sigList = []; let n = 0;
  for (let di = -2; di <= 2; di++) for (let dj = -2; dj <= 2; dj++) for (let h = 0; h < 4; h++) {
    const i = ni + di, j = nj + dj, yaw = [0, Math.PI / 2, Math.PI, -Math.PI / 2][h], dx = -Math.sin(yaw), dz = -Math.cos(yaw), rx = -dz, rz = dx, c = Math.cos(yaw), s = Math.sin(yaw);
    const px = i * P - dx * (W + 5.6) + rx * (W + .9), pz = j * P - dz * (W + 5.6) + rz * (W + .9);
    dummy.position.set(px, 0, pz); dummy.rotation.set(0, yaw, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); sigs.setMatrixAt(n, dummy.matrix);
    const lp = [5.98, 5.65, 5.32].map((y) => [px - 5.8 * c + .16 * s, y, pz + 5.8 * s + .16 * c]);
    dummy.rotation.set(0, 0, 0); lp.forEach((q, b) => { dummy.position.set(q[0], q[1], q[2]); dummy.updateMatrix(); bulbs.setMatrixAt(n * 3 + b, dummy.matrix); });
    sigList.push({ i, j, axis: h % 2, lp }); n++;
  }
  sigs.count = n; bulbs.count = n * 3; sigs.instanceMatrix.needsUpdate = true; bulbs.instanceMatrix.needsUpdate = true; sglow.geometry.setDrawRange(0, n);
}
function updateSignals() {
  if (track) return;
  const { bulbs, sglow } = city, gp = sglow.geometry.attributes.position.array, gc = sglow.geometry.attributes.color.array;
  sigList.forEach((s, n) => { const on = 2 - sig(s.i, s.j, s.axis); for (let b = 0; b < 3; b++) bulbs.setColorAt(n * 3 + b, b === on ? SIGC[b] : SIGOFF); gp.set(s.lp[on], n * 3); gc.set(SIGG[on], n * 3); });
  bulbs.instanceColor.needsUpdate = true; sglow.geometry.attributes.position.needsUpdate = true; sglow.geometry.attributes.color.needsUpdate = true;
}
// Colisão com o miolo construído do quarteirão. Devolve a normal do impacto ou null.
function collide(o, rad) {
  if (track) return track.collide(o, rad);
  const i = Math.floor(o.x / P), j = Math.floor(o.z / P); if (isPark(i, j)) return null;
  const lx = o.x - (i + .5) * P, lz = o.z - (j + .5) * P, H = HC + rad, ax = H - Math.abs(lx), az = H - Math.abs(lz);
  if (ax <= 0 || az <= 0) return null;
  if (ax < az) { const s = Math.sign(lx) || 1; o.x += s * ax; return [s, 0]; }
  const s = Math.sign(lz) || 1; o.z += s * az; return [0, s];
}

// ---------------------------------------------------------------- garagem (cenário)
const garage = new THREE.Group(); scene.add(garage);
{
  const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: .38, metalness: .5 })); floor.receiveShadow = true; garage.add(floor);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 12, 48, 1, true), new THREE.MeshStandardMaterial({ color: 0x0f1114, roughness: .85, side: THREE.BackSide })); wall.position.y = 6; garage.add(wall);
  const strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.8, 3.2) }), warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.2, .7) });
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, m = new THREE.Mesh(new THREE.BoxGeometry(.35, 7, .1), i % 3 ? strip : warm); m.position.set(Math.sin(a) * 23.6, 4.2, Math.cos(a) * 23.6); m.rotation.y = a; garage.add(m); }
  for (const z of [-4, 0, 4]) { const m = new THREE.Mesh(new THREE.BoxGeometry(9, .08, 1.3), strip); m.position.set(0, 8, z); garage.add(m); }
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.6, 3.68, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.3, .5) })); ring.position.y = .01; garage.add(ring);
}

// ---------------------------------------------------------------- atores
const actors = new THREE.Group(); scene.add(actors);
const player = { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, steer: 0, speed: 0, fwd: 0, slip: 0, hitV: 0, cp: 1 };
const headLight = new THREE.SpotLight(0xffe8c4, 300, 70, .55, .7, 1.5);
let lightsOn = false;
const mk = (c, isPolice) => { const o = Object.assign(buildCar(safeCfg(c), isPolice), { x: 0, z: 0, yaw: 0, speed: 0, on: false }); o.car.visible = false; actors.add(o.car); return o; };
const TCOL = [0xe8e9ec, 0x101216, 0x7a7f88, 0xc8102e, 0x1456d8, 0x5a0f1a, 0xf4d6c8, 0x1f8a4c];
const traffic = Array.from({ length: 14 }, (_, i) => mk({ type: ['solene', 'bruto', 'solene', 'aspide'][i % 4], paint: TCOL[i % TCOL.length], rim: i % 3, rimColor: 0xc0c6d0, wing: false, finish: i % 5 === 0 ? 'fosco' : 'metal' }));
const police = Array.from({ length: 3 }, (_, i) => mk({ type: i === 1 ? 'bruto' : 'solene' }, true));
const rivals = [['supra', 0xf4b6c8, 36], ['supra', 0x6fd62a, 39], ['supra', 0xff6a00, 42], ['supra', 0xc8102e, 45]].map(([type, paint, v]) => Object.assign(mk({ type, paint, rim: 1, rimColor: 0x15171a }), { v, cp: 1 }));
const ghosts = new Map();
function setLights() { headLight.intensity = lightsOn ? 320 : 0; if (player.beams) player.beams.forEach((b) => { b.visible = lightsOn; }); for (const c of [...traffic, ...police, ...rivals]) c.beams.forEach((b) => { b.visible = lightsOn && M.night; }); $('bLight').classList.toggle('on', lightsOn); }
function setPlayerCar() {
  if (player.car) { player.car.remove(headLight, headLight.target); disposeCar(player); }
  Object.assign(player, buildCar(cfg)); scene.add(player.car); player.veh = makeVehicle(player.def, player.stats);
  headLight.position.set(0, .9, -2); headLight.target.position.set(0, 0, -24); player.car.add(headLight, headLight.target); player.beams.forEach((b) => { b.visible = lightsOn; });
  store.set('cfg', cfg);
}

function placeCar(c, steerVis, roll, pitch, dt) {
  c.car.position.set(c.x, groundY(c.x, c.z), c.z); c.car.rotation.y = c.yaw;
  if (track) { const fx = -Math.sin(c.yaw) * 1.3, fz = -Math.cos(c.yaw) * 1.3; c.car.rotation.order = 'YXZ'; c.car.rotation.x = Math.atan2(groundY(c.x + fx, c.z + fz) - groundY(c.x - fx, c.z - fz), 2.6); } else c.car.rotation.x = 0;
  c.body.rotation.z = lerp(c.body.rotation.z, roll, 1 - Math.exp(-6 * dt)); c.body.rotation.x = lerp(c.body.rotation.x, pitch, 1 - Math.exp(-5 * dt));
  c.body.position.y = c.bodyY + Math.sin(simT * 21 + c.x) * .005 * Math.min(1, Math.abs(c.speed) / 20);
  if (c.veh && !c.menu) {
    const v = c.veh; c.body.rotation.z = v.roll; c.body.rotation.x = v.pitch; c.body.position.y = c.bodyY + v.heave;
    for (const w of c.wheels) { const px = w.pivot.position, i = (w.front ? 0 : 2) + (px.x > 0 ? 1 : 0); w.w.rotation.x = -(v.spin[i] % (Math.PI * 2)); if (w.front) w.pivot.rotation.y = -v.steer; }
    return;
  }
  c.spin -= 20 * Math.tanh((c.fwd ?? c.speed) / c.def.rw / 20) * dt; for (const w of c.wheels) { w.w.rotation.x = c.spin; if (w.front) w.pivot.rotation.y = steerVis * .45; }
}
// Dois círculos por carro. Empurra "a" para fora de "b".
function bump(a, b) {
  let hit = false; const afx = -Math.sin(a.yaw), afz = -Math.cos(a.yaw), bfx = -Math.sin(b.yaw), bfz = -Math.cos(b.yaw);
  for (const sa of [-1.15, 1.15]) for (const sb of [-1.15, 1.15]) {
    const dx = a.x + afx * sa - (b.x + bfx * sb), dz = a.z + afz * sa - (b.z + bfz * sb), d = Math.hypot(dx, dz);
    if (d < 1.95 && d > .001) {
      const nx = dx / d, nz = dz / d, pen = 1.95 - d; a.x += nx * pen; a.z += nz * pen; hit = true;
      if (a.vx !== undefined) { const vn = (a.vx - bfx * b.speed) * nx + (a.vz - bfz * b.speed) * nz; if (vn < 0) { a.vx -= vn * nx * 1.2; a.vz -= vn * nz * 1.2; b.speed *= .92; a.hitV = Math.max(a.hitV, -vn); } }
      else a.speed *= .96;
    }
  }
  return hit;
}
// Movimento simples para polícia e rivais: vira em direção ao alvo e anda.
function seek(o, tx, tz, vT, dt, accel = 9) {
  const want = Math.atan2(-(tx - o.x), -(tz - o.z)), d = angDiff(want, o.yaw), rate = 2.6 / (1 + o.speed * .02);
  o.yaw += clamp(d * 4, -rate, rate) * dt; o.steerVis = clamp(d * 2, -1, 1);
  const v = vT * (1 - .55 * Math.min(1, Math.abs(d) * 1.2)); o.speed += clamp(v - o.speed, -22 * dt, accel * dt);
  o.x -= Math.sin(o.yaw) * o.speed * dt; o.z -= Math.cos(o.yaw) * o.speed * dt;
  if (collide(o, 1.1)) o.speed *= .9;
}

// ---------------------------------------------------------------- física do jogador
let braking = false, mGear = 1;
// Câmbio manual só existe nos modos de passeio; corrida e polícia são sempre automáticos.
const isManual = () => opt.gear === 'manual' && (mode === 'livre' || mode === 'online');
function drivePlayer(dt, steerIn, gas, brake, hb, hold) {
  const p = player, c = p.veh; p.steer = steerIn;
  const i = Math.floor(p.x / P), j = Math.floor(p.z / P), grass = isPark(i, j) && Math.max(Math.abs(p.x - (i + .5) * P), Math.abs(p.z - (j + .5) * P)) < HB;
  stepVehicle(c, p, { steer: steerIn, gas, brake, hb, hold, manual: isManual(), gear: mGear, tcs: true, driftMode: driftOn, mu: (1 - M.wet * .22) * (grass ? .6 : 1), drag: grass ? .1 : 0 }, dt);
  const n = collide(p, 1.05); if (n) p.hitV = Math.max(p.hitV, impact(c, p, n[0], n[1]));
  if (track) { const gx = -Math.sin(p.yaw), gz = -Math.cos(p.yaw), sl = (groundY(p.x + gx * 1.3, p.z + gz * 1.3) - groundY(p.x - gx * 1.3, p.z - gz * 1.3)) / 2.6; p.vx -= gx * 9.81 * sl * dt; p.vz -= gz * 9.81 * sl * dt; }
  // o resto do jogo lê estes valores
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw); p.fwd = p.vx * fx + p.vz * fz; p.slip = p.vx * -fz + p.vz * fx; p.speed = Math.hypot(p.vx, p.vz);
  // bumps de outros carros mexem em vx/vz direto; a guinada perde um pouco de energia junto
  braking = !!brake && p.fwd > -.5 || (!isManual() && gas && p.fwd < -.5);
}

// Marcas de pneu: fita de quadriláteros no asfalto, reaproveitada em anel.
const SK_N = 900, skPos = new Float32Array(SK_N * 12), skA = new Float32Array(SK_N * 4), skGeo = new THREE.BufferGeometry();
skGeo.setAttribute('position', new THREE.BufferAttribute(skPos, 3)); skGeo.setAttribute('aA', new THREE.BufferAttribute(skA, 1));
{ const ix = []; for (let k = 0; k < SK_N; k++) ix.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 1, k * 4 + 3, k * 4 + 2); skGeo.setIndex(ix); }
const skMesh = new THREE.Mesh(skGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide,
  vertexShader: 'attribute float aA; varying float vA; void main(){ vA=aA; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float vA; void main(){ gl_FragColor=vec4(.02,.02,.022,vA); }' }));
skMesh.frustumCulled = false; skMesh.renderOrder = 1; scene.add(skMesh);
let skNext = 0; const skLast = [null, null];
function skidMarks() {
  const p = player, c = p.veh, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw), y = groundY(p.x, p.z) + .03; let dirty = false;
  for (let s = 0; s < 2; s++) {
    const sl = c.slipAmt[2 + s], side = s ? 1 : -1, x = p.x - fx * c.b + rx * side * c.track / 2, z = p.z - fz * c.b + rz * side * c.track / 2;
    if (sl < .22 || p.speed < 2.5) { skLast[s] = null; continue; }
    const l = skLast[s]; if (!l) { skLast[s] = { x, z, a: 0 }; continue; }
    const dx = x - l.x, dz = z - l.z, dl = Math.hypot(dx, dz); if (dl < .45) continue;
    const nx = -dz / dl * .13, nz = dx / dl * .13, a = Math.min(.62, sl * .8), k = skNext = (skNext + 1) % SK_N;
    skPos.set([l.x - nx, y, l.z - nz, l.x + nx, y, l.z + nz, x - nx, y, z - nz, x + nx, y, z + nz], k * 12); skA.set([l.a, l.a, a, a], k * 4); skLast[s] = { x, z, a }; dirty = true;
  }
  if (dirty) { skGeo.attributes.position.needsUpdate = true; skGeo.attributes.aA.needsUpdate = true; }
}

// ---------------------------------------------------------------- trânsito
const tPos = (t) => { const line = t.k * P; if (t.axis === 0) { t.z = t.s; t.x = line - t.dir * t.lane; t.yaw = t.dir < 0 ? 0 : Math.PI; } else { t.x = t.s; t.z = line + t.dir * t.lane; t.yaw = -t.dir * Math.PI / 2; } };
function spawnTraffic(t, init) {
  const p = player;
  for (let tries = 0; tries < 6; tries++) {
    t.axis = Math.random() < .5 ? 0 : 1; t.dir = Math.random() < .5 ? -1 : 1; t.lane = Math.random() < .5 ? 2 : 6;
    t.k = Math.round((t.axis === 0 ? p.x : p.z) / P) + Math.floor(Math.random() * 5) - 2;
    t.s = (t.axis === 0 ? p.z : p.x) + (Math.random() < .5 ? -1 : 1) * (init ? 45 + Math.random() * 230 : 170 + Math.random() * 110);
    if (!traffic.some((u) => u !== t && u.on && u.axis === t.axis && u.k === t.k && u.dir === t.dir && u.lane === t.lane && Math.abs(u.s - t.s) < 16)) break;
  }
  t.vT = 11 + Math.random() * 4; t.speed = t.vT; t.on = true; t.car.visible = true; tPos(t);
}
function updateTraffic(dt, count) {
  const p = player;
  traffic.forEach((t, n) => {
    if (n >= count) { if (t.on) { t.on = false; t.car.visible = false; } return; }
    if (!t.on || Math.hypot(t.x - p.x, t.z - p.z) > 330) spawnTraffic(t, !t.on);
    let v = t.vT; const c = (t.dir > 0 ? Math.ceil(t.s / P) : Math.floor(t.s / P)) * P, ds = (c - t.s) * t.dir - (W + 6.5);
    const st = t.axis === 0 ? sig(t.k, Math.round(c / P), 0) : sig(Math.round(c / P), t.k, 1);
    if (st !== 0 && ds > -1 && ds < 40 && !(st === 1 && ds < t.speed * .9)) v = Math.min(v, ds < .6 ? 0 : Math.sqrt(12 * ds));
    const ahead = (s2, lat, sp) => { const gap = (s2 - t.s) * t.dir; if (Math.abs(lat) < 2.1 && gap > 0 && gap < 9 + t.speed * 1.3) v = Math.min(v, gap < 7.5 ? 0 : Math.max(0, sp - 1)); };
    for (const u of traffic) if (u !== t && u.on && u.axis === t.axis && u.k === t.k && u.dir === t.dir) ahead(u.s, u.lane - t.lane, u.speed);
    ahead(t.axis === 0 ? p.z : p.x, (t.axis === 0 ? p.x - t.x : p.z - t.z), Math.max(0, (t.axis === 0 ? p.vz : p.vx) * t.dir));
    t.braking = v < t.speed - .5; t.speed += clamp(v - t.speed, -9 * dt, 3 * dt); t.s += t.dir * t.speed * dt; tPos(t);
    t.tailMat.emissiveIntensity = t.braking ? 5 : 1.6; placeCar(t, 0, 0, t.braking ? .012 : 0, dt);
  });
}

// ---------------------------------------------------------------- modos
const MODES = {
  vida: { name: 'Vida real', tag: 'COM REGRAS', desc: 'Cidade com trânsito, semáforo e limite de 80 km/h. Furou o vermelho, correu demais, bateu ou andou na contramão, a polícia vem atrás. Despiste ou seja detido.' },
  corrida: { name: 'Corrida', tag: 'CONTRA 4 RIVAIS', desc: 'Circuito de checkpoints pelas ruas, 3 km, largando em último. Sem trânsito e sem polícia.' },
  livre: { name: 'Livre', tag: 'SEM REGRAS', desc: 'A cidade é sua. Trânsito leve, nenhuma polícia, pontuação de drift pra quem gosta de andar de lado.' },
  online: { name: 'Online', tag: 'ATÉ 8 JOGADORES', desc: 'Passeio livre com quem estiver com esta página aberta no mesmo mapa, você e mais 7. O botão Corrida chama todo mundo pro grid.' },
};
let mode = 'vida', state = 'home', paused = false, raceTime = 0, countT = 0, flash = 0, toastT = 0;
let wanted = 0, fines = 0, evadeT = 0, bustT = 0, speedT = 0, wrongT = 0, cool = {}, inInter = false, escapes = 0;
let driftCur = 0, driftTotal = 0, driftT = 0, dist = 0, lastPos = 5, finishPos = 0;
function toast(a, b, secs = 2.6) { const t = $('toast'); t.children[0].textContent = a; t.children[1].textContent = b || ''; t.classList.add('on'); toastT = secs; }
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const money = (v) => 'R$ ' + v.toLocaleString('pt-BR');

// Polícia
function violation(key, name, fine, stars, cd = 6) {
  if ((cool[key] || 0) > simT) return; cool[key] = simT + cd; fines += fine; const was = wanted; wanted = Math.min(5, wanted + stars); evadeT = 0; flash = .15;
  toast(name, was ? `Multa de ${money(fine)}. Procurado nível ${wanted}.` : `Multa de ${money(fine)}. A polícia foi chamada.`, 3.2);
}
function spawnPolice(c) {
  const p = player, o = [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, 1], [1, -1], [-1, -1]][Math.floor(Math.random() * 8)];
  c.x = (Math.round(p.x / P) + o[0]) * P; c.z = (Math.round(p.z / P) + o[1]) * P; c.yaw = Math.atan2(-(p.x - c.x), -(p.z - c.z)); c.speed = 14; c.on = true; c.car.visible = true; c.stuck = 0;
}
function policeTarget(c) {
  const p = player; if (Math.hypot(p.x - c.x, p.z - c.z) < 45) return [p.x, p.z];
  const vL = Math.round(c.x / P) * P, hL = Math.round(c.z / P) * P, onV = Math.abs(c.x - vL) < W + 2, onH = Math.abs(c.z - hL) < W + 2, col = Math.round(p.x / P) * P, row = Math.round(p.z / P) * P;
  if ((onV && Math.abs(p.x - vL) < W + 5) || (onH && Math.abs(p.z - hL) < W + 5)) return [p.x, p.z];
  let t = onV && Math.abs(c.z - row) > 10 ? [vL, row] : onH && Math.abs(c.x - col) > 10 ? [col, hL] : onV || onH ? [col, row] : [vL, hL];
  if (Math.hypot(t[0] - c.x, t[1] - c.z) < 7) t = [p.x, p.z];
  return t;
}
function updatePolice(dt) {
  const p = player, need = wanted === 0 ? 0 : wanted < 2 ? 1 : wanted < 4 ? 2 : 3; let nearest = 1e9;
  police.forEach((c, n) => {
    const d = Math.hypot(c.x - p.x, c.z - p.z);
    if (n < need) {
      if (!c.on || c.stuck > 4 || d > 420) spawnPolice(c);
      const [tx, tz] = policeTarget(c); seek(c, tx, tz, d > 30 ? Math.min(p.stats.vmax * .93 + wanted, Math.max(p.speed + 9, 24)) : p.speed + 2, dt, 12);
      c.stuck = c.speed < 1.5 && d > 40 ? c.stuck + dt : 0; nearest = Math.min(nearest, Math.hypot(c.x - p.x, c.z - p.z));
      for (const o of police) if (o !== c && o.on) bump(c, o);
    } else if (c.on) { c.speed += clamp(0 - c.speed, -14 * dt, 0); c.x -= Math.sin(c.yaw) * c.speed * dt; c.z -= Math.cos(c.yaw) * c.speed * dt; if (d > 130) { c.on = false; c.car.visible = false; } }
    if (!c.on) return;
    bump(p, c);
    const fl = n < need ? Math.floor(simT * 6 + n) % 2 : -1; c.bar[0].emissiveIntensity = fl === 0 ? 9 : 0; c.bar[1].emissiveIntensity = fl === 1 ? 9 : 0;
    placeCar(c, c.steerVis || 0, 0, 0, dt);
  });
  if (wanted > 0 && state === 'play') {
    evadeT = nearest > 95 ? evadeT + dt : Math.max(0, evadeT - dt * 2.5);
    if (evadeT > 9) { wanted = 0; evadeT = 0; escapes++; toast('Despistou', 'Ficha limpa. Por enquanto.', 3); }
    bustT = nearest < 8.5 && p.speed < 2.5 ? bustT + dt : 0;
    if (bustT > 2) endRun('Detido', 'Fim de linha', `Você rodou ${(dist / 1000).toFixed(1)} km, despistou a polícia ${escapes} vez(es) e saiu devendo ${money(fines)} em multas.`);
  }
  return nearest;
}
function rulesVida(dt) {
  const p = player, ni = Math.round(p.x / P), nj = Math.round(p.z / P), lx = p.x - ni * P, lz = p.z - nj * P, ix = Math.abs(lx) < W && Math.abs(lz) < W, kmh = p.speed * 3.6;
  if (ix && !inInter && p.speed > 4 && sig(ni, nj, Math.abs(p.vz) > Math.abs(p.vx) ? 0 : 1) === 2) violation('red', 'Sinal vermelho', 293, 1, 3);
  inInter = ix;
  speedT = kmh > 100 ? speedT + dt : 0; if (speedT > 1.5) violation('spd', 'Excesso de velocidade', kmh > 150 ? 880 : 195, kmh > 150 ? 2 : 1, 9);
  let wrong = false;
  if (!ix && p.speed > 7) { if (Math.abs(lx) < W && Math.abs(lz) > W + 6 && Math.abs(p.vz) > 6) wrong = lx * -Math.sign(p.vz) < -1; else if (Math.abs(lz) < W && Math.abs(lx) > W + 6 && Math.abs(p.vx) > 6) wrong = lz * Math.sign(p.vx) < -1; }
  wrongT = wrong ? wrongT + dt : 0; if (wrongT > 2.5) violation('wrong', 'Contramão', 293, 1, 8);
  $('limit').classList.toggle('over', kmh > 100);
}

// Corrida
const CITY_ROUTE = [[0, 0], [0, -3], [3, -3], [3, -1], [5, -1], [5, -5], [2, -5], [2, -7], [-1, -7], [-1, -4]].map(([i, j]) => [i * P, j * P]);
let ROUTE = CITY_ROUTE;
const gate = new THREE.Mesh(new THREE.TorusGeometry(8.4, .3, 8, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.6, .6), fog: false })); gate.visible = false; scene.add(gate);
const segDir = (n) => { const a = ROUTE[n - 1], b = ROUTE[n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, l]; };
const prog = (o) => o.cp >= ROUTE.length ? 999 : o.cp + 1 - clamp(Math.hypot(ROUTE[o.cp][0] - o.x, ROUTE[o.cp][1] - o.z) / segDir(o.cp)[2], 0, 1);
function setGate() { const c = player.cp; gate.visible = racing() && (state === 'play' || state === 'count') && c < ROUTE.length; if (!gate.visible) return; gate.position.set(ROUTE[c][0], 4.6 + groundY(ROUTE[c][0], ROUTE[c][1]), ROUTE[c][1]); gate.rotation.y = segDir(c)[0] !== 0 ? Math.PI / 2 : 0; }
function updateRace(dt, go) {
  const p = player;
  rivals.forEach((r, n) => {
    if (r.cp < ROUTE.length && go) {
      const [dx, dz] = segDir(r.cp), node = ROUTE[r.cp], lane = [-4.5, 4.5, -1.5, 1.8][n], tx = node[0] - dz * lane, tz = node[1] + dx * lane, d = Math.hypot(node[0] - r.x, node[1] - r.z);
      const turn = r.cp + 1 < ROUTE.length && (segDir(r.cp + 1)[0] !== dx || segDir(r.cp + 1)[1] !== dz), gap = prog(r) - prog(p);
      let v = r.v * (1 - M.wet * .06) * (gap > 1 ? .9 : gap < -1 ? 1.08 : 1); if (turn && d < (r.speed * r.speed - 196) / 30 + 24) v = 14;
      seek(r, tx, tz, v, dt, 8); if (d < 20) r.cp++;
    } else { r.speed += clamp(0 - r.speed, -10 * dt, 0); r.x -= Math.sin(r.yaw) * r.speed * dt; r.z -= Math.cos(r.yaw) * r.speed * dt; }
    for (const o of rivals) if (o !== r) bump(r, o);
    bump(p, r); placeCar(r, r.steerVis || 0, 0, 0, dt);
  });
  if (!go) return;
  if (p.cp < ROUTE.length && Math.hypot(ROUTE[p.cp][0] - p.x, ROUTE[p.cp][1] - p.z) < 17) { p.cp++; flash = .12; setGate(); if (p.cp < ROUTE.length) toast('Checkpoint', `${p.cp - 1} de ${ROUTE.length - 1}`, 1.3); }
  const pos = 1 + rivals.filter((r) => prog(r) > prog(p)).length;
  if (pos < lastPos) toast(pos + 'º lugar', pos === 1 ? 'Liderança. Agora segura.' : 'Ultrapassagem limpa.'); else if (pos > lastPos) toast(pos + 'º lugar', 'Perdeu a posição.');
  lastPos = pos;
  if (p.cp >= ROUTE.length) { finishPos = pos; endRun(pos + 'º', pos === 1 ? 'Venceu' : pos === 2 ? 'Quase' : 'Dá pra mais', `${M.name}, ${p.def.name}. Tempo: ${fmt(raceTime)}. ` + (pos === 1 ? 'De último a primeiro.' : 'Freia antes da esquina e acelera na saída. Performance na garagem também ajuda.')); }
}

// Online: presença em sala, uma sala por mapa.
let roomNS = null, net = null, netT = 0, netCount = 0;
// Fora do Claude o online usa um canal em tempo real do Supabase (só mensagens, nada é gravado).
const SB_URL = 'https://yrsipntxmtuzsgcflrfe.supabase.co', SB_KEY = 'sb_publishable_QEOcNajUvDDPR7va0NHS8w_yPt2iT9N';
let sbClient = null;
async function sbRoom() {
  if (!sbClient) { if (!window.supabase) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = asset('vendor/supabase.js'); s.onload = ok; s.onerror = no; document.head.appendChild(s); }); const { createClient } = window.supabase; sbClient = createClient(SB_URL, SB_KEY, { auth: { persistSession: false }, realtime: { params: { eventsPerSecond: 10 } } }); }
  const id = Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
  return { join: (name) => new Promise((ok, no) => {
    const seen = new Map(), ch = sbClient.channel('costarun-' + name, { config: { broadcast: { self: false } } });
    const api = {
      presence: (s) => ch.send({ type: 'broadcast', event: 'p', payload: { id, s } }),
      peers: () => { const now = performance.now(), out = [{ peer: id, isMe: true, kind: 'viewer' }]; for (const [k, v] of seen) { if (now - v.t > 4000) seen.delete(k); else out.push({ peer: k, isMe: false, kind: 'viewer', presence: v.s }); } return out; },
      leave: () => sbClient.removeChannel(ch),
    };
    ch.on('broadcast', { event: 'p' }, ({ payload }) => { if (payload && typeof payload.id === 'string' && payload.s && typeof payload.s === 'object' && (seen.size < 12 || seen.has(payload.id))) seen.set(payload.id.slice(0, 40), { t: performance.now(), s: payload.s }); });
    ch.subscribe((st) => { if (st === 'SUBSCRIBED') ok(api); else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') no(new Error(st)); });
  }) };
}
async function netJoin() {
  try {
    if (!roomNS) roomNS = await Promise.race([window.claude && window.claude.use ? window.claude.use('room') : null, new Promise((r) => setTimeout(() => r(null), 9000))]);
    if (!roomNS) roomNS = await sbRoom();
    const r = await roomNS.join('mapa-' + mapKey); if (mode === 'online' && state === 'play') { net = r; toast('Você está online', 'Mande o link pra galera. Quem entrar neste mapa aparece aqui.', 4); } else r.leave().catch(() => {});
  } catch (e) { net = null; if (mode === 'online' && state === 'play') toast('Não deu pra conectar', 'Você dirige sozinho por enquanto.', 4); }
}
// Corrida online: quem aperta o botão marca um horário de largada na própria presença; os outros veem e entram no grid.
let netRace = null, raceSeen = 0, myRs = 0, myFt = 0;
const racing = () => mode === 'corrida' || !!netRace;
const popCount = (t) => { const el = $('count'); el.textContent = t; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); };
function beginNetRace(start) {
  raceSeen = start; const all = net.peers().filter((q) => q.kind === 'viewer'), me = all.find((q) => q.isMe), slot = Math.max(0, all.map((q) => q.peer).sort().indexOf(me ? me.peer : ''));
  netRace = { start, go: false, last: 9, pos: 1, n: 1 }; myRs = start; myFt = 0;
  if (track) { const s = track.start(Math.floor(slot / 2) * 9, slot % 2 ? -2.4 : 2.4); resetCarAt(s.x, s.z, s.yaw); } else resetCarAt(slot % 2 ? 6 : 2, -16 - Math.floor(slot / 2) * 10, 0);
  camPos.set(player.x + Math.sin(player.yaw) * 9, groundY(player.x, player.z) + 3, player.z + Math.cos(player.yaw) * 9); setGate(); toast('Corrida online', 'Todo mundo no grid. Largada em instantes.', 3);
}
function netRaceStep() {
  const p = player, R = netRace, left = (R.start - Date.now()) / 1000;
  if (left > 0) { const n = Math.ceil(left); if (n !== R.last && n <= 3) { R.last = n; popCount(n); } return; }
  if (!R.go) { R.go = true; popCount('VAI'); }
  if (p.cp < ROUTE.length && Math.hypot(ROUTE[p.cp][0] - p.x, ROUTE[p.cp][1] - p.z) < 17) { p.cp++; flash = .12; setGate(); }
  const others = [...ghosts.values()].filter((o) => o.rs === R.start); R.n = others.length + 1; R.pos = 1 + others.filter((o) => o.ft > 0 || prog(o) > prog(p)).length;
  if (p.cp >= ROUTE.length) { const t = (Date.now() - R.start) / 1000, pos = 1 + others.filter((o) => o.ft > 0 && o.ft < t).length; myFt = +t.toFixed(2); netRace = null; setGate(); toast(pos + 'º lugar', `Tempo ${fmt(t)}. A cidade é sua de novo.`, 6); }
}
$('bRace').addEventListener('click', () => { if (net && !netRace) beginNetRace(Date.now() + 8000); });
function netLeave() { netRace = null; myRs = myFt = 0; if (net) { net.leave().catch(() => {}); net = null; } for (const g of ghosts.values()) disposeCar(g); ghosts.clear(); netCount = 0; }
function netTick(dt) {
  if (!net) return; const p = player; netT += dt;
  if (netT > .125) { netT = 0; net.presence({ x: +p.x.toFixed(2), z: +p.z.toFixed(2), y: +p.yaw.toFixed(3), v: +p.fwd.toFixed(1), rs: myRs, cp: p.cp, ft: myFt, c: { type: cfg.type, paint: cfg.paint, stripe: cfg.stripe, finish: cfg.finish, rim: cfg.rim, rimColor: cfg.rimColor, wing: cfg.wing, neon: cfg.neon, height: cfg.height } }).catch(() => {}); }
  const seen = new Set(); let n = 0;
  for (const peer of net.peers()) {
    if (peer.isMe || peer.kind !== 'viewer' || n >= 7) continue; const s = peer.presence;
    if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.z) || Math.abs(s.x) > 1e6 || Math.abs(s.z) > 1e6) continue; n++; seen.add(peer.peer);
    let g = ghosts.get(peer.peer); const key = JSON.stringify(s.c || 0).slice(0, 300);
    if (!g || g.key !== key) { if (g) disposeCar(g); g = Object.assign(buildCar(safeCfg(s.c)), { key, x: s.x, z: s.z, yaw: +s.y || 0, speed: 0, src: null }); scene.add(g.car); g.beams.forEach((b) => { b.visible = M.night; }); ghosts.set(peer.peer, g); }
    g.rs = +s.rs || 0; g.cp = clamp(+s.cp | 0, 1, ROUTE.length); g.ft = +s.ft || 0;
    if (!netRace && g.rs > raceSeen && g.rs - Date.now() > 1500 && g.rs - Date.now() < 20000) beginNetRace(g.rs);
    if (g.src !== s) { g.src = s; g.tx = s.x; g.tz = s.z; g.tyaw = Number.isFinite(+s.y) ? +s.y : 0; g.tv = clamp(+s.v || 0, -20, 90); }
  }
  for (const [id, g] of ghosts) {
    if (!seen.has(id)) { disposeCar(g); ghosts.delete(id); continue; }
    g.tx -= Math.sin(g.tyaw) * g.tv * dt; g.tz -= Math.cos(g.tyaw) * g.tv * dt; const k = 1 - Math.exp(-10 * dt);
    if (Math.hypot(g.tx - g.x, g.tz - g.z) > 30) { g.x = g.tx; g.z = g.tz; } else { g.x = lerp(g.x, g.tx, k); g.z = lerp(g.z, g.tz, k); }
    g.yaw += angDiff(g.tyaw, g.yaw) * k; g.speed = g.tv; bump(p, g); placeCar(g, 0, 0, 0, dt);
  }
  netCount = n;
}

// ---------------------------------------------------------------- partículas
const SPRAY_N = 300, spray = { pos: new Float32Array(SPRAY_N * 3), vel: new Float32Array(SPRAY_N * 3), life: new Float32Array(SPRAY_N), size: new Float32Array(SPRAY_N), next: 0 };
const sprayGeo = new THREE.BufferGeometry(); sprayGeo.setAttribute('position', new THREE.BufferAttribute(spray.pos, 3)); sprayGeo.setAttribute('aLife', new THREE.BufferAttribute(spray.life, 1)); sprayGeo.setAttribute('aSize', new THREE.BufferAttribute(spray.size, 1));
const sprayMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { uMap: { value: SOFT }, uScale: { value: 600 }, uCol: { value: new THREE.Color(.8, .8, .82) } },
  vertexShader: `attribute float aLife; attribute float aSize; uniform float uScale; varying float vA; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; float l=clamp(aLife,0.,1.); vA=l*smoothstep(1.,.8,l); gl_PointSize=aLife>0.?min(aSize*(2.2-l*1.2)*uScale/max(-mv.z,.1),uScale*.3):0.; }`,
  fragmentShader: `uniform sampler2D uMap; uniform vec3 uCol; varying float vA; void main(){ float a=texture2D(uMap,gl_PointCoord).a*vA*.3; if(a<.01) discard; gl_FragColor=vec4(uCol,a); }`,
});
const sprayPts = new THREE.Points(sprayGeo, sprayMat); sprayPts.frustumCulled = false; sprayPts.renderOrder = 3; scene.add(sprayPts);
function carSmoke(c, slip, dt) {
  const amt = Math.max(0, Math.abs(slip) - 3.5) * 2.4 + Math.max(0, M.wet - .5) * Math.abs(c.speed) * .5; let n = Math.floor(amt * dt + Math.random()); if (n <= 0) return;
  const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), d = c.def;
  while (n-- > 0) { const side = Math.random() < .5 ? -1 : 1, i = spray.next = (spray.next + 1) % SPRAY_N; spray.pos.set([c.x - fx * d.L * .3 - fz * side * d.W * .42, .2 + groundY(c.x, c.z), c.z - fz * d.L * .3 + fx * side * d.W * .42], i * 3); spray.vel.set([fx * c.speed * .12 + (Math.random() - .5) * 2, .6 + Math.random() * 1.6, fz * c.speed * .12 + (Math.random() - .5) * 2], i * 3); spray.life[i] = 1; spray.size[i] = .3 + Math.random() * .5; }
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

// ---------------------------------------------------------------- passe final com brilho
let rt = null, rtA = null, rtB = null, renderScale = 1, fw = 1, fh = 1;
const MOBILE = matchMedia('(pointer: coarse)').matches, GFX = { baixa: { s: 1, aa: 0, sh: 1024 }, media: { s: 1.5, aa: 2, sh: 2048 }, alta: { s: 2, aa: 4, sh: 2048 }, ultra: { s: 2.5, aa: 4, sh: 4096 } };
const gfx = () => GFX[opt.gfx] || GFX[MOBILE ? 'media' : 'alta'];
function applyGfx() { const q = gfx(); renderScale = Math.min(window.devicePixelRatio || 1, q.s); if (sun.shadow.mapSize.x !== q.sh) { sun.shadow.mapSize.set(q.sh, q.sh); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } resize(); }
renderScale = Math.min(window.devicePixelRatio || 1, gfx().s); sun.shadow.mapSize.set(gfx().sh, gfx().sh);
const QUAD_VS = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const bright = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, uThr: { value: 1.2 }, uPx: { value: new THREE.Vector2() } }, vertexShader: QUAD_VS,
  fragmentShader: `uniform sampler2D t; uniform float uThr; uniform vec2 uPx; varying vec2 vUv; void main(){ vec3 c=(texture2D(t,vUv+uPx*vec2(1.,1.)).rgb+texture2D(t,vUv+uPx*vec2(-1.,1.)).rgb+texture2D(t,vUv+uPx*vec2(1.,-1.)).rgb+texture2D(t,vUv-uPx).rgb)*.25; c=min(c,vec3(30.)); float l=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(c*max(l-uThr,0.)/max(l,.001),1.); }` });
const blur = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, uDir: { value: new THREE.Vector2() } }, vertexShader: QUAD_VS,
  fragmentShader: `uniform sampler2D t; uniform vec2 uDir; varying vec2 vUv; void main(){ vec3 c=texture2D(t,vUv).rgb*.227; c+=(texture2D(t,vUv+uDir*1.3846).rgb+texture2D(t,vUv-uDir*1.3846).rgb)*.3162; c+=(texture2D(t,vUv+uDir*3.2308).rgb+texture2D(t,vUv-uDir*3.2308).rgb)*.0703; gl_FragColor=vec4(c,1.); }` });
const U = { tScene: { value: null }, tBloom: { value: null }, uBlur: { value: 0 }, uCenter: { value: new THREE.Vector2(.5, .4) }, uAspect: { value: 1 }, uT: { value: 0 }, uFlash: { value: 0 }, uExpo: { value: 1 }, uBloom: { value: .5 } };
const finalMat = new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false, toneMapped: false, uniforms: U, vertexShader: QUAD_VS,
  fragmentShader: /* glsl */`
    uniform sampler2D tScene, tBloom; uniform float uBlur, uAspect, uT, uFlash, uExpo, uBloom; uniform vec2 uCenter; varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    void main(){
      vec2 dir=vUv-uCenter; float dist=length(dir*vec2(uAspect,1.));
      float amt=uBlur*smoothstep(.16,.8,dist)*.12;
      float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+uT)*43758.5453);
      vec3 c=vec3(0.); for(int i=0;i<8;i++){ float t=(float(i)+j)/8.; c+=texture2D(tScene,vUv-dir*amt*t).rgb; }
      c=clamp(c/8.,0.,60.)+texture2D(tBloom,vUv).rgb*uBloom; c=aces(c*uExpo);
      float l=dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(l),c,1.1);
      c+=vec3(-.006,.003,.016)*(1.-smoothstep(0.,.5,l));
      c*=mix(vec3(1.),vec3(1.04,1.,.94),smoothstep(.45,1.,l));
      c=(c-.5)*1.08+.5;
      vec2 q=vUv-.5; c*=1.-dot(q,q)*.45;
      c=pow(max(c,0.),vec3(1./2.2)); c+=(j-.5)*.018;
      c=mix(c,vec3(1.),uFlash);
      gl_FragColor=vec4(c,1.);
    }`,
});
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), finalMat); quad.frustumCulled = false;
const postScene = new THREE.Scene(); postScene.add(quad); const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
function pass(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(postScene, postCam); }
let rotated = false; const bpx = { x: 1, y: 1 };
function resize() {
  // Em tela em pé, o jogo inteiro gira 90 graus pra ser jogado com o aparelho de lado.
  const iw = window.innerWidth, ih = window.innerHeight, st = frame.style; rotated = ih > iw;
  if (rotated) { st.width = ih + 'px'; st.height = iw + 'px'; st.left = (iw - ih) / 2 + 'px'; st.top = (ih - iw) / 2 + 'px'; st.transform = 'rotate(90deg)'; }
  else { st.width = '100%'; st.height = '100%'; st.left = st.top = '0'; st.transform = 'none'; }
  fw = frame.clientWidth; fh = frame.clientHeight; if (!fw || !fh) return;
  const Wp = Math.round(fw * renderScale), Hp = Math.round(fh * renderScale), bw = Math.max(2, Wp >> 2), bh = Math.max(2, Hp >> 2);
  renderer.setPixelRatio(1); renderer.setSize(Wp, Hp, false);
  for (const r of [rt, rtA, rtB]) if (r) r.dispose();
  rt = new THREE.WebGLRenderTarget(Wp, Hp, { type: THREE.HalfFloatType, samples: gfx().aa, depthBuffer: true });
  rtA = new THREE.WebGLRenderTarget(bw, bh, { type: THREE.HalfFloatType, depthBuffer: false }); rtB = new THREE.WebGLRenderTarget(bw, bh, { type: THREE.HalfFloatType, depthBuffer: false });
  U.tScene.value = rt.texture; U.uAspect.value = fw / fh; bright.uniforms.uPx.value.set(1 / Wp, 1 / Hp); bpx.x = 1 / bw; bpx.y = 1 / bh;
  camera.aspect = fw / fh; camera.updateProjectionMatrix();
  sprayMat.uniforms.uScale.value = rainMat.uniforms.uScale.value = Hp / (2 * Math.tan(THREE.MathUtils.degToRad(30)));
}
addEventListener('resize', resize);

// ---------------------------------------------------------------- controles
const keys = {}, pedal = { gasAmt: 1, gas: false, brake: false, hand: false, left: false, right: false }; let wheelAng = 0, wheelDrag = null, tilt = 0, tiltSeen = 0, camMode = 0;
addEventListener('keydown', (e) => {
  keys[e.code] = true; if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (state === 'play' || state === 'count') { if (e.code === 'KeyC') nextCam(); if (e.code === 'KeyL') { lightsOn = !lightsOn; setLights(); } if (e.code === 'KeyH') horn(); if (e.code === 'KeyE') shift(1); if (e.code === 'KeyQ') shift(-1); if (e.code === 'Escape') setPause(!paused); }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
const wheelEl = $('wheel'), WMAX = 2.0;
const angAt = (e) => { const r = wheelEl.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)); };
wheelEl.addEventListener('pointerdown', (e) => { e.preventDefault(); wheelDrag = { id: e.pointerId, a: angAt(e) }; wheelEl.setPointerCapture(e.pointerId); });
wheelEl.addEventListener('pointermove', (e) => { if (!wheelDrag || e.pointerId !== wheelDrag.id) return; const a = angAt(e), d = angDiff(a, wheelDrag.a); wheelDrag.a = a; wheelAng = clamp(wheelAng + d, -WMAX, WMAX); });
for (const ev of ['pointerup', 'pointercancel']) wheelEl.addEventListener(ev, (e) => { if (wheelDrag && e.pointerId === wheelDrag.id) wheelDrag = null; });
function hold(id, k) { const el = $(id), set = (v) => (e) => { e.preventDefault(); pedal[k] = v; el.classList.toggle('hit', v); }; el.addEventListener('pointerdown', set(true)); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, set(false)); }
hold('bGas', 'gas'); { const el = $('bGas'), amt = (e) => { const r = el.getBoundingClientRect(), a = rotated ? (e.clientX - r.left) / r.width : (r.bottom - e.clientY) / r.height; pedal.gasAmt = clamp(.3 + a * 1.1, .3, 1); }; el.addEventListener('pointerdown', (e) => { amt(e); try { el.setPointerCapture(e.pointerId); } catch (x) {} }); el.addEventListener('pointermove', (e) => { if (pedal.gas) amt(e); }); } hold('bBrake', 'brake'); hold('bHand', 'hand'); hold('aL', 'left'); hold('aR', 'right');
function onTilt(e) { if (e.beta == null) return; tiltSeen = performance.now(); const side = Math.abs(e.gamma) > 40 || rotated || window.innerWidth > window.innerHeight, a = side ? e.beta * (e.gamma < 0 ? 1 : -1) : e.gamma; tilt = clamp(a / 26, -1, 1) * (opt.inv ? -1 : 1); }
let tiltOn = false;
function enableTilt() {
  // O pedido de permissão do iOS precisa sair direto do toque.
  try { if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) DeviceOrientationEvent.requestPermission().catch(() => {}); } catch (e) { /* sem sensor */ }
  try { if (window.claude && window.claude.use) window.claude.use('permissions').then((pm) => pm && pm.request && pm.request(['motion'])).catch(() => {}); } catch (e) { /* sem permissão */ }
  if (!tiltOn) { addEventListener('deviceorientation', onTilt); tiltOn = true; }
  const t0 = performance.now(); setTimeout(() => { if (opt.ctrl === 'inclinar' && tiltSeen < t0) { setCtrl('volante'); $('oNote').textContent = 'O sensor de inclinação não respondeu neste aparelho ou app. Voltei para o volante.'; } }, 2500);
}
function setCtrl(c) { opt.ctrl = c; store.set('opt', opt); wheelEl.classList.toggle('gone', c !== 'volante'); $('arrows').classList.toggle('gone', c !== 'setas'); $('tiltHint').classList.toggle('gone', c !== 'inclinar'); refreshOpts(); }
function nextCam() { camMode = (camMode + 1) % 4; }

// ---------------------------------------------------------------- som
let audio = null;
function initAudio() {
  if (audio) return; try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)(), master = ctx.createGain(); master.gain.value = opt.vol; master.connect(ctx.destination);
    const eng = ctx.createGain(); eng.gain.value = 0; eng.connect(master); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.connect(eng);
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(); o1.type = 'sawtooth'; o2.type = 'square'; const g2 = ctx.createGain(); g2.gain.value = .3; o1.connect(lp); o2.connect(g2); g2.connect(lp); o1.start(); o2.start();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = ctx.createBufferSource(); n.buffer = buf; n.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 1.2; const ng = ctx.createGain(); ng.gain.value = 0; n.connect(bp); bp.connect(ng); ng.connect(master); n.start();
    const so = ctx.createOscillator(); so.type = 'square'; const sg = ctx.createGain(); sg.gain.value = 0; const sl = ctx.createBiquadFilter(); sl.type = 'lowpass'; sl.frequency.value = 1800; so.connect(sl); sl.connect(sg); sg.connect(master); so.start();
    const ho = ctx.createOscillator(), ho2 = ctx.createOscillator(); ho.type = ho2.type = 'sawtooth'; ho.frequency.value = 415; ho2.frequency.value = 520; const hg = ctx.createGain(); hg.gain.value = 0; ho.connect(hg); ho2.connect(hg); hg.connect(master); ho.start(); ho2.start();
    audio = { ctx, master, eng, o1, o2, lp, ng, bp, so, sg, hg };
  } catch (e) { audio = null; }
}
function horn() { if (!audio || !opt.sfx) return; const t = audio.ctx.currentTime; audio.hg.gain.cancelScheduledValues(t); audio.hg.gain.setValueAtTime(.12, t); audio.hg.gain.setTargetAtTime(0, t + .35, .05); }
function updateAudio(on, gas, sirenDist) {
  if (!audio) return; const t = audio.ctx.currentTime, p = player, sp = Math.abs(p.fwd), rpmN = p.veh.rpm / 7600, f = p.veh.rpm / 60 * 1.5;
  audio.master.gain.setTargetAtTime(opt.vol, t, .1);
  audio.o1.frequency.setTargetAtTime(f, t, .05); audio.o2.frequency.setTargetAtTime(f * .5, t, .05); audio.lp.frequency.setTargetAtTime(260 + rpmN * 1500 + (gas ? 1100 : 0), t, .08);
  audio.eng.gain.setTargetAtTime(on && opt.eng ? .07 + (gas ? .07 : 0) + rpmN * .03 : 0, t, .08);
  audio.bp.frequency.setTargetAtTime(p.veh.skid > .2 ? 1500 : 500 + sp * 9, t, .1); audio.ng.gain.setTargetAtTime(on && opt.sfx ? Math.min(.11, p.veh.skid * .09 + (sp / 70) ** 2 * .05) : 0, t, .08);
  const sv = on && opt.sfx && sirenDist < 260 ? .05 * (1 - sirenDist / 260) : 0; audio.sg.gain.setTargetAtTime(sv, t, .1); audio.so.frequency.setTargetAtTime(simT % 1 < .5 ? 660 : 880, t, .04);
}

// ---------------------------------------------------------------- telas
const SCREENS = ['home', 'setup', 'garage', 'opts', 'pause', 'result'];
function show(id) { SCREENS.forEach((s) => $(s).classList.toggle('hide', s !== id)); }
// items: [chave, texto, subtexto, cor de fundo]
function chips(el, items, current, onPick, cls = 'chip') {
  el.textContent = ''; items.forEach(([k, a, b, style]) => {
    const btn = document.createElement('button'); btn.className = cls; btn.textContent = a || ''; if (b) { const s = document.createElement('small'); s.textContent = b; btn.appendChild(s); }
    if (style) btn.style.background = style; if (k === current) btn.classList.add('on'); btn.addEventListener('click', () => onPick(k)); el.appendChild(btn);
  });
}
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
function goHome() { netLeave(); state = 'home'; paused = false; applyLook(false); resetCarAt(0, 0, 0); $('hud').classList.add('hide'); $('pad').classList.remove('on'); gate.visible = false; show('home'); }
Object.entries(MODES).forEach(([k, m]) => { const b = document.createElement('button'); b.className = 'mode'; for (const [tag, txt] of [['i', m.tag], ['b', m.name], ['span', m.desc.split('. ')[0] + '.']]) { const e = document.createElement(tag); e.textContent = txt; b.appendChild(e); } b.addEventListener('click', () => openSetup(k)); $('modes').appendChild(b); });
function openSetup(k) {
  mode = k; state = 'setup'; if (k === 'vida' && MAPS[mapKey].track) mapKey = 'norte'; $('sTitle').textContent = MODES[k].name; $('sDesc').textContent = MODES[k].desc;
  chips($('maps'), Object.entries(MAPS).filter(([, m]) => !(m.track && k === 'vida')).map(([id, m]) => [id, m.name, m.sub]), mapKey, (id) => { mapKey = id; store.set('map', id); openSetup(k); }); show('setup');
}
let backTo = 'home', gTab = 'carro';
const TABS = { carro: 'Carro', pintura: 'Pintura', rodas: 'Rodas', susp: 'Suspensão', perf: 'Performance', extras: 'Extras' };
function openGarage(from) { backTo = from; state = 'garage'; show('garage'); renderGarage(); }
function renderGarage() {
  const t = $('gTabs'); t.textContent = ''; Object.entries(TABS).forEach(([k, n]) => { const b = document.createElement('button'); b.textContent = n; if (k === gTab) b.classList.add('on'); b.addEventListener('click', () => { gTab = k; renderGarage(); }); t.appendChild(b); });
  const o = $('gOpts'); o.textContent = '';
  // opts: [valor, texto, subtexto, cor]; "field" é o campo da configuração que o grupo altera.
  const group = (field, opts, cls) => { const d = document.createElement('div'); d.className = 'row'; d.style.marginRight = '14px'; chips(d, opts, cfg[field], (v) => { cfg[field] = v; setPlayerCar(); renderGarage(); }, cls); o.appendChild(d); };
  const lvl = (name) => [0, 1, 2, 3].map((n) => [n, n ? `${name} ${n}` : `${name} original`]);
  if (gTab === 'carro') group('type', Object.entries(CARS).filter(([, c]) => c.glb).map(([k, c]) => [k, c.name, c.cls]));
  if (gTab === 'pintura') { group('paint', PAINTS.map((c) => [c, '', null, hex(c)]), 'chip sw'); group('finish', Object.entries(FINISHES).map(([k, f]) => [k, f[0]])); group('stripe', STRIPES.map((c) => [c, c ? '' : '✕', null, c ? hex(c) : null]), 'chip sw'); }
  if (gTab === 'rodas') { group('rim', RIM_NAMES.map((n, i) => [i, n])); group('rimColor', RIM_COLORS.map((c) => [c, '', null, hex(c)]), 'chip sw'); }
  if (gTab === 'susp') group('height', [[1, 'Rebaixada', 'Mais estável'], [0, 'Original'], [-1, 'Elevada', 'Mais solta']]);
  if (gTab === 'perf') { group('eng', lvl('Motor')); group('tires', lvl('Pneus')); group('brk', lvl('Freios')); }
  if (gTab === 'extras') { group('wing', [[true, 'Com aerofólio'], [false, 'Sem aerofólio']]); group('neon', NEONS.map((c) => [c, c ? '' : '✕', null, c ? hex(c) : null]), 'chip sw'); }
  const s = carStats(cfg), d = CARS[cfg.type], g = $('gStats'); g.textContent = '';
  const nm = document.createElement('b'); nm.textContent = d.name; g.appendChild(nm);
  if (d.credit) { const cr = document.createElement('div'); cr.style.cssText = 'font-size:9px;opacity:.6;margin:-2px 0 4px'; cr.textContent = d.credit; g.appendChild(cr); }
  [['Velocidade', s.vmax / 84, Math.round(s.vmax * 3.6) + ' km/h'], ['Aceleração', s.acc / 27], ['Aderência', s.grip / 6], ['Freio', s.brake / 48]].forEach(([n, v, txt]) => { const r = document.createElement('div'), a = document.createElement('span'), u = document.createElement('u'), i = document.createElement('i'); a.textContent = n; i.style.width = clamp(v, 0, 1) * 100 + '%'; u.appendChild(i); r.append(a, u); if (txt) { const e = document.createElement('em'); e.style.fontStyle = 'normal'; e.textContent = txt; r.appendChild(e); } g.appendChild(r); });
}
function refreshOpts() {
  const save = (k) => (v) => { opt[k] = v; store.set('opt', opt); refreshOpts(); };
  chips($('oCtrl'), [['volante', 'Volante', 'Gira com o dedo'], ['setas', 'Setas', 'Dois botões'], ['inclinar', 'Inclinar', 'Mexe o celular']], opt.ctrl, (k) => { $('oNote').textContent = ''; setCtrl(k); if (k === 'inclinar') enableTilt(); });
  chips($('oGfx'), [['auto', 'Automático', 'Ajusta ao aparelho'], ['baixa', 'Baixo', 'Mais fluido'], ['media', 'Médio'], ['alta', 'Alto'], ['ultra', 'Ultra', 'Só aparelho forte']], opt.gfx, (v) => { save('gfx')(v); applyGfx(); });
  chips($('oGear'), [['auto', 'Automático', 'Em todos os modos'], ['manual', 'Manual', 'Só no Livre e no Online']], opt.gear, (v) => { save('gear')(v); showGear(); });
  chips($('oSfx'), [[true, 'Efeitos ligados'], [false, 'Efeitos desligados']], opt.sfx, save('sfx'));
  chips($('oEng'), [[true, 'Motor ligado'], [false, 'Motor mudo']], opt.eng, save('eng'));
  chips($('oInv'), opt.ctrl === 'inclinar' ? [[false, 'Inclinação normal'], [true, 'Inclinação invertida']] : [], opt.inv, save('inv'));
  $('oVol').value = Math.round(opt.vol * 100); $('oVolTxt').textContent = Math.round(opt.vol * 100) + '%';
}
let optsBack = 'home';
function openOpts(from) { optsBack = from; refreshOpts(); show('opts'); }
$('oVol').addEventListener('input', (e) => { opt.vol = e.target.value / 100; $('oVolTxt').textContent = e.target.value + '%'; store.set('opt', opt); });
$('oBack').addEventListener('click', () => show(optsBack));
$('toGarage').addEventListener('click', () => openGarage('home')); $('toOpts').addEventListener('click', () => openOpts('home'));
$('sGarage').addEventListener('click', () => openGarage('setup')); $('sBack').addEventListener('click', () => { state = 'home'; show('home'); });
$('gBack').addEventListener('click', () => { if (backTo === 'setup') openSetup(mode); else { state = 'home'; show('home'); } });
$('sGo').addEventListener('click', () => startRun()); $('rAgain').addEventListener('click', () => startRun()); $('rHome').addEventListener('click', goHome);
function setPause(v) { if (state !== 'play' && state !== 'count') return; paused = v; show(v ? 'pause' : ''); }
$('bPause').addEventListener('click', () => setPause(true)); $('pResume').addEventListener('click', () => setPause(false)); $('pExit').addEventListener('click', goHome); $('pOpts').addEventListener('click', () => openOpts('pause'));
$('bCam').addEventListener('click', nextCam); $('bLight').addEventListener('click', () => { lightsOn = !lightsOn; setLights(); }); $('bHorn').addEventListener('pointerdown', (e) => { e.stopPropagation(); horn(); });
let driftOn = false, blink = '';
function showGear() { $('gear').style.display = isManual() ? 'flex' : 'none'; $('gSel').textContent = mGear < 0 ? 'R' : mGear; $('gSel').style.color = mGear < 0 ? '#ff6a5a' : '#5dff7a'; }
function shift(d) { if (!isManual()) return; mGear = d > 0 ? (mGear < 0 ? 1 : Math.min(6, mGear + 1)) : (mGear <= 1 ? -1 : mGear - 1); showGear(); }
$('gUp').addEventListener('click', () => shift(1)); $('gDn').addEventListener('click', () => shift(-1));
$('bDrift').addEventListener('click', () => { driftOn = !driftOn; $('bDrift').classList.toggle('on', driftOn); });
function setBlink(k) { blink = blink === k ? '' : k; $('sL').classList.toggle('blink', blink === 'L' || blink === 'H'); $('sR').classList.toggle('blink', blink === 'R' || blink === 'H'); $('sH').classList.toggle('blink', blink === 'H'); }
for (const k of ['L', 'H', 'R']) $('s' + k).addEventListener('click', () => setBlink(k));

const camPos = V3(0, 3, 9), camLook = V3(0, 1, -10), tmp = V3(0, 0, 0), tmp2 = V3(0, 0, 0);
function resetCarAt(x, z, yaw) { Object.assign(player, { x, z, yaw, vx: 0, vz: 0, steer: 0, speed: 0, fwd: 0, slip: 0, hitV: 0, cp: 1 }); player.body.rotation.set(0, 0, 0); wheelAng = 0; spray.life.fill(0); if (player.veh) Object.assign(player.veh, { u: 0, v: 0, w: 0, ax: 0, ay: 0, gear: 1, rpm: 950, steer: 0, roll: 0, rollV: 0, pitch: 0, pitchV: 0, heave: 0, heaveV: 0, acc: 0, skid: 0 }); skA.fill(0); skGeo.attributes.aA.needsUpdate = true; skLast[0] = skLast[1] = null; mGear = 1; showGear(); }
function startRun() {
  initAudio(); if (audio && audio.ctx.state === 'suspended') audio.ctx.resume();
  netLeave(); if (!city || city.key !== mapKey) loadMap(mapKey);
  applyLook(true); paused = false; simT = Math.random() * 20;
  wanted = fines = evadeT = bustT = speedT = wrongT = escapes = 0; cool = {}; inInter = false; driftCur = driftTotal = driftT = dist = 0; raceTime = 0; lastPos = 5;
  for (const c of [...traffic, ...police, ...rivals]) { c.on = false; c.car.visible = false; }
  if (mode === 'corrida') {
    if (track) { const s = track.start(0, 2.4); resetCarAt(s.x, s.z, s.yaw); rivals.forEach((r, n) => { const q = track.start(-12 - n * 10, n % 2 ? -2.4 : 2.4); Object.assign(r, { x: q.x, z: q.z, yaw: q.yaw, speed: 0, cp: 1, on: true }); r.car.visible = true; }); }
    else { resetCarAt(2, -16, 0); rivals.forEach((r, n) => { Object.assign(r, { x: n % 2 ? 6 : 2, z: -28 - n * 11, yaw: 0, speed: 0, cp: 1, on: true }); r.car.visible = true; }); }
    state = 'count'; countT = 0;
  } else { if (track) { const s = track.start(0, 2.4); resetCarAt(s.x, s.z, s.yaw); } else resetCarAt(2, 60, 0); state = 'play'; toast(MODES[mode].name, mode === 'vida' ? 'Limite de 80 km/h. Respeite o sinal.' : mode === 'online' ? 'Conectando...' : 'Sem regras. Boa volta.', 3); if (mode === 'online') netJoin(); }
  setGate(); buildCity(true); camPos.set(player.x + Math.sin(player.yaw) * 9, groundY(player.x, player.z) + 3, player.z + Math.cos(player.yaw) * 9); flash = 1; camMode = 0; camera.clearViewOffset();
  $('limit').style.display = mode === 'vida' ? 'flex' : 'none'; $('hud').classList.remove('hide'); $('pad').classList.add('on'); show('');
}
function endRun(big, title, text) { state = 'done'; gate.visible = false; $('pad').classList.remove('on'); $('rBig').textContent = big; $('rTitle').textContent = title; $('rText').textContent = text; show('result'); }

// ---------------------------------------------------------------- câmera
let camDist = 5, camSide = 0;
const blob = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d'), g2 = x.createRadialGradient(32, 64, 4, 32, 64, 62); g2.addColorStop(0, 'rgba(0,0,0,.85)'); g2.addColorStop(.55, 'rgba(0,0,0,.55)'); g2.addColorStop(1, 'rgba(0,0,0,0)'); x.setTransform(1, 0, 0, 2, 0, -64); x.fillStyle = g2; x.fillRect(0, 0, 64, 128); const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.renderOrder = 2; scene.add(m); return m; })();
function placeBlob() { const p = player, d = p.def; blob.visible = state !== 'home' && state !== 'garage' && !!p.car; if (!blob.visible) return; blob.position.set(p.x, groundY(p.x, p.z) + .03, p.z); blob.rotation.set(p.car.rotation.x, p.yaw, 0, 'YXZ'); blob.scale.set(d.W * 1.25, 1, d.L * 1.15); }
function chaseCam(dt, snap) {
  placeBlob();
  const p = player, sp = p.speed, d = p.def, c = p.veh, gy = groundY(p.x, p.z), fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  if (camMode >= 2) { // capô e cockpit: presas ao carro, inclinam junto com a carroceria
    const cock = camMode === 3, f = cock ? -.02 : d.L * .13, r = cock ? .36 : 0, y = gy + (cock ? d.roof - .2 : d.belt + .3) + c.heave;
    camera.position.set(p.x + fx * f + rx * r, y, p.z + fz * f + rz * r); camLook.set(p.x + fx * 30 + rx * r, y - (cock ? .6 : 1.2) + c.pitch * 30, p.z + fz * 30 + rz * r); camera.lookAt(camLook); camera.rotateZ(-c.roll * .7); camPos.copy(camera.position);
  } else {
    // a câmera segue em parte a direção em que o carro realmente vai: no drift ela mostra a lateral
    const vyaw = sp > 4 && p.fwd > 0 ? Math.atan2(-p.vx, -p.vz) : p.yaw, cyaw = p.yaw + clamp(angDiff(vyaw, p.yaw), -.9, .9) * .7, far = camMode === 1, k = snap ? 1 : 1 - Math.exp(-5 * dt);
    camDist = lerp(camDist, (far ? 6.8 : 3.5) + d.L * .2 + sp * .012 + clamp(c.ax, -12, 8) * .045, k); camSide = lerp(camSide, clamp(-c.ay * .035, -.5, .5), snap ? 1 : 1 - Math.exp(-3 * dt));
    tmp.set(p.x + Math.sin(cyaw) * camDist + rx * camSide, gy + (far ? 2.2 : .95) + d.roof * .35, p.z + Math.cos(cyaw) * camDist + rz * camSide); camPos.lerp(tmp, snap ? 1 : 1 - Math.exp(-11 * dt));
    const sh = (sp / 70) ** 3 * .03 + Math.min(.25, (p.hitV || 0) * .02), tt = performance.now() * .001; camera.position.copy(camPos).add(tmp2.set((Math.sin(tt * 31) + Math.sin(tt * 47.3)) * .5 * sh, (Math.sin(tt * 37.7) + Math.sin(tt * 53.1)) * .5 * sh, 0));
    tmp.set(p.x + fx * 5 - rx * camSide * 2, gy + .75, p.z + fz * 5 - rz * camSide * 2); camLook.lerp(tmp, snap ? 1 : 1 - Math.exp(-12 * dt)); camera.lookAt(camLook);
  }
  camera.fov = lerp(camera.fov, (camMode === 3 ? 68 : camMode === 2 ? 60 : 50) + 17 * Math.min(1, sp / 70) ** 1.6, 1 - Math.exp(-3 * dt)); camera.updateProjectionMatrix();
}
let gAng = .7, gDrag = null, gAuto = 1;
canvas.addEventListener('pointerdown', (e) => { if (state === 'home' || state === 'setup' || state === 'garage') gDrag = { id: e.pointerId, x: rotated ? e.clientY : e.clientX }; });
addEventListener('pointermove', (e) => { if (!gDrag || e.pointerId !== gDrag.id) return; const x = rotated ? e.clientY : e.clientX; gAng -= (x - gDrag.x) * .008; gDrag.x = x; gAuto = 0; });
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { gDrag = null; });
function garageCam(dt) {
  gAuto = Math.min(1, gAuto + dt * .25); gAng += dt * .16 * gAuto; const g = state === 'garage', r = g ? 7.3 : 7.6;
  camera.position.set(Math.sin(gAng) * r, g ? 1.55 : 1.3, Math.cos(gAng) * r); camera.lookAt(0, .62, 0); camera.fov = 34;
  if (g) camera.setViewOffset(fw, fh, 0, -fh * .02, fw, fh); else camera.setViewOffset(fw, fh, -fw * .14, fh * .16, fw, fh);
  sun.target.position.set(0, 0, 0); sun.position.set(18, 60, 26);
}

// ---------------------------------------------------------------- painel
const mini = $('mini'), mx = mini.getContext('2d');
function drawMini() {
  const p = player, S = 236, c = S / 2, sc = .36; mx.clearRect(0, 0, S, S); mx.save(); mx.beginPath(); mx.arc(c, c, c, 0, 7); mx.clip(); mx.translate(c, c); mx.rotate(p.yaw);
  const map = (x, z) => [(x - p.x) * sc, (z - p.z) * sc], i0 = Math.round(p.x / P), j0 = Math.round(p.z / P);
  if (track) { mx.strokeStyle = 'rgba(255,255,255,.6)'; mx.lineWidth = 7; mx.lineJoin = 'round'; mx.beginPath(); for (let k = 0; k <= track.N; k += 5) { const s = track.S[k % track.N], q = map(s.x, s.z); if (k) mx.lineTo(q[0], q[1]); else mx.moveTo(q[0], q[1]); } mx.stroke(); }
  else { mx.fillStyle = 'rgba(70,150,80,.5)'; for (let i = i0 - 3; i < i0 + 3; i++) for (let j = j0 - 3; j < j0 + 3; j++) if (isPark(i, j)) { const [x, y] = map(i * P + 12, j * P + 12); mx.fillRect(x, y, 96 * sc, 96 * sc); }
  mx.strokeStyle = 'rgba(255,255,255,.5)'; mx.lineWidth = 16 * sc; mx.beginPath();
  for (let k = -4; k <= 4; k++) { const a = map((i0 + k) * P, p.z - 520), b = map((i0 + k) * P, p.z + 520), e = map(p.x - 520, (j0 + k) * P), f = map(p.x + 520, (j0 + k) * P); mx.moveTo(a[0], a[1]); mx.lineTo(b[0], b[1]); mx.moveTo(e[0], e[1]); mx.lineTo(f[0], f[1]); } mx.stroke(); }
  const dot = (x, z, col, r = 5) => { const [a, b] = map(x, z); mx.fillStyle = col; mx.beginPath(); mx.arc(a, b, r, 0, 7); mx.fill(); };
  if (racing()) { mx.strokeStyle = '#ffd24a'; mx.lineWidth = 5; mx.beginPath(); mx.moveTo(0, 0); for (let k = p.cp; k < ROUTE.length; k++) { const q = map(ROUTE[k][0], ROUTE[k][1]); mx.lineTo(q[0], q[1]); } mx.stroke(); rivals.forEach((r) => { if (r.on) dot(r.x, r.z, '#ff5a4a'); }); if (p.cp < ROUTE.length) dot(ROUTE[p.cp][0], ROUTE[p.cp][1], '#ffd24a', 7); }
  for (const t of traffic) if (t.on) dot(t.x, t.z, 'rgba(255,255,255,.55)', 3);
  for (const c2 of police) if (c2.on) dot(c2.x, c2.z, Math.floor(simT * 5) % 2 ? '#ff3030' : '#3060ff', 6);
  for (const g of ghosts.values()) dot(g.x, g.z, '#5dffa0', 6);
  mx.restore(); mx.fillStyle = '#fff'; mx.strokeStyle = 'rgba(0,0,0,.6)'; mx.lineWidth = 2; mx.beginPath(); mx.moveTo(c, c - 11); mx.lineTo(c + 8, c + 9); mx.lineTo(c, c + 4); mx.lineTo(c - 8, c + 9); mx.closePath(); mx.fill(); mx.stroke();
}
function updateHud() {
  const p = player, gear = p.veh.gear - 1, rpm = clamp(p.veh.rpm / 7600, 0, 1);
  $('gSpd').textContent = Math.round(p.speed * 3.6); $('gGear').textContent = isManual() ? (mGear < 0 ? 'R' : mGear) : p.fwd < -.5 ? 'R' : p.speed < .5 ? 'N' : gear + 1; $('gArc').setAttribute('stroke-dasharray', `${(209.44 * rpm).toFixed(1)} 314.16`);
  const st = $('status'), sub = $('sub'), eb = $('ebar'); let arrow = false;
  if (mode === 'corrida') { st.textContent = `${state === 'done' ? finishPos : lastPos}º de 5  ·  ${fmt(raceTime)}`; sub.textContent = p.cp < ROUTE.length ? `Checkpoint ${Math.max(0, p.cp - 1)} de ${ROUTE.length - 1}` : ''; arrow = p.cp < ROUTE.length; }
  else if (mode === 'vida') { st.textContent = ''; const s = document.createElement('span'); s.className = 'st'; s.textContent = '★'.repeat(wanted); const o = document.createElement('i'); o.textContent = '★'.repeat(5 - wanted); s.appendChild(o); st.appendChild(s); sub.textContent = wanted ? `Procurado  ·  Multas ${money(fines)}` : fines ? `Ficha limpa  ·  Multas ${money(fines)}` : 'Ficha limpa'; }
  else if (mode === 'livre') { st.textContent = `Drift ${Math.round(driftTotal).toLocaleString('pt-BR')} pts`; sub.textContent = driftCur > 0 ? `+${Math.round(driftCur)}` : `${(dist / 1000).toFixed(1)} km rodados`; }
  else if (netRace) { st.textContent = netRace.go ? `${netRace.pos}º de ${netRace.n}  ·  ${fmt((Date.now() - netRace.start) / 1000)}` : 'Corrida online'; sub.textContent = `Checkpoint ${Math.max(0, p.cp - 1)} de ${ROUTE.length - 1}`; arrow = p.cp < ROUTE.length; }
  else { st.textContent = net ? `Online  ·  ${netCount + 1} de 8 na cidade` : 'Online  ·  sem conexão'; sub.textContent = net && !netCount ? 'Ninguém mais neste mapa agora' : ''; }
  eb.style.opacity = mode === 'vida' && wanted && evadeT > 0 ? 1 : 0; eb.firstChild.style.width = clamp(evadeT / 9, 0, 1) * 100 + '%';
  const ar = $('arrow'); ar.style.opacity = arrow ? .95 : 0;
  if (arrow) { const n = ROUTE[p.cp], want = Math.atan2(-(n[0] - p.x), -(n[1] - p.z)); ar.style.transform = `rotate(${-angDiff(want, p.yaw)}rad)`; }
  $('bRace').style.display = mode === 'online' && net && !netRace ? '' : 'none';
  drawMini();
}

// ---------------------------------------------------------------- laço
let last = performance.now(), fpsT = 0, fpsN = 0, hudT = 0, lowN = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(.05, (now - last) / 1000); last = now; if (dt <= 0) return; const p = player; let gas = false, siren = 1e9;
  const menu = state === 'home' || state === 'setup' || state === 'garage';
  p.menu = menu;
  if (menu) { p.x = p.z = 0; p.yaw = 0; p.speed = p.fwd = 0; placeCar(p, .25, 0, 0, dt); garageCam(dt); }
  else if (!paused) {
    simT += dt;
    if (state === 'count') { const prev = Math.floor(countT); countT += dt; const cur = Math.floor(countT); if (cur !== prev || countT === dt) { const el = $('count'); el.textContent = cur >= 3 ? 'VAI' : 3 - cur; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } if (countT >= 3) state = 'play'; }
    if (state === 'play') {
      const kS = ((keys.ArrowLeft || keys.KeyA || pedal.left) ? 1 : 0) - ((keys.ArrowRight || keys.KeyD || pedal.right) ? 1 : 0);
      if (!wheelDrag) wheelAng = kS ? clamp(wheelAng - kS * 6 * dt, -WMAX * .8, WMAX * .8) : wheelAng * Math.exp(-7 * dt);
      let steer = clamp(-wheelAng / (WMAX * .8), -1, 1); if (opt.ctrl === 'inclinar' && !kS) { steer = -tilt; wheelAng = tilt * WMAX * .8; }
      gas = pedal.gas || keys.ArrowUp || keys.KeyW;
      if (netRace && !netRace.go) { p.vx = p.vz = 0; p.veh.w = 0; drivePlayer(dt, steer, false, false, true, true); } else drivePlayer(dt, steer, gas ? (keys.ArrowUp || keys.KeyW ? 1 : pedal.gasAmt) : 0, pedal.brake || keys.ArrowDown || keys.KeyS, pedal.hand || keys.Space);
      raceTime += dt; dist += p.speed * dt;
    } else { drivePlayer(dt, 0, false, state === 'done', false, true); wheelAng *= Math.exp(-7 * dt); }
    updateTraffic(dt, track ? 0 : mode === 'vida' ? 14 : mode === 'livre' ? 10 : 0);
    let hitT = false; for (const t of traffic) if (t.on && bump(p, t)) hitT = true;
    if (mode === 'corrida') updateRace(dt, state === 'play');
    if (mode === 'vida') { if (state === 'play') { rulesVida(dt); if (hitT && p.hitV > 2) violation('hit', 'Colisão', 130, 1, 5); } siren = updatePolice(dt); }
    if (mode === 'livre' && state === 'play') {
      if (Math.abs(p.slip) > 3.5 && p.speed > 9 && p.veh.skid > .2) { driftCur += Math.abs(p.slip) * p.speed * dt * .35; driftT = 1.1; } else if (driftT > 0) { driftT -= dt; if (driftT <= 0) { driftTotal += driftCur; if (driftCur > 300) toast('Drift', `+${Math.round(driftCur)} pontos`, 1.4); driftCur = 0; } }
      if (p.hitV > 3) driftCur = 0;
    }
    if (mode === 'online') { netTick(dt); if (netRace && state === 'play') netRaceStep(); }
    if (p.hitV > 3) flash = Math.max(flash, Math.min(.3, p.hitV * .02)); p.hitV = 0;
    p.tailMat.emissiveIntensity = braking ? 6 : 1.6;
    placeCar(p, p.steer, 0, 0, dt); skidMarks();
    carSmoke(p, p.veh.skid > .25 ? 3.5 + p.veh.skid * 26 : 0, dt); updateSpray(dt); buildCity(false); updateSignals(); chaseCam(dt, state === 'count' && countT < .1);
    city.ground.position.set(p.x, 0, p.z); sky.position.copy(camera.position);
    sun.target.position.set(p.x, 0, p.z); sun.position.copy(sun.target.position).addScaledVector(skyU.uSun.value, 230);
    if (track) { track.update(now / 1000); U.uExpo.value = lerp(U.uExpo.value, M.expo * (1 + 1.1 * track.inTunnel(p.x, p.z)), 1 - Math.exp(-1.4 * dt)); }
    rainMat.uniforms.uT.value = now / 1000; rainMat.uniforms.uCam.value.copy(camera.position);
    if (racing()) gate.rotation.z += dt * .6;
  }
  wheelEl.style.transform = `rotate(${wheelAng}rad)`;

  if (menu) U.uCenter.value.set(.5, .5); else { tmp.set(p.x, .8, p.z).project(camera); U.uCenter.value.set(clamp(tmp.x * .5 + .5, .25, .75), clamp(tmp.y * .5 + .5, .2, .7)); }
  U.uBlur.value = menu || paused ? 0 : sstep(22, 62, p.speed); U.uT.value = now / 1000 % 10; flash = Math.max(0, flash - dt * 1.6); U.uFlash.value = flash * flash;
  if (!rt) { resize(); if (!rt) return; }
  renderer.setRenderTarget(rt); renderer.render(scene, camera);
  bright.uniforms.t.value = rt.texture; pass(bright, rtA);
  for (const s of [1, 2]) { blur.uniforms.t.value = rtA.texture; blur.uniforms.uDir.value.set(bpx.x * s, 0); pass(blur, rtB); blur.uniforms.t.value = rtB.texture; blur.uniforms.uDir.value.set(0, bpx.y * s); pass(blur, rtA); }
  U.tBloom.value = rtA.texture; pass(finalMat, null);
  updateAudio(!menu && !paused && state !== 'done', gas, siren);

  hudT += dt; if (hudT > .09 && !menu) { hudT = 0; updateHud(); }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.remove('on'); }
  fpsT += dt; fpsN++; if (fpsT > 1.5) { const fps = fpsN / fpsT; fpsT = fpsN = 0; const floor = Math.min(window.devicePixelRatio || 1, 1.15); const top = Math.min(window.devicePixelRatio || 1, gfx().s); lowN = fps < 40 ? Math.max(1, lowN + 1) : fps > 57 ? Math.min(-1, lowN - 1) : 0; if (lowN >= 2 && renderScale > floor) { lowN = 0; renderScale = Math.max(floor, renderScale - .2); resize(); } else if (lowN <= -4 && renderScale < top) { lowN = 0; renderScale = Math.min(top, renderScale + .1); resize(); } }
}
resize(); setPlayerCar(); loadMap(mapKey); setCtrl(opt.ctrl === 'inclinar' ? 'volante' : opt.ctrl); goHome();
window.__game = {
  keys, player, police, rivals, traffic, get state() { return state; }, get track() { return track; }, get wanted() { return wanted; }, openSetup, openGarage, openOpts, startRun, violation,
  setMode(k) { mode = k; }, setMap(k) { mapKey = k; }, setCfg(c) { cfg = safeCfg(Object.assign({}, cfg, c)); setPlayerCar(); if (state === 'garage') renderGarage(); }, setTab(t) { gTab = t; renderGarage(); },
  warp(x, z, yaw = 0, v = 0) { Object.assign(player, { x, z, yaw, vx: -Math.sin(yaw) * v, vz: -Math.cos(yaw) * v }); player.veh.w = 0; }, pedal, set cam(v) { camMode = v; },
};
requestAnimationFrame(tick);

// Trava o zoom do navegador: pinça, toque duplo e gesto do Safari. Sem isso um toque duplo amplia a página e a interface fica gigante.
for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 || (e.scale && e.scale !== 1)) e.preventDefault(); }, { passive: false });
let lastTap = 0; document.addEventListener('touchend', (e) => { const now = performance.now(); if (now - lastTap < 320 && !e.target.closest('button, .chip, .card, input')) e.preventDefault(); lastTap = now; }, { passive: false });
if (window.visualViewport) visualViewport.addEventListener('resize', () => dispatchEvent(new Event('resize')));

if (window.ResizeObserver) new ResizeObserver(() => resize()).observe(document.documentElement);
