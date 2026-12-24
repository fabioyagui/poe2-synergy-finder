# Contrato do motor novo (`calc/`)

Motor de cálculo de builds de Path of Exile 2, em Rust, conferido contra o Path of Building (PoB) campo a campo.
Quem trabalha numa parte lê este arquivo antes de escrever código.

## Objetivos

1. **Rápido:** modificadores compilados e indexados por stat; nada de interpretar texto durante o cálculo.
2. **Modular:** mecânica nova é um módulo novo (`Module`), sem tocar nos outros.
3. **Atualizável:** os dados saem de `tools/export_data.py`. Patch novo = rodar de novo. Nada de número digitado à mão.
4. **Minions como atores completos:** cada minion, companion ou totem é um `Actor` com modificadores, gear e
   skills próprios, e o total do bando é saída separada.
5. **Honesto:** o que o motor leu e não soube modelar vai para `Env::unmodelled`. Campo que nenhum módulo
   escreveu não existe na saída; nunca vira zero.

## Pastas e donos

| Caminho | O que é | Dono |
|---|---|---|
| `crates/calc-core` | o contrato: `StatId`, `Mod`, `ModDb`, `Actor`, `Env`, `Module`, `Pipeline`, `GameData`, `Build` | orquestrador |
| `crates/calc-base` | atributos, Life, Mana (exemplo de módulo) | orquestrador |
| `crates/calc-defence` | defesas | parte Defesas |
| `crates/calc-offence` | skill ativa, hit, crit, ailments, DPS | parte Ataque |
| `crates/calc-minion` | minions, companions (Summon Squire), totens | parte Minions |
| `crates/calc-engine` | junta os módulos; API que CLI, WASM e testes chamam | orquestrador |
| `crates/calc-cli` | linha de comando | orquestrador |
| `crates/calc-wasm`, `ui/` | interface web | parte Interface |
| `crates/calc-import`, `tools/import/`, `oracle/builds/reais/`, `docs/builds-reais.md` | importa builds do PoB (XML e código); builds reais | parte Importador |
| `tools/`, `gamedata/<versão>/` | exportação e dados do jogo | parte Dados |
| `gamedata/<versão>/statmap.json`, `tools/statmap/` | stat do jogo -> modificador do motor | parte Statmap |
| `oracle/parity.py` | o comparador | orquestrador |
| `oracle/cases/NN-<parte>-*.json` | casos de cada parte | cada parte, nos seus arquivos |

Regras de convivência (várias partes trabalham na mesma pasta ao mesmo tempo, sem git):

- Só escreva nos seus caminhos. Em `calc-core` e `calc-engine`, só **acréscimos** pequenos (campo novo com
  `#[serde(default)]`, método novo); nunca renomear nem mudar o sentido do que existe. Use edições pontuais, nunca
  reescreva o arquivo inteiro, e rode `cargo test` depois.
- Não mexa em nada fora de `calc/`. O Finder (`../src`, `../engine`, `../data`) é só leitura.
- `cargo build` e `cargo test` de várias partes ao mesmo tempo esperam a trava do cargo: é normal.
- Crate nova entra sozinha no workspace (`members = ["crates/*"]`). Dependência externa nova só se for necessária.
- Sem commit, sem push.

## Como o cálculo funciona

1. `build_env(data, build)` cria o jogador (atributos da classe, constantes, inerentes, nós alocados, `build.mods`)
   e o inimigo.
2. `Module::setup` de cada módulo acrescenta modificadores e atores (itens, skills, minions).
3. `Module::run` roda por ator (inimigo, jogador, minions), na ordem que `reads`/`writes` impõem: quem escreve um
   stat roda antes de quem o lê. Ciclo é erro na montagem do pipeline.
4. Um módulo lê modificadores com `env.total/sum/more/flag(ator, stat)`, lê resultados de outros com
   `env.get(ator, stat)` e grava com `env.set(ator, stat, valor)`.

`total = base × (1 + Σinc/100) × Π(1 + more/100)`, ou o `Override`. O banco não arredonda: o módulo arredonda como
o PoB faz naquele campo (veja `calc-base`).

Exemplo mínimo de módulo: `crates/calc-base/src/lib.rs`. Cada crate de parte expõe `pub fn modules() -> Vec<Box<dyn Module>>`.

## Nomes

- **Saídas** usam os nomes de campo do PoB (`Life`, `Evasion`, `TotalDPS`, `CritChance`), para comparar direto.
- **Stats de modificador** usam os nomes de mod do PoB quando existem (`Life`, `Damage`, `Speed`), porque o
  `SkillStatMap.lua` e o `ModCache.lua` do PoB servem de referência para o statmap.
- **Condições** (`Cond::Flag`) usam o nome do PoB sem o prefixo `Condition:` (`Shocked`, `FullLife`).
- Texto de jogo em inglês; comentários e mensagens em português.
- Use `stat!("Nome")` em código de módulo (resolve o id uma vez).

## Dados (`gamedata/<versão>/`)

| Arquivo | Conteúdo | Estado |
|---|---|---|
| `character.json` | constantes, classes, modificadores inerentes | pronto |
| `passives.json` | nós da árvore; `stats[].id` (stat do jogo), `value`, `text`; `options` | pronto (parte Statmap; ver Formatos) |
| `statmap.json` | `{"stat_id_do_jogo": [{"stat", "kind", "mult", "when", "per", "target"}]}` | 1028 chaves (parte Statmap; ver Formatos) |
| `skills.json` | skills e supports por nível | parte Dados define e documenta aqui |
| `items.json` | bases e mods de item | parte Dados |
| `minions.json` | monstros invocáveis e as skills deles | parte Dados |

`GameData` guarda `skills`, `items` e `minions` crus (`serde_json::Value`) até a parte Dados fixar o formato; ela
troca por tipos em `calc-core/src/data.rs` (acréscimo) e descreve cada arquivo na seção "Formatos" abaixo.
Todo arquivo gravado diz de onde veio (arquivo e versão do PoB ou do cliente).

## Build de entrada

`crates/calc-core/src/build.rs`. Resumo: `class`, `ascendancy`, `level`, `passives` (ids), `items` (slot + texto
do PoB), `skills` (grupos de gems por nome), `companions` (skill que invoca + itens e skills próprios), `main`
(grupo e parte medidos), `mods` (modificadores do motor postos direto) e `config` (chaves do PoB).

## Teste de gabarito

```
cargo build --release
python oracle/parity.py [--only texto] [--refresh] [--strict] [--json]
```

- Um caso é uma build + os campos a comparar. O comparador monta a mesma build no PoB do Finder (0.27.0, jogo 1.0),
  guarda o resultado em `oracle/golden/` e compara com o motor. Tolerância padrão: 0,5% ou 0,06.
- Estados: `ok`, `difere`, `falta` (o motor não escreve o campo), `sem gabarito` (o PoB não devolve o campo).
- **Uma parte só está entregue com os seus casos em `ok`.** Caso que não dá para fechar fica no arquivo com o
  motivo em `nota`; nunca apague um caso para o teste passar, nem afrouxe a tolerância sem dizer por quê.
- O PoB é gabarito do que ele modela. Onde ele erra ou não modela (ex.: Summon Squire), o caso leva
  `"esperado": {campo: valor}` com a fonte em `nota` (texto do jogo, conta à mão, teste no jogo). Sem fonte, o
  caso fica como pendente de teste no jogo.
- Para testar uma parte sem depender de árvore ou itens: `build.mods` no motor e `config.customMods` (texto do
  jogo, uma linha por mod) no PoB. Veja `oracle/cases/02-mods-diretos.json`.
- Vários agentes medindo no PoB ao mesmo tempo: cada chamada do comparador abre o seu próprio processo do PoB.
- **Builds reais** (parte Importador, `oracle/cases/60-real-*.json`): caso com `"xml": "<arquivo>"` no lugar de
  `"build"`. O PoB abre o XML direto e o motor o importa (`calc-cli --xml`). Medem o que falta ao motor em builds
  inteiras e **diferem por desenho**: ficam fora da rodada padrão e só rodam com `python oracle/parity.py --reais`
  (saída 0 mesmo com diferenças; `--json` grava `oracle/report-reais.json`). Não contam para "parte entregue".
  `python tools/import/report.py` roda tudo e reescreve `docs/builds-reais.md` (placar por build e por campo, causas).

## Referências (só leitura)

- PoB instalado: caminho em `../data/pob/engine_config.json` (`pob_src_path`). Cálculo em `Modules/Calc*.lua`,
  dados em `Data/`, árvore em `TreeData/1_0/tree.json`. Licença MIT: dá para portar fórmulas, citando o arquivo.
- Laboratório do Finder: `../src/lab/` (`from src.lab import Lab`), descrito em `../AGENTS.md`.
- RePoE 1.0 importado pelo Finder: veja `../src/` (`storage`, `catalog`) para os stat ids de gems e passivas.

## Formatos

(Cada parte descreve aqui os arquivos e tipos que definiu.)

### Statmap e árvore (parte Statmap)

Gerados por `python tools/statmap/build_statmap.py` (o `tools/export_data.py` chama o mesmo código). Relatório da
última geração em `tools/statmap/report.json` (nós modelados, motivos do que ficou de fora, linhas mais frequentes).

**De onde vem cada coisa**

- stat ids e valores por nó: RePoE (`passive_skill_trees/Default.min.json` do snapshot mais novo em
  `../data/raw/snapshots/`), pelo hash do nó;
- texto por nó: `TreeData/1_0/tree.json` do PoB (o que o PoB lê); a ligação linha <-> stat ids sai das
  `stat_translations` do RePoE (`tools/statmap/pairing.py`: renderiza o grupo de stats e compara com a linha);
- stat -> modificador: `Data/ModCache.lua` do PoB (o que o ModParser dele produziu para a linha), com a mesma regra
  de juntar linhas do `Classes/PassiveTree.lua`. Regra à mão só em `tools/statmap/manual.json` (hoje vazio).

**`statmap.json`**: chave -> lista de `{"stat", "kind", "mult", "when", "per", "target", "origem"}`.

- Chave = stat id do jogo (`origem: "stat_id"`: vale para qualquer valor; modificador = valor do stat × `mult`) ou
  `texto:<linha em minúsculas, um espaço entre palavras>` (`origem: "texto"`: valor fixo em `mult`, a linha entra em
  `passives.json` com `id` vazio e `value` 1). Vai para texto a linha sem stat id, a linha de vários stats em que não
  dá para dizer qual stat alimenta qual mod, e o stat cuja tradução não é a mesma em todos os nós. `origem` é só
  informação (o motor não lê). `GameData::compile` procura pelo id e, com `id` vazio, por `GameData::text_key(text)`.
- Uma linha só entra se **todos** os mods que o PoB gera para ela couberem no `Mod`. Linha que o PoB não lê, lê em
  parte, ou cujo mod não cabe fica sem chave e aparece em `unmodelled`.
- `stat` é o nome do mod no PoB (`Life`, `Damage`, `EnemyShockChance`, `Multiplier:X`...). Estar no statmap quer dizer
  que a tradução é fiel; o efeito só existe quando um módulo lê o stat. Flags que o PoB trata em código
  (`DoubledInherentAttributeBonuses`, keystones) precisam do módulo correspondente.

**O que foi acrescentado em `calc-core` para caber os mods do PoB**

| PoB | Motor |
|---|---|
| `flags` (`ModFlag.Attack`, `Hit`, `Melee`, `Bow`...): todas têm de estar no cálculo | um `{"mod_flag": "Attack"}` por flag em `when`; vale contra `Env::skill_flags` (`Query::flags`) |
| `keywordFlags` (`KeywordFlag.Fire`, `Minion`...): qualquer uma, ou todas com `MatchAll` | `{"keyword": "Fire"}`; várias sem `MatchAll` viram `{"any": [...]}`; vale contra `Env::skill_keywords` |
| tag `Condition` (`var`, `varList`, `neg`) | `{"flag": "X"}`, `{"any": [...]}`, `{"not": ...}` |
| tag `ActorCondition` com `actor = "enemy"` | `{"enemy_flag": "Shocked"}`: condição ligada no ator inimigo |
| tag `SkillType` (`skillType`, `skillTypeList`, `neg`) | `{"skill_type": "Attack"}` com o nome do enum `SkillType` do PoB |
| tag `PerStat` (`stat`, `div`, `limit`) | `per` |
| tag `Multiplier` (`var`, `div`, `limit`) | `per` com `stat: "Multiplier:<var>"`: o módulo dono do contador grava a saída `Multiplier:<var>` |
| tags `MultiplierThreshold`, `StatThreshold` (só `threshold`) | `{"stat_at_least": {"stat", "value"}}` |
| `MinionModifier` / `EnemyModifier` (LIST com um mod dentro, sem tag fora) | o mod de dentro com `"target": "minion"` ou `"enemy"` |

`Mod::target` (`Target::Own` por padrão): o modificador fica no banco de quem o carrega mas não entra nas contas dele
(`Query::value` devolve `None`); quem monta os minions ou o inimigo copia com `ModDb::for_target(Target::Minion)` e
troca o `target` para `Own`. O `when` de um mod com `target` é avaliado em quem recebe.

Sem cálculo de skill em curso (`skill_flags` e `skill_keywords` vazios) nenhum mod com `mod_flag` ou `keyword` vale,
como no PoB sem `cfg`. Quem calcula a skill preenche os dois conjuntos (e troca entre os passes de hit e de DoT).

Acrescentado em 2026-12-23 (parte Núcleo), com teste de unidade em `calc-core/src/lib.rs`:

| PoB | Motor |
|---|---|
| tag `PercentStat` (`stat`/`statList`, `percent` fixo, `floor`, `limit`) | `Mod::scale.percent_of`: valor = `ceil(valor × Σ saída[stats] × percent/100)` |
| `limitTotal` em `Multiplier`/`PerStat` | `Mod::scale.limit_total`: teto do valor já multiplicado (o `Per::limit` é teto do contador) |
| `upper` em `MultiplierThreshold`/`StatThreshold` | `{"stat_at_most": {"stat", "value"}}` (`Cond::StatAtMost`) |
| mod FLAG `Condition:<X>` (`ModDB:GetCondition`) | liga a condição `<X>` nas consultas do banco que o carrega (`Query::value_in`); sem condição própria vira também condição do ator antes do `run` (`Pipeline::run`) |
| `GetMultiplier` (soma os mods `Multiplier:<X>`) | `per`, `percent_of` e os limiares leem a saída `Multiplier:<X>`; se nenhum módulo a gravou, vale a soma dos `Base` desse stat no banco |

`scale` existe em `Mod` e em `StatMapEntry` (statmap.json: `"scale": {"percent_of": {"stats": [...], "percent": 12}}`); o
`itemmap.json` ainda não tem o campo (o `Converter` só emite `scale` com `allow_scale = True`, que só o statmap da
árvore liga). Chave que outra parte já traduz num `statmap_*.json` fica fora de `statmap.json` (o gerador lê os
`statmap_*.json` e pula essas linhas, motivo "traduzido por outra parte" em `report.json`).

Ainda não cabe e fica como não modelado (contagem em `report.json`): `PercentStat` de outro ator ou com `percentVar`,
`MinionModifier` com tag fora (Companions: `SkillType` da skill que invoca; a parte Minions traduz em
`statmap_minion.json`), `SlotName` e `ItemCondition` (a parte Defesas traduz as de defesa em `statmap_defesa2.json`),
`SkillName`, `GlobalEffect`, `limitVar`, `statList` em `PerStat`/`StatThreshold`, e os tipos `LIST` restantes
(`ExtraSkill`, `ExtraAura`...), `MAX` e `CHANCE`.

**Registro de leitura** (`calc-core/src/readlog.rs`; regra 5 dos Objetivos: nada falha em silêncio)

- Cada stat de um `ModDb` tem a marca "consultado", ligada por `ModDb::list` — por onde passam `sum`, `more`, `flag`,
  `total`, `override_value` e quem percorre a lista à mão. Quem só mostra o banco usa `ModDb::peek` (não marca); quem
  usa um modificador por outro caminho chama `ModDb::mark_read`.
- No fim de `calc_engine::calculate`, `Env::note_unread` escreve em `unmodelled` uma linha por ator e stat que tem
  modificador e ninguém consultou: `lido e não usado: <stat> (N mod., de <fontes>)`, com `source` = a primeira fonte.
  Em minion e inimigo a linha leva `[minion <nome>]` / `[inimigo]`; a lista de modificadores de uma skill calculada
  até o fim leva `[skill <nome>]` (`calc_skill` chama `readlog::unread_lines`).
- Condição que não valeu não é "não usado" (o stat foi consultado). Modificador com `target` só conta como usado se
  alguém o entregou (`ModDb::for_target`); sem minion na build os de minion não aparecem; os do inimigo aparecem
  enquanto ninguém os entregar. Modificador que depende de uma saída que nenhum módulo escreveu (`per`,
  `percent_of`, limiar; fora os contadores `Multiplier:`) aparece como `... depende da saída <Y>`.
- Exceções em `readlog::EXCEPTIONS` (stat, motivo) e fontes internas do motor em `readlog::INTERNAL_SOURCES` (`Base`,
  `Unarmed`, `Config`...). Stat novo só entra na lista com o motivo escrito.
- Desligar (buscas em massa que não leem `unmodelled`): `Env::track_reads = false` ou a variável de ambiente
  `CALC_NO_READLOG=1`. Casos `oracle/cases/12-silencio-*.json`: os campos vão pelo `parity.py`; as linhas esperadas
  (`unmodelled_tem`, `unmodelled_nao_tem`) pelo teste `crates/calc-engine/tests/silencio.rs`.

**Regras únicas no núcleo:** `Env::enemy_level()` (nível do inimigo; `calc-defence` e `calc-offence` só repassam) e
`ModDb::more` (produto arredondado a 2 casas, como `ModDB:MoreInternal`).

**`passives.json`**: lista de nós `{"id", "name", "kind", "ascendancy", "stats", "options"}`.

- `kind`: `small`, `notable`, `keystone`, `socket`, `attribute` ("+5 to any Attribute").
- `stats`: uma `StatLine` por stat id (`id`, `value`, e `text` na primeira do grupo); linha de origem `texto` ou sem
  stat id vem com `id` vazio, `value` 1, o `text`, e `ids` (só informação) quando o RePoE dá os stats. Stat do RePoE
  sem linha no texto do PoB (ex.: `base_physical_damage_reduction_rating_no_display`) entra com `text` vazio e fica
  não modelado.
- `options`: stats que trocam os de `stats`. Num nó `attribute` a chave é a escolha (`Str`, `Dex`, `Int`, e as que
  uma ascendência libera: `Damage`, `Defences`...), lida de `Build::attribute_choices` (`{"<id do nó>": "Str"}`); sem
  escolha o nó não dá nada, como no PoB sem `<AttributeOverride>`, e o motor avisa em `unmodelled`. Nos outros nós a
  chave é a classe ou a ascendência que troca o nó (`isSwitchable` do PoB) e o motor escolhe por `Build::ascendancy`
  e `Build::class`. Escolha de variante (`isMultipleChoiceVariant`) ainda não tem onde ficar na build.

**Casos** `oracle/cases/10-arvore-classes.json`, gerados por `python tools/statmap/make_cases.py` (cresce a árvore no
PoB do Finder e grava os ids que o PoB manteve); `oracle/cases/11-arvore2-*.json`, um caso mínimo por correção da
árvore, por `python tools/statmap/make_cases2.py` (caminho até o nó pelo `GetAllocationPath` do PoB). Nós culpados
numa build real: `python tools/statmap/bisect_tree.py [--only build]` (relatório em `tools/statmap/bisect-tree.json`).
`oracle/parity.py` monta a árvore sem `<AttributeOverride>`; por isso
os casos `-atributos` trazem o gabarito em `esperado`, medido pelo mesmo script com `Lab.attribute_override`. Duas
linhas no `measure_pob` (chamar `lab.attribute_override` quando a build tem `attribute_choices`) dispensariam isso.

### Skills, itens e minions (parte Dados)

Gerados por `python tools/export_all.py` (ou um por um: `export_skills.py`, `export_items.py`, `export_minions.py`).
Os scripts **executam** os `Data/*.lua` do PoB com o LuaJIT dele (`tools/lua/dump.lua` monta os mesmos argumentos de
`Modules/Data.lua`: `mod`, `flag`, `skill`, `SkillType`, `ModFlag`, `KeywordFlag`) e o Python só dá forma
(`tools/pob_dump.py`). Cada exportador confere a contagem de registros contra uma contagem independente por regex no
texto dos `.lua` e para se não bater. Tipos Rust em `crates/calc-core/src/pobdata.rs`; teste com registros conhecidos
em `crates/calc-core/tests/gamedata.rs`.

Comum aos três arquivos:

- `source` (arquivos e `pob_version`), `counts` (inclui `duplicated_in_source`: ids definidos duas vezes no mesmo
  `.lua`, onde vale a última definição, como no PoB) e `missing` (referências que não fecham dentro dos dados do PoB).
- Nomes de campo em `snake_case`; valores e **stat ids do jogo** como estão no PoB, sem conversão de unidade.
- Campo opcional ausente = o PoB não traz; não vira zero. Campo que o exportador não conhece pelo nome vai para
  `extra` do registro e o script avisa: patch novo não perde dado calado.
- Função Lua não vira JSON: a skill lista os nomes em `has_custom_logic` (hoje só `preDamageFunc`, 20 skills).
- Mod do PoB (`PobMod`, usado em `stat_map`, `base_mods` e `mod_list`): `{"name", "kind", "value"?, "flags"?,
  "keyword_flags"?, "tags"?}`. `name`/`kind` são os do PoB (`"Speed"`, `"INC"`); `flags`/`keyword_flags` vêm como
  nomes de `ModFlag`/`KeywordFlag`; `tags` como o PoB as escreve; `value` ausente = o valor vem do stat.

**`skills.json`** (`GameData::skills: SkillsData`; atalhos `GameData::skill(id)`, `GameData::game_constant(k)`)

- `skills`: id do efeito (`"FallingThunderPlayer"`) -> `Skill`. Ativas, supports, skills de minion e de espectro.
  - identificação: `id`, `file`, `name`, `base_type_name`, `description`, `color`, `support`, `hidden`, `from_tree`,
    `from_item`, `is_lineage`, `gem_family`;
  - tipos: `skill_types` e `weapon_types` (nomes de `SkillType` e de tipo de arma do PoB), `cast_time`;
  - support: `require_skill_types` (pós-fixa, com `AND`/`OR`/`NOT`), `exclude_skill_types`, `add_skill_types`,
    `add_flags`, `ignore_minion_types`;
  - minion: `minion_list` (ids de `minions.json`; lista vazia = minion escolhido fora dos dados, como espectro),
    `minion_skill_types`, `minion_uses`, `minion_has_item_set`;
  - `levels[]`: `level`, `level_requirement`, `cost` (`{"Mana": 32}`, recursos de `costs`), `crit_chance`,
    `base_multiplier`, `attack_speed_multiplier`, `attack_time`, `additional_attack_time`, `cooldown`, `stored_uses`,
    `mana_multiplier`, `reservation_multiplier`, `spirit_reservation_flat`. Quase sempre 1..40; cinco skills só têm um
    nível solto: use `Skill::level(n)`;
  - `quality_stats[]`, `alt_quality_stats[]`: `{"id", "value"}` por 1% de qualidade;
  - `stat_sets[]` (`StatSet`, as partes da skill): `label`, `base_effectiveness`, `incremental_effectiveness`,
    `damage_incremental_effectiveness`, `stat_description_scope`, `base_flags` (mapa nome -> bool; existe
    `hit: false`), `constant_stats[]` (`{"id", "value"}`), `stats[]` (ids com valor por nível), `not_minion_stat`,
    `levels[]` (`level`, `values` na ordem de `stats`, `interpolation`, `actor_level`, `base_multiplier`,
    `crit_chance`), `stat_map` e `base_mods`.
  - Valor de um stat por nível: `values[i]`; stat sem coluna vale 1 (flag). `interpolation[i]` 1 = direto, 3 =
    `round(values[i] × SkillDamageBaseEffectiveness × base_effectiveness × (1 + incremental_effectiveness ×
    (actor_level − 1)) × (1 + damage_incremental_effectiveness)^(actor_level − 1))`, 2 = linear entre níveis
    (`Modules/CalcTools.lua`, `buildSkillInstanceStats`). `StatSet::level_stat` devolve o valor cru.
  - `stat_map`: stat id -> `{"mods": [PobMod], "div"?, "mult"?}`: a tradução daquele stat **nesta skill**, que vale
    antes do `Data/SkillStatMap.lua` geral (este não é exportado aqui: é assunto do statmap).
- `gems`: id da gem -> `GemData` (`name`, `granted_effect_id`, `additional_granted_effect_ids`,
  `additional_stat_sets`, `tags`, `gem_type`, `req_str/dex/int`, `tier`, `natural_max_level`, `gem_family`,
  `weapon_requirements`). É a ponte nome da gem -> efeito: `SkillsData::gems_named(nome)`.
- `skill_type_ids` (nome -> número do jogo), `costs` (recurso -> stat de custo), `game_constants`
  (`data.gameConstants` do PoB).

**`skill_texts.json`** (`SkillTexts::load(dir)`; **não** entra em `GameData::load`): textos dos stats de skill, de
`Data/StatDescriptions/`, para os escopos citados em `stat_description_scope` e os pais deles. `scopes[nome]` =
`{"file", "parent"?, "entries": [{"stats": [ids], "variants": [{"limit", "text", "handlers"?}]}]}`.
`SkillTexts::find(escopo, stat)` sobe pela cadeia `parent`.

**`items.json`** (`GameData::items: ItemsData`; atalho `GameData::item_base(id)`)

- `bases`: id de metadata do jogo -> `ItemBase`: `name`, `type` (`item_type` no Rust), `sub_type`, `quality`,
  `socket_limit`, `tags`, `implicit` (linhas de texto com faixas), `implicit_mod_types`, `req` (`level`, `str`,
  `dex`, `int`), `spirit`, `hidden`, e conforme o tipo: `weapon` (`physical_min/max`, `fire_`, `cold_`, `lightning_`,
  `chaos_min/max`, `crit_chance_base` em %, `attack_rate_base` em ataques por segundo, `range`, `reload_time_base`),
  `armour` (`armour`, `evasion`, `energy_shield`, `ward`, `block_chance`, `movement_penalty`), `flask`, `charm`.
  Nomes se repetem entre bases: `ItemsData::bases_named(nome)`; `renamed_bases` leva o nome de antes da 1.0 ao atual.
- `mods`: `"<domain>:<id>"` -> `ItemMod`: `domain` (tabela do PoB: `Item`, `Jewel`, `Flask`, `Charm`, `Corruption`,
  `Exclusive`, `Desecrated`, `Bloodmarked`, `Prospero's Coin`), `kind` (`Prefix`, `Suffix`, `Corrupted`; ausente nos
  exclusivos), `affix`, `group`, `level`, `lines` (texto do jogo com faixas, `"+(5-8) to Strength"`), `weights`
  (`[tag da base, peso]` na ordem do PoB), `mod_tags`, `stat_order`, `trade_hashes`, `node_type` (joias).
  O PoB não tem stat ids nos mods de item, só o texto: a ligação linha -> modificador é do statmap.
- `runes`: nome -> `{"name", "slots": {tipo de item: RuneSlot}}` (Runes, Soul Cores, Idols...): `kind`, `lines`,
  `level_req`, `local_mod`, `bonded` (linhas do bônus de vínculo), `limit`, `can_socket_in_*`.
- Fora deste arquivo: uniques (`Data/Uniques/`), `ModScalability.lua`, `ModMap.lua`, `Essence.lua`,
  `VerisiumCrafts.lua`, joias Timeless.

**`minions.json`** (`GameData::minions: MinionsData`; atalho `GameData::minion(id)`)

- `minions`: id -> `Minion`, de `Data/Minions.lua` e `Data/Spectres.lua` (`spectre: true`, com `limit`
  `ActiveSpectreLimit` como em `Modules/Data.lua`). `life`, `damage`, `armour`, `evasion`, `energy_shield` são
  **multiplicadores** das tabelas por nível, não valores finais; `damage_spread`, `attack_time` (segundos),
  `attack_range`, `accuracy`, `crit_chance`, resistências (`fire_resist`... e `companion_*_resist`),
  `base_movement_speed`, `spectre_reservation`, `companion_reservation`, `monster_category`, `monster_tags`,
  `weapon_type1/2`, `skill_list` (ids de `skills.json`; os que o PoB não tem estão em `missing.minion_skills`),
  `mod_list` (`PobMod`), `spawn_location`, `extra_flags`.
- `tables`: por nível, índice 0 = nível 1 (`MinionsData::at_level(tabela, nível)`): `monster_life`,
  `monster_ally_life`, `monster_damage`, `monster_ally_damage`, `monster_accuracy`, `monster_evasion`,
  `monster_armour`, `monster_ailment_threshold`, `monster_poise_threshold`, `monster_leech_resistance`; e
  `minion_level` (nível da gem -> nível do minion).
- `constants`: `monster_constants` e `player_minion_intrinsic_stats` (stat id -> valor).
- `by_key`: `monster_variety_life_mult`, `totem_life_mult`, `map_level_life_mult`, `map_level_boss_life_mult`,
  `map_level_boss_ailment_mult`.

**Summon Squire**: `SquireCompanionPlayer` (stats, constantes e textos completos), `SquireCompanionSupport` (regras
de quais skills ele usa) e as três `CommandSquire*Player` estão em `skills.json`; o PoB **não** tem registro de
monstro para ele (`minion_list` ausente, nada em `minions.json`) nem o calcula. Vida, dano e defesas de base do
Squire não existem nos dados do PoB: têm de vir do cliente do jogo ou de teste no jogo.

### Itens (parte Itens)

Crate `crates/calc-items` (porta `Classes/Item.lua` do PoB: `ParseRaw`, `BuildModList`, `BuildModListForSlotNum`, e o
trecho de condições de `Modules/CalcPerform.lua`, `doActorAttribsConditions`). Estado e limites no fim desta seção.

**Interface (nomes fixos)**

- `calc_items::apply_items(env: &mut Env, actor: ActorId, items: &[Item])`: veste o ator (jogador, Squire...). O módulo
  `items` chama isso no `setup` para o jogador com `build.items` (também sem item nenhum: desarmado). Slots além
  dos de equipamento: `Weapon 1 Swap`/`Weapon 2 Swap`, `Jewel <id do nó>`, `Flask 1..2`, `Charm 1..6` (ver
  "Itens 2" abaixo).
- `calc_offence::gem_property_bonus(env, actor, skill, nome da gem) -> (nível, qualidade)`: o que os modificadores
  `GemProperty:*` do ator somam a uma gem (acréscimo da parte Itens 2 em `calc-offence`; já usado por
  `build_active_skill` e pelo `summon` de `calc-minion`).
- `calc_items::parse_item(data, text) -> Result<ParsedItem, String>`: o item lido (base, raridade, qualidade, linhas).
- Fonte dos modificadores: `Item:<slot>` (`Item:Weapon 1`, `Item:Helmet`).

**Arma: modificadores `Base` no ator** (valores finais do item, já com qualidade e mods locais, como o `weaponData`
do PoB). `N` = 1 para o item do slot `Weapon 1`, 2 para uma arma no slot `Weapon 2`:

| Stat | Conteúdo |
|---|---|
| `WeaponN:PhysicalMin`, `WeaponN:PhysicalMax` | dano físico (inteiros) |
| `WeaponN:FireMin`/`FireMax`, `ColdMin`/`ColdMax`, `LightningMin`/`LightningMax`, `ChaosMin`/`ChaosMax` | só existem quando min e max > 0 |
| `WeaponN:CritChance` | em %, 2 casas |
| `WeaponN:AttackRate` | ataques por segundo, 2 casas |
| `WeaponN:Range` | alcance (unidades do PoB) |
| `WeaponN:ReloadTime` | só bestas |

Sem arma no slot `Weapon 1`, o **jogador** recebe o desarmado da classe (`unarmedWeaponData` do PoB, de
`itemmap.json`): `Weapon1:PhysicalMin`, `PhysicalMax`, `CritChance`, `AttackRate` com a fonte `Unarmed`, mais as
condições `Weapon1Type:None` e `Unarmed`. Outros atores (Squire) seguem sem `Weapon1:*` quando não têm arma.

**Condições no ator** (`Actor::conditions`, nomes do PoB, de `doActorAttribsConditions`): `UsingShield`,
`UsingFocus`, `OffHandIsEmpty`, `Unarmed`, `Unencumbered`, `Using<flag>` (`UsingMace`, `UsingSword`, `UsingAxe`,
`UsingBow`, `UsingCrossbow`, `UsingStaff`, `UsingWarstaff`, `UsingSpear`, `UsingFlail`, `UsingDagger`, `UsingClaw`,
`UsingWand`, `UsingTalisman`...), `UsingMeleeWeapon`, `UsingOneHandedWeapon`, `UsingTwoHandedWeapon`,
`UsingMartialWeapon`, `UsingHelmet`, `UsingBody Armour`, `UsingGloves`, `UsingBoots`, `DualWielding`,
`DualWieldingClaws`, `DualWieldingDaggers`, `WieldingDifferentWeaponTypes`, e `<Raridade>ItemIn<slot>`
(`UniqueItemInHelmet`). Fora do PoB, para quem precisa do tipo exato por mão: `Weapon1Type:<tipo do PoB>` e
`Weapon2Type:<tipo>` (`Weapon1Type:One Hand Mace`, `Weapon2Type:Two Hand Sword`).

**Contadores** (saída do ator, para `per` com `Multiplier:<var>`): `Multiplier:UniqueItem`, `RareItem`, `MagicItem`,
`NormalItem`, `CorruptedItem`, `NonCorruptedItem`, `Multiplier:<Tipo>Item` (o tipo do PoB sem espaços:
`Multiplier:HelmetItem`, `Multiplier:OneHandMaceItem`, `Multiplier:BodyArmourItem`) e `Multiplier:QualityOn<slot>`.

**Armadura: modificadores `Base` no ator**, fonte `Item:<slot>`, em `Gear:<slot>:<Armour|Evasion|EnergyShield|Ward>`
(valor final da peça, com qualidade e mods locais, como o `armourData` do PoB). Desde 2026-12-23 não entram mais nos
stats globais: `primary-defences` soma cada peça com os modificadores do slot dela (ver "Defesa 2" em Defesas). Bloqueio do escudo: `Base` em `ShieldBlockChance` (o `armourData.BlockChance` do PoB; a parte
Defesas soma isso onde hoje usa 0). Spirit da base (cetro): `Base` em `Spirit`. Penalidade de movimento da base:
`Base` em `MovementSpeed` com `not IgnoreMovementPenalties`.

**Mods não locais**: tradução por texto em `gamedata/<versão>/itemmap.json` (gerado por `tools/items/build_itemmap.py`
a partir do `Data/ModCache.lua` do PoB, com o `Converter` de `tools/statmap/build_statmap.py`), campo
`GameData::itemmap`. Linha sem tradução vai para `Env::unmodelled` com fonte `Item:<slot>`.

**`itemmap.json`** (tipos em `calc-core/src/itemmap.rs`; não é o `statmap.json`, que continua da parte dele):

```json
{"source": {...},
 "templates": {"+# to strength": [{"stat": "Str", "kind": "base", "mult": 1.0, "arg": 0, "local": true, "notags": true}],
               "# to # added attack fire damage per # strength": [{"stat": "FireMin", ..., "arg": 0, "per": {"stat": "Str", "div": 1}, "div_arg": 2}, ...]},
 "lines": {"iron grip": [...]},
 "weapon_types": {"One Hand Mace": {"flag": "Mace", "one_hand": true, "melee": true}},
 "unarmed": {"<id da classe>": {"physical_min", "physical_max", "attack_rate", "crit_chance"}}}
```

- Chave do molde: a linha em minúsculas, espaços únicos, `-N% increased` virado `N% reduced` (como o PoB faz antes do
  ModParser) e cada número sem sinal trocado por `#` (`calc_items::template_of`). O valor de cada modificador é
  `mult` × o número de índice `arg` (ou só `mult`); `div_arg`/`limit_arg` põem um número da linha no `per`.
- Um molde só entra se o ModParser do PoB leu a linha inteira (sem `extra`) em três leituras com números diferentes
  e todos os mods dela couberam no motor; senão valem só as linhas exatas (`lines`) ou nada. Linha com um mod que o
  motor não representa (LIST, MAX, tags sem equivalente) fica **inteira** de fora e vai para `unmodelled`.
- `local`: o mod pode ser local (`calcLocal`: sem keywordFlags e sem tag, ou com `InSlot`); `notags`: sem tag
  nenhuma (regra de `MainHandAttack`/`OffHandAttack` das armas); `slot_num`: tag `InSlot`/`SlotNumber`.
- Condições `{Hand}Attack` ("Attacks with this Weapon ...") viram `MainHandAttack`/`OffHandAttack` ao vestir; a
  parte Ataque liga a condição da mão que está batendo.

**Estado (2026-12-23)**

- Texto lido: formato do jogo (Ctrl+C) e do PoB (`<Item>`): raridade, nome, base (inclusive itens mágicos e bases
  renomeadas ou com nome repetido, pela pontuação do PoB), qualidade, `Sockets`, `Rune:`, `Implicits: N`, marcas
  `{rune}`/`{enchant}`/`{fractured}`/`{crafted}`/`{variant:..}` e sufixos `(rune)`/`(implicit)`/`(enchant)`,
  `Corrupted`. Os valores "(augmented)" do cabeçalho não são usados.
- Runas: com `Rune:` as linhas saem dos dados da runa (`items.json`, `UpdateRunes` do PoB), somando linhas iguais; no
  texto do jogo as runas são descobertas pelas linhas `(rune)` (menor combinação, como o PoB) e, se nenhuma fecha,
  valem as linhas do texto. `Bonded:` só vale com a flag `CanUseBonded` no ator (ou o Idol que libera as dos Idols);
  as linhas `Bonded:` do texto nunca são lidas, como no PoB.
- Conferido contra o `Classes/Item.lua` do PoB 0.27.0 item a item (`crates/calc-items/tests/fixtures.json`, gerado
  por `tools/items/make_fixtures.py`): base, qualidade, `weaponData`, `armourData`, Spirit e os mods que sobram, com
  e sem Bonded. Casos de gabarito: `oracle/cases/30-itens-*.json` (gerados por `tools/items/make_cases.py`).
- Qualidade: o motor usa a do texto (sem a linha `Quality:` é 0), que é o que o PoB faz ao abrir uma build
  (`ParseRaw` só chama `NormaliseQuality` quando não há qualidade). `ItemClass:NormaliseQuality` (Classes/Item.lua)
  sobe para `main.defaultItemQuality` (20) a qualidade abaixo de 20% de item sem `Unique ID:`, não corrompido, não
  espelhado e que não é charm; roda ao colar um item na tela do PoB e no `add_item_text` da ponte do Finder
  (`engine/pob-api/API/BuildOps.lua`), por isso o laboratório mostra 20%. Caso de gabarito com outra qualidade põe
  `Unique ID: <qualquer coisa>` no texto (o motor ignora a linha): não precisa de `esperado`.

**Itens 2 (2026-12-23)** — casos `oracle/cases/31-itens2-*.json` (gerados por `tools/items/make_cases2.py`)

- **Requisitos de atributo** (módulo `item-requirements`, lê `Str`/`Dex`/`Int`; porta o fim de `BuildModList` e
  "Process attribute requirements" de CalcPerform.lua). Saídas: `ReqStr`, `ReqDex`, `ReqInt` (só existem quando algo
  exige o atributo, como no PoB), `<Attr>RequirementsOn<slot>`, `GlobalItemAttributeRequirements`,
  `GlobalGemAttributeRequirements`, `GlobalWeaponAttributeRequirements`. Fontes: itens (com os mods locais
  `increased Attribute Requirements`, `NoAttributeRequirements`, `AttributeRequirementsConverted*`), gems ativas dos
  grupos ligados (`calcLib.getGemStatRequirement`) e 5 por support, pela cor. O requisito de cada item fica no ator
  como `Base` em `ItemAttributeRequirement:<Attr>`, `WeaponAttributeRequirement:<Attr>` ou
  `MeleeWeaponAttributeRequirement:<Attr>` (fonte `Item:<slot>`; ninguém soma). **O PoB não desliga item nem gem com
  requisito faltando** (só pinta de vermelho), e o motor também não. Nível exigido do item: calculado em
  `ItemStats::level_requirement` (não-uniques), sem saída (o PoB só mostra no tooltip).
- **`+N to Level of all ... Skills`** e `+N% to Quality of all ... Skills`: `Base` em
  `GemProperty:<level|quality>:<palavras unidas por +>[:<reqStr|reqDex|reqInt>]` (`GemProperty:level:lightning+spell`).
  Quem monta a skill soma com `gem_property_bonus` (regras de `calcLib.gemIsType`). Fora: variantes
  `SupportedGemProperty`/`SocketedIn` e gems corrompidas (`corrupted`). O requisito de atributo da gem usa o nível
  da gem sem o bônus, como no PoB (caso `itens2-nivel-nao-muda-o-requisito`).
- **Joias**: slot `Jewel <id do nó>`, só com o nó alocado em `build.passives`; base tem de ser Jewel; `Limited to:`
  respeitado (config `ignoreJewelLimits`). Joias não entram nos contadores de item. Fora (aviso em `unmodelled`):
  joias de raio (Time-Lost, `Radius:`), Timeless, efeito aumentado da joia encaixada e The Adorned.
- **Conjunto de armas**: config `useSecondWeaponSet: true` veste `Weapon N Swap` como `Weapon N` e tira as armas do
  conjunto 1; condição `WeaponSet1`/`WeaponSet2` no jogador. No PoB o conjunto sai do grupo principal
  (`SkillsTab:GetSocketGroupWeaponSet`: o conjunto ativo do ItemSet, salvo grupo preso a outro conjunto); o motor não
  tem grupo preso a conjunto. Pontos de árvore por conjunto: fora (ver abaixo).
- **Frascos e charms**: ligados por config `activeFlask<N>` / `activeCharm<N>` (no PoB, `active` do slot no XML; o
  `oracle/parity.py` leva pelo XML com `tools/items/pob_extras.py`). Frasco ligado: condições `UsingFlask`,
  `UsingLifeFlask`/`UsingManaFlask`, `Using<base>` e os mods do frasco; equipado: saídas
  `Multiplier:LifeFlaskRecovery` e `Multiplier:<Life|Mana>Flask<N>MaxCharges`. Charm ligado, até `CharmLimit` (do
  cinto, máximo 6, em ordem de slot): `UsingCharm`, `Using<base>`, o efeito da base (`charm.buff`) e os mods; iguais
  contam uma vez. Saídas `CharmLimit`, `EmptyCharms`. Fora: recuperação e guard do frasco, e efeito aumentado de
  frasco/charm (com efeito ≠ 0 os mods do frasco/charm não entram e sai aviso).
- **`Allies in your Presence ...`** (ExtraAura `onlyAllies` do PoB): modificador com `target: minion`, nada para o
  jogador. Sem a escala por `BuffEffectOnSelf`/`AuraEffectOnSelf` do minion.

**Fora por enquanto** (vai para `unmodelled` quando aparece, nunca aproximado): terceiro conjunto de armas e
pontos de árvore por conjunto de armas (o PoB marca os mods do nó com `Condition WeaponSet<N>`, CalcSetup.lua; a
build do motor não diz em que conjunto o nó foi alocado e o laboratório do Finder não os aloca); joias de raio;
`Allocates N Sinister Jewel sockets` e Forbidden Flame/Flesh (o `Allocates <notável>` do amuleto ungido entra desde
2026-12-24: `calc_items::granted_passives` põe o nó na árvore antes de `build_env`); linhas com faixa `(a-b)` sem valor rolado ou com `{range:}`; variantes por
versão/grupo e cópia avançada do jogo (`{ Prefix Modifier ... }`); efeito aumentado de runas/soul cores encaixados
e itens que mudam o tipo de encaixe; `EffectOfBonusesFrom<Quiver|Amulet|Wand|Focus>`; `{range}` de catalisadores.

**Itens 3 (2026-12-24), acréscimos:**

- **Joias de raio** (`crates/calc-items/src/radius.rs`; substitui o "fora" acima para Time-Lost e `Radius:`): a joia
  num socket alocado refaz a lista `Tree:<id>` de cada nó alocado no raio com `calc_core::tree_node_mods` (os mods
  de "<Small|Notable> Passive Skills in Radius also grant ..." entram com fonte `Item:Jewel <socket>`, e
  `NodeJewelEffect::small_inc`/`notable_inc` escalam o nó como `ScaleAddList` do PoB). `ModDb::remove_source` tira a
  lista antiga. Quem está no raio: `itemmap.json`, campo `jewel_radius` (`radii` na ordem de `data.jewelRadius`,
  `upgrades`, `sockets` = socket -> [[nó, distância²]], `sinister`), gerado por `tools/items/build_jewel_radius.py`
  (o `build_itemmap.py` chama). Continuam fora: Timeless, The Adorned sobre os mods de raio, `containJewelSocket`.
- **`scale` no itemmap**: `ItemMapEntry` ganhou `scale` (`Mod::scale`), `percent_arg` e `limit_total_arg` (número da
  linha que dá o `percent` do `PercentStat` e o teto do `limitTotal`); `ItemModifier::scale` leva ao `Mod`. O gerador
  só aceita `PercentStat` sobre saídas de `PERCENT_OF_OUTPUTS` (`tools/items/build_itemmap.py`).
- `readlog::EXCEPTIONS`: `ExtraPoints`, `PassivePointsToWeaponSetPoints`, `AdditionalWeaponSet` (contas de pontos e
  de conjuntos de armas, fora do painel) e `NonUniqueTimeLostJewelRadius` (lido só com Time-Lost não única encaixada).

### Importador (parte Importador)

Crate `calc-import` (depende só de `calc-core`, `serde_json` e `miniz_oxide` para o zlib; leitor de XML e base64
próprios). Segue o que o PoB 0.27.0 lê ao abrir um arquivo (`Modules/Build.lua`, `Classes/PassiveSpec.lua`,
`ItemsTab.lua`, `SkillsTab.lua`, `ConfigTab.lua`).

```rust
pub fn build_from_xml(text: &str) -> Result<Build, String>;    // XML <PathOfBuilding2>
pub fn build_from_code(code: &str) -> Result<Build, String>;   // código de importação: base64 url-safe + zlib do XML
pub fn import_xml(text: &str) -> Result<Imported, String>;     // o mesmo, com avisos; também import_code e import_any
// Imported { build, warnings, tree_version, weapon_set, gem_refs, granted_groups, inactive_weapon_set_nodes }
impl Imported { pub fn resolve_gems(&mut self, data: &GameData) -> usize; }
```

- **Exportar (parte Interface, 2026-12-23):** `calc_import::export_build(&Build, &GameData) -> Result<Exported, String>`,
  `Exported { xml, code, warnings }`; `code_from_xml` e `base64_encode` fazem o código de importação. Importar de novo
  o que saiu dá a mesma `Build` (teste `tests/export.rs`, os 32 XMLs de `oracle/builds/`), e o PoB 0.27.0 abre o
  arquivo com os mesmos números. Sai um loadout só; o que a `Build` não guarda não volta (outros loadouts, notas,
  `ModRange`). Para isso `SkillGroup` ganhou `source: Option<String>` (o `source` do XML: sem ele o PoB recriaria os
  grupos concedidos em dobro) e frasco/charm ligado no XML entra como `config.active<Flask|Charm><N>`.
  `cargo run --release -p calc-import --example pob_export -- gamedata/1.0 <entrada> <saida.xml>`.
- `calc-cli --data <pasta> --xml <arquivo> [--xml <outro> ...]`: importa (XML ou código), chama `resolve_gems` e
  calcula; cada resultado leva `import` (`build`, `warnings`, `tree_version`, `weapon_set`, `granted_groups`...).
  Arquivo que não importa devolve `{"error": ...}` sem derrubar os outros.
- **Nome de gem.** O PoB acha a gem por `gemId` + `variantId`, não pelo nome: um XML antigo traz nomes que mudaram
  ("Blind I" hoje é "Surprise Attack"). `resolve_gems` faz o mesmo com `skills.json`; onde o nome serve a mais de
  uma gem ("Unleash" skill e support, "Spark" e a versão de um unique) põe o id do efeito, que o motor aceita.
  `build_from_xml` sozinho não tem os dados e deixa o `nameSpec`: quem tem `GameData` use `import_xml` + `resolve_gems`.
- **O que entra:** classe, ascendência, nível; Spec ativo (`nodes`, `<AttributeOverride>` -> `attribute_choices`
  só dos nós alocados); ItemSet ativo (texto do `<Item>` por slot do PoB, com frascos e charms; joias dos `<Sockets>`
  do Spec como `Jewel <id do nó>`, só em socket alocado); SkillSet ativo (**todos** os grupos na ordem do PoB, para
  `mainSocketGroup` continuar valendo; `<StatSetIndex>` da gem medida -> `main.part`); ConfigSet ativo (`<Input>` ->
  `config`; `<CustomModifierBlock>` ligado -> `config.customMods`, que hoje nenhum módulo lê).
- **Convenções que quem calcula precisa saber:**
  - conjunto de armas 2 ou 3 ativo: as armas dele entram como `Weapon 1`/`Weapon 2` e as do conjunto 1 tomam o
    nome `Weapon N Swap` / `Weapon N Set 3`; nós de `<WeaponSet<n>>` só entram os do conjunto ativo;
  - `mainActiveSkill` > 1 no grupo principal: a gem medida é posta em primeiro (a build mede a primeira ativa);
  - grupos concedidos (`source` no XML: item, nó, ataque básico) vêm como o XML os guarda, e os índices deles ficam
    em `Imported::granted_groups`. O PoB os **recria** a cada cálculo (cria os que faltam num XML antigo, limita o
    nível pelo nível do personagem). Quem passar a criar skills concedidas no motor usa essa lista para não duplicar;
  - nós trocados por classe (`isSwitchable`) não têm marca no XML: valem `Build::class` e `Build::ascendancy`.
- **Avisos** (`Imported::warnings`, em português): outros Specs, ItemSets, SkillSets e ConfigSets; itens fora do
  conjunto ativo; joia em socket não alocado; notas; `<Party>`; variante de nó (`<VariantOverride>`); ascendência
  secundária; contagem de gem > 1; minion escolhido por gem (`skillMinion`); frascos ativos; grupos removidos;
  Full DPS; nível automático; `statSetIndex` de formato antigo (o PoB 0.27 o ignora). Sem aviso só o cache do
  último cálculo (`<PlayerStat>`, `<Buffs>`), o estado da interface (`<Calcs>`, `<TreeView>`, `<Import>`...) e os
  `<Placeholder>` da config, que o PoB recalcula.
- **Árvore:** o PoB abre o Spec na versão de `treeVersion`; o motor só tem a 1.0 (`calc-cli` avisa quando difere).
  `tools/import/make_real_builds.py` regrava builds antigas na 1.0 pelo próprio PoB (`oracle/builds/reais/`).
- Ferramentas: `tools/import/verify.py` (a build importada é a que o PoB carregou?), `make_real_builds.py`,
  `report.py` (placar e causas em `docs/builds-reais.md`, histórico em `tools/import/rodadas.json`).

### Defesas (parte Defesas)

`monster.json` (gerado por `tools/export_monster.py` a partir de `Data/Misc.lua` e `Modules/Data.lua` do PoB;
`GameData.monster`, opcional):

- `tables`: por nível, índice 0 = nível 1 (`MonsterData::at_level(tabela, nível)`): `accuracy`, `evasion`,
  `armour`, `damage`, `life`, `ally_life`, `ailment_threshold`.
- `misc`: os números de `data.misc` do PoB já resolvidos (`ArmourRatio`, `EvadeChanceCap`, `ehpCalcSpeedUp`, ...).
- `game`, `monster`: `data.gameConstants` e `data.monsterConstants` (stat id -> valor).
- `source`: de onde veio cada bloco.

Módulos de `calc-defence` e o que cada um escreve (nomes dos campos do PoB): `defence-inherent` (só modificadores:
base de evasion, penalidade e teto de resistência, regeneração de Mana, accuracy do inimigo), `resistances`,
`spirit-reservation` (`Spirit`, `LifeUnreserved`, `ManaUnreserved`; sem skills), `primary-defences`,
`block-avoidance`, `recovery`, `damage-taken`, `ehp`.

Convenções desta parte: o inimigo padrão é o do PoB (`enemyIsBoss` = Pinnacle, nível 82; `None`/`Boss` usam o nível
do personagem), calculado em `inherent::enemy_level` sem mexer no ator inimigo; um modificador do tipo MAX do PoB
(`GuardAbsorbLimit`, `AegisValue`, `MinimumActionSpeed`) entra como `override` e vale o maior; a penalidade de
resistência vem de `config.resistancePenalty` (padrão -60).

**Defesa 2 (2026-12-23): defesa por slot, movimento** — casos `oracle/cases/21-defesa2-*.json`

- **Base da peça por slot.** Os itens não põem mais a defesa da peça em `Armour`/`Evasion`/`EnergyShield`/`Ward`
  globais: ela chega como `Base` em `Gear:<slot>:<Armour|Evasion|EnergyShield|Ward>` (fonte `Item:<slot>`), o
  `item:GetArmourDataValue` do PoB. `primary-defences` soma cada peça com os modificadores do slot dela e depois a
  base global, como o `basePerSlot` de `calcs.defence`. Slots que contam: Helmet, Gloves, Boots, Body Armour, Weapon 2.
- **Tag `SlotName` do PoB** ("from Equipped Body Armour", "from Equipped Shield"...): o modificador é compilado com
  `when: [{"flag": "SlotName:<slot>"}]` (`slotNameList` vira `{"any": [{"flag": "SlotName:Helmet"}, ...]}`; `neg`
  vira `not`). Ninguém liga essa condição no ator: `primary-defences` a liga só durante a conta daquele slot
  (`calc_defence::slot_condition`), então fora dela o modificador não vale, como no PoB sem `cfg.slotName`.
  Quem gera statmap ou itemmap só precisa emitir essa condição; não é preciso campo novo no `Mod`.
- **Tag `ItemCondition` com `rarityCond`** ("Body Armour grants ..."): `{"flag": "<Raridade>ItemIn<slot>"}`
  (`NormalItemInBody Armour`), condição que os itens já ligam. `searchCond`/`corruptedCond` ainda não têm equivalente.
- Saídas novas: `ActionSpeedMod`, `MovementSpeedMod`, `EffectiveMovementSpeedMod` (módulo `movement`),
  `Gear:Armour`/`Evasion`/`EnergyShield`/`Ward`, `<Defesa>On<slot>`, `<Defesa>OnAllArmourItems`,
  `LowestOfArmourAndEvasionOn<slot>`.
- **Linhas da árvore com essas tags**: `gamedata/<versão>/statmap_defesa2.json` (`tools/items/build_statmap_defesa2.py`,
  lido do `ModCache.lua` do PoB), juntado ao statmap como os outros `statmap_*.json`; chave que o `statmap.json` passar
  a ter vale a dele. As linhas de item saem de `tools/items/build_itemmap.py` (`slot_tag`).
- **Tag `PercentStat` nos limiares** ("Add 12% of maximum Energy Shield to your Stun Threshold", "... 30% of Item
  Armour on Equipped Armour Items"): `Base` em `PercentStat:<StunThreshold|AilmentThreshold>:<saída>` com o percent
  no valor; `calc_defence` (`db::percent_stat`) soma `ceil(saída × percent / 100)` mod a mod, como o `EvalMod` do PoB.
  Saídas aceitas: `EnergyShield`, `Life`, `Mana`, `Armour`, `Evasion`, `ArmourOn<Helmet|Gloves|Boots|Body Armour>`.
  Outros usos de `PercentStat` continuam sem tradução (ficam em `unmodelled`).
- **`Multiplier:<X>` com condição** (módulo `conditional-multipliers`, depois de Life/Mana/Energy Shield e antes de
  `recovery`): os `Base` de `Multiplier:<X>` que têm `when` e valem são somados à saída `Multiplier:<X>`, que o `per`
  lê. Quem grava contador sem condição continua gravando a saída direto.
- **`Multiplier:AllocatedConnectedNotable`**: os itens gravam a saída com o número de notáveis alocados da lista
  `itemmap.apply_to_armour` (nós com `applyToArmour` no `tree.json` do PoB).
- **`EnemyModifier` do jogador** (`Target::Enemy`): `buffs` copia para o banco do inimigo no `setup`
  (`applyEnemyModifiers` do `CalcPerform.lua`), como modificador próprio dele. O crítico do inimigo é lido com a flag
  `Hit` (`Env::skill_flags` durante a leitura), como o `calcLib.mod(enemyDB, { flags = ModFlag.Hit }, "CritMultiplier")`.
- **Condições da skill principal** (`calc-buffs/src/combat.rs`, `doActorAttribsConditions`/`doActorMisc` do
  `CalcPerform.lua`): `AttackedRecently`, `CastSpellRecently`, `HitRecently`, `HitSpellRecently`, `Channelling`,
  `Used<Movement|Minion|Vaal>SkillRecently`, formas (`Shapeshifted`, `BearForm`, `WolfForm`, `WyvernForm`),
  `HaveCompanion` e `CompanionInPresence` (config `companionInPresence`, ligada por padrão).
- **Frascos (Defesa 3)**: `calc-items` grava o `flaskData` de cada frasco equipado como `Base` em
  `FlaskData:<slot>:<campo>` (`LifeBase`, `ManaBase`, `InstantPerc`, `Duration`, `LifeAdditional`,
  `LifeEffectNotRemoved`, `ManaEffectNotRemoved`, `ChargesMax`, `ChargesUsed`, `GainBase`, `GainInc`, `GainMod`,
  `EffectInc`). O módulo `flasks` (antes de `recovery`) põe no banco o que um frasco ligado (`activeFlask<N>`) dá:
  `<Life|Mana>Recovery` por segundo só com "effect is not removed" (`calcFlaskRecovery`), `EnergyShieldRecovery`,
  `WardRecovery` e o Guard do frasco (`GuardAbsorbRate` `Base` 100, `GuardAbsorbLimit` `Override`); escreve
  `LifeFlaskRecovery`, `<Life|Mana>Flask<N>MaxCharges` e, da aba Calcs do PoB, `FlaskEffect`, `FlaskChargeGen`,
  `<Life|Mana|Utility>FlaskChargeGen`. O módulo `flask-stats` (depois de `recovery`) escreve os números de cada
  frasco equipado, que o PoB só mostra no tooltip (`Classes/ItemsTab.lua`), com nomes do motor:
  `Flask<N>:<Life|Mana|EnergyShield><Recovered|Instant|Gradual|Duration>`, `Flask<N>:LifeAdditional`,
  `Flask<N>:EffectMod`, `ChargesUsed`, `ChargesMax`, `Uses`, `ChargeGainMod`, `ChargesGenerated`,
  `ChanceNotConsumeCharges`, `UptimeAvg`, `UptimeMin` (sem o truncamento do tooltip). Gabarito desses campos:
  `tools/defence/flask_probe.py` (texto do tooltip) e `tools/defence/gen_defesa3.py` (gera os casos `22-defesa3-*`).
- **Recoup (Defesa 3)**: `recovery` escreve `<recurso>Recoup`, `<Tipo><recurso>Recoup`,
  `PhysicalDamageMitigated<recurso>PseudoRecoup[Duration]` e aplica "Recouped as Life is also Recouped as Energy
  Shield" como o `ReplaceMod` do PoB; `ehp` escreve `<Tipo>RecoupableDamageTaken`, `Total<recurso>RecoupRecovery`,
  `Total<recurso>PseudoRecoup`, `<recurso>RecoupRecoveryMax/Avg`, `LifeLossLostOverTime`,
  `LifeBelowHalfLossLostOverTime`, `LifeLossLostMax/Avg` e `netLifeRecoupAndLossLostOverTimeMax/Avg`.
- **Ailments no próprio ator (Defesa 3)**: módulo `self-debuffs`: `DebuffExpirationRate`, `DebuffExpirationModifier`,
  `SelfBlindDuration`, `Self<Ailment>Duration`, `Self<Ailment>Effect`.
- **Marca `MainSkillState` (Defesa 3)**: `offence-main-skill` a declara em `writes`; `primary-defences` e `recovery` a
  leem. Declara a ordem que já valia por acaso (config tardia, Rage, cargas e Exposure antes das defesas, como
  `calcs.perform` antes de `calcs.defence`). `offence-main-skill` lê `MovementSpeedMod` (`movement`). `recovery` lê a
  marca `FlaskRecovery` (`flasks`). O que falta para a ordem do PoB: `docs/pendencias-por-parte.md`.

### Ataque (parte Ataque)

Crate `calc-offence`. O cálculo de dano serve para **qualquer ator** (jogador, companion, minion): a skill montada é
um valor, passado junto com o `ActorId`. Nada aqui lê `build.main` além do módulo do jogador.

```rust
// Monta a skill de um grupo de gems para o ator (primeira gem ativa habilitada + supports do grupo que servem).
// `part` = statSet (base 1). Não muda o ambiente. Sem gem ativa conhecida: `disabled` vem preenchido.
pub fn build_active_skill(env: &Env, actor: ActorId, group: &SkillGroup, part: u32) -> ActiveSkill;
// Calcula. Lê o banco do ator, a lista da skill e o inimigo; não escreve nada.
pub fn calc_skill(env: &Env, actor: ActorId, skill: &ActiveSkill) -> SkillOutput;
// SkillOutput { output: HashMap<StatId, f64>, unmodelled: Vec<(fonte, o quê)> }
impl SkillOutput { pub fn get(&self, stat: StatId) -> Option<f64>; pub fn apply(&self, env: &mut Env, actor: ActorId); }
pub fn weapon_of(env: &Env, actor: ActorId, n: u32) -> Option<WeaponData>;   // arma da mão n, dos mods `WeaponN:*`
```

Uso por outra parte (ex.: Minions com a skill de um companion):
`let s = build_active_skill(env, minion, &grupo, 1); calc_skill(env, minion, &s).apply(env, minion);`
ou ler `SkillOutput::output` e gravar com outro nome. O gem do grupo pode ser o nome da gem (`"Spark"`) ou o id do
efeito no PoB (`"SparkPlayer"`).

`ActiveSkill` (campos públicos, quem chama pode ajustar antes de calcular): `id`, `name`, `level`, `quality`, `part`,
`types` (`skillTypes` do PoB, com os que os supports acrescentam), `flags` (`skillFlags` do PoB: `attack`, `spell`,
`hit`, `melee`, `projectile`, `area`, `weapon1Attack`...), `cfg_flags` / `weapon1_flags` / `weapon2_flags` (as
`ModFlag` de `skillCfg`, `weapon1Cfg` e `weapon2Cfg`), `keywords` (`KeywordFlag`), `mods` (a `skillModList` do PoB,
sem o banco do ator), `data` (`skillData` numérico pela chave do PoB), `cast_time`, `crit_chance`,
`base_multiplier`, `attack_speed_multiplier`, `attack_time`, `additional_attack_time`, `cooldown`, `stored_uses`,
`cost`, `supports`, `rejected`, `weapon1`, `weapon2` (`WeaponData`), `disabled`, `custom_logic`, `unmodelled`.

O que o ator precisa ter para a skill sair certa:

- **Arma**: os modificadores `Base` `WeaponN:*` da seção Itens e o tipo da arma como condição do ator
  `WeaponNType:<tipo do PoB>` (também aceito como modificador `flag` com esse nome, para pôr por `build.mods`).
  Sem arma na mão 1, o **jogador** usa o `unarmedWeaponData` do PoB (`itemmap.json`, `unarmed`); um minion sem
  `WeaponN:*` precisa que quem o monta preencha `ActiveSkill::weapon1` (`WeaponData { kind, min, max, crit_chance,
  attack_rate, range }`, vetores na ordem `DMG` = Physical, Lightning, Cold, Fire, Chaos), senão o ataque sai
  `disabled`.
- **Modificadores do ator**: `Accuracy`, `CritMultiplier` (base 100 no jogador), `CritChanceCap` e o resto com os
  nomes do PoB. O módulo `offence-inherent` põe no **jogador** a accuracy por nível, o bônus de crítico e o teto; a
  accuracy por Dexterity entra no `run` do módulo `offence-main-skill`. Para um minion, quem o monta põe os
  equivalentes (accuracy da tabela de monstros, etc.).
- **Condições do passe** (`skillCond` do PoB) entram como condições só durante o cálculo: `MainHandAttack`,
  `OffHandAttack`, `CriticalStrike`.
- `per` com `Multiplier:<var>` lê a **saída** do ator (`Multiplier:RemovablePowerCharge`): quem tem o contador grava.

Consulta: durante `calc_skill` as flags, palavras-chave e tipos são os da skill (`Cond::ModFlag`, `Cond::Keyword`,
`Cond::SkillType`), não os de `Env`. O módulo do jogador só copia `skill_types` da skill principal para o `Env`;
`skill_flags` e `skill_keywords` do `Env` ficam vazios (fora do cálculo de uma skill nenhuma flag vale, como no PoB
sem `cfg`). O produto dos `more` é arredondado a 2 casas por nome, na lista da skill e no banco do ator.

Inimigo (módulo `offence-inherent`, no `setup`): `Base` em `FireResist`/`ColdResist`/`LightningResist`/`ChaosResist`
(config `enemy<Tipo>Resist`, senão 0 / 30 / 50 pelos presets None / Boss / Pinnacle-Uber), `Armour` e `Evasion`
(config `enemyArmour`/`enemyEvasion`, senão a tabela de monstros no nível do inimigo, vezes a média de
`data.bossStats` em Pinnacle/Uber), `PhysicalDamageReduction`, `BlockChance`, e `DamageTaken` more -70 no Uber. O
nível do inimigo segue a regra da parte Defesas.

`skillstatmap.json` (gerado por `tools/offence/export_skillstatmap.py`; `GameData::skillstatmap`):

- `stats`: o `Data/SkillStatMap.lua` do PoB, stat do jogo -> `{"mods": [PobMod], "div"?, "mult"?, "extra"?}`, no mesmo
  formato do `stat_map` de `skills.json`. Vale quando o statSet e a skill não traduzem o stat. `extra.value` = valor
  fixo, `extra.base` = somado ao valor, `extra.skillFlag` = flag de skill que o stat liga.
- `boss_stats`: `data.bossStats` do PoB (médias de armadura e evasão dos chefes, em %).
- `weapon_types`, `unarmed`: cópia do que a parte Itens já lê em `itemmap.json` (o motor usa a de `itemmap.json`).

Campos escritos (nomes do PoB): `ManaCost`, `LifeCost`, `Cooldown`, `Speed`, `Time`, `HitChance`,
`AccuracyHitChance`, `PreEffectiveCritChance`, `CritChance`, `CritMultiplier`, `DpsMultiplier`, `AverageDamage`,
`TotalDPS`; e, quando a skill não é ataque (um passe só, como no PoB): `Accuracy`, `CritEffect`, `AverageHit`,
`<Tipo>MinBase`/`MaxBase`, `<Tipo>Min`/`Max`, `<Tipo>HitAverage`, `<Tipo>CritMin`/`CritMax`/`CritAverage`,
`<Tipo>EffMult`. Em ataque o PoB guarda esses por mão (`MainHand`/`OffHand`), e o motor não os escreve.
Estado e limites no relatório da parte e nos casos `oracle/cases/40-ataque-*.json`.

#### Ataque 2 (2026-12-23)

- `skillstatmap.json` ganhou a seção `config`: cada opção de `Modules/ConfigOptions.lua` com `type`, `default`,
  `placeholder` e os mods que o `apply` dela cria (`mods`, ou `values` por escolha em opção `list`; `a`/`b`/`cap`/
  `floor` = valor em função do número; `only`/`from` = só naquele valor; `target: "enemy"`; `opaque` = lê dados do
  PoB ou a build e não é aplicada). Gerada por `tools/offence/export_skillstatmap.py`. `calc-offence/src/config.rs`
  aplica em duas passadas (`setup` de `offence-inherent`; `run` de `offence-main-skill` para o que depende de outra
  condição ou de Life) e guarda o plano convertido por (dados, config da build).
- `calc_skill` escreve também: custo dos 17 recursos do PoB (`<Recurso>Cost`, `<Recurso>HasCost`, `ManaCostRaw`,
  `<Recurso>PerSecondCost`), selos (`SealCooldown`, `SealMax`, `TimeMaxSeals`), `PreBifurcateCritChance`,
  `CritBifurcates`; skill desligada escreve só `CombinedDPS = 0`, como o PoB.
- `offence-inherent` escreve `PresenceRadius`, `PresenceRadiusMetres`, `PresenceMod` e a condição `EnemyInPresence`;
  `offence-main-skill` escreve Rage (`Rage`, `RageEffect`, `MaximumRage`, `Multiplier:Rage`, `Multiplier:RageEffect`),
  aplica a maior Exposure por elemento no inimigo (`exposure.rs`) e liga `Burning` em quem tem `Ignited`.
- Ordem dos módulos: `offence-main-skill` roda antes de `primary-defences`, e Shield Wall lê `ArmourOnWeapon 2`. O
  módulo escreve `{Armour,Evasion,EnergyShield}OnWeapon 2` a partir de `Gear:Weapon 2:<nome>` quando a saída ainda
  não tem o valor. Se a Defesa mudar a conta desse campo, mudar lá também (`setup.rs`, `MainSkill::run`).
- `preDamageFunc`: registro id da skill -> função em `calc-offence/src/predamage.rs`. Skill com lógica própria fora
  do registro continua sem dano escrito, com aviso.
- Casos: `oracle/cases/42-ataque2-*.json`, gerados por `tools/offence/make_ataque2_cases.py`.

#### Estados do alvo (2026-12-24)

`exposure::debuffs`, uma vez no inimigo: Fully Broken Armour, Intimidated, Unnerved, Debilitated, Crushed e Maimed valem
para o jogador e para os minions, inclusive numa build em que só o companion bate. Gabarito: `54-estados-do-alvo.json`.

- **Diferença de propósito para o PoB 0.27.0**: ele soma os 25% da armadura quebrada duas vezes no dano do minion (o
  trecho roda no jogador e no minion, no mesmo inimigo). O motor soma uma vez, como o texto do jogo. Prova:
  `calc-engine/tests/alvo.rs`; os casos de minion com a armadura quebrada ficam fora do gabarito.
- **Sundered Armour** (Sunder) não existe no PoB. Chave própria do motor na config: `conditionEnemyArmourSundered`, mais
  25% somados aos da quebra, só com a armadura quebrada. Fonte: texto do jogo 1.0.
- O teto de 30% / 50% a menos de Exposure em Rare / Unique (texto do jogo) não está no PoB nem aqui.

#### PreDamage (2026-12-24)

- Registro de `preDamageFunc` em `calc-offence/src/predamage.rs`: 14 das 18 skills do PoB 0.27.0 (não há outro tipo de
  função de skill nele; `python tools/predamage/list_funcs.py` lista e confere). Fora, com o motivo no arquivo: Plasma
  Blast, Dark Consequences, Enemy Explode, Minion Instability. A função pode escrever em `skillData` e pôr
  modificadores na lista da skill (cópia da skill; quem chamou não vê).
- Estágios (`Modules/CalcActiveSkill.lua`): toda skill com `Multiplier:<Skill>MaxStages` ganha em `calc_skill`
  `Multiplier:<Skill>Stage` e `Multiplier:<Skill>StageAfterFirst`. A contagem é 1 (padrão do PoB): `skillStageCount`
  do XML não existe na `Build` e o importador não o lê; com limite acima de 1 sai aviso em `unmodelled`.
- `AverageBurstHits` e `AverageBurstDamage`: só quando a skill tem `skillData.averageBurstHits` (Flicker Strike,
  Eviscerate, Perforate, Infernal Step). `HitSpeed` de ataque com `hitTimeMultiplier` segue a conta que o PoB refaz
  depois de juntar as mãos (recarga da saída global, teto do tick do servidor).
- Custo como saída durante o dano (`predamage_cost.rs`): depois de `cost::write`, as consultas de `calc_skill` veem a
  saída do ator mais o custo da skill, como no PoB. `statList` de limiar vira a saída `StatSum:<a>+<b>` (a soma);
  hoje só `StatSum:LifeCost+LifePerSecondCost`, citada por `gamedata/<versão>/statmap_custo.json`
  (`tools/predamage/build_statmap_custo.py`: "Spell Damage with Spells that cost Life" da árvore). As linhas de item
  com a mesma tag ("more Spell Damage with Spells that cost Life", "Spells which cost Life Gain ... as Extra") seguem
  fora: o `itemmap.json` não as traduz.
- Casos: `oracle/cases/42-ataque3-predamage.json` (`tools/predamage/make_cases.py`) e
  `44-infernalist-custo-vida.json`. Ferramentas: `tools/predamage/compare.py` (PoB x motor em todos os escalares de um
  caso), `xmlprobe.py` (o mesmo para um XML), `engine_case.py`, `parity_base.py` (parity só em alguns arquivos).

Acréscimos da parte Ataque 3 (2026-12-24):

- **Campos por mão** (`crates/calc-offence/src/hands.rs`): em ataque, cada passe escreve na saída do ator
  `MainHand.<campo>` e `OffHand.<campo>` (as tabelas `output.MainHand` / `output.OffHand` do PoB, CalcOffence.lua):
  `Accuracy`, `AccuracyHitChance`, `HitChance`, `Speed`, `Time`, `PreEffectiveCritChance`, `PreBifurcateCritChance`,
  `CritChance`, `CritMultiplier`, `CritEffect`, `DpsMultiplier`, `AverageHit`, `AverageDamage`, `TotalDPS`, `TotalMin`,
  `TotalMax` e, por tipo de dano, `MinBase`, `MaxBase`, `Min`, `Max`, `HitAverage`, `CritMin`, `CritMax`,
  `CritAverage`, `EffMult`, `StoredHitMin/Max`, `StoredCritMin/Max`. Os campos de ailment e de leech por mão não saem.
  No passe: `attackTime` da skill só troca a velocidade da mão secundária; `WeaponBaseCritChance` (OVERRIDE) troca o
  crítico de base da arma (menos desarmado); `Condition:OffHandAccuracyIsMainHandAccuracy` copia a accuracy.
- **Full DPS** (`fulldps.rs`, `calcs.calcFullDPS` de Calcs.lua): `Build::full_dps = [{group, count, part?}]` são os
  grupos `includeInFullDPS` (o importador lê `includeInFullDPS` e `groupCount` do XML). `calc_engine::calculate` refaz
  o cálculo com cada grupo como principal e escreve `FullDPS` e `FullDotDPS` no jogador (lista vazia: 0, como no PoB).
  Um grupo que o motor não soma (várias skills ativas no grupo, skill de minion) deixa os dois campos sem valor, com
  aviso `Full DPS` em `unmodelled`. `calc_offence::full_dps(&env, |build| ...)` devolve também a lista de parcelas.
- **Nível de gem dado por support**: `calc_offence::build_main_skill(env, ator, grupo, parte)` monta a skill com os
  `SupportedGemProperty` dos supports aceitos (tags `GemTag` e `MultiplierThreshold` de `SupportCount`) somados ao
  nível e à qualidade da gem, e preenche `ActiveSkill::gem_level` (`output.GemLevel`). `build_active_skill` **não**
  soma (Buffs e Minions somam por conta própria e remontam): quem quiser a skill principal como o módulo
  `offence-main-skill` a calcula usa `build_main_skill`.
  A montagem aplica antes o `addBestSupport` do PoB (CalcSetup.lua): do mesmo support fica a cópia de maior nível, e
  de dois da mesma `gemFamily` fica o último do grupo. Em gem com dois efeitos ativos (munição e tiro, invocação e
  comando) o support que apoia qualquer um deles conta para o nível da gem.
- **Shock e Chill do inimigo** (`exposure::ailments`, CalcPerform.lua): saídas `CurrentShock`, `MaximumShock`,
  `CurrentChill`, `MaximumChill`, `ShockStackCount`; o Shock entra no inimigo como `DamageTaken` INC e o Chill como
  `ActionSpeed` INC negativo, antes do cálculo da skill. O jogador tem de base `ShockBase` 20 / `ChillBase` 30 (com o
  inimigo Shocked / Chilled) e `ShockStacksMax` / `ChillStacksMax` 1.
- **Tabela de montagens** (`skill.rs`): `build_active_skill*` guarda a skill montada por (dados, grupo, parte, armas,
  `UsingShield`, nível do ator, `enemyDistance`, tipos de quem invoca) e confere os bônus `GemProperty:` pedidos antes
  de reaproveitar. `CALC_NO_SKILL_CACHE=1` desliga. Quem acrescentar à montagem uma leitura nova do ambiente tem de
  pôr essa leitura na chave.
- Casos: `oracle/cases/46-ataque3-*.json` (`tools/offence/make_ataque3_cases.py`; `tools/offence/ataque3.py` mede no
  PoB as tabelas por mão e o Full DPS, que o `parity.py` não lê: esses campos vão em `esperado`).

### Ailments (parte Ailments)

Porta de `Modules/CalcOffence.lua` (`calcs.offence`: "Calculate ailments and debuffs", `calcDamagingAilmentOutputs`,
"Calculate damage over time", "Calculate combined DPS") e de `Modules/CalcPerform.lua` (`doActorCharges`), no mesmo
`calc_skill` da parte Ataque (`crates/calc-offence/src/ailment.rs`, `charges.rs`). Vale para qualquer ator.

- **Skill sem hit** (Contagion, Tornado): `calc_skill` não volta mais cedo; roda o passe com o dano do hit em zero e
  escreve `Speed`, `TotalDPS` = 0 e os campos de DoT.
- **Campos escritos** (nomes do PoB): `EnemyAilmentThreshold`, `DurationMod`, `Duration`; por ailment com dano
  (`Bleed`, `Poison`, `Ignite`): `<A>Chance`, `<A>ChancePerHit`, `<A>Duration`, `<A>DPS`, `<A>Damage`,
  `<A>StackPotential`, `<A>StackPotentialPercent`, `<A>RollAverage`, `<A>MagnitudeEffect`, `<A>EffMult`,
  `<A>UnmitigatedDamage`, `<A>StacksMax`, `Total<A>DPS` (quando acumula), `PoisonDPSUnmitigated`, `With<A>DPS`;
  sem dano: `IgniteChanceOnHit`/`OnCrit`, `ShockChanceOnHit`/`OnCrit`, `ShockChance`, `ShockDuration`,
  `ShockEffectMod`, `ChillChance`, `ChillDuration`, `ChillEffectMod`, `chillMinimumThreshold`, `FreezeDurationMod`,
  `<A>BuildupAvg` (`Freeze`, `Electrocute`, `HeavyStun`, `Pin`), `EnemyStunThresholdMod`, `EnemyStunDuration`;
  DoT da skill: `<Tipo>Dot`, `<Tipo>DotEffMult`, `TotalDotInstance`, `TotalDot`, `WithDotDPS`; totais: `TotalDotDPS`,
  `CombinedAvg`, `CullPercent`, `CullMultiplier`, `CullingDPS`, `ReservationDpsMultiplier`, `ReservationDPS`,
  `CombinedDPS`. Em ataque os campos que o PoB junta das mãos (`combineStat`) saem juntos; os que ele deixa só em
  `MainHand`/`OffHand` (`<A><Tipo>Min`/`Max`, `<A>ChanceOnHit`/`OnCrit`) só saem quando a skill não é ataque.
- **Inerentes** (módulo `offence-inherent`): `PhysicalHeavyStunBuildup` e `EnemyHeavyStunBuildup` (melee) das
  constantes do personagem, `ColdCannotHeavyStun`, Bleed em dobro contra inimigo `Moving`/`BleedAggravated`; no
  inimigo, pelo `enemyIsBoss`: condições `Unique`, `RareOrUnique`, `PinnacleBoss` e `PoiseThreshold` MORE (500 e
  213 no Boss, 500 e 838 no Pinnacle/Uber); `conditionEnemyRareOrUnique` liga `RareOrUnique`.
- **Config lida**: `ailmentMode` (`AVERAGE` padrão, `CRIT`), `usePowerCharges`/`useFrenzyCharges`/
  `useEnduranceCharges` (booleano) e `overridePowerCharges`/`overrideFrenzyCharges`/`overrideEnduranceCharges`.
- **Cargas** (módulo `offence-charges`, depois de `offence-inherent`; `apply_charges` é pública): no `setup` põe
  `ChargeDuration` 15 e `<X>ChargesMax` das constantes do personagem; grava na saída `<X>Charges`, `<X>ChargesMin`,
  `<X>ChargesMax`, `<X>ChargesDuration`, `Removable<X>Charges`, `TotalCharges`, `RemovableTotalCharges` e os
  multiplicadores `Multiplier:<X>Charge`, `Multiplier:Removable<X>Charge`, `Multiplier:PowerChargeMax`,
  `Multiplier:TotalCharges`, `Multiplier:RemovableTotalCharges` (lidos por `per`). `offence-main-skill` refaz a
  conta com o `cfg` da skill antes de `calc_skill`. Um módulo que rode antes disso e leia `Multiplier:<X>Charge` vê
  o valor do `setup` (máximos de base, sem árvore nem itens).
- **Fora** (vai para `unmodelled` quando a skill toca): Decay, veneno de nuvem de gás e necrótico, skills `fakeHit`
  (Flame Wall, solo em chamas: continuam sem dano), Impale, durações secundária e terciária, `preDotFunc`,
  `dotIsHeraldOfAsh`, campos por mão, cargas que não são Power/Frenzy/Endurance e as trocas de carga (Absorption,
  Affliction, Brutal). Casos em `oracle/cases/41-ailments-*.json`, gerados por
  `tools/offence/make_ailment_cases.py`; `tools/offence/ailprobe.py` mede várias builds no PoB de uma vez.

### Buffs (parte Buffs)

Crate `calc-buffs`, um módulo (`buffs`), registrado por último: tudo acontece no `setup`, depois dos itens, para os
modificadores de buff estarem no banco quando os outros módulos rodam.

- **Skill concedida** (ponto único): modificador `Base` no ator com o stat `ExtraSkill:<nome ou id do efeito>`, valor =
  nível pedido, `source` = quem concede (`Item:<slot>`). Itens gera um por linha "Grants Skill: [Level N] X"
  (`calc-items/src/build.rs`, `granted_skill`). Nós alocados com a linha "Grants Skill: X" são lidos direto de
  `passives.json` (`source` `Tree:<id>`). `calc_buffs::active_skills(env, actor)` devolve todas as skills montadas
  (`Built`: a `ActiveSkill` da parte Ataque mais slot, fonte e posição).
- **Reserva**: modificadores `Base` no jogador `Reserved:<Life|Mana|Spirit><Base|Percent>` (um por skill, `source`
  `Skill:<id>`) e a flag `ReservationModelled`. O módulo `spirit-reservation` da parte Defesas soma e escreve
  `<Pool>Reserved`, `<Pool>Unreserved`, `<Pool>ReservedPercent` e `<Pool>UnreservedPercent`
  (reservado = base + ceil(máximo × percent / 100)).
- **Buffs e auras**: modificadores comuns no jogador, `source` `Skill:<id>`; os que valem para aliados entram também
  com `target: minion`. Condições `AffectedBy<Nome>`, `AffectedByAura`, `AffectedByHerald`; saídas
  `Multiplier:BuffOnSelf`, `Multiplier:Herald`, `Multiplier:AuraAffectingSelf`.
- **Debuffs, curses e marks**: modificadores no inimigo; condições `Cursed`/`Marked` no inimigo; saídas
  `EnemyCurseLimit`, `EnemyMarkLimit`, `Multiplier:CurseOnEnemy`. O inimigo ganha `CurseEffectOnSelf` −50% more quando
  `config.enemyIsBoss` não é `"None"`.
- Config lida: `bannerPlanted` (condição `BannerPlanted`), `windDancerStacks` (`Multiplier:WindDancerStacks`),
  `enemyDistance`.
- Fora (vai para `unmodelled` ou não é escrito): efeitos `Guard`, `Warcry` e `Link`; mods de buff com a tag
  `PercentStat` (custo extra do Archmage e do Pyromantic Pact); `ExtraAuraEffect`; reserva de Companion/Spectre;
  contagem de `MultipleReservation`; efeito de buff próprio do minion (`BuffEffectOnSelf` do minion); buffs que a
  skill de um minion dá; nível de gem dado por support na skill principal (a montagem dela é da parte Ataque).
- **Buffs 2** (quarta leva; `effects.rs` e `after.rs`). O efeito `Warcry` saiu da lista de fora: no `setup` o
  jogador ganha `Num<Warcry>Empowers`, `Multiplier:EmpoweringWarcryCount`, `InfernalExtraFireDamage`, a condição
  `AffectedBy<Warcry>` e as saídas `WarcryPower` e `Multiplier:WarcryPower` (20 de `WarcryPower` de base quando
  `config.enemyIsBoss` não é `"None"`); `MaximumValour` 50 e `Multiplier:BannerValour` com o banner plantado; Blind
  (`Accuracy` e `Evasion` MORE em quem está `Blinded`, saída `BlindEffectMod`); Arcane Surge (`ManaRegen` ou
  `LifeRegen` MORE, `Speed` INC de cast, `Damage` MORE de spell) com a flag `ArcaneSurgeModelled`, que a parte
  Defesas lê para não avisar. Um segundo módulo, `buffs-after-skill` (lê `Speed`, roda depois de
  `offence-main-skill`), escreve `<Warcry>Duration`/`Cooldown`/`CastTime`, `InfernalEmpoweredCount`,
  `InfernalCryUptimeRatio`, `GlobalWarcryUptimeRatio`, `ExertedAttack*`, os `*WarcryEffect` e a regeneração de Rage
  (`RageRegen`, `RageRegenInc`, `RageDegen`, `RageRecovery`, `RageRegenRecovery`, `RageRegenPercent`). Quando o
  warcry muda o dano (`DamageGainAsFire` do Infernal Cry, `Damage` INC dos ataques Empowered) o módulo põe os
  modificadores na lista da skill principal e chama `calc_skill(...).apply` de novo: os campos de dano do jogador
  são reescritos nesse passo.
- Casos: `oracle/cases/45-buffs-*.json`, gerados por `tools/buffs/make_cases.py`; `tools/buffs/run_case.py <nome>`
  mostra a saída do motor de um caso.

### Minions (parte Minions)

Crate `calc-minion`. Portas: `initMinionModDB` e `doActorAttribsConditions` (`Modules/CalcPerform.lua`), o trecho
"Create minion" e `createMinionSkills` (`Modules/CalcActiveSkill.lua`), `doActorLifeManaSpirit`
(`Modules/CalcDefence.lua`). O Squire não vem do PoB: regras e fontes em `calc/docs/squire.md`.

**Acréscimos em `calc-core`**

- `GameData::load` e `from_json_parts` juntam ao statmap todo `gamedata/<versão>/statmap_*.json` (em ordem de nome;
  só chaves que `statmap.json` não tem). `statmap.json` não é reescrito por ninguém além do dono.
- `Companion.level` e `Companion.quality` (`#[serde(default)]`): nível e qualidade da gem que invoca.

**`statmap_minion.json`** (gerado por `tools/minion/build_statmap.py`; relatório em `tools/minion/report.json`): mesmo
formato do statmap. Linhas "Companions ..." da árvore (`target: minion` + `when: [{"flag":
"SummonSkillType:CreatesCompanion"}]`), stats de skill que são `MinionModifier` no PoB e os limites de quantidade
(`tools/minion/manual.json` guarda os feitos à mão).

**Ator minion**: `ActorKind::Minion`, `parent` = jogador, `count` = quantidade. Um por build: o da skill principal
(`build.main`) quando ela invoca, e um por entrada de `build.companions` com equipamento (Squire).

- Condições no ator: `SummonSkillType:<tipo>` para cada tipo da skill que invoca (é o que faz uma linha de Companion
  valer só para Companion); `MinionType:<id de minions.json>` no minion comum; `MinionBaseUnknown`,
  `MinionLifeUnknown`, `MinionManaUnknown` quando a base do monstro não está nos dados.
- Mods do dono com `target: minion` são copiados no `run` (módulo `minion-ready`, que escreve `MinionReady`): quem põe
  mods para minions pode fazê-lo em qualquer `setup`. Todo módulo que roda em minion lê `MinionReady`.
- Módulos: `minion-summon` (setup), `minion-ready`, `minion-pools` (`Str`, `Dex`, `Int`, `Life`, `Mana`,
  `Toughness`), `minion:resistances` e `minion:primary-defences` (os módulos da parte Defesas rodando no minion),
  `minion-offence` (dano, pela API da parte Ataque: a primeira skill de `skill_list` com a arma do monstro, ou o
  primeiro grupo de skill do companion), `minion-pack`.
- Saídas por minion com os nomes do PoB (`Life`, `EnergyShield`, `Armour`, `Evasion`, resistências, `TotalDPS`...).
  Do bando, separadas: `PackCount`, `PackTotalLife`, `PackTotalDPS`. Outras: `Level`, `StrFromOwner`,
  `DexFromOwner`; no Squire `AttributesFromGemLevel`, `{Str,Dex,Int}FromSocketedGems`, `{Str,Dex,Int}FromItems`,
  `Toughness`, `Multiplier:SquireSkillsUsedRecently`.
- Config do Squire: `squireBaseStr/Dex/Int`, `squireBaseLife`, `squireBaseMana`, `squireBaseArmour`,
  `squireBaseEvasion` (base do monstro, fora dos dados: sem o parâmetro o campo não é escrito ou o atributo conta 0,
  sempre com aviso), `squireSkillsUsedRecently`, `squireSupportGemsGiveAttributes`.
- `unmodelled` do Squire tem a fonte começando por `Squire:`.
- Minions 3 (2026-12-24): `squireSupportGemsGiveAttributes` passou a valer verdadeiro sem a config (`docs/squire.md`,
  "Medições do autor no jogo"). Módulo novo `minion-owner` (roda no jogador): escreve `MinionRevivalSpeed` na saída do
  jogador quando a skill principal invoca. Do bando há também `PackCombinedDPS`. Os módulos da parte Defesas que rodam
  no minion (`minion:<nome>`) são agora `resistances`, `spirit-reservation`, `primary-defences`, `block-avoidance`,
  `conditional-multipliers`, `recovery`, `self-debuffs`, `movement`, `damage-taken` e `ehp`. O `CombinedDPS` do minion
  segue o `skillData.showAverage` do PoB por skill; no Squire é sempre por segundo (`docs/squire.md`, 4.1). O minion
  comum recebe as condições "recently" da skill escolhida dele (`HitRecently`, `AttackedRecently`...), o ganho de
  Unholy Might, e os supports do grupo que invoca passam por `addBestSupport` (mesmo efeito e mesma `gemFamily`).
- Pontos de ligação com Itens e Ataque: só `crates/calc-minion/src/hooks.rs`.

**Acréscimos da parte Minions 2 (2026-12-23)**

- `Build` (em `calc-core`, todos `#[serde(default)]`): `minions: [MinionChoice {group, gem, minion?, skill?, count?}]`
  (a escolha que o PoB guarda por gem: `skillMinion`, `skillMinionSkill`, `count`; `group` e `gem` em base 1,
  `gem` entre as gems ligadas do grupo), `spectres: [id]` e `beasts: [id]` (`<Spectre id>` e `<BeastCompanion id>` do
  XML: a lista de escolha das gems "Spectre: {0}" e "Companion: {0}"). `Build::minion_choice(group, gem)`. O
  importador (`calc-import`) preenche os três; no lado do PoB, `tools/minion/pob_minion.py` os escreve no XML
  (chamado por `oracle/parity.py`).
- `calc_offence::build_active_skill_for(env, actor, group, part, summon_types)`: com `Some(tipos)`, os supports são
  aceitos pelos tipos da skill que invoca e não aplicam `addFlags` (`createMinionSkills`). `build_active_skill` é o
  mesmo com `None`.
- `calc-buffs`: `Group.index` e `Built.group` (índice do grupo em `Build::skills`, base 1; 0 = concedida). A reserva
  de "Companion: {0}" (% = `companion_reservation` do monstro) e "Spectre: {0}" (fixa = `spectre_reservation`) usa a
  escolha da build; `MultipleReservation` multiplica por `count − MinionFreeSpiritCount`. Auras e buffs do dono no
  minion somam `BuffEffectOnSelf`/`AuraEffectOnSelf` do minion (`minion_effect_on_self`).
- `calc-items`: saídas `Multiplier:IdolsInEquipment` e `Multiplier:NonIdolAugmentsInEquipment` (só runas nomeadas com
  `Rune:` no item).
- Todas as skills do minion são calculadas: `SkillCount`, `MainSkillIndex` (a de `MinionChoice.skill`, padrão 1; os
  campos do ator são os dela) e `Skill<n>:<campo>` para cada uma (`TotalDPS`, `AverageDamage`, `AverageHit`, `Speed`,
  `CritChance`, `CritMultiplier`, `HitChance`, `Cooldown`, `BleedDPS`, `IgniteDPS`, `PoisonDPS`, `TotalDot`,
  `TotalDotDPS`, `CombinedDPS`). No Squire, uma por grupo de gems que ele pode usar.
- Quantidade: `ActiveMinionLimit` na saída do **jogador** (fórmula de `CalcOffence.lua`); `Actor::count` e
  `PackCount` saem dela, ou das cópias da gem (`count`) em skill `MultipleReservation`.
- Contador do dono num mod de minion: `per.stat` com o prefixo `Owner:` (`Owner:Multiplier:IdolsInEquipment`,
  `Owner:Dex`); `minion-ready` copia o valor da saída do dono para a do minion. Sem o valor no dono, a linha vale 0
  e fica em `unmodelled`.
- Squire: saídas `SquireDifferentSkills`, `SpellDamageAppliesToAttacks`, `SpellDamageModsCopiedToAttacks`, `Rage`,
  `MaximumRage`, `InfernalCryGainAsFire`, `InfernalCryUptimeRatio`; config `squireRage`, `squireInfernalCryUptime`,
  `squireSturdyAlly`. "Iron Will"/"Iron Grip" no Squire valem pelo texto do jogo (trocados em relação ao
  `ModParser.lua` do PoB; `docs/squire.md`, 5.2). Conferência com o jogo: `tools/minion/squire_check.py`.
- Casos: `oracle/cases/51-minion2-pob.json` (gerado por `tools/minion/make_cases2.py`).

Notas da parte Ataque para quem escreve casos:

- `main.part` > 1 **não chega ao PoB** pelo `parity.py` (o bridge ignora `skillPart` em `select`; só `Lab.select_part`,
  que fixa o statSet no XML, funciona). Caso com statSet 2+ leva os campos em `esperado`, medidos com
  `python calc/tools/offence/probe.py '<json>'` (usa `select_part`).
- Nome de gem repetido no PoB: `"Spark"` no laboratório vira a gem do unique Earthbound (Triggered). Os números de dano
  são os mesmos, mas supports que excluem `Triggered` não entram no PoB.
- A tag `DistanceRamp` do PoB (Close Combat, Longshot) é resolvida na montagem da skill com `config.enemyDistance`
  (padrão 20, o placeholder do PoB). Não fazem parte da saída: totems, traps, minas (`CombinedDPS`, ailments e DoT: ver "Ailments"),
  skills Triggered/Channel, as 20 skills com `preDamageFunc` (só o custo sai) e buffs de skill (`GlobalEffect`).

### Regras do jogo que o PoB 0.27.0 não calcula (2026-12-24)

Casos em `oracle/cases/53-regras-fora-do-pob.json`; o PoB recebe a linha equivalente em `customMods`.

- **Enduring Legacy:** os banners do grupo dão a aura sem `bannerPlanted`, com `enduring_legacy_aura_effect_+%_final`.
- **Holyflame Link:** com `linkedToMinion`, o primeiro minion ganha Fire em ataques (nível final da gem + 2% da Life do
  jogador). Buffs escreve `LinkFireMin`, `LinkFireMax`, `LinkFireLifePercent` no jogador; Minions aplica. O "less Damage
  taken" do minion segue em `unmodelled`.
- **Linhas de item:** `tools/items/manual.json` entra no `itemmap.json` só onde o PoB não lê a linha.
