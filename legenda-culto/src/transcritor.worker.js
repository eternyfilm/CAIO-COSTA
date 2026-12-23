import { pipeline } from '@huggingface/transformers'
import { cortarTrechos, ouvirTudo } from './trechos.js'

const MODELO = 'onnx-community/whisper-small_timestamped'
let carregado

async function carregar(gpu) {
  const arquivos = {}
  return pipeline('automatic-speech-recognition', MODELO, {
    device: gpu ? 'webgpu' : 'wasm',
    dtype: gpu ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8',
    progress_callback(p) {
      if (p.status !== 'progress' || !p.total) return
      arquivos[p.file] = p
      const v = Object.values(arquivos)
      postMessage({ tipo: 'baixando', valor: v.reduce((s, a) => s + a.loaded, 0) / v.reduce((s, a) => s + a.total, 0) })
    },
  })
}

async function transcrever(audio, gpu) {
  carregado ??= carregar(gpu)
  const asr = await carregado
  const trechos = cortarTrechos(audio)
  const chunks = []
  for (const [i, [a, b]] of trechos.entries()) {
    postMessage({ tipo: 'ouvindo', valor: i / trechos.length })
    const ouvidos = await ouvirTudo(audio.subarray(a, b), async (som) =>
      (await asr(som, { language: 'portuguese', task: 'transcribe', return_timestamps: 'word' })).chunks)
    const ini = a / 16000
    for (const { text, timestamp: [t0, t1] } of ouvidos) chunks.push({ text, timestamp: [ini + t0, t1 == null ? null : ini + t1] })
  }
  return chunks
}

onmessage = async ({ data: { audio, celular } }) => {
  try {
    const gpu = !celular && !!(await navigator.gpu?.requestAdapter().catch(() => null))
    let chunks
    try {
      chunks = await transcrever(audio, gpu)
    } catch (e) {
      carregado = undefined
      if (!gpu) throw e
      chunks = await transcrever(audio, false) // placa de vídeo falhou: vai pelo processador
    }
    postMessage({ tipo: 'fim', chunks })
  } catch (e) {
    postMessage({ tipo: 'erro', mensagem: String(e?.message ?? e) })
  }
}
