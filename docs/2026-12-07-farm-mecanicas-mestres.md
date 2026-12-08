# Farm: mecânicas, mestres do atlas e estratégias (dados do cliente do jogo)

Data: 2026-12-07. Código: `src/farm/datc64.py` (leitor de `.datc64`), `src/farm/gamedata.py` (mestres, subárvores,
ícones e imagens do cliente), `src/farm/mecanicas.py` (catálogo, vínculos e estratégias), página `web/farm-atlas.js` +
`web/farm-atlas.css` (abas Mecânicas e Estratégias da página Farm), rota `GET /game-art/<chave>.png`, ações
`mecanicas`, `estrategias`, `estrategia_salvar`, `estrategia_apagar` e `atlas` em `POST /api/farm/<ação>` e na tool MCP
`farm`. Testes: `tests/test_farm_mecanicas.py`.

## O que vem do jogo

O `bun_extract_file` fixado do `pob_layer` tira os arquivos do cliente instalado (Steam `Bundles2` ou `Content.ggpk`);
o `spec.lua` do Export do PoB descreve as colunas. Cache em `data/cache/farm/game/` (`raw/` com os arquivos,
`atlas.json`, `art/` com os PNG). O cache é refeito quando o índice do cliente muda (`versao_jogo`) ou com
`python -m src.farm.gamedata --refazer`.

| Tabela ou arquivo | O que dá |
|---|---|
| `atlasclasspassiveclasses` | Os três mestres: Doryani (Ciência de Doryani), Hilda (Caça de Hilda), Jado (Espionagem de Jado), com retrato e abas |
| `atlasclasspassives` | 12 passivas por mestre, em 4 fileiras de 3 (coluna `_90` do spec), stats, valores, ícone normal e ativo, texto de ambientação |
| `stats` + `atlas_stat_descriptions.csd` (e `map_`, `endgame_map_`, `stat_descriptions`) | Texto de cada passiva como o jogo mostra, em inglês |
| `atlaspassiveskillsubtrees` | Subárvores por mecânica: Breach, Expedition, Delirium, Ritual, Abyss, Incursion |
| `endgamemapcontentvisualidentity` | Ícone de cada conteúdo de mapa no atlas |

As imagens são arte da GGG convertida de `.dds` para PNG (Pillow) e ficam só no cache local, fora do git. O spec do
`endgamemapcontent` não bate com a largura da linha no cliente atual (93 bytes contra 109 do spec); por isso os ícones
saem da tabela de identidade visual, lida linha a linha.

## Idioma

O autor joga em inglês (2026-12-08): nomes e textos das passivas vêm do cliente em inglês, e os termos do jogo no
catálogo (mecânicas, saídas, Tablets, Waystones) ficam em inglês; só a explicação em volta é em português. O leitor
de stat descriptions continua aceitando outra língua (`describe(..., lang)`), mas o cache não a extrai.

## Regra dos mestres

Não está nos dados. Fonte: poe2db.tw/Atlas_Masters, lido em 2026-12-07: "12 nodes of which 4 can be selected at the
same time", cada fileira de 3 é liberada por missões do mestre, a escolha muda a qualquer momento e os três mestres
guardam escolha com troca rápida antes do mapa. Com 4 fileiras de 3 nos dados, o Finder valida **uma passiva por
fileira, até 4** (`gamedata.MASTER_RULE`). [VERIFY] no jogo: se é mesmo uma por fileira e se só um mestre vale por
mapa. Liberação (mesma fonte, [VERIFY]): Doryani ao limpar um Corruption Nexus; Hilda no acampamento a sudoeste do
início (missão das 4 Great Beasts); Jado ao completar um mapa de anomalia (missão de 4 Deadly Map Bosses).

## Catálogo de mecânicas

`mecanicas.CATALOGO` tem 24 mecânicas em cinco grupos: com subárvore no atlas (Breach, Expedition, Delirium, Ritual,
Abyss, Incursion), conteúdo do mapa (essências, caixas-forte, santuários, exilados, espíritos Azmeri, monstros raros e
mágicos, corrupção), chefes e progressão (chefes de mapa, cidadelas e chefes supremos, exploração do atlas, tábuas,
itens excepcionais), fora dos mapas (Trial of Chaos, Trial of the Sekhemas) e, desde 2026-12-08, trade e exchange sem
mapa (spreads e três vias no exchange, investimento de comprar e segurar, live search, craft para vender). Cada uma tem entrada, saídas, alavancas,
o que contar numa sessão (além de duração, rodadas, custo e receita) e os tipos do exchange onde a saída aparece. O
texto escrito à mão é resumo; o que não veio dos dados está marcado [VERIFY]. Incursion aparece no cliente sem notas
lidas: tudo pendente.

- **Passivas de mestre por mecânica:** por palavra no id do stat ou no texto em inglês (`PADROES`). É pista de busca,
  não prova de que a passiva rende.
- **Preços:** das ligas no cache do histórico (`detector.leagues_cached`), as 5 saídas mais caras dos dias 0–6 nos
  tipos do exchange da mecânica, com o dia em que caíram à metade. Preço de saída, não lucro. Mecânicas sem tipo próprio
  (caixas-forte, santuários, exilados, chefes de mapa, tábuas) ficam sem preço automático.

## Estratégias

Uma estratégia junta mecânicas, mestre e passivas, notas por subárvore, tábuas, waystone, build, entrada e estado
(`ideia`, `pendente de teste`, `medida`, `descartada`, `invalidada`). Fica em `private/farm/estrategias.json` (do autor,
fora do git). A lista mostra também as estratégias do levantamento antigo (`private/farm/estrategias.md`, só nome e
estado). Sessões registradas na aba Sessões com o mesmo nome dão a contagem e a mediana de lucro/h por moeda; o botão
"Registrar sessão" preenche o nome.

## Limites

- A árvore completa do atlas (`metadata/atlasskillgraphs/atlasskillgraph.psg` + `passiveskills`) não foi importada: a
  página dá só o nome da subárvore e um campo para os nós escolhidos.
- O vínculo passiva → mecânica é por palavra; uma passiva genérica (raridade, monstros raros) pode cair em mais de uma.
- Waystones e tábuas continuam sem preço no exchange do poe.ninja.
