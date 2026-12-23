// A logo fica guardada no próprio aparelho, para só escolher uma vez.
function loja(modo, acao) {
  return new Promise((ok, falha) => {
    const abre = indexedDB.open('chamada-culto', 1)
    abre.onupgradeneeded = () => abre.result.createObjectStore('itens')
    abre.onerror = () => falha(abre.error)
    abre.onsuccess = () => {
      const pedido = acao(abre.result.transaction('itens', modo).objectStore('itens'))
      pedido.onsuccess = () => ok(pedido.result)
      pedido.onerror = () => falha(pedido.error)
    }
  })
}
export const lerLogo = () => loja('readonly', (s) => s.get('logo')).catch(() => null)
export const salvarLogo = (dados) => loja('readwrite', (s) => s.put(dados, 'logo'))
