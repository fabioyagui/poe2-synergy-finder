# Condições do jogo no brainstorm (2026-12-08)

Pedido do autor: um lugar que reúna as condições (Low Life e as outras) e que cubra todas as que o jogo oferece.

## De onde vem a lista
Código em `src/lab/conditions.py`. As fontes são o PoB 2 instalado e o texto do PoE 2. Nada é escrito à mão.

1. **Frases do PoB.** `Modules/ModParser.lua`, nas tabelas `modFlagList`, `preFlagList` e `modTagList`. Cada frase
   leva à sua condição: `Condition:<var>` quando é sua, `ActorCondition` quando é do inimigo, do dono do minion ou do
   jogador. As frases são padrões do Lua; `lua_to_regex` as converte. Um `^` vale como início do texto ou de uma
   oração.
2. **Config do PoB.** `Modules/ConfigOptions.lua`: as opções de caixa que ligam `Condition:<var>`. `modList` liga a
   sua condição, `enemyModList` a do inimigo e `MinionModifier` a dos minions. A opção principal é a de nome exato
   (`conditionLowLife`), não uma variante que também liga a condição, como `conditionHitSpellRecently`, que liga
   Hit Recently.
3. **O que o jogo oferece hoje.** A condição entra quando aparece em pelo menos um texto do PoE 2. O texto vem do
   índice do explorador: catálogo RePoE mais os itens do PoB.
4. **Frases do jogo que o PoB não lê.** São orações com "while…", "if you've/have…" ou "against enemies…" que nenhuma
   frase do PoB cobre. Exemplos: While Parrying, While Shield is Raised, If you've consumed a Power Charge Recently,
   While on Low Runic Ward. Orações do escopo da própria skill ficam fora ("while active", "while using this skill").
   A leitura é heurística: é uma pista para testar no jogo e não liga nada no PoB.

Retrato de 2026-12-08 (PoB 0.23.1, PoE 2 0.5):
- 120 condições lidas pelo PoB têm texto no jogo: 96 estados de combate, 15 de equipamento e 9 filtros técnicos.
- 144 frases do jogo não têm leitura no PoB.
- 246 condições que o PoB conhece não aparecem em nenhum texto do PoE 2. São herança do PoE 1 e ficam listadas à parte.

## No brainstorm
- **Explorador:** o botão "Condições do jogo" abre todas as condições, agrupadas em estados de combate, equipamento,
  escritas sem leitura no PoB e técnicas. Dá para filtrar por dono (você, inimigo) e por palavra. O número em cada
  uma é quantas peças a exigem. Clicar abre essas peças, como um conceito qualquer da cadeia.
- **Peças:** cada peça ganha a linha de chips "condição" com o que o texto dela exige.
- **Núcleo:** ao criar um brainstorm, as condições que o texto da skill exige entram como keywords com origem
  "condição".
- **Config honesta (regra 8):** `brainstorm.resource_config()` junta `RESOURCE_CONFIG` com as condições ligadas a um
  recurso do mapa de economia. Ignited no inimigo vai para ignite, Low Life para low life, Surrounded para
  surrounded. Uma peça do fluxo que gera esse recurso liga a opção do PoB no medidor. As entradas escritas à mão em
  `RESOURCE_CONFIG` vencem. Uma condição sua com nome de ailment (Ignited em você) não liga o ailment no inimigo.
  Na aba, verde marca o que o medidor liga sozinho. Azul marca o que tem opção no PoB, mas nenhum recurso que a
  ligue.
- **Rota:** `POST /api/lab/brainstorm {op: "condicoes"}`, também pela tool MCP `lab brainstorm`.

## Limites
- Frase -> condição é a leitura do PoB, não prova de mecânica.
- Frases geradas por captura (`enemies (%a+) by you`) não entram. O estado do inimigo já chega pelas frases fixas e
  pelo mapa de economia.
- Low Life e Low Mana ainda não têm quem os gere no mapa de economia. A config deles só liga quando uma peça passar
  a gerar o recurso. Até lá, uma peça que lê Low Life mede 0 no medidor, e isso é honesto.

## Montar sozinho com as condições (2026-12-08)
`src/lab/brainstorm_auto.py` passou a montar cadeias de condição. Antes, uma peça que pede uma condição ("more damage
against Frozen enemies") media 0 sozinha e parava, e o gerador da condição também media 0 sozinho, porque ninguém a
lia. A busca gulosa nunca escolhia nenhum dos dois.

- **Quem pede e quem gera entram juntos:**
  - quando um recurso entra no fluxo, as peças que pedem a condição dele também viram candidatas;
  - quando a skill ou uma peça escolhida pede uma condição, quem a gera vira candidato.
- **Par:** a peça que pede uma condição sem gerador no fluxo é medida junto com até 2 geradores
  (`PAIRS_PER_ROUND` = 8 medições por rodada). O par ocupa dois lugares, então a nota de escolha é o ganho por lugar
  (média geométrica) contado duas vezes. Um gerador só conta quando liga a opção da condição no PoB.
- **Fora dos geradores:**
  - um texto "on you" / "to you" não conta como gerador de condição no inimigo (o Cool Headed lia como gerador
    de ignite);
  - support incompatível com a skill por tipos também fica fora.
- **O hit da própria skill** (`brainstorm.hit_ailment_config`, usado também pelo medidor):
  - o inimigo conta como em ignite, bleed ou poison quando o PoB mostra uma chance de 25% ou mais por hit da skill
    sozinha (`HIT_AILMENT_MIN_CHANCE`, escolha de método [VERIFY]). O Fireball L60 com varinha branca tem 0,4%: não liga;
  - um hit de frio liga chill (no PoE 2 todo hit de frio dá chill [VERIFY]);
  - shock e freeze dependem de chance ou acúmulo, então só ligam com um gerador escrito.
- **Potencial:** uma peça que pede uma condição que nada gera (Low Life, Killed Recently, Full Life) é medida com a
  condição ligada à mão, até 6 peças. O ganho sai no relatório como "se fosse verdadeira" e não entra no fluxo.
- **Declarar:** o autor marca uma condição como verdade na build dele (botão "declarar verdadeira" na tabela de
  condições do relatório, ou `condicoes: [...]` na op `montar`). Ela fica ligada em todas as medições da montagem
  seguinte, e o relatório diz que foi declarada.
- **Relatório:** `condicoes_jogo` lista, por condição, quem pede, quem gera, o potencial e os conectores para testar
  à mão. A história conta cada par.

Retrato no PoB (Spark L60, Sorceress, varinha branca, 3 min): a rodada 2 escolheu o par Biting Frost II + Chance to
Freeze (+40%). Nenhum dos dois somava nada sozinho. O Biting Frost diz "Supported Skills cannot cause Freeze buildup":
se ele impede o próprio Chance to Freeze de congelar, só o jogo mostra [VERIFY]. O PoB mede com a condição ligada.

## Todas as tags (2026-12-08)
O botão "Todas as tags" no explorador (op `conceitos`, `brainstorm.concepts_list`) lista os 866 conceitos que o
explorador conhece. Cada um mostra quantas peças o tocam e em quais grupos, e vem de uma destas origens: tags do
jogo, recursos do mapa de economia, condições, relações do texto, tipos de gem e regras de support, menções. Há
busca e filtro por origem; um clique abre as peças do conceito.
