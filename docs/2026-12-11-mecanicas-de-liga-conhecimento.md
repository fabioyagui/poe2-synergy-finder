# Mecânicas de liga: fichas de conhecimento (página Mecânicas)

Data: 2026-12-11. Código: `src/conhecimento.py` (serviço), `web/conhecimento.js` + `web/conhecimento.css` (página,
seção `conhecimentoWorkspace` do `web/index.html`, botão **Mecânicas** na barra), rota `POST /api/conhecimento/<ação>`
em `app.py`. Fichas em `conhecimento/mecanicas/<slug>.md` (versionadas), liga atual e histórico em
`conhecimento/mecanicas/_ligas.json`, observações do autor em `private/mecanicas/<slug>.md` (fora do git). Testes:
`tests/test_conhecimento.py`.

## Por quê

A aba Mecânicas da Farm (`docs/2026-12-07-farm-mecanicas-mestres.md`) responde "o que contar numa sessão": entrada,
saídas, alavancas, passivas de Atlas Master lidas do cliente e preços do exchange. Falta o conhecimento de jogar a
mecânica: como entrar, o que montar, a rotação, as armadilhas, e de onde veio cada afirmação. A 1.0 traz uma mecânica de
liga nova (Conquerors of Wraeclast) e a maioria das mecânicas de liga vira conteúdo permanente, então o registro precisa
sobreviver à troca de liga e separar o que foi visto no jogo do que é hipótese.

## Formato da ficha

Markdown, um arquivo por mecânica, editável pela página e à mão (o `README.md` da pasta repete o formato):

```
---
nome: Breach
grupo: liga            # liga | mapa | chefes | fora | passadas
farm: breach           # id em src/farm/mecanicas.CATALOGO, opcional
estado: permanente     # liga | permanente | removida | pendente
liga_origem: ...       # opcional
atualizado: AAAA-MM-DD
resumo: ...            # uma linha, opcional
---
## O que é
## Como entrar
## Setup
## Como rodar
## O que cai e como vira moeda
## Dicas e armadilhas
## Fontes
- AAAA-MM-DD · tipo (notas | guia | vídeo | wiki | jogo) · autor, título · URL · confirmado | [VERIFY]
```

- `parse` reconhece os títulos sem acento e sem caixa; seções fora da lista ficam em `extras` e são reescritas no fim
  do arquivo, então um `## Histórico` ou `## Minhas notas de teste` escrito à mão não se perde ao salvar pela página.
- `[VERIFY]` é a marca de hipótese. A página conta as marcas por seção e por ficha (lista e cabeçalho) e realça o texto.
- Na seção Fontes cada linha `- ...` vira uma fonte com data, URL e estado: `confirmado` se a linha diz isso e não
  tem `[VERIFY]`; `hipótese` se tem `[VERIFY]`. "Confirmado como texto das notas" quer dizer que as notas dizem aquilo,
  não que foi visto no jogo.
- A ficha não repete o registro da Farm: com `farm: <id>` a página mostra entrada, saídas, exchange, alavancas, o que
  contar e as passivas de Atlas Master daquele registro num bloco "Registro da Farm" com o botão "Abrir na Farm"
  (`farm-atlas.js` ouve o evento `farm:mech` e abre o cartão). Mecânicas da Farm sem ficha aparecem na lista com "+ criar
  ficha": `criar {farm}` pré-preenche com o texto do catálogo, marcado `[VERIFY]`. As de mercado (exchange, live
  search, craft) não pedem ficha.

## Mecânica da liga e histórico

`_ligas.json` tem `atual` (nome, versão, início, slug da ficha, id das notas) e `historico` (os mesmos campos mais `fim`
e `destino`). A ficha da mecânica da liga atual é uma ficha comum com `estado: liga`; o painel no topo da página mostra
quantas seções estão preenchidas, quantas marcas `[VERIFY]` e quantas fontes, e a tabela do histórico por liga.

`nova_liga {nome, versao?, inicio, mecanica_nome?, notas?, destino_anterior?}` fecha a liga atual no histórico
(`fim` = início da nova, `destino` = `pendente` por padrão, ou `permanente` / `removida`), muda o `estado` da ficha
anterior para esse destino (e o grupo para `liga` quando vira permanente), cria a ficha nova vazia com `estado: liga` e
uma fonte apontando para as notas, e troca `atual`. O texto da liga anterior fica na ficha dela: é o histórico da
mecânica. Casos registrados: Runes of Aldur (0.5.0, Remnants e Runic Recipes: removida; a Expedition que nasceu junto
virou permanente), Forbidden Rites (0.5.5, Sacred Blooms e Viridian Wildwood: destino pendente, as notas da 1.0 não a
citam) e Conquerors of Wraeclast (1.0.0, atual, preenchida só com as notas c683).

## Privado

`nota_salvar {slug, texto}` grava `private/mecanicas/<slug>.md` (texto vazio apaga). A página mostra a nota na seção
"Observações suas", marcada como privada. Nada do que o autor escreve ali entra nas fichas versionadas; a ficha mostra
`tem_nota` na lista. Estratégias continuam em `private/farm/estrategias.json` (aba Estratégias da Farm).

## Fichas escritas em 2026-12-11

Treze fichas, a partir das fontes já lidas no projeto: notas 0.5.0 (3932540), 0.5.5 (4000864) e 1.0.0 (c683) em
`data/patch/notas/`, o catálogo da Farm, os guias do Maxroll resumidos no levantamento de 2026-11-03 (com a data de cada
guia) e os preços do poe.ninja de 2026-11-03 e do histórico do Finder. Breach, Ritual, Expedition, Delirium, Abyss,
Trial of Chaos, Trial of the Sekhemas, Citadels e Pinnacle Bosses, Precursor Tablets, Azmeri Spirits e Fate of the Vaal
(a subárvore "Incursion" do cliente) têm as sete seções; Runes of Aldur e Forbidden Rites registram só o que as notas
dizem. Tudo o que não foi visto no jogo está marcado `[VERIFY]`; os preços são da 0.5.5 e valem como ordem de
grandeza. As mudanças da 1.0 que mexem na rotina estão em "Dicas e armadilhas" de cada ficha: Omens Chaotic removidos
(Ritual, Abyss), fragmentos de chefe sem escalar com tablet (Citadels, Tablets), 3 pontos por chefe de pináculo de liga,
Halls que podem falhar, Eastern Knowledge trocado por Secrets of the Azmeri (Expedition, Azmeri), Ward e Honour
(Sekhemas), Splinters de Simulacrum na hora (Delirium).

## Ações

| Ação | Parâmetros | Devolve |
|---|---|---|
| `lista` | — | ligas (atual com a ficha, histórico), mecânicas (slug, nome, grupo, farm, estado, contagens), `farm_sem_ficha`, grupos, estados, seções |
| `ficha` | `slug` | meta, seções, extras, registro da Farm (sem preços), fontes, contagem de `[VERIFY]`, nota privada, liga atual e ligas passadas da ficha |
| `salvar` | `slug`, `meta?`, `secoes?` | a ficha; valida estado, grupo, id da Farm e chaves de seção; carimba `atualizado` |
| `criar` | `nome?`, `farm?`, `grupo?`, `estado?`, `liga_origem?`, `slug?` | a ficha nova (pré-preenchida pela Farm quando `farm` vem) |
| `nota_salvar` | `slug`, `texto` | caminho em `private/` |
| `nova_liga` | ver acima | a `lista` |

## Limites

- Não há tool MCP para as fichas; o agente lê os `.md` direto (são pequenos) ou chama a rota.
- A página não apaga fichas: apagar é à mão, no arquivo.
- O bloco "Registro da Farm" lê o cliente do jogo (`gamedata.atlas`); sem o cliente, cai no catálogo escrito à mão sem as
  passivas de Atlas Master.
- O Markdown da página é mínimo (parágrafos, listas, negrito, itálico, código, links, `###`); tabelas aparecem como texto.
