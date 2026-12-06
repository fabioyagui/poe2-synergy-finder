# Comparação: Oracle Werewolf (poe.ninja 2c6b6) × Oracle de plantas (guia) × Infernalist da planilha (2026-12-06)

Pergunta do autor: o PoB `https://poe.ninja/poe2/pob/2c6b6` é melhor que a build de plantas
(`builds-teste/plant-oracle-druid-leveling-build-guide/`)? Depois chegou uma planilha (guia de campanha em chinês,
"0-MAP 3H50M") cujo personagem é `https://poe.ninja/poe2/pob/2c3af`.

Tudo medido no PoB 2 instalado pelo lab do Finder, com a config da faixa (`stages.stage_config`: inimigo comum, nível
do inimigo = nível da build, penalidade de resistência da faixa; cargas e sangramento desligados). Números do PoB nas
condições ditas, não desempenho no jogo.

## O que cada uma é

| Build | Classe | Nível | Skill principal | Gear | Árvore |
|---|---|---|---|---|---|
| 2c6b6 | Druid Oracle | 73 | Oil Barrage (Wyvern, cospe óleo; canaliza com Power Charges), Rend, Cross Slash, Pounce, marcas | raros de 6–7 afixos (degrau 3), Cruel Talisman | 110 pontos em 96 disponíveis (plano, não personagem) |
| plantas (guia) | Druid Oracle | 75 | Entangle, Thrashing Vines, Ravenous Swarm, Thunderstorm em Cast on Critical | bases brancas do guia (degrau 1) | 81 pontos de 98 (o plano do guia acaba em 81) |
| 2c3af (planilha) | Witch Infernalist | 51 | Ember Fusillade (Demon Form), Essence Drain, Frost Bomb, Orb of Storms | raros e mágicos (staff +2 fogo, 56% fire), degrau 2–3 | 90 pontos em 66 disponíveis |

## Medidas

| Build | Condição | DPS da skill principal | Outras | EHP |
|---|---|---|---|---|
| 2c6b6 | gear raro do PoB, L73, −60 | Oil Barrage 136 900 | Rend 39 400 · Cross Slash 11 100 · Pounce 5 200 | 7 937 |
| 2c6b6 | **gear branco** (as mesmas bases sem afixo), L73, −60 | Oil Barrage 29 600 | Rend 8 600 · Cross Slash 2 400 | 1 485 |
| plantas | gear branco do guia, L75, −60 | Entangle 1 359 | Thrashing Vines 2 378 · Thunderstorm 755 · Ravenous Swarm 71 por enxame (minion) | 994 |
| 2c3af | gear do PoB, L51, −30 | Ember Fusillade 8 620 (9 050 com ignite) | Essence Drain 750 | 1 652 |

Para comparar com a de plantas: o guia de plantas é todo em base branca, então o Werewolf foi medido também com as
mesmas bases brancas (`builds-teste/ninja-2c6b6-oracle-werewolf-gear-branco-l73.xml`). Mesmo assim ele tem 110 pontos
de árvore contra 81 do guia; essa parte da diferença não foi separada. Com gear branco: Oil Barrage ~12× o melhor
número das plantas (Thrashing Vines), Rend ~3,6×, EHP 1,5×.

Oil Barrage no PoB: 3 projéteis a 4,8 por segundo. O modo canalizado consome Power Charges; a build as produz com
Wing Blast (stun pesado) e Charged Mark. Desligar `usePowerCharges` na config não mudou o número: [VERIFY] qual modo o
PoB está medindo.

## Juiz (trilha starter)

- 2c6b6: reprovada. 110/96 pontos; dois mods acima do tier do item level (botas ilvl 35 com +89 vida, cinto ilvl 53
  com +115 vida: PoB montado à mão, não personagem real); config com Power/Frenzy/Endurance Charges e sangramento
  ligados sem produtor; 3 marcas (só uma ativa); Cold 60 e Lightning 73 abaixo de 75; vida+ES 2 287 < 2 500.
  Mesmo support em dois grupos (Mark for Death, Eternal Mark, Cooldown Recovery II, Elemental Armament II,
  Prolonged Duration II) [VERIFY in game].
- 2c3af: reprovada. 90/66 pontos; staff ilvl 6 com 76% spell damage (tier exige ilvl 8); anel ilvl 54 no L51; 4
  supports na campanha; mana 66,6/s contra 41,7/s de regen; vida+ES 1 030 < 1 600.
- plantas (juiz anterior, `juiz.json` da pasta): abaixo da meta de vida nas faixas altas e sem resistência
  (base branca).

## Conclusão

- Para o personagem do autor (Druid, Oracle, SSF), o Werewolf 2c6b6 é a única das duas que serve sem recomeçar:
  mesma classe e mesma ascendência, a troca é um respec de árvore e gems (`metodo/trilhas.md`, regra 1).
- No PoB ele é muito mais forte que o guia de plantas com gear igual (branco): a diferença não vem do gear raro do
  PoB, vem das skills (Oil Barrage, Rend) e dos 29 pontos a mais de árvore. O guia de plantas no L75 mede 1,4–2,4k de
  DPS em qualquer skill, com o inimigo comum.
- O gear do 2c6b6 é degrau 3 (raros de 6–7 afixos com vida, resistência e dano no talismã): a build publicada não é
  SSF; a versão branca é a referência do que a mecânica dá sozinha.
- A planilha é um guia de campanha de Witch Infernalist (Demon Form + Ember Fusillade): outra classe, só vale para
  outro personagem (`trilhas.md`, passo 4: discutir antes de trocar de classe).
- Não medido pelo PoB: limpeza, mobilidade do shapeshift, sustentação de Power Charges para a canalização, custo de
  mana do Cross Slash (99 por uso).

Arquivos: `builds-teste/ninja-2c6b6-oracle-werewolf-gear-branco-l73.*` (XML, código do PoB, log); os PoBs originais
ficaram fora do repositório (dados baixados).
