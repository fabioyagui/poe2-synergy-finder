# HUD mínimo e bônus permanentes por área no overlay (2026-12-07)

Pedido do autor depois de ver o overlay do Guia do Exilado (Zahduk, vídeo de 2026-12): "gostei do overlay dele que
mostra coisas importantes; talvez possamos aprimorar no nosso". A análise (particular) separou o que valia levar; o
autor escolheu começar pelo **HUD mínimo de uma linha** com os **bônus permanentes por área**. Código em `overlay/`.

## O que ficou

- **HUD mínimo** (`renderer/hud.html`, `renderer/hud.js`; `main.js` seção "HUD mínimo"): uma terceira janela igual à
  da bússola (tela cheia, transparente, `setIgnoreMouseEvents`, sem foco) que desenha só uma linha na borda de baixo
  da tela do jogo (ou de cima, em ⚙), centrada, 30 px a 1080 de altura e com zoom pela altura real da tela:
  `ATO 1 · FREYTHORN` (ato e zona real do Client.txt) · `▸` o passo atual da rota (precedido da zona do passo quando o
  jogador está noutra) · `★ +30 Spirit · The King in the Mists` (o bônus permanente desta área por ganhar; `✓` quando
  já ganho; `+N` quando a área tem mais de um) · `loja "..."` a regex da loja só na cidade (a etapa da build do
  Finder no nível do personagem, regex do ato ou geral; senão a build por etapas da aba Regex; senão o guia) ·
  `bônus 3/29 · pontos 2/24 · Spirit 30/100`. Config `hud` (`src/config.js`): `on` (padrão ligado; só aparece com a
  rota posicionada), `pos` bottom|top, `size`, `opacity`, `regex`; atalho global `toggleHud` = Ctrl+Alt+U; controles
  em ⚙ ao lado da bússola. O estado é o retrato que a janela principal já manda ao painel (`panel:sync`), enxuto em
  `hudSnap` e repassado por `hud:state` a cada `sendPanel`, então o HUD acompanha mesmo com o painel fechado.
- **Bônus permanentes** (`tools/bonus.py` → `renderer/data/bonus.js`, 29 bônus): os 24 pontos de passiva saem dos 12
  passos `sp` da rota (`route.js`; o site não lista a Siege of Oriath de Kingsmarch, a rota lista) e os outros 17
  (resistência, Spirit, vida, slot de charm, armadura/evasão/ES, mana, flasks, velocidade) do bloco `questRewards` do
  guia do Mobalytics guardado em `tools/cache/guias/` (texto do modificador do jogo, `bakedDescription`), com a área do
  site convertida no id do Client.txt por `areas.js` e cada bônus preso ao passo da rota em que se ganha (o passo que
  cita o chefe ou a quest, senão o primeiro passo da área). `kind`: pontos | spirit | res | vida | charm | outro;
  `short` é o texto curto do HUD.
- **Progresso** (`renderer/bonus-lib.js`, usado pelo painel e pelo HUD): um bônus conta como ganho quando o autor o
  marcou no painel (`bonusDone[id]`, true ganho / false por ganhar, que vence as outras regras), quando o passo da rota
  em que se ganha já ficou para trás, ou, para pontos, quando o Client.txt já contou pontos suficientes
  (`You have received N Passive Skill Points`, `app.js` soma em `state.points` e manda no retrato; os pontos são
  distribuídos na ordem da rota). O total de pontos mostrado é o maior entre o que o log contou e o que os passos
  passados somam. Não é leitura do jogo: é a melhor inferência do overlay.
- **Painel**: cartão **Bônus permanentes** (coluna Gearing, depois de "próxima recompensa") com os bônus do ato em
  chips: `✓` ganho (riscado), `○` por ganhar, dourado = a zona em que o jogador está; o título mostra
  `ganhos/total · pontos · Spirit`; o clique marca à mão.
- Dev: `--screenshot` grava também `<png>-hud.png`; na captura a janela do HUD é criada com `offscreen: true` e nunca
  aparece na tela (regra do autor desde 2026-12-05: as janelas de dentro do jogo não aparecem nos testes).

## Conferido

Capturas com um Client.txt falso (Riverbank → Clearfell → Red Vale → Cemetery → Hunting Grounds com 2 pontos →
Freythorn; depois a cidade): em Freythorn a linha mostra `★ +30 Spirit · The King in the Mists` e `bônus 2/29 ·
pontos 2/24 · Spirit 0/100` (Beira em Clearfell passou pela rota; os 2 pontos do Crowbell vieram do log); na cidade
entra a regex da etapa L15 do Smith Shield Wall e os totais sobem para 3/29 e Spirit 30/100 (Freythorn ficou para
trás). O cartão do painel listou os 5 bônus do Ato 1 em Freythorn: Beira (rota) e Crowbell (pontos do log)
riscados, Freythorn em dourado, Una e Candlemass por ganhar.

## Limites e pendências

- "Só com o jogo em foco" (opção do Guia do Exilado) ficou de fora: o Electron não sabe qual janela está em foco sem
  um módulo nativo. A linha some com Ctrl+Alt+U.
- A regex na linha é um lembrete: o HUD não recebe clique; copiar continua no painel (barra de baixo) ou no overlay.
- Pendente de conferir no jogo: se a linha de 30 px na borda de baixo atrapalha a barra de XP ou a de skills na
  resolução do autor (a borda de cima é a alternativa em ⚙), e se os passos da rota escolhidos para cada bônus batem
  com o momento em que o jogo o dá [VERIFY no jogo].
- Fora do escopo desta rodada (lista da análise): cronômetro por ato na linha (o painel já tem os splits), colagem da
  regex por atalho (Ctrl+F → Ctrl+V, decisão do autor) e os layouts.
