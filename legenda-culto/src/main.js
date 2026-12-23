import '@fontsource/figtree/latin-400.css'
import '@fontsource/figtree/latin-600.css'
import './estilo.css'
import { PADRAO, desenhar } from './desenho.js'
import { lerLogo, salvarLogo } from './guardado.js'
import { dividir, legendaEm, montarLegendas, normalizar } from './legendas.js'
import { exportar, extrairAudio } from './midia.js'

const $ = (id) => document.getElementById(id)
const video = $('video')
const camada = $('camada')
const celular = /iPhone|iPad|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))

let arquivo, logo, resultado, trava
let legendas = []
let rodada = 0 // descarta respostas de um vídeo que já foi trocado
let gerando = false
const ajustes = { ...PADRAO }
try { Object.assign(ajustes, JSON.parse(localStorage.getItem('ajustes'))) } catch { /* sem ajustes salvos */ }

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    // Recarrega uma vez, e só se ninguém subiu vídeo ainda
    if (!crossOriginIsolated && !arquivo && !sessionStorage.recarregou) {
      sessionStorage.recarregou = '1'
      location.reload()
    }
  }).catch(() => {})
}

/* ---------- avisos ---------- */
function erro(texto) {
  $('erro').hidden = !texto
  $('erro').textContent = texto ?? ''
  if (texto) $('erro').scrollIntoView({ block: 'center' })
}
function andamento(texto, valor) {
  $('andamento').hidden = !texto
  $('andamento-texto').textContent = texto ?? ''
  if (valor == null) $('barra').removeAttribute('value')
  else $('barra').value = valor
}
const manterTela = async () => { trava = await navigator.wakeLock?.request('screen').catch(() => null) }
const soltarTela = () => { trava?.release(); trava = null }

/* ---------- logo ---------- */
const DA_IGREJA = { clara: '/logo-clara.png', azul: '/logo-azul.png' }
async function usarLogo(blob) {
  const img = new Image()
  img.src = URL.createObjectURL(blob)
  await img.decode()
  // SVG pode vir sem tamanho próprio
  const [w, h] = [img.naturalWidth || 800, img.naturalHeight || 800]
  const f = Math.min(1, 1200 / Math.max(w, h))
  logo = document.createElement('canvas')
  logo.width = Math.round(w * f)
  logo.height = Math.round(h * f)
  logo.getContext('2d').drawImage(img, 0, 0, logo.width, logo.height)
  $('logo-mini').src = img.src
  $('logo-mini').classList.toggle('no-claro', ajustes.logo === 'azul')
  $('logo-mini').hidden = false
  mudou()
}
async function aplicarLogo() {
  const guardada = ajustes.logo === 'propria' && (await lerLogo())
  if (guardada) return usarLogo(new Blob([guardada.bytes], { type: guardada.tipo }))
  if (!DA_IGREJA[ajustes.logo]) ajustes.logo = 'clara'
  seletoresLogo.forEach((s) => (s.value = ajustes.logo))
  const pedida = ajustes.logo
  const blob = await (await fetch(DA_IGREJA[pedida])).blob()
  if (pedida === ajustes.logo) await usarLogo(blob)
}
function escolherLogo(qual) {
  ajustes.logo = qual
  seletoresLogo.forEach((s) => {
    s.querySelector('[value=propria]').hidden = qual !== 'propria'
    s.value = qual
  })
  localStorage.setItem('ajustes', JSON.stringify(ajustes))
}
const seletoresLogo = document.querySelectorAll('.logo-cor')
seletoresLogo.forEach((s) => s.addEventListener('change', () => { escolherLogo(s.value); aplicarLogo() }))
document.querySelectorAll('.logo-arquivo').forEach((campo) =>
  campo.addEventListener('change', async () => {
    const f = campo.files[0]
    campo.value = ''
    if (!f) return
    try {
      await usarLogo(f)
      erro()
    } catch {
      return erro('Não consegui abrir essa logo. Use PNG com fundo transparente.')
    }
    escolherLogo('propria')
    $('logo-mini').classList.remove('no-claro')
    // Guarda como bytes: o Safari às vezes perde arquivos guardados direto
    await salvarLogo({ tipo: f.type, bytes: await f.arrayBuffer() }).catch(() => {})
  }),
)
escolherLogo(ajustes.logo)
aplicarLogo().catch(() => {})

/* ---------- prévia ---------- */
function pintar() {
  if (!camada.width) return
  const ctx = camada.getContext('2d')
  ctx.clearRect(0, 0, camada.width, camada.height)
  const atual = legendaEm(legendas, video.currentTime)
  desenhar(ctx, camada.width, camada.height, { texto: atual?.texto, logo, ajustes })
  if (document.activeElement !== $('tempo') || !video.paused) $('tempo').value = video.currentTime
  const i = legendas.indexOf(atual)
  ;[...$('lista').children].forEach((li, n) => li.classList.toggle('atual', n === i))
}
function ciclo() {
  pintar()
  if (!video.paused) requestAnimationFrame(ciclo)
}
video.addEventListener('play', () => { $('quadro').classList.add('tocando'); ciclo() })
video.addEventListener('pause', () => $('quadro').classList.remove('tocando'))
video.addEventListener('seeked', pintar)
video.addEventListener('loadedmetadata', () => {
  camada.width = video.videoWidth
  camada.height = video.videoHeight
  $('quadro').style.setProperty('--prop', video.videoWidth / video.videoHeight)
  $('tempo').max = video.duration
  pintar()
})
$('tocar').addEventListener('click', () => (video.paused ? video.play() : video.pause()))
$('tempo').addEventListener('input', () => (video.currentTime = $('tempo').value))

// Qualquer mudança invalida o vídeo já gerado
function mudou() {
  if (resultado) {
    URL.revokeObjectURL($('baixar').href)
    resultado = null
  }
  $('pronto').hidden = true
  $('exportar').hidden = false
  pintar()
}

document.querySelectorAll('[data-ajuste]').forEach((campo) => {
  const nome = campo.dataset.ajuste
  campo.value = ajustes[nome]
  campo.addEventListener('input', () => {
    ajustes[nome] = campo.type === 'range' ? Number(campo.value) : campo.value
    localStorage.setItem('ajustes', JSON.stringify(ajustes))
    mudou()
  })
})

/* ---------- lista editável ---------- */
const relogio = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
function listar(foco, pos = 0) {
  $('lista').replaceChildren(...legendas.map((l, i) => {
    const li = document.createElement('li')
    const hora = document.createElement('button')
    hora.textContent = relogio(l.inicio)
    hora.setAttribute('aria-label', `Ir para ${relogio(l.inicio)}`)
    const campo = document.createElement('input')
    campo.value = l.texto
    campo.setAttribute('aria-label', `Legenda ${i + 1}`)
    const ir = () => { video.currentTime = l.inicio + 0.01 }
    hora.onclick = ir
    campo.onfocus = () => { if (video.paused) ir() }
    campo.oninput = () => { l.texto = campo.value; mudou() }
    campo.onkeydown = (e) => {
      if (e.isComposing) return
      const p = campo.selectionStart
      if (e.key === 'Enter') {
        e.preventDefault()
        const partes = dividir(l, p)
        if (partes) { legendas.splice(i, 1, ...partes); listar(i + 1); mudou() }
      } else if (e.key === 'Backspace' && p === 0 && campo.selectionEnd === 0 && i > 0) {
        e.preventDefault()
        const de = legendas[i - 1]
        const corte = de.texto.length + 1
        legendas.splice(i - 1, 2, { texto: `${de.texto} ${l.texto}`.trim(), inicio: de.inicio, fim: l.fim })
        listar(i - 1, corte)
        mudou()
      }
    }
    li.append(hora, campo)
    return li
  }))
  if (foco != null) {
    const campo = $('lista').children[foco].querySelector('input')
    campo.focus()
    campo.setSelectionRange(pos, pos)
  }
}

/* ---------- transcrição ---------- */
let trabalhador
function transcrever(audio) {
  trabalhador ??= new Worker(new URL('./transcritor.worker.js', import.meta.url), { type: 'module' })
  return new Promise((ok, falha) => {
    trabalhador.onmessage = ({ data }) => {
      if (data.tipo === 'baixando') andamento('Preparando a transcrição. Só demora na primeira vez.', data.valor)
      if (data.tipo === 'ouvindo') andamento('Ouvindo o vídeo e escrevendo a legenda', data.valor || null)
      if (data.tipo === 'fim') ok(data.chunks)
      if (data.tipo === 'erro') falha(new Error(data.mensagem))
    }
    trabalhador.onerror = (e) => falha(new Error(e.message))
    trabalhador.postMessage({ audio, celular }, [audio.buffer])
  })
}

async function abrir(f) {
  if (!f) return
  const minha = ++rodada
  arquivo = f
  legendas = []
  erro()
  mudou()
  $('lista').replaceChildren()
  $('revisao').hidden = true
  $('exportar').disabled = true
  $('inicio').hidden = true
  $('editor').hidden = false
  $('trocar').hidden = false
  URL.revokeObjectURL(video.src)
  video.src = URL.createObjectURL(f)
  andamento('Separando o som do vídeo')
  manterTela()
  try {
    const audio = await extrairAudio(f)
    if (minha !== rodada) return
    const duracao = audio.length / 16000
    andamento('Preparando a transcrição')
    const chunks = await transcrever(audio)
    if (minha !== rodada) return
    const deitado = video.videoWidth > video.videoHeight * 1.2
    legendas = montarLegendas(normalizar(chunks, duracao), deitado ? 42 : 28, duracao)
    if (!legendas.length) erro('Não encontrei fala nesse vídeo. Ainda dá para gerar só com a logo.')
    $('revisao').hidden = !legendas.length
    listar()
  } catch (e) {
    if (minha !== rodada) return
    console.error(e)
    trabalhador?.terminate()
    trabalhador = null
    erro(/não tem som/.test(e.message) ? e.message : `Não consegui legendar. Confira a internet e tente de novo, de preferência no computador. (${e.message})`)
  } finally {
    if (minha === rodada) {
      andamento()
      soltarTela()
      $('exportar').disabled = false
      pintar()
    }
  }
}
$('video-arquivo').addEventListener('change', (e) => { abrir(e.target.files[0]); e.target.value = '' })
video.addEventListener('error', () => video.getAttribute('src') && erro('Este navegador não abre esse vídeo. No iPhone use o Safari, ou mande em MP4 (H.264).'))
$('trocar').addEventListener('click', () => {
  if (gerando) return
  rodada++
  trabalhador?.terminate()
  trabalhador = null
  video.pause()
  soltarTela()
  erro()
  $('editor').hidden = $('trocar').hidden = true
  $('inicio').hidden = false
})
addEventListener('dragover', (e) => e.preventDefault())
addEventListener('drop', (e) => {
  e.preventDefault()
  if (!$('inicio').hidden) abrir([...e.dataTransfer.files].find((f) => /^video\//.test(f.type) || /\.(mov|mp4|m4v)$/i.test(f.name)))
})

/* ---------- vídeo final ---------- */
$('exportar').addEventListener('click', async () => {
  gerando = true
  erro()
  video.pause()
  const editor = $('editor')
  editor.classList.add('ocupado')
  document.querySelectorAll('.painel, #trocar').forEach((e) => (e.inert = true))
  $('exportar').disabled = true
  manterTela()
  andamento('Gerando o vídeo. Deixe esta tela aberta.', 0)
  try {
    await document.fonts.load('600 40px Figtree')
    const blob = await exportar(arquivo, {
      legendas, logo, ajustes, progresso: (p) => andamento('Gerando o vídeo. Deixe esta tela aberta.', p),
    })
    const nome = `${arquivo.name.replace(/\.[^.]+$/, '')}-legendado.mp4`
    resultado = new File([blob], nome, { type: 'video/mp4' })
    $('baixar').href = URL.createObjectURL(resultado)
    $('baixar').download = nome
    $('compartilhar').hidden = !navigator.canShare?.({ files: [resultado] })
    $('exportar').hidden = true
    $('pronto').hidden = false
  } catch (e) {
    console.error(e)
    erro(e.message || 'Não consegui gerar o vídeo.')
  } finally {
    gerando = false
    andamento()
    soltarTela()
    editor.classList.remove('ocupado')
    document.querySelectorAll('.painel, #trocar').forEach((el) => (el.inert = false))
    $('exportar').disabled = false
  }
})
$('compartilhar').addEventListener('click', () => navigator.share({ files: [resultado] }).catch(() => {}))
document.fonts.load('600 40px Figtree').then(pintar)
