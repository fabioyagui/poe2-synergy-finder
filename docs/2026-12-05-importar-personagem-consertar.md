# Importar o personagem no overlay: Consertar sem plano e snapshot pelo Finder (2026-12-05)

Pedido do autor: "poder importar meu personagem nessa página [o painel do overlay] para descobrir o que está faltando".

## O que entrou

1. **Consertar sem plano** (`src/lab/diagnose.py: judge_only`). `GET /api/pob/diagnose` sem `plan=` compara o snapshot com
   as metas por faixa de nível do juiz (`judge.METAS`, `meta_for`): vida + ES, resistência (só a partir do `MAPS_LEVEL`
   65; antes a meta é 0 e a linha fica em dia), Str/Dex/Int contra o exigido pelas gems e itens, pontos de passiva
   gastos contra `stages.passive_points`, pontos de ascendência (`judge.ascendancy_points`), supports na skill principal
   contra `MAX_SUPPORTS` da trilha do nível, mana por segundo (`judge.mana_per_second`) contra regeneração + leech, slots
   vazios (Weapon 2 não conta com arma de duas mãos: `TWO_HANDED`, Spear fora da lista porque usa Buckler [VERIFY]).
   Mesmo formato de linhas do diagnóstico com plano (`estado` longe/médio/perto/ok, `distancia`, `como`). As metas são
   escolha de método do juiz, não regra do jogo, e a resposta diz isso em `fonte`.
2. **JSON do personagem -> snapshot XML** (`src/lab/snapshot_import.py`). O motor headless ganhou o handler
   `import_character` (remendos `_patch_buildops_import_character` / `_patch_handlers_import_character` em
   `src/pob_engine.py`, marcador `SYNERGY_FINDER_IMPORT_CHARACTER_V0127`, aplicados na cópia do bridge como os outros):
   recebe o JSON do `Get Character` da API da GGG e roda `ImportTab:ImportPassiveTreeAndJewels` e
   `ImportTab:ImportItemsAndSkills` do próprio PoB 2, numa build nova; `export_build_xml` devolve o XML, gravado como
   `Snapshot <nome>.xml` na pasta Builds do PoB 2 (`service._pob_builds_dir()`), onde `diagnose.find_snapshot` o acha.
   Campos ausentes do JSON (`passives.quest_stats`, `jewels`, ...) viram tabelas vazias: o ImportTab faz `ipairs` neles.
   Rotas: `GET /api/pob/characters` (personagens guardados como JSON na biblioteca, `pob_bridge.library_characters`),
   `GET /api/pob/import-character?build=<id>` (app local) e `POST /api/pob/import-character {snapshot}` (interface).
3. **Overlay**. Botão **⤓ importar** na aba Consertar (janela principal e painel): pede `/api/pob/characters`, escolhe
   o personagem do Client.txt (`state.playerName`, do evento levelup) ou o mais recente, chama `import-character` e mede.
   `loadFix` sem build em ⚙ usa o modo juiz (`fix.noPlan`). `main.js` vigia a pasta Builds do PoB 2 (`fs.watch`,
   `Snapshot*.xml`, 1,5 s de assentamento) e manda `snapshot:changed`; a janela principal mede de novo.

Medido em 2026-12-05 com um personagem sintético (árvore e itens da etapa L30 da starter Twister no formato da API):
motor importa em 1,5 s (41 nós, 2 itens), `judge_only` em 4 s; a aba Consertar do painel mostrou "comparado com alvos
do juiz (faixa L28+, sem plano)" com supports 0 de 3, destreza 25 de 157, slots 2 de 10, mana 7,5 de 13,8 e vida+ES
455 de 650. Testes: `tests/test_pob_stages_api.py` (rotas com mock, `judge_only` e `snapshot_import.to_xml` no motor
real). No teste sintético o support `Martial Tempo` em `socketedItems` não entrou no grupo: o formato real da API traz
o support de outro jeito [VERIFY com um JSON real]; o código de importação é o do PoB, então o JSON real deve entrar
como no botão Import do PoB.

## Baixar da conta GGG com a sessão do PoB 2 (decisão do autor, mais tarde em 2026-12-05)

O JSON do personagem só sai de `api.pathofexile.com/character/poe2/<nome>` com um token OAuth de um cliente registrado
na GGG. O PoB 2 tem o seu (`client_id=pob`, token em `Settings.xml` do PoB); o Finder não tem (`src/ggg_api.py`:
GGG não está registrando aplicações novas). A primeira tentativa de escrever um módulo que reusasse o token do PoB
foi recusada pela política de execução da sessão em modo automático; o autor decidiu assumir ("Eu escrevo o módulo",
depois "vc nao consegue escrever?") e trocou o modo de permissão, e o módulo entrou:

- `src/lab/ggg_pob.py`: lê `lastToken`/`lastRefreshToken`/`tokenExpiry` de `Documents/Path of Building (PoE2)/Settings.xml`
  (OneDrive ou Documents), renova em `https://www.pathofexile.com/oauth/token` (`client_id=pob`,
  `grant_type=refresh_token`) quando vencido ou num 401, grava o token novo de volta no Settings.xml trocando só os
  atributos de `<Accounts>` (o refresh token antigo deixa de valer; sem gravar, o PoB perderia a sessão), e chama
  `/character/poe2` (lista) e `/character/poe2/<nome>` com `Authorization: Bearer`, o mesmo que `Classes/PoEAPI.lua`
  do PoB faz. 429 devolve o `Retry-After`; `invalid_grant` ou sem conta vira ValueError que manda autorizar a conta no
  PoB 2 (Import from website → Authorize).
- Rotas: `GET /api/pob/characters?source=ggg` e `GET /api/pob/import-character?name=<nome>` (502 com a explicação
  quando a sessão não vale). O botão ⤓ importar do overlay tenta primeiro a conta GGG (nome do Client.txt; sem nome,
  o personagem `current` da conta) e cai para os JSON da biblioteca do Finder, mostrando os dois erros se nada servir.
- Testes com HTTP simulado em `tests/test_pob_stages_api.py` (`GggPobTests`): renovação grava de volta e mantém o
  resto do arquivo; 401 renova uma vez; `invalid_grant` explica.

Medido com a conta do autor em 2026-12-05. O token do PoB tinha vencido em julho e a renovação respondeu HTTP 400
`invalid_grant` (refresh token morto); as duas primeiras reautorizações não chegaram ao Settings.xml desta máquina
(o autor estava no Deck pelo Remote Control: o PoB 2 que abria era o de lá). Com o PoB 2 do desktop reautorizado:
lista com 24 personagens em 0,4 s; `fabioyagui` (Huntress Ritualist L31, Standard) baixado e convertido em 1,5 s,
48 nós, 3 joias, supports dentro de `socketedItems` entrando no grupo da skill (o [VERIFY] do formato real está
fechado: Lightning Arrow + Elemental Focus, Innervate, Projectile Acceleration III, Elemental Armament II). No
painel, ⤓ importar → Snapshot → Consertar em cerca de 20 s na primeira vez (o motor do Finder sobe nesse pedido),
com o nome do personagem vindo do levelup do Client.txt; o vigia da pasta Builds disparou uma segunda medida.
Ressalvas: é a identidade do PoB usada fora do PoB e os termos da API da GGG não foram conferidos [VERIFY]; o
User-Agent diz `OAuth pob/2 (PoE2 Synergy Finder local; token do Path of Building 2 instalado)`; **PoB 2 aberto
enquanto o Finder renova o token**: o PoB grava o Settings.xml ao fechar com o token que tinha na memória, e o
refresh token renovado pelo Finder deixa de existir no arquivo; a próxima renovação dá `invalid_grant` e pede para
autorizar de novo (sem perda além disso). A GGG devolve `class` como `Huntress3`/`Witch2` (classe + índice da
ascendência); o ImportTab do PoB resolve pelo `internalAscendNameMap`.

## Painel v3: a ficha do personagem como o jogo mostra (mais tarde em 2026-12-05)

Pedido do autor: menos informação jogada, separação por tamanho de fonte e cor; a regex fácil de pegar, por cidade,
por nível, pela build ou genérica, embaixo (perto da tela do jogo); o gearing com "imagens exatas do que está" e
"todas as informações sobre meu char o tempo todo", com o que é melhoria urgente em destaque e as gems visíveis;
o overlay na tela do jogo passa a ser dispensável (já começa desligado desde o commit 7c2dd72; o atalho reabre).

- `src/lab/ficha.py`: `build(payload, plan_path?)` grava o Snapshot (`snapshot_import.save_snapshot`), mede
  (`diagnose.judge_only`, ou `diagnose.diagnose` com o plano) e monta `{personagem, equipamento, gems, medidas,
  consertar, em_dia, urgente}`; grava em `data/cache/ficha/<nome>.json` (`load_cached` devolve a última sem pedir à
  GGG). `equipment_of` lê de cada item do JSON da GGG o `inventoryId`, `x`/`w`/`h` (células), nome, base, raridade,
  ilvl, ícone, corrupção, encaixes e runas (`socketedItems`), mods implícitos/explícitos/encantos com as marcas
  `[Attack|Attacks]` limpas (`plain`); `Flask` x=0,1 são frascos e x>=2 charms; `PassiveJewels` são as joias da
  árvore. `skills_of` lê as gems (`SkillSlots`): nível, custo, ícone da gem e da skill (`gemSkill`), supports
  encaixados e encaixes vazios (`gemSockets` menos supports). `icon_bytes` baixa o PNG de `web.poecdn.com` (só essa
  origem, só PNG, até 2 MB) para `data/cache/icons/<sha1>.png`. `diagnose.judge_only` e `diagnose.diagnose` passam
  a devolver `medidas` (os FIELDS do PoB, agora também Mana, BlockChance, LifeRegenRecovery, SpellSuppressionChance)
  e `skill_principal`.
- Rotas: `GET /api/pob/ficha[?name=|build=][&refresh=1][&plan=]` (app local; sem `refresh` a última gravada, 404 se
  não há nenhuma) e `GET /api/pob/icon?u=<url>` (sem cabeçalho de app local, porque a tag `<img>` não manda nenhum;
  a origem é restrita à CDN). O `finder:get` do overlay dá 90 s à ficha como ao diagnóstico.
- Overlay (`app.js`): `loadFicha(refresh, why)`: sem `refresh` a ficha gravada (ao abrir); com `refresh` baixa pelo
  nome do Client.txt (senão o personagem atual da conta GGG) e cai para a biblioteca do Finder; disparada no levelup e
  ao entrar numa cidade (só eventos ao vivo, não no replay), com piso de 2 min (`FICHA_FLOOR`) por causa do limite
  da API da GGG; um erro "espere N s" (429) segura o próximo pedido. **⤓ importar** virou `loadFicha(true,
  'manual')` e a aba Consertar recebe as linhas da ficha. O painel (`panel.js`) desenha a ficha (`renderChar`:
  cabeçalho, tiles, `renderDoll` com a grade de 10 colunas em células de 42 px no layout do inventário do jogo,
  `renderGems`), o Urgente (`renderUrgent`: as duas linhas mais longe do alvo) e a barra da regex (`renderRegexBar`:
  genérico, cidade, nível, build; `levelRegex` escolhe tokens pelas categorias de `data/items.js` que já rolam no
  nível, no estilo do `VENDOR_TOKENS`). A CSP do painel aceita `img-src http://127.0.0.1:* http://localhost:*`.

Medido com o personagem real (`fabioyagui`, Huntress Ritualist L31, Standard) em 2026-12-05: `ficha.build` em 2,1 s
com o motor já de pé; a ficha gravada abre no painel sem pedir à GGG; o ícone 2x3 da aljava tem 94x141 px (47 px por
célula na CDN) e cabe na grade. A API devolveu só a aljava (Offhand, rara, corrompida), dois frascos e três joias:
sem arco, o ImportTab do PoB não põe a aljava em "Weapon 2" (a aljava exige arco), e o juiz conta 0 de 10 slots
preenchidos; o painel mostra a aljava mesmo assim, porque o inventário vem do JSON, não do PoB. Se o jogo mostrar mais
itens que a ficha, o problema está na resposta da API, não no painel [VERIFY com o personagem equipado]. Capturas:
`overlay/tools/cache/painel-v3-ficha-panel.png`. O autor mandou a tela de inventário do jogo logo depois: elmo, botas e
os dois frascos equipados, arco e aljava na bolsa; a grade do painel foi ajustada a ela (frascos nos cantos de baixo,
três charms no centro sob o cinto). A diferença entre a tela e a ficha é atraso da API: a GGG só atualiza o
personagem na API quando ele troca de área ou sai do jogo, não a cada mudança de gear [VERIFY]; por isso o painel
pede a ficha ao entrar na cidade, e não ao sair dela. Limite da busca da loja
no jogo não conferido: a barra mostra o tamanho da regex [VERIFY]. Os slots de charm dependem do cinto: o painel
desenha os charms presentes e um slot vazio; os outros ficam apagados.

Mais tarde no mesmo dia: a tela de inventário que o autor mandou era de outro personagem (`asjkdpthatoiasd`,
Sorceress L3, SSF: elmo, botas, cajado e dois frascos, igual à API), não do `fabioyagui`; a API não estava atrasada.
Entraram o seletor **seguir** (build por etapas) no cabeçalho do Personagem do painel (`panel:cmd setBuild` →
`applyBuild` em app.js: salva em `finder.build`, recarrega as etapas e mede de novo; o Urgente da ficha passa a
ser o da medida nova) e o **DPS por gem** (`ficha.gem_dps`: com o snapshot já carregado no lab pela medida do
Consertar, `lab.select(grupo, skill)` e `lab.stats` de CombinedDPS, AverageDamage, TotalDot, Speed e ManaCost por
skill ativa; 0,1 s para quatro gems). Medido: Lightning Bolt 29 dps, Spark 15, Flame Wall 13, Frost Bomb 2 (por
hit 14: skill de cooldown, compara por uso, não por DPS) no L3; o `fabioyagui` dá 0 em tudo porque o snapshot não
tem arma. A GGG manda a ascendência como o texto "None" quando não há ascensão: a ficha a troca por nulo.

## Gerar etapas com um clique (mais tarde em 2026-12-05)

O seletor **seguir** só listava as pastas de `lab stages`; os Snapshot do PoB ficavam de fora porque um XML comum não tem
etapas. O autor pediu que o próprio Finder as crie. `pob_api.generate_stages(source, path, name)` abre a build no lab
(`from:"current"`, a última carregada na página do Finder, ou `from:"xml"` de um arquivo conhecido), roda `act_stages` com
os padrões (níveis 15/30/45/60/75/90, sem gems nem gear extra) e fecha; recusa se já há uma sessão de lab aberta. Rota
`GET /api/pob/stages/generate?source=current|xml&path=&name=` (apps locais) e `POST` da mesma rota para a página. Na página
do Finder é o botão **Gerar etapas desta build**; no painel, o grupo **gerar etapas** do seletor seguir (da build atual ou de
cada Snapshot), que ao terminar recarrega a lista e passa a seguir a pasta nova (`generateStages` em app.js, timeout de 10 min
no `finder:get`). Medido com o Snapshot `asjkdpthatoiasd` (Sorceress L3): 8 s, seis etapas, todas reprovadas no juiz por
atributos (o snapshot de um L3 não tem os pontos que as gems de nível alto exigem): a pasta é um ponto de partida para
editar no PoB, não uma build pronta.

## Comparar um item copiado do jogo (mais tarde em 2026-12-05)

Pedido do autor: copiar um item do inventário (Ctrl+C) e ver se melhora ou piora, como preview. `src/lab/item_preview.py`:
`parse_header` lê classe, raridade, nome e base do texto do Ctrl+C; `slots_for` escolhe o slot do PoB pela classe (anel: o
anel vazio, ou os dois quando cheios; frasco, charm e joia recusados); `preview` mede o Snapshot (`judge_only`, ou o
plano quando há build seguida), equipa o item (`Lab.equip`, agora com `noAutoEquip`: sem isso o PoB também punha o anel
no primeiro slot vazio e o anel 2 somava com o anel 1), exporta o XML e mede de novo. Devolve por slot as medidas que
mudam (`diagnose.FIELDS` escolhidas em `SHOW`), as linhas do Consertar que trocam de estado e avisos de requisito de
atributo. Rota `POST /api/pob/item-preview` (apps locais, lista `LOCAL_POST` no `do_POST`, porque o overlay não manda
Origin); o overlay ganhou `finder:post` e `clipboard:read`. No painel: botão **comparar item copiado** e campo para colar,
abaixo do inventário; o preview mostra "N sobem · M descem", a tabela antes → depois e "igual: ..." para o resto.
Medido com um anel mágico (+21 vida, +13% fogo, implícito +26% gelo) no Snapshot da Sorceress L3: vida 119 → 140, EHP
160 → 188, res. fogo 8 → 21, gelo 10 → 36; juiz "Vida + escudo" de longe para médio. Uma varinha de fogo não mexe no
DPS do Spark (raio) e derruba Força 13 → 7 (perde a runa +6 Str): é o que o PoB mede, não uma nota.

## Importar um guia do Mobalytics por link (fim de 2026-12-05)

Pedido do autor: dar um link do Mobalytics e "parsear para os nossos modelos". Dois modelos: o guia do overlay
(`overlay/tools/guia.py` → `guides.js`) e a build por etapas do lab. `src/lab/guide_import.py`: `plan_from_doc` lê o documento
bruto (variantes por ato: gems com supports resolvidos pelo catálogo do PoB, `gem_name` tira o sufixo `-2` dos slugs; nós
`node-<id>`; gear por slot, uniques fora como aviso), `build_stages` abre a build no lab, aloca a árvore ato a ato com
`path:false` (encaixes de joia só entram quando são caminho para outro nó do guia; o resto que o PoB poda vira aviso) e roda
`stages` com `gems` por nível do ato, `gear` por `max(nível do ato, nível da base)`, etapas `GUIDE_LEVELS` no fim de cada ato
e `etapa_na_troca` desligado; reimportar limpa os `L*.xml` anteriores (o juiz lê a pasta inteira). Rota `POST /api/guide/import`
(apps locais). No overlay: `guide:fetch` carrega a página numa janela escondida (partição `guia`) e lê o
`__PRELOADED_STATE__` como `tools/guia/baixar.js`; `app:reload` recarrega as janelas para o `guides.js` novo.
Medido com o guia Plant Oracle (Druid): 4 variantes (Act 1..Act 4+), 7 etapas em 28 s, todas reprovadas pelo juiz
(atributos abaixo do exigido com bases brancas, mana da skill principal, vida abaixo da meta, 4 supports na campanha,
encaixes 7960 e 26196 sem joia): é o guia como o PoB o mede.

Também em 2026-12-05: a captura (`--screenshot`) não abre mais a overlay, a bússola nem a janela do guia (`HIDE_INGAME`
em `main.js`, a menos que se passe `--overlayshot`): o autor joga enquanto a sessão testa, e o painel é a tela principal.

## Escolher o personagem da ficha (fim de 2026-12-05)

O autor criou um personagem novo e a ficha continuou no anterior. Causa: a ficha pedia `name=` do último levelup do
Client.txt, e o Finder, sem ficha gravada desse nome, devolvia a mais recente (do personagem antigo); o painel mostrava essa
e não baixava a certa. Agora: seletor **personagem** na ficha do painel (lista da conta GGG pela sessão do PoB 2, o atual
marcado com ●, ordenado por liga e nível; `fichaChar` na config; auto = o do Client.txt, e só se ele ainda existe na conta,
senão o marcado como atual), e quando a ficha gravada é de outro personagem o overlay mostra essa enquanto baixa a do
nome pedido. Os seletores de personagem e de build ficaram numa linha própria sob o título do cartão.

## Guia de build visível no painel (fim de 2026-12-05)

O autor importou o guia do Raxx e não via o que seguir: o guia só aparecia na aba Guia (dobrada) e o seletor de guia ficava
na janela escondida da overlay. Agora: seletor **guia** na linha da ficha (ao lado de personagem e seguir) e um cartão
**Guia de build** na coluna da direita, sob o Urgente, sempre aberto (botão esconder): gems do ato com ✓/✗ contra as gems
do personagem (support que falta em vermelho), árvore (ordem dos notáveis), gear por prioridade e a regex da loja. A regex
do Raxx são três partes entre aspas numa linha ("y: (r|m)" "..." "s: (am|ri|...)"): `tools/guia.py` passou a ler a
sequência de partes entre aspas mais longa com cara de regex (`find_regex`) e repete a do ato anterior onde o ato não
escreve outra. A seção "O que fazer" só aparece em guia com passos presos à rota (os importados não têm).

## Guia no rodapé e árvore do guia por nome (fim de 2026-12-05)

O cartão Guia de build virou o rodapé das colunas da esquerda e do centro (`#guideCard` com `grid-column: 1 / 3`; a coluna
da direita ocupa as duas linhas), em três colunas: gems do ato com ✓/✗, nível da sua gem contra o do guia e supports que
faltam; atributos exigidos contra os seus; árvore (notáveis verdes/vermelhos pela linha "Nós do plano alocados" do
Consertar), recompensas de escolha e "Como jogar"; gear por prioridade (verde = uma peça equipada é dessa base) e a regex.

Árvore do guia: os ids `node-<id>` do Mobalytics valem para a árvore da versão do guia (0.5.5); o PoB instalado tem a
0_5, e entre patches a GGG renumera nós: no guia do Raxx os ids do Ato 1 caíam em "Attack Area", "Melee Damage",
"Relentless Vindicator". `build_stages` agora confere os ids pelos nomes dos notáveis do guia (`tree.ord` + ascendência):
com menos de 80% batendo, aloca os notáveis conhecidos pelo nome com `path:true` (o caminho é o do PoB, não o do guia) e
avisa quais não existem no PoB (Guardian of the Wilds, Harbinger of Disaster: nós de 0.5.5). Limite registrado: a árvore
só fica fiel quando o PoB (ou a camada `src.pob_layer tree`) tiver a árvore da versão do guia.

## Guia com imagens até o pé da tela (fim de 2026-12-05)

Pedido do autor: usar todo o espaço embaixo das colunas e incluir fotos. A linha 2 da grade do painel passou a `1fr`
(`#cols`), o cartão `#guideCard` estica até o fim e cada coluna do guia tem a última caixa com `flex: 1`, então as três
colunas chegam juntas ao pé do cartão. As imagens vêm do documento do Mobalytics: `tools/guia.py` guarda em
`guides.js` um mapa `icons` (nome → URL) com o ícone de cada skill (`activeSkill.iconURL`), suporte (`subSkills[].iconURL`),
base de gear (`priorityList[].iconURL`) e nó da árvore e da ascendência (`priorityList[].iconURL`), mais `img.cls` e
`img.asc` (retratos da classe e da ascendência, das tags). Só URLs de `https://cdn.mobalytics.gg/assets/poe-2/` entram. O
painel pede cada imagem ao Finder por `/api/pob/icon?u=` (a janela do Electron só carrega imagens da própria origem):
`ficha.icon_bytes` aceita agora, além do PNG da GGG, webp/jpg/png dessa pasta do CDN, decide o formato pelos bytes
iniciais (o CDN manda webp como `application/octet-stream`) e guarda em `data/cache/icons/<sha1>.<ext>`. O CDN responde
403 a um User-Agent com acento: o cabeçalho ficou só ASCII. Guia sem bruto no cache (o do Scorps, escrito à mão) não tem
`icons` e mostra os nomes como antes. Render: gems em linhas com o ícone da skill (borda verde/vermelha = está ou não no
personagem) e os suportes como fichas com ícone; notáveis como fichas numeradas na ordem do guia com o ícone do nó; gear
como cartões com a imagem da base; o retrato da ascendência no cabeçalho.

## Árvore completa do plano no guia (fim de 2026-12-05)

Pedido do autor: quatro fichas de notáveis "não fazem sentido nem ajudam"; a árvore tem de ser completa e dizer o que
precisa ou ajuda (ou as tags das skills). Três partes:

- **`GET /api/pob/tree/view?ids=<csv>&classe=&ascendencia=`** (`src/lab/tree_view.py`, app local, até 400 ids): para os
  ids de nó do guia devolve nome, tipo (start, asc_start, keystone, notable, socket, attribute, small), texto, posição e
  ícone, mais as ligações entre eles e o nó inicial da classe e da ascendência. Tudo do `tree.json` do PoB instalado
  (camada por cima; `usage._tree`), sem o motor. Posição como o PoB desenha: centro do grupo + raio da órbita no ângulo
  do índice; os grupos saem do `tojson` como lista 0-based e o `group` do nó é 1-based (conferido pelos vizinhos). Nó
  trocável por classe (`options[<classe>]`) mostra a opção da classe. O ícone do site segue o caminho do `.dds`
  (`Art/2DArt/SkillIcons/passives/x.dds` → `.../x.webp` no CDN do Mobalytics), então todo nó tem imagem no painel.
  `tools/guia.py` guarda em `guides.js` os ids de cada ato (`tree.ids`, `tree.ascIds`, dos `selectedSlugs` do site).
- **Ficha com os nós alocados**: `diagnose` (plano ou só juiz) devolve `arvore.alocados` (ids do snapshot, ascendência
  incluída) e `arvore.plano`; `ficha.build` passa adiante. O painel pinta a árvore do guia com isso.
- **Painel** (`panel.js`: `treeView`, `treeSvg`, `treeList`, `openTreeBig`): na coluna da árvore do rodapé, o desenho
  do plano inteiro (ids do último ato) em SVG, cabendo em 440×400, com o ato atual em dourado, o que o personagem já
  alocou em verde e os atos seguintes em cinza; legenda; `<title>` em cada nó com o texto. Embaixo, o que a árvore
  deste ato dá, na ordem do caminho a partir do início (busca em largura pelas ligações): notáveis, keystones e encaixes
  com o texto e ✓/✗, e os nós pequenos agrupados por nome com a contagem ("Spell Damage ×3 (0 de 3)"). O botão
  **ampliar** abre uma janela (`.gd-modal`) com a árvore a 5 unidades por pixel, nomes e ícones dentro dos nós, e a
  ascendência num desenho à parte. Um erro do Finder (fechado ou ocupado na largada) é tentado de novo a cada 8 s. Guia
  escrito à mão, sem ids, mostra só os notáveis como antes. As gems ganharam a linha de tags do catálogo
  (`/api/skills?q=`: Spell · Area · Duration…, sem atributo e marcas internas).
- **Cor de fundo**: o autor não gostava mais do chumbo; o painel passou a fundo roxo. O primeiro roxo (`#110c1c` /
  `#1c1530` / `#28204a`) ficou vivo demais ("nossa a cor tá ruim"); vale um ameixa pouco saturado (`--bg #14121c`,
  `--bg2 #1e1b2a`, `--bg3 #2a263a`), com o acento dourado mantido.

## Árvore inteira em canvas (fim de 2026-12-05)

O desenho só do plano "não faz sentido": sem a árvore em volta não se sabe a direção. Agora o fundo é a árvore inteira:

- **`GET /api/pob/tree/full`** (`tree_view.full`): os 4 483 nós da árvore principal (sem ascendência) com posição, tipo em
  uma letra (`c` início de classe, `k` keystone, `n` notável, `j` encaixe, `a` atributo, `s` pequeno), nome e texto, mais
  5 393 ligações e os limites; 674 KB, 0,05 s, pedido uma vez por sessão do painel (`loadFullTree`).
- **`TreeViewer`** (`panel.js`): canvas com zoom na roda (o ponto sob o cursor fica parado), arrasto, duplo clique volta
  ao plano, tooltip com o nome e o texto do nó (o do plano com a opção da classe, pelo `/tree/view`). Nós fora do plano
  ficam apagados; os do plano por cima: verde alocado, dourado falta neste ato, lavanda atos seguintes; ícones dentro dos
  notáveis e nomes quando o zoom permite. O rodapé abre ajustado ao plano (440×400, zoom e posição guardados em
  `st.treeViews`); a janela **ampliar** usa a tela inteira com os botões "ajustar ao plano" e "árvore inteira"; a
  ascendência continua num SVG à parte (as posições dela no export ficam longe da roda).
- **Fila de conexões do Finder**: o painel abre mais de 15 pedidos de uma vez na largada e o `ThreadingHTTPServer` tinha o
  backlog padrão (5): o Windows recusava o excedente (`ECONNREFUSED`, medido com 16 pedidos em paralelo; era o
  "Finder fechado" que aparecia na árvore). `ExclusiveHTTPServer.request_queue_size = 128` (40 em paralelo sem erro).

## DPS por gem com o segundo conjunto de armas (noite de 2026-12-05)

O autor comparou o painel com a tela de Skills do jogo (Druid L10, Solo Self-Found): Volcano 26 no jogo e 22 na ficha,
Frost Bomb 55 contra 32, Entangle 36 de DPS contra 26, e o Frost Bomb aparecia no nível 2 na ficha e 3 (em azul) no
jogo. Duas causas, as duas no Finder:

- **Conjunto de armas.** O staff do personagem (67% de dano de spell, +1 nível das spells de gelo, Freezing Shards
  concedido) estava no segundo conjunto (`Weapon2` na API da GGG -> `Weapon 1 Swap` no PoB) e um Talismã no primeiro.
  O PoB 2 calcula com um conjunto por vez (`useSecondWeaponSet` do ItemSet) e o Finder media só o primeiro; no jogo
  cada skill usa o conjunto a que está presa, a troca é automática e a tela de Skills mostra o número desse conjunto.
  A API da GGG não diz a que conjunto cada skill está presa (conferido no JSON: nenhum campo de weapon set nas
  skills nem nos itens). Regra do Finder: com arma no segundo conjunto, mede nos dois e fica com o maior.
  `stages.second_weapon_set(xml)` liga a flag no XML; `diagnose.has_swap(facts)` e `diagnose.load_build(lab, xml,
  level, facts, main_gem, weapon_set)` carregam a build com a config da faixa no conjunto pedido; `_measure` mede a
  skill principal nos dois e devolve `set_armas` (1 ou 2; na ficha, no `diagnose` e no `judge_only`; a linha "Dano da
  skill principal" ganha o detalhe quando é o 2); `ficha.gem_dps` mede cada gem nos dois e grava `set` em cada
  medida. O painel marca **set II** em dourado ao lado de "por hit · /s" e a legenda de Gems explica.
- **Config perdida.** `gem_dps` lia o PoB "como o Consertar deixou", mas entre a medida do Consertar e a das gems o
  `tree_context()` recarregava a build sem a config da faixa: as gems saíam contra o inimigo padrão do PoB 2, que é
  **Guardian/Pinnacle Boss** (`enemyIsBoss` com `defaultIndex = 3`, 50% de resistência elemental), metade do dano de
  um monstro comum. Agora `gem_dps` carrega o snapshot por conta própria (`load_build`) com `stage_config(level)`
  (`enemyIsBoss: None`, nível do inimigo = nível da faixa, penalidade da faixa), a mesma config do Consertar.

Medido no mesmo snapshot (L10, Frost Bomb nível 2 + 1 do staff): conjunto I 29 por hit, conjunto II 48, conjunto II com
a config da faixa 96; o jogo mostrava 55. O que ainda separa o PoB do número do jogo, por desenho:

- O PoB aplica o estado do inimigo que a própria skill produz: Frost Bomb inflige Exposure de −20% e o PoB multiplica
  por 1,2 (`ColdEffMult`: "Enemy resistance: −20%"); a tela do jogo não considera inimigo nenhum.
- O PoB faz a média com crítico (13% × 2,1); a tela do jogo ou não faz ou faz de outro jeito [VERIFY in game].
- O snapshot atrasa: entre a captura e a comparação o personagem já tinha subido de nível, pegado um amuleto com
  +1 nível de spells e mais nós de dano (o breakdown do PoB fecha a conta: 17,5 de base × (1 + 209% de inc) × 1,2 ×
  crítico = 100). A tela de Skills do jogo é a referência para o teste no jogo; a ficha é a mesma régua para todas
  as skills e para o plano.

Para conferir de onde vem um multiplicador, o workbench Lua agora lista os modificadores de dano da skill selecionada
(`MOD_FIELDS.Damage` em `synergy_workbench.lua`: INC/MORE de Damage, SpellDamage, AttackDamage, ElementalDamage e
cada elemento, por fonte: item, nó, config). Foi com isso que o 209% apareceu nó a nó (o `leave-one-out` por nó não
serve: tirar um nó do meio poda os que dependem dele).

## Números como a tela de Skills do jogo e extras por gem (noite de 2026-12-05)

O autor abriu a tela do Entangle no jogo: DPS 52,37, hit médio 47,18, dano total 35–50, cast 0,9 s, 1,11 lances/s,
selo a cada 1,8 s, máximo 2, "used with weapon set II". O PoB dava 59 de DPS e 43 por hit. A diferença fecha toda:

- A tela do jogo não considera inimigo. O PoB divide o hit pelo `EffMult` do tipo de dano (Entangle, físico: armadura do
  monstro da faixa, ×0,908; Frost Bomb, gelo: exposure de −20% que a própria skill aplica, ×1,2). `PhysicalMin/Max`
  31,8–45,4 / 0,908 = 35–50, exatamente o jogo.
- O hit médio do jogo tem crítico (47,18 = 42,5 × 1,11: 10% × 2,1). O do PoB também; o PoB soma ~5% ao dano crítico
  (`PhysicalCritAverage` 85,1 / 0,908 = 93,8 contra 42,5 × 2,1 = 89,3) que a tela não soma: 1% de diferença.
- O DPS do jogo é hit × lances por segundo (52,37 = 47,18 × 1,11), sem selos nem repetições. O PoB multiplica por
  `DpsMultiplier` 1,23 (Unleash: selos).

Esses campos por tipo (`<Tipo>Min/Max/HitAverage/CritAverage/EffMult`, `SealMax`, `DpsMultiplier`, `Cooldown`...) não
estão na saída da barra lateral que o `get_stats` lia (`mainOutput`); estão na saída da aba Calcs, que o motor já
exportava com `scope: "calcs"` (`calcsOutput`). `Lab.stats(..., scope="calcs")` passa o escopo.

Cada medida de gem na ficha leva agora `jogo` (`ficha.game_numbers`: mín, máx, hit, dps como o jogo; None para DoT) e
`extras` (`ficha.extras_of`: pares nome/valor com cast, lances por segundo, crítico, cooldown e usos, duração, área,
projéteis, selos, repetições, multiplicador de DPS, chance de acertar, custo, nível efetivo da gem, o inimigo da faixa
por tipo e o conjunto de armas). No painel o número grande é o do jogo (com mín–máx), embaixo em cinza o PoB contra o
inimigo da faixa, e o clique na gem abre os extras (`st.gemOpen` guarda as abertas entre fichas).
