/* Marcos da bússola por zona (editado à mão). Fonte: as dicas de layout já compiladas em tools/rota/*.json
 * (Campaign Codex, Mobalytics, Maxroll, poe2wiki; datas em route.js -> sources). NADA aqui foi conferido no jogo.
 * Cada zona é uma lista ORDENADA de marcos: d = direção, t = o que fazer / o que procurar (curto: cabe numa linha).
 * Direções: N NE E SE S SW W NW = seta na tela (a câmera do jogo é fixa: norte = para cima);
 *   OPP = lado oposto à entrada · FWD = em frente / linha reta · WALL = cole numa parede e siga ·
 *   LR = esquerda ou direita · LOOP = dê a volta / corra a borda · FIND = procurar, sem padrão ·
 *   HERE = interagir / pegar · WP = waypoint · BOSS = chefe.
 * Frase que só descreve o layout não é marco: vai em NAV_NOTE, no fim do arquivo.
 * O overlay lembra em que marco você parou em cada zona (voltar da cidade não zera). */
window.NAV = {
  // ---------------- Ato 1 ----------------
  G1_1: [
    { d: 'HERE', t: 'Arma no zumbi e gem no baú grande' },
    { d: 'FWD', t: 'Corra sem limpar até o Bloated Miller' },
    { d: 'BOSS', t: 'Bloated Miller: vida cheia antes do slam' }
  ],
  G1_2: [
    { d: 'WP', t: 'Pegue o waypoint' },
    { d: 'LR', t: 'Mud Burrow e campsite: à esquerda/direita do início' },
    { d: 'HERE', t: 'Abandoned Stash no campsite (oposto ao Mud Burrow)' },
    { d: 'N', t: 'Beira no Frostblood Ritual, centro-norte' },
    { d: 'N', t: 'Saída para Grelwood no alto' }
  ],
  G1_3: [
    { d: 'BOSS', t: 'The Devourer; depois reporte a Renly' }
  ],
  G1_4: [
    { d: 'WP', t: 'Pegue o waypoint e invoque Una' },
    { d: 'FIND', t: 'Siga o rio: leva ao Red Vale' },
    { d: 'HERE', t: 'Witch Hut: caldeirão e flasks (Areagne)' },
    { d: 'BOSS', t: 'Brambleghast na arena de espinhos' },
    { d: 'FIND', t: 'Cogumelos laranja levam à Grim Tangle' },
    { d: 'FIND', t: 'Raízes brilhantes levam à Tree of Souls' },
    { d: 'HERE', t: 'Runed Spikes nos 3 Runic Seals' }
  ],
  G1_5: [
    { d: 'LOOP', t: 'Dê a volta: 3 Obelisks of Rust espalhados' },
    { d: 'HERE', t: 'Abra os Refined Arms chests no caminho' },
    { d: 'BOSS', t: 'O 3º obelisco invoca o Rust King' }
  ],
  G1_6: [
    { d: 'HERE', t: 'Invoque Una para abrir as raízes' },
    { d: 'OPP', t: 'Saída oposta: entrou em cima, sai embaixo' },
    { d: 'BOSS', t: 'Ervig (nem sempre no caminho da saída)' }
  ],
  G1_7: [
    { d: 'WP', t: 'Waypoint; fale com Lachlann' },
    { d: 'WALL', t: 'Tumbas nas paredes laterais: Mausoleum e Tomb' },
    { d: 'OPP', t: 'Ancient Ruins: sarcófago na borda oposta' },
    { d: 'HERE', t: 'Memorial Gate junto ao waypoint, com as 2 chaves' },
    { d: 'BOSS', t: 'Lachlann of Endless Lament' }
  ],
  G1_8: [
    { d: 'FWD', t: 'Linha reta da entrada pelo Wheel Tile até o fundo' },
    { d: 'WALL', t: 'Não achou: parede longa alinhada à entrada' },
    { d: 'BOSS', t: 'Draven: arena de borda nervurada' }
  ],
  G1_9: [
    { d: 'N', t: 'Corredores pelo centro até o alto' },
    { d: 'HERE', t: 'Haunted Treasure: mate o fantasma ANTES de abrir' },
    { d: 'BOSS', t: 'Asinia, quase sempre no topo da área' }
  ],
  G1_11: [
    { d: 'WP', t: 'Waypoint' },
    { d: 'FIND', t: 'Rastro de sangue leva ao Crowbell' },
    { d: 'FIND', t: 'Placa de sinalização aponta para Ogham Farmlands' },
    { d: 'FIND', t: 'Ritual do meio: gafanhotos apontam Freythorn' }
  ],
  G1_12: [
    { d: 'LOOP', t: 'Faça um loop: 3 Ritual Altars' },
    { d: 'OPP', t: 'Arena costuma ficar oposta à entrada' },
    { d: 'BOSS', t: 'The King in the Mists; ative o Gembloom Skull' }
  ],
  G1_13_1: [
    { d: 'FWD', t: 'Siga a estrada até o bloqueio de carroças' },
    { d: 'HERE', t: "Una's Home atrás do galpão comprido (Lute Box)" },
    { d: 'OPP', t: 'Saída na parede oposta: NE→SW ou SE→NW' }
  ],
  G1_13_2: [
    { d: 'WALL', t: 'Cole na parede direita e suba' },
    { d: 'N', t: 'Sala das ferramentas (placa de bigorna), parede norte' },
    { d: 'N', t: 'Executioner sempre na parte norte' },
    { d: 'HERE', t: 'Alavanca: liberte Leitis e siga aos Ramparts' }
  ],
  G1_14: [
    { d: 'WP', t: 'Waypoint' },
    { d: 'NE', t: 'U abre para SW: Manor ao N/NE' },
    { d: 'NW', t: 'U invertido: saída a NW' },
    { d: 'HERE', t: 'Forca junto a um checkpoint: clique o enforcado' }
  ],
  G1_15: [
    { d: 'NE', t: '1º andar: vá a NE e cruze a ponte' },
    { d: 'N', t: 'Siga ao norte: Candlemass na parede NE ou NW' },
    { d: 'OPP', t: 'Andares 2 e 3: oposto à entrada, cruze a ponte' },
    { d: 'HERE', t: 'Elevador desce à arena' },
    { d: 'BOSS', t: 'Count Geonor: a 50% espere a transformação' }
  ],
  // ---------------- Ato 2 ----------------
  G2_1: [
    { d: 'WALL', t: 'Saia pelo lado para onde a vila inclina; cole na parede' },
    { d: 'FWD', t: 'Padrão em Z até o canyon estreito' },
    { d: 'BOSS', t: 'Rathbreaker: longe da borda do precipício' }
  ],
  G2_10_1: [
    { d: 'WALL', t: 'Cole numa parede: S/Z de cima para baixo' },
    { d: 'HERE', t: 'War Cache: parede externa, após ponte com checkpoint' },
    { d: 'S', t: 'Última ponte + checkpoint: entrada da Mine' }
  ],
  G2_10_2: [
    { d: 'N', t: 'Diamante: entra embaixo, boss no topo' },
    { d: 'BOSS', t: 'Rudja (fogo); abra a jaula de Risu' }
  ],
  G2_2: [
    { d: 'WP', t: 'Waypoint' },
    { d: 'FIND', t: 'Selos de papel amarelo nas paredes levam a Balbala' },
    { d: 'FIND', t: 'Pilar com livro = bifurcação: Balbala ou Halani Gates' },
    { d: 'OPP', t: 'Saída para Halani Gates oposta à entrada' },
    { d: 'FIND', t: 'Ponte em C (Six Sisters) = saída perto' }
  ],
  G2_3: [
    { d: 'WP', t: 'Waypoint; invoque Asala' },
    { d: 'OPP', t: 'Layout fixo: oposto à entrada, siga as pontes' },
    { d: 'BOSS', t: 'Jamanra: resistência a raio' },
    { d: 'HERE', t: 'Escada no canto; corra para a tempestade' }
  ],
  G2_4_1: [
    { d: 'LOOP', t: 'Corra uma borda, depois a outra: pontos nos cantos' },
    { d: 'FIND', t: 'Kabala: prédio redondo semi-enterrado com checkpoint' },
    { d: 'OPP', t: 'Saída no canto oposto, depois de uma ponte grande' }
  ],
  G2_4_2: [
    { d: 'LR', t: 'Ponte em V no canto esquerdo ou direito do 1º retângulo' },
    { d: 'HERE', t: 'Golden Chest: mate os escaravelhos' },
    { d: 'OPP', t: 'Parede oposta do 2º: saída num canto (tile em asa)' }
  ],
  G2_4_3: [
    { d: 'HERE', t: 'Elemental Offering: sala com checkpoint e livro' },
    { d: 'NE', t: 'Boss após ponte em V/longa, tile em coroa' },
    { d: 'BOSS', t: 'Azarian; depois Water Goddess e os Cinders' }
  ],
  G2_5_1: [
    { d: 'WALL', t: 'Sem padrão: cole numa parede (a oposta ao WP)' },
    { d: 'HERE', t: 'Lightless Passage no centro da zona' },
    { d: 'OPP', t: 'Bone Pits pela parede oposta ao waypoint' }
  ],
  G2_5_2: [
    { d: 'WP', t: 'Waypoint; mate até cair o Sun Clan Relic' },
    { d: 'FWD', t: 'Passe o arco de ossos e siga reto' },
    { d: 'OPP', t: 'Blackrib Pit na parede oposta' },
    { d: 'BOSS', t: 'Iktab e Ekbab' }
  ],
  G2_6: [
    { d: 'WP', t: 'Waypoint; Relic Altar ao lado' },
    { d: 'FWD', t: 'Entrada selada: linha reta, checkpoint da mão vermelha' },
    { d: 'LOOP', t: 'Corra a borda: 3 Ancient Seals junto a checkpoints' },
    { d: 'FIND', t: 'Faltou um selo: borda do canyon central' }
  ],
  G2_7: [
    { d: 'OPP', t: 'Quadrado de corredores: vá ao lado oposto' },
    { d: 'HERE', t: 'Escada-ponte para Zalmarath nessa parede' },
    { d: 'BOSS', t: 'Zalmarath: fase 1 às 12h dele, fase 2 às 3h' }
  ],
  G2_8: [
    { d: 'FIND', t: 'Fallen Dekhara: base de um prédio redondo' },
    { d: 'LR', t: 'Esqueleto à esquerda = Twins à direita (e vice-versa)' },
    { d: 'OPP', t: 'Saída na borda mais distante do 2º quadrado' }
  ],
  G2_9_1: [
    { d: 'OPP', t: 'Prédios circulares e pontes: saída do lado oposto' },
  ],
  G2_9_2: [
    { d: 'WP', t: 'Waypoint' },
    { d: 'FWD', t: 'Tor Gul em linha reta, oposto à entrada' },
    { d: 'HERE', t: 'Ache o checkpoint dele antes do shrine' },
    { d: 'FIND', t: 'Shrine das Sisters: tile em G' },
    { d: 'BOSS', t: 'Tor Gul, the Defiler' }
  ],
  G2_12: [
    { d: 'OPP', t: 'Linear: oposto à entrada até a carroça da frente' },
    { d: 'BOSS', t: 'Jamanra, the Abomination' }
  ],
  // ---------------- Ato 3 ----------------
  G3_1: [
    { d: 'OPP', t: 'Saída oposta: vá até a parede do fundo e corra por ela' },
    { d: 'FIND', t: 'Rootdredge: meio do primeiro terço da área' },
    { d: 'LR', t: 'Campfire: à esquerda/direita da entrada do Ziggurat' },
    { d: 'HERE', t: 'Checkpoint da entrada do Ziggurat' }
  ],
  G3_3: [
    { d: 'WP', t: 'Waypoint' },
    { d: 'WALL', t: 'Siga uma parede até o outro lado, não corte pelo meio' },
    { d: 'HERE', t: 'Gwendolyn (Troubled Camp) revela as Infested Barrens' },
    { d: 'N', t: 'Silverfist: arena no terço superior' },
    { d: 'OPP', t: 'Saída na parede oposta à entrada' }
  ],
  G3_4: [
    { d: 'HERE', t: 'Corpse-snake Venom; entregue a Servi' }
  ],
  G3_2_1: [
    { d: 'WP', t: 'Waypoint (Alva e Matlan Waterways ao lado)' },
    { d: 'LOOP', t: 'Corra a borda externa: checkpoints todos na borda' },
    { d: 'FIND', t: 'Chimeral Wetlands na borda, sem pista de cenário' },
    { d: 'HERE', t: 'Com o Large Soul Core: abra a entrada submersa' }
  ],
  G3_5: [
    { d: 'WALL', t: 'Siga a parede externa' },
    { d: 'W', t: 'Arena de Xyclucian virada para a esquerda/oeste' },
    { d: 'N', t: 'Temple of Chaos no topo, virado para o norte' },
    { d: 'BOSS', t: 'Xyclucian = entrada do Machinarium' }
  ],
  G3_6_1: [
    { d: 'LR', t: '1ª seção: o core está numa das duas salas laterais' },
    { d: 'HERE', t: 'Small Soul Core na porta de Alva' },
    { d: 'LR', t: 'Blackjaw: ponta esquerda ou direita da 2ª seção' },
    { d: 'FWD', t: 'Sanctum em linha reta do início da 2ª seção' }
  ],
  G3_6_2: [
    { d: 'LR', t: 'Duas metades espelhadas: gerador no fundo de cada' },
    { d: 'HERE', t: '2 Medium Soul Cores nos geradores; fale com Alva' },
    { d: 'BOSS', t: 'Zicoatl' }
  ],
  G3_2_2: [
    { d: 'HERE', t: 'Placas de pressão baixam a água' },
    { d: 'WP', t: 'Waypoint do meio: daqui se entra no Azak Bog' },
    { d: 'HERE', t: 'Alavanca final' }
  ],
  G3_7: [
    { d: 'HERE', t: 'Invoque Servi' },
    { d: 'NE', t: 'Ignagduk no quadrante superior direito' },
    { d: 'BOSS', t: 'Ignagduk, the Bog Witch' }
  ],
  G3_8: [
    { d: 'FIND', t: 'Molten Vault: canto inferior do 1º ou lateral direita do 2º' },
    { d: 'LR', t: 'Depois da emboscada: Apex à direita ou à esquerda' }
  ],
  G3_9: [
    { d: 'BOSS', t: 'Mektul: limite de tempo; resistência a fogo' }
  ],
  G3_11: [
    { d: 'WP', t: 'Waypoint → plataforma central com o Lore Book' },
    { d: 'FWD', t: 'Na direção do livro, passe o arco até o checkpoint' },
    { d: 'W', t: 'Vire à esquerda, cruze a ponte e suba' },
    { d: 'N', t: 'Área principal: boss na parede do topo' },
    { d: 'LR', t: 'Queen of Filth: canto esquerdo ou direito' }
  ],
  G3_12: [
    { d: 'FIND', t: 'Triangular: subida num dos 3 cantos' },
    { d: 'FWD', t: '2º andar: arena na direção em que cruza a fenda' },
    { d: 'BOSS', t: 'Ketzuli, High Priest of the Sun' }
  ],
  G3_14: [
    { d: 'BOSS', t: 'Viper Napuatzi, onde foi a emboscada' },
    { d: 'LR', t: 'Vire à direita ou esquerda: subida após um checkpoint' }
  ],
  G3_16: [
    { d: 'N', t: 'Suba até a plataforma de adoração' },
    { d: 'FWD', t: 'Siga até o arco com checkpoint' },
    { d: 'LR', t: 'A área abre para um lado (o outro é beco)' },
    { d: 'FWD', t: 'Suba de novo na direção original: Black Chambers' },
    { d: 'HERE', t: 'Sacrificial Dais em linha com o caminho principal' }
  ],
  G3_17: [
    { d: 'LR', t: 'Da entrada: esquerda ou direita, depois para cima' },
    { d: 'N', t: '1ª ponte; checkpoint na 2ª ponte' },
    { d: 'FWD', t: 'Fique no centro até o checkpoint do boss' },
    { d: 'BOSS', t: 'Doryani, oposto à entrada' }
  ],
  // ---------------- Ato 4 ----------------
  G4_1_1: [
    { d: 'OPP', t: 'Saia do cais na direção oposta' },
    { d: 'WALL', t: 'Siga a parede: Warrens na parede mais distante' },
    { d: 'HERE', t: 'Torn Map Piece: Wrecked Boat / Flayed Sailor' },
    { d: 'OPP', t: 'Primal Arena (Blind Beast) na parede do fundo' }
  ],
  G4_1_2: [
    { d: 'FWD', t: 'Volcanic Nest após checkpoint, em linha com a entrada' },
    { d: 'OPP', t: 'Krutog do lado oposto à entrada' }
  ],
  G4_7: [
    { d: 'HERE', t: 'Corpse Nest ao lado de um checkpoint: Map Piece' },
    { d: 'BOSS', t: 'Scourge of the Skies' }
  ],
  G4_5_1: [
    { d: 'HERE', t: 'Chapel Key (drop) na Goddess of Justice' },
    { d: 'FIND', t: 'Entrada da Solitary Confinement' }
  ],
  G4_5_2: [
    { d: 'WALL', t: 'Linear: abrace a parede em que as ondas batem' },
    { d: 'BOSS', t: 'The Prisoner: balista a 50%, 25% e 10%' }
  ],
  G4_2_1: [
    { d: 'FWD', t: "Layout fácil: siga o caminho até Journey's End" },
    { d: 'HERE', t: "Smuggler's Stash junto a um checkpoint: Map Piece" }
  ],
  G4_2_2: [
    { d: 'OPP', t: 'Objetivo do lado oposto; o mapa empurra certo' },
    { d: 'BOSS', t: 'Captain Hartlin; depois Verisium e os Totems' }
  ],
  G4_3_1: [
    { d: 'FIND', t: 'Ache a entrada das Singing Caverns' },
    { d: 'HERE', t: 'Petrified Pirate: Torn Map Piece' },
    { d: 'BOSS', t: 'Great White One: Shark Fin para Kaimana' }
  ],
  G4_3_2: [
    { d: 'HERE', t: 'Humming Pearl no Beckoning Clam' },
    { d: 'OPP', t: 'Egg Cave quase sempre oposta ao Clam' },
    { d: 'OPP', t: 'Diamora do lado oposto: esquerda, direita ou centro' }
  ],
  G4_4_1: [
    { d: 'FWD', t: 'Funil em cobra: 3 testes (Kaom, Maata, Rakiata)' },
    { d: 'LR', t: 'Após o 3º bifurca: Silent Hall / Halls of the Dead' }
  ],
  G4_4_2: [
    { d: 'WALL', t: 'Entre abraçando a parede esquerda e siga nela' },
    { d: 'FIND', t: '3 Totems nos cantos de um retângulo vertical' },
    { d: 'BOSS', t: 'Yama, the White, no mesmo retângulo' }
  ],
  G4_4_3: [
    { d: 'N', t: 'Suba até Hinekora/Navali e pegue o livro' }
  ],
  G4_8a: [
    { d: 'N', t: 'Saindo da cidade, abrace a parede do topo' },
    { d: 'HERE', t: 'Checkpoint leva ao 1º Sino (Morning Bell)' },
    { d: 'FWD', t: '2º Sino em linha, do outro lado da encosta' },
    { d: 'BOSS', t: 'Torvian; depois entre na Excavation' }
  ],
  G4_10: [
    { d: 'WALL', t: 'Escolha uma parede e siga até o boss' },
    { d: 'BOSS', t: 'Benedictus; siga Tavakai e Makoru' }
  ],
  G4_11_1a: [
    { d: 'FWD', t: 'Saia do prédio e passe o portão da cerca' },
    { d: 'LOOP', t: 'Ache a borda e siga-a até o Heart of the Tribe' }
  ],
  G4_11_2: [
    { d: 'N', t: 'Sempre para o norte' },
    { d: 'BOSS', t: 'Tavakai: boss final do Ato 4' }
  ],
  // ---------------- Interlúdios (fontes fracas em layout: poucos marcos) ----------------
  P2_1: [
    { d: 'N', t: 'Siga para o norte até o Molten Shrine' },
    { d: 'FWD', t: 'Skullmaw Stairway: a shrine fica no fim da escadaria' },
    { d: 'FIND', t: 'Marque os waypoints de Pools of Khatal e Galai Gates' }
  ],
  P2_3: [
    { d: 'LR', t: '2 Baryas nos soquetes à esquerda e à direita do mapa' },
    { d: 'BOSS', t: 'Elzarah, the Cobra Lord' }
  ],
  P2_6: [
    { d: 'FIND', t: 'Local da cerimônia: fale com Jado' },
    { d: 'LOOP', t: 'Seven Pillars num nicho escondido na borda' }
  ],
  P3_3: [
    { d: 'FIND', t: 'Entrada das Howling Caves aqui (zona lateral)' },
    { d: 'BOSS', t: 'Rakkar guarda a subida para Kriar Peaks' }
  ],
  P1_4: [
    { d: 'FIND', t: 'Siga o rio: Soul of the Ferryman no centro' },
    { d: 'FIND', t: 'Ache Wolvenhold e Holten Estate' }
  ]
};
// G4_8b / G4_11_1b são variantes da mesma zona
window.NAV.G4_8b = window.NAV.G4_8a;
window.NAV.G4_11_1b = window.NAV.G4_11_1a;

/* Notas da zona: descrevem o layout, não são algo que se encontra. Aparecem sob o nome da zona, fora da lista. */
window.NAV_NOTE = {
  G1_3: 'Zona estreita e sinuosa, sem waypoint',
  G1_11: 'Cole nas bordas: pontos de interesse nos 4 cantos, evite o meio',
  G1_12: 'Gafanhotos e rastro escuro apontam o próximo ritual',
  G1_14: 'Zona em U: veja para que lado o U abre',
  G2_10_1: 'Duas áreas abertas separadas por ponte',
  G2_4_3: 'Dois retângulos com 2 pontes',
  G2_8: 'Dois quadrados: o 1º deserto, o 2º com prédios grandes',
  G2_9_1: 'Padrão 3-3-3: desce 3, sobe 3, desce 3, sobe',
  G3_4: 'Sem padrão de layout conhecido',
  G3_8: 'Dois blocos ligados por uma passagem com emboscada',
  G3_14: 'Mesmo mapa da Drowned City: blocos de pedra planos',
  G4_1_2: 'Zona longa e sinuosa, sem atalho conhecido',
  G4_7: 'Totalmente linear',
  G4_5_1: '4 layouts fixos, sem solução simples',
  G4_3_1: 'Zona complexa',
  G4_10: 'Dois blocos ligados por um quadrado com checkpoint',
  G4_11_2: 'Viu um checkpoint: ande na direção oposta a ele'
};
