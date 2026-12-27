// Costa: estrada litorânea em circuito fechado, com relevo, mar, praia, ponte, túnel e guard-rail.
// Tudo é gerado a partir de uma curva central; o jogo consulta altura e limites por aqui.
import * as THREE from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
// ruído de valor em 2D, suave, para o relevo
const h2 = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, z) { const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz); return lerp(lerp(h2(i, j), h2(i + 1, j), u), lerp(h2(i, j + 1), h2(i + 1, j + 1), u), v); }
function fbm(x, z) { let a = .5, s = 0; for (let o = 0; o < 5; o++) { s += a * noise(x, z); x = x * 2.03 + 11.7; z = z * 2.03 - 5.3; a *= .5; } return s; }

// Pontos de controle (x, z, altura). Mar a oeste, serra a leste. Sentido: sul pela costa, ponte, sobe a serra, túnel, desce.
const CTRL = [[-190, 500, 4], [-205, 220, 5], [-218, -90, 4.5], [-185, -350, 6], [-110, -525, 10], [50, -600, 11], [225, -520, 26], [335, -330, 50], [305, -90, 64], [330, 170, 60], [255, 395, 38], [95, 555, 17], [-75, 630, 7]];
export const ROAD_HALF = 5, RAIL = 5.75, STEP = 2;
const BRIDGE = [4.0, 5.05], TUNNEL = [8.12, 8.9]; // em unidades de ponto de controle

function catmull(p0, p1, p2, p3, t) { const t2 = t * t, t3 = t2 * t; return .5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); }

export function buildTrack(tex, opts = {}) {
  const n = CTRL.length, at = (u) => { const i = Math.floor(u), t = u - i, P = (k) => CTRL[((i + k) % n + n) % n]; return [0, 1, 2].map((c) => catmull(P(-1)[c], P(0)[c], P(1)[c], P(2)[c], t)); };
  // amostra a curva a cada ~2 m
  const fine = []; for (let k = 0; k <= n * 400; k++) fine.push([k / 400, ...at(k / 400)]);
  const S = []; let acc = 0, last = fine[0]; S.push({ u: 0, x: last[1], z: last[2], y: last[3] });
  for (const f of fine) { const d = Math.hypot(f[1] - last[1], f[2] - last[2]); if (d >= STEP) { S.push({ u: f[0], x: f[1], z: f[2], y: f[3] }); last = f; } }
  if (Math.hypot(S[0].x - S[S.length - 1].x, S[0].z - S[S.length - 1].z) < STEP * .6) S.pop();
  const N = S.length, inR = (u, r) => u >= r[0] && u <= r[1];
  for (let i = 0; i < N; i++) {
    const a = S[(i - 1 + N) % N], b = S[(i + 1) % N], s = S[i], l = Math.hypot(b.x - a.x, b.z - a.z);
    s.tx = (b.x - a.x) / l; s.tz = (b.z - a.z) / l; s.nx = -s.tz; s.nz = s.tx; // n aponta para a direita de quem segue a pista
    s.s = acc; acc += Math.hypot(S[(i + 1) % N].x - s.x, S[(i + 1) % N].z - s.z); s.bridge = inR(s.u, BRIDGE); s.tunnel = inR(s.u, TUNNEL);
    s.ridge = sstep(TUNNEL[0] - .02, TUNNEL[0] + .1, s.u) * sstep(TUNNEL[1] + .02, TUNNEL[1] - .1, s.u);
  }
  const length = acc;
  // grade espacial para achar a amostra mais próxima
  const CELL = 24, grid = new Map(), key = (x, z) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
  S.forEach((s, i) => { const k = key(s.x, s.z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
  function nearestIdx(x, z, reach = 1) {
    let best = -1, bd = 1e18; const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) { const l = grid.get((cx + a) * 4096 + cz + b); if (!l) continue; for (const i of l) { const d = (S[i].x - x) ** 2 + (S[i].z - z) ** 2; if (d < bd) { bd = d; best = i; } } }
    return best;
  }
  // posição relativa à pista: índice, deslocamento lateral (+ = direita), altura interpolada
  function locate(x, z, reach = 1) {
    let i = nearestIdx(x, z, reach); if (i < 0) return null;
    const s = S[i], along = (x - s.x) * s.tx + (z - s.z) * s.tz, j = along >= 0 ? (i + 1) % N : (i - 1 + N) % N, o = S[j], t = clamp(Math.abs(along) / STEP, 0, 1);
    return { i, s, lat: (x - s.x) * s.nx + (z - s.z) * s.nz, y: lerp(s.y, o.y, t), dist: Math.hypot(x - s.x, z - s.z) };
  }
  // relevo natural: mar a oeste, praia, colinas e serra a leste, com uma enseada sob a ponte
  function natural(x, z) {
    const coast = -262 + 55 * Math.sin(z / 310) + 30 * Math.sin(z / 97 + 1.3), d = x - coast;
    let h = d < 0 ? Math.max(-14, d * .07) : d * .035 + sstep(60, 520, d) * (30 + 150 * fbm(x / 420 + 3, z / 420)) + sstep(20, 200, d) * 10 * (fbm(x / 90, z / 90) - .4);
    const bay = Math.exp(-(((x + 20) / 150) ** 2 + ((z + 590) / 95) ** 2)); h = lerp(h, -9, clamp(bay * 1.6, 0, 1));
    const isl = Math.exp(-(((x + 560) / 70) ** 2 + ((z - 120) / 110) ** 2)); h += isl * 34 * (.6 + fbm(x / 60, z / 60));
    return h;
  }
  function heightAt(x, z) {
    let h = natural(x, z); const L = locate(x, z, 3); if (!L) return h;
    const s = L.s, d = L.dist;
    if (s.ridge > 0) h = Math.max(h, L.y + s.ridge * (16 + 26 * sstep(90, 0, d)) * sstep(120, 30, d) + s.ridge * 6);
    if (!s.bridge && s.ridge < .5) { const k = sstep(62, 17, d) * (1 - s.ridge * 2); h = lerp(h, L.y - .22, clamp(k, 0, 1)); }
    return h;
  }
  const group = new THREE.Group(), own = [];
  const std = (o) => { const m = new THREE.MeshStandardMaterial(o); own.push(m); return m; };

  // ---- terreno
  {
    const SIZE = 2400, SEG = 280, g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG).rotateX(-Math.PI / 2), pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
    g.computeVertexNormals();
    // o túnel é um furo no relevo: o shader descarta o que cai dentro do corredor
    const tun = S.filter((s) => s.tunnel), tp = []; for (let k = 0; k < 6; k++) { const s = tun[Math.round(k * (tun.length - 1) / 5)]; tp.push(new THREE.Vector3(s.x, s.y, s.z)); }
    const m = std({ roughness: .95, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { tSand: { value: tex.sand }, tGrass: { value: tex.grass }, tRock: { value: tex.rock }, uTun: { value: tp }, uT: timeU });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz; vWN=normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWP; varying vec3 vWN; uniform sampler2D tSand, tGrass, tRock; uniform vec3 uTun[6]; uniform float uT;
        float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.)); }
        float hsh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x),mix(hsh(i+vec2(0,1)),hsh(i+vec2(1,1)),f.x),f.y); }`)
        .replace('#include <map_fragment>', `
        { float dt=1e9; float ty=0.; for(int k=0;k<5;k++){ float d=sdSeg(vWP.xz,uTun[k].xz,uTun[k+1].xz); if(d<dt){ dt=d; ty=uTun[k].y; } } if(dt<6.4 && vWP.y<ty+9.) discard; }
        vec3 n=normalize(vWN); float macro=vn(vWP.xz*.012)*.6+vn(vWP.xz*.05)*.4;
        vec3 sand=texture2D(tSand,vWP.xz*.16).rgb*mix(.9,1.15,macro);
        vec3 grass=mix(texture2D(tGrass,vWP.xz*.09).rgb,texture2D(tGrass,vWP.xz*.013).rgb,.5)*vec3(.62,.78,.5)*mix(.65,1.15,macro);
        vec3 bl=abs(n); bl/=bl.x+bl.y+bl.z+.001; vec3 rock=(texture2D(tRock,vWP.zy*.05).rgb*bl.x+texture2D(tRock,vWP.xz*.05).rgb*bl.y+texture2D(tRock,vWP.xy*.05).rgb*bl.z)*mix(.7,1.1,macro);
        float steep=smoothstep(.86,.68,n.y), beach=smoothstep(4.5,1.6,vWP.y+macro*2.);
        vec3 col=mix(grass,sand,beach); col=mix(col,rock,steep*(1.-beach*.6)); col=mix(col,rock*.9,smoothstep(70.,120.,vWP.y)*.5);
        // areia molhada e espuma na linha da água
        float wave=.35+.3*sin(uT*.8+vWP.z*.05+vn(vWP.xz*.08)*6.); col*=mix(1.,.55,smoothstep(wave+.9,wave,vWP.y)); col=mix(col,vec3(.9,.93,.95),smoothstep(.12,0.,abs(vWP.y-wave))*.7*step(-1.,vWP.y));
        col*=mix(.75,1.,smoothstep(-6.,0.,vWP.y)); diffuseColor.rgb=col;`);
    };
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.frustumCulled = false; group.add(mesh);
  }

  // ---- mar
  const timeU = { value: 0 };
  {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), im = x.createImageData(256, 256), H = (a, b) => { let s = 0, f = 1, w = .5; for (let o = 0; o < 4; o++) { const X = a * f / 256 * 8, Z = b * f / 256 * 8, i = Math.floor(X), j = Math.floor(Z), fx = X - i, fz = Z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz), P = 8 * f, q = (p, r) => h2(((p % P) + P) % P, ((r % P) + P) % P + o * 17); s += w * lerp(lerp(q(i, j), q(i + 1, j), u), lerp(q(i, j + 1), q(i + 1, j + 1), u), v); f *= 2; w *= .5; } return s; };
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const dx = (H(i + 1, j) - H(i - 1, j)) * 9, dz = (H(i, j + 1) - H(i, j - 1)) * 9, l = Math.hypot(dx, dz, 1), k = (j * 256 + i) * 4; im.data[k] = (-dx / l * .5 + .5) * 255; im.data[k + 1] = (-dz / l * .5 + .5) * 255; im.data[k + 2] = (1 / l * .5 + .5) * 255; im.data[k + 3] = 255; }
    x.putImageData(im, 0, 0); const nt = new THREE.CanvasTexture(c); nt.wrapS = nt.wrapT = THREE.RepeatWrapping; own.push(nt);
    const m = std({ color: 0x0b3a4a, roughness: .08, metalness: 0, normalMap: nt, normalScale: new THREE.Vector2(.55, .55), envMapIntensity: 1.25 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uT = timeU;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uT;')
        .replace('#include <normal_fragment_maps>', `{ vec3 a=texture2D(normalMap,vWP.xz*.035+vec2(uT*.018,uT*.011)).xyz*2.-1., b=texture2D(normalMap,vWP.xz*.011-vec2(uT*.009,-uT*.006)).xyz*2.-1., c=texture2D(normalMap,vWP.xz*.13+vec2(-uT*.03,uT*.02)).xyz*2.-1.; vec3 nn=normalize(vec3((a.xy+b.xy*1.3+c.xy*.5)*normalScale.x,1.)); normal=normalize((viewMatrix*vec4(nn.x,nn.z,-nn.y,0.)).xyz); }`);
    };
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), m); sea.position.y = .25; sea.frustumCulled = false; group.add(sea);
  }

  // ---- estrada: faixa com acostamento, linhas pintadas no shader
  const WIDE = 8.2;
  {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) { const s = S[i % N], v = (i === N ? length : s.s) / 9; for (const [o, u] of [[-WIDE, -WIDE], [WIDE, WIDE]]) { pos.push(s.x + s.nx * o, s.y + (Math.abs(o) > ROAD_HALF && !s.bridge ? -.05 : 0), s.z + s.nz * o); uv.push(u, v); } }
    for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = std({ roughness: .86, metalness: 0, normalMap: tex.asphaltN, normalScale: new THREE.Vector2(.8, .8), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { tAsp: { value: tex.asphalt }, tGrav: { value: tex.gravel } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRU; varying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRU=uv; vWP=(modelMatrix*vec4(position,1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vRU; varying vec3 vWP; uniform sampler2D tAsp, tGrav;
        float hsh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x),mix(hsh(i+vec2(0,1)),hsh(i+vec2(1,1)),f.x),f.y); }`)
        .replace('#include <map_fragment>', `
        { float x=vRU.x, ax=abs(x), s=vRU.y*9.; float wear=vn(vec2(x*1.3,s*.25))*.6+vn(vec2(x*6.,s*2.))*.4;
          vec3 asp=texture2D(tAsp,vWP.xz*.2).rgb*.82*mix(.85,1.12,vn(vWP.xz*.04)); asp*=1.-.16*smoothstep(.9,.2,abs(ax-2.4)); // trilha de pneu mais escura
          float edge=smoothstep(.09,.05,abs(ax-${(ROAD_HALF - .35).toFixed(2)})), cen=smoothstep(.07,.035,abs(ax-.16)), paint=smoothstep(.25,.6,wear);
          asp=mix(asp,vec3(.72,.72,.68),edge*paint*.85); asp=mix(asp,vec3(.72,.52,.08),cen*paint*.85);
          vec3 grav=texture2D(tGrav,vWP.xz*.3).rgb; grav=mix(vec3(dot(grav,vec3(.33))),grav,.35)*.62; float sh=smoothstep(${(ROAD_HALF - .15).toFixed(2)},${(ROAD_HALF + .25).toFixed(2)},ax+vn(vec2(s*.6,x))*.35);
          diffuseColor.rgb=mix(asp,grav,sh); }`);
    };
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.frustumCulled = false; group.add(mesh);
  }

  // ---- guard-rail (perfil contínuo com postes), mureta na ponte
  {
    const rail = { pos: [], idx: [] }, wall = { pos: [], idx: [] }, posts = [];
    const strip = (o, a, b, pa, pb) => { const k = o.pos.length / 3; o.pos.push(...pa, ...pb); if (a) o.idx.push(k - 2, k - 1, k, k - 1, k + 1, k); };
    for (const side of [-1, 1]) {
      let run = 0, runW = 0;
      for (let i = 0; i <= N; i++) {
        const s = S[i % N], x = s.x + s.nx * side * (RAIL + .15), z = s.z + s.nz * side * (RAIL + .15);
        if (s.tunnel) { run = runW = 0; continue; }
        if (s.bridge) { run = 0; const xi = s.x + s.nx * side * RAIL, zi = s.z + s.nz * side * RAIL, xo = s.x + s.nx * side * (RAIL + .5), zo = s.z + s.nz * side * (RAIL + .5);
          for (const [pa, pb] of [[[xi, s.y, zi], [xi, s.y + .95, zi]], [[xi, s.y + .95, zi], [xo, s.y + .95, zo]], [[xo, s.y + .95, zo], [xo, s.y - 1.3, zo]]]) { const k = wall.pos.length / 3; wall.pos.push(...pa, ...pb); if (runW) { const p = k - 6; wall.idx.push(p, p + 1, k, p + 1, k + 1, k); } }
          runW = 1; continue; }
        runW = 0;
        // perfil em W: três faixas inclinadas
        const P = [[0, .46], [.07, .56], [0, .66], [.07, .76], [0, .86]].map(([o, y]) => [x - s.nx * side * o, s.y + y, z - s.nz * side * o]);
        for (let q = 0; q < 4; q++) { const k = rail.pos.length / 3; rail.pos.push(...P[q], ...P[q + 1]); if (run) { const p = k - 8; rail.idx.push(p, p + 1, k, p + 1, k + 1, k); } }
        run = 1; if (i % 2 === 0) posts.push([x + s.nx * side * .08, s.y + .4, z + s.nz * side * .08, Math.atan2(s.tx, s.tz)]);
      }
    }
    const mk = (o, mat, cast) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3)); g.setIndex(o.idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; group.add(m); };
    mk(rail, std({ color: 0xb9bec4, roughness: .42, metalness: .9, side: THREE.DoubleSide }), true);
    mk(wall, std({ map: tex.wall, color: 0xc8c4bc, roughness: .9, side: THREE.DoubleSide }), true);
    const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(.1, .9, .14), std({ color: 0x8e9398, roughness: .5, metalness: .85 }), posts.length), d = new THREE.Object3D();
    posts.forEach((p, i) => { d.position.set(p[0], p[1], p[2]); d.rotation.y = p[3]; d.updateMatrix(); pm.setMatrixAt(i, d.matrix); }); pm.frustumCulled = false; group.add(pm);
  }

  // ---- ponte: tabuleiro e pilares
  {
    const br = S.filter((s) => s.bridge), pos = [], idx = [], conc = std({ map: tex.wall, color: 0xbab6ae, roughness: .92 });
    br.forEach((s, i) => { for (const o of [-RAIL - .5, RAIL + .5]) pos.push(s.x + s.nx * o, s.y - 1.3, s.z + s.nz * o); if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const deck = new THREE.Mesh(g, conc); deck.frustumCulled = false; group.add(deck);
    const list = br.filter((s, i) => i % 18 === 9), pm = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 1, 7), conc, list.length), d = new THREE.Object3D();
    list.forEach((s, i) => { const base = Math.min(natural(s.x, s.z), -2) - 2, h = s.y - 1.3 - base; d.position.set(s.x, base + h / 2, s.z); d.scale.set(1, h, 1); d.rotation.y = Math.atan2(s.tx, s.tz) + Math.PI / 2; d.updateMatrix(); pm.setMatrixAt(i, d.matrix); }); pm.castShadow = true; pm.frustumCulled = false; group.add(pm);
  }

  // ---- túnel: arco de concreto, portais e luminárias
  const lamps = [];
  {
    const tun = S.filter((s) => s.tunnel), pos = [], uv = [], idx = [], SEGS = 12, HW = RAIL + .35, HH = 6.3;
    tun.forEach((s, i) => { for (let k = 0; k <= SEGS; k++) { const a = Math.PI * k / SEGS, o = -Math.cos(a) * HW, y = Math.sin(a) * HH * (.75 + .25 * Math.sin(a)); pos.push(s.x + s.nx * o, s.y - .05 + y, s.z + s.nz * o); uv.push(k / SEGS * 3, s.s / 6); } if (i) for (let k = 0; k < SEGS; k++) { const a = (i - 1) * (SEGS + 1) + k, b = a + SEGS + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const tube = new THREE.Mesh(g, std({ map: tex.wall, color: 0x8d8a84, roughness: .95, side: THREE.DoubleSide, emissive: 0xffb070, emissiveMap: tex.wall, emissiveIntensity: .16 })); tube.castShadow = true; tube.receiveShadow = true; tube.frustumCulled = false; group.add(tube);
    const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 4.6, 2.6) }); own.push(lamp);
    const ls = tun.filter((s, i) => i % 7 === 3), lm = new THREE.InstancedMesh(new THREE.BoxGeometry(.35, .08, 1.6), lamp, ls.length * 2), d = new THREE.Object3D();
    ls.forEach((s, i) => { [-1, 1].forEach((sd, q) => { d.position.set(s.x + s.nx * sd * 3.6, s.y + 5.35, s.z + s.nz * sd * 3.6); d.rotation.y = Math.atan2(s.tx, s.tz); d.updateMatrix(); lm.setMatrixAt(i * 2 + q, d.matrix); }); lamps.push(s); }); lm.frustumCulled = false; group.add(lm);
    // portais: parede de concreto com o arco recortado
    const sh = new THREE.Shape(); sh.moveTo(-13, -1); sh.lineTo(13, -1); sh.lineTo(13, 10.5); sh.lineTo(-13, 10.5); sh.lineTo(-13, -1);
    const hole = new THREE.Path(); hole.moveTo(-HW, -1); for (let k = 0; k <= 16; k++) { const a = Math.PI * k / 16; hole.lineTo(-Math.cos(a) * HW, Math.sin(a) * HH * (.75 + .25 * Math.sin(a))); } hole.lineTo(HW, -1); hole.lineTo(-HW, -1); sh.holes.push(hole);
    const pg = new THREE.ExtrudeGeometry(sh, { depth: 1.6, bevelEnabled: false }), pmat = std({ map: tex.wall, color: 0xa9a59d, roughness: .93 });
    for (const [s, dir] of [[tun[0], 1], [tun[tun.length - 1], -1]]) { const m = new THREE.Mesh(pg, pmat); m.position.set(s.x - s.tx * dir * .8, s.y, s.z - s.tz * dir * .8); m.rotation.y = Math.atan2(s.tx, s.tz) + (dir > 0 ? 0 : Math.PI); m.castShadow = true; m.receiveShadow = true; group.add(m); }
  }

  // ---- palmeiras ao longo da costa: tronco curvo e folhas em cartão com recorte
  {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
    for (let i = 0; i < 46; i++) { const t = i / 45, px = 8 + t * 244, len = 30 * Math.sin(Math.PI * (.12 + t * .86)) ** .7; for (const sgn of [-1, 1]) { x.strokeStyle = `rgb(${52 + (i * 37 % 28)},${92 + (i * 53 % 40)},${30 + (i * 17 % 18)})`; x.lineWidth = 3.4; x.beginPath(); x.moveTo(px, 32); x.quadraticCurveTo(px + 7, 32 + sgn * len * .5, px + 13, 32 + sgn * len); x.stroke(); } }
    x.strokeStyle = '#6a6a34'; x.lineWidth = 2.2; x.beginPath(); x.moveTo(0, 32); x.lineTo(256, 32); x.stroke();
    const ft = new THREE.CanvasTexture(c); ft.colorSpace = THREE.SRGBColorSpace; ft.anisotropy = 4; own.push(ft);
    const fp = [], fu = [], fi = [], FR = 13;
    for (let f = 0; f < FR; f++) { const yaw = f / FR * Math.PI * 2 + (f % 2) * .25, droop = .5 + (f % 3) * .28, L = 3.6 + (f % 4) * .25, base = fp.length / 3; for (let k = 0; k <= 6; k++) { const t = k / 6, r = t * L, y = Math.sin(t * 1.5) * 1.0 * (1.2 - droop) - t * t * L * .42 * droop, cx = Math.sin(yaw), cz = Math.cos(yaw); for (const w of [-1, 1]) { fp.push(cx * r + cz * w * .62, y, cz * r - cx * w * .62); fu.push(t, w * .5 + .5); } if (k) { const a = base + (k - 1) * 2; fi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(fu, 2)); fg.setIndex(fi); fg.computeVertexNormals();
    const tg = new THREE.CylinderGeometry(.16, .26, 1, 7, 6, true).translate(0, .5, 0); { const p = tg.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + y * y * .9); } tg.computeVertexNormals(); }
    const spots = []; for (let i = 0; i < N; i += 9) { const s = S[i]; if (s.bridge || s.tunnel || s.y > 14) continue; for (const side of [-1, 1]) { if (h2(i, side) < .45) continue; const o = side * (11 + h2(i, 3) * 16), x2 = s.x + s.nx * o, z2 = s.z + s.nz * o, y = heightAt(x2, z2); if (y < 1.2) continue; spots.push([x2, y - .2, z2, 6 + h2(i, 7) * 4.5, h2(i, 9) * 6.28]); } }
    const fm = std({ map: ft, alphaTest: .4, side: THREE.DoubleSide, roughness: .7 }), tm = std({ color: 0x6b5a48, roughness: 1 });
    const fI = new THREE.InstancedMesh(fg, fm, spots.length), tI = new THREE.InstancedMesh(tg, tm, spots.length), d = new THREE.Object3D();
    spots.forEach((p, i) => { d.position.set(p[0], p[1], p[2]); d.rotation.set(0, p[4], 0); d.scale.set(1, p[3], 1); d.updateMatrix(); tI.setMatrixAt(i, d.matrix); const lean = p[3] * .9; d.position.set(p[0] + Math.cos(p[4]) * lean, p[1] + p[3], p[2] - Math.sin(p[4]) * lean); d.scale.setScalar(1.05); d.updateMatrix(); fI.setMatrixAt(i, d.matrix); });
    for (const m of [fI, tI]) { m.castShadow = true; m.frustumCulled = false; group.add(m); }
  }

  const start = (back = 0, side = 0) => { const s = S[((40 - Math.round(back / STEP)) % N + N) % N]; return { x: s.x + s.nx * side, z: s.z + s.nz * side, yaw: Math.atan2(-s.tx, -s.tz) }; };
  const route = []; for (let i = 40; i < N + 40; i += 56) { const s = S[i % N]; route.push([s.x, s.z]); } route.push([S[40].x, S[40].z]);
  return {
    group, S, N, length, locate, heightAt, start, route, lamps,
    roadY(x, z) { const L = locate(x, z, 2); return L && Math.abs(L.lat) < WIDE + 4 ? L.y : heightAt(x, z); },
    // mantém o carro entre os guard-rails; devolve a normal da batida
    collide(o, rad) { const L = locate(o.x, o.z, 2); if (!L) return null; const lim = RAIL - rad * .9, s = L.s; if (Math.abs(L.lat) <= lim) return null; const sg = Math.sign(L.lat), push = Math.abs(L.lat) - lim; o.x -= s.nx * sg * push; o.z -= s.nz * sg * push; return [-s.nx * sg, -s.nz * sg]; },
    inTunnel(x, z) { const L = locate(x, z, 1); return L ? L.s.ridge : 0; },
    update(t) { timeU.value = t; },
    dispose() { group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); own.forEach((m) => m.dispose()); },
  };
}
