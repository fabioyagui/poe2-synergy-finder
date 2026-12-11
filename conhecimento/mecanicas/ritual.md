---
nome: Ritual
grupo: liga
farm: ritual
estado: permanente
atualizado: 2026-12-11
resumo: Altares no mapa revivem os monstros em volta em ondas; o Tribute compra Omens e itens no fim, com adiar e rerolar. O Tribute não passa de um mapa para o outro.
---

## O que é

Mapas com **Ritual Altars**: ativar um altar prende o jogador num círculo e revive os monstros já mortos ali em ondas; cada altar seguinte revive também o que caiu nos anteriores, então o último é o maior. Matar dá **Tribute**, que compra as recompensas do altar no fim do mapa. A saída principal são os **Omens**, moeda de craft que vale a liga inteira.

## Como entrar

- Mapa com Ritual Altars; a **Ritual Tablet** garante Ritual nos mapas em volta da Tower e entra em qualquer mapa, por isso Ritual costuma correr em paralelo a outra estratégia (levantamento, `private/farm/estrategias.md`).
- Progressão da mecânica (Maxroll, 0.5.0): **Audience with the King** → **Rite of the Nameless** (6 mapas acessíveis) → **The Bodach**. 1.0 (notas c683): quem pega o primeiro Audience with the King sem ter conhecido Aoife é mandado a Caer Tarth.

## Setup

Do guia *Ritual* do Maxroll (reescrito em 2026-06-05 para a 0.5.0; a árvore do atlas da 1.0 foi refeita, então [VERIFY] cada nó):

- Passivas em volta de **Caer Tarth**: Reborn in Shadow, Bring Forth the Unseen, Royal Tithe primeiro.
- Pack size escala bem (mais monstros = mais Tribute); combina com Delirium.
- Nenhuma passiva de Atlas Master cita Ritual no cliente lido pelo Finder (aba Mecânicas da Farm): o Master é escolhido por outra mecânica do mesmo mapa.

## Como rodar

- Limpar o mapa antes de ativar os altares (os monstros mortos é que revivem), deixando o maior altar por último.
- Nas recompensas: **pegar** o que vale, **adiar** (defer) o que vale mais do que o Tribute que você tem, e **rerolar** quando a vitrine está ruim. O Tribute **não passa de um mapa para o outro**: gastar tudo antes de sair.
- Custo de adiar e quanto rerolar compensa: [VERIFY] por sessão.

## O que cai e como vira moeda

- **Omens** (exchange do poe.ninja tipo **Ritual**, conferido em 2026-12-06) e os itens comprados com Tribute.
- Preços da Forbidden Rites em 2026-11-03 (poe.ninja, divine): Sinistral Annulment 23,9; Sinistral Erasure 22,8; Dextral Erasure 17,4; Dextral Annulment 15,8; Whittling 14,6 (volume alto); Light 10,9; Chance 9,1; Head of the King 1,8. Ordem de grandeza da 0.5.5.
- Histórico das duas ligas 0.5 (Finder, 2026-12-10): Omen of Whittling **sobe a liga inteira** (1,3 → 14,5 div em 60 dias): é saída para segurar, não para vender no dia 1 (`metodo/gear.md` 9, `farm.md` Capital).

## Dicas e armadilhas

- 1.0 (notas c683): **saíram** os Omen of Chaotic Rarity, Chaotic Quantity, Chaotic Monsters e Chaotic Effectiveness. Estratégias da 0.5.5 que usavam esses omens para rolar Waystones (ex.: 200% Delirium Abyss) precisam de outro caminho [VERIFY].
- 1.0: corrigido o nó "Invigorated Sacrifices: Contrition" que não aplicava o dano a todas as skills dos altares; Petition Splinters presos na aba Ritual podem ser removidos.
- A build precisa aguentar o círculo fechado com todos os monstros revividos de uma vez: defesa antes de dano para esta mecânica.

## Fontes

- 2026-12-08 · notas · GGG, Content Update 1.0.0 (c683): League Changes e Bug Fixes · confirmado como texto das notas
- 2026-06-05 · guia · Maxroll, *Ritual* (0.5.0) · nós e loop · [VERIFY] na 1.0
- 2026-11-03 · preços · poe.ninja, exchange da Forbidden Rites · ordem de grandeza da 0.5.5
- 2026-12-10 · Finder · histórico do exchange (aba Preços da Farm), Omen of Whittling nas ligas 0.5 · confirmado nos dados do poe.ninja
- 2026-12-07 · Finder · aba Mecânicas da Farm (src/farm/mecanicas.py): entrada, saídas e exchange
