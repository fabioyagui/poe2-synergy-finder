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
