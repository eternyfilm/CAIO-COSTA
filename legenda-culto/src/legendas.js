// Transforma as palavras da transcrição em legendas de uma linha só.

const NAO_TERMINA = new Set(
  'a o as os e é de da do das dos em no na nos nas um uma que para pra por pelo pela com se ao à às aos seu sua meu minha nosso nossa'.split(' '),
)
const INVENTADAS = /amara\.org|legendas? pela comunidade|legendado por|inscreva-se no canal/i

const limpa = (p) => p.toLowerCase().replace(/[^\p{L}]/gu, '')
const junta = (ps) => ps.map((p) => p.texto).join(' ')

export function normalizar(chunks, duracao) {
  const palavras = []
  for (const { text, timestamp } of chunks) {
    const texto = text.trim()
    if (!texto) continue
    const anterior = palavras.at(-1)
    // "segunda" + "-feira": o Whisper às vezes parte palavras com hífen
    if (anterior && /^[-,.!?…]/.test(texto)) {
      anterior.texto += texto
      anterior.fim = timestamp[1] ?? anterior.fim
      continue
    }
    const inicio = Math.max(timestamp[0] ?? anterior?.fim ?? 0, anterior?.inicio ?? 0)
    if (inicio >= duracao) continue
    palavras.push({ texto, inicio, fim: Math.min(Math.max(timestamp[1] ?? inicio + 0.4, inicio + 0.05), duracao) })
  }
  return palavras
}

// Escolhe os cortes que deixam as linhas equilibradas, sem terminar em "de", "que"...
function quebrar(frase, max) {
  const n = frase.length
  const custo = Array(n + 1).fill(Infinity)
  const volta = Array(n + 1).fill(0)
  custo[0] = 0
  for (let j = 1; j <= n; j++) {
    for (let i = j - 1; i >= 0; i--) {
      const tam = junta(frase.slice(i, j)).length
      if (tam > max && j - i > 1) break
      const ultima = frase[j - 1].texto
      let c = custo[i] + ((max - tam) / max) ** 2 + 0.3
      if (j < n && NAO_TERMINA.has(limpa(ultima))) c += 0.8
      if (j < n && /[,;:]$/.test(ultima)) c -= 0.3
      if (c < custo[j]) [custo[j], volta[j]] = [c, i]
    }
  }
  const partes = []
  for (let j = n; j > 0; j = volta[j]) partes.unshift(frase.slice(volta[j], j))
  return partes
}

export function montarLegendas(palavras, max, duracao) {
  const frases = []
  let atual = []
  palavras.forEach((p, i) => {
    atual.push(p)
    const prox = palavras[i + 1]
    if (!prox || /[.!?…]$/.test(p.texto) || prox.inicio - p.fim > 0.7) {
      frases.push(atual)
      atual = []
    }
  })
  const legendas = frases
    .filter((f) => !INVENTADAS.test(junta(f)))
    .flatMap((f) => quebrar(f, max))
    .map((ps) => ({ texto: junta(ps).replace(/[.,;:]+$/, ''), inicio: ps[0].inicio, fim: ps.at(-1).fim }))
  // Segura a legenda na tela até a próxima quando a pausa é curta, para não piscar
  legendas.forEach((l, i) => {
    const prox = legendas[i + 1]?.inicio ?? duracao
    l.fim = prox - l.fim < 0.6 ? prox : l.fim + 0.3
  })
  return legendas
}

export function dividir(l, pos) {
  const a = l.texto.slice(0, pos).trim()
  const b = l.texto.slice(pos).trim()
  if (!a || !b) return null
  const meio = l.inicio + (l.fim - l.inicio) * (a.length / (a.length + b.length))
  return [{ texto: a, inicio: l.inicio, fim: meio }, { texto: b, inicio: meio, fim: l.fim }]
}

export const legendaEm = (legendas, t) => legendas.find((l) => t >= l.inicio && t < l.fim)
