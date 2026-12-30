// Costa Run Next-Gen, fase 02: realismo visual, câmera e imersão. A fase 01 continua em ../next/.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import RAPIER from '../vendor/rapier.mjs';
import { createVehicle, stepVehicle, REDLINE, PROFILES } from './vehicle.js';
import { loadCar, loadRegistry, descartaCarro } from './cars.js';
import { createModes } from './modes.js';
import { SB } from './modes.js';
import { buildOpen, loadKit } from './world.js';
import { AUTODROMO, criaAutodromo } from './autodromo.js';

const $ = (id) => document.getElementById(id), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const h2 = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, z) { const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz); return lerp(lerp(h2(i, j), h2(i + 1, j), u), lerp(h2(i, j + 1), h2(i + 1, j + 1), u), v); }
function fbm(x, z) { let a = .5, s = 0; for (let o = 0; o < 5; o++) { s += a * noise(x, z); x = x * 2.03 + 11.7; z = z * 2.03 - 5.3; a *= .5; } return s; }
const TOUCH = matchMedia('(pointer: coarse)').matches; document.body.classList.toggle('touch', TOUCH);
const say = (t) => { $('loadTxt').textContent = t; }, qs = new URLSearchParams(location.search);
const store = { get: (k, d) => { try { const v = localStorage.getItem('crn2.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem('crn2.' + k, JSON.stringify(v)); } catch (e) {} } };

// ------------------------------------------------------------ opções
const QUAL = { // leve: celulares fracos. baixa e média: celulares comuns. alta: celular topo de linha e notebook. ultra: PC com placa dedicada.
  leve: { ao: false, nome: 'Leve', base: 'baixa', scale: .75, aa: 0, sh: 512, bloom: false, grass: 0, lod: 32, veg: .3, far: 60, beira: 0 },
  baixa: { ao: false, nome: 'Baixa', base: 'baixa', scale: 1, aa: 0, sh: 1024, bloom: false, grass: 14000, lod: 45, veg: .5, far: 80, beira: .35 },
  media: { ao: true, nome: 'Média', base: 'media', scale: 1.5, aa: 2, sh: 2048, bloom: true, grass: 30000, lod: 60, veg: .75, far: 125, beira: .6 },
  alta: { ao: true, nome: 'Alta', base: 'alta', scale: 2, aa: 4, sh: 4096, bloom: true, grass: 52000, lod: 90, veg: 1, far: 200, beira: 1 },
  ultra: { ao: true, nome: 'Ultra', base: 'alta', scale: 3, aa: 4, sh: 4096, bloom: true, grass: 70000, lod: 120, veg: 1, far: 260, beira: 1 } };
const opt = { auto: !qs.get('q') && store.get('qauto', true), q: qs.get('q') || store.get('q', TOUCH ? 'baixa' : 'media'), hora: qs.get('hora') || store.get('hora', 'tarde'), clima: qs.get('clima') || store.get('clima', 'seco'), blur: store.get('blur', true), camRe: !!store.get('camre', 1), motor: store.get('motor', 2), stats: qs.has('stats') };
if (!QUAL[opt.q]) opt.q = 'media';
// Celular: se a página morreu no meio de uma corrida (a marca ficou ligada), reabre no gráfico Leve.
const CAIU = TOUCH && store.get('emcorrida', 0); if (CAIU) { opt.q = 'leve'; store.set('q', 'leve'); store.set('emcorrida', 0); }
const marca = (v) => { if (TOUCH) store.set('emcorrida', v); };
addEventListener('pagehide', () => marca(0));
// Duas luzes do dia. Cada uma tem o seu céu fotografado, direção do sol, neblina e exposição.
const LOOKS = {
  tarde: { name: 'Fim de tarde', sky: 'tex/tarde', sun: [.804, .183, .566], sunCol: 0xffb777, sunI: 6.6, hemi: [0xb9c4dd, 0x6a5a48, .26], fog: [.72, .57, .46], glow: [1.0, .62, .3], den: .0013, expo: .86, env: .9, bgI: 1.25, grade: [1.07, 1.0, .91] },
  noite: { name: 'Noite', night: 1, sky: 'tex/tarde', sun: [-.35, .72, .42], sunCol: 0x8fa8ff, sunI: .5, hemi: [0x2a3a66, 0x0b0c12, .5], fog: [.015, .022, .045], glow: [.08, .1, .18], den: .001, expo: 1.05, env: .14, bgI: .035, grade: [.88, .97, 1.18] },
  dia: { name: 'Dia claro', sky: '../tex/norte', sun: [.554, .743, .376], sunCol: 0xfff0dc, sunI: 4.3, hemi: [0xcfe0ff, 0x8a8470, .22], fog: [.72, .8, .9], glow: [1, .95, .85], den: .0008, expo: .9, env: .92, bgI: 1.05, grade: [1, 1, 1] },
};
if (!LOOKS[opt.hora]) opt.hora = 'tarde';
// dirigibilidade: perfil escolhido e ajustes finos por cima dele (sensibilidade, resposta, suavização, assistência de drift)
opt.perfil = qs.get('perfil') || store.get('perfil', 'sport'); if (!PROFILES[opt.perfil]) opt.perfil = 'sport';
opt.tune = store.get('tune.' + opt.perfil, null) || {};
const TUNE = [['sens', 'Sensibilidade', .6, 1.5], ['resp', 'Resposta da direção', 0, 1], ['smooth', 'Suavização', 0, 1], ['drift', 'Assistência de drift', 0, 1]];
function applyTune() { if (veh) Object.assign(veh.tune, PROFILES[opt.perfil], opt.tune); }

// ------------------------------------------------------------ renderer e pipeline de imagem
// Cena em HDR com MSAA e textura de profundidade. Um passe final faz, nesta ordem: motion blur por reprojeção,
// neblina atmosférica com espalhamento na direção do sol, bloom, exposição, correção de cor, ACES e sRGB.
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, .2, 3200); let HORIZ = null;
const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.shadow.bias = -.0004; sun.shadow.normalBias = .08; sun.shadow.radius = 2.5; scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, .4); scene.add(hemi);
const SUN = new THREE.Vector3(0, 1, 0);
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), fsScene = new THREE.Scene(), fsq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); fsq.frustumCulled = false; fsScene.add(fsq);
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const mat = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
const bright = mat('uniform sampler2D t; uniform vec2 px; varying vec2 vUv; void main(){ vec3 c=(texture2D(t,vUv+px*vec2(-1,-1)).rgb+texture2D(t,vUv+px*vec2(1,-1)).rgb+texture2D(t,vUv+px*vec2(-1,1)).rgb+texture2D(t,vUv+px*vec2(1,1)).rgb)*.25; float l=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(min(c*smoothstep(1.1,2.4,l),vec3(12.)),1.); }', { t: { value: null }, px: { value: new THREE.Vector2() } });
const blur = mat('uniform sampler2D t; uniform vec2 d; varying vec2 vUv; void main(){ vec3 c=texture2D(t,vUv).rgb*.227; c+=(texture2D(t,vUv+d*1.38).rgb+texture2D(t,vUv-d*1.38).rgb)*.316; c+=(texture2D(t,vUv+d*3.23).rgb+texture2D(t,vUv-d*3.23).rgb)*.07; gl_FragColor=vec4(c,1.); }', { t: { value: null }, d: { value: new THREE.Vector2() } });
const U = { tScene: { value: null }, tDepth: { value: null }, tBloom: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uInvView: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3() }, uFog: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Vector3() }, uDen: { value: .001 }, uExpo: { value: .8 }, uBlur: { value: 0 }, uBloom: { value: 0 }, uAspect: { value: 1 }, uCar: { value: new THREE.Vector3() }, uGrade: { value: new THREE.Vector3(1, 1, 1) }, uTime: { value: 0 }, uSpeed: { value: 0 }, uAO: { value: 0 }, uFogK: { value: 1 }, uCor: { value: 1 }, uProj: { value: new THREE.Matrix4() } };
const final = mat(`
  uniform sampler2D tScene, tDepth, tBloom; uniform mat4 uInvProj, uInvView, uPrevVP; uniform vec3 uCam, uSun, uFog, uGlow, uCar, uGrade; uniform float uDen, uExpo, uBlur, uBloom, uAspect, uTime, uSpeed, uAO, uFogK, uCor; uniform mat4 uProj; varying vec2 vUv;
  vec3 vpos(vec2 uv){ vec4 p=uInvProj*vec4(uv*2.-1.,texture2D(tDepth,uv).x*2.-1.,1.); return p.xyz/p.w; }
  vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
  float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
  void main(){
    float d=texture2D(tDepth,vUv).x; vec4 v=uInvProj*vec4(vUv*2.-1.,d*2.-1.,1.); v/=v.w; vec3 wp=(uInvView*vec4(v.xyz,1.)).xyz; vec3 dir=normalize(wp-uCam); float dist=length(wp-uCam);
    // motion blur: para onde este ponto do mundo estava no quadro anterior. O carro fica fora (máscara em volta dele).
    vec4 pc=uPrevVP*vec4(wp,1.); vec2 vel=(vUv-(pc.xy/pc.w*.5+.5))*uBlur; float vl=length(vel); vel*=min(1.,.045/max(vl,1e-5));
    vec2 cd=(vUv-uCar.xy)*vec2(uAspect,1.); vel*=smoothstep(uCar.z,uCar.z*1.9,length(cd));
    vec3 c=vec3(0.); float j=hash(vUv+uTime)-.5; for(int i=0;i<7;i++){ c+=texture2D(tScene,vUv-vel*((float(i)+j)/6.-.5)).rgb; } c/=7.;
    // oclusão de ambiente: escurece cantos e o encontro do carro e dos prédios com o chão, a partir da profundidade (8 amostras em espiral, raio de 0,9 m)
    if(uAO>0.&&d<.99999&&dist<90.){ vec3 nn=normalize(cross(dFdx(v.xyz),dFdy(v.xyz))); float rs=.9*uProj[1][1]*.5/max(-v.z,.5), ao=0., a0=hash(vUv*571.)*6.283;
      for(int i=0;i<8;i++){ float fi=float(i), a=a0+fi*2.4, r=rs*(.25+.75*(fi+.5)/8.); vec3 sp=vpos(vUv+vec2(cos(a)/uAspect,sin(a))*r)-v.xyz; float l2=dot(sp,sp); ao+=max(dot(nn,sp)*inversesqrt(l2+1e-4)-.12,0.)/(1.+l2*.9); }
      c*=1.-uAO*min(1.,ao/8.*2.2)*smoothstep(90.,60.,dist); }
    // neblina: mais densa junto ao chão, puxa para a cor do sol quando se olha na direção dele
    float sunA=max(dot(dir,uSun),0.); vec3 fogC=mix(uFog,uGlow*1.6,pow(sunA,6.)*.75);
    if(d<.99999){ float hf=exp(-max(wp.y,0.)*.012); float f=1.-exp(-dist*uDen*uFogK*mix(.35,1.,hf)); c=mix(c,fogC*uExpoInv(),f); }
    else { c=mix(c,fogC*uExpoInv(),smoothstep(.1,-.02,dir.y)*.55*uFogK); }
    c+=texture2D(tBloom,vUv).rgb*uBloom; c*=uExpo;
    float l=dot(c,vec3(.2126,.7152,.0722)); if(uCor>.5){ c=mix(vec3(l),c,1.15)*uGrade; c*=mix(vec3(.96,.99,1.06),vec3(1.04,1.,.95),smoothstep(0.,1.1,l)); }
    c=aces(c); c=pow(c,vec3(1./2.2));
    if(uCor>.5){ vec2 q=(vUv-.5)*vec2(uAspect,1.); c*=1.-(.2+.12*uSpeed)*smoothstep(.32,.95,length(q)); c+=(hash(vUv*913.+uTime)-.5)*.012; }
    gl_FragColor=vec4(c,1.); }`.replace(/uExpoInv\(\)/g, '1.'), U);
// efeitos com liga e desliga (um por técnica), para comparar antes e depois no próprio jogo
const WET = { value: 0 }; // 0 = pista seca, 1 = chuva: o asfalto escurece e vira espelho
const FX_NOMES = { ao: 'Oclusão de ambiente', sombras: 'Sombras', neblina: 'Neblina e atmosfera', bloom: 'Bloom', cor: 'Cor, vinheta e grão', horizonte: 'Horizonte', reflexos: 'Reflexo do cenário no carro', facho: 'Facho de luz dos faróis' }, FX = {}; for (const k in FX_NOMES) FX[k] = store.get('fx.' + k, true);
let rt = null, rtA = null, rtB = null;
function resize() {
  const q = QUAL[opt.q], menu = typeof state === 'string' && state !== 'play', /* garagem e oficina são cena leve (um carro): sempre nítidas e com bordas suavizadas, em qualquer perfil */ dpr = Math.min(window.devicePixelRatio || 1, menu ? Math.max(q.scale, 2) : q.scale), w = Math.max(2, Math.round(innerWidth * dpr)), h = Math.max(2, Math.round(innerHeight * dpr));
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); for (const r of [rt, rtA, rtB]) if (r) r.dispose();
  rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: menu ? Math.max(q.aa, 4) : q.aa, depthTexture: new THREE.DepthTexture(w, h) });
  const bw = Math.max(2, w >> 2), bh = Math.max(2, h >> 2); rtA = new THREE.WebGLRenderTarget(bw, bh, { type: THREE.HalfFloatType, depthBuffer: false }); rtB = new THREE.WebGLRenderTarget(bw, bh, { type: THREE.HalfFloatType, depthBuffer: false });
  U.tScene.value = rt.texture; U.tDepth.value = rt.depthTexture; U.tBloom.value = rtA.texture; U.uAspect.value = w / h; bright.uniforms.px.value.set(1 / w, 1 / h); blur.userData = { x: 1 / bw, y: 1 / bh };
  camera.aspect = w / h; camera.updateProjectionMatrix();
  if (sun.shadow.mapSize.x !== q.sh) { sun.shadow.mapSize.set(q.sh, q.sh); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
}
const pass = (m, target) => { fsq.material = m; renderer.setRenderTarget(target); renderer.render(fsScene, fsCam); };
const VP = new THREE.Matrix4();
// retrovisor: a cena vista para trás, em baixa resolução e quadro sim, quadro não, desenhada espelhada dentro da moldura do HUD
const mirror = { on: !!store.get('retro', 1), show: false, n: 0, rt: null, cam: new THREE.PerspectiveCamera(22, 3.6, .4, 340), el: document.getElementById('retro'),
  mat: mat(`uniform sampler2D t; uniform float uExpo; varying vec2 vUv; vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    void main(){ vec3 c=texture2D(t,vec2(1.-vUv.x,vUv.y)).rgb*uExpo*.92; c=aces(c); c=pow(c,vec3(1./2.2)); vec2 q=abs(vUv-.5)*2.; c*=1.-.4*pow(max(q.x,q.y),7.); gl_FragColor=vec4(c,1.); }`, { t: { value: null }, uExpo: U.uExpo }) };
function drawMirror() { const M = mirror, cv = renderer.domElement; if (!M.rt) { M.rt = new THREE.WebGLRenderTarget(400, 112, { type: THREE.HalfFloatType }); M.mat.uniforms.t.value = M.rt.texture; }
  if (M.n++ % 2 === 0) { const au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(M.rt); renderer.render(scene, M.cam); renderer.shadowMap.autoUpdate = au; }
  const r = M.el.getBoundingClientRect(), k = cv.width / innerWidth, x = Math.round(r.left * k), w = Math.round(r.width * k), h = Math.round(r.height * k), y = cv.height - Math.round(r.bottom * k); if (w < 4 || h < 4) return;
  renderer.setRenderTarget(null); renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.setScissorTest(true); fsq.material = M.mat; renderer.render(fsScene, fsCam); renderer.setScissorTest(false); renderer.setViewport(0, 0, cv.width, cv.height); }
function render(sc = scene) {
  renderer.setRenderTarget(rt); renderer.render(sc, camera);
  const q = QUAL[opt.q];
  const bl = q.bloom && FX.bloom; U.uAO.value = FX.ao && q.ao ? .7 : 0; U.uFogK.value = FX.neblina ? 1 : 0; U.uCor.value = FX.cor ? 1 : 0; U.uProj.value.copy(camera.projectionMatrix); if (sun.castShadow !== FX.sombras) sun.castShadow = FX.sombras; if (HORIZ) HORIZ.G.visible = FX.horizonte;
  if (bl) { bright.uniforms.t.value = rt.texture; pass(bright, rtA); for (let i = 0; i < 2; i++) { blur.uniforms.t.value = rtA.texture; blur.uniforms.d.value.set(blur.userData.x * (1 + i), 0); pass(blur, rtB); blur.uniforms.t.value = rtB.texture; blur.uniforms.d.value.set(0, blur.userData.y * (1 + i)); pass(blur, rtA); } }
  U.uBloom.value = bl ? .32 : 0; U.uInvProj.value.copy(camera.projectionMatrixInverse); U.uInvView.value.copy(camera.matrixWorld); U.uCam.value.copy(camera.position);
  pass(final, null); U.uPrevVP.value.copy(VP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  if (sc === scene && mirror.show) drawMirror();
}

// ------------------------------------------------------------ carregadores
const texL = new THREE.TextureLoader(), gltfL = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const url = (p) => new URL(p, import.meta.url).href;
const tile = (p, srgb) => { const t = texL.load(url(p)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const TEX = { sand: tile('../tex/sand.jpg', true), grass: tile('../tex/grass.jpg', true), rock: tile('../tex/rock.jpg', true), gravel: tile('../tex/gravel.jpg', true), asphalt: tile('../tex/asphalt.jpg', true), asphaltN: tile('../tex/asphalt_n.jpg', false), asphalt2: tile('tex/asphalt2.jpg', true), plaster: tile('tex/plaster.jpg', true), planks: tile('tex/planks.jpg', true), bark: tile('tex/bark.jpg', true), roof: tile('tex/roof.jpg', true) };
const gltf = (p) => new Promise((ok, no) => gltfL.load(/^(https?|blob):/.test(p) ? p : url(p), ok, undefined, () => no(new Error('não carregou ' + p))));

// ------------------------------------------------------------ estrada: 500 m, do ponto A ao ponto B
// Cada mapa é uma estrada (pontos x, z, altura) sobre o mesmo gerador de terreno: mar de um lado, serra do outro.
// Todo mapa é um circuito fechado em volta de uma serra, com o mar por fora: não tem começo nem fim.
// a, b: meios-eixos (m); w: [ondas, força] das curvas; y: [altura base, variação, ondas de sobe e desce]
const loop = (a, b, w, y, n = 44) => Array.from({ length: n }, (_, k) => { const t = k / n * Math.PI * 2, m = 1 + w.reduce((acc, [f, g, ph = 0]) => acc + g * Math.sin(f * t + ph), 0); return [a * Math.cos(t) * m, 40 - b * Math.sin(t) * m, y[0] + y[1] * (.5 - .5 * Math.cos(y[2] * t + (y[3] || 0)))]; });
// Cidade: malha regular de quarteirões. A "pista" que o resto do jogo usa (corrida, trânsito, polícia) é uma rota fechada desenhada sobre as ruas; as outras ruas são chão livre.
const CITY = { X0: -612, Z0: -210, PX: 136, PZ: 100, NX: 10, NZ: 6, W: 8, Y: 6 };
const cityPath = () => { const X = (i) => CITY.X0 + i * CITY.PX, Z = (j) => CITY.Z0 + j * CITY.PZ, C = [[0, 0], [0, 5], [3, 5], [3, 2], [6, 2], [6, 5], [9, 5], [9, 0]].map(([i, j]) => [X(i), Z(j)]), R = 15, out = [], n = C.length;
  for (let kk = 1; kk <= n; kk++) { const k = kk % n, a = C[(k + n - 1) % n], b = C[k], c = C[(k + 1) % n], l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]), d1 = [(b[0] - a[0]) / l1, (b[1] - a[1]) / l1], d2 = [(c[0] - b[0]) / l2, (c[1] - b[1]) / l2], p0 = [b[0] - d1[0] * R, b[1] - d1[1] * R], p1 = [b[0] + d2[0] * R, b[1] + d2[1] * R];
    for (let q = 0; q <= 10; q++) { const t = q / 10, u = 1 - t; out.push([u * u * p0[0] + 2 * u * t * b[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * b[1] + t * t * p1[1], CITY.Y]); } }
  out.unshift([X(0), Z(0) + 170, CITY.Y]); return out; };
const MAPS = {
  brasilia: { name: 'Brasília · Mundo Aberto', tag: 'Ruas reais · 560 km', desc: 'Brasília com a geometria real das ruas: 560 km de vias, da Ponte JK e do Lago Sul até a Esplanada, o Eixo Monumental, a Rodoviária e a Torre de TV.', ctrl: [[304,524,2],[175,199,2],[-12,-148,2],[-181,-400,2],[-384,-645,2],[-548,-766,2],[-1500,-1236,2],[-1544,-1269,2],[-1624,-1345,2],[-1652,-1374,2],[-1650,-1374,2],[-1659,-1382,2],[-1630,-1416,2],[-1618,-1382,2],[-1684,-1333,2],[-1710,-1370,2],[-1678,-1378,2],[-1666,-1366,2],[-1634,-1334,2],[-1627,-1328,2],[-1535,-1244,2],[-1445,-1190,2],[-557,-757,2],[-345,-585,2],[-123,-300,2],[128,125,2],[342,669,2],[531,960,2],[549,1058,2],[546,1159,2],[545,1178,2],[542,1205,2],[541,1216,2],[540,1227,2],[539,1240,2],[515,1275,2],[482,1260,2],[504,1211,2],[532,1213,2],[575,1217,2],[598,1219,2],[593,1280,2],[556,1260,2],[555,1245,2],[562,1146,2],[563,1138,2],[564,1120,2],[564,1081,2],[547,962,2],[363,677,2],[304,526,2]], open: 'maps/brasilia.json', spots: [['jk', 'Ponte JK', 298, 509], ['esplanada', 'Esplanada', -4300, -2790], ['congresso', 'Congresso', -3760, -2700], ['rodoviaria', 'Rodoviária', -5655, -3339], ['torre', 'Torre de TV', -6680, -3690], ['lagosul', 'Lago Sul', 1150, 700]] },
  cidade: { name: 'Cidade', tag: 'Ruas e prédios', desc: 'Quarenta e cinco quarteirões, 12 km de ruas e uma avenida principal em circuito. Saia da rota quando quiser: toda rua é dirigível.', ctrl: cityPath(), city: true },
  costa: { name: 'Costa', tag: 'Equilibrado', desc: 'Volta completa da ilha, com curvas médias à beira-mar. Boa para pegar a mão do carro.', ctrl: loop(800, 185, [[5, .07], [9, .035, 1]], [5, 9, 3]) },
  serra: { name: 'Serra', tag: 'Sobe e desce', desc: 'Sobe 70 m até o alto da serra e desce do outro lado. Freio e traçado contam mais que potência.', ctrl: loop(790, 180, [[7, .08], [12, .04, 2]], [6, 70, 1, .6]) },
  veloz: { name: 'Litoral Veloz', tag: 'Alta velocidade', desc: 'Curvas longas e abertas, sem nenhuma freada forte. É aqui que se vê a velocidade final.', ctrl: loop(860, 205, [[3, .03]], [5, 4, 2], 32) },
  mirante: { name: 'Estrada do Mirante', tag: 'Curvas fechadas', desc: 'Uma curva atrás da outra, subindo e descendo. O mapa do drift.', ctrl: loop(780, 175, [[13, .075], [5, .05, 1]], [6, 24, 4], 78) },
  // plano: true = terreno plano, sem mar nem serra; a pista e o cenário vêm de autodromo.js
  autodromo: { name: 'Autódromo', tag: 'Circuito de corrida', desc: 'Pista larga e lisa de autódromo: reta dos boxes de mais de 1 km, um S rápido, um grampo e o curvão final. Zebras, brita nas áreas de escape e arquibancadas vazias esperando a corrida.', ctrl: AUTODROMO.ctrl, plano: true },
};
opt.mapa = qs.get('mapa') || store.get('mapa', 'costa'); if (!MAPS[opt.mapa]) opt.mapa = 'costa';
const IS_CITY = !!MAPS[opt.mapa].city, IS_OPEN = !!MAPS[opt.mapa].open, IS_FLAT = !!MAPS[opt.mapa].plano;
// mundo aberto: os dados (ruas, prédios, água) já vêm processados num arquivo; nada é consultado na internet durante o jogo
const OD = IS_OPEN ? await (await fetch(MAPS[opt.mapa].open)).json() : null;
const CTRL = IS_OPEN ? Array.from({ length: OD.route.length / 3 }, (_, i) => [OD.route[i * 3], OD.route[i * 3 + 1], OD.route[i * 3 + 2]]) : MAPS[opt.mapa].ctrl;
const SX = 2000, SZ = 620, ZC = 40, HM_W = 1000, HM_H = 310;
const HALF = 4.6, WIDE = 6.2, PAD = 15, STEP = 2;
const cat = (a, b, c, d, t) => .5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
const S = []; {
  const n = CTRL.length, P = (i) => CTRL[((i % n) + n) % n], at = (u) => { const i = Math.floor(u), t = u - i; return [0, 1, 2].map((c) => cat(P(i - 1)[c], P(i)[c], P(i + 1)[c], P(i + 2)[c], t)); };
  let last = at(0); S.push({ x: last[0], z: last[1], y: last[2] });
  if (IS_CITY || IS_OPEN) { let p = CTRL[0].slice(), need = STEP; for (let k = 1; k <= n; k++) { const b = CTRL[k % n]; let d = Math.hypot(b[0] - p[0], b[1] - p[1]); while (d >= need) { const t = need / d; p = [p[0] + (b[0] - p[0]) * t, p[1] + (b[1] - p[1]) * t, p[2] + (b[2] - p[2]) * t]; S.push({ x: p[0], z: p[1], y: p[2] }); d -= need; need = STEP; } need -= d; p = b.slice(); } last = [S[S.length - 1].x, S[S.length - 1].z]; }
  else for (let k = 1; k < n * 600; k++) { const f = at(k / 600); if (Math.hypot(f[0] - last[0], f[1] - last[1]) >= STEP) { S.push({ x: f[0], z: f[1], y: f[2] }); last = f; } }
  if (Math.hypot(S[0].x - last[0], S[0].z - last[1]) < STEP * .6) S.pop(); S.push({ x: S[0].x, z: S[0].z, y: S[0].y }); // o último ponto repete o primeiro: o circuito fecha
  const M = S.length - 1, W = (i) => S[((i % M) + M) % M];
  let acc = 0; S.forEach((s, i) => { const a = W(i - 1), b = W(i + 1), l = Math.hypot(b.x - a.x, b.z - a.z); s.tx = (b.x - a.x) / l; s.tz = (b.z - a.z) / l; s.nx = -s.tz; s.nz = s.tx; s.s = acc; if (i < S.length - 1) acc += Math.hypot(S[i + 1].x - s.x, S[i + 1].z - s.z); });
  S.forEach((s, i) => { const a = W(i - 4), b = W(i + 4); s.curv = angDiff(Math.atan2(b.tx, b.tz), Math.atan2(a.tx, a.tz)) / 16; }); // curvatura (rad/m), positiva = curva para a esquerda
  // Curva fechada fica em nível. Com a pista subindo dentro de um grampo, a borda de dentro (raio de 2 m) subia quatro vezes mais rápido que o eixo e virava uma rampa em degraus.
  // A subida é empurrada para antes e depois da curva: cada ponto vai para a média dos vizinhos, e o trecho de curva fechada "puxa" muito mais forte.
  if (!IS_CITY && !IS_OPEN) { const c = S.map((s) => 1 + (Math.max(0, Math.abs(s.curv) - .03) / .015) ** 2), y = new Float64Array(M), z = new Float64Array(M); for (let i = 0; i < M; i++) y[i] = S[i].y;
    for (let k = 0; k < 260; k++) { for (let i = 0; i < M; i++) { const a = (i + M - 1) % M, b = (i + 1) % M, ca = Math.max(c[a], c[i]), cb = Math.max(c[b], c[i]); z[i] = (ca * y[a] + cb * y[b]) / (ca + cb); } for (let i = 0; i < M; i++) y[i] = c[i] > 1.01 || c[(i + 6) % M] > 1.01 || c[(i + M - 6) % M] > 1.01 ? z[i] : lerp(y[i], z[i], .15); }
    for (let i = 0; i < M; i++) S[i].y = y[i]; S[M].y = S[0].y; }
}
const N = S.length, LEN = S[N - 1].s;
function locate(x, z) { let bi = 0, bd = 1e18; for (let i = 0; i < N; i += 8) { const d = (S[i].x - x) ** 2 + (S[i].z - z) ** 2; if (d < bd) { bd = d; bi = i; } } for (let k = -8, b0 = bi; k <= 8; k++) { const i = (((b0 + k) % (N - 1)) + N - 1) % (N - 1), d = (S[i].x - x) ** 2 + (S[i].z - z) ** 2; if (d < bd) { bd = d; bi = i; } } const s = S[bi], al = (x - s.x) * s.tx + (z - s.z) * s.tz, o = S[clamp(bi + (al >= 0 ? 1 : -1), 0, N - 1)]; return { i: bi, s, lat: (x - s.x) * s.nx + (z - s.z) * s.nz, y: lerp(s.y, o.y, clamp(Math.abs(al) / STEP, 0, 1)), dist: Math.sqrt(bd) }; }
// terrenos planos para as construções (lado da serra = lat negativo)
const AUTO = IS_FLAT ? criaAutodromo({ S, N, locate, sstep, fbm, h2 }) : null; // autódromo: terreno plano, zonas de piso e cenário próprios
const SITES = (IS_FLAT ? [] : [[.24, -27, 'casa'], [.6, -26, 'casa2'], [.82, 17, 'mirante']]).map(([f, off, kind]) => { const s = S[Math.round(f * N)]; return { x: s.x + s.nx * off, z: s.z + s.nz * off, y: s.y + (off < 0 ? 3.2 : -.3), r: kind === 'mirante' ? 7 : 15, kind, yaw: Math.atan2(s.nx * -Math.sign(off), s.nz * -Math.sign(off)) }; });
function heightAt(x, z) {
  if (IS_OPEN) return OD.meta.landY;
  if (IS_FLAT) return AUTO.altura(x, z);
  if (IS_CITY) { const d = Math.hypot(Math.max(0, Math.abs(x) - 630), Math.max(0, Math.abs(z - ZC) - 268)); return CITY.Y - .5 - sstep(2, 46, d) * 11; } // platô plano da cidade, descendo para o mar em volta
  const L = locate(x, z), D = L.dist, end = false, reach = end ? PAD + 3 : WIDE + 1.4;
  const hLand = L.y + sstep(reach + 5, reach + 38, D) * (2.2 + 5 * noise(x / 38, z / 38)) + sstep(16, 230, D) * (14 + 85 * fbm(x / 190 + 2, z / 190)) + sstep(22, 70, D) * 3 * (fbm(x / 22, z / 22) - .5);
  const hSea = L.y - sstep(reach, 52, D) * (L.y + 4.5) + sstep(reach, 30, D) * sstep(60, 30, D) * 3.5 * (fbm(x / 16, z / 16) - .45) - sstep(52, 160, D) * 9;
  const w = end ? 30 + D * .5 : 2; let h = lerp(hSea, hLand, sstep(-w, w, -L.lat));
  for (const p of SITES) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.r + 10) h = lerp(p.y, h, sstep(p.r, p.r + 10, d)); }
  return lerp(L.y - .4, h, sstep(reach - 2.6, reach + 1.5, D)); // o terreno fica 40 cm abaixo do asfalto: com 12 cm ele furava a pista em curva de subida (malha de 3 m) e a roda batia em degraus
}

// ------------------------------------------------------------ mundo físico
await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), H = 1 / 120; world.timestep = H;
const trimesh = (geo, friction = 1) => world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(geo.attributes.position.array), new Uint32Array(geo.index.array)).setFriction(friction));
const GLSL_NOISE = `float hsh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x),mix(hsh(i+vec2(0,1)),hsh(i+vec2(1,1)),f.x),f.y); }`;

// ------------------------------------------------------------ terreno (e mapa de altura para a grama)
say('Montando o terreno…');
const timeU = { value: 0 }, _unused = 0; let heightTex = null;
if (!IS_OPEN) {
  const g = new THREE.PlaneGeometry(SX, SZ, 666, 206).rotateX(-Math.PI / 2).translate(0, 0, ZC), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  g.computeVertexNormals(); trimesh(g);
  // textura com a altura (R) e o quanto de grama cabe ali (G): a grama em volume lê isto no shader
  const hm = new Uint16Array(HM_W * HM_H * 4), toH = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < HM_H; j++) for (let i = 0; i < HM_W; i++) { const x = (i + .5) / HM_W * SX - SX / 2, z = (j + .5) / HM_H * SZ - SZ / 2 + ZC, h = heightAt(x, z), L = locate(x, z), end = false; let m = sstep(end ? PAD + .5 : WIDE + .3, (end ? PAD : WIDE) + 2.2, L.dist) * sstep(2.2, 3.6, h); for (const p of SITES) m *= sstep(p.r - 3, p.r + 1, Math.hypot(x - p.x, z - p.z)); if (AUTO) m *= AUTO.grama(x, z); const k = (j * HM_W + i) * 4; hm[k] = toH(h); hm[k + 1] = toH(m); hm[k + 3] = toH(1); }
  heightTex = new THREE.DataTexture(hm, HM_W, HM_H, THREE.RGBAFormat, THREE.HalfFloatType); heightTex.magFilter = heightTex.minFilter = THREE.LinearFilter; heightTex.needsUpdate = true;
  for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i)) > SX / 2 - 1 || Math.abs(pos.getZ(i) - ZC) > SZ / 2 - 1) pos.setY(i, pos.getY(i) - 14);
  const m = new THREE.MeshStandardMaterial({ roughness: .96, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tSand: { value: TEX.sand }, tGrass: { value: TEX.grass }, tRock: { value: TEX.rock }, uT: timeU });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz; vWN=normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform sampler2D tSand, tGrass, tRock; uniform float uT;\n${GLSL_NOISE}`)
      .replace('#include <map_fragment>', `
      vec3 n=normalize(vWN); float macro=vn(vWP.xz*.014)*.6+vn(vWP.xz*.06)*.4, fine=vn(vWP.xz*.9);
      vec3 sand=texture2D(tSand,vWP.xz*.2).rgb*mix(.85,1.15,macro);
      vec3 gA=texture2D(tGrass,vWP.xz*.16).rgb, gB=texture2D(tGrass,vWP.xz*.021).rgb; vec3 grass=mix(gA,gB,.45)*vec3(.42,.6,.3)*mix(.55,1.1,macro); grass=mix(grass,grass*vec3(1.3,1.12,.7),smoothstep(.6,.85,vn(vWP.xz*.035))*.45);
      vec3 bl=abs(n); bl=pow(bl,vec3(4.)); bl/=bl.x+bl.y+bl.z+.001; vec3 rock=(texture2D(tRock,vWP.zy*.09).rgb*bl.x+texture2D(tRock,vWP.xz*.09).rgb*bl.y+texture2D(tRock,vWP.xy*.09).rgb*bl.z)*mix(.6,1.05,macro);
      float steep=smoothstep(.88,.7,n.y+(fine-.5)*.08), beach=smoothstep(3.4,1.2,vWP.y+macro*1.6);
      vec3 col=mix(grass,rock,steep); col=mix(col,sand,beach*(1.-steep*.5));
      float wave=.3+.28*sin(uT*.8+vWP.x*.05+vn(vWP.xz*.08)*6.); col*=mix(1.,.55,smoothstep(wave+.9,wave,vWP.y)); col=mix(col,vec3(.9,.93,.95),smoothstep(.12,0.,abs(vWP.y-wave))*.7*step(-1.,vWP.y));
      col*=mix(.7,1.,smoothstep(-5.,0.,vWP.y)); diffuseColor.rgb=col;`);
  };
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; scene.add(mesh);
  const far = new THREE.PlaneGeometry(4200, 4200, 210, 210).rotateX(-Math.PI / 2), fp = far.attributes.position;
  for (let i = 0; i < fp.count; i++) { const x = fp.getX(i), z = fp.getZ(i), inside = Math.abs(x) < SX / 2 - 12 && Math.abs(z - ZC) < SZ / 2 - 12; fp.setY(i, heightAt(x, z) - (inside ? 5 : .5)); }
  far.computeVertexNormals(); scene.add(new THREE.Mesh(far, m));
}

// ------------------------------------------------------------ grama em volume: tufos instanciados que acompanham a câmera
let grassMat = null;
function buildGrass() {
  const old = scene.getObjectByName('grama'); if (old) { old.geometry.dispose(); scene.remove(old); }
  const count = IS_CITY || IS_OPEN ? 0 : QUAL[opt.q].grass, G = 52, base = [], col = [], idx = [], BL = 5;
  for (let b = 0; b < BL; b++) { const a = b / BL * 6.283 + h2(b, 3), r = .05 + h2(b, 5) * .12, cx = Math.cos(a) * r, cz = Math.sin(a) * r, lean = .12 + h2(b, 7) * .2, hgt = .34 + h2(b, 9) * .3, w = .017, k = base.length / 3;
    for (let sgm = 0; sgm <= 2; sgm++) { const t = sgm / 2, y = t * hgt, o = t * t * lean, ww = w * (1 - t * .85); if (sgm < 2) { base.push(cx + Math.cos(a) * o - Math.sin(a) * ww, y, cz + Math.sin(a) * o + Math.cos(a) * ww, cx + Math.cos(a) * o + Math.sin(a) * ww, y, cz + Math.sin(a) * o - Math.cos(a) * ww); col.push(t, t); } else { base.push(cx + Math.cos(a) * o, y, cz + Math.sin(a) * o); col.push(1); } }
    idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(base, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(col, 1)); g.setIndex(idx);
  const off = new Float32Array(count * 4); for (let i = 0; i < count; i++) { off[i * 4] = h2(i, 1) * G; off[i * 4 + 1] = h2(i, 2) * G; off[i * 4 + 2] = h2(i, 3) * 6.283; off[i * 4 + 3] = .45 + h2(i, 4) ** 2 * 1.1; }
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4)); g.instanceCount = count;
  grassMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  grassMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tH: { value: heightTex }, uCamXZ: { value: new THREE.Vector2() }, uT: timeU }); grassMat.userData.sh = sh;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aOff; attribute float aT; uniform sampler2D tH; uniform vec2 uCamXZ; uniform float uT; varying float vT; varying float vTint;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);')
      .replace('#include <begin_vertex>', `
      vec2 cell=mod(aOff.xy-uCamXZ,${G}.)-${G / 2}.+uCamXZ; vec4 hm=texture2D(tH,vec2((cell.x+${SX / 2}.)/${SX}.,(cell.y-${ZC}.+${SZ / 2}.)/${SZ}.));
      float fade=smoothstep(${G / 2}.,${G / 2 - 9}.,length(cell-uCamXZ))*smoothstep(.35,.75,hm.g); float cs=cos(aOff.z), sn=sin(aOff.z), sc=aOff.w*fade;
      vec3 p=vec3(position.x*cs-position.z*sn,position.y,position.x*sn+position.z*cs)*sc;
      float wind=sin(uT*1.7+cell.x*.35+cell.y*.27)+.5*sin(uT*3.1+cell.x*.9); p.xz+=vec2(.07,.045)*wind*aT*aT*sc;
      vec3 transformed=vec3(cell.x+p.x,hm.r+p.y-.02,cell.y+p.z); vT=aT; vTint=fract(aOff.z*7.31);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vT; varying float vTint;')
      .replace('#include <color_fragment>', 'vec3 gb=mix(vec3(.07,.14,.03),vec3(.2,.31,.07),vTint); diffuseColor.rgb=mix(gb*.45,mix(gb*1.5,vec3(.5,.46,.2),step(.82,vTint)*.6),vT);');
  };
  const mesh = new THREE.Mesh(g, grassMat); mesh.name = 'grama'; mesh.frustumCulled = false; mesh.receiveShadow = true; scene.add(mesh);
}

// ------------------------------------------------------------ mar
{
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), im = x.createImageData(256, 256);
  const Hn = (a, b) => { let s = 0, f = 1, w = .5; for (let o = 0; o < 4; o++) { const X = a * f / 32, Z = b * f / 32, i = Math.floor(X), j = Math.floor(Z), fx = X - i, fz = Z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz), P = 8 * f, q = (p, r) => h2(((p % P) + P) % P, ((r % P) + P) % P + o * 17); s += w * lerp(lerp(q(i, j), q(i + 1, j), u), lerp(q(i, j + 1), q(i + 1, j + 1), u), v); f *= 2; w *= .5; } return s; };
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const dx = (Hn(i + 1, j) - Hn(i - 1, j)) * 9, dz = (Hn(i, j + 1) - Hn(i, j - 1)) * 9, l = Math.hypot(dx, dz, 1), k = (j * 256 + i) * 4; im.data[k] = (-dx / l * .5 + .5) * 255; im.data[k + 1] = (-dz / l * .5 + .5) * 255; im.data[k + 2] = (1 / l * .5 + .5) * 255; im.data[k + 3] = 255; }
  x.putImageData(im, 0, 0); const nt = new THREE.CanvasTexture(c); nt.wrapS = nt.wrapT = THREE.RepeatWrapping;
  const m = new THREE.MeshStandardMaterial({ color: 0x0a3644, roughness: .07, metalness: 0, normalMap: nt, normalScale: new THREE.Vector2(.5, .5), envMapIntensity: 1.25 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = timeU;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uT;')
      .replace('#include <normal_fragment_maps>', `{ vec3 a=texture2D(normalMap,vWP.xz*.035+vec2(uT*.018,uT*.011)).xyz*2.-1., b=texture2D(normalMap,vWP.xz*.011-vec2(uT*.009,-uT*.006)).xyz*2.-1., c=texture2D(normalMap,vWP.xz*.13+vec2(-uT*.03,uT*.02)).xyz*2.-1.; vec3 nn=normalize(vec3((a.xy+b.xy*1.3+c.xy*.5)*normalScale.x,1.)); normal=normalize((viewMatrix*vec4(nn.x,nn.z,-nn.y,0.)).xyz); }`);
  };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000).rotateX(-Math.PI / 2), m); sea.position.y = .2; scene.add(sea);
}

// ------------------------------------------------------------ mundo aberto: terra, ruas, ponte, prédios e árvores a partir do arquivo do mapa
const stats = { tris: 0, inst: 0 };
const NIGHT_U = { value: 0 };
if (IS_OPEN) { const P = (n, k, srgb, rep = 1) => { const t = tile('tex/pbr/' + n + '_' + k + '.webp', srgb); t.repeat.set(rep, rep); return t; }; // texturas PBR (Poly Haven, CC0)
  Object.assign(TEX, { pAsf: P('asphalt_04', 'diff', true), pAsfN: P('asphalt_04', 'nor_gl', false, .5), pAsfA: P('asphalt_04', 'arm', false), pWorn: P('worn_asphalt', 'diff', true), pDeck: P('asphalt_02', 'diff', true), pPav: P('concrete_pavement', 'diff', true), pConc: P('concrete_wall_004', 'diff', true), pGrass: P('grass_ground', 'diff', true), pGrassN: P('grass_ground', 'nor_gl', false, .19), pDry: P('sparse_grass', 'diff', true) }); }
const KIT = IS_OPEN ? await loadKit(THREE, gltf, (p) => { const t = texL.load(url(p)); t.colorSpace = THREE.SRGBColorSpace; return t; }) : null;
const OW = IS_OPEN ? buildOpen({ THREE, RAPIER, world, scene, TEX, GLSL_NOISE, stats, quality: QUAL[opt.q].base, beira: QUAL[opt.q].beira, night: NIGHT_U, kit: KIT }, OD) : null;
// ------------------------------------------------------------ pista: asfalto com desgaste, remendos, rachaduras e marcas de pneu
if (!IS_OPEN && !IS_FLAT) {
  const pos = [], uv = [], cv = [], idx = [];
  for (let i = 0; i < N; i++) { const s = S[i]; for (const o of [-WIDE, WIDE]) { pos.push(s.x + s.nx * o, s.y, s.z + s.nz * o); uv.push(o, s.s); cv.push(s.curv); } if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  for (const s of []) { const c0 = pos.length / 3; pos.push(s.x, s.y + .004, s.z); uv.push(3, 0); cv.push(0); for (let k = 0; k <= 40; k++) { const a = k / 40 * Math.PI * 2; pos.push(s.x + Math.cos(a) * PAD, s.y + .004, s.z + Math.sin(a) * PAD); uv.push(3, k); cv.push(0); if (k) idx.push(c0, c0 + k + 1, c0 + k); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aCurv', new THREE.Float32BufferAttribute(cv, 1)); g.setIndex(idx); g.computeVertexNormals(); trimesh(g, 1);
  const m = new THREE.MeshStandardMaterial({ roughness: .8, metalness: 0, normalMap: TEX.asphaltN, normalScale: new THREE.Vector2(1, 1), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tAsp: { value: TEX.asphalt }, tAsp2: { value: TEX.asphalt2 }, tGrav: { value: TEX.gravel }, uWet: WET });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCurv; varying vec2 vRU; varying vec3 vWP; varying float vCurv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRU=uv; vCurv=aCurv; vWP=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vRU; varying vec3 vWP; varying float vCurv; uniform sampler2D tAsp, tAsp2, tGrav; uniform float uWet; float vRough;\n${GLSL_NOISE}`)
      .replace('#include <map_fragment>', `
      { float x=vRU.x, ax=abs(x), s=vRU.y; vec2 p=vec2(x,s);
        float wear=vn(vec2(x*1.3,s*.25))*.6+vn(vec2(x*6.,s*2.))*.4, big=vn(p*.045), mid=vn(p*.4);
        vec3 a1=texture2D(tAsp,vWP.xz*.21).rgb, a2=texture2D(tAsp,vWP.xz*.037).rgb, a3=texture2D(tAsp2,vWP.xz*.16).rgb;
        vec3 asp=mix(mix(a1,a2,.3),a3*.9,smoothstep(.4,.7,big))*.53*mix(.8,1.12,vn(vWP.xz*.05)); vRough=mix(.93,.8,smoothstep(.4,.7,big));
        // trilhas de rodagem polidas e mais escuras, uma por sentido
        float lane=smoothstep(.75,.2,abs(abs(ax-2.3)-.85)); asp*=1.-.2*lane; vRough-=.08*lane;
        // remendos: retângulos de asfalto mais novo, de borda reta e selada
        vec2 cell=vec2(floor(x/2.3+.5),floor(s/7.)); float hp=hsh(cell), on=step(.93,hp); vec2 lc=vec2(fract(x/2.3+.5),fract(s/7.)); vec2 half_=vec2(.3+.15*hsh(cell+3.),.25+.2*hsh(cell+7.)); vec2 dq=abs(lc-.5)-half_; float inside=step(max(dq.x,dq.y),0.), rim=smoothstep(.035,.0,abs(max(dq.x,dq.y)));
        asp=mix(asp,asp*.72+.008,on*inside); asp=mix(asp,vec3(.012),on*rim*.8); vRough=mix(vRough,.92,on*inside);
        // rachaduras finas e veios seladores, em manchas
        float cr=smoothstep(.016,.0,abs(vn(p*vec2(1.6,.7)+vn(p*3.)*.6)-.5))*smoothstep(.5,.72,vn(p*.11+5.)); asp=mix(asp,vec3(.015),cr*.85);
        float seal=smoothstep(.05,.0,abs(x-1.9*sin(s*.021)+.6*sin(s*.13)-1.2))*step(.55,vn(vec2(s*.012,3.))); asp=mix(asp,vec3(.02),seal*.7); vRough=mix(vRough,.62,seal*.7);
        // marcas de borracha nas curvas, do lado de fora, onde os carros freiam e escorregam
        float turn=smoothstep(.006,.02,abs(vCurv)); float off=sign(vCurv)*-1.; float lx=x*off; float sk=(smoothstep(.16,.04,abs(lx-1.5-.5*sin(s*.09)))+smoothstep(.16,.04,abs(lx-3.05-.5*sin(s*.09))))*step(.35,vn(vec2(s*.07,1.)))*(.5+.5*vn(vec2(s*1.5,lx*3.)));
        asp=mix(asp,asp*.3,turn*sk*.75);
        // pintura gasta: bordas brancas e eixo amarelo, contínuo nas curvas e tracejado nas retas
        float dash=mix(step(.5,fract(s/12.)),1.,turn); float edge=smoothstep(.085,.045,abs(ax-${(HALF - .3).toFixed(2)})), cen=smoothstep(.075,.035,abs(ax-.13))*dash, paint=smoothstep(.22,.6,wear)*(1.-cr);
        asp=mix(asp,vec3(.62,.62,.58),edge*paint*.92); asp=mix(asp,vec3(.66,.44,.05),cen*paint*.92); vRough=mix(vRough,.6,max(edge,cen)*paint);
        vec3 grav=texture2D(tGrav,vWP.xz*.3).rgb; grav=mix(vec3(dot(grav,vec3(.33))),grav,.4)*.5; float shd=smoothstep(${(HALF + .05).toFixed(2)},${(HALF + .45).toFixed(2)},ax+vn(vec2(s*.6,x))*.4)*step(.5,3.-abs(vRU.x-3.)+step(ax,2.9)*9.);
        diffuseColor.rgb=mix(asp,grav,shd*step(vRU.x,2.99)+shd*step(3.01,vRU.x)); vRough=mix(vRough,.95,shd);
        { float poca=smoothstep(.45,.7,vn(vWP.xz*.09)); diffuseColor.rgb*=mix(1.,mix(.62,.42,poca),uWet); vRough=mix(vRough,mix(.3,.05,poca)+.25*shd,uWet); } }`) /* chuva: asfalto mais escuro, com poças lisas que refletem o céu e os faróis */
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vRough;');
  };
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; scene.add(mesh);
}

// ------------------------------------------------------------ modelos escaneados, instanciados em blocos, com dois níveis de detalhe
const D = new THREE.Object3D(), MX = new THREE.Matrix4(), lodSets = [];
async function place(name, list, o = {}) {
  if (!list.length) return; const g = await gltf(name.includes('/') ? name : `assets/${name}.glb`); g.scene.updateMatrixWorld(true);
  const chunks = new Map(); for (const p of list) { const k = Math.floor((p.x + SX / 2) / 60) * 1000 + Math.floor((p.z + 2000) / 60); if (!chunks.has(k)) chunks.set(k, []); chunks.get(k).push(p); }
  const meshes = []; g.scene.traverse((m) => { if (m.isMesh) meshes.push(m); });
  for (const m of meshes) { if (m.material.envMapIntensity !== undefined) m.material.envMapIntensity = o.env ?? .75; if (m.material.alphaTest > 0 || m.material.transparent) { m.material.alphaTest = .2; m.material.transparent = false; m.material.side = THREE.DoubleSide; m.material.alphaToCoverage = true; if (o.tint) m.material.color.set(o.tint); m.userData.leaf = true; if (!m.material.userData.fat) { m.material.userData.fat = true; m.material.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.a = clamp(diffuseColor.a * 2.4, 0., 1.); /* a cobertura da folha some nos mips: engorda o alfa para a copa não ficar pelada de longe */'); }; } }
    for (const [k, part] of chunks) { const im = new THREE.InstancedMesh(m.geometry, m.material, part.length);
      const twin = o.twin && m.userData.leaf && QUAL[opt.q].base === 'alta'; if (twin) { im.dispose(); }
      const im2 = twin ? new THREE.InstancedMesh(m.geometry, m.material, part.length * 2) : im;
      part.forEach((p, i) => { for (let c = 0; c < (twin ? 2 : 1); c++) { D.position.set(p.x, p.y + c * .12, p.z); D.rotation.set(p.rx || 0, (p.ry || 0) + c * .42, p.rz || 0, 'YXZ'); D.scale.setScalar((p.s || 1) * (c ? .93 : 1)); D.updateMatrix(); MX.multiplyMatrices(D.matrix, m.matrixWorld); im2.setMatrixAt(i * (twin ? 2 : 1) + c, MX); } });
      im2.castShadow = o.cast !== false; im2.receiveShadow = true; im2.computeBoundingSphere(); scene.add(im2);
      lodSets.push({ mesh: im2, cx: Math.floor(k / 1000) * 60 - SX / 2 + 30, cz: (k % 1000) * 60 - 2000 + 30, kind: o.small ? 'small' : o.lod || 'all' }); } }
  if (o.lod !== 'lo') stats.inst += list.length; (stats.by ??= {})[name.split('/').pop()] = list.length;
}
const onGround = (x, z, sink = 0) => ({ x, z, y: heightAt(x, z) - sink });
const std = (o) => new THREE.MeshStandardMaterial(o);
function addMesh(geo, material, cast = true) { const m = new THREE.Mesh(geo, material); m.castShadow = cast; m.receiveShadow = true; scene.add(m); return m; }

// ------------------------------------------------------------ cidade: chão pintado por shader, prédios instanciados, colisão por caixa
function dressCity() {
  const { X0, Z0, PX, PZ, NX, NZ, W, Y } = CITY, w = (NX - 1) * PX + 2 * W + 16, d = (NZ - 1) * PZ + 2 * W + 16, cz = Z0 + (NZ - 1) * PZ / 2;
  const fm = new THREE.MeshStandardMaterial({ roughness: .86, metalness: 0, normalMap: TEX.asphaltN, normalScale: new THREE.Vector2(.7, .7) });
  fm.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; float cRough;\n${GLSL_NOISE}`)
      .replace('#include <map_fragment>', `{ vec2 p=vWP.xz; float ax=mod(p.x-(${X0.toFixed(1)})+${(PX / 2).toFixed(1)},${PX.toFixed(1)})-${(PX / 2).toFixed(1)}, az=mod(p.y-(${Z0.toFixed(1)})+${(PZ / 2).toFixed(1)},${PZ.toFixed(1)})-${(PZ / 2).toFixed(1)}, dx=abs(ax), dz=abs(az);
        float sx=step(dx,8.), sz=step(dz,8.), street=max(sx,sz), cross=sx*sz, big=vn(p*.05), fine=vn(p*1.7);
        vec3 asp=vec3(.085,.088,.094)*mix(.75,1.2,big)*mix(.88,1.1,fine); asp=mix(asp,asp*.72,smoothstep(.55,.8,vn(p*.33))*.6);
        float dash=step(mod(sx>.5?p.y:p.x,9.),4.5), cl=(1.-cross)*(sx*step(dx,.14)*step(8.5,dz)+sz*step(dz,.14)*step(8.5,dx));
        float ln=(1.-cross)*dash*(sx*step(abs(dx-4.),.09)*step(13.,dz)+sz*step(abs(dz-4.),.09)*step(13.,dx));
        float zeb=(sx*step(8.8,dz)*step(dz,12.2)*step(dx,7.2)*step(.55,fract(ax*.8))+sz*step(8.8,dx)*step(dx,12.2)*step(dz,7.2)*step(.55,fract(az*.8)))*mix(.6,1.,fine);
        float stop=sx*step(abs(dz-13.2),.2)*step(dx,7.4)+sz*step(abs(dx-13.2),.2)*step(dz,7.4);
        vec3 c=asp; c=mix(c,vec3(.78,.6,.08),cl*.9); c=mix(c,vec3(.82),max(max(ln,zeb),stop)*.85);
        float mx=dx-8., mz=dz-8., edge=min(mx,mz), walk=step(edge,3.6), curb=step(edge,.28);
        vec3 pav=vec3(.42,.41,.39)*mix(.85,1.08,vn(p*.7))*mix(.9,1.,step(.06,fract(p.x*.5))*step(.06,fract(p.y*.5)));
        vec3 lot=vec3(.2,.2,.21)*mix(.8,1.1,big); vec2 blk=floor((p-vec2(${(X0 + W).toFixed(1)},${(Z0 + W).toFixed(1)}))/vec2(${PX.toFixed(1)},${PZ.toFixed(1)}));
        if(blk.x==4.&&blk.y==3.) lot=vec3(.09,.19,.05)*mix(.7,1.25,vn(p*.4)); // a praça
        vec3 blockC=mix(lot,pav,walk); blockC=mix(blockC,vec3(.55),curb);
        diffuseColor.rgb=mix(blockC,c,street); cRough=mix(.92,.78,street); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=cRough;');
  };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), fm); floor.position.set(0, Y - .03, cz); floor.receiveShadow = true; scene.add(floor);
  world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, .5, d / 2).setTranslation(0, Y - .53, cz).setFriction(1));
  // prédios: cada quarteirão vira de quatro a seis lotes; a altura cresce perto do centro
  const list = [], hc = (a, b) => h2(a * 7.3 + 1.7, b * 3.1 + 9.2);
  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NZ - 1; j++) { if (i === 4 && j === 3) continue; const bx = X0 + i * PX + W + 4, bz = Z0 + j * PZ + W + 4, bw = PX - 2 * W - 8, bd = PZ - 2 * W - 8, cols = hc(i, j) < .45 ? 2 : 3, centre = Math.exp(-(((i - 4) / 2.6) ** 2 + ((j - 2) / 1.7) ** 2));
    for (let a = 0; a < cols; a++) for (let b = 0; b < 2; b++) { const r = hc(i * 10 + a, j * 10 + b), lw = bw / cols, ld = bd / 2, gw = 2 + r * 3, hgt = 9 + r * 14 + centre * (20 + 110 * r * r) + (j === 0 ? -4 : 0);
      list.push({ x: bx + lw * (a + .5), z: bz + ld * (b + .5), w: lw - gw, d: ld - gw, h: Math.max(7, hgt), r }); } }
  const bm = new THREE.MeshStandardMaterial({ roughness: .72, metalness: .05, envMapIntensity: .8 });
  bm.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvON=normal;\n#ifdef USE_INSTANCING\nvWP=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;\n#else\nvWP=(modelMatrix*vec4(position,1.)).xyz;\n#endif');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying vec3 vON; float bWin, bLit;\n${GLSL_NOISE}`)
      .replace('#include <map_fragment>', `{ bWin=0.; bLit=0.; if(abs(vON.y)<.5){ float u=abs(vON.x)>.5?vWP.z:vWP.x; vec2 g=vec2(u/2.5,(vWP.y-${Y.toFixed(1)})/3.3), f=fract(g), id=floor(g);
          float ground=step(g.y,1.2); bWin=mix(step(.14,f.x)*step(f.x,.86)*step(.28,f.y)*step(f.y,.84),step(.06,f.x)*step(f.x,.94)*step(.12,f.y),ground);
          bLit=step(.86,hsh(id+floor(vWP.xz/40.)))*bWin*(1.-ground); diffuseColor.rgb=mix(diffuseColor.rgb*mix(.9,1.06,hsh(id.yy)),vec3(.03,.05,.08),bWin); } else diffuseColor.rgb*=.55; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.06,bWin);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mix(metalness,.9,bWin);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.,.78,.46)*bLit*(.3+uNight*3.);');
    sh.uniforms.uNight = NIGHT_U; sh.fragmentShader = sh.fragmentShader.replace('float bWin, bLit;', 'float bWin, bLit; uniform float uNight;');
  };
  const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), im = new THREE.InstancedMesh(geo, bm, list.length), PAL = [0xb9b3a8, 0x8d939a, 0x6f7780, 0xc9bfae, 0x4a4f57, 0xa39a8c, 0x7b8a94, 0xd6d2c8], col = new THREE.Color();
  list.forEach((b, k) => { D.position.set(b.x, Y - .05, b.z); D.rotation.set(0, 0, 0); D.scale.set(b.w, b.h, b.d); D.updateMatrix(); im.setMatrixAt(k, D.matrix); im.setColorAt(k, col.set(PAL[Math.floor(b.r * 97) % PAL.length]));
    world.createCollider(RAPIER.ColliderDesc.cuboid(b.w / 2, b.h / 2, b.d / 2).setTranslation(b.x, Y + b.h / 2, b.z).setFriction(.05).setCollisionGroups(0x0002ffff)); });
  im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; scene.add(im); stats.inst += list.length;
  // torre preta com coroa amarela: o marco que se vê de qualquer rua
  { const tx = X0 + 4.5 * PX, tz = Z0 + 2.5 * PZ, tw = new THREE.Mesh(new THREE.BoxGeometry(30, 190, 30), new THREE.MeshStandardMaterial({ color: 0x0b0c0f, roughness: .18, metalness: .85, envMapIntensity: 1.3 })), cr = new THREE.Mesh(new THREE.BoxGeometry(31, 5, 31), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.6, 0) })); tw.position.set(tx, Y + 95, tz); cr.position.set(tx, Y + 186, tz); tw.castShadow = true; scene.add(tw, cr); }
}
async function dress() {
  if (IS_OPEN) return; if (IS_CITY) return dressCity();
  if (IS_FLAT) return AUTO.montar({ THREE, RAPIER, world, scene, TEX, GLSL_NOISE, qual: QUAL[opt.q], place });
  // ---- guard-rail metálico do lado do mar: perfil em W contínuo, postes e refletores
  { const rail = { pos: [], idx: [] }, posts = [], refl = [], PR = [[0, .44], [.075, .53], [.02, .62], [.075, .71], [0, .8]];
    const wall = { v: [], i: [] }; // parede lisa e contínua: raspar na defensa desliza, sem os dentes dos blocos separados
    for (let i = 0; i < N; i++) { const s = S[i], x = s.x + s.nx * (WIDE - .3), z = s.z + s.nz * (WIDE - .3); wall.v.push(x, s.y - .4, z, x, s.y + 1.5, z); if (i > 0) { const p = i * 2 - 2; wall.i.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); }
      for (let q = 0; q < 4; q++) { const k = rail.pos.length / 3; rail.pos.push(x - s.nx * PR[q][0], s.y + PR[q][1], z - s.nz * PR[q][0], x - s.nx * PR[q + 1][0], s.y + PR[q + 1][1], z - s.nz * PR[q + 1][0]); if (i > 0) { const p = k - 8; rail.idx.push(p, k, p + 1, p + 1, k, k + 1); } }
      if (i % 2 === 0) posts.push([x + s.nx * .09, s.y + .36, z + s.nz * .09, Math.atan2(s.tx, s.tz)]); if (i % 6 === 0) refl.push([x - s.nx * .1, s.y + .62, z - s.nz * .1, Math.atan2(s.nx, s.nz)]);
    }
    world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(wall.v), new Uint32Array(wall.i), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setRestitution(.05));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(rail.pos, 3)); g.setIndex(rail.idx); g.computeVertexNormals(); addMesh(g, std({ color: 0x8f9498, roughness: .56, metalness: .6, side: THREE.DoubleSide, envMapIntensity: .6 }));
    const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(.09, .82, .13), std({ color: 0x8d9398, roughness: .5, metalness: .85 }), posts.length); posts.forEach((p, i) => { D.position.set(p[0], p[1], p[2]); D.rotation.set(0, p[3], 0); D.scale.setScalar(1); D.updateMatrix(); pm.setMatrixAt(i, D.matrix); }); pm.castShadow = true; pm.computeBoundingSphere(); scene.add(pm);
    const rm = new THREE.InstancedMesh(new THREE.PlaneGeometry(.09, .07), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.4, .2), side: THREE.DoubleSide }), refl.length); refl.forEach((p, i) => { D.position.set(p[0], p[1], p[2]); D.rotation.set(0, p[3], 0); D.updateMatrix(); rm.setMatrixAt(i, D.matrix); }); rm.computeBoundingSphere(); scene.add(rm); }

  // ---- placas: advertência de curva (losango amarelo) e limite de velocidade, em poste galvanizado
  { const sign = (draw, w = .75) => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); draw(x); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return std({ map: t, roughness: .55, metalness: .1, transparent: true, alphaTest: .5, side: THREE.DoubleSide }); };
    const curve = (dir) => sign((x) => { x.translate(128, 128); x.rotate(Math.PI / 4); x.fillStyle = '#111'; x.fillRect(-88, -88, 176, 176); x.fillStyle = '#f2b90f'; x.fillRect(-82, -82, 164, 164); x.rotate(-Math.PI / 4); x.scale(dir, 1); x.strokeStyle = '#111'; x.lineWidth = 17; x.lineCap = 'butt'; x.beginPath(); x.moveTo(-22, 62); x.lineTo(-22, 5); x.quadraticCurveTo(-22, -28, 14, -28); x.lineTo(30, -28); x.stroke(); x.fillStyle = '#111'; x.beginPath(); x.moveTo(26, -56); x.lineTo(64, -28); x.lineTo(26, 0); x.fill(); });
    const speed = sign((x) => { x.fillStyle = '#c8102e'; x.beginPath(); x.arc(128, 128, 118, 0, 7); x.fill(); x.fillStyle = '#f4f4f0'; x.beginPath(); x.arc(128, 128, 92, 0, 7); x.fill(); x.fillStyle = '#111'; x.font = '700 104px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('80', 128, 136); });
    const pole = std({ color: 0x9aa0a5, roughness: .45, metalness: .9 }), plate = new THREE.PlaneGeometry(.9, .9), post = new THREE.CylinderGeometry(.035, .035, 2.6, 8), back = std({ color: 0x7c8287, roughness: .6, metalness: .7 });
    const put = (i, side, material) => { const s = S[i], o = side * (WIDE + 1.1), x = s.x + s.nx * o, z = s.z + s.nz * o, y = heightAt(x, z), ry = Math.atan2(-s.tx, -s.tz); const a = addMesh(post, pole); a.position.set(x, y + 1.3, z); const b = addMesh(plate, material); b.position.set(x - s.tx * .045, y + 2.2, z - s.tz * .045); b.rotation.y = ry; const c = addMesh(plate, back, false); c.scale.setScalar(.72); c.position.set(x + s.tx * .0, y + 2.2, z + s.tz * .0); c.rotation.y = ry + Math.PI; /* placa e poste fino não param o carro */ };
    let lastSign = -99; for (let i = 12; i < N - 30; i++) { const ahead = S[i + 22].curv; if (Math.abs(ahead) > .011 && Math.abs(S[i].curv) < .006 && i - lastSign > 45) { put(i, -1, curve(ahead > 0 ? -1 : 1)); lastSign = i; } }
    put(16, -1, speed); }

  // ---- postes de madeira com cruzeta e fiação, do lado da serra
  { const wood = std({ map: TEX.bark, color: 0x8a7a66, roughness: .95 }), dark = std({ color: 0x33302c, roughness: .8 }), tops = [], poleG = new THREE.CylinderGeometry(.11, .15, 8.4, 9), armG = new THREE.BoxGeometry(2.2, .12, .12), insG = new THREE.CylinderGeometry(.04, .05, .16, 6);
    for (let i = 10; i < N - 6; i += 21) { const s = S[i], o = -(WIDE + 2.6), x = s.x + s.nx * o, z = s.z + s.nz * o, y = heightAt(x, z) - .3, ry = Math.atan2(s.tx, s.tz); const a = addMesh(poleG, wood); a.position.set(x, y + 4.2, z); const b = addMesh(armG, wood); b.position.set(x, y + 7.9, z); b.rotation.y = ry + Math.PI / 2 - Math.PI / 2; b.rotation.y = Math.atan2(s.nx, s.nz) + Math.PI / 2; const t = []; for (const w of [-.95, 0, .95]) { const px = x + s.nx * w, pz = z + s.nz * w; const ins = addMesh(insG, dark, false); ins.position.set(px, y + 8.04, pz); t.push(new THREE.Vector3(px, y + 8.14, pz)); } tops.push(t); /* placa e poste fino não param o carro */ }
    const wp = [], wi = []; for (let k = 0; k < tops.length - 1; k++) for (let w = 0; w < 3; w++) { const a = tops[k][w], b = tops[k + 1][w], sag = a.distanceTo(b) * .028, c = new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, .5).add(new THREE.Vector3(0, -sag * 2, 0)), b), tg = new THREE.TubeGeometry(c, 10, .014, 4, false), o0 = wp.length / 3; wp.push(...tg.attributes.position.array); for (const q of tg.index.array) wi.push(q + o0); tg.dispose(); }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wg.setIndex(wi); wg.computeVertexNormals(); addMesh(wg, std({ color: 0x111111, roughness: .6 }), false); }

  // ---- construções litorâneas (volumes feitos em código com materiais fotografados: provisórias até entrarem modelos de arquitetura)
  { const plaster = std({ map: TEX.plaster, color: 0xf1ece2, roughness: .9 }), plaster2 = std({ map: TEX.plaster, color: 0xd9c9b0, roughness: .9 }), wood = std({ map: TEX.planks, color: 0xb08a62, roughness: .75 }), roof = std({ map: TEX.roof, roughness: .85 }), glass = new THREE.MeshPhysicalMaterial({ color: 0x1c2a30, roughness: .05, metalness: .9, envMapIntensity: 1.6 }), frame = std({ color: 0x24262a, roughness: .5, metalness: .6 }), conc = std({ map: TEX.plaster, color: 0x9a968e, roughness: .95 });
    for (const t of [TEX.plaster, TEX.planks, TEX.roof]) t.repeat.set(1, 1);
    const box = (grp, w, h, d, x, y, z, m, uvS = .35) => { const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, pz = g.attributes.position, nr = g.attributes.normal; for (let i = 0; i < uv.count; i++) { const nx = Math.abs(nr.getX(i)), ny = Math.abs(nr.getY(i)); uv.setXY(i, (nx > .5 ? pz.getZ(i) : pz.getX(i)) * uvS, (ny > .5 ? pz.getZ(i) : pz.getY(i)) * uvS); } const b = new THREE.Mesh(g, m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; grp.add(b); return b; };
    for (const p of SITES) { const grp = new THREE.Group(); grp.position.set(p.x, p.y, p.z); grp.rotation.y = p.yaw; scene.add(grp);
      if (p.kind === 'mirante') { box(grp, 9, .18, 5.5, 0, .25, 0, wood, .6); for (const [x, z] of [[-4.2, -2.5], [4.2, -2.5], [-4.2, 2.5], [4.2, 2.5], [0, 2.5]]) box(grp, .16, 1.6, .16, x, -.55, z, wood); for (const z of [2.62]) { box(grp, 9, .08, .08, 0, 1.3, z, wood); box(grp, 9, .05, .05, 0, .85, z, wood); } for (const x of [-4.42, 4.42]) box(grp, .08, .08, 5.4, x, 1.3, 0, wood); box(grp, 2.2, .08, .5, -2, .78, .6, wood); box(grp, .1, .45, .45, -2.9, .56, .6, wood); box(grp, .1, .45, .45, -1.1, .56, .6, wood);
        world.createCollider(RAPIER.ColliderDesc.cuboid(4.5, .4, 2.75).setTranslation(p.x, p.y, p.z).setRotation({ x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) })); continue; }
      const two = p.kind === 'casa';
      box(grp, 16, .5, 12, 0, .05, 0, conc); // plataforma
      box(grp, 11, 3.1, 7, -1, 1.85, -1.5, plaster); box(grp, 5.2, .12, 3.2, 3.6, 3.46, -3.2, frame); // térreo
      for (const x of [-4.6, -1.5, 1.6]) { box(grp, 2.7, 2.3, .08, x, 1.75, 2.03, glass); box(grp, 2.86, .1, .14, x, 2.95, 2.04, frame); box(grp, .1, 2.4, .14, x - 1.4, 1.75, 2.04, frame); } box(grp, .1, 2.4, .14, 3.0, 1.75, 2.04, frame);
      box(grp, 12.4, .22, 8.6, -1, 3.52, -1.2, plaster2); // laje em balanço
      if (two) { box(grp, 7, 2.8, 5.6, -2.6, 5.05, -1.9, plaster); box(grp, 5.2, 2.0, .08, -2.6, 5.0, .93, glass); box(grp, 8.2, .2, 6.8, -2.6, 6.55, -1.7, plaster2); box(grp, 4.4, .9, .06, 2.2, 4.1, 1.5, glass); box(grp, 4.4, .06, 3, 2.2, 3.66, 0, wood, .6); }
      else { const rg = new THREE.Mesh(new THREE.CylinderGeometry(.1, 7.4, 1.9, 4, 1), roof); rg.rotation.y = Math.PI / 4; rg.scale.set(1.15, 1, .78); rg.position.set(-1, 4.58, -1.4); rg.castShadow = true; grp.add(rg); }
      box(grp, 15.6, .12, 4.2, 0, .36, 4.1, wood, .6); for (const x of [-7.4, -3.7, 0, 3.7, 7.4]) box(grp, .07, .95, .07, x, .86, 6.1, frame); box(grp, 15, .05, .05, 0, 1.32, 6.1, frame); box(grp, 15, .9, .03, 0, .85, 6.1, new THREE.MeshPhysicalMaterial({ color: 0x9fb4bb, roughness: .05, metalness: .2, transparent: true, opacity: .25 }));
      box(grp, 4.2, 2.6, .25, 5.6, 1.5, -5.6, plaster2); box(grp, 3.4, 2.2, .1, 5.6, 1.4, -5.45, frame); // garagem
      world.createCollider(RAPIER.ColliderDesc.cuboid(8, 3.5, 6).setTranslation(p.x, p.y + 3, p.z).setRotation({ x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) })); } }

  // ---- objetos de rua do pacote "Street Props" (syedraza, CC BY 4.0): banco e lixeira no mirante e nas casas, cones e blocos nas pontas
  try { const g = await gltf('assets/street_props.glb'); g.scene.updateMatrixWorld(true);
    const prop = (name, x, z, ry, sc = 1.25) => { const src = g.scene.getObjectByName(name); if (!src) return; const o = src.clone(true), holder = new THREE.Group(); src.parent.updateWorldMatrix(true, false); const w = new THREE.Group(); w.applyMatrix4(src.parent.matrixWorld); w.add(o); holder.add(w); const b = new THREE.Box3().setFromObject(holder), c = b.getCenter(new THREE.Vector3()); w.position.x -= c.x; w.position.z -= c.z; w.position.y -= b.min.y; holder.scale.setScalar(sc); holder.position.set(x, heightAt(x, z), z); holder.rotation.y = ry; holder.traverse((m) => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; } }); scene.add(holder); const sz = b.getSize(new THREE.Vector3()).multiplyScalar(sc / 2); world.createCollider(RAPIER.ColliderDesc.cuboid(Math.max(sz.x, .1), Math.max(sz.y, .1), Math.max(sz.z, .1)).setTranslation(x, holder.position.y + sz.y, z).setRotation({ x: 0, y: Math.sin(ry / 2), z: 0, w: Math.cos(ry / 2) })); return holder; };
    const rel = (p, dx, dz) => [p.x + Math.cos(p.yaw) * dx + Math.sin(p.yaw) * dz, p.z - Math.sin(p.yaw) * dx + Math.cos(p.yaw) * dz];
    for (const p of SITES) { if (p.kind === 'mirante') { const a = prop('bench', ...rel(p, 1.6, -3.6), p.yaw), b = prop('trash_bin', ...rel(p, -4.4, -3.8), p.yaw); } else { prop('bench', ...rel(p, -5.5, 7.6), p.yaw + Math.PI); prop('bin', ...rel(p, 7.2, 7.4), p.yaw); } }
    for (const [i, sgn] of []) { const s = S[i]; for (let k = -2; k <= 2; k++) { const x = s.x + s.tx * sgn * (PAD - 2.2 - Math.abs(k) * .5) + s.nx * k * 3.2, z = s.z + s.tz * sgn * (PAD - 2.2 - Math.abs(k) * .5) + s.nz * k * 3.2; prop(k % 2 ? 'road_block' : 'rioad_bloc', x, z, Math.atan2(s.tx, s.tz) + Math.PI / 2, 1.5); } for (let k = 0; k < 5; k++) { const a = (k - 2) * .5, x = s.x + s.tx * sgn * Math.cos(a) * (PAD - 5) + s.nx * Math.sin(a) * (PAD - 5), z = s.z + s.tz * sgn * Math.cos(a) * (PAD - 5) + s.nz * Math.sin(a) * (PAD - 5); prop('cone', x, z, k, 1.2); } }
  } catch (e) { console.warn('objetos de rua', e.message); }

  // ---- vegetação e pedras
  const L = { cliff: [], face1: [], face2: [], rock7: [], rock9: [], bould: [], roo: [], fern: [], quiver: [], treeA: [], treeB: [], bushA: [], bushB: [] };
  const free = (x, z, r) => Math.abs(locate(x, z).lat) > WIDE + 1.1 && SITES.every((p) => Math.hypot(x - p.x, z - p.z) > p.r + r); // nada nasce em cima de outro trecho da pista
  for (let i = 5; i < N - 5; i++) { const s = S[i], P = (o) => [s.x + s.nx * o, s.z + s.nz * o];
    if (i % 7 === 0) { const r = h2(i, 1), [x, z] = P(-(WIDE + 4.6 + r * 2.5)); if (free(x, z, 6)) (r < .36 ? L.face1 : r < .72 ? L.face2 : L.cliff).push({ ...onGround(x, z, .8), ry: Math.atan2(s.nx, s.nz) + (h2(i, 2) - .5) * .5, s: r < .72 ? 1.4 + h2(i, 3) * .8 : .9 + h2(i, 3) * .4 }); }
    if (i % 3 === 1) { const [x, z] = P(WIDE + 3 + h2(i, 4) * 26), y = heightAt(x, z); if (y > .4 && free(x, z, 2)) (h2(i, 5) < .5 ? L.bould : L.rock7).push({ x, y: y - .25, z, ry: h2(i, 6) * 6.28, s: h2(i, 5) < .5 ? 2.2 + h2(i, 7) * 3 : 7 + h2(i, 7) * 9 }); }
    // árvores: uma faixa junto à estrada dos dois lados e um bosque mais ralo subindo a serra
    for (let k = 0; k < 3; k++) { const r = h2(i * 5 + k, 31); if (r > (k === 0 ? .42 : k === 1 ? .2 : .3)) continue; const off = k === 0 ? -(WIDE + 3.4 + h2(i, 32 + k) * 6) : k === 1 ? WIDE + 2.6 + h2(i, 34) * 9 : -(WIDE + 14 + h2(i, 36) ** 1.5 * 110), [x, z] = P(off), y = heightAt(x, z); if (y < 2.4 || !free(x, z, 5)) continue;
      const it = { x, y: y - .25, z, ry: h2(i, 37 + k) * 6.28, s: 1.5 + h2(i, 39 + k) * 1.4 }; (h2(i, 41 + k) < .5 ? L.treeA : L.treeB).push(it); }
    // moitas: copas pequenas enterradas, encostadas no acostamento e espalhadas no campo
    for (let k = 0; k < 4; k++) { const r = h2(i * 9 + k, 51), sea = h2(i * 3 + k, 52) < .3, off = sea ? WIDE + 1.3 + r * 14 : -(WIDE + 1.5 + r * r * 70), [x, z] = P(off), y = heightAt(x, z); if (y < 1.8 || !free(x, z, 2)) continue;
      const t = h2(i * 5 + k, 53), it = { x, y: y - .05, z, ry: t * 6.28, s: 1 + h2(i + k, 54) * .9 };
      if (t < .3) L.fern.push({ ...it, s: it.s * 1.7 }); else if (t < .5) L.roo.push({ ...it, s: it.s * 1.8 }); else if (t < .78) (t < .64 ? L.bushA : L.bushB).push({ ...it, y: y - .55 * it.s * .55 - .15, s: it.s * .55 }); else if (t < .86) L.rock9.push({ ...it, y: y - .2, s: 6 + t * 8 }); else if (t < .93 && off < -(WIDE + 6)) L.quiver.push({ ...it, y: y - .2, s: 2.6 + t * 1.5 }); }
  }
  const keep = QUAL[opt.q].veg; for (const k of ['roo', 'fern', 'quiver', 'treeA', 'treeB', 'bushA', 'bushB', 'rock9']) L[k] = L[k].filter((p, i) => h2(i, 77) < keep);
  // Nenhuma pedra, árvore ou paredão pode ter corpo físico dentro da pista: a esfera de um paredão ao lado invadia a faixa e virava uma parede invisível (Serra no metro 3389, Mirante em três pontos).
  const livre = (p, r) => locate(p.x, p.z).dist > HALF + 1.4 + r;
  for (const p of L.bould) if (livre(p, p.s * .16)) world.createCollider(RAPIER.ColliderDesc.ball(p.s * .16).setTranslation(p.x, p.y + p.s * .08, p.z));
  for (const p of [...L.treeA, ...L.treeB]) if (livre(p, .14 * p.s)) world.createCollider(RAPIER.ColliderDesc.cylinder(1.5, .14 * p.s).setTranslation(p.x, p.y + 1.5, p.z));
  for (const p of [...L.face1, ...L.face2, ...L.cliff]) if (livre(p, 1.05 * p.s)) world.createCollider(RAPIER.ColliderDesc.ball(1.05 * p.s).setTranslation(p.x, p.y + .5 * p.s, p.z).setFriction(.1));
  const A1 = '../next/assets/';
  await Promise.all([place(A1 + 'namaqualand_cliff_01.glb', L.cliff), place(A1 + 'rock_face_01.glb', L.face1), place(A1 + 'rock_face_02.glb', L.face2), place(A1 + 'rock_07.glb', L.rock7, { cast: false }), place(A1 + 'rock_09.glb', L.rock9, { cast: false, small: true }), place(A1 + 'namaqualand_boulders_01.glb', L.bould),
    place(A1 + 'wild_rooibos_bush.glb', L.roo, { cast: false, small: true }), place(A1 + 'fern_02.glb', L.fern, { cast: false, small: true }), place(A1 + 'quiver_tree_02.glb', L.quiver),
    place('tree_a', L.treeA, { tint: 0xa6c274, lod: 'hi', twin: true }), place('tree_a_lod', L.treeA, { tint: 0xa6c274, lod: 'lo', cast: false }), place('tree_b', L.treeB, { tint: 0xa6c274, lod: 'hi', twin: true }), place('tree_b_lod', L.treeB, { tint: 0xa6c274, lod: 'lo', cast: false }), place('bush_a', L.bushA, { tint: 0xa6c274, cast: false, small: true }), place('bush_b', L.bushB, { tint: 0xa6c274, cast: false, small: true })]);
}

// ------------------------------------------------------------ carro
say('Carregando o carro…');
let veh = null, CAR = null;
const startAt = (i) => { const s = S[i]; return { pos: { x: s.x, y: s.y + .25, z: s.z }, yaw: Math.atan2(-s.tx, -s.tz) }; };
// placa personalizada: textura desenhada com o texto escolhido na garagem, encaixada na traseira e na frente por raio
const plate = { text: store.get('placa', 'COS7A26'), canvas: document.createElement('canvas'), tex: null };
function drawPlate() { const c = plate.canvas; c.width = 512; c.height = 168; const x = c.getContext('2d'); x.fillStyle = '#f4f4f1'; x.fillRect(0, 0, 512, 168); x.fillStyle = '#123a8c'; x.fillRect(0, 0, 512, 40); x.strokeStyle = '#111'; x.lineWidth = 8; x.strokeRect(4, 4, 504, 160);
  x.fillStyle = '#fff'; x.font = '700 26px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('COSTA RUN', 256, 22); x.fillStyle = '#111'; x.font = '900 104px "Arial Black", Arial, sans-serif'; x.fillText(plate.text, 256, 108, 470);
  if (!plate.tex) { plate.tex = new THREE.CanvasTexture(c); plate.tex.colorSpace = THREE.SRGBColorSpace; plate.tex.anisotropy = 8; } plate.tex.needsUpdate = true; }
function addPlates(c) { drawPlate(); c.car.updateMatrixWorld(true); const ray = new THREE.Raycaster(), mat = new THREE.MeshStandardMaterial({ map: plate.tex, roughness: .45, metalness: .1 }), geo = new THREE.PlaneGeometry(.4, .13), P = c.def.plate || {};
  for (const [dir, yf] of [[1, P.rear ?? .42], [-1, P.front ?? .27]]) { if (yf === false) continue; const y = c.dim.y * yf; ray.set(new THREE.Vector3(0, y, dir * (c.dim.z / 2 + 1)), new THREE.Vector3(0, 0, -dir)); const hit = ray.intersectObject(c.body, true)[0]; if (!hit) continue;
    const m = new THREE.Mesh(geo, mat); m.position.set(0, y, hit.point.z + dir * .014); if (dir < 0) m.rotation.y = Math.PI; c.body.add(m); } }
const stuck = { t: 0 };
const carIds = () => Object.keys(REG.cars).filter((k) => !REG.cars[k].hidden);
const carCache = new Map(); let REG = null, carBusy = false;
const carLoading = new Map();
function fetchCar(id) { if (carCache.has(id)) return Promise.resolve(); if (!carLoading.has(id)) carLoading.set(id, (async () => { const c = await loadCar(gltf, import.meta.url, id, TOUCH ? 512 : 0); if (!c.ok) throw new Error('o modelo "' + c.id + '" não tem quatro rodas identificáveis; ajuste "wheels" em cars.json'); c.paint.color.set(store.get('cor.' + c.id, c.def.color || '#c8ccd0')); if (!c.def.imported) addPlates(c); c.car.visible = false; garage.add(c.car); renderer.compile(garage, camera); c.car.removeFromParent(); c.car.visible = true; carCache.set(id, c); })().finally(() => carLoading.delete(id))); return carLoading.get(id); }
async function preloadCars() { if (TOUCH) return; /* no celular, 20 carros na memória derrubam o navegador: cada um carrega quando é escolhido */ for (const id of carIds()) { if (REG.cars[id].imported) continue; try { await fetchCar(id); } catch (e) {} await new Promise((r) => setTimeout(r, 300)); } }
async function setupCar(id) {
  if (!REG) { REG = await loadRegistry(import.meta.url); await loadImports(); } id = REG.cars[id] && !REG.cars[id].hidden ? id : REG.default;
  await fetchCar(id);

  if (CAR) CAR.car.removeFromParent(); if (veh) { world.removeVehicleController(veh.vc); world.removeRigidBody(veh.body); }
  CAR = carCache.get(id); (state === 'play' ? scene : garage).add(CAR.car); store.set('carro', CAR.id);
  veh = createVehicle(RAPIER, world, { ...startAt(IS_OPEN ? N - 170 : 8), wheels: CAR.spec, radius: CAR.radius, mass: CAR.def.mass, peak: CAR.def.peak, vmax: CAR.def.vmax, grip: CAR.def.grip, drift: CAR.def.drift }); applyTune();
  for (let i = 0; i < 90; i++) { stepVehicle(veh, {}, H); world.step(); }
}
async function useCar(next) { if (carBusy) return; carBusy = true; $('gNome').textContent = 'Carregando…'; const inPlay = state === 'play', at = inPlay ? locate(veh.body.translation().x, veh.body.translation().z).i : 8;
  try { await setupCar(next); if (TOUCH) for (const [id, c] of carCache) if (c !== CAR && !c.def.imported) { descartaCarro(c); carCache.delete(id); } if (inPlay) { scene.add(blob); reset(clamp(at, 4, N - 5)); } else placeInGarage(); drawCarCard(); if (CAR.def.imported && !CAR.wheelsBy) toast('Não achei as rodas deste modelo: ele anda, mas as rodas ficam paradas.', 5); }
  catch (e) { $('gNome').textContent = 'Não carregou'; toast('Este veículo não carregou: ' + e.message, 5); } carBusy = false; refreshMenu(); }
const swapCar = (dir) => { const ids = carIds(); return useCar(ids[(ids.indexOf(CAR.id) + dir + ids.length) % ids.length]); };
// ---- veículos importados: o arquivo fica guardado só neste aparelho (IndexedDB) e nunca é enviado
const garageDb = () => new Promise((ok, no) => { const r = indexedDB.open('costarun', 1); r.onupgradeneeded = () => r.result.createObjectStore('carros', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const dbDo = async (mode, fn) => { const db = await garageDb(); return new Promise((ok, no) => { const tx = db.transaction('carros', mode), q = fn(tx.objectStore('carros')); tx.oncomplete = () => ok(q && q.result); tx.onerror = tx.onabort = () => no(tx.error || new Error('sem espaço no aparelho')); }); };
function registerImport(rec) { REG.cars[rec.id] = { imported: true, auto: true, flip: !!rec.flip, brand: 'Importado', name: rec.name, file: URL.createObjectURL(rec.blob), mass: 1450, peak: 620, cyl: 6, credit: '' }; }
async function loadImports() { try { for (const rec of await dbDo('readonly', (st) => st.getAll())) registerImport(rec); } catch (e) {} }
async function importFiles(files) { for (const f of files) { if (!/\.(glb|gltf)$/i.test(f.name)) { toast('Só arquivos .glb (ou .gltf com tudo embutido).', 4); continue; } if (f.size > 160e6) { toast(f.name + ' passa de 160 MB: grande demais para o navegador.', 5); continue; }
    const rec = { id: 'imp' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), name: f.name.replace(/\.(glb|gltf)$/i, '').replace(/[_-]+/g, ' ').slice(0, 26), blob: f, flip: false };
    try { await dbDo('readwrite', (st) => st.put(rec)); } catch (e) { toast('Não deu para guardar no aparelho: ' + e.message + '. O carro vale só até fechar a página.', 5); }
    registerImport(rec); if (f.size > 45e6) toast('Arquivo pesado (' + Math.round(f.size / 1e6) + ' MB): pode travar no celular.', 4); await useCar(rec.id);
    if (CAR.id !== rec.id) { delete REG.cars[rec.id]; dbDo('readwrite', (st) => st.delete(rec.id)).catch(() => {}); } } }
async function flipImport() { const d = CAR.def; if (!d.imported || carBusy) return; d.flip = !d.flip; const id = CAR.id; try { const rec = await dbDo('readonly', (st) => st.get(id)); if (rec) { rec.flip = d.flip; await dbDo('readwrite', (st) => st.put(rec)); } } catch (e) {} carCache.delete(id); await useCar(id); }
async function removeImport() { const id = CAR.id; if (!CAR.def.imported || carBusy) return; if (!confirm('Remover "' + CAR.def.name + '" deste aparelho?')) return; await useCar(REG.default); carCache.delete(id); URL.revokeObjectURL(REG.cars[id].file); delete REG.cars[id]; dbDo('readwrite', (st) => st.delete(id)).catch(() => {}); drawCarCard(); }
function reset(i) { let st = startAt(i ?? clamp(locate(veh.body.translation().x, veh.body.translation().z).i, 4, N - 5)); if (IS_OPEN && i === undefined) { const t = veh.body.translation(), p = OW.pose(clamp(t.x, OW.area[0] + 30, OW.area[2] - 30), clamp(t.z, OW.area[1] + 30, OW.area[3] - 30)); if (p) st = { pos: { x: p.x, y: p.y, z: p.z }, yaw: p.yaw }; } veh.body.setTranslation(st.pos, true); veh.body.setRotation({ x: 0, y: Math.sin(st.yaw / 2), z: 0, w: Math.cos(st.yaw / 2) }, true); veh.body.setLinvel({ x: 0, y: 0, z: 0 }, true); veh.body.setAngvel({ x: 0, y: 0, z: 0 }, true); veh.gear = 1; camSnap = true; }
// sombra de contato: mancha escura sob a carroceria e uma mais forte sob cada pneu
const blob = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d'); const spot = (cx, cy, rx, ry, a) => { x.save(); x.translate(cx, cy); x.scale(rx, ry); const g2 = x.createRadialGradient(0, 0, 0, 0, 0, 1); g2.addColorStop(0, `rgba(0,0,0,${a})`); g2.addColorStop(.6, `rgba(0,0,0,${a * .6})`); g2.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g2; x.fillRect(-1, -1, 2, 2); x.restore(); };
  spot(64, 128, 56, 118, .62); for (const [cx, cy] of [[26, 56], [102, 56], [26, 200], [102, 200]]) spot(cx, cy, 20, 30, .7);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.renderOrder = 2; scene.add(m); return m; })();

// ------------------------------------------------------------ luz do dia
const skyCache = {}; let look = null, state = qs.has('play') ? 'play' : 'home';
// noite: farol do carro (um facho largo, sem sombra, para caber no celular) e janelas acesas nos prédios
const NIGHT = NIGHT_U, head = new THREE.SpotLight(0xfff0d2, 0, 110, .62, .7, 1.1); scene.add(head, head.target);
// farol do jogador: desligado, baixo ou alto. Acende sozinho ao anoitecer até o jogador mexer no botão.
const farol = { n: 0, auto: true };
// Reflexo vivo: uma câmera de seis lados no lugar do carro fotografa o cenário em volta, e essa foto vira o que a pintura, os vidros e os metais refletem.
// Assim o carro reflete a mureta, as árvores, a ponte e o céu daquele ponto, não um céu fixo. Custa seis vistas pequenas do cenário, então só roda em Alta e Ultra, e uma vez a cada fração de segundo.
const REFL = { rt: null, cam: null, t: 0, on: false };
function reflexo(dt, t) { const q = QUAL[opt.q], quer = FX.reflexos && state === 'play' && (opt.q === 'alta' || opt.q === 'ultra');
  if (quer !== REFL.on || CAR.car.userData.refl !== quer) { REFL.on = quer; CAR.car.userData.refl = quer; if (quer && !REFL.rt) { REFL.rt = new THREE.WebGLCubeRenderTarget(opt.q === 'ultra' ? 256 : 128, { type: THREE.HalfFloatType }); REFL.cam = new THREE.CubeCamera(.6, 420, REFL.rt); } CAR.car.traverse((x) => { if (x.isMesh && x.material && 'envMap' in x.material && !x.userData.proxy) { x.material.envMap = quer ? REFL.rt.texture : null; x.material.needsUpdate = true; } }); REFL.t = 0; }
  if (!quer) return; REFL.t -= dt; if (REFL.t > 0) return; REFL.t = opt.q === 'ultra' ? .12 : .3;
  const vis = CAR.car.visible, bv = blob.visible; CAR.car.visible = false; blob.visible = false; REFL.cam.position.set(t.x, t.y + 1.1, t.z); REFL.cam.update(renderer, scene); REFL.rt.texture.needsPMREMUpdate = true; CAR.car.visible = vis; blob.visible = bv; }
// Facho dos faróis: dois cones de luz que aparecem no ar à frente do carro, mais fortes à noite. É luz volumétrica de mentira (um cone transparente que some nas bordas e com a distância), sem custo de cálculo de neblina.
const FACHO_MAT = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uK: { value: 0 } },
  vertexShader: 'varying float vL; varying vec3 vN; varying vec3 vV; void main(){ vL = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'uniform float uK; varying float vL; varying vec3 vN; varying vec3 vV; void main(){ float borda = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); float a = borda * pow(vL, 1.6) * uK; gl_FragColor = vec4(vec3(1., .93, .78) * a, a); }' });
function facho() { const quer = FX.facho && farol.n > 0 && state === 'play'; let g = CAR.car.userData.facho; if (!g) { if (!quer) return; g = CAR.car.userData.facho = new THREE.Group(); const L = 16, geo = new THREE.ConeGeometry(2.4, L, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, -L / 2); /* ponta no farol, boca para a frente (-z) */
    for (const sx of [-1, 1]) { const m = new THREE.Mesh(geo, FACHO_MAT); m.position.set(sx * CAR.dim.x * .3, CAR.dim.y * .48, -CAR.dim.z * .5 + .1); m.rotation.x = -.045; m.frustumCulled = false; m.renderOrder = 4; m.raycast = () => {}; g.add(m); } CAR.car.add(g); }
  g.visible = quer; if (quer) FACHO_MAT.uniforms.uK.value = (NIGHT_U.value > .5 ? .2 : .05) * (farol.n === 2 ? 1.5 : 1); }
function applyFarol() { head.intensity = [0, 520, 1150][farol.n]; head.distance = [0, 80, 190][farol.n]; head.decay = 1.25; /* o facho antigo estourava em branco tudo que ficava perto: guard-rail, muro, traseira de outro carro */ head.angle = farol.n === 2 ? .5 : .66; const b = document.getElementById('bFarol'); if (b) { b.classList.toggle('on', farol.n === 1); b.classList.toggle('hi', farol.n === 2); } }
function cycleFarol() { farol.auto = false; farol.n = (farol.n + 1) % 3; applyFarol(); toast(['Farol desligado', 'Farol baixo', 'Farol alto'][farol.n], 1.2); }
async function setLook(key) {
  const Lk = LOOKS[key]; opt.hora = key; store.set('hora', key);
  if (!skyCache[key]) skyCache[key] = Promise.all([new Promise((ok) => new HDRLoader().load(url(Lk.sky + '_env.hdr'), ok, undefined, () => ok(null))), new Promise((ok, no) => texL.load(url(Lk.sky + '_sky.jpg'), ok, undefined, () => no(new Error('céu não carregou'))))]).then(([hdr, bg]) => { bg.mapping = THREE.EquirectangularReflectionMapping; bg.colorSpace = THREE.SRGBColorSpace; const pm = new THREE.PMREMGenerator(renderer); if (hdr) hdr.mapping = bg.mapping; const env = pm.fromEquirectangular(hdr || bg).texture; pm.dispose(); return { bg, env }; });
  const { bg, env } = await skyCache[key]; look = Lk; scene.background = bg; scene.backgroundIntensity = Lk.bgI; scene.environment = env; scene.environmentIntensity = Lk.env;
  if (HORIZ) HORIZ.col.value.set(Lk.fog[0], Lk.fog[1], Lk.fog[2]).multiplyScalar(Lk.night ? .5 : .42);
  NIGHT.value = Lk.night ? 1 : 0; if (farol.auto) farol.n = Lk.night ? 1 : 0; applyFarol();
  SUN.set(...Lk.sun).normalize(); sun.color.set(Lk.sunCol); sun.intensity = Lk.sunI; hemi.color.set(Lk.hemi[0]); hemi.groundColor.set(Lk.hemi[1]); hemi.intensity = Lk.hemi[2];
  const ext = Lk.sun[1] < .4 ? 62 : 44; Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 20, far: 560 }); sun.shadow.camera.updateProjectionMatrix();
  if (state === 'home') return;
  U.uSun.value.copy(SUN); U.uFog.value.set(...Lk.fog); U.uGlow.value.set(...Lk.glow); U.uDen.value = Lk.den * (IS_OPEN ? .4 : 1); U.uExpo.value = Lk.expo * (IS_OPEN && !Lk.night ? .9 : 1); /* no mundo aberto se enxerga quilômetros: com a névoa dos circuitos tudo virava um véu branco */ U.uGrade.value.set(...Lk.grade);
}


// ------------------------------------------------------------ tela inicial: garagem em 3D, com o carro de verdade
const garage = new THREE.Scene(), HOME = { t: 0 };
function buildGarage() {
  const conc = (c, r) => new THREE.MeshStandardMaterial({ map: TEX.plaster, color: c, roughness: r });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(70, 70).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: TEX.plaster, color: 0x2a2b30, roughness: .3, metalness: 0, envMapIntensity: 1.1 })); floor.receiveShadow = true; garage.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(70, 70).rotateX(Math.PI / 2), conc(0x2a2b2e, .95)); ceil.position.y = 3.5; garage.add(ceil);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(70, 3.5), conc(0x3a3b3e, .95)); wall.position.set(0, 1.75, 24); wall.rotation.y = Math.PI; garage.add(wall);
  // faixa de segurança amarela e preta nos pilares
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#8a8b8c'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#f5c400'; for (let i = -2; i < 4; i++) { x.beginPath(); x.moveTo(i * 64, 128); x.lineTo(i * 64 + 32, 128); x.lineTo(i * 64 + 96, 0); x.lineTo(i * 64 + 64, 0); x.fill(); }
  const chev = new THREE.CanvasTexture(c); chev.colorSpace = THREE.SRGBColorSpace; chev.wrapS = chev.wrapT = THREE.RepeatWrapping; chev.repeat.set(1, 1.6);
  const pm = conc(0x8d8e90, .9), bm = new THREE.MeshStandardMaterial({ map: chev, roughness: .7 }), pg = new THREE.BoxGeometry(.9, 3.5, .9), bg = new THREE.BoxGeometry(.92, 1.25, .92);
  for (const px of [-11, -4.6, 4.6, 11]) for (const pz of [4.5, 11, 17.5]) { const p = new THREE.Mesh(pg, pm); p.position.set(px, 1.75, pz); p.castShadow = p.receiveShadow = true; const b = new THREE.Mesh(bg, bm); b.position.set(px, 1.45, pz); garage.add(p, b); }
  // réguas de luz no teto: são elas que desenham os reflexos na pintura
  const lm = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 4.2, 4.5) });
  for (const [lx, rz] of [[-3.2, .16], [0, .16], [3.2, .16], [7.4, .16]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.11, .04, 30), lm); l.position.set(lx, 3.46, 7); l.rotation.y = rz; garage.add(l); }
  const line = new THREE.Mesh(new THREE.PlaneGeometry(.2, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe0b000, roughness: .5 })); line.position.set(-3.1, .004, 4); line.rotation.y = .16; garage.add(line);
  // COSTA MOTORSPORT: paredes, tapete da plataforma, armários de ferramenta e painel. Feitos em código: ainda não há modelos 3D de oficina no projeto.
  { const wm = conc(0x34353a, .95), mkWall = (w, x, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.5), wm); m.position.set(x, 1.75, z); m.rotation.y = ry; garage.add(m); }; mkWall(34, 0, -9.5, 0); mkWall(36, -15, 7, Math.PI / 2); mkWall(36, 15, 7, -Math.PI / 2);
    const mat = new THREE.Mesh(new THREE.BoxGeometry(3.2, .012, 6.2), new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: .62, metalness: .5 })); mat.position.y = .006; mat.receiveShadow = true; garage.add(mat);
    const ym = new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: .5 }); for (const [w, d, x, z] of [[3.36, .08, 0, 3.14], [3.36, .08, 0, -3.14], [.08, 6.36, 1.64, 0], [.08, 6.36, -1.64, 0]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, .014, d), ym); b.position.set(x, .007, z); garage.add(b); }
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256; const g = cv.getContext('2d'); g.fillStyle = '#f2c200'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#111214'; g.fillRect(0, 0, 256, 14); for (let i = 0; i < 4; i++) { g.fillStyle = '#b89400'; g.fillRect(8, 22 + i * 58, 240, 3); g.fillStyle = '#111214'; g.fillRect(70, 40 + i * 58, 116, 9); } const dt = new THREE.CanvasTexture(cv); dt.colorSpace = THREE.SRGBColorSpace;
    const cab = new THREE.MeshStandardMaterial({ map: dt, roughness: .45, metalness: .3 }), blk = new THREE.MeshStandardMaterial({ color: 0x101113, roughness: .5, metalness: .4 }), top = new THREE.MeshStandardMaterial({ color: 0x5b5d61, roughness: .35, metalness: .7 });
    const chest = (x, z, ry, w, hh) => { const G = new THREE.Group(), b = new THREE.Mesh(new THREE.BoxGeometry(w, hh, .62), [blk, blk, top, blk, cab, blk]); b.position.y = hh / 2 + .06; b.castShadow = true; G.add(b); G.position.set(x, 0, z); G.rotation.y = ry; garage.add(G); };
    for (let i = 0; i < 5; i++) { chest(-14.6, -5.5 + i * 2.5, Math.PI / 2, 1.5 + (i % 2) * .5, i % 2 ? 1.7 : .98); chest(14.6, -5.5 + i * 2.5, -Math.PI / 2, 1.5 + ((i + 1) % 2) * .5, i % 2 ? .98 : 1.7); } for (let i = 0; i < 6; i++) chest(-8.6 + i * 3.4, -9.1, 0, 2.2, i % 3 === 1 ? 1.7 : .98);
    const pc = document.createElement('canvas'); pc.width = 512; pc.height = 256; const p = pc.getContext('2d'); p.fillStyle = '#1a1b1e'; p.fillRect(0, 0, 512, 256); p.fillStyle = '#0c0c0e'; for (let y = 10; y < 256; y += 14) for (let x = 10; x < 512; x += 14) p.fillRect(x, y, 2, 2); p.strokeStyle = '#b9bcc0'; p.lineCap = 'round';
    for (let i = 0; i < 11; i++) { const x = 34 + i * 44, l = 70 + (i * 37) % 90; p.lineWidth = 7; p.beginPath(); p.moveTo(x, 40); p.lineTo(x, 40 + l); p.stroke(); p.lineWidth = 3; p.beginPath(); p.arc(x, 34, 9, .6, 2.5, true); p.stroke(); p.beginPath(); p.arc(x, 46 + l, 8, 0, 7); p.stroke(); } const pt = new THREE.CanvasTexture(pc); pt.colorSpace = THREE.SRGBColorSpace;
    for (const x of [-10.2, -3.4, 3.4, 10.2]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), new THREE.MeshStandardMaterial({ map: pt, roughness: .8 })); b.position.set(x, 2.3, -9.46); garage.add(b); }
    const led = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 3.4, 3.7) }); for (const z of [-6, -2.2]) { const l = new THREE.Mesh(new THREE.BoxGeometry(24, .04, .11), led); l.position.set(0, 3.46, z); garage.add(l); }
    const sign = document.createElement('canvas'); sign.width = 1024; sign.height = 128; const q = sign.getContext('2d'); q.fillStyle = '#0b0b0c'; q.fillRect(0, 0, 1024, 128); q.font = 'italic 900 84px -apple-system, "Helvetica Neue", Arial, sans-serif'; q.textBaseline = 'middle'; q.fillStyle = '#fff'; q.fillText('COSTA', 60, 68); q.fillStyle = '#ffd400'; q.fillText('MOTORSPORT', 60 + q.measureText('COSTA ').width, 68); const st = new THREE.CanvasTexture(sign); st.colorSpace = THREE.SRGBColorSpace;
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(7, .875), new THREE.MeshBasicMaterial({ map: st })); sg.position.set(0, 2.75, -9.45); garage.add(sg); }
  const pmr = new THREE.PMREMGenerator(renderer); garage.environment = pmr.fromScene(garage, .03).texture; pmr.dispose(); garage.environmentIntensity = .7; garage.background = new THREE.Color(0x030304);
  const key = new THREE.SpotLight(0xffffff, 46, 30, .75, .7, 1.4); key.position.set(-2.5, 3.35, -3.5); key.target.position.set(.2, .3, .2); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0005; key.shadow.radius = 5;
  const rim = new THREE.SpotLight(0xffd9a0, 14, 30, .5, .9, 1.4); rim.position.set(5, 3.2, 5); rim.target.position.set(0, 1.1, .5);
    garage.add(key, key.target, new THREE.HemisphereLight(0xaab0c0, 0x303036, 1.1));
}
function garageUniforms() { U.uFog.value.set(.012, .012, .016); U.uGlow.value.set(.012, .012, .016); U.uDen.value = .016; U.uExpo.value = .82; U.uGrade.value.set(1, 1, 1.02); U.uBlur.value = 0; U.uSpeed.value = .6; U.uCar.value.set(.5, .5, 0); }
// progresso real: cada metro rodado vale experiência, e o nível sai dela
const prog = { xp: store.get('xp', 0), nome: store.get('nome', 'PILOTO'), saved: 0 };
function drawProfile() { const lvl = 1 + Math.floor(Math.sqrt(prog.xp / 2000)), a = (lvl - 1) ** 2 * 2000, b = lvl ** 2 * 2000; $('pNome').textContent = prog.nome; $('pNivelTxt').textContent = 'NV. ' + lvl; $('pBar').style.width = clamp((prog.xp - a) / (b - a), 0, 1) * 100 + '%'; $('pMoedas').textContent = Math.floor(prog.xp / 10).toLocaleString('pt-BR'); }
function drawCarCard() { const d = CAR.def, ids = carIds(); $('gNome').textContent = ((d.brand || '') + ' ' + (d.name || CAR.id)).toUpperCase(); $('gPos').textContent = (ids.indexOf(CAR.id) + 1) + ' / ' + ids.length; document.body.classList.toggle('imp', !!d.imported); $('creditos').textContent = [...Object.values(REG.cars).map((c) => c.credit).filter(Boolean), 'Objetos de rua: syedraza (Sketchfab), CC BY 4.0', 'Vegetação, pedras, texturas e céus: Poly Haven, CC0'].filter(Boolean).join(' · '); $('cMarca').textContent = (d.brand || '').toUpperCase(); $('cNome').textContent = (d.name || CAR.id).toUpperCase(); $('cSpec').textContent = [d.year, d.cv ? d.cv + ' CV' : '', d.drive].filter(Boolean).join('  •  ');
  // ficha técnica: números do carro real e quatro barras que saem dos mesmos valores que a física usa
  const top = d.vmax || d.top, t100 = d.t100 || (d.mass && d.peak ? +(1.44 * d.mass / d.peak).toFixed(1) : 0), br = (n) => n.toLocaleString('pt-BR'), linha = (k, v, u) => v ? '<dt>' + k + '</dt><dd>' + v + (u ? '<small>' + u + '</small>' : '') + '</dd>' : '';
  $('fMarca').textContent = (d.brand || '').toUpperCase() + (d.year ? '  ' + d.year : ''); $('fNome').textContent = d.name || CAR.id;
  $('fDados').innerHTML = linha('Potência', d.cv && br(d.cv), 'CV') + linha('Torque', d.nm && br(d.nm), 'N·m') + linha('0 a 100', t100 && br(t100), 's') + linha('Máxima', top && br(top), 'km/h') + linha('Peso', d.mass && br(d.mass), 'kg') + linha('Tração', { AWD: 'Integral', RWD: 'Traseira', FWD: 'Dianteira' }[d.drive] || d.drive) + linha('Motor', d.motor);
  const pc = (v) => Math.round(clamp(v, .06, 1) * 100), barra = (k, v) => '<div>' + k + '<i><b style="width:' + pc(v) + '%"></b></i></div>';
  $('fBar').innerHTML = barra('Velocidade', ((top || 250) - 150) / 290) + barra('Aceleração', (7.2 - (t100 || 5)) / 4.9) + barra('Aderência', ((d.grip || .95) - .8) / .26) + barra('Drift', d.drift !== undefined ? d.drift : d.drive === 'RWD' ? .65 : .4); }
function placeInGarage() { garage.add(CAR.car, blob); CAR.car.position.set(0, 0, 0); CAR.car.rotation.set(0, 0, 0); CAR.body.rotation.set(0, 0, 0); CAR.body.position.y = 0; CAR.wheels.forEach((w) => { w.pivot.position.y = w.y0; w.pivot.rotation.y = w.front ? .32 : 0; }); blob.position.set(0, .012, 0); blob.rotation.set(0, 0, 0); blob.quaternion.identity(); blob.scale.set(CAR.dim.x * 1.25, 1, CAR.dim.z * 1.14); ofi.id = null; ofiApply(); }
// ------------------------------------------------------------ COSTA MOTORSPORT: personalização por veículo, guardada e levada para as partidas
const OFI_DEF = { acab: 0, rodaCor: null, rodaTam: 1, pinca: null, altura: 0, camb: 0, pel: 0 };
const FIN = [['Metálico', .55, .24, 1, 0], ['Fosco', .12, .8, 0, 0], ['Brilhante', .04, .09, 1, 0], ['Perolizado', .42, .2, 1, 1]]; // nome, metal, rugosidade, verniz, iridescência
const OFI_CAM = { pintura: [-.64, .15, 6.3, 0, .62, 0], rodas: [-1.12, .07, 3.3, -.55, .4, -1.2], susp: [-1.57, .05, 5.7, 0, .45, 0], vidros: [-.95, .3, 5.3, 0, .95, .2] };
const ofi = { open: false, cat: 'pintura', saved: null, draft: null, cor: null, cor0: null, parts: null, h: 0, yaw: -.64, pitch: .15, dist: 6.3, tgt: new THREE.Vector3(0, .62, 0), w: { yaw: -.64, pitch: .15, dist: 6.3, tgt: new THREE.Vector3(0, .62, 0) } };
function ofiParts(C) { if (C.ofiParts) return C.ofiParts; const P = { rims: [], cal: [], glass: [], clones: new Map() }, vid = (C.def && C.def.vidros) || [], seen = new Set(), keep = (o) => { o.userData.m0 = o.userData.m0 || o.material; seen.add(o); };
  const calRe = /calip|pin[cç]a|break_cover|brake(?!.*(dis[ck]|light|lamp|rotor))|freio(?!.*disco)/i, skipRe = /tire|tyre|rubber|gum|pneu|borracha|logo|badge|emblem|dis[ck]|disco|rotor|plate|glass|vidro|bolt|nut|parafuso|koplamp/i, glassRe = /glass|vidro|window|windshield/i, notGlass = /light|lamp|farol|lantern|refletor|laranja|vidro_r|red|white|mirror|espelho|o_glass|r_glass|surr|hl_/i;
  const etq = (o) => { for (let p = o; p; p = p.parent) { const m = /^WHEEL_.._(TIRE|RIM|DISC|CAL)/.exec(p.name || ''); if (m) return m[1]; } return ''; }; // carros preparados trazem a peça no nome do nó
  for (const w of C.wheels) w.pivot.traverse((o) => { if (!o.isMesh) return; const e = etq(o); if (e) { if (e === 'RIM') { P.rims.push(o); keep(o); } else if (e === 'CAL') { P.cal.push(o); keep(o); } return; } const nm = (o.material.name || '') + ' ' + o.name; if (calRe.test(nm)) { P.cal.push(o); keep(o); } else if (!skipRe.test(nm)) { P.rims.push(o); keep(o); } });
  C.car.traverse((o) => { if (!o.isMesh || o.isSprite || seen.has(o) || o.userData.lente) return; /* lente de farol não leva película */ const m = o.material, nm = (m.name || '') + ' ' + o.name; if (calRe.test(nm)) { P.cal.push(o); keep(o); } else if (vid.includes(m.name) || (glassRe.test(nm) && !notGlass.test(nm) && (m.transparent || m.opacity < 1 || m.transmission > 0))) { P.glass.push(o); keep(o); } });
  return (C.ofiParts = P); }
function ofiLoad() { ofi.saved = { ...OFI_DEF, ...store.get('ofi.' + CAR.id, {}) }; ofi.draft = { ...ofi.saved }; ofi.cor0 = ofi.cor = store.get('cor.' + CAR.id, '#' + CAR.paint.color.getHexString()); }
// aplica um conjunto de ajustes ao carro atual. É chamado ao vivo na oficina e sempre que o carro entra na garagem ou numa partida.
function ofiApply(t = ofi.saved, cor = ofi.cor0) { if (!CAR) return; if (!t || ofi.id !== CAR.id) { ofi.id = CAR.id; ofiLoad(); t = ofi.saved; cor = ofi.cor0; } const P = ofiParts(CAR), pm = CAR.paint, f = FIN[t.acab] || FIN[0];
  if (cor) pm.color.set(cor); pm.metalness = f[1]; pm.roughness = f[2]; pm.clearcoat = f[3]; if ((pm.iridescence > 0) !== (f[4] > 0)) pm.needsUpdate = true; pm.iridescence = f[4]; pm.iridescenceIOR = 1.7; pm.iridescenceThicknessRange = [180, 520];
  const tint = (list, key, col) => { for (const o of list) { if (!col) { o.material = o.userData.m0; continue; } const k = key + o.userData.m0.uuid; let m = P.clones.get(k); if (!m) { m = o.userData.m0.clone(); P.clones.set(k, m); } m.color.set(col); if (key === 'r') { m.metalness = Math.max(.6, m.metalness ?? .6); m.roughness = Math.min(.4, m.roughness ?? .4); } o.material = m; } };
  tint(P.rims, 'r', t.rodaCor); tint(P.cal, 'c', t.pinca);
  for (const o of P.glass) { const m0 = o.userData.m0; if (t.pel <= 0) { o.material = m0; continue; } let m = P.clones.get('g' + m0.uuid); if (!m) { m = m0.clone(); P.clones.set('g' + m0.uuid, m); } m.transparent = true; m.opacity = lerp(Math.min(m0.opacity, .9), .97, t.pel); if (m.transmission !== undefined) m.transmission = (m0.transmission || 0) * (1 - t.pel); m.color.copy(m0.color).multiplyScalar(1 - .88 * t.pel); o.material = m; }
  for (const w of CAR.wheels) { w.s0 = w.s0 ?? w.pivot.scale.x; w.pivot.scale.setScalar(w.s0 * t.rodaTam); w.dy = CAR.radius * (t.rodaTam - 1); w.pivot.rotation.z = Math.sign(w.pivot.position.x || 1) * -t.camb * Math.PI / 180; if (state !== 'play') w.pivot.position.y = w.y0 + w.dy; }
  ofi.h = t.altura; if (state !== 'play') CAR.body.position.y = ofi.h; }
const ofiLive = () => ofiApply(ofi.draft, ofi.cor);
function ofiOpen(on) { ofi.open = on; document.body.classList.toggle('ofi', on); document.body.classList.remove('gar'); if (on) { ofi.id = null; ofiApply(); $('ofNome').textContent = CAR.def.name || CAR.id; $('ofMarca').textContent = CAR.def.brand || 'Importado'; ofiCat('pintura'); } else { ofi.id = null; ofiApply(); } }
function ofiCat(c) { ofi.cat = c; const p = OFI_CAM[c], W = ofi.w; W.yaw = p[0]; W.pitch = p[1]; W.dist = p[2] * (c === 'rodas' ? 1 : Math.max(1, CAR.dim.z / 4.5)); if (c === 'rodas') { const fw = CAR.wheels.find((w) => w.front && w.pivot.position.x < 0) || CAR.wheels[0]; W.tgt.set(fw.pivot.position.x, fw.y0, fw.pivot.position.z); } else W.tgt.set(p[3], p[4], p[5]);
  for (const b of $('ofCats').children) b.classList.toggle('on', b.dataset.c === c); const box = $('ofOpts'), D = ofi.draft; box.textContent = '';
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; }, grp = (label) => { const g = el('div', 'grp'); g.appendChild(el('b', '', label)); box.appendChild(g); return g; };
  const sw = (g, cols, cur, set, livre) => { for (const c of cols) { const b = el('button', 'sw' + (c === cur ? ' on' : '') + (c ? '' : ' orig')); if (c) b.style.background = c; else b.textContent = 'Original'; b.addEventListener('click', () => { set(c); ofiLive(); ofiCat(ofi.cat); }); g.appendChild(b); } if (livre) { const i = el('input', 'livre'); i.type = 'color'; i.value = /^#[0-9a-f]{6}$/i.test(cur || '') ? cur : '#808080'; i.setAttribute('aria-label', 'Cor livre'); i.addEventListener('input', () => { set(i.value); ofiLive(); }); g.appendChild(i); } };
  const sl = (g, min, max, step, val, fmt, set) => { const i = el('input'), o = el('span', 'val', fmt(val)); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = val; i.addEventListener('input', () => { set(+i.value); o.textContent = fmt(+i.value); ofiLive(); }); g.appendChild(i); g.appendChild(o); };
  if (c === 'pintura') { sw(grp('Cor'), ['#aeb1b5', '#101114', '#b3121c', '#1634a8', '#e8730c', '#f2f2ee', '#ffd400', '#2f6b3a'], ofi.cor, (v) => { ofi.cor = v; }, true); const g = grp('Acabamento'); FIN.forEach((f, i) => { const b = el('button', 'chip' + (D.acab === i ? ' on' : ''), f[0]); b.addEventListener('click', () => { D.acab = i; ofiLive(); ofiCat('pintura'); }); g.appendChild(b); }); }
  if (c === 'rodas') { const P = ofiParts(CAR); sw(grp('Cor da roda'), [null, '#0d0d0f', '#3b3d42', '#c9ccd1', '#f4f4f1', '#b98a2f', '#b3121c'], D.rodaCor, (v) => { D.rodaCor = v; }, true); sl(grp('Tamanho'), .95, 1.06, .01, D.rodaTam, (v) => (v >= 1 ? '+' : '') + Math.round((v - 1) * 100) + '%', (v) => { D.rodaTam = v; });
    const g = grp('Pinças'); if (P.cal.length) sw(g, [null, '#c1121f', '#ffd400', '#1f4fa8', '#111214', '#e8730c'], D.pinca, (v) => { D.pinca = v; }, true); else g.appendChild(el('span', 'nota', 'Este modelo não tem pinça como peça separada.'));
    box.appendChild(el('span', 'nota', 'Outros modelos de roda entram quando houver jogos de roda em GLB no projeto.')); }
  if (c === 'susp') { sl(grp('Altura'), -.07, .06, .005, D.altura, (v) => (v > 0 ? '+' : '') + Math.round(v * 100) + ' cm', (v) => { D.altura = v; }); sl(grp('Cambagem'), 0, 8, .5, D.camb, (v) => (v ? '-' : '') + v.toFixed(1).replace('.', ',') + '°', (v) => { D.camb = v; }); }
  if (c === 'vidros') { const P = ofiParts(CAR); if (P.glass.length) sl(grp('Película'), 0, .95, .05, D.pel, (v) => Math.round(v * 100) + '%', (v) => { D.pel = v; }); else box.appendChild(el('span', 'nota', 'Este modelo não tem vidros como peça separada.')); } }
for (const b of $('ofCats').children) b.addEventListener('click', () => ofiCat(b.dataset.c));
$('gOficina').addEventListener('click', () => ofiOpen(true)); $('ofVoltar').addEventListener('click', () => ofiOpen(false));
$('ofAplicar').addEventListener('click', () => { ofi.saved = { ...ofi.draft }; ofi.cor0 = ofi.cor; store.set('ofi.' + CAR.id, ofi.saved); store.set('cor.' + CAR.id, ofi.cor); toast('Alterações aplicadas ao ' + (CAR.def.name || 'carro'), 2); });
$('ofReset').addEventListener('click', () => { ofi.draft = { ...OFI_DEF }; ofi.cor = CAR.def.color || ofi.cor0; ofiLive(); ofiCat(ofi.cat); toast('Configuração original. Toque em Aplicar para confirmar.', 2.4); });
{ const d = $('ofDrag'), pt = new Map(); let pinch = 0; d.addEventListener('pointerdown', (e) => { d.setPointerCapture(e.pointerId); pt.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
  d.addEventListener('pointermove', (e) => { const p = pt.get(e.pointerId); if (!p) return; const W = ofi.w; if (pt.size === 1) { W.yaw -= (e.clientX - p[0]) * .0065; W.pitch = clamp(W.pitch + (e.clientY - p[1]) * .004, .03, .95); } p[0] = e.clientX; p[1] = e.clientY; if (pt.size === 2) { const [a, b] = [...pt.values()], dd = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) W.dist = clamp(W.dist * pinch / dd, 2.4, 8.2); pinch = dd; } });
  const up = (e) => { pt.delete(e.pointerId); pinch = 0; }; d.addEventListener('pointerup', up); d.addEventListener('pointercancel', up); d.addEventListener('wheel', (e) => { e.preventDefault(); ofi.w.dist = clamp(ofi.w.dist * (1 + Math.sign(e.deltaY) * .08), 2.4, 8.2); }, { passive: false }); }
function toast(msg, sec = 3) { const t = $('toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => { t.style.display = 'none'; }, sec * 1000); }
let sirenNode = null;
function siren(on) { try { if (!on) { if (sirenNode) { sirenNode.o.stop(); clearInterval(sirenNode.i); sirenNode = null; } return; } if (sirenNode || !opt.som) return; const A = window.AudioContext || window.webkitAudioContext; siren.ctx = siren.ctx || new A(); const c = siren.ctx, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; g.gain.value = .035; o.connect(g).connect(c.destination); o.start(); let hi = false; sirenNode = { o, i: setInterval(() => { hi = !hi; o.frequency.setTargetAtTime(hi ? 960 : 700, c.currentTime, .08); }, 420) }; } catch (e) {} }
const MODOS = { livre: ['Livre', 'Sem regras, a estrada é sua'], corrida: ['Corrida', 'Contra 4 rivais até a chegada'], vida: ['Vida Real', 'Trânsito, limite da via e polícia'] };
opt.modo = MODOS[store.get('modo', 'livre')] ? store.get('modo', 'livre') : 'livre'; opt.som = true;
const AICFG = { dens: store.get('aiDens', 1), agr: store.get('aiAgr', 1), pol: store.get('aiPol', 2), frota: store.get('aiFrota', 0) };
// chama do nitro: um sprite aditivo atrás do carro, criado uma vez por carro e só ligado e desligado depois
const CHAMA_TEX = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 30); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(120,190,255,.95)'); g.addColorStop(.6, 'rgba(255,130,30,.5)'); g.addColorStop(1, 'rgba(255,90,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const CHAMA_MAT = new THREE.SpriteMaterial({ map: CHAMA_TEX, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
function chama(obj, z, on) { let s = obj.userData.chama; if (!s) { if (!on) return; s = obj.userData.chama = new THREE.Sprite(CHAMA_MAT); s.position.set(0, .38, z + .35); obj.add(s); } s.visible = !!on; if (on) { const k = 1.1 + Math.random() * .5; s.scale.set(k, k * .8, 1); } }
const modes = createModes({ RAPIER, chama, world, scene, S, N, STEP, LEN, $, prog, locate, toast, siren, pose: (x, y, z, yaw) => { const b = veh.body; b.setTranslation({ x, y, z }, true); b.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); veh.gear = 1; camSnap = true; }, trocaMapa: (m, sala) => { if (MAPS[m]) location.href = location.pathname + '?sala=' + encodeURIComponent(sala) + '&mapa=' + m; }, mapa: opt.mapa, open: OW, gltf, city: IS_CITY ? CITY : null, quality: opt.q, cfg: () => AICFG, night: () => NIGHT_U.value > .5, veh: () => veh, car: () => CAR, saveProg: () => { store.set('xp', Math.round(prog.xp)); },
  loadNpc: async () => { const c = await loadCar(gltf, import.meta.url, 'npc'); for (const w of c.wheels) if (!w.own) w.spin.userData.spin = true; return c; } });
function drawModo() { $('hModoTxt').textContent = MODOS[opt.modo][0]; $('hModoSub').textContent = MODOS[opt.modo][1]; }
async function play(mode, arg) { if (carBusy) return; carBusy = true; $('online').classList.remove('open');
  try { await goPlay(); await modes.start(mode, arg); } catch (e) { modes.stop(); toast((mode === 'online' ? 'Não deu para conectar: ' : 'Não deu para iniciar o modo: ') + e.message + '. Você está no modo Livre.', 5); } carBusy = false; }
function goHome() { marca(0); if (au && au.ctx) au.master.gain.setTargetAtTime(0, au.ctx.currentTime, .08); modes.stop(); state = 'home'; resize(); document.body.classList.add('home'); document.body.classList.remove('gar'); $('menu').classList.remove('open'); placeInGarage(); garageUniforms(); store.set('xp', Math.round(prog.xp)); drawProfile(); drawCarCard(); }
async function goPlay() { marca(1); state = 'play'; resize(); document.body.classList.remove('home', 'gar'); scene.add(CAR.car, blob); camera.clearViewOffset(); await setClima(); reset(8); audioOn(); }

// ------------------------------------------------------------ entrada e menu
const keys = {}, pad = { l: 0, r: 0, gas: 0, brk: 0, hb: 0, steer: 0, steerOn: false, drift: 0 }; let steerIn = 0, camMode = store.get('cam', 0), camSnap = true; const lookAround = { yaw: 0, pitch: 0, id: null, x: 0, y: 0, idle: 9 };
renderer.domElement.addEventListener('pointerdown', (e) => { if (state !== 'play' || lookAround.id !== null) return; lookAround.id = e.pointerId; lookAround.x = e.clientX; lookAround.y = e.clientY; });
addEventListener('pointermove', (e) => { if (e.pointerId !== lookAround.id) return; lookAround.yaw = clamp(lookAround.yaw - (e.clientX - lookAround.x) * .008, -Math.PI, Math.PI); lookAround.pitch = clamp(lookAround.pitch + (e.clientY - lookAround.y) * .004, -.25, .7); lookAround.x = e.clientX; lookAround.y = e.clientY; lookAround.idle = 0; });
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, (e) => { if (e.pointerId === lookAround.id) lookAround.id = null; });
addEventListener('keydown', (e) => { keys[e.code] = true; if (e.code === 'KeyQ') setSeta(1); if (e.code === 'KeyE') setSeta(-1); if (e.code === 'KeyX') shift(1); if (e.code === 'KeyZ') shift(-1); if (e.code === 'KeyC') { camMode = (camMode + 1) % 3; store.set('cam', camMode); } if (e.code === 'KeyL') cycleFarol(); if (e.code === 'KeyH') setSeta(2); if (e.code === 'KeyV') toggleRetro(); if (e.code === 'KeyR') reset(); if (e.code === 'KeyT') toggleStats(); if (e.code === 'KeyM' || e.code === 'Escape') toggleMenu(); if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); audioOn(); });
addEventListener('keyup', (e) => { keys[e.code] = false; });
// volante na tela: gira com o dedo (o ângulo do toque em volta do centro vira a direção, proporcional) e volta sozinho ao soltar
{ // Volante por toque. Dedo no aro do volante: gira com o dedo, como um volante de verdade (50 graus de dedo já é volante todo).
  // Dedo no miolo ou fora do volante: arrastar para os lados (58 px = volante todo), porque ali o ângulo em volta do centro não diz nada.
  const z = $('steerZone'), wheel = $('volante'), R = 58, FULL = .87; let id = null, x0 = 0, gira = false, last = 0, acc = 0;
  const geo = (e) => { const r = wheel.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2); return { a: Math.atan2(dy, dx), d: Math.hypot(dx, dy) / (r.width / 2) }; };
  const end = (e) => { if (e.pointerId !== id) return; id = null; pad.steer = 0; pad.steerOn = false; };
  z.addEventListener('pointerdown', (e) => { e.preventDefault(); if (id !== null) return; id = e.pointerId; const g = geo(e); gira = g.d > .32 && g.d < 1.3; last = g.a; acc = 0; x0 = e.clientX; pad.steer = 0; pad.steerOn = true; try { z.setPointerCapture(id); } catch (err) {} audioOn(); });
  z.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return;
    if (gira) { const g = geo(e); if (g.d < .15) { last = g.a; return; } let d = g.a - last; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; last = g.a; acc = clamp(acc + d, -FULL, FULL); const v = acc / FULL; pad.steer = -Math.sign(v) * Math.max(0, Math.abs(v) - .03) / .97; return; }
    let d = e.clientX - x0; if (d > R) { x0 = e.clientX - R; d = R; } else if (d < -R) { x0 = e.clientX + R; d = -R; } pad.steer = -Math.sign(d) * Math.max(0, Math.abs(d) - 3) / (R - 3); });
  for (const ev of ['pointerup', 'pointercancel']) z.addEventListener(ev, end); }
// setas (pisca): ligam no toque, piscam no painel e no carro, e desligam sozinhas depois da curva
const seta = { on: 0, t: 0, turned: false, lamps: null }; // on: 1 esquerda, -1 direita, 2 pisca-alerta
function setSeta(d) { seta.on = seta.on === d ? 0 : d; seta.t = 0; seta.turned = false; $('sL').classList.toggle('on', seta.on === 1 || seta.on === 2); $('sR').classList.toggle('on', seta.on === -1 || seta.on === 2); $('bAlerta').classList.toggle('on', seta.on === 2); }
function toggleRetro() { mirror.on = !mirror.on; store.set('retro', mirror.on ? 1 : 0); $('bRetro').classList.toggle('on', mirror.on); }
$('sL').addEventListener('pointerdown', (e) => { e.preventDefault(); setSeta(1); audioOn(); }); $('sR').addEventListener('pointerdown', (e) => { e.preventDefault(); setSeta(-1); audioOn(); });
$('bAlerta').addEventListener('pointerdown', (e) => { e.preventDefault(); setSeta(2); audioOn(); }); $('bFarol').addEventListener('pointerdown', (e) => { e.preventDefault(); cycleFarol(); }); $('bRetro').addEventListener('pointerdown', (e) => { e.preventDefault(); toggleRetro(); }); $('bRetro').classList.toggle('on', mirror.on);
let glowTex = null;
// luzes do carro do jogador: brilhos presos à carroceria (seta, freio, lanterna, ré e farol), que estouram no bloom
function carLamps() { if (!glowTex) { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,255,255,.75)'); gr.addColorStop(.6, 'rgba(255,255,255,.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); glowTex = new THREE.CanvasTexture(cv); }
  // As luzes são coladas na lataria de verdade: um raio vem de fora e para onde encontra o carro. Antes eram postas na borda da caixa do modelo e, em carro de frente inclinada, flutuavam no ar.
  const G = new THREE.Group(), car = CAR.car, p0 = car.position.clone(), q0 = car.quaternion.clone(); car.position.set(0, 0, 0); car.quaternion.identity(); car.updateMatrixWorld(true);
  const meshes = [], hintF = new THREE.Box3(), hintR = new THREE.Box3(), tb = new THREE.Box3(); car.traverse((o) => { if (!o.isMesh || o.isSprite) return; meshes.push(o); const nm = (o.name + ' ' + (o.material && o.material.name || '')).toLowerCase(); if (/head.?l(ight|amp)|farol|front.?light/.test(nm)) hintF.union(tb.setFromObject(o, true)); else if (/tail.?l(ight|amp)|brake.?l|rear.?light|lantern/.test(nm)) hintR.union(tb.setFromObject(o, true)); });
  const B = new THREE.Box3().setFromObject(car, true), W = B.max.x - B.min.x, H = B.max.y - B.min.y, L = B.max.z - B.min.z, cx = (B.min.x + B.max.x) / 2, ray = new THREE.Raycaster(), O = new THREE.Vector3(), Dv = new THREE.Vector3();
  const snap = (x, y, dir) => { O.set(x, y, dir > 0 ? B.max.z + 2 : B.min.z - 2); Dv.set(0, 0, -dir); ray.set(O, Dv); ray.far = L * .6 + 2; const h = ray.intersectObjects(meshes, false)[0]; if (!h) return null; const end = dir > 0 ? B.max.z : B.min.z; if (Math.abs(h.point.z - end) > L * .24) return null; /* acertou retrovisor, roda ou aerofólio: melhor sem luz do que luz solta */ return h.point.z + dir * .035; };
  const ok = (b) => !b.isEmpty() && b.max.y - b.min.y < H * .5, yF = ok(hintF) ? (hintF.min.y + hintF.max.y) / 2 : B.min.y + H * .52, yR = ok(hintR) ? (hintR.min.y + hintR.max.y) / 2 : B.min.y + H * .64, xF = ok(hintF) ? Math.max(Math.abs(hintF.max.x - cx), Math.abs(hintF.min.x - cx)) * .8 : W * .3, xR = ok(hintR) ? Math.max(Math.abs(hintR.max.x - cx), Math.abs(hintR.min.x - cx)) * .8 : W * .29;
  const mk = (kind, col, x, y, dir, sz, side) => { const z = snap(x, y, dir); if (z === null) return; const m = new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(...col), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }), sp = new THREE.Sprite(m); sp.position.set(x, y, z); sp.scale.set(sz, sz * .62, 1); sp.userData = { kind, side, col }; sp.visible = false; G.add(sp); return sp; };
  for (const sx of [-1, 1]) { mk('freio', [3.2, .1, .07], cx + sx * xR, yR, 1, .4); mk('re', [1.8, 1.8, 2], cx + sx * xR * .62, yR - H * .04, 1, .2); mk('farol', [1.25, 1.2, 1.05], cx + sx * xF, yF, -1, .24); mk('seta', [3.4, 1.3, .04], cx + sx * xR * 1.12, yR, 1, .3, sx); mk('seta', [3.4, 1.3, .04], cx + sx * xF * 1.14, yF, -1, .3, sx); }
  car.position.copy(p0); car.quaternion.copy(q0); car.updateMatrixWorld(true);
  return G; }
function updateSeta(dt, inp) { $('volante').style.transform = 'rotate(' + (-steerIn * 105).toFixed(1) + 'deg)';
  if (!seta.lamps || seta.lamps.parent !== CAR.car) { if (seta.lamps && seta.lamps.parent) seta.lamps.parent.remove(seta.lamps); seta.lamps = carLamps(); CAR.car.add(seta.lamps); } seta.lamps.visible = state === 'play'; seta.lamps.position.y = ofi.h; /* na tela inicial e na garagem o carro fica de luz apagada */
  if (seta.on && seta.on !== 2) { seta.t += dt; if (Math.abs(steerIn) > .45 && Math.sign(steerIn) === seta.on) seta.turned = true; else if (seta.turned && Math.abs(steerIn) < .08) setSeta(seta.on); } else if (seta.on === 2) seta.t += dt;
  const lit = seta.on && seta.t % .7 < .35, braking = inp && ((inp.brake && !veh.reverse) || inp.hb), on = farol.n > 0;
  for (const b of seta.lamps.children) { const u = b.userData;
    if (u.kind === 'seta') b.visible = !!lit && (seta.on === 2 || u.side === -seta.on);
    else if (u.kind === 'freio') { b.visible = !!braking || (on && !u.alto); const k = braking ? 1 : .22; b.material.color.setRGB(u.col[0] * k, u.col[1] * k, u.col[2] * k); }
    else if (u.kind === 're') b.visible = !!veh.reverse;
    else if (u.kind === 'farol') { b.visible = on; const k = farol.n === 2 ? 1.6 : .85; b.material.color.setRGB(u.col[0] * k, u.col[1] * k, u.col[2] * k); } }
  $('sL').classList.toggle('lit', !!lit && (seta.on === 1 || seta.on === 2)); $('sR').classList.toggle('lit', !!lit && (seta.on === -1 || seta.on === 2)); $('bAlerta').classList.toggle('lit', !!lit && seta.on === 2);
  if (seta.on && au && au.ctx && opt.som) { const k = Math.floor(seta.t / .35); if (k !== seta.k) { seta.k = k; const o = au.ctx.createOscillator(), g = au.ctx.createGain(), t0 = au.ctx.currentTime; o.type = 'square'; o.frequency.value = k % 2 ? 1500 : 1900; g.gain.setValueAtTime(.05, t0); g.gain.exponentialRampToValueAtTime(.0005, t0 + .03); o.connect(g); g.connect(au.master); o.start(t0); o.stop(t0 + .04); } } }
addEventListener('blur', () => { for (const k in keys) keys[k] = false; Object.assign(pad, { l: 0, r: 0, gas: 0, brk: 0, brk2: 0, hb: 0, steer: 0, steerOn: false, drift: 0, nitro: 0 }); }); document.addEventListener('visibilitychange', () => { if (document.hidden) dispatchEvent(new Event('blur')); marca(document.hidden || state !== 'play' ? 0 : 1); });
function shift(d) { if (!veh) return; if (!veh.manual) { veh.manual = true; toast('Câmbio manual. Para voltar ao automático, abra as opções.', 2.6); refreshMenu(); } const g = clamp(veh.gear + d, 1, 6); if (g !== veh.gear && !veh.reverse) { veh.gear = g; veh.shiftT = .14; } }
$('bUp').addEventListener('pointerdown', (e) => { e.preventDefault(); shift(1); audioOn(); });
{ // botão "−": toque rápido reduz a marcha; segurando, freia de verdade (e engata a ré depois de parar), como o pedal. Antes ele só dava freio-motor, que não para o carro.
  const el = $('bDn'); let t0 = 0, tm = 0, held = false; const solta = () => { clearTimeout(tm); if (held) { held = false; pad.brk2 = 0; el.classList.remove('hit'); } };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); audioOn(); try { el.setPointerCapture(e.pointerId); } catch (_) {} t0 = e.timeStamp; clearTimeout(tm); tm = setTimeout(() => { held = true; pad.brk2 = 1; el.classList.add('hit'); }, 160); });
  el.addEventListener('pointerup', (e) => { e.preventDefault(); if (e.timeStamp - t0 < 260) shift(-1); /* pela hora do toque, não pela hora em que o jogo o processou: com o jogo lento um toque rápido continua sendo toque */ solta(); }); for (const ev of ['pointercancel', 'lostpointercapture']) el.addEventListener(ev, solta); }
for (const [id, k] of [['bNitro', 'nitro'], ['bDrift', 'drift'], ['bGas', 'gas'], ['bBrk', 'brk'], ['bHb', 'hb']]) { const el = $(id), set = (v) => (e) => { e.preventDefault(); pad[k] = v; el.classList.toggle('hit', !!v); if (v) audioOn(); }; el.addEventListener('pointerdown', (e) => { try { el.setPointerCapture(e.pointerId); } catch (_) {} set(1)(e); }); for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, set(0)); }
for (const ev of ['gesturestart', 'dblclick']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
function toggleStats() { opt.stats = !opt.stats; $('stats').style.display = opt.stats ? 'block' : 'none'; }
function toggleMenu() { $('menu').classList.toggle('open'); refreshMenu(); }
function chips(el, items, cur, fn) { el.textContent = ''; for (const [k, label] of items) { const b = document.createElement('button'); b.textContent = label; b.className = k === cur ? 'on' : ''; b.addEventListener('click', () => fn(k)); el.appendChild(b); } }
function refreshMenu() { $('mConvite').style.display = modes && modes.room ? '' : 'none'; $('mReset').style.display = state === 'play' ? '' : 'none'; $('mHome').style.display = state === 'play' ? '' : 'none'; if (CAR) $('mCarNome').textContent = ((CAR.def.brand || '') + ' ' + (CAR.def.name || '')).trim();
  chips($('mPerfil'), Object.entries(PROFILES).map(([k, v]) => [k, v.name]), opt.perfil, (k) => { opt.perfil = k; store.set('perfil', k); opt.tune = store.get('tune.' + k, null) || {}; applyTune(); refreshMenu(); });
  const box = $('mTune'); box.textContent = '';
  for (const [key, label, min, max] of TUNE) { const row = document.createElement('label'), sp = document.createElement('span'), r = document.createElement('input'); sp.textContent = label; r.type = 'range'; r.min = min; r.max = max; r.step = .01; r.value = veh.tune[key]; r.addEventListener('input', () => { opt.tune[key] = +r.value; store.set('tune.' + opt.perfil, opt.tune); applyTune(); }); row.append(sp, r); box.appendChild(row); }
  $('rowIr').style.display = IS_OPEN ? '' : 'none'; if (IS_OPEN) chips($('mIr'), MAPS[opt.mapa].spots.map((p) => [p[0], p[1]]), '', (k) => { if (modes.mode === 'corrida') { toast('Atalhos de lugar ficam desligados durante a corrida', 2.5); return; } const sp = MAPS[opt.mapa].spots.find((p) => p[0] === k), p = OW.pose(sp[2], sp[3]); if (!p) return; OW.warm(p.x, p.z); veh.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true); veh.body.setRotation({ x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) }, true); veh.body.setLinvel({ x: 0, y: 0, z: 0 }, true); veh.body.setAngvel({ x: 0, y: 0, z: 0 }, true); camSnap = true; $('menu').classList.remove('open'); toast(sp[1], 2); });
  chips($('mDens'), [[0, 'Pouco'], [1, 'Normal'], [2, 'Intenso']], AICFG.dens, (k) => { AICFG.dens = +k; store.set('aiDens', +k); refreshMenu(); });
  chips($('mFrota'), [[0, 'Realista'], [1, 'Completa']], AICFG.frota, (k) => { AICFG.frota = +k; store.set('aiFrota', +k); refreshMenu(); toast(+k ? 'Frota completa: inclui os modelos antigos de reserva' : 'Frota realista: só os modelos detalhados', 2.4); });
  chips($('mAgr'), [[0, 'Calmos'], [1, 'Normais'], [2, 'Agressivos']], AICFG.agr, (k) => { AICFG.agr = +k; store.set('aiAgr', +k); refreshMenu(); });
  chips($('mPol'), [[0, 'Desligada'], [1, 'Fácil'], [2, 'Normal'], [3, 'Difícil']], AICFG.pol, (k) => { AICFG.pol = +k; store.set('aiPol', +k); refreshMenu(); });
  chips($('mCambio'), [['a', 'Automático'], ['m', 'Manual']], veh && veh.manual ? 'm' : 'a', (k) => { veh.manual = k === 'm'; refreshMenu(); });
  chips($('mHora'), Object.entries(LOOKS).map(([k, v]) => [k, v.name]), opt.hora, async (k) => { await setLook(k); await setClima(); refreshMenu(); });
  if ($('mClima')) chips($('mClima'), [['seco', 'Seco'], ['chuva', 'Chuva']], opt.clima, async (k) => { await setClima(k); refreshMenu(); });
  chips($('mQual'), Object.entries(QUAL).map(([k, v]) => [k, v.nome]), opt.q, (k) => { opt.q = k; opt.auto = false; store.set('q', k); store.set('qauto', false); resize(); buildGrass(); refreshMenu(); }); /* escolher na mão trava: o automático só volta se for religado */
  chips($('mAuto'), [['1', 'Ligado'], ['0', 'Desligado']], opt.auto ? '1' : '0', (k) => { opt.auto = k === '1'; store.set('qauto', opt.auto); AQ.falhou = {}; AQ.h.length = 0; refreshMenu(); });
  { const box = $('mFx'), draw = () => { box.innerHTML = ''; for (const k in FX_NOMES) { const b = document.createElement('button'); b.textContent = FX_NOMES[k]; if (FX[k]) b.className = 'on'; b.onclick = () => { FX[k] = !FX[k]; store.set('fx.' + k, FX[k]); draw(); }; box.appendChild(b); } }; draw(); }
  chips($('mBlur'), [[true, 'Ligado'], [false, 'Desligado']], opt.blur, (k) => { opt.blur = k; store.set('blur', k); refreshMenu(); });
  chips($('mCam'), [[0, 'Perto'], [1, 'Longe'], [2, 'Capô']], camMode, (k) => { camMode = k; store.set('cam', k); refreshMenu(); });
  chips($('mMotor'), [[0, 'Mudo'], [1, 'Baixo'], [2, 'Normal'], [3, 'Alto']], opt.motor, (k) => { opt.motor = k; store.set('motor', k); refreshMenu(); });
  chips($('mCamRe'), [[1, 'Vira para trás'], [0, 'Fica como está']], opt.camRe ? 1 : 0, (k) => { opt.camRe = !!k; store.set('camre', k); refreshMenu(); });
  chips($('mStats'), [[true, 'Mostrar'], [false, 'Ocultar']], opt.stats, () => { toggleStats(); refreshMenu(); });
}
$('hJogar').addEventListener('click', () => play(opt.modo)); $('hConfig').addEventListener('click', toggleMenu); $('mHome').addEventListener('click', goHome);
$('hGaragem').addEventListener('click', () => { document.body.classList.add('gar'); }); $('gVoltar').addEventListener('click', () => { document.body.classList.remove('gar'); }); $('gJogar').addEventListener('click', () => { document.body.classList.remove('gar'); });
$('gPlaca').value = plate.text; $('gPlaca').addEventListener('input', () => { const v = $('gPlaca').value.toUpperCase().replace(/[^A-Z0-9 -]/g, '').slice(0, 7); $('gPlaca').value = v; plate.text = v || 'COS7A26'; store.set('placa', plate.text); drawPlate(); });
function drawTrack(cv, ctrl, cabe) { const x = cv.getContext('2d'), W = cv.width, Hh = cv.height, xs = ctrl.map((p) => p[0]), zs = ctrl.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), zm = (Math.min(...zs) + Math.max(...zs)) / 2, k = (W - 24) / (x1 - x0), kz = cabe ? Math.min(1.6, (Hh - 22) / ((Math.max(...zs) - Math.min(...zs)) * k)) : 1.6 /* cabe: encolhe na vertical o traçado que não caberia no quadro */, P = ctrl.map((p) => [12 + (p[0] - x0) * k, Hh / 2 + (p[1] - zm) * k * kz]);
  x.clearRect(0, 0, W, Hh); x.lineCap = x.lineJoin = 'round'; const path = () => { x.beginPath(); x.moveTo((P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2); for (let i = 1; i < P.length - 1; i++) x.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2); x.quadraticCurveTo(P[P.length - 1][0], P[P.length - 1][1], (P[P.length - 1][0] + P[0][0]) / 2, (P[P.length - 1][1] + P[0][1]) / 2); x.quadraticCurveTo(P[0][0], P[0][1], (P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2); };
  path(); x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = 9; x.stroke(); path(); x.strokeStyle = '#ffd400'; x.lineWidth = 3; x.stroke(); x.fillStyle = '#fff'; for (const p of [[(P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2]]) { x.beginPath(); x.arc(p[0], p[1], 5, 0, 7); x.fill(); } }
function mapLen(ctrl) { let l = 0; for (let i = 0; i < ctrl.length; i++) { const b = ctrl[(i + 1) % ctrl.length]; l += Math.hypot(ctrl[i][0] - b[0], ctrl[i][1] - b[1]); } return l * 1.01; }
for (const [k, m] of Object.entries(MAPS)) { const b = document.createElement('button'); b.className = k === opt.mapa ? 'on' : ''; const ys = m.ctrl.map((p) => p[2]), up = Math.round(Math.max(...ys) - Math.min(...ys));
  b.innerHTML = '<canvas width="520" height="150"></canvas><small></small><b></b><span></span><i></i>'; b.children[1].textContent = m.tag; b.children[2].textContent = m.name; b.children[3].textContent = m.desc; b.children[4].textContent = (mapLen(m.ctrl) / 1000).toFixed(1).replace('.', ',') + ' km por volta  ·  desnível ' + up + ' m' + (k === opt.mapa ? '  ·  atual' : '');
  drawTrack(b.firstChild, m.ctrl, m.plano); b.addEventListener('click', () => { if (k === opt.mapa) { $('mapas').classList.remove('open'); return; } store.set('mapa', k); b.children[4].textContent = 'Carregando…'; const u = new URL(location.href); u.searchParams.delete('mapa'); location.href = u.href; }); $('mapaLista').appendChild(b); }
$('hMapa').addEventListener('click', () => $('mapas').classList.add('open')); $('mapaFechar').addEventListener('click', () => $('mapas').classList.remove('open'));
$('hMapaTxt').textContent = MAPS[opt.mapa].name; $('hMapaSub').textContent = (LEN / 1000).toFixed(1).replace('.', ',') + ' km por volta · ' + MAPS[opt.mapa].tag;
$('gImportar').addEventListener('click', () => $('gArquivo').click()); $('gArquivo').addEventListener('change', async () => { const fs = [...$('gArquivo').files]; $('gArquivo').value = ''; await importFiles(fs); });
$('gGirar').addEventListener('click', flipImport); $('gRemover').addEventListener('click', removeImport); $('mCarPrev').addEventListener('click', () => swapCar(-1)); $('mCarNext').addEventListener('click', () => swapCar(1));
$('gPrev').addEventListener('click', () => swapCar(-1)); $('gNext').addEventListener('click', () => swapCar(1));
$('hModo').addEventListener('click', () => { const ids = Object.keys(MODOS); opt.modo = ids[(ids.indexOf(opt.modo) + 1) % ids.length]; store.set('modo', opt.modo); drawModo(); }); drawModo();
// ------------------------------------------------------------ código de piloto: ajustes e XP iguais em todos os aparelhos (os modelos importados ficam só no aparelho)
const SYNC_RE = /^(cor\.|ofi\.|tune\.|placa$|nome$|perfil$)/, sync = { cod: store.get('sync.cod', ''), busy: false, timer: 0 };
const rawSet = store.set; store.set = (k, v) => { rawSet(k, v); if (sync.cod && (SYNC_RE.test(k) || k === 'xp')) { rawSet('sync.suja', 1); clearTimeout(sync.timer); sync.timer = setTimeout(syncPush, 4000); } };
const syncRpc = async (fn, body, keep) => { const r = await fetch(SB.url + '/rest/v1/rpc/' + fn, { method: 'POST', keepalive: !!keep, headers: { apikey: SB.key, Authorization: 'Bearer ' + SB.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error('sync ' + r.status); return r.json(); };
const syncLocal = () => { const d = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('crn2.') && SYNC_RE.test(k.slice(5))) d[k.slice(5)] = store.get(k.slice(5)); } return d; };
const canon = (v) => JSON.stringify(v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().map((k) => [k, v[k]]) : v); // o servidor devolve as chaves em outra ordem
async function syncPush(keep) { if (!sync.cod || sync.busy) return; sync.busy = true; try { const r = await syncRpc('costarun_salvar', { codigo: sync.cod, novos: syncLocal(), novo_xp: Math.round(prog.xp) }, keep); rawSet('sync.t', r.t); rawSet('sync.suja', 0); } catch (e) {} sync.busy = false; }
// puxa o que está guardado: o XP é sempre o maior dos dois; nos ajustes vale o lado mais recente. forcar = acabou de entrar com um código, o servidor manda.
async function syncPull(forcar) { if (!sync.cod || sync.busy) return false; sync.busy = true; let mudou = false, ok = false; try { const r = await syncRpc('costarun_ler', { codigo: sync.cod }); ok = true;
    if (r) { if (r.xp > prog.xp + 1) { prog.xp = prog.saved = r.xp; rawSet('xp', r.xp); drawProfile(); } if (forcar || r.t > store.get('sync.t', 0)) { for (const [k, v] of Object.entries(r.dados || {})) if (SYNC_RE.test(k) && canon(store.get(k)) !== canon(v)) { rawSet(k, v); mudou = true; } rawSet('sync.t', r.t); } }
  } catch (e) {} sync.busy = false; if (ok && (store.get('sync.suja', 0) || mudou)) await syncPush(); if (mudou && state === 'home') location.reload(); return ok; }
function drawSync() { $('mCodVer').textContent = sync.cod ? 'Ver código' : 'Criar código'; }
$('mCodVer').addEventListener('click', async () => { if (!sync.cod) { const u = crypto.getRandomValues(new Uint8Array(12)); sync.cod = Array.from(u, (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join(''); rawSet('sync.cod', sync.cod); rawSet('sync.suja', 1); drawSync(); await syncPush(); }
  prompt('Seu código de piloto. Use "Entrar com código" no outro aparelho. Quem tiver este código acessa seus ajustes, então não divulgue.', sync.cod); });
$('mCodEntrar').addEventListener('click', async () => { const c = (prompt('Digite o código de piloto do outro aparelho', '') || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!c) return; if (!/^[A-Z0-9]{10,16}$/.test(c)) { toast('Código inválido', 3); return; }
  let r = null; try { r = await syncRpc('costarun_ler', { codigo: c }); } catch (e) { toast('Sem conexão com o servidor. Tente de novo.', 3); return; } if (!r) { toast('Código não encontrado', 3); return; }
  sync.cod = c; rawSet('sync.cod', c); rawSet('sync.suja', 0); drawSync(); toast('Piloto conectado. Carregando seus ajustes…', 3); await syncPull(true); });
drawSync(); syncPull(); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (store.get('sync.suja', 0)) syncPush(true); } else syncPull(); });
// multiplayer: sala por código; o convite é o link desta página com a sala e o mapa
const newRoom = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const inviteUrl = (room) => location.origin + location.pathname + '?sala=' + room + '&mapa=' + opt.mapa;
$('hMulti').addEventListener('click', () => { $('oMapa').textContent = 'Mapa: ' + MAPS[opt.mapa].name; $('online').classList.add('open'); });
$('oSala').addEventListener('input', () => { $('oSala').value = modes.cleanRoom($('oSala').value).replace(/^GERAL$/, ''); });
$('oFechar').addEventListener('click', () => $('online').classList.remove('open')); $('oEntrar').addEventListener('click', () => { if (!$('oSala').value) { toast('Digite o código que seu amigo mandou, ou toque em Criar sala nova', 3.5); $('oSala').focus(); return; } play('online', $('oSala').value); });
$('oCriar').addEventListener('click', () => { const r = newRoom(); $('oSala').value = r; play('online', r); });
$('bCorrida').addEventListener('click', (e) => { e.preventDefault(); if (!modes.netRace()) toast('Já tem uma corrida em andamento', 2); });
async function copyInvite(room) { const url = inviteUrl(room); try { if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: 'Costa Run', text: 'Entra na minha sala do Costa Run', url }); return; } await navigator.clipboard.writeText(url); toast('Convite copiado: ' + url, 4); } catch (e) { if (e && e.name === 'AbortError') return; prompt('Copie o convite:', url); } }
$('oConvite').addEventListener('click', () => { if (!$('oSala').value) $('oSala').value = newRoom(); copyInvite(modes.cleanRoom($('oSala').value)); });
$('mConvite').addEventListener('click', () => { if (modes.room) copyInvite(modes.room); else toast('Convite só vale no Multiplayer. Volte ao início e abra Multiplayer.', 4); });
$('rDeNovo').addEventListener('click', () => { if (modes.mode === 'online') { $('result').classList.remove('open'); modes.netRace(); } else play(modes.mode); }); $('rInicio').addEventListener('click', goHome);
if (qs.get('sala')) { $('oSala').value = modes.cleanRoom(qs.get('sala')); $('oMapa').textContent = 'Mapa: ' + MAPS[opt.mapa].name; $('oTitulo').textContent = 'Você foi convidado'; $('online').classList.add('open'); }
$('perfil').addEventListener('click', () => { const n = prompt('Seu nome de piloto', prog.nome); if (n && n.trim()) { prog.nome = n.trim().slice(0, 14).toUpperCase(); store.set('nome', prog.nome); drawProfile(); } });
for (const hex of ['#aeb1b5', '#f2f2ee', '#101114', '#3a3d42', '#ffd400', '#c1121f', '#1f4fa8', '#2f6b3a']) { const b = document.createElement('button'); b.style.background = hex; b.setAttribute('aria-label', 'Cor ' + hex); b.addEventListener('click', () => { CAR.paint.color.set(hex); store.set('cor.' + CAR.id, hex); }); $('gCores').appendChild(b); }
$('bMenu').addEventListener('click', toggleMenu); $('mClose').addEventListener('click', toggleMenu); $('mReset').addEventListener('click', () => { reset(); toggleMenu(); }); $('mPadrao').addEventListener('click', () => { opt.tune = {}; store.set('tune.' + opt.perfil, {}); applyTune(); refreshMenu(); });

// ------------------------------------------------------------ som: vento e rodagem, que crescem com a velocidade
// ---- som: um barramento mestre, motor por ordens do ciclo de 4 tempos, ruído de combustão, estouros, pneu
let au = null, thr = 0, thrPrev = 0, popT = 0;
function engWave(ctx, cyl) { // espectro em múltiplos da frequência do CICLO (rpm/120): pico na ordem de explosão e "sujeira" nas meias ordens
  const N = 96, re = new Float32Array(N), im = new Float32Array(N); let s = cyl * 7919; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let k = 1; k < N; k++) { const o = k / cyl; let a = .1 / (1 + o * o); if (k % cyl === 0) a = 1 / o ** 1.1; else if (2 * k % cyl === 0) a = .45 / o;
    a *= .6 + .8 * rnd(); const ph = rnd() * 6.283; re[k] = a * Math.cos(ph); im[k] = a * Math.sin(ph); }
  return ctx.createPeriodicWave(re, im); }
// ---- motor por gravações: uma marcha lenta e três faixas de giro, com e sem carga. Cada trecho toca em loop e o tom acompanha a rotação real
// (velocidade = rpm do jogo / rpm em que o trecho foi gravado). Entre faixas vizinhas e entre carga e alívio a mistura é de potência constante.
const ENG_PROF = { m3: { dir: 'som/motor/', idle: ['altezza_lenta', 1114], carga: [['m3_carga_baixa', 1645], ['m3_carga_media', 4700], ['m3_carga_alta', 6590]], solto: [['m3_solto_baixa', 1600], ['m3_solto_media', 4750], ['m3_solto_alta', 5290]] },
  // V8 e quatro cilindros não têm gravação de pé fora: o 'solto' usa os mesmos trechos, abafados por um filtro
  v8: { dir: 'som/motor/', idle: ['v8_baixa', 1626], carga: [['v8_baixa', 1626], ['v8_media', 2424], ['v8_alta', 3519]] },
  i4: { dir: 'som/motor/', idle: ['i4_lenta', 859], carga: [['i4_baixa', 2556], ['i4_alta', 3771]] } }, engBuf = new Map();
function stopEng() { if (!au.smp) return; for (const l of [au.smp.idle, ...au.smp.carga, ...au.smp.solto]) { try { l.s.stop(); } catch (e) {} l.g.disconnect(); } au.smp = null; }
async function engProfile(key) { // key nulo: carro sem motor a combustão
  if (au.prof === key) return; au.prof = key; const tok = ++au.tok; stopEng(); popT = 0; if (!key) return;
  const P = ENG_PROF[key], names = [P.idle, ...P.carga, ...(P.solto || P.carga)]; if (!au.engLP) { au.engLP = au.ctx.createBiquadFilter(); au.engLP.type = 'lowpass'; au.engLP.frequency.value = 520; au.engLP.Q.value = .5; au.engLP.connect(au.eng); }
  try { const bufs = await Promise.all(names.map(async ([n]) => { let b = engBuf.get(n); if (!b) { const r = await fetch(url(P.dir + n + '.wav')); if (!r.ok) throw new Error(n); b = await au.ctx.decodeAudioData(await r.arrayBuffer()); engBuf.set(n, b); } return b; }));
    if (tok !== au.tok) return; // carregamento atrasado de um carro que já foi trocado
    const L = names.map(([n, ref], i) => { const s = au.ctx.createBufferSource(), g = au.ctx.createGain(); s.buffer = bufs[i]; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(!P.solto && i > P.carga.length ? au.engLP : au.eng); s.start(0, Math.random() * bufs[i].duration); return { s, g, ref }; });
    au.smp = { idle: L[0], carga: L.slice(1, 1 + P.carga.length), solto: L.slice(1 + P.carga.length) };
  } catch (e) { if (tok === au.tok) au.prof = 'falhou'; /* sem as gravações, o sintetizador antigo continua valendo */ } }
function audioOn() {
  if (au) { if (au.ctx && au.ctx.state !== 'running') au.ctx.resume(); return; }
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)(), sr = ctx.sampleRate;
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const F = (type, f, q, db, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = db; b.connect(to); return b; };
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.connect(ctx.destination); const master = G(opt.som ? 1 : 0, comp);
    const buf = ctx.createBuffer(1, sr * 2, sr), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = (type, f, q, to) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; const gn = G(0, to), flt = F(type, f, q, 0, gn); s.connect(flt); s.start(0, Math.random() * 2); return { flt, gn }; };
    const eng = G(1, master), out = G(0, eng), lp = F('lowpass', 600, .8, 0, out); // barramento do motor, separado de pneus, vento e rodagem
    const f1 = F('peaking', 140, 1.4, 8, F('peaking', 520, 2, 4, F('peaking', 2300, 2.5, 1, lp))); // ressonâncias FIXAS do escape: o tom sobe, o timbre do cano fica
    const sh = ctx.createWaveShaper(), cv = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; cv[i] = Math.tanh(1.8 * x + .35 * x * x); } sh.curve = cv; sh.oversample = '2x'; sh.connect(f1);
    const drive = G(.4, sh), osc = ctx.createOscillator(), osc2 = ctx.createOscillator(); osc.connect(drive); osc2.detune.value = 9; osc2.connect(G(.6, drive)); osc.start(); osc2.start();
    const rasp = noise('bandpass', 1700, .7, f1), raspAmt = G(0); osc.connect(raspAmt); raspAmt.connect(rasp.gn.gain); // ruído pulsando no ritmo das explosões
    au = { ctx, master, eng, smp: null, prof: undefined, tok: 0, out, lp, drive, osc, osc2, raspAmt, pop: noise('bandpass', 260, 1.2, master), tire: noise('bandpass', 1150, 7, master), wind: noise('bandpass', 500, .6, master), road: noise('lowpass', 180, .4, master), cyl: 0 };
  } catch (e) { au = {}; } }
function audioFrame(dt, now, veh, inp, CAR, opt, k01, state) {
  if (!au || !au.ctx) return; const tt = au.ctx.currentTime, on = state === 'play' ? 1 : 0, S = (p, v, tc) => p.setTargetAtTime(v, tt, tc);
  const cyl = CAR.def.voz || CAR.def.cyl || 6; if (au.cyl !== cyl) { au.cyl = cyl; const w = engWave(au.ctx, cyl); au.osc.setPeriodicWave(w); au.osc2.setPeriodicWave(w); }
  const r = clamp((veh.rpm - 900) / 6400, 0, 1); thr = lerp(thr, inp.gas, 1 - Math.exp(-(inp.gas ? 9 : 5) * dt));
  const ev = CAR.def.cyl === 0, lim = !ev && inp.gas && veh.rpm > REDLINE - 60 && Math.sin(now * .09) < 0 ? .6 : 1, cut = ev ? .25 : veh.shiftT > 0 ? .3 : 1, f = ev ? 30 + veh.speed * 5 : veh.rpm / 120 * (1 + (Math.random() - .5) * .03 * (1 - r) ** 3);
  // carga: o motor só "grita" quando está de fato acelerando o carro. Em velocidade constante, mesmo com o pé embaixo, ele assenta num ronco mais baixo e abafado.
  const load = au.load = lerp(au.load || 0, thr * clamp(.3 + cam.aLong / 6, .3, 1), 1 - Math.exp(-5 * dt)), vol = [0, .45, 1, 1.5][opt.motor];
  S(au.master.gain, opt.som ? 1 : 0, .05); S(au.osc.frequency, f, .045); S(au.osc2.frequency, f, .045);
  S(au.drive.gain, .3 + .6 * load, .06); S(au.lp.frequency, 300 + 650 * r + load * (700 + 1700 * r), .08); S(au.raspAmt.gain, .16 * load * r, .06);
  { const cy = CAR.def.cyl || 6; engProfile(ev ? null : cy >= 8 ? 'v8' : cy <= 4 ? 'i4' : 'm3'); } const smp = au.smp; if (ev) popT = 0;
  S(au.out.gain, smp || ev ? 0 : on * vol * (.035 + .085 * load + .015 * r) * cut * lim, .05); // elétrico: sem osciladores, sem combustão, sem estouros; com gravações, o sintetizador se cala
  if (smp) { const rpm = Math.max(600, veh.rpm), gC = Math.sin(thr * 1.5708), gS = Math.cos(thr * 1.5708), base = on * vol * cut * lim; let gi = 0;
    const mix = (arr, lvl) => { const refs = [smp.idle.ref, ...arr.map((l) => l.ref)]; let i = 0; while (i < refs.length - 2 && rpm >= refs[i + 1]) i++; const t = clamp(Math.log(rpm / refs[i]) / Math.log(refs[i + 1] / refs[i]), 0, 1), a = Math.cos(t * 1.5708), b = Math.sin(t * 1.5708);
      arr.forEach((l, k) => { S(l.g.gain, (k + 1 === i ? a : k === i ? b : 0) * lvl, .045); S(l.s.playbackRate, clamp(rpm / l.ref, .35, 2.4), .04); }); if (i === 0) gi += a * lvl; };
    mix(smp.carga, base * gC * (.5 + .5 * load) * .95); mix(smp.solto, base * gS * .5); S(smp.idle.g.gain, gi, .045); S(smp.idle.s.playbackRate, clamp(rpm / smp.idle.ref, .5, 2), .04); }
  if (thrPrev && !inp.gas && r > .55) popT = .6; thrPrev = inp.gas; if (popT > 0) { popT -= dt; if (on && Math.random() < dt * 9) { au.pop.gn.gain.setValueAtTime(.14 * Math.min(1, vol), tt); au.pop.gn.gain.exponentialRampToValueAtTime(.001, tt + .05); } }
  S(au.tire.gn.gain, on * .12 * clamp((Math.abs(veh.slip) - .25) * 2, 0, 1) * Math.min(1, veh.speed / 8), .06); S(au.tire.flt.frequency, 950 + 500 * k01, .1);
  S(au.wind.gn.gain, on * .22 * k01 ** 1.6, .1); S(au.wind.flt.frequency, 380 + 1500 * k01, .1); S(au.road.gn.gain, on * .3 * Math.min(1, veh.speed / 35), .1); S(au.road.flt.frequency, 120 + 260 * k01, .1); }

// ------------------------------------------------------------ câmera: baixa e próxima, com atraso, recuo sob aceleração e FOV por velocidade
const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), yaw: 0, dist: 4.4, fov: 55, aLong: 0, uPrev: 0, kick: 0, roll: 0 }, T3 = new THREE.Vector3(), Q = new THREE.Quaternion(), FW = new THREE.Vector3(), UP = new THREE.Vector3();
function updateCam(dt) {
  const t = veh.body.translation(), v = veh.body.linvel(), sp = veh.speed; Q.copy(veh.body.rotation()); FW.set(0, 0, -1).applyQuaternion(Q); UP.set(0, 1, 0).applyQuaternion(Q);
  const yaw = Math.atan2(-FW.x, -FW.z), a = clamp((veh.fwd - cam.uPrev) / Math.max(dt, 1e-3), -25, 25); cam.uPrev = veh.fwd; cam.aLong = lerp(cam.aLong, a, 1 - Math.exp(-4 * dt)); const k01 = Math.min(1, sp / 80);
  // câmera de ré: engatou a ré e o carro começou a andar para trás, a câmera vira para mostrar o caminho; volta quando o carro para ou anda para frente
  if (opt.camRe && veh.reverse && veh.fwd < -.7) { cam.revT = Math.min(.4, (cam.revT || 0) + dt); if (cam.revT >= .25) cam.rev = true; } else if (veh.fwd > -.25) { cam.revT = Math.max(0, (cam.revT || 0) - dt * .7); if (cam.revT <= 0) cam.rev = false; }
  const rv = cam.rev ? -1 : 1;
  if (camMode === 2) {
    camera.position.set(t.x, t.y, t.z).addScaledVector(UP, CAR.dim.y * .78).addScaledVector(FW, cam.rev ? -CAR.dim.z * .5 : CAR.dim.z * .06); T3.set(t.x, t.y, t.z).addScaledVector(FW, 30 * rv).addScaledVector(UP, CAR.dim.y * .6); camera.up.copy(UP); camera.lookAt(T3); cam.pos.copy(camera.position); cam.fov = lerp(cam.fov, 60 + 16 * k01, 1 - Math.exp(-4 * dt));
  } else {
    const vyaw = sp > 5 && veh.fwd > 0 ? Math.atan2(-v.x, -v.z) : yaw, want = yaw + clamp(angDiff(vyaw, yaw), -.9, .9) * .7 + (cam.rev ? Math.PI : 0);
    cam.yaw = camSnap ? want : cam.yaw + angDiff(want, cam.yaw) * (1 - Math.exp(-(3.6 + sp * .06) * dt));
    // a distância quase não cresce com a velocidade: quem dá a sensação é o FOV. A aceleração puxa o carro para longe e a freada traz para perto.
    const far = camMode === 1, len = CAR.dim.z, dist = (far ? len * 1.55 : len * 1.08) + k01 * .35 + clamp(cam.aLong, -14, 10) * .045, hgt = (far ? 2.05 : 1.32) - k01 * .12 + lookAround.pitch * 3; cam.dist = lerp(cam.dist, dist, camSnap ? 1 : 1 - Math.exp(-3.4 * dt));
    lookAround.idle += dt; if (lookAround.id === null && lookAround.idle > 1.4) { const kk = 1 - Math.exp(-3.5 * dt); lookAround.yaw = lerp(lookAround.yaw, 0, kk); lookAround.pitch = lerp(lookAround.pitch, 0, kk); }
    const cy = cam.yaw + lookAround.yaw; T3.set(t.x + Math.sin(cy) * cam.dist, t.y + hgt, t.z + Math.cos(cy) * cam.dist);
    if (camSnap) cam.pos.copy(T3); else { const k = 1 - Math.exp(-14 * dt); cam.pos.x = lerp(cam.pos.x, T3.x, k); cam.pos.z = lerp(cam.pos.z, T3.z, k); cam.pos.y = lerp(cam.pos.y, T3.y, 1 - Math.exp(-5 * dt)); }
    cam.pos.y = Math.max(cam.pos.y, heightAt(cam.pos.x, cam.pos.z) + .45);
    cam.kick *= Math.exp(-6 * dt); const sh = k01 ** 3 * .028 + cam.kick, tt = performance.now() * .001;
    camera.position.copy(cam.pos); camera.position.x += (Math.sin(tt * 31) + Math.sin(tt * 47.3)) * .5 * sh; camera.position.y += (Math.sin(tt * 37.7) + Math.sin(tt * 53.1)) * .5 * sh;
    T3.set(t.x, t.y + .82, t.z).addScaledVector(FW, rv * (2.2 + sp * .05) * Math.max(0, Math.cos(lookAround.yaw))); T3.x -= Math.cos(yaw) * veh.steer * 2.4; T3.z += Math.sin(yaw) * veh.steer * 2.4;
    cam.look.lerp(T3, camSnap ? 1 : 1 - Math.exp(-11 * dt)); camera.up.set(0, 1, 0); camera.lookAt(cam.look);
    cam.roll = lerp(cam.roll, clamp(-veh.steer * k01 * .09 - veh.slip * .08, -.06, .06), 1 - Math.exp(-4 * dt)); camera.rotateZ(cam.roll); // inclina de leve para dentro da curva
    cam.fov = lerp(cam.fov, 50 + 24 * k01 ** 1.4 + clamp(cam.aLong, 0, 10) * .4 + (veh.boost ? 8 : 0), camSnap ? 1 : 1 - Math.exp(-3 * dt));
  }
  camSnap = false; if (Math.abs(camera.fov - cam.fov) > .02) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
}

// ------------------------------------------------------------ carga progressiva: pista e carro primeiro, cenário logo depois
say('Carregando céu e carro…');
resize(); addEventListener('resize', resize);
await Promise.all([setLook(opt.hora), setupCar(qs.get('car') || store.get('carro', '')).catch(() => setupCar(''))]);
buildGrass(); buildGarage();
if (IS_OPEN) { $('osm').textContent = OW.credit; say('Montando Brasília…'); const t = veh.body.translation(); OW.warm(t.x, t.z); }
if (state === 'home') goHome();
setTimeout(preloadCars, 1500);
if (CAIU) setTimeout(() => toast('O jogo fechou no meio da última corrida. Abri no gráfico Leve.', 5), 900);
$('load').style.opacity = 0; setTimeout(() => $('load').remove(), 600);
dress().then(() => { window.__next.dressed = true; }).catch((e) => { $('toast').textContent = 'Parte do cenário não carregou: ' + e.message; $('toast').style.display = 'block'; });
if (!TOUCH) setTimeout(() => { $('keys').style.opacity = 0; }, 9000);
$('stats').style.display = opt.stats ? 'block' : 'none';

const bodyTilt = { r: 0, p: 0 }; let last = performance.now(), acc = 0, fN = 0, fT = 0, ms = 0, lastV = 0; const PV = new THREE.Vector3();
// telemetria: tempos de quadro dos últimos 30 s de jogo. Média = quadros/tempo; 1% baixo = fps médio do 1% de quadros mais lentos.
const perf = { buf: new Float32Array(3600), i: 0, n: 0, avg: 0, low: 0, sec: 0, reset() { this.i = this.n = 0; this.avg = this.low = this.sec = 0; } };
// Qualidade automática: média de 3 s abaixo de 45 fps desce um degrau e avisa; 10 s seguidos acima de 58 sobe um (até Alta; Ultra só na mão).
// Um degrau que já derrubou o fps nesta sessão não é tentado de novo, senão o jogo ficaria subindo e descendo.
const AQ = { h: [], bom: 0, espera: 14, falhou: {}, ordem: ['leve', 'baixa', 'media', 'alta'] };
function autoQ(fps) { if (!opt.auto || state !== 'play' || document.hidden) { AQ.h.length = 0; AQ.bom = 0; return; } if (AQ.espera > 0) { AQ.espera--; return; } AQ.h.push(fps); if (AQ.h.length > 3) AQ.h.shift(); AQ.bom = fps > 58 ? AQ.bom + 1 : 0;
  const i = AQ.ordem.indexOf(opt.q), med = AQ.h.reduce((a, b) => a + b, 0) / AQ.h.length; let k = null;
  if (AQ.h.length === 3 && med < 45 && i > 0) { AQ.falhou[opt.q] = 1; k = AQ.ordem[i - 1]; } else if (AQ.bom >= 10 && i >= 0 && i < (TOUCH ? AQ.ordem.indexOf('baixa') : AQ.ordem.length - 1) && /* no celular o automático não passa de Baixa */ !AQ.falhou[AQ.ordem[i + 1]]) k = AQ.ordem[i + 1];
  if (k) { const desceu = AQ.ordem.indexOf(k) < i; opt.q = k; store.set('q', k); AQ.h.length = 0; AQ.bom = 0; AQ.espera = 6; resize(); buildGrass(); toast('Qualidade ajustada para ' + QUAL[k].nome + (desceu ? ' para manter o jogo liso' : ''), 3); if ($('menu').classList.contains('open')) refreshMenu(); } }
function perfCalc() { const P = perf; if (!P.n) return; let T = 0, k = 0; const a = []; for (let j = 0; j < P.n && T < 30; j++) { const v = P.buf[(P.i - 1 - j + P.buf.length) % P.buf.length]; T += v; a.push(v); k++; } a.sort((x, y) => y - x); const w = Math.max(1, Math.round(k * .01)); let s = 0; for (let j = 0; j < w; j++) s += a[j]; P.avg = k / T; P.low = w / s; P.sec = T; }
// horizonte de Brasília: duas faixas de silhueta em volta da câmera (linha de árvores e prédios baixos a 1,4 km, chapada a 2,9 km). A neblina do passe final dá a perspectiva aérea.
HORIZ = IS_OPEN ? (() => { const G = new THREE.Group(), col = { value: new THREE.Vector3(.3, .3, .3) }, mk = (R, H, kind) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 96, 1, true), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { uC: col, uH: { value: H }, uK: { value: kind } },
    vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 vP; uniform vec3 uC; uniform float uH, uK; float h1(float n){ return fract(sin(n*127.1)*43758.5453); } float n1(float x){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h1(i),h1(i+1.),f); }
      void main(){ float a=atan(vP.z,vP.x), y=vP.y+uH*.5, top;
        if(uK<.5){ top=uH*(.22+.5*n1(a*5.+3.)+.2*n1(a*17.)+.08*n1(a*53.)); }                       // chapada: ondulação larga e baixa
        else { float tr=.16+.14*n1(a*90.)+.1*n1(a*260.); float b=floor(a*64.), hb=h1(b), w=fract(a*64.); float pred=step(.6,hb)*step(.08+.3*h1(b+3.),w)*step(w,.94-.3*h1(b+5.))*(.28+.5*h1(b+9.))*smoothstep(.35,.6,n1(a*3.+1.)); top=uH*max(tr,pred); } // linha de árvores e blocos de prédios em trechos
        if(y>top) discard; gl_FragColor=vec4(uC*(uK<.5?1.:.8)*mix(.82,1.,y/max(top,1.)),1.); }` })); m.position.y = H / 2 - 1; m.frustumCulled = false; G.add(m); };
  mk(2900, 120, 0); mk(1400, 46, 1); G.position.y = OD.meta.landY; scene.add(G); const f = LOOKS[opt.hora].fog; col.value.set(f[0], f[1], f[2]).multiplyScalar(LOOKS[opt.hora].night ? .5 : .42); return { G, col }; })() : null;
// ------------------------------------------------------------ chuva: riscos de água em volta da câmera (uma chamada de desenho), pista molhada e menos aderência
const RAIN = (() => { const n = 1500, p = new Float32Array(n * 6), e = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = Math.random() * 44, y = Math.random() * 20, z = Math.random() * 44; p.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aFim', new THREE.BufferAttribute(e, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uV: { value: new THREE.Vector3() } },
    vertexShader: `attribute float aFim; uniform float uT; uniform vec3 uC, uV; varying float vA; void main(){ vec3 q=position; q.y=mod(q.y-uT*(17.+fract(position.x*7.3)*6.),20.); q.xz=mod(q.xz-uC.xz,44.)-22.; q.y-=6.; vec3 w=q+uC; vec3 d=normalize(vec3(-uV.x*.05,-1.,-uV.z*.05)); w+=d*aFim*(.55+length(uV.xz)*.012); vA=(1.-aFim*.6)*smoothstep(22.,12.,length(q.xz)); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: `varying float vA; void main(){ gl_FragColor=vec4(vec3(.7,.75,.82),.46*vA); }` });
  const o = new THREE.LineSegments(g, m); o.frustumCulled = false; o.visible = false; o.renderOrder = 5; scene.add(o); return o; })();
async function setClima(k) { if (k) { opt.clima = k; store.set('clima', k); } await setLook(opt.hora); const w = opt.clima === 'chuva'; WET.value = w ? 1 : 0; RAIN.visible = w; if (w) { U.uExpo.value *= .78; U.uDen.value *= 1.8; } }
function frame(now) {
  requestAnimationFrame(frame); const paused = state === 'play' && !modes.room && $('menu').classList.contains('open'), dtReal = (now - last) / 1000, dt = paused ? 1e-5 : Math.min(.1, dtReal); last = now; const t0 = performance.now();
  if (state === 'home' && ofi.open) { // oficina: câmera em órbita, arrastando gira e o gesto de pinça aproxima
    const k = 1 - Math.exp(-5 * dt), W = ofi.w; ofi.yaw += (W.yaw - ofi.yaw) * k; ofi.pitch += (W.pitch - ofi.pitch) * k; ofi.dist += (W.dist - ofi.dist) * k; ofi.tgt.lerp(W.tgt, k); const cp = Math.cos(ofi.pitch);
    camera.position.set(ofi.tgt.x + Math.sin(ofi.yaw) * cp * ofi.dist, Math.min(3.2, Math.max(.22, ofi.tgt.y + Math.sin(ofi.pitch) * ofi.dist)), ofi.tgt.z - Math.cos(ofi.yaw) * cp * ofi.dist); camera.position.x = clamp(camera.position.x, -13.6, 13.6); camera.position.z = Math.max(-8.4, camera.position.z);
    camera.up.set(0, 1, 0); camera.lookAt(ofi.tgt); camera.fov = 36; if (window.__next && window.__next.peek) { const p = window.__next.peek; camera.position.set(p[0], p[1], p[2]); camera.lookAt(p[3], p[4], p[5]); camera.fov = p[6] || 36; } /* câmera fixa para as fotos de inspeção */ const w = renderer.domElement.width, h = renderer.domElement.height; camera.setViewOffset(w, h, w > h ? -w * .06 : 0, h * .05, w, h); U.uTime.value = (now / 1000) % 100; renderer.info.reset(); render(garage); return; }
  if (state === 'home') { // garagem: câmera baixa de três quartos, com um vai e vem lento
    HOME.t += dt; const gar = document.body.classList.contains('gar'); HOME.g = lerp(HOME.g || 0, gar ? 1 : 0, 1 - Math.exp(-4 * dt)); HOME.orb = (HOME.orb || 0) + dt * .25 * HOME.g; if (!gar && HOME.g < .02) HOME.orb = 0; const a = -.62 + Math.sin(HOME.t * .22) * .07 + HOME.orb * Math.min(1, HOME.g * 3), d = 6.3 - HOME.g * .7, w = renderer.domElement.width, h = renderer.domElement.height, wide = w > h * 1.15;
    camera.position.set(Math.sin(a) * d, .92 + Math.sin(HOME.t * .17) * .05, -Math.cos(a) * d); camera.up.set(0, 1, 0); camera.lookAt(0, .62, 0); camera.fov = (wide ? 30 : 48) + HOME.g * 6; camera.setViewOffset(w, h, (wide ? -w * .17 : 0) * (1 - HOME.g), (wide ? -h * .04 : h * .12) * (1 - HOME.g) + h * .07 * HOME.g, w, h);
    U.uTime.value = (now / 1000) % 100; renderer.info.reset(); render(garage); return; }
  prog.xp += veh.speed * dt; if (prog.xp - prog.saved > 400) { prog.saved = prog.xp; store.set('xp', Math.round(prog.xp)); }
  const kD = ((keys.ArrowLeft || keys.KeyA || pad.l) ? 1 : 0) - ((keys.ArrowRight || keys.KeyD || pad.r) ? 1 : 0), kS = kD || pad.steer; const sm = veh.tune.smooth, rise = lerp(11, 2.6, sm) * (TOUCH && Math.abs(steerIn) < .4 ? 1.6 : 1), back = lerp(14, 5, sm), rt = (!kD && pad.steerOn ? 16 : kS && kS * steerIn >= 0 ? rise : back) * dt; steerIn += clamp(kS - steerIn, -rt, rt);
  const inp = { steer: steerIn, gas: (keys.ArrowUp || keys.KeyW || pad.gas) ? 1 : 0, brake: (keys.ArrowDown || keys.KeyS || pad.brk || pad.brk2) ? 1 : 0, hb: !!(keys.Space || pad.hb), nitro: !!(keys.KeyN || keys.ControlLeft || pad.nitro), drift: !!(keys.ShiftLeft || keys.ShiftRight || pad.drift) };
  modes.update(dt, inp);
  { const off = AUTO ? AUTO.arrasto(veh.body.translation().x, veh.body.translation().z) : !IS_CITY && !IS_OPEN && Math.abs(locate(veh.body.translation().x, veh.body.translation().z).lat) > WIDE + .6; if (off !== veh.offRoad) { veh.offRoad = off; veh.body.setLinearDamping(AUTO ? off : off ? .2 : 0); } } // grama tira ritmo sem travar
  { const q = veh.body.rotation(), upY = 1 - 2 * (q.x * q.x + q.z * q.z), trying = inp.gas && !inp.brake && !inp.hb; stuck.t = (trying && veh.speed < 1.1) || upY < .35 ? stuck.t + dt : 0; if (veh.body.translation().y < -3) stuck.t = 9;
    if (stuck.t > (upY < .35 ? 1.2 : 1.8)) { stuck.t = 0; reset(); toast('De volta à pista', 1.6); } }
  acc += dt; let n = 0; while (acc >= H && n < 12) { stepVehicle(veh, inp, H); world.step(); acc -= H; n++; } if (n === 12) acc = 0;
  const t = veh.body.translation(), q = veh.body.rotation(); CAR.car.position.set(t.x, t.y, t.z); CAR.car.quaternion.set(q.x, q.y, q.z, q.w);
  reflexo(dt, t); facho();
  if (head.intensity) { const fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y)); { const hz = CAR.dim.z * .5 + .2; head.position.set(t.x + fx * hz, t.y + .7, t.z + fz * hz); } head.target.position.set(t.x + fx * 30, t.y - (farol.n === 2 ? .15 : 1.1), t.z + fz * 30); }
  if (IS_OPEN) { OW.update(t.x, t.z); OW.tick(now / 1000); if (t.y < .75) { reset(); toast('Caiu no lago. De volta à rua.', 2); } else if (OW.out(t.x, t.z)) { reset(); toast('Fim da área mapeada', 2); } }
  else if (t.y < -1.5 || locate(t.x, t.z).dist > (IS_CITY ? 700 : 150)) reset();
  const dv = Math.abs(veh.speed - lastV); if (dv > 2.2) cam.kick = Math.min(.35, dv * .03); lastV = veh.speed;
  CAR.wheels.forEach((w, i) => { w.ang -= veh.fwd / (w.r || veh.rw) * dt * (inp.hb && !w.front ? 0 : 1); /* giro = velocidade / raio da própria roda (dianteira e traseira podem ter raios diferentes); o esterço fica no pivô, separado */ w.pivot.position.y = w.y0 + (w.dy || 0) - clamp(veh.susp[i], -.12, .14); w.pivot.rotation.y = w.front ? veh.steer : 0; w.spin.rotation.x = w.ang; { const cp = clamp(veh.susp[i], -.12, .14), lado = w.pivot.position.x < 0 ? -1 : 1; w.cam = lerp(w.cam || 0, lado * (.012 + Math.max(0, -cp) * .32), 1 - Math.exp(-14 * dt)); w.pivot.rotation.z = w.cam; } /* cambagem: a roda deita para dentro conforme a suspensão comprime (curva, freada, lombada) */ });
  { const aLat = clamp(veh.body.angvel().y * veh.fwd, -14, 14), k = 1 - Math.exp(-7 * dt); bodyTilt.r = lerp(bodyTilt.r, aLat * .0042, k); bodyTilt.p = lerp(bodyTilt.p, clamp(cam.aLong, -12, 9) * .0009, k); CAR.body.rotation.set(bodyTilt.p, 0, bodyTilt.r); CAR.body.position.y = -Math.abs(bodyTilt.r) * .25 + ofi.h; }
  blob.position.set(t.x, t.y + .03, t.z); blob.quaternion.copy(CAR.car.quaternion); blob.scale.set(CAR.dim.x * 1.22, 1, CAR.dim.z * 1.12);
  sun.target.position.set(Math.round(t.x), t.y, Math.round(t.z)); sun.position.copy(sun.target.position).addScaledVector(SUN, 260);
  veh.wetK = WET.value ? .84 : 1; if (RAIN.visible) { const u = RAIN.material.uniforms, lv = veh.body.linvel(); u.uT.value = (now / 1000) % 1000; u.uC.value.copy(camera.position); u.uV.value.set(lv.x, 0, lv.z); }
  { const el = $('rastro'); let alvo = null, dm = 1e9; const t = veh.body.translation(); for (const [, r] of modes.remotes) { const d = Math.hypot(r.pos.x - t.x, r.pos.z - t.z); if (d < dm) { dm = d; alvo = r; } } // rastreador: seta para o adversário online mais próximo, com nome e distância
    if (!alvo || state !== 'play') { if (el.style.display !== 'none') el.style.display = 'none'; } else { const q = veh.body.rotation(), yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)), ang = angDiff(Math.atan2(-(alvo.pos.x - t.x), -(alvo.pos.z - t.z)), yaw);
      el.style.display = 'flex'; el.firstChild.style.transform = 'rotate(' + (-ang * 57.3).toFixed(0) + 'deg)'; const txt = alvo.nome.toUpperCase() + ' · ' + (dm < 1000 ? Math.round(dm / 5) * 5 + ' m' : (dm / 1000).toFixed(1) + ' km'); if (el.lastChild.textContent !== txt) el.lastChild.textContent = txt; } }
  updateCam(dt); mirror.show = mirror.on && state === 'play' && !cam.rev; mirror.el.style.display = mirror.show ? 'block' : 'none'; if (mirror.show) { const mc = mirror.cam; FW.set(0, 0, -1).applyQuaternion(veh.body.rotation()); mc.position.set(t.x - FW.x * (CAR.dim.z * .5 + .25), t.y + 1.02, t.z - FW.z * (CAR.dim.z * .5 + .25)); mc.up.set(0, 1, 0); mc.lookAt(t.x - FW.x * 40, t.y + .7, t.z - FW.z * 40); }
  if (window.__next.peek) { const p = window.__next.peek; camera.position.set(p[0], p[1], p[2]); camera.up.set(0, 1, 0); camera.lookAt(p[3], p[4], p[5]); }
  timeU.value = now / 1000; U.uTime.value = (now / 1000) % 100;
  if (grassMat && grassMat.userData.sh) grassMat.userData.sh.uniforms.uCamXZ.value.set(camera.position.x + FW.x * 22, camera.position.z + FW.z * 22);
  for (const s of lodSets) { const d = Math.hypot(s.cx - camera.position.x, s.cz - camera.position.z), Qq = QUAL[opt.q]; const lim = Qq.far * 3 + 260; s.mesh.visible = s.kind === 'small' ? d < Qq.far : s.kind === 'hi' ? d < Qq.lod : s.kind === 'all' ? d < lim : d >= Qq.lod && d < lim; }
  // máscara do motion blur em volta do carro, e intensidade pela velocidade
  PV.set(t.x, t.y + .6, t.z).project(camera); U.uCar.value.set(PV.x * .5 + .5, PV.y * .5 + .5, camMode === 2 ? 0 : .2 * (5 / cam.dist) * (55 / camera.fov)); const k01 = Math.min(1, veh.speed / 80);
  U.uBlur.value = opt.blur ? Math.min(1, (1 / 60) / Math.max(dt, 1e-3)) * .55 * sstep(8, 45, veh.speed) : 0; U.uSpeed.value = k01;
  audioFrame(dt, now, veh, inp, CAR, opt, k01, state); mini(); updateSeta(dt, inp);
  if (HORIZ) HORIZ.G.position.set(camera.position.x, OD.meta.landY, camera.position.z);
  renderer.info.reset(); render();
  $('nosFill').style.transform = 'scaleX(' + veh.nos.toFixed(3) + ')'; $('nos').classList.toggle('on', veh.boost); chama(CAR.car, CAR.dim.z * .5, veh.boost);
  $('spd').textContent = Math.round(veh.speed * 3.6); $('gear').textContent = veh.reverse ? 'R' : veh.speed < .5 && !inp.gas ? 'N' : (veh.manual ? 'M' : 'D') + veh.gear; $('agulha').style.transform = 'rotate(' + (-135 + clamp(veh.rpm / 8000, 0, 1) * 250).toFixed(1) + 'deg)';
  if (!paused && dtReal > 0 && dtReal < 2) { const P = perf; P.buf[P.i] = dtReal; P.i = (P.i + 1) % P.buf.length; if (P.n < P.buf.length) P.n++; }
  ms += performance.now() - t0; fN++; fT += paused ? dt : Math.min(2, dtReal); /* tempo real: o dt da física é limitado a 0,1 s e escondia quedas abaixo de 10 fps */ if (fT >= 1) { const fps = fN / fT, r = renderer.info.render; perfCalc(); if (!paused) autoQ(fps); if (opt.stats) $('stats').textContent = `${fps.toFixed(0)} fps agora · média ${perf.avg.toFixed(0)} · 1% baixo ${perf.low.toFixed(0)} (últimos ${perf.sec.toFixed(0)} s)\n${(ms / fN).toFixed(1)} ms de CPU por quadro\n${r.calls} draw calls · ${(r.triangles / 1000).toFixed(0)} mil triângulos\nqualidade ${opt.q} · ${renderer.domElement.width}x${renderer.domElement.height} · MSAA ${QUAL[opt.q].aa}x\n${stats.inst} instâncias · ${QUAL[opt.q].grass} tufos de grama · WebGPU ${'gpu' in navigator ? 'disponível' : 'indisponível'}`; window.__next.fps = fps; window.__next.info = { calls: r.calls, tris: r.triangles }; fN = 0; fT = 0; ms = 0; }
}
// ---- minimapa: traçado (e ruas, na cidade) desenhado uma vez; por quadro só os pontos do jogador, rivais e polícia
const gps = { rt: null, here: null };
const mini = (() => { const cv = $('mini'), x = cv.getContext('2d'), bg = document.createElement('canvas'), Wm = cv.width, Hm = cv.height; bg.width = Wm; bg.height = Hm;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of S) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  if (IS_CITY) { x0 = CITY.X0 - 8; x1 = -x0; z0 = CITY.Z0 - 8; z1 = CITY.Z0 + (CITY.NZ - 1) * CITY.PZ + 8; }
  const k = Math.min((Wm - 16) / (x1 - x0), (Hm - 16) / (z1 - z0)), ox = (Wm - (x1 - x0) * k) / 2, oz = (Hm - (z1 - z0) * k) / 2, P = (px, pz) => [ox + (px - x0) * k, oz + (pz - z0) * k], b = bg.getContext('2d');
  b.fillStyle = 'rgba(8,9,11,.62)'; b.fillRect(0, 0, Wm, Hm); b.lineCap = b.lineJoin = 'round';
  if (IS_CITY) { b.strokeStyle = 'rgba(255,255,255,.3)'; b.lineWidth = 2; b.beginPath(); for (let i = 0; i < CITY.NX; i++) { const a = P(CITY.X0 + i * CITY.PX, z0 + 8), c = P(CITY.X0 + i * CITY.PX, z1 - 8); b.moveTo(a[0], a[1]); b.lineTo(c[0], c[1]); } for (let j = 0; j < CITY.NZ; j++) { const a = P(x0 + 8, CITY.Z0 + j * CITY.PZ), c = P(x1 - 8, CITY.Z0 + j * CITY.PZ); b.moveTo(a[0], a[1]); b.lineTo(c[0], c[1]); } b.stroke(); }
  b.strokeStyle = IS_CITY ? '#ffd400' : '#fff'; b.lineWidth = IS_CITY ? 2.5 : 3; b.beginPath(); for (let i = 0; i < N; i += 4) { const a = P(S[i].x, S[i].z); i ? b.lineTo(a[0], a[1]) : b.moveTo(a[0], a[1]); } b.closePath(); b.stroke();
  let n = 0; if (IS_OPEN) return () => { if (n++ % 3) return; const t = veh.body.translation(), q = veh.body.rotation(), yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)), dots = [];
    for (const o of modes.npcs) if (o.kind !== 'transito') dots.push([o.x, o.z, o.kind === 'policia' ? (Math.floor(performance.now() / 250) % 2 ? '#ff3030' : '#3a6bff') : '#ff7a1a']);
    for (const [, r] of modes.remotes) dots.push([r.pos.x, r.pos.z, '#19e0ff']);
    OW.drawMini(x, Wm, Hm, t.x, t.z, yaw, dots, gps.rt);
    if (n % 30 === 1) { const r = OW.nearest(t.x, t.z); if (r) { gps.here = r; $('rua').textContent = r.name || ''; } if (gps.rt && Math.hypot(t.x - gps.rt.tx, t.z - gps.rt.tz) < 30) { gps.rt = null; toast('Você chegou ao destino', 2.5); } else if (gps.rt && n % 90 === 1) gps.rt = OW.route(t.x, t.z, gps.rt.tx, gps.rt.tz) || gps.rt; } };
  return () => { if (n++ % 3) return; x.clearRect(0, 0, Wm, Hm); x.drawImage(bg, 0, 0); const dot = (px, pz, c, r) => { const a = P(px, pz); x.fillStyle = c; x.beginPath(); x.arc(a[0], a[1], r, 0, 7); x.fill(); };
    for (const o of modes.npcs) if (o.kind !== 'transito') dot(o.x, o.z, o.kind === 'policia' ? (Math.floor(performance.now() / 250) % 2 ? '#ff3030' : '#3a6bff') : '#ff7a1a', 4);
    for (const [, r] of modes.remotes) { dot(r.pos.x, r.pos.z, '#000', 6.5); dot(r.pos.x, r.pos.z, '#19e0ff', 4.6); } /* adversários online: ponto azul claro, do tamanho do seu */
    const t = veh.body.translation(); dot(t.x, t.z, '#000', 6.5); dot(t.x, t.z, '#ffd400', 4.6); }; })();
window.__next = { perf, FX, get au() { return au; }, scene, OW, gps, modes, play, get car() { return CAR; }, get reg() { return REG; }, get carsReady() { return carCache.size; }, gltf, THREE, get veh() { return veh; }, keys, reset, S, setLook, opt, get camMode() { return camMode; }, set camMode(v) { camMode = v; }, fps: 0, info: null, dressed: false, stats, SITES, peek: null };
requestAnimationFrame(frame);
