// Corta o som em trechos de até 28s, sempre no ponto mais silencioso, para não
// partir palavra. O corte automático do Whisper (janelas sobrepostas) perdia frases.
export function cortarTrechos(audio, taxa = 16000) {
  const passo = Math.round(taxa * 0.02)
  const n = Math.ceil(audio.length / passo)
  const soma = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) {
    let e = 0
    for (let j = i * passo; j < Math.min(audio.length, (i + 1) * passo); j++) e += audio[j] ** 2
    soma[i + 1] = soma[i] + e
  }
  const s = (t) => Math.round(t / 0.02)
  const trechos = []
  let ini = 0
  while (n - ini > s(28)) {
    let corte = ini + s(28)
    let menor = Infinity
    for (let i = ini + s(12); i <= ini + s(28); i++) {
      const energia = soma[Math.min(n, i + 10)] - soma[i - 10] // janela de 0,4s
      if (energia <= menor) [menor, corte] = [energia, i]
    }
    trechos.push([ini * passo, corte * passo])
    ini = corte
  }
  trechos.push([ini * passo, audio.length])
  // Trecho mudo faz o Whisper inventar texto
  return trechos.filter(([a, b]) => (soma[Math.ceil(b / passo)] - soma[a / passo]) / (b - a) > 1e-7)
}

const volume = (som) => Math.sqrt(som.reduce((s, v) => s + v * v, 0) / (som.length || 1))

// O Whisper pode parar antes do fim do trecho e deixar fala para trás.
// Enquanto sobrar som com volume de fala depois da última palavra, ouve de novo.
export async function ouvirTudo(trecho, ouvir, taxa = 16000) {
  const chunks = []
  const minimo = volume(trecho) * 0.3
  const duracao = trecho.length / taxa
  let ini = 0
  for (let volta = 0; volta < 4; volta++) {
    const novos = await ouvir(trecho.subarray(Math.round(ini * taxa)))
    if (!novos.length) break
    for (const { text, timestamp: [a, b] } of novos) {
      chunks.push({ text, timestamp: [Math.min(ini + (a ?? 0), duracao), b == null ? null : Math.min(ini + b, duracao)] })
    }
    const [a, b] = chunks.at(-1).timestamp
    const fim = b ?? a + 0.4
    if (fim <= ini || duracao - fim < 1.2 || volume(trecho.subarray(Math.round(fim * taxa))) < minimo) break
    ini = fim
  }
  return chunks
}
