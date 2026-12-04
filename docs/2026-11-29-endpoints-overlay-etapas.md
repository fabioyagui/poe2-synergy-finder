# Endpoints HTTP das etapas para o overlay de campanha (2026-11-29)

Porte, para o Finder do PoE 2, dos três endpoints que o PoE2 Rush Overlay (Electron, painel "Build (Finder)" e aba
"Consertar") consome do Finder local na porta 8777. O código vem do Finder do PoE 1 (`src/lab/pob_api.py`,
`src/lab/diagnose.py`), com as diferenças do PoE 2 descritas abaixo. Os nomes dos campos da resposta são os do PoE 1:
o overlay funciona sem mudança.

## Rotas (`app.py`, `do_GET`)

Todas exigem o cabeçalho `X-Local-App: poe2-overlay` (ou `poe2-explorer`) e conexão de 127.0.0.1; sem ele, 403.
Um navegador não consegue mandar esse cabeçalho de outra origem, então as rotas que leem arquivos pelo caminho ficam
fechadas para páginas abertas por acaso. Os arquivos aceitos são só os das pastas conhecidas (`pob_api._loadout_dirs`:
a pasta Builds do PoB 2 em OneDrive/Documents e `builds-teste/`); caminho fora delas dá 404.

| Rota | Módulo | Resposta |
|---|---|---|
| `GET /api/pob/stages/builds` | `pob_api.list_loadout_builds` | `{ok, builds:[{nome, path, pasta, mtime, tipo}]}`; `tipo` = `etapas` (`<build>.loadouts.xml` de `lab stages`) ou `pob` (XML comum salvo no PoB 2, cada loadout vira uma etapa; nome com sufixo " (PoB)"). O mesmo nome nas duas pastas aparece uma vez (vale o do PoB). |
| `GET /api/pob/stages?path=<arquivo>` | `pob_api.stages_for_file` → `stages_for_pob` | `{ok, pob_stages_api, build{nome, classe, ascendencia, level}, ativo, etapas[], recompensas:{}, fonte, estimativas, arquivo}` |
| `GET /api/pob/diagnose?plan=<arquivo>[&snapshot=<arquivo>]` | `diagnose.diagnose_files` | `{ok, nivel, classe, ascendencia, etapa, consertar[], em_dia[], snapshot{nome, path, mtime, minutos}, fonte}`; 404 sem snapshot, 503 sem motor PoB. Roda sob o `service._lock` do laboratório e num motor próprio (`pob_api.judge_lab`, aberto uma vez). |

Cada etapa de `/api/pob/stages`: `titulo`, `level` (do título: "L30", "(L30)", "Level 30 - ...", "Act 2"), `marco`,
`respec`, `ativo`, `indice`, `inferido`, `config{enemyLevel, resistancePenalty, penalidade_estimada}`,
`pontos{disponiveis, usados_estimado, ascendencia}`, `gems[]` (grupos com `source`, `label` e `gems[]`: `name`,
`level`, `quality`, `enabled`, `liberada`, `libera`, `nivel_exigido`, `suporte`, `tier`, `onde`, `marco`, `nova`),
`grupo_principal` (1-based, o maior grupo sem `source`), `gear[]` (slot, nome, base, raridade, mods, item_level,
level_req, runas, degrau, nota), `regex_vendedor`, `regex_por_ato` (nulo), `regex_afixos`, `metas{desde,
resistencia, vida_es, gear_campanha, trilha}`, `medidas` e `aprovada` (do `juiz.json`), `avisos`, `motivo_respec`,
`proximo{titulo, level, mudancas[]}` e `pegar[]` (`name`, `level`, `tipo`, `npc`, `marco`, `libera`, `onde`, `aqui`).

## O que mudou em relação ao PoE 1

- **Sem bandido:** `pontos.disponiveis` = nível − 1 + pontos de missão (`stages.passive_points`, tabela do
  `Data/QuestRewards.lua` do PoB 2); não há campo `bandido`. `usados_estimado` desconta o início da classe, o início
  da ascendência e os nós de ascendência que o nível permite (`judge.ASCENSIONS`), o que bate com o `Pontos:` do
  `etapas.md` gerado por `lab stages`.
- **Sem recompensa de gem por classe nem loja de gems por ato:** no PoE 2 a gem sai de uma Uncut Skill/Support Gem
  (drop ou recompensa de missão, sem lista por classe). `gem.onde` diz "gema bruta de skill nível N" (N = tier do
  catálogo RePoE, `data.gem_info(...)["tier"]`) ou "gema bruta de suporte nível N"; `gem.marco` fica vazio;
  `pegar[].tipo` é sempre `drop` com `npc` vazio; `recompensas` é `{}` e `fonte.rota_campanha` é falso.
  `gem.libera` segue `stages.gem_plan`: o tier só segura a skill ativa (primeira gem do grupo); o suporte libera pelo
  nível mínimo da gem no PoB.
- **Sem links nem cores de soquete:** `regex_vendedor` é `stages.vendor_regex` (bases das armas, tokens dos afixos e
  as outras bases, até 250 caracteres [VERIFY in game]); `regex_afixos` é o novo `stages.vendor_affix_regex` (só os
  tokens dos afixos, para caçar upgrade); `regex_por_ato` é nulo (o overlay cai para `regex_vendedor`). A regex não
  antecipa a etapa seguinte (no PoE 1 ela somava as gems compradas da próxima).
- **Fim da campanha em L65** (`stages.MAPS_LEVEL`): `metas.trilha` é `campanha` abaixo disso e a da build (padrão
  `starter`) de lá em diante; `metas.resistencia` só é 75 a partir dos mapas; `metas.gear_campanha` vem de
  `judge.CAMPAIGN_GEAR` e é nulo nos mapas. A penalidade de resistência sem `Input` no ConfigSet é a de
  `stages.RESIST_PENALTY` (0 / −10 / −20 / −30 / −40 / −50 / −60), marcada `penalidade_estimada`.
- **Diagnóstico:** sem as linhas da Righteous Fire e dos links; no lugar, "Supports na skill principal" (encaixes de
  Jeweller's Orb) e "Spirit para os buffs do plano". Os slots vazios contam só os que a etapa do plano preenche
  (arma de duas mãos deixa Weapon 2 vazio de propósito). A etapa comparada é a mais avançada de nível ≤ o do
  personagem cuja skill principal é a que ele usa (o maior grupo de gems); sem essa skill, a última do nível.
  Antes de cada medição o motor recebe uma build nova (`lab.new_build`) e só então o XML: o bridge reaproveita a
  build, e um XML sem `<Item>` ou sem o `Slot` de um encaixe herdava o gear da medição anterior.
- O snapshot é o XML mais recente da pasta Builds do PoB 2 com "snapshot" no nome; sem ele, a build comum da
  mesma classe salva nos últimos 7 dias; `&snapshot=` aceita um arquivo das pastas conhecidas.

## Verificação (2026-11-29)

- `python -m pytest tests/test_pob_stages_api.py -q`: 11 passam (leitura pura, pastas conhecidas, rotas HTTP com e
  sem cabeçalho, e o diagnóstico no PoB 2 headless: a etapa L30 da Twister contra ela mesma sai toda em dia; um
  personagem nu no nível 30 fica longe em dano, gems, supports, gear e pontos).
- Servidor real (`python app.py`, o mesmo que `START_POE2_SYNERGY_FINDER.bat` abre) com
  `builds-teste/starter-spiritwalker-twister/`: `/stages/builds` lista as três builds de etapas; `/stages` devolve
  as 6 etapas (L15 a L75) com `pegar`, `grupo_principal` e regex; `/diagnose` sem snapshot responde 404 com a
  instrução, e com `snapshot=L30.xml` responde em 2,5 s com tudo em dia; sem cabeçalho, 403.
- Overlay (`npm start` em `overlay/` (até 2026-12-04 em `C:\Overlay POE\POE 2`), ⚙ → Build do Finder): a lista mostra as builds, a escolha da
  Twister dá "6 etapas carregadas · Huntress Spirit Walker" e o painel Build mostra "Sua etapa (Lv 7): L15" com as
  gems a pegar e os links. A escolha ficou gravada no `config.json` do overlay (`finder.build`).

## Pendências

- O texto do overlay para `pegar[].tipo = drop` ("só drop (sem quest nem loja para a classe)") é do PoE 1; o campo
  `onde` ("gema bruta de skill nível N") já traz o texto certo para o PoE 2, falta o overlay usá-lo
  (`renderer/app.js`, `pickupLine`).
- `gem.tier` e `onde` dependem do catálogo RePoE importado (`data.gem_tiers`); sem ele, `onde` sai sem o nível.
- A busca de vendedor por regex e o limite de 250 caracteres continuam [VERIFY in game].
