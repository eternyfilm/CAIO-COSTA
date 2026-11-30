import { MODELOS, TINTAS, CATEGORIAS, VITRINE, TIMES, PERSONALIZADAS, waLink } from './config.js';
import { initHero } from './hero.js';
import { initManto } from './manto.js';

const { gsap, ScrollTrigger } = window;
if (!gsap || !ScrollTrigger) throw new Error('GSAP não carregou'); // a trava do CSS abre o site
gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true }); // barra de endereço do celular não recalcula as seções travadas
document.documentElement.classList.add('js-ok');

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const mqMobile = matchMedia('(max-width: 720px)');
const EASE = { out: 'expo.out', inOut: 'expo.inOut', micro: 'power3.out' };

document.body.classList.add('is-loading');
const preInert = [document.querySelector('main'), document.querySelector('.header'), document.querySelector('.skip')].filter(Boolean);
preInert.forEach((n) => { n.inert = true; });
document.getElementById('year').textContent = new Date().getFullYear();

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

// ---------------- links da loja ----------------
$$('.js-wa').forEach((a) => { a.href = waLink(a.dataset.wa || 'Olá! Vim pelo site da Fonte.'); });

// ---------------- scroll suave ----------------
let lenis = null;
if (!reduced && typeof window.Lenis === 'function') {
  lenis = new window.Lenis({ lerp: 0.09, wheelMultiplier: 1, smoothWheel: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  lenis.stop();
}

function scrollToTarget(target) {
  const dest = typeof target === 'string' ? document.querySelector(target) : target;
  if (!dest) return;
  const focusDest = () => {
    if (!dest.hasAttribute('tabindex')) dest.setAttribute('tabindex', '-1');
    dest.focus({ preventScroll: true });
  };
  if (lenis) lenis.scrollTo(dest, { duration: 1.6, easing: (t) => 1 - Math.pow(1 - t, 4), onComplete: focusDest, force: true });
  else { dest.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }); focusDest(); }
}
$$('a[href^="#"]').forEach((a) => {
  a.addEventListener('click', (e) => {
    const id = a.getAttribute('href');
    if (id.length < 2) return;
    e.preventDefault();
    const wasOpen = menuIsOpen;
    if (wasOpen) toggleMenu(false, false);
    if (location.hash !== id) history.pushState(null, '', id);
    setTimeout(() => scrollToTarget(id), wasOpen ? 450 : 0);
  });
});
window.addEventListener('popstate', () => scrollToTarget(location.hash || '#inicio'));
var menuIsOpen = false;

// ---------------- hero ----------------
// sem WebGL o site continua funcionando, só sem as partículas
const noop = () => {};
let hero;
try { hero = initHero($('#heroCanvas'), { reduced }); }
catch (err) { console.warn('Partículas desligadas:', err); hero = { setMorph: noop, intro: noop, setRunning: noop }; $('#heroCanvas').remove(); $('.hero__sticky').classList.add('no-gl'); }
const states = $$('.hero__state');
const heroNum = $('#heroNum');
const heroBar = $('#heroBar');
const heroCta = $('#heroCta');
let currentState = -1;
let lastMorph = 0;
function setHeroState(i) {
  if (i === currentState) return;
  currentState = i;
  states.forEach((s, k) => {
    s.classList.toggle('is-active', k === i);
    s.classList.toggle('is-past', k < i);
  });
  heroCta.classList.toggle('is-on', i === 0);
  document.body.classList.toggle('hero-cta-on', i === 0 && mqMobile.matches);
  heroNum.textContent = String(i + 1).padStart(2, '0');
}

ScrollTrigger.create({
  trigger: '.hero',
  start: 'top top',
  end: 'bottom bottom',
  onUpdate(self) {
    const x = Math.min(self.progress * 2.25, 2);
    const fl = Math.floor(x);
    const fr = x - fl;
    const s = fr < 0.3 ? 0 : fr > 0.7 ? 1 : (fr - 0.3) / 0.4;
    lastMorph = Math.min(2, fl + s * s * (3 - 2 * s));
    hero.setMorph(lastMorph);
    heroBar.style.transform = `scaleX(${self.progress})`;
    if (document.body.classList.contains('is-ready')) setHeroState(Math.round(lastMorph));
  },
});
// partículas só desenham com o hero na tela
let heroOnScreen = true;
new IntersectionObserver(([e]) => { heroOnScreen = e.isIntersecting; hero.setRunning(heroOnScreen && !menuIsOpen); }).observe($('.hero'));

// ---------------- marquee com velocidade do scroll ----------------
(function marquee() {
  if (reduced) return;
  const track = $('#marquee');
  let x = 0, dir = -1, half = track.scrollWidth / 2, on = true;
  window.addEventListener('resize', () => { half = track.scrollWidth / 2; });
  document.fonts?.ready.then(() => { half = track.scrollWidth / 2; });
  new IntersectionObserver(([e]) => { on = e.isIntersecting; }).observe(track);
  gsap.ticker.add(() => {
    if (!on) return;
    const v = lenis ? lenis.velocity : 0;
    if (Math.abs(v) > 0.5) dir = v > 0 ? -1 : 1;
    x += dir * (0.6 + Math.min(Math.abs(v) * 0.35, 14)) * gsap.ticker.deltaRatio();
    if (x <= -half) x += half;
    if (x > 0) x -= half;
    track.style.transform = `translate3d(${x}px,0,0) skewX(${Math.max(-8, Math.min(8, -v * 0.25))}deg)`;
  });
})();

// ---------------- manifesto palavra por palavra ----------------
(function manifesto() {
  const p = $('#manifestoText');
  const gold = /^(kit|Fonte|visto\.)$/;
  const words = p.textContent.trim().split(/\s+/);
  p.textContent = '';
  words.forEach((w, i) => {
    p.appendChild(el('span', `word${gold.test(w) ? ' is-gold' : ''}`, w));
    if (i < words.length - 1) p.appendChild(document.createTextNode(' '));
  });
  if (reduced) { $$('.word', p).forEach((w) => { w.style.opacity = 1; }); return; }
  gsap.to($$('.word', p), {
    opacity: 1, stagger: 0.08, ease: 'none',
    scrollTrigger: { trigger: p, start: 'top 80%', end: 'bottom 45%', scrub: true },
  });
})();

// ---------------- personalizador ----------------
function radioGroup(container, items, onSelect) {
  // padrão ARIA de radio: um único Tab, setas trocam a opção
  const pick = (i, focus) => {
    items.forEach((b, k) => {
      b.setAttribute('aria-checked', String(k === i));
      b.tabIndex = k === i ? 0 : -1;
    });
    if (focus) items[i].focus();
    onSelect(i);
  };
  items.forEach((b, i) => {
    b.tabIndex = b.getAttribute('aria-checked') === 'true' ? 0 : -1;
    b.addEventListener('click', () => pick(i, false));
  });
  if (!items.some((b) => b.tabIndex === 0)) items[0].tabIndex = 0;
  container.addEventListener('keydown', (e) => {
    const cur = items.indexOf(document.activeElement);
    if (cur < 0) return;
    const n = items.length;
    const map = { ArrowRight: cur + 1, ArrowDown: cur + 1, ArrowLeft: cur - 1, ArrowUp: cur - 1, Home: 0, End: n - 1 };
    if (!(e.key in map)) return;
    e.preventDefault();
    pick((map[e.key] + n) % n, true);
  });
}

(function manto() {
  const stage = $('.manto__stage');
  const flipLabel = $('#mantoFlipLabel');
  const hint = $('#mantoHint');
  let api;
  try {
    api = initManto(stage, {
      reduced,
      onSideChange: (side) => { flipLabel.textContent = side === 'front' ? 'Ver costas' : 'Ver frente'; },
      onDrag: () => hint.classList.add('is-gone'),
      onArtMove: () => { artPreset = ''; renderPresets(); update(); },
    });
  } catch (err) {
    console.warn('Prévia 3D desligada:', err);
    api = { set: noop, showBack: noop, flip: noop, preload: noop, showSide: noop, setArt: noop, setMoving: noop, snapshot: () => Promise.resolve(null) };
    $('.manto__stage').classList.add('is-fallback');
    $('#mantoFlip').hidden = true;
    hint.textContent = 'Seu navegador não mostra a prévia 3D, mas o pedido funciona normal.';
  }
  const fNome = $('#fNome');
  const fNum = $('#fNum');
  const fFrase = $('#fFrase');
  const fraseHint = $('#fraseHint');
  const sw = $('#swatches');
  const inks = $('#inks');
  const inkName = $('#inkName');
  const modelName = $('#modelName');
  const sizeName = $('#sizeName');
  const cta = $('.js-wa-manto');
  let modelo = MODELOS[0];
  let tamanho = '';
  let tintaId = ''; // vazio: usa a cor de estampa de padrão do modelo
  const touched = { frase: false, nome: false, numero: false };
  const NOME_MAX = 14, FRASE_MAX = 80;

  const swatches = MODELOS.map((m, i) => {
    const wrap = el('div', 'swatch-wrap');
    const b = el('button', 'swatch');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', i === 0 ? 'true' : 'false');
    b.setAttribute('aria-label', m.nome);
    b.dataset.hover = '';
    const dot = el('i');
    dot.style.background = m.swatch || `linear-gradient(135deg, ${m.base} 0 50%, ${m.trim} 50% 100%)`;
    b.appendChild(dot);
    const nm = el('span', 'swatch-name', m.nome);
    nm.setAttribute('aria-hidden', 'true');
    wrap.append(b, nm);
    sw.appendChild(wrap);
    return b;
  });
  radioGroup(sw, swatches, (i) => {
    modelo = MODELOS[i];
    if (!reduced) gsap.fromTo(swatches[i], { scale: 0.88 }, { scale: 1.06, duration: 0.6, ease: EASE.out });
    update();
  });

  // cor da estampa: segue o padrão do modelo até a pessoa escolher uma
  const inkBtns = TINTAS.map((t) => {
    const wrap = el('div', 'swatch-wrap');
    const b = el('button', 'swatch');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', 'false');
    b.setAttribute('aria-label', t.nome);
    b.dataset.hover = '';
    const dot = el('i');
    dot.style.background = t.swatch;
    dot.style.boxShadow = 'inset 0 0 0 1px rgba(23,20,16,.18)';
    b.appendChild(dot);
    const nm = el('span', 'swatch-name', t.nome);
    nm.setAttribute('aria-hidden', 'true');
    wrap.append(b, nm);
    inks.appendChild(wrap);
    return b;
  });
  const syncInks = () => {
    const on = TINTAS.findIndex((t) => t.id === (tintaId || modelo.tinta));
    inkBtns.forEach((b, k) => { b.setAttribute('aria-checked', String(k === on)); b.tabIndex = k === on ? 0 : -1; });
  };
  radioGroup(inks, inkBtns, (i) => { tintaId = TINTAS[i].id; update(); });

  const SIZES = $$('#sizes button');
  radioGroup($('#sizes'), SIZES, (i) => {
    tamanho = SIZES[i].textContent.trim();
    sizeName.textContent = tamanho;
    update();
  });

  // só alfabeto latino (a fonte da camisa não tem os outros), acentos preservados
  const cleanNome = (v) => v.normalize('NFC').replace(/[^\p{Script=Latin} .'-]/gu, '').replace(/ {2,}/g, ' ').slice(0, NOME_MAX);
  const cleanFrase = (v) => v.normalize('NFC').replace(/[^\p{Script=Latin}\p{N} \n.,!?:;'"()-]/gu, '').replace(/[ \t]{2,}/g, ' ').split('\n').slice(0, 4).join('\n').slice(0, FRASE_MAX);
  const cleanNum = (v) => v.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0)).replace(/\D/g, '').slice(0, 2);

  function update() {
    let nome = cleanNome(fNome.value).trim().toLocaleUpperCase('pt-BR').slice(0, NOME_MAX);
    if (!/\p{L}/u.test(nome)) nome = '';
    let frase = cleanFrase(fFrase.value).trim().toLocaleUpperCase('pt-BR');
    if (!/[\p{L}\p{N}]/u.test(frase)) frase = '';
    const numero = cleanNum(fNum.value);
    const tinta = TINTAS.find((t) => t.id === (tintaId || modelo.tinta));
    modelName.textContent = modelo.nome;
    inkName.textContent = tinta.nome;
    syncInks();
    api.set({ modelo, tinta, frase, nome, numero });
    stage.setAttribute('aria-label', `Prévia: camisa ${modelo.nome.toLowerCase()}, estampa ${tinta.nome.toLowerCase()}, frase ${frase || 'vazia'}, número ${numero || 'vazio'}, nome ${nome || 'vazio'}`);
    document.fonts?.load(`400 96px Anton`, (frase + nome) || 'A').then(() => {});
    const fraseMsg = touched.frase ? (frase ? frase.replace(/\n/g, ' / ') : 'sem frase') : 'quero definir no atendimento';
    const nomeMsg = touched.nome ? (nome || 'sem nome') : 'quero definir no atendimento';
    const numMsg = touched.numero ? (numero || 'sem número') : 'quero definir no atendimento';
    const artMsg = art ? `\nImagem: sim, ${art.side === 'front' ? 'na frente' : 'nas costas'}${artPreset ? ` (${PRESETS[art.side].find((p) => p.id === artPreset)?.nome.toLowerCase()})` : ''}. Vou mandar o arquivo aqui na conversa.` : '';
    const msg = `Olá! Montei minha camisa personalizada no site da Fonte.\n\nCor da camisa: ${modelo.nome}\nCor da estampa: ${tinta.nome}\nFrase: ${fraseMsg}\nNúmero: ${numMsg}\nNome: ${nomeMsg}\nTamanho: ${tamanho || 'a definir'}${artMsg}\n\nQual o valor e o prazo?`;
    lastMsg = msg;
    try { cta.href = waLink(msg); } catch { /* texto inválido: mantém o link anterior */ }
  }

  const nomeHint = $('#nomeHint');
  const updHint = () => {
    const n = fNome.value.length;
    nomeHint.textContent = n >= NOME_MAX ? `Máximo de ${NOME_MAX} letras. Nome grande? Abrevia (ex.: M. EDUARDA)` : `${n}/${NOME_MAX} letras`;
    nomeHint.classList.toggle('is-max', n >= NOME_MAX);
  };
  const updFrase = () => {
    fFrase.style.height = 'auto'; fFrase.style.height = fFrase.scrollHeight + 'px'; // cresce com o texto
    const n = fFrase.value.length;
    fraseHint.textContent = n >= FRASE_MAX ? `Máximo de ${FRASE_MAX} letras e 4 linhas` : `${n}/${FRASE_MAX} letras, até 4 linhas`;
    fraseHint.classList.toggle('is-max', n >= FRASE_MAX);
  };
  const filterFrase = () => {
    const v = cleanFrase(fFrase.value);
    if (v === fFrase.value) return;
    const pos = fFrase.selectionStart ?? v.length;
    const before = cleanFrase(fFrase.value.slice(0, pos)).length;
    fFrase.value = v;
    try { fFrase.setSelectionRange(before, before); } catch { /* ok */ }
  };
  let raf = 0;
  const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { update(); api.showBack(); }); };
  fNome.addEventListener('focus', () => fNome.select());
  const filterNome = () => {
    const v = cleanNome(fNome.value);
    if (v === fNome.value) return;
    // mantém o cursor no lugar ao remover caracteres
    const pos = fNome.selectionStart ?? v.length;
    const before = cleanNome(fNome.value.slice(0, pos)).length;
    fNome.value = v;
    try { fNome.setSelectionRange(before, before); } catch { /* ok */ }
  };
  fNome.addEventListener('input', (e) => {
    if (e.isComposing) return; // não mexe no texto no meio de um acento/IME
    filterNome();
    touched.nome = true;
    updHint(); schedule();
  });
  fNome.addEventListener('compositionend', () => { filterNome(); touched.nome = true; updHint(); schedule(); });
  fNome.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fNome.blur(); } });
  fFrase.addEventListener('focus', () => fFrase.select());
  fFrase.addEventListener('input', (e) => {
    if (e.isComposing) return;
    filterFrase();
    touched.frase = true;
    updFrase(); schedule();
  });
  fFrase.addEventListener('compositionend', () => { filterFrase(); touched.frase = true; updFrase(); schedule(); });
  fNum.addEventListener('focus', () => fNum.select());
  fNum.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fNome.focus(); } });
  fNum.addEventListener('input', () => {
    const v = cleanNum(fNum.value);
    if (v !== fNum.value) fNum.value = v;
    touched.numero = true;
    schedule();
  });
  $$('.num-ctrl button').forEach((b) => b.addEventListener('click', () => {
    const n = Math.min(99, Math.max(0, (parseInt(fNum.value, 10) || 0) + Number(b.dataset.step)));
    fNum.value = String(n).padStart(fNum.value.length > 1 ? 2 : 1, '0');
    touched.numero = true;
    update(); api.showBack();
  }));
  $('#mantoFlip').addEventListener('click', () => api.flip());
  $('#mantoForm').addEventListener('submit', (e) => e.preventDefault());

  // ---------- foto ou logo do cliente (processada só no aparelho) ----------
  const PRESETS = {
    front: [
      { id: 'peito', nome: 'Peito', x: 0.5, y: 0.31, s: 0.34 },
      { id: 'centro', nome: 'Centro', x: 0.5, y: 0.56, s: 0.4 },
      { id: 'escudo', nome: 'Lado do escudo', x: 0.66, y: 0.25, s: 0.13 },
    ],
    back: [
      { id: 'costas', nome: 'Costas inteira', x: 0.5, y: 0.5, s: 0.46 },
      { id: 'baixo', nome: 'Abaixo do número', x: 0.5, y: 0.7, s: 0.3 },
      { id: 'nuca', nome: 'Nuca', x: 0.5, y: 0.1, s: 0.14 },
    ],
  };
  const fArt = $('#fArt'), artCtrl = $('#artCtrl'), artAdd = $('#artAdd'), artErr = $('#artError');
  const artThumb = $('#artThumb'), artSize = $('#artSize'), artMove = $('#artMove'), artStatus = $('#artStatus');
  const artPos = $('#artPos');
  let art = null, artPreset = 'centro', artUrl = '';

  function setError(msg) { artErr.textContent = msg; artErr.hidden = !msg; }
  function applyArt() { api.setArt(art); update(); }

  function renderPresets() {
    artPos.textContent = '';
    if (!art) return;
    const btns = PRESETS[art.side].map((p) => {
      const b = el('button', null, p.nome);
      b.type = 'button'; b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(p.id === artPreset));
      artPos.appendChild(b);
      return b;
    });
    if (!btns.some((b) => b.getAttribute('aria-checked') === 'true')) btns[0].tabIndex = 0;
    radioGroup(artPos, btns, (i) => {
      const p = PRESETS[art.side][i];
      artPreset = p.id;
      Object.assign(art, { x: p.x, y: p.y, s: p.s });
      artSize.value = Math.round(p.s * 100);
      applyArt();
    });
  }

  const sideBtns = $$('#artSide button');
  radioGroup($('#artSide'), sideBtns, (i) => {
    if (!art) return;
    art.side = sideBtns[i].dataset.side;
    const p = PRESETS[art.side][art.side === 'front' ? 1 : 0];
    artPreset = p.id;
    Object.assign(art, { x: p.x, y: p.y, s: p.s });
    artSize.value = Math.round(p.s * 100);
    renderPresets();
    api.showSide(art.side);
    applyArt();
  });

  // reduz pra no máximo 1400 px (memória) e mantém transparência do PNG/SVG
  async function decode(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      let w = img.naturalWidth || 1000, h = img.naturalHeight || 1000;
      if (!w || !h) throw new Error('sem tamanho');
      const k = Math.min(1, 1400 / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return { canvas: c, url };
    } catch (e) { URL.revokeObjectURL(url); throw e; }
  }

  fArt.addEventListener('change', async () => {
    const file = fArt.files && fArt.files[0];
    fArt.value = '';
    if (!file) return;
    setError('');
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) { setError('Esse formato não rola. Manda em PNG, JPG, WEBP ou SVG.'); return; }
    if (file.size > 10 * 1024 * 1024) { setError('Arquivo maior que 10 MB. Manda uma versão menor.'); return; }
    let d;
    try { d = await decode(file); } catch { setError('Não consegui abrir essa imagem. Tenta salvar em PNG ou JPG.'); return; }
    if (artUrl) URL.revokeObjectURL(artUrl);
    artUrl = d.url;
    const side = art ? art.side : 'front';
    const p = PRESETS[side][side === 'front' ? 1 : 0];
    art = { img: d.canvas, side, x: p.x, y: p.y, s: p.s, file };
    artPreset = p.id;
    artThumb.src = artUrl;
    artSize.value = Math.round(p.s * 100);
    artCtrl.hidden = false;
    artAdd.querySelector('span').firstChild.textContent = 'Trocar imagem';
    artStatus.textContent = file.name.length > 22 ? file.name.slice(0, 20) + '…' : file.name;
    sideBtns.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.side === side)));
    renderPresets();
    api.showSide(side);
    applyArt();
  });

  artSize.addEventListener('input', () => {
    if (!art) return;
    art.s = Number(artSize.value) / 100;
    api.setArt(art);
  });
  artSize.addEventListener('change', () => { artPreset = ''; renderPresets(); update(); });

  artMove.addEventListener('click', () => {
    const on = artMove.getAttribute('aria-pressed') !== 'true';
    artMove.setAttribute('aria-pressed', String(on));
    artMove.textContent = on ? 'Pronto, travar posição' : 'Arrastar na camisa';
    if (on && art) api.showSide(art.side);
    api.setMoving(on && !!art);
    hint.classList.toggle('is-gone', on);
  });

  $('#artRemove').addEventListener('click', () => {
    art = null; artPreset = 'centro';
    if (artUrl) { URL.revokeObjectURL(artUrl); artUrl = ''; }
    artCtrl.hidden = true; artThumb.removeAttribute('src');
    artAdd.querySelector('span').firstChild.textContent = 'Adicionar foto ou vetor';
    artStatus.textContent = 'opcional';
    artMove.setAttribute('aria-pressed', 'false'); artMove.textContent = 'Arrastar na camisa';
    api.setMoving(false);
    applyArt();
    artAdd.focus();
  });

  // com imagem: manda a prévia montada pro WhatsApp (compartilhar no celular, ou baixa + abre o Zap)
  let lastMsg = '';
  const canShareFiles = (() => {
    try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 't.jpg', { type: 'image/jpeg' })] })); } catch { return false; }
  })();
  cta.addEventListener('click', async (e) => {
    if (!art) return;
    if (canShareFiles) {
      // celular: abre a folha de compartilhar com a prévia e o arquivo original
      e.preventDefault();
      try {
        const blob = await api.snapshot();
        const files = [];
        if (blob) files.push(new File([blob], 'minha-camisa-fonte.jpg', { type: 'image/jpeg' }));
        if (art.file) files.push(art.file);
        await navigator.share({ files, text: lastMsg });
      } catch (err) {
        if (err && err.name === 'AbortError') return; // a pessoa cancelou
        location.href = cta.href;
      }
      return;
    }
    // computador: o link do Zap abre normal e a prévia é baixada pra anexar
    api.snapshot().then((blob) => {
      if (!blob) return;
      const a = el('a'); a.href = URL.createObjectURL(blob); a.download = 'minha-camisa-fonte.jpg';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    });
  });

  document.fonts?.ready.then(update);
  updHint(); updFrase();
  update();
  api.preload?.(MODELOS.slice(1));
})();

// ---------------- drops (scroll horizontal) ----------------
const ICONES = {
  kit: `<svg viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M104 112 H172 L180 176 H148 L139 142 L131 176 H98 Z" fill="#efe6d6"/><path d="M104 122 H172"/><path d="M58 30 L40 37 L20 63 L34 74 L45 65 L45 132 L96 132 L96 112 L117 112 L117 65 L128 74 L142 63 L122 37 L104 30 Q81 48 58 30 Z" fill="rgba(184,134,43,.08)"/><path d="M58 30 Q81 48 104 30"/></svg>`,
  manto: `<svg viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M72 30 L48 40 L20 76 L38 90 L52 78 L52 172 L148 172 L148 78 L162 90 L180 76 L152 40 L128 30 Q100 52 72 30 Z" fill="rgba(184,134,43,.08)"/><path d="M72 30 Q100 52 128 30"/><text x="100" y="146" text-anchor="middle" font-family="Anton, Impact" font-size="72" fill="currentColor" stroke="none">10</text><text x="100" y="78" text-anchor="middle" font-family="Anton, Impact" font-size="15" fill="currentColor" stroke="none" letter-spacing="2">SEU NOME</text></svg>`,
  tenis: `<svg viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"><path d="M22 128 L24 92 Q26 82 36 84 L58 90 Q70 70 88 72 L96 74 L112 96 Q140 104 166 110 Q184 114 186 128 Z" fill="rgba(184,134,43,.1)"/><path d="M18 128 H190 Q192 140 180 142 H28 Q16 140 18 128 Z" fill="rgba(184,134,43,.18)"/><path d="M26 136 H184"/><path d="M24 92 Q40 96 44 116"/><path d="M78 80 L90 92 M86 76 L100 90 M94 74 L108 90"/><path d="M120 108 Q150 112 176 124" stroke-dasharray="4 6"/></svg>`,
  moletom: `<svg viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"><path d="M70 46 Q100 6 130 46 L156 56 L182 140 L162 148 L146 100 L146 176 L54 176 L54 100 L38 148 L18 140 L44 56 Z" fill="rgba(184,134,43,.08)"/><path d="M70 46 Q100 74 130 46"/><path d="M92 62 L90 96 M108 62 L110 96"/><path d="M74 128 H126 L134 158 H66 Z"/></svg>`,
  frase: `<svg viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"><path d="M72 30 L48 40 L20 76 L38 90 L52 78 L52 172 L148 172 L148 78 L162 90 L180 76 L152 40 L128 30 Q100 52 72 30 Z" fill="rgba(184,134,43,.08)"/><path d="M72 30 Q100 52 128 30"/><text x="100" y="124" text-anchor="middle" font-family="Instrument Serif, serif" font-style="italic" font-size="96" fill="currentColor" stroke="none">“</text><path d="M72 128 H128 M80 142 H120" stroke-width="3"/></svg>`,
  infantil: `<svg viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M50 36 L32 44 L12 72 L26 82 L37 73 L37 160 L109 160 L109 73 L120 82 L134 72 L114 44 L96 36 Q73 54 50 36 Z" fill="rgba(184,134,43,.08)"/><path d="M50 36 Q73 54 96 36"/><path d="M136 92 L124 97 L112 115 L121 121 L128 116 L128 170 L178 170 L178 116 L185 121 L194 115 L182 97 L170 92 Q153 104 136 92 Z" fill="#efe6d6"/><path d="M136 92 Q153 104 170 92"/></svg>`,
};
const MSG_CATEGORIA = {
  kits: 'Olá! Vim pelo site da Fonte. Quero ver os kits (camisa e short) disponíveis. Meu tamanho é: ',
  mantos: 'Olá! Vim pelo site da Fonte. Quero ver os mantos de time e seleção. Meu tamanho é: ',
  tenis: 'Olá! Vim pelo site da Fonte. Quero ver os tênis disponíveis. Calço número: ',
  moletons: 'Olá! Vim pelo site da Fonte. Quero ver os moletons. Meu tamanho é: ',
  fe: 'Olá! Vim pelo site da Fonte. Quero ver as camisas com frases de fé. Meu tamanho é: ',
  infantil: 'Olá! Vim pelo site da Fonte. Quero ver os kits infantis. Idade da criança: ',
};
const FOTO_OK = /^img\/[\w-]+\.(jpe?g|png|webp|avif)$/;

(function drops() {
  const track = $('#dropsTrack');

  // foto de destaque (a loja de verdade)
  const D = VITRINE.destaque;
  const feat = el('figure', 'prod prod--feature');
  const fimg = el('img');
  fimg.src = D.foto; fimg.alt = 'Vitrine da Fonte: camisa do Brasil, boné e tênis em frente ao letreiro da loja'; fimg.loading = 'lazy';
  const fcap = el('figcaption');
  fcap.append(el('span', 'prod__tag', D.titulo), el('p', null, D.texto));
  feat.append(fimg, fcap);
  track.appendChild(feat);

  // produtos com troca de cor
  VITRINE.produtos.forEach((p) => {
    const card = el('article', 'prod');
    card.setAttribute('aria-label', p.nome);
    const media = el('div', 'prod__media');
    const img = el('img');
    img.loading = 'lazy'; img.decoding = 'async'; img.width = 900; img.height = 900;
    media.appendChild(img);
    const tag = el('span', 'prod__tag', p.tag);
    media.appendChild(tag);
    const body = el('div', 'prod__body');
    const cat = el('span', 'prod__cat', p.cat);
    const name = el('h3', 'prod__name', p.nome);
    const corName = el('span', 'prod__color');
    const dots = el('div', 'prod__dots');
    dots.setAttribute('role', 'radiogroup');
    dots.setAttribute('aria-label', `Cores do ${p.nome}`);
    const cta = el('a', 'prod__cta');
    cta.target = '_blank'; cta.rel = 'noopener';
    cta.append(el('span', null, 'Pedir no Zap'), el('span', null, '↗'));
    const setCor = (k) => {
      const c = p.cores[k];
      img.src = c.foto;
      img.alt = `${p.nome}, cor ${c.nome.toLowerCase()}`;
      corName.textContent = p.cores.length > 1 ? `${c.nome} · ${p.cores.length} cores` : c.nome;
      cta.href = waLink(`Olá! Vim pelo site da Fonte e quero o ${p.nome} na cor ${c.nome.toLowerCase()}. Meu ${p.medida} é: `);
    };
    if (p.cores.length > 1) {
      const btns = p.cores.map((c, k) => {
        const b = el('button', 'prod__dot');
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(k === 0));
        b.setAttribute('aria-label', c.nome);
        b.title = c.nome;
        b.style.background = `linear-gradient(135deg, ${c.a} 0 50%, ${c.b} 50% 100%)`;
        dots.appendChild(b);
        return b;
      });
      radioGroup(dots, btns, setCor);
      // pré-carrega as outras cores quando o card chega perto da tela
      new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); p.cores.forEach((c) => { new Image().src = c.foto; }); } }, { rootMargin: '300px' }).observe(card);
    }
    setCor(0);
    body.append(cat, name, corName, dots, cta);
    card.append(media, body);
    track.appendChild(card);
  });

  // o que ainda não tem foto: atalhos pro Zap
  const end = el('div', 'prod prod--end');
  const box = el('div');
  box.append(el('h3', 'drop__title', 'Também tem na Fonte'));
  const chips = el('div', 'prod__chips');
  CATEGORIAS.filter((c) => !['kits', 'tenis'].includes(c.id)).forEach((c) => {
    const a = el('a', 'prod__chip', c.id === 'mantos' ? 'Camisas de time' : c.titulo);
    const interna = { mantos: '#times', fe: '#personalizadas' }[c.id];
    if (interna) {
      // essas duas têm seção própria logo abaixo
      a.href = interna;
      a.addEventListener('click', (e) => { e.preventDefault(); history.pushState(null, '', interna); scrollToTarget(interna); });
    } else {
      a.href = waLink(MSG_CATEGORIA[c.id] || `Olá! Vim pelo site da Fonte. Quero ver: ${c.titulo}`);
      a.target = '_blank'; a.rel = 'noopener';
    }
    chips.appendChild(a);
  });
  const link = el('a', 'pill', 'Ver tudo no Zap ↗');
  link.href = waLink('Olá! Vim pelo site da Fonte e quero ver as novidades da semana. Meu tamanho é: ');
  link.target = '_blank'; link.rel = 'noopener'; link.dataset.magnetic = '';
  box.append(chips, el('p', null, 'Chega coisa nova toda semana. Manda o print que a gente separa.'), link);
  end.appendChild(box);
  track.appendChild(end);

  const head = $('.drops__head');
  const bar = $('#dropsBar');
  const mm = gsap.matchMedia();

  // computador: a seção trava e o scroll pra baixo move os cards pro lado
  mm.add('(min-width: 721px)', () => {
    const distance = () => track.scrollWidth - window.innerWidth;
    const st = gsap.to(track, {
      x: () => -distance(),
      ease: 'none',
      scrollTrigger: {
        trigger: '.drops',
        pin: '.drops__pin',
        start: 'top top',
        end: () => '+=' + distance(),
        scrub: 0.8,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          bar.style.transform = `scaleX(${self.progress})`;
          head.style.opacity = String(Math.max(0, 1 - self.progress * 12));
        },
      },
    }).scrollTrigger;

    // teclado: focar um card leva o scroll até ele, sem deslocar o pin
    const onFocus = (e) => {
      const card = e.target.closest('.prod');
      if (!card || !st) return;
      $('.drops__pin').scrollLeft = 0;
      const p = Math.min(1, Math.max(0, (card.offsetLeft - window.innerWidth * 0.3) / distance()));
      const y = st.start + (st.end - st.start) * p;
      if (lenis) lenis.scrollTo(y, { immediate: true }); else window.scrollTo(0, y);
    };
    track.addEventListener('focusin', onFocus);
    return () => { track.removeEventListener('focusin', onFocus); head.style.opacity = ''; bar.style.transform = ''; };
  });

  // celular: sem trava. Os cards passam arrastando o dedo pro lado
  mm.add('(max-width: 720px)', () => {
    const onScroll = () => {
      const max = track.scrollWidth - track.clientWidth;
      bar.style.transform = `scaleX(${max > 0 ? Math.min(1, track.scrollLeft / max) : 0})`;
    };
    track.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => { track.removeEventListener('scroll', onScroll); bar.style.transform = ''; };
  });

  if (finePointer && !reduced) {
    $$('.drop:not(.drop--end)', track).forEach((card) => {
      const inner = $('.drop__inner', card);
      const media = $('.drop__media', card);
      const rx = gsap.quickTo(card, 'rotationX', { duration: 0.6, ease: EASE.micro });
      const ry = gsap.quickTo(card, 'rotationY', { duration: 0.6, ease: EASE.micro });
      const mx = gsap.quickTo(media, 'x', { duration: 0.6, ease: EASE.micro });
      const my = gsap.quickTo(media, 'y', { duration: 0.6, ease: EASE.micro });
      const ix = gsap.quickTo(inner, 'x', { duration: 0.6, ease: EASE.micro });
      const iy = gsap.quickTo(inner, 'y', { duration: 0.6, ease: EASE.micro });
      gsap.set(card, { transformPerspective: 900 });
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
        card.style.setProperty('--gx', `${(px + 0.5) * 100}%`);
        card.style.setProperty('--gy', `${(py + 0.5) * 100}%`);
        ry(px * 10); rx(-py * 10); mx(px * -18); my(py * -18); ix(px * 8); iy(py * 8);
      });
      card.addEventListener('pointerleave', () => { rx(0); ry(0); mx(0); my(0); ix(0); iy(0); });
    });
  }
})();

// ---------------- frases de fé ----------------
(function fe() {
  const lines = $$('.fe__line');
  if (reduced) { document.documentElement.classList.add('reduced'); return; }
  // seção travada enquanto as frases passam inteiras, devagar
  const gutter = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gutter')) || 24;
  const over = () => Math.max(...lines.map((l) => $('p', l).offsetWidth)) - window.innerWidth + gutter() * 2;
  const tl = gsap.timeline({
    scrollTrigger: {
      trigger: '.fe__lines',
      pin: '.fe__lines',
      start: 'center center',
      end: () => '+=' + Math.max(400, over() * 1.1),
      scrub: 0.6,
      invalidateOnRefresh: true,
    },
  });
  lines.forEach((line) => {
    const dir = Number(line.dataset.dir);
    const p = $('p', line);
    const a = () => gutter();
    const b = () => -(p.offsetWidth - window.innerWidth + gutter());
    tl.fromTo(p, { x: () => (dir > 0 ? a() : b()) }, { x: () => (dir > 0 ? b() : a()), ease: 'none' }, 0);
  });
})();

// ---------------- VEM PRA FONTE ----------------
$$('.split-big').forEach((block) => {
  if (block.classList.contains('gold-text')) {
    // a palavra dourada sobe inteira pra manter o degradê contínuo
    if (!reduced) gsap.from(block, { yPercent: 60, opacity: 0, ease: EASE.micro, scrollTrigger: { trigger: block, start: 'top 95%', end: 'top 55%', scrub: 0.8 } });
    return;
  }
  const chars = [...block.textContent];
  block.textContent = '';
  chars.forEach((c) => block.appendChild(el('span', 'char', c === ' ' ? ' ' : c)));
  if (reduced) return;
  gsap.from($$('.char', block), {
    yPercent: 100, rotate: 8, opacity: 0, stagger: 0.04, ease: EASE.micro,
    scrollTrigger: { trigger: block, start: 'top 90%', end: 'top 45%', scrub: 0.8 },
  });
});

if (!reduced) {
  gsap.from('.footer__wordmark span', {
    yPercent: 60, opacity: 0, stagger: 0.1, ease: EASE.micro,
    scrollTrigger: { trigger: '.footer', start: 'top 85%', end: 'bottom bottom', scrub: 0.8 },
  });
}

// ---------------- camisas de time e camisas com frase ----------------
(function shelves() {
  const cta = (txt, href, cls) => {
    const a = el('a', cls);
    a.href = href; a.target = '_blank'; a.rel = 'noopener';
    a.append(el('span', null, txt), el('span', null, '↗'));
    return a;
  };
  const photo = (it, w, h) => {
    const media = el('div', 'prod__media');
    const img = el('img');
    img.src = it.foto; img.alt = it.alt; img.loading = 'lazy'; img.decoding = 'async'; img.width = w; img.height = h;
    media.appendChild(img);
    return { media, img };
  };

  // fileira que passa pro lado: arrastar com o mouse, setas e toque no celular
  const rail = (grid) => {
    grid.setAttribute('role', 'region');
    grid.setAttribute('aria-label', grid.closest('.shelf').querySelector('.section-title').textContent.replace(/\s+/g, ' ').trim() + ', passa pro lado');
    const nav = el('div', 'shelf__nav');
    const mk = (dir, label, d) => {
      const b = el('button', 'shelf__btn');
      b.type = 'button'; b.setAttribute('aria-label', label); b.dataset.hover = '';
      b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="${d}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      b.addEventListener('click', () => grid.scrollBy({ left: dir * grid.clientWidth * 0.8, behavior: reduced ? 'auto' : 'smooth' }));
      return b;
    };
    const prev = mk(-1, 'Anteriores', 'M19 12H5M11 6l-6 6 6 6');
    const next = mk(1, 'Próximas', 'M5 12h14M13 6l6 6-6 6');
    nav.append(prev, next);
    grid.closest('.shelf').querySelector('.shelf__head').appendChild(nav);
    const upd = () => {
      const max = grid.scrollWidth - grid.clientWidth;
      prev.disabled = grid.scrollLeft < 4;
      next.disabled = grid.scrollLeft > max - 4;
    };
    grid.addEventListener('scroll', upd, { passive: true });
    window.addEventListener('resize', upd);
    upd();
    // mouse: arrasta o card pro lado (no toque o próprio navegador já faz)
    let down = null, moved = false;
    grid.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      down = { x: e.clientX, left: grid.scrollLeft }; moved = false;
    });
    window.addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - down.x;
      if (!moved && Math.abs(dx) < 6) return;
      moved = true; grid.classList.add('is-drag');
      grid.scrollLeft = down.left - dx;
    });
    const endDrag = () => {
      if (!down) return;
      down = null; grid.classList.remove('is-drag');
      upd();
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    grid.addEventListener('click', (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
    grid.addEventListener('dragstart', (e) => e.preventDefault());
    setTimeout(upd, 400);
  };

  // camisas de time (linha padrão)
  const gt = $('#timesGrid');
  TIMES.forEach((t) => {
    const c = el('article', 'prod reveal-up');
    c.setAttribute('aria-label', t.nome);
    const { media } = photo(t, 900, 900);
    media.appendChild(el('span', 'prod__tag', t.tag));
    const body = el('div', 'prod__body');
    const msg = (desc) => waLink(`Olá! Vim pelo site da Fonte e quero ${desc}. ${t.pergunta || 'Meu tamanho é: '}`);
    let pedido;
    if (t.pedidos.length === 1) pedido = cta('Pedir no Zap', msg(t.pedidos[0][1]), 'prod__cta');
    else {
      pedido = el('div', 'prod__picks');
      pedido.setAttribute('role', 'group');
      pedido.setAttribute('aria-label', `Pedir ${t.nome}`);
      t.pedidos.forEach(([rot, desc]) => pedido.appendChild(cta(rot, msg(desc), 'prod__pick')));
    }
    body.append(el('h3', 'prod__name', t.nome), el('span', 'prod__color', t.sub), pedido);
    c.append(media, body);
    gt.appendChild(c);
  });
  rail(gt);

  // camisas personalizadas (linha à parte): só a foto e o botão, sem título
  const gp = $('#persGrid');
  PERSONALIZADAS.forEach((p) => {
    const c = el('article', 'prod prod--bare reveal-up');
    c.setAttribute('aria-label', 'Camisa personalizada');
    const { media } = photo(p, 800, 1000);
    const body = el('div', 'prod__body');
    body.appendChild(cta('Quero uma assim', waLink(`Olá! Vim pelo site da Fonte e quero ${p.peca}, igual às que vi no site. Minha frase, nome e número são: `), 'prod__cta'));
    c.append(media, body);
    gp.appendChild(c);
  });
  rail(gp);
})();

// ---------------- reveals genéricos ----------------
ScrollTrigger.batch('.reveal-up:not(.hero__meta)', {
  start: 'top 88%',
  onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, duration: 1, stagger: 0.08, ease: EASE.out }),
});

// ---------------- header e botão flutuante ----------------
(function header() {
  const h = $('#header');
  const fab = $('.fab');
  let last = 0;
  const onScroll = (y) => {
    h.classList.toggle('is-solid', y > 40);
    const keep = menuIsOpen || !!h.querySelector(':focus-visible');
    if (!keep) h.classList.toggle('is-hidden', y > last && y > 300);
    last = y;
    // no celular o Zap fica sempre à mão; no desktop aparece depois do hero
    const show = document.body.classList.contains('is-ready') && (mqMobile.matches || y > window.innerHeight * 0.8);
    fab.classList.toggle('is-visible', show);
  };
  h.addEventListener('focusin', () => { if (h.querySelector(':focus-visible')) h.classList.remove('is-hidden'); });
  const busy = new Set();
  new IntersectionObserver((ents) => {
    ents.forEach((e) => (e.isIntersecting ? busy.add(e.target) : busy.delete(e.target)));
    fab.classList.toggle('is-muted', busy.size > 0);
  }).observe($('.manto__panel'));
  [$('#fonte .fonte__grid'), $('.footer'), $('.drops__pin')].forEach((n) => n && new IntersectionObserver(([e]) => {
    e.isIntersecting ? busy.add(n) : busy.delete(n);
    fab.classList.toggle('is-muted', busy.size > 0);
  }).observe(n));
  if (lenis) lenis.on('scroll', ({ scroll }) => onScroll(scroll));
  else window.addEventListener('scroll', () => onScroll(window.scrollY), { passive: true });
  window.__fabUpdate = () => onScroll(window.scrollY);
})();

// ---------------- menu ----------------
const menuBtn = $('#menuBtn');
const menuLabel = $('.sr-only', menuBtn);
const inertTargets = () => [$('main'), $('.fab'), $('.header__nav'), $('.header .pill'), $('.brand'), $('.skip')].filter(Boolean);
let menuTl = null;
function toggleMenu(open, restoreFocus = true) {
  const body = document.body;
  const isOpen = open ?? !menuIsOpen;
  menuIsOpen = isOpen;
  menuBtn.setAttribute('aria-expanded', String(isOpen));
  menuLabel.textContent = isOpen ? 'Fechar menu' : 'Abrir menu';
  $('#menu').setAttribute('aria-hidden', String(!isOpen));
  inertTargets().forEach((n) => { n.inert = isOpen; });
  if (menuTl) menuTl.kill();
  hero.setRunning(!isOpen && heroOnScreen);
  if (isOpen) {
    body.classList.add('menu-open');
    $('#header').classList.remove('is-hidden');
    lenis?.stop();
    menuTl = gsap.timeline()
      .to('.menu__bg', { clipPath: 'circle(150% at calc(100% - 46px) 38px)', duration: reduced ? 0.01 : 1, ease: EASE.inOut })
      .to('.menu__word', { y: 0, duration: reduced ? 0.01 : 0.9, stagger: 0.06, ease: EASE.out }, '-=0.45')
      .to('.menu__num, .menu__foot', { opacity: 1, duration: 0.5, stagger: 0.04 }, '-=0.7');
    setTimeout(() => $('.menu__links a')?.focus(), 60);
  } else {
    lenis?.start();
    menuTl = gsap.timeline({ onComplete: () => { if (!menuIsOpen) body.classList.remove('menu-open'); } })
      .to('.menu__word', { y: '110%', duration: 0.45, stagger: 0.03, ease: 'expo.in' })
      .to('.menu__num, .menu__foot', { opacity: 0, duration: 0.2 }, 0)
      .to('.menu__bg', { clipPath: 'circle(0% at calc(100% - 46px) 38px)', duration: 0.7, ease: EASE.inOut }, '-=0.15');
    if (restoreFocus) menuBtn.focus();
  }
}
let menuByKey = false;
menuBtn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') menuByKey = true; });
menuBtn.addEventListener('click', () => { const k = menuByKey; menuByKey = false; toggleMenu(undefined, k); });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menuIsOpen) toggleMenu(false, true); });

// ---------------- cursor ----------------
if (finePointer) {
  const cur = $('.cursor');
  const dot = $('.cursor__dot');
  const ring = $('.cursor__ring');
  const label = $('.cursor__label');
  let mx = -100, my = -100, rx = -100, ry = -100;
  window.addEventListener('pointermove', (e) => { mx = e.clientX; my = e.clientY; cur.style.opacity = 1; }, { passive: true });
  document.addEventListener('mouseleave', () => { cur.style.opacity = 0; });
  gsap.ticker.add(() => {
    const k = 1 - Math.pow(0.84, gsap.ticker.deltaRatio());
    rx += (mx - rx) * k; ry += (my - ry) * k;
    dot.style.transform = `translate3d(${mx}px,${my}px,0)`;
    ring.style.transform = `translate3d(${rx}px,${ry}px,0)`;
  });
  document.addEventListener('pointerover', (e) => {
    const t = e.target.closest('[data-cursor], a, button, [data-hover], input');
    cur.classList.remove('is-hover', 'is-label');
    if (!t) return;
    if (t.dataset.cursor) { label.textContent = t.dataset.cursor; cur.classList.add('is-label'); }
    else cur.classList.add('is-hover');
  });
}

// ---------------- botões magnéticos ----------------
if (finePointer && !reduced) {
  $$('[data-magnetic]').forEach((t) => {
    const qx = gsap.quickTo(t, 'x', { duration: 0.5, ease: EASE.micro });
    const qy = gsap.quickTo(t, 'y', { duration: 0.5, ease: EASE.micro });
    let r = null, k = 0.3;
    t.addEventListener('pointerenter', () => {
      gsap.set(t, { x: 0, y: 0 });
      r = t.getBoundingClientRect();
      k = Math.min(0.3, 18 / (r.width / 2));
    });
    t.addEventListener('pointermove', (e) => {
      if (!r) return;
      qx((e.clientX - (r.left + r.width / 2)) * k);
      qy((e.clientY - (r.top + r.height / 2)) * k);
    });
    t.addEventListener('pointerleave', () => { r = null; qx(0); qy(0); });
  });
}

// ---------------- loader ----------------
(async function loader() {
  let seen = false;
  try { seen = sessionStorage.getItem('fr_seen') === '1'; sessionStorage.setItem('fr_seen', '1'); } catch { /* sem storage */ }
  const fast = seen || reduced;
  const count = $('#loaderCount');
  const counter = { v: 0 };
  const show = () => { count.textContent = String(Math.round(counter.v)).padStart(3, '0'); };
  const fonts = Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), new Promise((r) => setTimeout(r, 2500))]);
  const minTime = new Promise((r) => setTimeout(r, fast ? 150 : 650));
  gsap.to(counter, { v: 92, duration: fast ? 0.15 : 0.6, ease: 'power2.out', onUpdate: show });
  await Promise.all([fonts, minTime]);
  await gsap.to(counter, { v: 100, duration: fast ? 0.05 : 0.2, ease: 'power1.out', onUpdate: show, overwrite: true });

  const reveal = () => {
    preInert.forEach((n) => { n.inert = false; });
    document.body.classList.remove('is-loading');
    document.body.classList.add('is-ready');
    hero.intro(fast ? 1.2 : 2.4);
    ScrollTrigger.refresh();
    setHeroState(Math.round(lastMorph));
    window.__fabUpdate?.();
  };
  const tl = gsap.timeline();
  if (fast) {
    tl.add(reveal).to('.loader', { autoAlpha: 0, duration: 0.35 });
  } else {
    tl.to('.loader__inner', { y: -30, opacity: 0, duration: 0.45, ease: 'expo.in' })
      .to('.loader__curtain', { scaleY: 1, duration: 0.55, ease: EASE.inOut }, '-=0.15')
      .add(reveal)
      .to('.loader__curtain', { scaleY: 0, transformOrigin: 'top', duration: 0.6, ease: EASE.inOut })
      .to('.loader', { autoAlpha: 0, duration: 0.01 });
  }
  tl.to('.hero__meta', { opacity: 1, y: 0, duration: 0.9, stagger: 0.1, ease: EASE.out }, '-=0.4')
    .add(() => { if (!menuIsOpen) lenis?.start(); }, '-=0.5');
})();

let anchor = null;
const sections = () => $$('main > section, main > footer');
ScrollTrigger.addEventListener('refreshInit', () => {
  if (!document.body.classList.contains('is-ready')) return;
  const y = window.scrollY;
  const sec = sections().find((n) => { const r = n.getBoundingClientRect(); return r.top <= 1 && r.bottom > 1; });
  if (!sec) { anchor = null; return; }
  const st = ScrollTrigger.getAll().find((t) => t.isActive && t.pin && sec.contains(t.trigger));
  anchor = st ? { st, p: st.progress } : { sec, off: (y - (sec.getBoundingClientRect().top + y)) / Math.max(1, sec.offsetHeight) };
});
ScrollTrigger.addEventListener('refresh', () => {
  if (!anchor) return;
  const a = anchor; anchor = null;
  const y = a.st ? a.st.start + (a.st.end - a.st.start) * a.p : a.sec.getBoundingClientRect().top + window.scrollY + a.off * a.sec.offsetHeight;
  if (lenis) lenis.scrollTo(y, { immediate: true, force: true }); else window.scrollTo(0, y);
});
ScrollTrigger.sort(); // seções travadas na ordem da página
window.addEventListener('load', () => ScrollTrigger.refresh());
