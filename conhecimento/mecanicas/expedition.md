---
nome: Expedition
grupo: liga
farm: expedition
estado: permanente
liga_origem: Runes of Aldur
atualizado: 2026-12-11
resumo: Explosivos detonam Remnants e Markers num sítio de escavação; Runic Monsters e baús soltam Artifacts, a moeda dos vendedores da Expedition. Entrou no jogo com a Runes of Aldur (0.5.0) e virou permanente na 0.5.5.
---

## O que é

Um sítio de escavação no mapa: o jogador coloca um número limitado de **Explosives** sobre **Markers** (monstros, baús) e **Remnants** (modificadores que valem para o que explodir depois deles na corrente), detona e enfrenta os **Runic Monsters**. A recompensa são **Artifacts**, gastos nos vendedores da Expedition, e **Logbooks**, que abrem uma área própria (Grand Expedition).

## Como entrar

- Mapa com Expedition; **Expedition Tablet** garante nos mapas em volta da Tower (0.5.5, notas 4000864: tablets de Expedition caem em Standard e nas ligas novas, não na Runes of Aldur).
- **Logbook** para a área própria. Os modificadores especiais da Aldur's Saga aparecem naturalmente nas Grand Expeditions por Logbook (0.5.5).
- Campanha: Expedition aparece do Ato 4 em diante (0.5.5); o **Verisium Anvil** é liberado pela missão The Runeseeker no Ato 4 fora da Runes of Aldur.

## Setup

- Subárvore **Expedition** do atlas (o cliente lido pelo Finder tem a subárvore). 1.0 (notas c683): a mudança de 6 para 3 pontos por chefe de pináculo de liga **não vale para Expedition**.
- Atlas Masters que citam a mecânica no cliente (vínculo por palavra, pista): **Hilda: Scarred Lands**; **Jado: Eastern Knowledge**, que a 1.0 **substituiu por Secrets of the Azmeri** (notas c683): o vínculo Jado → Expedition deixa de existir no jogo [VERIFY] no cliente 1.0.
- Levantamento de 2026-11-03: só fontes fracas (sites de venda de moeda, "Azurite City a 200% de Delirium"); sem guia de referência. Achar fonte melhor antes de montar estratégia.

## Como rodar

- Ordem da corrente: Remnants que aumentam recompensa antes dos Markers; Remnants com penalidades que a build não aguenta (imune a um tipo de dano, por exemplo) ficam fora da corrente. [VERIFY] a lista de Remnants perigosos na 1.0.
- Explodir o máximo de Markers com os Explosives que o sítio dá; Runic Monsters são os que pagam.
- 1.0: a colisão dos Dormant Burrowers nas Grand Expeditions foi removida (Sloughed Gully), não bloqueiam mais a passagem.

## O que cai e como vira moeda

- **Artifacts** (moeda dos vendedores: Dannig, Farrow e os outros), **Logbooks**, **Verisium** (Remnants de Verisium para o Anvil).
- Exchange do poe.ninja: tipos **Expedition** e **Verisium**.
- Preços da Forbidden Rites em 2026-11-03 (poe.ninja, divine): Perfect Flux 46,3 (volume 842), Uhtred's Saga 1,9, Expedition Logbook 0,19. Ordem de grandeza da 0.5.5.

## Dicas e armadilhas

- O valor dos Artifacts depende de haver quem compre: item sem comprador fica fora da receita (método, `farm.md`).
- A ligação Verisium → Expedition no Finder vem do stat da passiva do Jado (expedition2_remnant): pista do leitor, não regra do jogo [VERIFY].

## Fontes

- 2026-12-08 · notas · GGG, Content Update 1.0.0 (c683): Endgame Changes (Expedition fora da mudança de pontos; Eastern Knowledge substituído) e League Changes · confirmado como texto das notas
- 2026-09-05 · notas · GGG, 0.5.5 Forbidden Rites (4000864): Expedition vira conteúdo permanente, tablets, Verisium Anvil, Aldur's Saga · confirmado como texto das notas
- 2026-05-30 · notas · GGG, Content Update 0.5.0 (3932540): Expedition Remnants virando Remnants da Runes of Aldur · confirmado como texto das notas
- 2026-11-03 · preços · poe.ninja, exchange da Forbidden Rites · ordem de grandeza da 0.5.5
- 2026-12-07 · Finder · aba Mecânicas da Farm (src/farm/mecanicas.py) · [VERIFY] vínculos de Atlas Master
