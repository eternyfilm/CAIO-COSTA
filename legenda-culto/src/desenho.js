// O mesmo desenho serve para a prévia e para o vídeo final.
export const PADRAO = { logo: 'clara', logoPos: 'centro', logoTam: 16, fonte: 5.2, altura: 20 }

export function desenhar(ctx, w, h, { texto, logo, ajustes }) {
  const base = Math.min(w, h)
  if (logo) {
    const escala = Math.min((base * ajustes.logoTam) / 100 / logo.width, (h * 0.25) / logo.height)
    const lw = logo.width * escala
    const margem = base * 0.06
    const x = { esquerda: margem, centro: (w - lw) / 2, direita: w - lw - margem }[ajustes.logoPos]
    ctx.save()
    // A logo clara leva a mesma sombra leve da legenda, para não sumir em fundo branco
    if (ajustes.logo === 'clara') {
      ctx.shadowColor = 'rgba(0,0,0,.45)'
      ctx.shadowBlur = base * 0.014
    }
    ctx.drawImage(logo, x, h > w ? h * 0.07 : margem, lw, logo.height * escala)
    ctx.restore()
  }
  texto = texto?.trim()
  if (!texto) return
  ctx.save()
  let px = (base * ajustes.fonte) / 100
  const fonte = () => (ctx.font = `600 ${px}px Figtree, sans-serif`)
  fonte()
  // Sempre uma linha: se não couber, diminui em vez de quebrar
  const largura = ctx.measureText(texto).width
  if (largura > w * 0.9) {
    px *= (w * 0.9) / largura
    fonte()
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#fff'
  const y = h * (1 - ajustes.altura / 100)
  // Duas sombras suaves, sem contorno: uma rente à letra, outra aberta
  ctx.shadowColor = 'rgba(0,0,0,.5)'
  ctx.shadowOffsetY = px * 0.03
  ctx.shadowBlur = px * 0.12
  ctx.fillText(texto, w / 2, y)
  ctx.shadowColor = 'rgba(0,0,0,.4)'
  ctx.shadowBlur = px * 0.5
  ctx.fillText(texto, w / 2, y)
  ctx.restore()
}
