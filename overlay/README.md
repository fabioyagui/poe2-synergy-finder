# PoE2 Rush Overlay (Path of Exile 2)

Overlay transparente, sempre no topo, que guia a **campanha do Path of Exile 2 em modo rush**: zona por zona,
com os skips, a próxima saída, o nível alvo e as recompensas permanentes de cada quest. Ele lê o `Client.txt`
do jogo e **avança sozinho** quando você entra na zona do próximo passo.

Porte do PoE Rush Overlay do PoE 1 (`C:\Overlay POE\POE 1`, mesmo motor), feito em 2026-11-29 para a 0.5 e
preparado para o 1.0 (11/12/2026: Atos 5 e 6 entram pelos dados, ver "Atualizar para o 1.0").

## Instalar e rodar

Desde 2026-12-04 o overlay vive dentro do pacote do PoE2 Synergy Finder, na pasta `overlay/` (o atualizador do
Finder leva a pasta junto, sem `node_modules`). Requer Node.js. Na pasta `overlay/`:

```bash
npm install
npm start
```

Ou dê dois cliques em `START.vbs` (sem janela de console) / `START.bat`.

**No PoE 2**: use *Windowed Fullscreen* ou *Windowed*. Em *Fullscreen* exclusivo o overlay não aparece por cima.

## Como usar

1. Abra o overlay. Ele procura o `Client.txt` sozinho (Steam, standalone `Path of Exile 2` e
   `Path of Exile 2 - poe2_production`; o modificado mais recentemente vence). Se não achar, ⚙ → **Auto** ou **…**.
2. Pode abrir no meio da campanha: ele lê o fim do `Client.txt` (últimos 3 MB, a partir do nascimento do seu
   personagem atual em The Riverbank), descobre em que zona você está e recupera o timer e os splits por ato.
3. Jogue. Ao entrar em cada zona, o overlay pula para o passo certo. Em town, ele mostra o que entregar.
4. Pular ou voltar à mão: **Ctrl+Alt+→ / ←**. **Ctrl+Alt+L** trava (cliques atravessam), **Ctrl+Alt+H** oculta,
   **Ctrl+Alt+K** compacto, **Ctrl+Alt+T** zera o timer, **Ctrl+Alt+O** configurações. **Ctrl+Alt+Z** esconde tudo o
   que fica sobre o jogo de uma vez (overlay, guia, bússola, HUD, gear) e, apertado de novo, devolve cada peça como
   estava; não muda o que cada uma tem ligado e vale só até fechar o programa (2026-12-12).

## O que muda em relação ao PoE 1

- **O log do PoE 2 não diz o nome da zona.** Só existe `Generating level N area "G2_10_1"`; a linha
  `You have entered …` do PoE 1 não existe. O nome, o nível, o waypoint, as ligações e os chefes de cada área vêm
  do `world_areas.json` do RePoE (`renderer/data/areas.js`, gerado por `tools/areas.py`).
- **Ids de área**: `G1_*`–`G4_*` (Atos 1–4), `P1_*`/`P2_*`/`P3_*` (Interlúdios), `G_Endgame_Town` (The Ziggurat
  Refuge). `G1_1` (The Riverbank) é o nascimento de todo personagem: reinicia rota e timer.
- **Classe e ascendência**: o log mostra `(Deadeye) is now level 23` depois de ascender; `renderer/data/classes.js`
  (gerado por `tools/classes.py` do RePoE) mapeia ascendência → classe. Shadow e Duelist entram quando o RePoE do 1.0
  publicar as ascendências deles.
- O log também traz `You have received N Passive Skill Points` (e `Weapon Set Passive Skill Points`): o overlay avisa.
- **Sem bandidos e sem Labirinto.** O equivalente são os **trials de ascendência** (Trial of the Sekhemas no Ato 2,
  Trial of Chaos no Ato 3): opção em ⚙, ligada por padrão.
- **Recompensas de quest são permanentes e iguais para todas as classes** (+resistências, +spirit, +vida, slot de
  charm, pontos de passiva, Uncut Skill Gem): `renderer/data/rewards.js`. Não há gema por classe.
- **Guia**: guia de build do Mobalytics escolhido em ⚙. Mostra o que fazer no ato (cada passo com a zona, o nível ou o item que o libera), como jogar, gemas e suportes, ordem dos notáveis, prioridade de gear e a regex da loja. Os passos da zona atual aparecem também sob o passo da rota e no trilho da bússola ("build aqui"). Para incluir outro guia: `npx electron tools/guia/baixar.js mobalytics.gg/poe-2/builds/<slug> tools/cache/guias/<slug>.json` e `python -I tools/guia.py`; os passos por zona são escritos à mão em `tools/guia/<slug>.passos.json` (sem esse arquivo o guia entra só com os dados). Uma build por etapas do Finder (`builds-teste/<pasta>/L<nível>.xml`) também vira guia: `python -m src.lab.guide_export <pasta> --name "..."` na pasta do Finder escreve `tools/guia/<pasta>.guia.json` (um ato por etapa mais próxima do fim do ato; gems, árvore, gear e regex da etapa; ícones do mesmo CDN) e regenera o `guides.js`; o "como jogar" por ato vai no `.passos.json` como nos outros.
- **Antes de começar** (⚙ e, no primeiro passo, na aba Itens): checklist das configurações do jogo que valem para o rush (transparência do mapa, tecla de dodge roll, alocação rápida de atributo, restrições de gem desligadas, canais de áudio). Nas cidades a aba Itens mostra os atalhos de clique nos NPCs (Ctrl+clique no Hooded One identifica, Alt+clique abre o respec, Alt+clique direito no gambler) e quem é o gambler, o marcial e a caster do ato (`renderer/data/tips.js`).
- **Itens (📦)**: tiers de bota (velocidade), vida, resistências, +nível de skills, dano de arma, spirit, frascos e charms por nível de área, gerados
  do RePoE (`tools/items.py`). Sem sockets de link: a skill escala por nível de gema e supports.
- **Gear da build por área** (2026-12-10, `renderer/gear-lib.js`, usado pelas duas janelas): `tools/items.py` também grava em `items.js`
  as bases lançadas por classe de item (armas, mão secundária, peitoral, elmo, luva, bota) com nível de drop e números (dano médio e
  APS da arma; armadura, evasão e ES da peça; a skill concedida; bases Runeforged/Runemastered da 0.5 ficam fora). O "kit" da build
  sai do gear do guia escolhido (`guides.js`), senão do gear da etapa do Finder, senão da arma padrão da classe; a defesa é a mais
  frequente nas peças do kit. Para cada zona da rota, a seção Gearing mostra **TROCA DE GEAR** (a 1ª zona da rota com nível de área
  >= nível de drop de uma base que rende >= 12% a mais que a última recomendada na arma, >= 50% na peça: na campanha a peça troca
  pelo afixo), "cai a partir daqui", a melhor base de cada slot no ilvl atual com a próxima troca (base, nível, zona da rota) e,
  para varinha/cetro/cajado (sem número de base), o afixo `Arma +skills` que já rola. As notas de zona (`data/items-notes.js`) levam
  `for: martial | caster | any | <classe de item>`: Red Vale (Refined Arms chests, uma arma marcial de cada tipo) aparece com ⚔ para
  quem ataca e com "não compensa desviar" para caster. O passo e a zona ganham o selo **⚔ GEAR** quando há troca ou drop do tipo da
  build. Regra: ilvl do drop = nível da área; nada disso mede a build, é "o que pode cair".
  A tabela (Slot · Tem/Equipado · Procurar agora · Próxima troca) lê a ficha do personagem quando o Finder a trouxe:
  **vermelho** = a peça equipada está atrás da base recomendada que já cai (ou, sem ficha, a troca chega nesta zona; arma de
  outra classe na mão também é vermelho), **verde** = o que procurar agora (base + o afixo que já rola no ilvl), cinza = a
  peça já serve (ou é unique/base fora da lista: compare à mão).
- **Módulo de gear sobre o jogo** (`renderer/gear.html|js`, janela própria no molde do HUD: nunca recebe clique, `Ctrl+Alt+G`
  liga/desliga): a mesma tabela num cartão na borda direita (config `gear`: `pos` right|left, `top` em px de 1080, `size`,
  `opacity`), com o ponto vermelho/verde/cinza por slot, a nota ⚔ da zona e a legenda. Na captura de dev sai em
  `<png>-gear.png` (offscreen, como o HUD).
- **Idioma do módulo de gear** (decisão do autor, 2026-12-10): o cartão Gearing, a tabela de gear, a seção de flasks e o
  cartão sobre o jogo ficam inteiros em inglês (slots, bases, afixos como o jogo escreve, legendas e explicações);
  `tools/items.py` gera os limiares em inglês e `items-notes.js` tem as notas em inglês. O resto do overlay segue em
  português.
- **Flasks e charms por zona** (`renderer/flask-lib.js`, 2026-12-10): abaixo da tabela de gear, no painel, no overlay e no
  cartão sobre o jogo. Uma linha para a flask de vida, uma para a de mana e uma por slot de charm (o cinto da ficha diz
  quantos; sem ficha, 1 e 2 depois de Ancient Vows [VERIFY]). Vermelho = a flask equipada está num tier abaixo do que já
  cai nesta zona (sem ficha: um tier novo chega aqui), ou falta um charm que o guia da build pede e que já cai; verde =
  tier certo sem afixo bom, ou o que procurar; cinza = em dia (✓ nos afixos que batem). A linha "TROCA DE FLASK" diz
  qual tier passa a cair na zona e que o vendedor caster da cidade também vende quando a loja sobe [VERIFY]. Afixos: os
  que o guia Mobalytics escreve na variante (`variant.flasks`, extraído por `tools/guia.py`) valem como pedido da build;
  sem pedido, o guia genérico (método, [VERIFY]): vida com quantidade ou parte na hora + carga ao matar; mana por tipo
  de build (caster: quantidade ou em mana baixa + carga ao matar ou menos cargas por uso; marcial: quantidade + cargas
  ganhas); charm com duração + carga ao matar. Charms sem pedido: o do chefe do ato (Sapphire para Geonor, Topaz para
  Jamanra, Ruby para Rudja) e os de ailment na ordem em que caem (Thawing L12, Staunching L18, Antidote L24, Grounding e
  Dousing L32, Amethyst L40). Cada afixo mostra o tier que rola no ilvl da zona (`ITEMS.flasks.mods`, RePoE).
- **Mapa do ato (🧭, e no painel)**: com a arte do jogo de fundo e as zonas na posição real quando o ato tem
  `renderer/worldmap/act<N>.jpg` (fora do git) e pinos em `renderer/data/mappins.js`; sem isso, layout automático das
  zonas da rota pelas ligações (`renderer/actmap.js`). O mapa-múndi do PoE 2 é um cenário gerado por tiles, sem
  imagem nem posições no cliente (a `MapPins` do PoE 2 não tem coordenadas): o fundo vem de um screenshot do mapa
  (tecla U) e os pinos são calibrados uma vez por ato em `tools/mappins/calibrar.html` → `node tools/mappins/gerar.js`
  (`tools/mappins/README.md`).
- **Regex da loja por ato (📋, aba Regex)**: escolha uma build por etapas (as pastas `builds-teste/<nome>/` do Finder,
  geradas por `lab stages`; o overlay lê o `etapas.md` direto, sem o Finder aberto) e cada ato ganha um botão
  **Copiar** com a regex de vendedor da etapa que cabe naquele ato (a de maior nível que não passa do último nível de
  área do ato). O ato atual fica em destaque; "Todas as etapas" lista cada L<N> com o gear planejado. A pasta do Finder
  é configurável em ⚙ (padrão `C:/PoE2/poe2-synergy-finder`).
- **Painel no 2º monitor** (⚙ ou Ctrl+Alt+P; desde 2026-12-05 é a tela principal, o overlay e a bússola começam
  desligados; v3 no mesmo dia): uma janela de tela cheia, aberta no monitor em que o overlay não está, em três
  colunas e com a regex da loja embaixo, perto da tela do jogo. A cor diz o assunto; três tamanhos de fonte (o
  passo, a saída e os números da ficha grandes; texto corrente médio; cinza pequeno só no que se procura).
  **Esquerda**: **Zona** (dourado): a zona real (Client.txt), a próxima saída em letra grande com a direção, as outras
  saídas numa linha. **Agora** (claro): a fila da zona, um item grande de cada vez; a fila são os marcos da bússola
  (`data/nav.js`) com o marco atual vindo da bússola (F8 feito, F7 voltar, clique num marco pula até ele; a fila
  vira sozinha quando o Client.txt muda de zona) e, onde a zona não tem marcos (cidades), os passos da rota nessa
  zona; a última linha é sempre o passo seguinte da rota. **Bússola** (azul): a regra do layout (`NAV_NOTE`,
  `data/layouts.js`) e os links poe2wiki/poe2db. Depois e skips do ato ficam dobrados.
  **Centro**: **Personagem** (marfim): a ficha do personagem o tempo todo: nome, ascendência, nível (e o nível do
  Client.txt quando já passou do da ficha), liga; vida, escudo, mana, spirit, armadura, evasão, bloqueio, velocidade;
  força/destreza/inteligência contra o que as gems e itens exigem (vermelho quando falta); resistências (vermelho
  negativa, âmbar abaixo de 40); o **inventário no layout do jogo** (arma e mão 2 de 2x4 nas pontas, elmo 2x2,
  peitoral 2x3, anéis e amuleto 1x1, luvas e botas 2x2, cinto 2x1, frascos 1x2 e charms embaixo) com o **ícone
  oficial de cada item** da CDN da GGG, a borda na cor da raridade, runas encaixadas e corrupção marcadas, slot
  vazio em vermelho (mão 2 apagada com arma de duas mãos), troca de arma e joias da árvore em miniaturas; clique num
  item abre os mods; e as **gems** com ícone, nível, custo, a skill principal marcada, os supports encaixados em
  ícones e cada encaixe vazio como um círculo vermelho, e o **DPS de cada gem** medido no PoB (`ficha.gem_dps`:
  carrega o snapshot com a config da faixa e seleciona cada skill ativa; DPS combinado, dano por hit e usos por
  segundo; inimigo padrão, sem cargas; 0 pode ser skill que o PoB não modela ou personagem sem arma). Com arma no
  segundo conjunto, cada skill é medida nos dois conjuntos e fica a maior, marcada **set II** (no jogo cada skill usa
  o conjunto a que está presa e a troca é automática; a API da GGG não diz qual, e o PoB calcula com um só). O número
  grande é **como a tela de Skills do jogo** (`ficha.game_numbers`: dano sem inimigo, hit médio com crítico, DPS = hit ×
  lances por segundo, mín–máx do dano total); embaixo, menor, o PoB contra o inimigo da faixa (armadura, resistência,
  exposure da própria skill, selos e repetições). **Clique na gem** abre os extras (`ficha.extras_of`: cast, crítico,
  cooldown, duração, área, selos, projéteis, custo, nível efetivo da gem, o inimigo da faixa e o conjunto de armas). O seletor
  **seguir** no cabeçalho escolhe a build por etapas a acompanhar (a mesma lista do ⚙; os Snapshot ficam de fora):
  Urgente, Consertar, Build e a regex passam a comparar com a etapa do seu nível, e a medida refaz na hora.
  O inventário é desenhado sobre a tela de inventário do próprio jogo (`renderer/img/inventario.webp`, captura do autor com
  os itens apagados; arte da GGG): cada slot fica na posição medida na captura, em porcentagem, e os botões **I / II**
  trocam o conjunto de armas.
  **Comparar item copiado** (abaixo do inventário): Ctrl+C sobre um item no jogo e clique (ou cole o texto no campo);
  o Finder equipa o item no seu Snapshot dentro do PoB 2 e mostra o que sobe e o que desce (DPS da skill principal,
  vida, EHP, mana, resistências, armadura, evasão, atributos...), as linhas do juiz que mudam de estado e um aviso se o
  requisito de atributo não fecha. Anel vai no anel vazio; com os dois cheios, testa trocar cada um. Frasco, charm e
  joia não entram (`POST /api/pob/item-preview`, `src/lab/item_preview.py`; sem nota, cada medida diz se subiu ou desceu).
  O grupo **gerar etapas** do mesmo seletor cria uma build por etapas com um clique: da build atual do Finder (a última
  carregada na página dele) ou de um Snapshot do PoB 2. O Finder abre a build no lab, roda `lab stages` e fecha
  (`GET /api/pob/stages/generate`, uns 10 a 30 s); a pasta sai em `builds-teste/<nome>/` e vira a build seguida.
  O mesmo botão existe na página do Finder (**Gerar etapas desta build**, ao lado do Carregar build).
  Itens e gems vêm do JSON da API da GGG (o que o jogo mostra);
  os números e os alvos, do PoB 2 headless do Finder (`/api/pob/ficha`, `src/lab/ficha.py`; ícones por
  `/api/pob/icon`, guardados em `data/cache/icons`). A ficha atualiza sozinha ao subir de nível e ao entrar na cidade
  (onde o gear muda), no máximo a cada 2 min por causa do limite da API da GGG (um 429 faz esperar o tempo pedido);
  **⤓ atualizar** força. Ao abrir, mostra a última ficha gravada no Finder sem pedir à GGG.
  **Direita**: **Urgente** (vermelho): as duas linhas do Consertar mais longe do alvo (estado longe ou médio), com o
  número, a barra e como resolver; o alvo é a etapa do plano (build em ⚙) ou as metas por faixa do juiz.
  **Gearing** (verde): o que procurar agora em fichas por categoria (`data/items.js`, ilvl da zona, "NOVO a partir
  daqui") e a próxima recompensa de quest. **Referência** (cinza), dobrada até se pedir: mapa do ato (clique numa
  zona para pular até ela), detalhes (abas Zona, Guia de build, Build (Finder) com a regex da build, Consertar
  completo), NPCs do ato com os atalhos de clique quando está na cidade, checklist "Antes de começar" e dicas.
  **Embaixo**: a **regex da loja** em quatro modos, com copiar: **Genérico** (`life|movement|elemental|fire r|cold
  r|lightning r`), **Cidade** (tokens curtos no estilo do `VENDOR_TOKENS` do Finder para as categorias de gearing que
  já rolam no ilvl da zona do ato), **Nível** (as mesmas, pelo nível do personagem: o que ele já pode usar) e
  **Build** (a etapa do Finder, a build por etapas ou o guia). O modo fica na config (`panel.regexMode`).
  O painel não lê o Client.txt nem guarda progresso: a janela principal manda um retrato do estado a cada render
  (`panel:sync`, com a ficha) e o painel devolve comandos (`panel:cmd`: próximo passo, pular, recarregar, `ficha`;
  `compassSet`/`compassStep` mexem no marco da bússola em main.js). Posição, aba, detalhes abertos, modo da regex e
  tamanho da fonte (A−/A+) ficam na config (`panel`). O painel abre sempre na partida, mesmo com `panel.on = false` guardado de antes, e um
  segundo clique no lançador com o overlay já rodando traz o painel à frente (antes mostrava a janela do jogo); o ✕
  encerra o programa, – minimiza, Ctrl+Alt+P esconde e reabre. A janela sobre o jogo só aparece por Ctrl+Alt+H. Dev:
  `--screenshot` também grava `<png>-panel.png` (`--panelexec` roda JS no painel antes; `--panelwait=<ms>` espera;
  `--compassidx=N` põe a bússola no marco N); um erro de render aparece no cartão Agora em vez de travar em
  "Carregando rota…". A CSP do painel aceita imagens de `127.0.0.1`/`localhost` (os ícones vêm do Finder).
- **Bússola (seta + marcos da zona)**: uma segunda janela de tela cheia, transparente, que nunca recebe clique. Ao
  entrar numa zona (Client.txt) ela mostra uma seta grande no centro e, na lateral, o trilho de marcos daquela zona
  (`renderer/data/nav.js`, editado à mão; frases que só descrevem o layout ficam em `NAV_NOTE` e aparecem sob o nome
  da zona). O trilho fica à esquerda por padrão: à direita ele disputa espaço com o rastreador de missões do jogo. A
  seta espera 3 s ao entrar na zona, até o letreiro do jogo sair. Com o cursor em cima, o trilho e a seta quase somem (inventário aberto por baixo). **F8** = achei o marco (avança), **F7** = voltar, **Ctrl+Alt+B** liga e
  desliga; os três são atalhos globais e mudam em ⚙ (junto com o lado do trilho). O marco de cada zona fica lembrado
  na sessão: ir à cidade e voltar não zera; personagem novo zera. Limite: o jogo não expõe posição nem o layout
  sorteado, então a bússola mostra a regra do guia para o marco em que você diz estar, não a direção real. Setas
  N/NE/... valem porque a câmera é fixa; "oposto à entrada", "cole numa parede" e afins são glifos. Cidades e zonas
  sem marcos (quase todos os Interlúdios) não mostram nada. Nenhum marco foi conferido no jogo.
- **HUD mínimo (uma linha na borda da tela do jogo)**, desde 2026-12-07, ideia tirada do overlay do Guia do Exilado
  (Zahduk): uma terceira janela igual à da bússola (tela cheia, transparente, nunca recebe clique) que desenha só uma
  linha embaixo (ou em cima, em ⚙): `ATO 1 · FREYTHORN` (ato e zona real do Client.txt) · `▸` o passo atual da rota
  (com a zona do passo na frente quando você está noutra) · `★` o bônus permanente desta área por ganhar (ou `✓` já
  ganho) com a quest que o dá · a regex da loja quando você está na cidade (a etapa da build do Finder no seu nível,
  senão a build por etapas da aba Regex, senão o guia) · os totais: bônus ganhos/29, pontos de passiva/24, Spirit/100.
  **Ctrl+Alt+U** liga e desliga; em ⚙ ficam a borda, o tamanho, a opacidade e se a regex aparece. Ligado por padrão,
  mas só aparece com a rota posicionada. O estado é o mesmo retrato que a principal manda ao painel (`panel:sync`),
  enxuto, repassado por `hud:state`, então o HUD acompanha mesmo com o painel fechado. Dev: `--screenshot` grava
  `<png>-hud.png` (na captura a janela desenha fora da tela, `offscreen`, e nunca aparece).
- **Bônus permanentes da campanha** (`renderer/data/bonus.js`, gerado por `python -I tools/bonus.py`): 29 bônus por
  área. Os 24 pontos de passiva vêm dos passos `sp` da rota (12 passos, Kingsmarch incluído); os outros 17
  (resistência, Spirit, vida, slot de charm, armadura, mana, flasks, velocidade) vêm do bloco `questRewards` de um
  guia do Mobalytics guardado em `tools/cache/guias/` (texto do modificador do jogo), cada um preso ao passo da rota em
  que se ganha. O painel mostra o cartão **Bônus permanentes** (Gearing) com os bônus do ato: `✓` ganho, `○` por
  ganhar, dourado = a zona em que você está; o clique marca à mão (`bonusDone` na config). Um bônus conta como ganho
  quando foi marcado, quando o passo da rota já ficou para trás ou, para pontos, quando o Client.txt já contou pontos
  suficientes (`You have received N Passive Skill Points`, na ordem da rota; `renderer/bonus-lib.js`). É a melhor
  inferência do overlay, não uma leitura do jogo.
- **Build do Finder (🧪)**: as etapas da build por etapas escolhida em ⚙ (`/api/pob/stages`, `/api/pob/stages/builds`
  do Finder). Com o Finder fechado o painel avisa e o resto segue normal.
- **Consertar (🩺)**: o seu personagem contra um alvo, o mais longe primeiro, medido no PoB 2 headless do Finder
  (`/api/pob/diagnose`). O personagem é o `Snapshot*.xml` mais recente da pasta Builds do PoB 2. Com uma build
  escolhida em ⚙ o alvo é a etapa do plano no seu nível; **sem build, o alvo são as metas por faixa de nível do
  juiz do Finder** (vida + ES, resistência só a partir dos mapas, atributos, pontos de passiva e de ascendência,
  supports da skill principal, mana por segundo, slots vazios), escolha de método, não regra do jogo. Dois jeitos de
  ter o Snapshot: **⤓ importar** pede ao Finder o JSON do personagem guardado nele (interface do Finder → Minha
  conta GGG → Snapshot JSON oficial, colado de `api.pathofexile.com/character/poe2/<nome>`) e o Finder o converte
  com o código de importação do próprio PoB (`/api/pob/characters`, `/api/pob/import-character`), gravando
  `Snapshot <nome>.xml` na pasta Builds; ou no PoB: Import from website → salvar com "Snapshot" no nome. O overlay
  vigia a pasta Builds (`main.js`, `snapshot:changed`): um Snapshot novo ou salvo de novo refaz a medida sozinho.
  Com mais de um personagem no Finder, vale o do Client.txt (nome do levelup); senão o mais recente. **⤓ importar** tenta antes
  a conta GGG pela sessão OAuth do PoB 2 instalado (`src/lab/ggg_pob.py` do Finder lê e renova o token do
  `Settings.xml` do PoB; a conta precisa estar autorizada no PoB: Import from website → Authorize), com o nome do
  Client.txt ou o personagem atual da conta, e só então o JSON guardado — ver
  `docs/2026-12-05-importar-personagem-consertar.md`. Desde o painel v3, **⤓ importar** e **⤓ atualizar** são o
  mesmo pedido (`/api/pob/ficha?refresh=1`): baixa, grava o Snapshot, mede e devolve a ficha com as linhas do
  Consertar; a aba Consertar fica em dia sem medir de novo. Dev: `--panelwait=<ms>` espera o
  Consertar carregar entre o `--panelexec` e a captura.
- **Leitura da zona (🗺)** e tabuleiros 3x3: estruturas vazias (`layouts.js`, `maps.js`); preencher zona a zona.

## Modos da rota (⚙ → Modo)

| Modo | O que mostra |
|---|---|
| **Corrida pura** | Só o obrigatório + bônus permanentes praticamente no caminho. |
| **Corrida + pontos** | Corrida + todas as quests de ponto de passiva. |
| **Começo de liga: tudo** | Tudo, inclusive quests opcionais que só dão item. |

Em qualquer modo, **Skips neste ato** lista o que a rota está pulando e por quê. Se você entrar numa zona
opcional, aparece um aviso.

## Rota

A fonte editável é `tools/rota/*.json` (um arquivo por bloco de atos: passos, notas, quests, recompensas, fontes com
data, pendências); `python -I tools/rota.py` gera `renderer/data/route.js` e `renderer/data/rewards.js` e recusa
qualquer id de área que não exista em `areas.js`. A rota da 0.5 cobre Atos 1–4 e os três Interlúdios (166 passos,
46 quests com recompensa, 29 fontes: poe2wiki Acts quick guide, Maxroll campaign/league-start/permanent stats,
Mobalytics 0.5 checklist e campaign layouts, GuyThatDies Act 1, poe2db, notas 0.3.0 e 0.5.0). Foi compilada de guias
em 2026-11-29 e **não foi conferida em jogo**: cada divergência entre fontes está em `pendentes` no `route.js`
(e `[VERIFY]` nas notas). Pontos conhecidos: Root Hollow (G1_10), Dreadnought's Wake (G2_11), Library of Kamasa
(G3_15) e Brinerot Cove (G4_14) existem nos dados mas nenhuma fonte os descreve; as ilhas obrigatórias do Ato 4
mudam por liga (0.5.0: Volcanic Warrens, Shrike Island, Solitary Confinement; Matiki em Singing Caverns).

## Atualizar para o 1.0 (Atos 5 e 6)

1. Quando o RePoE do PoE 2 publicar os dados do 1.0: `python -I tools/areas.py`, `python -I tools/classes.py`,
   `python -I tools/items.py` (precisa de internet; `--offline` usa `tools/cache/`).
2. Acrescentar os atos novos em `route.js` (`acts`, `actStart`, `towns`, `endAct`) com os ids que `areas.js` trouxer.
3. Conferir se `G_Endgame_Town` continua sendo a chegada do fim de jogo.

## Importar um guia do Mobalytics (link)

Na aba **Build** do painel (abrir ▸ → Build), cole o link de um guia (`https://mobalytics.gg/poe-2/builds/<slug>`) e clique em
**importar guia**. O site recusa clientes sem navegador, então o overlay abre a página numa janela escondida e lê o documento
do guia; o Finder (`POST /api/guide/import`, `src/lab/guide_import.py`) grava o bruto em `tools/cache/guias/`, regenera
`renderer/data/guides.js` (aba Guia, regex, escolhas de quest) e gera a build por etapas em `builds-teste/<slug>/` pelo
`lab stages`: classe e ascendência do guia, árvore de cada ato na ordem dos atos, gems por ato (Ato 1 = L1, Ato 2 = L16, Ato 3 =
L33, Ato 4+ = L46), gear do guia como bases brancas (degrau 1, cada base entra no nível que ela exige), etapas no fim de cada
ato (L15, L32, L45, L53, L64) e depois L75 e L90. Ao terminar, o painel passa a seguir a build nova e as janelas recarregam.
Leva 1 a 3 min. Os números das etapas são do PoB e o juiz costuma reprovar (bases brancas não dão atributo; encaixe de joia sem
joia; 4 supports na campanha): é o guia medido, não uma build aprovada. O que o guia diz e o PoB não recebe vai em `avisos`
(gems que o catálogo não tem, nós que o PoB podou, uniques).

## Guia a partir de uma build por etapas do Finder

O caminho inverso do import: `python -m src.lab.guide_export builds-teste/<pasta> --name "..." [--slug] [--author] [--url]`
lê os `L<nível>.xml` da pasta (o que `lab stages` gera) e escreve `tools/guia/<slug>.guia.json` no formato do `guides.js`:
uma variante por ato com a etapa de nível mais próximo do fim do ato (A1 L15, A2 L32, A3 L45, A4 L53, interlúdio L64, pelos
inícios de ato de `stages.RESIST_PENALTY`; empate fica com a menor; `L<nível> respec - ...` vale no lugar da etapa do mesmo
nível), com as gems e supports da etapa (grupos concedidos por item ou nó ficam de fora; set II marcado), a árvore na ordem
de alocação (ids, notáveis, keystones, ascendência), as bases equipadas e a regex da loja das `Notes`. Os ícones vêm do mesmo
CDN dos guias do site: nós pela arte do `tree.json`, gems e bases pelo RePoE (`src/assets.py`); o que faltar, `tools/guia.py`
completa pelo nome dos outros guias. O aviso e o "como jogar" por ato vão em `tools/guia/<slug>.passos.json`. Sem `url`, o
cartão não mostra "abrir o guia". Exemplo: `starter-warrior-shieldwall-smith` (Smith of Kitava, Shield Wall, starter SSF).

O cartão **Guia de build** é o rodapé das colunas da esquerda e do centro e ocupa a altura que sobra: gems do ato com o ícone
da skill e os suportes com ícone (verde/vermelho = já está ou falta no personagem), nível da sua gem contra o do guia e os
atributos exigidos; árvore com os notáveis na ordem do guia e o ícone de cada nó (verde = já alocado, pela linha "Nós do plano
alocados" do Consertar); gear por prioridade com a imagem da base (verde = uma peça equipada é dessa base) e a regex da loja
com botão de copiar. As imagens são as do guia no site, servidas pelo Finder (`/api/pob/icon`) e guardadas em cache; um guia
escrito à mão, sem o bruto do site, mostra só os nomes.

A coluna da árvore desenha a árvore inteira do jogo (o Finder lê o `tree.json` do PoB: `/api/pob/tree/full` e
`/api/pob/tree/view`) com o plano do guia por cima: dourado = o que falta neste ato, verde = o que o personagem já alocou,
lavanda = atos seguintes. Roda = zoom, arrastar = mover, duplo clique = voltar ao plano, mouse no nó = o que ele dá. Embaixo,
na ordem do caminho, cada notável com o texto e os nós pequenos agrupados com a contagem. **ampliar** abre a árvore na tela
inteira (botões "ajustar ao plano" e "árvore inteira"), com nomes e ícones, e a ascendência à parte. Cada gem mostra as tags
da skill.

## Arquivos

- `main.js` — janela Electron (transparente, always-on-top), atalhos globais, IPC, janela do guia.
- `src/logwatcher.js` — lê o `Client.txt` do PoE 2 (`Generating level`, `is now level`, `Passive Skill Points`).
- `src/config.js` — config em `%APPDATA%\poe2-rush-overlay\config.json`, detecção do `Client.txt`.
- `renderer/data/route.js` — **a rota**. `renderer/data/rewards.js` — recompensas permanentes por quest.
- `renderer/data/bonus.js` — bônus permanentes por área (gerado por `tools/bonus.py`); `renderer/bonus-lib.js` — quais já foram ganhos (painel e HUD).
- `renderer/hud.html`, `hud.js` — HUD mínimo (uma linha na borda da tela do jogo). `renderer/compass.html`, `compass.js` — bússola.
- `renderer/data/areas.js`, `classes.js`, `items.js` — gerados (`tools/areas.py`, `tools/classes.py`, `tools/items.py`); `renderer/gear-lib.js` cruza as bases de `items.js` com o kit da build (teste em `tests/test_overlay_gear_lib.py` da raiz, roda em node).
- `renderer/data/items-notes.js` — notas de itens por zona (à mão). `layouts.js`, `maps.js` — vazios por enquanto; `mappins.js` — pinos do mapa do ato, escrito por `tools/mappins/gerar.js`.
- `renderer/app.js` — lógica do overlay. `renderer/actmap.js` — mapa do ato (pinos do jogo ou layout automático).

## Faixa das cores do filtro (2026-12-20)

Cola de uma linha no rodapé da tela do jogo (`renderer/filtro.html`, `filtro.js`), no espaço livre entre os flasks e a barra de skills: as 5 cores do filtro `Fubearly-escala`, de azul (vale pouco) a vermelho em fundo branco (pegue sempre). Nunca recebe clique. Liga e desliga por `Ctrl+Alt+F` ou pelo botão **filtro** do grupo "no jogo" do painel (aceso = ligada). Posição em `config.filtro`: `bottom` e `width` em px de 1080, `center` = fração da largura da tela. Ocupa o mesmo lugar do HUD de uma linha: na campanha, com o HUD aparecendo, desligue um dos dois. Dev: `--screenshot` grava `<png>-filtro.png`.

Ctrl+Alt+D ou o botão **lista** do painel abre, em cima da faixa, a lista completa do que cai em cada cor (config.filtro.detalhe). Dev: --filtrodet abre o detalhe na captura.

O botão **ajustar** do painel abre a janela de ajuste da faixa (no molde do "Calibrar a janela" do overlay de trade): X, Y, largura, tamanho e opacidade com número, − e + (segurar repete: 1, 5, 20) e as setas do teclado (Shift = 10). Enquanto está aberta, a faixa aparece no jogo com moldura azul e as medidas. Dev: `--filtroaj` mostra a moldura na captura.

Desde a mesma data a lista virou uma tabela família x cor (currency, não identificado, base de craft, unique, gemas, waystone, tablets, joias, runas, gold). Dois modos (config.filtro.hover, botão **ativo/bloqueado** do painel, Ctrl+Alt+M): ativo = passar o mouse na faixa abre a tabela (o main manda o cursor por iltro:cursor, a janela continua sem receber clique); bloqueado = o mouse não abre nada. Ctrl+Alt+D (botão **lista**) fixa a tabela aberta. Dev: --compasscursor=x,y põe o cursor na captura.

Versão final do dia: a faixa e o painel usam as cores reais das etiquetas do filtro Fubearly-gold100 (cores por família), não a escala azul -> vermelho. A faixa tem uma caixa por família (topo, currency, Tier N, craft, unique, gemas, waystone, tablets); o painel é o manual: uma seção por família, cada linha com a etiqueta nas cores do filtro e o que significa.
