import {
  ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, QUALITY_HIGH, canEncodeVideo,
} from 'mediabunny'
import { desenhar } from './desenho.js'
import { legendaEm } from './legendas.js'

const abrir = (arquivo) => new Input({ source: new BlobSource(arquivo), formats: ALL_FORMATS })
const saida = () => new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })

// Som em mono 16 kHz, como o Whisper espera. Separa só a trilha antes de
// decodificar, para um vídeo pesado não estourar a memória do celular.
export async function extrairAudio(arquivo) {
  const input = abrir(arquivo)
  if (!(await input.getPrimaryAudioTrack())) throw new Error('Esse vídeo não tem som, então não há o que legendar.')
  let bytes
  try {
    const output = saida()
    const c = await Conversion.init({ input, output, tracks: 'primary', video: { discard: true }, showWarnings: false })
    await c.execute()
    bytes = output.target.buffer
  } catch {
    bytes = await arquivo.arrayBuffer()
  }
  const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(bytes)
  const mono = new Float32Array(audio.length)
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const canal = audio.getChannelData(c)
    for (let i = 0; i < mono.length; i++) mono[i] += canal[i] / audio.numberOfChannels
  }
  return mono
}

export async function exportar(arquivo, { legendas, logo, ajustes, progresso }) {
  const input = abrir(arquivo)
  const trilha = await input.getPrimaryVideoTrack()
  const [lw, lh] = [await trilha.getDisplayWidth(), await trilha.getDisplayHeight()]
  // 1080p no máximo: é o que Instagram e WhatsApp usam
  const escala = Math.min(1, 1080 / Math.min(lw, lh))
  const w = Math.round((lw * escala) / 2) * 2
  const h = Math.round((lh * escala) / 2) * 2
  if (!(await canEncodeVideo('avc', { width: w, height: h }))) {
    throw new Error('Este navegador não consegue gerar MP4. Abra no Chrome ou no Safari atualizado.')
  }
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d', { alpha: false })
  const inicio = Math.max(0, await input.getFirstTimestamp())
  const output = saida()
  const c = await Conversion.init({
    input, output, tracks: 'primary', showWarnings: false,
    video: {
      codec: 'avc', quality: QUALITY_HIGH, width: w, height: h, fit: 'fill',
      allowTransformationMetadata: false, forceTranscode: true, processedWidth: w, processedHeight: h,
      process(quadro) {
        quadro.draw(ctx, 0, 0, w, h)
        desenhar(ctx, w, h, { texto: legendaEm(legendas, quadro.timestamp + inicio)?.texto, logo, ajustes })
        return canvas
      },
    },
  })
  const perdida = c.discardedTracks.find((d) => d.track.type === 'video' || d.track.type === 'audio')
  if (!c.isValid || perdida) {
    throw new Error('Este navegador não abre o formato desse vídeo. No iPhone use o Safari, ou exporte em MP4 (H.264).')
  }
  c.onProgress = progresso
  await c.execute()
  return new Blob([output.target.buffer], { type: 'video/mp4' })
}
