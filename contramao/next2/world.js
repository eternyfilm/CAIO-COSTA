// Mundo aberto a partir de uma malha viária em grafo (nós e trechos), com dados já processados.
// Terra, água e ruas ficam sempre montadas (são leves). Prédios, árvores e colisões entram e saem por setor de 250 m, conforme o carro anda.
// modelos do cenário (Poly Haven, CC0): árvores, arbustos, poste, muretas e banco. Cada um vira uma lista de peças (geometria, material, matriz) pronta para instanciar
export async function loadKit(THREE, gltf, img) {
  const part = async (f) => { const g = (await gltf('cena/' + f + '.glb')).scene; g.updateMatrixWorld(true); const out = []; g.traverse((o) => { if (!o.isMesh || /connector/.test(o.material.name)) return; const m = o.material; if (/leaves|shrub/.test(m.name)) { m.side = THREE.DoubleSide; m.alphaTest = .45; } if (m.transparent) m.depthWrite = false; out.push({ geo: o.geometry, mat: m, mw: o.matrixWorld.clone() }); }); return out; };
  const far = (f, side, cx, cz) => { const h = side / 2, P = [], U = [], I = []; for (const [ax, az] of [[1, 0], [0, 1], [.707, .707], [.707, -.707]].slice(0, 2)) { const k = P.length / 3; P.push(cx - ax * h, 0, cz - az * h, cx + ax * h, 0, cz + az * h, cx + ax * h, side, cz + az * h, cx - ax * h, side, cz - az * h); U.push(0, 0, 1, 0, 1, 1, 0, 1); I.push(k, k + 1, k + 2, k, k + 2, k + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(P.length / 3).fill([0, 1, 0]).flat(), 3)); g.setIndex(I); return { geo: g, tex: img('cena/' + f + '_longe.webp') }; };
  const [a1, a2, a4, b1, b2, poste, m1, m2, banco] = await Promise.all(['arv1', 'arv2', 'arv4', 'arb1', 'arb2', 'poste1', 'mureta1', 'mureta2', 'banco'].map(part));
  return { veg: [{ parts: a1, far: far('arv1', 5.08, .06, -.05), sc: 1.75 }, { parts: a2, far: far('arv2', 4.11, .04, .91), sc: 1.9 }, { parts: a4, far: far('arv4', 4.63, .14, .74), sc: 1.8 }, { parts: b2, far: far('arb2', 6.15, .93, .01), sc: 1 }, { parts: b1, far: null, sc: 1.6 }, { parts: poste, far: null, sc: 1.45, R: 150, cap: 40, noShadow: true }, { parts: banco, far: null, sc: 1, R: 70, cap: 5, noShadow: true }, { parts: m1, far: null, sc: 1, R: 220, cap: 28, noShadow: true }], m2 }; }

export function buildOpen(ctx, D) {
  const { THREE, RAPIER, world, scene, TEX, GLSL_NOISE, stats, quality } = ctx;
  const LAND = D.meta.landY, [AX0, AZ0, AX1, AZ1] = D.area, SEC = 250, E = D.edges, NODES = D.nodes;
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const fixed = (c, ...a) => world.createCollider(c.setTranslation(...a));

  const KIT = ctx.kit, O = new THREE.Object3D(), MM = new THREE.Matrix4();
  // textura PBR aplicada por coordenada do mundo (o piso não tem UV): escolhe o plano pela normal
  const worldMap = (m, tex, sc, gain = 1) => { if (!tex) return m; m.onBeforeCompile = (sh) => { sh.uniforms.tW = { value: tex };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvWP=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz; vWN=normalize(mat3(modelMatrix*instanceMatrix)*normal);\n#else\nvWP=(modelMatrix*vec4(position,1.)).xyz; vWN=normalize(mat3(modelMatrix)*normal);\n#endif');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform sampler2D tW;').replace('#include <map_fragment>', `{ vec3 an=abs(vWN); vec2 q=an.y>.5?vWP.xz:(an.x>an.z?vWP.zy:vWP.xy); diffuseColor.rgb*=texture2D(tW,q*${sc.toFixed(3)}).rgb*${gain.toFixed(2)}; }`); }; return m; };
  // instancia as peças de um modelo do kit numa lista de posições [{x,y,z,ry,s}]
  const instKit = (parts, list, shadow) => parts.map((p) => { const im = new THREE.InstancedMesh(p.geo, p.mat, list.length); list.forEach((t, k) => { O.position.set(t.x, t.y, t.z); O.rotation.set(0, t.ry, 0); O.scale.set(t.s * (t.sx || 1), t.s, t.s); O.updateMatrix(); MM.multiplyMatrices(O.matrix, p.mw); im.setMatrixAt(k, MM); }); im.castShadow = !!shadow; im.frustumCulled = false; scene.add(im); stats.inst = (stats.inst || 0) + list.length; return im; });
  // ------------------------------------------------------------ terra: polígonos reais da margem, com barranco até o fundo
  {
    const geos = [];
    for (const l of D.land) { const sh = new THREE.Shape(); for (let i = 0; i < l.o.length; i += 2) i ? sh.lineTo(l.o[i], -l.o[i + 1]) : sh.moveTo(l.o[i], -l.o[i + 1]);
      for (const h of l.h) { const p = new THREE.Path(); for (let i = 0; i < h.length; i += 2) i ? p.lineTo(h[i], -h[i + 1]) : p.moveTo(h[i], -h[i + 1]); sh.holes.push(p); }
      geos.push(new THREE.ExtrudeGeometry(sh, { depth: 7, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2).translate(0, LAND - 7, 0)); }
    const m = new THREE.MeshStandardMaterial({ roughness: .97, metalness: 0 }); if (TEX.pGrassN) { m.normalMap = TEX.pGrassN; m.normalScale = new THREE.Vector2(.9, .9); }
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, { tG: { value: TEX.pGrass || TEX.grass }, tD: { value: TEX.pDry || TEX.grass }, tS: { value: TEX.sand } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz; vON=normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying vec3 vON; uniform sampler2D tG, tD, tS;\n${GLSL_NOISE}`)
        .replace('#include <map_fragment>', `{ vec2 p=vWP.xz; float big=vn(p*.006)*.6+vn(p*.024)*.4, mid=vn(p*.11), dry=smoothstep(.38,.68,vn(p*.017+7.));
          vec3 g=mix(texture2D(tG,p*.19).rgb,texture2D(tG,p*.027).rgb,.4), d=mix(texture2D(tD,p*.16).rgb,texture2D(tD,p*.021).rgb,.4); vec3 verde=g*vec3(.95,1.05,.8)*mix(.75,1.15,big), seco=d*vec3(1.15,1.05,.8)*mix(.8,1.15,mid);
          vec3 terra=texture2D(tS,p*.21).rgb*vec3(.62,.3,.17)*mix(.7,1.05,mid); vec3 c=mix(verde,seco,dry); c=mix(c,terra,smoothstep(.62,.8,vn(p*.045+3.))*.8);
          if(vON.y<.5) c=terra*.7*mix(.6,1.,smoothstep(${(LAND - 3).toFixed(1)},${LAND.toFixed(1)},vWP.y)); diffuseColor.rgb=c; }`); };
    for (const g of geos) { const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; scene.add(mesh);
      const pos = new Float32Array(g.attributes.position.array), idx = new Uint32Array(pos.length / 3); for (let i = 0; i < idx.length; i++) idx[i] = i; world.createCollider(RAPIER.ColliderDesc.trimesh(pos, idx).setFriction(1)); }
  }

  // ------------------------------------------------------------ ruas: uma fita por trecho, na geometria real; a pintura sai do shader
  const deg = new Uint8Array(NODES.length), nodeW = new Float32Array(NODES.length);
  for (const e of E) { deg[e.a]++; deg[e.b]++; nodeW[e.a] = Math.max(nodeW[e.a], e.w); nodeW[e.b] = Math.max(nodeW[e.b], e.w); }
  for (const e of E) { const n = e.p.length / 3; e.n3 = n; e.cum = new Float32Array(n); for (let i = 1; i < n; i++) e.cum[i] = e.cum[i - 1] + Math.hypot(e.p[i * 3] - e.p[i * 3 - 3], e.p[i * 3 + 1] - e.p[i * 3 - 2]); e.L = e.cum[n - 1] || .1; }
  {
    const pos = [], uv = [], ar = [], idx = [], spos = [], sidx = [], scol = [];
    for (const e of E) { const n = e.n3, base = pos.length / 3, sb = spos.length / 3, sw = e.c === 0 || e.c === 5 ? 1.5 : e.c === 4 ? .5 : 1.9, cl = e.c === 0 || e.c === 5 ? [.2, .19, .17] : [.5, .49, .46];
      const jA = deg[e.a] > 2 ? nodeW[e.a] + 2.5 : deg[e.a] === 1 ? 0 : -1e3, jB = deg[e.b] > 2 ? nodeW[e.b] + 2.5 : deg[e.b] === 1 ? 0 : -1e3;
      for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3; let tx = e.p[b] - e.p[a], tz = e.p[b + 1] - e.p[a + 1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; const nx = -tz, nz = tx, x = e.p[i * 3], z = e.p[i * 3 + 1], y = e.p[i * 3 + 2];
        const dj = Math.min(e.cum[i] - jA, e.L - e.cum[i] - jB);
        for (const o of [-1, 1]) { pos.push(x + nx * e.w * o, y, z + nz * e.w * o); uv.push(e.w * o, e.cum[i]); ar.push(e.w, e.ln, e.ow ? 1 : e.c === 4 ? 2 : 0, dj);
          if (!e.br) { spos.push(x + nx * (e.w + sw) * o, y - .035, z + nz * (e.w + sw) * o); scol.push(...cl); } else { spos.push(x, y - .2, z); scol.push(0, 0, 0); } }
        if (i) { const k = base + (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); const q = sb + (i - 1) * 2; if (!e.br) sidx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aR', new THREE.Float32BufferAttribute(ar, 4)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ roughness: .84, metalness: 0, normalMap: TEX.pAsfN || TEX.asphaltN, normalScale: new THREE.Vector2(.55, .55), envMapIntensity: .3, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, { tAsp: { value: TEX.pAsf || TEX.asphalt }, tWorn: { value: TEX.pWorn || TEX.pAsf || TEX.asphalt }, tArm: { value: TEX.pAsfA || TEX.asphalt } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aR; varying vec4 vR; varying vec2 vRU; varying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=aR; vRU=uv; vWP=(modelMatrix*vec4(position,1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vR; varying vec2 vRU; varying vec3 vWP; uniform sampler2D tAsp, tWorn, tArm; float rRough;\n${GLSL_NOISE}`)
        .replace('#include <map_fragment>', `{ vec2 p=vWP.xz; float x=vRU.x, ax=abs(x), s=vRU.y, w=vR.x, lanes=max(1.,floor(vR.y+.5)), big=vn(p*.04), fine=vn(p*1.3);
          vec3 arm=texture2D(tArm,p*.21).rgb; vec3 asp=mix(texture2D(tAsp,p*.21).rgb,texture2D(tAsp,p*.037).rgb,.3); asp=mix(asp,mix(texture2D(tWorn,p*.19).rgb,texture2D(tWorn,p*.031).rgb,.3),step(1.5,vR.z)*.85+smoothstep(.55,.8,vn(p*.02+9.))*.35); asp*=.44*mix(.82,1.1,big)*mix(.72,1.,arm.r); asp=mix(asp,asp*.7,smoothstep(.6,.85,vn(p*.31+2.))*.55); rRough=clamp(arm.g*.5+.55,.88,.98);
          float cr=smoothstep(.012,.0,abs(vn(p*vec2(1.3,.9)+vn(p*3.)*.6)-.5))*smoothstep(.72,.9,vn(p*.045+5.)); asp=mix(asp,asp*.35,cr*.55);
          float on=smoothstep(0.,2.,vR.w)*step(vR.z,1.5), wear=mix(.55,1.,smoothstep(.2,.6,vn(vec2(x*1.4,s*.3))*.6+fine*.4));
          float edge=smoothstep(.1,.05,abs(ax-(w-.42)));
          float lw=(2.*w-.84)/lanes, lx=x+w-.42, k=floor(lx/lw+.5), isC=step(.5,1.-vR.z)*step(abs(k-lanes*.5),.25)*step(1.5,lanes);
          float inner=step(.5,k)*step(k,lanes-.5), dl=abs(lx-k*lw);
          float dash=smoothstep(.09,.045,dl)*inner*(1.-isC)*step(fract(s/12.),.34);
          float cen=(smoothstep(.07,.03,abs(dl-.13)))*isC;
          vec3 c=asp; c=mix(c,vec3(.7,.7,.66),max(edge,dash)*on*wear*.9); c=mix(c,vec3(.72,.5,.05),cen*on*wear*.92); rRough=mix(rRough,.62,max(max(edge,dash),cen)*on);
          diffuseColor.rgb=c; }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rRough;'); };
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.frustumCulled = false; scene.add(mesh);
    world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(pos), new Uint32Array(idx)).setFriction(1));
    // calçada (ruas) e acostamento (vias rápidas): uma fita mais larga por baixo do asfalto
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(spos, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(scol, 3)); sg.setIndex(sidx); sg.computeVertexNormals();
    const sm = new THREE.Mesh(sg, worldMap(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -1.5 }), TEX.pPav, .45, 1.55)); sm.receiveShadow = true; sm.frustumCulled = false; scene.add(sm);
    stats.tris = (stats.tris || 0) + idx.length / 3;
  }

  // ------------------------------------------------------------ Ponte JK: laje, muretas, pilares e os três arcos que cruzam o tabuleiro em diagonal
  if (D.bridge) {
    const c = D.bridge.c, n = c.length / 3, W = D.bridge.w, cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(c[i * 3] - c[i * 3 - 3], c[i * 3 + 1] - c[i * 3 - 2])); const L = cum[n - 1];
    const at = (s) => { s = Math.max(0, Math.min(L - .01, s)); let i = 1; while (i < n - 1 && cum[i] < s) i++; const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1]), a = (i - 1) * 3, b = i * 3, tx = c[b] - c[a], tz = c[b + 1] - c[a + 1], l = Math.hypot(tx, tz); return { x: c[a] + tx * t, z: c[a + 1] + tz * t, y: c[a + 2] + (c[b + 2] - c[a + 2]) * t, nx: -tz / l, nz: tx / l, tx: tx / l, tz: tz / l }; };
    const pos = [], idx = [], TH = 2.2; // seção: topo, laterais e fundo
    for (let i = 0; i < n; i++) { const p = at(cum[i]); for (const [o, dy] of [[-W, -.16], [W, -.16], [W, -TH], [-W, -TH]]) pos.push(p.x + p.nx * o, p.y + dy, p.z + p.nz * o);
      if (i) { const k = (i - 1) * 4; for (let q = 0; q < 4; q++) { const a = k + q, b = k + (q + 1) % 4; idx.push(a, b, a + 4, b, b + 4, a + 4); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const gf = g.toNonIndexed(); gf.computeVertexNormals();
    const conc = worldMap(new THREE.MeshStandardMaterial({ color: TEX.pConc ? 0xffffff : 0xb9b7b0, roughness: .82 }), TEX.pConc, .22, 1.5), white = new THREE.MeshStandardMaterial({ color: 0xe9e8e3, roughness: .42, metalness: .15, envMapIntensity: 1.1 });
    { const tp = [], ti = []; for (let i = 0; i < n; i++) { const p = at(cum[i]); tp.push(p.x - p.nx * (W - .6), p.y - .03, p.z - p.nz * (W - .6), p.x + p.nx * (W - .6), p.y - .03, p.z + p.nz * (W - .6)); if (i) { const k = i * 2 - 2; ti.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
      const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3)); tg.setIndex(ti); tg.computeVertexNormals(); const top = new THREE.Mesh(tg, worldMap(new THREE.MeshStandardMaterial({ color: TEX.pDeck ? 0xffffff : 0x24252a, roughness: .9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), TEX.pDeck, .25, .6)); top.receiveShadow = true; top.frustumCulled = false; scene.add(top);
      world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(tp), new Uint32Array(ti)).setFriction(1)); }
    const deck = new THREE.Mesh(gf, conc); deck.castShadow = deck.receiveShadow = true; deck.frustumCulled = false; scene.add(deck);
    world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(pos), new Uint32Array(idx)).setFriction(1));
    // muretas dos dois lados (visual instanciado e uma caixa de colisão por vão) e pilares a cada 60 m
    const M = new THREE.Object3D();
    // muretas: o bloco de concreto do kit, um a cada 1,6 m dos dois lados, em lotes de 150 m para o que está fora da tela não ser desenhado
    { const BL = 3.16, lots = new Map(); for (let d = BL / 2; d < L; d += BL) { const p = at(d), lot = Math.floor(d / 150); for (const o of [-1, 1]) { let l = lots.get(lot); if (!l) lots.set(lot, l = []); l.push({ x: p.x + p.nx * (W - .3) * o, y: p.y - .05, z: p.z + p.nz * (W - .3) * o, ry: Math.atan2(-p.tz, p.tx), s: 1, sx: 2 }); } }
      for (const l of lots.values()) for (const im of instKit(KIT.m2, l, false)) { im.frustumCulled = true; im.computeBoundingSphere(); } }
    // colisão das muretas: duas paredes contínuas (como o guard-rail dos circuitos). Caixas por vão faziam o carro enganchar nas emendas e capotar.
    for (const o of [1, -1]) { const wv = [], wi = []; for (let q = 0; q < n; q++) { const i = o > 0 ? q : n - 1 - q, p = at(cum[i]), x = p.x + p.nx * (W - .55) * o, z = p.z + p.nz * (W - .55) * o; wv.push(x, p.y - .4, z, x, p.y + 1.8, z); if (q) { const k = q * 2 - 2; wi.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
      world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(wv), new Uint32Array(wi), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setRestitution(.05).setCollisionGroups(0x0002ffff)); }
    const piers = []; for (let s = 45; s < L - 30; s += 60) piers.push(at(s)); const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), conc, piers.length);
    piers.forEach((p, i) => { const h = p.y - TH + 3; M.position.set(p.x, p.y - TH - h / 2, p.z); M.rotation.set(0, Math.atan2(p.tx, p.tz), 0); M.scale.set(W * 1.3, h, 2.6); M.updateMatrix(); pm.setMatrixAt(i, M.matrix); }); pm.frustumCulled = false; scene.add(pm);
    const span = Math.min(240, L * .2), s0 = L / 2 - span * 1.5, cab = [];
    for (let a = 0; a < 3; a++) { const side = a % 2 ? -1 : 1, A = at(s0 + span * a), B = at(s0 + span * (a + 1)), off = W + 5, HH = 60, pts = [];
      const ax = A.x + A.nx * off * side, az = A.z + A.nz * off * side, bx = B.x - B.nx * off * side, bz = B.z - B.nz * off * side;
      for (let q = 0; q <= 40; q++) { const u = q / 40; pts.push(new THREE.Vector3(ax + (bx - ax) * u, -1 + 4 * (HH + 1) * u * (1 - u), az + (bz - az) * u)); }
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 56, 2.5, 10), white); tube.castShadow = true; tube.frustumCulled = false; scene.add(tube);
      for (let q = 5; q <= 35; q += 2) { const u = q / 40, d = at(s0 + span * (a + u)), o2 = (q / 2) % 2 ? 1 : -1; cab.push(pts[q].x, pts[q].y - 2, pts[q].z, d.x + d.nx * (W - 1.2) * o2, d.y + .9, d.z + d.nz * (W - 1.2) * o2); } }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cab, 3)); const lines = new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0xdcdcd6 })); lines.frustumCulled = false; scene.add(lines);
  }

  // ------------------------------------------------------------ semáforos nos cruzamentos onde o mapa real tem um (por enquanto só visuais, todos no mesmo ciclo)
  const lamps = [new THREE.MeshBasicMaterial({ color: 0x220000 }), new THREE.MeshBasicMaterial({ color: 0x221a00 }), new THREE.MeshBasicMaterial({ color: 0x002200 })];
  if (D.signals && D.signals.length) { const n = D.signals.length, M = new THREE.Object3D(), pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(.09, .11, 5.2, 6).translate(0, 2.6, 0), new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: .6 }), n), box = new THREE.InstancedMesh(new THREE.BoxGeometry(.34, 1.05, .3).translate(0, 4.7, 0), new THREE.MeshStandardMaterial({ color: 0x111214, roughness: .5 }), n);
    const lm = lamps.map((m, k) => new THREE.InstancedMesh(new THREE.SphereGeometry(.13, 8, 6).translate(0, 5.03 - k * .33, .17), m, n * 2));
    D.signals.forEach(([x, z], i) => { const ox = x + 5.2 * (hash(x, z) > .5 ? 1 : -1), oz = z + 5.2 * (hash(z, x) > .5 ? 1 : -1); M.position.set(ox, LAND, oz); M.rotation.set(0, 0, 0); M.updateMatrix(); pole.setMatrixAt(i, M.matrix); box.setMatrixAt(i, M.matrix); for (const l of lm) { l.setMatrixAt(i * 2, M.matrix); M.rotation.y = Math.PI; M.updateMatrix(); l.setMatrixAt(i * 2 + 1, M.matrix); M.rotation.y = 0; M.updateMatrix(); } });
    for (const o of [pole, box, ...lm]) { o.frustumCulled = false; scene.add(o); } }
  // semáforo: dois eixos alternados num ciclo de 16 s (verde 7, amarelo 2, vermelho 7). Estado: 2 verde, 1 amarelo, 0 vermelho
  const sigNode = new Set(); { const at = new Map(); NODES.forEach((p, i) => at.set(Math.round(p[0]) + ',' + Math.round(p[1]), i)); for (const [x, z] of D.signals || []) { const i = at.get(Math.round(x) + ',' + Math.round(z)); if (i !== undefined) sigNode.add(i); } }
  const isSignal = (n) => sigNode.has(n), sigState = (n, axisX) => { const ph = (performance.now() / 1000 + (axisX ? 0 : 8)) % 16; return ph < 7 ? 2 : ph < 9 ? 1 : 0; };
  const tick = (t) => { const ph = t % 16, on = ph < 7 ? 2 : ph < 9 ? 1 : 0; lamps[0].color.setRGB(on === 0 ? 5 : .12, 0, 0); lamps[1].color.setRGB(on === 1 ? 4 : .1, on === 1 ? 2.6 : .07, 0); lamps[2].color.setRGB(0, on === 2 ? 4 : .1, on === 2 ? 1 : 0); };
  // ------------------------------------------------------------ índice espacial dos trechos: rua mais próxima, limite de velocidade, resgate
  const CELL = 60, GW = Math.ceil((AX1 - AX0) / CELL), GH = Math.ceil((AZ1 - AZ0) / CELL), grid = new Map();
  const put = (x, z, v) => { const k = Math.floor((x - AX0) / CELL) + Math.floor((z - AZ0) / CELL) * GW; let l = grid.get(k); if (!l) grid.set(k, l = []); if (l[l.length - 1] !== v) l.push(v); };
  E.forEach((e, ei) => { for (let i = 0; i < e.n3 - 1; i++) { const x0 = e.p[i * 3], z0 = e.p[i * 3 + 1], x1 = e.p[i * 3 + 3], z1 = e.p[i * 3 + 4], l = Math.hypot(x1 - x0, z1 - z0), st = Math.max(1, Math.ceil(l / 25)); for (let q = 0; q <= st; q++) put(x0 + (x1 - x0) * q / st, z0 + (z1 - z0) * q / st, ei * 4096 + i); } });
  function nearest(x, z, maxCls = 9, keepMs = 0) { /* keepMs: vias com esse limite ganham 6 m de vantagem, para a escolha não ficar pulando entre pistas paralelas */ let best = null, bd = 1e18; const cx = Math.floor((x - AX0) / CELL), cz = Math.floor((z - AZ0) / CELL);
    for (let r = 1; r <= 12 && !best; r += 2) for (let j = cz - r; j <= cz + r; j++) for (let i = cx - r; i <= cx + r; i++) { if (i < 0 || j < 0 || i >= GW || j >= GH) continue; const l = grid.get(i + j * GW); if (!l) continue;
      for (const v of l) { const e = E[v >> 12], s = v & 4095; if (e.c > maxCls) continue; const a = s * 3, x0 = e.p[a], z0 = e.p[a + 1], dx = e.p[a + 3] - x0, dz = e.p[a + 4] - z0, ll = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / ll)), px = x0 + dx * t, pz = z0 + dz * t, d0 = (x - px) ** 2 + (z - pz) ** 2, d = keepMs && e.ms === keepMs ? Math.max(0, Math.sqrt(d0) - 6) ** 2 : d0;
        if (d < bd) { bd = d; const l2 = Math.sqrt(ll); best = { e: v >> 12, seg: s, t, x: px, z: pz, y: e.p[a + 2] + (e.p[a + 5] - e.p[a + 2]) * t, tx: dx / l2, tz: dz / l2, d: 0, lat: ((x - px) * -dz + (z - pz) * dx) / l2, s: e.cum[s] + l2 * t }; } } }
    if (best) { best.d = Math.sqrt(bd); const e = E[best.e]; best.w = e.w; best.ms = e.ms; best.ow = e.ow; best.name = e.n; } return best; }
  // posição de retorno à pista: na faixa da direita, apontando no sentido do trecho
  function pose(x, z) { const r = nearest(x, z, 4) || nearest(x, z); if (!r) return null; const e = E[r.e], off = e.ow ? 0 : e.w * .5; return { x: r.x - r.tz * off, y: r.y + .9, z: r.z + r.tx * off, yaw: Math.atan2(-r.tx, -r.tz) }; }
  const out = (x, z) => x < AX0 + 4 || x > AX1 - 4 || z < AZ0 + 4 || z > AZ1 - 4;

  // ------------------------------------------------------------ GPS: menor caminho pela malha, respeitando mão única
  const adj = NODES.map(() => []); E.forEach((e, k) => { adj[e.a].push([e.b, k, 1]); if (!e.ow) adj[e.b].push([e.a, k, -1]); });
  function path(n0, n1) { const dist = new Float64Array(NODES.length).fill(1e18), prev = new Int32Array(NODES.length).fill(-1), pe = new Int32Array(NODES.length), hd = [0], hn = [n0]; dist[n0] = 0; // fila de prioridade em heap binário
    const push = (d, u) => { let i = hd.length; hd.push(d); hn.push(u); while (i > 0) { const p = (i - 1) >> 1; if (hd[p] <= d) break; hd[i] = hd[p]; hn[i] = hn[p]; i = p; } hd[i] = d; hn[i] = u; };
    const pop = () => { const d0 = hd[0], u0 = hn[0], d = hd.pop(), u = hn.pop(), n = hd.length; if (n) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && hd[c + 1] < hd[c]) c++; if (hd[c] >= d) break; hd[i] = hd[c]; hn[i] = hn[c]; i = c; } hd[i] = d; hn[i] = u; } return [d0, u0]; };
    while (hd.length) { const [d, u] = pop(); if (u === n1) break; if (d > dist[u]) continue;
      for (const [v, k, sg] of adj[u]) { const nd = d + E[k].L * [1, 1, 1.1, 1.4, 2.5, 1][E[k].c]; if (nd < dist[v]) { dist[v] = nd; prev[v] = u; pe[v] = sg > 0 ? k : -k - 1; push(nd, v); } } }
    if (prev[n1] < 0 && n1 !== n0) return null; const seq = []; for (let u = n1; u !== n0; u = prev[u]) seq.push(pe[u]); return seq.reverse(); }
  function route(x, z, tx, tz) { const a = nearest(x, z), b = nearest(tx, tz); if (!a || !b) return null; const ea = E[a.e], eb = E[b.e], n0 = ea.ow || a.s > ea.L / 2 ? ea.b : ea.a, n1 = eb.ow || b.s < eb.L / 2 ? eb.a : eb.b, seq = path(n0, n1); if (!seq) return null;
    const pts = [[x, z]]; let len = 0; for (const q of seq) { const e = E[q >= 0 ? q : -q - 1], rev = q < 0; len += e.L; for (let i = 0; i < e.n3; i++) { const j = rev ? e.n3 - 1 - i : i; pts.push([e.p[j * 3], e.p[j * 3 + 1]]); } } pts.push([b.x, b.z]); return { pts, len, tx, tz }; }

  // ------------------------------------------------------------ setores de 250 m: prédios, árvores e colisões entram e saem conforme o carro anda
  const SW = Math.ceil((AX1 - AX0) / SEC), SH = Math.ceil((AZ1 - AZ0) / SEC), sectors = new Map(), key = (x, z) => Math.floor((x - AX0) / SEC) + Math.floor((z - AZ0) / SEC) * SW;
  const sec = (k) => { let s = sectors.get(k); if (!s) sectors.set(k, s = { b: [], t: [], sh: [], vg: [], l: [], bn: [], m1: [], mesh: null, trees: null, cols: null, veg: null }); return s; };
  for (const b of D.b) { let cx = 0, cz = 0; const n = b.p.length / 2; for (let i = 0; i < n; i++) { cx += b.p[i * 2]; cz += b.p[i * 2 + 1]; } sec(key(cx / n, cz / n)).b.push(b); }
  for (let i = 0; i < D.trees.length; i += 2) sec(key(D.trees[i], D.trees[i + 1])).t.push(D.trees[i], D.trees[i + 1]);
  // margem do lago: arbustos e árvores baixas acompanhando o contorno real da terra, um pouco para dentro
  { const inPoly = (o, x, z) => { let c = false; for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) { if ((o[i + 1] > z) !== (o[j + 1] > z) && x < (o[j] - o[i]) * (z - o[i + 1]) / (o[j + 1] - o[i + 1]) + o[i]) c = !c; } return c; }, edge = (x, z) => x < AX0 + 2 || x > AX1 - 2 || z < AZ0 + 2 || z > AZ1 - 2;
    for (const l of D.land) for (const o of [l.o, ...l.h]) { let acc = 0; for (let i = 0; i < o.length; i += 2) { const j = (i + 2) % o.length, x0 = o[i], z0 = o[i + 1], dx = o[j] - x0, dz = o[j + 1] - z0, len = Math.hypot(dx, dz); if (len < .5 || (edge(x0, z0) && edge(o[j], o[j + 1]))) continue;
      for (acc += len; acc > 11; acc -= 11) { const t = Math.max(0, 1 - (acc - 11) / len), h = hash(x0 + acc, z0 - acc), off = 3.5 + h * 9, px = x0 + dx * t, pz = z0 + dz * t; for (const sd of [1, -1]) { const x = px - dz / len * off * sd, z = pz + dx / len * off * sd; if (inPoly(l.o, x, z) && !l.h.some((q) => inPoly(q, x, z))) { const nr = nearest(x, z); if (nr && nr.d < E[nr.e].w + 4.5) continue; /* nada de árvore em cima de rua ou cabeceira de ponte */ sec(key(x, z)).sh.push(x, z); break; } } } } } }
  // postes ao longo das avenidas e ruas (não nas vias expressas, alças e vielas), alternando os lados; um banco a cada cinco postes nas ruas locais
  { let cnt = 0; for (const e of E) { if (e.c < 1 || e.c > 3 || e.br) continue; for (let d = 18 + hash(e.a, e.b) * 30, side = hash(e.b, e.a) > .5 ? 1 : -1; d < e.L - 12; d += 58, side = -side) { let i = 1; while (i < e.n3 - 1 && e.cum[i] < d) i++; const a = (i - 1) * 3, b = i * 3, t = (d - e.cum[i - 1]) / ((e.cum[i] - e.cum[i - 1]) || 1), tx = e.p[b] - e.p[a], tz = e.p[b + 1] - e.p[a + 1], h = Math.hypot(tx, tz) || 1, x = e.p[a] + tx * t, z = e.p[a + 1] + tz * t, nx = -tz / h * side, nz = tx / h * side, lx = x + nx * (e.w + 1.5), lz = z + nz * (e.w + 1.5);
      if (lx < AX0 || lx > AX1 || lz < AZ0 || lz > AZ1) continue; sec(key(lx, lz)).l.push(lx, lz, Math.atan2(tx, tz)); if (e.c === 3 && cnt++ % 8 === 0) sec(key(lx, lz)).bn.push(x + nx * (e.w + 2.3) + tx / h * 3, z + nz * (e.w + 2.3) + tz / h * 3, Math.atan2(-tz, tx) + (side > 0 ? 0 : Math.PI)); } } }
  // fim da área mapeada: onde uma rua é cortada pela borda do mapa, blocos de concreto listrados atravessados
  { const deg = new Int16Array(NODES.length), list = []; for (const e of E) { deg[e.a]++; deg[e.b]++; }
    for (const e of E) for (const end of [0, 1]) { const nd = end ? e.b : e.a; if (deg[nd] !== 1) continue; const [x, z] = NODES[nd]; if (x > AX0 + 40 && x < AX1 - 40 && z > AZ0 + 40 && z < AZ1 - 40) continue; const i = end ? e.n3 - 1 : 0, j = end ? e.n3 - 2 : 1, tx = e.p[i * 3] - e.p[j * 3], tz = e.p[i * 3 + 1] - e.p[j * 3 + 1], h = Math.hypot(tx, tz) || 1, y = e.p[i * 3 + 2], nb = Math.max(2, Math.ceil(e.w * 2 / 1.6));
      for (let q = 0; q < nb; q++) { const o = (q - (nb - 1) / 2) * 1.6; const bx = x - tz / h * o - tx / h * 1.5, bz = z + tx / h * o - tz / h * 1.5; if (bx > AX0 && bx < AX1 && bz > AZ0 && bz < AZ1) sec(key(bx, bz)).m1.push(bx, bz, Math.atan2(-tz, tx) + Math.PI / 2); }
      world.createCollider(RAPIER.ColliderDesc.cuboid(e.w, .6, .35).setTranslation(x - tx / h * 1.5, y + .5, z - tz / h * 1.5).setRotation({ x: 0, y: Math.sin(Math.atan2(-tz, tx) / 2 + Math.PI / 4), z: 0, w: Math.cos(Math.atan2(-tz, tx) / 2 + Math.PI / 4) }).setCollisionGroups(0x0002ffff)); }
  }
  const WALLS = [[.62, .6, .56], [.58, .53, .45], [.52, .5, .46], [.64, .58, .5], [.47, .44, .41], [.66, .65, .62], [.55, .42, .34]], ROOFS = [[.4, .17, .1], [.34, .15, .1], [.44, .21, .13], [.26, .26, .27]];
  const bMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: 0 });
  bMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vON; varying vec2 vBU;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz; vON=normal; vBU=uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying vec3 vON; varying vec2 vBU; float bWin; float bLit; uniform float uNight;\n${GLSL_NOISE}`)
      .replace('#include <map_fragment>', `{ bWin=0.; bLit=0.; float hy=vWP.y-${LAND.toFixed(1)}; if(abs(vON.y)<.5){ float top=vBU.y-${LAND.toFixed(1)}, low=step(top,8.6); vec2 g=vec2(vBU.x/mix(3.,4.2,low),hy/3.05), f=fract(g), id=floor(g);
          float has=step(mix(.18,.5,low),hsh(id+floor(vWP.xz*.05))), inW=step(.24,f.x)*step(f.x,.76)*step(.34,f.y)*step(f.y,.78), frame=step(.2,f.x)*step(f.x,.8)*step(.3,f.y)*step(f.y,.82);
          float body=step(hy,top-.55); bWin=inW*has*body; bLit=bWin*step(.55,hsh(id*1.7+floor(vWP.xz*.031))); vec3 wall=diffuseColor.rgb*mix(.88,1.05,vn(vWP.xz*.4+vWP.y*.7));
          wall=mix(wall,wall*.78,frame*has*body*(1.-inW)); wall=mix(wall,vec3(.045,.06,.08),bWin);
          vec3 beiral=mix(vec3(.3,.13,.08),vec3(.2,.2,.21),1.-low); wall=mix(wall,beiral*mix(.8,1.1,fract(vBU.x*2.2)),1.-body);
          wall*=mix(.6,1.,smoothstep(0.,.9,hy)); diffuseColor.rgb=wall; } else diffuseColor.rgb*=mix(.8,1.08,vn(vWP.xz*.8))*mix(.86,1.,step(.12,fract(vWP.x*.9+vWP.z*.4))); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.08,bWin);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.,.74,.42)*bLit*uNight*1.6;'); sh.uniforms.uNight = ctx.night; };
  // ---------------------------------------------------------- vegetação e mobiliário (modelos do kit)
  // Perto do carro entra o modelo 3D completo; além disso, dois planos cruzados com a imagem do próprio modelo. O corte é pela distância ao carro.
  const VR = quality === 'baixa' ? 30 : quality === 'media' ? 42 : 55, VCAP = quality === 'baixa' ? 5 : quality === 'media' ? 8 : 12, uP = { value: new THREE.Vector3() }, uVR = { value: VR };
  const farMat = KIT.veg.map((v) => { if (!v.far) return null; const m = new THREE.MeshLambertMaterial({ map: v.far.tex, color: 0xffffff, alphaTest: .4, side: THREE.DoubleSide }); m.color.setScalar(1.7);
    m.onBeforeCompile = (sh) => { sh.uniforms.uP = uP; sh.uniforms.uVR = uVR; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vNear; uniform vec3 uP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvNear=distance((modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xz,uP.xz);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vNear; uniform float uVR;').replace('#include <map_fragment>', 'if(vNear<uVR) discard;\n#include <map_fragment>').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);'); }; return m; });
  const pool = KIT.veg.map((v) => v.parts.map((p) => { const im = new THREE.InstancedMesh(p.geo, p.mat, v.cap || VCAP); im.count = 0; im.frustumCulled = false; im.castShadow = !v.noShadow && quality !== 'baixa'; scene.add(im); return im; }));
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x000000 }), glowGeo = new THREE.OctahedronGeometry(.24, 0);
  let vegT = 0; const nearVeg = [];
  function vegUpdate(px, pz) { uP.value.set(px, 0, pz); const g = ctx.night.value; glowMat.color.setRGB(3.2 * g + .25, 2.5 * g + .22, 1.5 * g + .16); if (vegT++ % 10) return; nearVeg.length = 0;
    for (const s of sectors.values()) if (s.veg) for (const t of s.veg) { const d = (t.x - px) ** 2 + (t.z - pz) ** 2, R = KIT.veg[t.k].R || VR; if (d < R * R) { t.d = d; nearVeg.push(t); } }
    nearVeg.sort((a, b) => a.d - b.d); const cnt = KIT.veg.map(() => 0);
    for (const t of nearVeg) { const k = cnt[t.k]; if (k >= (KIT.veg[t.k].cap || VCAP)) continue; cnt[t.k]++; O.position.set(t.x, t.y, t.z); O.rotation.set(0, t.ry, 0); O.scale.setScalar(t.s); O.updateMatrix(); KIT.veg[t.k].parts.forEach((p, q) => { MM.multiplyMatrices(O.matrix, p.mw); pool[t.k][q].setMatrixAt(k, MM); }); }
    pool.forEach((ims, k) => ims.forEach((im) => { im.count = cnt[k]; im.instanceMatrix.needsUpdate = true; })); }
  function buildSector(s) { const pos = [], col = [], uv = [], idx = []; let v = 0;
    for (const b of s.b) { const n = b.p.length / 2, h = b.h, hs = hash(b.p[0], b.p[1]), wc = b.k ? [.7, .7, .7] : WALLS[Math.floor(hs * 97) % WALLS.length], rc = b.k ? [.6, .6, .62] : h < 8.5 ? ROOFS[Math.floor(hs * 53) % 3] : ROOFS[3], y0 = b.k ? LAND + h - .35 : LAND - .3, y1 = LAND + h; let per = 0;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, x0 = b.p[i * 2], z0 = b.p[i * 2 + 1], x1 = b.p[j * 2], z1 = b.p[j * 2 + 1], l = Math.hypot(x1 - x0, z1 - z0); pos.push(x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y1, z0); for (let q = 0; q < 4; q++) col.push(...wc); uv.push(per, y1, per + l, y1, per + l, y1, per, y1); idx.push(v, v + 2, v + 1, v, v + 3, v + 2); v += 4; per += l; }
      const contour = []; for (let i = 0; i < n; i++) contour.push(new THREE.Vector2(b.p[i * 2], b.p[i * 2 + 1])); const tri = THREE.ShapeUtils.triangulateShape(contour, []);
      for (let i = 0; i < n; i++) { pos.push(b.p[i * 2], y1, b.p[i * 2 + 1]); col.push(...rc); uv.push(0, 0); } for (const t of tri) idx.push(v + t[0], v + t[2], v + t[1]); v += n; }
    if (v) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); const gf = g.toNonIndexed(); gf.computeVertexNormals(); g.dispose(); s.mesh = new THREE.Mesh(gf, bMat); s.mesh.castShadow = s.mesh.receiveShadow = true; scene.add(s.mesh); } else s.mesh = false; }
  // beira de pista: candidatos a arbusto e árvore baixa dos dois lados das ruas (fora de ponte). A conferência de terra firme fica para quando o setor é montado.
  if (ctx.beira > 0) E.forEach((e) => { if (e.br) return; let acc = 0; for (let i = 0; i < e.n3 - 1; i++) { const x0 = e.p[i * 3], z0 = e.p[i * 3 + 1], dx = e.p[i * 3 + 3] - x0, dz = e.p[i * 3 + 4] - z0, len = Math.hypot(dx, dz); if (len < .5) continue;
    for (acc += len; acc > 16; acc -= 16) { const t = Math.max(0, 1 - (acc - 16) / len), px = x0 + dx * t, pz = z0 + dz * t; for (const sd of [1, -1]) { const h = hash(px * sd + 7, pz - 3 * sd); if (h > ctx.beira * .7) continue; const off = e.w + 6 + hash(pz, px * sd) * 26, x = px - dz / len * off * sd, z = pz + dx / len * off * sd; if (x < AX0 + 4 || x > AX1 - 4 || z < AZ0 + 4 || z > AZ1 - 4) continue; sec(key(x, z)).vg.push(x, z); } } } });
  const inPolyL = (o, x, z) => { let c = false; for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) { if ((o[i + 1] > z) !== (o[j + 1] > z) && x < (o[j] - o[i]) * (z - o[i + 1]) / (o[j + 1] - o[i + 1]) + o[i]) c = !c; } return c; }, onLand = (x, z) => D.land.some((l) => inPolyL(l.o, x, z) && !l.h.some((q) => inPolyL(q, x, z)));
  function buildNear(s) { s.cols = [];
    for (const b of s.b) { if (b.k) continue; const n = b.p.length / 2; let best = null, area = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += b.p[i * 2] * b.p[j * 2 + 1] - b.p[j * 2] * b.p[i * 2 + 1]; } area = Math.abs(area) / 2;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = Math.atan2(b.p[j * 2 + 1] - b.p[i * 2 + 1], b.p[j * 2] - b.p[i * 2]), c = Math.cos(a), sn = Math.sin(a); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (let q = 0; q < n; q++) { const u = b.p[q * 2] * c + b.p[q * 2 + 1] * sn, w = -b.p[q * 2] * sn + b.p[q * 2 + 1] * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, w); v1 = Math.max(v1, w); } const ar = (u1 - u0) * (v1 - v0); if (!best || ar < best.ar) best = { ar, a, c, sn, u0, u1, v0, v1 }; }
      const q = (ang) => ({ x: 0, y: Math.sin(-ang / 2), z: 0, w: Math.cos(-ang / 2) });
      if (area / best.ar > .7) { const um = (best.u0 + best.u1) / 2, vm = (best.v0 + best.v1) / 2; s.cols.push(world.createCollider(RAPIER.ColliderDesc.cuboid((best.u1 - best.u0) / 2, b.h / 2 + 1, (best.v1 - best.v0) / 2).setTranslation(um * best.c - vm * best.sn, LAND + b.h / 2, um * best.sn + vm * best.c).setRotation(q(best.a)).setFriction(.05).setCollisionGroups(0x0002ffff))); }
      else for (let i = 0; i < n; i++) { const j = (i + 1) % n, x0 = b.p[i * 2], z0 = b.p[i * 2 + 1], x1 = b.p[j * 2], z1 = b.p[j * 2 + 1], l = Math.hypot(x1 - x0, z1 - z0); if (l < .6) continue; s.cols.push(world.createCollider(RAPIER.ColliderDesc.cuboid(l / 2, b.h / 2 + 1, .3).setTranslation((x0 + x1) / 2, LAND + b.h / 2, (z0 + z1) / 2).setRotation(q(Math.atan2(z1 - z0, x1 - x0))).setFriction(.05).setCollisionGroups(0x0002ffff))); } }
    s.trees = []; s.veg = []; const far = KIT.veg.map(() => []);
    const put = (k, x, z, sc) => { const nr = nearest(x, z); if (nr && nr.d < nr.w + (k <= 2 ? 5.5 : 3.5)) return; /* nenhuma árvore ou arbusto na pista, no acostamento ou em cabeceira de ponte */ const h = hash(x * 1.3, z * .7), t = { k, x, y: LAND - .05, z, ry: h * 6.28, s: KIT.veg[k].sc * sc * (.8 + h * .5) }; s.veg.push(t); far[k].push(t); };
    for (let i = 0; i < s.t.length; i += 2) { const x = s.t[i], z = s.t[i + 1], h = hash(x, z); put(h < .45 ? 0 : h < .75 ? 1 : 2, x, z, 1); if (hash(z, x) > .62) put(3, x + 2.5 + h * 3, z - 1.5 + h * 4, .8); }
    for (let i = 0; i < s.sh.length; i += 2) { const x = s.sh[i], z = s.sh[i + 1], h = hash(x * .7, z * 1.9); put(h < .5 ? 3 : h < .75 ? 4 : h < .9 ? 1 : 2, x, z, h < .75 ? 1 : .85); }
    for (let i = 0; i < s.vg.length; i += 2) { const x = s.vg[i], z = s.vg[i + 1]; if (!onLand(x, z) || s.b.some((b) => inPolyL(b.p, x, z))) continue; const h = hash(x * 1.7, z * .9); put(h < .46 ? 3 : h < .78 ? 4 : h < .9 ? 0 : 1, x, z, h < .78 ? .75 + h * .5 : .8); }
    far.forEach((list, k) => { const v = KIT.veg[k]; if (!v.far || !list.length) return; const im = new THREE.InstancedMesh(v.far.geo, farMat[k], list.length); list.forEach((t, q) => { O.position.set(t.x, t.y, t.z); O.rotation.set(0, t.ry, 0); O.scale.setScalar(t.s); O.updateMatrix(); im.setMatrixAt(q, O.matrix); }); im.computeBoundingSphere(); scene.add(im); s.trees.push(im); });
    if (s.l.length) { const gl = new THREE.InstancedMesh(glowGeo, glowMat, s.l.length / 3); for (let i = 0; i < s.l.length; i += 3) { s.veg.push({ k: 5, x: s.l[i], y: LAND, z: s.l[i + 1], ry: s.l[i + 2], s: 1.45 }); O.position.set(s.l[i], LAND + 3.42 * 1.45, s.l[i + 1]); O.rotation.set(0, 0, 0); O.scale.setScalar(1); O.updateMatrix(); gl.setMatrixAt(i / 3, O.matrix); } gl.computeBoundingSphere(); scene.add(gl); s.trees.push(gl); }
    for (let i = 0; i < s.m1.length; i += 3) s.veg.push({ k: 7, x: s.m1[i], y: LAND, z: s.m1[i + 1], ry: s.m1[i + 2], s: 1 });
    for (let i = 0; i < s.bn.length; i += 3) s.veg.push({ k: 6, x: s.bn[i], y: LAND, z: s.bn[i + 1], ry: s.bn[i + 2], s: 1 }); }
  function dropNear(s) { for (const c of s.cols) world.removeCollider(c, false); s.cols = null; for (const t of s.trees) { scene.remove(t); t.dispose(); } s.trees = null; s.veg = null; }
  const RB = quality === 'baixa' ? 3 : quality === 'media' ? 4 : 5, RN = quality === 'baixa' ? 1 : 2; let active = 0;
  function update(px, pz) { vegUpdate(px, pz); const cx = Math.floor((px - AX0) / SEC), cz = Math.floor((pz - AZ0) / SEC); let budget = 1, pick = null, pd = 1e9;
    for (let j = cz - RB; j <= cz + RB; j++) for (let i = cx - RB; i <= cx + RB; i++) { if (i < 0 || j < 0 || i >= SW || j >= SH) continue; const s = sectors.get(i + j * SW); if (!s) continue; const d = Math.max(Math.abs(i - cx), Math.abs(j - cz));
      if (d <= RN && !s.cols) { buildNear(s); } if (s.mesh === null && d < pd) { pd = d; pick = s; } }
    if (pick && budget) { buildSector(pick); active++; }
    for (const [k, s] of sectors) { const i = k % SW, j = Math.floor(k / SW), d = Math.max(Math.abs(i - cx), Math.abs(j - cz)); if (s.cols && d > RN + 1) dropNear(s); if (s.mesh && d > RB + 1) { scene.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh = null; active--; } else if (s.mesh === false && d > RB + 1) s.mesh = null; }
    return pick ? 1 : 0; }
  // carga inicial: tudo o que fica perto do ponto de partida já entra antes de o jogo liberar o carro
  function warm(px, pz) { for (let i = 0; i < 400 && update(px, pz); i++); }

  // ------------------------------------------------------------ mapa: desenhado uma vez (terra, água, ruas); o minimapa recorta em volta do carro
  const MK = Math.min(.4, 2000 / (AX1 - AX0)), map = document.createElement('canvas'); map.width = Math.round((AX1 - AX0) * MK); map.height = Math.round((AZ1 - AZ0) * MK);
  { const g = map.getContext('2d'); g.fillStyle = '#12303f'; g.fillRect(0, 0, map.width, map.height); g.fillStyle = '#23261f'; const T = (x, z) => [(x - AX0) * MK, (z - AZ0) * MK];
    for (const l of D.land) { g.beginPath(); for (let i = 0; i < l.o.length; i += 2) { const p = T(l.o[i], l.o[i + 1]); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } g.closePath(); for (const h of l.h) { for (let i = 0; i < h.length; i += 2) { const p = T(h[i], h[i + 1]); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } g.closePath(); } g.fill('evenodd'); }
    g.lineCap = g.lineJoin = 'round'; for (const pass of [4, 3, 2, 5, 1, 0]) { g.strokeStyle = pass >= 3 && pass !== 5 ? '#6d7074' : '#e9e9e6'; g.beginPath(); for (const e of E) { if (e.c !== pass) continue; g.lineWidth = Math.max(pass === 4 ? .6 : 1.2, e.w * 2 * MK); for (let i = 0; i < e.n3; i++) { const p = T(e.p[i * 3], e.p[i * 3 + 1]); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } g.stroke(); g.beginPath(); } } }
  function drawMini(g, W, H, px, pz, yaw, dots, rt, view = 340) { const k = W / (view * 2), sx = (px - AX0 - view) * MK, sz = (pz - AZ0 - view * H / W) * MK; g.fillStyle = '#12303f'; g.fillRect(0, 0, W, H); g.drawImage(map, sx, sz, view * 2 * MK, view * 2 * MK * H / W, 0, 0, W, H);
    const T = (x, z) => [(x - px + view) * k, (z - pz + view * H / W) * k];
    if (rt) { g.strokeStyle = '#ffd400'; g.lineWidth = 4; g.lineJoin = 'round'; g.beginPath(); rt.pts.forEach((p, i) => { const q = T(p[0], p[1]); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke(); const q = T(rt.tx, rt.tz); g.fillStyle = '#ffd400'; g.beginPath(); g.arc(clampN(q[0], 6, W - 6), clampN(q[1], 6, H - 6), 6, 0, 7); g.fill(); }
    for (const d of dots) { const q = T(d[0], d[1]); g.fillStyle = d[2]; g.beginPath(); g.arc(q[0], q[1], 4.5, 0, 7); g.fill(); }
    g.save(); g.translate(W / 2, H / 2); g.rotate(-yaw); g.fillStyle = '#000'; g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 9); g.lineTo(0, 5); g.lineTo(-8, 9); g.closePath(); g.fill(); g.fillStyle = '#ffd400'; g.beginPath(); g.moveTo(0, -8); g.lineTo(5.5, 6.5); g.lineTo(0, 3.5); g.lineTo(-5.5, 6.5); g.closePath(); g.fill(); g.restore(); }
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v));

  return { isSignal, sigState, tick, update, warm, nearest, pose, out, route, path, drawMini, map, MK, area: D.area, LAND, edges: E, nodes: NODES, adj, credit: D.meta.credito, info: () => ({ setores: active, vias: E.length }) };
}
