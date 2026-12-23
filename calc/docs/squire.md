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
     (`--painel-str`, `--painel-dex`, `--painel-int`). Sem a base, o motor conta 0: hoje `minion.Str` = 1112.
2. **Sturdy Ally** (nó 8791, "Companions gain your Strength"). Anotar o Strength do painel do Squire sem o nó e com o
   nó, e o seu Strength com o nó.
   - Entra em: nada, se o ganho for o seu Strength (a hipótese do motor). Se o Strength do Squire não mudar,
     `build.config.squireSturdyAlly: false` (o script escreve).
   - Conferir: `minion.StrFromOwner` (previsto 637) contra o ganho medido, e `Str` do jogador contra o seu painel.
     É a peça que mais pesa: sem ela o Strength cai de 1112 para 475 e o `minion.TotalDPS` de 112537 para 39674.
3. **Dano da Sunder na dica do Squire.** Com o gear do caso real, ler a faixa de dano (mín–máx) de cada linha da dica
   da Sunder do Squire, e anotar o estado na leitura: quantas skills diferentes ele usou nos 8 s antes, quanta Rage
   tinha, se o golpe estava fortalecido pelo Infernal Cry.
   - Entra em: `build.config.squireSkillsUsedRecently`, `squireRage` e `squireInfernalCryUptime` recebem o estado da
     leitura (`--sunder-skills`, `--sunder-rage`, `--sunder-infernal`). A faixa medida não é parâmetro: é o gabarito.
   - Conferir: `minion.AverageDamage` sem crítico (o script roda com o inimigo sem defesa e tira o crítico, porque
     a dica não tem nem um nem outro) contra a soma das médias das linhas. Hoje o previsto é 62860 com 1 skill, Rage 0
     e Infernal Cry 0. A diferença aponta a próxima regra a testar (seção 6: testes 6 a 10).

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
| `squireSupportGemsGiveAttributes` | falso | supports também contam em "per Socketed Gem" (ver 5.2) |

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
| `StrFromSocketedGems` | 100 | Sunder (só Str) +50, Infernal Cry (só Str) +50 |
| `StrFromItems` | 231 | 21 (arma 1) + 12 + 24 (arma 2) + 12 + 14 (Crown of Eyes) + 24 + 100 (Irongrasp) + 24 (Blueflame) |
| `DexFromItems`, `IntFromItems` | 14, 14 | "+14 to all Attributes" da Crown of Eyes |
| `Toughness` | 104 | 7 nós de 12% + Nourishing Ally 20% ("Companions have N% increased maximum Life") |
| `SquireDifferentSkills`, `SkillCount` | 2, 2 | Sunder e Infernal Cry: as duas passam na regra Melee/Warcry/Mark |
| `InfernalCryGainAsFire` | 58 | 48 (nível 19) + 0,5 × 20 de qualidade |
| `SpellDamageAppliesToAttacks` | 100 | linha da Crown of Eyes, sem "at N% of their value" |

Strength sem a base e sem o dono: 144 + 100 + 231 = **475**.

### 5.2 Hipóteses (o motor aplica; o jogo ainda não confirmou)

1. **Sturdy Ally ("Companions gain your Strength") vale para o Squire.** Apoio: a skill tem os tipos Companion e
   CreatesCompanion; o PoB modela a linha como `StrengthAddedToCompanions` (soma o Strength do dono, `initMinionModDB`).
   No PoB o jogador tem 637 de Strength: o Squire iria a 475 + 637 = **1112** (mais a base). O motor escreve
   `StrFromOwner` igual ao `Str` que ele calcula para o jogador (637 no caso real, igual ao PoB), e `minion.Str` sai
   1112.
2. **Só gems de skill contam em "per Socketed Gem".** Se os supports contarem, somam Str +50 (Rage III), Dex +50
   (Rapid Attacks II) e Int +50 (Feeding Frenzy II). `squireSupportGemsGiveAttributes: true` liga isso.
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
| Strength do Squire (Irongrasp +100) alimenta "5 to 10 Added Attack Fire Damage per 25 Strength" | entra no dano: um mod por arma, lendo o `Str` do Squire, só em ataques | por arma, floor(Str / 25) × (5 a 10): com 475 → 95 a 190; com 1112 → 220 a 440 |
| Blueflame Bracers "100% of Fire Damage Converted to Cold Damage" | entra no dano (`FireDamageConvertToCold` 100) | todo o fogo acima vira Cold; "Cold Damage from Hits also Contributes to Flammability and Ignite Magnitudes" não tem tradução (`unmodelled`) |
| Iron Will + Crown of Eyes ("Increases and Reductions to Spell damage also apply to Attacks") | **entra** (`squire::before_skills`, porta do bloco `SpellDamageAppliesToAttacks` de `CalcOffence.lua`): cada `increased Damage` de Spell do Squire ganha uma cópia para Attack; saídas `SpellDamageAppliesToAttacks` 100 e `SpellDamageModsCopiedToAttacks` 1 | floor(1112 / 2) = 556% increased Damage em ataques |
| Duas Morning Stars com Sunder | entra: `DualWielding`, `Weapon1:*`/`Weapon2:*` | dado da skill: `active_skill_damage_+%_final_while_dual_wielding` −30 e "hits with both weapons when dual wielding" |
| Rage III (support) | **entra com `squireRage`**; sem a config conta 0 e avisa. O "10% increased Attack speed while not at maximum Rage" já vale | dado: `gain_x_rage_on_melee_hit` 5, `support_rage_attack_damage_+%_final` 0 (o support não tira dano); modelo do PoB: N% more Attack Damage com N de Rage |
| Infernal Cry 19, 20% de qualidade | **gancho com `squireInfernalCryUptime`**: a parte Ataque ainda não calcula warcries (duração, cooldown, golpes fortalecidos por poder de monstro); sem a config nada é aplicado e avisa. A skill é calculada como skill 2 (`Skill2:Cooldown` 8.02) | dado: 58% do dano ganho como Fire nos golpes fortalecidos (`InfernalCryGainAsFire`) |
| "20% more per different Skill" | entra, contando as skills que ele tem (2) | 40% more com as duas em 8 s; 20% com uma |
| "Grants Skill: Molten Shower" e Frostflame | fora, com aviso | regra da skill: o Squire não usa skills de equipamento |

### 5.4 O número de dano que sai hoje (saída do motor, sem gabarito)

Com o caso real e o inimigo padrão do motor: Sunder do Squire com `AverageDamage` 49469 e `TotalDPS` 112537. **Não é
um número conferido**: vale sob as hipóteses de 5.2, com base de Strength 0, as duas skills em 8 s, Rage 0 e Infernal
Cry 0. Serve para ver o peso de cada peça (mesma conta, trocando uma coisa por vez; medido em 2026-12-23):

| Troca | `TotalDPS` |
|---|---|
| caso real | 112537 |
| `squireSkillsUsedRecently: 1` | 96258 |
| `squireRage: 15` | 129638 |
| `squireRage: 30` (perde os 10% de velocidade do Rage III) | 137395 |
| `squireInfernalCryUptime: 50` | 130334 |
| `squireInfernalCryUptime: 100` | 148131 |
| `squireRage: 30` e `squireInfernalCryUptime: 100` | 180719 |
| `squireBaseStr: 100` | 127321 |
| sem a linha da Crown of Eyes (ou sem Iron Will) | 45526 |
| `squireSturdyAlly: false` (Strength 475) | 39674 |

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
