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
    if (o.solid !== false) { n.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()); world.createCollider(RAPIER.ColliderDesc.cuboid(.9, .6, 2.25).setTranslation(0, .7, 0).setFriction(.3), n.body); }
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
    await proto(); const V = M.vida = { heat: 0, wanted: false, cop: null, lost: 0, held: 0, hitT: 0, fines: 0 }, per = clamp(Math.round(LEN / 300), 4, 9);
    for (let d = 0; d < 2; d++) for (let i = 0; i < per; i++) { const dir = d ? -1 : 1, s = (i + (d ? .5 : 0)) * LEN / per; if (Math.abs(wrap(s - S[8].s)) < 40) continue; addNpc({ kind: 'transito', dir, s, lat: dir * 2.3, v: 17, skill: .8 + ((i * 37 + d * 11) % 10) / 40, color: COLORS[(i * 2 + d * 3 + 2) % COLORS.length] }); }
    $('limite').style.display = 'grid'; hud('VIDA REAL', 'Limite de 80 km/h');
  }
  function updateVida(dt) {
    const V = M.vida; if (!V) return; const P = playerS(), veh = ctx.veh(), kmh = veh.speed * 3.6; V.hitT = Math.max(0, V.hitT - dt);
    for (const n of npcs) { if (n.kind !== 'transito') continue;
      let vt = Math.min(19.5 * n.skill, curveSpeed(n.s, n.dir, 4.5));
      for (const o of npcs) { const ds = wrap(o.s - n.s) * n.dir; if (o !== n && o.dir === n.dir && ds > 0 && ds < 16) vt = Math.min(vt, o.v * (ds / 16)); }
      const dp = wrap(P.s - n.s) * n.dir; if (dp > 0 && dp < 18 && Math.abs(P.lat - n.lat) < 1.9) vt = Math.min(vt, Math.max(0, (dp - 6) / 12) * 19);
      n.v += clamp(vt - n.v, -16 * dt, 3.5 * dt); n.s += n.v * n.dir * dt;
      n.s = ((n.s % LEN) + LEN) % LEN;
      place(n, dt);
      if (V.hitT <= 0 && Math.hypot(P.x - n.x, P.z - n.z) < 2.7 && Math.abs(veh.speed - n.v) > 3) { V.hitT = 2; V.heat += .6; ctx.toast('Batida no trânsito', 2); } }
    // excesso de velocidade esquenta; andar na linha esfria
    if (kmh > 92) V.heat += dt * (kmh > 130 ? .5 : .28); else if (!V.wanted) V.heat = Math.max(0, V.heat - dt * .08);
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
      if (V.held > 1.4) { const fine = Math.min(prog.xp, 4000); prog.xp -= fine; ctx.saveProg(); V.fines++; endChase(V); ctx.toast('Multado: ' + (fine / 10).toLocaleString('pt-BR') + ' moedas', 3.5); }
      else if (V.lost > 5) { prog.xp += 2500; ctx.saveProg(); endChase(V); ctx.toast('Você despistou a polícia: +250 moedas', 3.5); } }
    else hud('VIDA REAL', kmh > 82 ? 'Acima do limite' : 'Limite de 80 km/h');
  }
  function playerDir() { const t = ctx.veh().body.linvel(), L = playerS(), s = sample(L.s); return Math.sign(t.x * s.tx + t.z * s.tz); }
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
