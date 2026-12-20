/* Trade da campanha: o que guardar, vender e virar enquanto a liga ainda está na campanha (editado à mão, 2026-12-09).
 * O painel mostra a faixa "Dinheiro agora" a partir do ato de cada item (`desde`); um item fica até ser marcado feito
 * (clique no ✓; guardado no localStorage do painel). `como` = o passo a passo que abre ao clicar no item (2026-12-12). Fontes: Spud The King, "Zero to Hero" e vídeos de farm (legendas
 * automáticas lidas em 2026-12-08), Mattjestic (o primeiro dinheiro vem de spread). Preços são da 0.5 e mudam por liga; o ato em que o exchange abre na 1.0 não foi conferido: [VERIFY 1.0]. */
window.TRADE = [
  { id: 'guardar-a1', desde: 1, tipo: 'guardar',
    t: 'Guarde, não gaste: Uncut Skill Gem extra, runas e moeda rara',
    why: 'no dia 1 quase ninguém chegou ao mercado; o que a campanha garante vende caro quando ele abre (Spud: Uncut Skill Gem do Ato 1 saiu a ~35-40 ex na 0.5). Sem Regal/Exalted em arma até o L16.',
    como: ['Uncut Skill Gem que sobrar depois de cortar as skills da build: não corte, deixe no stash', 'Runas e moeda rara (Regal, Exalted, Chaos) também vão para o stash; use só Transmutation e Augmentation no gear', 'Não gaste Regal nem Exalted em arma antes do L16: a arma troca rápido demais', 'Venda tudo quando o Currency Exchange abrir (item \'Exchange aberto\', Ato 4)'] },
  { id: 'spirit-a2', desde: 2, tipo: 'guardar',
    t: 'Uncut Spirit Gem nível 8: guarde uma para vender',
    why: 'Spud: ~290 ex na 0.5 (quase 1 div), o item mais caro que a campanha garante. Dread Nowhere era a fonte de gems de nível 8.',
    como: ['Corte a Uncut Spirit Gem que a sua build precisa (herald ou aura do guia)', 'Qualquer Uncut Spirit Gem de nível 8 a mais fica no stash, sem cortar', 'Venda no Currency Exchange quando ele abrir: quanto mais cedo na liga, mais cara'] },
  { id: 'exchange-a4', desde: 4, tipo: 'vender',
    t: 'Exchange aberto: venda o que guardou e compre barato em ex',
    why: 'na 0.5 o Currency Exchange abria depois da Whakapanu Island (Ato 4). Venda as gems e runas guardadas; arma e uniques de campanha filtrando preço em ex (Spud: arma por ~2 ex). Palsteron (12/2026, antes da 1.0) também diz Ange, Ato 4. [VERIFY 1.0: onde o exchange abre]',
    como: ['Em Kingsmarch, fale com a Ange e abra o Currency Exchange', 'Em \'I have\' ponha o item guardado (Uncut Gem, runa); em \'I want\' ponha Exalted Orb', 'Aceite a taxa do mercado para vender na hora, ou digite uma taxa melhor e deixe a ordem aberta', 'Com os exalted, compre a arma no site de trade filtrando o preço em exalted (1 a 3 ex)'] },
  { id: 'expedition-a4', desde: 4, tipo: 'guardar',
    t: 'Primeira Expedition grátis: junte os 4 Torn Map Pieces e vá a Plunder\'s Point',
    why: 'Palsteron (12/2026): boa fonte de moeda cedo e o tutorial da Grand Expedition. Peças em Isle of Kin, Kedge Bay, Whakapanu e Shrike. Só com personagem forte e no nível; a rota de rush pula. [VERIFY 1.0]',
    como: ['Pegue um Torn Map Piece em cada zona: Isle of Kin, Kedge Bay, Whakapanu Island e Shrike Island (no Shrike fica no Corpse Nest, caverna com checkpoint)', 'Com as 4 peças, viaje para Plunder\'s Point pelo mapa do Ato 4', 'Faça a Expedition e pegue a moeda; só vale com o personagem forte e no nível da zona'] },
  { id: 'flip-a4', desde: 4, tipo: 'virar',
    t: 'Flip de Spirit Gem: ordem de compra e de venda no exchange',
    why: 'Spud na 0.5: compra ~190, vende ~280 ex, ~100 ex por flip, as ordens enchem enquanto você joga. Conte a taxa de gold do exchange. Preço da liga atual no poe.ninja antes de abrir a ordem.',
    como: ['No Currency Exchange, olhe a Uncut Spirit Gem nos dois sentidos: por quanto compram e por quanto vendem', 'Abra uma ordem de COMPRA: \'I have\' Exalted Orb, \'I want\' Uncut Spirit Gem, com taxa um pouco melhor que a melhor ordem de compra', 'Quando encher, abra a ordem de VENDA da gem um pouco abaixo da melhor ordem de venda', 'O lucro é a diferença menos a taxa de gold; se a diferença for menor que uns 20%, não vale', 'As ordens enchem enquanto você joga: volte à Ange a cada ida à cidade'] },
  { id: 'flip-mapas', desde: 5, tipo: 'virar',
    t: 'Mantenha as ordens de flip rodando e anote a sessão',
    why: 'nos mapas o mesmo flip passa a ser em div (Spud: +0,5 div por flip). Registre a sessão no Farm do Finder (lucro por hora medido).',
    como: ['Mantenha uma ordem de compra e uma de venda sempre abertas no exchange', 'Depois de cada sessão, registre na página Farm do Finder: tempo, custo e receita'] },
];
