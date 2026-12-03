/* Marcos da bússola por zona (editado à mão).
 * Fontes: guia de campanha em vídeo do Angormus (youtube.com/watch?v=tm2qTidRc2E, transcrição automática, lida em
 * 2026-12-02: nomes e direções podem ter erro), coaching do GuyThatDies ao Fubgun (youtube.com/watch?v=CWXpG8alTBI,
 * 0.5.x, transcrição local lida em 2026-12-04; nomes de zonas inferidos) e, onde o vídeo não fala da zona, as dicas de tools/rota/*.json
 * (Campaign Codex, Mobalytics, Maxroll, poe2wiki; datas em route.js -> sources). Interlúdios: só as dicas antigas.
 * A ORDEM e o que é opcional vêm da rota do overlay (route.js). NADA aqui foi conferido no jogo.
 * Cada zona é uma lista ORDENADA de marcos. Cada marco é uma coisa que se FAZ ou se ALCANÇA, com verbo:
 *   t = "Mate X: pista de onde fica" (até 56 caracteres) · d = direção · o = 1 opcional (o Rush pula),
 *   2 bônus rápido (opcional barato, o Rush faz); sem o = obrigatório.
 * Direções: N NE E SE S SW W NW = seta na tela (a câmera do jogo é fixa: norte = para cima);
 *   OPP = lado oposto à entrada · FWD = em frente · WALL = seguindo a parede · LR = esquerda ou direita ·
 *   LOOP = pela borda · FIND = procurar, sem padrão · HERE = interagir / pegar · WP = waypoint · BOSS = chefe.
 * Regra que vale para a zona inteira ("cole numa parede") não é marco: vai em NAV_NOTE, no fim do arquivo.
 * O overlay lembra em que marco você parou em cada zona (voltar da cidade não zera). */
window.NAV = {
  // ---------------- Ato 1 ----------------
  G1_1: [   // The Riverbank
    { d: 'HERE', t: 'Pegue a arma no zumbi e a gem no baú grande' },
    { d: 'FWD', t: 'Corra até o Bloated Miller: não limpe nada no caminho' },
    { d: 'BOSS', t: 'Mate o Bloated Miller: vida cheia antes do slam' }
  ],
  G1_2: [   // Clearfell
    { d: 'WP', t: 'Pegue o waypoint' },
    { d: 'N', t: 'Mate Beira of the Rotten Pack: fica ao norte', o: 2 },
    { d: 'HERE', t: 'Abra o baú do Campsite: skill gem nível 1', o: 2 },
    { d: 'FIND', t: 'Entre no Mud Burrow: entrada com checkpoint', o: 1 },
    { d: 'N', t: 'Saia para The Grelwood: no alto do mapa' }
  ],
  G1_3: [   // Mud Burrow
    { d: 'OPP', t: 'Vá até o fundo: o mais longe possível da entrada' },
    { d: 'FIND', t: 'Siga os rastros do Devourer: checkpoint = caminho certo' },
    { d: 'BOSS', t: 'Mate The Devourer: depois reporte a Renly' }
  ],
  G1_4: [   // The Grelwood
    { d: 'WP', t: 'Pegue o waypoint da árvore: costuma ser o 1º ponto' },
    { d: 'HERE', t: 'Pegue as flasks no caldeirão: Areagne surge ao sair', o: 2 },
    { d: 'BOSS', t: 'Mate The Brambleghast: a arena sela ao entrar', o: 1 },
    { d: 'FIND', t: 'Pegue o WP da Grim Tangle e volte: cogumelos laranja' },
    { d: 'FIND', t: 'Saia para The Red Vale: suba o único riacho da zona' },
    { d: 'HERE', t: 'Volte e espete os 3 Runed Spikes nos selos da árvore' }
  ],
  G1_5: [   // The Red Vale
    { d: 'FIND', t: 'Ative os 3 Obelisks of Rust: o som se ouve de longe' },
    { d: 'HERE', t: 'Abra os Refined Arms chests: uma arma de cada tipo' },
    { d: 'BOSS', t: 'Mate o Rust King: o 3º obelisco o invoca' }
  ],
  G1_6: [   // The Grim Tangle
    { d: 'HERE', t: 'Invoque Una e atravesse as vinhas sem esperar' },
    { d: 'BOSS', t: 'Mate Ervig: checkpoint numa sala = chefe (support gem)', o: 1 },
    { d: 'OPP', t: 'Saia para Cemetery of the Eternals: junto à arena (3/4)' }
  ],
  G1_7: [   // Cemetery of the Eternals
    { d: 'WP', t: 'Pegue o waypoint do início: não é automático' },
    { d: 'HERE', t: 'Fale com Lachlann' },
    { d: 'OPP', t: 'Abra o sarcófago das Ancient Ruins: anel, borda oposta', o: 1 },
    { d: 'WALL', t: 'Entre no Mausoleum of the Praetor: 1/3 na parede inicial' },
    { d: 'WALL', t: 'Entre em Tomb of the Consort: tende à parede lateral' },
    { d: 'BOSS', t: 'Abra o Memorial Gate e mate Lachlann: junto ao waypoint' }
  ],
  G1_8: [   // Mausoleum of the Praetor
    { d: 'OPP', t: 'Cruze até o canto oposto: arena lá 9 em 10 vezes' },
    { d: 'BOSS', t: 'Mate Draven: sala com as costelas grandes' },
    { d: 'HERE', t: 'Puxe a alavanca do Forgotten Riches: num pilar; desça', o: 1 },
    { d: 'FIND', t: 'Saia para Cemetery of the Eternals' }
  ],
  G1_9: [   // Tomb of the Consort
    { d: 'LR', t: 'Olhe os 2 lados na junção do início' },
    { d: 'HERE', t: 'Abra o Haunted Treasure: mate o fantasma raro antes', o: 1 },
    { d: 'BOSS', t: 'Mate Asinia: a posição varia em cada layout' },
    { d: 'FIND', t: 'Saia para Cemetery of the Eternals' }
  ],
  G1_11: [   // Hunting Grounds
    { d: 'FIND', t: 'Entre em Freythorn e pegue o WP: corredor comprido' },
    { d: 'FIND', t: 'Pegue o WP de Ogham Farmlands: a placa da estrada aponta' },
    { d: 'BOSS', t: 'Mate The Crowbell: pegadas de sangue nos cadáveres', o: 2 },
    { d: 'BOSS', t: 'Mate a treant rara do Dryadic Ritual: fica na borda', o: 1 },
    { d: 'HERE', t: 'Complete o Ritual do meio: gafanhotos apontam Freythorn', o: 1 },
    { d: 'HERE', t: 'Saia para Ogham Farmlands: renasça no checkpoint' }
  ],
  G1_12: [   // Freythorn
    { d: 'FIND', t: 'Limpe os 3 rituais: as trilhas apontam os demais', o: 2 },
    { d: 'HERE', t: 'Abra os baús raros (cestos) nas saliências do mapa', o: 1 },
    { d: 'HERE', t: 'Respawn at checkpoint antes do último ritual: ~5 mobs', o: 2 },
    { d: 'BOSS', t: 'Mate o King in the Mists: 4º ritual, o maior', o: 2 },
    { d: 'HERE', t: 'Ative o Gembloom Skull: +30 Spirit permanente', o: 2 }
  ],
  G1_13_1: [   // Ogham Farmlands
    { d: 'FWD', t: 'Siga a estrada e passe pelo bloqueio de carroças' },
    { d: 'HERE', t: "Pegue Una's Lute em Una's Home: atrás do galpão comprido", o: 2 },
    { d: 'BOSS', t: 'Mate Vargir no círculo da plantação: skill gem nível 4', o: 1 },
    { d: 'OPP', t: 'Saia para Ogham Village: parede oposta; siga a estrada' }
  ],
  G1_13_2: [   // Ogham Village
    { d: 'FWD', t: 'Siga a estrada até a Smithy: tem placa de bigorna' },
    { d: 'HERE', t: "Pegue as Smithing Tools e abra o Blacksmith's Chest", o: 2 },
    { d: 'BOSS', t: 'Mate The Executioner: da Smithy pela parede externa' },
    { d: 'HERE', t: 'Puxe a alavanca depois da arena e fale com Leitis' },
    { d: 'FIND', t: 'Saia para The Manor Ramparts' }
  ],
  G1_14: [   // The Manor Ramparts
    { d: 'WP', t: 'Pegue o waypoint' },
    { d: 'LR', t: 'Vá pelo lado sem beco: no início um lado é sempre beco' },
    { d: 'HERE', t: 'Clique a corda da forca por baixo: support gem', o: 1 },
    { d: 'WALL', t: 'Saia para Ogham Manor: parede externa, depois da forca' }
  ],
  G1_15: [   // Ogham Manor
    { d: 'BOSS', t: 'Mate Candlemass: 1º andar, anel externo (+20 vida)', o: 2 },
    { d: 'FWD', t: 'Cruze a ponte do 1º andar' },
    { d: 'OPP', t: 'Cruze o 2º andar no sentido inverso do 1º' },
    { d: 'WALL', t: 'Saia do 2º andar: recuo embaixo, na parede externa' },
    { d: 'FWD', t: 'Passe pela mesa no 3º andar: o outro lado é beco' },
    { d: 'BOSS', t: 'Mate Count Geonor: o elevador desce até a arena' }
  ],
  // ---------------- Ato 2 ----------------
  G2_1: [   // Vastiri Outskirts
    { d: 'WALL', t: 'Siga a parede do lado do checkpoint até ver lanças' },
    { d: 'FIND', t: 'Siga as lanças no chão: vá para o lado de onde vieram' },
    { d: 'FIND', t: 'Abra o baú do Raiders camp: support tier 2', o: 1 },
    { d: 'BOSS', t: 'Mate Rathbreaker: arena na direção das lanças' }
  ],
  G2_10_1: [   // Mawdun Quarry
    { d: 'FWD', t: 'Cruze a ponte entre as duas áreas abertas' },
    { d: 'HERE', t: 'Abra o Faridun War Cache: área aberta ou entre elas', o: 1 },
    { d: 'S', t: 'Cruze a última ponte: tem checkpoint junto' },
    { d: 'S', t: 'Saia para Mawdun Mine: depois da última ponte' }
  ],
  G2_10_2: [   // Mawdun Mine
    { d: 'HERE', t: 'Use o elevador da entrada: ou renasça no checkpoint' },
    { d: 'FIND', t: 'Pegue a Essence of Insulation: garantida, se cruzar', o: 1 },
    { d: 'N', t: 'Suba ao norte até a arena de Rudja: fica no topo' },
    { d: 'BOSS', t: 'Mate Rudja: saia da frente do lança-chamas' },
    { d: 'HERE', t: 'Abra a jaula de Risu e fale com ele' }
  ],
  G2_2: [   // Traitor's Passage
    { d: 'WP', t: 'Pegue o waypoint' },
    { d: 'FWD', t: 'Suba toda escada que vir: é o caminho da saída' },
    { d: 'BOSS', t: 'Mate Balbala: siga papéis e runas nas paredes', o: 1 },
    { d: 'FIND', t: 'Abra o bell chest: fundo, com magic pack; gem nível 6', o: 1 },
    { d: 'FWD', t: 'Suba as escadas das Six Sisters: saída está perto' },
    { d: 'OPP', t: 'Saia para The Halani Gates: oposta à entrada' }
  ],
  G2_3: [   // The Halani Gates
    { d: 'WP', t: 'Pegue o waypoint' },
    { d: 'HERE', t: 'Invoque Asala: ela abre os portões' },
    { d: 'FWD', t: 'Limpe os monstros: Asala abre cada portão' },
    { d: 'BOSS', t: 'Mate Lim the Impaler: corpos empalados; armas marciais', o: 1 },
    { d: 'BOSS', t: 'Mate Jamanra: a luta só começa ao entrar na arena' },
    { d: 'HERE', t: 'Abra portal no aviso de voltar à caravana e volte' }
  ],
  G2_4_1: [   // Keth
    { d: 'HERE', t: 'Abra o baú secreto do prédio: amuleto mágico garantido', o: 1 },
    { d: 'BOSS', t: 'Mate Kabala: cobras no caminho indicam a direção', o: 2 },
    { d: 'HERE', t: 'Volte pelo checkpoint à entrada da Lost City' },
    { d: 'OPP', t: 'Saia para The Lost City: canto oposto, após ponte grande' }
  ],
  G2_4_2: [   // The Lost City
    { d: 'BOSS', t: 'Mate o besouro da Gallery: jewel garantida', o: 1 },
    { d: 'HERE', t: 'Abra o Golden Chest da tumba: Spirit Gem garantida', o: 1 },
    { d: 'LR', t: 'Cruze a ponte para a 2ª metade: esquerda ou direita' },
    { d: 'WALL', t: 'Siga a parede do fundo da 2ª metade até a saída' },
    { d: 'FIND', t: 'Saia para Buried Shrines: num canto, tile em asa' }
  ],
  G2_4_3: [   // Buried Shrines
    { d: 'FIND', t: 'Ache as estátuas de pedra: support nível 2 garantido', o: 1 },
    { d: 'FWD', t: 'Cruze a ponte com magic pack: leva à outra seção' },
    { d: 'HERE', t: 'Escolha o anel no Elemental Offering: fogo/frio/raio', o: 2 },
    { d: 'BOSS', t: 'Mate Azarian: tile em coroa, após ponte longa' },
    { d: 'HERE', t: 'Fale com a Water Goddess: borda do fundo do leito' },
    { d: 'HERE', t: 'Use os Everburning Cinders e abra portal' }
  ],
  G2_5_1: [   // Mastodon Badlands
    { d: 'HERE', t: 'Faça o Abyss: recompensa garantida (Gnawed Jawbone)', o: 1 },
    { d: 'FIND', t: 'Entre na Lightless Passage: fica no centro da zona', o: 1 },
    { d: 'HERE', t: 'Fale com Lurking Creature e Sin no Well of Souls; volte', o: 1 },
    { d: 'FIND', t: 'Ache o Fossilized Memorial (segredo): support nível 2', o: 1 },
    { d: 'OPP', t: 'Saia para The Bone Pits: parede oposta ao waypoint' }
  ],
  G2_5_2: [   // The Bone Pits
    { d: 'WP', t: 'Pegue o waypoint' },
    { d: 'HERE', t: 'Pegue o Sun Clan Relic: mate hienas até cair' },
    { d: 'FWD', t: 'Cruze o arco de ossos: parte 2 é reta ou perpendicular' },
    { d: 'FIND', t: 'Siga os fogos verdes que acendem ao passar' },
    { d: 'FIND', t: 'Abra o baú raro ao lado do checkpoint do caminho', o: 1 },
    { d: 'BOSS', t: 'Mate Iktab e Ekbab: mate um deles logo' }
  ],
  G2_6: [   // Valley of the Titans
    { d: 'WP', t: 'Pegue o waypoint' },
    { d: 'HERE', t: 'Encaixe os relics no Relic Altar: +1 charm slot', o: 2 },
    { d: 'HERE', t: 'Faça o Abyss: Gnawed Rib garantido', o: 1 },
    { d: 'FWD', t: 'Ache a entrada do Grotto: checkpoint com mão vermelha' },
    { d: 'LOOP', t: 'Ative os 3 Ancient Seals: borda, junto a checkpoints' },
    { d: 'FWD', t: 'Entre em The Titan Grotto: abre ao passar junto dela' }
  ],
  G2_7: [   // The Titan Grotto
    { d: 'FIND', t: 'Cruze a ponte do meio: confirma o caminho certo' },
    { d: 'HERE', t: 'Pegue a Titan sword: sempre dá um Lesser Iron Rune', o: 1 },
    { d: 'OPP', t: 'Suba as escadas na parede oposta: boss está perto' },
    { d: 'BOSS', t: 'Mate Zalmarath: fique na axila dele, quase não acerta' }
  ],
  G2_8: [   // Deshar
    { d: 'N', t: 'Siga reto para cima a partir do início' },
    { d: 'WALL', t: 'Pegue o Artificer garantido: nas paredes do início', o: 1 },
    { d: 'FIND', t: 'Pegue a Final Letter: Dekhara na base de prédio redondo', o: 2 },
    { d: 'BOSS', t: 'Mate as Watchful Twins: chão verde e sujo (Djinn Barya)', o: 1 },
    { d: 'FWD', t: 'Saia para Path of Mourning: siga lanternas e estrada' }
  ],
  G2_9_1: [   // Path of Mourning
    { d: 'FIND', t: 'Cruze os vãos com Pounce/Leap Slam: senão dê a volta' },
    { d: 'HERE', t: 'Abra a urna das Shifting Vases: 4 baús; support nv 2', o: 1 },
    { d: 'OPP', t: 'Saia para The Spires of Deshar: lado oposto' }
  ],
  G2_9_2: [   // The Spires of Deshar
    { d: 'WP', t: 'Pegue o waypoint' },
    { d: 'OPP', t: 'Vá ao extremo oposto da zona' },
    { d: 'WALL', t: 'Ache o checkpoint de Tor Gul: cole na parede de lá' },
    { d: 'HERE', t: 'Ative Sisters of Garukhan: res. a raio; estátuas atacam', o: 2 },
    { d: 'BOSS', t: 'Mate Tor Gul: não fique no sopro de fogo' }
  ],
  G2_12: [   // Dreadnought
    { d: 'OPP', t: 'Siga até a carroça da frente: oposto à entrada' },
    { d: 'HERE', t: 'XP: magic pack garantido + nova instância pelo WP', o: 1 },
    { d: 'BOSS', t: 'Mate Jamanra: espere o loot (raros garantidos, 10 s)' },
    { d: 'HERE', t: 'Fale com Asala e abra portal' }
  ],
  // ---------------- Ato 3 ----------------
  G3_1: [   // Sandswept Marsh
    { d: 'BOSS', t: 'Mate Rootdredge: pelo meio, skill gem nível 9', o: 1 },
    { d: 'OPP', t: 'Cruze o pântano até a parede oposta à entrada' },
    { d: 'BOSS', t: 'Mate os 2 raros do campfire Azak: fica na borda', o: 2 },
    { d: 'HERE', t: 'Abra o cesto do campfire: Lesser Jeweller Orb', o: 2 },
    { d: 'HERE', t: 'Pegue o checkpoint da entrada do Ziggurat' },
    { d: 'LOOP', t: 'Saia para Ziggurat Encampment: siga pela borda' }
  ],
  G3_3: [   // Jungle Ruins
    { d: 'WP', t: 'Pegue o waypoint: reto da entrada, no checkpoint' },
    { d: 'BOSS', t: 'Mate Mighty Silverfist: no meio, 2 pts de weapon set', o: 2 },
    { d: 'FIND', t: 'Entre em The Venom Crypts: cobras no chão levam lá', o: 1 },
    { d: 'LR', t: 'Saia para Infested Barrens: contorne, à esq. ou dir.' }
  ],
  G3_4: [   // The Venom Crypts
    { d: 'FIND', t: 'Abra o baú raro dos sarcófagos: support gem nível 3' },
    { d: 'FIND', t: 'Abra o baú do Abyss garantido: osso de desecration' },
    { d: 'HERE', t: 'Pegue o Corpse-snake Venom no cadáver: é para Servi' },
    { d: 'HERE', t: 'Saia para Jungle Ruins: saída ao lado do cadáver' }
  ],
  G3_2_1: [   // Infested Barrens
    { d: 'WP', t: 'Pegue o waypoint: Alva e Matlan Waterways ao lado' },
    { d: 'BOSS', t: 'Mate os raros do acampamento: apontam a saída', o: 1 },
    { d: 'WALL', t: 'Saia para Chimeral Wetlands: chão vira selva perto' },
    { d: 'HERE', t: 'Abra a entrada submersa: na volta, com Large Soul Core' },
    { d: 'HERE', t: 'Entre em The Matlan Waterways: ao lado do waypoint' }
  ],
  G3_5: [   // Chimeral Wetlands
    { d: 'N', t: 'Entre em The Temple of Chaos: pegue o waypoint e volte' },
    { d: 'BOSS', t: 'Mate Xyclucian: arena virada para a esquerda/oeste' },
    { d: 'HERE', t: 'Pegue o Chimeral Inscribed Ultimatum: drop do boss' },
    { d: 'W', t: "Entre em Jiquani's Machinarium: é a arena do boss" }
  ],
  G3_6_1: [   // Jiquani's Machinarium
    { d: 'LR', t: 'Pegue o Small Soul Core: numa das salas da 1ª seção' },
    { d: 'HERE', t: 'Volte e ponha o core no altar de pedra' },
    { d: 'FIND', t: 'Pegue o 2º Small Soul Core: na estrada, antes da entrada' },
    { d: 'BOSS', t: 'Mate Blackjaw: perto da saída, +10% fire res', o: 2 },
    { d: 'FWD', t: "Entre em Jiquani's Sanctum: fim da estrada principal" }
  ],
  G3_6_2: [   // Jiquani's Sanctum
    { d: 'FWD', t: 'Vá por fora, pela área aberta, até o checkpoint' },
    { d: 'FIND', t: 'Pegue um Medium Soul Core: sem core, resete checkpoint' },
    { d: 'HERE', t: 'Ative o gerador do checkpoint com o core' },
    { d: 'HERE', t: 'Ative o gerador do outro lado: vá por checkpoint' },
    { d: 'HERE', t: 'Fale com Alva' },
    { d: 'BOSS', t: 'Mate Zicoatl: volte ao boss, dropa o Large Soul Core' }
  ],
  G3_2_2: [   // The Matlan Waterways
    { d: 'FWD', t: 'Pise nas placas de pressão: baixam a água' },
    { d: 'HERE', t: 'Invoque Servi no filho morto dela: cinto raro', o: 1 },
    { d: 'WP', t: 'Pegue o waypoint do meio: daqui se entra no Azak Bog' },
    { d: 'HERE', t: 'Entre em The Azak Bog: pelo waypoint do meio', o: 1 },
    { d: 'FWD', t: 'Cruze as pontes: layout fixo depois do Bog' },
    { d: 'HERE', t: 'Puxe a alavanca do canal: dá p/ abrir portal puxando' }
  ],
  G3_7: [   // The Azak Bog
    { d: 'FIND', t: 'Invoque Servi antes do boss' },
    { d: 'FIND', t: 'Ative o Flameskin ritual: acenda todas as fogueiras' },
    { d: 'BOSS', t: 'Mate Ignagduk: p/ cima e esquerda (ou cima e direita)' },
    { d: 'HERE', t: 'Pegue o Gemrot Skull e a lança: charm com Servi' }
  ],
  G3_8: [   // The Drowned City
    { d: 'S', t: 'Pegue o caminho de baixo' },
    { d: 'E', t: 'Siga reto p/ a direita: só suba quando for obrigado' },
    { d: 'FIND', t: 'Abra o baú raro das salas com porta', o: 1 },
    { d: 'FWD', t: 'Entre em The Molten Vault: em frente; sem salto, à esq.', o: 1 },
    { d: 'FWD', t: 'Saia para Apex of Filth: siga a estrada após o Vault' },
    { d: 'WP', t: 'Entre no Temple of Kopec: pelo waypoint daqui' }
  ],
  G3_9: [   // The Molten Vault
    { d: 'FIND', t: 'Pegue os 2 Frost Cores: no caminho, layout quase fixo' },
    { d: 'SE', t: 'Puxe a alavanca do portão: boss embaixo à direita' },
    { d: 'HERE', t: 'Volte por checkpoint aos altares antes do boss' },
    { d: 'HERE', t: 'Ponha os Frost Cores: 1º support gem 3, 2º anel raro' },
    { d: 'BOSS', t: 'Mate Mektul: afaste-o do ouro derretido' },
    { d: 'HERE', t: 'Pegue o Hammer of Kamasa: entregue a Oswald' }
  ],
  G3_11: [   // Apex of Filth
    { d: 'FWD', t: 'Ache o Cauldron Keeper: reto, logo depois da estátua', o: 1 },
    { d: 'FIND', t: 'Pegue 3 cogumelos diferentes dos monstros: dão flasks', o: 1 },
    { d: 'W', t: 'Vá p/ a esquerda, depois p/ fora, e faça a curva' },
    { d: 'FWD', t: 'Siga reto até o boss: antes ou depois do meio da zona' },
    { d: 'BOSS', t: 'Mate a Queen of Filth' },
    { d: 'WP', t: 'Volte por checkpoint até o waypoint' }
  ],
  G3_12: [   // Temple of Kopec
    { d: 'FWD', t: 'Suba ao 2º andar: reto pelo Sol ou num dos cantos' },
    { d: 'FWD', t: 'Cruze a fenda do 2º andar: boss do outro lado (salte)' },
    { d: 'BOSS', t: 'Mate Ketzuli, High Priest of the Sun' },
    { d: 'HERE', t: 'Fale com Alva na plataforma e saia por portal' }
  ],
  G3_14: [   // Utzaal
    { d: 'WP', t: 'Pegue o waypoint: na entrada, com checkpoint' },
    { d: 'NE', t: 'Siga p/ cima e direita sempre que der (ou a estrada)' },
    { d: 'FIND', t: 'Abra as portas: 2 idols + baú raro (4 = 20 mil gold)', o: 1 },
    { d: 'BOSS', t: 'Mate Viper Napuatzi: no fim da estrada' },
    { d: 'LR', t: 'Saia para Aggorat: dir. ou esq., subida após checkpoint' }
  ],
  G3_16: [   // Aggorat
    { d: 'N', t: 'Suba até a plataforma de adoração' },
    { d: 'FWD', t: 'Cruze a área do checkpoint: siga na mesma direção' },
    { d: 'BOSS', t: 'Mate um Vaal Goliath: dropa o Sacrificial Heart', o: 2 },
    { d: 'LR', t: 'Use o coração no altar: numa das bordas da 2ª metade', o: 2 },
    { d: 'FWD', t: 'Saia para The Black Chambers: logo após o checkpoint' }
  ],
  G3_17: [   // The Black Chambers
    { d: 'LR', t: 'Vá da entrada p/ oeste ou p/ cima (lados espelhados)' },
    { d: 'FWD', t: 'Cruze a 1ª travessia' },
    { d: 'FWD', t: 'Cruze a 2ª travessia: meio deslocada, com checkpoint' },
    { d: 'FWD', t: 'Alinhe pelo meio da zona até o checkpoint do boss' },
    { d: 'BOSS', t: 'Mate Doryani' }
  ],
  // ---------------- Ato 4 ----------------
  G4_1_1: [   // Isle of Kin
    { d: 'HERE', t: 'Pegue o Map Piece do Flayed Sailor: trecho inicial', o: 1 },
    { d: 'HERE', t: 'Ative a Voltaxic Spire: ao lado de um checkpoint (buff)', o: 1 },
    { d: 'HERE', t: "Pegue o Jeweller's Orb: Fossilized Formation (Delving)", o: 1 },
    { d: 'HERE', t: 'Solte Nimbok no Beast Pen: Support Gem tier 4', o: 1 },
    { d: 'BOSS', t: 'Mate The Blind Beast: arena no fundo, antes da saída', o: 1 },
    { d: 'WALL', t: 'Saia para Volcanic Warrens: parede mais longe do início' }
  ],
  G4_1_2: [   // Volcanic Warrens
    { d: 'BOSS', t: 'Mate os Magma Twins: último raio = Topaz, fogo = Ruby', o: 1 },
    { d: 'FWD', t: 'Siga o sentido em que a lava corre até o boss' },
    { d: 'BOSS', t: 'Mate Krutog, Lord of Kin: lado oposto à entrada' },
    { d: 'HERE', t: 'Invoque o Hooded One: pegue a peça da arma' }
  ],
  G4_7: [   // Shrike Island
    { d: 'HERE', t: 'Ache o Shrine em caverna com checkpoint: guarde p/ boss', o: 1 },
    { d: 'HERE', t: 'Pegue o Map Piece do Corpse Nest: caverna com checkpoint', o: 1 },
    { d: 'BOSS', t: 'Mate Scourge of the Skies: fique atrás, fuja do slam' }
  ],
  G4_5_1: [   // Abandoned Prison
    { d: 'WALL', t: 'Abra o Prison Gate: alavanca ou salte o vão' },
    { d: 'BOSS', t: 'Mate Necromancers no caminho: dropam a Chapel Key', o: 2 },
    { d: 'WALL', t: 'Entre na Chapel: a parede externa leva à porta', o: 2 },
    { d: 'HERE', t: 'Ative a Goddess of Justice: bônus permanente de flask', o: 2 },
    { d: 'FIND', t: 'Saia para Solitary Confinement: desça a escada' }
  ],
  G4_5_2: [   // Solitary Confinement
    { d: 'FWD', t: 'Cruze as grades: salte/pounce mirando a ~45°' },
    { d: 'HERE', t: 'Ative as alavancas: role para cortar a animação' },
    { d: 'BOSS', t: 'Mate The Prisoner: balista a ~50%, ~25% e no final' },
    { d: 'HERE', t: 'Fale com o Hooded One: depois volte à cidade' }
  ],
  G4_2_1: [   // Kedge Bay
    { d: 'HERE', t: "Pegue o Map Piece: Smuggler's Stash, junto a checkpoint" },
    { d: 'FIND', t: 'Abra o baú raro do Abandoned Ship' },
    { d: 'WALL', t: "Saia para Journey's End: abrace a costa" }
  ],
  G4_2_2: [   // Journey's End
    { d: 'HERE', t: 'Invoque Tujen: logo na chegada' },
    { d: 'BOSS', t: 'Mate Captain Hartlin: pela borda, lado oposto à entrada' },
    { d: 'HERE', t: 'Leve o Verisium a Dannig na cidade: Verisium Spikes' },
    { d: 'HERE', t: 'Ative os Karui Totems: liberta Freya (Omniphobia)' },
    { d: 'BOSS', t: 'Mate Omniphobia, Fear Manifest' },
    { d: 'HERE', t: 'Fale com Tujen na cidade: 2 pontos de weapon set' }
  ],
  G4_3_1: [   // Whakapanu Island
    { d: 'BOSS', t: 'Mate o caranguejo raro: Support Gem tier 4, 1 tentativa' },
    { d: 'BOSS', t: 'Mate Great White One: beira da água, costa NE ou NW' },
    { d: 'HERE', t: 'Pegue o 4º Map Piece: Petrified Pirate' },
    { d: 'FWD', t: 'Saia para Singing Caverns: siga os corais do caminho' }
  ],
  G4_3_2: [   // Singing Caverns
    { d: 'FIND', t: 'Siga pelo recuo na parede: fica do lado do waypoint' },
    { d: 'WALL', t: 'Abra o Beckoning Clam: fica na parede externa' },
    { d: 'HERE', t: 'Pegue a Humming Pearl: mate o que sair e o raro (p/ Rog)' },
    { d: 'BOSS', t: 'Mate o raro da Egg Cave: lado oposto ao Clam' },
    { d: 'BOSS', t: 'Mate Diamora: siga o canto, mais alto = mais perto' },
    { d: 'HERE', t: 'Fale com Matiki: senão ela não embarca' }
  ],
  G4_4_1: [   // Eye of Hinekora
    { d: 'HERE', t: 'Olhe o Well of Passing: fica na entrada' },
    { d: 'WALL', t: 'Complete os 3 testes: abrace a parede interna (miolo)' },
    { d: 'HERE', t: 'Abra o segredo atrás da cachoeira: Skill Gem 12' },
    { d: 'WALL', t: 'Entre no Silent Hall: parede EXTERNA após o 3º teste', o: 2 },
    { d: 'HERE', t: 'Preste respeito no túmulo (F): mana máxima', o: 2 },
    { d: 'WALL', t: 'Saia para Halls of the Dead: volte à parede interna' }
  ],
  G4_4_2: [   // Halls of the Dead
    { d: 'HERE', t: 'Ative o 1º Totem: Dex ou res. a raio', o: 2 },
    { d: 'HERE', t: 'Ative o 2º Totem: Int ou res. a frio', o: 2 },
    { d: 'HERE', t: 'Ative o 3º Totem: Str ou res. a fogo', o: 2 },
    { d: 'BOSS', t: 'Mate Yama, the White (chaos): parede interna após o 3º', o: 1 },
    { d: 'HERE', t: 'Pegue a Silver Coin de Yama', o: 1 },
    { d: 'FIND', t: 'Entre no Trial of the Ancestors', o: 1 }
  ],
  G4_4_3: [   // Trial of the Ancestors
    { d: 'N', t: 'Suba até Navali' },
    { d: 'HERE', t: 'Fale com Navali: Tattoo of Hinekora (2 weapon set)' }
  ],
  G4_8a: [   // Arastas
    { d: 'BOSS', t: 'Mate o pack todo da Igreja: antes de resetar checkpoint', o: 1 },
    { d: 'FWD', t: 'Cruze a cidade em linha reta até o portão' },
    { d: 'WALL', t: 'Toque o Evening Bell: parede externa, 3 Exalted', o: 2 },
    { d: 'WALL', t: 'Toque o sino dos 3 Regal: parede interna, até o fundo', o: 2 },
    { d: 'BOSS', t: 'Mate Torvian: volte à parede externa e siga' },
    { d: 'FIND', t: 'Saia para The Excavation: logo depois de Torvian' }
  ],
  G4_10: [   // The Excavation
    { d: 'NW', t: 'Suba para ~11h na seção 1: a saída fica perto' },
    { d: 'FIND', t: 'Pegue o checkpoint entre as seções: confirma o layout' },
    { d: 'FWD', t: 'Cruze a seção 2 em linha reta: sai no sentido da entrada' },
    { d: 'WALL', t: 'Siga uma parede na seção 3 até o boss' },
    { d: 'BOSS', t: 'Mate Benedictus: fuja de onde caem os pilares' },
    { d: 'HERE', t: 'Siga Tavakai e Makoru até a Arma' }
  ],
  G4_11_1a: [   // Ngakanu
    { d: 'FWD', t: 'Saia do prédio e passe o portão da cerca' },
    { d: 'LOOP', t: 'Saia para Heart of the Tribe: abrace a parede externa' }
  ],
  G4_11_2: [   // Heart of the Tribe
    { d: 'FWD', t: 'Cruze a linha do waypoint no início: se não der, vá reto' },
    { d: 'FWD', t: 'Suba sempre morro acima' },
    { d: 'OPP', t: 'Volte se achar checkpoint no meio: é o caminho errado' },
    { d: 'BOSS', t: 'Mate Tavakai: boss final do Ato 4' }
  ],
  // ---------------- Interlúdios (fontes fracas em layout: poucos marcos; o vídeo não cobre) ----------------
  P2_1: [   // The Khari Crossing
    { d: 'N', t: 'Suba a Skullmaw Stairway: siga para o norte', o: 2 },
    { d: 'HERE', t: "Use o Molten One's Gift: shrine no fim da escadaria", o: 2 },
    { d: 'BOSS', t: 'Mate Akthi e Anundr: depois fale com Risu', o: 2 },
    { d: 'WP', t: 'Pegue os waypoints de Pools of Khatal e Galai Gates' },
    { d: 'FIND', t: 'Saia para Pools of Khatal' }
  ],
  P2_3: [   // Sel Khari Sanctuary 
    { d: 'FIND', t: 'Pegue 2 Baryas na zona', o: 2 },
    { d: 'LR', t: 'Encaixe as Baryas: soquetes à esquerda e à direita', o: 2 },
    { d: 'BOSS', t: 'Mate Elzarah, the Cobra Lord' },
    { d: 'HERE', t: 'Fale com Sekhema Asala' }
  ],
  P2_6: [   // Qimah
    { d: 'FIND', t: 'Fale com Jado: no local da cerimônia' },
    { d: 'LOOP', t: 'Ative os Seven Pillars: nicho escondido na borda', o: 2 },
    { d: 'FIND', t: 'Saia para Qimah Reservoir' }
  ],
  P3_3: [   // Glacial Tarn
    { d: 'BOSS', t: 'Mate Rakkar: guarda a subida para Kriar Peaks' },
    { d: 'FIND', t: 'Entre nas Howling Caves: zona lateral' }
  ],
  P1_4: [   // Holten
    { d: 'FIND', t: 'Fale com Soul of the Ferryman: siga o rio até o centro', o: 2 },
    { d: 'BOSS', t: 'Mate Sigbert of the Sullied Oath', o: 1 },
    { d: 'BOSS', t: 'Mate Godwin of the Shattered Creed', o: 1 },
    { d: 'FIND', t: 'Ache a entrada de Holten Estate' },
    { d: 'FIND', t: 'Saia para Wolvenhold' }
  ]
};
// zonas com duas versões do mesmo mapa
window.NAV.G4_8b = window.NAV.G4_8a;
window.NAV.G4_11_1b = window.NAV.G4_11_1a;

/* Notas da zona: regra de navegação que vale para a zona inteira. Aparecem sob o nome da zona, fora da lista. */
window.NAV_NOTE = {
  G1_2: 'Losango a partir do waypoint: diagonal até o objetivo, volta em diagonal pelo outro lado; ou cole numa parede',
  G1_3: 'Zona opcional: o Rush pula. A zona corre numa direção cardinal só: descubra qual e siga reto',
  G1_4: 'Losango a partir da árvore: cabana e Grim Tangle nas pontas; o personagem fala perto da Tangle',
  G1_5: 'Mapa circular: dê a volta; às vezes há um obelisco no meio, junto ao rio de sangue',
  G1_6: 'Do lado do checkpoint, espiral em volta da entrada; sem espiral, siga para fora na mesma direção',
  G1_7: 'Cole na parede e dê a volta; faltou um ponto? Está no meio. Lachlann costuma ficar em baixo à esquerda; não viu? Checkpoint ao início, ele está à direita',
  G1_8: 'Siga reto por um lado até achar outro canto; a arena tem borda nervurada antes do checkpoint',
  G1_9: 'Cole na parede: há becos sem saída. O Haunted Treasure dá support gem',
  G1_11: 'Pontos nos 4 cantos: cole na parede e evite o meio; tenente opcional dá support gem',
  G1_12: 'Faça um loop: a arena costuma ficar oposta à entrada; redemoinhos negros apontam rituais pendentes',
  G1_13_1: "Una's Lute dá +2 pontos de weapon set; a saída fica na parede oposta à entrada",
  G1_13_2: 'The Executioner fica sempre na parte norte e dá support gem; antes da luta, suba na plataforma e traga-o ao espaço apertado (funciona ~metade das vezes)',
  G1_14: 'Zona em U: se abre para SW, o Manor fica a N/NE; U invertido, saída a NW. No checkpoint há um bloco grande: a saída é no sentido oposto a ele',
  G1_15: 'Andares 2 e 3: sempre na direção oposta à entrada. Geonor no centro da arena não usa o ataque grande; o loot dele demora 1m30: não espere',
  G2_1: 'Raiders camp muda de lugar; colar na parede é a melhor chance',
  G2_10_1: 'Duas áreas abertas com trecho estreito entre elas: cole numa parede; há pontes sem saída',
  G2_10_2: 'Mapa em diamante: entra embaixo, boss no topo',
  G2_2: 'No pilar Decree of Imprisonment (bifurcação): um lado leva a Balbala, o outro a Halani Gates; os papéis na parede levam a Balbala',
  G2_3: 'Layout fixo e estreito: direção oposta à entrada, siga as pontes',
  G2_4_1: 'Corra uma borda e depois a outra: Kabala raramente fica no meio, costuma estar junto a uma parede',
  G2_4_2: 'Duas metades ligadas por uma ponte em V',
  G2_4_3: 'Duas seções ligadas por 2 pontes com magic packs; cole na parede externa: acha quase tudo',
  G2_5_1: 'Olhe o checkpoint do início e cole nessa parede; no 2º checkpoint troque de lado (entrou por baixo, segue por cima): a parede leva ao boss',
  G2_6: '3 caminhos a partir do waypoint, cada um com área lateral: Essence, Relic Altar e baú raro',
  G2_7: 'Quadrado de corredores em duas seções, com 2 passagens longas nas pontas: vá ao lado oposto; a entrada aponta o boss. O beco do meio tem 50% de ter a ponte; sem ponte, ela está do outro lado',
  G2_8: 'Dois quadrados: o 1º deserto, o 2º com prédios grandes; saída na borda mais distante do 2º. Caminho longo com pedras = leva à saída',
  G2_9_1: 'Prédios circulares e pontes; padrão 3-3-3: desce 3, sobe 3, desce 3, sobe. Siga o caminho longo do início até não dar; a escada fica colada a um prédio: contorne as casas',
  G2_12: 'Linear: carroças em movimento, sempre no sentido oposto à entrada. Jamanra só com o nível fechado: o magic pack garantido + nova instância pelo waypoint rende XP (não morra: o respawn não o renasce)',
  G3_1: 'Entre o campfire e a cidade costuma haver uma ponte (nem sempre)',
  G3_3: 'Acampamento: mate os raros do defensor e ele aponta a saída; voltando das Crypts você sai colado nela',
  G3_4: 'Zona opcional: o Rush pula. Sem padrão de layout conhecido; o baú raro da support fica num dos becos; a saída cai perto da saída das Jungle Ruins',
  G3_2_1: 'Cole numa parede: ela leva à saída; os checkpoints ficam na borda externa, não entre no meio',
  G3_5: 'O boss fica na direção para onde a entrada aponta, na borda do mapa; cole numa parede: passa por todos os encontros. O acampamento aqui só aponta o Temple of Chaos',
  G3_6_1: 'Siga a estrada principal e saia dela só ao ouvir o som de um core; morrer, resetar checkpoint ou sair da zona derruba os Soul Cores',
  G3_6_2: 'Espelhada: vá por fora, o meio nem sempre liga; Vaal Orb no meio. Ouça o som dos cores; com o 2º no lugar, Respawn at checkpoint abre na hora (não conferido)',
  G3_2_2: 'Layout fixo, quase sem bifurcação',
  G3_7: 'Zona opcional: o Rush pula. Cole no rio do meio até o fim dele, onde há um 50-50; ou cole numa parede: ela leva ao boss',
  G3_8: 'Dois blocos ligados por uma passagem com emboscada',
  G3_12: 'Triangular: o Sol é um triângulo duplo; subida reto da entrada (50%) ou num dos cantos. Ketzuli: congele antes de 10% e burste até 50% para pular o laser',
  G3_14: 'Mesmo mapa da Drowned City: blocos de pedra planos; se der para cruzar água, cruze sempre; sem estrada, vá para a direita. A T3 support da Viper é a única garantida do ato',
  G3_16: '2 idols atrás de portas aqui (os outros 2 em Utzaal); deu num templo lateral? Vá para o outro lado',
  G3_17: 'As duas metades são espelhadas. Doryani: pré-coloque o portal e não espere o loot cair',
  G4_1_1: 'Saia do cais no sentido oposto e abrace a parede: passa por todos os eventos. Falta XP? Shrine + jaulas com magic mobs rendem ~1 nível',
  G4_1_2: 'A lava corre em direção ao boss; abrace a parede até achar os Magma Twins (2 golems)',
  G4_7: 'Espiral anti-horária, ramais são becos sem saída; em alguns layouts dá para andar em loop',
  G4_5_1: 'Chapel Key some se sair da zona ou resetar checkpoint; 3 de 4 layouts: abrace uma parede (o oceano) até o Gate. A skill gem nível 13 da zona pede nível 52',
  G4_5_2: 'Linear: abrace a parede externa (onde as ondas batem); ondas dão slow, Silver Charm ignora',
  G4_2_1: 'Zona opcional: o Rush pula. Abrace a costa: sempre leva à saída',
  G4_2_2: 'Zona opcional: o Rush pula. Zona grande: corra a borda. Barco com loot explode e o portal do boss voltam você ao início',
  G4_3_1: 'Zona opcional: o Rush pula. O rio de lava leva ao boss; a parede direita passa pelo resto. O caranguejo raro não volta se você morrer ou resetar checkpoint',
  G4_3_2: 'Zona opcional: o Rush pula. Área circular/losango: boss do lado oposto à entrada',
  G4_4_1: 'Zona opcional: o Rush pula. Formato de trevo de 4 folhas; o miolo é a parede interna',
  G4_4_2: 'Parede externa o tempo todo: passa pelos 3 Totems, que ficam nos cantos; entregue os 3 de uma vez no fim',
  G4_8a: 'Antes fale com Hooded One e Makoru na cidade, senão não abre',
  G4_10: '3 seções; a do meio se atravessa em linha reta. Se perdido, abrace uma parede até o boss',
  G4_11_1a: 'Mecânica da liga costuma ficar no anel externo',
  G4_11_2: 'Viu um checkpoint no meio: ande na direção oposta a ele. Tavakai: as fases não têm a redução de dano do spawn, ataque na hora',
  P2_1: 'Hub sem waypoint: liga Bazaar, Pools of Khatal e Galai Gates',
  G3_9: 'Zona opcional: o Rush pula.',
  G4_4_3: 'Zona opcional: o Rush pula.',
  G2_9_2: 'A zona fica em baixo à direita; em todo 50-50 vá pelo lado do checkpoint e volte ao meio',
  G3_11: 'Pegou o coração? O 1º checkpoint cancela a animação. Não esqueça de voltar ao waypoint antes de seguir'
};
window.NAV_NOTE.G4_8b = window.NAV_NOTE.G4_8a;
window.NAV_NOTE.G4_11_1b = window.NAV_NOTE.G4_11_1a;
