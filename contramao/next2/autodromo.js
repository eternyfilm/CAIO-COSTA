// Autódromo Costa Run: traçado original (não copia nenhum circuito real) e cenário de autódromo gerado em código.
// O traçado sai de um polígono com raios nos cantos; main.js usa os pontos como a rota do mapa, igual aos outros circuitos.
// Tudo que é cenário vai em poucas malhas juntadas por material (asfalto, pintura, brita, sólidos, placas, assentos, vidro, tela) e em instâncias (pneus, postes).

const Y0 = 6, HT = 7; // altura do terreno plano e meia largura do asfalto (14 m de pista)
// vértices [x, z, raio]: o primeiro é o ponto de largada, no meio da reta dos boxes (raio 0 = só passa por ali)
const VERT = [
  [100, 200, 0],
  [690, 200, 70],    // curva 1: freada forte no fim da reta
  [630, 20, 220],    // curva 2: rápida, de pé embaixo
  [650, -180, 55],   // curva 3
  [380, -180, 90],   // curvas 4 e 5: o S
  [270, -110, 90],
  [150, -110, 45],   // curva 6
  [100, 80, 45],     // curva 7
  [-250, 80, 60],    // curva 8
  [-250, -150, 35],  // curvas 9 e 10: o grampo (meia volta de 35 m de raio)
  [-320, -150, 35],
  [-320, 40, 80],    // curva 11
  [-640, 40, 80],    // curvão final, 180 graus de 80 m de raio
  [-640, 200, 80],
];
function tracado(V = VERT, passo = 8) {
  const n = V.length, out = [];
  const geo = V.map((v, i) => { const a = V[(i + n - 1) % n], c = V[(i + 1) % n], l1 = Math.hypot(v[0] - a[0], v[1] - a[1]), l2 = Math.hypot(c[0] - v[0], c[1] - v[1]), d1 = [(v[0] - a[0]) / l1, (v[1] - a[1]) / l1], d2 = [(c[0] - v[0]) / l2, (c[1] - v[1]) / l2];
    const th = Math.acos(Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1]))), T = v[2] && th > 1e-3 ? v[2] * Math.tan(th / 2) : 0;
    return { d1, d2, th, T, sg: Math.sign(d1[0] * d2[1] - d1[1] * d2[0]), p0: [v[0] - d1[0] * T, v[1] - d1[1] * T], p1: [v[0] + d2[0] * T, v[1] + d2[1] * T] }; });
  for (let i = 0; i < n; i++) { const g = geo[i], v = V[i], nx = geo[(i + 1) % n];
    if (!g.T) out.push([v[0], v[1]]);
    else { const R = v[2], cx = g.p0[0] - g.d1[1] * R * g.sg, cz = g.p0[1] + g.d1[0] * R * g.sg, a0 = Math.atan2(g.p0[1] - cz, g.p0[0] - cx), k = Math.max(3, Math.ceil(R * g.th / Math.min(passo, R * .22)));
      for (let q = 0; q <= k; q++) { const a = a0 + g.sg * g.th * q / k; out.push([cx + Math.cos(a) * R, cz + Math.sin(a) * R]); } }
    const L = Math.hypot(nx.p0[0] - g.p1[0], nx.p0[1] - g.p1[1]), m = Math.round(L / passo);
    for (let q = 1; q < m; q++) out.push([g.p1[0] + (nx.p0[0] - g.p1[0]) * q / m, g.p1[1] + (nx.p0[1] - g.p1[1]) * q / m]); }
  return out.map((p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100, Y0]);
}
export const AUTODROMO = { ctrl: tracado(), Y: Y0, meia: HT };

const ASF = 0, PIT = 1, BRITA = 2, GRAMA = 3;
const MARCAS = ['COSTA RUN', 'PNEUS VENTANIA', 'ÓLEO MARESIA', 'AUTOPEÇAS FAROL ALTO', 'CAFÉ DA CURVA']; // nomes inventados: nenhuma marca real

// S: amostras da rota (a cada 2 m) já calculadas por main.js; locate: amostra mais próxima de um ponto
export function criaAutodromo({ S, N, locate, sstep, fbm, h2 }) {
  const M = N - 1, W = (i) => ((i % M) + M) % M, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
  const suave = (arr, r, vezes = 1) => { let a = arr; for (let v = 0; v < vezes; v++) { const o = new Float32Array(M); for (let i = 0; i < M; i++) { let s = 0; for (let k = -r; k <= r; k++) s += a[W(i + k)]; o[i] = s / (2 * r + 1); } a = o; } return a; };
  // curvatura com sinal: positiva = curva para a direita (o lado para onde aponta a normal nx, nz)
  let kap = new Float32Array(M); for (let i = 0; i < M; i++) { const a = S[W(i - 1)], b = S[W(i + 1)], s = S[i]; kap[i] = ((b.tx - a.tx) * s.nx + (b.tz - a.tz) * s.nz) / 4; }
  kap = suave(kap, 3); const kapL = suave(kap, 10, 2);
  // área de escape: do lado de fora de cada curva, começando antes da freada; quanto mais fechada a curva, mais larga
  const esc = (sg) => { const m = new Float32Array(M); for (let i = 0; i < M; i++) { let c = 0; for (let k = -14; k <= 45; k++) c = Math.max(c, sg * kap[W(i + k)]); m[i] = sstep(.007, .02, c) * 18; } return suave(m, 10, 2); };
  const eR = esc(-1), eL = esc(1);
  // reta dos boxes: origem na linha de largada (a corrida do jogo larga em S[8] + 30 m), eixo ao longo da reta, boxes do lado esquerdo
  const iLin = 8 + 15, O = S[iLin], sLin = O.s, al0 = (x, z) => (x - O.x) * O.tx + (z - O.z) * O.tz, lt0 = (x, z) => -((x - O.x) * O.nx + (z - O.z) * O.nz);
  const PITA = 340, PITB = 200, GAR = 150, rampa = (al) => sstep(-PITA, -PITB, al) * sstep(PITA, PITB, al), bordaPit = (al) => HT + 17 * rampa(al);
  const naReta = (i) => { const s = S[i]; return Math.abs(lt0(s.x, s.z)) < .5 && Math.abs(al0(s.x, s.z)) < PITA + 40; };
  // defensas: distância do eixo até a barreira, de cada lado
  const bR = new Float32Array(M), bL = new Float32Array(M);
  for (let i = 0; i < M; i++) { bR[i] = HT + 5 + eR[i]; bL[i] = HT + 5 + eL[i]; if (naReta(i)) { const al = al0(S[i].x, S[i].z); bL[i] = Math.max(bL[i], 12 + 40 * sstep(-PITA - 20, -PITB + 20, al) * sstep(PITA + 20, PITB - 20, al)); } }
  // nenhuma barreira pode invadir outro trecho da pista: encolhe onde o ponto ficaria mais perto de outro pedaço do traçado
  let encolhidas = 0; for (const [b, sg] of [[bR, 1], [bL, -1]]) for (let i = 0; i < M; i++) { if (sg < 0 && naReta(i)) continue; const s = S[i]; for (let k = 0; k < 8; k++) { const d = locate(s.x + s.nx * sg * b[i], s.z + s.nz * sg * b[i]).dist; if (d >= b[i] - 1.5 || b[i] <= HT + 3) break; b[i] = Math.max(HT + 3, b[i] - 2); encolhidas++; } }
  // curvas: trechos seguidos com curvatura acima do limite
  const curvas = []; { let i = 0; while (i < M && Math.abs(kap[i]) > .006) i++; for (let n = 0; n < M;) { const j = W(i + n); if (Math.abs(kap[j]) > .006) { const sg = Math.sign(kap[j]); let m = 0, ang = 0; while (m < M && sg * kap[W(j + m)] > .006) { ang += Math.abs(kap[W(j + m)]) * 2; m++; } curvas.push({ i0: j, n: m, meio: W(j + (m >> 1)), sg, ang }); n += m; } else n++; } }
  const cRet = curvas.find((c) => c.i0 > iLin) || curvas[0], cGrampo = curvas.reduce((a, c) => (c.ang > a.ang && Math.abs(kap[c.meio]) > .02 ? c : a), { ang: 0 });
  // arquibancadas: quadro com u ao longo do comprimento e v para o fundo (para longe da pista)
  const quadro = (ox, oz, ux, uz, vx, vz, y = Y0) => { const f = (u, h, v) => [ox + ux * u + vx * v, y + h, oz + uz * u + vz * v]; Object.assign(f, { ox, oz, ux, uz, vx, vz }); return f; };
  const aoLado = (i, lat) => { const s = S[W(i)], sg = Math.sign(lat); return quadro(s.x + s.nx * lat, s.z + s.nz * lat, s.tx * sg, s.tz * sg, s.nx * sg, s.nz * sg); };
  const stands = [];
  for (const u of [-100, 26, 152]) { const i = W(iLin + Math.round(u / 2)); stands.push({ F: aoLado(i, bR[i] + 5.5), comp: 120, filas: 16, cob: true }); }
  if (cRet) { const i = cRet.meio, lat = -cRet.sg * ((cRet.sg > 0 ? bL : bR)[i] + 6); stands.push({ F: aoLado(i, lat), comp: 90, filas: 12, cob: false }); }
  if (cGrampo.ang) { const i = cGrampo.meio, lat = -cGrampo.sg * ((cGrampo.sg > 0 ? bL : bR)[i] + 6); stands.push({ F: aoLado(i, lat), comp: 80, filas: 12, cob: true }); }
  const noStand = (x, z, folga = 3) => stands.some((a) => { const dx = x - a.F.ox, dz = z - a.F.oz, u = dx * a.F.ux + dz * a.F.uz, v = dx * a.F.vx + dz * a.F.vz; return Math.abs(u) < a.comp / 2 + folga && v > -folga && v < a.filas * .85 + 3 + folga; });

  // que piso há em (x, z)
  function zona(x, z) {
    const al = al0(x, z), lt = lt0(x, z);
    if (lt > HT - .5 && lt < 53 && Math.abs(al) < PITA + 5) { if (lt < bordaPit(al) + .3 && Math.abs(al) < PITA) return PIT; if (Math.abs(al) < GAR + 16 && lt < 51) return PIT; }
    const L = locate(x, z), a = Math.abs(L.lat), i = L.i % M; if (L.dist < HT + .2 && a < HT + .2) return ASF;
    const e = (L.lat > 0 ? eR : eL)[i], b = (L.lat > 0 ? bR : bL)[i]; if (e > 2.5 && L.dist > HT + 1.8 && L.dist < b - .6) return BRITA;
    return GRAMA;
  }
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const s of S) { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); z0 = Math.min(z0, s.z); z1 = Math.max(z1, s.z); }
  const A = {
    Y: Y0, meia: HT, kap, eR, eL, bR, bL, curvas, stands, zona, encolhidas, iLin,
    // terreno: plano onde está o circuito, com morros baixos em volta fechando o horizonte
    altura(x, z) { const d = Math.hypot(Math.max(0, x0 - 95 - x, x - x1 - 95), Math.max(0, z0 - 95 - z, z - z1 - 95)); return Y0 - .03 + sstep(0, 420, d) * (6 + 80 * fbm(x / 190 + 2, z / 190)) + sstep(0, 90, d) * 2.5 * (fbm(x / 30, z / 30) - .45); },
    // onde nasce a grama em volume: fora do asfalto, da brita, dos boxes e das arquibancadas
    grama(x, z) { if (zona(x, z) !== GRAMA) return 0; const L = locate(x, z); return L.dist < HT + 1.7 || noStand(x, z, 1) ? 0 : 1; },
    // o quanto o piso segura o carro: brita segura bastante, grama um pouco, asfalto nada
    arrasto(x, z) { const k = zona(x, z); return k === BRITA ? .75 : k === GRAMA ? .2 : 0; },
    montar,
  };
  return A;

  // ---------------------------------------------------------------- cenário
  async function montar({ THREE, RAPIER, world, scene, TEX, GLSL_NOISE, qual, place }) {
    const lote = () => ({ p: [], c: [], u: [], i: [] });
    const quad = (L, a, b, c, d, cor = [1, 1, 1], uv = [0, 0, 1, 1]) => { const k = L.p.length / 3; L.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]); for (let q = 0; q < 4; q++) L.c.push(cor[0], cor[1], cor[2]); L.u.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]); L.i.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    const caixa = (L, F, u0, u1, h0, h1, v0, v1, cor, semBase = true) => { const c = [F(u0, h0, v0), F(u1, h0, v0), F(u1, h1, v0), F(u0, h1, v0), F(u0, h0, v1), F(u1, h0, v1), F(u1, h1, v1), F(u0, h1, v1)];
      for (const f of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7]]) quad(L, c[f[0]], c[f[1]], c[f[2]], c[f[3]], cor); if (!semBase) quad(L, c[4], c[5], c[1], c[0], cor); };
    const malha = (L, mat, o = {}) => { if (!L.i.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(L.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(L.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(L.u, 2)); g.setIndex(L.i); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.castShadow = !!o.sombra; m.receiveShadow = true; scene.add(m); return m; };
    const std = (o) => new THREE.MeshStandardMaterial(o), D = new THREE.Object3D();
    const yawQ = (yaw) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
    // corpo sólido em caixa alinhado a um quadro (u, v): centro e meias medidas no quadro
    const solido = (F, uc, vc, hu, hv, h) => { const p = F(uc, h / 2, vc); world.createCollider(RAPIER.ColliderDesc.cuboid(hu, h / 2, hv).setTranslation(p[0], p[1], p[2]).setRotation(yawQ(Math.atan2(-F.uz, F.ux))).setFriction(.1)); };
    const FB = quadro(O.x, O.z, O.tx, O.tz, -O.nx, -O.nz); // quadro dos boxes: u = ao longo da reta, v = para dentro (esquerda)
    const FS = (i) => { const s = S[W(i)]; return quadro(s.x, s.z, s.tx, s.tz, s.nx, s.nz); }; // quadro de uma amostra: v = lateral (direita positiva)

    // ---- chão: uma caixa só com o topo na altura da pista. Asfalto, zebra, brita e grama ficam todos no mesmo nível: não há degrau nem buraco
    world.createCollider(RAPIER.ColliderDesc.cuboid((x1 - x0) / 2 + 110, .5, (z1 - z0) / 2 + 110).setTranslation((x0 + x1) / 2, Y0 - .5, (z0 + z1) / 2).setFriction(1));

    // ---- asfalto: pista, faixa dos boxes e pátio numa malha só
    { const pos = [], uv = [], cv = [], idx = [];
      for (let i = 0; i < N; i++) { const s = S[i]; for (const o of [-HT, HT]) { pos.push(s.x + s.nx * o, Y0, s.z + s.nz * o); uv.push(o, s.s); cv.push(kapL[W(i)]); } if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
      let k0 = pos.length / 3, n = 0; for (let al = -PITA; al <= PITA + .1; al += 4, n++) { const e = Math.max(HT + .02, bordaPit(al)); for (const lt of [HT, e]) { const p = FB(al, 0, lt); pos.push(p[0], p[1], p[2]); uv.push(100 + lt, al); cv.push(0); } if (n) { const a = k0 + (n - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
      k0 = pos.length / 3; for (const [al, lt] of [[-GAR - 14, 24], [GAR + 14, 24], [GAR + 14, 50], [-GAR - 14, 50]]) { const p = FB(al, 0, lt); pos.push(p[0], p[1], p[2]); uv.push(100 + lt, al); cv.push(0); } idx.push(k0, k0 + 2, k0 + 1, k0, k0 + 3, k0 + 2);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aCurv', new THREE.Float32BufferAttribute(cv, 1)); g.setIndex(idx); g.computeVertexNormals();
      const m = std({ roughness: .85, metalness: 0, normalMap: TEX.asphaltN, normalScale: new THREE.Vector2(.8, .8), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, { tAsp: { value: TEX.asphalt }, tAsp2: { value: TEX.asphalt2 } });
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCurv; varying vec2 vRU; varying vec3 vWP; varying float vCurv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRU=uv; vCurv=aCurv; vWP=(modelMatrix*vec4(position,1.)).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vRU; varying vec3 vWP; varying float vCurv; uniform sampler2D tAsp, tAsp2; float vRough;\n${GLSL_NOISE}`)
          .replace('#include <map_fragment>', `
          { float x=vRU.x, ax=abs(x), s=vRU.y, pit=step(50.,ax), big=vn(vWP.xz*.045);
            vec3 a1=texture2D(tAsp,vWP.xz*.21).rgb, a2=texture2D(tAsp,vWP.xz*.037).rgb, a3=texture2D(tAsp2,vWP.xz*.16).rgb;
            // asfalto de autódromo: liso e regular, sem remendo nem rachadura; só a variação de tom das faixas de pavimentação
            vec3 asp=mix(mix(a1,a2,.35),a3*.9,smoothstep(.45,.7,big)*.5)*.44*mix(.88,1.08,vn(vWP.xz*.05)); asp*=mix(.94,1.04,step(.5,fract(x/3.5+.5))*(1.-pit)+pit); vRough=.9;
            // linha de corrida: faixa emborrachada, mais escura e polida, que cai para o lado de dentro nas curvas
            float alvo=clamp(vCurv*230.,-4.3,4.3), lin=smoothstep(3.4,.5,abs(x-alvo))*(1.-pit); asp*=1.-.24*lin*mix(.7,1.,vn(vec2(x*2.,s*.2))); vRough-=.12*lin;
            // linhas brancas de borda
            float edge=smoothstep(.12,.07,abs(ax-${(HT - .4).toFixed(2)}))*(1.-pit); asp=mix(asp,vec3(.74),edge*.92); vRough=mix(vRough,.6,edge);
            asp=mix(asp,asp*1.25+.012,pit); diffuseColor.rgb=asp; }`)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vRough;'); };
      const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; scene.add(mesh); }

    const pint = lote(), sol = lote(), plc = lote(), ass = lote(), vid = lote(), tela = lote(), brita = lote();
    // cores em espaço linear (as de vértice não passam por conversão): por isso parecem escuras aqui
    const BRANCO = [.8, .8, .78], VERM = [.6, .03, .025], AMAR = [.8, .55, .03], CONC = [.4, .4, .385], CONC2 = [.27, .27, .265], ACO = [.085, .09, .1], CLARO = [.6, .61, .62], ESC = [.02, .02, .023];
    const hP = .014; // a pintura fica um fio acima do asfalto

    // ---- zebras vermelho e branco dos dois lados de toda curva, com um trecho antes e depois
    { const zeb = new Uint8Array(M); for (let i = 0; i < M; i++) if (Math.abs(kap[i]) > .0045) for (let k = -7; k <= 7; k++) zeb[W(i + k)] = 1;
      for (let i = 0; i < M; i++) { if (!zeb[i]) continue; const a = FS(i), b = FS(i + 1), cor = (i >> 1) % 2 ? VERM : BRANCO; for (const sg of [-1, 1]) { if (sg < 0 && naReta(i)) continue; quad(pint, a(0, hP, sg * (HT - .05)), b(0, hP, sg * (HT - .05)), b(0, hP, sg * (HT + 1.3)), a(0, hP, sg * (HT + 1.3)), cor); } } }

    // ---- linha de largada quadriculada, colchetes do grid e linhas dos boxes
    { for (let r = 0; r < 2; r++) for (let c = 0; c < 14; c++) quad(pint, FB(r - 1, hP, c - 7), FB(r, hP, c - 7), FB(r, hP, c - 6), FB(r - 1, hP, c - 6), (r + c) % 2 ? BRANCO : ESC);
      for (let k = 0; k < 8; k++) { const al = -4.5 - k * 9, v = k % 2 ? 2.4 : -2.4; quad(pint, FB(al, hP, v - 1.3), FB(al + .18, hP, v - 1.3), FB(al + .18, hP, v + 1.3), FB(al, hP, v + 1.3), BRANCO); for (const sd of [-1.3, 1.12]) quad(pint, FB(al - 1.6, hP, v + sd), FB(al, hP, v + sd), FB(al, hP, v + sd + .18), FB(al - 1.6, hP, v + sd + .18), BRANCO); }
      for (let al = -PITB; al < PITB; al += 4) { quad(pint, FB(al, hP, 11.9), FB(al + 4, hP, 11.9), FB(al + 4, hP, 12.08), FB(al, hP, 12.08), BRANCO); if ((al / 4) % 2 === 0) quad(pint, FB(al, hP, 17.6), FB(al + 4, hP, 17.6), FB(al + 4, hP, 17.78), FB(al, hP, 17.78), AMAR); }
      for (let al = -GAR; al <= GAR + .1; al += 7.5) quad(pint, FB(al - .08, hP, 18.4), FB(al + .08, hP, 18.4), FB(al + .08, hP, 23.6), FB(al - .08, hP, 23.6), BRANCO); }

    // ---- brita nas áreas de escape
    for (const [e, b, sg] of [[eR, bR, 1], [eL, bL, -1]]) for (let i = 0; i < M; i++) { const j = W(i + 1); if (e[i] < 2.2 && e[j] < 2.2) continue; if (sg < 0 && naReta(i)) continue;
      const a = FS(i), c = FS(j), in0 = lerp(b[i] - .9, HT + 2, sstep(2.2, 6, e[i])), in1 = lerp(b[j] - .9, HT + 2, sstep(2.2, 6, e[j])), P = [a(0, .012, sg * in0), c(0, .012, sg * in1), c(0, .012, sg * (b[j] - .9)), a(0, .012, sg * (b[i] - .9))];
      const k = brita.p.length / 3; for (const p of P) { brita.p.push(p[0], p[1], p[2]); brita.c.push(1, 1, 1); brita.u.push(p[0] * .22, p[2] * .22); } brita.i.push(k, k + 1, k + 2, k, k + 2, k + 3); }

    // ---- defensa metálica contínua dos dois lados (visual) e parede lisa (física): raspar desliza, não agarra
    { const rail = { p: [], i: [] }, posts = [], PR = [[0, .3], [.07, .38], [.02, .47], [.07, .56], [0, .64], [0, .7], [.07, .78], [.02, .87], [.07, .96], [0, 1.04]];
      for (const [b, sg] of [[bR, 1], [bL, -1]]) { const wall = { v: [], i: [] };
        for (let i = 0; i < N; i++) { const s = S[i], o = b[W(i)], x = s.x + s.nx * sg * o, z = s.z + s.nz * sg * o; wall.v.push(x, Y0 - .4, z, x, Y0 + 1.6, z); if (i > 0) { const p = i * 2 - 2; sg > 0 ? wall.i.push(p, p + 1, p + 2, p + 1, p + 3, p + 2) : wall.i.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); } // a face da parede olha sempre para a pista: com as arestas internas corrigidas, a malha só segura de frente
          for (let q = 0; q < PR.length - 1; q++) { const k = rail.p.length / 3; rail.p.push(x - s.nx * sg * PR[q][0], Y0 + PR[q][1], z - s.nz * sg * PR[q][0], x - s.nx * sg * PR[q + 1][0], Y0 + PR[q + 1][1], z - s.nz * sg * PR[q + 1][0]); if (i > 0) { const p = k - (PR.length - 1) * 2; rail.i.push(p, k, p + 1, p + 1, k, k + 1); } }
          if (i % 3 === 0 && i < M) posts.push([x + s.nx * sg * .08, z + s.nz * sg * .08, Math.atan2(s.tx, s.tz)]); }
        world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(wall.v), new Uint32Array(wall.i), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setRestitution(.05)); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(rail.p, 3)); g.setIndex(rail.i); g.computeVertexNormals(); const rm = new THREE.Mesh(g, std({ color: 0x9a9fa3, roughness: .5, metalness: .65, side: THREE.DoubleSide, envMapIntensity: .7 })); rm.receiveShadow = true; scene.add(rm);
      const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(.1, 1.1, .14), std({ color: 0x858b90, roughness: .5, metalness: .8 }), posts.length); posts.forEach((p, i) => { D.position.set(p[0], Y0 + .55, p[1]); D.rotation.set(0, p[2], 0); D.scale.setScalar(1); D.updateMatrix(); pm.setMatrixAt(i, D.matrix); }); pm.frustumCulled = false; scene.add(pm); }

    // ---- barreiras de pneus na frente da defensa, do lado de fora das curvas com escape
    { const list = []; for (const [e, b, sg] of [[eR, bR, 1], [eL, bL, -1]]) for (let i = 0; i < M; i++) { if (e[i] < 7) continue; const j = W(i + 1), a = S[i], c = S[j]; const ax = a.x + a.nx * sg * (b[i] - .5), az = a.z + a.nz * sg * (b[i] - .5), cx = c.x + c.nx * sg * (b[j] - .5), cz = c.z + c.nz * sg * (b[j] - .5), n = Math.max(1, Math.round(Math.hypot(cx - ax, cz - az) / .72)); for (let q = 0; q < n; q++) list.push([lerp(ax, cx, q / n), lerp(az, cz, q / n), i * 7 + q]); }
      const c = document.createElement('canvas'); c.width = 8; c.height = 64; const x = c.getContext('2d'); for (let k = 0; k < 4; k++) { const gr = x.createLinearGradient(0, k * 16, 0, k * 16 + 16); gr.addColorStop(0, '#111'); gr.addColorStop(.5, '#fff'); gr.addColorStop(1, '#111'); x.fillStyle = gr; x.fillRect(0, k * 16, 8, 16); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(.35, .35, 1.08, qual.base === 'baixa' ? 7 : 10, 1, true), std({ map: t, roughness: .9, metalness: 0, side: THREE.DoubleSide }), list.length), col = new THREE.Color();
      list.forEach((p, i) => { D.position.set(p[0], Y0 + .54, p[1]); D.rotation.set(0, h2(p[2], 3) * 6, 0); D.scale.setScalar(1); D.updateMatrix(); im.setMatrixAt(i, D.matrix); const g4 = Math.floor(i / 6) % 4; im.setColorAt(i, g4 === 1 ? col.setRGB(.7, .7, .68) : g4 === 3 ? col.setRGB(.55, .04, .03) : col.setRGB(.05, .05, .055)); });
      im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; if (list.length) scene.add(im); }

    // ---- textura das placas: faixas de patrocínio inventadas, placas de freada, painel de luzes e números das garagens
    const AT = 1024, atlas = document.createElement('canvas'); atlas.width = atlas.height = AT; const uvA = (x, y, w, h) => [x / AT, 1 - (y + h) / AT, (x + w) / AT, 1 - y / AT];
    { const x = atlas.getContext('2d'), F = '"Arial Black", Arial, Helvetica, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      const ESQ = [['#0b0b0d', '#ffd400'], ['#c8102e', '#ffffff'], ['#0d3b8c', '#ffffff'], ['#f2f2ee', '#111111'], ['#14532d', '#f6e7b0']];
      MARCAS.forEach((nome, k) => { const [bg, fg] = ESQ[k]; x.fillStyle = bg; x.fillRect(0, k * 128, AT, 128); x.fillStyle = fg; x.font = '900 82px ' + F; x.fillText(nome, AT / 2, k * 128 + 68, AT - 90); if (k === 0) for (let i = 0; i < 4; i++) for (let j = 0; j < 8; j++) for (const sx of [6, AT - 70]) { x.fillStyle = (i + j) % 2 ? '#fff' : '#111'; x.fillRect(sx + i * 16, j * 16, 16, 16); } });
      ['300', '200', '100'].forEach((t, k) => { x.fillStyle = '#f4f4f0'; x.fillRect(k * 192, 640, 192, 128); x.strokeStyle = '#111'; x.lineWidth = 8; x.strokeRect(k * 192 + 4, 644, 184, 120); x.fillStyle = '#111'; x.font = '900 96px ' + F; x.fillText(t, k * 192 + 96, 708, 168); });
      x.fillStyle = '#0a0a0c'; x.fillRect(576, 640, 448, 128); for (let k = 0; k < 5; k++) for (const [yy, cc] of [[672, '#3a0606'], [736, '#3a0606']]) { x.fillStyle = cc; x.beginPath(); x.arc(576 + 45 + k * 89.5, yy, 22, 0, 7); x.fill(); x.strokeStyle = '#333'; x.lineWidth = 3; x.stroke(); }
      for (let k = 0; k < 40; k++) { const cx = (k % 10) * 102, cy = 768 + Math.floor(k / 10) * 64; x.fillStyle = '#16181c'; x.fillRect(cx, cy, 102, 64); x.fillStyle = '#ffd400'; x.font = '900 46px ' + F; x.fillText(String(k + 1).padStart(2, '0'), cx + 51, cy + 35, 90); } }
    const UVM = (k) => uvA(0, k * 128 + 1, AT, 126), UVF = (k) => uvA(k * 192, 640, 192, 128), UVLUZ = uvA(576, 640, 448, 128), UVN = (k) => uvA((k % 10) * 102, 768 + Math.floor(k / 10) * 64, 102, 64);
    // placa: retângulo de frente para um lado; a, b são os cantos de baixo (esquerdo e direito de quem lê)
    const placa = (a, b, h, uv) => quad(plc, a, b, [b[0], b[1] + h, b[2]], [a[0], a[1] + h, a[2]], [1, 1, 1], uv);

    // ---- placas de freada 300, 200 e 100 antes das curvas que vêm depois de reta, do lado de fora
    for (const c of curvas) { let reta = 0; while (reta < 160 && Math.abs(kap[W(c.i0 - 4 - reta)]) < .003) reta++; [100, 200, 300].forEach((d, k) => { if (reta * 2 < d + 20) return; const i = W(c.i0 - d / 2), sg = -c.sg, F = FS(i), v = sg * (HT + 2.6);
      placa(F(0, .9, v - .8), F(0, .9, v + .8), 1.07, UVF(2 - k)); quad(sol, F(.03, .9, v - .8), F(.03, .9, v + .8), F(.03, 1.97, v + .8), F(.03, 1.97, v - .8), ACO); for (const o of [-.6, .6]) caixa(sol, F, 0, .06, 0, .9, v + o - .03, v + o + .03, ACO); }); }

    // ---- faixas de patrocínio atrás da defensa, nas retas
    { let n = 0; for (const [e, b, sg] of [[eR, bR, 1], [eL, bL, -1]]) for (let i = 10; i < M; i += 34) { if (Math.abs(kap[i]) > .002 || e[i] > 1 || (sg < 0 && naReta(i))) continue; const F = FS(i), v = sg * (b[i] + .35), a = F(sg * 6, 1.1, v), c = F(-sg * 6, 1.1, v); placa(a, c, 1.5, UVM(n++ % MARCAS.length)); for (const o of [-5.6, 0, 5.6]) caixa(sol, F, o - .05, o + .05, 0, 1.2, v + sg * .05, v + sg * .15, ACO); } }

    // ---- arquibancadas vazias: degraus de concreto, fileiras de assentos, estrutura e cobertura
    const tSeat = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#2a2a2c'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#fff'; if (x.roundRect) { x.beginPath(); x.roundRect(5, 4, 54, 56, 9); x.fill(); } else x.fillRect(5, 4, 54, 56); x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(5, 44, 54, 6); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; })();
    const AZUL = [.04, .13, .42], AMAS = [.8, .52, .03];
    for (const [ks, a] of stands.entries()) { const F = a.F, R = a.filas, u0 = -a.comp / 2, u1 = a.comp / 2, PV = .85, PH = .45, h0 = 1.7, Dp = .25 + R * PV, topo = h0 + (R - 1) * PH;
      caixa(sol, F, u0, u1, 0, h0 + .55, 0, .25, CONC); // mureta da frente
      for (let k = 0; k * 14 + 12 <= a.comp - 2; k++) { const uc = u0 + 8 + k * 14; placa(F(uc + 6, .25, -.03), F(uc - 6, .25, -.03), 1.5, UVM((k + ks) % MARCAS.length)); }
      for (let r = 0; r < R; r++) { const v = .25 + r * PV, h = h0 + r * PH; quad(sol, F(u0, h, v), F(u1, h, v), F(u1, h, v + PV), F(u0, h, v + PV), CONC); if (r) quad(sol, F(u0, h - PH, v), F(u1, h - PH, v), F(u1, h, v), F(u0, h, v), CONC2);
        for (const u of [u0, u1]) quad(sol, F(u, 0, v), F(u, 0, v + PV), F(u, h, v + PV), F(u, h, v), CONC2); // fechamento lateral
        // assentos em blocos de 9 m, com corredor de escada entre eles
        for (let b = 0, ub = u0 + 1.2; ub + 9 <= u1 - 1; b++, ub += 10.4) { const cor = (b + (r >> 2)) % 3 === 0 ? AMAS : AZUL, rep = 18;
          quad(ass, F(ub + 9, h + .06, v + .62), F(ub, h + .06, v + .62), F(ub, h + .52, v + .66), F(ub + 9, h + .52, v + .66), cor, [0, 0, rep, 1]); quad(ass, F(ub + 9, h + .4, v + .24), F(ub, h + .4, v + .24), F(ub, h + .4, v + .62), F(ub + 9, h + .4, v + .62), cor, [0, 0, rep, 1]); } }
      caixa(sol, F, u0, u1, 0, topo + 1.3, Dp, Dp + .25, CONC2); // parede do fundo
      for (let ub = u0 + 10.5; ub < u1 - 2; ub += 10.4) for (let r = 0; r < R; r++) { const v = .25 + r * PV, h = h0 + r * PH; quad(pint, F(ub - 1.1, h + .01, v + PV - .1), F(ub + .1, h + .01, v + PV - .1), F(ub + .1, h + .01, v + PV), F(ub - 1.1, h + .01, v + PV), AMAR); } // faixa amarela no degrau das escadas
      if (a.cob) { const Hc = topo + 5.2, vf = Dp * .12, hf = Hc + 1.6; // cobertura em balanço: pilares no fundo, vigas inclinadas e telha clara
        for (let k = 0, n = Math.round(a.comp / 10); k <= n; k++) { const u = u0 + .3 + k * (a.comp - .6) / n; caixa(sol, F, u - .22, u + .22, 0, Hc, Dp + .25, Dp + .7, ACO);
          quad(sol, F(u, Hc - 1.5, Dp + .5), F(u, hf - .35, vf + .4), F(u, hf - .1, vf + .4), F(u, Hc - .1, Dp + .5), ACO); quad(sol, F(u, topo + 1.2, Dp + .5), F(u, Hc - 1.5, Dp + .5), F(u, Hc - .8, Dp - 4), F(u, Hc - .9, Dp - 4), ACO); }
        const c = [F(u0 - .6, Hc - .1, Dp + 1.8), F(u1 + .6, Hc - .1, Dp + 1.8), F(u1 + .6, hf, vf), F(u0 - .6, hf, vf)], d = c.map((p) => [p[0], p[1] + .22, p[2]]);
        quad(sol, c[0], c[1], c[2], c[3], [.3, .31, .33]); quad(sol, d[0], d[1], d[2], d[3], CLARO); quad(sol, c[3], c[2], d[2], d[3], CLARO); quad(sol, c[0], c[1], d[1], d[0], CLARO); quad(sol, c[0], c[3], d[3], d[0], CLARO); quad(sol, c[1], c[2], d[2], d[1], CLARO); }
      // tela de proteção na frente
      const tv = -2.4; quad(tela, F(u0, .9, tv), F(u1, .9, tv), F(u1, 4.4, tv), F(u0, 4.4, tv), [1, 1, 1], [0, 0, a.comp / 1.2, 3]); for (let u = u0; u <= u1 + .1; u += 4) caixa(sol, F, u - .04, u + .04, 0, 4.5, tv - .04, tv + .04, ACO); }

    // ---- boxes: mureta, prédio com garagens numeradas, andar de vidro, laje e torre de cronometragem
    { caixa(sol, FB, -PITB + 6, PITB - 12, 0, 1.05, 10.8, 11.2, CONC); caixa(sol, FB, -PITB + 6, PITB - 12, 1.05, 1.13, 10.78, 11.22, VERM); solido(FB, -3, 11, PITB - 9, .2, 1.1);
      quad(tela, FB(-PITB + 6, 1.13, 11), FB(PITB - 12, 1.13, 11), FB(PITB - 12, 3.1, 11), FB(-PITB + 6, 3.1, 11), [1, 1, 1], [0, 0, (2 * PITB - 18) / 1.2, 1.7]); for (let al = -PITB + 6; al <= PITB - 12; al += 4) caixa(sol, FB, al - .04, al + .04, 1.1, 3.15, 10.96, 11.04, ACO);
      const v0 = 24, v1 = 38, Ht = 7.6; caixa(sol, FB, -GAR, GAR, 0, Ht, v0, v1, [.55, .55, .53]); solido(FB, 0, (v0 + v1) / 2, GAR, (v1 - v0) / 2, Ht);
      for (let k = 0; k < 40; k++) { const al = -GAR + 3.75 + k * 7.5; quad(sol, FB(al - 2.6, 0, v0 - .03), FB(al + 2.6, 0, v0 - .03), FB(al + 2.6, 3.3, v0 - .03), FB(al - 2.6, 3.3, v0 - .03), ESC); quad(sol, FB(al - 2.6, 2.7, v0 - .06), FB(al + 2.6, 2.7, v0 - .06), FB(al + 2.6, 3.3, v0 - .06), FB(al - 2.6, 3.3, v0 - .06), [.36, .37, .39]); // porta de enrolar meio aberta
        placa(FB(al - .6, 3.42, v0 - .05), FB(al + .6, 3.42, v0 - .05), .62, UVN(k)); caixa(sol, FB, al + 3.6, al + 3.9, 0, 4, v0 - .25, v0, CONC2); }
      quad(vid, FB(-GAR + .5, 4.5, v0 - .04), FB(GAR - .5, 4.5, v0 - .04), FB(GAR - .5, 6.9, v0 - .04), FB(-GAR + .5, 6.9, v0 - .04)); for (let al = -GAR + .5; al <= GAR; al += 2.5) caixa(sol, FB, al - .05, al + .05, 4.5, 6.9, v0 - .1, v0 - .02, ACO);
      caixa(sol, FB, -GAR - 1.5, GAR + 1.5, Ht, Ht + .3, v0 - 2.6, v1 + .8, [.36, .37, .39], false); caixa(sol, FB, -GAR, GAR, 3.95, 4.12, v0 - 1.6, v0, CONC, false); caixa(sol, FB, -GAR, GAR, 4.95, 5.02, v0 - 1.62, v0 - 1.56, ACO); for (let al = -GAR; al <= GAR; al += 2.5) caixa(sol, FB, al - .03, al + .03, 4.12, 4.95, v0 - 1.62, v0 - 1.56, ACO);
      for (let k = 0; k < 10; k++) { const al = -GAR + 15 + k * 30; placa(FB(al - 6, Ht + .32, v0 - 2.62), FB(al + 6, Ht + .32, v0 - 2.62), 1.5, UVM(k % MARCAS.length)); }
      for (let al = -GAR + 4; al < GAR; al += 9) quad(vid, FB(al, 4.6, v1 + .04), FB(al + 5, 4.6, v1 + .04), FB(al + 5, 6.6, v1 + .04), FB(al, 6.6, v1 + .04)); // janelas dos fundos
      // torre de cronometragem na ponta dos boxes
      const t0 = GAR + 3, t1 = GAR + 13, tv0 = 26, tv1 = 36, TH = 25; caixa(sol, FB, t0, t1, 0, TH, tv0, tv1, [.11, .115, .13]); solido(FB, (t0 + t1) / 2, (tv0 + tv1) / 2, 5, 5, TH); caixa(sol, FB, t0 - 1.2, t1 + 1.2, TH, TH + .5, tv0 - 1.2, tv1 + 1.2, CLARO, false); caixa(sol, FB, t0 + 4.9, t1 - 4.9, TH + .5, TH + 7, tv0 + 4.9, tv1 - 4.9, ACO);
      const C4 = [[t0 - .05, tv0 - .05], [t1 + .05, tv0 - .05], [t1 + .05, tv1 + .05], [t0 - .05, tv1 + .05]]; for (let k = 0; k < 4; k++) { const a = C4[k], b = C4[(k + 1) % 4]; quad(vid, FB(a[0], TH - 5.5, a[1]), FB(b[0], TH - 5.5, b[1]), FB(b[0], TH - .6, b[1]), FB(a[0], TH - .6, a[1])); const p = FB(a[0], TH - 9, a[1]), q = FB(b[0], TH - 9, b[1]); placa(p, q, 1.25, UVM(0)); for (const h of [3.2, 7, 10.8]) quad(vid, FB(lerp(a[0], b[0], .12), h, lerp(a[1], b[1], .12)), FB(lerp(a[0], b[0], .88), h, lerp(a[1], b[1], .88)), FB(lerp(a[0], b[0], .88), h + 1.5, lerp(a[1], b[1], .88)), FB(lerp(a[0], b[0], .12), h + 1.5, lerp(a[1], b[1], .12))); } }

    // ---- pórtico de largada sobre a linha: dois pilares, viga treliçada, faixa e painel de luzes
    { const L = 9.7; for (const v of [-L, L]) { caixa(sol, FB, -.3, .3, 0, 8.6, v - .3, v + .3, ACO); solido(FB, 0, v, .3, .3, 8.6); } caixa(sol, FB, -.35, .35, 7.4, 7.6, -L, L, ACO, false); caixa(sol, FB, -.35, .35, 8.4, 8.6, -L, L, ACO, false); for (let v = -L; v < L - .1; v += 1.94) { quad(sol, FB(-.35, 7.6, v), FB(-.35, 8.4, v + 1.94), FB(-.3, 8.4, v + 1.94), FB(-.3, 7.6, v), ACO); quad(sol, FB(.35, 7.6, v + 1.94), FB(.35, 8.4, v), FB(.3, 8.4, v), FB(.3, 7.6, v + 1.94), ACO); }
      placa(FB(-.4, 7.35, 6.4), FB(-.4, 7.35, -6.4), 1.6, UVM(0)); placa(FB(.4, 7.35, -6.4), FB(.4, 7.35, 6.4), 1.6, UVM(0)); caixa(sol, FB, -.25, .25, 6.45, 7.35, -1.7, 1.7, ESC, false); placa(FB(-.27, 6.47, 1.6), FB(-.27, 6.47, -1.6), .86, UVLUZ); }

    // ---- malhas finais: uma por material
    const sujo = (m) => { m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;\n${GLSL_NOISE}`).replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb*=mix(.8,1.08,vn(vWP.xz*.6+vWP.y*1.7))*mix(.92,1.05,vn(vWP.xz*5.+vWP.y*9.)); /* manchas de tempo no concreto e no aço */'); }; return m; };
    malha(sol, sujo(std({ vertexColors: true, roughness: .82, metalness: .05, side: THREE.DoubleSide, envMapIntensity: .6 })), { sombra: true });
    malha(pint, std({ vertexColors: true, roughness: .7, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
    { const m = std({ map: TEX.gravel, color: 0xc9c4b8, roughness: 1, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); // brita clara: a foto de cascalho perde quase toda a cor
      m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'vec3 gb=texture2D(map,vMapUv).rgb; gb=mix(vec3(dot(gb,vec3(.333))),gb,.3); diffuseColor.rgb*=gb*1.7;'); }; malha(brita, m); }
    { const t = new THREE.CanvasTexture(atlas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; malha(plc, std({ map: t, roughness: .6, metalness: 0, side: THREE.DoubleSide, envMapIntensity: .5 })); }
    malha(ass, std({ map: tSeat, vertexColors: true, roughness: .55, metalness: 0, side: THREE.DoubleSide }));
    malha(vid, std({ color: 0x15232b, roughness: .07, metalness: .9, side: THREE.DoubleSide, envMapIntensity: 1.5 }));
    { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.strokeStyle = '#c3c8cc'; x.lineWidth = 3; for (let k = -64; k <= 64; k += 32) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + 64, 64); x.moveTo(k + 64, 0); x.lineTo(k, 64); x.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
      malha(tela, std({ map: t, transparent: true, depthWrite: false, roughness: .5, metalness: .6, side: THREE.DoubleSide, forceSinglePass: true })); }

    // ---- árvores: bosque em volta do circuito e no miolo, sempre atrás das defensas
    if (place) { const A1 = [], B1 = [], livre = (x, z) => locate(x, z).dist > 26 && zona(x, z) === GRAMA && !noStand(x, z, 8) && x > x0 - 180 && x < x1 + 180 && z > z0 - 120 && z < z1 + 110;
      // em capões (grupos fechados de árvores), cada um dentro de um bloco de 60 m de instâncias: poucas chamadas de desenho
      const poe = (x, z, k) => { if (!livre(x, z) || h2(k, 77) > qual.veg) return; (h2(k, 41) < .5 ? A1 : B1).push({ x, y: A.altura(x, z) - .25, z, ry: h2(k, 37) * 6.28, s: 1.6 + h2(k, 39) * 1.5 }); };
      for (let g = 0; g < 64; g++) { const gx = Math.floor((lerp(x0 - 160, x1 + 160, h2(g, 91)) + 1000) / 60) * 60 - 970, gz = Math.floor((lerp(z0 - 100, z1 + 95, h2(g, 93)) + 2000) / 60) * 60 - 1970, n = 9 + Math.floor(h2(g, 95) * 9);
        for (let k = 0; k < n; k++) { const a = h2(g * 31 + k, 97) * 6.283, r = Math.sqrt(h2(g * 31 + k, 99)) * 27; poe(gx + Math.cos(a) * r, gz + Math.sin(a) * r, g * 31 + k); } }
      await Promise.all([place('tree_a', A1, { tint: 0xa6c274, lod: 'hi', twin: true }), place('tree_a_lod', A1, { tint: 0xa6c274, lod: 'lo', cast: false }), place('tree_b', B1, { tint: 0xa6c274, lod: 'hi', twin: true }), place('tree_b_lod', B1, { tint: 0xa6c274, lod: 'lo', cast: false })]); }
  }
}
