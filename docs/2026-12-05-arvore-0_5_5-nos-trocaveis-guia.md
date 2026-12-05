# Árvore do guia do Raxx (0.5.5): a `0_5` instalada já é ela; nós trocáveis por classe (2026-12-05)

Pedido: gerar a árvore 0.5.5 como camada `pob-layer` (`TreeData/0_5_5`) para que os ids `node-<id>` do guia Plant
Oracle Druid do Raxx (Mobalytics, dezembro de 2026) batessem com a árvore do PoB, já que o importador de guias
(`src/lab/guide_import.py`) avisava "os ids da árvore do guia não batem com a árvore do PoB instalado (0_5)" e não
achava `Guardian of the Wilds` nem `Harbinger of Disaster`.

**Resultado: a camada não foi gerada, porque não era a causa.** A `TreeData/0_5` do PoB 0.23.1 instalado já é o export
GGG 0.5.5, e os ids do guia estão certos. O que faltava eram duas correções no lab, feitas neste commit.

## O que se conferiu

| Fato | Fonte |
|---|---|
| O export mais novo do `grindinggear/poe2-skilltree-export` é o `bd87e651` ("0.5.5", 2026-09-04); não há commit depois dele | `python -m src.pob_layer commits` e a API do GitHub (30 commits) em 2026-12-05 |
| A `TreeData/0_5` instalada é o export 0.5.5 mais o delta de mão do PoB | prova 1 de `docs/2026-11-07-camada-pob-arvore-ggg.md` (idêntica nos 4.912 nós) |
| O guia é da 0.5.5 | o texto do guia cita "0.5.5"; os 19 ids do Ato 1 existem na árvore e as distâncias ao início do Druid crescem 1, 2, 3... na ordem do guia (um caminho) [VERIFY: o Mobalytics não grava a versão da árvore] |
| `Guardian of the Wilds` e `Harbinger of Disaster` existem na 0.5.5, mas não como nós: são `skillOverrides` (80 no export) | `data.json` do export: override `7197` (id interno `passive-druid-class-start7`) e `56845` |
| No PoB eles são opções por classe de nós trocáveis: o nó 6898 `Relentless Vindicator` tem `isSwitchable=true` e `options.Druid = {id=7197, name="Guardian of the Wilds", stats=...}`; o 64299 `Bolstering Presence` tem `options.Druid = Harbinger of Disaster` | `TreeData/0_5/tree.lua` linhas 34448–34494 e 130483 |
| O PoB troca o nó pela opção da classe ao montar a spec (`PassiveSpec:ReplaceNode`): copia `dn` (nome mostrado), `sd`, `mods`, `modList`, mas **mantém `name`** do nó base | `Classes/PassiveSpec.lua` 1438–1446 e 1994–2010 |

No motor, antes da correção, o nó 6898 de um Druid já tinha os stats da opção ("Gain 5% of Damage as Extra Damage of a
random Element") mas o nome `Relentless Vindicator`: o `node_record` do `src/lua/synergy_tree.lua` lia `n.name`. O
importador comparava os nomes dos notáveis do guia com esses nomes, achava 2 de 4 (abaixo de 80%) e caía no plano B
(alocar pelos nomes conhecidos com o caminho do PoB), que não conhecia os dois nomes de Druid.

## Correções

1. **`src/lua/synergy_tree.lua` (`node_record`)**: `name = n.dn or n.name`; quando os dois diferem, `name_base` traz o
   nome do nó base. Para um Druid, 18 nós da área inicial da classe ganham `name_base`. Vale também para os nós "+5 a
   qualquer atributo" com escolha gravada (`dn` vira Strength/Dexterity/Intelligence, como o PoB mostra).
2. **`src/lab/service.py` (`act_allocate`)**: a ordem de alocação que `stages` usa para cortar a árvore por etapa era
   `sorted(novos)` (por id). Com os 19 nós do Ato 1 do guia, o corte no orçamento do L15 (18 pontos) pegava os 18 menores
   ids, o PoB podava 11 desconectados e a etapa ficava com 7 pontos. Agora `alloc_order` percorre os nós alocados a partir
   do início da classe (e da ascendência), pegando a cada passo o nó alcançável de menor posição em `add` e depois o menor
   id: qualquer prefixo da ordem é ligado ao início, e uma ordem pedida que já era um caminho (a do guia) é mantida.
   `tree_search` continua gravando a sua própria ordem.
3. `src/lab/guide_import.py`: só o comentário; a lógica de conferência por nome continua, e agora passa.

Testes novos em `tests/test_pob_stages_api.py`: `test_alloc_order_is_connected_prefix` (grafo sintético) e
`test_druid_switchable_names_and_guide_order` (motor real: nomes e stats do Druid, ordem do guia gravada como pedida,
notável pedido fora de ordem espera o caminho). `python -m unittest tests.test_pob_stages_api`: 26 testes OK;
`tests.test_lab_stages tests.test_pob_layer`: 29 OK.

## Reimportação do guia (`plan_from_doc` + `build_stages`, 2026-12-05)

| | Antes | Só a correção 1 | Correções 1 e 2 |
|---|---|---|---|
| Aviso "os ids da árvore do guia não batem" | sim (Atos 1–4) | não | não |
| L15: pontos | 12 de 18 (caminho do PoB até Lasting Incantations e Wasting Casts) | 7 de 18 (11 podados) | 18 de 18 |
| L15: notáveis do Ato 1 (6898, 64299, 58096, 61444) | 2 de 4 | 1 de 4 | 4 de 4 |
| Avisos restantes | podas em todas as etapas | podas | só "Act 4+: encaixes de joia [7960, 26196] alocados como caminho, sem joia" |

As reprovas do juiz que ficam (Str/Dex abaixo do exigido no L15 e L32, mana da skill principal, vida + ES abaixo da
meta no L32/L45, 4 supports na trilha campanha, soquetes de joia vazios do L53 em diante) são conteúdo do guia medido
pelo PoB com bases brancas, não erro de importação. Saída em `builds-teste/plant-oracle-druid-leveling-build-guide/`
(não versionada).

## Por que não gerar `TreeData/0_5_5`

- Seria idêntica à `0_5` instalada (mesmo export, mesmo delta); os XMLs nasceriam com `treeVersion="0_5_5"`, que o PoB
  oficial não conhece, e o manifest da camada passaria a apontar para uma versão sem diferença.
- Não há `conflitos` a registrar: o comando `tree` não foi executado.

## Quando a GGG publicar a árvore seguinte (1.0 ou 0.6)

1. `python -m src.pob_layer commits` até aparecer o commit novo.
2. `python -m src.pob_layer tree --versao <v> --ref <commit novo> --base 0_5 --base-ref bd87e651` e
   `python -m src.pob_layer status`; registrar `conflitos` do manifest.
3. Conferir no motor com `service.act_open` e `tree_context()["tree_version"]`; nós trocáveis chegam com o nome da
   opção da classe aberta em `name` e o nome base em `name_base`.
4. Quando o PoB oficial trouxer a árvore: `python -m src.pob_layer remove <v>`.

## [VERIFY]

- O Mobalytics não grava a versão da árvore: "o guia é da 0.5.5" vem do texto do guia e do encaixe dos ids.
- Para o Druid, o motor marca como `ClassStart` alocado o nó 61525 (`TEMPLAR`): o Druid parte da área do Templar no
  PoB 2 0.5.5. Não conferido no jogo.
- Os stats das opções de classe (ex.: "Gain 5% of Damage as Extra Damage of a random Element" em Guardian of the
  Wilds) vêm do export GGG via PoB; não conferidos na dica do jogo.
- As 7 etapas do guia foram geradas com gear branco (degrau 1): os números do juiz medem isso, não o guia jogado.
