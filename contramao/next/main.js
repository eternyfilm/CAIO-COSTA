// Costa Run Next-Gen, fase 01: protótipo isolado da versão principal.
// 500 m de estrada litorânea, um carro, física 3D (Rapier) e pipeline de imagem refeito.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, OutputPass } from '../vendor/three/post.js';
import RAPIER from '../vendor/rapier.mjs';
import { createVehicle, stepVehicle, REDLINE } from './vehicle.js';

const $ = (id) => document.getElementById(id), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const h2 = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, z) { const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz); return lerp(lerp(h2(i, j), h2(i + 1, j), u), lerp(h2(i, j + 1), h2(i + 1, j + 1), u), v); }
function fbm(x, z) { let a = .5, s = 0; for (let o = 0; o < 5; o++) { s += a * noise(x, z); x = x * 2.03 + 11.7; z = z * 2.03 - 5.3; a *= .5; } return s; }
const TOUCH = matchMedia('(pointer: coarse)').matches; document.body.classList.toggle('touch', TOUCH);
const say = (t) => { $('loadTxt').textContent = t; };

// ------------------------------------------------------------ renderer e imagem
// Antialiasing por MSAA no alvo HDR, bloom leve, correção de cor, e por último ACES + sRGB (OutputPass).
const QUAL = { baixa: { scale: 1, aa: 0, sh: 1024, bloom: false }, media: { scale: 1.5, aa: 2, sh: 2048, bloom: true }, alta: { scale: 2, aa: 4, sh: 2048, bloom: true } };
let qKey = new URLSearchParams(location.search).get('q') || (TOUCH ? 'media' : 'alta'); if (!QUAL[qKey]) qKey = 'media';
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .82; renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, .15, 3000);
scene.fog = new THREE.FogExp2(0xbdd0e4, .0011);
const gradePass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uAspect: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uAspect; varying vec2 vUv;
    void main(){ vec3 c=texture2D(tDiffuse,vUv).rgb; float l=dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(l),c,.94); c*=mix(vec3(.97,1.,1.05),vec3(1.05,1.,.95),smoothstep(0.,1.2,l)); // sombras frias, altas luzes quentes
      vec2 d=(vUv-.5)*vec2(uAspect,1.); c*=1.-.16*smoothstep(.35,.95,length(d)); gl_FragColor=vec4(c,1.); }`,
});
let composer = null, bloom = null;
function buildComposer() {
  const q = QUAL[qKey], dpr = Math.min(window.devicePixelRatio || 1, q.scale), w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); if (composer) composer.dispose();
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: q.aa }));
  composer.addPass(new RenderPass(scene, camera));
  bloom = q.bloom ? new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), .22, .6, 1.15) : null; if (bloom) composer.addPass(bloom);
  composer.addPass(gradePass); composer.addPass(new OutputPass());
  gradePass.uniforms.uAspect.value = w / h; camera.aspect = w / h; camera.updateProjectionMatrix();
  if (sun.shadow.mapSize.x !== q.sh) { sun.shadow.mapSize.set(q.sh, q.sh); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
}
const SUN = new THREE.Vector3(.554, .743, .376).normalize();
const sun = new THREE.DirectionalLight(0xfff0dc, 3.4); sun.castShadow = true; sun.shadow.bias = -.0003; sun.shadow.normalBias = .06; sun.shadow.radius = 2.5;
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 20, far: 380 }); scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x8a8470, .35));

// ------------------------------------------------------------ carregadores
const texL = new THREE.TextureLoader(), gltfL = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const url = (p) => new URL(p, import.meta.url).href;
const tile = (name, srgb) => { const t = texL.load(url(`../tex/${name}.jpg`)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const TEX = { sand: tile('sand', true), grass: tile('grass', true), rock: tile('rock', true), gravel: tile('gravel', true), asphalt: tile('asphalt', true), asphaltN: tile('asphalt_n', false) };
const gltf = (p) => new Promise((ok, no) => gltfL.load(url(p), ok, undefined, () => no(new Error('não carregou ' + p))));

// ------------------------------------------------------------ estrada: 500 m, do ponto A ao ponto B
const CTRL = [[-250, 10, 4], [-170, -9, 4.6], [-90, 4, 6.4], [-10, 22, 9.2], [70, 12, 12], [150, -11, 10.2], [250, 0, 6.5]];
const HALF = 5.2, WIDE = 6.8, PAD = 15, STEP = 2;
const cat = (a, b, c, d, t) => .5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
const S = []; {
  const n = CTRL.length, P = (i) => CTRL[clamp(i, 0, n - 1)], at = (u) => { const i = Math.min(n - 2, Math.floor(u)), t = u - i; return [0, 1, 2].map((c) => cat(P(i - 1)[c], P(i)[c], P(i + 1)[c], P(i + 2)[c], t)); };
  let last = at(0); S.push({ x: last[0], z: last[1], y: last[2] });
  for (let k = 1; k <= (n - 1) * 600; k++) { const f = at(k / 600); if (Math.hypot(f[0] - last[0], f[1] - last[1]) >= STEP) { S.push({ x: f[0], z: f[1], y: f[2] }); last = f; } }
  let acc = 0; S.forEach((s, i) => { const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z); s.tx = (b.x - a.x) / l; s.tz = (b.z - a.z) / l; s.nx = -s.tz; s.nz = s.tx; s.s = acc; if (i < S.length - 1) acc += Math.hypot(S[i + 1].x - s.x, S[i + 1].z - s.z); });
}
const N = S.length, LEN = S[N - 1].s;
function locate(x, z) { let bi = 0, bd = 1e18; for (let i = 0; i < N; i++) { const d = (S[i].x - x) ** 2 + (S[i].z - z) ** 2; if (d < bd) { bd = d; bi = i; } } const s = S[bi], al = (x - s.x) * s.tx + (z - s.z) * s.tz, o = S[clamp(bi + (al >= 0 ? 1 : -1), 0, N - 1)]; return { i: bi, s, lat: (x - s.x) * s.nx + (z - s.z) * s.nz, y: lerp(s.y, o.y, clamp(Math.abs(al) / STEP, 0, 1)), dist: Math.sqrt(bd) }; }
// relevo: mar do lado +z (direita de quem vai de A a B), encosta e morros do lado -z, de frente para o sol
function heightAt(x, z) {
  const L = locate(x, z), D = L.dist, end = L.i === 0 || L.i === N - 1, reach = end ? PAD + 3 : WIDE + 1.6;
  const hLand = L.y + sstep(reach, reach + 9, D) * (2.5 + 5.5 * noise(x / 38, z / 38)) + sstep(16, 230, D) * (14 + 85 * fbm(x / 190 + 2, z / 190)) + sstep(10, 60, D) * 3 * (fbm(x / 22, z / 22) - .5);
  const hSea = L.y - sstep(reach, 52, D) * (L.y + 4.5) + sstep(reach, 30, D) * sstep(60, 30, D) * 3.5 * (fbm(x / 16, z / 16) - .45) - sstep(52, 160, D) * 9;
  // além das pontas da estrada a troca entre serra e mar é gradual, para não abrir um paredão
  const w = end ? 30 + D * .5 : 2, h = lerp(hSea, hLand, sstep(-w, w, -L.lat));
  return lerp(L.y - .12, h, sstep(reach - 1.5, reach + 1.5, D));
}

// ------------------------------------------------------------ mundo físico
await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), H = 1 / 120; world.timestep = H;
const trimesh = (geo, friction = 1) => world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(geo.attributes.position.array), new Uint32Array(geo.index.array)).setFriction(friction));

// ------------------------------------------------------------ terreno
say('Montando o terreno…');
const timeU = { value: 0 };
{
  const SX = 900, SZ = 620, g = new THREE.PlaneGeometry(SX, SZ, 300, 206).rotateX(-Math.PI / 2).translate(0, 0, 40), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  g.computeVertexNormals(); trimesh(g);
  // a borda do terreno detalhado mergulha sob o anel distante, para não aparecer um degrau no horizonte
  for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i)) > SX / 2 - 1 || Math.abs(pos.getZ(i) - 40) > SZ / 2 - 1) pos.setY(i, pos.getY(i) - 14);
  const m = new THREE.MeshStandardMaterial({ roughness: .95, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tSand: { value: TEX.sand }, tGrass: { value: TEX.grass }, tRock: { value: TEX.rock }, uT: timeU });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz; vWN=normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWP; varying vec3 vWN; uniform sampler2D tSand, tGrass, tRock; uniform float uT;
      float hsh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x),mix(hsh(i+vec2(0,1)),hsh(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <map_fragment>', `
      vec3 n=normalize(vWN); float macro=vn(vWP.xz*.014)*.6+vn(vWP.xz*.06)*.4, fine=vn(vWP.xz*.9);
      vec3 sand=texture2D(tSand,vWP.xz*.2).rgb*mix(.85,1.15,macro);
      vec3 gA=texture2D(tGrass,vWP.xz*.16).rgb, gB=texture2D(tGrass,vWP.xz*.021).rgb; vec3 grass=mix(gA,gB,.45)*vec3(.6,.74,.46)*mix(.6,1.15,macro); grass=mix(grass,grass*vec3(1.25,1.1,.7),smoothstep(.55,.8,vn(vWP.xz*.035))*.5); // manchas de capim seco
      vec3 bl=abs(n); bl=pow(bl,vec3(4.)); bl/=bl.x+bl.y+bl.z+.001; vec3 rock=(texture2D(tRock,vWP.zy*.09).rgb*bl.x+texture2D(tRock,vWP.xz*.09).rgb*bl.y+texture2D(tRock,vWP.xy*.09).rgb*bl.z)*mix(.6,1.05,macro);
      float steep=smoothstep(.9,.72,n.y+(fine-.5)*.08), beach=smoothstep(3.4,1.2,vWP.y+macro*1.6);
      vec3 col=mix(grass,rock,steep); col=mix(col,sand,beach*(1.-steep*.5));
      float wave=.3+.28*sin(uT*.8+vWP.x*.05+vn(vWP.xz*.08)*6.); col*=mix(1.,.55,smoothstep(wave+.9,wave,vWP.y)); col=mix(col,vec3(.9,.93,.95),smoothstep(.12,0.,abs(vWP.y-wave))*.7*step(-1.,vWP.y));
      col*=mix(.7,1.,smoothstep(-5.,0.,vWP.y)); diffuseColor.rgb=col;`);
  };
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = true; scene.add(mesh);
  // anel distante, em baixa resolução e sem colisão: fecha o horizonte para o relevo não acabar num degrau
  const far = new THREE.PlaneGeometry(4200, 4200, 210, 210).rotateX(-Math.PI / 2), fp = far.attributes.position;
  for (let i = 0; i < fp.count; i++) { const x = fp.getX(i), z = fp.getZ(i), inside = Math.abs(x) < SX / 2 - 12 && Math.abs(z - 40) < SZ / 2 - 12; fp.setY(i, heightAt(x, z) - (inside ? 5 : .5)); }
  far.computeVertexNormals(); const fm = new THREE.Mesh(far, m); fm.receiveShadow = false; scene.add(fm);
}

// ------------------------------------------------------------ mar
{
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), im = x.createImageData(256, 256);
  const Hn = (a, b) => { let s = 0, f = 1, w = .5; for (let o = 0; o < 4; o++) { const X = a * f / 32, Z = b * f / 32, i = Math.floor(X), j = Math.floor(Z), fx = X - i, fz = Z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz), P = 8 * f, q = (p, r) => h2(((p % P) + P) % P, ((r % P) + P) % P + o * 17); s += w * lerp(lerp(q(i, j), q(i + 1, j), u), lerp(q(i, j + 1), q(i + 1, j + 1), u), v); f *= 2; w *= .5; } return s; };
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const dx = (Hn(i + 1, j) - Hn(i - 1, j)) * 9, dz = (Hn(i, j + 1) - Hn(i, j - 1)) * 9, l = Math.hypot(dx, dz, 1), k = (j * 256 + i) * 4; im.data[k] = (-dx / l * .5 + .5) * 255; im.data[k + 1] = (-dz / l * .5 + .5) * 255; im.data[k + 2] = (1 / l * .5 + .5) * 255; im.data[k + 3] = 255; }
  x.putImageData(im, 0, 0); const nt = new THREE.CanvasTexture(c); nt.wrapS = nt.wrapT = THREE.RepeatWrapping;
  const m = new THREE.MeshStandardMaterial({ color: 0x0a3644, roughness: .07, metalness: 0, normalMap: nt, normalScale: new THREE.Vector2(.5, .5), envMapIntensity: 1.2 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = timeU;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uT;')
      .replace('#include <normal_fragment_maps>', `{ vec3 a=texture2D(normalMap,vWP.xz*.035+vec2(uT*.018,uT*.011)).xyz*2.-1., b=texture2D(normalMap,vWP.xz*.011-vec2(uT*.009,-uT*.006)).xyz*2.-1., c=texture2D(normalMap,vWP.xz*.13+vec2(-uT*.03,uT*.02)).xyz*2.-1.; vec3 nn=normalize(vec3((a.xy+b.xy*1.3+c.xy*.5)*normalScale.x,1.)); normal=normalize((viewMatrix*vec4(nn.x,nn.z,-nn.y,0.)).xyz); }`);
  };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000).rotateX(-Math.PI / 2), m); sea.position.y = .2; scene.add(sea);
}

// ------------------------------------------------------------ pista: faixa de asfalto, acostamento e balões de retorno
{
  const pos = [], uv = [], idx = [];
  for (let i = 0; i < N; i++) { const s = S[i]; for (const o of [-WIDE, WIDE]) { pos.push(s.x + s.nx * o, s.y, s.z + s.nz * o); uv.push(o, s.s / 9); } if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  for (const s of [S[0], S[N - 1]]) { const c0 = pos.length / 3; pos.push(s.x, s.y + .004, s.z); uv.push(3.6, 0); for (let k = 0; k <= 40; k++) { const a = k / 40 * Math.PI * 2; pos.push(s.x + Math.cos(a) * PAD, s.y + .004, s.z + Math.sin(a) * PAD); uv.push(3.6 + .9 * Math.abs(Math.sin(a * 2)), k); if (k) idx.push(c0, c0 + k + 1, c0 + k); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); trimesh(g, 1);
  const m = new THREE.MeshStandardMaterial({ roughness: .84, metalness: 0, normalMap: TEX.asphaltN, normalScale: new THREE.Vector2(.9, .9), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tAsp: { value: TEX.asphalt }, tGrav: { value: TEX.gravel } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRU; varying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRU=uv; vWP=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vRU; varying vec3 vWP; uniform sampler2D tAsp, tGrav;
      float hsh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x),mix(hsh(i+vec2(0,1)),hsh(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <map_fragment>', `
      { float x=vRU.x, ax=abs(x), s=vRU.y*9.; float wear=vn(vec2(x*1.3,s*.25))*.6+vn(vec2(x*6.,s*2.))*.4;
        vec3 a1=texture2D(tAsp,vWP.xz*.21).rgb, a2=texture2D(tAsp,vWP.xz*.037).rgb; vec3 asp=mix(a1,a2,.35)*.8*mix(.82,1.12,vn(vWP.xz*.05));
        asp*=1.-.18*smoothstep(.8,.15,abs(ax-2.5)); asp=mix(asp,asp*.6,smoothstep(.72,.9,vn(vec2(x*.7,s*.05)))*.5); // trilhas de pneu e remendos
        float dash=step(.45,fract(s/12.)); float edge=smoothstep(.09,.05,abs(ax-${(HALF - .35).toFixed(2)})), cen=smoothstep(.08,.04,abs(ax-.14))*mix(1.,dash,step(.5,fract(s/240.+.25))), paint=smoothstep(.2,.55,wear);
        asp=mix(asp,vec3(.74,.74,.7),edge*paint*.9); asp=mix(asp,vec3(.76,.55,.08),cen*paint*.9);
        vec3 grav=texture2D(tGrav,vWP.xz*.3).rgb; grav=mix(vec3(dot(grav,vec3(.33))),grav,.35)*.6; float sh=smoothstep(${(HALF - .1).toFixed(2)},${(HALF + .3).toFixed(2)},ax+vn(vec2(s*.6,x))*.35)*step(ax,3.5+3.3);
        diffuseColor.rgb=mix(asp,grav,sh); }`);
  };
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; scene.add(mesh);
}

// ------------------------------------------------------------ modelos escaneados (Poly Haven, CC0), sempre instanciados
const D = new THREE.Object3D(), MX = new THREE.Matrix4(), stats = { inst: 0 };
async function place(name, list, o = {}) {
  if (!list.length) return null; const g = await gltf(`assets/${name}.glb`); g.scene.updateMatrixWorld(true);
  const chunks = new Map(); for (const p of list) { const k = Math.floor((p.x + 450) / 150); if (!chunks.has(k)) chunks.set(k, []); chunks.get(k).push(p); }
  const meshes = []; g.scene.traverse((m) => { if (m.isMesh) meshes.push(m); });
  for (const m of meshes) for (const part of chunks.values()) { const im = new THREE.InstancedMesh(m.geometry, m.material, part.length);
    part.forEach((p, i) => { D.position.set(p.x, p.y, p.z); D.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0, 'YXZ'); D.scale.setScalar(p.s || 1); D.updateMatrix(); MX.multiplyMatrices(D.matrix, m.matrixWorld); im.setMatrixAt(i, MX); });
    im.castShadow = o.cast !== false; im.receiveShadow = true; im.computeBoundingSphere(); if (m.material.envMapIntensity !== undefined) m.material.envMapIntensity = o.env ?? .7; scene.add(im); }
  stats.inst += list.length; return g;
}
const onGround = (x, z, sink = 0) => ({ x, z, y: heightAt(x, z) - sink });
async function dress() {
  // mureta de concreto do lado do mar, peça a peça, com colisão
  const bar = await gltf('assets/concrete_road_barrier_02.glb'), bb = new THREE.Box3().setFromObject(bar.scene), size = bb.getSize(new THREE.Vector3()), alongX = size.x > size.z, len = Math.max(size.x, size.z) * .99, barL = [];
  for (let d = 4; d < LEN - 4; d += len) { const i = clamp(Math.round(d / STEP), 0, N - 1), s = S[i], x = s.x + s.nx * (WIDE - .35), z = s.z + s.nz * (WIDE - .35), ry = Math.atan2(s.tx, s.tz); barL.push({ x, y: s.y - .02, z, ry: ry + (alongX ? Math.PI / 2 : 0) });
    world.createCollider(RAPIER.ColliderDesc.cuboid(.28, size.y / 2, len / 2).setTranslation(x, s.y + size.y / 2, z).setRotation({ x: 0, y: Math.sin(ry / 2), z: 0, w: Math.cos(ry / 2) }).setFriction(.25)); }
  const L = { hyd: [], cliff: [], face1: [], face2: [], rock7: [], rock9: [], bould: [], roo: [], fern: [], tree: [] };
  for (let i = 5; i < N - 5; i++) { const s = S[i], P = (o) => [s.x + s.nx * o, s.z + s.nz * o]; // o < 0: lado da serra; o > 0: lado do mar
    // paredão de corte: faces de rocha encostadas no barranco, com a frente (+z do modelo) virada para a pista
    if (i % 6 === 0) { const r = h2(i, 1), [x, z] = P(-(WIDE + 4.2 + r * 2.5)); (r < .36 ? L.face1 : r < .72 ? L.face2 : L.cliff).push({ ...onGround(x, z, .7), ry: Math.atan2(s.nx, s.nz) + (h2(i, 2) - .5) * .5, s: r < .72 ? 1.5 + h2(i, 3) * .9 : .9 + h2(i, 3) * .4 }); }
    // pedras soltas na encosta que desce para o mar
    if (i % 3 === 1) { const [x, z] = P(WIDE + 3 + h2(i, 4) * 26), y = heightAt(x, z); if (y > .4) (h2(i, 5) < .5 ? L.bould : L.rock7).push({ x, y: y - .25, z, ry: h2(i, 6) * 6.28, s: h2(i, 5) < .5 ? 2.2 + h2(i, 7) * 3 : 7 + h2(i, 7) * 9 }); }
    for (let k = 0; k < (i % 2 ? 2 : 1); k++) { const r = h2(i * 7 + k, 11), sea = h2(i * 3 + k, 12) < .3, off = sea ? WIDE + 1.4 + r * 18 : -(WIDE + 9 + r * r * 80), [x, z] = P(off), y = heightAt(x, z); if (y < 1.4) continue;
      const t = h2(i * 5 + k, 13), it = { x, y: y - .05, z, ry: t * 6.28, s: 1 + h2(i + k, 14) * .9 };
      if (t < .55) L.fern.push({ ...it, s: it.s * 1.6 }); else if (t < .9) L.roo.push({ ...it, s: it.s * 1.7 }); else L.rock9.push({ ...it, y: y - .2, s: 6 + t * 8 }); }
    if (i % 6 === 2) { const r = h2(i, 21), [x, z] = P(-(WIDE + 10 + r * 60)); L.tree.push({ ...onGround(x, z, .2), ry: r * 6.28, s: 3.2 + h2(i, 22) * 1.8 }); }
    if (i % 14 === 9) { const r = h2(i, 23), [x, z] = P(WIDE + 2.2 + r * 3), y = heightAt(x, z); if (y > 2) L.tree.push({ x, y: y - .2, z, ry: r * 6.28, s: 2.6 + h2(i, 24) * 1.2 }); }
  }
  for (const s of [S[3], S[N - 4]]) L.hyd.push({ ...onGround(s.x - s.nx * (PAD - 2), s.z - s.nz * (PAD - 2)), ry: Math.atan2(s.tx, s.tz) });
  // rochas grandes e troncos também têm colisão aproximada
  for (const p of L.bould) world.createCollider(RAPIER.ColliderDesc.ball(p.s * .16).setTranslation(p.x, p.y + p.s * .08, p.z));
  for (const p of L.tree) world.createCollider(RAPIER.ColliderDesc.cylinder(1.5, .16 * p.s * .5).setTranslation(p.x, p.y + 1.5, p.z));
  for (const p of [...L.face1, ...L.face2, ...L.cliff]) world.createCollider(RAPIER.ColliderDesc.ball(1.6 * p.s).setTranslation(p.x, p.y + .6 * p.s, p.z));
  await Promise.all([place('concrete_road_barrier_02', barL), place('fire_hydrant', L.hyd), place('namaqualand_cliff_01', L.cliff), place('rock_face_01', L.face1), place('rock_face_02', L.face2), place('rock_07', L.rock7, { cast: false }), place('rock_09', L.rock9, { cast: false }), place('namaqualand_boulders_01', L.bould),
    place('wild_rooibos_bush', L.roo, { cast: false }), place('fern_02', L.fern, { cast: false }), place('quiver_tree_02', L.tree)]);
}

// ------------------------------------------------------------ carro: modelo GLB, rodas independentes
say('Carregando o carro…');
const car = new THREE.Group(), wheels = []; scene.add(car);
let veh = null;
const startAt = (i) => { const s = S[i]; return { pos: { x: s.x, y: s.y + .25, z: s.z }, yaw: Math.atan2(-s.tx, -s.tz) }; };
async function loadCar() {
  const g = await gltf('../models/supra.glb'), m = g.scene; m.updateMatrixWorld(true);
  m.traverse((x) => { if (!x.isMesh) return; x.castShadow = true; x.receiveShadow = true; const mt = x.material;
    if (mt.name === 'PAINTMAIN') { x.material = new THREE.MeshPhysicalMaterial({ color: 0xf4b6c8, metalness: .55, roughness: .38, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.15 }); }
    else if (mt.emissive && /light|lamp|tail|brake/i.test(mt.name) && !/disk/i.test(mt.name)) { mt.emissiveIntensity = Math.max(mt.emissiveIntensity, 1); }
    else if (mt.envMapIntensity !== undefined) mt.envMapIntensity = 1; });
  const ws = []; m.traverse((x) => { if (x.name.startsWith('WHEEL_')) ws.push(x); });
  const P = new THREE.Vector3(), spec = [];
  for (const x of ws) { let sp = null; x.traverse((y) => { if (y.name.startsWith('SPIN_')) sp = y; }); x.getWorldPosition(P); car.add(x); x.position.copy(P); const front = x.name[6] === 'F'; wheels.push({ pivot: x, spin: sp, front, y0: P.y, ang: 0 }); spec.push({ x: P.x, z: P.z, front }); }
  car.add(m);
  const st = startAt(8); veh = createVehicle(RAPIER, world, { ...st, wheels: spec, radius: wheels[0] ? wheels[0].y0 : .34 });
}
function reset(i) { const st = startAt(i ?? clamp(locate(veh.body.translation().x, veh.body.translation().z).i, 4, N - 5)); veh.body.setTranslation(st.pos, true); veh.body.setRotation({ x: 0, y: Math.sin(st.yaw / 2), z: 0, w: Math.cos(st.yaw / 2) }, true); veh.body.setLinvel({ x: 0, y: 0, z: 0 }, true); veh.body.setAngvel({ x: 0, y: 0, z: 0 }, true); veh.gear = 1; camSnap = true; }
// sombra de contato: mancha escura colada no chão sob o carro
const blob = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d'), g2 = x.createRadialGradient(32, 32, 3, 32, 32, 31); g2.addColorStop(0, 'rgba(0,0,0,.8)'); g2.addColorStop(.6, 'rgba(0,0,0,.5)'); g2.addColorStop(1, 'rgba(0,0,0,0)'); x.scale(1, 2); x.fillStyle = g2; x.fillRect(0, 0, 64, 64); const m = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 5.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.renderOrder = 2; scene.add(m); return m; })();

// ------------------------------------------------------------ entrada
const keys = {}, pad = { l: 0, r: 0, gas: 0, brk: 0, hb: 0 }; let steerIn = 0, camMode = 0, camSnap = true, driftMode = false, showStats = true;
addEventListener('keydown', (e) => { keys[e.code] = true; if (e.code === 'KeyC') camMode = (camMode + 1) % 3; if (e.code === 'KeyR') reset(); if (e.code === 'KeyT') { showStats = !showStats; $('stats').style.display = showStats ? '' : 'none'; } if (e.code === 'KeyQ') { const k = Object.keys(QUAL); qKey = k[(k.indexOf(qKey) + 1) % k.length]; buildComposer(); } if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); });
addEventListener('keyup', (e) => { keys[e.code] = false; });
for (const [id, k] of [['bL', 'l'], ['bR', 'r'], ['bGas', 'gas'], ['bBrk', 'brk'], ['bHb', 'hb']]) { const el = $(id), set = (v) => (e) => { e.preventDefault(); pad[k] = v; el.classList.toggle('hit', !!v); }; el.addEventListener('pointerdown', set(1)); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, set(0)); }
for (const ev of ['gesturestart', 'dblclick']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });

// ------------------------------------------------------------ câmera de perseguição com peso
const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), yaw: 0, dist: 5.6, fov: 55, aLong: 0, uPrev: 0, kick: 0 }, T3 = new THREE.Vector3(), Q = new THREE.Quaternion(), FW = new THREE.Vector3(), UP = new THREE.Vector3();
function updateCam(dt) {
  const t = veh.body.translation(), v = veh.body.linvel(), sp = veh.speed; Q.copy(veh.body.rotation()); FW.set(0, 0, -1).applyQuaternion(Q); UP.set(0, 1, 0).applyQuaternion(Q);
  const yaw = Math.atan2(-FW.x, -FW.z), a = clamp((veh.fwd - cam.uPrev) / Math.max(dt, 1e-3), -25, 25); cam.uPrev = veh.fwd; cam.aLong = lerp(cam.aLong, a, 1 - Math.exp(-4 * dt));
  if (camMode === 2) { // capô: presa à carroceria
    camera.position.set(t.x, t.y, t.z).addScaledVector(UP, 1.02).addScaledVector(FW, .25); T3.set(t.x, t.y, t.z).addScaledVector(FW, 30).addScaledVector(UP, .75); camera.up.copy(UP); camera.lookAt(T3); cam.pos.copy(camera.position); cam.fov = lerp(cam.fov, 62 + 14 * Math.min(1, sp / 75), 1 - Math.exp(-4 * dt));
  } else {
    // a câmera persegue a direção do movimento, não a do nariz: no drift ela mostra a lateral do carro
    const vyaw = sp > 5 && veh.fwd > 0 ? Math.atan2(-v.x, -v.z) : yaw, want = yaw + clamp(angDiff(vyaw, yaw), -.9, .9) * .7;
    cam.yaw = camSnap ? want : cam.yaw + angDiff(want, cam.yaw) * (1 - Math.exp(-(3.4 + sp * .05) * dt)); // atraso de rotação: dá peso
    const far = camMode === 1, dist = (far ? 8.4 : 5.4) + sp * .02 + clamp(cam.aLong, -14, 10) * .055, hgt = (far ? 2.7 : 1.55) + sp * .004; cam.dist = lerp(cam.dist, dist, camSnap ? 1 : 1 - Math.exp(-3.2 * dt));
    T3.set(t.x + Math.sin(cam.yaw) * cam.dist, t.y + hgt, t.z + Math.cos(cam.yaw) * cam.dist);
    if (camSnap) cam.pos.copy(T3); else { const k = 1 - Math.exp(-12 * dt); cam.pos.x = lerp(cam.pos.x, T3.x, k); cam.pos.z = lerp(cam.pos.z, T3.z, k); cam.pos.y = lerp(cam.pos.y, T3.y, 1 - Math.exp(-4.5 * dt)); } // a altura assenta mais devagar que a posição
    cam.pos.y = Math.max(cam.pos.y, heightAt(cam.pos.x, cam.pos.z) + .7);
    cam.kick *= Math.exp(-6 * dt); const sh = (sp / 80) ** 3 * .035 + cam.kick, tt = performance.now() * .001;
    camera.position.copy(cam.pos); camera.position.x += (Math.sin(tt * 31) + Math.sin(tt * 47.3)) * .5 * sh; camera.position.y += (Math.sin(tt * 37.7) + Math.sin(tt * 53.1)) * .5 * sh;
    T3.set(t.x, t.y + .95, t.z).addScaledVector(FW, 3.5 + sp * .06); T3.x -= Math.cos(yaw) * veh.steer * 2.2; T3.z += Math.sin(yaw) * veh.steer * 2.2; // olha para dentro da curva
    cam.look.lerp(T3, camSnap ? 1 : 1 - Math.exp(-10 * dt)); camera.up.set(0, 1, 0); camera.lookAt(cam.look); camera.rotateZ(clamp(-veh.slip * .06, -.05, .05));
    cam.fov = lerp(cam.fov, 52 + 22 * Math.min(1, sp / 78) ** 1.5 + clamp(cam.aLong, 0, 10) * .35, camSnap ? 1 : 1 - Math.exp(-3 * dt));
  }
  camSnap = false; if (Math.abs(camera.fov - cam.fov) > .02) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
}

// ------------------------------------------------------------ laço principal
say('Carregando céu e cenário…');
const [hdr, bg] = await Promise.all([new Promise((ok) => new HDRLoader().load(url('../tex/norte_env.hdr'), ok, undefined, () => ok(null))), new Promise((ok, no) => texLoaderSky(ok, no)), loadCar(), dress()]);
function texLoaderSky(ok, no) { texL.load(url('../tex/norte_sky.jpg'), ok, undefined, () => no(new Error('céu não carregou'))); }
bg.mapping = THREE.EquirectangularReflectionMapping; bg.colorSpace = THREE.SRGBColorSpace; scene.background = bg; scene.backgroundIntensity = 1.05;
{ const pm = new THREE.PMREMGenerator(renderer); if (hdr) hdr.mapping = THREE.EquirectangularReflectionMapping; scene.environment = pm.fromEquirectangular(hdr || bg).texture; scene.environmentIntensity = 1; pm.dispose(); }
buildComposer(); addEventListener('resize', buildComposer);
for (let i = 0; i < 90; i++) { stepVehicle(veh, {}, H); world.step(); } // assenta a suspensão antes de mostrar
$('load').style.opacity = 0; setTimeout(() => $('load').remove(), 600);

let last = performance.now(), acc = 0, fN = 0, fT = 0, fps = 0, ms = 0, lastV = 0;
const gpu = 'gpu' in navigator ? 'disponível' : 'indisponível';
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.1, (now - last) / 1000); last = now; const t0 = performance.now();
  const kS = ((keys.ArrowLeft || keys.KeyA || pad.l) ? 1 : 0) - ((keys.ArrowRight || keys.KeyD || pad.r) ? 1 : 0); steerIn += clamp(kS - steerIn, -dt * (kS ? 3.2 : 6), dt * (kS ? 3.2 : 6));
  driftMode = !!(keys.ShiftLeft || keys.ShiftRight);
  const inp = { steer: steerIn, gas: (keys.ArrowUp || keys.KeyW || pad.gas) ? 1 : 0, brake: (keys.ArrowDown || keys.KeyS || pad.brk) ? 1 : 0, hb: !!(keys.Space || pad.hb), drift: driftMode };
  acc += dt; let n = 0; while (acc >= H && n < 12) { stepVehicle(veh, inp, H); world.step(); acc -= H; n++; } if (n === 12) acc = 0;
  const t = veh.body.translation(), q = veh.body.rotation(); car.position.set(t.x, t.y, t.z); car.quaternion.set(q.x, q.y, q.z, q.w);
  if (t.y < -1.5 || locate(t.x, t.z).dist > 150) reset();
  // batida: a perda brusca de velocidade sacode a câmera
  const dv = Math.abs(veh.speed - lastV); if (dv > 2.2) cam.kick = Math.min(.35, dv * .03); lastV = veh.speed;
  wheels.forEach((w, i) => { w.ang -= veh.fwd / veh.rw * dt * (inp.hb && !w.front ? 0 : 1); w.pivot.position.y = w.y0 - clamp(veh.susp[i], -.12, .14); w.pivot.rotation.y = w.front ? veh.steer : 0; if (w.spin) w.spin.rotation.x = w.ang; });
  blob.position.set(t.x, t.y + .03, t.z); blob.quaternion.copy(car.quaternion);
  // a luz do sol e a sombra acompanham o carro
  sun.target.position.set(Math.round(t.x), t.y, Math.round(t.z)); sun.position.copy(sun.target.position).addScaledVector(SUN, 190);
  updateCam(dt); timeU.value = now / 1000;
  renderer.info.reset(); composer.render(dt);
  $('spd').textContent = Math.round(veh.speed * 3.6); $('gear').textContent = veh.reverse ? 'R' : veh.speed < .5 && !inp.gas ? 'N' : veh.gear; $('rpm').firstChild.style.width = clamp(veh.rpm / REDLINE, 0, 1) * 100 + '%';
  ms += performance.now() - t0; fN++; fT += dt; if (fT >= 1) { fps = fN / fT; const r = renderer.info.render; if (showStats) $('stats').textContent = `${fps.toFixed(0)} fps · ${(ms / fN).toFixed(1)} ms de CPU por quadro\n${r.calls} draw calls · ${(r.triangles / 1000).toFixed(0)} mil triângulos\nqualidade ${qKey} · ${renderer.domElement.width}x${renderer.domElement.height} · MSAA ${QUAL[qKey].aa}x\n${stats.inst} instâncias de modelos · WebGPU ${gpu}`; window.__next.fps = fps; window.__next.info = { calls: r.calls, tris: r.triangles }; fN = 0; fT = 0; ms = 0; }
}
window.__next = { gltf, THREE, veh, keys, reset, S, get camMode() { return camMode; }, set camMode(v) { camMode = v; }, fps: 0, info: null };
requestAnimationFrame(frame);
