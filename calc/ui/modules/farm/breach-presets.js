// Farm · Breach: os farms prontos. `order` são os nós na ordem de pegar: cortar no ponto N dá a árvore de quem tem N pontos. As ordens de
// Gold, Divine Orbs, Collarbone e Catalysts saem de uma busca em todas as combinações do ramo, pela soma de itens a mais; as de equipamento
// partem de árvores publicadas por criadores (`by`) e gastam os pontos do Atlas em itens a mais.
// Só entra como fato o que está no texto do jogo; chance que o jogo não mostra vai em `ask`, para medir.

/** `t`: tradutor; `cost(nome)`: preço de hoje escrito, ou null. */
export const farms = (t, cost) => {
  const at = (name) => cost(name) ?? t('sem preço hoje');
  return [
    { id: 'gold', w: 'Currency', name: 'Gold', order: [21000, 61017, 26600, 34789, 42866, 16590, 2149, 42016, 50063, 21001, 6671, 4903, 62720, 3273, 8504, 22634, 20878, 15542, 37729],
      goal: t('Todo Lavish Wombgift vira Gold.'),
      why: [t('1 a 3: Overgrown Greed.'), t('4 a 14: só Additional Item Chance. Com 14 pontos são sempre 3 itens a mais.'), t('15: Wild Growth. 17: Rebirth, que às vezes não gasta Hiveblood.')],
      pro: [t('Não precisa vender nada.'), t('Com 15 pontos, nenhuma outra combinação com Overgrown Greed e Wild Growth dá mais itens.')],
      con: [t('Com Overgrown Greed, nenhuma Currency sai.')],
      ask: [t('Quanto Gold sai de cada Wombgift, e se um nível menor, que gasta menos Hiveblood, rende mais.')] },
    { id: 'rares', w: 'Currency', name: 'Collarbone', order: [21000, 61017, 34789, 42866, 56902, 30203, 16590, 2149, 42016, 50063, 21001, 6671, 4903, 62720, 3273, 22634, 20878, 15542, 37729],
      goal: t('Muitos itens por nascimento, cada um com 2% de chance de ser Altered Collarbone.'),
      why: [t('5 e 6: Curse of the Abyss e Crystallised Form, 2% cada.'), t('O resto é Additional Item Chance: 3 itens a mais com 15 pontos.'), t('Hoje: Altered Collarbone {0}, Essence of the Breach {1}.', at('Altered Collarbone'), at('Essence of the Breach'))],
      pro: [t('As duas chances estão escritas no jogo.'), t('Currency comum continua saindo.')],
      con: [t('Lucro irregular: 2% pode demorar muito a cair.')], ask: [t('O valor da Currency comum que sai junto.')] },
    { id: 'divine', w: 'Currency', name: 'Divine Orbs', order: [21000, 61017, 34789, 42866, 16590, 2149, 50063, 21001, 6671, 4903, 62720, 3273, 22634, 37369, 36855, 42016, 15542, 37729, 20878, 26554, 8685],
      goal: t('Mais itens e mais chance de Divine Orb.'),
      why: [t('1 a 13: Additional Item Chance no caminho.'), t('14 e 15: a chance de Divine Orb sobe 150%.'), t('20 e 21: o mesmo para Orb of Annulment, a {0} hoje.', at('Orb of Annulment'))],
      pro: [t('Tudo o que sai se vende no Currency Exchange.')], con: [t('Subir 150% uma chance pequena ainda dá uma chance pequena.')],
      ask: [t('A chance de base do Divine Orb: o jogo não mostra.')] },
    { id: 'catalysts', w: 'Currency', name: 'Catalysts', opts: 'cheap', order: [21000, 8280, 49971, 64886, 22854, 22316, 26189, 34992, 23188, 59271, 45210, 51219, 62365, 50063, 21001, 38137, 43407, 59626, 6671, 4903, 62720, 3273],
      goal: t('Só Catalysts, vários por nascimento.'),
      why: [t('1 a 6: Complete Refinement, que só deixa nascer Catalyst.'), t('7 a 13: cópias do mesmo Catalyst e de outros tipos.'), t('16 a 18: desligam os Catalysts mais baratos de hoje.')],
      pro: [t('O mais regular dos farms de Currency, segundo o Exiles Base.'), t('Vende em lote no Currency Exchange.')], con: [t('Nenhuma outra Currency sai.'), t('Os baratos mudam: confira as três opções antes de cada leva.')],
      ask: [t('Quais Catalysts saem mais.')], by: 'Path of Evening', own: t('A dele troca parte da quantidade por Jewel Catalysts.') },
    { id: 'amulets', w: 'Amulets', name: 'Amulets', opts: { 7811: 28225, 9875: 21528, 12330: 34827, 12401: 6676 }, order: [8289, 50934, 9875, 24503, 7811, 12330, 47679, 5485, 19732, 12401, 32630, 17897, 13059, 18620, 22497, 45356, 16419, 17630, 26595, 53271, 62622, 2382],
      goal: t('Achar um Absent Amulet, base rara.'),
      why: [t('3, 5 e 6: tiram bases comuns.'), t('13 e 15: 10% de Lament, Portent ou Absent, e o Absent fica mais provável.'), t('8, 12 e 14: gastam menos Hiveblood.')],
      pro: [t('As chances das bases raras estão escritas no jogo.')], con: [t('Precisa achar comprador para cada amuleto.'), t('Amulet gasta mais Hiveblood que Currency no nível alto.')],
      ask: [t('O preço do Absent Amulet: não está no poe.ninja, veja no trade.')], by: 'KallTorak' },
    { id: 'ring-minion', w: 'Rings', name: 'Rings · Minion', order: [64869, 27815, 56198, 7193, 52005, 18694, 53276, 41099, 39388, 49827, 18569, 7883],
      goal: t('Breach Rings com dois mods de Minion.'),
      why: [t('3 e 7: 10% de Breach Ring, e 5% desses nascem Refined.'), t('9: sempre dois mods de Minion.'), t('8 e 10: rolls melhores e nível mínimo dos mods.')],
      pro: [t('Os dois mods de Minion são garantidos.')], con: [t('Só paga quando os mods certos caem juntos.')], ask: [t('Quantos anéis em cada dez vendem.')], by: 'The Cartographer' },
    { id: 'ring-caster', w: 'Rings', name: 'Rings · Caster', opts: { 19095: 5442 }, order: [64869, 38276, 56198, 18569, 19095, 10176, 19440, 54771, 58137, 12716, 7883, 10469],
      goal: t('Anéis com dois mods de Caster.'),
      why: [t('10: sempre dois mods de Caster.'), t('8 e 9: nível mínimo e rolls melhores.'), t('3 e 5: chance de Breach Ring e de Mnemonic Ring.')],
      pro: [t('Os dois mods de Caster são garantidos.')], con: [t('Só paga quando os mods certos caem juntos.')], ask: [t('Quantos anéis em cada dez vendem.')], by: 'Path of Evening' },
    { id: 'belts', w: 'Belts', name: 'Belts', order: [9827, 21219, 18466, 54034, 44601, 695, 20578, 5985, 15128, 15635, 8977, 12075],
      goal: t('Cintos com mod de Minion garantido.'),
      why: [t('4: sempre um mod de Minion.'), t('5, 8, 9 e 10: nível mínimo e rolls melhores.'), t('3, 6 e 7: mais cintos por nascimento.')],
      pro: [t('Mais cintos por Wombgift que a versão de dois mods.')], con: [t('Mercado só de builds de Minion.')], ask: [t('Quantos cintos em cada dez vendem.')], by: 'The Cartographer' },
  ];
};
/** Passiva do Atlas que dá mais pontos ao ramo; o caminho até ela já passa por Diverse Control. */
export const BOOST = { Currency: 29245, Amulets: 53248, Rings: 21252, Belts: 21252 };
/** Nome da opção como o poe.ninja escreve: "Chaos Orbs" -> "Chaos Orb". */
export const single = (name) => name.replace(/s$/, '');
