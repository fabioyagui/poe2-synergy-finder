# Builds reais: o motor contra o PoB

Rodada de **2026-12-24 02:38** (hora local), PoB PathOfBuilding-PoE2-0.27.0, dados do motor 1.0. Gerado por `python calc/tools/import/report.py`; não edite à mão.

O que é medido: cada build é um XML do PoB. O PoB do Finder abre o arquivo e o motor o importa com `calc-import`; os dois calculam e os campos são comparados com a tolerância do teste de gabarito (0,5% ou 0,06). `falta` = o motor não escreveu o campo; `sem gabarito` = o PoB não devolveu o campo.

## Placar agregado

- Builds: **51**. Campos com gabarito: **2074** (ok **1963** = 94.6%, difere **103**, falta **8**); sem gabarito: 8.
- Builds com todos os campos ok: **36**; com todos ok fora `EffectiveMovementSpeedMod`: **36**.


### Placar separado: builds anteriores e builds novas

As builds novas entram para achar diferenças novas; o placar delas não se soma ao das anteriores para dizer se o motor melhorou ou piorou.

| Grupo | Builds | ok | difere | falta | sem gabarito | Builds com tudo ok |
|---|---|---|---|---|---|---|
| Builds anteriores (as 31 de `make_real_builds.py`: quase todas da árvore 0.5 convertida, níveis baixos e médios) | 31 | 1260 | 0 | 0 | 8 | 31 |
| Builds novas (`make_endgame_builds.py`: árvore 1.0 nativa, nível 85+, uniques, joias, runas, ascendência completa) | 20 | 703 | 103 | 8 | 0 | 5 |

## Rodadas

| Quando | Casos | ok | difere | falta | sem gabarito | Nota |
|---|---|---|---|---|---|---|
| 2026-12-23 21:11 | 31 | 1025 | 144 | 91 | 8 | primeira rodada completa |
| 2026-12-23 21:16 | 31 | 1025 | 144 | 91 | 8 | rodada final, depois das entregas das outras partes no meio do caminho |
| 2026-12-23 22:21 | 31 | 1226 | 31 | 3 | 8 |  |
| 2026-12-24 02:32 | 51 | 1963 | 103 | 8 | 8 | 20 builds novas (1.0, fim de jogo) acrescentadas; importador: conjunto de armas do grupo principal |
| 2026-12-24 02:38 | 51 | 1963 | 103 | 8 | 8 | mesma rodada, com a regra de itens com {range} |

## Diferenças por parte dona

Cada campo que não fecha vai para uma parte, por esta regra, nesta ordem: (1) a conferência do importador achou diferença na build: Importador; (2) campo de minion: Minions; (2b) a build tem itens com faixa e `{range}` que o motor declara não ler (`itemLib.applyRange não portado`): Itens; (3) a retirada de **uma** parte fecha o campo: itens que não são arma = Itens, árvore e joias = Núcleo (tradução das linhas de nó e de joia), outros grupos de skill = Buffs, supports do grupo principal = Ataque; (4) senão, pelo campo: atributos = Núcleo; velocidade, acerto, crítico, dano e custo = Ataque; o resto = Defesa. É a parte por onde começar a procurar, não uma prova: um campo de defesa pode cair por um atributo errado.

| Parte | Anteriores: campos (builds) | Novas: campos (builds) |
|---|---|---|
| Importador | 0 | 0 |
| Ataque | 0 | 36 (7) |
| Defesa | 0 | 19 (4) |
| Buffs | 0 | 10 (6) |
| Itens | 0 | 26 (2) |
| Minions | 0 | 7 (1) |
| Núcleo | 0 | 13 (4) |

### Builds anteriores: cada diferença (motor / PoB)

Nenhuma.

### Builds novas: cada diferença (motor / PoB)

**Ataque** (36 campos)

- titan-earthquake-l92: `AverageDamage` 7552.5 / 7652.2; `TotalDPS` 7143.7 / 7238.0; `CombinedDPS` 7143.7 / 7238.0
- warbringer-totem-shield-l90: `Speed` 1.8 / 0.8051; `HitChance` 100 / 90; `CritChance` 0 / 4.5; `AverageDamage` 0 / 1597.7; `TotalDPS` 0 / 1286.3; `CombinedDPS` 0 / 1286.3; `ManaCost` 35 / 44
- witchhunter-crossbow-l91: `Speed` 1.914 / 0.9609; `AverageDamage` 0 / 17465.8; `TotalDPS` 0 / 16783.5; `CombinedDPS` 0 / 17666.8
- tactician-ballista-l90: `Speed` 1.3 / 0.7912; `CritChance` 0 / 5; `AverageDamage` 0 / 4434.5; `TotalDPS` 0 / 3508.6; `CombinedDPS` 0 / 3537.3; `ManaCost` 238 / 0
- infiltrator-traps-l90: `Speed` 0.4533 / 2.484; `AverageDamage` 0 / 2141.1; `TotalDPS` 0 / 5318.6; `TotalDotDPS` 0 / 14.74; `CombinedDPS` 0 / 5333.3
- maa-sword-mace-l90: `Speed` sem valor / 7.572; `HitChance` sem valor / 95; `CritChance` sem valor / 5.938; `CritMultiplier` sem valor / 3.08; `AverageDamage` sem valor / 2299.3; `TotalDPS` sem valor / 17410.9; `TotalDotDPS` sem valor / 139.5; `CombinedDPS` sem valor / 17550.4
- varashta-fireball-l90: `AverageDamage` 7829.2 / 7938.9; `TotalDPS` 13048.7 / 13231.4; `CombinedDPS` 16679.6 / 16862.3

**Defesa** (19 campos)

- witchhunter-crossbow-l91: `EvadeChance` 38 / 41; `TotalEHP` 12126.9 / 12748.1
- invoker-ice-strike-l93: `Spirit` 0 / 55; `SpiritUnreserved` -107 / -52
- shaman-bear-maul-l90: `LifeRegenRecovery` 17.4 / 0
- ritualist-blood-hunt-l90: `Life` 2701 / 2810; `Spirit` 50 / 62; `LifeUnreserved` 2701 / 2810; `SpiritUnreserved` -10 / 2; `LifeRegenRecovery` 11 / 12.5; `ManaRegenRecovery` 16.7 / 16.8; `StunThreshold` 2701 / 2810; `AilmentThreshold` 1351 / 1405; `PhysicalMaximumHitTaken` 3258 / 3383; `FireMaximumHitTaken` 12004 / 12489; `ColdMaximumHitTaken` 12004 / 12489; `LightningMaximumHitTaken` 12044 / 12529; `ChaosMaximumHitTaken` 12031 / 12522; `TotalEHP` 44224.7 / 46096.5

**Buffs** (10 campos)

- invoker-ice-strike-l93: `AverageDamage` 3901.8 / 4084.9; `TotalDPS` 21399.8 / 22404.4; `CombinedDPS` 21399.8 / 22404.4
- stormweaver-arc-l92: `ManaCost` 228 / 409
- maa-sword-mace-l90: `SpiritUnreserved` 25 / 55
- bloodmage-exsanguinate-l90: `AverageDamage` 6891.9 / 7470.0; `TotalDPS` 13990.6 / 15164.1; `CombinedDPS` 16459.6 / 17840.1
- varashta-fireball-l90: `ManaCost` 318 / 452
- amazon-spear-buckler-l91-grupo-no-conjunto1: `SpiritUnreserved` -10 / 20

**Itens** (26 campos)

- knight-cetro-l85: `Life` 1997 / 2665; `Mana` 526 / 742; `EnergyShield` 105 / 1133; `Str` 423 / 501; `Dex` 28 / 44; `Int` 78 / 125; `Armour` 1559 / 4477; `Evasion` 21 / 26; `FireResist` -29 / 75; `ColdResist` -29 / 72; `LightningResist` 7 / 75; `PhysicalDamageReduction` 14 / 31; `LifeUnreserved` 1997 / 2665; `ManaUnreserved` 526 / 742; `LifeRegenRecovery` 41.6 / 75.4; `ManaRegenRecovery` 21 / 50.5; `EnergyShieldRecharge` 13.1 / 0; `StunThreshold` 1997 / 3811.2; `AilmentThreshold` 1078.9 / 1439.6; `PhysicalMaximumHitTaken` 2247 / 4202; `FireMaximumHitTaken` 1629 / 13697; `ColdMaximumHitTaken` 1629 / 12384; `LightningMaximumHitTaken` 2190 / 13697; `ChaosMaximumHitTaken` 2050 / 3232; `TotalEHP` 2682.5 / 11943.7
- warbringer-totem-shield-l90: `TotalEHP` 49408.6 / 50149.8

**Minions** (7 campos)

- infernalist-skeletons-l92: `minion.Life` 3310 / 3085; `minion.EnergyShield` 272 / 254; `minion.Armour` 1329 / 1176; `minion.Evasion` 564 / 537; `minion.AverageDamage` 1192.0 / 1700.4; `minion.TotalDPS` 1776.1 / 2533.6; `minion.CombinedDPS` 1827.5 / 2582.9

**Núcleo** (13 campos)

- witchhunter-crossbow-l91: `Evasion` 5564 / 6471
- tactician-ballista-l90: `CritMultiplier` 2 / 2.15; `TotalDotDPS` 0 / 28.76
- shaman-bear-maul-l90: `AverageDamage` 17980.6 / 17861.5; `TotalDPS` 37935.4 / 37684.1; `TotalDotDPS` 250.7 / 222.8; `CombinedDPS` 38186.1 / 37907.0
- ritualist-blood-hunt-l90: `Str` 121 / 122; `Dex` 374 / 400; `Int` 14 / 15; `AverageDamage` 8214.4 / 8565.4; `TotalDPS` 15416.6 / 16075.3; `CombinedDPS` 15416.6 / 16075.3

## Causas das diferenças

Cada par (build, campo) que não fecha entra em **uma** causa, nesta ordem: (1) o que o próprio motor declara (campo sem módulo, skill principal que ele não calcula, custo não escrito); (2) a retirada de partes: a build é medida de novo, no PoB e no motor, sem uma parte por vez, e a causa é a parte cuja retirada fecha o campo. A soma das linhas é o total de campos em difere ou falta.

| # | Causa | Campos | Builds | Campos mais atingidos |
|---|---|---|---|---|
| 1 | persiste só com arma + skill principal (cálculo de base da skill, da arma ou do personagem) | 38 | 5 | Speed 4, AverageDamage 4, TotalDPS 4, CombinedDPS 4, CritChance 2 |
| 2 | interação árvore de passivas × itens que não são arma (retirar qualquer uma fecha: uma parte modifica o que a outra dá) | 22 | 4 | TotalEHP 2, Spirit 2, SpiritUnreserved 2, LifeRegenRecovery 2, EvadeChance 1 |
| 3 | árvore de passivas (e joias) | 11 | 5 | Evasion 2, TotalDotDPS 2, AverageDamage 2, TotalDPS 2, CombinedDPS 2 |
| 4 | outros grupos de skill (auras, heralds, curses, warcries, skills concedidas) | 10 | 6 | AverageDamage 2, TotalDPS 2, CombinedDPS 2, ManaCost 2, SpiritUnreserved 2 |
| 5 | só fecha com tudo retirado (causas em mais de uma parte ao mesmo tempo) | 9 | 3 | Life 1, LifeUnreserved 1, LifeRegenRecovery 1, StunThreshold 1, AilmentThreshold 1 |
| 6 | skill principal sem cálculo no motor (sem aviso em unmodelled) | 8 | 1 | Speed 1, HitChance 1, CritChance 1, CritMultiplier 1, AverageDamage 1 |
| 7 | supports do grupo principal | 7 | 2 | minion.Life 1, minion.EnergyShield 1, minion.Armour 1, minion.Evasion 1, AverageDamage 1 |
| 8 | interação supports do grupo principal × árvore de passivas (retirar qualquer uma fecha: uma parte modifica o que a outra dá) | 3 | 1 | AverageDamage 1, TotalDPS 1, CombinedDPS 1 |
| 9 | itens que não são arma (armadura, joalheria, frascos, charms) | 3 | 2 | Str 1, Dex 1, TotalEHP 1 |

Builds e pistas de cada causa (pista = linha de `unmodelled` da parte em causa, com o número de builds; "nenhuma" quer dizer que o motor leu tudo sem avisar e mesmo assim o número difere):

- **persiste só com arma + skill principal (cálculo de base da skill, da arma ou do personagem)** (38 campos)
  - builds: infiltrator-traps-l90, knight-cetro-l85, tactician-ballista-l90, warbringer-totem-shield-l90, witchhunter-crossbow-l91
  - pistas: `active_skill_requires_X_glory` (3); `vida e defesas do totem (TotemLife, TotemArmour...) não escritas` (2); `consume_X_heat_on_skill_use` (1); `lido e não usado [skill Load Explosive Shot]: CrossbowBoltCount (2 mod., de Skill:ExplosiveShotAmmoP` (1); `lido e não usado [skill Load Explosive Shot]: ReloadSpeed (1 mod., de Skill:ExplosiveShotAmmoPlayer)` (1); `armour_break_for_%_of_poison_damage_over_poison_duration` (1); `lido e não usado [skill Load Explosive Shot]: IgnoreFireResistance (1 mod., de Skill:SupportFirePene` (1); `lido e não usado [skill Load Explosive Shot]: IgniteFaster (1 mod., de Skill:SupportIgnitePlayerThre` (1)
  - skill principal: Explosive Shot (1); Shrapnel Trap (1); Siege Ballista (1); Shockwave Totem (1); Summon Squire (1)
- **interação árvore de passivas × itens que não são arma (retirar qualquer uma fecha: uma parte modifica o que a outra dá)** (22 campos)
  - builds: invoker-ice-strike-l93, ritualist-blood-hunt-l90, shaman-bear-maul-l90, witchhunter-crossbow-l91
  - pistas: `When you kill a Rare monster, you gain its Modifiers for 60 seconds` (1); `Life Recovery from Flasks can Overflow Maximum Life` (1); `lido e não usado: Damage (18 mod., de Item:Jewel 11753, Tree:14602, Tree:20008, Tree:20350 e mais 13` (1); `lido e não usado: ReloadSpeed (1 mod., de Item:Jewel 11753)` (1); `lido e não usado: AreaOfEffect (7 mod., de Item:Jewel 19598, Tree:11410, Tree:20830, Tree:3109 e mai` (1); `lido e não usado: ProjectileCount (2 mod., de Item:Weapon 1, Tree:29514)` (1); `lido e não usado: Weapon1:ReloadTime (1 mod., de Item:Weapon 1)` (1); `gain_X_rage_on_ignite_hit` (1)
- **árvore de passivas (e joias)** (11 campos)
  - builds: knight-cetro-l85, ritualist-blood-hunt-l90, shaman-bear-maul-l90, tactician-ballista-l90, witchhunter-crossbow-l91
  - pistas: `gain_X_rage_on_ignite_hit` (2); `lido e não usado: ProjectileSpeed (2 mod., de Tree:14602, Tree:60191)` (2); `defend_with_%_armour_against_critical_strikes` (2); `armour_break_+%_on_critical_strikes` (2); `lido e não usado: DetonationTime (1 mod., de Tree:29514)` (2); `lido e não usado: ArmourBreakFireDamageTaken (1 mod., de Tree:28542)` (1); `lido e não usado: FullyBrokenArmourEffect (1 mod., de Tree:28542)` (1); `%_maximum_life_as_focus` (1)
- **outros grupos de skill (auras, heralds, curses, warcries, skills concedidas)** (10 campos)
  - builds: amazon-spear-buckler-l91-grupo-no-conjunto1, bloodmage-exsanguinate-l90, invoker-ice-strike-l93, maa-sword-mace-l90, stormweaver-arc-l92, varashta-fireball-l90
  - pistas: `lido e não usado: CombatFrenzyCooldown (1 mod., de Skill:CombatFrenzyPlayer)` (2); `lido e não usado: Condition:CanInflictIncision (1 mod., de Skill:SupportBleedPlayerFour)` (2); `always_shock_wet_enemies` (2); `shock_nearby_enemy_base_area_of_effect_radius` (2); `support_%_chance_to_shock_nearby_enemy_on_shock` (2); `Buff Archmage: ManaCostBase com a tag PercentStat` (2); `feast_of_flesh_recover_X_life_per_corpse_consumed` (2); `feast_of_flesh_recover_X_mana_per_corpse_consumed` (2)
- **só fecha com tudo retirado (causas em mais de uma parte ao mesmo tempo)** (9 campos)
  - builds: infernalist-skeletons-l92, knight-cetro-l85, warbringer-totem-shield-l90
  - pistas: `active_skill_requires_X_glory` (2); `lido e não usado [inimigo]: ElementalResist (1 mod., de Skill:ElementalWeaknessPlayer)` (1); `anvil_grants_X_forged_in_flame_on_strike_hit` (1); `lido e não usado [skill Summon Squire]: RevivingMinion (1 mod., de Skill:SquireCompanionPlayer)` (1); `curse_apply_as_aura` (1); `curse_supported_by_blasphemy` (1); `skill_offering_targets_an_additional_skeleton` (1); `transfer_hexes_to_X_nearby_enemies_on_kill` (1)
  - skill principal: Summon Squire (1); Skeletal Arsonist (1); Shockwave Totem (1)
- **skill principal sem cálculo no motor (sem aviso em unmodelled)** (8 campos)
  - builds: maa-sword-mace-l90
  - pistas: `lógica própria da skill no PoB (preDamageFunc e afins) não portada: dano não escrito` (1); `display_attack_X_hits_with_both_weapons_while_dual_wielding` (1); `gain_x_rage_on_melee_hit: MinionModifier (LIST)` (1); `gain_x_rage_on_melee_hit: efeito global Condition:CanGainRage (buff/debuff)` (1); `support_rage_attack_damage_+%_final` (1); `always_shock_wet_enemies` (1); `shock_nearby_enemy_base_area_of_effect_radius` (1); `support_%_chance_to_shock_nearby_enemy_on_shock` (1)
  - skill principal: Cyclone (1)
- **supports do grupo principal** (7 campos)
  - builds: infernalist-skeletons-l92, varashta-fireball-l90
  - pistas: `lido e não usado [skill Fireball]: GemSupportLevel (1 mod., de Skill:SupportFireMasteryPlayer)` (1); `lido e não usado [skill Fireball]: IgnoreFireResistance (1 mod., de Skill:SupportFirePenetrationPlay` (1); `support_scouring_flame_ignite_art_variation` (1); `minion_elemental_resistance_%: MinionModifier (LIST)` (1); `feeding_frenzy_minion_damage_+%_final: MinionModifier (LIST)` (1); `feeding_frenzy_minion_damage_taken_+%_final: MinionModifier (LIST)` (1); `lido e não usado [skill Skeletal Arsonist Minion]: GemSupportLevel (2 mod., de Skill:SupportFireMast` (1); `supported_fire_skill_gem_level_+: SupportedGemProperty (LIST)` (1)
- **interação supports do grupo principal × árvore de passivas (retirar qualquer uma fecha: uma parte modifica o que a outra dá)** (3 campos)
  - builds: titan-earthquake-l92
  - pistas: `lido e não usado [skill Earthquake]: AftershockChance (1 mod., de Skill:SupportAftershockChancePlaye` (1); `warcry_bypass_cooldown_spending_X_rage_instead_of_endurance_charge` (1); `support_momentum_distance_travelled_to_gain_momentum` (1); `armour_break_+%_on_critical_strikes` (1); `lido e não usado: ParryDebuffDuration (2 mod., de Tree:20827, Tree:29558)` (1); `parry_area_of_effect_+%` (1); `lido e não usado: SurroundedArea (1 mod., de Tree:24766)` (1); `lido e não usado: EmpoweredIncrease (2 mod., de Tree:26070, Tree:62216)` (1)
- **itens que não são arma (armadura, joalheria, frascos, charms)** (3 campos)
  - builds: knight-cetro-l85, warbringer-totem-shield-l90
  - pistas: `linha com faixa e {range} (itemLib.applyRange não portado): (20-30)% increased Mana Regeneration Rat` (1); `linha com faixa e {range} (itemLib.applyRange não portado): (27-32)% increased Spell Damage` (1); `linha com faixa e {range} (itemLib.applyRange não portado): (40-49)% increased Mana Regeneration Rat` (1); `linha com faixa e {range} (itemLib.applyRange não portado): +(168-236) to Accuracy Rating` (1); `linha com faixa e {range} (itemLib.applyRange não portado): +(25-27) to Strength` (1); `linha com faixa e {range} (itemLib.applyRange não portado): +(52-61) to maximum Energy Shield` (1); `linha com faixa e {range} (itemLib.applyRange não portado): (22-27)% increased Charm Effect Duration` (1); `linha com faixa e {range} (itemLib.applyRange não portado): (23-28)% increased Flask Life Recovery r` (1)

### O que o motor declara como não modelado (`unmodelled`)

Pistas para as causas acima. Uma linha aqui não prova diferença (muitos stats de skill são só visuais), e várias diferenças não têm linha nenhuma: o motor lê o modificador e não o aplica, sem avisar.

| Tipo | Builds | Linhas distintas | Exemplos (vezes) |
|---|---|---|---|
| stat da skill sem tradução (a maioria é visual ou de alvo, sem efeito no número) | 51 | 592 | `is_area_damage` (164); `movement_speed_acceleration_+%_per_second_while_performing_action` (157); `movement_speed_while_performing_action_locked_duration_%` (154); `precise_cursor_targeting_uses_contact_point_height_offset` (86) |
| linha de nó da árvore sem tradução | 46 | 254 | `ambushing_skill_damage_+%` (16); `armour_break_+%_on_critical_strikes` (12); `parry_area_of_effect_+%` (11); `parry_stun_threshold_+%_during_parry` (11) |
| stat de support sem tradução | 36 | 74 | `curse_apply_as_aura` (7); `curse_supported_by_blasphemy` (7); `support_rage_attack_damage_+%_final` (6); `skill_rapid_fire_repeats_per_broken_seal` (6) |
| linha de item sem tradução | 27 | 126 | `lido e não usado: Weapon1:ReloadTime (1 mod., de Item:Weapon 1)` (4); `lido e não usado: UnarmedRange (1 mod., de Item:Weapon 1)` (3); `Ambushing Strikes are Lunaris Boosted` (3); `On Killing a Rare monster, a random Linked Minion gains its Modifiers for 60 seconds` (2) |
| stat de skill com mod LIST ou Multiplier composto | 20 | 24 | `gain_x_rage_on_melee_hit: MinionModifier (LIST)` (6); `minion_skill_physical_damage_%_to_convert_to_fire: MinionModifier (LIST)` (3); `supported_minion_skill_gem_level_+: SupportedGemProperty (LIST)` (3); `wind_dancer_area_of_effect_+%_final_per_stage: AreaOfEffect com a tag Multiplier (outro ator ou limite variáve` (3) |
| efeito global de skill (buff, debuff, warcry) não aplicado | 18 | 11 | `herald_of_thunder_storm_max_hits: efeito global HeraldOfThunderHits (buff/debuff)` (5); `Armour: efeito global (buff/debuff) não aplicado` (2); `gain_x_rage_on_melee_hit: efeito global Condition:CanGainRage (buff/debuff)` (2); `apply_X_incision_on_hit: efeito global Condition:CanInflictIncision (buff/debuff)` (2) |
| nó "+5 to any Attribute" sem escolha no XML (no PoB também não dá nada: não é diferença) | 4 | 1 | `+5 to any Attribute sem escolha em attribute_choices` (75) |
| skill: vida e defesas do totem (TotemLife, TotemArmour...) não escritas | 4 | 1 | `vida e defesas do totem (TotemLife, TotemArmour...) não escritas` (4) |
| minion: limite declarado | 3 | 17 | `supported_minion_skill_gem_level_+: SupportedGemProperty (LIST)` (3); `is_area_damage` (3); `minions_are_gigantic: MinionModifier (LIST)` (2); `skill_added_attack_time_by_distance_ms` (2) |
| skill: efeito fora dos dados | 2 | 2 | `efeito fora dos dados: CommandDeathFromAbovePlayer` (1); `efeito fora dos dados: CommandSkeletalArsonistPlayer` (1) |
| skill: leech não escrito | 2 | 1 | `leech não escrito: conversão de leech entre tipos de dano (LeechBasedOn...) não portada` (2) |
| defesa: regras por slot (DoubleBodyArmourDefence, Unbreakable, SlotName) | 1 | 1 | `conversão de/para Life (ExtraLife, LifeConvertTo*)` (1) |
| skill: Main Hand weapon is not usable with this skill | 1 | 1 | `Main Hand weapon is not usable with this skill` (1) |
| skill: lógica própria da skill no PoB (preDamageFunc e afins) não portada | 1 | 1 | `lógica própria da skill no PoB (preDamageFunc e afins) não portada: dano não escrito` (1) |

## Placar por build

| Build | Classe | Nível | Skill principal | Nós (1.0 / origem) | ok | difere | falta | Não fecham |
|---|---|---|---|---|---|---|---|---|
| knight-squire-l92 | Duelist / Knight | 92 | Raise Shield | 125 / 125 | 40 | 0 | 0 |  |
| duelist-maa-l15 | Duelist / Master at Arms | 15 | Herald of Thunder | 20 / 20 | 32 | 0 | 0 |  |
| duelist-maa-l30 | Duelist / Master at Arms | 30 | Herald of Thunder | 42 / 42 | 40 | 0 | 0 |  |
| duelist-maa-l45 | Duelist / Master at Arms | 45 | Herald of Thunder | 63 / 63 | 40 | 0 | 0 |  |
| duelist-maa-l65 | Duelist / Master at Arms | 65 | Herald of Thunder | 97 / 97 | 40 | 0 | 0 |  |
| duelist-maa-l75 | Duelist / Master at Arms | 75 | Herald of Thunder | 108 / 108 | 40 | 0 | 0 |  |
| infernalist-ed-l15 | Witch / Infernalist | 15 | Essence Drain | 20 / 20 | 40 | 0 | 0 |  |
| infernalist-ed-l45 | Witch / Infernalist | 45 | Essence Drain | 62 / 62 | 40 | 0 | 0 |  |
| infernalist-ed-l75 | Witch / Infernalist | 75 | Essence Drain | 108 / 108 | 40 | 0 | 0 |  |
| infernalist-flamewall-l33 | Witch / Infernalist | 33 | Flame Wall | 44 / 44 | 40 | 0 | 0 |  |
| infernalist-flamewall-l65 | Witch / Infernalist | 65 | Flame Wall | 96 / 96 | 40 | 0 | 0 |  |
| lich-ed-l32 | Witch / Lich | 32 | Essence Drain | 29 / 41 | 40 | 0 | 0 |  |
| lich-ed-l64 | Witch / Lich | 64 | Essence Drain | 46 / 87 | 40 | 0 | 0 |  |
| lich-ed-l90 | Witch / Lich | 90 | Essence Drain | 46 / 87 | 40 | 0 | 0 |  |
| oracle-totem-arc-l30 | Druid / Oracle | 30 | Spell Totem | 41 / 41 | 40 | 0 | 0 |  |
| oracle-totem-arc-l60 | Druid / Oracle | 60 | Spell Totem | 77 / 81 | 40 | 0 | 0 |  |
| oracle-plant-l45 | Druid / Oracle | 45 | Entangle | 62 / 62 | 40 | 0 | 0 |  |
| oracle-plant-l90 | Druid / Oracle | 90 | Entangle | 72 / 87 | 40 | 0 | 0 |  |
| oracle-werewolf-l73 | Druid / Oracle | 73 | Cross Slash | 86 / 114 | 40 | 0 | 0 |  |
| shaman-volcano-l30 | Druid / Shaman | 30 | Volcano | 41 / 41 | 40 | 0 | 0 |  |
| shaman-volcano-l75 | Druid / Shaman | 75 | Volcano | 107 / 107 | 40 | 0 | 0 |  |
| spiritwalker-twister-l45 | Huntress / Spirit Walker | 45 | Twister | 61 / 61 | 40 | 0 | 0 |  |
| spiritwalker-twister-l75 | Huntress / Spirit Walker | 75 | Twister | 107 / 107 | 40 | 0 | 0 |  |
| spiritwalker-wolfpack-l60 | Huntress / Spirit Walker | 60 | Wolf Pack | 61 / 76 | 54 | 0 | 0 |  |
| spiritwalker-wolfpack-l90 | Huntress / Spirit Walker | 90 | Wolf Pack | 67 / 85 | 54 | 0 | 0 |  |
| smith-shieldwall-l33 | Warrior / Smith of Kitava | 33 | Shield Wall | 29 / 44 | 40 | 0 | 0 |  |
| smith-shieldwall-l75 | Warrior / Smith of Kitava | 75 | Shield Wall | 44 / 108 | 40 | 0 | 0 |  |
| gemling-molten-blast-l80 | Mercenary / Gemling Legionnaire | 80 | Molten Blast | 28 / 28 | 40 | 0 | 0 |  |
| titan-molten-blast-l60 | Warrior / Titan | 60 | Molten Blast | 28 / 28 | 40 | 0 | 0 |  |
| warbringer-shieldwall-l70 | Warrior / Warbringer | 70 | Shield Wall | 2 / 2 | 40 | 0 | 0 |  |
| monk-falling-thunder-l14 | Monk / None | 14 | Falling Thunder | 14 / 14 | 40 | 0 | 0 |  |
| knight-cetro-l85 | Duelist / Knight | 85 | Summon Squire | 133 / 133 | 15 | 25 | 0 | Life, Mana, EnergyShield, Str, Dex, Int, Armour, Evasion, FireResist, ColdResist, LightningResist, PhysicalDamageReduction, LifeUnreserved, ManaUnreserved, LifeRegenRecovery, ManaRegenRecovery, EnergyShieldRecharge, StunThreshold, AilmentThreshold, PhysicalMaximumHitTaken, FireMaximumHitTaken, ColdMaximumHitTaken, LightningMaximumHitTaken, ChaosMaximumHitTaken, TotalEHP |
| titan-earthquake-l92 | Warrior / Titan | 92 | Earthquake | 125 / 125 | 37 | 3 | 0 | AverageDamage, TotalDPS, CombinedDPS |
| warbringer-totem-shield-l90 | Warrior / Warbringer | 90 | Shockwave Totem | 123 / 123 | 32 | 8 | 0 | TotalEHP, Speed, HitChance, CritChance, AverageDamage, TotalDPS, CombinedDPS, ManaCost |
| deadeye-lightning-arrow-l92 | Ranger / Deadeye | 92 | Lightning Arrow | 125 / 125 | 40 | 0 | 0 |  |
| pathfinder-poison-l90 | Ranger / Pathfinder | 90 | Poisonburst Arrow | 123 / 123 | 40 | 0 | 0 |  |
| witchhunter-crossbow-l91 | Mercenary / Witchhunter | 91 | Explosive Shot | 124 / 124 | 33 | 7 | 0 | Evasion, EvadeChance, TotalEHP, Speed, AverageDamage, TotalDPS, CombinedDPS |
| tactician-ballista-l90 | Mercenary / Tactician | 90 | Siege Ballista | 123 / 123 | 32 | 8 | 0 | Speed, CritChance, CritMultiplier, AverageDamage, TotalDPS, TotalDotDPS, CombinedDPS, ManaCost |
| invoker-ice-strike-l93 | Monk / Invoker | 93 | Ice Strike | 126 / 126 | 35 | 5 | 0 | Spirit, SpiritUnreserved, AverageDamage, TotalDPS, CombinedDPS |
| stormweaver-arc-l92 | Sorceress / Stormweaver | 92 | Arc | 125 / 125 | 39 | 1 | 0 | ManaCost |
| assassin-dual-daggers-l92 | Shadow / Assassin | 92 | Viper Strike | 125 / 125 | 40 | 0 | 0 |  |
| infiltrator-traps-l90 | Shadow / Infiltrator | 90 | Shrapnel Trap | 123 / 123 | 35 | 5 | 0 | Speed, AverageDamage, TotalDPS, TotalDotDPS, CombinedDPS |
| infernalist-skeletons-l92 | Witch / Infernalist | 92 | Skeletal Arsonist | 125 / 125 | 47 | 7 | 0 | minion.Life, minion.EnergyShield, minion.Armour, minion.Evasion, minion.AverageDamage, minion.TotalDPS, minion.CombinedDPS |
| abyssal-lich-bonestorm-l90 | Witch / Abyssal Lich | 90 | Bonestorm | 115 / 115 | 40 | 0 | 0 |  |
| maa-sword-mace-l90 | Duelist / Master at Arms | 90 | Cyclone | 123 / 123 | 31 | 1 | 8 | SpiritUnreserved, Speed*, HitChance*, CritChance*, CritMultiplier*, AverageDamage*, TotalDPS*, TotalDotDPS*, CombinedDPS* |
| shaman-bear-maul-l90 | Druid / Shaman | 90 | Maul | 123 / 123 | 35 | 5 | 0 | LifeRegenRecovery, AverageDamage, TotalDPS, TotalDotDPS, CombinedDPS |
| bloodmage-exsanguinate-l90 | Witch / Blood Mage | 90 | Exsanguinate | 123 / 123 | 37 | 3 | 0 | AverageDamage, TotalDPS, CombinedDPS |
| ritualist-blood-hunt-l90 | Huntress / Ritualist | 90 | Blood Hunt | 123 / 123 | 20 | 20 | 0 | Life, Spirit, Str, Dex, Int, LifeUnreserved, SpiritUnreserved, LifeRegenRecovery, ManaRegenRecovery, StunThreshold, AilmentThreshold, PhysicalMaximumHitTaken, FireMaximumHitTaken, ColdMaximumHitTaken, LightningMaximumHitTaken, ChaosMaximumHitTaken, TotalEHP, AverageDamage, TotalDPS, CombinedDPS |
| varashta-fireball-l90 | Sorceress / Disciple of Varashta | 90 | Fireball | 123 / 123 | 36 | 4 | 0 | AverageDamage, TotalDPS, CombinedDPS, ManaCost |
| amazon-spear-buckler-l91 | Huntress / Amazon | 91 | Lightning Spear | 124 / 124 | 40 | 0 | 0 |  |
| amazon-spear-buckler-l91-grupo-no-conjunto1 | Huntress / Amazon | 91 | Lightning Spear | 124 / 124 | 39 | 1 | 0 | SpiritUnreserved |

`*` = falta. A skill principal é a primeira gem do grupo `mainSocketGroup` do XML (nos Duelist é o Herald of Thunder que o autor deixou selecionado; no Knight é o Raise Shield; em `knight-cetro-l85` é o grupo do Summon Squire, que o PoB não calcula: dano do jogador 0).

## Placar por campo

| Campo | ok | difere | falta | sem gabarito | Erro relativo mediano (difere) | Pior |
|---|---|---|---|---|---|---|
| Life | 49 | 2 | 0 | 0 | 14.5% | 25% (knight-cetro-l85) |
| Mana | 50 | 1 | 0 | 0 | 29.1% | 29% (knight-cetro-l85) |
| EnergyShield | 50 | 1 | 0 | 0 | 90.7% | 91% (knight-cetro-l85) |
| Spirit | 49 | 2 | 0 | 0 | 59.7% | 100% (invoker-ice-strike-l93) |
| Str | 49 | 2 | 0 | 0 | 8.2% | 16% (knight-cetro-l85) |
| Dex | 49 | 2 | 0 | 0 | 21.4% | 36% (knight-cetro-l85) |
| Int | 49 | 2 | 0 | 0 | 22.1% | 38% (knight-cetro-l85) |
| Armour | 50 | 1 | 0 | 0 | 65.2% | 65% (knight-cetro-l85) |
| Evasion | 49 | 2 | 0 | 0 | 16.6% | 19% (knight-cetro-l85) |
| FireResist | 50 | 1 | 0 | 0 | 138.7% | 139% (knight-cetro-l85) |
| ColdResist | 50 | 1 | 0 | 0 | 140.3% | 140% (knight-cetro-l85) |
| LightningResist | 50 | 1 | 0 | 0 | 90.7% | 91% (knight-cetro-l85) |
| ChaosResist | 51 | 0 | 0 | 0 |  |  |
| BlockChance | 51 | 0 | 0 | 0 |  |  |
| EvadeChance | 50 | 1 | 0 | 0 | 7.3% | 7% (witchhunter-crossbow-l91) |
| PhysicalDamageReduction | 50 | 1 | 0 | 0 | 54.8% | 55% (knight-cetro-l85) |
| LifeUnreserved | 49 | 2 | 0 | 0 | 14.5% | 25% (knight-cetro-l85) |
| ManaUnreserved | 50 | 1 | 0 | 0 | 29.1% | 29% (knight-cetro-l85) |
| SpiritUnreserved | 47 | 4 | 0 | 0 | 127.9% | 600% (ritualist-blood-hunt-l90) |
| LifeRegenRecovery | 48 | 3 | 0 | 0 | 28.4% | 45% (knight-cetro-l85) |
| ManaRegenRecovery | 49 | 2 | 0 | 0 | 29.5% | 58% (knight-cetro-l85) |
| EnergyShieldRecharge | 50 | 1 | 0 | 0 |  |  |
| StunThreshold | 49 | 2 | 0 | 0 | 25.7% | 48% (knight-cetro-l85) |
| AilmentThreshold | 49 | 2 | 0 | 0 | 14.4% | 25% (knight-cetro-l85) |
| PhysicalMaximumHitTaken | 49 | 2 | 0 | 0 | 25.1% | 47% (knight-cetro-l85) |
| FireMaximumHitTaken | 49 | 2 | 0 | 0 | 46.0% | 88% (knight-cetro-l85) |
| ColdMaximumHitTaken | 49 | 2 | 0 | 0 | 45.4% | 87% (knight-cetro-l85) |
| LightningMaximumHitTaken | 49 | 2 | 0 | 0 | 43.9% | 84% (knight-cetro-l85) |
| ChaosMaximumHitTaken | 49 | 2 | 0 | 0 | 20.2% | 37% (knight-cetro-l85) |
| TotalEHP | 47 | 4 | 0 | 0 | 4.5% | 78% (knight-cetro-l85) |
| EffectiveMovementSpeedMod | 51 | 0 | 0 | 0 |  |  |
| Speed | 45 | 4 | 1 | 1 | 90.4% | 124% (warbringer-totem-shield-l90) |
| HitChance | 48 | 1 | 1 | 1 | 11.1% | 11% (warbringer-totem-shield-l90) |
| CritChance | 47 | 2 | 1 | 1 | 100.0% | 100% (warbringer-totem-shield-l90) |
| CritMultiplier | 48 | 1 | 1 | 1 | 7.0% | 7% (tactician-ballista-l90) |
| AverageDamage | 39 | 10 | 1 | 1 | 6.1% | 100% (witchhunter-crossbow-l91) |
| TotalDPS | 39 | 10 | 1 | 1 | 6.1% | 100% (witchhunter-crossbow-l91) |
| TotalDotDPS | 46 | 3 | 1 | 1 | 100.0% | 100% (tactician-ballista-l90) |
| CombinedDPS | 40 | 10 | 1 | 0 | 6.1% | 100% (witchhunter-crossbow-l91) |
| ManaCost | 46 | 4 | 0 | 1 | 29.6% | 44% (stormweaver-arc-l92) |
| minion.Life | 2 | 1 | 0 | 0 | 7.3% | 7% (infernalist-skeletons-l92) |
| minion.EnergyShield | 2 | 1 | 0 | 0 | 7.1% | 7% (infernalist-skeletons-l92) |
| minion.Armour | 2 | 1 | 0 | 0 | 13.0% | 13% (infernalist-skeletons-l92) |
| minion.Evasion | 2 | 1 | 0 | 0 | 5.0% | 5% (infernalist-skeletons-l92) |
| minion.FireResist | 3 | 0 | 0 | 0 |  |  |
| minion.ColdResist | 3 | 0 | 0 | 0 |  |  |
| minion.LightningResist | 3 | 0 | 0 | 0 |  |  |
| minion.ChaosResist | 3 | 0 | 0 | 0 |  |  |
| minion.Speed | 3 | 0 | 0 | 0 |  |  |
| minion.HitChance | 3 | 0 | 0 | 0 |  |  |
| minion.CritChance | 3 | 0 | 0 | 0 |  |  |
| minion.AverageDamage | 2 | 1 | 0 | 0 | 29.9% | 30% (infernalist-skeletons-l92) |
| minion.TotalDPS | 2 | 1 | 0 | 0 | 29.9% | 30% (infernalist-skeletons-l92) |
| minion.CombinedDPS | 2 | 1 | 0 | 0 | 29.2% | 29% (infernalist-skeletons-l92) |

## A diferença vem do importador?

Conferência de 2026-12-24 02:36:20 (`python calc/tools/import/verify.py --codes`): para cada XML, a build importada é comparada com o que o PoB tem depois de abrir o mesmo arquivo: classe, ascendência, nível, nós alocados, item por slot, gems de cada grupo (nome, nível, qualidade, ligada), grupo principal e cada `<Input>` da config.

- Builds dos casos (`oracle/builds/reais/`, salvas pelo PoB 0.27): **51 de 51 iguais**.
- Os outros XMLs da máquina (`builds-teste/` e `oracle/builds/squire.xml`, quase todos salvos por versão antiga do PoB): 107 de 117 iguais.
  - `builds-teste/duelist-master-at-arms-starter/L15.xml`: slots: só no PoB [], só no importador ['Weapon 1']
  - `builds-teste/ninja-2c6b6-oracle-werewolf-gear-branco-l73.xml`: grupos de skill: PoB 11, importador 12
  - `builds-teste/starter-warrior-shieldwall-smith/L15.xml`: grupo 3: PoB [('Raise Shield', 5, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)], importador [('Raise Shield', 1, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)]
  - `builds-teste/starter-warrior-shieldwall-smith/L22.xml`: grupo 4: PoB [('Raise Shield', 7, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)], importador [('Raise Shield', 1, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)]
  - `builds-teste/starter-warrior-shieldwall-smith/L30.xml`: grupo 5: PoB [('Raise Shield', 8, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)], importador [('Raise Shield', 1, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)]
  - `builds-teste/starter-warrior-shieldwall-smith/L31.xml`: grupo 7: PoB [('Raise Shield', 9, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)], importador [('Raise Shield', 1, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)]
  - `builds-teste/starter-warrior-shieldwall-smith/L33.xml`: grupo 7: PoB [('Raise Shield', 9, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)], importador [('Raise Shield', 1, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)]
  - `builds-teste/starter-warrior-shieldwall-smith/L45.xml`: grupo 7: PoB [('Raise Shield', 11, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)], importador [('Raise Shield', 1, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)]
  - `builds-teste/starter-warrior-shieldwall-smith/L46.xml`: grupo 7: PoB [('Raise Shield', 12, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)], importador [('Raise Shield', 1, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)]
  - `builds-teste/starter-warrior-shieldwall-smith/L60.xml`: grupo 7: PoB [('Raise Shield', 14, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)], importador [('Raise Shield', 1, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)]
- Em 106 XMLs o PoB refaz ou cria grupos de skill concedidos (item, nó, ataque básico) ao calcular; isso não é contado como diferença do importador (ver Limites).
- Código de importação (`*.codigo-pob.txt`): 100 de 100 dão a mesma build do XML ao lado.

Limites conhecidos do importador (o motor recebe o que o XML guarda):

- **Skills concedidas.** O PoB refaz os grupos com `source` (item, nó, ataque básico) a cada cálculo: cria os que faltam num XML antigo, funde grupos de versões antigas e limita o nível da skill pelo nível do personagem (um cajado com "Grants Skill: Level 20 Firebolt" num personagem de nível 15 usa o Firebolt no nível 5, e o XML guarda 20). O importador entrega os grupos como estão no XML e os lista em `Imported::granted_groups`; recriar e limitar é trabalho do motor. Nos casos daqui os XMLs foram salvos pelo PoB 0.27, então os grupos existem todos.
- **Conjunto de armas do grupo principal.** O PoB calcula a build no conjunto de armas do grupo principal (`CalcSetup.lua`: `env.weaponSet = GetSocketGroupWeaponSet(mainSocketGroup)`, `SkillsTab.lua`): se o grupo está desligado para o conjunto ativo do ItemSet (`set2="false"`), vale o primeiro conjunto em que está ligado. O importador faz o mesmo desde esta rodada (caso `amazon-spear-buckler-l91-grupo-no-conjunto1`). Os **outros** grupos ligados só a um conjunto que não é o usado são importados como grupos comuns, com aviso: a `Build` não guarda a que conjunto um grupo pertence, e o PoB calcula as skills deles com as armas do conjunto deles.
- **Variante de nó (`<VariantOverride nodeId effectId>`).** Nós com `isMultipleChoiceVariant` na árvore 1.0 (196: Bannerlord do Knight, Tattoos e Clan Relics do Duelist...) guardam no XML qual opção o autor escolheu. A `Build` não tem onde pôr a escolha e `gamedata/1.0/passives.json` traz esses nós sem as opções (sem stats): fica o aviso, e o nó não dá nada no motor. Em `knight-cetro-l85` são 9 nós.
- **Segunda skill ativa da mesma gem (`mainActiveSkill` > 1).** Numa gem de totem o PoB tem duas skills ativas: a que invoca o totem e a que o totem usa. As builds de totem daqui medem a segunda (`mainActiveSkill="2"`). Na `Build` a skill medida é a primeira gem do grupo e não há índice de efeito dentro da gem: fica o aviso e o motor mede o que ele faz para a gem.
- **Item de base desconhecida.** O PoB deixa o slot vazio; o importador entrega o texto e o módulo de itens decide.
- **O que não cabe na `Build`** volta como aviso (lista abaixo), não some.

Avisos do importador nestas builds (tipo: ocorrências):

- N grupos de skill concedidos (item, nó ou ataque básico) importados como o XML os guarda; o PoB os recria da fonte ao ca: 46
- notas da build (N caracteres) não importadas: 23
- N itens do XML fora do conjunto ativo (não equipados) não importados: 18
- <Overrides>: 10
- N grupos de skill ligados só a outro conjunto de armas que não o ativo (N): 8
- joia (item N) num socket não alocado (N): 5
- grupo principal (N): 4
- N nós ligados a um conjunto de armas: 2
- conjunto de armas N ativo no ItemSet, mas o grupo principal está desligado para ele: 2
- conjunto de armas N ativo: 2
- N grupos de skill marcados como removidos (skills de item apagadas pelo autor) não importados: 1

## Summon Squire: o que um código do PoB traz

Vale para um código de importação do PoB tirado do poe.ninja, para o XML salvo pelo PoB e para um personagem importado pela API da GGG (`oracle/builds/reais/knight-squire-l92.xml`, `knight-cetro-l85.xml`).

Traz:

- o nó de ascendência alocado (52006) e, por ele, um grupo de skill **do jogador** com `source="Tree:52006"`: a gem `Summon Squire` com nível e qualidade e as gems que o autor encaixou no Squire (em `knight-cetro-l85`: Sunder, Rapid Attacks II, Rage III, Molten Forge), todas no mesmo grupo, sem dizer qual é a skill ativa do Squire e quais são os supports dela;
- os itens, a árvore, a config e os outros grupos do personagem.

Não traz:

- **o equipamento do Squire.** O ItemSet do PoB 0.27 não tem slot de companion (os slots são os do personagem: armas dos três conjuntos, armadura, joalheria, charms, frascos). O JSON da API da GGG tem o campo `squire` com 6 itens (`MercenaryCompanionWeapon`, `Offhand`, `Helm`, `BodyArmour`, `Gloves`, `Boots`; conferido em `builds-teste/knight-cetro-l85-ggg.json`), e o importador de personagem do PoB não o lê: o XML sai sem esses itens;
- os atributos, o nível efetivo e o número do Squire: o PoB 0.27 não calcula o Squire (`calc/docs/squire.md`), então não há gabarito do PoB para ele.

O que o importador faz: entrega o grupo como está no XML, marcado em `Imported::granted_groups`, e deixa `Build::companions` vazio. Não inventa equipamento. O equipamento do Squire só entra quando vem de outra fonte escrita à mão (`oracle/builds/squire-companion.json`, lido pelo autor no poe.ninja em 2026-12-23), fora do importador.

## De onde vêm as builds

`calc/oracle/builds/reais/*.xml`, feitas por `python calc/tools/import/make_real_builds.py` a partir de `builds-teste/` (só leitura) e de `oracle/builds/squire.xml`. O motor só tem a árvore 1.0 e quase todos os XMLs da máquina estão na 0.5, que o PoB 0.27 abre na árvore 0.5. Por isso cada build foi aberta no PoB com a árvore trocada para 1.0 (ficam os nós que existem e continuam ligados) e salva de novo pelo próprio PoB. Itens, gems, nível e config são os do original; a coluna "Nós" do placar diz quantos nós ficaram. Origem e sha1 de cada uma em `oracle/builds/reais/manifesto.json`.

**Builds novas** (`grupo: 1.0-fim-de-jogo` no manifesto e no caso), feitas por `python calc/tools/import/make_endgame_builds.py`, todas nativas da árvore 1.0 e salvas pelo PoB 0.27:

- `knight-cetro-l85`: personagem real, do JSON da API da GGG guardado em `builds-teste/` e importado pelo código de importação de personagem do próprio PoB (`src/lab/snapshot_import.py`).
- As outras: montadas no laboratório do Finder a partir de `tools/import/endgame_specs.py`. Nenhuma build foi baixada de site. A árvore cresce pelo caminho mais curto até os nós cujo texto casa com os alvos do spec, com os 8 pontos de ascendência; "+5 to any Attribute" recebe a escolha no XML; cada item é um raro com afixos reais da base (`gamedata/1.0/items.json`, no topo da faixa do tier mais alto, até 3 prefixos e 3 sufixos, runas nos sockets) ou um unique do PoB na versão atual com os rolls no máximo (`tools/import/labgear.py`); as joias vão nos sockets alocados. São builds **legais para o PoB, não builds de jogador**: servem para pôr na frente do motor o que as 31 anteriores não tinham (nível 90+, uniques, joias, runas, ascendências da 1.0, dois conjuntos de armas, totem, trap, minion), não para dizer quanto dano uma build boa dá.
- `make_real_builds.py` regrava o manifesto e os casos das 31 anteriores: rode `make_endgame_builds.py` depois dele para repor as novas.

| Build nova | O que tem | Uniques | Joias | Runas | Conjunto ativo | Armas no conjunto 2 |
|---|---|---|---|---|---|---|
| knight-cetro-l85 | personagem real (JSON da API da GGG, importado pelo PoB): cetro + escudo, Summon Squire concedido pela árvore | 3 | 0 | 7 | 1 | 0 |
| titan-earthquake-l92 | ataque de slam com maça de duas mãos (Earthquake), warcry, 2 uniques, joia Time-Lost | 2 | 3 | 7 | 1 | 0 |
| warbringer-totem-shield-l90 | totem de ataque (Shockwave Totem) com maça de uma mão e escudo, warcries, unique | 1 | 2 | 7 | 1 | 0 |
| deadeye-lightning-arrow-l92 | ataque de arco (Lightning Arrow) com aljava, frenzy charges, mark, 2 uniques | 2 | 3 | 7 | 1 | 0 |
| pathfinder-poison-l90 | ataque de arco com poison (Poisonburst Arrow), curse, herald, 2 uniques | 2 | 2 | 7 | 1 | 0 |
| witchhunter-crossbow-l91 | besta com munição (Explosive Shot) e granadas, 2 uniques | 2 | 2 | 7 | 1 | 0 |
| tactician-ballista-l90 | totens de besta (Siege Ballista, Artillery Ballista), banner, 2 uniques | 2 | 2 | 7 | 1 | 0 |
| invoker-ice-strike-l93 | ataque de bastão (Ice Strike), gatilho (Cast on Critical + Comet), power e frenzy charges, 2 uniques, joia Time-Lost | 2 | 3 | 7 | 1 | 0 |
| stormweaver-arc-l92 | spell (Arc) com varinha e foco, Energy Shield, Archmage, gatilho por ailment, 2 uniques | 2 | 3 | 7 | 1 | 0 |
| assassin-dual-daggers-l92 | classe da 1.0: duas adagas (Viper Strike), poison e crítico, mark concedido pela ascendência, 2 uniques | 2 | 3 | 7 | 1 | 0 |
| infiltrator-traps-l90 | classe da 1.0: armadilhas (Shrapnel Trap, Fire Trap) com adaga, unique | 1 | 2 | 6 | 1 | 0 |
| infernalist-skeletons-l92 | minions como skill principal (Skeletal Arsonist), cetro e escudo, offering, 2 uniques | 2 | 3 | 7 | 1 | 0 |
| abyssal-lich-bonestorm-l90 | ascendência da 1.0: spell físico canalizado (Bonestorm) com cajado unique, curses (Blasphemy), Energy Shield | 2 | 2 | 7 | 1 | 0 |
| maa-sword-mace-l90 | classe da 1.0: espada + maça de uma mão (tipos diferentes), Cyclone; segundo conjunto guardado com espada de duas mãos | 1 | 2 | 9 | 1 | 1 |
| shaman-bear-maul-l90 | ataque em forma de urso com talismã (Maul, Furious Slam), Rage, warcry, unique | 1 | 2 | 7 | 1 | 0 |
| bloodmage-exsanguinate-l90 | spell físico pago com Life (Exsanguinate, Reap), crítico, curse, cajado raro, unique | 1 | 2 | 7 | 1 | 0 |
| ritualist-blood-hunt-l90 | lança e broquel unique (Blood Hunt, Rake), bleed, terceiro anel da ascendência, 2 uniques | 2 | 2 | 7 | 1 | 0 |
| varashta-fireball-l90 | ascendência da 1.0: spell de fogo (Fireball) com cajado, skills concedidas pela ascendência, Energy Shield, unique | 1 | 2 | 7 | 1 | 0 |
| amazon-spear-buckler-l91 | lança e broquel com o SEGUNDO conjunto de armas ativo (lança unique + broquel), Lightning Spear, frenzy charges | 1 | 2 | 9 | 2 | 2 |
| amazon-spear-buckler-l91-grupo-no-conjunto1 | a build da Amazon com o conjunto 2 ativo no ItemSet e o grupo principal ligado só ao conjunto 1: o PoB calcula no conjunto 1 | 1 | 2 | 9 | 2 | 2 |

