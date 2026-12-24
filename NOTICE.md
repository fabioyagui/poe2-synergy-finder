# Avisos de terceiros

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.

- Path of Exile, Path of Exile 2, os nomes, textos, dados e artes do jogo pertencem à Grinding Gear Games.
- Este projeto não é afiliado à GGG, ao Path of Building Community, ao RePoE, ao poe.ninja, à Anthropic nem à OpenAI.

## O que está neste repositório

- `web/vendor/xterm.js` e `web/vendor/addon-fit.js` vêm do projeto xterm.js (MIT; ver `web/vendor/LICENSE-xterm.txt`).
- `calc/` (o motor de cálculo) leva regras portadas do Path of Building Community (PoE2) para Rust. `calc/gamedata/` leva
  tabelas de dados do jogo exportadas dele e do RePoE (repoe-fork), e `calc/gamedata/trade.json`, a lista de leagues e
  filtros do site de trade oficial. O Path of Building e o RePoE são MIT; a licença deles cobre o trabalho deles, não os
  dados do jogo, que são da GGG.
- As licenças do Path of Building e das bibliotecas Rust do motor estão em `calc/ui/licenses.txt`.
- O boneco e o pátio do Dummy (`calc/ui/modules/dummy/img/`) são arte própria deste projeto.
- A licença MIT do arquivo `LICENSE` vale para o código do projeto, não para o que é da GGG ou de terceiros.

## O que não está

- O Path of Building instalado e o bridge `pob2-mcp` (GPL-3.0) são baixados pelo próprio usuário em tempo de execução.
- A arte e as fontes do cliente do jogo (`calc/ui/art/`, `calc/ui/modules/dummy/art/`) são geradas na máquina de quem tem o
  jogo instalado e ficam fora do git. A cópia pública da página (`calc/ui/tools/publish.py`) sai sem elas.
