import assert from 'node:assert/strict'
import test from 'node:test'
import { cortarTrechos, ouvirTudo } from '../src/trechos.js'

const som = (seg, mudo = () => false) =>
  Float32Array.from({ length: seg * 16000 }, (_, i) => (mudo(i / 16000) ? 0 : Math.sin(i / 7) * 0.3))

test('corta na pausa e cobre o som inteiro', () => {
  const t = cortarTrechos(som(70, (s) => (s > 20 && s < 21) || (s > 44 && s < 45)))
  assert.equal(t[0][0], 0)
  assert.equal(t.at(-1)[1], 70 * 16000)
  t.slice(1).forEach(([a], i) => assert.equal(a, t[i][1]))
  assert.ok(t.every(([a, b]) => b - a <= 28 * 16000))
  assert.ok(t[0][1] / 16000 > 20 && t[0][1] / 16000 < 21)
})
test('vídeo curto vai inteiro, mudo não vai', () => {
  assert.deepEqual(cortarTrechos(som(10)), [[0, 160000]])
  assert.deepEqual(cortarTrechos(new Float32Array(160000)), [])
})
test('reouve a fala que sobrou, mas não o silêncio', async () => {
  const pedidos = []
  const ouvir = async (t) => (pedidos.push(t.length / 16000), [{ text: ' oi', timestamp: [0, 4] }])
  assert.deepEqual((await ouvirTudo(som(8), ouvir)).map((c) => c.timestamp), [[0, 4], [4, 8]])
  assert.deepEqual(pedidos, [8, 4])
  assert.equal((await ouvirTudo(som(8, (s) => s > 4), ouvir)).length, 1)
})
