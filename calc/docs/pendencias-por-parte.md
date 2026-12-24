# Pendências por parte (árvore e registro de leitura)

Escrito pela parte Núcleo em 2026-12-23, medido com o PoB 0.27.0 nas 31 builds de `oracle/builds/reais/`.
Placar das builds reais nessa hora: ok 1253, difere 7, falta 0 (`python calc/oracle/parity.py --reais`).

Como ler: cada linha é um stat que a árvore (ou outra fonte) põe no banco com a tradução certa e que o módulo dono
ainda não lê, ou lê de outro jeito que o PoB. A tradução não é a causa. Os nós vêm de
`python calc/tools/statmap/bisect_tree.py --only <build>` (nó a nó, no conjunto que o PoB manteve; relatório em
`tools/statmap/bisect-tree.json`); os stats sem leitor vêm das linhas `lido e não usado` de `unmodelled`
(`CONTRATO.md`, "Registro de leitura"). Número entre parênteses = em quantas das 31 builds a linha aparece.

O bisect marca muito nó em cascata quando o erro já existia antes do nó (o percentual do nó multiplica o erro). Aqui
só entram os nós em que um lado muda e o outro não, ou em que os dois batiam antes do nó.

## Ainda difere nas builds reais

| Build | Campos | Nó | Stat | Tamanho | Parte |
|---|---|---|---|---|---|
| oracle-werewolf-l73 | AverageDamage, TotalDPS, CombinedDPS | 51369 e 56061 "Damage against Burning Enemies" | `Damage` INC 14 com `enemy_flag: Burning` | PoB +5,4% e +4,0% por nó; motor 0. No fim: 2975 x 2810 (−5,6%) | Ataque / Buffs: a condição `Burning` do inimigo não liga (no PoB liga nesta build) |
| oracle-werewolf-l73 | TotalDotDPS | 6544 Burning Strikes (`PhysicalDamageGainAsFire` 12) | ignite a partir do fogo ganho | PoB 0,02 -> 1,45; motor 0,018 -> 1,25. No fim 2,53 x 2,27 | Ataque (ailment) |
| infernalist-ed-l75 | AverageDamage, TotalDPS, CombinedDPS | não isolado | — | 3406,5 x 3064 (−10%); TotalDPS 9500 x 8545 | Ataque. O bisect não separa: 80 nós só entram juntos no PoB (um passo só: PoB 1573,5 -> 3178, motor 1573,5 -> 2835). Demonic Possession (25239, Demon Form) era culpado na medição anterior e fechou |
| duelist-maa-l15 | 8 campos de ataque sem gabarito | — | — | PoB e motor sem valor | não é diferença |

Fecharam durante o dia, por outras partes, e por isso saíram da lista: Forced Outcome (55135, `InevitableCriticalHits`),
Furious Wellspring (35762, Rage), "while your Companion is in your Presence" (27048, 47375, 59647, 37266), Iron
Reflexes (28492), Unleash (selos), custo pago com Life.

## Stats com modificador e sem leitor (registro de leitura)

Nenhum destes muda um campo comparado hoje nas 31 builds (o placar acima já os inclui), mas são entrada da build que
o motor ignora; aparecem em `unmodelled` de cada build.

### Ataque (calc-offence, calc-skills)

Fechado na quarta leva (2026-12-24, `calc-offence/src/extras*.rs`, casos `47-ataque4-*.json`), com os campos do PoB:

- Área: `AreaOfEffect` (jogador e skill), `AreaOfEffectPrimary/Secondary/Tertiary`, o Seal de área do Expand
  (`AreaSeal`) -> `AreaOfEffectMod`, `AreaOfEffectRadius(+Metres)` e os pares `Secondary` / `Tertiary`.
- Projéteis e cadeias: `ProjectileCount`, `NoAdditionalProjectiles`, `ProjectileSpeed`, `ChainCountMax`,
  `TerrainChainChance`, `PierceAllTargets`, `PierceCount`, `SplitCount`, `ForkOnce` -> `ProjectileCount`,
  `ProjectileSpeedMod`, `ChainMax`, `Chain`, `ChainRemaining`, `TerrainChain`, `PierceCount`, `PiercedCount`,
  `SplitCount`, `Fork*`, `TwoAdditionalProjectiles`. O jogador ganhou o `ProjectileCount` base 1 do PoB.
- Alcance: `MeleeWeaponRange(Metre)`, `UnarmedRange(Metre)` -> `WeaponRange`, `WeaponRangeMetre`, `StrikeTargets`.
- Leech e ganho: `<Tipo>Damage<Recurso>Leech`, `<Recurso>LeechAmount`, `<Recurso>LeechRate`, `Instant<Recurso>Leech`,
  `<Recurso>OnHit`, `<Recurso>OnKill` -> todos os campos `<Recurso>Leech*`, `OnHit`, `OnHitRate`, `OnKill` do PoB.
- `ArmourBreakPerHit`, `EnemyKnockbackDistance` (`KnockbackChance`, `KnockbackDistance`), `SkillMovementSpeed` e
  `MovementSpeedPenalty` (`MovementSpeedWhileUsingSkill`).
- Accuracy por Dexterity: `NoDexBonusToAccuracy`, `NoDexterityAttributeBonuses`, `NoAttributeBonuses` e
  `DexAccBonusOverride` em `setup.rs`.
- Marcados "sem efeito no PoB" em `readlog::EXCEPTIONS` (o PoB 0.27.0 também só guarda): `ImpaleEffect`,
  `LightningCanElectrocution`, `UsesMonsterPower`, `CanPerformSkillWhileMoving`, `EnemyKnockbackChance`,
  `Multiplier:WhirlwindStages`, `Multiplier:WhirlwindStageAfterFirst`, `Multiplier:NearbyEnemies`,
  `Multiplier:NearbyRareOrUniqueEnemies`, `Multiplier:RageStack`.
- `AilmentMagnitude`, `CannotChill` / `CannotFreeze` / `CannotShock` / `CannotElectrocute`, penetração e
  `<Tipo>Damage` em skill sem hit desse tipo: o leitor é o cálculo do hit, que o PoB encurta nesses casos; saem do
  registro.

Ainda sem leitor:

- `ExtraEmpoweredAttacks`, `EmpoweredIncrease`: warcry e ataque empowered (CalcPerform.lua:2461, CalcOffence.lua:3995),
  não portado.
- Resolvido em 2026-12-24: `Weapon1:ReloadTime`, virotes, recarga instantânea e chance de não gastar virote entram no
  `Speed` da besta, e o custo do tiro é o da munição (`crossbow_reload` em `calc.rs`, casos `totem-*` do arquivo 56).
- Partes da gem (2026-12-24): seguem `grantedEffectDisplayOrder` (`calc_core::gem_actives`). Em besta e trap a parte 1 é
  o tiro ou a trap, e a munição ou o arremesso vêm depois; em Siege Ballista, Artillery Ballista, Shockwave Totem e nas
  Effigies a parte 1 continua a colocação do totem, sem dano também no PoB. `group_info` devolve `suggested_part` com a
  primeira parte de dano; a página ainda não a usa.
- `oracle/parity.py --refresh` mede errado os casos `totem-*` de skill adicional da gem: ele seleciona sempre a skill
  ativa 1 e grava o `<StatSetIndex>` no efeito principal. Os gabaritos foram medidos com `mainActiveSkill` e o statSet do
  efeito certo; falta o `parity.py` fazer o mesmo.
- Veneno de nuvem de gás e necrótico (Gas Grenade parte 2, Poison Trap parte 1): `PoisonDPS` não escrito, com aviso.
- Ritmo limitado pela detonação (`hitRateLimitedByDetonation`): o aftershock do Earthquake (parte 2), direto ou por
  totem, fica sem DPS, com aviso.
- Dano por tipo de munição usado (nó 33887), Focus e culling do Witchhunter (nós 46535 e 61973): sem linha no statmap.
- `config.customMods` não é lido pelo motor.
- `Multiplier:MainHandDamageToAllies`: lido pelo minion a partir do dono (CalcOffence.lua:984).
- `EnergyGeneratedFromSkill`: só CalcTriggers.lua (gatilhos por energia).
- `AftershockChance`, `Damage`, `Speed`, `CritChance` do jogador: só nas builds em que a skill principal não é calculada
  até o fim (o leitor é o cálculo da skill). `PhysicalMin` / `PhysicalMax` globais de item.
- `DetonationTime`, `ActiveEarthquakeLimit` (CalcOffence.lua:2347-2363) e `CannotArmourBreak` na lista da skill.
- Na área, com aviso em `unmodelled` e sem escrever o raio: `LightRadiusAppliesToAreaOfEffect`,
  `arrowSpeedAppliesToAreaOfEffect`, área por repetição, Ancestral Boost e Seismic Cry. No leech: conversão entre tipos
  (`<Recurso>LeechBasedOn...`). Em projétil: o `Damage` more de Point Blank e Far Shot.
- Em ataque, os campos de leech e de knockback por mão (`MainHand.*`, `OffHand.*`) não são escritos, só os juntos.

### Buffs (calc-buffs)

Estado depois da parte Buffs 2 (quarta leva). Resolvido, com casos em `oracle/cases/48-buffs2-*.json`:

- Rage: `RageRegen`, `RageRegenPercent`, `ManaRegenAppliesToRageRegen` (regeneração de Rage, `calc-buffs/src/after.rs`);
  `Condition:CanGainRage`, `MaximumRage` e `InherentRageLossIsPrevented` são lidos pela conta de Rage da parte Ataque.
- `Condition:ArcaneSurge` e `ArcaneSurgeEffect` (Arcane Surge, `effects.rs`); `[inimigo] BlindEffect` (Blind).
- `WarcrySpeed` (tempo de uso dos warcries no uptime dos ataques Empowered), `ExtraEmpoweredAttacks`,
  `EmpoweredIncrease`, efeito `Warcry` das skills.
- Marcados como sem efeito no PoB 0.27.0 (lista `NO_EFFECT` e `mark_no_effect` de `after.rs`, cada um com o motivo):
  `HeraldOfAshBuff`, `HeraldOfThunderHits`, `Empowered`, `UsesWarcryPower`, `Condition:CanArmourBreak`,
  `Condition:Shapeshifted` (quando ninguém testa), `TotemPlacementSpeed` e `WarcrySpeed` no banco do jogador (só
  valem com totem ou warcry), `[inimigo] Condition:Hindered`.

Ainda aberto:

- Ancestral Boost (`FistOfWarCooldown`, `AncestralCallCooldown`, flag `AncestralEmpowerment`): com um deles na skill
  principal `ExertedAttackUptimeRatio` não é escrito e `EmpoweredIncrease` fica sem leitor (1 build real,
  `titan-earthquake-l92`).
- Buff de warcry com valor (escala por uptime e por Warcry Power) e buff de warcry nos minions: nenhum dado do PoB
  0.27.0 usa; se aparecer vai para `unmodelled`.
- Efeitos `Guard` e `Link`: o PoB tem os ramos em `calcs.perform`, mas nenhuma skill dos dados dele os declara.
  "Gain Guard ... equal to 25% of Damage Blocked" (Knight) não é lido pelo ModParser. Glory não é calculado pelo PoB
  (só `GloryGeneration` e os tipos de skill).
- `overrideBuffBlinded` (config): a parte Ataque recusa a opção como efeito global; o Blind sai com o efeito padrão.
- `SeismicMoreAoE`, `ExtraEmpowerMod` (LIST), `<X>RegenToRageRegen` e afins: sem dado que os use; aviso se aparecerem.
- Avisos "efeito global X (buff/debuff)" da skill principal (`HeraldOfThunderHits`, `Condition:CanGainRage` de
  supports) e `WarcrySpeed`/`TotemPlacementSpeed` "lido e não usado [skill ...]" na lista da própria skill: são
  escritos pela montagem da skill (parte Ataque); a parte Buffs aplica o efeito, o aviso continua.

### Defesa (calc-defence)

Resolvido na Defesa 3 (2026-12-24, casos `22-defesa3-*`):

- `FlaskLifeRecoveryRate`, `FlaskLifeRecovery`, `LifeFlaskChargesGenerated`, `FlaskChargesGained` (e os de Mana): lidos
  pelos módulos `flasks` e `flask-stats`. Sem frasco equipado não mudam número nenhum (no PoB também não) e ficam só
  marcados como lidos.
- `SelfAilmentDuration`: módulo `self-debuffs` (`Self<Ailment>Duration`, `Self<Ailment>Effect`, `DebuffExpiration*`).
- `MovementSpeedPenalty` do jogador: no PoB é da skill (`CalcOffence.lua`, `MovementSpeedWhileUsingSkill`); quem lê é
  `calc-offence` (`extras.rs`), que agora declara a leitura de `MovementSpeedMod`. Continua "lido e não usado" em 3
  builds reais cuja skill principal não é `UsableWhileMoving` (no PoB também não entra em campo nenhum).
- Recoup: por tipo de dano, "also Recouped as Energy Shield", pseudo recoup, recoup ao longo do tempo no EHP e a perda
  de Life adiada (`LifeLossLost*`).

Ainda fora:

- **Ordem do PoB (perform, defence, offence).** `offence-main-skill` faz no mesmo módulo o que o PoB faz antes das
  defesas (config tardia, Rage, cargas, Exposure) e o cálculo da skill, que o PoB faz depois delas. A marca
  `MainSkillState` só declara a ordem atual. Para ficar igual, a parte Ataque precisa separar o módulo em dois; hoje um
  modificador da skill "por" Armour, Evasion ou Energy Shield do jogador só fecha pelo pré-cálculo de
  `ArmourOnWeapon 2` em `calc-offence/src/setup.rs`, e `MovementSpeedWhileUsingSkill` é o único campo da skill que lê
  saída da defesa (de `movement`, que roda antes).
- Frasco ligado com efeito diferente de zero: os modificadores do item do frasco (não a recuperação) continuam sem
  escala em `calc-items` (aviso em `unmodelled`). `FlasksApplyToMinion`, `ParentNonUniqueFlasksAppliedToYou` e
  `quickSilverAppliesToAllies` (`mergeFlasks` do `CalcPerform.lua`) não foram portados. Charms não têm números de
  tooltip no motor.
- Campos `Flask<N>:*`: o gabarito é o texto do tooltip do PoB, truncado. `UptimeAvg`/`UptimeMin` com valor não inteiro
  ficam fora do caso (conferidos por truncamento em `tools/defence/gen_defesa3.py`, anotado na `nota` do caso). As três
  variantes de tooltip com `lifeAdditional` (frasco com "additional recovery") não têm caso.
- `Self<Ailment>Effect` com `Condition:<Ailment>edSelf` (magnitude do próprio ator) está portado e sem caso.
- Os módulos novos (`flasks`, `flask-stats`, `self-debuffs`) e o recoup do EHP não rodam em minions (`calc-minion`
  só embrulha `resistances` e `primary-defences`).
- O núcleo passou a ter `Mod::scale.percent_of` (tag `PercentStat` do PoB) e `Cond::StatAtMost`. As linhas que a Defesa
  traduz em `statmap_defesa2.json` com stats próprios (`PercentStat:*`) continuam com ela; o `statmap.json` pula as
  chaves que os `statmap_*.json` já têm.

### Minions (calc-minion)

Atualizado pela parte Minions 3 em 2026-12-24. As quatro linhas que estavam aqui fecharam (nenhuma aparece mais nas 31
builds reais; casos em `oracle/cases/52-minion3-pob.json`):

- `Owner:Multiplier:IdolsInEquipment`: contador do dono que nenhum módulo gravou vale a soma dos `Base` dele no banco
  do dono, zero sem fonte (o `GetMultiplier` do PoB). Com ídolos, `calc-items` já gravava o contador. Casos
  `minion3-idolos-zero` e `minion2-idolos-do-dono`.
- `StrengthAddedToCompanions` (e as outras quatro flags de atributo do dono): a flag é lida também quando o minion não
  é Companion, e marcada como consultada quando não há minion calculado (no PoB também não muda nada). Casos
  `minion3-forca-do-dono-*`.
- `MinionRevivalSpeed` e `RevivingMinion`: portado de `CalcOffence.lua` ("if skillModList:Flag(skillCfg,
  "RevivingMinion")"), módulo `minion-owner`: `MinionRevivalSpeed` na saída do jogador, só quando a skill principal é a
  que invoca. Casos `minion3-reviver-*`.

O que continua em aberto nas builds reais (linhas de `unmodelled` com fonte `Minion:*`, número de builds entre
parênteses):

- `supported_minion_skill_gem_level_+` (3) e `supported_fire_skill_gem_level_+` (1) nas skills do minion: o nível das
  skills do minion vem do nível do minion, e o PoB também não aplica `SupportedGemProperty` a elas; falta só tirar o
  aviso.
- `minions_are_gigantic` (2), `feeding_frenzy_minion_damage_+%_final` e `..._damage_taken_+%_final` (1),
  `minion_elemental_resistance_%` (1) repetidos na lista da skill do minion: o `MinionModifier` já foi entregue ao
  minion pela skill que invoca; o aviso é da segunda passagem do support pela skill do minion.
- `is_area_damage` (3), `skill_added_attack_time_by_distance_ms` (2), `suppress_weapon_surges` (2),
  `skill_cannot_be_stunned`/`_frozen`/`_electrocuted`/`_knocked_back` (1), `command_minion_target_ally_below_x_life`
  (1), `arsonist_destructive_link_%_of_life_as_fire_damage` (1): stats de skills de minion sem entrada no mapa de stats
  de skill (parte Ataque / mapa). O da Explosive Demise do Arsonist muda dano (vida do aliado como fogo) e o PoB
  também não o calcula.
- Fecharam na mesma rodada, achados ao comparar `infernalist-skeletons-l92` campo a campo com o PoB (504 campos do
  minion, 0 diferenças agora; antes Life, ES, Armour, Evasion e dano diferiam): dois supports da mesma `gemFamily` no
  grupo que invoca (`addBestSupport`, `CalcSetup.lua`: Fire Mastery + Minion Mastery davam +2 níveis, o PoB dá +1);
  "Minions have Unholy Might" (`doActorMisc`: 30% do dano como Chaos extra); condições "recently" do minion pela skill
  dele (`doActorAttribsConditions`: "Minions deal 30% increased Damage if you've Hit Recently"). As duas builds de
  Wolf Pack também ficam com 0 diferenças (495 e 483 campos).
- Para a parte Ataque (não é de `calc-minion`): `addBestSupport` não existe para as skills do jogador (ninguém lê
  `gem_family`); e em `calc-offence/src/calc.rs` a linha que desliga `showAverage` com recarga exige `!is_attack`, que o
  PoB não exige (Pounce do jogador: PoB `CombinedDPS` 14,71 = `TotalDPS`; motor 71,09 = `AverageDamage`).
- Diferença aberta na varredura: `MMSVaalGuardGrenade` (Vaal Guard, espectro e fera), `AverageDamage` 2,4% abaixo do
  PoB (248,74 x 242,73); causa não isolada. É a única em 576 medições de 220 espectros e 60 feras.
- As condições "recently" do minion entram antes do dano dele; vida e defesas do minion são calculadas antes e não as
  veem (nenhuma linha de minion com essas condições em vida ou defesa apareceu nas builds reais).
- Campos que o PoB escreve para o minion e o motor não (varredura `tools/minion/sweep.py --campos`): `StoredUses` e
  `EffectiveCooldown` (parte Ataque: `calc_skill` não os escreve), os `*StoredHit*`/`*SummedMinBase` por tipo, cargas
  (`doActorCharges` não roda no minion), `Aegis`/`Guard`/`MindOverMatter` por tipo e as reservas de Spirit do minion.
- Módulos da parte Defesas que agora rodam no minion pelo embrulho de `calc-minion` (`wrap.rs`): `resistances`,
  `spirit-reservation`, `primary-defences`, `block-avoidance`, `conditional-multipliers`, `recovery`, `self-debuffs`,
  `movement`, `damage-taken`, `ehp`. Ficam fora `defence-inherent`, `flasks` e `flask-stats` (são do jogador).
- Squire: o PoB não o calcula. Pendências dele em `docs/squire.md` (base do monstro, Life, nível no painel).
- Manifest Weapon: o PoB não devolve minion para a gem (precisa da arma manifestada); sem gabarito.
- Totens: no PoB não são ator, são flags da skill do jogador (`skillFlags.totem`); não cabem em `calc-minion`.
  Vida, energy shield, block, armour e duração do totem são escritos por `calc-offence` desde 2026-12-24 (`TotemLife`...).

### Sem dono claro (não afetam número do painel)

- Resolvido em 2026-12-24 (Núcleo e Itens 3): `ExtraPoints`, `PassivePointsToWeaponSetPoints` e `AdditionalWeaponSet`
  estão em `readlog::EXCEPTIONS` com o motivo. No PoB 0.27.0, `Calcs.lua:577-579` só soma os dois primeiros em
  `output.ExtraPoints` / `output.PassivePointsToWeaponSetPoints`, que `Build.lua:1026-1028` usa na contagem de pontos
  da árvore; `AdditionalWeaponSet` só é lido em `ItemsTab.lua:1710` (mostrar o terceiro conjunto de armas). Casos
  `13-nucleo3-pontos.json` (com e sem o nó: o painel não muda).

## Tradução (parte Núcleo): o que ficou de fora

Feito em 2026-12-24 (Núcleo e Itens 3):

- Joias de raio: "<Small|Notable> Passive Skills in Radius also grant ...", "N% increased Effect of <Small|Notable>
  Passive Skills in Radius" (`JewelSmallPassiveSkillEffect` / `JewelNotablePassiveSkillEffect`), `Radius:` de Small a
  Very Large, anéis ("Radius: Variable" + "Only affects Passives in <X> Ring"), "Upgrades Radius to <X>" e o raio
  aumentado das Time-Lost não únicas (Baryanic Leylines). `crates/calc-items/src/radius.rs`; quem está no raio vem de
  `itemmap.json` (`jewel_radius`, gerado por `tools/items/build_jewel_radius.py` do `socket.nodesInRadius` do PoB).
  Casos `32-itens3-raio.json`.
- `itemmap.json` tem `scale` (`ItemMapEntry::scale`, `percent_arg`, `limit_total_arg`): linha de item com `PercentStat`
  ou `limitTotal` deixou de ser recusada, e com ela `StatThreshold`/`MultiplierThreshold` com `upper`. Casos
  `32-itens3-escala.json`.

Continua de fora:

- `SkillName`, `GlobalEffect`, `limitVar`, `globalLimit`, `thresholdStat`, `PercentStat`/`PerStat`/`Multiplier` de
  outro ator ou com `percentVar`, `statList` em `PerStat`/`StatThreshold`, e os tipos `LIST` restantes, `MAX` e
  `CHANCE`. Cada um pede uma variante nova em `Cond` ou `ModKind`, ou um campo novo em `Query`/`Per`; `calc-import`
  casa `Cond` por extenso e `Query` é montada por literal em várias crates, então a mudança quebra quem compila ao
  mesmo tempo e não coube numa leva em paralelo. Contagem por motivo em `tools/statmap/report.json` (árvore: 2 a 6
  linhas por motivo) e `tools/items/report.json` (itens: `PerStat` com actor 55, `SkillName` 18, `MAX` 17,
  `thresholdStat` 12, `globalLimit` 10, `GlobalEffect` 9).
- `PercentStat` de item sobre saída que o motor não escreve antes da leitura (`AccuracyOnWeapon 1`,
  `StrRequirementsOnBoots`, `EnergyShieldOnBody Armour`, `LifeCost`, `LifeFlaskRecovery`): recusado pelo gerador com o
  nome da saída (`PERCENT_OF_OUTPUTS` em `tools/items/build_itemmap.py`); a linha fica em `unmodelled`.
- `SlotName` e `ItemCondition`: só as linhas que a Defesa traduz à mão em `statmap_defesa2.json`.
- Joias de raio, o que não entrou: joias Timeless (troca dos nós por seed; aviso em `unmodelled`), o efeito de joia
  corrompida do The Adorned nos mods que a joia dá aos nós (`rad.effectScale`; aviso), nós alocados só num conjunto
  de armas (`allocMode`; sem aviso próprio) e `containJewelSocket` com `SocketedJewelEffect` (Crystalline Phylactery;
  sem aviso próprio). Socket `sinister`: o PoB não aplica o raio, o motor também não e avisa; sem caso de gabarito.
  "25% reduced Effect of Small Passive Skills in Radius": o ModParser do PoB 0.27.0 só lê "increased", a linha não
  faz nada lá e fica em `unmodelled` aqui. 20 das 190 linhas "also grant" de `Data/ModJewel.lua` não têm molde no
  `itemmap.json` (Surpassing chance, Parry, Sand Disk, Companions, Shades...): saem em `unmodelled` por joia.
