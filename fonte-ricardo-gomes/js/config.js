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

// Modelos do personalizador: camisas lisas, como as que a loja personaliza.
// Fotos em img/camisas (frente e costas, fundo transparente). tinta: cor da estampa que vem de padrão.
// Ordem: claras primeiro, escuras no fim, preto por último.
const CAM = (id) => ({ front: `img/camisas/${id}-front.webp`, back: `img/camisas/${id}-back.webp` });
export const TINTAS = [
  { id: 'branco', nome: 'Branco', cor: '#fbfaf6', swatch: '#fbfaf6' },
  { id: 'preto', nome: 'Preto', cor: '#141414', swatch: '#141414' },
  { id: 'dourado', nome: 'Dourado', cor: '#c9a24f', gold: true, swatch: 'linear-gradient(135deg, #f3dc9a, #c9993d 50%, #9a6e22)' },
  { id: 'verde', nome: 'Verde', cor: '#0e6b36', swatch: '#0e6b36' },
];
export const MODELOS = [
  { id: 'branco', nome: 'Branco', ...CAM('branco'), tinta: 'preto', swatch: '#ece9e2' },
  { id: 'amarelo', nome: 'Amarelo', ...CAM('canarinho'), tinta: 'verde', swatch: '#f5cf10' },
  { id: 'marinho', nome: 'Azul marinho', ...CAM('marinho'), tinta: 'branco', swatch: '#1b2654' },
  { id: 'vinho', nome: 'Vinho', ...CAM('vinho'), tinta: 'preto', swatch: '#68182f' },
  { id: 'preto', nome: 'Preto', ...CAM('preto'), tinta: 'branco', swatch: '#18181b' },
];

// Vitrine: produtos reais da loja (fotos do Instagram em img/produtos).
// Pra adicionar: salve a foto quadrada em img/produtos e acrescente uma cor ou um produto aqui.
// A ordem das cores é a ordem dos botões. Regra da vitrine: claras primeiro, escuras no fim e preto sempre
// por último (azuis do claro pro escuro, cores fortes no meio). Cada cor e o seu inverso ficam lado a lado.
const FOTO = (f) => `img/produtos/${f}.webp`;
export const VITRINE = {
  destaque: { foto: 'img/produtos/vitrine-brasil.webp', titulo: 'Na vitrine', texto: 'Camisa do Brasil, boné e TN. Montou o kit inteiro? Aqui na Fonte.' },
  produtos: [
    { id: 'conjunto-dry', nome: 'Conjunto Dry', cat: 'Kits', tag: 'Nike', medida: 'tamanho', cores: [
      { nome: 'Branco e preto', a: '#f4f4f4', b: '#151515', foto: FOTO('dry-branco') },
      { nome: 'Preto e branco', a: '#151515', b: '#f4f4f4', foto: FOTO('dry-preto') },
      { nome: 'Areia e preto', a: '#d9b48f', b: '#151515', foto: FOTO('dry-areia') },
      { nome: 'Preto e areia', a: '#151515', b: '#d9b48f', foto: FOTO('dry-preto-areia') },
      { nome: 'Celeste e azul marinho', a: '#6fb2e8', b: '#1b2a55', foto: FOTO('dry-celeste') },
      { nome: 'Azul marinho e celeste', a: '#1b2a55', b: '#6fb2e8', foto: FOTO('dry-marinho') },
      { nome: 'Vermelho e preto', a: '#d9262e', b: '#151515', foto: FOTO('dry-vermelho') },
      { nome: 'Preto e vermelho', a: '#151515', b: '#d9262e', foto: FOTO('dry-preto-vermelho') },
    ] },
    { id: 'conjunto-piquet', nome: 'Conjunto Piquet', cat: 'Kits', tag: 'Lacoste', medida: 'tamanho', cores: [
      { nome: 'Creme', a: '#f3eed2', b: '#1d2b4f', foto: FOTO('piquet-creme') },
      { nome: 'Celeste', a: '#6db3ea', b: '#ffffff', foto: FOTO('piquet-celeste') },
      { nome: 'Marinho', a: '#1d2b5c', b: '#ffffff', foto: FOTO('piquet-marinho') },
      { nome: 'Preto', a: '#151515', b: '#8cc4ef', foto: FOTO('piquet-preto') },
    ] },
    { id: 'conjunto-grafite', nome: 'Conjunto Grafite', cat: 'Kits', tag: 'Syna', medida: 'tamanho', cores: [
      { nome: 'Preto e cinza', a: '#151515', b: '#7d8a90', foto: FOTO('grafite-cinza') },
      { nome: 'Preto e turquesa', a: '#151515', b: '#2fb4cf', foto: FOTO('grafite-turquesa') },
      { nome: 'Preto e verde', a: '#151515', b: '#39d63a', foto: FOTO('grafite-verde') },
      { nome: 'Preto e laranja', a: '#151515', b: '#f28a1e', foto: FOTO('grafite-laranja') },
    ] },
    { id: 'conjunto-polo', nome: 'Conjunto Polo', cat: 'Kits', tag: 'Nike', medida: 'tamanho', cores: [
      { nome: 'Branco e preto', a: '#f4f4f4', b: '#151515', foto: FOTO('polo-branco') },
      { nome: 'Azul e preto', a: '#4f9be0', b: '#151515', foto: FOTO('polo-azul') },
      { nome: 'Vermelho e branco', a: '#d9262e', b: '#f4f4f4', foto: FOTO('polo-vermelho') },
      { nome: 'Preto e branco', a: '#151515', b: '#f4f4f4', foto: FOTO('polo-preto') },
    ] },
    { id: 'tenis-tn', nome: 'Tênis TN', cat: 'Tênis', tag: 'Nike', medida: 'número', cores: [
      { nome: 'Branco e dourado', a: '#f4f4f4', b: '#c79a2a', foto: FOTO('tn-dourado') },
      { nome: 'Branco e azul', a: '#f4f4f4', b: '#2a48c9', foto: FOTO('tn-branco-azul') },
      { nome: 'Azul degradê', a: '#7ea8ef', b: '#1f44c6', foto: FOTO('tn-azul') },
      { nome: 'Azul royal', a: '#2246c9', b: '#151515', foto: FOTO('tn-royal') },
      { nome: 'Preto e azul', a: '#151515', b: '#2fa6e0', foto: FOTO('tn-azul-preto') },
      { nome: 'Preto e vermelho', a: '#151515', b: '#e8402a', foto: FOTO('tn-vermelho') },
      { nome: 'Preto total', a: '#151515', b: '#9aa3ab', foto: FOTO('tn-preto') },
    ] },
    { id: 'tenis-wave', nome: 'Tênis Mizuno', cat: 'Tênis', tag: 'Wave', medida: 'número', cores: [
      { nome: 'Bege', a: '#e9dcc0', b: '#b9a98a', foto: FOTO('mizuno-bege') },
      { nome: 'Roxo', a: '#a98be0', b: '#d9d4e6', foto: FOTO('mizuno-roxo') },
      { nome: 'Azul e roxo', a: '#5b6595', b: '#a94fc4', foto: FOTO('mizuno-azul-roxo') },
      { nome: 'Preto e branco', a: '#151515', b: '#f4f4f4', foto: FOTO('mizuno-preto-branco') },
      { nome: 'Preto e dourado', a: '#151515', b: '#c9a24a', foto: FOTO('wave-preto-dourado') },
      { nome: 'Preto e cinza', a: '#151515', b: '#8a9097', foto: FOTO('mizuno-preto-cinza') },
      { nome: 'Preto total', a: '#151515', b: '#3a3a3d', foto: FOTO('mizuno-preto-total') },
    ] },
    { id: 'tenis-plataforma', nome: 'Tênis Plataforma', cat: 'Tênis', tag: 'Nike', medida: 'número', cores: [
      { nome: 'Preto e branco', a: '#151515', b: '#f4f4f4', foto: FOTO('plataforma-preto') },
      { nome: 'Branco total', a: '#f6f6f4', b: '#d9d9d6', foto: FOTO('plataforma-branco') },
      { nome: 'Azul claro', a: '#9db9e6', b: '#f4f1ea', foto: FOTO('plataforma-azul') },
      { nome: 'Azul marinho', a: '#1f3a78', b: '#f4f4f4', foto: FOTO('plataforma-marinho') },
      { nome: 'Bege e dourado', a: '#e3d3bd', b: '#c9a24a', foto: FOTO('plataforma-bege-dourado') },
      { nome: 'Bege e rosa', a: '#e5d6c4', b: '#d9a091', foto: FOTO('plataforma-bege-rosa') },
    ] },
  ],
};

// Camisas de time (linha padrão da loja, sem nome e número do cliente). Fotos em img/times, quadradas.
// pedidos: um botão por camisa da foto, [rótulo do botão, como aparece na mensagem do Zap].
// pergunta: o que a loja precisa saber do cliente (padrão: tamanho).
const T = (f) => `img/times/${f}.webp`;
export const TIMES = [
  { nome: 'Argentina', sub: 'Conjunto camisa e short', tag: 'Seleção', foto: T('argentina-conjunto'), alt: 'Conjunto da Argentina, camisa branca e azul com short azul-marinho',
    pedidos: [['', 'o conjunto da Argentina (camisa e short)']] },
  { nome: 'Noruega', sub: 'Kit preto, camisa e short', tag: 'Seleção', foto: T('noruega-kit'), alt: 'Camisa preta da Noruega com short preto',
    pedidos: [['', 'o kit preto da Noruega (camisa e short)']] },
  { nome: 'Flamengo', sub: 'Listrada e preta', tag: 'Clube', foto: T('flamengo'), alt: 'Duas camisas do Flamengo, uma listrada de vermelho e preto e outra toda preta',
    pedidos: [['Listrada', 'a camisa listrada do Flamengo'], ['Preta', 'a camisa preta do Flamengo']] },
  { nome: 'Corinthians', sub: 'Preta e branca', tag: 'Clube', foto: T('corinthians'), alt: 'Duas camisas do Corinthians, uma preta e uma branca',
    pedidos: [['Preta', 'a camisa preta do Corinthians'], ['Branca', 'a camisa branca do Corinthians']] },
  { nome: 'Corinthians', sub: 'Kit listrado, camisa e short', tag: 'Clube', foto: T('corinthians-kit'), alt: 'Camisa listrada de preto e branco do Corinthians com short preto',
    pedidos: [['', 'o kit listrado do Corinthians (camisa e short)']] },
  { nome: 'Barcelona', sub: 'Preta, Messi 10', tag: 'Clube', foto: T('barcelona-messi'), alt: 'Camisa preta do Barcelona, frente e costas com Messi 10 em amarelo',
    pedidos: [['', 'a camisa preta do Barcelona (Messi 10)']] },
  { nome: 'Barcelona', sub: 'Retrô listrada, Neymar 11', tag: 'Retrô', foto: T('barcelona-neymar'), alt: 'Camisa retrô listrada do Barcelona, frente e costas com Neymar Jr 11',
    pedidos: [['', 'a camisa retrô do Barcelona (Neymar 11)']] },
  { nome: 'Barcelona', sub: 'Retrô dourada, Ronaldinho 10', tag: 'Retrô', foto: T('barcelona-ronaldinho'), alt: 'Camisa retrô dourada do Barcelona, frente e costas com Ronaldinho 10',
    pedidos: [['', 'a camisa retrô dourada do Barcelona (Ronaldinho 10)']] },
  { nome: 'Manchester United', sub: 'Retrô preta, Ronaldo 7', tag: 'Retrô', foto: T('manchester-ronaldo'), alt: 'Camisa retrô preta do Manchester United, frente e costas com Ronaldo 7',
    pedidos: [['', 'a camisa retrô do Manchester United (Ronaldo 7)']] },
  { nome: 'Inter de Milão', sub: 'Retrô branca, Adriano 10', tag: 'Retrô', foto: T('inter-adriano'), alt: 'Camisa retrô branca da Inter de Milão, frente e costas com Adriano 10',
    pedidos: [['', 'a camisa retrô branca da Inter de Milão (Adriano 10)']] },
  { nome: 'Milan', sub: 'Terceira dourada, Kaká 22', tag: 'Retrô', foto: T('milan-kaka'), alt: 'Camisa dourada do Milan, frente e costas com Kaká 22',
    pedidos: [['', 'a camisa dourada do Milan (Kaká 22)']] },
  { nome: 'Fiorentina', sub: 'Retrô branca, Batistuta 9', tag: 'Retrô', foto: T('fiorentina-batistuta'), alt: 'Camisa retrô branca e roxa da Fiorentina, frente e costas com Batistuta 9',
    pedidos: [['', 'a camisa retrô branca da Fiorentina (Batistuta 9)']] },
  { nome: 'Napoli e Inter', sub: 'Celeste e azul com laranja', tag: 'Clube', foto: T('napoli-inter'), alt: 'Camisa celeste do Napoli ao lado da camisa azul-marinho com laranja da Inter de Milão',
    pedidos: [['Napoli', 'a camisa do Napoli'], ['Inter', 'a camisa azul e laranja da Inter de Milão']] },
  { nome: 'Arsenal e Roma', sub: 'Polo marinho e grená', tag: 'Clube', foto: T('arsenal-roma'), alt: 'Polo azul-marinho do Arsenal ao lado da camisa grená e laranja da Roma',
    pedidos: [['Arsenal', 'a polo do Arsenal'], ['Roma', 'a camisa da Roma']] },
  { nome: 'Tottenham e PSG', sub: 'Xadrez preta e vermelha', tag: 'Clube', foto: T('tottenham-psg'), alt: 'Camisa preta quadriculada do Tottenham ao lado da camisa vermelha do PSG',
    pedidos: [['Tottenham', 'a camisa do Tottenham'], ['PSG', 'a camisa vermelha do PSG']] },
  { nome: 'Tottenham', sub: 'Branca, com short', tag: 'Clube', foto: T('tottenham-kit'), alt: 'Camisa branca do Tottenham com short preto',
    pedidos: [['', 'o kit branco do Tottenham (camisa e short)']] },
  { nome: 'PSG', sub: 'Branca, com short', tag: 'Clube', foto: T('psg-kit'), alt: 'Camisa branca do PSG com faixa vermelha e azul e short preto',
    pedidos: [['', 'o kit branco do PSG (camisa e short)']] },
  { nome: 'PSG e Milan', sub: 'Azul e vermelha, e branca', tag: 'Clube', foto: T('psg-milan'), alt: 'Camisa azul e vermelha do PSG ao lado da camisa branca do Milan',
    pedidos: [['PSG', 'a camisa azul e vermelha do PSG'], ['Milan', 'a camisa branca do Milan']] },
];

// Camisas personalizadas (linha à parte, separada dos times): frase, nome e número do cliente.
// Sem título nos cards, só a foto. Fotos em img/personalizadas, 4:5. peca: como a peça entra na mensagem do Zap.
const P = (f) => `img/personalizadas/${f}.webp`;
export const PERSONALIZADAS = [
  { foto: P('fe-em-deus'), peca: 'uma camisa personalizada', alt: 'Costas de camisa preta personalizada com frase, número 10 e nome em branco' },
  { foto: P('brasil-vitor-hugo'), peca: 'uma camisa da Seleção personalizada com nome e número', alt: 'Camisa amarela da Seleção Brasileira personalizada com nome e número 77, frente e costas' },
  { foto: P('vida-eterna'), peca: 'uma camisa personalizada', alt: 'Costas de camisa azul e preta personalizada com frase, número 77 e nome em branco' },
  { foto: P('casal'), peca: 'um par de camisas personalizadas pra casal', alt: 'Duas camisas azuis e pretas personalizadas pra casal, cada uma com frase, número e nome nas costas' },
  { foto: P('livrai-me'), peca: 'um conjunto personalizado', alt: 'Costas de camisa branca personalizada com frase, ao lado de um short preto e vermelho' },
  { foto: P('brasil-vilmar'), peca: 'uma camisa da Seleção personalizada com nome e número', alt: 'Camisa amarela da Seleção Brasileira com nome e número 77 nas costas e a frente ao lado' },
  { foto: P('a-sorte'), peca: 'uma camisa personalizada', alt: 'Costas de duas camisas pretas personalizadas com frase, número 00 e nome em branco' },
  { foto: P('nois-ta-ciente'), peca: 'um conjunto personalizado', alt: 'Costas de camisa branca e preta personalizada com frase e número 100, ao lado de short branco e preto' },
  { foto: P('a-subida'), peca: 'uma regata personalizada com short', alt: 'Costas de regata vinho personalizada com frase, ao lado de um short preto' },
  { foto: P('ninguem-viveu'), peca: 'um conjunto personalizado', alt: 'Costas de camisa preta personalizada com frase longa em branco, ao lado de um short preto' },
];

// Categorias do scroll horizontal. Para usar foto real, preencha "foto" com o caminho (ex: 'img/kits.jpg').
export const CATEGORIAS = [
  { id: 'kits', tag: 'Mais pedido', titulo: 'Kits', texto: 'Camisa e short combinando. O uniforme do fim de semana.', icone: 'kit', foto: '', cor: '#f1e9da' },
  { id: 'tenis', tag: 'No pé', titulo: 'Tênis', texto: 'Os pares que tão no pé de todo mundo. E os que ainda vão estar.', icone: 'tenis', foto: '', cor: '#efe6e0' },
  { id: 'moletons', tag: 'Noite fria', titulo: 'Moletons', texto: 'Pra noite de Brasília, que esfria sem avisar.', icone: 'moletom', foto: '', cor: '#e6e7e6' },
  { id: 'mantos', tag: 'Camisas de time', titulo: 'Mantos', texto: 'Seleção, clubes e temporada nova. Se quiser, com seu nome e número.', icone: 'manto', foto: '', cor: '#ebe8df' },
  { id: 'fe', tag: 'Sob medida', titulo: 'Personalizadas', texto: 'Frase, nome e número do seu jeito.', icone: 'frase', foto: '', cor: '#f3e8d2' },
  { id: 'infantil', tag: 'Pai e filho', titulo: 'Infantil', texto: 'O kit do seu filho igualzinho ao seu.', icone: 'infantil', foto: '', cor: '#e8ebe6' },
];
