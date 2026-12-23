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

- Do jogador, vindos da árvore: `AreaOfEffect` (8), `LifeLeechAmount` (6), `LifeLeechRate` (2), `AftershockChance` (3),
  `ExtraEmpoweredAttacks` (4), `EmpoweredIncrease` (1), `ImpaleEffect` (2), `ArmourBreakPerHit` (2),
  `LightningPenetration` (2), `ElementalPenetration` (1), `ProjectileSpeed` (1), `TerrainChainChance` (1),
  `EnemyKnockbackDistance` (1), `MeleeWeaponRangeMetre` / `UnarmedRangeMetre` (1), `LightningCanElectrocution` (1),
  `Multiplier:MainHandDamageToAllies` (2).
- `Damage` (7), `Speed` (5), `LightningDamage` (3), `ElementalDamage` (2), `CritChance` (2) do jogador sem leitor: só
  nas builds em que nenhuma skill principal é calculada (o leitor é o cálculo da skill).
- De itens: `PhysicalDamageManaLeech` (4), `Weapon1:ReloadTime` (2), `MeleeWeaponRange` / `UnarmedRange` (1),
  `PhysicalMin` / `PhysicalMax` globais (1).
- Na lista da skill (linhas `[skill X]`): `CanPerformSkillWhileMoving` e `SkillMovementSpeed` (toda skill),
  `MovementSpeedPenalty`, `ChainCountMax`, `ProjectileCount`, `NoAdditionalProjectiles`, `PierceAllTargets`,
  `AreaOfEffect` da skill, `DamageSeal` / `HasSeals` / `SealCount` / `SealGainFrequency` / `SealRepeatPenalty`
  (Unleash), `AilmentMagnitude`, `EnergyGeneratedFromSkill`, `CannotChill` / `CannotFreeze` / `CannotShock` /
  `CannotElectrocute` (Flame Wall), `ElementalDamage` do Brutality em Twister, `ColdDamage` / `LightningDamage` em
  Shield Wall, `UsesMonsterPower`.
- Config sem leitor: `Multiplier:WhirlwindStages` e `Multiplier:WhirlwindStageAfterFirst` (2),
  `Multiplier:NearbyEnemies` e `Multiplier:NearbyRareOrUniqueEnemies` (1), `Multiplier:RageStack` (2).
- Accuracy por Dexterity (`calc-offence/src/setup.rs`): o Núcleo acrescentou só o dobro de `DoubledInherentAttributeBonuses`
  (caso `arvore2-gemling-accuracy-por-dex-em-dobro`). Faltam ali `NoDexBonusToAccuracy`, `NoDexterityAttributeBonuses`,
  `NoAttributeBonuses` e `DexAccBonusOverride` (CalcPerform.lua, "Add attribute bonuses").

### Buffs (calc-buffs)

- `Condition:CanGainRage` (5), `MaximumRage` (2), `RageRegen` (1), `RageRegenPercent` (1),
  `InherentRageLossIsPrevented` (1), `ManaRegenAppliesToRageRegen` (1).
- `Empowered` (5), `HeraldOfAshBuff` (3), `HeraldOfThunderHits` (4), `Condition:Shapeshifted` (4),
  `Condition:CanArmourBreak` (3), `ArcaneSurgeEffect` (2), `Condition:ArcaneSurge` (1), `WarcrySpeed` (16),
  `TotemPlacementSpeed` (14).
- Modificadores com alvo no inimigo que ninguém entrega nem lê: `[inimigo] BlindEffect` (2),
  `[inimigo] Condition:Hindered` (2).

### Defesa (calc-defence)

- `FlaskLifeRecoveryRate` (5), `FlaskLifeRecovery` (3), `LifeFlaskChargesGenerated` (2), `FlaskChargesGained` (1),
  `SelfAilmentDuration` (1), `MovementSpeedPenalty` do jogador (1).
- O núcleo passou a ter `Mod::scale.percent_of` (tag `PercentStat` do PoB) e `Cond::StatAtMost`. As linhas que a Defesa
  traduz em `statmap_defesa2.json` com stats próprios (`PercentStat:*`) continuam com ela; o `statmap.json` pula as
  chaves que os `statmap_*.json` já têm.

### Minions (calc-minion)

- `[minion Wolf Companion] Damage depende da saída Owner:Multiplier:IdolsInEquipment` (2): o contador de ídolos do
  dono não é escrito.
- `StrengthAddedToCompanions` (1), `MinionRevivalSpeed` (1), `[skill Wolf Pack] RevivingMinion` (2).

### Sem dono claro (não afetam número do painel)

- `ExtraPoints` (5), `AdditionalWeaponSet` (4), `PassivePointsToWeaponSetPoints` (4): contas de pontos da árvore, não
  entram no cálculo.

## Tradução (parte Núcleo): o que ficou de fora

- `SkillName`, `GlobalEffect`, `limitVar`, `PercentStat` de outro ator ou com `percentVar`, `statList` em
  `PerStat`/`StatThreshold`, e os tipos `LIST` restantes, `MAX` e `CHANCE` continuam sem representação (contagem por
  motivo em `gamedata/1.0/statmap-report.json`).
- `SlotName` e `ItemCondition`: só as linhas que a Defesa traduz à mão em `statmap_defesa2.json`.
- Efeito de nós pequenos vindo de joia (`JewelSmallPassiveSkillEffect`, `JewelNotablePassiveSkillEffect`, por raio):
  não feito; só o da árvore (Hulking Form).
- `itemmap.json` não carrega o campo `scale`: linha de item com `PercentStat` ou `limitTotal` continua recusada pelo
  gerador de itens.
