/* Trade da campanha: o que guardar, vender e virar enquanto a liga ainda está na campanha (editado à mão, 2026-12-09).
 * O painel mostra a faixa "Dinheiro agora" a partir do ato de cada item (`desde`); um item fica até ser marcado feito
 * (clique; guardado no localStorage do painel). Fontes: Spud The King, "Zero to Hero" e vídeos de farm (legendas
 * automáticas lidas em 2026-12-08), Mattjestic (o primeiro dinheiro vem de spread). Preços são da 0.5 e mudam por liga; o ato em que o exchange abre na 1.0 não foi conferido: [VERIFY 1.0]. */
window.TRADE = [
  { id: 'guardar-a1', desde: 1, tipo: 'guardar',
    t: 'Guarde, não gaste: Uncut Skill Gem extra, runas e moeda rara',
    why: 'no dia 1 quase ninguém chegou ao mercado; o que a campanha garante vende caro quando ele abre (Spud: Uncut Skill Gem do Ato 1 saiu a ~35-40 ex na 0.5). Sem Regal/Exalted em arma até o L16.' },
  { id: 'spirit-a2', desde: 2, tipo: 'guardar',
    t: 'Uncut Spirit Gem nível 8: guarde uma para vender',
    why: 'Spud: ~290 ex na 0.5 (quase 1 div), o item mais caro que a campanha garante. Dread Nowhere era a fonte de gems de nível 8.' },
  { id: 'exchange-a4', desde: 4, tipo: 'vender',
    t: 'Exchange aberto: venda o que guardou e compre barato em ex',
    why: 'na 0.5 o Currency Exchange abria depois da Whakapanu Island (Ato 4). Venda as gems e runas guardadas; arma e uniques de campanha filtrando preço em ex (Spud: arma por ~2 ex). [VERIFY 1.0: onde o exchange abre]' },
  { id: 'flip-a4', desde: 4, tipo: 'virar',
    t: 'Flip de Spirit Gem: ordem de compra e de venda no exchange',
    why: 'Spud na 0.5: compra ~190, vende ~280 ex, ~100 ex por flip, as ordens enchem enquanto você joga. Conte a taxa de gold do exchange. Preço da liga atual no poe.ninja antes de abrir a ordem.' },
  { id: 'flip-mapas', desde: 5, tipo: 'virar',
    t: 'Mantenha as ordens de flip rodando e anote a sessão',
    why: 'nos mapas o mesmo flip passa a ser em div (Spud: +0,5 div por flip). Registre a sessão no Farm do Finder (lucro por hora medido).' },
];
