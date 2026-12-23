import assert from 'node:assert/strict'
import test from 'node:test'
import { dividir, legendaEm, montarLegendas, normalizar } from '../src/legendas.js'

const fala = (txt, passo = 0.4) => txt.split(' ').map((p, i) => ({ text: ` ${p}`, timestamp: [i * passo, (i + 1) * passo] }))
const monta = (txt, max = 28) => montarLegendas(normalizar(fala(txt), 999), max, 999)

test('uma linha, dentro do limite, sem perder palavra', () => {
  const txt = 'Paz do Senhor igreja quero convidar você e toda a sua família para o nosso culto de celebração neste domingo'
  const ls = monta(txt)
  assert.ok(ls.every((l) => l.texto.length <= 28 && !l.texto.includes('\n')))
  assert.equal(ls.map((l) => l.texto).join(' '), txt)
  assert.ok(ls.slice(0, -1).every((l) => !/ (de|a|o|para|e|sua|nosso)$/.test(l.texto)), JSON.stringify(ls))
})
test('nunca sobrepõe e respeita fim de frase', () => {
  const ls = monta('Olá, igreja! Vem com a gente. Te espero lá.')
  assert.deepEqual(ls.map((l) => l.texto), ['Olá, igreja!', 'Vem com a gente', 'Te espero lá'])
  ls.slice(1).forEach((l, i) => assert.ok(ls[i].fim <= l.inicio))
})
test('junta hífen, tolera tempo nulo e tira frase inventada', () => {
  const ps = normalizar([{ text: ' quarta', timestamp: [0, 1] }, { text: '-feira.', timestamp: [1, null] }], 10)
  assert.equal(ps[0].texto, 'quarta-feira.')
  assert.equal(monta('Legendas pela comunidade Amara.org').length, 0)
})
test('dividir e localizar', () => {
  const [a, b] = dividir({ texto: 'bom dia igreja', inicio: 0, fim: 2 }, 7)
  assert.deepEqual([a.texto, b.texto, a.fim === b.inicio], ['bom dia', 'igreja', true])
  assert.equal(dividir({ texto: 'oi', inicio: 0, fim: 1 }, 0), null)
  assert.equal(legendaEm([a, b], 1.9), b)
})
