/* Marcos da bússola por zona (editado à mão).
 * Fontes: Atos 1 a 4 reescritos em 2026-12-02 a partir do guia de campanha em vídeo do Angormus
 * (youtube.com/watch?v=tm2qTidRc2E, transcrição automática: nomes e direções podem ter erro de transcrição);
 * onde o vídeo não fala da zona, ficou a dica antiga de tools/rota/*.json (Campaign Codex, Mobalytics, Maxroll,
 * poe2wiki; datas em route.js -> sources). Interlúdios: só as dicas antigas. NADA aqui foi conferido no jogo.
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
    { d: 'WALL', t: 'Cole numa parede: acha todos os pontos' },
    { d: 'FIND', t: 'Entrada do Mud Burrow: tem checkpoint' },
    { d: 'HERE', t: 'Baú com skill gem nível 1 garantida' },
    { d: 'BOSS', t: 'Beira of the Rotten Pack' },
    { d: 'FIND', t: 'Entrada da Grelwood, na mesma volta' }
  ],
  G1_3: [
    { d: 'OPP', t: 'Vá o mais longe possível da entrada' },
    { d: 'FIND', t: 'Checkpoint = caminho certo; rastros do Devourer' },
    { d: 'BOSS', t: 'The Devourer; depois reporte a Renly' }
  ],
  G1_4: [
    { d: 'WP', t: 'Árvore com waypoint: costuma ser o 1º ponto' },
    { d: 'FIND', t: 'Cabana da Areagne: uma ponta do losango' },
    { d: 'HERE', t: 'Caldeirão: flasks médios; ela surge ao sair' },
    { d: 'FIND', t: 'Grim Tangle: outra ponta; o personagem fala perto' },
    { d: 'FIND', t: 'Único riacho da zona: rio acima até o Red Vale' },
    { d: 'HERE', t: 'Após o Red Vale: 3 Runed Spikes nos selos da árvore' }
  ],
  G1_5: [
    { d: 'FIND', t: '3 Obelisks of Rust: fazem som audível de longe' },
    { d: 'HERE', t: 'Abra os Refined Arms chests no caminho' },
    { d: 'BOSS', t: 'O 3º obelisco invoca o Rust King' }
  ],
  G1_6: [
    { d: 'HERE', t: 'Clique Una e atravesse as vinhas sem esperar' },
    { d: 'LOOP', t: 'Lado do checkpoint: espiral em volta da entrada' },
    { d: 'FWD', t: 'Sem espiral: siga para fora na mesma direção' },
    { d: 'BOSS', t: 'Checkpoint numa sala = chefe (support gem)' },
    { d: 'FIND', t: 'Saída p/ Cemetery: 3 em 4 vezes ao lado da arena' }
  ],
  G1_7: [
    { d: 'WP', t: 'Pegue o waypoint do início: não é automático' },
    { d: 'WALL', t: 'Cole na parede: 2 tumbas e o anel garantido' },
    { d: 'WALL', t: 'Mausoleum: 1/3 das vezes na parede da entrada' },
    { d: 'FIND', t: 'Deu a volta e faltou um ponto? Está no meio' },
    { d: 'HERE', t: 'Memorial Gate no início: volte pelos checkpoints' },
    { d: 'BOSS', t: 'Lachlann of Endless Lament' }
  ],
  G1_8: [
    { d: 'OPP', t: 'Arena no canto oposto (9 em 10 vezes)' },
    { d: 'FWD', t: 'Siga reto por um lado até achar outro canto' },
    { d: 'BOSS', t: 'Draven: sala com as costelas grandes' }
  ],
  G1_9: [
    { d: 'LR', t: 'Na junção do início, olhe os 2 lados' },
    { d: 'HERE', t: 'Haunted Treasure: dá support gem' },
    { d: 'WALL', t: 'Cole na parede no resto; há becos sem saída' },
    { d: 'BOSS', t: 'Asinia: a posição varia em cada layout' }
  ],
  G1_11: [
    { d: 'WALL', t: 'Cole na parede: passa por todos os pontos' },
    { d: 'FIND', t: 'Corredor comprido = Freythorn: entre e pegue o WP' },
    { d: 'FIND', t: 'Estrada: a placa aponta para Ogham Farmlands' },
    { d: 'FIND', t: 'Pegadas de sangue nos cadáveres apontam o Crowbell' },
    { d: 'BOSS', t: 'Crowbell; depois renasça no checkpoint p/ Farmlands' }
  ],
  G1_12: [
    { d: 'FIND', t: '3 rituais e um 4º maior, o do chefe' },
    { d: 'FIND', t: 'Ritual feito: as trilhas apontam os outros' },
    { d: 'HERE', t: 'Saliências do mapa costumam ter baú raro (cesto)' },
    { d: 'BOSS', t: 'King in the Mists: só após os 3 rituais' }
  ],
  G1_13_1: [
    { d: 'FWD', t: 'Bloqueio: aparece sempre, passe por ele' },
    { d: 'HERE', t: "Una's Home: Una's Lute (+2 pontos de weapon set)" },
    { d: 'WALL', t: 'Cole na parede; depois a estrada leva à saída' },
    { d: 'HERE', t: 'Opcional: cruze o meio do círculo na plantação' }
  ],
  G1_13_2: [
    { d: 'FWD', t: 'Siga a estrada até a Smithy (Smithing Tools)' },
    { d: 'WALL', t: 'Da Smithy, parede externa até o chefe' },
    { d: 'BOSS', t: 'The Executioner (support gem)' },
    { d: 'HERE', t: 'Alavanca depois da arena; FALE com Leitis' }
  ],
  G1_14: [
    { d: 'LR', t: 'No início um lado é sempre beco: vá pelo outro' },
    { d: 'WALL', t: 'Parede externa: passa pela forca e chega à saída' },
    { d: 'HERE', t: 'Forca: clique a corda por baixo (support gem)' }
  ],
  G1_15: [
    { d: 'WALL', t: '1º andar: anel externo; Candlemass (+20 vida)' },
    { d: 'FWD', t: '1º andar: cruze a ponte' },
    { d: 'OPP', t: '2º andar: cruze no sentido inverso do 1º' },
    { d: 'WALL', t: '2º andar: parede externa; saída num recuo, embaixo' },
    { d: 'FWD', t: '3º andar: passe pela mesa; o outro lado é beco' },
    { d: 'BOSS', t: 'Elevador desce ao Count Geonor' }
  ],
  // ---------------- Ato 2 ----------------
  G2_1: [
    { d: 'WALL', t: 'Cole na parede do lado do checkpoint' },
    { d: 'FIND', t: 'Lanças no chão: vá para o lado de onde vieram' },
    { d: 'FIND', t: 'Raiders camp (opcional): baú com support tier 2' },
    { d: 'BOSS', t: 'Rathbreaker: arena na direção das lanças' }
  ],
  G2_10_1: [
    { d: 'WALL', t: 'Cole numa parede e siga' },
    { d: 'HERE', t: 'Faridun War Cache: numa das 2 áreas abertas' },
    { d: 'FIND', t: 'Às vezes o Cache fica no trecho entre as duas' },
    { d: 'S', t: 'Última ponte + checkpoint: entrada da Mine' }
  ],
  G2_10_2: [
    { d: 'HERE', t: 'Elevador na entrada (ou renasça no checkpoint)' },
    { d: 'FIND', t: 'Essence of Insulation garantida, se cruzar com ela' },
    { d: 'N', t: 'Diamante: entra embaixo, boss no topo' },
    { d: 'BOSS', t: 'Rudja: saia da frente do lança-chamas; fale com Risu' }
  ],
  G2_2: [
    { d: 'WP', t: 'Waypoint' },
    { d: 'FWD', t: 'Viu escada: suba sempre, é o caminho da saída' },
    { d: 'FIND', t: 'Papéis e runas nas paredes levam a Balbala (opc.)' },
    { d: 'FIND', t: 'Magic pack + bell chest no fundo: gem nível 6 (opc.)' },
    { d: 'FWD', t: 'Escadas das Six Sisters: continue subindo' },
    { d: 'OPP', t: 'Saída para Halani Gates oposta à entrada' }
  ],
  G2_3: [
    { d: 'WP', t: 'Waypoint; invoque Asala para abrir os portões' },
    { d: 'FWD', t: 'Limpe os monstros para Asala abrir cada portão' },
    { d: 'FIND', t: 'Lim the Impaler e corpos empalados: armas marciais' },
    { d: 'BOSS', t: 'Jamanra: a luta só começa ao entrar na arena' },
    { d: 'HERE', t: 'Aviso de voltar à caravana: abra portal e volte' }
  ],
  G2_4_1: [
    { d: 'FIND', t: 'Cobras no caminho = você está indo para Kabala' },
    { d: 'LOOP', t: 'Kabala costuma ficar junto a uma parede: corra a borda' },
    { d: 'HERE', t: 'Prédio com baú secreto: amuleto mágico garantido' },
    { d: 'BOSS', t: 'Kabala' },
    { d: 'HERE', t: 'Depois: checkpoint de volta à entrada da Lost City' }
  ],
  G2_4_2: [
    { d: 'HERE', t: 'Gallery: o besouro dá uma jewel garantida' },
    { d: 'HERE', t: 'Tumba: Spirit Gem garantida' },
    { d: 'LR', t: 'Ponte para a 2ª metade: 50/50 esquerda ou direita' },
    { d: 'WALL', t: '2ª metade: cole na parede do fundo até a saída' }
  ],
  G2_4_3: [
    { d: 'WALL', t: 'Cole na parede externa: acha quase tudo' },
    { d: 'FIND', t: 'Estátuas de pedra: support nível 2 garantido' },
    { d: 'FWD', t: 'Ponte com magic pack leva à outra seção (há 2)' },
    { d: 'HERE', t: 'Elemental Offering: escolha o anel (fogo/frio/raio)' },
    { d: 'BOSS', t: 'Azarian' },
    { d: 'HERE', t: 'Water Goddess: vá à borda do fundo do leito' }
  ],
  G2_5_1: [
    { d: 'WALL', t: 'Cole na parede externa: acha quase tudo' },
    { d: 'HERE', t: 'Abyss: recompensa garantida (Gnawed Jawbone)' },
    { d: 'HERE', t: 'Lightless Passage (opc.): até Well of Souls e volte' },
    { d: 'FIND', t: 'Fossilized Memorial (segredo): support nível 2' },
    { d: 'OPP', t: 'Bone Pits pela parede oposta ao waypoint' }
  ],
  G2_5_2: [
    { d: 'WP', t: 'Waypoint; mate hienas até cair o Sun Clan Relic' },
    { d: 'FWD', t: 'Parte 2: reto a partir da entrada ou perpendicular' },
    { d: 'FIND', t: 'Fogos verdes que acendem ao passar = caminho certo' },
    { d: 'FIND', t: 'Checkpoint no caminho = só um baú raro ao lado' },
    { d: 'BOSS', t: 'Iktab e Ekbab: mate um deles logo' }
  ],
  G2_6: [
    { d: 'WP', t: 'Waypoint; 3 caminhos, cada um com área lateral' },
    { d: 'FIND', t: 'Laterais: Essence, Relic Altar e baú raro' },
    { d: 'HERE', t: 'Relic Altar: encaixe os relics (+1 charm slot)' },
    { d: 'HERE', t: 'Abyss: Gnawed Rib garantido' },
    { d: 'LOOP', t: 'Corra a borda: 3 Ancient Seals junto a checkpoints' },
    { d: 'FWD', t: 'Entrada do Titan Grotto abre ao passar junto dela' }
  ],
  G2_7: [
    { d: 'FIND', t: 'Achou a ponte do meio = caminho certo' },
    { d: 'HERE', t: 'Titan sword: sempre dá um Lesser Iron Rune' },
    { d: 'FWD', t: 'Escadas = você está chegando no boss' },
    { d: 'BOSS', t: 'Zalmarath: fique na axila dele, quase não acerta' }
  ],
  G2_8: [
    { d: 'N', t: 'Do início, siga reto para cima' },
    { d: 'WALL', t: 'Artificer garantido (opc.): paredes do início' },
    { d: 'FIND', t: 'Chão verde e sujo = Watchful Twins (Djinn Barya)' },
    { d: 'FIND', t: 'Fallen Dekhara: base de um prédio redondo' },
    { d: 'FWD', t: 'Lanternas e estrada levam à saída (Path of Mourning)' }
  ],
  G2_9_1: [
    { d: 'OPP', t: 'Prédios circulares e pontes: saída do lado oposto' },
    { d: 'FIND', t: 'Vãos no piso: Pounce/Leap Slam cruza; senão dê a volta' },
    { d: 'HERE', t: 'Shifting Vases: urna no meio + 4 baús; support nv 2' }
  ],
  G2_9_2: [
    { d: 'WP', t: 'Waypoint' },
    { d: 'HERE', t: 'Sisters of Garukhan: res. a raio; estátuas atacam' },
    { d: 'OPP', t: 'Vá ao extremo oposto da zona' },
    { d: 'WALL', t: 'Lá, cole na parede até achar o boss' },
    { d: 'BOSS', t: 'Tor Gul: não fique no sopro de fogo' }
  ],
  G2_12: [
    { d: 'OPP', t: 'Linear: oposto à entrada até a carroça da frente' },
    { d: 'BOSS', t: 'Jamanra, the Abomination' }
  ],
  // ---------------- Ato 3 ----------------
  G3_1: [
    { d: 'FWD', t: 'Pelo meio da zona: Rootdredge (skill gem nível 9)' },
    { d: 'LOOP', t: 'Na borda: campfire Azak com 2 raros e um cesto' },
    { d: 'HERE', t: 'Mate os 2 e abra o cesto: Lesser Jeweller Orb' },
    { d: 'LOOP', t: 'Siga pela borda até a saída para a cidade' }
  ],
  G3_3: [
    { d: 'FWD', t: 'Da entrada, siga reto: checkpoint com o waypoint' },
    { d: 'FIND', t: 'Cobras no chão levam à entrada das Venom Crypts' },
    { d: 'HERE', t: 'Voltando das Crypts você sai colado na saída' },
    { d: 'FIND', t: 'Silverfist no meio da zona (2 pts de weapon set)' },
    { d: 'LR', t: 'Saída: contorne, fica logo à esquerda ou direita' }
  ],
  G3_4: [
    { d: 'FIND', t: 'Sarcófagos: baú raro com support gem nível 3' },
    { d: 'FIND', t: 'Abyss garantido: baú com osso de desecration' },
    { d: 'HERE', t: 'Cadáver: Corpse-snake Venom; entregue a Servi' },
    { d: 'HERE', t: 'Saída ao lado do cadáver (cai perto da saída das Ruins)' }
  ],
  G3_2_1: [
    { d: 'WP', t: 'Waypoint (Alva e Matlan Waterways ao lado)' },
    { d: 'WALL', t: 'Cole numa parede: ela leva à saída' },
    { d: 'FIND', t: 'Acampamento: mate os raros e apontam a saída' },
    { d: 'FIND', t: 'Chão muda de areia p/ selva: Wetlands por perto' },
    { d: 'HERE', t: 'Com o Large Soul Core: abra a entrada submersa' }
  ],
  G3_5: [
    { d: 'WALL', t: 'Cole numa parede: passa por todos os encontros' },
    { d: 'FIND', t: 'Acampamento aqui só aponta o Temple of Chaos' },
    { d: 'N', t: 'Temple of Chaos: entre, pegue o waypoint e volte' },
    { d: 'W', t: 'Arena de Xyclucian virada para a esquerda/oeste' },
    { d: 'BOSS', t: 'Xyclucian: dropa o Chimeral Inscribed Ultimatum' }
  ],
  G3_6_1: [
    { d: 'LR', t: '1ª seção: Small Soul Core numa das salas' },
    { d: 'HERE', t: 'Volte e ponha o core no altar de pedra' },
    { d: 'FWD', t: 'Siga a estrada principal: ela leva à saída' },
    { d: 'FIND', t: 'Saia da estrada só p/ pegar os Soul Cores' },
    { d: 'FIND', t: 'Blackjaw (+10% fire res): quase sempre perto da saída' },
    { d: 'FWD', t: 'Sanctum no fim da estrada principal' }
  ],
  G3_6_2: [
    { d: 'FWD', t: 'Por fora, pela área aberta, até o checkpoint' },
    { d: 'HERE', t: 'Gerador no checkpoint: pede um Medium Soul Core' },
    { d: 'FIND', t: 'Sem core? Resete no checkpoint até ver um no minimapa' },
    { d: 'HERE', t: 'Vá por checkpoint ao gerador do outro lado' },
    { d: 'BOSS', t: 'Volte ao boss (Zicoatl): dropa o Large Soul Core' }
  ],
  G3_2_2: [
    { d: 'FWD', t: 'Layout fixo: passe por cima das placas de pressão' },
    { d: 'HERE', t: 'Filho morto da Servi: invoque Servi (cinto raro)' },
    { d: 'WP', t: 'Waypoint do meio: daqui se entra no Azak Bog' },
    { d: 'FWD', t: 'Depois do Bog: siga o layout fixo pelas pontes' },
    { d: 'HERE', t: 'Alavanca do canal (dá p/ abrir portal enquanto puxa)' }
  ],
  G3_7: [
    { d: 'NW', t: 'P/ cima e esquerda (espelhado: cima e direita)' },
    { d: 'WALL', t: 'Ou cole numa parede: ela leva ao boss' },
    { d: 'FIND', t: 'Flameskin ritual: acenda todos (fire res + raridade)' },
    { d: 'BOSS', t: 'Ignagduk: Gemrot Skull e a lança p/ Servi (charm)' }
  ],
  G3_8: [
    { d: 'S', t: 'Pegue o caminho de baixo' },
    { d: 'E', t: 'Reto p/ a direita; só suba quando for obrigado' },
    { d: 'FIND', t: 'Salas com porta: baú raro (opcional)' },
    { d: 'FWD', t: 'Molten Vault em frente (sem salto: desvio à esquerda)' },
    { d: 'FWD', t: 'Depois do Vault: siga a estrada até Apex of Filth' },
    { d: 'WP', t: 'Temple of Kopec: entre pelo waypoint daqui' }
  ],
  G3_9: [
    { d: 'FIND', t: '2 Frost Cores pelo caminho (layout quase fixo)' },
    { d: 'SE', t: 'Boss embaixo à direita: puxe a alavanca do portão' },
    { d: 'HERE', t: 'Antes do boss: volte por checkpoint aos altares' },
    { d: 'HERE', t: 'Frost Core no altar: 1º support gem 3, 2º anel raro' },
    { d: 'BOSS', t: 'Mektul: afaste-o do ouro derretido; pegue o Hammer' }
  ],
  G3_11: [
    { d: 'FWD', t: 'Cauldron Keeper: reto, logo depois da estátua' },
    { d: 'FIND', t: '3 cogumelos diferentes (dos monstros): flasks' },
    { d: 'W', t: 'Vá p/ a esquerda, depois p/ fora, e faça a curva' },
    { d: 'FWD', t: 'Siga reto: boss antes ou depois do meio da zona' },
    { d: 'BOSS', t: 'Queen of Filth; depois, checkpoint até o waypoint' }
  ],
  G3_12: [
    { d: 'FWD', t: 'Reto da entrada pelo Sol: 50% a subida está ali' },
    { d: 'LR', t: 'Senão: esquerda ou direita, subida num dos cantos' },
    { d: 'FWD', t: '2º andar: boss do outro lado da fenda (salte)' },
    { d: 'BOSS', t: 'Ketzuli, High Priest of the Sun' },
    { d: 'HERE', t: 'Fale com Alva na plataforma e saia por portal' }
  ],
  G3_14: [
    { d: 'WP', t: 'Checkpoint e waypoint na entrada' },
    { d: 'NE', t: 'P/ cima e direita sempre que der (ou siga a estrada)' },
    { d: 'FWD', t: 'Dá p/ cruzar água? Cruze sempre' },
    { d: 'FIND', t: 'Portas: 2 idols + baú raro (4 idols = 20 mil gold)' },
    { d: 'BOSS', t: 'Viper Napuatzi no fim da estrada' },
    { d: 'LR', t: 'Vire à direita ou esquerda: subida após um checkpoint' }
  ],
  G3_16: [
    { d: 'N', t: 'Suba até a plataforma de adoração' },
    { d: 'FWD', t: 'Passe sempre pela área do checkpoint' },
    { d: 'LR', t: 'Deu num templo lateral? Vá p/ o outro lado' },
    { d: 'FIND', t: 'Mate um Vaal Goliath: Sacrificial Heart' },
    { d: 'LR', t: 'Altar de sacrifício: numa das bordas da 2ª metade' },
    { d: 'HERE', t: 'Use o coração; checkpoint e saída: Black Chambers' }
  ],
  G3_17: [
    { d: 'LR', t: 'Da entrada: oeste ou p/ cima (lados espelhados)' },
    { d: 'FWD', t: '1ª travessia' },
    { d: 'FWD', t: '2ª travessia, um pouco deslocada, com checkpoint' },
    { d: 'FWD', t: 'Vá p/ o meio da zona e alinhe: checkpoint do boss' },
    { d: 'BOSS', t: 'Doryani' }
  ],
  // ---------------- Ato 4 ----------------
  G4_1_1: [
    { d: 'WALL', t: 'Abrace a parede: passa por todos os eventos' },
    { d: 'HERE', t: 'Map Piece no trecho inicial: Flayed Sailor' },
    { d: 'HERE', t: 'Voltaxic Spire ao lado de um checkpoint: clique (buff)' },
    { d: 'HERE', t: "Fossilized Formation no Delving Site: Jeweller's Orb" },
    { d: 'HERE', t: 'Beast Pen: solte Nimbok (Support Gem tier 4)' },
    { d: 'BOSS', t: 'Blind Beast antes da saída; depois Volcanic Warrens' }
  ],
  G4_1_2: [
    { d: 'WALL', t: 'Abrace a parede até achar os Magma Twins (2 golems)' },
    { d: 'HERE', t: 'Morto por último: Lightning = Topaz, Fire = Ruby Ring' },
    { d: 'FWD', t: 'Siga o sentido em que a lava corre até o boss' },
    { d: 'BOSS', t: 'Krutog' }
  ],
  G4_7: [
    { d: 'FWD', t: 'Espiral anti-horária; os ramais são becos sem saída' },
    { d: 'HERE', t: 'Checkpoint numa caverna: Shrine (guarde p/ o boss)' },
    { d: 'HERE', t: 'Outro checkpoint em caverna: Map Piece (Corpse Nest)' },
    { d: 'BOSS', t: 'Scourge of the Skies: fique atrás dele, fuja do slam' }
  ],
  G4_5_1: [
    { d: 'WALL', t: '3 de 4 layouts: abrace uma parede até o Prison Gate' },
    { d: 'HERE', t: 'Prison Gate (bloco distinto): alavanca ou salte o vão' },
    { d: 'HERE', t: 'Mate Necromancers no caminho: dropam a Chapel Key' },
    { d: 'WALL', t: 'Parede externa leva à porta da Chapel' },
    { d: 'HERE', t: 'Chapel: Goddess of Justice (bônus permanente de flask)' },
    { d: 'FIND', t: 'Desça a escada: saída para Solitary Confinement' }
  ],
  G4_5_2: [
    { d: 'WALL', t: 'Linear: abrace a parede externa até o boss' },
    { d: 'FWD', t: 'Grades: salte/pounce por elas mirando a ~45°' },
    { d: 'HERE', t: 'Alavancas: clique e role para cortar a animação' },
    { d: 'BOSS', t: 'The Prisoner: balista a ~50%, ~25% e no final' }
  ],
  G4_2_1: [
    { d: 'WALL', t: "Abrace a costa: sempre leva à saída (Journey's End)" },
    { d: 'HERE', t: "Smuggler's Stash junto a um checkpoint: Map Piece" }
  ],
  G4_2_2: [
    { d: 'HERE', t: 'Na chegada: invoque Tujen' },
    { d: 'FIND', t: 'Barco com loot explode: joga você no início da zona' },
    { d: 'LOOP', t: 'Corra a borda da zona até o boss (zona grande)' },
    { d: 'BOSS', t: 'Captain Hartlin; o portal volta ao início da zona' },
    { d: 'HERE', t: 'Verisium com Dannig (cidade); liberte, mate Omniphobia' },
    { d: 'HERE', t: 'Fale com Tujen na cidade: 2 pontos de weapon set' }
  ],
  G4_3_1: [
    { d: 'WALL', t: 'Abrace uma parede' },
    { d: 'HERE', t: 'Caranguejo raro: Support Gem tier 4 (só 1 tentativa)' },
    { d: 'N', t: 'Great White One no norte da ilha: costa NE ou NW' },
    { d: 'HERE', t: 'Vá até a beira da água para invocar o tubarão' },
    { d: 'HERE', t: 'Petrified Pirate: 4º Map Piece' },
    { d: 'FWD', t: 'Corais ao longo do caminho: Singing Caverns' }
  ],
  G4_3_2: [
    { d: 'FIND', t: 'Lado do waypoint com um recuo na parede: vá por ele' },
    { d: 'WALL', t: 'Parede externa: passa pelo Beckoning Clam' },
    { d: 'HERE', t: 'Clam: mate o que sair e o raro; Humming Pearl p/ Rog' },
    { d: 'FIND', t: 'Siga o canto da sereia: mais alto = mais perto' },
    { d: 'BOSS', t: 'Diamora; depois FALE com Matiki (senão não embarca)' }
  ],
  G4_4_1: [
    { d: 'HERE', t: 'Na entrada: olhe o Well of Passing' },
    { d: 'WALL', t: 'Abrace a parede interna (o miolo) pelos testes' },
    { d: 'HERE', t: 'Cachoeira no caminho: segredo atrás (Skill Gem 12)' },
    { d: 'WALL', t: 'Após o 3º teste: parede EXTERNA até o Silent Hall' },
    { d: 'HERE', t: 'Silent Hall: preste respeito (F): mana máxima' },
    { d: 'WALL', t: 'Volte à parede interna: saída p/ Halls of the Dead' }
  ],
  G4_4_2: [
    { d: 'WALL', t: 'Parede externa o tempo todo: passa pelos 3 Totems' },
    { d: 'HERE', t: '1º Totem: Dex ou res. a raio' },
    { d: 'HERE', t: '2º Totem: Int ou res. a frio' },
    { d: 'HERE', t: '3º Totem: Str ou res. a fogo' },
    { d: 'WALL', t: 'Após o 3º: parede interna até Yama, the White' },
    { d: 'BOSS', t: 'Yama, the White (dano chaos): pegue a Silver Coin' }
  ],
  G4_4_3: [
    { d: 'N', t: 'Suba até Navali: Tattoo of Hinekora (2 weapon set)' }
  ],
  G4_8a: [
    { d: 'HERE', t: 'Igreja: mate o pack todo antes de resetar checkpoint' },
    { d: 'FWD', t: 'Atravesse a cidade em linha reta até o portão' },
    { d: 'WALL', t: 'Parede externa (penhasco): Evening Bell, 3 Exalted' },
    { d: 'WALL', t: 'Parede interna, até o fundo: sino com 3 Regal' },
    { d: 'WALL', t: 'Volte à parede externa e siga até o boss' },
    { d: 'BOSS', t: 'Torvian; depois entre na Excavation' }
  ],
  G4_10: [
    { d: 'NW', t: 'Seção 1: suba para ~11h; a saída fica perto' },
    { d: 'FIND', t: 'Checkpoint entre as seções: confirma o layout' },
    { d: 'FWD', t: 'Seção 2: atravesse reto; sai no sentido em que entrou' },
    { d: 'WALL', t: 'Seção 3 (ou se perdido): abrace uma parede até o boss' },
    { d: 'BOSS', t: 'Benedictus: fuja das áreas onde caem os pilares' }
  ],
  G4_11_1a: [
    { d: 'FWD', t: 'Saia do prédio e passe o portão da cerca' },
    { d: 'LOOP', t: 'Abrace a parede externa até o Heart of the Tribe' }
  ],
  G4_11_2: [
    { d: 'FWD', t: 'No início: cruze a linha do waypoint; se não der, reto' },
    { d: 'FWD', t: 'Sempre morro acima' },
    { d: 'OPP', t: 'Checkpoint no meio da zona = caminho errado: volte' },
    { d: 'BOSS', t: 'Tavakai: boss final do Ato 4' }
  ],
  // ---------------- Interlúdios (fontes fracas em layout: poucos marcos; o vídeo não cobre) ----------------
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
  G1_3: 'A zona corre numa direção cardinal só: descubra qual e siga reto',
  G1_4: 'Pontos em losango a partir da árvore; Brambleghast é opcional',
  G1_11: 'Saídas: Freythorn e Ogham Farmlands; tenente opcional (support gem)',
  G1_12: 'Trilhas no chão saem do ritual feito e apontam os demais',
  G1_13_1: 'Tenente do círculo na plantação dá skill gem nível 4',
  G1_14: 'Zona em U: veja para que lado o U abre',
  G2_1: 'Raiders camp muda de lugar; colar na parede é a melhor chance',
  G2_10_1: 'Duas áreas abertas com um trecho estreito entre elas',
  G2_4_1: 'Kabala raramente fica no meio da zona',
  G2_4_2: 'Duas metades ligadas por uma ponte',
  G2_4_3: 'Duas seções ligadas por 2 pontes com magic packs',
  G2_5_1: 'Sem padrão: a parede externa passa pelo que importa',
  G2_7: 'Layout complicado, em duas seções',
  G2_8: 'Dois quadrados: o 1º deserto, o 2º com prédios grandes',
  G2_9_1: 'Padrão 3-3-3: desce 3, sobe 3, desce 3, sobe',
  G3_1: 'Entre o campfire e a cidade costuma haver uma ponte (nem sempre)',
  G3_3: 'Acampamento: mate os raros do defensor e ele aponta a saída',
  G3_4: 'Sem padrão de layout conhecido',
  G3_6_1: 'Morrer, resetar checkpoint ou sair da zona derruba os Soul Cores',
  G3_6_2: 'Espelhada: vá por fora, o meio nem sempre liga; Vaal Orb no meio',
  G3_2_2: 'Layout fixo, quase sem bifurcação',
  G3_8: 'Dois blocos ligados por uma passagem com emboscada',
  G3_12: 'Triangular: o Sol é um triângulo duplo, subida no centro ou canto',
  G3_14: 'Mesmo mapa da Drowned City: blocos de pedra planos',
  G3_16: '2 idols atrás de portas aqui (os outros 2 em Utzaal)',
  G3_17: 'As duas metades são espelhadas',
  G4_2_2: 'Uma das maiores zonas do ato',
  G4_5_1: 'Chapel Key some se sair da zona ou resetar checkpoint',
  G4_5_2: 'Ondas dão slow; Silver Charm ignora',
  G4_7: 'Em alguns layouts dá para andar em loop na espiral',
  G4_1_2: 'A lava corre em direção ao boss',
  G4_3_1: 'Caranguejo raro não volta se morrer ou resetar checkpoint',
  G4_4_1: 'Formato de trevo de 4 folhas; o miolo é a parede interna',
  G4_8a: 'Antes fale com Hooded One e Makoru na cidade, senão não abre',
  G4_10: '3 seções; a do meio se atravessa em linha reta',
  G4_11_1a: 'Mecânica da liga costuma ficar no anel externo',
  G4_11_2: 'Viu um checkpoint no meio: ande na direção oposta a ele'
};
window.NAV_NOTE.G4_8b = window.NAV_NOTE.G4_8a;
window.NAV_NOTE.G4_11_1b = window.NAV_NOTE.G4_11_1a;
