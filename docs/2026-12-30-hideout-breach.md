# Hideout: Farm → Breach

Planejador da Genesis Tree, das duas árvores do Atlas, dos mapas e dos resultados de Breach.

## Depois de um patch

`python calc/ui/modules/farm/build_breach.py` relê o cliente do jogo (cerca de 40 s) e grava `data/breach.json` e `art/breach/`, fora do git.
Ele para com erro se o formato de uma tabela mudar. Depois, `node calc/ui/modules/farm/breach.check.mjs` prova as regras, os farms prontos e a regex.

## De onde vem cada coisa

| Dado | Fonte |
|---|---|
| Nós, ligações, textos e ícones | grafos `.psg`, `passiveskills` e stat descriptions do cliente (a Genesis Tree se chama Brequel) |
| Limite por ramo (15/10/15/10) | último campo de `brequelpassivesubtrees`, sem nome no spec do PoB; bate com o Exiles Base |
| Hiveblood por nível | `brequelitemresourcevalues`; a leitura da tabela é nossa [VERIFY in game] |
| Pontos a mais | Diverse Control, Growing Wealth e Exquisite Design, pelo texto |
| Ordem de Gold, Collarbone, Divine Orbs e Catalysts | busca em todas as combinações, pela soma de itens a mais |
| Farms de equipamento e jeitos de juntar | árvores e guia públicos do Exiles Base, com o criador citado |

O jogo não mostra as chances de base: nenhuma é inventada. A estimativa só usa as chances escritas por inteiro (Altered Collarbone, Essence of
the Breach e Breachlord Sac).

## Arquivos (`calc/ui/modules/farm/`)

`breach.js` (tela), `breach-rules.js` (caminhos, limites, códigos), `breach-presets.js` (farms), `breach-setups.js` (mapas e regex),
`breach-maps.js`, `breach-log.js` e `breach-math.js` (levas e mapas medidos). Os registros ficam em `data/hideout/` pela página local, ou só no
navegador.
