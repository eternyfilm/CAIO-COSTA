// Modos de jogo do Costa Run: Livre, Corrida (4 rivais), Vida Real (trânsito, limite e polícia) e Online (sala por link).
// Os outros carros andam sobre o traçado da estrada (não têm suspensão própria), mas têm corpo sólido: dá para bater neles.
import * as THREE from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const COLORS = ['#c1121f', '#1f4fa8', '#f2f2ee', '#101114', '#ffd400', '#2f6b3a', '#6b6f76', '#d9772b', '#5b2a86'];
const SB_URL = 'https://yrsipntxmtuzsgcflrfe.supabase.co', SB_KEY = 'sb_publishable_QEOcNajUvDDPR7va0NHS8w_yPt2iT9N';
export const SB = { url: SB_URL, key: SB_KEY };

export function createModes(ctx) {
  const { RAPIER, world, scene, S, N, STEP, LEN, $, prog } = ctx, npcs = [], remotes = new Map();
  const M = { mode: 'livre', t: 0, race: null, vida: null, net: null, proto: null };
  const hud = (a, b = '') => { $('mLinha').textContent = a; $('mSub').textContent = b; $('modeHud').style.display = a || b ? 'block' : 'none'; };

  // ---------------------------------------------------------- carros dos outros
  // ---------------------------------------------------------- frota do trânsito, descrita em transito/frota.json
  // Cada veículo tem um modelo de longe (low poly, provisório) e pode ter um realista de perto; a IA dirige o veículo, qualquer que seja o modelo.
  const TYPES = { carro: 0, pesado: 1, emergencia: 2, esportivo: 3, policia: 0 }, FSC = 1.32;
  // cores sorteadas pela frequência das ruas: branco, prata, preto e cinza dominam
  const PAINTS = [[0xf1f1ee, 26], [0xb9bcc0, 22], [0x17181b, 16], [0x6c7076, 14], [0xa3161c, 7], [0x1f4f9c, 6], [0x14233f, 3], [0xb8a98a, 3], [0x5a1220, 2], [0x2c4a32, 1]], PAINT_W = PAINTS.reduce((a, p) => a + p[1], 0);
  const pickPaint = () => { let r = Math.random() * PAINT_W, i = 0; while (i < PAINTS.length - 1 && r > PAINTS[i][1]) { r -= PAINTS[i][1]; i++; } return PAINTS[i][0]; };
  const yawOf = { '+z': Math.PI, '-z': 0, '+x': Math.PI / 2, '-x': -Math.PI / 2 };
  // matiz dominante da lataria de um modelo low poly: lê a textura de cores nos vértices da carroceria
  function bodyHue(car, tex) { try { const im = tex.image, cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, 64, 64); const px = g.getImageData(0, 0, 64, 64).data, hist = new Float32Array(24);
      car.traverse((o) => { if (!o.isMesh || /wheel/.test(o.name) || !o.geometry.attributes.uv) return; const uv = o.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) { const u = Math.min(63, Math.max(0, Math.floor((uv.getX(i) % 1 + 1) % 1 * 64))), v = Math.min(63, Math.max(0, Math.floor((uv.getY(i) % 1 + 1) % 1 * 64))), q = (v * 64 + u) * 4, r = px[q] / 255, gg = px[q + 1] / 255, b = px[q + 2] / 255, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), d = mx - mn; if (d / (mx || 1) < .35 || mx < .3) continue; const h = (mx === r ? ((gg - b) / d + 6) % 6 : mx === gg ? (b - r) / d + 2 : (r - gg) / d + 4) / 6; hist[Math.floor(h * 24) % 24]++; } });
      let bi = 0; for (let i = 1; i < 24; i++) if (hist[i] > hist[bi]) bi = i; return hist[bi] ? (bi + .5) / 24 : -1; } catch (e) { return -1; } }
  const paintMats = new Map();
  // material que troca só a cor da lataria (pelo matiz), preservando vidros, rodas, faróis e detalhes do modelo
  function paintMat(base, hue, color) { const key = base.uuid + '|' + hue.toFixed(3) + '|' + color; let m = paintMats.get(key); if (m) return m; m = base.clone(); const c = new THREE.Color(color);
    m.onBeforeCompile = (sh) => { sh.uniforms.uPaint = { value: c }; sh.uniforms.uHue = { value: hue }; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uPaint; uniform float uHue;').replace('#include <map_fragment>', `#include <map_fragment>
      { vec3 q=diffuseColor.rgb; float mx=max(q.r,max(q.g,q.b)), mn=min(q.r,min(q.g,q.b)), d=mx-mn, h=0.; if(d>1e-4){ h=mx==q.r?mod((q.g-q.b)/d+6.,6.):(mx==q.g?(q.b-q.r)/d+2.:(q.r-q.g)/d+4.); h/=6.; }
        float hd=abs(h-uHue); hd=min(hd,1.-hd); float k=smoothstep(.2,.4,d/max(mx,1e-3))*(1.-smoothstep(.07,.11,hd)); diffuseColor.rgb=mix(q,uPaint*mix(.62,1.12,mx),k); }`); };
    m.customProgramCacheKey = () => 'pintura'; paintMats.set(key, m); return m; }
  function prepModel(scene, yaw, len, scale) { const car = scene, wrap = new THREE.Group(); car.rotation.y = yaw; car.updateMatrixWorld(true); const b0 = new THREE.Box3().setFromObject(car, true), k = len ? len / Math.max(.1, b0.max.z - b0.min.z) : scale; car.scale.setScalar(k); wrap.add(car);
    car.traverse((o) => { if (o.isMesh) o.castShadow = true; if (/wheel|roda|tire|tyre|pneu/i.test(o.name)) { let p = o.parent, dup = false; while (p) { if (p.userData.spin) dup = true; p = p.parent; } if (!dup) o.userData.spin = true; } if (o.isMesh && /^LED_(Vermelho|Azul)/i.test(o.material.name || '')) o.userData.led = /Azul/i.test(o.material.name) ? 1 : 0; });
    wrap.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(wrap, true), wb = new THREE.Box3(); car.traverse((o) => { if (o.userData.spin && wb.isEmpty()) wb.setFromObject(o, true); }); car.position.y -= bb.min.y; car.position.x -= (bb.min.x + bb.max.x) / 2; car.position.z -= (bb.min.z + bb.max.z) / 2;
    return { wrap, hl: (bb.max.z - bb.min.z) / 2, hw: (bb.max.x - bb.min.x) / 2, h: bb.max.y - bb.min.y, wr: wb.isEmpty() ? .34 : Math.max(.15, (wb.max.y - wb.min.y) / 2), sd: Math.abs(yaw) > 1.6 ? -1 : 1 }; }
  // Modelo de longe detalhado: dezenas de materiais viram dezenas de desenhos por carro. Aqui tudo que não tem textura nem é pintura vira UMA malha
  // com a cor de cada material gravada nos vértices (por carroceria e por roda). Texturas próprias e a pintura continuam como vieram.
  const farMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .3, side: THREE.DoubleSide });
  function bakeFar(wrap, keepRe) { wrap.updateMatrixWorld(true); const buckets = new Map(), inv = new THREE.Matrix4(), mtx = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3(), col = new THREE.Color();
    wrap.traverse((o) => { if (!o.isMesh || o.material.map || o.material.transparent || o.material.opacity < 1 || o.material.transmission > 0 || (keepRe && keepRe.test(o.material.name || '')) || o.userData.led !== undefined) return; /* vidro e lente transparente ficam como vieram: opacos, tapariam a lataria */ let r = o.parent; while (r !== wrap && !r.userData.spin) r = r.parent; if (!buckets.has(r)) buckets.set(r, []); buckets.get(r).push(o); });
    for (const [root, list] of buckets) { if (list.length < 2) continue; let nv = 0, ni = 0; for (const o of list) { nv += o.geometry.attributes.position.count; ni += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count; }
      const P = new Float32Array(nv * 3), Nn = new Float32Array(nv * 3), C = new Float32Array(nv * 3), I = new Uint32Array(ni); let pv = 0, pi = 0; inv.copy(root.matrixWorld).invert();
      for (const o of list) { const g = o.geometry, gp = g.attributes.position, gn = g.attributes.normal; mtx.multiplyMatrices(inv, o.matrixWorld); nm.getNormalMatrix(mtx); col.copy(o.material.color); if (o.material.emissive) { col.r = Math.min(1, col.r + o.material.emissive.r * .6); col.g = Math.min(1, col.g + o.material.emissive.g * .6); col.b = Math.min(1, col.b + o.material.emissive.b * .6); }
        for (let k = 0; k < gp.count; k++) { v.fromBufferAttribute(gp, k).applyMatrix4(mtx); P.set([v.x, v.y, v.z], (pv + k) * 3); if (gn) { v.fromBufferAttribute(gn, k).applyMatrix3(nm).normalize(); Nn.set([v.x, v.y, v.z], (pv + k) * 3); } C.set([col.r, col.g, col.b], (pv + k) * 3); }
        if (g.index) for (let k = 0; k < g.index.count; k++) I[pi++] = pv + g.index.getX(k); else for (let k = 0; k < gp.count; k++) I[pi++] = pv + k; pv += gp.count; o.parent.remove(o); }
      const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); G.setAttribute('color', new THREE.BufferAttribute(C, 3)); G.setIndex(new THREE.BufferAttribute(I, 1)); const m = new THREE.Mesh(G, farMat); m.castShadow = true; root.add(m); } }
  // onde a lataria começa, vista de frente ou de trás, numa dada posição: serve para colar farol, lanterna e seta no carro em vez de na caixa dele
  function surfZ(wrap, x, y, dir, hl) { wrap.updateMatrixWorld(true); const ray = new THREE.Raycaster(new THREE.Vector3(x, y, dir * (hl + 2)), new THREE.Vector3(0, 0, -dir), 0, hl + 2.5), h = ray.intersectObject(wrap, true)[0]; return h ? h.point.z + dir * .02 : null; }
  async function proto() { if (!M.proto) { const man = await (await fetch(new URL('transito/frota.json', import.meta.url))).json(), V = man.veiculos, load = (f) => f ? ctx.gltf('transito/' + f).catch(() => null) : null;
      const [P, far, near] = await Promise.all([ctx.loadNpc(), Promise.all(V.map((v) => load(v.longe))), Promise.all(V.map((v) => load(v.perto)))]); let shared = null; M.fleet = []; M.nearD = man.distanciaPerto || 25; M.farD = Math.max(M.nearD + 2, man.distanciaVolta || 32);
      V.forEach((v, i) => { if (!far[i] && !near[i]) return; const F = { id: v.id, peso: v.peso || 0, pesoReal: v.pesoRealista ?? 0, type: TYPES[v.tipo] || 0, policia: v.tipo === 'policia', pintar: !!v.pintar, kenney: !!v.kenney }, paintRe = v.pintura ? new RegExp(v.pintura, 'i') : null;
        if (far[i] && v.kenney) { const g = far[i].scene; let base = null; g.traverse((o) => { if (o.isMesh) { base = base || o.material; if (o.material.map) { if (!shared) shared = o.material.map; else if (o.material.map !== shared && o.material.map.image && shared.image && o.material.map.image.width === shared.image.width) { o.material.map.dispose(); o.material.map = shared; } } } }); // só a frota low poly antiga divide uma única textura e é repintada pelo matiz
          F.far = prepModel(g, yawOf[v.frenteLonge || '+z'], v.comprimento || 0, FSC); F.far.base = base; F.far.hue = v.pintar && base && base.map ? bodyHue(g, base.map) : -1; }
        else if (far[i]) { F.far = prepModel(far[i].scene, yawOf[v.frenteLonge || '+z'] ?? Math.PI, v.comprimento || 4.2, 0); F.far.paintRe = paintRe; bakeFar(F.far.wrap, paintRe); F.far.wrap.traverse((o) => { if (o.isMesh && o.material !== farMat && !o.material.transparent) o.material.side = THREE.DoubleSide; }); /* o modelo leve tem triângulos faltando: com as duas faces o buraco mostra lataria, não o vazio */ }
        if (near[i]) { F.near = prepModel(near[i].scene, yawOf[v.frente || '-z'] ?? 0, v.comprimento || (F.far ? F.far.hl * 2 : 4.2), 0); F.near.paintRe = paintRe; }
        if (!v.kenney) { const D = F.far || F.near, yR = v.alturaLanterna || D.h * .6, yF = v.alturaFarol || D.h * .5, z = (x, y, dir) => surfZ(D.wrap, x, y, dir, D.hl); F.lz = { yR, yF, rB: z(D.hw * .55, yR, 1), rS: z(D.hw * .74, yR, 1), fH: z(D.hw * .58, yF, -1), fS: z(D.hw * .74, yF, -1) }; }
        M.fleet.push(F); });
      M.proto = P; } return M.proto; }
  function cloneCar(color) {
    const P = M.proto, obj = P.car.clone(true), mat = P.paint.clone(); mat.color.set(color); const spins = [];
    obj.traverse((o) => { if (o.isMesh && o.material === P.paint) o.material = mat; if (o.userData.spin) spins.push(o); });
    return { obj, spins, mat, hl: 2.25, hw: .9, h: 1.4, wr: .34, type: 0, sd: 1 };
  }
  // perfil da frota: 'real' usa só os veículos que já têm modelo detalhado; 'completa' inclui a frota low poly de reserva nas categorias sem substituto
  function cloneFleet(policia) { const real = (ctx.cfg().frota ?? 0) === 0 && M.fleet.some((f) => f.near && !f.policia), w = (f) => f.policia ? 0 : real ? (f.near ? f.pesoReal || f.peso : 0) : f.peso; let F = null; if (policia) F = M.fleet.find((f) => f.policia);
    if (!F) { let r = Math.random() * M.fleet.reduce((a, f) => a + w(f), 0); for (const f of M.fleet) { const p = w(f); if (p <= 0) continue; F = f; if (r <= p) break; r -= p; } }
    const obj = new THREE.Group(), spins = [], own = [], leds = [], color = pickPaint(), D = F.near || F.far, cache = new Map(); let far = null, near = null;
    const byName = (root, P) => root.traverse((o) => { if (o.isMesh && F.pintar && P.paintRe && P.paintRe.test(o.material.name || '')) { let m = cache.get(o.material.name); if (!m) { m = o.material.clone(); m.color.set(color); cache.set(o.material.name, m); own.push(m); } o.material = m; } if (o.userData.led !== undefined) leds.push(o); if (o.userData.spin) spins.push([o, P.sd / P.wr]); });
    if (F.far && F.kenney) { far = F.far.wrap.clone(true); const mat = F.pintar && F.far.hue >= 0 ? paintMat(F.far.base, F.far.hue, color) : null; far.traverse((o) => { if (o.isMesh && mat) o.material = mat; if (o.userData.spin) spins.push([o, F.far.sd / F.far.wr]); }); obj.add(far); }
    else if (F.far) { far = F.far.wrap.clone(true); byName(far, F.far); obj.add(far); }
    if (F.near) { near = F.near.wrap.clone(true); byName(near, F.near); obj.add(near); near.visible = !far; } // começa no modelo leve; o detalhado só entra a poucos metros do jogador
    return { obj, spins, leds, lz: F.lz, mat: { dispose() { for (const m of own) m.dispose(); } }, hl: D.hl, hw: D.hw, h: D.h, type: F.type, model: F.id, lodNear: far ? near : null, lodFar: near ? far : null, fleet: true }; }
  function addNpc(o) {
    const c = o.kind === 'rival' ? cloneCar(o.color || COLORS[npcs.length % COLORS.length]) : cloneFleet(o.kind === 'policia'), n = { ...c, s: o.s, lat: o.lat || 0, latT: o.lat || 0, v: o.v || 0, dir: o.dir || 1, kind: o.kind, skill: o.skill || 1, ang: 0, done: 0 };
    if (o.solid !== false) { n.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()); world.createCollider(RAPIER.ColliderDesc.cuboid(n.hw, .6, n.hl).setTranslation(0, .7, 0).setFriction(.3).setCollisionGroups(0x0002ffff), n.body); }
    if (o.kind === 'policia' || n.type === 2) { const bar = new THREE.Group(), g = new THREE.BoxGeometry(.4, .1, .22); n.lights = [new THREE.MeshBasicMaterial({ color: 0xff2020 }), new THREE.MeshBasicMaterial({ color: n.type === 2 ? 0xff2020 : 0x2050ff })]; const own = n.leds && n.leds.length; for (const l of n.leds || []) l.material = n.lights[l.userData.led]; /* viatura com barra modelada: os LEDs dela piscam; o modelo de longe, que não tem LEDs, ganha dois blocos de luz */
      n.lights.forEach((m, i) => { const b = new THREE.Mesh(g, m); b.position.set(i ? .26 : -.26, own ? n.h - .05 : n.h + .04, own ? .09 : n.type === 2 ? -n.hl * .55 : .1); bar.add(b); }); if (!own) n.obj.add(bar); else if (n.lodFar) n.lodFar.add(bar); }
    if (o.kind !== 'rival') { const mk = () => n.lz ? new THREE.MeshBasicMaterial({ color: 0x000000, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }) : new THREE.MeshBasicMaterial({ color: 0x220000 }), L = n.lamp = { brake: mk(), head: mk(), bl: mk(), br: mk() }, g = new THREE.BoxGeometry(.3, .11, .06), g2 = new THREE.BoxGeometry(.12, .1, .07), add = (geo, m, x, y, z) => { const b = new THREE.Mesh(geo, m); b.position.set(x, y, z); if (n.lz) b.scale.set(.75, .7, .4); n.obj.add(b); }, hw = n.hw, hl = n.hl;
      const z = n.lz; if (z) { const rB = z.rB ?? hl, fH = z.fH ?? -hl, rS = z.rS ?? rB - .12, fS = z.fS ?? fH + .15; for (const sx of [-1, 1]) { add(g, L.brake, sx * hw * .55, z.yR, rB); add(g, L.head, sx * hw * .58, z.yF, fH); add(g2, sx < 0 ? L.bl : L.br, sx * hw * .74, z.yR, rS); add(g2, sx < 0 ? L.bl : L.br, sx * hw * .74, z.yF, fS); } }
      else for (const sx of [-1, 1]) { add(g, L.brake, sx * hw * .55, .62, hl + .01); add(g, L.head, sx * hw * .6, .6, -hl - .01); add(g2, sx < 0 ? L.bl : L.br, sx * hw * .88, .62, hl); add(g2, sx < 0 ? L.bl : L.br, sx * hw * .88, .6, -hl); } }
    scene.add(n.obj); npcs.push(n); if (o.kind === 'rival') place(n, 0); return n;
  }
  function removeNpc(n) { scene.remove(n.obj); n.mat.dispose(); if (n.lamp) for (const k in n.lamp) n.lamp[k].dispose(); if (n.body) world.removeRigidBody(n.body); const i = npcs.indexOf(n); if (i >= 0) npcs.splice(i, 1); }
  function clearNpcs() { while (npcs.length) removeNpc(npcs[0]); }
  const wrap = (d) => ((d + LEN / 2) % LEN + LEN) % LEN - LEN / 2; // diferença de posição no circuito, pelo caminho mais curto
  const sample = (s) => { s = ((s % LEN) + LEN) % LEN; let i = Math.min(N - 2, Math.floor(s / STEP)); while (i > 0 && S[i].s > s) i--; while (i < N - 2 && S[i + 1].s <= s) i++; const a = S[i], b = S[i + 1], t = clamp((s - a.s) / Math.max(1e-6, b.s - a.s), 0, 1); return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t), tx: a.tx, tz: a.tz, nx: a.nx, nz: a.nz, curv: a.curv }; };
  const sampleOld = (s) => { const f = clamp(s / STEP, 0, N - 1.001), i = Math.floor(f), t = f - i, a = S[i], b = S[i + 1]; return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t), tx: a.tx, tz: a.tz, nx: a.nx, nz: a.nz, curv: a.curv }; };
  function place(n, dt) {
    const p = sample(n.s), x = p.x + p.nx * n.lat, z = p.z + p.nz * n.lat, yaw = Math.atan2(-p.tx * n.dir, -p.tz * n.dir);
    n.obj.position.set(x, p.y, z); n.obj.rotation.y = yaw; n.x = x; n.z = z; n.y = p.y;
    if (n.fleet) { n.ang += n.v * dt; for (const w of n.spins) w[0].rotation.x = -n.ang * w[1]; } else { n.ang -= n.v * dt / n.wr; for (const w of n.spins) w.rotation.x = n.ang; }
    if (n.body) { n.body.setNextKinematicTranslation({ x, y: p.y, z }); n.body.setNextKinematicRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }); }
  }
  // velocidade que a curva à frente permite
  function curveSpeed(s, dir, aLat) { let c = 1e-4; for (let d = 0; d <= 34; d += 6) c = Math.max(c, Math.abs(sample(s + dir * d).curv)); return Math.sqrt(aLat / c); }
  function playerS() { const t = ctx.veh().body.translation(), L = ctx.locate(t.x, t.z); return { s: L.s.s + ((t.x - L.s.x) * L.s.tx + (t.z - L.s.z) * L.s.tz), lat: L.lat, x: t.x, z: t.z, dist: L.dist }; }

  // ---------------------------------------------------------- corrida
  let arch = null;
  function buildArch(s) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 32; const x = c.getContext('2d'); for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? '#fff' : '#111'; x.fillRect(i * 16, j * 16, 16, 16); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const g = new THREE.Group(), p = sample(s), steel = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: .5, metalness: .7 });
    for (const sd of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(.3, 6, .3), steel); m.position.set(sd * 7, 3, 0); m.castShadow = true; g.add(m); }
    const b = new THREE.Mesh(new THREE.BoxGeometry(14.3, 1.1, .2), new THREE.MeshStandardMaterial({ map: t, roughness: .6 })); b.position.y = 5.6; g.add(b);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(12.4, 1.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })); fl.position.y = .02; g.add(fl);
    g.position.set(p.x, p.y, p.z); g.rotation.y = Math.atan2(p.tx, p.tz); scene.add(g); return g;
  }
  // guia da corrida: setas amarelas no chão, ao longo dos próximos 250 m do percurso. Em mapa aberto é o que diz por onde a corrida vai.
  let guia = null; const GD = new THREE.Object3D();
  function drawGuide(s0, fim) { if (!guia) { guia = new THREE.InstancedMesh(new THREE.PlaneGeometry(.75, 3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd400, transparent: true, opacity: .9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }), 32); guia.frustumCulled = false; guia.renderOrder = 3; scene.add(guia); }
    guia.visible = true; const base = Math.ceil((s0 + 9) / 8) * 8; for (let i = 0; i < 32; i++) { const s = base + i * 8, p = sample(s), a = sample(s - 1.5), b = sample(s + 1.5); GD.position.set(p.x, p.y + .07, p.z); GD.rotation.set(Math.atan2(b.y - a.y, 3) * -1, Math.atan2(p.tx, p.tz), 0, 'YXZ'); GD.scale.setScalar(s > fim ? 0 : 1); GD.updateMatrix(); guia.setMatrixAt(i, GD.matrix); } guia.instanceMatrix.needsUpdate = true; }
  // corrida entre os pilotos da sala: todos vão para o grid, largam na mesma contagem e o primeiro a completar o percurso vence
  function startNetRace(ids, quem) { const NT = M.net; if (!NT) return; if (arch) { scene.remove(arch); arch = null; } const s0 = S[8].s; let slot = ids.indexOf(NT.id); if (slot < 0) slot = ids.length; slot = Math.min(slot, 7);
    const sg = s0 + 18 - 9 * Math.floor(slot / 2), lat = slot % 2 ? 2.4 : -2.4, p = sample(sg); ctx.pose(p.x + p.nx * lat, p.y + .25, p.z + p.nz * lat, Math.atan2(-p.tx, -p.tz)); ctx.veh().nos = .5;
    const R = M.race = { t: -4.2, go: false, finish: s0 + 30 + LEN, done: false, order: [], pos: 1, ps: sg, raw: sg, last: null, cp: 0, cps: [], miss: 0, toques: 0, net: true }; arch = buildArch(s0 + 30); { const k = Math.max(4, Math.round(LEN / 350)); for (let i = 1; i <= k; i++) R.cps.push(s0 + 30 + LEN * i / k); }
    for (const [, r] of remotes) { r.s = null; r.done = false; } $('result').classList.remove('open'); $('count').style.display = 'grid'; $('count').textContent = ''; ctx.toast((quem || 'Alguém') + ' iniciou a corrida. Siga as setas amarelas.', 3.5); }
  function netRace() { const NT = M.net; if (!NT || !NT.ok) return false; if (M.race && !M.race.done && M.race.t < 20) return false; const ids = [NT.id, ...remotes.keys()].sort(); NT.ch.send({ type: 'broadcast', event: 'r', payload: { ids, n: prog.nome } }); startNetRace(ids, 'Você'); return true; }
  async function startRace() {
    await proto(); ctx.veh().nos = .5; const s0 = S[8].s, R = M.race = { t: -3.2, go: false, finish: s0 + LEN, done: false, order: [], pos: 5, ps: s0, raw: s0, last: null, cp: 0, cps: [], miss: 0, toques: 0 }; arch = buildArch(s0 + 30); R.finish = s0 + 30 + LEN; { const k = Math.max(4, Math.round(LEN / 350)); for (let i = 1; i <= k; i++) R.cps.push(s0 + 30 + LEN * i / k); } // pontos de passagem em ordem; o último é a chegada
    [[12, -2.4, .97], [21, 2.4, .93], [30, -2.4, .89], [39, 2.4, .85]].forEach(([d, lat, skill], i) => { const n = addNpc({ kind: 'rival', solid: false, s: s0 + d, lat, skill, color: COLORS[i] }); n.ai = [{ name: 'agressivo', react: .12, brave: 1.08, defend: .9, err: .05 }, { name: 'esportivo', react: .2, brave: 1.04, defend: .5, err: .02 }, { name: 'normal', react: .38, brave: 1, defend: .25, err: .04 }, { name: 'cauteloso', react: .55, brave: .95, defend: 0, err: .01 }][i]; n.ai.react += Math.random() * .25; n.slip = 0; n.nextErr = 6 + Math.random() * 10; });
    $('count').style.display = 'grid'; hud('CORRIDA', 'Prepare-se');
  }
  function updateRace(dt, inp) {
    const R = M.race; if (!R) return; R.t += dt; const P = playerS(); if (!R.done) drawGuide(P.s, R.finish - 6); if (R.last !== null) { const d = wrap(P.s - R.last); if (Math.abs(d) < 40) R.raw += d; /* um salto de posição (atalho, teleporte) não vale como avanço */ } R.last = P.s;
    { const g = R.cps[R.cp]; if (g !== undefined && R.raw >= g) { if (P.dist <= CP_HALF) { R.cp++; R.miss = 0; } else if (!R.miss) { R.miss = 1; ctx.toast('Ponto de passagem perdido: volte para a pista', 3); } } if (R.miss && g !== undefined && R.raw < g - 2) R.miss = 0; R.ps = g === undefined ? R.raw : Math.min(R.raw, R.miss ? g - .5 : R.raw); } P.s = R.ps; // posição acumulada: passa de uma volta sem zerar
    if (!R.go) { inp.gas = 0; inp.brake = 0; inp.hb = true; const n = Math.ceil(-R.t); $('count').textContent = n > 3 ? '' : n > 0 ? n : 'VAI'; if (R.t >= 0) { R.go = true; setTimeout(() => { $('count').style.display = 'none'; }, 700); } }
    for (const n of npcs) { if (n.kind !== 'rival') continue;
      if (R.go && !n.done && R.t < n.ai.react) { place(n, dt); continue; } // cada piloto tem seu tempo de reação na largada
      if (R.go && !n.done) { const A = n.ai, gapP = P.s - n.s, band = gapP > 120 ? 1.05 : gapP < -150 ? .95 : 1; n.slip = Math.max(0, n.slip - dt); n.nextErr -= dt; if (n.nextErr <= 0) { n.nextErr = 7 + Math.random() * 12; if (Math.random() < A.err * 6) n.slip = 1.1; } // erra de vez em quando: alivia numa curva
        const vt = Math.min(64 * n.skill * band, curveSpeed(n.s, 1, 11.5 * n.skill * A.brave)) * (n.slip ? .82 : 1); n.v += clamp(vt - n.v, -13 * dt, 7.2 * n.skill * dt);
        // troca de faixa com critério: só sai de trás de alguém mais lento se a outra faixa estiver livre, respeita um intervalo entre trocas e nunca corta a frente do jogador
        const pv = ctx.veh().speed, pd = P.s - n.s, dl = P.lat - n.lat; n.lc = Math.max(0, (n.lc || 0) - dt);
        const livre = (lat) => { for (const o of npcs) if (o !== n && o.kind === 'rival' && Math.abs(o.lat - lat) < 1.9 && o.s - n.s > -9 && o.s - n.s < 26) return false; return !(Math.abs(P.lat - lat) < 2.1 && pd > -30 && pd < 16); };
        let block = null; for (const o of npcs) if (o !== n && o.kind === 'rival' && o.s > n.s && o.s - n.s < 22 && o.v < n.v + 1 && Math.abs(o.lat - n.lat) < 1.9 && (!block || o.s < block.s)) block = o;
        if (pd > 3.5 && pd < 34 && pv < n.v + 1 && Math.abs(dl) < 2.1 && (!block || P.s < block.s)) block = { s: P.s, v: pv, lat: P.lat };
        if (block) { const alvo = n.lat > 0 ? -2.4 : 2.4; if (R.t > 4 && n.lc <= 0 && livre(alvo)) { n.latT = alvo; n.lc = 3; } else if (block.s - n.s < 12) n.v = Math.min(n.v, Math.max(0, block.v) + Math.max(0, block.s - n.s - 6) * .6); /* sem faixa livre: segue o da frente, sem encostar */ }
        else if (R.t > 4 && n.lc <= 0 && pd < -4 && pd > -20 && pv > n.v - 1 && Math.abs(dl) > 2.6 && Math.random() < n.ai.defend * dt * 3) { n.lc = 3; /* fecha a porta só quando o jogador ainda está longe o bastante para reagir */ if (pd < -12) n.latT = P.lat > 0 ? 2.4 : -2.4; }
        // contato com o jogador: o rival é quem cede. Abre para o lado, não empurra por trás e, se for atingido por trás, ganha velocidade em vez de virar parede
        if (Math.abs(dl) < 2.9 && (Math.abs(pd) < 6.5 || (pd < 0 && pd > -18 && pv > n.v + 2))) { /* já abre quando o jogador vem de trás mais rápido */ n.lat = clamp(n.lat - Math.sign(dl || 1) * 3.2 * dt, -3.3, 3.3); n.latT = clamp(n.lat, -3.3, 3.3); n.lc = 1.5; if (pd > 0 && n.v > pv - .5) n.v = Math.max(0, pv - .5); if (pd < -3.2 && Math.abs(dl) < 1.7 && pv > n.v + 1) n.v += (pv - n.v) * Math.min(1, 6 * dt); }
        else n.lat += clamp(n.latT - n.lat, -3.2 * dt, 3.2 * dt);
        n.s += n.v * dt; if (n.s >= R.finish) { n.done = R.t; R.order.push('r'); } }
      if (R.go) touch(n, R, dt);
      else if (n.done) { n.v = Math.max(0, n.v - 9 * dt); n.s += n.v * dt; }
      place(n, dt); }
    if (R.done) { inp.gas = 0; inp.brake = ctx.veh().speed > 1.5 ? .7 : 0; inp.hb = true; return; }
    R.pos = 1 + npcs.filter((n) => n.kind === 'rival' && (n.done || n.s > P.s)).length; let tot = 5; if (R.net) { tot = remotes.size + 1; R.pos = 1; for (const [, r] of remotes) if (r.done || (r.s !== null && r.s > P.s)) R.pos++; }
    if (R.go) hud(R.pos + 'º / ' + tot, R.miss ? 'Volte: ponto de passagem perdido' : fmt(R.t) + '  ·  faltam ' + (Math.max(0, R.finish - P.s) / 1000).toFixed(2).replace('.', ',') + ' km');
    if (R.go && P.s >= R.finish) { R.done = true; if (guia) guia.visible = false; const pos = 1 + R.order.length, gain = [9000, 6000, 4000, 2500, 1500][pos - 1] || 1000; if (R.net && M.net) M.net.ch.send({ type: 'broadcast', event: 'f', payload: { id: M.net.id, n: prog.nome, t: Math.round(R.t * 100) / 100 } }); prog.xp += gain; ctx.saveProg(); result(pos + 'º LUGAR', 'Tempo ' + fmt(R.t) + '  ·  +' + (gain / 10).toLocaleString('pt-BR') + ' moedas', pos === 1 ? 'Vitória' : 'Corrida'); }
  }
  const CP_HALF = 16; // distância máxima do eixo da pista para um ponto de passagem valer
  const fmt = (t) => { t = Math.max(0, t); return Math.floor(t / 60) + ':' + (t % 60).toFixed(2).padStart(5, '0'); };
  // contato jogador x rival sem parede: as duas caixas se afastam aos poucos e trocam parte da velocidade. O rival cede a maior parte; o jogador sente um empurrão, não uma batida em bloco de concreto.
  function touch(n, R, dt) { const v = ctx.veh(), b = v.body, t = b.translation(), p = sample(n.s), dx = t.x - n.x, dz = t.z - n.z, lon = dx * p.tx + dz * p.tz, lat = dx * p.nx + dz * p.nz;
    const oL = 2.05 + n.hl - Math.abs(lon), oW = .9 + n.hw + .12 - Math.abs(lat); if (oL <= 0 || oW <= 0) { n.tq = false; return; } if (!n.tq) { n.tq = true; R.toques++; }
    const lv = b.linvel(), vt = lv.x * p.tx + lv.z * p.tz, vn = lv.x * p.nx + lv.z * p.nz; let nt = vt, nn = vn;
    if (oW < oL) { const sd = Math.sign(lat) || 1, room = Math.abs(n.lat - sd * .01) < 3.3 || Math.sign(n.lat) === sd, sh = room ? .7 : 0; // lado a lado: o rival abre 70% do espaço se tiver pista, o jogador o resto
      if (room) { n.lat = clamp(n.lat - sd * Math.min(oW * sh, 4 * dt), -3.4, 3.4); n.latT = n.lat; n.lc = 1.5; }
      const fech = -vn * sd; nn = vn + sd * ((fech > 0 ? fech * .85 : 0) + Math.min(2.2, oW * (1 - sh) * 9)) * Math.min(1, 14 * dt); nt = vt - vt * .12 * dt; n.v = Math.max(0, n.v - n.v * .12 * dt); }
    else if (lon < 0) { const dv = vt - n.v; if (dv > 0) { const k = Math.min(1, 12 * dt); n.v += dv * .6 * k; nt = vt - dv * .4 * k; } nt -= Math.min(1.5, oL * 4) * Math.min(1, 10 * dt); } // jogador bate atrás: o rival ganha 60% da diferença
    else { const dv = n.v - vt; if (dv > 0) { const k = Math.min(1, 12 * dt); n.v -= dv * .75 * k; nt = vt + dv * .25 * k; } }                                                                   // rival bate atrás: quem freia é ele
    if (nt !== vt || nn !== vn) b.setLinvel({ x: lv.x + (nt - vt) * p.tx + (nn - vn) * p.nx, y: lv.y, z: lv.z + (nt - vt) * p.tz + (nn - vn) * p.nz }, true); }
  function result(title, sub, tag) { $('rTag').textContent = tag; $('rTitulo').textContent = title; $('rSub').textContent = sub; $('result').classList.add('open'); }

  // ---------------------------------------------------------- vida real
  // ---------------------------------------------------------- mundo aberto: trânsito e polícia andam pela malha de ruas, não por um circuito
  // nos circuitos e na cidade em grade não existe malha de ruas pronta: monta-se uma equivalente (o circuito vira um anel de trechos; a cidade, uma grade) para a mesma IA valer em todo mapa
  function liteGraph() { const nodes = [], E = [], adj = [], C = ctx.city, node = (x, z) => { nodes.push([x, z]); adj.push([]); return nodes.length - 1; }, edge = (a, b, p, w, ms, name) => { const n = p.length / 3, cum = new Float32Array(n); for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2]); const k = E.length; E.push({ a, b, p, n3: n, cum, L: cum[n - 1] || .1, w, ln: 2, ow: 0, c: 1, ms, n: name }); adj[a].push([b, k, 1]); adj[b].push([a, k, -1]); };
    if (C) { const y = S[0].y, id = []; for (let i = 0; i < C.NX; i++) for (let j = 0; j < C.NZ; j++) id[i * C.NZ + j] = node(C.X0 + i * C.PX, C.Z0 + j * C.PZ);
      const line = (a, b) => { const [x0, z0] = nodes[a], [x1, z1] = nodes[b], m = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 8), p = []; for (let q = 0; q <= m; q++) p.push(x0 + (x1 - x0) * q / m, z0 + (z1 - z0) * q / m, y); return p; };
      for (let i = 0; i < C.NX; i++) for (let j = 0; j < C.NZ; j++) { if (i + 1 < C.NX) edge(id[i * C.NZ + j], id[(i + 1) * C.NZ + j], line(id[i * C.NZ + j], id[(i + 1) * C.NZ + j]), 6, 60, 'Rua ' + (j + 1)); if (j + 1 < C.NZ) edge(id[i * C.NZ + j], id[i * C.NZ + j + 1], line(id[i * C.NZ + j], id[i * C.NZ + j + 1]), 6, 60, 'Avenida ' + (i + 1)); } }
    else { const K = Math.max(3, Math.round((N - 1) / 60)), bd = []; for (let k = 0; k <= K; k++) bd.push(Math.round(k * (N - 1) / K)); const id = []; for (let k = 0; k < K; k++) id.push(node(S[bd[k]].x, S[bd[k]].z));
      for (let k = 0; k < K; k++) { const p = []; for (let i = bd[k]; i <= bd[k + 1]; i++) p.push(S[i].x, S[i].z, S[i].y); edge(id[k], id[(k + 1) % K], p, 4.6, 80, ''); } }
    const CELL = 40, grid = new Map(); E.forEach((e, k) => { for (let i = 0; i < e.n3 - 1; i++) { const key = Math.floor((e.p[i * 3] + e.p[i * 3 + 3]) / 2 / CELL) + ',' + Math.floor((e.p[i * 3 + 1] + e.p[i * 3 + 4]) / 2 / CELL); let l = grid.get(key); if (!l) grid.set(key, l = []); l.push(k, i); } });
    function nearest(x, z) { const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL); let best = null, bd = 1e18;
      for (let r = 1; r <= 9 && !best; r += 2) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { const l = grid.get((cx + i) + ',' + (cz + j)); if (!l) continue;
        for (let q = 0; q < l.length; q += 2) { const e = E[l[q]], a = l[q + 1] * 3, ax = e.p[a], az = e.p[a + 1], dx = e.p[a + 3] - ax, dz = e.p[a + 4] - az, L2 = dx * dx + dz * dz || 1, t = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1), px = ax + dx * t, pz = az + dz * t, d = (x - px) ** 2 + (z - pz) ** 2;
          if (d < bd) { bd = d; const h = Math.sqrt(L2); best = { e: l[q], seg: l[q + 1], t, x: px, z: pz, y: e.p[a + 2] + (e.p[a + 5] - e.p[a + 2]) * t, tx: dx / h, tz: dz / h, s: e.cum[l[q + 1]] + h * t, w: e.w, ms: e.ms, ow: 0, name: e.n }; } } }
      if (best) { best.d = Math.sqrt(bd); best.lat = -(x - best.x) * best.tz + (z - best.z) * best.tx; } return best; }
    function path(n0, n1) { const dist = new Float64Array(nodes.length).fill(1e18), prev = new Int32Array(nodes.length).fill(-1), pe = new Int32Array(nodes.length), done = new Uint8Array(nodes.length); dist[n0] = 0;
      for (;;) { let u = -1, m = 1e18; for (let i = 0; i < nodes.length; i++) if (!done[i] && dist[i] < m) { m = dist[i]; u = i; } if (u < 0 || u === n1) break; done[u] = 1; for (const [v, k, sg] of adj[u]) { const nd = m + E[k].L; if (nd < dist[v]) { dist[v] = nd; prev[v] = u; pe[v] = sg > 0 ? k : -k - 1; } } }
      if (prev[n1] < 0 && n1 !== n0) return null; const seq = []; for (let u = n1; u !== n0; u = prev[u]) seq.push(pe[u]); return seq.reverse(); }
    return { edges: E, nodes, adj, nearest, path, isSignal: () => false, sigState: () => 2, lite: true }; }
  const OW = ctx.open || liteGraph(), aDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  function eAt(e, s) { s = clamp(s, 0, e.L); let i = 1; while (i < e.n3 - 1 && e.cum[i] < s) i++; const a = (i - 1) * 3, b = i * 3, l = (e.cum[i] - e.cum[i - 1]) || 1, t = (s - e.cum[i - 1]) / l, dx = e.p[b] - e.p[a], dz = e.p[b + 1] - e.p[a + 1], h = Math.hypot(dx, dz) || 1; return { x: e.p[a] + dx * t, z: e.p[a + 1] + dz * t, y: e.p[a + 2] + (e.p[b + 2] - e.p[a + 2]) * t, tx: dx / h, tz: dz / h }; }
  // faixa: sempre à direita do sentido em que o carro anda; em mão única, uma das faixas da pista
  const laneOff = (e, n) => { if (!e.ow) return Math.max(1.5, e.w * .5); const lw = (2 * e.w - .84) / e.ln; return -e.w + .42 + ((n.lane % e.ln) + .5) * lw; };
  function gAdvance(n, dist) { let e = OW.edges[n.e], guard = 0; n.s += dist * n.dir;
    while ((n.s > e.L || n.s < 0) && guard++ < 6) { const node = n.dir > 0 ? e.b : e.a, over = n.dir > 0 ? n.s - e.L : -n.s; let nx = null;
      if (n.path && n.path.length) { const q = n.path.shift(), k = q >= 0 ? q : -q - 1, ek = OW.edges[k]; if ((q >= 0 ? ek.a : ek.b) === node) nx = [0, k, q >= 0 ? 1 : -1]; else n.path = null; }
      if (!nx) { let opts = OW.adj[node].filter((o) => o[1] !== n.e && (OW.edges[o[1]].c !== 4 || e.c === 4)); if (!opts.length) opts = OW.adj[node].filter((o) => o[1] !== n.e); if (!opts.length) opts = OW.adj[node]; if (!opts.length) { n.dead = true; n.s = clamp(n.s, 0, e.L); return; } nx = opts[Math.floor(Math.random() * opts.length)]; }
      n.e = nx[1]; n.dir = nx[2]; e = OW.edges[n.e]; n.s = n.dir > 0 ? Math.min(over, e.L) : Math.max(0, e.L - over); } }
  function put(n, x, y, z, yaw, dt, hard) { const k = hard || n.x === undefined ? 1 : Math.min(1, 12 * dt); n.x = n.x === undefined ? x : n.x + (x - n.x) * k; n.z = n.z === undefined ? z : n.z + (z - n.z) * k; n.y = y; n.yaw = n.yaw === undefined ? yaw : n.yaw + aDiff(yaw, n.yaw) * Math.min(1, 7 * dt);
    n.obj.position.set(n.x, n.y, n.z); n.obj.rotation.y = n.yaw; if (n.fleet) { n.ang += n.v * dt; for (const w of n.spins) w[0].rotation.x = -n.ang * w[1]; } else { n.ang -= n.v * dt / n.wr; for (const w of n.spins) w.rotation.x = n.ang; }
    if (n.body) { n.body.setNextKinematicTranslation({ x: n.x, y: n.y, z: n.z }); n.body.setNextKinematicRotation({ x: 0, y: Math.sin(n.yaw / 2), z: 0, w: Math.cos(n.yaw / 2) }); } }
  function gPlace(n, dt) { const e = OW.edges[n.e], p = eAt(e, n.s), Tx = p.tx * n.dir, Tz = p.tz * n.dir, lo = laneOff(e, n); n.off = n.off === undefined ? lo : lerp(n.off, lo, 1 - Math.exp(-2 * dt)); n.Tx = Tx; n.Tz = Tz; put(n, p.x - Tz * n.off, p.y, p.z + Tx * n.off, Math.atan2(-Tx, -Tz), dt); }
  const gCurve = (n, aLat) => { const e = OW.edges[n.e], a = eAt(e, n.s), b = eAt(e, n.s + n.dir * 9), c = Math.abs(aDiff(Math.atan2(b.tx, b.tz), Math.atan2(a.tx, a.tz))) / 9; return Math.sqrt(aLat / Math.max(c, .0015)); };
  function pState() { const v = ctx.veh(), t = v.body.translation(), q = v.body.rotation(); const lv = v.body.linvel(); return { x: t.x, y: t.y, z: t.z, fx: -2 * (q.x * q.z + q.w * q.y), fz: -(1 - 2 * (q.x * q.x + q.y * q.y)), v: Math.abs(v.speed), vx: lv.x, vz: lv.z }; }
  function onGraph(n, hit, dir) { n.e = hit.e; n.s = hit.s; n.dir = dir; n.x = n.z = n.yaw = n.off = undefined; n.path = null; n.dead = false; gPlace(n, 0); }
  // ---- motoristas: cada carro sorteia um perfil e fica com ele (nome, fatia, velocidade, folga em s, distância parado, aceleração, freio, reação em s, vontade de trocar de faixa)
  const AI = [['cauteloso', .20, .85, 2.0, 3.5, 1.6, 3.0, .9, .12], ['normal', .45, 1.0, 1.5, 2.8, 2.2, 4.0, .6, .4], ['apressado', .15, 1.15, 1.1, 2.3, 2.8, 4.5, .45, .7], ['agressivo', .08, 1.3, .8, 1.9, 3.4, 5.5, .35, .95], ['distraido', .07, .92, 1.6, 2.6, 1.9, 6.0, 1.5, .08], ['esportivo', .05, 1.4, 1.0, 2.2, 4.2, 6.5, .3, .8]];
  function pickProfile() { let r = Math.random(), k = 0; while (k < AI.length - 1 && r > AI[k][1]) { r -= AI[k][1]; k++; } const p = AI[k], j = () => .92 + Math.random() * .16, ag = [.9, 1, 1.15][ctx.cfg().agr]; return { name: p[0], vf: p[2] * j() * ag, T: p[3] * j() / ag, s0: p[4], a: p[5] * j(), b: p[6], rt: p[7] * j(), lc: Math.min(1, p[8] * ag) }; }
  const want = () => Math.round((ctx.quality === 'baixa' ? 10 : 16) * [.5, 1, 1.6][ctx.cfg().dens]);
  const copCfg = () => [null, { max: 2, v: 42, pat: 1 }, { max: 3, v: 50, pat: 2 }, { max: 5, v: 58, pat: 3 }][ctx.cfg().pol];
  function randomSpot(P, rmin, rmax) { const a = Math.random() * 6.283, r = rmin + Math.random() * (rmax - rmin), hit = OW.nearest(P.x + Math.cos(a) * r, P.z + Math.sin(a) * r, 3); return hit && hit.d < 60 && Math.hypot(hit.x - P.x, hit.z - P.z) > rmin * .8 ? hit : null; }
  // (re)coloca um carro na malha com motorista novo: o mesmo objeto 3D é reaproveitado quando o carro fica longe (pool)
  function seed(n, hit) { n.ai = n.kind === 'policia' ? { name: 'patrulha', vf: .85, T: 1.6, s0: 3, a: 2.4, b: 4.5, rt: .5, lc: .3 } : pickProfile(); if (n.type === 1) { n.ai.vf *= .86; n.ai.a *= .6; n.ai.lc *= .4; } n.siren = n.type === 2 && Math.random() < .55; if (n.siren) Object.assign(n.ai, { name: 'emergencia', vf: 1.5, T: .8, a: 3.6, b: 6, rt: .3, lc: 1 }); n.parked = false; n.lane = Math.floor(Math.random() * 8); n.acc = 0; n.think = Math.random() * .5; n.blink = 0; n.blinkT = 0; n.stun = 0; n.v = 6; n.free = false; n.dead = false; onGraph(n, hit, OW.edges[hit.e].ow || Math.random() < .5 ? 1 : -1); }
  function lights(n, braking) { const L = n.lamp; if (!L) return; const night = ctx.night() && !n.parked, on = Math.floor(M.t * 2.8) % 2; const k = n.lz ? 0 : 1; /* modelo realista: luz apagada não desenha nada */ L.brake.color.setRGB(braking ? 5 : night ? .9 : .12 * k, 0, 0); L.head.color.setScalar(night ? 4 : .22 * k); L.bl.color.setRGB(n.blink < 0 && on ? 5 : .15 * k, n.blink < 0 && on ? 2.2 : .07 * k, 0); L.br.color.setRGB(n.blink > 0 && on ? 5 : .15 * k, n.blink > 0 && on ? 2.2 : .07 * k, 0); }
  // um passo do motorista: decide a aceleração a cada "tempo de reação" (IDM), troca de faixa quando compensa (MOBIL enxuto) e anda
  function drive(n, dt, P, sirens) { const e = OW.edges[n.e], ai = n.ai, dEnd = n.dir > 0 ? e.L - n.s : n.s, node = n.dir > 0 ? e.b : e.a; n.think -= dt; n.stun = Math.max(0, n.stun - dt);
    if (n.think <= 0) { n.think = ai.rt * (.8 + Math.random() * .4);
      let v0 = Math.min(e.ms / 3.6 * ai.vf, gCurve(n, 4 + ai.vf * 1.5)); if (OW.adj[node].length > 1) v0 = Math.min(v0, 5.5 + dEnd * .5);
      let gap = 1e9, dv = 0; const off0 = n.off ?? 0;
      for (const o of npcs) { if (o === n || o.e !== n.e || o.dir !== n.dir || o.x === undefined) continue; const ds = (o.s - n.s) * n.dir; const need = n.hl + o.hl + .6; if (ds > 0 && ds - need < gap && Math.abs((o.off ?? 0) - off0) < 1.7) { gap = ds - need; dv = n.v - (o.parked ? 0 : o.v); } }
      const dx = P.x - n.x, dz = P.z - n.z, f = dx * n.Tx + dz * n.Tz, lp = -dx * n.Tz + dz * n.Tx; if (f > 0 && Math.abs(lp) < 2 && f - n.hl - 2.6 < gap) { gap = f - n.hl - 2.6; dv = n.v - (P.vx * n.Tx + P.vz * n.Tz); }
      // semáforo amarelo ou vermelho: a linha de parada vale como um carro parado
      if (!n.siren && OW.isSignal(node) && dEnd < 60 && dEnd > 3 && dEnd - 5 < gap && OW.sigState(node, Math.abs(n.Tx) > Math.abs(n.Tz)) !== 2) { gap = dEnd - 5; dv = n.v; }
      // sirene por perto: encosta na faixa da direita e reduz
      let yielding = false; if (!n.siren) for (const c of sirens) if (c !== n && Math.hypot(c.x - n.x, c.z - n.z) < 70) yielding = true; if (yielding) { v0 *= .45; if (e.ow && n.lane % e.ln !== e.ln - 1) { n.lane = e.ln - 1; n.blink = 1; n.blinkT = 2; } }
      const sStar = ai.s0 + Math.max(0, n.v * ai.T + n.v * dv / (2 * Math.sqrt(ai.a * ai.b))); n.acc = clamp(ai.a * (1 - Math.pow(n.v / Math.max(v0, .5), 4) - (gap < 1e8 ? (sStar / Math.max(gap, .3)) ** 2 : 0)), -9, ai.a);
      if (e.ow && e.ln > 1 && !yielding && n.blinkT <= 0 && gap < n.v * ai.T * 1.4 + 6 && dv > 1 && Math.random() < ai.lc) { const cur = n.lane % e.ln;
        for (const d of Math.random() < .5 ? [-1, 1] : [1, -1]) { const t = cur + d; if (t < 0 || t >= e.ln) continue; const off = -e.w + .42 + (t + .5) * (2 * e.w - .84) / e.ln; let free = !(Math.abs(f) < 12 && Math.abs(lp - (off - off0)) < 2);
          for (const o of npcs) { if (o === n || o.e !== n.e || o.dir !== n.dir || Math.abs((o.off ?? 0) - off) > 1.7) continue; const ds = (o.s - n.s) * n.dir; if (ds > -(8 + o.v * .8) && ds < 9 + n.v * .5) free = false; }
          if (free) { n.lane = t; n.blink = d; n.blinkT = 2.6; break; } } } }
    if (n.stun) n.acc = -9;
    n.v = Math.max(0, n.v + n.acc * dt); n.blinkT = Math.max(0, n.blinkT - dt); if (n.blinkT <= 0) n.blink = 0; gAdvance(n, n.v * dt); gPlace(n, dt); lights(n, n.acc < -1.2 || n.v < .4); if (n.siren && n.lights) { const on = Math.floor(M.t * 5) % 2; n.lights[0].color.setRGB(on ? 7 : .3, .05, .05); n.lights[1].color.setRGB(on ? .3 : 7, .05, .05); } }
  // linha de visada: um raio da viatura até o jogador; prédio no caminho esconde o carro
  function los(c, P, d) { const ox = c.x, oy = c.y + 1.6, oz = c.z, dx = P.x - ox, dy = P.y + 1.2 - oy, dz = P.z - oz, l = Math.hypot(dx, dy, dz) || 1; return !world.castRay(new RAPIER.Ray({ x: ox, y: oy, z: oz }, { x: dx / l, y: dy / l, z: dz / l }), Math.max(0, l - 3), true, undefined, undefined, undefined, undefined, (col) => (col.collisionGroups() >>> 16) === 2 && !col.parent()); }
  function rejoin(c, dx, dz) { const r = OW.nearest(c.x, c.z); if (!r) return; const keep = [c.x, c.z, c.yaw]; onGraph(c, r, OW.edges[r.e].ow || r.tx * dx + r.tz * dz >= 0 ? 1 : -1); [c.x, c.z, c.yaw] = keep; c.free = false; c.rep = 0; }
  async function startVidaOpen(livre) { await proto(); M.vida = { livre, open: true, heat: 0, wanted: false, stars: 0, bumps: 0, chaseT: 0, unseen: 0, lk: null, held: 0, hitT: 0, fines: 0, lim: 60, tick: 0, here: null, f: 0 }; if (!livre) { $('limite').style.display = 'grid'; hud('VIDA REAL', ''); } }
  function spawnCop(V, P, back = 110) { let hit = null; // reforço sem viatura por perto: entra por trás, longe e fora do campo da câmera
    for (const [b, side] of [[back, 0], [back - 30, 0], [back + 40, 0], [back, 60], [back, -60]]) { const h = OW.nearest(P.x - P.fx * b + P.fz * side, P.z - P.fz * b - P.fx * side, 4); if (h && h.d < 45 && (h.x - P.x) * P.fx + (h.z - P.z) * P.fz < -28) { hit = h; break; } }
    if (!hit) return null; const c = addNpc({ kind: 'policia', color: '#f2f2ee', s: 0 }); seed(c, hit); c.dir = OW.edges[hit.e].ow || hit.tx * P.fx + hit.tz * P.fz >= 0 ? 1 : -1; c.v = Math.max(10, P.v * .8); c.st = 'persegue'; c.rep = 0; return c; }
  function endChaseOpen(V) { const pc = copCfg(); let kept = 0; for (const c of npcs.filter((n) => n.kind === 'policia')) { if (c.st === 'bloqueio') { removeNpc(c); continue; } if (c.st === 'patrulha') { kept++; continue; } if (pc && kept < pc.pat) { kept++; c.st = 'patrulha'; if (c.free) rejoin(c, 1, 0); c.path = null; } else removeNpc(c); }
    V.wanted = false; V.heat = 0; V.stars = 0; V.bumps = 0; V.chaseT = 0; V.unseen = 0; V.held = 0; V.lk = null; ctx.siren(false); }
  // viatura em perseguição: pela malha enquanto está longe ou sem ver o jogador; direto nele quando está perto e à vista
  function copStep(c, k, dt, P, V, pc, seen) { const T = seen || !V.lk ? P : V.lk, dx = T.x - c.x, dz = T.z - c.z, d = Math.hypot(dx, dz), dP = Math.hypot(P.x - c.x, P.z - c.z), vt = Math.min(pc.v, T.v + Math.max(0, d - 9) * .8 + 2), side = [0, 3.4, -3.4, 6.5, -6.5][k % 5]; c.rep = (c.rep || 0) - dt; if (c.dead) { c.dead = false; c.free = true; }
    if (c.sees && (dP < 55 || (c.free && dP < 85))) { c.free = true; const tx = P.x - P.fx * (8 + (k > 0 ? 3 : 0)) + P.fz * side - c.x, tz = P.z - P.fz * (8 + (k > 0 ? 3 : 0)) - P.fx * side - c.z, td = Math.hypot(tx, tz) || 1, v2 = td < 1.5 || dP < 5.8 ? 0 : Math.min(vt, td * 2.2); if (dP < 5.8) c.v = 0; c.v += clamp(v2 - c.v, -34 * dt, 7 * dt);
      const st = Math.min(c.v * dt, td), nx = c.x + tx / td * st, nz = c.z + tz / td * st, r = OW.nearest(nx, nz); put(c, nx, r && r.d < 30 ? r.y : c.y, nz, td > 2 ? Math.atan2(-tx, -tz) : c.yaw, dt, true); }
    else { if (c.free) rejoin(c, dx, dz);
      if (c.rep <= 0) { c.rep = .8; const e = OW.edges[c.e], ahead = V.stars >= 3 && k > 0 && k === V.nChase - 1 && seen && dP > 90, h = ahead ? OW.nearest(P.x + P.fx * 140, P.z + P.fz * 140, 4) : OW.nearest(T.x, T.z); // de 3 estrelas em diante, a última viatura corta caminho para um ponto à frente
        if (h && h.e === c.e) { c.path = null; if (!e.ow && (h.s - c.s) * c.dir < -6) c.dir = -c.dir; } else if (h) { const eh = OW.edges[h.e], n0 = c.dir > 0 ? e.b : e.a, n1 = eh.ow || h.s < eh.L / 2 ? eh.a : eh.b; c.path = n0 === n1 ? [] : OW.path(n0, n1); } }
      const search = !seen && d < 30; c.v += clamp((search ? 9 : Math.min(vt, gCurve(c, 13))) - c.v, -30 * dt, 7 * dt); if (search) c.path = null; gAdvance(c, c.v * dt); gPlace(c, dt); }
    const on = Math.floor(M.t * 6 + k) % 2; c.lights[0].color.setRGB(on ? 7 : .3, .05, .05); c.lights[1].color.setRGB(.05, .1, on ? .3 : 7); lights(c, c.v < .5); return dP; }
  function vidaOpen(dt, V) {
    const P = pState(), veh = ctx.veh(), kmh = P.v * 3.6, pc = V.livre ? null : copCfg(); V.hitT = Math.max(0, V.hitT - dt); V.tick -= dt; V.f++; const ticked = V.tick <= 0;
    const cops = npcs.filter((n) => n.kind === 'policia'), chasing = cops.filter((c) => c.st === 'persegue'), sirens = chasing.concat(npcs.filter((n) => n.siren));
    if (ticked) { V.tick = .3; const r = OW.nearest(P.x, P.z, 9, V.lim); V.here = r; { // só troca de limite quando a via nova se confirma por 1,2 s e segue o sentido do carro: via de serviço paralela e rua cruzada não ficam alternando a placa
        const b = ctx.veh().body, q = b.rotation(), yw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z)), al = r ? Math.abs(-Math.sin(yw) * r.tx - Math.cos(yw) * r.tz) : 0, cand = r && r.d < 25 && r.ms && (al > .6 || ctx.veh().speed < 4) ? r.ms : V.lim || 60;
        if (V.lim === undefined) V.lim = r && r.d < 25 && r.ms ? r.ms : 60; else if (cand === V.lim) { V.limC = null; V.limN = 0; } else if (cand === V.limC) { if (++V.limN >= (r && r.name ? 4 : 16)) { /* alça ou ligação sem nome só muda a placa se o carro ficar nela por uns 5 s */ V.lim = cand; V.limC = null; V.limN = 0; } } else { V.limC = cand; V.limN = 1; } } if (V.limShown !== V.lim) { V.limShown = V.lim; $('limite').textContent = V.lim; } let c = 0; for (const n of npcs) if (n.kind === 'transito') c++;
      if (c < want()) { const hit = randomSpot(P, 130, 340) || randomSpot(P, 130, 340) || randomSpot(P, 130, 340); if (hit) seed(addNpc({ kind: 'transito', s: 0, color: COLORS[Math.floor(Math.random() * COLORS.length)] }), hit); }
      if (pc && cops.length < pc.pat && !V.wanted) { const hit = randomSpot(P, 220, 420); if (hit) { const k = addNpc({ kind: 'policia', color: '#f2f2ee', s: 0 }); k.st = 'patrulha'; seed(k, hit); } }
      if (!pc) { for (const c of cops) removeNpc(c); if (V.wanted) endChaseOpen(V); } }
    const over = kmh - V.lim;
    // carros estacionados junto ao meio-fio nas ruas locais; de vez em quando um dá seta e sai
    if (ticked && OW.edges.length > 200) { let pk = 0; for (const n of npcs) if (n.parked) pk++; if (pk < Math.round(want() * .5)) { let hit = null; for (let q = 0; q < 6 && !(hit && OW.edges[hit.e].c >= 3); q++) hit = randomSpot(P, 60, 300); if (hit && OW.edges[hit.e].c >= 3 && !OW.edges[hit.e].br) { const n = addNpc({ kind: 'transito', s: 0 }); seed(n, hit); n.siren = false; n.parked = true; n.v = 0; n.leave = 25 + Math.random() * 70; n.off = OW.edges[hit.e].w + 1.05; n.x = undefined; gPlace(n, 0); lights(n, false); } } }
    for (let i = npcs.length - 1; i >= 0; i--) { const n = npcs[i]; if (n.lodNear && n.x !== undefined) { const dn = Math.hypot(P.x - n.x, P.z - n.z), nr = n.lodNear.visible ? dn < M.farD : dn < M.nearD; if (nr !== n.lodNear.visible) { n.lodNear.visible = nr; n.lodFar.visible = !nr; } }
      if (n.parked) { const d = Math.hypot(P.x - n.x, P.z - n.z); if (d > 450) { removeNpc(n); continue; } n.leave -= dt; if (n.leave < 3 && n.leave > 0) { n.blink = -1; n.blinkT = 1; lights(n, false); } if (n.leave <= 0) { let free = d > 25; for (const o of npcs) if (o !== n && !o.parked && o.e === n.e && Math.abs(o.s - n.s) < 22) free = false; if (free) { n.parked = false; n.blink = -1; n.blinkT = 3; n.think = 0; } else n.leave = 4; }
        if (n.parked) { const dx = P.x - n.x, dz = P.z - n.z, f = dx * n.Tx + dz * n.Tz, l = Math.abs(-dx * n.Tz + dz * n.Tx); if (V.hitT <= 0 && Math.abs(f) < n.hl + 1.6 && l < n.hw + .95 && P.v > 3) { V.hitT = 2; V.heat += .5; if (V.wanted) V.bumps++; if (!V.livre) ctx.toast('Você bateu num carro estacionado', 2); const lv = veh.body.linvel(); veh.body.setLinvel({ x: lv.x * .5, y: Math.min(lv.y, 1.5), z: lv.z * .5 }, true); } continue; } }
      if (n.st === 'bloqueio') { const d = Math.hypot(P.x - n.x, P.z - n.z), on = Math.floor(M.t * 6) % 2; n.lights[0].color.setRGB(on ? 7 : .3, .05, .05); n.lights[1].color.setRGB(.05, .1, on ? .3 : 7); if (d > 330 || ((P.x - n.x) * n.bx + (P.z - n.bz0) * n.bz > 60)) removeNpc(n); continue; }
      if (n.kind !== 'transito' && !(n.kind === 'policia' && n.st === 'patrulha')) continue; const dx = P.x - n.x, dz = P.z - n.z, d = Math.hypot(dx, dz);
      if (d > 450 || n.dead) { const hit = randomSpot(P, 150, 340); if (hit) seed(n, hit); else if (n.dead) removeNpc(n); continue; }
      // longe do jogador o motorista pensa e anda a um terço da frequência
      if (d > 230) { if ((V.f + i) % 3 === 0) drive(n, dt * 3, P, sirens); } else drive(n, dt, P, sirens);
      const f = dx * n.Tx + dz * n.Tz, l = Math.abs(-dx * n.Tz + dz * n.Tx);
      if (V.hitT <= 0 && Math.abs(f) < n.hl + 1.6 && l < n.hw + .95 && Math.abs(P.y - n.y) < 2 && Math.abs(P.v - n.v) > 3) { V.hitT = 2; V.heat += n.kind === 'policia' ? 1 : .6; if (V.wanted) V.bumps++; n.stun = 2.5; n.v = 0; if (!V.livre) ctx.toast(n.kind === 'policia' ? 'Você bateu numa viatura' : 'Batida no trânsito', 2); const lv = veh.body.linvel(), sp = Math.hypot(lv.x, lv.z), k = sp > P.v ? P.v / sp : 1; veh.body.setLinvel({ x: lv.x * k, y: Math.min(lv.y, 1.5), z: lv.z * k }, true); }
      // patrulha: só reage ao que enxerga, e depois de um tempo de reação
      if (n.kind === 'policia' && !V.wanted && d < 120 && (over > 10 || V.hitT > 1.4)) { if (ticked) n.eye = los(n, P); n.note = n.eye ? (n.note || 0) + dt : 0; if (n.note > .9) { n.st = 'persegue'; n.note = 0; n.rep = 0; V.wanted = true; V.stars = 1; V.chaseT = 0; V.unseen = 0; ctx.toast('A patrulha viu você', 2.5); ctx.siren(true); } } else if (n.kind === 'policia') n.note = 0; }
    if (V.livre) return;
    if (over > 10) V.heat += dt * Math.min(.5, .1 + over * .007); else if (!V.wanted) V.heat = Math.max(0, V.heat - dt * .08);
    $('limite').classList.toggle('acima', over > 2);
    // denúncia: sem patrulha vendo, o excesso acumulado chama a viatura mais próxima (ou um reforço que entra por trás)
    if (pc && !V.wanted && V.heat >= 1) { let best = null, bd = 700; for (const c of cops) { const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < bd) { bd = d; best = c; } } if (best) { best.st = 'persegue'; best.rep = 0; } else best = spawnCop(V, P); if (best) { V.wanted = true; V.stars = 1; V.chaseT = 0; V.unseen = 0; V.lk = { x: P.x, z: P.z, v: P.v }; ctx.toast('Polícia a caminho', 2.5); ctx.siren(true); } }
    if (V.wanted && pc) { V.chaseT += dt; V.stars = clamp(Math.max(V.stars, 1 + (V.chaseT > 25) + (V.chaseT > 55) + (V.chaseT > 100) + (V.chaseT > 160) + V.bumps), 1, 5); const tgt = Math.min(pc.max, V.stars);
      if (ticked && chasing.length < tgt) { const pat = cops.find((c) => c.st === 'patrulha' && Math.hypot(c.x - P.x, c.z - P.z) < 700); if (pat) { pat.st = 'persegue'; pat.rep = 0; } else spawnCop(V, P, 150 + chasing.length * 30); }
      // 4 estrelas em diante: duas viaturas atravessadas na pista, uns 230 m à frente, de tempos em tempos
      V.blockT = (V.blockT || 0) - dt; if (V.stars >= 4 && V.blockT <= 0 && P.v > 14 && !npcs.some((n) => n.st === 'bloqueio')) { V.blockT = 22; const h = OW.nearest(P.x + P.fx * 230, P.z + P.fz * 230, 3);
        if (h && h.d < 25 && !OW.edges[h.e].br) { for (const o of [-1, 1]) { const c = addNpc({ kind: 'policia', s: 0 }); c.st = 'bloqueio'; c.ai = { name: 'bloqueio' }; c.v = 0; c.free = true; c.bx = P.fx; c.bz = P.fz; c.bz0 = h.z; c.x = undefined; put(c, h.x - h.tz * o * 2.1 + h.tx * o * .8, h.y, h.z + h.tx * o * 2.1 + h.tz * o * .8, Math.atan2(-h.tx, -h.tz) + Math.PI / 2 + o * .25, 0, true); c.Tx = h.tx; c.Tz = h.tz; lights(c, true); } ctx.toast('Bloqueio policial à frente', 2.5); } }
      let seen = false, dmin = 1e9; for (const c of chasing) { if (ticked || c.sees === undefined) c.sees = Math.hypot(c.x - P.x, c.z - P.z) < 150 && los(c, P); if (c.sees) seen = true; }
      if (seen) { V.unseen = 0; V.lk = { x: P.x, z: P.z, v: P.v }; } else V.unseen += dt; V.nChase = chasing.length;
      chasing.forEach((c, k) => { dmin = Math.min(dmin, copStep(c, k, dt, P, V, pc, seen)); });
      V.held = dmin < 16 && P.v < 3 ? V.held + dt : 0; const stars = '★'.repeat(V.stars) + '☆'.repeat(5 - V.stars);
      hud('PROCURADO ' + stars, seen ? 'Polícia a ' + Math.round(dmin) + ' m' : 'Fora de vista · ' + Math.max(0, Math.ceil(14 - V.unseen)) + ' s');
      if (V.held > 1.4) { const fine = Math.min(prog.xp, 2500 * V.stars); prog.xp -= fine; ctx.saveProg(); V.fines++; endChaseOpen(V); ctx.toast('Multado: ' + Math.round(fine / 10).toLocaleString('pt-BR') + ' moedas', 3.5); }
      else if (V.unseen > 14) { const gain = 1500 * V.stars; prog.xp += gain; ctx.saveProg(); endChaseOpen(V); ctx.toast('Você despistou a polícia: +' + gain / 10 + ' moedas', 3.5); } }
    else hud('VIDA REAL', over > 2 ? 'Acima do limite de ' + V.lim + ' km/h' : 'Limite de ' + V.lim + ' km/h');
  }

  // ---------------------------------------------------------- online: canal em tempo real, só mensagens, nada fica gravado
  let sb = null;
  async function client() { if (sb) return sb; if (!window.supabase) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('../vendor/supabase.js', import.meta.url).href; s.onload = ok; s.onerror = () => no(new Error('biblioteca do online não carregou')); document.head.appendChild(s); });
    sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false }, realtime: { params: { eventsPerSecond: 12 } } }); return sb; }
  const cleanRoom = (r) => String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'GERAL';
  async function startNet(room) {
    await proto(); const c = await client(), id = Math.random().toString(36).slice(2, 12), name = 'costarun3-' + cleanRoom(room); /* a sala não depende mais do mapa: quem chega depois é levado para o mapa de quem já estava */
    const ch = c.channel(name, { config: { broadcast: { self: false } } }), NT = M.net = { ch, id, room: cleanRoom(room), sendT: 0, ok: false, j: Date.now(), troca: false };
    ch.on('broadcast', { event: 'p' }, ({ payload: p }) => { if (!p || typeof p.id !== 'string' || !Array.isArray(p.p) || p.p.length !== 7 || !p.p.every(Number.isFinite)) return; const k = p.id.slice(0, 16); let r = remotes.get(k);
      if (typeof p.m === 'string' && p.m !== ctx.mapa) { if (!NT.troca) { NT.troca = true; const nm = String(p.n || 'Piloto').slice(0, 14); if (Number.isFinite(p.j) && p.j < NT.j) { ctx.toast(nm + ' já está na sala em outro mapa. Trocando para lá.', 3); setTimeout(() => ctx.trocaMapa(p.m, NT.room), 1200); } else ctx.toast(nm + ' entrou por outro mapa e está vindo para o seu.', 4); } return; }
      if (!r) { if (remotes.size >= 7) return; const col = /^#[0-9a-f]{6}$/i.test(p.c) ? p.c : '#888888'; r = { ...cloneCar(col), t: 0, nome: String(p.n || 'Piloto').slice(0, 14), cor: col, tag: nameTag(String(p.n || 'PILOTO').slice(0, 14)), pos: new THREE.Vector3(p.p[0], p.p[1], p.p[2]), q: new THREE.Quaternion(p.p[3], p.p[4], p.p[5], p.p[6]).normalize(), v: 0 }; r.obj.position.copy(r.pos); r.obj.quaternion.copy(r.q); r.obj.add(r.tag); scene.add(r.obj); remotes.set(k, r); ctx.toast(String(p.n || 'Piloto').slice(0, 14) + ' entrou', 2.5); }
      r.t = performance.now(); r.pos.set(p.p[0], p.p[1], p.p[2]); r.q.set(p.p[3], p.p[4], p.p[5], p.p[6]).normalize(); r.v = Number.isFinite(p.v) ? p.v : 0; if (Number.isFinite(p.s)) r.s = p.s; ctx.chama(r.obj, 2.1, p.b === 1); });
    ch.on('broadcast', { event: 'r' }, ({ payload: p }) => { if (!p || !Array.isArray(p.ids) || p.ids.length > 8 || !p.ids.every((x) => typeof x === 'string')) return; startNetRace(p.ids.map((x) => x.slice(0, 16)), String(p.n || 'Piloto').slice(0, 14)); });
    ch.on('broadcast', { event: 'f' }, ({ payload: p }) => { if (!p || typeof p.id !== 'string' || !Number.isFinite(p.t)) return; const r = remotes.get(p.id.slice(0, 16)), R = M.race; if (r) r.done = true; if (R && R.net && !R.done) R.order.push('r'); ctx.toast(String(p.n || 'Piloto').slice(0, 14) + ' completou em ' + fmt(p.t), 3.5); });
    await new Promise((ok, no) => { const to = setTimeout(() => no(new Error('tempo esgotado')), 12000); ch.subscribe((st) => { if (st === 'SUBSCRIBED') { clearTimeout(to); ok(); } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') { clearTimeout(to); no(new Error('sem conexão com o servidor')); } }); });
    NT.ok = true; hud('ONLINE · SALA ' + NT.room, 'Só você por enquanto'); ctx.toast('Você está na sala ' + NT.room + '. Mande o convite.', 4);
  }
  function nameTag(text) { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.fillStyle = 'rgba(8,9,11,.75)'; x.fillRect(0, 8, 256, 48); x.fillStyle = '#ffd400'; x.fillRect(0, 8, 8, 48); x.fillStyle = '#fff'; x.font = 'italic 900 30px "Arial Black", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text.toUpperCase(), 132, 33, 230);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true })); s.scale.set(2.4, .6, 1); s.position.y = 2.1; s.renderOrder = 5; return s; }
  function updateNet(dt) {
    const NT = M.net; if (!NT || !NT.ok) return; NT.sendT -= dt; const veh = ctx.veh();
    if (NT.sendT <= 0) { NT.sendT = .1; const t = veh.body.translation(), q = veh.body.rotation(), r = (v) => Math.round(v * 1000) / 1000; NT.ch.send({ type: 'broadcast', event: 'p', payload: { id: NT.id, b: veh.boost ? 1 : 0, m: ctx.mapa, j: NT.j, s: M.race && M.race.net ? Math.round(M.race.ps) : undefined, n: prog.nome, c: '#' + ctx.car().paint.color.getHexString(), v: r(veh.fwd), p: [r(t.x), r(t.y), r(t.z), r(q.x), r(q.y), r(q.z), r(q.w)] } }); }
    const now = performance.now(), k = 1 - Math.exp(-12 * dt); for (const [id, r] of remotes) { if (now - r.t > 5000) { scene.remove(r.obj); r.mat.dispose(); remotes.delete(id); continue; } r.obj.position.lerp(r.pos, k); r.obj.quaternion.slerp(r.q, k); r.ang = (r.ang || 0) - r.v * dt / .34; for (const w of r.spins) w.rotation.x = r.ang; }
    $('bCorrida').style.display = !M.race || M.race.done ? 'block' : 'none'; if (M.race && !M.race.done) return;
    hud('ONLINE · SALA ' + NT.room, remotes.size ? (remotes.size + 1) + ' pilotos na sala' : 'Só você por enquanto');
  }
  function stopNet() { const NT = M.net; M.net = null; $('bCorrida').style.display = 'none'; for (const [, r] of remotes) { scene.remove(r.obj); r.mat.dispose(); } remotes.clear(); if (NT && sb) sb.removeChannel(NT.ch); }

  // ---------------------------------------------------------- ciclo
  function stop() { clearNpcs(); stopNet(); if (guia) guia.visible = false; if (arch) { scene.remove(arch); arch = null; } M.race = null; if (M.vida) ctx.siren(false); M.vida = null; M.mode = 'livre'; hud(''); $('count').style.display = 'none'; $('limite').style.display = 'none'; $('result').classList.remove('open'); }
  async function start(mode, arg) { stop(); M.mode = mode; M.t = 0; if (mode === 'corrida') await startRace(); else if (mode === 'vida') await startVidaOpen(false); else if (mode === 'livre') await startVidaOpen(true); else if (mode === 'online') await startNet(arg); }
  function update(dt, inp) { M.t += dt; if (M.race) updateRace(dt, inp); if (M.vida) vidaOpen(dt, M.vida); if (M.net) updateNet(dt); }
  return { start, stop, update, cleanRoom, netRace, get mode() { return M.mode; }, get room() { return M.net ? M.net.room : ''; }, get state() { return M; }, npcs, remotes, graph: OW };
}
