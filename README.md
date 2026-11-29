# PoE Rush Overlay (Path of Exile 1, atos 1-10)

Overlay transparente, sempre no topo, que guia uma **campanha em modo rush**: zona por zona, com os
**skips usados em corridas** (speedrun), direção no minimapa, nível alvo e dicas de boss. Ele lê o
`Client.txt` do jogo e **avança sozinho** quando você entra na zona do próximo passo.

## Instalar e rodar

Requer Node.js (já instalado na máquina). Na pasta do projeto:

```bash
npm install
```

Para abrir o overlay:

```bash
npm start
```

Ou dê dois cliques em `START.vbs` (abre sem janela de console) / `START.bat`.

**No PoE**: use *Windowed Fullscreen* (tela cheia em janela) ou *Windowed*. Em *Fullscreen* exclusivo o overlay não aparece por cima do jogo.

## Como usar

1. Abra o overlay. Ele procura o `Client.txt` sozinho (standalone e Steam). Se não achar, clique em ⚙ e use **Auto** ou **…**.
2. Pode abrir no meio da campanha: ao iniciar, o overlay lê o final do `Client.txt` (últimos 3 MB, a partir da criação do seu personagem atual), descobre em que zona você está, se posiciona no passo certo e recupera o timer e os splits por ato.
   Crie o personagem e entre na Twilight Strand: o timer da run inicia e o passo 1 aparece.
3. Jogue. Ao entrar em cada zona, o overlay pula para o passo certo. Em town, ele mostra o que entregar e qual WP pegar.
4. Se quiser pular ou voltar manualmente: **Ctrl+Alt+→ / ←** (funciona com o jogo em foco).
5. **Ctrl+Alt+L** trava o overlay: os cliques atravessam para o jogo (borda fica verde). **Ctrl+Alt+H** oculta/mostra. **Ctrl+Alt+K** modo compacto.

Arraste pela barra do topo para mover; redimensione pelas bordas. Posição, tamanho, modo e progresso ficam salvos.

**Direções**: nada de graus ou norte/sul. Cada passo mostra uma **bússola** com a seta e a palavra (CIMA, BAIXO-ESQ, DIREITA…), sempre em relação ao mapa do jogo como você o vê na tela (Tab). "Cima" é o topo da tela.

**Mapa esquemático (🗺)**: cada zona tem um tabuleiro 3x3 (cima/baixo/esquerda/direita) com os pontos de referência que você precisa procurar, desenhados como ícones, e uma lista com caixas de checagem. Clique numa referência (ex.: "Ninho de Rhoa", "Você / entrada", "Vazio / beco") e depois na célula onde a achou: o overlay destaca para onde ir e traça o caminho. Regras por zona: direção fixa, canto diagonalmente oposto à sua entrada (pirâmide, Crypt, Temple of Decay), cantos candidatos que você vai eliminando com ✗ (Chamber of Sins, Sceptre of God) e rotas numeradas fixas (Kaom, Refinery, Templar Courts). O botão 📷 abre a página da zona na poewiki com fotos reais. ↺ limpa as marcações. Os dados ficam em `renderer/data/maps.js`.

**Leitura da zona (dentro do 🗺)**: acima do tabuleiro, cada zona dos 10 atos traz a **Leitura rápida** (o que fazer ao entrar, em 1-2 frases), ⚡ pulos com skill de movimento, 💡 nota (XP, portal), **Como ler a zona** (recolhível: identificar a variante pelos primeiros cômodos) e os **pontos de interesse** (WP, trial, baús, bosses, entradas). O chip ao lado do nível diz o quanto o layout muda: `fixo`, `semi-fixo` ou `N layouts`. Botões: 📐 abre a **janela do guia**: uma janela do próprio overlay, sempre por cima e sem moldura, com a página da zona no Definitiv Guide (Cyclon) já rolada na seção Layout (imagem do minimapa de cada variante), com a barra, o menu lateral e o rodapé do site escondidos; ela acompanha a zona atual (opção em ⚙), pode ser arrastada pela barra, redimensionada pelas bordas e segue o Ctrl+Alt+H e o Ctrl+Alt+L do overlay; ↗ abre a mesma página no navegador. Nada do site é copiado: a página aparece como num navegador. 📷 abre a poewiki; 🗃 o poedb. As direções seguem a convenção do overlay (cima/baixo/esquerda/direita no mapa Tab). Dados em `renderer/data/layouts.js`, reescritos em português a partir do Definitiv Guide (3.27) e do Maxroll; são regras observadas por speedrunners, não garantias do jogo.

**Trilha do ato**: sob a barra de progresso, uma ficha por zona da rota no ato (◆ WP, ☠ boss, ◈ trial; ⌂ = town), a atual em dourado, as passadas apagadas; clique para pular. O ⓘ abre o resumo do ato: zonas que mais valem aprender (com o número de variantes), os NPCs da town e uma nota de rota. Liga/desliga em ⚙.

**Itens e recompensas (📦)**: em cada zona o overlay mostra o nível da zona (= ilvl dos drops), o melhor tier possível ali de bota (velocidade), vida, resistência, sockets e flasks, marca com **NOVO** o que passa a poder cair a partir daquela zona, o banco de craft da zona e notas de farm (ex.: Humility no Blood Aqueduct). Nos passos de town ele lista **o que cada quest dá para a sua classe** (gemas) e o que a loja passa a vender. A classe é detectada pelo log quando você sobe de nível, ou escolhida em ⚙. Serve tanto para rush quanto para run normal/league start. Tabelas em `renderer/data/items.js`; recompensas geradas em `renderer/data/rewards.js`.

**Build do Finder (🧪)**: com o [PoE1 Synergy Finder](C:/PoE%201%20Synergy) aberto (`START_POE1_SYNERGY_FINDER.bat`), escolha em ⚙ uma
build por etapas (`<build>.loadouts.xml`, gerada por `lab stages`; o overlay lista as da pasta Builds do PoB e de
`builds-teste`). No passo atual aparece a etapa da build: num passo de town, a etapa cuja quest é a entregue ali
("Nesta entrega": as gemas a pegar com o NPC da recompensa ou da loja); nos outros passos, a etapa do seu nível
(do log) e o próximo marco com o que vai liberar. Também: os links do grupo principal (NOVO em verde, presas
riscadas), o botão **Copiar regex da loja** (cole na busca do vendor) e o gear planejado com o degrau. Os dados vêm
do Finder (`GET /api/pob/stages/builds`, `GET /api/pob/stages?path=`), que lê o arquivo e a rota do Exile Leveling:
o "onde pegar" é estimativa dessa rota, não leitura do jogo. Sem Finder aberto o painel avisa e o resto segue normal.

**Timer**: conta tempo de jogo da run. Pausas de mais de 10 minutos entre trocas de zona (AFK, dias diferentes) são descontadas; o número fica cinza enquanto você está parado.

### Modos da rota (⚙ → Modo)

| Modo | O que mostra |
|---|---|
| **Rush** (padrão) | Só o obrigatório + pontos de passiva que estão praticamente no caminho (Arteri, busts, Miasmeter, Deshret, Tukohama, Kishara, Greust, Piety). É a rota de corrida. |
| **Rush + pontos** | Rush + todas as quests de ponto de passiva (Dweller, Fairgraves, Abberath, Ryslatha, Gruthkul, Tolman, Gemling, Yugul, Shakari, Garukhan, Vilenta, Reliquary…). |
| **Completo** | Tudo, incluindo os trials do Labirinto. |

Opção **Trials + Labirinto Normal** (⚙, ligada por padrão): os racers de any% (Imexile, 1:55:44) não fazem pontos opcionais, mas fazem os 6 trials dos atos 1-3 e o Labirinto Normal logo após Dominus (~7 min por 2 pontos de ascendência). Desligue se a sua build não ganha muito com a ascendência cedo.

O painel de splits (⚙ → Run) compara seu tempo por ato com os splits do Imexile (1:55:44).

Em qualquer modo, a seção **Skips neste ato** lista o que a rota está pulando e por quê. Se você entrar numa zona opcional, aparece um aviso.

## O que a rota faz (resumo dos skips)

- **Ato 1**: Hailrake só para o Quicksilver; pula Dweller, Fairgraves/Allflame e trial. Depois de Merveil não dá logout: sai direto para o Ato 2.
- **Ato 2**: pula Den e Crypt; faz Chamber of Sins → Weaver → Oak → Vaal Ruins → Northern Forest → **pega o WP das Caverns** e só então volta para Kraityn/Alira/Arteri (truque do Tytykiller) → WP direto para a pirâmide.
- **Ato 3**: Docks antes do Solaris (uma viagem só até a Dialla); pula Gravicius, Library, Catacombs e trials. Piety's Pets é ponto grátis.
- **Ato 4**: Deshret no caminho; Kaom → Daresso → Belly → Malachai.
- **Ato 5**: Miasmeter no caminho; pula Reliquary e Utula.
- **Ato 6**: pula Twilight Strand, Tidal Island, Abberath e **Wetlands/Ryslatha** (Riverways liga direto na Southern Forest). Tukohama é quase grátis.
- **Ato 7**: pula Silver Locket, Gruthkul e trials; Kishara fica na plataforma da saída da Causeway.
- **Ato 8**: **skip grande de corrida**: Cesspool → Grand Promenade → Bath House → Lunaris Concourse → Lunaris Temple → Harbour Bridge → Solaris Concourse → Solaris Temple. Pula Quay/Tolman, Grain Gate e Imperial Fields.
- **Ato 9**: pula Storm Blade, Oasis/Shakari e **Garukhan** (não é necessária para abrir a Belly).
- **Ato 10**: pula Vilenta, Reliquary e Ossuary; Rooftop → Square → Torched Courts → Avarius → Canals → Kitava.

## Atalhos padrão (configuráveis em ⚙)

| Atalho | Ação |
|---|---|
| Ctrl+Alt+→ / ← | Próximo / anterior |
| Ctrl+Alt+H | Mostrar / ocultar |
| Ctrl+Alt+L | Travar (cliques atravessam) |
| Ctrl+Alt+K | Modo compacto (era Ctrl+Alt+C, que é a cópia avançada de item do jogo) |
| Ctrl+Alt+T | Zerar e iniciar o timer |
| Ctrl+Alt+O | Configurações |

## Arquivos

- `main.js` — janela Electron (transparente, always-on-top), atalhos globais, IPC.
- `src/logwatcher.js` — lê o `Client.txt` (linhas `Generating level … area "id"`, `You have entered …`, `is now level N`).
- `src/config.js` — config em `%APPDATA%\poe-rush-overlay\config.json`, detecção do `Client.txt`.
- `renderer/data/route.js` — **a rota**. Edite aqui para mudar passos, textos e skips. Cada passo tem `area` (id da zona), `req` (`req`/`cheap`/`opt`), `sp` (ponto de passiva), `dir` (graus no minimapa), `notes`.
- `renderer/data/layouts.js` — leitura de layout por zona (`LAYOUTS`, por id de área) e resumo por ato (`ATOS`).
- `renderer/app.js` — lógica do overlay (auto-avanço, timer, splits por ato, modos, painel Build do Finder).
- `main.js` também faz o `GET` ao Finder local (`finder:get`, só 127.0.0.1) e a cópia para a área de transferência.

## Fontes da rota

- Imexile, *1:55:44 A10 Kitava any% Duelist (3.26)*: https://www.youtube.com/watch?v=n4QmSWbIFk0 (splits por ato, trials + lab normal, skips dos atos 9-10)
- Imexile, *55:17 A5 Kitava deathless* (2026): https://www.youtube.com/watch?v=o99-e6IlgL4
- Tytykiller, *Definitive Guide to Speedrunning (SSF HC)* — rota de 2h10 com os skips de corrida: https://www.pathofexile.com/forum/view-thread/2679955
- PoE University, *How to level through the acts faster ft. Tytykiller*: https://www.youtube.com/watch?v=7VPGwRlzqog
- Cyclon, *5 speedrunner tricks that everyone can do*: https://www.youtube.com/watch?v=iOjBhZ96kHs
- Zizaran, *Tips for a smoother Act 1-10*: https://www.youtube.com/watch?v=wM-zLCdPmmk
- Maxroll, *Campaign Guide* (layouts, bosses, o que pular): https://maxroll.gg/poe/getting-started/campaign-guide
- Exile Leveling (direções por zona e ids de área): https://heartofphos.github.io/exile-leveling/
- The Gold Split, run de 55 min do Havoc (truques: deathwarp/portal, ignorar pontos opcionais): https://goldsplit.substack.com/p/week-2
