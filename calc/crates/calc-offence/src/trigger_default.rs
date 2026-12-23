//! GERADO por `calc/tools/trigger/export_default_attacks.py`: não editar à mão.
//! Fonte: `Data/CharacterMeleeSkills.lua` do PathOfBuilding-PoE2-0.27.0 e `gamedata/1.0/skills.json`.
//! Classe da mão principal, classe da mão secundária (`Any` = qualquer) e as skills padrão do par:
//! (id do efeito, nome da gem, `naturalMaxLevel`). É a tabela de `itemLib.getDefaultSkills` do PoB.
pub(crate) const DEFAULT_SKILLS: &[(&str, &str, &[(&str, &str, u32)])] = &[
    ("Any", "Buckler", &[("ParryPlayer", "Parry", 20)]),
    ("Any", "CrestShield", &[("ShieldBlockPlayer", "Raise Shield", 20)]),
    ("Any", "Targe", &[("ParryPlayer", "Parry", 20)]),
    ("Any", "TowerShield", &[("ShieldBlockPlayer", "Raise Shield", 20)]),
    ("Bow", "Any", &[("MeleeBowPlayer", "Bow Shot", 20)]),
    ("Claw", "Any", &[]),
    ("Claw", "Claw", &[]),
    ("Crossbow", "Any", &[("MeleeCrossbowPlayer", "Crossbow Shot", 20)]),
    ("Dagger", "Any", &[("MeleeDaggerPlayer", "Dagger Stab", 20)]),
    ("Dagger", "Dagger", &[("MeleeDaggerDaggerPlayer", "Dagger Stab", 20)]),
    ("Flail", "Any", &[]),
    ("One Hand Axe", "Any", &[]),
    ("One Hand Axe", "One Hand Axe", &[]),
    ("One Hand Axe", "Two Hand Axe", &[]),
    ("One Hand Mace", "Any", &[("Melee1HMacePlayer", "Mace Strike", 20)]),
    ("One Hand Mace", "One Hand Mace", &[("MeleeMaceMacePlayer", "Mace Strike", 20)]),
    ("One Hand Mace", "Two Hand Mace", &[("MeleeMaceMacePlayer", "Mace Strike", 20)]),
    ("One Hand Sword", "Any", &[("MeleeSwordShieldPlayer", "Sword Slash", 20)]),
    ("One Hand Sword", "One Hand Sword", &[("MeleeSwordSwordPlayer", "Sword Slash", 20), ("ParrySwordPlayer", "Parry", 20)]),
    ("One Hand Sword", "Two Hand Sword", &[("MeleeSwordSwordPlayer", "Sword Slash", 20)]),
    ("One Hand Sword", "Unarmed", &[("Melee1HSwordPlayer", "Sword Slash", 20)]),
    ("Spear", "Any", &[("MeleeSpearOffHandPlayer", "Spear Stab", 20), ("SpearThrowPlayer", "Spear Throw", 20)]),
    ("Spear", "Unarmed", &[("MeleeSpearPlayer", "Spear Stab", 20), ("SpearThrowPlayer", "Spear Throw", 20)]),
    ("Talisman", "Any", &[]),
    ("TrapTool", "Any", &[("ShrapnelTrapThrowPlayer", "Shrapnel Trap", 20)]),
    ("Two Hand Axe", "Any", &[]),
    ("Two Hand Axe", "One Hand Axe", &[]),
    ("Two Hand Axe", "Two Hand Axe", &[]),
    ("Two Hand Mace", "Any", &[("Melee2HMacePlayer", "Mace Strike", 20)]),
    ("Two Hand Mace", "One Hand Mace", &[("MeleeMaceMacePlayer", "Mace Strike", 20)]),
    ("Two Hand Mace", "Two Hand Mace", &[("MeleeMaceMacePlayer", "Mace Strike", 20)]),
    ("Two Hand Sword", "Any", &[("Melee2HSwordPlayer", "Sword Slash", 20)]),
    ("Two Hand Sword", "One Hand Sword", &[("MeleeSwordSwordPlayer", "Sword Slash", 20), ("ParrySwordPlayer", "Parry", 20)]),
    ("Two Hand Sword", "Two Hand Sword", &[("MeleeSwordSwordPlayer", "Sword Slash", 20)]),
    ("Unarmed", "Any", &[]),
    ("Unarmed", "Claw", &[]),
    ("Unarmed", "Dagger", &[("MeleeDaggerPlayer", "Dagger Stab", 20)]),
    ("Unarmed", "One Hand Axe", &[]),
    ("Unarmed", "One Hand Mace", &[("Melee1HMacePlayer", "Mace Strike", 20)]),
    ("Unarmed", "One Hand Sword", &[("Melee1HSwordPlayer", "Sword Slash", 20)]),
    ("Unarmed", "Two Hand Axe", &[]),
    ("Unarmed", "Two Hand Mace", &[("Melee1HMacePlayer", "Mace Strike", 20)]),
    ("Unarmed", "Two Hand Sword", &[("Melee1HSwordPlayer", "Sword Slash", 20)]),
    ("Warstaff", "Any", &[("MeleeQuarterstaffPlayer", "Quarterstaff Strike", 20)]),
];

// Ids de gem da tabela do PoB sem gem nos dados (em `Modules/Data.lua` o `gemByGameId` devolve `false` e o
// PoB não cria o ataque padrão; aqui a lista do par fica sem a skill):
// Claw / Any: Metadata/Items/Gem/SkillGemPlayerDefaultClaw
// Claw / Claw: Metadata/Items/Gem/SkillGemPlayerDefaultClawClaw
// Flail / Any: Metadata/Items/Gem/SkillGemPlayerDefaultFlail
// One Hand Axe / Any: Metadata/Items/Gem/SkillGemPlayerDefault1HAxe
// One Hand Axe / One Hand Axe: Metadata/Items/Gem/SkillGemPlayerDefaultAxeAxe
// One Hand Axe / Two Hand Axe: Metadata/Items/Gem/SkillGemPlayerDefaultAxeAxe
// Talisman / Any: Metadata/Items/Gem/SkillGemPlayerDefaultUnarmed
// Two Hand Axe / Any: Metadata/Items/Gem/SkillGemPlayerDefault2HAxe
// Two Hand Axe / One Hand Axe: Metadata/Items/Gem/SkillGemPlayerDefaultAxeAxe
// Two Hand Axe / Two Hand Axe: Metadata/Items/Gem/SkillGemPlayerDefaultAxeAxe
// Unarmed / Any: Metadata/Items/Gem/SkillGemPlayerDefaultUnarmed
// Unarmed / Claw: Metadata/Items/Gem/SkillGemPlayerDefaultClaw
// Unarmed / One Hand Axe: Metadata/Items/Gem/SkillGemPlayerDefault1HAxe
// Unarmed / Two Hand Axe: Metadata/Items/Gem/SkillGemPlayerDefault1HAxe
