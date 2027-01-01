// Exemplos históricos. Os valores citados são relatos das fontes, nunca cotações da Ange.
const example = (name, from, to, author, video, seconds, evidence, note, extra) =>
  ({ name, from, to, author, video, seconds, evidence, note, extra });

export const examples = [
  example("Omen of Whittling", 'ex', 'div', 'EponickPoE', '6cgKSVaRrjo', 17,
    ['Simulação', 'Simulation'],
    ["O autor calcula quanto renderia trocar Divine por Exalted e voltar a Divine pelo presságio. Faltou capital para testar o lote.",
     "The author models buying the omen with Exalted after exchanging Divine, then selling it for Divine. There was not enough capital to test the lot."]),
  example("Omen of Sinistral Annulment", 'ex', 'div', 'bearbn', 'LkaAjIIEiZM', 99,
    ['Estratégia', 'Strategy'],
    ["O autor recomenda comprar em lote. Confira o estoque em Divine antes de comprometer os Exalted.",
     "The author recommends buying in bulk. Check the available Divine buy orders before committing your Exalted."]),
  example("Fracturing Orb", 'chaos', 'div', 'Nex', '-KpJ5OhabLI', 1939,
    ['Revenda relatada', 'Reported sale'],
    ["Nex comprou por 19 Chaos e relata a venda por 7 Divine depois de uma tentativa sem comprador a 40 Chaos. O vídeo antecede a versão 1.0.",
     "Nex bought for 19 Chaos and reports selling for 7 Divine after finding no buyer at 40 Chaos. The video predates version 1.0."]),
  example("Ancient Rib", 'ex', 'div', 'Wenshi', '8egGgUUXRkg', 33,
    ['Comparação', 'Comparison'],
    ["Wenshi compara o custo em Exalted com a cotação em Divine. A comparação depende também do câmbio entre as duas moedas.",
     "Wenshi compares the Exalted cost with the Divine quote. Check the exchange rate between the two currencies as well."]),
  example("Ancient Collarbone", 'ex', 'div', 'bearbn', 'LkaAjIIEiZM', 73,
    ['Estratégia', 'Strategy'],
    ["O autor alerta que outros compradores podem superar rapidamente sua oferta de Exalted.",
     "The author warns that other buyers may quickly outbid your Exalted offer."]),
  example("Soul Core of Jiquani", 'ex', 'chaos', 'hungry_boots', 'mISyjMulAzg', 110,
    ['Ordens em tela', 'Orders shown'],
    ["A compra em Exalted e a oferta em Chaos aparecem na Alva. O vídeo não confirma a venda final desse núcleo.",
     "Alva shows the Exalted purchase and the Chaos listing. The video does not confirm the final sale."]),
  example("Soul Core of Azcapa", 'ex', 'div', 'Wenshi', 'hGh-bkyFBMU', null,
    ['Descrição do vídeo', 'Video description'],
    ["A descrição do guia da Alva indica a rota. Confira no jogo se há compradores em Divine para o seu lote.",
     "The Alva guide lists this route in the description. Check for Divine buyers for your full lot in game."]),
  example("Neural Catalyst", 'ex', 'div', 'bearbn', 'J7vyCPwjKFs', null,
    ['Descrição do vídeo', 'Video description'],
    ["O autor cita essa troca. Confirme quantos catalisadores os compradores pedem por Divine antes de comprar.",
     "The author mentions this trade. Check how many catalysts buyers want per Divine before buying."]),
  example("Omen of Sinistral Exaltation", 'ex', 'div', 'bearbn', 'J7vyCPwjKFs', null,
    ['Descrição do vídeo', 'Video description'],
    ["A rota consta na descrição. Confira a oferta da variante Sinistral e o preço de saída antes de negociar.",
     "The description lists this route. Check supply for the Sinistral variant and the resale price before trading."]),
  example("Soul Core of Tacati", 'ex', 'chaos', 'hungry_boots', 'mISyjMulAzg', 60,
    ['Ordens em tela', 'Orders shown'],
    ["Na Alva, o autor compra dois núcleos por 182 Exalted e pede 11 Chaos pelo par. O retorno em Exalted depende do câmbio.",
     "At Alva, the author buys two cores for 182 Exalted and asks for 11 Chaos for both. The return in Exalted depends on the exchange rate."]),
  example("Gemcutter's Prism", 'ex', 'chaos', 'Chiyoko', 'C_IOUIRO2nw', 305,
    ['Saída simulada', 'Simulated sale'],
    ["A revenda aconteceu em Exalted. Chiyoko também cotou 99 prismas por 11 Chaos, sem executar essa alternativa.",
     "The actual resale was in Exalted. Chiyoko also checked a quote of 99 prisms for 11 Chaos without completing that trade."],
    { label: ['Compra · 2:47', 'Purchase · 2:47'], href: 'https://www.youtube.com/watch?v=C_IOUIRO2nw&t=167s' }),
  example("Omen of the Ancients", 'ex', 'div', 'bearbn', 'LkaAjIIEiZM', 48,
    ['Estratégia', 'Strategy'],
    ["O autor compara receber Exalted ou Divine na revenda. Compare as duas saídas para o mesmo lote.",
     "The author compares selling for Exalted or Divine. Compare the two outcomes for the same quantity."]),
  example("Hedgewitch Assandra's Rune of Wisdom", 'ann', 'div', 'Wenshi', '8egGgUUXRkg', 110,
    ['Conferência manual', 'Manual check'],
    ["Wenshi simula a compra em Orb of Annulment. O leitor só compara Exalted, Chaos e Divine. Confira a entrada na Ange.",
     "Wenshi models paying with Orb of Annulment. The reader only compares Exalted, Chaos and Divine. Check the buy side at Ange."]),
  example("Uncut Skill Gem (Level 5)", 'ex', 'chaos', 'XTheFarmerX', 'JCb7piBSUyI', 567,
    ['Conferência manual', 'Manual check'],
    ["O leitor agrupa os níveis. Confirme o nível 5 nas duas ordens. O vídeo mostra os dois pares sem confirmar todas as vendas.",
     "The reader groups levels. Check for level 5 on both orders. The video shows both pairs without confirming every sale."]),
  example("Greater Essence of the Body", 'ex', 'div', 'sirgog', 'h9b25kPm3sQ', 1112,
    ['Venda parcial', 'Partial sale'],
    ["O guia mostra 82 de 123 essências vendidas por 2 Divine. A compra em Exalted é outro exemplo. Falta o custo do lote vendido para calcular o lucro.",
     "The guide shows 82 of 123 essences sold for 2 Divine. The Exalted purchase is a separate example. The cost of the sold lot is unknown, so profit cannot be calculated."],
    { label: ['Guia escrito ↗', 'Written guide ↗'], href: 'https://mobalytics.gg/poe-2/guides/currency-flipping' }),
];

export const currencyNames = { ex: 'Exalted', chaos: 'Chaos', div: 'Divine', ann: 'Annulment' };
const fold = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '');

// A série diária inclui também os itens que o leitor não sabe distinguir.
export function historicalRows(info) {
  const daily = new Map((info.items || []).map(i => [i.name, i.vol]));
  return examples.map(e => {
    const { name, author, from, to, video, seconds } = e;
    const series = daily.get(name)?.slice(-7) || [];
    const last = series.at(-1);
    const volume = Number.isFinite(last) && last >= 0 ? last : null;
    const href = 'https://www.youtube.com/watch?v=' + video + (seconds == null ? '' : '&t=' + seconds + 's');
    const terms = fold([name, author, currencyNames[from], currencyNames[to]].join(' '));
    return { ...e, href, series, volume, terms };
  });
}

export function filterExamples(rows, { search = '', from, to, sort = 'desc' } = {}) {
  const words = fold(search.trim()).split(/\s+/);
  return rows.filter(r => (!from || r.from === from) && (!to || r.to === to) &&
    words.every(word => r.terms.includes(word))).sort((a, b) => {
    if (sort === 'name') return a.name.localeCompare(b.name, 'en');
    if (a.volume == null || b.volume == null) return Number(a.volume == null) - Number(b.volume == null);
    return sort === 'asc' ? a.volume - b.volume : b.volume - a.volume;
  });
}

export function manualReason({ name, from, to }, catalog) {
  if (from === 'ann' || to === 'ann') return 'currency';
  if (/\(Level /i.test(name)) return 'level';
  if (!catalog.includes(name)) return 'catalog';
  return '';
}
