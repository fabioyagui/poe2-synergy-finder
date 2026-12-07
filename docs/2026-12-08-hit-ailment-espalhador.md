# Hit raro + ailment + espalhador (2026-12-08)

Uma busca por cadeias de três peças. A pergunta é qual skill de hit grande e raro tem um ailment que uma peça do jogo
leva do alvo para o pacote.

## Mapa de economia: espalhar e explodir na morte
`src/economy.py` ganhou duas leituras:
- **REPLICATES de ailment** (regras novas em `_RULES`).
  - Espalha: "spreads its Poison to other nearby enemies", "Curses ... spread to enemies within 3 metres".
  - Explode na morte: "enemies it Ignites ... explode on death", "Cursed Enemies Killed by you ... Explode".
  - Fica fora: "creates a spreading Aftershock" e "spreading Chilled Ground around", porque a regra pede "to".
  - Também fica fora o totem ou minion que explode ao morrer (`verbs_for` tira REPLICATES de entidade quando a
    janela tem "explode").
- **Família `ailment spread`** (`MAGNITUDE`, verbo REPLICATES, categoria event) vale para qualquer ailment. No PoE 2
  0.5 ela acha 20 peças:
  - skills: Contagion, Herald of Plague, Herald of Blood, Herald of Ice, Snap;
  - supports: Wildfire, Fiery Death, Bursting Plague, Hex Bloom, Fan the Flames II, Eonyr's Thunder;
  - nós de ascendência: Rupture the Flesh, Rupture the Soul;
  - uniques: Cracklecreep, The Searing Touch, Loreweave, Veilpiercer, Grip of Kulemak;
  - mais Herald of the Royal Queen e a Phantasmal Arrow, que só espalha o próprio ignite e a busca descarta.

Antes, a Contagion era lida como "gera minion" e nenhum ailment tinha quem o replicasse.

## Busca
`src/lab/hit_spread.py`, `lab brainstorm {op: "hit_espalha", so_hit?, limite?}`.
1. **Hit raro:** a skill que o PoB mostra por dano por uso (`base_skill_show_average_damage_instead_of_dps`). São 107
   no PoB 0.5.5.
2. **Ailment do hit:**
   - pelo tipo de dano: fogo dá ignite, frio dá chill e freeze, raio dá shock e electrocute;
   - físico dá bleed e caos dá poison, os dois só com chance;
   - um ataque sem tipo de dano conta como físico (a arma);
   - ou pelo texto (PRODUCES do mapa).
3. **Espalhador** daquele ailment, pelo mapa. Quando o texto não nomeia o ailment ("same Ailment"), vale para
   qualquer um.
4. **Ordem:** primeiro a cadeia sem precisar de chance, depois o ganho do Gemling medido (efeito adicional de
   qualidade), depois o dano por uso medido. As medições vêm de `builds-teste/hit-por-uso/`: PoB 0.5.5, L65, gem q20,
   sem suportes, inimigo normal.

Retrato (2026-12-08): 87 skills com a cadeia completa. O topo:

| # | Skill | Gemling | Dano por uso |
|---|---|---|---|
| 1 | Living Bomb | +60% | 304 |
| 2 | Flameblast | +48% no ailment | 285 |
| 3 | Perfect Strike | — | 250 |
| 4 | Explosive Grenade | — | 569 |

Depois vêm Comet, Incinerate, Snap e Ice Nova. Os espalhadores de ignite são Fiery Death, Wildfire, Cracklecreep,
The Searing Touch e Loreweave.

## Limites
- O PoB não modela espalhar nem explodir na morte. A cadeia é pista do texto do jogo e precisa de teste no jogo.
- Skills que concedem a skill de hit com outro nome (Trail of Caltrops dá Caltrops) não levam a marca de hit raro
  pelo nome da gem. Use `so_hit:false`.
- A Contagion espalha DoT de caos e curses: ela é espalhador, não semente.
- O mapa vê "explode" só onde o texto diz quando. A Living Bomb, que explode pelo dano, não conta como espalhador.
