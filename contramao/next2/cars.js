// Carregador genérico de carros em GLB. Lê cars.json, normaliza o modelo (escala, chão, centro),
// encontra as rodas pelos nomes dos nós e monta um pivô por roda para esterço, giro e suspensão.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

// Conserto dos modelos do pacote "carros-novos" (cars.json: "repair": true). Eles chegam com três defeitos de fabricação:
// faces viradas para dentro (a carroceria parecia vazada), rodas deitadas (cilindro com o eixo para cima) e nenhuma normal (sombreado em blocos).
const PRESET = { vidro: { color: 0x0a0f15, metalness: 0, roughness: .04, transparent: true, opacity: .62, envMapIntensity: 1.8 }, cromo: { color: 0xd9dde2, metalness: 1, roughness: .1, envMapIntensity: 1.5 }, aro: { color: 0xb9bec6, metalness: .95, roughness: .22, envMapIntensity: 1.4 },
  pneu: { color: 0x0b0b0c, metalness: 0, roughness: .94, envMapIntensity: .2 }, carbono: { color: 0x121316, metalness: .3, roughness: .42, clearcoat: 1, clearcoatRoughness: .15 }, preto: { color: 0x0a0a0c, metalness: .1, roughness: .62 },
  farol: { color: 0xfff4d6, metalness: 0, roughness: .12, emissive: 0xfff0c8, emissiveIntensity: .9 }, lanterna: { color: 0x8c0a10, metalness: 0, roughness: .2, emissive: 0xd00a14, emissiveIntensity: .7, clearcoat: 1 }, banco: { color: 0x1b1b20, metalness: 0, roughness: .9 }, pinca: { color: 0xc8121c, metalness: .3, roughness: .4 } };
function repair(src) { const mats = {}, cantos = {}, A = new THREE.Vector3(), B = new THREE.Vector3(), Cc = new THREE.Vector3(), bx = new THREE.Box3();
  src.traverse((x) => { if (!x.isMesh) return; const g = x.geometry, p = g.attributes.position, ix = g.index; if (!ix) return;
    let vol = 0; for (let t = 0; t < ix.count; t += 3) { A.fromBufferAttribute(p, ix.getX(t)); B.fromBufferAttribute(p, ix.getX(t + 1)); Cc.fromBufferAttribute(p, ix.getX(t + 2)); vol += A.dot(B.cross(Cc)); }
    if (vol < 0) { const a = ix.array; for (let t = 0; t < a.length; t += 3) { const k = a[t + 1]; a[t + 1] = a[t + 2]; a[t + 2] = k; } ix.needsUpdate = true; }
    const m = /^(roda|aro|raio|cubo|pinca)_(FL|FR|RL|RR)/.exec(x.name); if (m) (cantos[m[2]] = cantos[m[2]] || []).push(x); });
  for (const k in cantos) { const pneu = cantos[k].find((x) => x.name.startsWith('roda_')); if (!pneu) continue; pneu.geometry.computeBoundingBox(); const c = pneu.geometry.boundingBox.getCenter(new THREE.Vector3()), sz = pneu.geometry.boundingBox.getSize(new THREE.Vector3());
    if (sz.y < sz.x * .7) for (const x of cantos[k]) x.geometry.translate(-c.x, -c.y, -c.z).rotateX(Math.PI / 2).translate(c.x, c.y, c.z); }
  src.traverse((x) => { if (!x.isMesh) return; x.geometry.deleteAttribute('normal'); x.geometry = toCreasedNormals(x.geometry, x.name === 'carroceria' ? .75 : .5); const n = x.material.name, pr = PRESET[n]; if (pr) { x.material = mats[n] || (mats[n] = Object.assign(new THREE.MeshPhysicalMaterial(pr), { name: n })); } }); }


const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const WHEEL_RE = /wheel|tire|tyre|rim|roda/i;

let REG = null;
export async function loadRegistry(baseUrl) { return REG || (REG = await (await fetch(new URL('cars.json', baseUrl))).json()); }

export async function loadCar(gltfLoad, baseUrl, id) {
  const reg = await loadRegistry(baseUrl), key = reg.cars[id] ? id : reg.default, d = reg.cars[key];
  const g = await gltfLoad(new URL(d.file, baseUrl).href), src = g.scene, car = new THREE.Group(), body = new THREE.Group(); car.add(body);
  // normalização: frente para -Z, comprimento real, pneus no chão, centro na origem
  if (d.repair) repair(src);
  const fit = new THREE.Group(); fit.add(src); let autoLen = 0;
  if (d.auto) { // veículo importado: descobre sozinho qual eixo é a altura e qual é o comprimento
    src.updateMatrixWorld(true); const s0 = new THREE.Box3().setFromObject(src, true).getSize(new THREE.Vector3()), tilt = new THREE.Group(); fit.add(tilt); tilt.add(src);
    if (s0.x < s0.y && s0.x <= s0.z) tilt.rotation.z = Math.PI / 2; else if (s0.z < s0.y && s0.z < s0.x) tilt.rotation.x = -Math.PI / 2;
    fit.updateMatrixWorld(true); const s1 = new THREE.Box3().setFromObject(fit, true).getSize(new THREE.Vector3()), L = Math.max(s1.x, s1.z);
    fit.rotation.y = (s1.x > s1.z ? Math.PI / 2 : Math.PI) + (d.flip ? Math.PI : 0); autoLen = L > 2.6 && L < 6.2 ? L : 4.5; const wrap = new THREE.Group(); wrap.add(fit); fit.updateMatrixWorld(true); }
  else if (d.yaw) src.rotation.y = d.yaw * Math.PI / 180; fit.updateMatrixWorld(true); const len = d.length || autoLen;
  let box = new THREE.Box3().setFromObject(fit, true); const size = box.getSize(new THREE.Vector3());
  if (len) fit.scale.setScalar(len / Math.max(size.x, size.z)); fit.updateMatrixWorld(true); box = new THREE.Box3().setFromObject(fit, true);
  const c = box.getCenter(new THREE.Vector3()); if (len || d.recenter) fit.position.set(-c.x, -box.min.y, -c.z); fit.updateMatrixWorld(true);
  // materiais: pintura com verniz, o resto recebe o reflexo do ambiente
  const paint = new THREE.MeshPhysicalMaterial({ color: d.color || '#c8ccd0', metalness: .42, roughness: .22, clearcoat: 1, clearcoatRoughness: .025, envMapIntensity: 1.45 });
  src.traverse((x) => { if (!x.isMesh) return; x.castShadow = false; x.receiveShadow = true; const m = x.material; if ((d.paint || []).includes(m.name)) x.material = paint; else if (/tire|tyre|rubber|gum|pneu|borracha/i.test(m.name)) { m.roughness = .92; m.metalness = 0; m.envMapIntensity = .2; m.transparent = false; m.alphaTest = 0; } else if (m.envMapIntensity !== undefined) m.envMapIntensity = 1.1; });
  // rodas: nós indicados em cars.json, ou achados pelo nome; ficam os mais altos na hierarquia
  const pats = d.wheels, isWheel = (n) => pats ? pats.some((p) => n.name.includes(p)) : WHEEL_RE.test(n.name) && !/steer|volante/i.test(n.name);
  let nodes = []; src.traverse((x) => { if (isWheel(x)) { let p = x.parent, nested = false; while (p) { if (isWheel(p)) nested = true; p = p.parent; } if (!nested) nodes.push(x); } });
  // agrupa por canto (frente/trás, esquerda/direita) usando a posição no mundo
  const P = new THREE.Vector3(), corners = new Map();
  const group = (list) => { corners.clear(); for (const n of list) { const b = new THREE.Box3().setFromObject(n, true); if (b.isEmpty()) continue; b.getCenter(P); const k = (P.z < 0 ? 'F' : 'R') + (P.x < 0 ? 'L' : 'R'); if (!corners.has(k)) corners.set(k, { nodes: [], box: new THREE.Box3() }); const q = corners.get(k); q.nodes.push(n); q.box.union(b); } return corners.size === 4; };
  let found = group(nodes) ? 'nome' : '';
  if (!found && d.auto) { // sem nomes úteis: procura peças com cara de roda (redondas de lado, estreitas, encostadas no chão, nos cantos)
    const all = new THREE.Box3().setFromObject(fit, true), W = all.max.x - all.min.x, S3 = new THREE.Vector3(), cand = [];
    src.traverse((x) => { if (!x.isMesh) return; const b = new THREE.Box3().setFromObject(x, true); b.getSize(S3); b.getCenter(P); if (S3.y > .45 && S3.y < 1 && Math.abs(S3.y - S3.z) < S3.y * .22 && S3.x < .5 && b.min.y - all.min.y < .14 && Math.abs(P.x) > W * .26) cand.push(x); });
    if (group(cand)) { found = 'forma'; nodes = cand; } else corners.clear(); }
  const wheels = [], spec = [];
  for (const k of ['FL', 'FR', 'RL', 'RR']) { const q = corners.get(k); if (!q) continue; const ctr = q.box.getCenter(new THREE.Vector3()), sz = q.box.getSize(new THREE.Vector3()), radius = clamp(Math.min(sz.y, sz.z) / 2, .24, .44); ctr.y = q.box.min.y + radius; /* o centro é medido a partir da base do pneu: a roda da física e a roda desenhada encostam no chão no mesmo ponto */
    const pivot = new THREE.Group(), spin = new THREE.Group(); pivot.position.copy(ctr); pivot.add(spin); car.add(pivot);
    for (const n of q.nodes) { // o modelo já preparado traz o seu próprio nó de giro; nos outros, a roda inteira gira
      let own = null; if (d.spin) n.traverse((y) => { if (y.name.startsWith(d.spin)) own = y; });
      const fixed = []; if (d.wheelsNot) n.traverse((y) => { if (d.wheelsNot.some((p) => y.name.includes(p))) fixed.push(y); });
      if (own) { pivot.attach(n); wheels.push({ pivot, spin: own, front: k[0] === 'F', y0: ctr.y, ang: 0, own: true }); } else { spin.attach(n); for (const y of fixed) pivot.attach(y); } }
    if (!wheels.find((w) => w.pivot === pivot)) wheels.push({ pivot, spin, front: k[0] === 'F', y0: ctr.y, ang: 0 });
    spec.push({ x: ctr.x, z: ctr.z, front: k[0] === 'F', radius }); }
  if (d.auto && spec.length !== 4) { // rodas não separáveis: o carro dirige com apoios nos cantos, sem animação de roda
    const all = new THREE.Box3().setFromObject(fit, true), W = all.max.x - all.min.x, Lz = all.max.z - all.min.z; spec.length = 0; for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) spec.push({ x: sx * W * .41, z: sz * Lz * .3, front: sz < 0, radius: .33 }); found = ''; }
  body.add(d.auto ? fit.parent : fit);
  const bb = new THREE.Box3().setFromObject(fit, true), dim = bb.getSize(new THREE.Vector3());
  { // a sombra vem de duas caixas invisíveis em vez de redesenhar o carro inteiro (centenas de milhares de triângulos) na passada de sombra
    const pm = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), mk = (w, h, l, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), pm); m.position.set((bb.min.x + bb.max.x) / 2, bb.min.y + y, (bb.min.z + bb.max.z) / 2 + z); m.castShadow = true; m.userData.proxy = true; m.raycast = () => {}; body.add(m); };
    mk(dim.x * .9, dim.y * .42, dim.z * .97, dim.y * .4, 0); mk(dim.x * .74, dim.y * .4, dim.z * .46, dim.y * .78, dim.z * .05); }
  return { wheelsBy: found, car, body, wheels, spec, paint, def: d, id: key, dim, radius: spec.length ? spec.reduce((a, s) => a + s.radius, 0) / spec.length : .34, ok: spec.length === 4 };
}
