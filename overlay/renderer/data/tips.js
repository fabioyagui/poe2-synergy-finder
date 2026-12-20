/* Dicas de configuração e atalhos do jogo (editado à mão).
 * Fontes: "STOP Playing PoE2 Without These Settings & Shortcuts!" (Angormus, youtube.com/watch?v=M_D4v1Sq0l4,
 * transcrição automática, lida em 2026-12-04) e o coaching do GuyThatDies (CWXpG8alTBI, 2026-12-04: transparência
 * do mapa, hotkeys de atributo). Nomes de opções e teclas conforme o vídeo; NADA conferido no jogo. */
window.TIPS = {
  // Antes de começar: aparece em ⚙ e, no 1º passo da rota, na aba Itens.
  setup: [
    { t: 'Mapa: ligue a transparência de terreno (landscape transparency)', why: 'muitos tells da campanha só aparecem com ela; desligue no endgame' },
    { t: 'Input: tecla própria de dodge roll (o vídeo usa o botão 5 do mouse)', why: 'vem sem tecla por padrão' },
    { t: 'Input: mude "fechar toda a interface" (padrão Espaço) para outra tecla', why: 'senão o Espaço não rola/corre com o inventário ou um menu aberto' },
    { t: 'Input: teclas de alocação rápida de Str/Dex/Int na árvore', why: 'Ctrl+S (e as outras) aloca o atributo e confirma sem menu' },
    { t: 'Jogo: desligue as restrições de corte de gem e de equipar', why: 'corta a gem e veste a peça antes de ter nível ou atributo' },
    { t: 'Jogo: auto-equipar no 1º slot livre, pausa ligada; tremor de tela desligado', why: 'o tremor vem ligado por padrão' },
    { t: 'Áudio: canais de áudio em médio ou baixo', why: 'o som é processado mesmo mudo; baixar os canais dá FPS em combate' },
    { t: 'UI: ferramentas de navegação, mostrar sockets, descrição completa, moeda rápida (currency quick UI)', why: 'mostra os atalhos ao passar o mouse; identifica e rola strongbox/essence com a moeda' },
    { t: 'UI: destaque sempre para waypoints, vendedores e baús', why: '' },
    { t: 'UI: mini barra de vida sobre o personagem, números de vida e mana, barras de aliados e inimigos', why: 'vêm desligados por padrão' },
    { t: 'Chat: só convite de grupo e pedido de troca nas notificações', why: '' }
  ],
  // Atalhos nas cidades (clique com modificador em vez de abrir o menu do NPC).
  keys: [
    { k: 'Ctrl+clique no Hooded One', t: 'identifica tudo na hora' },
    { k: 'Alt+clique no Hooded One', t: 'abre a árvore já em modo de respec; Ctrl+clique no nó desaloca sem confirmar' },
    { k: 'Ctrl+clique num nó', t: 'aloca sem confirmar (também ao cortar gem)' },
    { k: 'Ctrl+Shift+clique esq./dir. num nó', t: 'ponto de conjunto de armas 1 / 2' },
    { k: 'Clique dir. nos numerais I/II do item', t: 'trava a mesma arma nos dois conjuntos (com a outra mão vazia; aparece a sombra da arma). Depois ligue cada skill a um conjunto só (Palsteron, 12/2026)' },
    { k: 'Alt+clique direito no gambler', t: 'abre o gamble' },
    { k: 'Ctrl ou Alt+clique no vendedor marcial', t: 'compra e venda direto' },
    { k: 'Ctrl+clique na vendedora caster', t: 'venda (desencantar); Alt+clique: compra e venda' },
    { k: 'Ctrl+clique na Ange', t: 'casa de câmbio de moeda (depois de falar com ela em Kingsmarch)' },
    { k: 'Inventário: clique dir. na gem, Ctrl+clique', t: 'vai para o 1º slot de skill livre' },
    { k: 'Shift+Alt+clique num item', t: 'checa o preço no mercado (trade)' }
  ],
  // Quem é quem por ato: gambler, vendedor marcial (armas e armaduras), vendedora caster (varinhas, cajados, flasks).
  npcs: {
    1: { gamble: 'Finn', martial: 'Renly', caster: 'Una' },
    2: { gamble: 'Risu', martial: 'Chabren', caster: 'Zarka' },
    3: { gamble: 'Alva', martial: 'Oswald', caster: 'Servi' },
    4: { gamble: 'Tujen', martial: 'Danig', caster: 'Rog', extra: 'Ange: câmbio de moeda' },
    6: { gamble: 'Ange', extra: 'Doryani: respec' }
  }
};
