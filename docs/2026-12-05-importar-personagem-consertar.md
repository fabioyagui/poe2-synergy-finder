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

## O que não entrou: baixar da conta GGG

O JSON do personagem só sai de `api.pathofexile.com/character/poe2/<nome>` com um token OAuth de um cliente registrado
na GGG. O PoB 2 tem o seu (`client_id=pob`, token em `Settings.xml` do PoB); o Finder não tem (`src/ggg_api.py`:
GGG não está registrando aplicações novas, e `REGISTRATION_NOTE` recusa pegar emprestado o do PoB). Um módulo que
lesse e renovasse o token do PoB para baixar o personagem foi recusado pela política de execução desta sessão
("Unauthorized Access"): reutilizar a credencial de outra aplicação não é algo que o agente deva escrever por conta
própria. Fica com o autor decidir:

- manter o caminho manual: no PoB, Import from website -> salvar com "Snapshot" no nome (o overlay mede sozinho ao
  salvar), ou colar o JSON na interface do Finder e usar ⤓ importar;
- ou escrever ele mesmo o módulo que usa o token do PoB (desenho: ler `lastToken`/`lastRefreshToken` de
  `Documents/Path of Building (PoE2)/Settings.xml`, renovar em `https://www.pathofexile.com/oauth/token` com
  `client_id=pob` e `grant_type=refresh_token`, `GET /character/poe2/<nome>` com `Authorization: Bearer`, e passar o
  JSON a `snapshot_import.save_snapshot`). Isso usa a identidade do PoB fora do PoB e pode ferir os termos da API
  da GGG [VERIFY]; registrar a decisão em `private/`.
