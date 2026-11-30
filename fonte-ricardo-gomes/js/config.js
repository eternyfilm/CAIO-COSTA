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
// A ordem das cores é a ordem dos botões: neutros primeiro (preto e branco), depois tons terrosos,
// azuis (do escuro pro claro) e por último as cores fortes. Cada cor e o seu inverso ficam lado a lado.
const FOTO = (f) => `img/produtos/${f}.webp`;
export const VITRINE = {
  destaque: { foto: 'img/produtos/vitrine-brasil.webp', titulo: 'Na vitrine', texto: 'Camisa do Brasil, boné e TN. Montou o kit inteiro? Aqui na Fonte.' },
  produtos: [
    { id: 'conjunto-dry', nome: 'Conjunto Dry', cat: 'Kits', tag: 'Reposição', medida: 'tamanho', cores: [
      { nome: 'Preto e branco', a: '#151515', b: '#f4f4f4', foto: FOTO('dry-preto') },
      { nome: 'Branco e preto', a: '#f4f4f4', b: '#151515', foto: FOTO('dry-branco') },
      { nome: 'Preto e areia', a: '#151515', b: '#d9b48f', foto: FOTO('dry-preto-areia') },
      { nome: 'Areia e preto', a: '#d9b48f', b: '#151515', foto: FOTO('dry-areia') },
      { nome: 'Azul marinho e celeste', a: '#1b2a55', b: '#6fb2e8', foto: FOTO('dry-marinho') },
      { nome: 'Celeste e azul marinho', a: '#6fb2e8', b: '#1b2a55', foto: FOTO('dry-celeste') },
      { nome: 'Preto e vermelho', a: '#151515', b: '#d9262e', foto: FOTO('dry-preto-vermelho') },
      { nome: 'Vermelho e preto', a: '#d9262e', b: '#151515', foto: FOTO('dry-vermelho') },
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
      { nome: 'Preto e verde', a: '#151515', b: '#39d63a', foto: FOTO('grafite-verde') },
      { nome: 'Preto e laranja', a: '#151515', b: '#f28a1e', foto: FOTO('grafite-laranja') },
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
    { id: 'tenis-plataforma', nome: 'Tênis Plataforma', cat: 'Tênis', tag: '6 cores', medida: 'número', cores: [
      { nome: 'Preto e branco', a: '#151515', b: '#f4f4f4', foto: FOTO('plataforma-preto') },
      { nome: 'Branco total', a: '#f6f6f4', b: '#d9d9d6', foto: FOTO('plataforma-branco') },
      { nome: 'Azul claro', a: '#9db9e6', b: '#f4f1ea', foto: FOTO('plataforma-azul') },
      { nome: 'Azul marinho', a: '#1f3a78', b: '#f4f4f4', foto: FOTO('plataforma-marinho') },
      { nome: 'Bege e dourado', a: '#e3d3bd', b: '#c9a24a', foto: FOTO('plataforma-bege-dourado') },
      { nome: 'Bege e rosa', a: '#e5d6c4', b: '#d9a091', foto: FOTO('plataforma-bege-rosa') },
    ] },
  ],
};

// Camisas de time (linha padrão da loja). Fotos em img/times, quadradas.
// pedidos: um botão por camisa da foto, [rótulo do botão, como aparece na mensagem do Zap].
// pergunta: o que a loja precisa saber do cliente (padrão: tamanho).
const T = (f) => `img/times/${f}.webp`;
export const TIMES = [
  { nome: 'Seleção Brasileira', sub: 'Frente e costas, com nome e número', tag: 'Seleção', foto: T('brasil-vitor-hugo'), alt: 'Camisa amarela da Seleção Brasileira, frente e costas com nome e número 77',
    pedidos: [['', 'a camisa da Seleção Brasileira com nome e número']], pergunta: 'Nome, número e tamanho: ' },
  { nome: 'Seleção Brasileira', sub: 'Nome e número nas costas', tag: 'Seleção', foto: T('brasil-vilmar'), alt: 'Camisa amarela da Seleção Brasileira, costas com nome e número 77 e frente ao lado',
    pedidos: [['', 'a camisa da Seleção Brasileira com nome e número']], pergunta: 'Nome, número e tamanho: ' },
  { nome: 'Argentina', sub: 'Conjunto camisa e short', tag: 'Seleção', foto: T('argentina-conjunto'), alt: 'Conjunto da Argentina, camisa branca e azul com short azul-marinho',
    pedidos: [['', 'o conjunto da Argentina (camisa e short)']] },
  { nome: 'Flamengo', sub: 'Listrada e preta', tag: 'Clube', foto: T('flamengo'), alt: 'Duas camisas do Flamengo, uma listrada de vermelho e preto e outra toda preta',
    pedidos: [['Listrada', 'a camisa listrada do Flamengo'], ['Preta', 'a camisa preta do Flamengo']] },
  { nome: 'Corinthians', sub: 'Preta e branca', tag: 'Clube', foto: T('corinthians'), alt: 'Duas camisas do Corinthians, uma preta e uma branca',
    pedidos: [['Preta', 'a camisa preta do Corinthians'], ['Branca', 'a camisa branca do Corinthians']] },
  { nome: 'Barcelona', sub: 'Preta, Messi 10', tag: 'Clube', foto: T('barcelona-messi'), alt: 'Camisa preta do Barcelona, frente e costas com Messi 10 em amarelo',
    pedidos: [['', 'a camisa preta do Barcelona (Messi 10)']] },
  { nome: 'Barcelona', sub: 'Retrô listrada, Neymar 11', tag: 'Retrô', foto: T('barcelona-neymar'), alt: 'Camisa retrô listrada do Barcelona, frente e costas com Neymar Jr 11',
    pedidos: [['', 'a camisa retrô do Barcelona (Neymar 11)']] },
  { nome: 'Manchester United', sub: 'Retrô preta, Ronaldo 7', tag: 'Retrô', foto: T('manchester-ronaldo'), alt: 'Camisa retrô preta do Manchester United, frente e costas com Ronaldo 7',
    pedidos: [['', 'a camisa retrô do Manchester United (Ronaldo 7)']] },
  { nome: 'Inter de Milão', sub: 'Retrô branca, Adriano 10', tag: 'Retrô', foto: T('inter-adriano'), alt: 'Camisa retrô branca da Inter de Milão, frente e costas com Adriano 10',
    pedidos: [['', 'a camisa retrô branca da Inter de Milão (Adriano 10)']] },
  { nome: 'Napoli e Inter', sub: 'Celeste e azul com laranja', tag: 'Clube', foto: T('napoli-inter'), alt: 'Camisa celeste do Napoli ao lado da camisa azul-marinho com laranja da Inter de Milão',
    pedidos: [['Napoli', 'a camisa do Napoli'], ['Inter', 'a camisa azul e laranja da Inter de Milão']] },
  { nome: 'Arsenal e Roma', sub: 'Polo marinho e grená', tag: 'Clube', foto: T('arsenal-roma'), alt: 'Polo azul-marinho do Arsenal ao lado da camisa grená e laranja da Roma',
    pedidos: [['Arsenal', 'a polo do Arsenal'], ['Roma', 'a camisa da Roma']] },
  { nome: 'Tottenham e PSG', sub: 'Xadrez preta e vermelha', tag: 'Clube', foto: T('tottenham-psg'), alt: 'Camisa preta quadriculada do Tottenham ao lado da camisa vermelha do PSG',
    pedidos: [['Tottenham', 'a camisa do Tottenham'], ['PSG', 'a camisa vermelha do PSG']] },
];

// Camisas com frase (linha à parte, feita com a frase, o nome e o número do cliente). Fotos em img/frases, 4:5.
const F = (f) => `img/frases/${f}.webp`;
export const FRASES = [
  { nome: 'Fé em Deus', sub: 'Camisa preta com frase, número e nome', tag: 'Camisa', peca: 'uma camisa', foto: F('fe-em-deus'), alt: 'Costas de camisa preta com a frase Fé em Deus, número 10 e nome em branco' },
  { nome: 'Livrai-me do mal amado', sub: 'Conjunto com a frase atrás', tag: 'Conjunto', peca: 'um conjunto', foto: F('livrai-me'), alt: 'Costas de camisa branca com a frase Livrai-me do mal amado, ao lado de um short preto e vermelho' },
  { nome: 'Vida eterna aos nossos inimigos', sub: 'Camisa azul, frase, número e nome', tag: 'Camisa', peca: 'uma camisa', foto: F('vida-eterna'), alt: 'Costas de camisa azul e preta com frase, número 77 e nome em branco' },
  { nome: 'Eu por você, você por mim', sub: 'Par de camisas pra casal', tag: 'Casal', peca: 'um par de camisas de casal', foto: F('casal'), alt: 'Duas camisas azuis e pretas de casal, cada uma com frase, número e nome nas costas' },
  { nome: 'A sorte está comigo', sub: 'Duas camisas pretas, nome e número', tag: 'Camisa', peca: 'uma camisa', foto: F('a-sorte'), alt: 'Costas de duas camisas pretas com frases sobre sorte, número 00 e nome em branco' },
  { nome: 'Nóis tá ciente', sub: 'Conjunto branco e preto, frase e número', tag: 'Conjunto', peca: 'um conjunto', foto: F('nois-ta-ciente'), alt: 'Costas de camisa branca e preta com frase e número 100, ao lado de short branco e preto' },
  { nome: 'A subida é difícil', sub: 'Regata e short, frase nas costas', tag: 'Regata', peca: 'uma regata com short', foto: F('a-subida'), alt: 'Costas de regata vinho com a frase A subida é difícil, ao lado de um short preto' },
  { nome: 'Ninguém viveu minha vida', sub: 'Conjunto preto, frase nas costas', tag: 'Conjunto', peca: 'um conjunto', foto: F('ninguem-viveu'), alt: 'Costas de camisa preta com frase longa em branco, ao lado de um short preto' },
];

// Categorias do scroll horizontal. Para usar foto real, preencha "foto" com o caminho (ex: 'img/kits.jpg').
export const CATEGORIAS = [
  { id: 'kits', tag: 'Mais pedido', titulo: 'Kits', texto: 'Camisa e short combinando. O uniforme do fim de semana.', icone: 'kit', foto: '', cor: '#f1e9da' },
  { id: 'tenis', tag: 'No pé', titulo: 'Tênis', texto: 'Os pares que tão no pé de todo mundo. E os que ainda vão estar.', icone: 'tenis', foto: '', cor: '#efe6e0' },
  { id: 'moletons', tag: 'Noite fria', titulo: 'Moletons', texto: 'Pra noite de Brasília, que esfria sem avisar.', icone: 'moletom', foto: '', cor: '#e6e7e6' },
  { id: 'mantos', tag: 'Camisas de time', titulo: 'Mantos', texto: 'Seleção, clubes e temporada nova. Se quiser, com seu nome e número.', icone: 'manto', foto: '', cor: '#ebe8df' },
  { id: 'fe', tag: 'Fé', titulo: 'Frases', texto: 'Camisas com a Palavra estampada. Fé que se veste.', icone: 'frase', foto: '', cor: '#f3e8d2' },
  { id: 'infantil', tag: 'Pai e filho', titulo: 'Infantil', texto: 'O kit do seu filho igualzinho ao seu.', icone: 'infantil', foto: '', cor: '#e8ebe6' },
];
