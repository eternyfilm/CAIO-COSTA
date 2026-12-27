// Carros do Contramão: carroceria modelada por seções, peças fundidas por material
// (poucas chamadas de desenho por carro) e opções de garagem.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const lerp = (a, b, t) => a + (b - a) * t;
export function radialTexture(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([o, col]) => g.addColorStop(o, col));
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export const SOFT = radialTexture([[0, 'rgba(255,255,255,1)'], [.4, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)']]);

export const CARS = {
  supra: { name: 'Supra DKZ', cls: 'Modelo 3D real', glb: 'models/supra.glb', paintMat: ['PAINTMAIN'], credit: 'Modelo 3D: TRINIKZ, CC BY-NC 4.0', L: 4.5, W: 1.95, y0: .12, hood: .72, belt: .86, roof: 1.2, deck: .9, fA: .4, fB: .88, slope: .2, rw: .34, vmax: 71, acc: 20, grip: 3.7, brake: 34 },
  falcao: { name: 'Falcão RS', cls: 'Motor traseiro', L: 4.5, W: 1.94, y0: .17, hood: .68, belt: .84, roof: 1.2, deck: .8, fA: .33, fB: .93, slope: .36, rw: .36, vmax: 70, acc: 20, grip: 4.0, brake: 36, round: 1, bigWing: 1 },
  ronin: { name: 'Ronin', cls: 'Cupê widebody', L: 4.4, W: 2.0, y0: .17, hood: .74, belt: .88, roof: 1.2, deck: .92, fA: .42, fB: .88, slope: .22, rw: .36, vmax: 68, acc: 19, grip: 3.6, brake: 33, bigWing: 1 },
  vetor: { name: 'Vetor GT', cls: 'Hiper', L: 4.55, W: 2.02, y0: .16, hood: .6, belt: .79, roof: 1.11, deck: .88, fA: .3, fB: .84, slope: .3, rw: .36, vmax: 74, acc: 21, grip: 3.5, brake: 36 },
  aspide: { name: 'Áspide', cls: 'Cupê', L: 4.45, W: 1.92, y0: .2, hood: .7, belt: .86, roof: 1.2, deck: .9, fA: .38, fB: .9, slope: .26, rw: .35, vmax: 66, acc: 18, grip: 3.3, brake: 32 },
  solene: { name: 'Solene', cls: 'Sedã', L: 4.8, W: 1.88, y0: .23, hood: .86, belt: 1.0, roof: 1.42, deck: 1.02, fA: .31, fB: .82, slope: .15, rw: .34, vmax: 60, acc: 15.5, grip: 3.9, brake: 30 },
  bruto: { name: 'Bruto', cls: 'SUV esportivo', L: 4.7, W: 1.98, y0: .34, hood: 1.1, belt: 1.22, roof: 1.72, deck: 1.24, fA: .29, fB: .97, slope: .06, rw: .41, vmax: 62, acc: 17, grip: 4.4, brake: 31 },
};
export const FINISHES = {
  metal: ['Metálico', { roughness: .3, metalness: .6, clearcoat: 1, clearcoatRoughness: .05 }],
  perola: ['Perolado', { roughness: .22, metalness: .3, clearcoat: 1, clearcoatRoughness: .03, iridescence: 1, iridescenceIOR: 1.7 }],
  fosco: ['Fosco', { roughness: .72, metalness: .35, clearcoat: 0 }],
  cromo: ['Cromado', { roughness: .05, metalness: 1, clearcoat: 0 }],
};
export const PAINTS = [0x2a9df4, 0xb5e61d, 0x6fd62a, 0xff6a00, 0xf2b705, 0xe0187a, 0xf4b6c8, 0xc8102e, 0xa9cfdc, 0xf1ede4, 0xc9ccd2, 0x101216, 0x1456d8, 0x6a1fd0, 0x7a7f88, 0x5a0f1a];
export const STRIPES = [0, 0x15171a, 0xf4f5f7, 0xff6a00, 0x1456d8, 0x4a4d52];
export const RIM_COLORS = [0x15171a, 0xc0c6d0, 0xb08d3c, 0xc8102e, 0x6a1fd0, 0xf4f5f7];
export const RIM_NAMES = ['5 raios', 'Multirraio', 'Disco'];
export const NEONS = [0, 0x3a7bff, 0xff2a6a, 0x38ff9a, 0xb24bff, 0xffb020];
export const defaultCfg = () => ({ type: 'supra', paint: 0xf4b6c8, stripe: 0, finish: 'metal', rim: 0, rimColor: 0x15171a, wing: true, height: 0, neon: 0, eng: 0, tires: 0, brk: 0 });
export function carStats(cfg) {
  const d = CARS[cfg.type];
  return { vmax: d.vmax * (1 + .04 * cfg.eng), acc: d.acc * (1 + .08 * cfg.eng), grip: d.grip * (1 + .07 * cfg.tires) * (1 - cfg.height * .03), brake: d.brake * (1 + .1 * cfg.brk) };
}

// Casca por seções: cada estação tem largura e alturas; o contorno é uma superelipse.
function loft(st, n = 4, RING = 22) {
  const pos = [], idx = [];
  for (const q of st) for (let j = 0; j < RING; j++) {
    const a = j / RING * Math.PI * 2, cx = Math.cos(a), sy = Math.sin(a), ex = Math.sign(cx) * Math.abs(cx) ** (2 / n), ey = Math.sign(sy) * Math.abs(sy) ** (2 / n), t = (ey + 1) / 2;
    pos.push(ex * q.w / 2 * lerp(1, q.tw ?? .9, t), lerp(q.y0, q.y1, t), q.z);
  }
  for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < RING; j++) { const a = i * RING + j, b = i * RING + (j + 1) % RING, c = a + RING, d = b + RING; idx.push(a, b, c, b, d, c); }
  for (const [i, flip] of [[0, false], [st.length - 1, true]]) { const q = st[i], c = pos.length / 3; pos.push(0, (q.y0 + q.y1) / 2, q.z); for (let j = 0; j < RING; j++) { const a = i * RING + j, b = i * RING + (j + 1) % RING; flip ? idx.push(c, a, b) : idx.push(c, b, a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// Junta várias peças em uma malha por material.
const _m = new THREE.Matrix4(), _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Matrix3(), _v = new THREE.Vector3();
class Parts {
  constructor() { this.b = new Map(); }
  add(geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
    _m.compose(_p.set(...p), _q.setFromEuler(_e.set(...r)), _s.set(...s)); _n.getNormalMatrix(_m);
    let b = this.b.get(mat); if (!b) this.b.set(mat, b = { pos: [], nor: [], idx: [] });
    const base = b.pos.length / 3, gp = geo.attributes.position, gn = geo.attributes.normal, ix = geo.index;
    for (let i = 0; i < gp.count; i++) { _v.fromBufferAttribute(gp, i).applyMatrix4(_m); b.pos.push(_v.x, _v.y, _v.z); _v.fromBufferAttribute(gn, i).applyMatrix3(_n).normalize(); b.nor.push(_v.x, _v.y, _v.z); }
    for (let i = 0; i < ix.count; i++) b.idx.push(ix.getX(i) + base);
    return this;
  }
  build(parent) {
    for (const [mat, b] of this.b) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3)); g.setIndex(b.idx); const m = new THREE.Mesh(g, mat); m.castShadow = true; parent.add(m); }
  }
}

const BOX = new THREE.BoxGeometry(1, 1, 1), CYL = new THREE.CylinderGeometry(1, 1, 1, 18), SPH = new THREE.SphereGeometry(1, 10, 8), DISC = new THREE.CircleGeometry(1, 24);
const TIRE = new THREE.TorusGeometry(.72, .28, 10, 26), RING = new THREE.TorusGeometry(.56, .06, 6, 24), FLARE = new THREE.TorusGeometry(1, .09, 6, 18, Math.PI);
const tireMat = new THREE.MeshStandardMaterial({ color: 0x0d0e11, roughness: .9 });
const blackMat = new THREE.MeshStandardMaterial({ color: 0x08090b, roughness: .6 });
const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd4, roughness: .15, metalness: 1 });
const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x05070a, roughness: .04, metalness: .9, clearcoat: 1 });
const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xfff0d0, emissiveIntensity: 5 });
const plateMat = new THREE.MeshStandardMaterial({ color: 0xe8e8e2, roughness: .5 });
const calMat = new THREE.MeshStandardMaterial({ color: 0xd01818, roughness: .4 });
const bandMat = new THREE.MeshStandardMaterial({ color: 0x0b1224, roughness: .4, metalness: .3 });
const beamMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  vertexShader: `varying float vT; varying vec3 vN; varying vec3 vV; void main(){ vT=uv.y; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `varying float vT; varying vec3 vN; varying vec3 vV; void main(){ float rim=abs(dot(normalize(vN),normalize(vV))); float t=clamp(vT,0.,1.); float a=t*t*rim*sqrt(rim)*.3; gl_FragColor=vec4(vec3(1.,.9,.72)*a,a); }`,
});
const BEAM = new THREE.ConeGeometry(2.4, 15, 14, 1, true), BLOB = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const SHARED = new Set([BEAM, BLOB]);

// Modelos .glb: carregados uma vez, clonados por carro, com a pintura trocada pela cor escolhida.
const glbCache = new Map();
function loadGlb(d) {
  if (!glbCache.has(d.glb)) glbCache.set(d.glb, new Promise((res, rej) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(new URL(d.glb, import.meta.url).href, (g) => {
    // O arquivo já vem limpo, em metros, centrado, com os pneus no chão e a frente para -z.
    const root = g.scene, wrap = new THREE.Group(); wrap.add(root); root.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    if (d.flip) root.rotation.y = Math.PI; wrap.scale.setScalar(d.scale || 1);
    const out = new THREE.Group(); out.add(wrap); res(out);
  }, undefined, rej)));
  return glbCache.get(d.glb);
}
function buildGlbCar(cfg, d) {
  const car = new THREE.Group(), body = new THREE.Group(); car.add(body);
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1408, emissiveIntensity: 1.6 }), own = [tailMat], { L, W } = d, o = { alive: true };
  loadGlb(d).then((src) => {
    if (!o.alive) return; const m = src.clone(true), mats = new Map();
    m.traverse((x) => { if (x.isMesh && d.paintMat.includes(x.material.name)) { if (!mats.has(x.material)) { const p = x.material.clone(); p.map = null; p.color.set(cfg.paint); Object.assign(p, { roughness: FINISHES[cfg.finish][1].roughness, metalness: FINISHES[cfg.finish][1].metalness }); mats.set(x.material, p); own.push(p); } x.material = mats.get(x.material); } });
    // Rodas: o nó WHEEL_* é o pivô de esterço; um grupo interno gira no eixo.
    m.updateMatrixWorld(true); const ws = []; m.traverse((x) => { if (x.name.startsWith('WHEEL_')) ws.push(x); });
    for (const x of ws) { let w = null; x.traverse((y) => { if (y.name.startsWith('SPIN_')) w = y; }); if (!w) continue; car.add(x); o.wheels.push({ pivot: x, w, front: x.name[6] === 'F' }); }
    body.add(m);
  }).catch(() => {
    // Quem abre por link público não recebe o arquivo do modelo: cai num carro desenhado em código.
    if (!o.alive) return; const fb = buildCar({ ...cfg, type: 'ronin', neon: 0 }); car.add(fb.car); o.wheels.push(...fb.wheels); own.push(...fb.own);
  });
  body.position.y = -cfg.height * .03;
  const beams = [];
  for (const sx of [-1, 1]) {
    const beam = new THREE.Mesh(BEAM, beamMat); beam.rotation.x = Math.PI / 2; beam.position.set(sx * W * .3, d.hood - .13, -L / 2 - 7.5); body.add(beam); beams.push(beam);
  }
  const shadow = new THREE.Mesh(BLOB, new THREE.MeshBasicMaterial({ map: SOFT, color: 0x000000, transparent: true, opacity: .6, depthWrite: false })); shadow.scale.set(W * 1.7, 1, L * 1.35); shadow.position.y = .03; car.add(shadow); own.push(shadow.material);
  if (cfg.neon) { const neon = new THREE.Mesh(BLOB, new THREE.MeshBasicMaterial({ map: SOFT, color: new THREE.Color(cfg.neon).multiplyScalar(2.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); neon.scale.set(W * 2.5, 1, L * 1.5); neon.position.y = .05; car.add(neon); own.push(neon.material); }
  return Object.assign(o, { car, body, wheels: [], def: d, stats: carStats(cfg), tailMat, beams, bar: null, spin: 0, own, bodyY: body.position.y, glb: true });
}

export function buildCar(cfg, police = false) {
  if (CARS[cfg.type].glb && !police) return buildGlbCar(cfg, CARS[cfg.type]);
  const d = CARS[cfg.type], car = new THREE.Group(), body = new THREE.Group(); car.add(body);
  const paint = new THREE.MeshPhysicalMaterial({ color: police ? 0xf2f3f5 : cfg.paint, side: THREE.DoubleSide, ...FINISHES[police ? 'metal' : cfg.finish][1] });
  const rimMat = new THREE.MeshStandardMaterial({ color: police ? 0x15171a : cfg.rimColor, roughness: .28, metalness: .9 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1408, emissiveIntensity: 1.6 });
  const own = [paint, rimMat, tailMat];
  const stripeMat = cfg.stripe && !police ? new THREE.MeshStandardMaterial({ color: cfg.stripe, roughness: .45, metalness: .3 }) : null; if (stripeMat) own.push(stripeMat);
  const { L, W } = d, z = (f) => (f - .5) * L, B = new Parts();
  const bx = (mat, w, h, dd, x, y, zz, r) => B.add(BOX, mat, [x, y, zz], r, [w, h, dd]);

  // Casco: bico baixo, capô subindo até a cintura, traseira fechando.
  B.add(loft([
    { z: z(0), w: W * .74, y0: d.y0 + .2, y1: d.hood - .2 }, { z: z(.025), w: W * .9, y0: d.y0 + .06, y1: d.hood - .08 }, { z: z(.1), w: W * .975, y0: d.y0, y1: d.hood },
    { z: z(d.fA - .04), w: W, y0: d.y0, y1: d.belt - .02 }, { z: z(.55), w: W, y0: d.y0, y1: d.belt }, { z: z(d.fB - .06), w: W, y0: d.y0, y1: d.belt },
    { z: z(Math.min(.94, d.fB + .04)), w: W * .985, y0: d.y0 + .01, y1: d.deck }, { z: z(.975), w: W * .93, y0: d.y0 + .06, y1: d.deck - .04 }, { z: z(1), w: W * .8, y0: d.y0 + .2, y1: d.deck - .2 },
  ], 5), paint);
  // Cabine envidraçada e teto.
  const gw = W * .88, fS = d.fA + .13, fE = d.fB - d.slope;
  B.add(loft([{ z: z(d.fA), w: gw, y0: d.belt - .06, y1: d.belt - .02, tw: 1 }, { z: z(d.fA + .03), w: gw, y0: d.belt - .06, y1: d.belt + .1, tw: .95 }, { z: z(fS), w: gw, y0: d.belt - .06, y1: d.roof, tw: .78 }, { z: z(fE), w: gw, y0: d.belt - .06, y1: d.roof - .02, tw: .78 }, { z: z(d.fB - .02), w: gw, y0: d.belt - .06, y1: d.belt + .06, tw: .95 }, { z: z(d.fB), w: gw, y0: d.belt - .06, y1: d.belt - .02, tw: 1 }], 5), glassMat);
  B.add(loft([{ z: z(fS - .015), w: gw * .8, y0: d.roof - .07, y1: d.roof - .005, tw: .96 }, { z: z(fS + .03), w: gw * .81, y0: d.roof - .06, y1: d.roof + .022, tw: .96 }, { z: z(fE - .03), w: gw * .81, y0: d.roof - .06, y1: d.roof + .012, tw: .96 }, { z: z(fE + .015), w: gw * .8, y0: d.roof - .08, y1: d.roof - .02, tw: .96 }], 6), paint);
  for (const sx of [-1, 1]) {
    bx(blackMat, .05, d.roof - d.belt + .02, .1, sx * gw * .447, (d.roof + d.belt) / 2, z((fS + fE) / 2 + .02), [0, 0, sx * .2]);
    bx(blackMat, .07, .09, L * .46, sx * (W / 2 - .02), d.y0 + .04, z(.5));
    if (d.round) { B.add(SPH, paint, [sx * W * .33, d.hood - .1, z(.1)], [0, 0, 0], [.2, .16, .34]); B.add(SPH, lampMat, [sx * W * .33, d.hood - .06, z(.04)], [0, 0, 0], [.13, .1, .1]); B.add(RING, chromeMat, [sx * W * .33, d.hood - .05, z(.035)], [-.5, 0, 0], [.24, .19, .2]); }
    else bx(lampMat, W * .2, .07, .1, sx * W * .32, d.hood - .13, z(.022), [0, sx * -.35, 0]);
    bx(tailMat, W * .3, .07, .07, sx * W * .29, d.deck - .14, z(.99), [0, sx * .3, 0]);
    B.add(SPH, paint, [sx * (W / 2 + .07), d.belt + .05, z(d.fA + .06)], [0, 0, 0], [.12, .07, .09]);
    B.add(CYL, chromeMat, [sx * W * .2, d.y0 + .13, z(.995)], [Math.PI / 2, 0, 0], [.055, .14, .055]);
  }
  bx(blackMat, W * .5, (d.hood - d.y0) * .3, .06, 0, d.y0 + (d.hood - d.y0) * .34, z(.006));
  bx(blackMat, W * .88, .04, .32, 0, d.y0 + .02, z(.03));
  bx(blackMat, W * .8, .07, .34, 0, d.y0 + .04, z(.975));
  for (const fx of [-.3, -.1, .1, .3]) bx(blackMat, .03, .1, .3, fx * W, d.y0 + .07, z(.985));
  bx(tailMat, W * .22, .05, .05, 0, d.deck - .14, z(.997));
  bx(plateMat, .44, .12, .02, 0, (d.y0 + d.deck) / 2 - .04, z(1) + .006);
  if (stripeMat) {
    const seg = (za, ya, zb, yb) => { const len = Math.hypot(zb - za, yb - ya); for (const sx of [-1, 1]) bx(stripeMat, W * .1, .012, len, sx * W * .075, (ya + yb) / 2 + .012, (za + zb) / 2, [Math.atan2(ya - yb, zb - za) * -1, 0, 0]); };
    seg(z(.1), d.hood, z(d.fA - .04), d.belt - .02); seg(z(fS + .03), d.roof + .014, z(fE - .03), d.roof + .006); seg(z(Math.min(.94, d.fB + .04)), d.deck, z(.975), d.deck - .04);
  }
  if (cfg.wing && !police && d.bigWing) { bx(blackMat, W * .98, .03, .34, 0, d.deck + .42, z(.97), [.1, 0, 0]); for (const sx of [-1, 1]) { bx(blackMat, .035, .44, .1, sx * W * .26, d.deck + .2, z(.95), [.25, 0, 0]); bx(blackMat, .03, .16, .4, sx * W * .49, d.deck + .44, z(.97)); } }
  else if (cfg.wing && !police) { bx(blackMat, W * .88, .035, .3, 0, d.deck + .22, z(.955)); for (const sx of [-1, 1]) bx(blackMat, .05, .22, .16, sx * W * .32, d.deck + .11, z(.955)); }
  if (cfg.type === 'bruto') for (const sx of [-1, 1]) bx(blackMat, .05, .05, L * .34, sx * gw * .32, d.roof + .05, z(.56));
  let bar = null;
  if (police) {
    bar = [new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1010, emissiveIntensity: 0 }), new THREE.MeshStandardMaterial({ color: 0x000040, emissive: 0x1040ff, emissiveIntensity: 0 })]; own.push(...bar);
    bx(blackMat, W * .56, .05, .3, 0, d.roof + .045, z(.5));
    bx(bar[0], W * .26, .1, .24, -W * .14, d.roof + .11, z(.5)); bx(bar[1], W * .26, .1, .24, W * .14, d.roof + .11, z(.5));
    for (const sx of [-1, 1]) bx(bandMat, .02, (d.belt - d.y0) * .42, L * .44, sx * (W / 2 + .004), (d.belt + d.y0) / 2 + .04, z(.52));
    bx(bandMat, W * .7, .02, L * .12, 0, d.hood + .012, z(.12), [-.12, 0, 0]);
  }
  // Caixas de roda, molduras e pinças.
  const r = d.rw, WPOS = [[-1, .17, 1], [1, .17, 1], [-1, .8, 0], [1, .8, 0]];
  for (const [sx, f] of WPOS) {
    B.add(DISC, blackMat, [sx * (W / 2 + .004), r + .01, z(f)], [0, sx * Math.PI / 2, 0], [r + .075, r + .075, 1]);
    B.add(FLARE, cfg.type === 'bruto' || police ? blackMat : paint, [sx * (W / 2 + .004), r + .01, z(f)], [0, Math.PI / 2, 0], [r + .09, r + .09, .5]);
    bx(calMat, .05, .17, .1, sx * (W / 2 + .018), r + .2 * r, z(f) + .34 * r, [sx * .0, 0, 0]);
  }
  B.build(body);
  body.position.y = -cfg.height * .045;

  const wheels = [];
  for (const [sx, f, front] of WPOS) {
    const pivot = new THREE.Group(); pivot.position.set(sx * (W / 2 - .05), r, z(f)); car.add(pivot);
    const w = new THREE.Group(); w.scale.setScalar(r); pivot.add(w);
    const P = new Parts();
    P.add(TIRE, tireMat, [0, 0, 0], [0, Math.PI / 2, 0], [1, 1, 1.25]);
    P.add(CYL, blackMat, [sx * .2, 0, 0], [0, 0, Math.PI / 2], [.5, .1, .5]);
    P.add(CYL, rimMat, [sx * .16, 0, 0], [0, 0, Math.PI / 2], [.16, .36, .16]);
    P.add(RING, rimMat, [sx * .27, 0, 0], [0, Math.PI / 2, 0]);
    const style = police ? 2 : cfg.rim;
    if (style === 2) { P.add(CYL, rimMat, [sx * .25, 0, 0], [0, 0, Math.PI / 2], [.56, .05, .56]); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; P.add(CYL, blackMat, [sx * .27, Math.cos(a) * .36, Math.sin(a) * .36], [0, 0, Math.PI / 2], [.085, .04, .085]); } }
    else { const n = style === 1 ? 10 : 5, sw = style === 1 ? .045 : .085; for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; P.add(BOX, rimMat, [sx * .27, Math.cos(a) * .3, Math.sin(a) * .3], [a, 0, 0], [.07, .52, sw]); } }
    P.build(w); wheels.push({ pivot, w, front });
  }
  const beams = [];
  for (const sx of [-1, 1]) {
    const beam = new THREE.Mesh(BEAM, beamMat); beam.rotation.x = Math.PI / 2; beam.position.set(sx * W * .3, d.hood - .13, z(.02) - 7.6); body.add(beam); beams.push(beam);
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: SOFT, color: 0xff2a12, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .45, fog: false })); gl.scale.setScalar(.55); gl.position.set(sx * W * .29, d.deck - .14, z(1) + .06); body.add(gl); own.push(gl.material);
  }
  const shadow = new THREE.Mesh(BLOB, new THREE.MeshBasicMaterial({ map: SOFT, color: 0x000000, transparent: true, opacity: .6, depthWrite: false })); shadow.scale.set(W * 1.7, 1, L * 1.35); shadow.position.y = .03; car.add(shadow); own.push(shadow.material);
  if (cfg.neon && !police) { const neon = new THREE.Mesh(BLOB, new THREE.MeshBasicMaterial({ map: SOFT, color: new THREE.Color(cfg.neon).multiplyScalar(2.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); neon.scale.set(W * 2.5, 1, L * 1.5); neon.position.y = .05; car.add(neon); own.push(neon.material); }
  return { car, body, wheels, def: d, stats: carStats(cfg), tailMat, beams, bar, spin: 0, own, bodyY: body.position.y };
}
export function disposeCar(o) {
  o.alive = false; o.car.removeFromParent(); if (!o.glb) o.car.traverse((m) => { if (m.geometry && !SHARED.has(m.geometry)) m.geometry.dispose(); }); o.own.forEach((m) => m.dispose());
}
