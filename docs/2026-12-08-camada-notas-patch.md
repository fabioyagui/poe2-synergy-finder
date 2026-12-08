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

## Limites

- É texto, não dado: o PoB continua na 0.5.5 e não simula peça nova. Toda aresta vinda da camada é hipótese [VERIFY].
- A leitura é por regra sobre a prosa da GGG: uma linha fora do padrão passa em branco ou cai em "Regras das notas" com nome
  tosco. `sem_correspondencia` lista o que não casou.
- Master at Arms: só o nome nas notas. As 206 peças sem texto só entram quando o RePoE 1.0 for importado; aí a camada deve
  ser desativada e cada peça conferida com `lab patch_diff`.
