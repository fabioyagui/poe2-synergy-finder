---
nome: Breach
grupo: liga
farm: breach
estado: permanente
atualizado: 2026-12-11
resumo: Fendas que abrem no mapa e soltam ondas de monstros enquanto o jogador avança; os splinters viram Breachstones, e os monstros raros dão Hiveblood para os catalisadores.
---

## O que é

Uma mão abre uma fenda no chão do mapa; enquanto o jogador fica dentro dela, a borda cresce e solta ondas de monstros de Breach. A fenda fecha sozinha: a recompensa depende de matar rápido e andar com ela. Os splinters juntam uma **Breachstone**, que abre a área do chefe. As **Breach Hives** são a versão maior com monstros raros (fonte da Farm, [VERIFY] nomes exatos na 1.0).

## Como entrar

- Mapa com Breach: aparece sozinho ou garantido por **Breach Tablet** numa Tower que cubra o mapa (aba Mecânicas da Farm).
- **Breachstone** para a área do chefe (Breachlord). Qual chefe e qual stone na 1.0: [VERIFY].
- Desde a 0.5.0 (notas 3932540): tablets do mesmo tipo somam o conteúdo; slot de tablet vazio dá conteúdo aleatório de outras mecânicas; tablets de liga não caem fora de mapa (Simulacrum, Abyssal Depths, Twisted Domain).

## Setup

Da estratégia *Breach Rare Monster Farming* do Maxroll (atualizado em 2026-09-03, 0.5.5; resumo em `private/farm/estrategias.md`), tudo [VERIFY] na 1.0 porque a árvore do atlas foi refeita:

- Atlas Master **Jado** (Partial Translations, Unexpected Missions); subárvore Breach com Shape the Chains e History.
- 1 tablet Wraeclast Besieged e 3 Breach Tablets com "+2 Rare Monsters when Stabilised" (a 0.5.5 reduziu o modificador de 1–3 para 1–2 e mudou os Unstable Breaches para raros em ondas de 5).
- Waystone T15 com raridade + efetividade somadas de 60% ou mais; cidades a 200% de Delirium (a névoa vem do Delirium Boss Rush).
- 1.0 (notas c683): chefes de pináculo de liga dão **3 pontos** da própria árvore de atlas (antes 6); a árvore central do atlas foi refeita com 75 pontos e os pontos vêm de mapas com ícone na fortaleza. Rever o setup inteiro no jogo.

## Como rodar

- Abrir a fenda e **andar com a borda**: a recompensa está em manter o Breach aberto e matar as ondas, não em limpar o mapa antes.
- Build de farm precisa de clear rápido em área grande e aguentar monstros raros com modificadores extras; é a estratégia de investimento alto do levantamento, para financiar a desbalanceada.
- Loop dos raros (Maxroll, 0.5.5): matar raros dá **Hiveblood** → **Lavish Wombgifts** no Monastery of the Keepers → catalisadores na **Genesis Tree**. [VERIFY] se o loop continua igual na 1.0.

## O que cai e como vira moeda

- **Splinters** e **Breachstones**, **Catalysts** (os Refined valem mais), fragmentos do Breachlord.
- Exchange do poe.ninja: tipo **Breach** (aba Preços da Farm dá o pico e o dia em que caiu à metade, por liga).
- Preços da Forbidden Rites em 2026-11-03 (poe.ninja, em divine): Refined Sibilant Catalyst 14,4; Refined Reaver 7,2; Breachstone 3,6; Breachlord Sac 20,2; os outros catalisadores abaixo de 1. Preços da 0.5.5, só como ordem de grandeza. [VERIFY] na 1.0.

## Dicas e armadilhas

- Preço de saída não é lucro por hora: só uma sessão cronometrada (aba Sessões da Farm) diz quanto rende.
- 1.0 (notas c683): corrigido o bug em que hideouts no atlas adicionavam mods a mapas ocultos, como Breach Cities não reveladas; visual dos Desecrated Breach Modifiers atualizado. Nenhuma mudança de recompensa descrita nas notas.
- A guia Essence of the Breach agora aplica +20% Maximum Quality como modificador fractured (notas c683): é item, não a mecânica, mas muda o que a saída de essences vale.

## Fontes

- 2026-12-08 · notas · GGG, Content Update 1.0.0 (c683): seções Endgame Changes, League Changes e Bug Fixes · confirmado como texto das notas; efeito no jogo [VERIFY]
- 2026-09-03 · guia · Maxroll, *Breach Rare Monster Farming* (0.5.5) · setup e loop · [VERIFY] na 1.0
- 2026-11-03 · preços · poe.ninja, exchange da Forbidden Rites · ordem de grandeza da 0.5.5
- 2026-05-30 · notas · GGG, Content Update 0.5.0 (3932540): regras de tablets · confirmado como texto das notas
- 2026-12-07 · Finder · aba Mecânicas da Farm (src/farm/mecanicas.py): entrada, saídas, alavancas e passivas de Atlas Master lidas do cliente
