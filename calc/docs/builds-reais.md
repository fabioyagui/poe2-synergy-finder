# Builds reais: o motor contra o PoB

Rodada de **2026-12-23 22:21** (hora local), PoB PathOfBuilding-PoE2-0.27.0, dados do motor 1.0. Gerado por `python calc/tools/import/report.py`; não edite à mão.

O que é medido: cada build é um XML do PoB. O PoB do Finder abre o arquivo e o motor o importa com `calc-import`; os dois calculam e os campos são comparados com a tolerância do teste de gabarito (0,5% ou 0,06). `falta` = o motor não escreveu o campo; `sem gabarito` = o PoB não devolveu o campo.

## Placar agregado

- Builds: **31**. Campos com gabarito: **1260** (ok **1226** = 97.3%, difere **31**, falta **3**); sem gabarito: 8.
- Builds com todos os campos ok: **21**; com todos ok fora `EffectiveMovementSpeedMod`: **21**.

## Rodadas

| Quando | Casos | ok | difere | falta | sem gabarito | Nota |
|---|---|---|---|---|---|---|
| 2026-12-23 21:11 | 31 | 1025 | 144 | 91 | 8 | primeira rodada completa |
| 2026-12-23 21:16 | 31 | 1025 | 144 | 91 | 8 | rodada final, depois das entregas das outras partes no meio do caminho |
| 2026-12-23 22:21 | 31 | 1226 | 31 | 3 | 8 |  |

## Causas das diferenças

Cada par (build, campo) que não fecha entra em **uma** causa, nesta ordem: (1) o que o próprio motor declara (campo sem módulo, skill principal que ele não calcula, custo não escrito); (2) a retirada de partes: a build é medida de novo, no PoB e no motor, sem uma parte por vez, e a causa é a parte cuja retirada fecha o campo. A soma das linhas é o total de campos em difere ou falta.

| # | Causa | Campos | Builds | Campos mais atingidos |
|---|---|---|---|---|
| 1 | árvore de passivas (e joias) | 21 | 5 | AverageDamage 4, TotalDPS 4, CombinedDPS 4, CritChance 3, TotalDotDPS 3 |
| 2 | só fecha com tudo retirado (causas em mais de uma parte ao mesmo tempo) | 6 | 2 | AverageDamage 2, TotalDPS 2, CombinedDPS 2 |
| 3 | supports do grupo principal | 4 | 2 | TotalDPS 2, CombinedDPS 2 |
| 4 | custo da skill não escrito (Mana paga com Life/Energy Shield, ou recurso que não é Mana nem Life) | 3 | 3 | ManaCost 3 |

Builds e pistas de cada causa (pista = linha de `unmodelled` da parte em causa, com o número de builds; "nenhuma" quer dizer que o motor leu tudo sem avisar e mesmo assim o número difere):

- **árvore de passivas (e joias)** (21 campos)
  - builds: gemling-molten-blast-l80, oracle-plant-l45, oracle-plant-l90, oracle-werewolf-l73, shaman-volcano-l75
  - pistas: `lido e não usado: AreaOfEffect (3 mod., de Tree:13233, Tree:16940, Tree:17517)` (2); `chance_for_plants_to_be_overgrown_%` (2); `lido e não usado: ImpaleEffect (3 mod., de Tree:32507, Tree:32727, Tree:53524)` (2); `damage_taken_from_hits_is_unlucky` (2); `keystone_wildsurge_incantation` (2); `base_debuff_slow_magnitude_+%` (2); `lido e não usado: InevitableCriticalHits (1 mod., de Tree:55135)` (2); `spells_chance_to_hinder_on_hit_%` (2)
- **só fecha com tudo retirado (causas em mais de uma parte ao mesmo tempo)** (6 campos)
  - builds: infernalist-ed-l75, oracle-werewolf-l73
  - pistas: `lido e não usado: Condition:CanGainRage (1 mod., de Skill:EternalRagePlayer)` (1); `lido e não usado: RageRegen (1 mod., de Skill:EternalRagePlayer)` (1); `lido e não usado: HeraldOfAshBuff (1 mod., de Skill:HeraldOfAshPlayer)` (1); `electric_spit_empowered_channel_consume_power_charge_per_X_ms` (1); `support_chanelling_damage_+%_final_per_second_channelling: Damage com a tag Multiplier (base, limitT` (1); `chance_to_gain_1_more_random_charge_%` (1); `support_trigger_shocked_ground_on_mark_activate` (1); `marks_avoid_consumption_when_first_activated` (1)
  - skill principal: Cross Slash (1); Essence Drain (1)
- **supports do grupo principal** (4 campos)
  - builds: infernalist-ed-l15, infernalist-ed-l45
  - pistas: `lido e não usado [skill Essence Drain]: DamageSeal (1 mod., de Skill:SupportUnleashPlayer)` (2); `lido e não usado [skill Essence Drain]: HasSeals (1 mod., de Skill:SupportUnleashPlayer)` (2); `lido e não usado [skill Essence Drain]: SealCount (1 mod., de Skill:SupportUnleashPlayer)` (2); `lido e não usado [skill Essence Drain]: SealGainFrequency (1 mod., de Skill:SupportUnleashPlayer)` (2); `lido e não usado [skill Essence Drain]: SealRepeatPenalty (1 mod., de Skill:SupportUnleashPlayer)` (2); `skill_rapid_fire_repeats_per_broken_seal` (2)
- **custo da skill não escrito (Mana paga com Life/Energy Shield, ou recurso que não é Mana nem Life)** (3 campos)
  - builds: infernalist-ed-l75, smith-shieldwall-l33, smith-shieldwall-l75
  - pistas: `custo de Mana pago com Life/Energy Shield: custos não escritos` (3); `efeito Warcry (Fortifying Cry) não aplicado` (2); `shielding_cry_an_additional_empowered_attack_per_X_mp` (2); `shielding_cry_an_additional_empowered_attack_per_X_mp_mp_cap` (2); `shielding_cry_grant_X_guard_per_5_mp` (2); `shielding_cry_grant_X_guard_per_5_mp_mp_cap` (2); `lido e não usado: HeraldOfAshBuff (1 mod., de Skill:HeraldOfAshPlayer)` (2); `efeito Warcry (Infernal Cry) não aplicado` (2)

### O que o motor declara como não modelado (`unmodelled`)

Pistas para as causas acima. Uma linha aqui não prova diferença (muitos stats de skill são só visuais), e várias diferenças não têm linha nenhuma: o motor lê o modificador e não o aplica, sem avisar.

| Tipo | Builds | Linhas distintas | Exemplos (vezes) |
|---|---|---|---|
| stat da skill sem tradução (a maioria é visual ou de alvo, sem efeito no número) | 31 | 385 | `is_area_damage` (84); `movement_speed_acceleration_+%_per_second_while_performing_action` (81); `movement_speed_while_performing_action_locked_duration_%` (81); `precise_cursor_targeting_uses_contact_point_height_offset` (47) |
| linha de nó da árvore sem tradução | 28 | 122 | `base_physical_damage_reduction_rating_no_display` (6); `lido e não usado: FlaskLifeRecoveryRate (1 mod., de Tree:50609)` (5); `lido e não usado: TotemPlacementSpeed (4 mod., de Tree:14725, Tree:32545, Tree:34233, Tree:49220)` (5); `lido e não usado: WarcrySpeed (4 mod., de Tree:14725, Tree:32545, Tree:34233, Tree:49220)` (5) |
| stat de support sem tradução | 20 | 54 | `skill_rapid_fire_repeats_per_broken_seal` (6); `curse_apply_as_aura` (5); `curse_supported_by_blasphemy` (5); `support_rage_attack_damage_+%_final` (3) |
| stat de skill com mod LIST ou Multiplier composto | 11 | 10 | `gain_x_rage_on_melee_hit: MinionModifier (LIST)` (3); `minion_skill_physical_damage_%_to_convert_to_fire: MinionModifier (LIST)` (2); `DPS com a tag Multiplier (outro ator ou limite variável)` (2); `minions_are_gigantic: MinionModifier (LIST)` (2) |
| efeito global de skill (buff, debuff, warcry) não aplicado | 10 | 5 | `herald_of_thunder_storm_max_hits: efeito global HeraldOfThunderHits (buff/debuff)` (5); `efeito Warcry (Fortifying Cry) não aplicado` (2); `efeito Warcry (Infernal Cry) não aplicado` (2); `Armour: efeito global (buff/debuff) não aplicado` (2) |
| linha de item sem tradução | 10 | 15 | `lido e não usado: PhysicalDamageManaLeech (1 mod., de Item:Weapon 1)` (4); `frasco ligado: recuperação por segundo e guard do frasco não são calculados` (2); `lido e não usado: Weapon1:ReloadTime (1 mod., de Item:Weapon 1)` (2); `Allocates Gigantic Following` (1) |
| nó "+5 to any Attribute" sem escolha no XML (no PoB também não dá nada: não é diferença) | 4 | 1 | `+5 to any Attribute sem escolha em attribute_choices` (75) |
| skill: custo de Mana pago com Life/Energy Shield | 3 | 1 | `custo de Mana pago com Life/Energy Shield: custos não escritos` (3) |
| skill: custo em recurso que não é Mana nem Life (por segundo, percentual, Rage...) | 3 | 1 | `custo em recurso que não é Mana nem Life (por segundo, percentual, Rage...)` (3) |
| minion: limite declarado | 2 | 5 | `minions_are_gigantic: MinionModifier (LIST)` (2); `supported_minion_skill_gem_level_+: SupportedGemProperty (LIST)` (2); `is_area_damage` (2); `skill_added_attack_time_by_distance_ms` (2) |
| skill: vida e defesas do totem (TotemLife, TotemArmour...) não escritas | 2 | 1 | `vida e defesas do totem (TotemLife, TotemArmour...) não escritas` (2) |
| skill: Main Hand weapon is not usable with this skill | 1 | 1 | `Main Hand weapon is not usable with this skill` (1) |

## Placar por build

| Build | Classe | Nível | Skill principal | Nós (1.0 / origem) | ok | difere | falta | Não fecham |
|---|---|---|---|---|---|---|---|---|
| knight-squire-l92 | Duelist / Knight | 92 | Raise Shield | 125 / 125 | 40 | 0 | 0 |  |
| duelist-maa-l15 | Duelist / Master at Arms | 15 | Herald of Thunder | 20 / 20 | 32 | 0 | 0 |  |
| duelist-maa-l30 | Duelist / Master at Arms | 30 | Herald of Thunder | 42 / 42 | 40 | 0 | 0 |  |
| duelist-maa-l45 | Duelist / Master at Arms | 45 | Herald of Thunder | 63 / 63 | 40 | 0 | 0 |  |
| duelist-maa-l65 | Duelist / Master at Arms | 65 | Herald of Thunder | 97 / 97 | 40 | 0 | 0 |  |
| duelist-maa-l75 | Duelist / Master at Arms | 75 | Herald of Thunder | 108 / 108 | 40 | 0 | 0 |  |
| infernalist-ed-l15 | Witch / Infernalist | 15 | Essence Drain | 20 / 20 | 38 | 2 | 0 | TotalDPS, CombinedDPS |
| infernalist-ed-l45 | Witch / Infernalist | 45 | Essence Drain | 62 / 62 | 38 | 2 | 0 | TotalDPS, CombinedDPS |
| infernalist-ed-l75 | Witch / Infernalist | 75 | Essence Drain | 108 / 108 | 36 | 3 | 1 | AverageDamage, TotalDPS, CombinedDPS, ManaCost* |
| infernalist-flamewall-l33 | Witch / Infernalist | 33 | Flame Wall | 44 / 44 | 40 | 0 | 0 |  |
| infernalist-flamewall-l65 | Witch / Infernalist | 65 | Flame Wall | 96 / 96 | 40 | 0 | 0 |  |
| lich-ed-l32 | Witch / Lich | 32 | Essence Drain | 29 / 41 | 40 | 0 | 0 |  |
| lich-ed-l64 | Witch / Lich | 64 | Essence Drain | 46 / 87 | 40 | 0 | 0 |  |
| lich-ed-l90 | Witch / Lich | 90 | Essence Drain | 46 / 87 | 40 | 0 | 0 |  |
| oracle-totem-arc-l30 | Druid / Oracle | 30 | Spell Totem | 41 / 41 | 40 | 0 | 0 |  |
| oracle-totem-arc-l60 | Druid / Oracle | 60 | Spell Totem | 77 / 81 | 40 | 0 | 0 |  |
| oracle-plant-l45 | Druid / Oracle | 45 | Entangle | 62 / 62 | 35 | 5 | 0 | CritChance, CritMultiplier, AverageDamage, TotalDPS, CombinedDPS |
| oracle-plant-l90 | Druid / Oracle | 90 | Entangle | 72 / 87 | 34 | 6 | 0 | CritChance, CritMultiplier, AverageDamage, TotalDPS, TotalDotDPS, CombinedDPS |
| oracle-werewolf-l73 | Druid / Oracle | 73 | Cross Slash | 86 / 114 | 36 | 4 | 0 | AverageDamage, TotalDPS, TotalDotDPS, CombinedDPS |
| shaman-volcano-l30 | Druid / Shaman | 30 | Volcano | 41 / 41 | 40 | 0 | 0 |  |
| shaman-volcano-l75 | Druid / Shaman | 75 | Volcano | 107 / 107 | 37 | 3 | 0 | AverageDamage, TotalDPS, CombinedDPS |
| spiritwalker-twister-l45 | Huntress / Spirit Walker | 45 | Twister | 61 / 61 | 40 | 0 | 0 |  |
| spiritwalker-twister-l75 | Huntress / Spirit Walker | 75 | Twister | 107 / 107 | 40 | 0 | 0 |  |
| spiritwalker-wolfpack-l60 | Huntress / Spirit Walker | 60 | Wolf Pack | 61 / 76 | 54 | 0 | 0 |  |
| spiritwalker-wolfpack-l90 | Huntress / Spirit Walker | 90 | Wolf Pack | 67 / 85 | 54 | 0 | 0 |  |
| smith-shieldwall-l33 | Warrior / Smith of Kitava | 33 | Shield Wall | 29 / 44 | 39 | 0 | 1 | ManaCost* |
| smith-shieldwall-l75 | Warrior / Smith of Kitava | 75 | Shield Wall | 44 / 108 | 39 | 0 | 1 | ManaCost* |
| gemling-molten-blast-l80 | Mercenary / Gemling Legionnaire | 80 | Molten Blast | 28 / 28 | 34 | 6 | 0 | HitChance, CritChance, AverageDamage, TotalDPS, TotalDotDPS, CombinedDPS |
| titan-molten-blast-l60 | Warrior / Titan | 60 | Molten Blast | 28 / 28 | 40 | 0 | 0 |  |
| warbringer-shieldwall-l70 | Warrior / Warbringer | 70 | Shield Wall | 2 / 2 | 40 | 0 | 0 |  |
| monk-falling-thunder-l14 | Monk / None | 14 | Falling Thunder | 14 / 14 | 40 | 0 | 0 |  |

`*` = falta. A skill principal é a primeira gem do grupo `mainSocketGroup` do XML (nos Duelist é o Herald of Thunder que o autor deixou selecionado; no Knight é o Raise Shield).

## Placar por campo

| Campo | ok | difere | falta | sem gabarito | Erro relativo mediano (difere) | Pior |
|---|---|---|---|---|---|---|
| Life | 31 | 0 | 0 | 0 |  |  |
| Mana | 31 | 0 | 0 | 0 |  |  |
| EnergyShield | 31 | 0 | 0 | 0 |  |  |
| Spirit | 31 | 0 | 0 | 0 |  |  |
| Str | 31 | 0 | 0 | 0 |  |  |
| Dex | 31 | 0 | 0 | 0 |  |  |
| Int | 31 | 0 | 0 | 0 |  |  |
| Armour | 31 | 0 | 0 | 0 |  |  |
| Evasion | 31 | 0 | 0 | 0 |  |  |
| FireResist | 31 | 0 | 0 | 0 |  |  |
| ColdResist | 31 | 0 | 0 | 0 |  |  |
| LightningResist | 31 | 0 | 0 | 0 |  |  |
| ChaosResist | 31 | 0 | 0 | 0 |  |  |
| BlockChance | 31 | 0 | 0 | 0 |  |  |
| EvadeChance | 31 | 0 | 0 | 0 |  |  |
| PhysicalDamageReduction | 31 | 0 | 0 | 0 |  |  |
| LifeUnreserved | 31 | 0 | 0 | 0 |  |  |
| ManaUnreserved | 31 | 0 | 0 | 0 |  |  |
| SpiritUnreserved | 31 | 0 | 0 | 0 |  |  |
| LifeRegenRecovery | 31 | 0 | 0 | 0 |  |  |
| ManaRegenRecovery | 31 | 0 | 0 | 0 |  |  |
| EnergyShieldRecharge | 31 | 0 | 0 | 0 |  |  |
| StunThreshold | 31 | 0 | 0 | 0 |  |  |
| AilmentThreshold | 31 | 0 | 0 | 0 |  |  |
| PhysicalMaximumHitTaken | 31 | 0 | 0 | 0 |  |  |
| FireMaximumHitTaken | 31 | 0 | 0 | 0 |  |  |
| ColdMaximumHitTaken | 31 | 0 | 0 | 0 |  |  |
| LightningMaximumHitTaken | 31 | 0 | 0 | 0 |  |  |
| ChaosMaximumHitTaken | 31 | 0 | 0 | 0 |  |  |
| TotalEHP | 31 | 0 | 0 | 0 |  |  |
| EffectiveMovementSpeedMod | 31 | 0 | 0 | 0 |  |  |
| Speed | 30 | 0 | 0 | 1 |  |  |
| HitChance | 29 | 1 | 0 | 1 | 3.2% | 3% (gemling-molten-blast-l80) |
| CritChance | 27 | 3 | 0 | 1 | 88.8% | 89% (oracle-plant-l90) |
| CritMultiplier | 28 | 2 | 0 | 1 | 87.5% | 88% (oracle-plant-l90) |
| AverageDamage | 24 | 6 | 0 | 1 | 7.8% | 29% (oracle-werewolf-l73) |
| TotalDPS | 22 | 8 | 0 | 1 | 14.4% | 29% (oracle-werewolf-l73) |
| TotalDotDPS | 27 | 3 | 0 | 1 | 8.3% | 47% (oracle-werewolf-l73) |
| CombinedDPS | 23 | 8 | 0 | 0 | 14.4% | 29% (oracle-werewolf-l73) |
| ManaCost | 27 | 0 | 3 | 1 |  |  |
| minion.Life | 2 | 0 | 0 | 0 |  |  |
| minion.EnergyShield | 2 | 0 | 0 | 0 |  |  |
| minion.Armour | 2 | 0 | 0 | 0 |  |  |
| minion.Evasion | 2 | 0 | 0 | 0 |  |  |
| minion.FireResist | 2 | 0 | 0 | 0 |  |  |
| minion.ColdResist | 2 | 0 | 0 | 0 |  |  |
| minion.LightningResist | 2 | 0 | 0 | 0 |  |  |
| minion.ChaosResist | 2 | 0 | 0 | 0 |  |  |
| minion.Speed | 2 | 0 | 0 | 0 |  |  |
| minion.HitChance | 2 | 0 | 0 | 0 |  |  |
| minion.CritChance | 2 | 0 | 0 | 0 |  |  |
| minion.AverageDamage | 2 | 0 | 0 | 0 |  |  |
| minion.TotalDPS | 2 | 0 | 0 | 0 |  |  |
| minion.CombinedDPS | 2 | 0 | 0 | 0 |  |  |

## A diferença vem do importador?

Conferência de 2026-12-23 22:22:25 (`python calc/tools/import/verify.py --codes`): para cada XML, a build importada é comparada com o que o PoB tem depois de abrir o mesmo arquivo: classe, ascendência, nível, nós alocados, item por slot, gems de cada grupo (nome, nível, qualidade, ligada), grupo principal e cada `<Input>` da config.

- Builds dos casos (`oracle/builds/reais/`, salvas pelo PoB 0.27): **30 de 31 iguais**.
- Os outros XMLs da máquina (`builds-teste/` e `oracle/builds/squire.xml`, quase todos salvos por versão antiga do PoB): 107 de 117 iguais.
  - `builds-teste/duelist-master-at-arms-starter/L15.xml`: slots: só no PoB [], só no importador ['Weapon 1']
  - `builds-teste/ninja-2c6b6-oracle-werewolf-gear-branco-l73.xml`: grupos de skill: PoB 11, importador 12
  - `builds-teste/ninja-2c6b6-oracle-werewolf-gear-branco-l73.xml`: config activeCharm1: importador True, o PoB não tem a entrada
  - `builds-teste/ninja-2c6b6-oracle-werewolf-gear-branco-l73.xml`: config activeCharm2: importador True, o PoB não tem a entrada
  - `builds-teste/ninja-2c6b6-oracle-werewolf-gear-branco-l73.xml`: config activeCharm3: importador True, o PoB não tem a entrada
  - `builds-teste/ninja-2c6b6-oracle-werewolf-gear-branco-l73.xml`: config activeFlask1: importador True, o PoB não tem a entrada
  - `builds-teste/ninja-2c6b6-oracle-werewolf-gear-branco-l73.xml`: config activeFlask2: importador True, o PoB não tem a entrada
  - `builds-teste/starter-warrior-shieldwall-smith/L15.xml`: grupo 3: PoB [('Raise Shield', 5, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)], importador [('Raise Shield', 1, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)]
  - `builds-teste/starter-warrior-shieldwall-smith/L22.xml`: grupo 4: PoB [('Raise Shield', 7, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)], importador [('Raise Shield', 1, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)]
  - `builds-teste/starter-warrior-shieldwall-smith/L30.xml`: grupo 5: PoB [('Raise Shield', 8, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)], importador [('Raise Shield', 1, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)]
  - `builds-teste/starter-warrior-shieldwall-smith/L31.xml`: grupo 7: PoB [('Raise Shield', 9, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)], importador [('Raise Shield', 1, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)]
  - `builds-teste/starter-warrior-shieldwall-smith/L33.xml`: grupo 7: PoB [('Raise Shield', 9, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)], importador [('Raise Shield', 1, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)]
  - `builds-teste/starter-warrior-shieldwall-smith/L45.xml`: grupo 7: PoB [('Raise Shield', 11, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)], importador [('Raise Shield', 1, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)]
  - `builds-teste/starter-warrior-shieldwall-smith/L46.xml`: grupo 7: PoB [('Raise Shield', 12, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)], importador [('Raise Shield', 1, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)]
  - `builds-teste/starter-warrior-shieldwall-smith/L60.xml`: grupo 7: PoB [('Raise Shield', 14, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)], importador [('Raise Shield', 1, 0, True), ('Brink I', 1, 0, True), ('Steadfast I', 1, 0, True)]
  - `calc/oracle/builds/reais/oracle-werewolf-l73.xml`: config activeCharm1: importador True, o PoB não tem a entrada
  - `calc/oracle/builds/reais/oracle-werewolf-l73.xml`: config activeCharm2: importador True, o PoB não tem a entrada
  - `calc/oracle/builds/reais/oracle-werewolf-l73.xml`: config activeCharm3: importador True, o PoB não tem a entrada
  - `calc/oracle/builds/reais/oracle-werewolf-l73.xml`: config activeFlask1: importador True, o PoB não tem a entrada
  - `calc/oracle/builds/reais/oracle-werewolf-l73.xml`: config activeFlask2: importador True, o PoB não tem a entrada
- Em 101 XMLs o PoB refaz ou cria grupos de skill concedidos (item, nó, ataque básico) ao calcular; isso não é contado como diferença do importador (ver Limites).
- Código de importação (`*.codigo-pob.txt`): 100 de 100 dão a mesma build do XML ao lado.

Limites conhecidos do importador (o motor recebe o que o XML guarda):

- **Skills concedidas.** O PoB refaz os grupos com `source` (item, nó, ataque básico) a cada cálculo: cria os que faltam num XML antigo, funde grupos de versões antigas e limita o nível da skill pelo nível do personagem (um cajado com "Grants Skill: Level 20 Firebolt" num personagem de nível 15 usa o Firebolt no nível 5, e o XML guarda 20). O importador entrega os grupos como estão no XML e os lista em `Imported::granted_groups`; recriar e limitar é trabalho do motor. Nos casos daqui os XMLs foram salvos pelo PoB 0.27, então os grupos existem todos.
- **Item de base desconhecida.** O PoB deixa o slot vazio; o importador entrega o texto e o módulo de itens decide.
- **O que não cabe na `Build`** volta como aviso (lista abaixo), não some.

Avisos do importador nestas builds (tipo: ocorrências):

- N grupos de skill concedidos (item, nó ou ataque básico) importados como o XML os guarda; o PoB os recria da fonte ao ca: 26
- notas da build (N caracteres) não importadas: 23
- N itens do XML fora do conjunto ativo (não equipados) não importados: 17
- joia (item N) num socket não alocado (N): 5
- grupo principal (N): 2
- N grupos de skill marcados como removidos (skills de item apagadas pelo autor) não importados: 1
- <Overrides>: 1
- N nós ligados a um conjunto de armas: 1

## De onde vêm as builds

`calc/oracle/builds/reais/*.xml`, feitas por `python calc/tools/import/make_real_builds.py` a partir de `builds-teste/` (só leitura) e de `oracle/builds/squire.xml`. O motor só tem a árvore 1.0 e quase todos os XMLs da máquina estão na 0.5, que o PoB 0.27 abre na árvore 0.5. Por isso cada build foi aberta no PoB com a árvore trocada para 1.0 (ficam os nós que existem e continuam ligados) e salva de novo pelo próprio PoB. Itens, gems, nível e config são os do original; a coluna "Nós" do placar diz quantos nós ficaram. Origem e sha1 de cada uma em `oracle/builds/reais/manifesto.json`.

