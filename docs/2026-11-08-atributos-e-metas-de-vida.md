# Nós de atributo nas etapas e metas de vida do juiz para o PoE 2 (2026-11-08)

Duas mudanças no lab, as duas saídas de uma build montada por etapas (Huntress / Spirit Walker, Twister, 0.5.5).

## 1. Nós "+5 to any Attribute" valiam zero nas etapas

No PoB 2 um nó "+5 to any Attribute" só dá atributo depois que o jogador escolhe Str, Dex ou Int. A escolha fica no
XML da build, em `<Spec><Overrides><AttributeOverride strNodes="…" dexNodes="…" intNodes=""/></Overrides></Spec>`
(`Classes/PassiveSpec.lua`: `SwitchAttributeNode`, `hashOverrides`). O bridge do motor aplica a árvore com
`ImportFromNodeList(..., hashOverrides = {})`, então todo `set_nodes` apaga a escolha e os nós alocados passam a valer
zero. Medido: alocar o nó 1140 numa Huntress L45 deixa Str/Dex/Int em 7/15/7, iguais a antes. Foi por isso que a
starter Wolf Pack reprovou no juiz em Dex e Int com os nós alocados.

O que entrou:

| Peça | Onde | O que faz |
|---|---|---|
| `with_attribute_override(xml, str_ids, dex_ids, int_ids)` | `src/lab/engine.py` | Grava (ou substitui) o `<AttributeOverride>` no `<Spec>`; aceita `<Spec/>`, `<Overrides/>` e `<Overrides>…</Overrides>`. |
| `Lab.attribute_override(...)` | `src/lab/engine.py` | Exporta o XML, grava a escolha e recarrega a build. |
| `stages.attribute_choice(have, n_nodes, sobra, value)` | `src/lab/stages.py` | Divide os nós alocados: primeiro o que falta para `ReqStr/ReqDex/ReqInt` (maior déficit primeiro), a sobra em `sobra`. Devolve também `faltam` (nós que ainda seriam precisos). |
| `stages.run` | `src/lab/stages.py` | Em cada etapa, com gems e gear já postos, escolhe e grava; a etapa ganha `atributos` e `etapas.md` mostra "Nós de atributo (+5): 20 em Str, 3 em Dex (requisitos primeiro, sobra em Str)". Parâmetro `atributos: {sobra: "Str"|"Dex"|"Int"}` (padrão Str). |

A escolha é por etapa porque os requisitos mudam com o nível da gem e com o gear: no L65 a build de referência precisa
de 1 nó em Dex, no L75 de 3. O valor do nó é lido do texto ("+5"); sem texto vale `ATTRIBUTE_NODE_VALUE` = 5.

Limite: a política cobre requisitos e manda a sobra para um atributo só. Uma build que queira Int para um item ou
Dex para evasão, além dos requisitos, passa `atributos.sobra`. Não há escolha por nó.

## 2. Metas de vida do juiz vinham do PoE 1

`judge.METAS` pedia 300 / 500 / 900 / 1400 / 1900 / 2800 / 4000 de vida + ES por faixa. Esses valores vieram do porte do
lab do PoE 1, onde a árvore tem vida. No PoE 2 a vida vem do gear e de Str. Uma Huntress com vida em todas as peças
que `CAMPAIGN_GEAR` permite, bases de vida nos anéis e amuleto a partir do L65 e todos os nós "+5" sobrando em Str
mediu, nas etapas L15 / 30 / 45 / 60 / 65 / 75:

| Etapa | Vida medida | Meta antiga | Meta nova |
|---|---|---|---|
| L15 | 338 | 500 (X) | 300 |
| L30 | 747 | 900 (X) | 650 |
| L45 | 1363 | 1400 (X) | 1200 |
| L60 | 2243 | 1900 | 1600 |
| L65 | 2670 | 2800 (X) | 2500 |
| L75 | 2910 | 2800 | 2500 |

Novas metas (`judge.METAS`): 200 no Ato 1, 300 do 12, 650 do 28, 1200 do 44, 1600 do 51, 2500 do 65 e 3200 do 80.
Critério: ficar abaixo do que essa build alcança no primeiro nível de cada faixa, para o juiz reprovar build sem vida no
gear e não reprovar build que já gastou os afixos que a campanha permite. É escolha de método, calibrada numa build só;
[VERIFY] com personagens reais por faixa (o poe.ninja só mostra o fim de jogo). A meta de 3200 no L80 não foi medida.

Com as duas mudanças, a build de referência (`builds-teste/starter-spiritwalker-twister/`, fora do git) passa no juiz
nas seis etapas (antes: duas aprovadas, quatro reprovadas só em vida). O resto do veredito não mudou.

## Testes

`tests/test_lab_stages.py`: `attribute_choice`, `parse_attributes`, `node_value`, `with_attribute_override` (puros) e, no
motor, `test_stages_write_one_build_per_level` aloca o nó "+5" mais perto do início, confirma que sem a escolha o atributo
não muda e que a etapa L45 grava o nó no `<AttributeOverride>` e o atributo sobe. `tests/test_judge.py` fixa as metas novas.

## 3. Regex de busca dos vendedores por etapa (adendo do mesmo dia)

Pedido do autor: cada etapa traz uma regex para colar na busca da loja dos vendedores, com o que o gear daquela etapa
pede. `stages.vendor_regex(items)` monta, nesta ordem, as bases das armas (nome completo; Tower/Crest Shield pela
família), um token curto por afixo explícito do gear (`VENDOR_TOKENS`: "phys", "to arm", "ed arm", "life", "fire r",
"as mana", "melee", ...) e a primeira palavra das outras bases, sem repetição, cortando em `VENDOR_REGEX_MAX` = 250
caracteres sem partir token. Implícitos ficam de fora (a base já os traz). A regex vai para `regex_vendedor` da etapa,
para o `<Notes>` do XML da etapa (`stages.with_notes`, `stages.stage_notes`), para as Notes do arquivo de loadouts e
para o `etapas.md`. Supõe busca sem distinguir maiúsculas e o limite de 250 caracteres do PoE 2 [VERIFY in game].
