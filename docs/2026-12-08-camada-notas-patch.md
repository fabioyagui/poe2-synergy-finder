# Camada de notas de patch sobre o mapa de economia (2026-12-08)

Entre as notas de um patch e os dados novos (RePoE, PoB), o Finder só conhece a versão anterior. A camada lê o texto das
notas que o vigia baixou e põe o que elas dizem **em cima** do catálogo instalado, marcado como hipótese, para o mapa de
economia e o explorador do Brainstorm já lerem as novidades (recursos novos, nós das ascendências novas, keystones,
uniques refeitos, regras do jogo) antes de haver dado para medir.

## O que entra

| Origem na nota | Tipo | O que a camada faz |
|---|---|---|
| `- Skill: Now has ...` (Skill/Support Gem Changes) | SKILL, SUPPORT | acrescenta a linha à peça do catálogo (`alterado`) |
| `- The X Ascendancy Passive Skill now ...`, `The S Skill granted by X ...` | ASCENDANCY_NODE | idem, com a ascendência do `###` |
| `- Reworked Unique item: X.` + sub-itens | UNIQUE | idem |
| `Added a new Keystone ...: X. This grants ...` | KEYSTONE | peça nova |
| `The X Keystone Passive Skill has been reworked. It now grants: "..."` | KEYSTONE | alterado, uma linha por citação |
| Player Changes / Item Changes (`The X now ...`) | RULE, ITEM_RULE | peça nova (grupo "Regras das notas") |
| `X: Can no longer be obtained`, `The X Ascendancy Passive Skill has been removed` | removido | sai do mapa |
| `New Skill/Support/Lineage Support/Unique item/Ascendancy: X` | `sem_texto` | só contado: não há texto para ler |
| `data/patch/camada/<versao>-manual.json` | qualquer | peças lidas à mão (imagens das notas) e recursos novos do léxico |

O valor antigo entre parênteses ("(previously 10%)") é tirado antes de o leitor de verbos ver a linha, para não criar aresta
do número velho. Linhas de Bug Fixes e seções sem mecânica são ignoradas.

## Como usar

```
python -m src.patch_layer build c683 --versao 1.0.0    # escreve data/patch/camada/1.0.0.json (ativa)
python -m src.patch_layer status
python -m src.patch_layer desativar 1.0.0               # quando o RePoE/PoB 1.0 chegarem
```

`economy.current_map()` inclui o mtime dos arquivos da camada no carimbo do cache: editar o manual ou refazer o `build`
reconstrói o mapa na próxima chamada. `meta["camada"]` traz `alterados`, `novos`, `removidos`, `sem_correspondencia`
(peça alterada cujo nome não bate com o catálogo: entra como registro próprio) e `sem_texto`.

No explorador do Brainstorm a origem da peça diz de onde veio o texto: "catálogo RePoE", "catálogo RePoE + notas 1.0.0
(hipótese)" ou "notas 1.0.0 (hipótese)". As peças só das notas ficam no grupo da sua espécie (keystone em Árvore, nó em
Ascendência) ou em "Regras das notas".

## Resultado na 1.0.0 (c683)

387 peças alteradas casadas com o catálogo 0.5.5, 30 novas (6 keystones, 24 nós de Knight, Assassin e Infiltrator lidos das
imagens), 46 removidas (supports de nível I/II que saíram, Volatility, Gore Spike, Inner Turmoil, Refutation), 206 novidades
só com nome (54 skills, 82 supports, 66 uniques, 4 ascendências). Recursos novos no léxico: valour, darkness, shadowcloak,
nightguard, killstreak, reaper's touch, decay, necrotic poison, neurotoxin, opening blow, shade, stealth, critical weakness,
detonator, banner, squire, prey.

## Calibração do leitor: custo de skill como recurso (2026-12-11)

Ao conferir a cadeia de uma build de criador para o Master at Arms (life-stack: o custo de life das skills vira dano
físico), o mapa não achou a cadeia: `economy_resource("life cost")` respondia "nenhum recurso casa", porque "Life Cost"
caía no reservatório `life` e "15% of their Life Cost" virava só mais uma leitura de vida. Decisão: `life cost` e
`mana cost` são recursos próprios do léxico (`economy.PLAIN_RESOURCES`, categoria `stat`, `COST_RESOURCES`), com regras
de verbo próprias (`economy._COST_RULES`), porque no custo o sentido dos verbos genéricos inverte:

- **PRODUCES**: quem converte o custo para life ("Skill Mana Costs Converted to Life Costs" = Blood Magic; Lifetap
  "turning its Mana cost into a Life cost"; "Gain 100% of Mana Cost as Extra Life Cost") ou aumenta o custo ("20% more
  Life Cost of Skills", "Mana Costs are Doubled", Archmage "cost an additional 4.1% of your maximum Mana", "reduced Mana
  Cost Efficiency"). A linha "Blood Magic" num item (Mask of the Sanguimancer, Blood Price 1.0) produz `life cost` pelo
  texto da keystone; "Passives in radius of Blood Magic" (From Nothing) não.
- **READS**: "equal to 15% of their Life Cost" (Karui Artefacts), "per 20 Life cost" (Atalui's Bloodletting), "per 2%
  Life spent", "Spells which cost Life", "100% of Mana Costs you pay".
- **CONSUMES**: quem reduz o custo ("increased Mana Cost Efficiency", "Mana cost has been reduced by 70%").
- **CONVERTS**: o lado de origem da conversão ("Mana Costs Converted to Life Costs" para `mana cost`; Pyromantic Pact
  "instead of spending Mana for Skill costs"). **UNLOCKS**: devolve ou tira o custo ("recover 100% of their Mana cost",
  "No longer has a Mana cost").

Em "cost an additional X% of your maximum Mana" a menção termina antes de "Mana", para o reservatório manter a aresta
dele. Os reservatórios `life` e `mana` ficam mais estreitos (as linhas de conversão de custo saem deles): `life` perdeu
cerca de 100 das 1196 menções, `mana` cerca de 90 das 703, todas de custo. Resultado no mapa com a camada 1.0.0: `life
cost` com 54 produtores em 11 tipos de peça (passivas, notáveis, keystone, nó de ascendência, supports, uniques, joias, runas, Timeless) e 20
leitores, Karui Artefacts e Blood Price entre eles.

**Blood Price** (elmo, Fierce Greathelm) é o nome oficial do item que os criadores chamam de "Bloody Price". O rework
está nas notas 1.0.0 (c683, Unique Items, "Reworked Unique item: Blood Price"): 80-100% increased Armour, +180-220 to
maximum Life, Enemies in your Presence have at least 10% of Life Reserved, Attacks gain added Physical Damage equal to
25-33% of their Life Cost, Blood Magic. O extrator já casava a peça com o catálogo, mas com as frases brutas da nota
("It also now grants ... Existing versions of this Unique are unaffected"). O registro agora vem do manual
(`1.0.0-manual.json`, kind UNIQUE, `camada.muda: alterado`) em linhas limpas, com a fonte; um registro manual com o mesmo
id substitui o extraído e, com `muda: alterado`, funde-se à peça do catálogo como os outros. As linhas antigas do PoB
0.5.5 ficam no registro e podem estar velhas (as notas dizem "Now provides", não dizem o que saiu). Hipótese de texto até
o RePoE/PoB 1.0, como tudo na camada.

## Limites

- É texto, não dado: o PoB continua na 0.5.5 e não simula peça nova. Toda aresta vinda da camada é hipótese [VERIFY].
- A leitura é por regra sobre a prosa da GGG: uma linha fora do padrão passa em branco ou cai em "Regras das notas" com nome
  tosco. `sem_correspondencia` lista o que não casou.
- Master at Arms: só o nome nas notas. As 206 peças sem texto só entram quando o RePoE 1.0 for importado; aí a camada deve
  ser desativada e cada peça conferida com `lab patch_diff`.

## Registros sem marcação leem os recursos de tag (2026-12-11)

Os registros da camada (novos ou linhas acrescentadas a um registro existente) vêm do texto das notas ou do arquivo
manual, sem a marcação `[Tag|texto]` do RePoE. Até 2026-12-11 só os recursos do léxico simples eram procurados neles;
os recursos que só existem por tag (shocked ground, electrocute, shock, rage, elemental ground, ...) passavam em
branco, e um nó como The Storm Lord ("Targets you Electrocute are Shocked") não gerava aresta nenhuma. Agora
`economy.edges_for` procura os recursos de tag pelo nome em todo registro com a chave `camada`, como já fazia nos itens
do PoB, e `Electrocution` conta como electrocute. O arquivo manual `1.0.0-manual.json` ganhou as 15 skills de sword do
Duelist com texto reconstruído de vídeos (chave `fonte`; hipótese, trocar pelo texto do jogo quando o cliente
destravar) e os recursos `stance`, `buried blade`, `sand disk`, `blood ground` e `lightning ground`.
