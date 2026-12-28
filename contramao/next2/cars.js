// Carregador genérico de carros em GLB. Lê cars.json, normaliza o modelo (escala, chão, centro),
// encontra as rodas pelos nomes dos nós e monta um pivô por roda para esterço, giro e suspensão.
import * as THREE from 'three';

const WHEEL_RE = /wheel|tire|tyre|rim|roda/i;

let REG = null;
export async function loadRegistry(baseUrl) { return REG || (REG = await (await fetch(new URL('cars.json', baseUrl))).json()); }

export async function loadCar(gltfLoad, baseUrl, id) {
  const reg = await loadRegistry(baseUrl), key = reg.cars[id] ? id : reg.default, d = reg.cars[key];
  const g = await gltfLoad(new URL(d.file, baseUrl).href), src = g.scene, car = new THREE.Group(), body = new THREE.Group(); car.add(body);
  // normalização: frente para -Z, comprimento real, pneus no chão, centro na origem
  const fit = new THREE.Group(); fit.add(src); if (d.yaw) src.rotation.y = d.yaw * Math.PI / 180; fit.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(fit); const size = box.getSize(new THREE.Vector3());
  if (d.length) fit.scale.setScalar(d.length / Math.max(size.x, size.z)); fit.updateMatrixWorld(true); box = new THREE.Box3().setFromObject(fit);
  const c = box.getCenter(new THREE.Vector3()); if (d.length || d.recenter) fit.position.set(-c.x, -box.min.y, -c.z); fit.updateMatrixWorld(true);
  // materiais: pintura com verniz, o resto recebe o reflexo do ambiente
  const paint = new THREE.MeshPhysicalMaterial({ color: d.color || '#c8ccd0', metalness: .6, roughness: .34, clearcoat: 1, clearcoatRoughness: .035, envMapIntensity: 1.2 });
  src.traverse((x) => { if (!x.isMesh) return; x.castShadow = true; x.receiveShadow = true; const m = x.material; if ((d.paint || []).includes(m.name)) x.material = paint; else if (m.envMapIntensity !== undefined) m.envMapIntensity = 1.1; });
  // rodas: nós indicados em cars.json, ou achados pelo nome; ficam os mais altos na hierarquia
  const pats = d.wheels, isWheel = (n) => pats ? pats.some((p) => n.name.includes(p)) : WHEEL_RE.test(n.name) && !/steer|volante/i.test(n.name);
  let nodes = []; src.traverse((x) => { if (isWheel(x)) { let p = x.parent, nested = false; while (p) { if (isWheel(p)) nested = true; p = p.parent; } if (!nested) nodes.push(x); } });
  // agrupa por canto (frente/trás, esquerda/direita) usando a posição no mundo
  const P = new THREE.Vector3(), corners = new Map();
  for (const n of nodes) { const b = new THREE.Box3().setFromObject(n); if (b.isEmpty()) continue; b.getCenter(P); const k = (P.z < 0 ? 'F' : 'R') + (P.x < 0 ? 'L' : 'R'); if (!corners.has(k)) corners.set(k, { nodes: [], box: new THREE.Box3() }); const q = corners.get(k); q.nodes.push(n); q.box.union(b); }
  const wheels = [], spec = [];
  for (const k of ['FL', 'FR', 'RL', 'RR']) { const q = corners.get(k); if (!q) continue; const ctr = q.box.getCenter(new THREE.Vector3()), sz = q.box.getSize(new THREE.Vector3()), radius = Math.max(sz.y, sz.z) / 2;
    const pivot = new THREE.Group(), spin = new THREE.Group(); pivot.position.copy(ctr); pivot.add(spin); car.add(pivot);
    for (const n of q.nodes) { // o modelo já preparado traz o seu próprio nó de giro; nos outros, a roda inteira gira
      let own = null; if (d.spin) n.traverse((y) => { if (y.name.startsWith(d.spin)) own = y; });
      const fixed = []; if (d.wheelsNot) n.traverse((y) => { if (d.wheelsNot.some((p) => y.name.includes(p))) fixed.push(y); });
      if (own) { pivot.attach(n); wheels.push({ pivot, spin: own, front: k[0] === 'F', y0: ctr.y, ang: 0, own: true }); } else { spin.attach(n); for (const y of fixed) pivot.attach(y); } }
    if (!wheels.find((w) => w.pivot === pivot)) wheels.push({ pivot, spin, front: k[0] === 'F', y0: ctr.y, ang: 0 });
    spec.push({ x: ctr.x, z: ctr.z, front: k[0] === 'F', radius }); }
  body.add(fit);
  const bb = new THREE.Box3().setFromObject(fit), dim = bb.getSize(new THREE.Vector3());
  return { car, body, wheels, spec, paint, def: d, id: key, dim, radius: spec.length ? spec.reduce((a, s) => a + s.radius, 0) / spec.length : .34, ok: spec.length === 4 };
}
