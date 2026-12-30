// Carregador genérico de carros em GLB. Lê cars.json, normaliza o modelo (escala, chão, centro),
// encontra as rodas pelos nomes dos nós e monta um pivô por roda para esterço, giro e suspensão.
import * as THREE from 'three';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// grão de couro: um mapa de normais pequeno, gerado uma vez, repetido sobre os bancos
let COURO = null; function couro() { if (COURO) return COURO; const n = 128, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n), h = new Float32Array(n * n);
  for (let k = 0; k < 900; k++) { const cx = Math.random() * n, cy = Math.random() * n, r = 2 + Math.random() * 4; for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) { const d = Math.hypot(x, y) / r; if (d < 1) h[((cy + y + n) | 0) % n * n + ((cx + x + n) | 0) % n] += (1 - d * d) * .5; } }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, dx = h[y * n + (x + 1) % n] - h[y * n + (x + n - 1) % n], dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]; im.data[i * 4] = 128 - dx * 90; im.data[i * 4 + 1] = 128 - dy * 90; im.data[i * 4 + 2] = 255; im.data[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0); COURO = new THREE.CanvasTexture(c); COURO.wrapS = COURO.wrapT = THREE.RepeatWrapping; COURO.repeat.set(10, 10); return COURO; }
const WHEEL_RE = /wheel|tire|tyre|rim|roda/i;
// modelo preparado (peças WHEEL_xx_TIRE/RIM/DISC/CAL) que veio sem freio: ganha disco e pinça feitos aqui, para a oficina ter o que pintar
const DISCO = new THREE.MeshStandardMaterial({ color: 0x8d9197, metalness: .9, roughness: .42, name: 'disco' });
// caixa de roda e assoalho: cascas pretas foscas por dentro da lataria, para não se ver o vazio do carro pelo vão da roda nem por baixo
const FORRO = new THREE.MeshStandardMaterial({ color: 0x060607, roughness: 1, metalness: 0, side: THREE.DoubleSide, name: 'forro' });
const AVESSO = new THREE.MeshBasicMaterial({ color: 0x060607, side: THREE.BackSide });
// Pneu liso (modelo sem textura nem relevo no pneu): ganha banda de rodagem e ombro desenhados no próprio material. Cada vértice guarda a sua posição em relação ao eixo da roda; o desenho sai do ângulo e do raio, então não depende de UV.
const PNEUS = new Map();
function matPneu(base) { let m = PNEUS.get(base); if (m) return m; m = base.clone(); m.roughness = .9; m.metalness = 0; m.customProgramCacheKey = () => 'pneu-relevo';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aPn; varying vec3 vPn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPn = aPn;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPn;').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float r = length(vPn.yz), a = atan(vPn.y, vPn.z), l = vPn.x, banda = smoothstep(.9, .95, r), longe = 1. - smoothstep(.12, .45, fwidth(a) * 9. + fwidth(l) * 12.);
        float sulco = max(smoothstep(.03, .014, abs(l)), smoothstep(.032, .016, abs(abs(l) - .2)));
        float t = fract(a * 8.9127 + abs(l) * 1.7), bloco = smoothstep(.13, .05, abs(t - .5)) * smoothstep(.2, .25, abs(l));
        float fundo = max(sulco, bloco) * banda * longe, ombro = sin(r * 110.) * .12 * (1. - banda) * smoothstep(.62, .72, r) * longe;
        float h = (ombro - fundo) * .0045; vec2 dH = vec2(dFdx(h), dFdy(h)); vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition), R1 = cross(sY, normal), R2 = cross(normal, sX); float det = dot(sX, R1) * faceDirection;
        normal = normalize(abs(det) * normal - sign(det) * (dH.x * R1 + dH.y * R2)); diffuseColor.rgb *= 1. - .5 * fundo; }`); };
  PNEUS.set(base, m); return m; }
function relevoPneu(nodes, ctr, radius) { const ms = []; let tri = 0; for (const n of nodes) n.traverse((x) => { if (!x.isMesh) return; let pneu = false; for (let p = x; p; p = p.parent) if (/^WHEEL_.._TIRE/.test(p.name || '')) pneu = true; if (!pneu) return; ms.push(x); const g = x.geometry; tri += (g.index ? g.index.count : g.attributes.position.count) / 3; });
  if (!ms.length || tri > 8000) return; const v = new THREE.Vector3();
  for (const x of ms) { if (x.material.normalMap || Array.isArray(x.material)) continue; x.updateWorldMatrix(true, false); const p = x.geometry.attributes.position, a = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(x.matrixWorld).sub(ctr).divideScalar(radius); a[i * 3] = v.x; a[i * 3 + 1] = v.y; a[i * 3 + 2] = v.z; }
    x.geometry = x.geometry.clone(); x.geometry.setAttribute('aPn', new THREE.BufferAttribute(a, 3)); x.material = matPneu(x.material); } }
function forro(body, spec) { const add = (g, x, y, z) => { const m = new THREE.Mesh(g, FORRO); m.position.set(x, y, z); m.name = 'forro'; m.raycast = () => {}; m.userData.proxy = true; body.add(m); return m; };
  for (const s of spec) { const R = s.radius + .02, sx = Math.sign(s.x) || 1, ax = Math.abs(s.x), L = .36, E = -.03, cx = sx * (ax + E - L / 2); /* a borda de fora fica para dentro do centro da roda: em arco justo ela atravessava o para-lama */
    add(new THREE.CylinderGeometry(R, R, L, 28, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), cx, s.radius, s.z); /* meia cana por cima do pneu */
    add(new THREE.CircleGeometry(R, 28, 0, Math.PI).rotateY(Math.PI / 2), sx * (ax + E - L), s.radius, s.z); /* fundo da caixa, do lado de dentro */
    // parede de fechamento por dentro da roda: sem ela dava para ver através do carro pelo vão entre o para-lama e a porta. A altura é medida na própria lataria (um raio de cima para baixo), para a parede nunca furar o capô.
    { const xw = sx * (ax - .16), ray = new THREE.Raycaster(), alvo = []; body.traverse((o) => { if (o.isMesh && !o.userData.proxy && o.name !== 'forro') alvo.push(o); }); let topo = s.radius * 2 + .3;
      const W = R * 2 + .1; /* só o vão da roda: mais largo que isso a parede aparecia por baixo do difusor */ for (const dz of [-W / 2, -W / 4, 0, W / 4, W / 2]) { ray.set(new THREE.Vector3(xw, 3, s.z + dz), new THREE.Vector3(0, -1, 0)); ray.far = 3; const h = ray.intersectObjects(alvo, false)[0]; topo = h ? Math.min(topo, 3 - h.distance - .04) : 0; /* sem lataria em cima (passou do para-choque): não põe parede */ }
      if (topo > .3) { const g = new THREE.PlaneGeometry(W, topo - .1).rotateY(Math.PI / 2); add(g, xw, .1 + (topo - .1) / 2, s.z); } } }
  const f = spec.filter((s) => s.front), r = spec.filter((s) => !s.front), zf = f[0].z, zr = r[0].z, ax = Math.min(...spec.map((s) => Math.abs(s.x))), Rm = Math.max(...spec.map((s) => s.radius)), y = .17;
  add(new THREE.PlaneGeometry(2 * (ax - .3), (zr - zf) + 2 * Rm + .5).rotateX(-Math.PI / 2), 0, y, (zf + zr) / 2); /* assoalho central, entre as caixas */
  const lz = (zr - zf) - 2 * Rm - .12; if (lz > .2) for (const sx of [-1, 1]) add(new THREE.PlaneGeometry(.4, lz).rotateX(-Math.PI / 2), sx * (ax - .1), y, (zf + zr) / 2); /* laterais, entre os eixos */ }
// interior genérico para os modelos que vêm ocos: dois bancos de couro, painel, volante, console e parede traseira.
// `f` é a posição do banco ao longo do entre-eixos (0 = eixo da frente, 1 = eixo de trás). Volante à esquerda.
const MI = {}; function matInt() { if (MI.couro) return MI; const g = couro().clone(); g.repeat.set(4, 4); g.needsUpdate = true;
  MI.couro = new THREE.MeshPhysicalMaterial({ color: 0x1b1a19, roughness: .5, metalness: 0, sheen: .6, sheenRoughness: .55, sheenColor: new THREE.Color(0x4a4744), normalMap: g, normalScale: new THREE.Vector2(.5, .5), envMapIntensity: .6, name: 'couro_banco' });
  MI.plast = new THREE.MeshStandardMaterial({ color: 0x131416, roughness: .86, metalness: 0, envMapIntensity: .3, name: 'plastico_interior' }); MI.metal = new THREE.MeshStandardMaterial({ color: 0x9a9da2, roughness: .35, metalness: .9, name: 'metal_interior' });
  MI.tela = new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: .15, metalness: 0, emissive: new THREE.Color(0x0a2238), emissiveIntensity: .7, name: 'tela' }); return MI; }
const fofo = (w, h, l, k = .32) => { const g = new THREE.BoxGeometry(w, h, l, 6, 6, 6), p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const e = Math.hypot(v.x / (w / 2), v.y / (h / 2), v.z / (l / 2)) || 1; v.multiplyScalar(1 - k + k * Math.SQRT2 / e * .82); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; }; // caixa com os cantos puxados para dentro: almofada
function cabine(body, spec, f, dim) { const M = matInt(), zf = spec.find((s) => s.front).z, zr = spec.find((s) => !s.front).z, z = zf + (zr - zf) * f, G = new THREE.Group(); G.name = 'interior_gen';
  const add = (g, m, x, y, zz, rx = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, zz); o.rotation.set(rx, 0, rz); o.raycast = () => {}; o.userData.proxy = true; G.add(o); return o; };
  const teto = dim.y, alto = Math.min(.62, teto - .52); // altura do encosto limitada pelo teto do carro
  for (const sx of [-1, 1]) { const x = sx * .36; add(fofo(.5, .14, .5), M.couro, x, .3, z); add(fofo(.5, alto, .13), M.couro, x, .36 + alto / 2, z + .27, .22); add(fofo(.24, .17, .1), M.couro, x, .44 + alto, z + .36, .1); /* assento, encosto, apoio de cabeça */
    add(fofo(.09, .1, .46, .2), M.couro, x - sx * .26, .36, z); add(fofo(.09, .1, .46, .2), M.couro, x + sx * .26, .36, z); /* abas laterais */ }
  add(fofo(1.36, .24, .34, .22), M.plast, 0, .66, z - .82); add(new THREE.BoxGeometry(1.3, .3, .2), M.plast, 0, .42, z - .86); /* painel e parte de baixo */
  add(new THREE.BoxGeometry(.24, .15, .02), M.tela, 0, .7, z - .645, -.2); add(new THREE.BoxGeometry(.26, .09, .02), M.tela, -.36, .76, z - .66, -.2); /* central multimídia e painel de instrumentos */
  add(new THREE.TorusGeometry(.175, .017, 10, 36), M.couro, -.36, .68, z - .5, -.42); add(new THREE.CylinderGeometry(.028, .034, .26, 10), M.plast, -.36, .65, z - .62, Math.PI / 2 - .42); add(new THREE.BoxGeometry(.3, .03, .05), M.metal, -.36, .68, z - .5, -.42); /* volante, coluna e raio */
  add(fofo(.2, .2, 1.05, .14), M.plast, 0, .3, z - .18); add(new THREE.CylinderGeometry(.02, .024, .1, 8), M.metal, 0, .44, z - .28); add(new THREE.SphereGeometry(.034, 12, 8), M.couro, 0, .5, z - .28); /* console, alavanca e manopla */
  add(new THREE.BoxGeometry(1.36, .62, .06), M.plast, 0, .5, z + .56, .12); /* parede atrás dos bancos */
  body.add(G); }
// Acabamento por zona. Vários modelos trazem uma cor só (cinza claro, sem textura) para tudo o que não é lataria: bancos, painel, miolo do farol.
// Aqui cada peça clara e sem textura ganha material conforme o lugar onde fica: cabine (couro nos bancos, plástico fosco no resto), farol e lanterna (refletor cromado).
// A lente do farol é separada do vidro das janelas, para a película da oficina escurecer só as janelas.
const ZM = new Map(); function zmat(base, zona, uv) { const k = zona + (uv ? 'u' : '') + base.uuid; let m = ZM.get(k); if (m) return m;
  if (zona === 'banco') { m = new THREE.MeshPhysicalMaterial({ color: 0x1c1b1a, roughness: .52, metalness: 0, sheen: .5, sheenRoughness: .5, sheenColor: new THREE.Color(0x504a44), envMapIntensity: .55 }); if (uv) { m.normalMap = couro(); m.normalScale = new THREE.Vector2(.5, .5); } }
  else if (zona === 'plastico') m = new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: .82, metalness: 0, envMapIntensity: .32 });
  else if (zona === 'refletor') m = new THREE.MeshStandardMaterial({ color: 0xe4e8ee, roughness: .14, metalness: 1, envMapIntensity: 1.6 });
  else m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .03, metalness: 0, transparent: true, opacity: .16, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.9, depthWrite: false });
  m.name = zona + '_' + (base.name || ''); m.userData.zona = zona; ZM.set(k, m); return m; }
function acabamento(fit, spec, d, paint, glass) { const zf = spec.find((s) => s.front).z, zr = spec.find((s) => !s.front).z, all = new THREE.Box3().setFromObject(fit, true), teto = all.max.y, B = new THREE.Box3(), C = new THREE.Vector3(), S = new THREE.Vector3(), vid = d.vidros || [], n = { banco: 0, plastico: 0, refletor: 0, lente: 0 };
  fit.traverse((x) => { if (!x.isMesh) return; const m = x.material; if (!m || m === paint) return; B.setFromObject(x, true); if (B.isEmpty()) return; B.getCenter(C); B.getSize(S);
    const ponta = C.z < zf - .05 || C.z > zr + .3, baixo = B.max.y < Math.max(teto * .74, .9); /* em conversível o teto é baixo: a lanterna não pode passar por vidro de janela */
    if (m === glass || vid.includes(m.name) || (m.transparent && m.opacity < .9 && /glass|vidro|window/i.test(m.name || ''))) { if (ponta && baixo && S.z < 1.2) { x.material = zmat(m, 'lente'); x.userData.lente = true; n.lente++; } return; }
    if (m.map || m.emissiveMap || m.transparent || (m.metalness ?? 0) > .5 || (m.emissive && m.emissive.r + m.emissive.g + m.emissive.b > .05)) return; const c = m.color; if (!c || c.r * .3 + c.g * .59 + c.b * .11 < .2 || Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) > .12) return; // só o cinza ou branco sem textura
    const solto = (d.cinza || []).includes(m.name); /* material único do modelo para tudo o que não é lataria: o que não for farol vira plástico escuro */
    const dentro = solto && !(ponta && baixo && B.min.y > .3 && S.z < 1.1) ? true : Math.abs(C.x) < all.max.x * .82 && B.min.z > zf + .15 && B.max.z < zr + .75 && B.min.y > .12 && B.max.y < teto - .015 && S.z < 2.3;
    if (dentro) { const banco = S.y > .38 && S.x < .8 && S.z < 1 && C.y > .38 && C.z > zf + (zr - zf) * .3; const z = banco ? 'banco' : 'plastico'; x.material = zmat(m, z, !!x.geometry.attributes.uv); n[z]++; }
    else if (ponta && baixo && B.min.y > .3 && S.z < 1.1) { x.material = zmat(m, 'refletor'); n.refletor++; }
    else (n.resto = n.resto || []).push([x.name.slice(0, 24), m.name, +B.min.x.toFixed(2), +B.max.x.toFixed(2), +B.min.y.toFixed(2), +B.max.y.toFixed(2), +B.min.z.toFixed(2), +B.max.z.toFixed(2)]); });
  n.ref = [+zf.toFixed(2), +zr.toFixed(2), +teto.toFixed(2), +all.max.x.toFixed(2)]; return n; }
function freios(nodes, k, pivot, spin, R, x) { const tag = (t) => nodes.some((n) => new RegExp('^WHEEL_.._' + t).test(n.name)); if (!tag('RIM') && !tag('TIRE')) return; const fora = Math.sign(x) || 1, rd = R * .6;
  if (!tag('DISC')) { const g = new THREE.CylinderGeometry(rd, rd, .028, 40); g.rotateZ(Math.PI / 2); const m = new THREE.Mesh(g, DISCO); m.name = 'WHEEL_' + k + '_DISC_gen'; const miolo = new THREE.Mesh(new THREE.CylinderGeometry(rd * .42, rd * .42, .07, 24).rotateZ(Math.PI / 2), DISCO); miolo.position.x = fora * .02; miolo.name = m.name + '_miolo'; spin.add(m, miolo); }
  if (!tag('CAL')) { const a0 = -.55, a1 = .55, s = new THREE.Shape(); s.absarc(0, 0, rd * 1.1, a0, a1, false); s.absarc(0, 0, rd * .6, a1, a0, true); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: .085, bevelEnabled: true, bevelSize: .006, bevelThickness: .006, bevelSegments: 2, curveSegments: 14 }); g.translate(0, 0, -.0425); g.rotateY(Math.PI / 2); /* a forma fica no plano da roda, espessura ao longo do eixo */
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xc0161c, metalness: .35, roughness: .38, name: 'pinca' })); m.rotation.x = k[0] === 'F' ? Math.PI : 0; /* pinça para o lado de dentro do carro */ m.name = 'WHEEL_' + k + '_CAL_gen'; pivot.add(m); } }

let REG = null;
// Celular tem pouca memória: textura de carro no máximo com esse lado (0 = como veio)
function encolhe(obj, max) { const feitas = new Set(); obj.traverse((x) => { if (!x.isMesh) return; for (const m of Array.isArray(x.material) ? x.material : [x.material]) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) { const t = m[k]; if (!t || !t.image || feitas.has(t.source)) continue; feitas.add(t.source); const img = t.image, w = img.width, h = img.height; if (!(Math.max(w, h) > max)) continue;
  const f = max / Math.max(w, h), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * f)); c.height = Math.max(1, Math.round(h * f)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); if (img.close) img.close(); t.source.data = c; t.needsUpdate = true; } }); }
// Solta da memória um carro que não está mais em uso (se for escolhido de novo, é carregado outra vez)
export function descartaCarro(c) { c.car.traverse((x) => { if (!x.isMesh) return; x.geometry.dispose(); for (const m of Array.isArray(x.material) ? x.material : [x.material]) { for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) if (m[k]) m[k].dispose(); m.dispose(); for (const [chave, v] of ZM) if (v === m) ZM.delete(chave); for (const [chave, v] of PNEUS) if (v === m) PNEUS.delete(chave); } }); }
export async function loadRegistry(baseUrl) { return REG || (REG = await (await fetch(new URL('cars.json', baseUrl))).json()); }

export async function loadCar(gltfLoad, baseUrl, id, maxTex = 0) {
  const reg = await loadRegistry(baseUrl), key = reg.cars[id] ? id : reg.default, d = reg.cars[key];
  const g = await gltfLoad(new URL(d.file, baseUrl).href), src = g.scene, car = new THREE.Group(), body = new THREE.Group(); car.add(body);
  if (maxTex) encolhe(src, maxTex);
  // normalização: frente para -Z, comprimento real, pneus no chão, centro na origem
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
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b1016, metalness: 0, roughness: .04, transparent: true, opacity: .58, envMapIntensity: 1.8, name: 'vidro' }); // vidros que o arquivo trouxe opacos
  src.traverse((x) => { if (!x.isMesh) return; x.castShadow = false; x.receiveShadow = true; const m = x.material; if ((d.paint || []).includes(m.name)) x.material = paint; else if ((d.glass || []).includes(m.name)) x.material = glass; else if (/seat|leather|couro|banco|assento|sitz/i.test(m.name)) { m.metalness = 0; m.roughness = .46; m.envMapIntensity = .7; if (!m.normalMap && x.geometry.attributes.uv) { m.normalMap = couro(); m.normalScale = new THREE.Vector2(.45, .45); } m.needsUpdate = true; } /* banco: couro, com brilho baixo e grão */
    else if (/interior|dash|painel|plasti|trim|carpet|tapete|console|blkplastic/i.test(m.name) && !/glass|vidro|light/i.test(m.name)) { m.metalness = 0; m.roughness = Math.max(m.roughness ?? .8, .78); m.envMapIntensity = .35; } /* plástico de painel e porta: fosco */
    else if (/tire|tyre|rubber|gum|pneu|borracha/i.test(m.name)) { m.roughness = .92; m.metalness = 0; m.envMapIntensity = .2; m.transparent = false; m.alphaTest = 0; } else if (m.envMapIntensity !== undefined) m.envMapIntensity = 1.1; });
  if (d.pneuCor) { const PC = new Map(); src.traverse((x) => { if (!x.isMesh || !x.material.map) return; let pneu = false; for (let p = x; p; p = p.parent) if (/^WHEEL_.._TIRE/.test(p.name || '')) pneu = true; if (!pneu) return; let m = PC.get(x.material); if (!m) { m = x.material.clone(); m.color.setScalar(d.pneuCor); PC.set(x.material, m); } x.material = m; }); } // textura de pneu clara demais: escurece até ficar com cara de borracha
  { const BOR = new Map(); src.traverse((x) => { if (!x.isMesh) return; let pneu = false; for (let p = x; p; p = p.parent) if (/^WHEEL_.._TIRE/.test(p.name || '')) pneu = true; if (!pneu) return; const m = x.material, c = m.color; if (m.map || !c || c.r * .3 + c.g * .59 + c.b * .11 < .12) return; // pneu que o modelo traz claro e sem textura vira borracha
      let b = BOR.get(m.uuid); if (!b) { b = m.clone(); b.color.set(0x0d0d0e); b.roughness = .92; b.metalness = 0; b.envMapIntensity = .2; BOR.set(m.uuid, b); } x.material = b; }); }
  // rodas: nós indicados em cars.json, ou achados pelo nome; ficam os mais altos na hierarquia
  const pats = d.wheels, isWheel = (n) => pats ? pats.some((p) => n.name.includes(p)) : WHEEL_RE.test(n.name) && !/steer|volante/i.test(n.name);
  let nodes = []; src.traverse((x) => { if (isWheel(x)) { let p = x.parent, nested = false; while (p) { if (isWheel(p)) nested = true; p = p.parent; } if (!nested) nodes.push(x); } });
  // agrupa por canto (frente/trás, esquerda/direita) usando a posição no mundo
  const P = new THREE.Vector3(), corners = new Map();
  const group = (list) => { corners.clear(); for (const n of list) { const b = new THREE.Box3().setFromObject(n, true); if (b.isEmpty()) continue; if (b.max.x - b.min.x > .62) continue; /* peça que atravessa o carro (eixo, barra) não é roda: fica na carroceria. Entrando na conta, o centro da roda ia parar no meio do carro */
      b.getCenter(P); const k = (P.z < 0 ? 'F' : 'R') + (P.x < 0 ? 'L' : 'R'); if (!corners.has(k)) corners.set(k, { nodes: [], box: new THREE.Box3(), pneu: new THREE.Box3() }); const q = corners.get(k); q.nodes.push(n); q.box.union(b); if (/^WHEEL_.._TIRE/.test(n.name)) q.pneu.union(b); }
    for (const q of corners.values()) if (!q.pneu.isEmpty()) q.box.copy(q.pneu); /* carro preparado: o centro e o raio saem só do pneu */
    return corners.size === 4; };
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
      if (own) { pivot.attach(n); wheels.push({ pivot, spin: own, front: k[0] === 'F', y0: ctr.y, ang: 0, r: radius, own: true }); } else { (/^WHEEL_.._CAL/.test(n.name) ? pivot : spin).attach(n); for (const y of fixed) pivot.attach(y); } } // a pinça vira com a roda, mas não gira
    freios(q.nodes, k, pivot, spin, radius, ctr.x);
    relevoPneu(q.nodes, ctr, radius);
    if (!wheels.find((w) => w.pivot === pivot)) wheels.push({ pivot, spin, front: k[0] === 'F', y0: ctr.y, ang: 0, r: radius });
    spec.push({ x: ctr.x, z: ctr.z, front: k[0] === 'F', radius }); }
  if (d.auto && spec.length !== 4) { // rodas não separáveis: o carro dirige com apoios nos cantos, sem animação de roda
    const all = new THREE.Box3().setFromObject(fit, true), W = all.max.x - all.min.x, Lz = all.max.z - all.min.z; spec.length = 0; for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) spec.push({ x: sx * W * .41, z: sz * Lz * .3, front: sz < 0, radius: .33 }); found = ''; }
  body.add(d.auto ? fit.parent : fit);
  if (d.src && spec.length === 4) forro(body, spec);
  // Avesso da lataria: o modelo só tem a face de fora, então por qualquer fresta (para-lama, entrada de ar) se via através do carro. Cada peça pintada ganha a mesma malha desenhada pelo lado de dentro, em preto fosco.
  if (d.src) { const lista = []; body.traverse((o) => { if (o.isMesh && o.material === paint && !o.userData.proxy) lista.push(o); }); for (const o of lista) { const m = new THREE.Mesh(o.geometry, AVESSO); m.name = 'avesso'; m.raycast = () => {}; m.userData.proxy = true; m.castShadow = false; o.add(m); } }
  const acab = d.src && spec.length === 4 ? acabamento(fit, spec, d, paint, glass) : null;
  const bb = new THREE.Box3().setFromObject(fit, true), dim = bb.getSize(new THREE.Vector3());
  if (d.cabine && spec.length === 4) cabine(body, spec, d.cabine, dim); // modelos sem interior ganham bancos, painel, volante e console // modelos que vêm ocos por baixo ganham caixa de roda e assoalho
  { // a sombra vem de duas caixas invisíveis em vez de redesenhar o carro inteiro (centenas de milhares de triângulos) na passada de sombra
    const pm = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), mk = (w, h, l, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), pm); m.position.set((bb.min.x + bb.max.x) / 2, bb.min.y + y, (bb.min.z + bb.max.z) / 2 + z); m.castShadow = true; m.userData.proxy = true; m.raycast = () => {}; body.add(m); };
    mk(dim.x * .9, dim.y * .42, dim.z * .97, dim.y * .4, 0); mk(dim.x * .74, dim.y * .4, dim.z * .46, dim.y * .78, dim.z * .05); }
  return { acab, wheelsBy: found, car, body, wheels, spec, paint, def: d, id: key, dim, radius: spec.length ? spec.reduce((a, s) => a + s.radius, 0) / spec.length : .34, ok: spec.length === 4 };
}
