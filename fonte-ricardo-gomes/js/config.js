// Dados da loja. Troque aqui e o site inteiro atualiza.
export const LOJA = {
  whatsapp: '5561983205214',
  telefone: '(61) 98320-5214',
  instagram: 'fontericardogomes',
  endereco: 'Av. Paranoá, Qd 12, Paranoá, DF',
  mapa: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('Fonte Ricardo Gomes, Av. Paranoá Qd 12, Paranoá, Brasília DF'),
};

export function waLink(msg) {
  return `https://wa.me/${LOJA.whatsapp}?text=${encodeURIComponent(msg)}`;
}

// Modelos do personalizador: fotos em img/camisas (frente e costas, fundo transparente).
// gold: estampa em dourado metálico; num: cor da estampa; stroke: contorno; crest: textos pequenos.
const CAM = (id) => ({ front: `img/camisas/${id}-front.webp`, back: `img/camisas/${id}-back.webp` });
export const MODELOS = [
  { id: 'marmore', nome: 'Mármore', ...CAM('marmore'), gold: true, stroke: '#5a4114', crest: '#a07a2c', sponsor: '#9b8a66', swatch: 'linear-gradient(135deg, #f7f4ee 0 55%, #c9a24f 55% 100%)' },
  { id: 'azulreal', nome: 'Azul Real', ...CAM('azulreal'), num: '#efe3c4', crest: '#efe3c4', sponsor: '#efe3c4', swatch: 'linear-gradient(135deg, #1f2f73 0 55%, #efe3c4 55% 100%)' },
  { id: 'canarinho', nome: 'Canarinho', ...CAM('canarinho'), num: '#0d7a3c', crest: '#0d7a3c', sponsor: '#0d7a3c', swatch: 'linear-gradient(135deg, #f7d117 0 55%, #11883f 55% 100%)' },
  { id: 'rubronegro', nome: 'Rubro-negro', ...CAM('rubronegro'), num: '#ffffff', stroke: '#141414', crest: '#ffffff', sponsor: '#ffffff', swatch: 'repeating-linear-gradient(180deg, #d01b25 0 9px, #141414 9px 18px)' },
  { id: 'street', nome: 'Preto Street', ...CAM('street'), num: '#f2f2f2', crest: '#f2f2f2', sponsor: '#f2f2f2', swatch: 'linear-gradient(135deg, #1b1b1b 0 55%, #f2f2f2 55% 100%)' },
];

// Vitrine: produtos reais da loja (fotos do Instagram em img/produtos).
// Pra adicionar: salve a foto quadrada em img/produtos e acrescente uma cor ou um produto aqui.
const FOTO = (f) => `img/produtos/${f}.webp`;
export const VITRINE = {
  destaque: { foto: 'img/produtos/vitrine-brasil.webp', titulo: 'Na vitrine', texto: 'Camisa do Brasil, boné e TN. Montou o kit inteiro? Aqui na Fonte.' },
  produtos: [
    { id: 'conjunto-dry', nome: 'Conjunto Dry', cat: 'Kits', tag: 'Reposição', medida: 'tamanho', cores: [
      { nome: 'Preto e branco', a: '#151515', b: '#f4f4f4', foto: FOTO('dry-preto') },
      { nome: 'Branco e preto', a: '#f4f4f4', b: '#151515', foto: FOTO('dry-branco') },
      { nome: 'Preto e areia', a: '#151515', b: '#d9b48f', foto: FOTO('dry-preto-areia') },
      { nome: 'Areia e preto', a: '#d9b48f', b: '#151515', foto: FOTO('dry-areia') },
    ] },
    { id: 'conjunto-piquet', nome: 'Conjunto Piquet', cat: 'Kits', tag: 'Promoção', medida: 'tamanho', cores: [
      { nome: 'Creme', a: '#f3eed2', b: '#1d2b4f', foto: FOTO('piquet-creme') },
      { nome: 'Marinho', a: '#1d2b5c', b: '#ffffff', foto: FOTO('piquet-marinho') },
      { nome: 'Celeste', a: '#6db3ea', b: '#ffffff', foto: FOTO('piquet-celeste') },
      { nome: 'Preto', a: '#151515', b: '#8cc4ef', foto: FOTO('piquet-preto') },
    ] },
    { id: 'conjunto-grafite', nome: 'Conjunto Grafite', cat: 'Kits', tag: 'Da gringa', medida: 'tamanho', cores: [
      { nome: 'Preto e cinza', a: '#151515', b: '#7d8a90', foto: FOTO('grafite-cinza') },
      { nome: 'Preto e turquesa', a: '#151515', b: '#2fb4cf', foto: FOTO('grafite-turquesa') },
    ] },
    { id: 'tenis-tn', nome: 'Tênis TN', cat: 'Tênis', tag: '7 cores', medida: 'número', cores: [
      { nome: 'Azul royal', a: '#2246c9', b: '#151515', foto: FOTO('tn-royal') },
      { nome: 'Preto e vermelho', a: '#151515', b: '#e8402a', foto: FOTO('tn-vermelho') },
      { nome: 'Branco e dourado', a: '#f4f4f4', b: '#c79a2a', foto: FOTO('tn-dourado') },
      { nome: 'Preto e azul', a: '#151515', b: '#2fa6e0', foto: FOTO('tn-azul-preto') },
      { nome: 'Branco e azul', a: '#f4f4f4', b: '#2a48c9', foto: FOTO('tn-branco-azul') },
      { nome: 'Azul degradê', a: '#7ea8ef', b: '#1f44c6', foto: FOTO('tn-azul') },
      { nome: 'Preto total', a: '#151515', b: '#9aa3ab', foto: FOTO('tn-preto') },
    ] },
    { id: 'tenis-wave', nome: 'Tênis Wave', cat: 'Tênis', tag: 'Preto e dourado', medida: 'número', cores: [
      { nome: 'Preto e dourado', a: '#151515', b: '#c9a24a', foto: FOTO('wave-preto-dourado') },
    ] },
    { id: 'tenis-plataforma', nome: 'Tênis Plataforma', cat: 'Tênis', tag: 'Novo', medida: 'número', cores: [
      { nome: 'Azul claro', a: '#9db9e6', b: '#f4f1ea', foto: FOTO('plataforma-azul') },
    ] },
  ],
};

// Categorias do scroll horizontal. Para usar foto real, preencha "foto" com o caminho (ex: 'img/kits.jpg').
export const CATEGORIAS = [
  { id: 'kits', tag: 'Mais pedido', titulo: 'Kits', texto: 'Camisa e short combinando. O uniforme do fim de semana.', icone: 'kit', foto: '', cor: '#f1e9da' },
  { id: 'tenis', tag: 'No pé', titulo: 'Tênis', texto: 'Os pares que tão no pé de todo mundo. E os que ainda vão estar.', icone: 'tenis', foto: '', cor: '#efe6e0' },
  { id: 'moletons', tag: 'Noite fria', titulo: 'Moletons', texto: 'Pra noite de Brasília, que esfria sem avisar.', icone: 'moletom', foto: '', cor: '#e6e7e6' },
  { id: 'mantos', tag: 'Camisas de time', titulo: 'Mantos', texto: 'Seleção, clubes e temporada nova. Se quiser, com seu nome e número.', icone: 'manto', foto: '', cor: '#ebe8df' },
  { id: 'fe', tag: 'Fé', titulo: 'Frases', texto: 'Camisas com a Palavra estampada. Fé que se veste.', icone: 'frase', foto: '', cor: '#f3e8d2' },
  { id: 'infantil', tag: 'Pai e filho', titulo: 'Infantil', texto: 'O kit do seu filho igualzinho ao seu.', icone: 'infantil', foto: '', cor: '#e8ebe6' },
];
