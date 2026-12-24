# Interface do motor (`ui/`)

Página estática que roda o motor no navegador (WASM), recalcula a cada mudança e mostra o resultado com o
detalhamento. Sem backend, sem framework, sem bundler: HTML, CSS e módulos JS.

## Compilar e abrir

```
calc\ui\build.ps1          # ou: bash calc/ui/build.sh
python calc\ui\serve.py    # http://127.0.0.1:8790/
```

- `build.ps1` / `build.sh`: instala o alvo `wasm32-unknown-unknown` e o `wasm-bindgen-cli` (a mesma versão fixada
  em `crates/calc-wasm/Cargo.toml`) se faltarem, compila `calc-wasm` em release, gera `ui/pkg/`, copia
  `gamedata/1.0/*.json` e `oracle/report.json` para `ui/data/` com um `manifest.json` e gera os índices enxutos
  em `ui/data/index/` (`tools/build_index.py`).
- `wasm-opt` (binaryen) é opcional: se estiver no PATH (`cargo install wasm-opt --locked`), o build passa `-O3` no
  `.wasm` (3,58 MB → 2,12 MB em 2026-12-23). Sem ele o pacote funciona igual, só fica maior.
- Só os dados mudaram (outra parte exportou de novo, ou o gabarito rodou): `build.ps1 -DataOnly` (`build.sh --data-only`).
- Gabarito: `python calc/oracle/parity.py --json` e depois `-DataOnly`.
- Qualquer servidor estático serve a pasta (`python -m http.server 8790` dentro de `calc/ui`). O `serve.py` só fixa
  os tipos de `.js` e `.wasm` (o registro do Windows às vezes os devolve errados) e desliga o cache.
- `ui/pkg/` e `ui/data/` são gerados; não edite.

## Como a página se organiza

| Arquivo | O que faz |
|---|---|
| `js/engine.js` | carrega o WASM e os dados; arquivo grande (`passives.json`, `skills.json`) só quando a build usa; `fetchIndex` lê os índices |
| `js/state.js` | o estado da página (build, "antes", resultado) e os ganchos entre os módulos |
| `js/main.js` | formulário da build, cálculo, detalhamento, importação (para A ou para B), ir do "Não modelado" à origem |
| `js/compare.js` | aba **Comparar**: duas builds com nome (A = formulário, B = fixada ou importada), campos em colunas com a diferença; parcelas das duas no detalhamento |
| `js/export.js` | janela **Exportar**: código de importação do PoB e XML, com a lista do que não foi |
| `js/unmodelled.js` | "Não modelado" agrupado por origem (árvore, itens, skills, minions) e por tipo; "lido e não usado" é um tipo próprio |
| `js/main-fields.js` | **a lista da vista "Principais"**: blocos, campos, rótulos e formato. Editar aqui muda a tela |
| `js/summary.js` | desenha a vista "Principais" e a vista "Companions" (um cartão por minion ou companion) |
| `js/skills.js` | editor de grupos de gems com busca no índice; support recusado aparece com o motivo do motor |
| `js/items.js` | slots do jogador (três conjuntos de armas com a troca, frascos e charms com liga/desliga, uma joia por Jewel Socket alocado), os do companion e a janela "como o motor leu" |
| `js/config.js` | Config: só as chaves do PoB que o motor lê; as outras aparecem listadas como não lidas |
| `js/tree.js` | árvore de passivas em canvas: zoom, arrasto, busca, pontos, alocar com caminho, desalocar com poda, desfazer, prévia da diferença, "Melhor próximo nó" |
| `js/groups.js` | regras que escolhem o grupo de cada campo em "Todos os campos" |
| `js/gabarito.js` | vista do relatório do `parity.py` |
| `tools/build_index.py` | gera `data/index/skills.json` (nomes, tags e partes das gems) e `tree.json` (posições, ligações e texto dos nós) |
| `js/compare-build.js` | dentro de **Comparar**: de onde vem a diferença (A com só uma parte de B), equipamento lado a lado, árvore, "Usar em A" |
| `js/trade.js`, `js/market.js` | link de busca do trade2 a partir de um item (league, tipo de venda com Instant Buyout por padrão, mínimo por linha) e a janela que o monta |
| `js/medal-rules.js` | **as regras das medalhas**: o que cada conteúdo exige e os limites de "serve" e "quase" (critério do projeto, não regra do jogo) |
| `js/medals.js` | mede (em segundo plano) e desenha as medalhas, o "Não indicado" e o cartão com o porquê |
| `js/views.js` | **registro das abas de cima**. Aba nova = um arquivo que exporta `{ id, label, available, show, refresh }` e uma linha `addView(...)` em `main.js` |
| `js/synergy.js`, `css/synergy.css` | aba **Synergy**: o mapa de âncoras do Finder cruzado com a build aberta; "Medir" recalcula a build com a peça (`Engine.trial`) |
| `js/leveling.js`, `js/leveling-rules.js` | o leveling dentro da build: etapas derivadas da build final, linha do tempo e avisos; teste: `node tools/check_leveling.mjs [build.json]` |
| `modules/` | **módulos opcionais**, uma pasta cada (código, estilo, tradução e teste). Para tirar um, apague a pasta e o nome dela em `MODULES`, em `js/main.js` |
| `modules/dummy/` | aba **Dummy**: barra de ações com teclas, alvos por ato, raridade e tier de mapa, estados com duração. `sim.js` sorteia golpes com as faixas do motor e pede números novos quando os estados mudam; `node ui/modules/dummy/check.mjs` prova que a média é o `CombinedDPS` e que ações, recargas e quebra funcionam. `build_data.py` gera `enemies.json` e `effects.json` (cliente do jogo); `build_icons.py` (o `build.sh` chama) tira do cliente os ícones de debuff para `art/`, fora do git; sem eles a aba mostra os nomes. `build_art.py` modela o boneco no Blender e, com `--moves`, renderiza os quadros do golpe (`img/`, arte própria). O histórico guarda cada golpe com os debuffs que estavam no alvo; o impacto de um debuff é o dano menos o mesmo golpe, na mesma rolagem, medido pelo motor sem ele (mudança de crit chance, acerto e velocidade não entra) |
| `tools/build_synergy.py` | gera `data/index/synergy.json` a partir de `src/economy.py` do Finder (precisa do banco do Finder; sem ele a aba some) |
| `js/i18n.js`, `i18n/en.json` | idioma: a chave é o texto em português; `js/engine-text.js` traduz os avisos do motor por padrão de frase |
| `tools/check_i18n.cjs` | acusa texto sem tradução: `node --expose-internals ui/tools/check_i18n.cjs` |
| `tools/build_ui_art.py` | tira do cliente do jogo as molduras, botões, abas, ícones e a fonte Fontin para `ui/art/ui/` (fora do git) |
| `tools/build_gem_art.py` | folha com a imagem de cada gem para a vista Skills (`ui/art/gems.webp`, fora do git) |
| `tools/publish.py` | monta a cópia pública em `ui/dist/`: sem arte do jogo e sem os filtros do trade, salvo `--with-game-art` e `--with-trade`; recusa a cópia sem o aviso da GGG |
| `tools/build_licenses.py` | regrava `licenses.txt` (Path of Building e crates do motor) quando muda uma dependência |
| `tools/fetch_trade.py` | atualiza `gamedata/trade.json` (leagues, stats e filtros do trade2) |
| `css/app.css` | estrutura e cores (um tema só, escuro), larguras de notebook e de monitor grande |
| `css/game.css` | a cara do jogo por cima: molduras, botões, abas, inventário, cabeçalho de item e medalhas |

- **Companions** fica ao lado de Principais e só aparece quando a build tem minion ou companion.
- **Principais** é a tela padrão. Campo listado que o motor não devolveu aparece como "não calculado", nunca 0.
  **Todos os campos** continua dirigida pelos dados: campo novo de um módulo aparece sozinho.
- A lista de gems vem do índice (cerca de 400 KB), não do `skills.json` (8,8 MB), que só é lido quando a build tem skill.
- Com o leveling ligado, o **Guia de pontos** da árvore mostra a ordem de alocação, as escolhas STR/DEX/INT
  e as ligações entre os nós. As setas do painel percorrem as adições e trocas de atributo desde a etapa
  anterior. Clique no número central para localizar o passo verde. Os números vermelhos com sinal de menos
  remetem à etapa anterior e localizam os pontos a devolver. Cinza indica pontos futuros até a próxima
  mudança de rota. O navegador lembra a visibilidade do guia e o último passo consultado da mesma rota.
  A navegação não edita a build nem acompanha o personagem no jogo.
- Se o personagem já desbloqueou os oito pontos de ascendência, `leveling.fullAscendancyFrom` no JSON
  informa o primeiro nível com os oito disponíveis. O corte automático e os avisos respeitam esse nível
  apenas nesse plano. Etapas anteriores e planos sem o campo continuam usando a estimativa padrão.
- A árvore vem do `TreeData/<versão>/tree.json` do PoB (`data/pob/engine_config.json`, `pob_src_path`); a geometria de
  órbita é a de `Classes/PassiveTree.lua`. Sem o PoB instalado o índice da árvore não é gerado e a aba some.
  Clique aloca com o caminho mais curto; num nó alocado, desaloca e leva junto o que ficaria solto (como o PoB).
  Pontos: nível − 1 mais os de missão pelo ato do nível (tabela `acts` de `Modules/Build.lua`: 4 a partir do 16, 8 do
  33, 12 do 46, 16 do 54, 20 do 61, 24 do 65) e 8 de ascendência; nós `isFreeAllocate` não gastam. Passar do limite
  e nó solto (sem ligação com o início da classe) só avisam: o motor calcula o que estiver alocado.
- "Melhor próximo nó" testa cada nó a até N pontos (1 a 5) da árvore alocada, com o caminho mais curto, e ordena por
  ganho por ponto no campo escolhido. É uma amostra limitada, não um otimizador: não combina ramos. Caminhos que somam
  os mesmos textos contam uma build só; a tela mostra quantas builds calculou e em quanto tempo.
- Exportar para o PoB leva um loadout só. O que a build do motor não guarda não volta: outros loadouts, notas, itens
  fora do conjunto equipado, `ModRange` dos itens; companions (Summon Squire) não existem no PoB e saem com aviso.
- Frasco e charm ligados são as chaves de config `activeFlask<N>` / `activeCharm<N>`; o conjunto 2 de armas é
  `useSecondWeaponSet`. O motor não tem terceiro conjunto: o botão troca as armas dele com as do conjunto 1.
- O índice da árvore (cerca de 940 KB) só é lido ao abrir a árvore, a seção Itens (sockets de joia) ou o grupo Árvore
  do "Não modelado" (nomes dos nós). O de skills é lido no começo, porque a seção Skills abre com a página.
- Config mostra uma condição só quando o motor lê a chave. Ao ligar uma chave nova no motor, acrescente em `js/config.js`.

## API do WASM (`crates/calc-wasm`)

- `new Engine(version, names, texts)`: `names[i]` é o arquivo de dados, `texts[i]` o conteúdo.
- `engine.calculate(buildJson, repeat)`: JSON com `player`, `enemy`, `minions` (cada um com `name`, `level`,
  `count`, `output` e `stats` = stats que têm modificadores), `unmodelled`, `micros` (média de `repeat` cálculos,
  sem JSON), `modules`.
- `engine.breakdown(actor, stat)`: detalhamento no último cálculo; `actor` = `player`, `enemy` ou `minion:N`.
- `engine.preview(buildJson, "Campo1,Campo2")`: calcula outra build sem trocar o último cálculo; devolve só os campos
  pedidos do jogador e de cada minion (a árvore usa para a diferença ao passar o mouse).
- `engine.inspect_item(slot, texto, nível)`: como o motor leu um item: base, propriedades calculadas e cada linha
  como `modelled`, `unmodelled` ou `bonded`.
- `engine.skills_info()`: grupos do último cálculo (jogador e companions): skill ativa, partes, e cada gem com
  `accepted` e o motivo quando o support não se aplica.
- `engine.import_pob(texto)`: código de importação ou XML do PoB (crate `calc-import`) → `{build, warnings,
  tree_version, pinned}`. Precisa de `skills.json` carregado para fixar nomes ambíguos.
- `engine.export_pob(buildJson)`: `{xml, code, warnings}` (crate `calc-import`, `export_build`); importar de novo o
  que saiu dá a mesma build.
- `engine.preview_many(buildJson, setsJson, "Campo1,Campo2")`: `setsJson` = `[{"add":[ids],"choices":{"id":"Str"}}]`;
  calcula a build com cada conjunto de nós a mais e devolve `{results:[{campo:valor}|null], count, ms}`.
- `engine.breakdown_of(buildJson, actor, stat)`: detalhamento de um campo em outra build, sem trocar o último cálculo.
- `engine.skills_info()` devolve também o `id` do efeito de cada gem (o "Não modelado" acha a gem por ele).
- `data_files()`: arquivos de dados que o motor sabe ler. `reads_data_file(nome)`: o mesmo, um a um, com os
  `statmap_*.json` incluídos (custo, defesa, minions); é por ele que a página escolhe o que baixar.

Teclado: `/` vai para a busca (da árvore, ou dos campos em "Todos"), `Esc` fecha o detalhamento ou a busca de gems,
setas e Enter escolhem na busca; na árvore, setas movem, `+`/`-` dão zoom, `0` enquadra, Enter aloca ou desaloca o
nó em destaque, `Ctrl+Z` desfaz e `Ctrl+Y` (ou `Ctrl+Shift+Z`) refaz.

## Equipamento

`js/gear.js` (tela) e `js/sockets.js` (reescreve o texto do item: sockets, runas, rolls, variante). O item continua sendo
texto na build. O catálogo vem de `data/index/gear.json` (`tools/build_index.py`), com a arte de
`tools/items/item_art.json` (refazer com `python tools/items/build_art.py` quando sair patch). As imagens são pedidas a
image.ggpk.exposed; sem internet aparece o nome do item. "Ordenar por ganho" recalcula a build com cada opção.

"Testar item do market" (ou Ctrl+V na tela) lê o texto copiado do jogo ou do site de trade, com ou sem as faixas dos
modificadores, calcula a build com o item em cada slot onde ele cabe e mostra a diferença. A build só muda em "Usar aqui".

## Arte da árvore

`tools/build_tree_art.py` lê as texturas de `TreeData/1_0` do PoB instalado e monta `ui/art/` (folhas .webp e `art.json`);
`js/tree-art.js` desenha com elas, nos tamanhos que o PoB usa. A arte é da Grinding Gear Games: a pasta fica fora do git e
cada máquina gera a sua (Python 3.14 e Pillow). Sem ela, a árvore usa formas simples. A ascendência da build aparece no
centro, como no jogo.

## Visual do jogo

A arte e as fontes são da Grinding Gear Games: saem do cliente instalado na máquina, ficam em `ui/art/` (fora do git) e não
devem ser publicadas. Sem o cliente a página funciona com cores e fontes de reserva.
