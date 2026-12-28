// Modos de jogo do Costa Run: Livre, Corrida (4 rivais), Vida Real (trânsito, limite e polícia) e Online (sala por link).
// Os outros carros andam sobre o traçado da estrada (não têm suspensão própria), mas têm corpo sólido: dá para bater neles.
import * as THREE from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const COLORS = ['#c1121f', '#1f4fa8', '#f2f2ee', '#101114', '#ffd400', '#2f6b3a', '#6b6f76', '#d9772b', '#5b2a86'];
const SB_URL = 'https://yrsipntxmtuzsgcflrfe.supabase.co', SB_KEY = 'sb_publishable_QEOcNajUvDDPR7va0NHS8w_yPt2iT9N';

export function createModes(ctx) {
  const { RAPIER, world, scene, S, N, STEP, LEN, $, prog } = ctx, npcs = [], remotes = new Map();
  const M = { mode: 'livre', t: 0, race: null, vida: null, net: null, proto: null };
  const hud = (a, b = '') => { $('mLinha').textContent = a; $('mSub').textContent = b; $('modeHud').style.display = a || b ? 'block' : 'none'; };

  // ---------------------------------------------------------- carros dos outros
  async function proto() { if (!M.proto) M.proto = await ctx.loadNpc(); return M.proto; }
  function cloneCar(color) {
    const P = M.proto, obj = P.car.clone(true), mat = P.paint.clone(); mat.color.set(color); const spins = [];
    obj.traverse((o) => { if (o.isMesh && o.material === P.paint) o.material = mat; if (o.userData.spin) spins.push(o); });
    return { obj, spins, mat };
  }
  function addNpc(o) {
    const c = cloneCar(o.color || COLORS[npcs.length % COLORS.length]), n = { ...c, s: o.s, lat: o.lat || 0, latT: o.lat || 0, v: o.v || 0, dir: o.dir || 1, kind: o.kind, skill: o.skill || 1, ang: 0, done: 0 };
    if (o.solid !== false) { n.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()); world.createCollider(RAPIER.ColliderDesc.cuboid(.9, .6, 2.25).setTranslation(0, .7, 0).setFriction(.3).setCollisionGroups(0x0002ffff), n.body); }
    if (o.kind === 'policia') { const bar = new THREE.Group(), g = new THREE.BoxGeometry(.42, .09, .2); n.lights = [new THREE.MeshBasicMaterial({ color: 0xff2020 }), new THREE.MeshBasicMaterial({ color: 0x2050ff })]; n.lights.forEach((m, i) => { const b = new THREE.Mesh(g, m); b.position.set(i ? .22 : -.22, 1.43, .15); bar.add(b); }); n.obj.add(bar); }
    scene.add(n.obj); npcs.push(n); place(n, 0); return n;
  }
  function removeNpc(n) { scene.remove(n.obj); n.mat.dispose(); if (n.body) world.removeRigidBody(n.body); const i = npcs.indexOf(n); if (i >= 0) npcs.splice(i, 1); }
  function clearNpcs() { while (npcs.length) removeNpc(npcs[0]); }
  const wrap = (d) => ((d + LEN / 2) % LEN + LEN) % LEN - LEN / 2; // diferença de posição no circuito, pelo caminho mais curto
  const sample = (s) => { s = ((s % LEN) + LEN) % LEN; let i = Math.min(N - 2, Math.floor(s / STEP)); while (i > 0 && S[i].s > s) i--; while (i < N - 2 && S[i + 1].s <= s) i++; const a = S[i], b = S[i + 1], t = clamp((s - a.s) / Math.max(1e-6, b.s - a.s), 0, 1); return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t), tx: a.tx, tz: a.tz, nx: a.nx, nz: a.nz, curv: a.curv }; };
  const sampleOld = (s) => { const f = clamp(s / STEP, 0, N - 1.001), i = Math.floor(f), t = f - i, a = S[i], b = S[i + 1]; return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t), tx: a.tx, tz: a.tz, nx: a.nx, nz: a.nz, curv: a.curv }; };
  function place(n, dt) {
    const p = sample(n.s), x = p.x + p.nx * n.lat, z = p.z + p.nz * n.lat, yaw = Math.atan2(-p.tx * n.dir, -p.tz * n.dir);
    n.obj.position.set(x, p.y, z); n.obj.rotation.y = yaw; n.x = x; n.z = z; n.y = p.y;
    n.ang -= n.v * dt / .34; for (const w of n.spins) w.rotation.x = n.ang;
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
  async function startRace() {
    await proto(); const s0 = S[8].s, R = M.race = { t: -3.2, go: false, finish: s0 + LEN, done: false, order: [], pos: 5, ps: s0, last: null }; arch = buildArch(s0 + 30); R.finish = s0 + 30 + LEN;
    [[10, -2.3, .97], [10, 2.3, .93], [20, -2.3, .89], [20, 2.3, .85]].forEach(([d, lat, skill], i) => addNpc({ kind: 'rival', s: s0 + d, lat, skill, color: COLORS[i] }));
    $('count').style.display = 'grid'; hud('CORRIDA', 'Prepare-se');
  }
  function updateRace(dt, inp) {
    const R = M.race; if (!R) return; R.t += dt; const P = playerS(); if (R.last !== null) R.ps += wrap(P.s - R.last); R.last = P.s; P.s = R.ps; // posição acumulada: passa de uma volta sem zerar
    if (!R.go) { inp.gas = 0; inp.brake = 0; inp.hb = true; const n = Math.ceil(-R.t); $('count').textContent = n > 3 ? '' : n > 0 ? n : 'VAI'; if (R.t >= 0) { R.go = true; setTimeout(() => { $('count').style.display = 'none'; }, 700); } }
    for (const n of npcs) { if (n.kind !== 'rival') continue;
      if (R.go && !n.done) { const vt = Math.min(64 * n.skill, curveSpeed(n.s, 1, 11.5 * n.skill)); n.v += clamp(vt - n.v, -13 * dt, 7.2 * n.skill * dt);
        // quem vem mais rápido troca de faixa para passar (rival ou jogador); só freia se não der tempo de desviar
        let block = null; for (const o of npcs) if (o !== n && o.kind === 'rival' && o.s > n.s && o.s - n.s < 22 && o.v < n.v + 1 && Math.abs(o.lat - n.lat) < 2) { block = o; if (o.s - n.s < 7 && Math.abs(o.lat - n.lat) < 1.7) n.v = Math.min(n.v, o.v); }
        const pv = ctx.veh().speed, pd = P.s - n.s; if (pd > -3 && pd < 34 && pv < n.v + 1 && Math.abs(P.lat - n.lat) < 2.4) { block = { lat: P.lat }; if (pd < 8 && Math.abs(P.lat - n.lat) < 1.9) n.v = Math.min(n.v, Math.max(pv, 0)); }
        if (block) n.latT = block.lat > 0 ? -2.4 : 2.4; n.lat += clamp(n.latT - n.lat, -3.2 * dt, 3.2 * dt);
        n.s += n.v * dt; if (n.s >= R.finish) { n.done = R.t; R.order.push('r'); } }
      else if (n.done) { n.v = Math.max(0, n.v - 9 * dt); n.s += n.v * dt; }
      place(n, dt); }
    if (R.done) { inp.gas = 0; inp.brake = ctx.veh().speed > 1.5 ? .7 : 0; inp.hb = true; return; }
    R.pos = 1 + npcs.filter((n) => n.kind === 'rival' && (n.done || n.s > P.s)).length;
    if (R.go) hud(R.pos + 'º / 5', fmt(R.t) + '  ·  faltam ' + (Math.max(0, R.finish - P.s) / 1000).toFixed(2).replace('.', ',') + ' km');
    if (R.go && P.s >= R.finish) { R.done = true; const pos = 1 + R.order.length, gain = [9000, 6000, 4000, 2500, 1500][pos - 1]; prog.xp += gain; ctx.saveProg(); result(pos + 'º LUGAR', 'Tempo ' + fmt(R.t) + '  ·  +' + (gain / 10).toLocaleString('pt-BR') + ' moedas', pos === 1 ? 'Vitória' : 'Corrida'); }
  }
  const fmt = (t) => { t = Math.max(0, t); return Math.floor(t / 60) + ':' + (t % 60).toFixed(2).padStart(5, '0'); };
  function result(title, sub, tag) { $('rTag').textContent = tag; $('rTitulo').textContent = title; $('rSub').textContent = sub; $('result').classList.add('open'); }

  // ---------------------------------------------------------- vida real
  async function startVida() {
    if (OW) return startVidaOpen();
    await proto(); const V = M.vida = { heat: 0, wanted: false, cop: null, lost: 0, held: 0, hitT: 0, fines: 0 }, per = clamp(Math.round(LEN / 300), 4, 9);
    for (let d = 0; d < 2; d++) for (let i = 0; i < per; i++) { const dir = d ? -1 : 1, s = (i + (d ? .5 : 0)) * LEN / per; if (Math.abs(wrap(s - S[8].s)) < 40) continue; addNpc({ kind: 'transito', dir, s, lat: dir * 2.3, v: 17, skill: .8 + ((i * 37 + d * 11) % 10) / 40, color: COLORS[(i * 2 + d * 3 + 2) % COLORS.length] }); }
    $('limite').style.display = 'grid'; hud('VIDA REAL', 'Limite de 80 km/h');
  }
  function updateVida(dt) {
    const V = M.vida; if (!V) return; if (OW) return vidaOpen(dt, V); const P = playerS(), veh = ctx.veh(), kmh = veh.speed * 3.6; V.hitT = Math.max(0, V.hitT - dt);
    for (const n of npcs) { if (n.kind !== 'transito') continue;
      let vt = Math.min(19.5 * n.skill, curveSpeed(n.s, n.dir, 4.5));
      for (const o of npcs) { const ds = wrap(o.s - n.s) * n.dir; if (o !== n && o.dir === n.dir && ds > 0 && ds < 16) vt = Math.min(vt, o.v * (ds / 16)); }
      const dp = wrap(P.s - n.s) * n.dir; if (dp > 0 && dp < 18 && Math.abs(P.lat - n.lat) < 1.9) vt = Math.min(vt, Math.max(0, (dp - 6) / 12) * 19);
      n.v += clamp(vt - n.v, -16 * dt, 3.5 * dt); n.s += n.v * n.dir * dt;
      n.s = ((n.s % LEN) + LEN) % LEN;
      place(n, dt);
      if (V.hitT <= 0 && Math.hypot(P.x - n.x, P.z - n.z) < 2.7 && Math.abs(veh.speed - n.v) > 3) { V.hitT = 2; V.heat += .6; ctx.toast('Batida no trânsito', 2); } }
    // excesso de velocidade esquenta; andar na linha esfria
    if (kmh > 84) V.heat += dt * (kmh > 130 ? .5 : .1 + (kmh - 84) * .008); else if (!V.wanted) V.heat = Math.max(0, V.heat - dt * .08);
    $('limite').classList.toggle('acima', kmh > 82);
    if (!V.wanted && V.heat >= 1) { V.wanted = true; V.lost = 0; const dir = playerDir() || 1; V.pd = dir; V.cop = addNpc({ kind: 'policia', color: '#f2f2ee', dir, s: P.s - dir * 80, lat: dir * 2.3, v: Math.max(10, veh.speed * .8) }); ctx.toast('Polícia atrás de você', 2.5); ctx.siren(true); }
    if (V.wanted && V.cop) { const c = V.cop, pd = playerDir(); if (pd && veh.speed > 3) V.pd = pd; const dirP = V.pd || 1;
      // a viatura persegue por trás e nunca passa à frente: o alvo dela é um ponto 9 m atrás do jogador
      const gap = wrap(P.s - dirP * 9 - c.s) * dirP, ad = Math.abs(wrap(P.s - c.s)); c.dir = dirP;
      const vt = gap > 0 ? Math.min(50, veh.speed + gap * .9, curveSpeed(c.s, c.dir, 14)) : 0; c.v += clamp(vt - c.v, -30 * dt, 9 * dt); c.s += Math.min(c.v * dt, Math.max(0, gap)) * dirP;
      c.lat = lerp(c.lat, clamp(P.lat, -3.6, 3.6), 1 - Math.exp(-(ad < 30 ? 2 : .6) * dt)); place(c, dt);
      const on = Math.floor(M.t * 5) % 2; c.lights[0].color.setRGB(on ? 6 : .3, .05, .05); c.lights[1].color.setRGB(.05, .1, on ? .3 : 6);
      V.held = ad < 16 && veh.speed < 3 ? V.held + dt : 0; V.lost = ad > 150 ? V.lost + dt : 0;
      hud('PROCURADO', 'Polícia a ' + Math.round(ad) + ' m');
      if (V.held > 1.4) { const fine = Math.min(prog.xp, 4000); prog.xp -= fine; ctx.saveProg(); V.fines++; endChase(V); ctx.toast('Multado: ' + Math.round(fine / 10).toLocaleString('pt-BR') + ' moedas', 3.5); }
      else if (V.lost > 5) { prog.xp += 2500; ctx.saveProg(); endChase(V); ctx.toast('Você despistou a polícia: +250 moedas', 3.5); } }
    else hud('VIDA REAL', kmh > 82 ? 'Acima do limite' : 'Limite de 80 km/h');
  }
  // sentido do jogador no circuito: pela velocidade quando anda, pela frente do carro quando está parado (parado, a velocidade é só ruído)
  function playerDir() { const v = ctx.veh(), t = v.body.linvel(), q = v.body.rotation(), L = playerS(), s = sample(L.s), slow = Math.hypot(t.x, t.z) < 3, dx = slow ? -2 * (q.x * q.z + q.w * q.y) : t.x, dz = slow ? -(1 - 2 * (q.x * q.x + q.y * q.y)) : t.z; return Math.sign(dx * s.tx + dz * s.tz); }

  // ---------------------------------------------------------- mundo aberto: trânsito e polícia andam pela malha de ruas, não por um circuito
  const OW = ctx.open, aDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  function eAt(e, s) { s = clamp(s, 0, e.L); let i = 1; while (i < e.n3 - 1 && e.cum[i] < s) i++; const a = (i - 1) * 3, b = i * 3, l = (e.cum[i] - e.cum[i - 1]) || 1, t = (s - e.cum[i - 1]) / l, dx = e.p[b] - e.p[a], dz = e.p[b + 1] - e.p[a + 1], h = Math.hypot(dx, dz) || 1; return { x: e.p[a] + dx * t, z: e.p[a + 1] + dz * t, y: e.p[a + 2] + (e.p[b + 2] - e.p[a + 2]) * t, tx: dx / h, tz: dz / h }; }
  // faixa: sempre à direita do sentido em que o carro anda; em mão única, uma das faixas da pista
  const laneOff = (e, n) => { if (!e.ow) return Math.max(1.5, e.w * .5); const lw = (2 * e.w - .84) / e.ln; return -e.w + .42 + ((n.lane % e.ln) + .5) * lw; };
  function gAdvance(n, dist) { let e = OW.edges[n.e], guard = 0; n.s += dist * n.dir;
    while ((n.s > e.L || n.s < 0) && guard++ < 6) { const node = n.dir > 0 ? e.b : e.a, over = n.dir > 0 ? n.s - e.L : -n.s; let nx = null;
      if (n.path && n.path.length) { const q = n.path.shift(), k = q >= 0 ? q : -q - 1, ek = OW.edges[k]; if ((q >= 0 ? ek.a : ek.b) === node) nx = [0, k, q >= 0 ? 1 : -1]; else n.path = null; }
      if (!nx) { let opts = OW.adj[node].filter((o) => o[1] !== n.e && (OW.edges[o[1]].c !== 4 || e.c === 4)); if (!opts.length) opts = OW.adj[node].filter((o) => o[1] !== n.e); if (!opts.length) opts = OW.adj[node]; if (!opts.length) { n.dead = true; n.s = clamp(n.s, 0, e.L); return; } nx = opts[Math.floor(Math.random() * opts.length)]; }
      n.e = nx[1]; n.dir = nx[2]; e = OW.edges[n.e]; n.s = n.dir > 0 ? Math.min(over, e.L) : Math.max(0, e.L - over); } }
  function put(n, x, y, z, yaw, dt, hard) { const k = hard || n.x === undefined ? 1 : Math.min(1, 12 * dt); n.x = n.x === undefined ? x : n.x + (x - n.x) * k; n.z = n.z === undefined ? z : n.z + (z - n.z) * k; n.y = y; n.yaw = n.yaw === undefined ? yaw : n.yaw + aDiff(yaw, n.yaw) * Math.min(1, 7 * dt);
    n.obj.position.set(n.x, n.y, n.z); n.obj.rotation.y = n.yaw; n.ang -= n.v * dt / .34; for (const w of n.spins) w.rotation.x = n.ang;
    if (n.body) { n.body.setNextKinematicTranslation({ x: n.x, y: n.y, z: n.z }); n.body.setNextKinematicRotation({ x: 0, y: Math.sin(n.yaw / 2), z: 0, w: Math.cos(n.yaw / 2) }); } }
  function gPlace(n, dt) { const e = OW.edges[n.e], p = eAt(e, n.s), Tx = p.tx * n.dir, Tz = p.tz * n.dir, lo = laneOff(e, n); n.off = n.off === undefined ? lo : lerp(n.off, lo, 1 - Math.exp(-2 * dt)); n.Tx = Tx; n.Tz = Tz; put(n, p.x - Tz * n.off, p.y, p.z + Tx * n.off, Math.atan2(-Tx, -Tz), dt); }
  const gCurve = (n, aLat) => { const e = OW.edges[n.e], a = eAt(e, n.s), b = eAt(e, n.s + n.dir * 9), c = Math.abs(aDiff(Math.atan2(b.tx, b.tz), Math.atan2(a.tx, a.tz))) / 9; return Math.sqrt(aLat / Math.max(c, .0015)); };
  function pState() { const v = ctx.veh(), t = v.body.translation(), q = v.body.rotation(); return { x: t.x, y: t.y, z: t.z, fx: -2 * (q.x * q.z + q.w * q.y), fz: -(1 - 2 * (q.x * q.x + q.y * q.y)), v: Math.abs(v.speed) }; }
  function onGraph(n, hit, dir) { n.e = hit.e; n.s = hit.s; n.dir = dir; n.x = n.z = n.yaw = n.off = undefined; n.path = null; n.dead = false; gPlace(n, 0); }
  async function startVidaOpen() { await proto(); M.vida = { heat: 0, wanted: false, cop: null, lost: 0, held: 0, hitT: 0, fines: 0, lim: 60, tick: 0, here: null, want: ctx.quality === 'baixa' ? 9 : 14 }; $('limite').style.display = 'grid'; hud('VIDA REAL', ''); }
  function spawnTraffic(P) { const a = Math.random() * 6.283, r = 130 + Math.random() * 210, hit = OW.nearest(P.x + Math.cos(a) * r, P.z + Math.sin(a) * r, 3); if (!hit || hit.d > 60 || Math.hypot(hit.x - P.x, hit.z - P.z) < 110) return;
    const n = addNpc({ kind: 'transito', s: 0, v: 9, skill: .75 + Math.random() * .3, color: COLORS[Math.floor(Math.random() * COLORS.length)] }); n.lane = Math.floor(Math.random() * 8); onGraph(n, hit, OW.edges[hit.e].ow || Math.random() < .5 ? 1 : -1); }
  function spawnCop(V, P) { let hit = null; // nasce sempre atrás do capô, fora do campo da câmera
    for (const [back, side] of [[110, 0], [80, 0], [150, 0], [95, 60], [95, -60], [55, 0]]) { const h = OW.nearest(P.x - P.fx * back + P.fz * side, P.z - P.fz * back - P.fx * side, 4); if (h && h.d < 45 && (h.x - P.x) * P.fx + (h.z - P.z) * P.fz < -28) { hit = h; break; } }
    if (!hit) return; V.wanted = true; V.lost = 0; V.held = 0; const c = V.cop = addNpc({ kind: 'policia', color: '#f2f2ee', s: 0, v: Math.max(10, P.v * .8) }); c.lane = 1; c.free = false; c.rep = 0;
    onGraph(c, hit, OW.edges[hit.e].ow || hit.tx * P.fx + hit.tz * P.fz >= 0 ? 1 : -1); ctx.toast('Polícia atrás de você', 2.5); ctx.siren(true); }
  function vidaOpen(dt, V) {
    const P = pState(), veh = ctx.veh(), kmh = P.v * 3.6; V.hitT = Math.max(0, V.hitT - dt); V.tick -= dt;
    if (V.tick <= 0) { V.tick = .35; const r = OW.nearest(P.x, P.z); V.here = r; V.lim = r && r.d < 25 ? r.ms : 60; let c = 0; for (const n of npcs) if (n.kind === 'transito') c++; if (c < V.want) spawnTraffic(P); }
    for (let i = npcs.length - 1; i >= 0; i--) { const n = npcs[i]; if (n.kind !== 'transito') continue; const dx = P.x - n.x, dz = P.z - n.z;
      if (Math.hypot(dx, dz) > 430 || n.dead) { removeNpc(n); continue; }
      const e = OW.edges[n.e], dEnd = n.dir > 0 ? e.L - n.s : n.s, node = n.dir > 0 ? e.b : e.a; n.stun = Math.max(0, (n.stun || 0) - dt);
      let vt = Math.min(e.ms / 3.6 * n.skill, gCurve(n, 4.5)); if (OW.adj[node].length > 1) vt = Math.min(vt, 6 + dEnd * .5);
      for (const o of npcs) { if (o === n || o.e !== n.e || o.dir !== n.dir) continue; const ds = (o.s - n.s) * n.dir; if (ds > 0 && ds < 15) vt = Math.min(vt, o.v * ds / 15); }
      const f = dx * n.Tx + dz * n.Tz, l = Math.abs(-dx * n.Tz + dz * n.Tx); if (f > 0 && f < 20 && l < 2) vt = Math.min(vt, Math.max(0, (f - 7) / 13) * 16); if (n.stun) vt = 0;
      n.v += clamp(vt - n.v, -18 * dt, 3.2 * dt); gAdvance(n, n.v * dt); gPlace(n, dt);
      // batida: caixa do tamanho do carro (não distância entre centros); quem apanha para, e o jogador não é arremessado
      if (V.hitT <= 0 && Math.abs(f) < 3.7 && l < 1.85 && Math.abs(P.y - n.y) < 2 && Math.abs(P.v - n.v) > 3) { V.hitT = 2; V.heat += .6; n.stun = 2.5; n.v = 0; ctx.toast('Batida no trânsito', 2); const lv = veh.body.linvel(), sp = Math.hypot(lv.x, lv.z), k = sp > P.v ? P.v / sp : 1; veh.body.setLinvel({ x: lv.x * k, y: Math.min(lv.y, 1.5), z: lv.z * k }, true); } }
    const over = kmh - V.lim; if (over > 10) V.heat += dt * Math.min(.5, .1 + over * .007); else if (!V.wanted) V.heat = Math.max(0, V.heat - dt * .08);
    $('limite').classList.toggle('acima', over > 2);
    if (!V.wanted && V.heat >= 1) spawnCop(V, P);
    if (V.wanted && V.cop) { const c = V.cop, dx = P.x - c.x, dz = P.z - c.z, d = Math.hypot(dx, dz), vt = Math.min(58, P.v + Math.max(0, d - 9) * .8 + 2); c.rep -= dt; if (c.dead) { c.dead = false; c.free = true; }
      if (d < 55 || (c.free && d < 85)) { // perto: larga a malha e vai direto, mirando um ponto 8 m atrás do jogador (nunca à frente)
        c.free = true; const tx = P.x - P.fx * 8 - c.x, tz = P.z - P.fz * 8 - c.z, td = Math.hypot(tx, tz) || 1, v2 = td < 1.5 || d < 5.8 ? 0 : Math.min(vt, td * 2.2); if (d < 5.8) c.v = 0; /* nunca entra no carro do jogador: viatura cinemática encostando levanta o carro */ c.v += clamp(v2 - c.v, -34 * dt, 10 * dt);
        const st = Math.min(c.v * dt, td), nx = c.x + tx / td * st, nz = c.z + tz / td * st, r = OW.nearest(nx, nz); put(c, nx, r && r.d < 30 ? r.y : c.y, nz, td > 2 ? Math.atan2(-tx, -tz) : c.yaw, dt, true); }
      else { if (c.free) { c.free = false; const r = OW.nearest(c.x, c.z); if (r) { const keep = [c.x, c.z, c.yaw]; onGraph(c, r, OW.edges[r.e].ow || r.tx * dx + r.tz * dz >= 0 ? 1 : -1); [c.x, c.z, c.yaw] = keep; c.rep = 0; } }
        if (c.rep <= 0) { c.rep = .8; const e = OW.edges[c.e], h = OW.nearest(P.x, P.z); if (h && h.e === c.e) { c.path = null; if (!e.ow && (h.s - c.s) * c.dir < -6) c.dir = -c.dir; } else if (h) { const eh = OW.edges[h.e], n0 = c.dir > 0 ? e.b : e.a, n1 = eh.ow || h.s < eh.L / 2 ? eh.a : eh.b; c.path = n0 === n1 ? [] : OW.path(n0, n1); } }
        c.v += clamp(Math.min(vt, gCurve(c, 14)) - c.v, -30 * dt, 10 * dt); gAdvance(c, c.v * dt); gPlace(c, dt); }
      const on = Math.floor(M.t * 5) % 2; c.lights[0].color.setRGB(on ? 6 : .3, .05, .05); c.lights[1].color.setRGB(.05, .1, on ? .3 : 6);
      V.held = d < 16 && P.v < 3 ? V.held + dt : 0; V.lost = d > 200 ? V.lost + dt : 0; hud('PROCURADO', 'Polícia a ' + Math.round(d) + ' m');
      if (V.held > 1.4) { const fine = Math.min(prog.xp, 4000); prog.xp -= fine; ctx.saveProg(); V.fines++; endChase(V); ctx.toast('Multado: ' + Math.round(fine / 10).toLocaleString('pt-BR') + ' moedas', 3.5); }
      else if (V.lost > 5) { prog.xp += 2500; ctx.saveProg(); endChase(V); ctx.toast('Você despistou a polícia: +250 moedas', 3.5); } }
    else hud('VIDA REAL', over > 2 ? 'Acima do limite de ' + V.lim + ' km/h' : 'Limite de ' + V.lim + ' km/h');
  }
  function endChase(V) { if (V.cop) removeNpc(V.cop); V.cop = null; V.wanted = false; V.heat = 0; V.held = 0; V.lost = 0; ctx.siren(false); }

  // ---------------------------------------------------------- online: canal em tempo real, só mensagens, nada fica gravado
  let sb = null;
  async function client() { if (sb) return sb; if (!window.supabase) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('../vendor/supabase.js', import.meta.url).href; s.onload = ok; s.onerror = () => no(new Error('biblioteca do online não carregou')); document.head.appendChild(s); });
    sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: false }, realtime: { params: { eventsPerSecond: 12 } } }); return sb; }
  const cleanRoom = (r) => String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'GERAL';
  async function startNet(room) {
    await proto(); const c = await client(), id = Math.random().toString(36).slice(2, 12), name = 'costarun2-' + ctx.mapa + '-' + cleanRoom(room);
    const ch = c.channel(name, { config: { broadcast: { self: false } } }), NT = M.net = { ch, id, room: cleanRoom(room), sendT: 0, ok: false };
    ch.on('broadcast', { event: 'p' }, ({ payload: p }) => { if (!p || typeof p.id !== 'string' || !Array.isArray(p.p) || p.p.length !== 7 || !p.p.every(Number.isFinite)) return; const k = p.id.slice(0, 16); let r = remotes.get(k);
      if (!r) { if (remotes.size >= 7) return; const col = /^#[0-9a-f]{6}$/i.test(p.c) ? p.c : '#888888'; r = { ...cloneCar(col), t: 0, tag: nameTag(String(p.n || 'PILOTO').slice(0, 14)), pos: new THREE.Vector3(p.p[0], p.p[1], p.p[2]), q: new THREE.Quaternion(p.p[3], p.p[4], p.p[5], p.p[6]).normalize(), v: 0 }; r.obj.position.copy(r.pos); r.obj.quaternion.copy(r.q); r.obj.add(r.tag); scene.add(r.obj); remotes.set(k, r); ctx.toast(String(p.n || 'Piloto').slice(0, 14) + ' entrou', 2.5); }
      r.t = performance.now(); r.pos.set(p.p[0], p.p[1], p.p[2]); r.q.set(p.p[3], p.p[4], p.p[5], p.p[6]).normalize(); r.v = Number.isFinite(p.v) ? p.v : 0; });
    await new Promise((ok, no) => { const to = setTimeout(() => no(new Error('tempo esgotado')), 12000); ch.subscribe((st) => { if (st === 'SUBSCRIBED') { clearTimeout(to); ok(); } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') { clearTimeout(to); no(new Error('sem conexão com o servidor')); } }); });
    NT.ok = true; hud('ONLINE · SALA ' + NT.room, 'Só você por enquanto'); ctx.toast('Você está na sala ' + NT.room + '. Mande o convite.', 4);
  }
  function nameTag(text) { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.fillStyle = 'rgba(8,9,11,.75)'; x.fillRect(0, 8, 256, 48); x.fillStyle = '#ffd400'; x.fillRect(0, 8, 8, 48); x.fillStyle = '#fff'; x.font = 'italic 900 30px "Arial Black", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text.toUpperCase(), 132, 33, 230);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true })); s.scale.set(2.4, .6, 1); s.position.y = 2.1; s.renderOrder = 5; return s; }
  function updateNet(dt) {
    const NT = M.net; if (!NT || !NT.ok) return; NT.sendT -= dt; const veh = ctx.veh();
    if (NT.sendT <= 0) { NT.sendT = .1; const t = veh.body.translation(), q = veh.body.rotation(), r = (v) => Math.round(v * 1000) / 1000; NT.ch.send({ type: 'broadcast', event: 'p', payload: { id: NT.id, n: prog.nome, c: '#' + ctx.car().paint.color.getHexString(), v: r(veh.fwd), p: [r(t.x), r(t.y), r(t.z), r(q.x), r(q.y), r(q.z), r(q.w)] } }); }
    const now = performance.now(), k = 1 - Math.exp(-12 * dt); for (const [id, r] of remotes) { if (now - r.t > 5000) { scene.remove(r.obj); r.mat.dispose(); remotes.delete(id); continue; } r.obj.position.lerp(r.pos, k); r.obj.quaternion.slerp(r.q, k); r.ang = (r.ang || 0) - r.v * dt / .34; for (const w of r.spins) w.rotation.x = r.ang; }
    hud('ONLINE · SALA ' + NT.room, remotes.size ? (remotes.size + 1) + ' pilotos na sala' : 'Só você por enquanto');
  }
  function stopNet() { const NT = M.net; M.net = null; for (const [, r] of remotes) { scene.remove(r.obj); r.mat.dispose(); } remotes.clear(); if (NT && sb) sb.removeChannel(NT.ch); }

  // ---------------------------------------------------------- ciclo
  function stop() { clearNpcs(); stopNet(); if (arch) { scene.remove(arch); arch = null; } M.race = null; if (M.vida) ctx.siren(false); M.vida = null; M.mode = 'livre'; hud(''); $('count').style.display = 'none'; $('limite').style.display = 'none'; $('result').classList.remove('open'); }
  async function start(mode, arg) { stop(); M.mode = mode; M.t = 0; if (mode === 'corrida') await startRace(); else if (mode === 'vida') await startVida(); else if (mode === 'online') await startNet(arg); }
  function update(dt, inp) { M.t += dt; if (M.race) updateRace(dt, inp); if (M.vida) updateVida(dt); if (M.net) updateNet(dt); }
  return { start, stop, update, cleanRoom, get mode() { return M.mode; }, get room() { return M.net ? M.net.room : ''; }, get state() { return M; }, npcs };
}
