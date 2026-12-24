# Summon Squire: o que os dados dizem, o que o motor calcula e o que falta medir

Data: 2026-12-23 (revisto no mesmo dia pela parte Minions 2). Versão do jogo: 1.0 (dados do PoB 0.27.0 e do RePoE 1.0 já extraídos na máquina).
Dono: parte Minions (`crates/calc-minion/src/squire.rs`).

O Path of Building 0.27.0 **não calcula** o Squire: não guarda o equipamento nem as skills dele, e o XML exportado
(`oracle/builds/squire.xml`) não tem nada do Squire. Por isso o PoB não serve de gabarito aqui. Cada regra abaixo diz
de onde veio e em que estado está:

- **dado**: está escrito nos dados do jogo (id do stat, valor, texto).
- **hipótese**: leitura nossa de um texto, ou modelo do PoB para uma linha cujo texto do jogo não está nos dados.
- **[pendente de teste no jogo]**: sem fonte; o motor não inventa o número.

Texto do jogo em inglês, como aparece no cliente.

## Os 3 testes que mais destravam

Hoje o dano do Squire sai do motor sem gabarito nenhum. Estes três testes, nesta ordem, dão a base que falta, confirmam
a peça que mais pesa e dão o primeiro número de dano para comparar. Cada um diz onde o número entra e qual campo do
motor conferir. O script faz a conta e roda o motor no caso real:

```
python calc/tools/minion/squire_check.py --nu-str S --nu-dex D --nu-int I --nu-nivel-gem N
python calc/tools/minion/squire_check.py --str-sem-sturdy A --str-com-sturdy B --str-jogador J
python calc/tools/minion/squire_check.py --sunder MIN-MAX [--sunder MIN-MAX ...] --sunder-skills 1 --sunder-rage 0 --sunder-infernal 0
```

Os três blocos podem ir na mesma linha. Com `--gravar` os parâmetros medidos vão para
`oracle/builds/squire-config.json`, e `python calc/tools/minion/make_squire_case.py` os leva para o `build.config` do
caso real.

1. **Atributos de base.** Tirar todos os itens e todas as gems do Squire. Anotar Str, Dex e Int do painel dele e o
   nível da gem Summon Squire.
   - Entra em: `build.config.squireBaseStr`, `squireBaseDex`, `squireBaseInt` = painel − atributos do nível da gem
     (6 por nível; o script lê o valor em `skills.json`).
   - Conferir: `minion.Str`, `minion.Dex`, `minion.Int` do caso real contra o painel do Squire vestido
     (`--painel-str`, `--painel-dex`, `--painel-int`). Sem a base, o motor conta 0: hoje `minion.Str` = 1162.
2. **Sturdy Ally** (nó 8791, "Companions gain your Strength"). Anotar o Strength do painel do Squire sem o nó e com o
   nó, e o seu Strength com o nó.
   - Entra em: nada, se o ganho for o seu Strength (a hipótese do motor). Se o Strength do Squire não mudar,
     `build.config.squireSturdyAlly: false` (o script escreve).
   - Conferir: `minion.StrFromOwner` (previsto 637) contra o ganho medido, e `Str` do jogador contra o seu painel.
     É a peça que mais pesa: sem ela o Strength cai de 1162 para 525 e o `minion.TotalDPS` de 119819 para 44172.
3. **Dano da Sunder na dica do Squire.** Com o gear do caso real, ler a faixa de dano (mín–máx) de cada linha da dica
   da Sunder do Squire, e anotar o estado na leitura: quantas skills diferentes ele usou nos 8 s antes, quanta Rage
   tinha, se o golpe estava fortalecido pelo Infernal Cry.
   - Entra em: `build.config.squireSkillsUsedRecently`, `squireRage` e `squireInfernalCryUptime` recebem o estado da
     leitura (`--sunder-skills`, `--sunder-rage`, `--sunder-infernal`). A faixa medida não é parâmetro: é o gabarito.
   - Conferir: `minion.AverageDamage` sem crítico (o script roda com o inimigo sem defesa e tira o crítico, porque
     a dica não tem nem um nem outro) contra a soma das médias das linhas. Hoje o previsto é 67035 com 1 skill, Rage 0
     e Infernal Cry 0. A diferença aponta a próxima regra a testar (seção 6: testes 6 a 10).

## Medições do autor no jogo

**2026-12-23, painel do Summon Squire (captura de tela do autor), Squire vestido com o gear de
`oracle/builds/squire-companion.json`:** Level 92; Life 1.722; Strength 1.210; Dexterity 208; Intelligence 208;
Life Recovery per second 394,1. No mesmo momento o jogador mostrava Life 3.389 e Energy Shield 461.

O que isso diz, sem teste de isolamento ainda:

- Dex e Int 208 fecham com gem nível 24 (144) + Crown of Eyes (+14) + 50. Os 50 que sobram são **ou** uma base de 50
  por atributo, **ou** um support de um só atributo contando em "per Socketed Gem" (Rapid Attacks II em Dex, Feeding
  Frenzy II em Int). As duas leituras dão o mesmo Strength; tirar um support e reler o painel separa as duas.
- Strength 1.210 − 144 (gem) − 231 (itens) − 150 (gems ou base) = 685 vindos do dono, se Sturdy Ally dá o Strength
  inteiro do jogador. Falta o Strength do painel do jogador para conferir.
- Level 92 no painel: o motor dava 91 ("one level lower than you") com o jogador em 92. Falta o nível do jogador na
  hora da captura.
- Life 1.722 é o primeiro número para `squireBaseLife`; sozinho não separa a base do que o Strength dá.
- Com `squireSupportGemsGiveAttributes: true` e a gem no nível 24, o motor dá Dex 208 e Int 208, iguais ao painel
  (2026-12-23).

**2026-12-24, decisão sobre o padrão.** O autor confirmou que a linha "+25 to each Attribute Requirement per Socketed
Gem" é por gem encaixada, e o painel fecha com os supports contando. O padrão do motor passou a ser **supports
contam** (`squireSupportGemsGiveAttributes` verdadeiro quando a config não diz nada). O que mudou no caso real: Str
dos encaixes 100 → 150 (Rage III), Dex 0 → 50 (Rapid Attacks II), Int 0 → 50 (Feeding Frenzy II); `minion.Dex` e
`minion.Int` = 208, agora em `esperado` do caso real com o painel como fonte.

O que continua aberto:

- **Hipótese alternativa, não separada por teste:** base de 50 por atributo e supports fora da conta. Dá Dex 208,
  Int 208 e o mesmo Strength. Reproduz-se com `squireSupportGemsGiveAttributes: false` + `squireBaseStr/Dex/Int: 50`.
  O teste que separa: tirar um support de um atributo só (Rapid Attacks II) e reler o painel. Se Dexterity cair para
  158, vale o padrão atual; se ficar em 208, vale a alternativa e o padrão volta.
- **Strength:** o motor dá 1.162 com o Strength do jogador do PoB (637); o painel mostrou 1.210. Os 48 de diferença
  não têm explicação medida (Strength do jogador na hora da captura não anotado). Nenhuma base foi criada para fechar
  a conta.
- **Level:** o painel mostrou 92 e a regra do motor é nível do jogador − 1 ("Squire is one level lower than you").
  Sem o nível do jogador na hora da captura, a regra não mudou; fica só o registro.
- **Life 1.722:** um ponto só. Não vira `squireBaseLife`: falta um segundo ponto (outro nível de gem ou outro
  Strength) para separar a base do que o Strength e a Toughness dão.

**2026-12-24, a build do poe.ninja com os rolls `{range}` lidos:** o motor dá ao jogador Strength 685 (a conta acima
previa 685) e ao Squire Strength 1.210, Dexterity 208 e Intelligence 208, iguais ao painel. A diferença de 48 em Strength
da build do XML antigo vinha do Strength do jogador (637), não do modelo do Squire. Jogador: Life 3.376 (jogo 3.389) e
Energy Shield 384 (jogo 461). A página ainda tinha a importação anterior às variantes de nó; com o nó 61963 (30%
increased Armour, Evasion and Energy Shield) a conta 256 x 1,8 dá 460,8. Falta reimportar para confirmar.

**2026-12-24, painel da Sunder do Squire (capturas do autor), conjunto de armas 1, sem inimigo.** Painel: média por hit
120.912,78; crítico 7,41%; resistências 75/75/75/30; Main Hand Physical 7.993–12.256, Cold 55.154–108.774, Chaos
14.858–28.478; Off Hand Physical 6.690–10.302, Cold 54.921–108.426, Chaos 14.497–27.936.

O que faltava chegar ao Squire e entrou (cada peça conferida com o PoB em outro minion, casos `minion3-ungido-*`):

- `Allocates Gigantic Following` do amuleto ungido: 20% more Damage e Life para os minions. Vale para todo nó ungido.
- "Allies in your Presence ..." dos nós da árvore (nos itens já entrava).
- Na página, os arquivos `statmap_minion`, `statmap_custo` e `statmap_defesa2` não eram baixados.

Com a build do poe.ninja na página, conjunto 1, Sunder 20, 2 skills usadas e Rage 0: Cold da Main Hand 46.296–91.305.
Crítico e resistências iguais ao painel. O que continua aberto:

- **A maior parte do fator geral de 1,19 era a War Banner** (achado depois, no mesmo dia). A Enduring Legacy mantém os
  banners encaixados sempre ativos, com -52% de efeito no nível 18, e nem o PoB nem o motor a calculavam: 25% more Attack
  Damage x 0,48 x 1,12 (nó 65439) = 13% more. Casos `fora-enduring-legacy-*`. Na build da página, conjunto 1, Sunder 20,
  2 skills, Rage 0, `enemyIsBoss: None`: Cold 52.359-103.262 na Main Hand, contra 55.154-108.774 no jogo. Sobram 5,3%.
- **Os 5,3%:** com o alvo Rare ou Unique o motor dá 54.958-108.389 (0,4% abaixo), porque liga a runa "50% increased Attack
  Damage against Rare or Unique Enemies". Se o painel do jogo conta essa linha não está confirmado. Teste: tirar o
  martelo com essa runa, ou trocar a runa, e reler o painel. As contas do caso do XML deste dia usavam o alvo padrão
  (Pinnacle) e por isso já incluíam a runa.
- **Skills usadas:** com 0 skills o motor daria 37.399-73.759; as duas contam no painel mesmo fora de combate.
- **Ignite: fecha.** Com o dano e os Ailments do mesmo momento, o Ignite por segundo é 20% do Cold, exato, nas três
  leituras novas (45.740 x 0,2 = 9.148; 56.682 x 0,2 = 11.336,4; 67.437 x 0,2 = 13.487,4). A sobra de 14% anotada antes
  vinha de comparar capturas de estados diferentes.
- **Quatro leituras no mesmo dia** (com e sem o cetro, com e sem Holyflame Link; Main Hand Cold mínimo e máximo):
  cetro 55.154-108.774; nenhum 45.740-90.888; link 56.682-103.574; cetro e link 67.437-123.015. Resolvendo as doze faixas
  de cada uma (erro de 0,003%): Chaos = 28% e Cold = Fire + 18% do dano base, como o motor; o fogo base é 495-982,
  460-920, 573-1051 e 608-1113; e o Physical tem **1% de "Extra Physical" a mais**, igual nas quatro, sem origem
  achada nos dados (explica só parte do que falta no Physical).
- **Holyflame Link:** soma 113-131 nas duas armas, com e sem cetro = 46-64 (gem 18 + Fire Mastery = 19) + 67 (2% da Life
  do jogador, truncado; 3.361 e 3.389 dão 67). Implementada com a config `linkedToMinion`; caso `fora-holyflame-link`.
- **O nível da gem segue o cetro:** painel com cetro Str 1.210, Dex e Int 208; sem cetro 1.173, 184 e 184. São os 4 níveis
  do "+4 to Level of all Minion Skills" (6 atributos cada) e, no Strength, mais 13 do escudo. O motor passou a somar os
  bônus do equipamento ao nível da própria gem (20 no código do poe.ninja). Nível acima de 21 na build é lido como total.
- **"Increased" fecha exato:** com esses dois Strength, os dois painéis dão a mesma soma fixa de 211%, a do motor.
- **Aberto:** sobra um só multiplicador, 1,0543, igual com e sem cetro. Nenhuma combinação de nível da Sunder, skills,
  banner e Rage dá esse número. Uma quinta leitura, em combate e com Rage (Main Hand Cold 70.852-140.826, crítico
  6,5%), tem 48 passos de Strength sem o Fire do cetro: o painel misturava os dois conjuntos. O multiplicador dela é
  1,455 vez o de parado (com Str 1.210), sem ler quanta Rage havia; mais que os 30% de 30 de Rage. Falta uma leitura com
  a Rage conhecida e o conjunto de armas parado.
- **Physical 7 a 11% acima da razão do Cold:** parece dano físico fixo na arma. As linhas Bonded não explicam no motor
  (ligar `CanUseBonded` no Squire não mudou nada no cálculo). Sem causa.
- Level 91 contra 92, Life, regeneração, Armour e Evasion: seguem sem base conhecida.

## 1. Fontes lidas

| Fonte | O que tem |
|---|---|
| `gamedata/1.0/skills.json` (do PoB `Data/Skills/other.lua`, `SquireCompanionPlayer`) | stats, constantes e níveis da skill |
| PoB `Data/StatDescriptions/Specific_Skill_Stat_Descriptions/squire_companion.lua` | os textos de cada stat |
| RePoE 1.0 (`data/raw/snapshots/.../skills.min.json`, só leitura) | as skills de comando (`LeapSlamSquire`, `ShieldWallSquire`, `WarcrySquire`) e as gems "Rapid Reposition", "Bolstered Bulwark", "Fervent Cry" |
| PoB `TreeData/1_0/tree.json`, `Data/ModCache.lua` | nós do Knight e nós de Companion |
| `oracle/builds/squire-companion.json` | gear e skills do Squire do autor (poe.ninja, 2026-12-23) |
| `oracle/builds/squire.xml` | o personagem do autor (Duelist Knight 92) |

## 2. Regras da skill (dado)

Skill `SquireCompanionPlayer` ("Summon Squire"), dada pelo nó do Knight 52006 Esteemed Mentor ("Grants Skill: Summon
Squire"; no PoB, `ExtraSkill` nível 1). Tipos: AttackInPlace, Companion, CreatesCompanion, CreatesMinion,
HasReservation, Meta, Minion, Persistent.

| Stat (id) | Valor | Texto do jogo | No motor |
|---|---|---|---|
| `mercenary_companion_level_equals_player_level_minus_1` | flag | "Squire is one level lower than you" | nível do ator = nível do jogador − 1 |
| `additional_all_attributes` | 6 por nível da gem (L1 6, L20 120, L24 144); qualidade +1 por 1% | "Squire has {0} to all Attributes" | `Str/Dex/Int` base; saída `AttributesFromGemLevel` |
| `mercenary_companion_attributes_per_socketed_gem_of_attribute` | 25 | "Squire has {0:+d} to each Attribute per Socketed Gem which requires that Attribute, doubled for Single-Attribute Gems" | +25 por atributo exigido, +50 se a gem exige um só; saídas `*FromSocketedGems` |
| `mercenary_companion_equipment_and_skill_restriction` | flag | "Can only use Non-Talisman Melee Martial Weapons / Can only use Melee Attacks, Warcries and Marks / Cannot use Skills granted by Equipment" | lista de skills aceitas (`SquireCompanionSupport`: exige Melee, Warcry ou Mark; exclui InbuiltTrigger e SummonsTotem); "Grants Skill" de item vai para `unmodelled` |
| `does_not_use_item_granted_skills_except_block_parry` | flag | (mesmo bloco de texto) | idem |
| `dynamic_minion_skills_used_in_8_seconds_damage_+%_final` | 20 | "Squire deals {0}% more Damage for each different Skill they have used in the past 8 seconds" | `Damage` more 20 por `Multiplier:SquireSkillsUsedRecently` |
| `active_skill_minion_damage_taken_+%_final` | −80 | "Squire takes {0}% less Damage" | `DamageTaken` more −80 |
| `combined_life_+%_instead_applies_%_to_monster_difficulty_tankiness_+%` | 100 | "Increases and Reductions to Squire's maximum Life instead apply to Toughness" | os `increased maximum Life` não entram na Life; a soma vai para a saída `Toughness` (%) |
| `minion_elemental_resistance_30%` | 30 | "Squire has +30% to all Elemental Resistances" | `ElementalResist` base 30 |
| `skill_desired_amount_override` | 1 | (um Squire) | `count` 1 |
| `is_resummoning_minion`, `allow_minion_to_slam_as_a_player`, `allow_minion_to_warcry_as_a_player`, `squish_dynamic_minion_effects_levels_if_level_insufficient`, `display_statset_hide_usage_stats` | flags | sem texto próprio | lidos; os que não têm tradução ficam em `unmodelled` com fonte `Squire: Skill:SquireCompanionPlayer` |

Skills de comando do jogador (dado, PoB `other.lua`): `CommandSquireLeapSlamPlayer`, `CommandSquireShieldWallPlayer`,
`CommandSquireWarcryPlayer`. Custo de mana nos níveis 1 / 20 / 24: 14 / 97 / 131, 13 / 92 / 123 e 19 / 85 / 104. No
RePoE as skills do lado do Squire são `LeapSlamSquire` ("Reposition"), `ShieldWallSquire` ("Bulwark") e `WarcrySquire`
("Warcry", cooldown de 8 s, contornável com Endurance Charge). O motor ainda não calcula nenhuma delas.

Há um texto no mesmo arquivo de descrições, "Deals {0}% more Damage per different socketed Skill"
(`damage_+%_final_per_skill_socketed_into_minion_gem`), mas esse stat **não está** na lista de stats da skill: não é
aplicado.

## 3. Base do monstro: não encontrada

Procurado, só leitura, sem extração nova:

- PoB 0.27.0 `Data/Minions.lua` e `Data/Spectres.lua`: nenhum registro do Squire (existe só "Vaal Skeletal Squire",
  um espectro sem relação).
- `gamedata/1.0/minions.json`: idem (vem do PoB).
- RePoE 1.0 na máquina: não traz arquivo de monstros.
- `engine/pob-layer-src/data-work`: sem `.dat` de monstros extraído.

Sem a base não há fonte para Life, Mana, Armour, Evasion, dano desarmado, resistência de monstro nem atributos de
base. No motor cada um é um parâmetro de `build.config`, todos **[pendente de teste no jogo]**:

| Parâmetro (`config`) | Sem ele |
|---|---|
| `squireBaseStr`, `squireBaseDex`, `squireBaseInt` | conta 0 e avisa; `Str/Dex/Int` saem sem a base |
| `squireBaseLife` | `Life` **não é escrita** (não vira zero) |
| `squireBaseMana` | `Mana` não é escrita |
| `squireBaseArmour`, `squireBaseEvasion` | `Armour`, `Evasion` e `EnergyShield` não são escritos |

Outros parâmetros (todos [pendente de teste no jogo]; sem eles vale o padrão escrito):

| Parâmetro (`config`) | Padrão | O que faz |
|---|---|---|
| `squireSkillsUsedRecently` | todas as skills diferentes que ele tem e pode usar (saída `SquireDifferentSkills`; 2 no caso real) | quantas contam em "20% more per different Skill", de 0 até esse teto |
| `squireRage` | sem ela conta 0 e avisa | Rage que o Squire mantém (0 a 30) |
| `squireInfernalCryUptime` | sem ela nada é aplicado e avisa | % dos golpes da Sunder que saem fortalecidos pelo Infernal Cry (0 a 100) |
| `squireSturdyAlly` | verdadeiro | falso = "Companions gain your Strength/Dexterity" não chega ao Squire |
| `squireSupportGemsGiveAttributes` | verdadeiro (desde 2026-12-24) | supports contam em "per Socketed Gem"; falso = só gems de skill (ver "Medições do autor" e 5.2) |

## 4. O que o motor já calcula

1. O ator "Squire" (`ActorKind::Minion`, dono = jogador, `count` 1), criado a partir de `build.companions`
   (`skill`, `level` e `quality` da gem, `items`, `skills`).
2. Nível e atributos por origem: `AttributesFromGemLevel`, `StrFromSocketedGems` (e Dex, Int), `StrFromItems` (e Dex,
   Int), `StrFromOwner`/`DexFromOwner` e os totais `Str`, `Dex`, `Int`.
3. Gear pelo ponto único `calc_minion::hooks::apply_items`, que chama `calc_items::apply_items` (parte Itens): mods
   com fonte `Item:<slot>`, dados de arma em `Weapon1:*`/`Weapon2:*`, condições `DualWielding`, `UsingMace`. Toda linha
   de item sem tradução fica em `unmodelled` com fonte `Squire: Item:<slot>`.
4. Mods do dono para minions e Companions (árvore): entram no Squire porque a skill é `CreatesCompanion`.
5. Resistências (módulo de Defesas rodando no minion), `Toughness`, `DamageTaken` more −80, `Damage` more por skill
   usada, e Life/Mana quando a base é informada.
6. Dano de todas as skills que o Squire pode usar, pela API da parte Ataque (`calc_offence::build_active_skill` +
   `calc_skill`, chamadas em `calc_minion::hooks`). Os campos do ator (`TotalDPS`, `AverageDamage`, `Speed`,
   `CritChance`, `HitChance`) são os da primeira (no caso real, Sunder); cada uma sai também em `Skill<n>:*`
   (`Skill1:TotalDPS`, `Skill2:Cooldown`...), com `SkillCount`. `calc-minion` não tem cálculo de dano próprio.
   Antes do cálculo, `squire::before_skills` aplica o que é do Squire: a linha da Crown of Eyes, o Rage e o
   Infernal Cry (seção 5.3).
7. Do que vale para todo minion do jogador (`player_minion_intrinsic_stats` em `minions.json`): o Squire acerta
   sempre (`global_always_hit`) e tem bônus de crítico de base 30 + 70. Hipótese: vale se o Squire for um monstro-minion
   como os outros.

### 4.1 `CombinedDPS` do Squire é por segundo (decisão do modelo, 2026-12-24)

Defeito corrigido: `minion.CombinedDPS` saía igual a `AverageDamage` (o dano de um uso), não ao dano por segundo.

A origem: a Sunder tem o stat `base_skill_show_average_damage_instead_of_dps`, que no PoB vira
`skillData.showAverage`. Com ele o PoB monta o `CombinedDPS` a partir de `AverageDamage` e não soma o DoT
(`Modules/CalcOffence.lua`: `baseDPS = output[(skillData.showAverage and "AverageDamage") or "TotalDPS"]`). A regra do
PoB é **por skill**, não por ator: vale igual para o jogador e para um minion. O que foi medido no PoB 0.27.0:

- skill de minion com a marca e **com** recarga (`CompanionBearSlam`, `FlameSliceFireDjinn`): a recarga desliga a
  marca ("if output.Cooldown and skillFlags.selfCast ... then skillData.showAverage = false") e o `CombinedDPS` sai de
  `TotalDPS` + DoT. O motor passou a fazer o mesmo nos minions comuns (casos `minion3-urso-slam-recarga` e
  `minion3-djinn-flame-slice`);
- skill de minion com a marca e **sem** recarga (`CompanionBearLeapImpact`): o `CombinedDPS` do PoB é o
  `AverageDamage`. O motor segue o PoB (caso `minion3-urso-salto-sem-recarga`).

A Sunder não tem recarga. Se o PoB calculasse o Squire, pela regra dele o `CombinedDPS` seria o dano de um uso. Como
o PoB não calcula o Squire e o Squire usa a skill sem parar, o motor tira a marca nas skills dele e escreve
`CombinedDPS` = (`TotalDPS` + `TotalDotDPS`) × cull × reserva. É uma escolha deste modelo, não uma conta conferida no
PoB; o teste `squire_combined_dps_is_per_second` (`crates/calc-minion/tests/squire.rs`) a fixa. `AverageDamage`
continua sendo o dano de um uso.

Junto: o Infernal Cry do Squire saía sem tempo de uso (`Skill2:Speed` infinito), porque faltava ao minion o
`WarcryCastTime` de base de 0,8 s que o PoB dá a todo ator (`calcs.initModDB`, `Modules/CalcSetup.lua`). Agora todo
minion o tem (caso `minion3-brute-warcry`).

## 5. O caso real do autor

`oracle/cases/50-minion-squire-real.json`, gerado por `tools/minion/make_squire_case.py`. Jogador: Duelist Knight 92
(`squire.xml`). Squire: gem nível 24; Sunder 21 (20% de qualidade) + Rapid Attacks II + Rage III; Infernal Cry 19
(20%) + Feeding Frenzy II; dois Brutus' Lead Sprinkler (Morning Star), Crown of Eyes, Irongrasp, Blueflame Bracers,
Trampletoe.

### 5.1 Contas com fonte (estão em `esperado` e o motor acerta todas)

| Campo | Valor | Conta |
|---|---|---|
| `Level` | 91 | 92 − 1 |
| `AttributesFromGemLevel` | 144 | 6 × 24, qualidade 0 |
| `StrFromSocketedGems` | 150 | Sunder (só Str) +50, Infernal Cry (só Str) +50, Rage III (support, só Str) +50 |
| `DexFromSocketedGems`, `IntFromSocketedGems` | 50, 50 | Rapid Attacks II (support, só Dex), Feeding Frenzy II (support, só Int) |
| `Dex`, `Int` | 208, 208 | painel do Squire no jogo (2026-12-23): 144 + 14 + 50 |
| `StrFromItems` | 231 | 21 (arma 1) + 12 + 24 (arma 2) + 12 + 14 (Crown of Eyes) + 24 + 100 (Irongrasp) + 24 (Blueflame) |
| `DexFromItems`, `IntFromItems` | 14, 14 | "+14 to all Attributes" da Crown of Eyes |
| `Toughness` | 104 | 7 nós de 12% + Nourishing Ally 20% ("Companions have N% increased maximum Life") |
| `SquireDifferentSkills`, `SkillCount` | 2, 2 | Sunder e Infernal Cry: as duas passam na regra Melee/Warcry/Mark |
| `InfernalCryGainAsFire` | 58 | 48 (nível 19) + 0,5 × 20 de qualidade |
| `SpellDamageAppliesToAttacks` | 100 | linha da Crown of Eyes, sem "at N% of their value" |

Strength sem a base e sem o dono: 144 + 150 + 231 = **525**.

### 5.2 Hipóteses (o motor aplica; o jogo ainda não confirmou)

1. **Sturdy Ally ("Companions gain your Strength") vale para o Squire.** Apoio: a skill tem os tipos Companion e
   CreatesCompanion; o PoB modela a linha como `StrengthAddedToCompanions` (soma o Strength do dono, `initMinionModDB`).
   No PoB o jogador tem 637 de Strength: o Squire iria a 525 + 637 = **1162** (mais a base). O motor escreve
   `StrFromOwner` igual ao `Str` que ele calcula para o jogador (637 no caso real, igual ao PoB), e `minion.Str` sai
   1162.
2. **Supports contam em "per Socketed Gem"** (padrão desde 2026-12-24, pelo painel do jogo): Str +50 (Rage III),
   Dex +50 (Rapid Attacks II) e Int +50 (Feeding Frenzy II). A leitura alternativa (base de 50 por atributo, supports
   fora) dá o mesmo painel e ainda não foi separada por teste; `squireSupportGemsGiveAttributes: false` desliga.
3. **Linhas de Companion da árvore chegam ao Squire** (dano, resistências, velocidade de ataque, ganho como Chaos e
   Cold). Mesma base da hipótese 1.
4. **Resistências com base de monstro 0 e teto 75:** Fire 30 (skill) + 30 (Unspoken Bond) + 12 (nó 63246) − 11 + 29 +
   25 = 115, fica 75; Cold 30 + 30 + 12 + 30 = 102, fica 75; Lightning 72; Chaos 30. A resistência de base do monstro e
   o teto dele não estão nos dados. Desde que os itens do dono são lidos, somam ainda "Allies in your Presence have +16%
   to all Elemental Resistances" do cetro e a aura Purity of Lightning que o cetro concede (totais antes do teto: Fire
   131, Cold 118, Lightning 127): o Squire estar na sua Presence é a config padrão do PoB, não uma medida.
5. **Iron Will e Iron Grip: decidido pelo texto do jogo (dado).** O texto está nos dados do PoB,
   `Data/StatDescriptions/passive_skill_stat_descriptions.lua`: `keystone_iron_will` = "Gain no inherent bonus from
   Strength / 1% increased Spell damage per 2 Strength"; `keystone_iron_grip` = "Gain no inherent bonus from Strength /
   1% increased Projectile Attack damage per 2 Strength". As tags das linhas no unique (`Data/Uniques/body.lua`,
   Irongrasp: Iron Grip `damage,attack`, Iron Will `caster`) dizem o mesmo. O `ModParser.lua` do PoB 0.27.0 tem as duas
   **trocadas** ("iron grip" dá Spell, "iron will" dá Projectile Attack), e o `itemmap.json` segue o PoB, que é o
   gabarito do jogador. No Squire vale o texto do jogo: `squire::by_game_text` troca a linha antes de ela ir para a
   parte Itens. Com o Irongrasp, que tem as duas, o resultado é o mesmo nos dois modelos; a troca só muda um item com
   uma delas. "Gain no inherent bonus from Strength": o Squire não ganha 2 de Life por Strength (`NoStrBonusToLife`).
6. **Todas as skills diferentes em rotação.** O padrão de `squireSkillsUsedRecently` é o número de skills diferentes
   que ele tem (2: 40% more). O texto diz "used in the past 8 seconds"; o Infernal Cry tem 8 s de cooldown. Se o
   ataque básico da arma também conta é [pendente de teste no jogo] (teste 10).
7. **Rage no Squire** segue o modelo do PoB para o jogador (`CalcPerform.lua`, `doActorMisc`): 1% more Attack Damage
   por Rage, teto 30 (`BaseMaximumRage`, `Data/Misc.lua`), e com Rage no teto o "10% increased Attack speed while not
   at maximum Rage" do Rage III deixa de valer. O texto do jogo do efeito da Rage não está nos dados.
8. **Infernal Cry no Squire** segue o modelo do PoB (`CalcOffence.lua`, "Uptime Scaled Infernal Cry"): ganho × parte
   dos golpes fortalecidos, como `DamageGainAsFire` em Melee.

### 5.3 As interações que a build quer, e onde cada uma está

| Interação | Estado no motor | Conta à mão |
|---|---|---|
| Strength do Squire (Irongrasp +100) alimenta "5 to 10 Added Attack Fire Damage per 25 Strength" | entra no dano: um mod por arma, lendo o `Str` do Squire, só em ataques | por arma, floor(Str / 25) × (5 a 10): com 525 → 105 a 210; com 1162 → 230 a 460 |
| Blueflame Bracers "100% of Fire Damage Converted to Cold Damage" | entra no dano (`FireDamageConvertToCold` 100) | todo o fogo acima vira Cold; "Cold Damage from Hits also Contributes to Flammability and Ignite Magnitudes" não tem tradução (`unmodelled`) |
| Iron Will + Crown of Eyes ("Increases and Reductions to Spell damage also apply to Attacks") | **entra** (`squire::before_skills`, porta do bloco `SpellDamageAppliesToAttacks` de `CalcOffence.lua`): cada `increased Damage` de Spell do Squire ganha uma cópia para Attack; saídas `SpellDamageAppliesToAttacks` 100 e `SpellDamageModsCopiedToAttacks` 1 | floor(1162 / 2) = 581% increased Damage em ataques |
| Duas Morning Stars com Sunder | entra: `DualWielding`, `Weapon1:*`/`Weapon2:*` | dado da skill: `active_skill_damage_+%_final_while_dual_wielding` −30 e "hits with both weapons when dual wielding" |
| Rage III (support) | **entra com `squireRage`**; sem a config conta 0 e avisa. O "10% increased Attack speed while not at maximum Rage" já vale | dado: `gain_x_rage_on_melee_hit` 5, `support_rage_attack_damage_+%_final` 0 (o support não tira dano); modelo do PoB: N% more Attack Damage com N de Rage |
| Infernal Cry 19, 20% de qualidade | **gancho com `squireInfernalCryUptime`**: a parte Ataque ainda não calcula warcries (duração, cooldown, golpes fortalecidos por poder de monstro); sem a config nada é aplicado e avisa. A skill é calculada como skill 2 (`Skill2:Cooldown` 8.02) | dado: 58% do dano ganho como Fire nos golpes fortalecidos (`InfernalCryGainAsFire`) |
| "20% more per different Skill" | entra, contando as skills que ele tem (2) | 40% more com as duas em 8 s; 20% com uma |
| "Grants Skill: Molten Shower" e Frostflame | fora, com aviso | regra da skill: o Squire não usa skills de equipamento |

### 5.4 O número de dano que sai hoje (saída do motor, sem gabarito)

Com o caso real e o inimigo padrão do motor: Sunder do Squire com `AverageDamage` 52670, `TotalDPS` 119819 e
`CombinedDPS` 119819 (por segundo, ver 4.1). **Não é um número conferido**: vale sob as hipóteses de 5.2, com base de
Strength 0, as duas skills em 8 s, Rage 0 e Infernal Cry 0. Serve para ver o peso de cada peça (mesma conta, trocando
uma coisa por vez; medido em 2026-12-24, com os supports contando nos atributos):

| Troca | `TotalDPS` |
|---|---|
| caso real | 119819 |
| `squireSkillsUsedRecently: 1` | 102500 |
| `squireRage: 15` | 138012 |
| `squireRage: 30` (perde os 10% de velocidade do Rage III) | 146261 |
| `squireInfernalCryUptime: 50` | 138798 |
| `squireInfernalCryUptime: 100` | 157777 |
| `squireRage: 30` e `squireInfernalCryUptime: 100` | 192463 |
| `squireBaseStr: 100` | 135044 |
| sem a linha da Crown of Eyes (ou sem Iron Will) | 47233 |
| `squireSupportGemsGiveAttributes: false` (Strength 1112) | 112537 |
| `squireSturdyAlly: false` (Strength 525) | 44172 |

## 6. O que medir no jogo

Cada teste diz o que anotar. O resultado entra em `build.config` (os parâmetros da seção 3) ou vira correção de regra.

1. **Atributos de base.** Squire sem nenhum item e sem nenhuma gem encaixada, gem no nível N. Anotar Str, Dex e Int
   do painel do Squire. Base = valor − 6 × N. Vira `squireBaseStr`, `squireBaseDex`, `squireBaseInt`.
2. **Life de base.** Mesmo estado do teste 1, com nenhum nó de Life de Companion ou Minion alocado. Anotar a Life do
   Squire em dois níveis do personagem (nível do Squire = o seu − 1). Vira `squireBaseLife`. Com Strength conhecido,
   mostra também se o Squire ganha 2 de Life por Strength.
3. **Toughness.** Alocar um nó "Companions have 12% increased maximum Life" e anotar a Life do Squire antes e depois,
   e o dano que ele toma do mesmo golpe antes e depois. Responde o que Toughness faz (os dados só dão o nome).
4. **Supports contam em "per Socketed Gem"?** Com Sunder sozinha, anotar o Strength do Squire; encaixar Rage III
   (exige Str) e anotar de novo. +50 = contam; 0 = não contam.
5. **Sturdy Ally.** Anotar o Strength do Squire, alocar o nó 8791 e anotar de novo. A diferença tem de ser o seu
   Strength do painel (o nó também dá +15 a você).
6. **Brutus' Lead Sprinkler.** Com uma só arma e Strength S conhecido, ler o dano de Fire somado na dica da Sunder do
   Squire: esperado floor(S / 25) × 5 a floor(S / 25) × 10. Depois equipar a segunda arma e ver se a linha da segunda
   também entra.
7. **Blueflame Bracers.** Com as luvas, a dica da Sunder deve mostrar 0 de Fire e o mesmo valor em Cold.
8. **Iron Will + Crown of Eyes.** Sem o elmo, anotar o dano médio da Sunder; pôr a Crown of Eyes e anotar. Com
   Strength S, o modelo do PoB prevê +floor(S / 2)% increased Damage. Fazer o mesmo tirando o Irongrasp para isolar o
   Iron Will do Iron Grip.
9. **Duas armas.** Dano médio da Sunder com uma Morning Star e com duas: confirma os 30% less e se o golpe soma as
   duas armas.
10. **"20% more per different Skill".** Dano de um golpe da Sunder logo após o Squire usar Infernal Cry, contra um
    golpe sem ela há mais de 8 s: +20% por skill diferente (2 skills = 40% more) e confirma se a própria Sunder conta.
11. **Resistências.** Painel do Squire sem itens e sem nós de Companion: deve mostrar 30 nos três elementos se a base
    do monstro for 0. Depois, com tudo, ver se o teto é 75.
12. **Armour e Evasion de base.** Painel do Squire sem itens: vira `squireBaseArmour` e `squireBaseEvasion`.
13. **Dano total.** Um número de dano por golpe da Sunder do Squire no jogo (dica da skill ou resumo de morte de um
    boneco), com o gear atual: é o gabarito que falta para `minion.TotalDPS` e `minion.AverageDamage` do caso real.
14. **Acerto e crítico.** O Squire erra golpes? (o motor supõe que acerta sempre, como os outros minions). Bônus de
    crítico no painel dele: o motor supõe 100%.

## 7. Minions, 2026-12-24 (correções no motor)

- **Onslaught nos minions**: faltava. Porta de `doActorMisc` (20% increased Attack, Cast e Warcry Speed, 10% Movement
  Speed, vezes o efeito), ligada pela config `minionBuffOnslaught` ou por um modificador dos minions. Conferido com o PoB
  nos casos `minion3-onslaught-*`. "Companions have 50% chance to gain Onslaught on Kill" (nó 5191) sozinho não liga: o
  PoB pede Killed Recently. O bônus de Onslaught do **jogador** (`buffOnslaught`) continua fora.
- **Velocidade de movimento do Squire**: agora sai (`MovementSpeedMod`), porque é um multiplicador e não depende da base
  desconhecida dele. O PoB não calcula o Squire: sem gabarito.
- **Avisos falsos** (`calc-minion/src/tidy.rs`): stats que o Squire já aplicava e `MinionModifier` já entregue ao minion
  saem de `unmodelled`.
- `squireRage` e `squireInfernalCryUptime` ganharam controle na Config da página; antes só pelo build.json.

## 8. Subjugation e efeitos de ligar, 2026-12-24

- **Subjugation** (Exposure de 2% por 1000 de Armour do jogador, teto 80) sai da parte Buffs para o inimigo e vale para o Squire.
  Casos `subjugation-*` contra o PoB. Com a Enduring Legacy ela entra sem `bannerPlanted` e com o efeito reduzido do banner:
  é leitura nossa do texto da skill (o PoB não calcula a Enduring Legacy) [pendente de teste no jogo].
- **Chefes:** Exposure e Slow têm 50% less efeito em inimigo único (`enemyIsBoss`); o motor não aplicava.
- **Spirit:** com a Enduring Legacy o motor soma a reserva de cada banner; o stat "Reserves 60 Spirit per socketed Banner skill"
  não é lido. Na build real dá mais Spirit reservado do que existe: falta o número do painel do jogo.
