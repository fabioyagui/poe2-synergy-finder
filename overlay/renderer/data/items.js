/* Gerado por tools/items.py em 2026-12-10 do RePoE PoE 2 (mods + base_items).
 * thresholds: a partir de que nível de área cada tier pode rolar (afixo) ou cair (base). Afixos de corrupção e
 * essência ficam fora. Regra do PoE 2: ilvl do drop = nível da área; o afixo só rola se ilvl >= nível do tier.
 * summary: categorias do cartão 'melhor possível aqui'. zoneNotes: notas por id de área (editar à mão em
 * renderer/data/items-notes.js, que este arquivo lê se existir). */
window.ITEMS = {
 "thresholds": [
  {
   "lv": 5,
   "cat": "+Skills",
   "t": "+1: Melee (amulet, gloves), Minion (amulet, helmet), Projectile (amulet, quiver), Spell (amulet, focus; level 10)"
  },
  {
   "lv": 41,
   "cat": "+Skills",
   "t": "+2: Melee (amulet, gloves), Minion (amulet, helmet), Projectile (amulet), Spell (amulet, focus)"
  },
  {
   "lv": 75,
   "cat": "+Skills",
   "t": "+3: Melee (amulet), Minion (amulet), Projectile (amulet), Spell (amulet)"
  },
  {
   "lv": 12,
   "cat": "All res",
   "t": "+3-5% to all Elemental Resistances"
  },
  {
   "lv": 26,
   "cat": "All res",
   "t": "+6-8% to all Elemental Resistances"
  },
  {
   "lv": 40,
   "cat": "All res",
   "t": "+9-11% to all Elemental Resistances"
  },
  {
   "lv": 54,
   "cat": "All res",
   "t": "+12-14% to all Elemental Resistances"
  },
  {
   "lv": 68,
   "cat": "All res",
   "t": "+15-16% to all Elemental Resistances"
  },
  {
   "lv": 1,
   "cat": "Boots",
   "t": "Runner's: 10% increased Movement Speed"
  },
  {
   "lv": 16,
   "cat": "Boots",
   "t": "Sprinter's: 15% increased Movement Speed"
  },
  {
   "lv": 33,
   "cat": "Boots",
   "t": "Stallion's: 20% increased Movement Speed"
  },
  {
   "lv": 46,
   "cat": "Boots",
   "t": "Gazelle's: 25% increased Movement Speed"
  },
  {
   "lv": 65,
   "cat": "Boots",
   "t": "Cheetah's: 30% increased Movement Speed"
  },
  {
   "lv": 82,
   "cat": "Boots",
   "t": "Hellion's: 35% increased Movement Speed"
  },
  {
   "lv": 16,
   "cat": "Chaos",
   "t": "+4-7% to Chaos Resistance"
  },
  {
   "lv": 30,
   "cat": "Chaos",
   "t": "+8-11% to Chaos Resistance"
  },
  {
   "lv": 44,
   "cat": "Chaos",
   "t": "+12-15% to Chaos Resistance"
  },
  {
   "lv": 56,
   "cat": "Chaos",
   "t": "+16-19% to Chaos Resistance"
  },
  {
   "lv": 68,
   "cat": "Chaos",
   "t": "+20-23% to Chaos Resistance"
  },
  {
   "lv": 81,
   "cat": "Chaos",
   "t": "+24-27% to Chaos Resistance"
  },
  {
   "lv": 5,
   "cat": "Charm",
   "t": "Ruby Charm"
  },
  {
   "lv": 5,
   "cat": "Charm",
   "t": "Sapphire Charm"
  },
  {
   "lv": 5,
   "cat": "Charm",
   "t": "Topaz Charm"
  },
  {
   "lv": 8,
   "cat": "Charm",
   "t": "Stone Charm"
  },
  {
   "lv": 10,
   "cat": "Charm",
   "t": "Silver Charm"
  },
  {
   "lv": 12,
   "cat": "Charm",
   "t": "Thawing Charm"
  },
  {
   "lv": 18,
   "cat": "Charm",
   "t": "Staunching Charm"
  },
  {
   "lv": 24,
   "cat": "Charm",
   "t": "Antidote Charm"
  },
  {
   "lv": 32,
   "cat": "Charm",
   "t": "Dousing Charm"
  },
  {
   "lv": 32,
   "cat": "Charm",
   "t": "Grounding Charm"
  },
  {
   "lv": 40,
   "cat": "Charm",
   "t": "Amethyst Charm"
  },
  {
   "lv": 40,
   "cat": "Charm",
   "t": "Cleansing Charm"
  },
  {
   "lv": 50,
   "cat": "Charm",
   "t": "Golden Charm"
  },
  {
   "lv": 5,
   "cat": "Crit",
   "t": "10-14% increased Critical Hit Chance (helmet, amulet)"
  },
  {
   "lv": 20,
   "cat": "Crit",
   "t": "15-19% increased Critical Hit Chance (helmet, amulet)"
  },
  {
   "lv": 30,
   "cat": "Crit",
   "t": "20-24% increased Critical Hit Chance (helmet, amulet)"
  },
  {
   "lv": 44,
   "cat": "Crit",
   "t": "25-29% increased Critical Hit Chance (helmet, amulet)"
  },
  {
   "lv": 58,
   "cat": "Crit",
   "t": "30-34% increased Critical Hit Chance (helmet, amulet)"
  },
  {
   "lv": 1,
   "cat": "Gloves",
   "t": "5-7% increased Attack Speed"
  },
  {
   "lv": 22,
   "cat": "Gloves",
   "t": "8-10% increased Attack Speed"
  },
  {
   "lv": 37,
   "cat": "Gloves",
   "t": "11-13% increased Attack Speed"
  },
  {
   "lv": 60,
   "cat": "Gloves",
   "t": "14-16% increased Attack Speed"
  },
  {
   "lv": 1,
   "cat": "Life",
   "t": "Hale: +10-19 to maximum Life"
  },
  {
   "lv": 6,
   "cat": "Life",
   "t": "Healthy: +20-29 to maximum Life"
  },
  {
   "lv": 16,
   "cat": "Life",
   "t": "Sanguine: +30-39 to maximum Life"
  },
  {
   "lv": 24,
   "cat": "Life",
   "t": "Stalwart: +40-59 to maximum Life"
  },
  {
   "lv": 33,
   "cat": "Life",
   "t": "Stout: +60-69 to maximum Life"
  },
  {
   "lv": 38,
   "cat": "Life",
   "t": "Robust: +70-84 to maximum Life"
  },
  {
   "lv": 46,
   "cat": "Life",
   "t": "Rotund: +85-99 to maximum Life"
  },
  {
   "lv": 54,
   "cat": "Life",
   "t": "Virile: +100-119 to maximum Life"
  },
  {
   "lv": 60,
   "cat": "Life",
   "t": "Athlete's: +120-149 to maximum Life"
  },
  {
   "lv": 65,
   "cat": "Life",
   "t": "Fecund: +150-174 to maximum Life"
  },
  {
   "lv": 70,
   "cat": "Life",
   "t": "Vigorous: +175-189 to maximum Life"
  },
  {
   "lv": 75,
   "cat": "Life",
   "t": "Rapturous: +190-199 to maximum Life"
  },
  {
   "lv": 80,
   "cat": "Life",
   "t": "Prime: +200-214 to maximum Life"
  },
  {
   "lv": 1,
   "cat": "Life flask",
   "t": "Lesser Life Flask"
  },
  {
   "lv": 4,
   "cat": "Life flask",
   "t": "Medium Life Flask"
  },
  {
   "lv": 10,
   "cat": "Life flask",
   "t": "Greater Life Flask"
  },
  {
   "lv": 16,
   "cat": "Life flask",
   "t": "Grand Life Flask"
  },
  {
   "lv": 23,
   "cat": "Life flask",
   "t": "Giant Life Flask"
  },
  {
   "lv": 30,
   "cat": "Life flask",
   "t": "Colossal Life Flask"
  },
  {
   "lv": 40,
   "cat": "Life flask",
   "t": "Gargantuan Life Flask"
  },
  {
   "lv": 50,
   "cat": "Life flask",
   "t": "Transcendent Life Flask"
  },
  {
   "lv": 60,
   "cat": "Life flask",
   "t": "Ultimate Life Flask"
  },
  {
   "lv": 1,
   "cat": "Res",
   "t": "+6-10% to Fire/Cold/Lightning Resistance"
  },
  {
   "lv": 12,
   "cat": "Res",
   "t": "+11-15% to Fire/Cold/Lightning Resistance"
  },
  {
   "lv": 24,
   "cat": "Res",
   "t": "+16-20% to Fire/Cold/Lightning Resistance"
  },
  {
   "lv": 36,
   "cat": "Res",
   "t": "+21-25% to Fire/Cold/Lightning Resistance"
  },
  {
   "lv": 48,
   "cat": "Res",
   "t": "+26-30% to Fire/Cold/Lightning Resistance"
  },
  {
   "lv": 60,
   "cat": "Res",
   "t": "+31-35% to Fire/Cold/Lightning Resistance"
  },
  {
   "lv": 71,
   "cat": "Res",
   "t": "+36-40% to Fire/Cold/Lightning Resistance"
  },
  {
   "lv": 82,
   "cat": "Res",
   "t": "+41-45% to Fire/Cold/Lightning Resistance"
  },
  {
   "lv": 16,
   "cat": "Spirit",
   "t": "Lady's: +30-33 to Spirit (amulet)"
  },
  {
   "lv": 25,
   "cat": "Spirit",
   "t": "Baronness': +34-37 to Spirit (amulet)"
  },
  {
   "lv": 33,
   "cat": "Spirit",
   "t": "Viscountess': +38-42 to Spirit (amulet)"
  },
  {
   "lv": 46,
   "cat": "Spirit",
   "t": "Marchioness': +43-46 to Spirit (amulet)"
  },
  {
   "lv": 54,
   "cat": "Spirit",
   "t": "Countess': +47-50 to Spirit (amulet)"
  },
  {
   "lv": 1,
   "cat": "Weapon",
   "t": "Heavy: 40-49% increased Physical Damage"
  },
  {
   "lv": 8,
   "cat": "Weapon",
   "t": "Serrated: 50-64% increased Physical Damage"
  },
  {
   "lv": 16,
   "cat": "Weapon",
   "t": "Wicked: 65-84% increased Physical Damage"
  },
  {
   "lv": 33,
   "cat": "Weapon",
   "t": "Vicious: 85-109% increased Physical Damage"
  },
  {
   "lv": 46,
   "cat": "Weapon",
   "t": "Bloodthirsty: 110-134% increased Physical Damage"
  },
  {
   "lv": 60,
   "cat": "Weapon",
   "t": "Cruel: 135-154% increased Physical Damage"
  },
  {
   "lv": 75,
   "cat": "Weapon",
   "t": "Tyrannical: 155-169% increased Physical Damage"
  },
  {
   "lv": 82,
   "cat": "Weapon",
   "t": "Merciless: 170-179% increased Physical Damage"
  },
  {
   "lv": 2,
   "cat": "Weapon +skills",
   "t": "sceptre +1 Minion"
  },
  {
   "lv": 5,
   "cat": "Weapon +skills",
   "t": "staff +2 Spell, wand +1 Spell"
  },
  {
   "lv": 18,
   "cat": "Weapon +skills",
   "t": "1H weapon +1 Melee, 2H weapon +2 Melee, bow +1 Projectile, crossbow +2 Projectile, spear +1 Melee, spear +1 Projectile"
  },
  {
   "lv": 25,
   "cat": "Weapon +skills",
   "t": "sceptre +2 Minion, staff +3 Spell, wand +2 Spell"
  },
  {
   "lv": 36,
   "cat": "Weapon +skills",
   "t": "1H weapon +2 Melee, 2H weapon +3 Melee, bow +2 Projectile, crossbow +3 Projectile, spear +2 Melee, spear +2 Projectile"
  },
  {
   "lv": 55,
   "cat": "Weapon +skills",
   "t": "1H weapon +3 Melee, 2H weapon +4 Melee, bow +3 Projectile, crossbow +4 Projectile, sceptre +3 Minion, spear +3 Melee, spear +3 Projectile, staff +4 Spell, wand +3 Spell"
  },
  {
   "lv": 78,
   "cat": "Weapon +skills",
   "t": "sceptre +4 Minion, staff +5 Spell, wand +4 Spell"
  },
  {
   "lv": 81,
   "cat": "Weapon +skills",
   "t": "1H weapon +4 Melee, 2H weapon +5 Melee, bow +4 Projectile, crossbow +5 Projectile, spear +4 Melee, spear +4 Projectile"
  }
 ],
 "bases": {
  "One Hand Sword": [
   {
    "n": "Energy Blade",
    "lv": 1,
    "req": {},
    "dmg": 0.0,
    "aps": 1.7,
    "crit": 7.0
   },
   {
    "n": "Golden Blade",
    "lv": 1,
    "req": {},
    "dmg": 15.5,
    "aps": 1.1,
    "crit": 5.0
   },
   {
    "n": "Shortsword",
    "lv": 1,
    "req": {},
    "dmg": 7.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Broadsword",
    "lv": 6,
    "req": {
     "s": 9,
     "d": 9
    },
    "dmg": 10.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Vampiric Blade",
    "lv": 11,
    "req": {
     "s": 14,
     "d": 14
    },
    "dmg": 15.5,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "Scimitar",
    "lv": 16,
    "req": {
     "s": 19,
     "d": 19
    },
    "dmg": 18.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Charred Shortsword",
    "lv": 21,
    "req": {
     "s": 23,
     "d": 23
    },
    "dmg": 26.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Sickle Sword",
    "lv": 28,
    "req": {
     "s": 29,
     "d": 29
    },
    "dmg": 28.0,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "Falchion",
    "lv": 33,
    "req": {
     "s": 34,
     "d": 34
    },
    "dmg": 32.0,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "Treasured Blade",
    "lv": 40,
    "req": {
     "s": 40,
     "d": 40
    },
    "dmg": 36.0,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Cutlass",
    "lv": 45,
    "req": {
     "s": 45,
     "d": 45
    },
    "dmg": 41.0,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "Runic Shortsword",
    "lv": 50,
    "req": {
     "s": 49,
     "d": 49
    },
    "dmg": 40.5,
    "aps": 1.65,
    "crit": 5.0
   },
   {
    "n": "Messer",
    "lv": 52,
    "req": {
     "s": 51,
     "d": 51
    },
    "dmg": 43.0,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Commander Sword",
    "lv": 54,
    "req": {
     "s": 53,
     "d": 53
    },
    "dmg": 48.0,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "Dark Blade",
    "lv": 65,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 54.0,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "[DNT] Halfsword",
    "lv": 67,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 56.0,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "[DNT] Flat Blade",
    "lv": 72,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 59.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "[DNT] Carved Blade",
    "lv": 75,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 61.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "[DNT] Reaper Sword",
    "lv": 77,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 63.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "[DNT] Siphoning Sword",
    "lv": 77,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 63.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "[DNT] Coveted Blade",
    "lv": 78,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 63.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "[DNT] Rider Blade",
    "lv": 78,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 63.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "[DNT] Molten Blade",
    "lv": 79,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 63.5,
    "aps": 1.55,
    "crit": 5.0
   }
  ],
  "Two Hand Sword": [
   {
    "n": "Corroded Longsword",
    "lv": 1,
    "req": {},
    "dmg": 12.5,
    "aps": 1.3,
    "crit": 5.0
   },
   {
    "n": "Energy Blade",
    "lv": 1,
    "req": {},
    "dmg": 0.0,
    "aps": 1.6,
    "crit": 7.0
   },
   {
    "n": "Iron Greatsword",
    "lv": 6,
    "req": {
     "s": 9,
     "d": 9
    },
    "dmg": 18.0,
    "aps": 1.35,
    "crit": 5.0
   },
   {
    "n": "Blessed Claymore",
    "lv": 11,
    "req": {
     "s": 14,
     "d": 14
    },
    "dmg": 25.5,
    "aps": 1.3,
    "crit": 5.0
   },
   {
    "n": "Broad Greatsword",
    "lv": 16,
    "req": {
     "s": 19,
     "d": 19
    },
    "dmg": 33.5,
    "aps": 1.25,
    "crit": 5.0
   },
   {
    "n": "Rippled Greatsword",
    "lv": 22,
    "req": {
     "s": 24,
     "d": 24
    },
    "dmg": 40.0,
    "aps": 1.3,
    "crit": 5.0
   },
   {
    "n": "Arced Longsword",
    "lv": 28,
    "req": {
     "s": 29,
     "d": 29
    },
    "dmg": 44.5,
    "aps": 1.35,
    "crit": 5.0
   },
   {
    "n": "Stone Greatsword",
    "lv": 33,
    "req": {
     "s": 34,
     "d": 34
    },
    "dmg": 53.5,
    "aps": 1.3,
    "crit": 5.0
   },
   {
    "n": "Obsidian Greatsword",
    "lv": 36,
    "req": {
     "s": 37,
     "d": 37
    },
    "dmg": 61.0,
    "aps": 1.25,
    "crit": 5.0
   },
   {
    "n": "Keen Greatsword",
    "lv": 45,
    "req": {
     "s": 45,
     "d": 45
    },
    "dmg": 69.5,
    "aps": 1.3,
    "crit": 5.0
   },
   {
    "n": "Ancient Greatblade",
    "lv": 49,
    "req": {
     "s": 49,
     "d": 49
    },
    "dmg": 79.0,
    "aps": 1.25,
    "crit": 5.0
   },
   {
    "n": "Flanged Greatblade",
    "lv": 52,
    "req": {
     "s": 51,
     "d": 51
    },
    "dmg": 78.5,
    "aps": 1.3,
    "crit": 5.0
   },
   {
    "n": "Regalia Longsword",
    "lv": 54,
    "req": {
     "s": 53,
     "d": 53
    },
    "dmg": 76.5,
    "aps": 1.35,
    "crit": 5.0
   },
   {
    "n": "Ultra Greatsword",
    "lv": 65,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 95.5,
    "aps": 1.3,
    "crit": 5.0
   },
   {
    "n": "[DNT] Ancient Longsword",
    "lv": 67,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 98.5,
    "aps": 1.3,
    "crit": 5.0
   },
   {
    "n": "[DNT] Ferric Greatsword",
    "lv": 72,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 104.5,
    "aps": 1.3,
    "crit": 5.0
   },
   {
    "n": "[DNT] Carved Greatsword",
    "lv": 75,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 108.0,
    "aps": 1.3,
    "crit": 5.0
   },
   {
    "n": "[DNT] Holy Greatblade",
    "lv": 77,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 111.0,
    "aps": 1.3,
    "crit": 5.0
   },
   {
    "n": "[DNT] Jagged Greatsword",
    "lv": 77,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 111.0,
    "aps": 1.3,
    "crit": 5.0
   },
   {
    "n": "[DNT] Midnight Greatsword",
    "lv": 78,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 111.0,
    "aps": 1.3,
    "crit": 5.0
   },
   {
    "n": "[DNT] Wide Greatsword",
    "lv": 78,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 111.0,
    "aps": 1.3,
    "crit": 5.0
   },
   {
    "n": "[DNT] Crested Greatsword",
    "lv": 79,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 111.0,
    "aps": 1.3,
    "crit": 5.0
   }
  ],
  "One Hand Axe": [
   {
    "n": "Dull Hatchet",
    "lv": 1,
    "req": {},
    "dmg": 7.0,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "Hook Axe",
    "lv": 4,
    "req": {
     "s": 9
    },
    "dmg": 9.5,
    "aps": 1.45,
    "crit": 5.0
   },
   {
    "n": "Bearded Axe",
    "lv": 10,
    "req": {
     "s": 17,
     "d": 9
    },
    "dmg": 14.5,
    "aps": 1.45,
    "crit": 5.0
   },
   {
    "n": "Extended Cleaver",
    "lv": 16,
    "req": {
     "s": 25,
     "d": 12
    },
    "dmg": 16.5,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "Bandit Hatchet",
    "lv": 20,
    "req": {
     "s": 30,
     "d": 14
    },
    "dmg": 22.0,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "Crescent Axe",
    "lv": 26,
    "req": {
     "s": 38,
     "d": 17
    },
    "dmg": 27.5,
    "aps": 1.4,
    "crit": 6.5
   },
   {
    "n": "Carving Hatchet",
    "lv": 33,
    "req": {
     "s": 47,
     "d": 20
    },
    "dmg": 31.5,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "Sacrificial Axe",
    "lv": 37,
    "req": {
     "s": 52,
     "d": 22
    },
    "dmg": 31.0,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "Boarding Hatchet",
    "lv": 45,
    "req": {
     "s": 63,
     "d": 26
    },
    "dmg": 39.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Fury Cleaver",
    "lv": 48,
    "req": {
     "s": 67,
     "d": 27
    },
    "dmg": 46.0,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Battle Axe",
    "lv": 52,
    "req": {
     "s": 72,
     "d": 29
    },
    "dmg": 46.5,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "Profane Cleaver",
    "lv": 54,
    "req": {
     "s": 75,
     "d": 30
    },
    "dmg": 47.5,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "Dread Hatchet",
    "lv": 65,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 56.5,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "[DNT] Callous Hatchet",
    "lv": 67,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 58.0,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "[DNT] Catcher Axe",
    "lv": 72,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 61.5,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "[DNT] Hacking Hatchet",
    "lv": 75,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 63.5,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "[DNT] Aged Axe",
    "lv": 77,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 65.0,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "[DNT] Moonlight Axe",
    "lv": 77,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 65.0,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "[DNT] Ritualistic Axe",
    "lv": 78,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 65.0,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "[DNT] Towering Axe",
    "lv": 78,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 65.0,
    "aps": 1.5,
    "crit": 5.0
   },
   {
    "n": "[DNT] Vagabond Axe",
    "lv": 79,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 65.0,
    "aps": 1.5,
    "crit": 5.0
   }
  ],
  "Two Hand Axe": [
   {
    "n": "Splitting Greataxe",
    "lv": 1,
    "req": {},
    "dmg": 14.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Light Halberd",
    "lv": 4,
    "req": {
     "s": 9
    },
    "dmg": 17.5,
    "aps": 1.25,
    "crit": 5.0
   },
   {
    "n": "Executioner Greataxe",
    "lv": 10,
    "req": {
     "s": 17,
     "d": 9
    },
    "dmg": 25.5,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Arched Greataxe",
    "lv": 16,
    "req": {
     "s": 25,
     "d": 12
    },
    "dmg": 38.0,
    "aps": 1.15,
    "crit": 5.0
   },
   {
    "n": "Elegant Glaive",
    "lv": 20,
    "req": {
     "s": 30,
     "d": 14
    },
    "dmg": 41.5,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Savage Greataxe",
    "lv": 27,
    "req": {
     "s": 39,
     "d": 17
    },
    "dmg": 46.5,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Rending Halberd",
    "lv": 33,
    "req": {
     "s": 47,
     "d": 20
    },
    "dmg": 59.0,
    "aps": 1.2,
    "crit": 6.5
   },
   {
    "n": "Jagged Greataxe",
    "lv": 40,
    "req": {
     "s": 56,
     "d": 23
    },
    "dmg": 71.0,
    "aps": 1.15,
    "crit": 5.0
   },
   {
    "n": "Reaver Glaive",
    "lv": 45,
    "req": {
     "s": 63,
     "d": 26
    },
    "dmg": 78.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Ember Greataxe",
    "lv": 50,
    "req": {
     "s": 70,
     "d": 28
    },
    "dmg": 106.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Ceremonial Halberd",
    "lv": 52,
    "req": {
     "s": 72,
     "d": 29
    },
    "dmg": 88.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Monument Greataxe",
    "lv": 57,
    "req": {
     "s": 79,
     "d": 32
    },
    "dmg": 95.5,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Vile Greataxe",
    "lv": 65,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 107.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "[DNT] Dividing Greataxe",
    "lv": 67,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 109.5,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "[DNT] Feathersteel Halberd",
    "lv": 72,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 117.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "[DNT] Severing Halberd",
    "lv": 75,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 121.5,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "[DNT] Grimhold Axe",
    "lv": 77,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 124.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "[DNT] Violent Greataxe",
    "lv": 77,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 124.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "[DNT] Clawed Greataxe",
    "lv": 78,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 124.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "[DNT] Notched Greataxe",
    "lv": 78,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 124.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "[DNT] Intricate Greataxe",
    "lv": 79,
    "req": {
     "s": 89,
     "d": 36
    },
    "dmg": 124.0,
    "aps": 1.2,
    "crit": 5.0
   }
  ],
  "One Hand Mace": [
   {
    "n": "Wooden Club",
    "lv": 1,
    "req": {},
    "dmg": 8.0,
    "aps": 1.45,
    "crit": 5.0
   },
   {
    "n": "Smithing Hammer",
    "lv": 4,
    "req": {
     "s": 11
    },
    "dmg": 14.5,
    "aps": 1.45,
    "crit": 5.0
   },
   {
    "n": "Slim Mace",
    "lv": 10,
    "req": {
     "s": 21
    },
    "dmg": 14.0,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Spiked Club",
    "lv": 16,
    "req": {
     "s": 31
    },
    "dmg": 19.5,
    "aps": 1.45,
    "crit": 5.0
   },
   {
    "n": "Warpick",
    "lv": 22,
    "req": {
     "s": 41
    },
    "dmg": 21.0,
    "aps": 1.45,
    "crit": 7.0
   },
   {
    "n": "Plated Mace",
    "lv": 26,
    "req": {
     "s": 48
    },
    "dmg": 28.0,
    "aps": 1.4,
    "crit": 5.0
   },
   {
    "n": "Brigand Mace",
    "lv": 33,
    "req": {
     "s": 60
    },
    "dmg": 33.0,
    "aps": 1.45,
    "crit": 5.0
   },
   {
    "n": "Construct Hammer",
    "lv": 36,
    "req": {
     "s": 65
    },
    "dmg": 34.5,
    "aps": 1.4,
    "crit": 5.0
   },
   {
    "n": "Calescent Hammer",
    "lv": 45,
    "req": {
     "s": 80
    },
    "dmg": 59.0,
    "aps": 1.45,
    "crit": 5.0
   },
   {
    "n": "Morning Star",
    "lv": 45,
    "req": {
     "s": 80
    },
    "dmg": 41.0,
    "aps": 1.45,
    "crit": 6.5
   },
   {
    "n": "Kalguuran Forgehammer",
    "lv": 47,
    "req": {},
    "dmg": 44.0,
    "aps": 1.45,
    "crit": 5.0
   },
   {
    "n": "Flared Mace",
    "lv": 48,
    "req": {
     "s": 86
    },
    "dmg": 41.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Jade Club",
    "lv": 49,
    "req": {
     "s": 87
    },
    "dmg": 41.0,
    "aps": 1.45,
    "crit": 5.0
   },
   {
    "n": "Battle Pick",
    "lv": 51,
    "req": {
     "s": 91
    },
    "dmg": 41.0,
    "aps": 1.45,
    "crit": 7.0
   },
   {
    "n": "Lumen Mace",
    "lv": 52,
    "req": {
     "s": 92
    },
    "dmg": 48.0,
    "aps": 1.45,
    "crit": 5.0
   },
   {
    "n": "Marching Mace",
    "lv": 54,
    "req": {
     "s": 96
    },
    "dmg": 51.0,
    "aps": 1.4,
    "crit": 5.0
   },
   {
    "n": "Execratus Hammer",
    "lv": 55,
    "req": {
     "s": 97
    },
    "dmg": 50.0,
    "aps": 1.45,
    "crit": 5.0
   },
   {
    "n": "Bandit Mace",
    "lv": 59,
    "req": {
     "s": 104
    },
    "dmg": 53.0,
    "aps": 1.45,
    "crit": 5.0
   },
   {
    "n": "Structured Hammer",
    "lv": 62,
    "req": {
     "s": 109
    },
    "dmg": 54.5,
    "aps": 1.4,
    "crit": 5.0
   },
   {
    "n": "Torment Club",
    "lv": 65,
    "req": {
     "s": 114
    },
    "dmg": 58.5,
    "aps": 1.45,
    "crit": 5.0
   },
   {
    "n": "Flanged Mace",
    "lv": 67,
    "req": {
     "s": 134
    },
    "dmg": 56.0,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Crown Mace",
    "lv": 72,
    "req": {
     "s": 149
    },
    "dmg": 66.0,
    "aps": 1.4,
    "crit": 5.0
   },
   {
    "n": "Marauding Mace",
    "lv": 77,
    "req": {
     "s": 163
    },
    "dmg": 67.5,
    "aps": 1.45,
    "crit": 5.0
   },
   {
    "n": "Molten Hammer",
    "lv": 77,
    "req": {
     "s": 163
    },
    "dmg": 94.5,
    "aps": 1.45,
    "crit": 5.0
   },
   {
    "n": "Akoyan Club",
    "lv": 78,
    "req": {
     "s": 163
    },
    "dmg": 61.0,
    "aps": 1.45,
    "crit": 5.0
   },
   {
    "n": "Strife Pick",
    "lv": 78,
    "req": {
     "s": 163
    },
    "dmg": 57.5,
    "aps": 1.45,
    "crit": 7.0
   },
   {
    "n": "Fortified Hammer",
    "lv": 79,
    "req": {
     "s": 163
    },
    "dmg": 66.5,
    "aps": 1.4,
    "crit": 5.0
   }
  ],
  "Two Hand Mace": [
   {
    "n": "Felled Greatclub",
    "lv": 1,
    "req": {},
    "dmg": 15.5,
    "aps": 1.1,
    "crit": 5.0
   },
   {
    "n": "Oak Greathammer",
    "lv": 4,
    "req": {
     "s": 11
    },
    "dmg": 23.0,
    "aps": 1.0,
    "crit": 5.0
   },
   {
    "n": "Forge Maul",
    "lv": 11,
    "req": {
     "s": 23
    },
    "dmg": 30.5,
    "aps": 1.05,
    "crit": 5.0
   },
   {
    "n": "Studded Greatclub",
    "lv": 16,
    "req": {
     "s": 31
    },
    "dmg": 40.0,
    "aps": 1.1,
    "crit": 5.0
   },
   {
    "n": "Cultist Greathammer",
    "lv": 22,
    "req": {
     "s": 41
    },
    "dmg": 42.5,
    "aps": 1.05,
    "crit": 5.0
   },
   {
    "n": "Temple Maul",
    "lv": 28,
    "req": {
     "s": 52
    },
    "dmg": 53.5,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Leaden Greathammer",
    "lv": 33,
    "req": {
     "s": 60
    },
    "dmg": 68.0,
    "aps": 1.1,
    "crit": 5.0
   },
   {
    "n": "Crumbling Maul",
    "lv": 38,
    "req": {
     "s": 68
    },
    "dmg": 68.5,
    "aps": 1.1,
    "crit": 8.0
   },
   {
    "n": "Pointed Maul",
    "lv": 45,
    "req": {
     "s": 80
    },
    "dmg": 85.0,
    "aps": 1.1,
    "crit": 6.5
   },
   {
    "n": "Snakewood Greathammer",
    "lv": 45,
    "req": {
     "s": 80
    },
    "dmg": 88.5,
    "aps": 1.05,
    "crit": 5.0
   },
   {
    "n": "Blacksmith Maul",
    "lv": 48,
    "req": {
     "s": 86
    },
    "dmg": 88.5,
    "aps": 1.05,
    "crit": 5.0
   },
   {
    "n": "Totemic Greatclub",
    "lv": 50,
    "req": {
     "s": 89
    },
    "dmg": 91.0,
    "aps": 1.1,
    "crit": 5.0
   },
   {
    "n": "Zealot Greathammer",
    "lv": 51,
    "req": {
     "s": 91
    },
    "dmg": 82.5,
    "aps": 1.05,
    "crit": 5.0
   },
   {
    "n": "Greatmace",
    "lv": 52,
    "req": {
     "s": 92
    },
    "dmg": 99.0,
    "aps": 1.1,
    "crit": 5.0
   },
   {
    "n": "Precise Greathammer",
    "lv": 54,
    "req": {
     "s": 96
    },
    "dmg": 102.5,
    "aps": 1.1,
    "crit": 5.0
   },
   {
    "n": "Solemn Maul",
    "lv": 54,
    "req": {
     "s": 96
    },
    "dmg": 91.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Heavy Greathammer",
    "lv": 59,
    "req": {
     "s": 104
    },
    "dmg": 110.5,
    "aps": 1.1,
    "crit": 5.0
   },
   {
    "n": "Disintegrating Maul",
    "lv": 62,
    "req": {
     "s": 109
    },
    "dmg": 102.0,
    "aps": 1.1,
    "crit": 8.0
   },
   {
    "n": "Giant Maul",
    "lv": 65,
    "req": {
     "s": 114
    },
    "dmg": 120.0,
    "aps": 1.1,
    "crit": 5.0
   },
   {
    "n": "Anvil Maul",
    "lv": 67,
    "req": {
     "s": 134
    },
    "dmg": 118.5,
    "aps": 1.05,
    "crit": 5.0
   },
   {
    "n": "Aberrant Sledge",
    "lv": 70,
    "req": {
     "s": 163
    },
    "dmg": 114.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Sacred Maul",
    "lv": 72,
    "req": {
     "s": 149
    },
    "dmg": 117.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Ironwood Greathammer",
    "lv": 77,
    "req": {
     "s": 163
    },
    "dmg": 150.5,
    "aps": 1.0,
    "crit": 5.0
   },
   {
    "n": "Massive Greathammer",
    "lv": 77,
    "req": {
     "s": 163
    },
    "dmg": 140.0,
    "aps": 1.1,
    "crit": 5.0
   },
   {
    "n": "Fanatic Greathammer",
    "lv": 78,
    "req": {
     "s": 163
    },
    "dmg": 119.0,
    "aps": 1.05,
    "crit": 5.0
   },
   {
    "n": "Tawhoan Greatclub",
    "lv": 78,
    "req": {
     "s": 163
    },
    "dmg": 133.0,
    "aps": 1.1,
    "crit": 5.0
   },
   {
    "n": "Ruination Maul",
    "lv": 79,
    "req": {
     "s": 163
    },
    "dmg": 115.5,
    "aps": 1.1,
    "crit": 8.0
   }
  ],
  "Spear": [
   {
    "n": "Hardwood Spear",
    "lv": 1,
    "req": {},
    "dmg": 7.0,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Ironhead Spear",
    "lv": 5,
    "req": {
     "d": 10
    },
    "dmg": 10.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Hunting Spear",
    "lv": 10,
    "req": {
     "s": 9,
     "d": 17
    },
    "dmg": 13.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Winged Spear",
    "lv": 16,
    "req": {
     "s": 12,
     "d": 25
    },
    "dmg": 17.0,
    "aps": 1.7,
    "crit": 5.0
   },
   {
    "n": "War Spear",
    "lv": 21,
    "req": {
     "s": 14,
     "d": 31
    },
    "dmg": 21.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Forked Spear",
    "lv": 26,
    "req": {
     "s": 17,
     "d": 38
    },
    "dmg": 25.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Barbed Spear",
    "lv": 33,
    "req": {
     "s": 20,
     "d": 47
    },
    "dmg": 29.0,
    "aps": 1.5,
    "crit": 6.0
   },
   {
    "n": "Broad Spear",
    "lv": 40,
    "req": {
     "s": 26,
     "d": 55
    },
    "dmg": 40.0,
    "aps": 1.4,
    "crit": 5.0
   },
   {
    "n": "Crossblade Spear",
    "lv": 45,
    "req": {
     "s": 26,
     "d": 63
    },
    "dmg": 38.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Steelhead Spear",
    "lv": 45,
    "req": {
     "s": 26,
     "d": 63
    },
    "dmg": 38.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Coursing Spear",
    "lv": 48,
    "req": {
     "s": 27,
     "d": 67
    },
    "dmg": 41.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Seaglass Spear",
    "lv": 51,
    "req": {
     "s": 29,
     "d": 71,
     "i": 50
    },
    "dmg": 41.0,
    "aps": 1.6,
    "crit": 7.0
   },
   {
    "n": "Swift Spear",
    "lv": 51,
    "req": {
     "s": 29,
     "d": 71
    },
    "dmg": 42.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Sword Spear",
    "lv": 52,
    "req": {
     "s": 29,
     "d": 72
    },
    "dmg": 43.0,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Branched Spear",
    "lv": 54,
    "req": {
     "s": 30,
     "d": 75
    },
    "dmg": 46.0,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Striking Spear",
    "lv": 55,
    "req": {
     "s": 31,
     "d": 76
    },
    "dmg": 57.0,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Jagged Spear",
    "lv": 59,
    "req": {
     "s": 33,
     "d": 81
    },
    "dmg": 47.0,
    "aps": 1.5,
    "crit": 6.0
   },
   {
    "n": "Massive Spear",
    "lv": 62,
    "req": {
     "s": 40,
     "d": 80
    },
    "dmg": 57.5,
    "aps": 1.4,
    "crit": 5.0
   },
   {
    "n": "Helix Spear",
    "lv": 65,
    "req": {
     "s": 36,
     "d": 89
    },
    "dmg": 52.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Orichalcum Spear",
    "lv": 67,
    "req": {
     "s": 41,
     "d": 104
    },
    "dmg": 54.0,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Soaring Spear",
    "lv": 70,
    "req": {
     "s": 41,
     "d": 115
    },
    "dmg": 50.0,
    "aps": 1.7,
    "crit": 5.0
   },
   {
    "n": "Pronged Spear",
    "lv": 72,
    "req": {
     "s": 46,
     "d": 115
    },
    "dmg": 59.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Guardian Spear",
    "lv": 75,
    "req": {
     "s": 50,
     "d": 127
    },
    "dmg": 58.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Spiked Spear",
    "lv": 77,
    "req": {
     "s": 50,
     "d": 127
    },
    "dmg": 58.5,
    "aps": 1.5,
    "crit": 6.0
   },
   {
    "n": "Stalking Spear",
    "lv": 77,
    "req": {
     "s": 50,
     "d": 127
    },
    "dmg": 63.0,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Akoyan Spear",
    "lv": 78,
    "req": {
     "s": 50,
     "d": 127,
     "i": 90
    },
    "dmg": 55.5,
    "aps": 1.6,
    "crit": 7.0
   },
   {
    "n": "Flying Spear",
    "lv": 78,
    "req": {
     "s": 50,
     "d": 127
    },
    "dmg": 61.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Grand Spear",
    "lv": 79,
    "req": {
     "s": 68,
     "d": 109
    },
    "dmg": 70.0,
    "aps": 1.4,
    "crit": 5.0
   }
  ],
  "Claw": [
   {
    "n": "Crude Claw",
    "lv": 1,
    "req": {},
    "dmg": 7.0,
    "aps": 1.65,
    "crit": 5.0
   },
   {
    "n": "Pict Claw",
    "lv": 6,
    "req": {
     "d": 14
    },
    "dmg": 10.0,
    "aps": 1.7,
    "crit": 5.0
   },
   {
    "n": "Wolfbone Claw",
    "lv": 12,
    "req": {
     "d": 24
    },
    "dmg": 15.0,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Forked Claw",
    "lv": 16,
    "req": {
     "d": 31
    },
    "dmg": 18.0,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Plated Claw",
    "lv": 22,
    "req": {
     "d": 41
    },
    "dmg": 22.0,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Edged Claw",
    "lv": 28,
    "req": {
     "d": 52
    },
    "dmg": 24.5,
    "aps": 1.7,
    "crit": 5.0
   },
   {
    "n": "Arced Claw",
    "lv": 33,
    "req": {
     "d": 60
    },
    "dmg": 29.0,
    "aps": 1.65,
    "crit": 5.0
   },
   {
    "n": "Hooked Claw",
    "lv": 36,
    "req": {
     "d": 65
    },
    "dmg": 32.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Razorglass Claw",
    "lv": 45,
    "req": {
     "d": 80
    },
    "dmg": 38.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Sharktooth Claw",
    "lv": 49,
    "req": {
     "d": 87
    },
    "dmg": 38.5,
    "aps": 1.7,
    "crit": 5.0
   },
   {
    "n": "Armoured Claw",
    "lv": 52,
    "req": {
     "d": 92
    },
    "dmg": 45.0,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Piercing Claw",
    "lv": 55,
    "req": {
     "d": 97
    },
    "dmg": 45.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Talon Claw",
    "lv": 65,
    "req": {
     "d": 114
    },
    "dmg": 51.0,
    "aps": 1.65,
    "crit": 5.0
   }
  ],
  "Dagger": [
   {
    "n": "Glass Shank",
    "lv": 1,
    "req": {},
    "dmg": 6.5,
    "aps": 1.55,
    "crit": 15.0
   },
   {
    "n": "Crone Knife",
    "lv": 6,
    "req": {
     "d": 9,
     "i": 9
    },
    "dmg": 9.5,
    "aps": 1.55,
    "crit": 15.0
   },
   {
    "n": "Simple Dagger",
    "lv": 12,
    "req": {
     "d": 15,
     "i": 15
    },
    "dmg": 13.5,
    "aps": 1.55,
    "crit": 15.0
   },
   {
    "n": "Skinning Knife",
    "lv": 16,
    "req": {
     "d": 19,
     "i": 19
    },
    "dmg": 15.0,
    "aps": 1.65,
    "crit": 13.5
   },
   {
    "n": "Moon Dagger",
    "lv": 20,
    "req": {
     "d": 22,
     "i": 22
    },
    "dmg": 18.5,
    "aps": 1.55,
    "crit": 15.0
   },
   {
    "n": "Engraved Knife",
    "lv": 27,
    "req": {
     "d": 29,
     "i": 29
    },
    "dmg": 22.5,
    "aps": 1.55,
    "crit": 13.5
   },
   {
    "n": "Obsidian Dagger",
    "lv": 33,
    "req": {
     "d": 34,
     "i": 34
    },
    "dmg": 26.0,
    "aps": 1.55,
    "crit": 15.0
   },
   {
    "n": "Bloodletting Dagger",
    "lv": 39,
    "req": {
     "d": 39,
     "i": 39
    },
    "dmg": 30.0,
    "aps": 1.5,
    "crit": 15.0
   },
   {
    "n": "Mail Breaker",
    "lv": 45,
    "req": {
     "d": 45,
     "i": 45
    },
    "dmg": 31.5,
    "aps": 1.5,
    "crit": 15.0
   },
   {
    "n": "Kris Knife",
    "lv": 49,
    "req": {
     "d": 49,
     "i": 49
    },
    "dmg": 32.0,
    "aps": 1.65,
    "crit": 15.0
   },
   {
    "n": "Parrying Dagger",
    "lv": 52,
    "req": {
     "d": 51,
     "i": 51
    },
    "dmg": 35.5,
    "aps": 1.55,
    "crit": 15.0
   },
   {
    "n": "Arcane Dirk",
    "lv": 56,
    "req": {
     "d": 55,
     "i": 55
    },
    "dmg": 37.0,
    "aps": 1.55,
    "crit": 15.0
   },
   {
    "n": "Cinquedea",
    "lv": 65,
    "req": {
     "d": 63,
     "i": 63
    },
    "dmg": 41.5,
    "aps": 1.55,
    "crit": 15.0
   },
   {
    "n": "[DNT] Crystalline Dagger",
    "lv": 67,
    "req": {
     "d": 63,
     "i": 63
    },
    "dmg": 42.0,
    "aps": 1.55,
    "crit": 15.0
   },
   {
    "n": "[DNT] Hag Knife",
    "lv": 72,
    "req": {
     "d": 63,
     "i": 63
    },
    "dmg": 44.0,
    "aps": 1.55,
    "crit": 15.0
   },
   {
    "n": "[DNT] Midnight Dagger",
    "lv": 75,
    "req": {
     "d": 63,
     "i": 63
    },
    "dmg": 45.5,
    "aps": 1.55,
    "crit": 15.0
   },
   {
    "n": "[DNT] Intricade Knife",
    "lv": 77,
    "req": {
     "d": 63,
     "i": 63
    },
    "dmg": 46.0,
    "aps": 1.55,
    "crit": 15.0
   },
   {
    "n": "[DNT] Prominent Dagger",
    "lv": 77,
    "req": {
     "d": 63,
     "i": 63
    },
    "dmg": 46.0,
    "aps": 1.55,
    "crit": 15.0
   },
   {
    "n": "[DNT] Carving Knife",
    "lv": 78,
    "req": {
     "d": 63,
     "i": 63
    },
    "dmg": 46.0,
    "aps": 1.55,
    "crit": 15.0
   },
   {
    "n": "[DNT] Ritualistic Dagger",
    "lv": 78,
    "req": {
     "d": 63,
     "i": 63
    },
    "dmg": 46.0,
    "aps": 1.55,
    "crit": 15.0
   },
   {
    "n": "[DNT] Crescent Dagger",
    "lv": 79,
    "req": {
     "d": 63,
     "i": 63
    },
    "dmg": 46.0,
    "aps": 1.55,
    "crit": 15.0
   }
  ],
  "Warstaff": [
   {
    "n": "Wrapped Quarterstaff",
    "lv": 1,
    "req": {},
    "dmg": 9.5,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Long Quarterstaff",
    "lv": 4,
    "req": {
     "d": 9
    },
    "dmg": 13.5,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Gothic Quarterstaff",
    "lv": 11,
    "req": {
     "d": 18,
     "i": 9
    },
    "dmg": 21.0,
    "aps": 1.4,
    "crit": 12.0
   },
   {
    "n": "Crackling Quarterstaff",
    "lv": 16,
    "req": {
     "d": 25,
     "i": 12
    },
    "dmg": 13.5,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Crescent Quarterstaff",
    "lv": 20,
    "req": {
     "d": 30,
     "i": 14
    },
    "dmg": 29.0,
    "aps": 1.5,
    "crit": 10.0
   },
   {
    "n": "Steelpoint Quarterstaff",
    "lv": 28,
    "req": {
     "d": 41,
     "i": 18
    },
    "dmg": 39.5,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Slicing Quarterstaff",
    "lv": 33,
    "req": {
     "d": 47,
     "i": 20
    },
    "dmg": 44.5,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Barrier Quarterstaff",
    "lv": 37,
    "req": {
     "d": 52,
     "i": 22
    },
    "dmg": 46.5,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Hefty Quarterstaff",
    "lv": 45,
    "req": {
     "d": 63,
     "i": 26
    },
    "dmg": 60.0,
    "aps": 1.3,
    "crit": 10.0
   },
   {
    "n": "Reaching Quarterstaff",
    "lv": 45,
    "req": {
     "d": 63,
     "i": 26
    },
    "dmg": 53.5,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Barbarous Quarterstaff",
    "lv": 48,
    "req": {
     "d": 67,
     "i": 27
    },
    "dmg": 56.5,
    "aps": 1.4,
    "crit": 12.0
   },
   {
    "n": "Smooth Quarterstaff",
    "lv": 49,
    "req": {
     "d": 68,
     "i": 28
    },
    "dmg": 69.0,
    "aps": 1.5
   },
   {
    "n": "Arcing Quarterstaff",
    "lv": 51,
    "req": {
     "d": 71,
     "i": 29
    },
    "dmg": 34.5,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Anima Quarterstaff",
    "lv": 52,
    "req": {
     "d": 72,
     "i": 29
    },
    "dmg": 63.0,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Waxing Quarterstaff",
    "lv": 54,
    "req": {
     "d": 75,
     "i": 30
    },
    "dmg": 60.5,
    "aps": 1.5,
    "crit": 10.0
   },
   {
    "n": "Graceful Quarterstaff",
    "lv": 56,
    "req": {
     "d": 77,
     "i": 31
    },
    "dmg": 67.0,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Bladed Quarterstaff",
    "lv": 59,
    "req": {
     "d": 81,
     "i": 33
    },
    "dmg": 69.5,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Guardian Quarterstaff",
    "lv": 62,
    "req": {
     "d": 85,
     "i": 34
    },
    "dmg": 69.0,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Warding Quarterstaff",
    "lv": 65,
    "req": {
     "d": 127,
     "i": 50
    },
    "dmg": 68.0,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Wyrm Quarterstaff",
    "lv": 65,
    "req": {
     "d": 89,
     "i": 36
    },
    "dmg": 75.5,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Sinister Quarterstaff",
    "lv": 67,
    "req": {
     "d": 104,
     "i": 41
    },
    "dmg": 73.0,
    "aps": 1.4,
    "crit": 12.0
   },
   {
    "n": "Lunar Quarterstaff",
    "lv": 72,
    "req": {
     "d": 115,
     "i": 46
    },
    "dmg": 76.5,
    "aps": 1.5,
    "crit": 10.0
   },
   {
    "n": "Skullcrusher Quarterstaff",
    "lv": 75,
    "req": {
     "d": 127,
     "i": 50
    },
    "dmg": 90.5,
    "aps": 1.3,
    "crit": 10.0
   },
   {
    "n": "Razor Quarterstaff",
    "lv": 77,
    "req": {
     "d": 127,
     "i": 50
    },
    "dmg": 86.5,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Striking Quarterstaff",
    "lv": 77,
    "req": {
     "d": 127,
     "i": 50
    },
    "dmg": 82.0,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Bolting Quarterstaff",
    "lv": 78,
    "req": {
     "d": 127,
     "i": 50
    },
    "dmg": 60.5,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Dreaming Quarterstaff",
    "lv": 78,
    "req": {
     "d": 127,
     "i": 50
    },
    "dmg": 116.0,
    "aps": 1.5
   },
   {
    "n": "Aegis Quarterstaff",
    "lv": 79,
    "req": {
     "d": 127,
     "i": 50
    },
    "dmg": 77.5,
    "aps": 1.4,
    "crit": 10.0
   }
  ],
  "Flail": [
   {
    "n": "Splintered Flail",
    "lv": 1,
    "req": {},
    "dmg": 7.5,
    "aps": 1.45,
    "crit": 10.0
   },
   {
    "n": "Chain Flail",
    "lv": 6,
    "req": {
     "s": 12
    },
    "dmg": 11.0,
    "aps": 1.45,
    "crit": 10.0
   },
   {
    "n": "Holy Flail",
    "lv": 11,
    "req": {
     "s": 18,
     "i": 9
    },
    "dmg": 13.5,
    "aps": 1.45,
    "crit": 10.0
   },
   {
    "n": "Iron Flail",
    "lv": 16,
    "req": {
     "s": 25,
     "i": 12
    },
    "dmg": 18.5,
    "aps": 1.45,
    "crit": 10.0
   },
   {
    "n": "Twin Flail",
    "lv": 20,
    "req": {
     "s": 30,
     "i": 14
    },
    "dmg": 13.0,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Slender Flail",
    "lv": 26,
    "req": {
     "s": 38,
     "i": 17
    },
    "dmg": 25.5,
    "aps": 1.5,
    "crit": 8.0
   },
   {
    "n": "Stone Flail",
    "lv": 33,
    "req": {
     "s": 47,
     "i": 20
    },
    "dmg": 30.5,
    "aps": 1.45,
    "crit": 10.0
   },
   {
    "n": "Ring Flail",
    "lv": 38,
    "req": {
     "s": 54,
     "i": 23
    },
    "dmg": 33.5,
    "aps": 1.45,
    "crit": 10.0
   },
   {
    "n": "Guarded Flail",
    "lv": 45,
    "req": {
     "s": 63,
     "i": 26
    },
    "dmg": 44.0,
    "aps": 1.4,
    "crit": 10.0
   },
   {
    "n": "Icicle Flail",
    "lv": 47,
    "req": {
     "s": 66,
     "i": 27
    },
    "dmg": 39.5,
    "aps": 1.45,
    "crit": 10.0
   },
   {
    "n": "Tearing Flail",
    "lv": 52,
    "req": {
     "s": 72,
     "i": 29
    },
    "dmg": 41.5,
    "aps": 1.4,
    "crit": 12.5
   },
   {
    "n": "Great Flail",
    "lv": 58,
    "req": {
     "s": 80,
     "i": 32
    },
    "dmg": 46.5,
    "aps": 1.45,
    "crit": 10.0
   },
   {
    "n": "Abyssal Flail",
    "lv": 65,
    "req": {
     "s": 89,
     "i": 36
    },
    "dmg": 51.0,
    "aps": 1.45,
    "crit": 10.0
   },
   {
    "n": "[DNT] Slivered Flail",
    "lv": 67,
    "req": {
     "s": 89,
     "i": 36
    },
    "dmg": 52.5,
    "aps": 1.45,
    "crit": 10.0
   },
   {
    "n": "[DNT] Shackled Flail",
    "lv": 72,
    "req": {
     "s": 89,
     "i": 36
    },
    "dmg": 55.5,
    "aps": 1.45,
    "crit": 10.0
   },
   {
    "n": "[DNT] Boulder Flail",
    "lv": 75,
    "req": {
     "s": 89,
     "i": 36
    },
    "dmg": 57.0,
    "aps": 1.45,
    "crit": 10.0
   },
   {
    "n": "[DNT] Righteous Flail",
    "lv": 77,
    "req": {
     "s": 89,
     "i": 36
    },
    "dmg": 58.5,
    "aps": 1.45,
    "crit": 10.0
   },
   {
    "n": "[DNT] Winding Flail",
    "lv": 77,
    "req": {
     "s": 89,
     "i": 36
    },
    "dmg": 58.5,
    "aps": 1.45,
    "crit": 10.0
   },
   {
    "n": "[DNT] Banded Flail",
    "lv": 78,
    "req": {
     "s": 89,
     "i": 36
    },
    "dmg": 58.5,
    "aps": 1.45,
    "crit": 10.0
   },
   {
    "n": "[DNT] Ferric Flail",
    "lv": 78,
    "req": {
     "s": 89,
     "i": 36
    },
    "dmg": 58.5,
    "aps": 1.45,
    "crit": 10.0
   },
   {
    "n": "[DNT] Twofold Flail",
    "lv": 79,
    "req": {
     "s": 89,
     "i": 36
    },
    "dmg": 58.5,
    "aps": 1.45,
    "crit": 10.0
   }
  ],
  "Wand": [
   {
    "n": "Withered Wand",
    "lv": 1,
    "req": {},
    "grant": "Chaosbolt"
   },
   {
    "n": "Attuned Wand",
    "lv": 2,
    "req": {},
    "grant": "Mana Drain"
   },
   {
    "n": "Bone Wand",
    "lv": 2,
    "req": {},
    "grant": "Bone Blast"
   },
   {
    "n": "Siphoning Wand",
    "lv": 11,
    "req": {
     "i": 23
    },
    "grant": "Power Siphon"
   },
   {
    "n": "Volatile Wand",
    "lv": 16,
    "req": {
     "i": 31
    },
    "grant": "Volatile Dead"
   },
   {
    "n": "Galvanic Wand",
    "lv": 25,
    "req": {
     "i": 46
    },
    "grant": "Galvanic Field"
   },
   {
    "n": "Acrid Wand",
    "lv": 33,
    "req": {
     "i": 60
    },
    "grant": "Corpse Cloud"
   },
   {
    "n": "Offering Wand",
    "lv": 38,
    "req": {
     "i": 68
    },
    "grant": "Exsanguinate"
   },
   {
    "n": "Frigid Wand",
    "lv": 45,
    "req": {
     "i": 80
    },
    "grant": "Chaosbolt"
   },
   {
    "n": "Torture Wand",
    "lv": 49,
    "req": {
     "i": 87
    },
    "grant": "Chaosbolt"
   },
   {
    "n": "Critical Wand",
    "lv": 52,
    "req": {
     "i": 92
    },
    "grant": "Chaosbolt"
   },
   {
    "n": "Primordial Wand",
    "lv": 56,
    "req": {
     "i": 99
    },
    "grant": "Wither"
   },
   {
    "n": "Dueling Wand",
    "lv": 65,
    "req": {
     "i": 114
    },
    "grant": "Spellslinger"
   },
   {
    "n": "Runic Fork",
    "lv": 65,
    "req": {
     "i": 114
    }
   },
   {
    "n": "Twisted Wand",
    "lv": 65,
    "req": {
     "i": 114
    },
    "grant": "Coiling Bolts"
   }
  ],
  "Staff": [
   {
    "n": "Ashen Staff",
    "lv": 1,
    "req": {},
    "grant": "Firebolt"
   },
   {
    "n": "Gelid Staff",
    "lv": 2,
    "req": {},
    "grant": "Freezing Shards"
   },
   {
    "n": "Voltaic Staff",
    "lv": 2,
    "req": {},
    "grant": "Lightning Bolt"
   },
   {
    "n": "Spriggan Staff",
    "lv": 11,
    "req": {
     "i": 23
    },
    "grant": "Firebolt"
   },
   {
    "n": "[DNT] Cragbreaker Staff",
    "lv": 11,
    "req": {
     "i": 23
    },
    "grant": "Crushing Earth"
   },
   {
    "n": "Pyrophyte Staff",
    "lv": 16,
    "req": {
     "i": 31
    },
    "grant": "Solar Orb"
   },
   {
    "n": "Chiming Staff",
    "lv": 25,
    "req": {
     "i": 46
    },
    "grant": "Sigil Of Power"
   },
   {
    "n": "Rending Staff",
    "lv": 33,
    "req": {
     "i": 60
    },
    "grant": "Soulrend"
   },
   {
    "n": "Reaping Staff",
    "lv": 38,
    "req": {
     "i": 68
    },
    "grant": "Reap"
   },
   {
    "n": "Icicle Staff",
    "lv": 45,
    "req": {
     "i": 80
    },
    "grant": "Firebolt"
   },
   {
    "n": "Roaring Staff",
    "lv": 49,
    "req": {
     "i": 87
    },
    "grant": "Staff Unleash"
   },
   {
    "n": "Paralysing Staff",
    "lv": 52,
    "req": {
     "i": 92
    },
    "grant": "Enervating Nova"
   },
   {
    "n": "Sanctified Staff",
    "lv": 56,
    "req": {
     "i": 99
    },
    "grant": "Staff Consecrate"
   },
   {
    "n": "Dark Staff",
    "lv": 65,
    "req": {
     "i": 114
    },
    "grant": "Dark Pact"
   },
   {
    "n": "Perching Staff",
    "lv": 65,
    "req": {
     "i": 114
    },
    "grant": "Spiraling Conspiracy"
   },
   {
    "n": "Ravenous Staff",
    "lv": 65,
    "req": {
     "i": 114
    },
    "grant": "Feast Of Flesh"
   },
   {
    "n": "[DNT] Driftwood Oar",
    "lv": 65,
    "req": {
     "i": 114
    },
    "grant": "Abyssal Pact"
   },
   {
    "n": "Reflecting Staff",
    "lv": 70,
    "req": {
     "i": 114
    },
    "grant": "Mirror Of Refraction"
   },
   {
    "n": "Permafrost Staff",
    "lv": 75,
    "req": {
     "i": 114
    },
    "grant": "Heart Of Ice"
   }
  ],
  "Bow": [
   {
    "n": "Crude Bow",
    "lv": 1,
    "req": {},
    "dmg": 7.5,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Shortbow",
    "lv": 5,
    "req": {
     "d": 12
    },
    "dmg": 10.5,
    "aps": 1.25,
    "crit": 5.0
   },
   {
    "n": "Warden Bow",
    "lv": 11,
    "req": {
     "d": 23
    },
    "dmg": 16.0,
    "aps": 1.15,
    "crit": 5.0
   },
   {
    "n": "Recurve Bow",
    "lv": 16,
    "req": {
     "d": 31
    },
    "dmg": 23.0,
    "aps": 1.1,
    "crit": 5.0
   },
   {
    "n": "Composite Bow",
    "lv": 22,
    "req": {
     "d": 41
    },
    "dmg": 25.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Dualstring Bow",
    "lv": 28,
    "req": {
     "d": 52
    },
    "dmg": 27.0,
    "aps": 1.15,
    "crit": 5.0
   },
   {
    "n": "Cultist Bow",
    "lv": 33,
    "req": {
     "d": 60
    },
    "dmg": 29.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Zealot Bow",
    "lv": 39,
    "req": {
     "d": 70
    },
    "dmg": 39.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Artillery Bow",
    "lv": 45,
    "req": {
     "d": 80
    },
    "dmg": 55.5,
    "aps": 1.1,
    "crit": 5.0
   },
   {
    "n": "Snakewood Shortbow",
    "lv": 45,
    "req": {
     "d": 80
    },
    "dmg": 41.5,
    "aps": 1.25,
    "crit": 5.0
   },
   {
    "n": "Protector Bow",
    "lv": 48,
    "req": {
     "d": 86
    },
    "dmg": 44.0,
    "aps": 1.15,
    "crit": 5.0
   },
   {
    "n": "Tribal Bow",
    "lv": 50,
    "req": {
     "d": 89
    },
    "dmg": 47.5,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Rider Bow",
    "lv": 51,
    "req": {
     "d": 91
    },
    "dmg": 48.5,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Greatbow",
    "lv": 52,
    "req": {
     "s": 92,
     "d": 92
    },
    "dmg": 61.0,
    "aps": 1.15,
    "crit": 6.5
   },
   {
    "n": "Twin Bow",
    "lv": 54,
    "req": {
     "d": 96
    },
    "dmg": 46.0,
    "aps": 1.15,
    "crit": 5.0
   },
   {
    "n": "Double Limb Bow",
    "lv": 56,
    "req": {
     "d": 99
    },
    "dmg": 52.5,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Adherent Bow",
    "lv": 59,
    "req": {
     "d": 104
    },
    "dmg": 47.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Militant Bow",
    "lv": 62,
    "req": {
     "d": 109
    },
    "dmg": 57.5,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Heavy Bow",
    "lv": 65,
    "req": {
     "d": 114
    },
    "dmg": 60.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Heartwood Shortbow",
    "lv": 67,
    "req": {
     "d": 134
    },
    "dmg": 58.5,
    "aps": 1.25,
    "crit": 5.0
   },
   {
    "n": "Ironwood Shortbow",
    "lv": 67,
    "req": {
     "d": 134
    },
    "dmg": 58.5,
    "aps": 1.25,
    "crit": 5.0
   },
   {
    "n": "Cavalry Bow",
    "lv": 72,
    "req": {
     "d": 149
    },
    "dmg": 65.5,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Guardian Bow",
    "lv": 77,
    "req": {
     "d": 163
    },
    "dmg": 70.5,
    "aps": 1.15,
    "crit": 5.0
   },
   {
    "n": "Warmonger Bow",
    "lv": 77,
    "req": {
     "d": 163
    },
    "dmg": 70.0,
    "aps": 1.2,
    "crit": 5.0
   },
   {
    "n": "Gemini Bow",
    "lv": 78,
    "req": {
     "d": 163
    },
    "dmg": 55.5,
    "aps": 1.15,
    "crit": 5.0
   },
   {
    "n": "Obliterator Bow",
    "lv": 78,
    "req": {
     "d": 163
    },
    "dmg": 88.5,
    "aps": 1.1,
    "crit": 5.0
   },
   {
    "n": "Fanatic Bow",
    "lv": 79,
    "req": {
     "d": 163
    },
    "dmg": 63.0,
    "aps": 1.2,
    "crit": 5.0
   }
  ],
  "Crossbow": [
   {
    "n": "Makeshift Crossbow",
    "lv": 1,
    "req": {},
    "dmg": 9.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Tense Crossbow",
    "lv": 4,
    "req": {
     "s": 8,
     "d": 8
    },
    "dmg": 11.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Sturdy Crossbow",
    "lv": 10,
    "req": {
     "s": 13,
     "d": 13
    },
    "dmg": 18.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Varnished Crossbow",
    "lv": 16,
    "req": {
     "s": 19,
     "d": 19
    },
    "dmg": 24.0,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Dyad Crossbow",
    "lv": 20,
    "req": {
     "s": 22,
     "d": 22
    },
    "dmg": 23.0,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Alloy Crossbow",
    "lv": 26,
    "req": {
     "s": 28,
     "d": 28
    },
    "dmg": 31.0,
    "aps": 1.7,
    "crit": 5.0
   },
   {
    "n": "Bombard Crossbow",
    "lv": 33,
    "req": {
     "s": 34,
     "d": 34
    },
    "dmg": 35.0,
    "aps": 1.65,
    "crit": 5.0
   },
   {
    "n": "Construct Crossbow",
    "lv": 38,
    "req": {
     "s": 39,
     "d": 39
    },
    "dmg": 45.0,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Blackfire Crossbow",
    "lv": 45,
    "req": {
     "s": 45,
     "d": 45
    },
    "dmg": 50.0,
    "aps": 1.6,
    "crit": 7.0
   },
   {
    "n": "Taut Crossbow",
    "lv": 45,
    "req": {
     "s": 45,
     "d": 45
    },
    "dmg": 49.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Robust Crossbow",
    "lv": 48,
    "req": {
     "s": 48,
     "d": 48
    },
    "dmg": 55.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Piercing Crossbow",
    "lv": 50,
    "req": {
     "s": 49,
     "d": 49
    },
    "dmg": 52.5,
    "aps": 1.65,
    "crit": 5.0
   },
   {
    "n": "Painted Crossbow",
    "lv": 51,
    "req": {
     "s": 50,
     "d": 50
    },
    "dmg": 57.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Cumbrous Crossbow",
    "lv": 52,
    "req": {
     "s": 51,
     "d": 51
    },
    "dmg": 47.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Twin Crossbow",
    "lv": 54,
    "req": {
     "s": 53,
     "d": 53
    },
    "dmg": 51.0,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Dedalian Crossbow",
    "lv": 56,
    "req": {
     "s": 55,
     "d": 55
    },
    "dmg": 62.0,
    "aps": 1.55,
    "crit": 7.0
   },
   {
    "n": "Cannonade Crossbow",
    "lv": 59,
    "req": {
     "s": 58,
     "d": 58
    },
    "dmg": 56.5,
    "aps": 1.65,
    "crit": 5.0
   },
   {
    "n": "Bleak Crossbow",
    "lv": 62,
    "req": {
     "s": 60,
     "d": 60
    },
    "dmg": 68.0,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Esoteric Crossbow",
    "lv": 65,
    "req": {
     "s": 63,
     "d": 63
    },
    "dmg": 70.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Trarthan Cannon",
    "lv": 65,
    "req": {
     "s": 114,
     "d": 63
    },
    "dmg": 96.0,
    "aps": 1.4,
    "crit": 5.0
   },
   {
    "n": "Stout Crossbow",
    "lv": 67,
    "req": {
     "s": 74,
     "d": 74
    },
    "dmg": 74.5,
    "aps": 1.55,
    "crit": 5.0
   },
   {
    "n": "Engraved Crossbow",
    "lv": 72,
    "req": {
     "s": 82,
     "d": 82
    },
    "dmg": 77.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Desolate Crossbow",
    "lv": 77,
    "req": {
     "s": 89,
     "d": 89
    },
    "dmg": 82.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Flexed Crossbow",
    "lv": 77,
    "req": {
     "s": 89,
     "d": 89
    },
    "dmg": 79.5,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Elegant Crossbow",
    "lv": 78,
    "req": {
     "s": 89,
     "d": 89
    },
    "dmg": 77.0,
    "aps": 1.65,
    "crit": 5.0
   },
   {
    "n": "Gemini Crossbow",
    "lv": 78,
    "req": {
     "s": 89,
     "d": 89
    },
    "dmg": 70.0,
    "aps": 1.6,
    "crit": 5.0
   },
   {
    "n": "Siege Crossbow",
    "lv": 79,
    "req": {
     "s": 89,
     "d": 89
    },
    "dmg": 72.0,
    "aps": 1.65,
    "crit": 5.0
   }
  ],
  "Sceptre": [
   {
    "n": "Rattling Sceptre",
    "lv": 1,
    "req": {},
    "grant": "Skeletal Warrior"
   },
   {
    "n": "Stoic Sceptre",
    "lv": 6,
    "req": {
     "i": 12
    },
    "grant": "Discipline"
   },
   {
    "n": "Lupine Sceptre",
    "lv": 12,
    "req": {
     "i": 24
    },
    "grant": "Skeletal Warrior"
   },
   {
    "n": "Omen Sceptre",
    "lv": 16,
    "req": {
     "s": 12,
     "i": 25
    },
    "grant": "Malice"
   },
   {
    "n": "Ochre Sceptre",
    "lv": 21,
    "req": {
     "i": 40
    },
    "grant": "Skeletal Warrior"
   },
   {
    "n": "Shrine Sceptre",
    "lv": 26,
    "req": {
     "s": 17,
     "i": 38
    },
    "grant": "Purity Of Fire"
   },
   {
    "n": "Devouring Sceptre",
    "lv": 33,
    "req": {
     "i": 60
    },
    "grant": "Skeletal Warrior"
   },
   {
    "n": "Clasped Sceptre",
    "lv": 36,
    "req": {
     "i": 65
    },
    "grant": "Heart Of Ice"
   },
   {
    "n": "Devotional Sceptre",
    "lv": 45,
    "req": {
     "s": 26,
     "i": 63
    },
    "grant": "Skeletal Warrior"
   },
   {
    "n": "Wrath Sceptre",
    "lv": 49,
    "req": {
     "i": 87
    },
    "grant": "Fulmination"
   },
   {
    "n": "Aromatic Sceptre",
    "lv": 52,
    "req": {
     "i": 92
    },
    "grant": "Skeletal Warrior"
   },
   {
    "n": "Pious Sceptre",
    "lv": 58,
    "req": {
     "i": 102
    },
    "grant": "Skeletal Warrior"
   },
   {
    "n": "Hallowed Sceptre",
    "lv": 65,
    "req": {
     "i": 114
    },
    "grant": "Skeletal Warrior"
   }
  ],
  "Body Armour": [
   {
    "n": "Chain Mail",
    "lv": 1,
    "req": {},
    "ar": 25,
    "ev": 16,
    "def": "str_dex"
   },
   {
    "n": "Garment",
    "lv": 1,
    "req": {},
    "def": "str_dex_int"
   },
   {
    "n": "Golden Plate",
    "lv": 1,
    "req": {}
   },
   {
    "n": "Hermit Garb",
    "lv": 1,
    "req": {},
    "ev": 16,
    "es": 16,
    "def": "dex_int"
   },
   {
    "n": "Leather Vest",
    "lv": 1,
    "req": {},
    "ev": 30,
    "def": "dex"
   },
   {
    "n": "Pilgrim Vestments",
    "lv": 1,
    "req": {},
    "ar": 25,
    "es": 16,
    "def": "str_int"
   },
   {
    "n": "Rusted Cuirass",
    "lv": 1,
    "req": {},
    "ar": 45,
    "def": "str"
   },
   {
    "n": "Tattered Robe",
    "lv": 1,
    "req": {},
    "es": 28,
    "def": "int"
   },
   {
    "n": "Fur Plate",
    "lv": 4,
    "req": {
     "s": 10
    },
    "ar": 66,
    "def": "str"
   },
   {
    "n": "Quilted Vest",
    "lv": 4,
    "req": {
     "d": 10
    },
    "ev": 49,
    "def": "dex"
   },
   {
    "n": "Feathered Robe",
    "lv": 5,
    "req": {
     "i": 11
    },
    "es": 35,
    "def": "int"
   },
   {
    "n": "Pelt Mantle",
    "lv": 10,
    "req": {
     "s": 12,
     "i": 12
    },
    "ar": 59,
    "es": 24,
    "def": "str_int"
   },
   {
    "n": "Hexer's Robe",
    "lv": 11,
    "req": {
     "i": 21
    },
    "es": 45,
    "def": "int"
   },
   {
    "n": "Iron Cuirass",
    "lv": 11,
    "req": {
     "s": 21
    },
    "ar": 115,
    "def": "str"
   },
   {
    "n": "Pathfinder Coat",
    "lv": 11,
    "req": {
     "d": 21
    },
    "ev": 96,
    "def": "dex"
   },
   {
    "n": "Rogue Armour",
    "lv": 11,
    "req": {
     "s": 13,
     "d": 13
    },
    "ar": 63,
    "ev": 53,
    "def": "str_dex"
   },
   {
    "n": "Waxed Jacket",
    "lv": 11,
    "req": {
     "d": 13,
     "i": 13
    },
    "ev": 53,
    "es": 25,
    "def": "dex_int"
   },
   {
    "n": "Bone Raiment",
    "lv": 16,
    "req": {
     "i": 28
    },
    "es": 54,
    "def": "int"
   },
   {
    "n": "Mail Vestments",
    "lv": 16,
    "req": {
     "s": 17,
     "i": 17
    },
    "ar": 83,
    "es": 30,
    "def": "str_int"
   },
   {
    "n": "Marabout Garb",
    "lv": 16,
    "req": {
     "d": 17,
     "i": 17
    },
    "ev": 71,
    "es": 30,
    "def": "dex_int"
   },
   {
    "n": "Raider Plate",
    "lv": 16,
    "req": {
     "s": 28
    },
    "ar": 150,
    "def": "str"
   },
   {
    "n": "Shrouded Vest",
    "lv": 16,
    "req": {
     "d": 28
    },
    "ev": 128,
    "def": "dex"
   },
   {
    "n": "Vagabond Armour",
    "lv": 16,
    "req": {
     "s": 17,
     "d": 17
    },
    "ar": 83,
    "ev": 71,
    "def": "str_dex"
   },
   {
    "n": "Maraketh Cuirass",
    "lv": 20,
    "req": {
     "s": 34
    },
    "ar": 178,
    "def": "str"
   },
   {
    "n": "Rhoahide Coat",
    "lv": 22,
    "req": {
     "d": 37
    },
    "ev": 168,
    "def": "dex"
   },
   {
    "n": "Silk Robe",
    "lv": 22,
    "req": {
     "i": 37
    },
    "es": 64,
    "def": "int"
   },
   {
    "n": "Cloaked Mail",
    "lv": 26,
    "req": {
     "s": 25,
     "d": 25
    },
    "ar": 121,
    "ev": 107,
    "def": "str_dex"
   },
   {
    "n": "Studded Vest",
    "lv": 26,
    "req": {
     "d": 43
    },
    "ev": 194,
    "def": "dex"
   },
   {
    "n": "Steel Plate",
    "lv": 27,
    "req": {
     "s": 45
    },
    "ar": 228,
    "def": "str"
   },
   {
    "n": "Keth Raiment",
    "lv": 28,
    "req": {
     "i": 47
    },
    "es": 74,
    "def": "int"
   },
   {
    "n": "Shaman Mantle",
    "lv": 28,
    "req": {
     "s": 26,
     "i": 26
    },
    "ar": 129,
    "es": 41,
    "def": "str_int"
   },
   {
    "n": "Wayfarer Jacket",
    "lv": 28,
    "req": {
     "d": 26,
     "i": 26
    },
    "ev": 114,
    "es": 41,
    "def": "dex_int"
   },
   {
    "n": "Anchorite Garb",
    "lv": 33,
    "req": {
     "d": 31,
     "i": 31
    },
    "ev": 132,
    "es": 46,
    "def": "dex_int"
   },
   {
    "n": "Explorer Armour",
    "lv": 33,
    "req": {
     "s": 31,
     "d": 31
    },
    "ar": 149,
    "ev": 132,
    "def": "str_dex"
   },
   {
    "n": "Full Plate",
    "lv": 33,
    "req": {
     "s": 54
    },
    "ar": 270,
    "def": "str"
   },
   {
    "n": "Ironclad Vestments",
    "lv": 33,
    "req": {
     "s": 31,
     "i": 31
    },
    "ar": 149,
    "es": 46,
    "def": "str_int"
   },
   {
    "n": "Scout's Vest",
    "lv": 33,
    "req": {
     "d": 54
    },
    "ev": 240,
    "def": "dex"
   },
   {
    "n": "Votive Raiment",
    "lv": 33,
    "req": {
     "i": 54
    },
    "es": 83,
    "def": "int"
   },
   {
    "n": "Sacrificial Mantle",
    "lv": 36,
    "req": {
     "s": 33,
     "i": 33
    },
    "ar": 160,
    "es": 48,
    "def": "str_int"
   },
   {
    "n": "Serpentscale Coat",
    "lv": 36,
    "req": {
     "d": 59
    },
    "ev": 260,
    "def": "dex"
   },
   {
    "n": "Scale Mail",
    "lv": 37,
    "req": {
     "s": 34,
     "d": 34
    },
    "ar": 164,
    "ev": 147,
    "def": "str_dex"
   },
   {
    "n": "Vaal Cuirass",
    "lv": 37,
    "req": {
     "s": 60
    },
    "ar": 298,
    "def": "str"
   },
   {
    "n": "Scalper's Jacket",
    "lv": 39,
    "req": {
     "d": 35,
     "i": 35
    },
    "ev": 154,
    "es": 51,
    "def": "dex_int"
   },
   {
    "n": "Altar Robe",
    "lv": 40,
    "req": {
     "i": 65
    },
    "es": 95,
    "def": "int"
   },
   {
    "n": "Ornate Ringmail",
    "lv": 43,
    "req": {
     "s": 45,
     "i": 45
    },
    "ar": 749,
    "es": 220,
    "def": "str_int"
   },
   {
    "n": "Avian Robe",
    "lv": 45,
    "req": {
     "i": 72
    },
    "es": 103,
    "def": "int"
   },
   {
    "n": "Barbarian Plate",
    "lv": 45,
    "req": {
     "s": 72
    },
    "ar": 355,
    "def": "str"
   },
   {
    "n": "Cleric Vestments",
    "lv": 45,
    "req": {
     "s": 41,
     "i": 41
    },
    "ar": 195,
    "es": 57,
    "def": "str_int"
   },
   {
    "n": "Corsair Vest",
    "lv": 45,
    "req": {
     "d": 72
    },
    "ev": 320,
    "def": "dex"
   },
   {
    "n": "Elementalist Robe",
    "lv": 45,
    "req": {
     "i": 72
    },
    "es": 103,
    "def": "int"
   },
   {
    "n": "Juggernaut Plate",
    "lv": 45,
    "req": {
     "s": 72
    },
    "ar": 355,
    "def": "str"
   },
   {
    "n": "Knight Armour",
    "lv": 45,
    "req": {
     "s": 41,
     "d": 41
    },
    "ar": 195,
    "ev": 176,
    "def": "str_dex"
   },
   {
    "n": "Patchwork Vest",
    "lv": 45,
    "req": {
     "d": 72
    },
    "ev": 320,
    "def": "dex"
   },
   {
    "n": "Ring Mail",
    "lv": 45,
    "req": {
     "s": 41,
     "d": 41
    },
    "ar": 195,
    "ev": 176,
    "def": "str_dex"
   },
   {
    "n": "Scoundrel Jacket",
    "lv": 45,
    "req": {
     "d": 41,
     "i": 41
    },
    "ev": 176,
    "es": 57,
    "def": "dex_int"
   },
   {
    "n": "Templar Vestments",
    "lv": 45,
    "req": {
     "s": 41,
     "i": 41
    },
    "ar": 195,
    "es": 57,
    "def": "str_int"
   },
   {
    "n": "Bearskin Mantle",
    "lv": 48,
    "req": {
     "s": 43,
     "i": 43
    },
    "ar": 207,
    "es": 60,
    "def": "str_int"
   },
   {
    "n": "Cursespeaker's Robe",
    "lv": 48,
    "req": {
     "i": 77
    },
    "es": 109,
    "def": "int"
   },
   {
    "n": "Hunting Coat",
    "lv": 48,
    "req": {
     "d": 77
    },
    "ev": 339,
    "def": "dex"
   },
   {
    "n": "Oiled Jacket",
    "lv": 48,
    "req": {
     "d": 43,
     "i": 43
    },
    "ev": 187,
    "es": 60,
    "def": "dex_int"
   },
   {
    "n": "Rugged Cuirass",
    "lv": 48,
    "req": {
     "s": 77
    },
    "ar": 376,
    "def": "str"
   },
   {
    "n": "Scoundrel Armour",
    "lv": 48,
    "req": {
     "s": 43,
     "d": 43
    },
    "ar": 207,
    "ev": 187,
    "def": "str_dex"
   },
   {
    "n": "Mystic Raiment",
    "lv": 49,
    "req": {
     "i": 78
    },
    "es": 110,
    "def": "int"
   },
   {
    "n": "Ancestral Mail",
    "lv": 50,
    "req": {
     "s": 44,
     "d": 44
    },
    "ar": 214,
    "ev": 194,
    "def": "str_dex"
   },
   {
    "n": "Chieftain Cuirass",
    "lv": 50,
    "req": {
     "s": 80
    },
    "ar": 390,
    "def": "str"
   },
   {
    "n": "Ascetic Garb",
    "lv": 51,
    "req": {
     "d": 45,
     "i": 45
    },
    "ev": 197,
    "es": 63,
    "def": "dex_int"
   },
   {
    "n": "Chain Vestments",
    "lv": 51,
    "req": {
     "s": 45,
     "i": 45
    },
    "ar": 218,
    "es": 63,
    "def": "str_int"
   },
   {
    "n": "Evangelist Garb",
    "lv": 51,
    "req": {
     "d": 45,
     "i": 45
    },
    "ev": 197,
    "es": 63,
    "def": "dex_int"
   },
   {
    "n": "Luxurious Robe",
    "lv": 51,
    "req": {
     "i": 82
    },
    "es": 114,
    "def": "int"
   },
   {
    "n": "Riding Coat",
    "lv": 51,
    "req": {
     "d": 82
    },
    "ev": 359,
    "def": "dex"
   },
   {
    "n": "Sandsworn Cuirass",
    "lv": 51,
    "req": {
     "s": 82
    },
    "ar": 397,
    "def": "str"
   },
   {
    "n": "Smuggler Coat",
    "lv": 51,
    "req": {
     "d": 82
    },
    "ev": 359,
    "def": "dex"
   },
   {
    "n": "Tideseer Mantle",
    "lv": 51,
    "req": {
     "s": 45,
     "i": 45
    },
    "ar": 218,
    "es": 63,
    "def": "str_int"
   },
   {
    "n": "Wanderer Armour",
    "lv": 51,
    "req": {
     "s": 45,
     "d": 45
    },
    "ar": 218,
    "ev": 197,
    "def": "str_dex"
   },
   {
    "n": "Clandestine Jacket",
    "lv": 52,
    "req": {
     "d": 46,
     "i": 46
    },
    "ev": 201,
    "es": 63,
    "def": "dex_int"
   },
   {
    "n": "Colosseum Plate",
    "lv": 52,
    "req": {
     "s": 83
    },
    "ar": 404,
    "def": "str"
   },
   {
    "n": "Gilded Vestments",
    "lv": 52,
    "req": {
     "s": 46,
     "i": 46
    },
    "ar": 222,
    "es": 63,
    "def": "str_int"
   },
   {
    "n": "Imperial Robe",
    "lv": 52,
    "req": {
     "i": 83
    },
    "es": 115,
    "def": "int"
   },
   {
    "n": "Lamellar Mail",
    "lv": 52,
    "req": {
     "s": 46,
     "d": 46
    },
    "ar": 222,
    "ev": 201,
    "def": "str_dex"
   },
   {
    "n": "Strider Vest",
    "lv": 52,
    "req": {
     "d": 83
    },
    "ev": 366,
    "def": "dex"
   },
   {
    "n": "Elegant Plate",
    "lv": 54,
    "req": {
     "s": 86
    },
    "ar": 418,
    "def": "str"
   },
   {
    "n": "Itinerant Jacket",
    "lv": 54,
    "req": {
     "d": 48,
     "i": 48
    },
    "ev": 208,
    "es": 65,
    "def": "dex_int"
   },
   {
    "n": "Layered Vest",
    "lv": 54,
    "req": {
     "d": 86
    },
    "ev": 379,
    "def": "dex"
   },
   {
    "n": "Mantled Mail",
    "lv": 54,
    "req": {
     "s": 48,
     "d": 48
    },
    "ar": 230,
    "ev": 208,
    "def": "str_dex"
   },
   {
    "n": "Occultist Mantle",
    "lv": 54,
    "req": {
     "s": 48,
     "i": 48
    },
    "ar": 230,
    "es": 65,
    "def": "str_int"
   },
   {
    "n": "River Raiment",
    "lv": 54,
    "req": {
     "i": 86
    },
    "es": 119,
    "def": "int"
   },
   {
    "n": "Venerated Mantle",
    "lv": 54,
    "req": {
     "s": 48,
     "i": 48
    },
    "ar": 230,
    "es": 65,
    "def": "str_int"
   },
   {
    "n": "Hardleather Coat",
    "lv": 56,
    "req": {
     "d": 89
    },
    "ev": 392,
    "def": "dex"
   },
   {
    "n": "Monastic Garb",
    "lv": 56,
    "req": {
     "d": 50,
     "i": 50
    },
    "ev": 216,
    "es": 67,
    "def": "dex_int"
   },
   {
    "n": "Champion Cuirass",
    "lv": 58,
    "req": {
     "s": 92
    },
    "ar": 446,
    "def": "str"
   },
   {
    "n": "Gladiator Armour",
    "lv": 58,
    "req": {
     "s": 51,
     "d": 51
    },
    "ar": 245,
    "ev": 223,
    "def": "str_dex"
   },
   {
    "n": "Plated Raiment",
    "lv": 58,
    "req": {
     "i": 92
    },
    "es": 126,
    "def": "int"
   },
   {
    "n": "Adherent's Raiment",
    "lv": 59,
    "req": {
     "i": 94
    },
    "es": 127,
    "def": "int"
   },
   {
    "n": "Hatungo Garb",
    "lv": 59,
    "req": {
     "d": 52,
     "i": 52
    },
    "ev": 226,
    "es": 70,
    "def": "dex_int"
   },
   {
    "n": "Heavy Plate",
    "lv": 59,
    "req": {
     "s": 94
    },
    "ar": 453,
    "def": "str"
   },
   {
    "n": "Plated Vestments",
    "lv": 59,
    "req": {
     "s": 52,
     "i": 52
    },
    "ar": 249,
    "es": 70,
    "def": "str_int"
   },
   {
    "n": "Runner Vest",
    "lv": 59,
    "req": {
     "d": 94
    },
    "ev": 412,
    "def": "dex"
   },
   {
    "n": "Trailblazer Armour",
    "lv": 59,
    "req": {
     "s": 52,
     "d": 52
    },
    "ar": 249,
    "ev": 226,
    "def": "str_dex"
   },
   {
    "n": "Ceremonial Robe",
    "lv": 62,
    "req": {
     "i": 98
    },
    "es": 132,
    "def": "int"
   },
   {
    "n": "Golden Mail",
    "lv": 62,
    "req": {
     "s": 54,
     "d": 54
    },
    "ar": 261,
    "ev": 237,
    "def": "str_dex"
   },
   {
    "n": "Hawker's Jacket",
    "lv": 62,
    "req": {
     "d": 54,
     "i": 54
    },
    "ev": 237,
    "es": 73,
    "def": "dex_int"
   },
   {
    "n": "Heartcarver Mantle",
    "lv": 62,
    "req": {
     "s": 54,
     "i": 54
    },
    "ar": 261,
    "es": 73,
    "def": "str_int"
   },
   {
    "n": "Lizardscale Coat",
    "lv": 62,
    "req": {
     "d": 98
    },
    "ev": 432,
    "def": "dex"
   },
   {
    "n": "Stone Cuirass",
    "lv": 62,
    "req": {
     "s": 98
    },
    "ar": 474,
    "def": "str"
   },
   {
    "n": "Dastard Armour",
    "lv": 65,
    "req": {
     "s": 67,
     "d": 67
    },
    "ar": 303,
    "ev": 276,
    "def": "str_dex"
   },
   {
    "n": "Exquisite Vest",
    "lv": 65,
    "req": {
     "d": 121
    },
    "ev": 451,
    "def": "dex"
   },
   {
    "n": "Glorious Plate",
    "lv": 65,
    "req": {
     "s": 121
    },
    "ar": 496,
    "def": "str"
   },
   {
    "n": "Grand Regalia",
    "lv": 65,
    "req": {
     "s": 41,
     "d": 41,
     "i": 41
    },
    "ar": 182,
    "ev": 165,
    "es": 50,
    "def": "str_dex_int"
   },
   {
    "n": "Grasping Mail",
    "lv": 65,
    "req": {
     "s": 41,
     "d": 41,
     "i": 41
    },
    "ar": 182,
    "ev": 165,
    "es": 50,
    "def": "str_dex_int"
   },
   {
    "n": "Havoc Raiment",
    "lv": 65,
    "req": {
     "i": 121
    },
    "es": 138,
    "def": "int"
   },
   {
    "n": "Heroic Armour",
    "lv": 65,
    "req": {
     "s": 67,
     "d": 67
    },
    "ar": 273,
    "ev": 248,
    "def": "str_dex"
   },
   {
    "n": "Revered Vestments",
    "lv": 65,
    "req": {
     "s": 67,
     "i": 67
    },
    "ar": 273,
    "es": 76,
    "def": "str_int"
   },
   {
    "n": "Runefather's Grasping Mail",
    "lv": 65,
    "req": {
     "s": 57,
     "d": 57,
     "i": 57
    },
    "def": "str_dex_int"
   },
   {
    "n": "Sacrificial Regalia",
    "lv": 65,
    "req": {
     "s": 72,
     "d": 72,
     "i": 72
    },
    "ar": 273,
    "ev": 248,
    "es": 76,
    "def": "str_dex_int"
   },
   {
    "n": "Sleek Jacket",
    "lv": 65,
    "req": {
     "d": 67,
     "i": 67
    },
    "ev": 285,
    "es": 87,
    "def": "dex_int"
   },
   {
    "n": "Soldier Cuirass",
    "lv": 65,
    "req": {
     "s": 121
    },
    "ar": 570,
    "def": "str"
   },
   {
    "n": "Swiftstalker Coat",
    "lv": 65,
    "req": {
     "d": 121
    },
    "ev": 451,
    "def": "dex"
   },
   {
    "n": "Torment Jacket",
    "lv": 65,
    "req": {
     "d": 67,
     "i": 67
    },
    "ev": 248,
    "es": 76,
    "def": "dex_int"
   },
   {
    "n": "Vile Robe",
    "lv": 65,
    "req": {
     "i": 121
    },
    "es": 171,
    "def": "int"
   },
   {
    "n": "Wolfskin Mantle",
    "lv": 65,
    "req": {
     "s": 67,
     "i": 67
    },
    "ar": 313,
    "es": 87,
    "def": "str_int"
   },
   {
    "n": "Conqueror Plate",
    "lv": 68,
    "req": {
     "s": 121
    },
    "ar": 496,
    "def": "str"
   },
   {
    "n": "Corvus Mantle",
    "lv": 68,
    "req": {
     "s": 67,
     "i": 67
    },
    "ar": 273,
    "es": 76,
    "def": "str_int"
   },
   {
    "n": "Devout Garb",
    "lv": 68,
    "req": {
     "d": 67,
     "i": 67
    },
    "ev": 248,
    "es": 76,
    "def": "dex_int"
   },
   {
    "n": "Enlightened Robe",
    "lv": 68,
    "req": {
     "i": 121
    },
    "es": 138,
    "def": "int"
   },
   {
    "n": "Mail Coat",
    "lv": 68,
    "req": {
     "d": 121
    },
    "ev": 451,
    "def": "dex"
   },
   {
    "n": "Tournament Mail",
    "lv": 68,
    "req": {
     "s": 67,
     "d": 67
    },
    "ar": 273,
    "ev": 248,
    "def": "str_dex"
   },
   {
    "n": "Ancient Mail",
    "lv": 70,
    "req": {
     "s": 67,
     "i": 67
    },
    "ar": 273,
    "es": 76,
    "def": "str_int"
   },
   {
    "n": "Conjurer Mantle",
    "lv": 70,
    "req": {
     "s": 67,
     "i": 67
    },
    "ar": 273,
    "es": 76,
    "def": "str_int"
   },
   {
    "n": "Flowing Raiment",
    "lv": 70,
    "req": {
     "i": 121
    },
    "es": 153,
    "def": "int"
   },
   {
    "n": "Ornate Plate",
    "lv": 70,
    "req": {
     "s": 121
    },
    "ar": 496,
    "def": "str"
   },
   {
    "n": "Primal Markings",
    "lv": 70,
    "req": {
     "d": 67,
     "i": 67
    },
    "ev": 268,
    "es": 82,
    "def": "dex_int"
   },
   {
    "n": "Rambler Jacket",
    "lv": 70,
    "req": {
     "d": 67,
     "i": 67
    },
    "ev": 248,
    "es": 76,
    "def": "dex_int"
   },
   {
    "n": "Shrouded Mail",
    "lv": 70,
    "req": {
     "s": 67,
     "d": 67
    },
    "ar": 273,
    "ev": 248,
    "def": "str_dex"
   },
   {
    "n": "Slipstrike Vest",
    "lv": 70,
    "req": {
     "d": 121
    },
    "ev": 519,
    "def": "dex"
   },
   {
    "n": "Abyssal Cuirass",
    "lv": 73,
    "req": {
     "s": 121
    },
    "ar": 496,
    "def": "str"
   },
   {
    "n": "Arcane Raiment",
    "lv": 73,
    "req": {
     "i": 121
    },
    "es": 138,
    "def": "int"
   },
   {
    "n": "Armoured Vest",
    "lv": 73,
    "req": {
     "d": 121
    },
    "ev": 451,
    "def": "dex"
   },
   {
    "n": "Assassin Garb",
    "lv": 73,
    "req": {
     "d": 67,
     "i": 67
    },
    "ev": 248,
    "es": 76,
    "def": "dex_int"
   },
   {
    "n": "Slayer Armour",
    "lv": 73,
    "req": {
     "s": 67,
     "d": 67
    },
    "ar": 273,
    "ev": 248,
    "def": "str_dex"
   },
   {
    "n": "Zenith Vestments",
    "lv": 73,
    "req": {
     "s": 67,
     "i": 67
    },
    "ar": 273,
    "es": 76,
    "def": "str_int"
   },
   {
    "n": "Death Mail",
    "lv": 75,
    "req": {
     "s": 67,
     "d": 67
    },
    "ar": 313,
    "ev": 285,
    "def": "str_dex"
   },
   {
    "n": "Death Mantle",
    "lv": 75,
    "req": {
     "s": 67,
     "i": 67
    },
    "ar": 273,
    "es": 76,
    "def": "str_int"
   },
   {
    "n": "Falconer's Jacket",
    "lv": 75,
    "req": {
     "d": 67,
     "i": 67
    },
    "ev": 248,
    "es": 76,
    "def": "dex_int"
   },
   {
    "n": "Sacramental Robe",
    "lv": 75,
    "req": {
     "i": 121
    },
    "es": 153,
    "def": "int"
   },
   {
    "n": "Utzaal Cuirass",
    "lv": 75,
    "req": {
     "s": 121
    },
    "ar": 496,
    "def": "str"
   },
   {
    "n": "Wyrmscale Coat",
    "lv": 75,
    "req": {
     "d": 121
    },
    "ev": 451,
    "def": "dex"
   },
   {
    "n": "Austere Garb",
    "lv": 80,
    "req": {
     "d": 67,
     "i": 67
    },
    "ev": 248,
    "es": 76,
    "def": "dex_int"
   },
   {
    "n": "Corsair Coat",
    "lv": 80,
    "req": {
     "d": 121
    },
    "ev": 451,
    "def": "dex"
   },
   {
    "n": "Feathered Raiment",
    "lv": 80,
    "req": {
     "i": 121
    },
    "es": 153,
    "def": "int"
   },
   {
    "n": "Seastorm Mantle",
    "lv": 80,
    "req": {
     "s": 67,
     "i": 67
    },
    "ar": 273,
    "es": 76,
    "def": "str_int"
   },
   {
    "n": "Thane Mail",
    "lv": 80,
    "req": {
     "s": 67,
     "d": 67
    },
    "ar": 273,
    "ev": 248,
    "def": "str_dex"
   },
   {
    "n": "Warlord Cuirass",
    "lv": 80,
    "req": {
     "s": 121
    },
    "ar": 496,
    "def": "str"
   }
  ],
  "Helmet": [
   {
    "n": "Golden Visage",
    "lv": 1,
    "req": {}
   },
   {
    "n": "Rusted Greathelm",
    "lv": 1,
    "req": {},
    "ar": 29,
    "def": "str"
   },
   {
    "n": "Shabby Hood",
    "lv": 1,
    "req": {},
    "ev": 19,
    "def": "dex"
   },
   {
    "n": "Twig Circlet",
    "lv": 1,
    "req": {},
    "es": 19,
    "def": "int"
   },
   {
    "n": "Brimmed Helm",
    "lv": 5,
    "req": {
     "s": 7,
     "d": 7
    },
    "ar": 26,
    "ev": 20,
    "def": "str_dex"
   },
   {
    "n": "Hewn Mask",
    "lv": 5,
    "req": {
     "d": 7,
     "i": 7
    },
    "ev": 20,
    "es": 13,
    "def": "dex_int"
   },
   {
    "n": "Iron Crown",
    "lv": 5,
    "req": {
     "s": 7,
     "i": 7
    },
    "ar": 26,
    "es": 13,
    "def": "str_int"
   },
   {
    "n": "Face Mask",
    "lv": 10,
    "req": {
     "d": 10,
     "i": 10
    },
    "ev": 32,
    "es": 16,
    "def": "dex_int"
   },
   {
    "n": "Felt Cap",
    "lv": 10,
    "req": {
     "d": 17
    },
    "ev": 58,
    "def": "dex"
   },
   {
    "n": "Horned Crown",
    "lv": 10,
    "req": {
     "s": 10,
     "i": 10
    },
    "ar": 39,
    "es": 16,
    "def": "str_int"
   },
   {
    "n": "Wicker Tiara",
    "lv": 10,
    "req": {
     "i": 17
    },
    "es": 29,
    "def": "int"
   },
   {
    "n": "Guarded Helm",
    "lv": 11,
    "req": {
     "s": 11,
     "d": 11
    },
    "ar": 42,
    "ev": 34,
    "def": "str_dex"
   },
   {
    "n": "Soldier Greathelm",
    "lv": 12,
    "req": {
     "s": 19
    },
    "ar": 80,
    "def": "str"
   },
   {
    "n": "Beaded Circlet",
    "lv": 16,
    "req": {
     "i": 25
    },
    "es": 35,
    "def": "int"
   },
   {
    "n": "Cultist Crown",
    "lv": 16,
    "req": {
     "s": 15,
     "i": 15
    },
    "ar": 54,
    "es": 19,
    "def": "str_int"
   },
   {
    "n": "Hooded Mask",
    "lv": 16,
    "req": {
     "d": 15,
     "i": 15
    },
    "ev": 46,
    "es": 19,
    "def": "dex_int"
   },
   {
    "n": "Lace Hood",
    "lv": 16,
    "req": {
     "d": 25
    },
    "ev": 84,
    "def": "dex"
   },
   {
    "n": "Visored Helm",
    "lv": 16,
    "req": {
     "s": 15,
     "d": 15
    },
    "ar": 54,
    "ev": 46,
    "def": "str_dex"
   },
   {
    "n": "Wrapped Greathelm",
    "lv": 16,
    "req": {
     "s": 25
    },
    "ar": 99,
    "def": "str"
   },
   {
    "n": "Chain Tiara",
    "lv": 26,
    "req": {
     "i": 38
    },
    "es": 47,
    "def": "int"
   },
   {
    "n": "Cowled Helm",
    "lv": 26,
    "req": {
     "s": 22,
     "d": 22
    },
    "ar": 80,
    "ev": 70,
    "def": "str_dex"
   },
   {
    "n": "Swathed Cap",
    "lv": 26,
    "req": {
     "d": 38
    },
    "ev": 127,
    "def": "dex"
   },
   {
    "n": "Spired Greathelm",
    "lv": 27,
    "req": {
     "s": 40
    },
    "ar": 149,
    "def": "str"
   },
   {
    "n": "Martyr Crown",
    "lv": 28,
    "req": {
     "s": 23,
     "i": 23
    },
    "ar": 85,
    "es": 27,
    "def": "str_int"
   },
   {
    "n": "Veiled Mask",
    "lv": 28,
    "req": {
     "d": 23,
     "i": 23
    },
    "ev": 75,
    "es": 27,
    "def": "dex_int"
   },
   {
    "n": "Elite Greathelm",
    "lv": 33,
    "req": {
     "s": 48
    },
    "ar": 177,
    "def": "str"
   },
   {
    "n": "Feathered Tiara",
    "lv": 33,
    "req": {
     "i": 48
    },
    "es": 54,
    "def": "int"
   },
   {
    "n": "Heavy Crown",
    "lv": 33,
    "req": {
     "s": 27,
     "i": 27
    },
    "ar": 97,
    "es": 30,
    "def": "str_int"
   },
   {
    "n": "Hunter Hood",
    "lv": 33,
    "req": {
     "d": 48
    },
    "ev": 158,
    "def": "dex"
   },
   {
    "n": "Shielded Helm",
    "lv": 33,
    "req": {
     "s": 27,
     "d": 27
    },
    "ar": 97,
    "ev": 87,
    "def": "str_dex"
   },
   {
    "n": "Tribal Mask",
    "lv": 33,
    "req": {
     "d": 27,
     "i": 27
    },
    "ev": 87,
    "es": 30,
    "def": "dex_int"
   },
   {
    "n": "Warrior Greathelm",
    "lv": 36,
    "req": {
     "s": 52
    },
    "ar": 191,
    "def": "str"
   },
   {
    "n": "Viper Cap",
    "lv": 38,
    "req": {
     "d": 54
    },
    "ev": 179,
    "def": "dex"
   },
   {
    "n": "Gold Circlet",
    "lv": 40,
    "req": {
     "i": 58
    },
    "es": 62,
    "def": "int"
   },
   {
    "n": "Closed Helm",
    "lv": 45,
    "req": {
     "s": 36,
     "d": 36
    },
    "ar": 128,
    "ev": 115,
    "def": "str_dex"
   },
   {
    "n": "Commander Greathelm",
    "lv": 45,
    "req": {
     "s": 64
    },
    "ar": 233,
    "def": "str"
   },
   {
    "n": "Corroded Greathelm",
    "lv": 45,
    "req": {
     "s": 64
    },
    "ar": 233,
    "def": "str"
   },
   {
    "n": "Corsair Cap",
    "lv": 45,
    "req": {
     "d": 64
    },
    "ev": 210,
    "def": "dex"
   },
   {
    "n": "Domed Helm",
    "lv": 45,
    "req": {
     "s": 36,
     "d": 36
    },
    "ar": 128,
    "ev": 115,
    "def": "str_dex"
   },
   {
    "n": "Druidic Circlet",
    "lv": 45,
    "req": {
     "i": 64
    },
    "es": 68,
    "def": "int"
   },
   {
    "n": "Mailed Crown",
    "lv": 45,
    "req": {
     "s": 36,
     "i": 36
    },
    "ar": 128,
    "es": 37,
    "def": "str_int"
   },
   {
    "n": "Oak Mask",
    "lv": 45,
    "req": {
     "d": 36,
     "i": 36
    },
    "ev": 115,
    "es": 37,
    "def": "dex_int"
   },
   {
    "n": "Rotted Hood",
    "lv": 45,
    "req": {
     "d": 64
    },
    "ev": 210,
    "def": "dex"
   },
   {
    "n": "Solid Mask",
    "lv": 45,
    "req": {
     "d": 36,
     "i": 36
    },
    "ev": 115,
    "es": 37,
    "def": "dex_int"
   },
   {
    "n": "Spiritbone Crown",
    "lv": 45,
    "req": {
     "s": 36,
     "i": 36
    },
    "ar": 128,
    "es": 37,
    "def": "str_int"
   },
   {
    "n": "Vermeil Circlet",
    "lv": 45,
    "req": {
     "i": 64
    },
    "es": 68,
    "def": "int"
   },
   {
    "n": "Avian Tiara",
    "lv": 48,
    "req": {
     "i": 69
    },
    "es": 71,
    "def": "int"
   },
   {
    "n": "Bandit Mask",
    "lv": 48,
    "req": {
     "d": 38,
     "i": 38
    },
    "ev": 122,
    "es": 39,
    "def": "dex_int"
   },
   {
    "n": "Engraved Helm",
    "lv": 48,
    "req": {
     "s": 38,
     "d": 38
    },
    "ar": 136,
    "ev": 122,
    "def": "str_dex"
   },
   {
    "n": "Forest Crown",
    "lv": 48,
    "req": {
     "s": 38,
     "i": 38
    },
    "ar": 136,
    "es": 39,
    "def": "str_int"
   },
   {
    "n": "Mercenary Greathelm",
    "lv": 48,
    "req": {
     "s": 69
    },
    "ar": 246,
    "def": "str"
   },
   {
    "n": "Wool Cap",
    "lv": 48,
    "req": {
     "d": 69
    },
    "ev": 222,
    "def": "dex"
   },
   {
    "n": "Jade Tiara",
    "lv": 50,
    "req": {
     "i": 71
    },
    "es": 73,
    "def": "int"
   },
   {
    "n": "Leatherbound Hood",
    "lv": 50,
    "req": {
     "d": 71
    },
    "ev": 231,
    "def": "dex"
   },
   {
    "n": "Desert Circlet",
    "lv": 51,
    "req": {
     "i": 73
    },
    "es": 75,
    "def": "int"
   },
   {
    "n": "Fierce Greathelm",
    "lv": 51,
    "req": {
     "s": 73
    },
    "ar": 260,
    "def": "str"
   },
   {
    "n": "Homeguard Greathelm",
    "lv": 51,
    "req": {
     "s": 73
    },
    "ar": 260,
    "def": "str"
   },
   {
    "n": "Narrow Hood",
    "lv": 51,
    "req": {
     "d": 73
    },
    "ev": 235,
    "def": "dex"
   },
   {
    "n": "Skulking Mask",
    "lv": 51,
    "req": {
     "d": 40,
     "i": 40
    },
    "ev": 129,
    "es": 41,
    "def": "dex_int"
   },
   {
    "n": "Soldier Helm",
    "lv": 51,
    "req": {
     "s": 40,
     "d": 40
    },
    "ar": 143,
    "ev": 129,
    "def": "str_dex"
   },
   {
    "n": "Zealot Crown",
    "lv": 51,
    "req": {
     "s": 40,
     "i": 40
    },
    "ar": 143,
    "es": 41,
    "def": "str_int"
   },
   {
    "n": "Decorated Helm",
    "lv": 52,
    "req": {
     "s": 41,
     "d": 41
    },
    "ar": 146,
    "ev": 132,
    "def": "str_dex"
   },
   {
    "n": "Lavish Crown",
    "lv": 52,
    "req": {
     "s": 41,
     "i": 41
    },
    "ar": 146,
    "es": 42,
    "def": "str_int"
   },
   {
    "n": "Noble Circlet",
    "lv": 52,
    "req": {
     "i": 74
    },
    "es": 76,
    "def": "int"
   },
   {
    "n": "Sentinel Greathelm",
    "lv": 52,
    "req": {
     "s": 74
    },
    "ar": 265,
    "def": "str"
   },
   {
    "n": "Shaded Mask",
    "lv": 52,
    "req": {
     "d": 41,
     "i": 41
    },
    "ev": 132,
    "es": 42,
    "def": "dex_int"
   },
   {
    "n": "Velvet Cap",
    "lv": 52,
    "req": {
     "d": 74
    },
    "ev": 240,
    "def": "dex"
   },
   {
    "n": "Cabalist Helm",
    "lv": 54,
    "req": {
     "s": 42,
     "d": 42
    },
    "ar": 151,
    "ev": 137,
    "def": "str_dex"
   },
   {
    "n": "Elegant Greathelm",
    "lv": 54,
    "req": {
     "s": 77
    },
    "ar": 274,
    "def": "str"
   },
   {
    "n": "Hallowed Crown",
    "lv": 54,
    "req": {
     "s": 42,
     "i": 42
    },
    "ar": 151,
    "es": 43,
    "def": "str_int"
   },
   {
    "n": "Pariah Mask",
    "lv": 54,
    "req": {
     "d": 42,
     "i": 42
    },
    "ev": 137,
    "es": 43,
    "def": "dex_int"
   },
   {
    "n": "Sandsworn Tiara",
    "lv": 54,
    "req": {
     "i": 77
    },
    "es": 78,
    "def": "int"
   },
   {
    "n": "Wrapped Cap",
    "lv": 54,
    "req": {
     "d": 77
    },
    "ev": 248,
    "def": "dex"
   },
   {
    "n": "Covert Hood",
    "lv": 56,
    "req": {
     "d": 79
    },
    "ev": 257,
    "def": "dex"
   },
   {
    "n": "Goliath Greathelm",
    "lv": 57,
    "req": {
     "s": 81
    },
    "ar": 288,
    "def": "str"
   },
   {
    "n": "Twilight Tiara",
    "lv": 58,
    "req": {
     "i": 82
    },
    "es": 82,
    "def": "int"
   },
   {
    "n": "Avian Mask",
    "lv": 59,
    "req": {
     "d": 46,
     "i": 46
    },
    "ev": 149,
    "es": 46,
    "def": "dex_int"
   },
   {
    "n": "Cassis Helm",
    "lv": 59,
    "req": {
     "s": 46,
     "d": 46
    },
    "ar": 163,
    "ev": 149,
    "def": "str_dex"
   },
   {
    "n": "Deerstalker Hood",
    "lv": 59,
    "req": {
     "d": 83
    },
    "ev": 270,
    "def": "dex"
   },
   {
    "n": "Inquisitor Crown",
    "lv": 59,
    "req": {
     "s": 46,
     "i": 46
    },
    "ar": 163,
    "es": 46,
    "def": "str_int"
   },
   {
    "n": "Jungle Tiara",
    "lv": 59,
    "req": {
     "i": 83
    },
    "es": 84,
    "def": "int"
   },
   {
    "n": "Noble Greathelm",
    "lv": 59,
    "req": {
     "s": 83
    },
    "ar": 297,
    "def": "str"
   },
   {
    "n": "Ancient Visor",
    "lv": 65,
    "req": {
     "s": 59,
     "d": 59
    },
    "ar": 179,
    "ev": 163,
    "def": "str_dex"
   },
   {
    "n": "Archon Crown",
    "lv": 65,
    "req": {
     "s": 50,
     "i": 50
    },
    "ar": 179,
    "es": 50,
    "def": "str_int"
   },
   {
    "n": "Armoured Cap",
    "lv": 65,
    "req": {
     "d": 91
    },
    "ev": 296,
    "def": "dex"
   },
   {
    "n": "Brigand Mask",
    "lv": 65,
    "req": {
     "d": 50,
     "i": 50
    },
    "ev": 163,
    "es": 50,
    "def": "dex_int"
   },
   {
    "n": "Death Mask",
    "lv": 65,
    "req": {
     "d": 50,
     "i": 50
    },
    "ev": 163,
    "es": 50,
    "def": "dex_int"
   },
   {
    "n": "Druidic Crown",
    "lv": 65,
    "req": {
     "s": 50,
     "i": 50
    },
    "ar": 179,
    "es": 50,
    "def": "str_int"
   },
   {
    "n": "Gallant Helm",
    "lv": 65,
    "req": {
     "s": 50,
     "d": 50
    },
    "ar": 179,
    "ev": 163,
    "def": "str_dex"
   },
   {
    "n": "Grand Visage",
    "lv": 65,
    "req": {
     "s": 36,
     "d": 36,
     "i": 36
    },
    "ar": 119,
    "ev": 109,
    "es": 33,
    "def": "str_dex_int"
   },
   {
    "n": "Guardian Greathelm",
    "lv": 65,
    "req": {
     "s": 91
    },
    "ar": 325,
    "def": "str"
   },
   {
    "n": "Magus Tiara",
    "lv": 65,
    "req": {
     "i": 91
    },
    "es": 90,
    "def": "int"
   },
   {
    "n": "Skycrown Tiara",
    "lv": 65,
    "req": {
     "i": 91
    },
    "es": 90,
    "def": "int"
   },
   {
    "n": "Tenebrous Crown",
    "lv": 65,
    "req": {
     "s": 59,
     "i": 59
    },
    "ar": 179,
    "es": 50,
    "def": "str_int"
   },
   {
    "n": "Warded Helm",
    "lv": 65,
    "req": {
     "s": 50,
     "d": 50
    },
    "ar": 179,
    "ev": 163,
    "def": "str_dex"
   },
   {
    "n": "Warmonger Greathelm",
    "lv": 65,
    "req": {
     "s": 91
    },
    "ar": 325,
    "def": "str"
   },
   {
    "n": "Woven Cap",
    "lv": 65,
    "req": {
     "d": 91
    },
    "ev": 296,
    "def": "dex"
   },
   {
    "n": "Cryptic Helm",
    "lv": 70,
    "req": {
     "s": 54,
     "d": 54
    },
    "ar": 188,
    "ev": 171,
    "def": "str_dex"
   },
   {
    "n": "Desert Cap",
    "lv": 70,
    "req": {
     "d": 99
    },
    "ev": 311,
    "def": "dex"
   },
   {
    "n": "Faridun Mask",
    "lv": 70,
    "req": {
     "d": 54,
     "i": 54
    },
    "ev": 171,
    "es": 52,
    "def": "dex_int"
   },
   {
    "n": "Masked Greathelm",
    "lv": 70,
    "req": {
     "s": 99
    },
    "ar": 341,
    "def": "str"
   },
   {
    "n": "Saintly Crown",
    "lv": 70,
    "req": {
     "s": 54,
     "i": 54
    },
    "ar": 188,
    "es": 52,
    "def": "str_int"
   },
   {
    "n": "Sorcerous Tiara",
    "lv": 70,
    "req": {
     "i": 99
    },
    "es": 97,
    "def": "int"
   },
   {
    "n": "Champion Helm",
    "lv": 75,
    "req": {
     "s": 59,
     "d": 59
    },
    "ar": 197,
    "ev": 179,
    "def": "str_dex"
   },
   {
    "n": "Divine Crown",
    "lv": 75,
    "req": {
     "s": 59,
     "i": 59
    },
    "ar": 197,
    "es": 55,
    "def": "str_int"
   },
   {
    "n": "Kamasan Tiara",
    "lv": 75,
    "req": {
     "i": 107
    },
    "es": 103,
    "def": "int"
   },
   {
    "n": "Paragon Greathelm",
    "lv": 75,
    "req": {
     "s": 107
    },
    "ar": 357,
    "def": "str"
   },
   {
    "n": "Soaring Mask",
    "lv": 75,
    "req": {
     "d": 59,
     "i": 59
    },
    "ev": 179,
    "es": 55,
    "def": "dex_int"
   },
   {
    "n": "Trapper Hood",
    "lv": 75,
    "req": {
     "d": 107
    },
    "ev": 326,
    "def": "dex"
   },
   {
    "n": "Ancestral Tiara",
    "lv": 80,
    "req": {
     "i": 115
    },
    "es": 109,
    "def": "int"
   },
   {
    "n": "Cryptic Crown",
    "lv": 80,
    "req": {
     "s": 63,
     "i": 63
    },
    "ar": 206,
    "es": 57,
    "def": "str_int"
   },
   {
    "n": "Freebooter Cap",
    "lv": 80,
    "req": {
     "d": 115
    },
    "ev": 340,
    "def": "dex"
   },
   {
    "n": "Gladiatorial Helm",
    "lv": 80,
    "req": {
     "s": 63,
     "d": 63
    },
    "ar": 206,
    "ev": 187,
    "def": "str_dex"
   },
   {
    "n": "Grinning Mask",
    "lv": 80,
    "req": {
     "d": 63,
     "i": 63
    },
    "ev": 187,
    "es": 57,
    "def": "dex_int"
   },
   {
    "n": "Imperial Greathelm",
    "lv": 80,
    "req": {
     "s": 115
    },
    "ar": 374,
    "def": "str"
   }
  ],
  "Gloves": [
   {
    "n": "Fists of Stone",
    "lv": 1,
    "req": {},
    "def": "dex_int"
   },
   {
    "n": "Golden Bracers",
    "lv": 1,
    "req": {}
   },
   {
    "n": "Stocky Mitts",
    "lv": 1,
    "req": {},
    "ar": 15,
    "def": "str"
   },
   {
    "n": "Suede Bracers",
    "lv": 1,
    "req": {},
    "ev": 10,
    "def": "dex"
   },
   {
    "n": "Torn Gloves",
    "lv": 1,
    "req": {},
    "es": 9,
    "def": "int"
   },
   {
    "n": "Gauze Wraps",
    "lv": 4,
    "req": {
     "d": 6,
     "i": 6
    },
    "ev": 9,
    "es": 6,
    "def": "dex_int"
   },
   {
    "n": "Rope Cuffs",
    "lv": 5,
    "req": {
     "s": 6,
     "i": 6
    },
    "ar": 13,
    "es": 6,
    "def": "str_int"
   },
   {
    "n": "Ringmail Gauntlets",
    "lv": 6,
    "req": {
     "s": 6,
     "d": 6
    },
    "ar": 14,
    "ev": 11,
    "def": "str_dex"
   },
   {
    "n": "Firm Bracers",
    "lv": 11,
    "req": {
     "d": 16
    },
    "ev": 31,
    "def": "dex"
   },
   {
    "n": "Riveted Mitts",
    "lv": 11,
    "req": {
     "s": 16
    },
    "ar": 38,
    "def": "str"
   },
   {
    "n": "Sombre Gloves",
    "lv": 12,
    "req": {
     "i": 17
    },
    "es": 15,
    "def": "int"
   },
   {
    "n": "Aged Cuffs",
    "lv": 16,
    "req": {
     "s": 13,
     "i": 13
    },
    "ar": 27,
    "es": 10,
    "def": "str_int"
   },
   {
    "n": "Bound Bracers",
    "lv": 16,
    "req": {
     "d": 22
    },
    "ev": 42,
    "def": "dex"
   },
   {
    "n": "Layered Gauntlets",
    "lv": 16,
    "req": {
     "s": 13,
     "d": 13
    },
    "ar": 27,
    "ev": 23,
    "def": "str_dex"
   },
   {
    "n": "Linen Wraps",
    "lv": 16,
    "req": {
     "d": 13,
     "i": 13
    },
    "ev": 23,
    "es": 10,
    "def": "dex_int"
   },
   {
    "n": "Stitched Gloves",
    "lv": 16,
    "req": {
     "i": 22
    },
    "es": 18,
    "def": "int"
   },
   {
    "n": "Tempered Mitts",
    "lv": 16,
    "req": {
     "s": 22
    },
    "ar": 49,
    "def": "str"
   },
   {
    "n": "Jewelled Gloves",
    "lv": 26,
    "req": {
     "i": 34
    },
    "es": 23,
    "def": "int"
   },
   {
    "n": "Bolstered Mitts",
    "lv": 27,
    "req": {
     "s": 35
    },
    "ar": 75,
    "def": "str"
   },
   {
    "n": "Sectioned Bracers",
    "lv": 28,
    "req": {
     "d": 36
    },
    "ev": 68,
    "def": "dex"
   },
   {
    "n": "Doubled Gauntlets",
    "lv": 33,
    "req": {
     "s": 24,
     "d": 24
    },
    "ar": 49,
    "ev": 43,
    "def": "str_dex"
   },
   {
    "n": "Goldcast Cuffs",
    "lv": 33,
    "req": {
     "s": 24,
     "i": 24
    },
    "ar": 49,
    "es": 15,
    "def": "str_int"
   },
   {
    "n": "Intricate Gloves",
    "lv": 33,
    "req": {
     "i": 42
    },
    "es": 27,
    "def": "int"
   },
   {
    "n": "Moulded Mitts",
    "lv": 33,
    "req": {
     "s": 42
    },
    "ar": 89,
    "def": "str"
   },
   {
    "n": "Spined Bracers",
    "lv": 33,
    "req": {
     "d": 42
    },
    "ev": 79,
    "def": "dex"
   },
   {
    "n": "Spiral Wraps",
    "lv": 33,
    "req": {
     "d": 24,
     "i": 24
    },
    "ev": 43,
    "es": 15,
    "def": "dex_int"
   },
   {
    "n": "Bandage Wraps",
    "lv": 45,
    "req": {
     "d": 32,
     "i": 32
    },
    "ev": 58,
    "es": 19,
    "def": "dex_int"
   },
   {
    "n": "Braided Cuffs",
    "lv": 45,
    "req": {
     "s": 32,
     "i": 32
    },
    "ar": 64,
    "es": 19,
    "def": "str_int"
   },
   {
    "n": "Buckled Wraps",
    "lv": 45,
    "req": {
     "d": 32,
     "i": 32
    },
    "ev": 58,
    "es": 19,
    "def": "dex_int"
   },
   {
    "n": "Detailed Mitts",
    "lv": 45,
    "req": {
     "s": 56
    },
    "ar": 116,
    "def": "str"
   },
   {
    "n": "Fine Bracers",
    "lv": 45,
    "req": {
     "d": 56
    },
    "ev": 105,
    "def": "dex"
   },
   {
    "n": "Hunting Bracers",
    "lv": 45,
    "req": {
     "d": 56
    },
    "ev": 105,
    "def": "dex"
   },
   {
    "n": "Ironmail Gauntlets",
    "lv": 45,
    "req": {
     "s": 32,
     "d": 32
    },
    "ar": 64,
    "ev": 58,
    "def": "str_dex"
   },
   {
    "n": "Kalguuran Cuffs",
    "lv": 45,
    "req": {
     "s": 32,
     "i": 32
    },
    "ar": 64,
    "es": 19,
    "def": "str_int"
   },
   {
    "n": "Ominous Gloves",
    "lv": 45,
    "req": {
     "i": 56
    },
    "es": 34,
    "def": "int"
   },
   {
    "n": "Pauascale Gloves",
    "lv": 45,
    "req": {
     "i": 56
    },
    "es": 34,
    "def": "int"
   },
   {
    "n": "Plate Gauntlets",
    "lv": 45,
    "req": {
     "s": 32,
     "d": 32
    },
    "ar": 64,
    "ev": 58,
    "def": "str_dex"
   },
   {
    "n": "Plated Mitts",
    "lv": 45,
    "req": {
     "s": 56
    },
    "ar": 116,
    "def": "str"
   },
   {
    "n": "Cambric Wraps",
    "lv": 51,
    "req": {
     "d": 35,
     "i": 35
    },
    "ev": 65,
    "es": 21,
    "def": "dex_int"
   },
   {
    "n": "Captain Gauntlets",
    "lv": 51,
    "req": {
     "s": 35,
     "d": 35
    },
    "ar": 72,
    "ev": 65,
    "def": "str_dex"
   },
   {
    "n": "Elegant Mitts",
    "lv": 51,
    "req": {
     "s": 64
    },
    "ar": 130,
    "def": "str"
   },
   {
    "n": "Embellished Gloves",
    "lv": 51,
    "req": {
     "i": 64
    },
    "es": 37,
    "def": "int"
   },
   {
    "n": "Heirloom Cuffs",
    "lv": 51,
    "req": {
     "s": 35,
     "i": 35
    },
    "ar": 72,
    "es": 21,
    "def": "str_int"
   },
   {
    "n": "Swift Bracers",
    "lv": 51,
    "req": {
     "d": 64
    },
    "ev": 118,
    "def": "dex"
   },
   {
    "n": "Burnished Gauntlets",
    "lv": 52,
    "req": {
     "s": 36,
     "d": 36
    },
    "ar": 73,
    "ev": 66,
    "def": "str_dex"
   },
   {
    "n": "Embroidered Gloves",
    "lv": 52,
    "req": {
     "i": 64
    },
    "es": 38,
    "def": "int"
   },
   {
    "n": "Furtive Wraps",
    "lv": 52,
    "req": {
     "d": 36,
     "i": 36
    },
    "ev": 66,
    "es": 21,
    "def": "dex_int"
   },
   {
    "n": "Hardened Bracers",
    "lv": 52,
    "req": {
     "d": 64
    },
    "ev": 120,
    "def": "dex"
   },
   {
    "n": "Righteous Cuffs",
    "lv": 52,
    "req": {
     "s": 36,
     "i": 36
    },
    "ar": 73,
    "es": 21,
    "def": "str_int"
   },
   {
    "n": "Titan Mitts",
    "lv": 52,
    "req": {
     "s": 64
    },
    "ar": 132,
    "def": "str"
   },
   {
    "n": "Ancient Mitts",
    "lv": 54,
    "req": {
     "s": 67
    },
    "ar": 137,
    "def": "str"
   },
   {
    "n": "Baroque Gloves",
    "lv": 54,
    "req": {
     "i": 67
    },
    "es": 39,
    "def": "int"
   },
   {
    "n": "Refined Bracers",
    "lv": 54,
    "req": {
     "d": 67
    },
    "ev": 124,
    "def": "dex"
   },
   {
    "n": "Adorned Wraps",
    "lv": 59,
    "req": {
     "d": 41,
     "i": 41
    },
    "ev": 74,
    "es": 23,
    "def": "dex_int"
   },
   {
    "n": "Feathered Mitts",
    "lv": 59,
    "req": {
     "s": 73
    },
    "ar": 149,
    "def": "str"
   },
   {
    "n": "Gold Gloves",
    "lv": 59,
    "req": {
     "i": 73
    },
    "es": 42,
    "def": "int"
   },
   {
    "n": "Ornate Cuffs",
    "lv": 59,
    "req": {
     "s": 41,
     "i": 41
    },
    "ar": 82,
    "es": 23,
    "def": "str_int"
   },
   {
    "n": "Spiked Bracers",
    "lv": 59,
    "req": {
     "d": 73
    },
    "ev": 135,
    "def": "dex"
   },
   {
    "n": "Zealot Gauntlets",
    "lv": 59,
    "req": {
     "s": 41,
     "d": 41
    },
    "ar": 82,
    "ev": 74,
    "def": "str_dex"
   },
   {
    "n": "Adorned Gloves",
    "lv": 65,
    "req": {
     "i": 80
    },
    "es": 45,
    "def": "int"
   },
   {
    "n": "Bound Cuffs",
    "lv": 65,
    "req": {
     "s": 44,
     "i": 44
    },
    "ar": 89,
    "es": 25,
    "def": "str_int"
   },
   {
    "n": "Engraved Bracers",
    "lv": 65,
    "req": {
     "d": 80
    },
    "ev": 148,
    "def": "dex"
   },
   {
    "n": "Grand Manchettes",
    "lv": 65,
    "req": {
     "s": 32,
     "d": 32,
     "i": 32
    },
    "ar": 60,
    "ev": 54,
    "es": 17,
    "def": "str_dex_int"
   },
   {
    "n": "Grand Mitts",
    "lv": 65,
    "req": {
     "s": 80
    },
    "ar": 162,
    "def": "str"
   },
   {
    "n": "Grim Gloves",
    "lv": 65,
    "req": {
     "i": 80
    },
    "es": 45,
    "def": "int"
   },
   {
    "n": "Knightly Mitts",
    "lv": 65,
    "req": {
     "s": 80
    },
    "ar": 162,
    "def": "str"
   },
   {
    "n": "Ornate Gauntlets",
    "lv": 65,
    "req": {
     "s": 44,
     "d": 44
    },
    "ar": 89,
    "ev": 81,
    "def": "str_dex"
   },
   {
    "n": "Signet Cuffs",
    "lv": 65,
    "req": {
     "s": 44,
     "i": 44
    },
    "ar": 89,
    "es": 25,
    "def": "str_int"
   },
   {
    "n": "Stalking Bracers",
    "lv": 65,
    "req": {
     "d": 80
    },
    "ev": 148,
    "def": "dex"
   },
   {
    "n": "Steelmail Gauntlets",
    "lv": 65,
    "req": {
     "s": 44,
     "d": 44
    },
    "ar": 89,
    "ev": 81,
    "def": "str_dex"
   },
   {
    "n": "Tethering Bands",
    "lv": 65,
    "req": {
     "s": 55,
     "i": 55
    },
    "ar": 98,
    "es": 27,
    "def": "str_int"
   },
   {
    "n": "Utility Wraps",
    "lv": 65,
    "req": {
     "d": 44,
     "i": 44
    },
    "ev": 81,
    "es": 25,
    "def": "dex_int"
   },
   {
    "n": "War Wraps",
    "lv": 65,
    "req": {
     "d": 44,
     "i": 44
    },
    "ev": 94,
    "es": 29,
    "def": "dex_int"
   },
   {
    "n": "Ancient Cuffs",
    "lv": 70,
    "req": {
     "s": 48,
     "i": 48
    },
    "ar": 89,
    "es": 25,
    "def": "str_int"
   },
   {
    "n": "Ancient Gauntlets",
    "lv": 70,
    "req": {
     "s": 52,
     "d": 52
    },
    "ar": 89,
    "ev": 81,
    "def": "str_dex"
   },
   {
    "n": "Commander Gauntlets",
    "lv": 70,
    "req": {
     "s": 48,
     "d": 48
    },
    "ar": 94,
    "ev": 85,
    "def": "str_dex"
   },
   {
    "n": "Elegant Wraps",
    "lv": 70,
    "req": {
     "d": 48,
     "i": 48
    },
    "ev": 85,
    "es": 26,
    "def": "dex_int"
   },
   {
    "n": "Grand Bracers",
    "lv": 70,
    "req": {
     "d": 87
    },
    "ev": 155,
    "def": "dex"
   },
   {
    "n": "Opulent Gloves",
    "lv": 70,
    "req": {
     "i": 87
    },
    "es": 48,
    "def": "int"
   },
   {
    "n": "Ornate Mitts",
    "lv": 70,
    "req": {
     "s": 87
    },
    "ar": 171,
    "def": "str"
   },
   {
    "n": "Barbed Bracers",
    "lv": 75,
    "req": {
     "d": 94
    },
    "ev": 163,
    "def": "dex"
   },
   {
    "n": "Cultist Gauntlets",
    "lv": 75,
    "req": {
     "s": 52,
     "d": 52
    },
    "ar": 98,
    "ev": 90,
    "def": "str_dex"
   },
   {
    "n": "Gleaming Cuffs",
    "lv": 75,
    "req": {
     "s": 52,
     "i": 52
    },
    "ar": 94,
    "es": 26,
    "def": "str_int"
   },
   {
    "n": "Vaal Gloves",
    "lv": 75,
    "req": {
     "i": 94
    },
    "es": 51,
    "def": "int"
   },
   {
    "n": "Vaal Mitts",
    "lv": 75,
    "req": {
     "s": 94
    },
    "ar": 179,
    "def": "str"
   },
   {
    "n": "Vaal Wraps",
    "lv": 75,
    "req": {
     "d": 52,
     "i": 52
    },
    "ev": 90,
    "es": 27,
    "def": "dex_int"
   },
   {
    "n": "Adherent Cuffs",
    "lv": 80,
    "req": {
     "s": 55,
     "i": 55
    },
    "ar": 98,
    "es": 27,
    "def": "str_int"
   },
   {
    "n": "Blacksteel Gauntlets",
    "lv": 80,
    "req": {
     "s": 55,
     "d": 55
    },
    "ar": 103,
    "ev": 94,
    "def": "str_dex"
   },
   {
    "n": "Massive Mitts",
    "lv": 80,
    "req": {
     "s": 101
    },
    "ar": 187,
    "def": "str"
   },
   {
    "n": "Polished Bracers",
    "lv": 80,
    "req": {
     "d": 101
    },
    "ev": 170,
    "def": "dex"
   },
   {
    "n": "Secured Wraps",
    "lv": 80,
    "req": {
     "d": 55,
     "i": 55
    },
    "ev": 94,
    "es": 29,
    "def": "dex_int"
   },
   {
    "n": "Sirenscale Gloves",
    "lv": 80,
    "req": {
     "i": 101
    },
    "es": 54,
    "def": "int"
   }
  ],
  "Boots": [
   {
    "n": "Golden Greaves",
    "lv": 1,
    "req": {}
   },
   {
    "n": "Rawhide Boots",
    "lv": 1,
    "req": {},
    "ev": 15,
    "def": "dex"
   },
   {
    "n": "Rough Greaves",
    "lv": 1,
    "req": {},
    "ar": 22,
    "def": "str"
   },
   {
    "n": "Straw Sandals",
    "lv": 1,
    "req": {},
    "es": 14,
    "def": "int"
   },
   {
    "n": "Frayed Shoes",
    "lv": 5,
    "req": {
     "d": 7,
     "i": 7
    },
    "ev": 15,
    "es": 10,
    "def": "dex_int"
   },
   {
    "n": "Padded Leggings",
    "lv": 5,
    "req": {
     "s": 7,
     "i": 7
    },
    "ar": 20,
    "es": 10,
    "def": "str_int"
   },
   {
    "n": "Mail Sabatons",
    "lv": 6,
    "req": {
     "s": 7,
     "d": 7
    },
    "ar": 22,
    "ev": 17,
    "def": "str_dex"
   },
   {
    "n": "Iron Greaves",
    "lv": 11,
    "req": {
     "s": 17
    },
    "ar": 57,
    "def": "str"
   },
   {
    "n": "Laced Boots",
    "lv": 11,
    "req": {
     "d": 17
    },
    "ev": 47,
    "def": "dex"
   },
   {
    "n": "Wrapped Sandals",
    "lv": 11,
    "req": {
     "i": 17
    },
    "es": 22,
    "def": "int"
   },
   {
    "n": "Braced Sabatons",
    "lv": 16,
    "req": {
     "s": 14,
     "d": 14
    },
    "ar": 41,
    "ev": 35,
    "def": "str_dex"
   },
   {
    "n": "Bronze Greaves",
    "lv": 16,
    "req": {
     "s": 23
    },
    "ar": 74,
    "def": "str"
   },
   {
    "n": "Embossed Boots",
    "lv": 16,
    "req": {
     "d": 23
    },
    "ev": 63,
    "def": "dex"
   },
   {
    "n": "Lattice Sandals",
    "lv": 16,
    "req": {
     "i": 23
    },
    "es": 27,
    "def": "int"
   },
   {
    "n": "Secured Leggings",
    "lv": 16,
    "req": {
     "s": 14,
     "i": 14
    },
    "ar": 41,
    "es": 15,
    "def": "str_int"
   },
   {
    "n": "Threaded Shoes",
    "lv": 16,
    "req": {
     "d": 14,
     "i": 14
    },
    "ev": 35,
    "es": 15,
    "def": "dex_int"
   },
   {
    "n": "Silk Slippers",
    "lv": 27,
    "req": {
     "i": 38
    },
    "es": 36,
    "def": "int"
   },
   {
    "n": "Trimmed Greaves",
    "lv": 27,
    "req": {
     "s": 38
    },
    "ar": 112,
    "def": "str"
   },
   {
    "n": "Steeltoe Boots",
    "lv": 28,
    "req": {
     "d": 39
    },
    "ev": 102,
    "def": "dex"
   },
   {
    "n": "Feathered Sandals",
    "lv": 33,
    "req": {
     "i": 45
    },
    "es": 41,
    "def": "int"
   },
   {
    "n": "Hunting Shoes",
    "lv": 33,
    "req": {
     "d": 26,
     "i": 26
    },
    "ev": 65,
    "es": 22,
    "def": "dex_int"
   },
   {
    "n": "Lizardscale Boots",
    "lv": 33,
    "req": {
     "d": 45
    },
    "ev": 118,
    "def": "dex"
   },
   {
    "n": "Pelt Leggings",
    "lv": 33,
    "req": {
     "s": 26,
     "i": 26
    },
    "ar": 73,
    "es": 22,
    "def": "str_int"
   },
   {
    "n": "Stacked Sabatons",
    "lv": 33,
    "req": {
     "s": 26,
     "d": 26
    },
    "ar": 73,
    "ev": 65,
    "def": "str_dex"
   },
   {
    "n": "Stone Greaves",
    "lv": 33,
    "req": {
     "s": 45
    },
    "ar": 133,
    "def": "str"
   },
   {
    "n": "Adherent Leggings",
    "lv": 45,
    "req": {
     "s": 34,
     "i": 34
    },
    "ar": 96,
    "es": 28,
    "def": "str_int"
   },
   {
    "n": "Bound Boots",
    "lv": 45,
    "req": {
     "d": 60
    },
    "ev": 157,
    "def": "dex"
   },
   {
    "n": "Covered Sabatons",
    "lv": 45,
    "req": {
     "s": 34,
     "d": 34
    },
    "ar": 96,
    "ev": 86,
    "def": "str_dex"
   },
   {
    "n": "Flared Boots",
    "lv": 45,
    "req": {
     "d": 60
    },
    "ev": 157,
    "def": "dex"
   },
   {
    "n": "Flax Sandals",
    "lv": 45,
    "req": {
     "i": 60
    },
    "es": 51,
    "def": "int"
   },
   {
    "n": "Laced Sandals",
    "lv": 45,
    "req": {
     "i": 60
    },
    "es": 51,
    "def": "int"
   },
   {
    "n": "Plated Greaves",
    "lv": 45,
    "req": {
     "s": 60
    },
    "ar": 174,
    "def": "str"
   },
   {
    "n": "Reefsteel Greaves",
    "lv": 45,
    "req": {
     "s": 60
    },
    "ar": 174,
    "def": "str"
   },
   {
    "n": "Soldiering Sabatons",
    "lv": 45,
    "req": {
     "s": 34,
     "d": 34
    },
    "ar": 96,
    "ev": 86,
    "def": "str_dex"
   },
   {
    "n": "Steelpoint Shoes",
    "lv": 45,
    "req": {
     "d": 34,
     "i": 34
    },
    "ev": 86,
    "es": 28,
    "def": "dex_int"
   },
   {
    "n": "Wayfarer Shoes",
    "lv": 45,
    "req": {
     "d": 34,
     "i": 34
    },
    "ev": 86,
    "es": 28,
    "def": "dex_int"
   },
   {
    "n": "Weaver Leggings",
    "lv": 45,
    "req": {
     "s": 34,
     "i": 34
    },
    "ar": 96,
    "es": 28,
    "def": "str_int"
   },
   {
    "n": "Bangled Sandals",
    "lv": 51,
    "req": {
     "i": 68
    },
    "es": 56,
    "def": "int"
   },
   {
    "n": "Bound Leggings",
    "lv": 51,
    "req": {
     "s": 38,
     "i": 38
    },
    "ar": 107,
    "es": 31,
    "def": "str_int"
   },
   {
    "n": "Goldwork Sabatons",
    "lv": 51,
    "req": {
     "s": 38,
     "d": 38
    },
    "ar": 107,
    "ev": 97,
    "def": "str_dex"
   },
   {
    "n": "Lionheart Greaves",
    "lv": 51,
    "req": {
     "s": 68
    },
    "ar": 195,
    "def": "str"
   },
   {
    "n": "Silverbuckled Shoes",
    "lv": 51,
    "req": {
     "d": 38,
     "i": 38
    },
    "ev": 97,
    "es": 31,
    "def": "dex_int"
   },
   {
    "n": "Sleek Boots",
    "lv": 51,
    "req": {
     "d": 68
    },
    "ev": 177,
    "def": "dex"
   },
   {
    "n": "Flexile Sabatons",
    "lv": 52,
    "req": {
     "s": 38,
     "d": 38
    },
    "ar": 109,
    "ev": 99,
    "def": "str_dex"
   },
   {
    "n": "Gilt Leggings",
    "lv": 52,
    "req": {
     "s": 38,
     "i": 38
    },
    "ar": 109,
    "es": 31,
    "def": "str_int"
   },
   {
    "n": "Leatherplate Boots",
    "lv": 52,
    "req": {
     "d": 69
    },
    "ev": 180,
    "def": "dex"
   },
   {
    "n": "Monument Greaves",
    "lv": 52,
    "req": {
     "s": 69
    },
    "ar": 199,
    "def": "str"
   },
   {
    "n": "Studded Sandals",
    "lv": 52,
    "req": {
     "i": 69
    },
    "es": 57,
    "def": "int"
   },
   {
    "n": "Velour Shoes",
    "lv": 52,
    "req": {
     "d": 38,
     "i": 38
    },
    "ev": 99,
    "es": 31,
    "def": "dex_int"
   },
   {
    "n": "Elegant Greaves",
    "lv": 54,
    "req": {
     "s": 72
    },
    "ar": 206,
    "def": "str"
   },
   {
    "n": "Elegant Slippers",
    "lv": 54,
    "req": {
     "i": 72
    },
    "es": 58,
    "def": "int"
   },
   {
    "n": "Studded Boots",
    "lv": 54,
    "req": {
     "d": 72
    },
    "ev": 186,
    "def": "dex"
   },
   {
    "n": "Bastion Sabatons",
    "lv": 59,
    "req": {
     "s": 44,
     "d": 44
    },
    "ar": 123,
    "ev": 111,
    "def": "str_dex"
   },
   {
    "n": "Carved Greaves",
    "lv": 59,
    "req": {
     "s": 78
    },
    "ar": 223,
    "def": "str"
   },
   {
    "n": "Dunerunner Sandals",
    "lv": 59,
    "req": {
     "i": 78
    },
    "es": 63,
    "def": "int"
   },
   {
    "n": "Serpentscale Boots",
    "lv": 59,
    "req": {
     "d": 78
    },
    "ev": 203,
    "def": "dex"
   },
   {
    "n": "Shamanistic Leggings",
    "lv": 59,
    "req": {
     "s": 44,
     "i": 44
    },
    "ar": 123,
    "es": 34,
    "def": "str_int"
   },
   {
    "n": "Treerunner Shoes",
    "lv": 59,
    "req": {
     "d": 44,
     "i": 44
    },
    "ev": 111,
    "es": 34,
    "def": "dex_int"
   },
   {
    "n": "Ancient Leggings",
    "lv": 65,
    "req": {
     "s": 56,
     "i": 56
    },
    "ar": 134,
    "es": 37,
    "def": "str_int"
   },
   {
    "n": "Bladed Shoes",
    "lv": 65,
    "req": {
     "d": 47,
     "i": 47
    },
    "ev": 122,
    "es": 37,
    "def": "dex_int"
   },
   {
    "n": "Bold Sabatons",
    "lv": 65,
    "req": {
     "s": 47,
     "d": 47
    },
    "ar": 134,
    "ev": 122,
    "def": "str_dex"
   },
   {
    "n": "Bound Sandals",
    "lv": 65,
    "req": {
     "i": 86
    },
    "es": 68,
    "def": "int"
   },
   {
    "n": "Bulwark Greaves",
    "lv": 65,
    "req": {
     "s": 86
    },
    "ar": 244,
    "def": "str"
   },
   {
    "n": "Cinched Boots",
    "lv": 65,
    "req": {
     "d": 86
    },
    "ev": 222,
    "def": "dex"
   },
   {
    "n": "Elaborate Sandals",
    "lv": 65,
    "req": {
     "i": 86
    },
    "es": 68,
    "def": "int"
   },
   {
    "n": "Embroidered Boots",
    "lv": 65,
    "req": {
     "d": 86
    },
    "ev": 222,
    "def": "dex"
   },
   {
    "n": "Faithful Leggings",
    "lv": 65,
    "req": {
     "s": 47,
     "i": 47
    },
    "ar": 134,
    "es": 37,
    "def": "str_int"
   },
   {
    "n": "Grand Cuisses",
    "lv": 65,
    "req": {
     "s": 34,
     "d": 34,
     "i": 34
    },
    "ar": 89,
    "ev": 81,
    "es": 25,
    "def": "str_dex_int"
   },
   {
    "n": "Pious Leggings",
    "lv": 65,
    "req": {
     "s": 47,
     "i": 47
    },
    "ar": 134,
    "es": 37,
    "def": "str_int"
   },
   {
    "n": "Totemic Greaves",
    "lv": 65,
    "req": {
     "s": 86
    },
    "ar": 244,
    "def": "str"
   },
   {
    "n": "Veteran Sabatons",
    "lv": 65,
    "req": {
     "s": 47,
     "d": 47
    },
    "ar": 134,
    "ev": 122,
    "def": "str_dex"
   },
   {
    "n": "Wanderer Shoes",
    "lv": 65,
    "req": {
     "d": 47,
     "i": 47
    },
    "ev": 122,
    "es": 37,
    "def": "dex_int"
   },
   {
    "n": "Apostle Leggings",
    "lv": 70,
    "req": {
     "s": 51,
     "i": 51
    },
    "ar": 134,
    "es": 37,
    "def": "str_int"
   },
   {
    "n": "Cavalry Boots",
    "lv": 70,
    "req": {
     "d": 93
    },
    "ev": 233,
    "def": "dex"
   },
   {
    "n": "Charmed Shoes",
    "lv": 70,
    "req": {
     "d": 51,
     "i": 51
    },
    "ev": 128,
    "es": 39,
    "def": "dex_int"
   },
   {
    "n": "Luxurious Slippers",
    "lv": 70,
    "req": {
     "i": 93
    },
    "es": 73,
    "def": "int"
   },
   {
    "n": "Noble Sabatons",
    "lv": 70,
    "req": {
     "s": 51,
     "d": 51
    },
    "ar": 141,
    "ev": 128,
    "def": "str_dex"
   },
   {
    "n": "Ornate Greaves",
    "lv": 70,
    "req": {
     "s": 93
    },
    "ar": 256,
    "def": "str"
   },
   {
    "n": "Dragonscale Boots",
    "lv": 75,
    "req": {
     "d": 101
    },
    "ev": 244,
    "def": "dex"
   },
   {
    "n": "Fortress Sabatons",
    "lv": 75,
    "req": {
     "s": 56,
     "d": 56
    },
    "ar": 147,
    "ev": 134,
    "def": "str_dex"
   },
   {
    "n": "Quickslip Shoes",
    "lv": 75,
    "req": {
     "d": 56,
     "i": 56
    },
    "ev": 134,
    "es": 41,
    "def": "dex_int"
   },
   {
    "n": "Sandsworn Sandals",
    "lv": 75,
    "req": {
     "i": 101
    },
    "es": 78,
    "def": "int"
   },
   {
    "n": "Vaal Greaves",
    "lv": 75,
    "req": {
     "s": 101
    },
    "ar": 268,
    "def": "str"
   },
   {
    "n": "Warlock Leggings",
    "lv": 75,
    "req": {
     "s": 56,
     "i": 56
    },
    "ar": 134,
    "es": 37,
    "def": "str_int"
   },
   {
    "n": "Blacksteel Sabatons",
    "lv": 80,
    "req": {
     "s": 59,
     "d": 59
    },
    "ar": 154,
    "ev": 140,
    "def": "str_dex"
   },
   {
    "n": "Cryptic Leggings",
    "lv": 80,
    "req": {
     "s": 59,
     "i": 59
    },
    "ar": 134,
    "es": 37,
    "def": "str_int"
   },
   {
    "n": "Daggerfoot Shoes",
    "lv": 80,
    "req": {
     "d": 59,
     "i": 59
    },
    "ev": 140,
    "es": 43,
    "def": "dex_int"
   },
   {
    "n": "Drakeskin Boots",
    "lv": 80,
    "req": {
     "d": 108
    },
    "ev": 255,
    "def": "dex"
   },
   {
    "n": "Sekhema Sandals",
    "lv": 80,
    "req": {
     "i": 108
    },
    "es": 83,
    "def": "int"
   },
   {
    "n": "Tasalian Greaves",
    "lv": 80,
    "req": {
     "s": 108
    },
    "ar": 280,
    "def": "str"
   }
  ],
  "Shield": [
   {
    "n": "Blazon Crest Shield",
    "lv": 1,
    "req": {},
    "ar": 10,
    "es": 6,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Golden Shield",
    "lv": 1,
    "req": {}
   },
   {
    "n": "Hardwood Targe",
    "lv": 1,
    "req": {},
    "ar": 10,
    "ev": 7,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Splintered Tower Shield",
    "lv": 1,
    "req": {},
    "ar": 18,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Painted Tower Shield",
    "lv": 6,
    "req": {
     "s": 11
    },
    "ar": 33,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Sigil Crest Shield",
    "lv": 7,
    "req": {
     "s": 8,
     "i": 8
    },
    "ar": 20,
    "es": 9,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Pelage Targe",
    "lv": 8,
    "req": {
     "s": 9,
     "d": 9
    },
    "ar": 21,
    "ev": 17,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Braced Tower Shield",
    "lv": 12,
    "req": {
     "s": 19
    },
    "ar": 50,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Barricade Tower Shield",
    "lv": 16,
    "req": {
     "s": 25
    },
    "ar": 62,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Emblem Crest Shield",
    "lv": 16,
    "req": {
     "s": 15,
     "i": 15
    },
    "ar": 34,
    "es": 12,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Studded Targe",
    "lv": 16,
    "req": {
     "s": 15,
     "d": 15
    },
    "ar": 34,
    "ev": 29,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Effigial Tower Shield",
    "lv": 21,
    "req": {
     "s": 32
    },
    "ar": 76,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Crescent Targe",
    "lv": 26,
    "req": {
     "s": 22,
     "d": 22
    },
    "ar": 50,
    "ev": 44,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Jingling Crest Shield",
    "lv": 28,
    "req": {
     "s": 23,
     "i": 23
    },
    "ar": 53,
    "es": 17,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Rampart Tower Shield",
    "lv": 28,
    "req": {
     "s": 42
    },
    "ar": 96,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Chiseled Targe",
    "lv": 33,
    "req": {
     "s": 27,
     "d": 27
    },
    "ar": 61,
    "ev": 54,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Heraldric Tower Shield",
    "lv": 33,
    "req": {
     "s": 48
    },
    "ar": 111,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Sectarian Crest Shield",
    "lv": 33,
    "req": {
     "s": 27,
     "i": 27
    },
    "ar": 61,
    "es": 19,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Omen Crest Shield",
    "lv": 36,
    "req": {
     "s": 30,
     "i": 30
    },
    "ar": 66,
    "es": 20,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Stone Tower Shield",
    "lv": 36,
    "req": {
     "s": 52
    },
    "ar": 119,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Feathered Targe",
    "lv": 37,
    "req": {
     "s": 30,
     "d": 30
    },
    "ar": 67,
    "ev": 60,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Aged Tower Shield",
    "lv": 45,
    "req": {
     "s": 64
    },
    "ar": 145,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Crucible Tower Shield",
    "lv": 45,
    "req": {
     "s": 64
    },
    "ar": 145,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Ironwood Targe",
    "lv": 45,
    "req": {
     "s": 36,
     "d": 36
    },
    "ar": 80,
    "ev": 72,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Painted Crest Shield",
    "lv": 45,
    "req": {
     "s": 36,
     "i": 36
    },
    "ar": 80,
    "es": 23,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Wayward Crest Shield",
    "lv": 45,
    "req": {
     "s": 36,
     "i": 36
    },
    "ar": 80,
    "es": 23,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Stratified Targe",
    "lv": 46,
    "req": {
     "s": 37,
     "d": 37
    },
    "ar": 82,
    "ev": 74,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Engraved Crest Shield",
    "lv": 48,
    "req": {
     "s": 38,
     "i": 38
    },
    "ar": 85,
    "es": 24,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Fur-lined Targe",
    "lv": 48,
    "req": {
     "s": 38,
     "d": 38
    },
    "ar": 85,
    "ev": 76,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Metalworked Tower Shield",
    "lv": 48,
    "req": {
     "s": 69
    },
    "ar": 154,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Ancestor Tower Shield",
    "lv": 50,
    "req": {
     "s": 71
    },
    "ar": 160,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Seer Crest Shield",
    "lv": 50,
    "req": {
     "s": 39,
     "i": 39
    },
    "ar": 88,
    "es": 25,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Carved Targe",
    "lv": 51,
    "req": {
     "s": 40,
     "d": 40
    },
    "ar": 89,
    "ev": 81,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Cultist Tower Shield",
    "lv": 51,
    "req": {
     "s": 73
    },
    "ar": 163,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Descry Crest Shield",
    "lv": 51,
    "req": {
     "s": 40,
     "i": 40
    },
    "ar": 89,
    "es": 26,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Mercenary Targe",
    "lv": 51,
    "req": {
     "s": 40,
     "d": 40
    },
    "ar": 89,
    "ev": 81,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Mosaic Targe",
    "lv": 52,
    "req": {
     "s": 41,
     "d": 41
    },
    "ar": 91,
    "ev": 82,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Phalanx Tower Shield",
    "lv": 52,
    "req": {
     "s": 74
    },
    "ar": 166,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Stoic Crest Shield",
    "lv": 52,
    "req": {
     "s": 41,
     "i": 41
    },
    "ar": 91,
    "es": 26,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Bulwark Tower Shield",
    "lv": 54,
    "req": {
     "s": 77
    },
    "ar": 171,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Dekharan Crest Shield",
    "lv": 54,
    "req": {
     "s": 42,
     "i": 42
    },
    "ar": 94,
    "es": 27,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Polished Targe",
    "lv": 54,
    "req": {
     "s": 42,
     "d": 42
    },
    "ar": 94,
    "ev": 85,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Aureate Targe",
    "lv": 57,
    "req": {
     "s": 45,
     "d": 45
    },
    "ar": 99,
    "ev": 90,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Empyreal Crest Shield",
    "lv": 57,
    "req": {
     "s": 45,
     "i": 45
    },
    "ar": 99,
    "es": 28,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Defiant Tower Shield",
    "lv": 58,
    "req": {
     "s": 82
    },
    "ar": 183,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Noble Tower Shield",
    "lv": 59,
    "req": {
     "s": 83
    },
    "ar": 186,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Quartered Crest Shield",
    "lv": 59,
    "req": {
     "s": 46,
     "i": 46
    },
    "ar": 102,
    "es": 29,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Stone Targe",
    "lv": 59,
    "req": {
     "s": 46,
     "d": 46
    },
    "ar": 102,
    "ev": 93,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Goldworked Tower Shield",
    "lv": 61,
    "req": {
     "s": 86
    },
    "ar": 192,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Avian Targe",
    "lv": 62,
    "req": {
     "s": 48,
     "d": 48
    },
    "ar": 107,
    "ev": 97,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Glowering Crest Shield",
    "lv": 62,
    "req": {
     "s": 48,
     "i": 48
    },
    "ar": 107,
    "es": 30,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Venerable Defender",
    "lv": 62,
    "req": {
     "s": 64,
     "d": 64
    },
    "ar": 107,
    "ev": 97,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "[DNT] Venerable Defender",
    "lv": 62,
    "req": {
     "s": 64,
     "d": 64
    },
    "ar": 107,
    "ev": 97,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Blacksteel Tower Shield",
    "lv": 65,
    "req": {
     "s": 91
    },
    "ar": 203,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Deified Crest Shield",
    "lv": 65,
    "req": {
     "s": 50,
     "i": 50
    },
    "ar": 112,
    "es": 31,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Grand Targe",
    "lv": 65,
    "req": {
     "s": 50,
     "d": 50
    },
    "ar": 112,
    "ev": 102,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Intricate Crest Shield",
    "lv": 65,
    "req": {
     "s": 50,
     "i": 50
    },
    "ar": 112,
    "es": 31,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Mammoth Targe",
    "lv": 65,
    "req": {
     "s": 50,
     "d": 50
    },
    "ar": 112,
    "ev": 102,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Royal Tower Shield",
    "lv": 65,
    "req": {
     "s": 91
    },
    "ar": 203,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Baroque Targe",
    "lv": 70,
    "req": {
     "s": 54,
     "d": 54
    },
    "ar": 123,
    "ev": 112,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Fortress Tower Shield",
    "lv": 70,
    "req": {
     "s": 99
    },
    "ar": 223,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Glacial Fortress",
    "lv": 70,
    "req": {
     "s": 99
    },
    "ar": 223,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Sekheman Crest Shield",
    "lv": 70,
    "req": {
     "s": 54,
     "i": 54
    },
    "ar": 123,
    "es": 34,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Soaring Targe",
    "lv": 75,
    "req": {
     "s": 59,
     "d": 59
    },
    "ar": 134,
    "ev": 122,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Vaal Crest Shield",
    "lv": 75,
    "req": {
     "s": 59,
     "i": 59
    },
    "ar": 134,
    "es": 37,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Vaal Tower Shield",
    "lv": 75,
    "req": {
     "s": 107
    },
    "ar": 244,
    "def": "str",
    "grant": "Shield Block"
   },
   {
    "n": "Blacksteel Crest Shield",
    "lv": 80,
    "req": {
     "s": 63,
     "i": 63
    },
    "ar": 145,
    "es": 40,
    "def": "str_int",
    "grant": "Shield Block"
   },
   {
    "n": "Golden Targe",
    "lv": 80,
    "req": {
     "s": 63,
     "d": 63
    },
    "ar": 145,
    "ev": 132,
    "def": "str_dex",
    "grant": "Shield Block"
   },
   {
    "n": "Tawhoan Tower Shield",
    "lv": 80,
    "req": {
     "s": 115
    },
    "ar": 264,
    "def": "str",
    "grant": "Shield Block"
   }
  ],
  "Buckler": [
   {
    "n": "Leather Buckler",
    "lv": 1,
    "req": {},
    "ev": 10,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Wooden Buckler",
    "lv": 5,
    "req": {
     "d": 10
    },
    "ev": 18,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Plated Buckler",
    "lv": 11,
    "req": {
     "d": 18
    },
    "ev": 31,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Iron Buckler",
    "lv": 16,
    "req": {
     "d": 25
    },
    "ev": 42,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Ridged Buckler",
    "lv": 22,
    "req": {
     "d": 33
    },
    "ev": 55,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Spiked Buckler",
    "lv": 26,
    "req": {
     "d": 38
    },
    "ev": 64,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Ringed Buckler",
    "lv": 33,
    "req": {
     "d": 48
    },
    "ev": 79,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Edged Buckler",
    "lv": 39,
    "req": {
     "d": 56
    },
    "ev": 92,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Laminate Buckler",
    "lv": 45,
    "req": {
     "d": 64
    },
    "ev": 105,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Oak Buckler",
    "lv": 45,
    "req": {
     "d": 64
    },
    "ev": 105,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Painted Buckler",
    "lv": 48,
    "req": {
     "d": 69
    },
    "ev": 111,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Pearl Buckler",
    "lv": 50,
    "req": {
     "d": 71
    },
    "ev": 116,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Coiled Buckler",
    "lv": 51,
    "req": {
     "d": 73
    },
    "ev": 118,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Ornate Buckler",
    "lv": 52,
    "req": {
     "d": 74
    },
    "ev": 120,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Spikeward Buckler",
    "lv": 54,
    "req": {
     "d": 77
    },
    "ev": 124,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Array Buckler",
    "lv": 55,
    "req": {
     "d": 78
    },
    "ev": 126,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Jingling Buckler",
    "lv": 59,
    "req": {
     "d": 83
    },
    "ev": 135,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Bladeguard Buckler",
    "lv": 61,
    "req": {
     "d": 86
    },
    "ev": 139,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Aegis Buckler",
    "lv": 65,
    "req": {
     "d": 91
    },
    "ev": 148,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Gutspike Buckler",
    "lv": 70,
    "req": {
     "d": 99
    },
    "ev": 163,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Ancient Buckler",
    "lv": 75,
    "req": {
     "d": 107
    },
    "ev": 178,
    "def": "dex",
    "grant": "Parry"
   },
   {
    "n": "Desert Buckler",
    "lv": 80,
    "req": {
     "d": 115
    },
    "ev": 192,
    "def": "dex",
    "grant": "Parry"
   }
  ],
  "Focus": [
   {
    "n": "Twig Focus",
    "lv": 1,
    "req": {},
    "es": 12,
    "def": "int"
   },
   {
    "n": "Woven Focus",
    "lv": 6,
    "req": {
     "i": 11
    },
    "es": 15,
    "def": "int"
   },
   {
    "n": "Antler Focus",
    "lv": 10,
    "req": {
     "i": 17
    },
    "es": 18,
    "def": "int"
   },
   {
    "n": "Engraved Focus",
    "lv": 16,
    "req": {
     "i": 25
    },
    "es": 22,
    "def": "int"
   },
   {
    "n": "Tonal Focus",
    "lv": 22,
    "req": {
     "i": 33
    },
    "es": 26,
    "def": "int"
   },
   {
    "n": "Crystal Focus",
    "lv": 26,
    "req": {
     "i": 38
    },
    "es": 29,
    "def": "int"
   },
   {
    "n": "Voodoo Focus",
    "lv": 33,
    "req": {
     "i": 48
    },
    "es": 34,
    "def": "int"
   },
   {
    "n": "Plumed Focus",
    "lv": 36,
    "req": {
     "i": 52
    },
    "es": 36,
    "def": "int"
   },
   {
    "n": "Runed Focus",
    "lv": 45,
    "req": {
     "i": 64
    },
    "es": 42,
    "def": "int"
   },
   {
    "n": "Wreath Focus",
    "lv": 45,
    "req": {
     "i": 64
    },
    "es": 42,
    "def": "int"
   },
   {
    "n": "Staghorn Focus",
    "lv": 48,
    "req": {
     "i": 69
    },
    "es": 45,
    "def": "int"
   },
   {
    "n": "Jingling Focus",
    "lv": 51,
    "req": {
     "i": 73
    },
    "es": 47,
    "def": "int"
   },
   {
    "n": "Whorl Focus",
    "lv": 51,
    "req": {
     "i": 73
    },
    "es": 47,
    "def": "int"
   },
   {
    "n": "Elegant Focus",
    "lv": 52,
    "req": {
     "i": 74
    },
    "es": 47,
    "def": "int"
   },
   {
    "n": "Arrayed Focus",
    "lv": 54,
    "req": {
     "i": 77
    },
    "es": 49,
    "def": "int"
   },
   {
    "n": "Attuned Focus",
    "lv": 57,
    "req": {
     "i": 81
    },
    "es": 51,
    "def": "int"
   },
   {
    "n": "Cultist Focus",
    "lv": 59,
    "req": {
     "i": 83
    },
    "es": 52,
    "def": "int"
   },
   {
    "n": "Hallowed Focus",
    "lv": 61,
    "req": {
     "i": 86
    },
    "es": 57,
    "def": "int"
   },
   {
    "n": "Druidic Focus",
    "lv": 65,
    "req": {
     "i": 91
    },
    "es": 62,
    "def": "int"
   },
   {
    "n": "Magus Focus",
    "lv": 65,
    "req": {
     "i": 91
    },
    "es": 56,
    "def": "int"
   },
   {
    "n": "Leyline Focus",
    "lv": 70,
    "req": {
     "i": 99
    },
    "es": 71,
    "def": "int"
   },
   {
    "n": "Sacred Focus",
    "lv": 75,
    "req": {
     "i": 107
    },
    "es": 81,
    "def": "int"
   },
   {
    "n": "Tasalian Focus",
    "lv": 80,
    "req": {
     "i": 115
    },
    "es": 91,
    "def": "int"
   }
  ],
  "Quiver": [
   {
    "n": "Broadhead Quiver",
    "lv": 1,
    "req": {}
   },
   {
    "n": "Fire Quiver",
    "lv": 8,
    "req": {}
   },
   {
    "n": "Sacral Quiver",
    "lv": 16,
    "req": {}
   },
   {
    "n": "Two-Point Quiver",
    "lv": 24,
    "req": {}
   },
   {
    "n": "Blunt Quiver",
    "lv": 33,
    "req": {}
   },
   {
    "n": "Toxic Quiver",
    "lv": 39,
    "req": {}
   },
   {
    "n": "Serrated Quiver",
    "lv": 44,
    "req": {}
   },
   {
    "n": "Primed Quiver",
    "lv": 51,
    "req": {}
   },
   {
    "n": "Penetrating Quiver",
    "lv": 55,
    "req": {}
   },
   {
    "n": "Volant Quiver",
    "lv": 61,
    "req": {}
   },
   {
    "n": "Visceral Quiver",
    "lv": 65,
    "req": {}
   }
  ]
 },
 "baseClasses": {
  "One Hand Mace": {
   "label": "1H Mace",
   "kind": "martial"
  },
  "Two Hand Mace": {
   "label": "2H Mace",
   "kind": "martial"
  },
  "One Hand Sword": {
   "label": "1H Sword",
   "kind": "martial"
  },
  "Two Hand Sword": {
   "label": "2H Sword",
   "kind": "martial"
  },
  "One Hand Axe": {
   "label": "1H Axe",
   "kind": "martial"
  },
  "Two Hand Axe": {
   "label": "2H Axe",
   "kind": "martial"
  },
  "Spear": {
   "label": "Spear",
   "kind": "martial"
  },
  "Flail": {
   "label": "Flail",
   "kind": "martial"
  },
  "Dagger": {
   "label": "Dagger",
   "kind": "martial"
  },
  "Claw": {
   "label": "Claw",
   "kind": "martial"
  },
  "Warstaff": {
   "label": "Warstaff",
   "kind": "martial"
  },
  "Bow": {
   "label": "Bow",
   "kind": "martial"
  },
  "Crossbow": {
   "label": "Crossbow",
   "kind": "martial"
  },
  "Wand": {
   "label": "Wand",
   "kind": "caster"
  },
  "Sceptre": {
   "label": "Sceptre",
   "kind": "caster"
  },
  "Staff": {
   "label": "Staff",
   "kind": "caster"
  },
  "Focus": {
   "label": "Focus",
   "kind": "caster"
  },
  "Quiver": {
   "label": "Quiver",
   "kind": "martial"
  },
  "Shield": {
   "label": "Shield",
   "kind": "any"
  },
  "Buckler": {
   "label": "Buckler",
   "kind": "any"
  },
  "Body Armour": {
   "label": "Body Armour",
   "kind": "any"
  },
  "Helmet": {
   "label": "Helmet",
   "kind": "any"
  },
  "Gloves": {
   "label": "Gloves",
   "kind": "any"
  },
  "Boots": {
   "label": "Boots",
   "kind": "any"
  }
 },
 "flasks": {
  "life": [
   {
    "n": "Lesser Life Flask",
    "lv": 1,
    "dur": 30,
    "ch": 60,
    "use": 10,
    "rec": 50
   },
   {
    "n": "Medium Life Flask",
    "lv": 4,
    "dur": 50,
    "ch": 65,
    "use": 10,
    "rec": 90
   },
   {
    "n": "Greater Life Flask",
    "lv": 10,
    "dur": 40,
    "ch": 70,
    "use": 10,
    "rec": 150
   },
   {
    "n": "Grand Life Flask",
    "lv": 16,
    "dur": 50,
    "ch": 75,
    "use": 10,
    "rec": 260
   },
   {
    "n": "Giant Life Flask",
    "lv": 23,
    "dur": 40,
    "ch": 75,
    "use": 10,
    "rec": 340
   },
   {
    "n": "Colossal Life Flask",
    "lv": 30,
    "dur": 40,
    "ch": 75,
    "use": 10,
    "rec": 450
   },
   {
    "n": "Gargantuan Life Flask",
    "lv": 40,
    "dur": 50,
    "ch": 75,
    "use": 10,
    "rec": 710
   },
   {
    "n": "Transcendent Life Flask",
    "lv": 50,
    "dur": 40,
    "ch": 75,
    "use": 10,
    "rec": 840
   },
   {
    "n": "Ultimate Life Flask",
    "lv": 60,
    "dur": 30,
    "ch": 75,
    "use": 10,
    "rec": 920
   }
  ],
  "mana": [
   {
    "n": "Lesser Mana Flask",
    "lv": 1,
    "dur": 20,
    "ch": 60,
    "use": 10,
    "rec": 50
   },
   {
    "n": "Medium Mana Flask",
    "lv": 4,
    "dur": 30,
    "ch": 65,
    "use": 10,
    "rec": 70
   },
   {
    "n": "Greater Mana Flask",
    "lv": 10,
    "dur": 25,
    "ch": 70,
    "use": 10,
    "rec": 90
   },
   {
    "n": "Grand Mana Flask",
    "lv": 16,
    "dur": 25,
    "ch": 75,
    "use": 10,
    "rec": 110
   },
   {
    "n": "Giant Mana Flask",
    "lv": 23,
    "dur": 35,
    "ch": 75,
    "use": 10,
    "rec": 165
   },
   {
    "n": "Colossal Mana Flask",
    "lv": 30,
    "dur": 25,
    "ch": 75,
    "use": 10,
    "rec": 165
   },
   {
    "n": "Gargantuan Mana Flask",
    "lv": 40,
    "dur": 20,
    "ch": 75,
    "use": 10,
    "rec": 185
   },
   {
    "n": "Transcendent Mana Flask",
    "lv": 50,
    "dur": 35,
    "ch": 75,
    "use": 10,
    "rec": 285
   },
   {
    "n": "Ultimate Mana Flask",
    "lv": 60,
    "dur": 30,
    "ch": 75,
    "use": 10,
    "rec": 310
   }
  ],
  "charm": [
   {
    "n": "Ruby Charm",
    "lv": 5,
    "dur": 40,
    "ch": 40,
    "use": 20
   },
   {
    "n": "Sapphire Charm",
    "lv": 5,
    "dur": 40,
    "ch": 40,
    "use": 20
   },
   {
    "n": "Topaz Charm",
    "lv": 5,
    "dur": 40,
    "ch": 40,
    "use": 20
   },
   {
    "n": "Stone Charm",
    "lv": 8,
    "dur": 30,
    "ch": 40,
    "use": 20
   },
   {
    "n": "Silver Charm",
    "lv": 10,
    "dur": 30,
    "ch": 40,
    "use": 20
   },
   {
    "n": "Thawing Charm",
    "lv": 12,
    "dur": 30,
    "ch": 40,
    "use": 40
   },
   {
    "n": "Staunching Charm",
    "lv": 18,
    "dur": 30,
    "ch": 40,
    "use": 30
   },
   {
    "n": "Antidote Charm",
    "lv": 24,
    "dur": 30,
    "ch": 40,
    "use": 20
   },
   {
    "n": "Dousing Charm",
    "lv": 32,
    "dur": 30,
    "ch": 40,
    "use": 30
   },
   {
    "n": "Grounding Charm",
    "lv": 32,
    "dur": 30,
    "ch": 40,
    "use": 30
   },
   {
    "n": "Amethyst Charm",
    "lv": 40,
    "dur": 40,
    "ch": 40,
    "use": 30
   },
   {
    "n": "Cleansing Charm",
    "lv": 40,
    "dur": 30,
    "ch": 40,
    "use": 20
   },
   {
    "n": "Golden Charm",
    "lv": 50,
    "dur": 10,
    "ch": 80,
    "use": 80
   }
  ],
  "mods": {
   "FlaskIncreasedChargesAdded": {
    "gen": "suffix",
    "stat": "local_charges_added_+%",
    "on": [
     "life",
     "mana",
     "charm"
    ],
    "tiers": [
     {
      "lv": 1,
      "n": "of the Constant",
      "lo": 23,
      "hi": 30
     },
     {
      "lv": 13,
      "n": "of the Continuous",
      "lo": 31,
      "hi": 38
     },
     {
      "lv": 33,
      "n": "of the Endless",
      "lo": 39,
      "hi": 46
     },
     {
      "lv": 48,
      "n": "of the Bottomless",
      "lo": 47,
      "hi": 54
     },
     {
      "lv": 63,
      "n": "of the Perpetual",
      "lo": 55,
      "hi": 62
     },
     {
      "lv": 82,
      "n": "of the Eternal",
      "lo": 63,
      "hi": 70
     }
    ]
   },
   "FlaskIncreasedMaxCharges": {
    "gen": "suffix",
    "stat": "local_max_charges_+%",
    "on": [
     "life",
     "mana",
     "charm"
    ],
    "tiers": [
     {
      "lv": 1,
      "n": "of the Wide",
      "lo": 23,
      "hi": 30
     },
     {
      "lv": 12,
      "n": "of the Copious",
      "lo": 31,
      "hi": 38
     },
     {
      "lv": 32,
      "n": "of the Plentiful",
      "lo": 39,
      "hi": 46
     },
     {
      "lv": 47,
      "n": "of the Bountiful",
      "lo": 47,
      "hi": 54
     },
     {
      "lv": 62,
      "n": "of the Abundant",
      "lo": 55,
      "hi": 62
     },
     {
      "lv": 81,
      "n": "of the Ample",
      "lo": 63,
      "hi": 70
     }
    ]
   },
   "FlaskChargesUsed": {
    "gen": "suffix",
    "stat": "local_charges_used_+%",
    "on": [
     "life",
     "mana",
     "charm"
    ],
    "tiers": [
     {
      "lv": 1,
      "n": "of the Apprentice",
      "lo": -17,
      "hi": -15
     },
     {
      "lv": 14,
      "n": "of the Practitioner",
      "lo": -20,
      "hi": -18
     },
     {
      "lv": 34,
      "n": "of the Mixologist",
      "lo": -23,
      "hi": -21
     },
     {
      "lv": 49,
      "n": "of the Distiller",
      "lo": -26,
      "hi": -24
     },
     {
      "lv": 64,
      "n": "of the Brewer",
      "lo": -29,
      "hi": -27
     },
     {
      "lv": 83,
      "n": "of the Chemist",
      "lo": -32,
      "hi": -30
     }
    ]
   },
   "FlaskChanceRechargeOnKill": {
    "gen": "suffix",
    "stat": "local_%_chance_to_gain_flask_charge_on_kill",
    "on": [
     "life",
     "mana",
     "charm"
    ],
    "tiers": [
     {
      "lv": 8,
      "n": "of the Medic",
      "lo": 21,
      "hi": 25
     },
     {
      "lv": 26,
      "n": "of the Doctor",
      "lo": 26,
      "hi": 30
     },
     {
      "lv": 45,
      "n": "of the Surgeon",
      "lo": 31,
      "hi": 35
     }
    ]
   },
   "FlaskGainChargePerMinute": {
    "gen": "suffix",
    "stat": "local_flask_gain_X_charges_every_minute",
    "on": [
     "life",
     "mana",
     "charm"
    ],
    "tiers": [
     {
      "lv": 8,
      "n": "of the Foliage",
      "lo": 9,
      "hi": 9
     },
     {
      "lv": 26,
      "n": "of the Verdant",
      "lo": 12,
      "hi": 12
     },
     {
      "lv": 45,
      "n": "of the Sylvan",
      "lo": 15,
      "hi": 15
     }
    ]
   },
   "FlaskIncreasedRecoverySpeed": {
    "gen": "prefix",
    "stat": "local_flask_recovery_speed_+%",
    "on": [
     "life",
     "mana"
    ],
    "tiers": [
     {
      "lv": 1,
      "n": "Dense",
      "lo": 41,
      "hi": 45
     },
     {
      "lv": 15,
      "n": "Undiluted",
      "lo": 46,
      "hi": 50
     },
     {
      "lv": 31,
      "n": "Hearty",
      "lo": 51,
      "hi": 55
     },
     {
      "lv": 46,
      "n": "Viscous",
      "lo": 56,
      "hi": 60
     },
     {
      "lv": 61,
      "n": "Condensed",
      "lo": 61,
      "hi": 65
     },
     {
      "lv": 81,
      "n": "Catalysed",
      "lo": 66,
      "hi": 70
     }
    ]
   },
   "FlaskIncreasedRecoveryAmount": {
    "gen": "prefix",
    "stat": "local_flask_amount_to_recover_+%",
    "on": [
     "life",
     "mana"
    ],
    "tiers": [
     {
      "lv": 1,
      "n": "Opaque",
      "lo": 41,
      "hi": 45
     },
     {
      "lv": 11,
      "n": "Compact",
      "lo": 46,
      "hi": 50
     },
     {
      "lv": 23,
      "n": "Full-bodied",
      "lo": 51,
      "hi": 55
     },
     {
      "lv": 34,
      "n": "Abundant",
      "lo": 56,
      "hi": 60
     },
     {
      "lv": 46,
      "n": "Substantial",
      "lo": 61,
      "hi": 65
     },
     {
      "lv": 56,
      "n": "Concentrated",
      "lo": 66,
      "hi": 70
     },
     {
      "lv": 67,
      "n": "Potent",
      "lo": 71,
      "hi": 75
     },
     {
      "lv": 83,
      "n": "Saturated",
      "lo": 76,
      "hi": 80
     }
    ]
   },
   "FlaskIncreasedRecoveryOnLowLife": {
    "gen": "prefix",
    "stat": "local_flask_amount_to_recover_+%_when_on_low_life",
    "on": [
     "life"
    ],
    "tiers": [
     {
      "lv": 2,
      "n": "Prudent",
      "lo": 51,
      "hi": 60
     },
     {
      "lv": 25,
      "n": "Prepared",
      "lo": 61,
      "hi": 70
     },
     {
      "lv": 44,
      "n": "Wary",
      "lo": 71,
      "hi": 80
     },
     {
      "lv": 63,
      "n": "Careful",
      "lo": 81,
      "hi": 90
     },
     {
      "lv": 82,
      "n": "Cautious",
      "lo": 91,
      "hi": 100
     }
    ]
   },
   "FlaskIncreasedRecoveryOnLowMana": {
    "gen": "prefix",
    "stat": "local_flask_amount_to_recover_+%_when_on_low_mana",
    "on": [
     "mana"
    ],
    "tiers": [
     {
      "lv": 2,
      "n": "Sustained",
      "lo": 51,
      "hi": 60
     },
     {
      "lv": 25,
      "n": "Tenacious",
      "lo": 61,
      "hi": 70
     },
     {
      "lv": 44,
      "n": "Persistent",
      "lo": 71,
      "hi": 80
     },
     {
      "lv": 63,
      "n": "Persevering",
      "lo": 81,
      "hi": 90
     },
     {
      "lv": 82,
      "n": "Prolonged",
      "lo": 91,
      "hi": 100
     }
    ]
   },
   "FlaskExtraLifeCostsMana": {
    "gen": "prefix",
    "stat": "local_flask_life_to_recover_+%",
    "on": [
     "life"
    ],
    "tiers": [
     {
      "lv": 13,
      "n": "Impairing",
      "lo": 61,
      "hi": 68
     },
     {
      "lv": 30,
      "n": "Dizzying",
      "lo": 69,
      "hi": 76
     },
     {
      "lv": 47,
      "n": "Depleting",
      "lo": 77,
      "hi": 84
     },
     {
      "lv": 64,
      "n": "Vitiating",
      "lo": 85,
      "hi": 92
     },
     {
      "lv": 81,
      "n": "Sapping",
      "lo": 93,
      "hi": 100
     }
    ]
   },
   "FlaskExtraManaCostsLife": {
    "gen": "prefix",
    "stat": "local_flask_mana_to_recover_+%",
    "on": [
     "mana"
    ],
    "tiers": [
     {
      "lv": 13,
      "n": "Aged",
      "lo": 61,
      "hi": 68
     },
     {
      "lv": 30,
      "n": "Fermented",
      "lo": 69,
      "hi": 76
     },
     {
      "lv": 47,
      "n": "Congealed",
      "lo": 77,
      "hi": 84
     },
     {
      "lv": 64,
      "n": "Turbid",
      "lo": 85,
      "hi": 92
     },
     {
      "lv": 81,
      "n": "Caustic",
      "lo": 93,
      "hi": 100
     }
    ]
   },
   "FlaskPartialInstantRecovery": {
    "gen": "prefix",
    "stat": "local_flask_recovery_amount_%_to_recover_instantly",
    "on": [
     "life",
     "mana"
    ],
    "tiers": [
     {
      "lv": 3,
      "n": "Simmering",
      "lo": 20,
      "hi": 23
     },
     {
      "lv": 27,
      "n": "Effervescent",
      "lo": 24,
      "hi": 27
     },
     {
      "lv": 46,
      "n": "Bubbling",
      "lo": 28,
      "hi": 30
     }
    ]
   },
   "FlaskFullInstantRecovery": {
    "gen": "prefix",
    "stat": "local_flask_recovers_instantly",
    "on": [
     "life",
     "mana"
    ],
    "tiers": [
     {
      "lv": 42,
      "n": "Seething",
      "lo": 1,
      "hi": 1
     }
    ]
   },
   "FlaskHealsMinions": {
    "gen": "prefix",
    "stat": "local_flask_minion_heal_%",
    "on": [
     "life"
    ],
    "tiers": [
     {
      "lv": 10,
      "n": "Novice's",
      "lo": 51,
      "hi": 56
     },
     {
      "lv": 28,
      "n": "Acolyte's",
      "lo": 57,
      "hi": 62
     },
     {
      "lv": 46,
      "n": "Summoner's",
      "lo": 63,
      "hi": 68
     },
     {
      "lv": 64,
      "n": "Conjurer's",
      "lo": 69,
      "hi": 74
     },
     {
      "lv": 82,
      "n": "Necromancer's",
      "lo": 75,
      "hi": 80
     }
    ]
   },
   "CharmIncreasedDuration": {
    "gen": "prefix",
    "stat": "local_charm_duration_+%",
    "on": [
     "charm"
    ],
    "tiers": [
     {
      "lv": 1,
      "n": "Investigator's",
      "lo": 16,
      "hi": 20
     },
     {
      "lv": 20,
      "n": "Analyst's",
      "lo": 21,
      "hi": 25
     },
     {
      "lv": 42,
      "n": "Examiner's",
      "lo": 26,
      "hi": 30
     },
     {
      "lv": 61,
      "n": "Clinician's",
      "lo": 31,
      "hi": 35
     },
     {
      "lv": 78,
      "n": "Experimenter's",
      "lo": 36,
      "hi": 40
     }
    ]
   },
   "CharmGainLifeOnUse": {
    "gen": "prefix",
    "stat": "charm_recover_X_life_when_used",
    "on": [
     "charm"
    ],
    "tiers": [
     {
      "lv": 1,
      "n": "Herbal",
      "lo": 8,
      "hi": 12
     },
     {
      "lv": 14,
      "n": "Floral",
      "lo": 35,
      "hi": 52
     },
     {
      "lv": 26,
      "n": "Blooming",
      "lo": 63,
      "hi": 92
     },
     {
      "lv": 36,
      "n": "Sprouting",
      "lo": 96,
      "hi": 130
     },
     {
      "lv": 47,
      "n": "Petaled",
      "lo": 134,
      "hi": 180
     },
     {
      "lv": 58,
      "n": "Botanic",
      "lo": 185,
      "hi": 230
     },
     {
      "lv": 67,
      "n": "Natural",
      "lo": 235,
      "hi": 280
     },
     {
      "lv": 76,
      "n": "Evergreen",
      "lo": 285,
      "hi": 350
     }
    ]
   },
   "CharmGainManaOnUse": {
    "gen": "prefix",
    "stat": "charm_recover_X_mana_when_used",
    "on": [
     "charm"
    ],
    "tiers": [
     {
      "lv": 1,
      "n": "Drizzling",
      "lo": 16,
      "hi": 24
     },
     {
      "lv": 14,
      "n": "Soaked",
      "lo": 33,
      "hi": 50
     },
     {
      "lv": 26,
      "n": "Mistbound",
      "lo": 55,
      "hi": 75
     },
     {
      "lv": 36,
      "n": "Tidebound",
      "lo": 80,
      "hi": 110
     },
     {
      "lv": 47,
      "n": "Aqueous",
      "lo": 115,
      "hi": 145
     },
     {
      "lv": 58,
      "n": "Flooded",
      "lo": 150,
      "hi": 180
     },
     {
      "lv": 67,
      "n": "Oceanic",
      "lo": 185,
      "hi": 225
     },
     {
      "lv": 76,
      "n": "Raindancer's",
      "lo": 230,
      "hi": 300
     }
    ]
   },
   "CharmGuardWhileActive": {
    "gen": "prefix",
    "stat": "charm_gain_X_guard_for_duration",
    "on": [
     "charm"
    ],
    "tiers": [
     {
      "lv": 10,
      "n": "Sunny",
      "lo": 44,
      "hi": 66
     },
     {
      "lv": 21,
      "n": "Dawnlit",
      "lo": 85,
      "hi": 128
     },
     {
      "lv": 36,
      "n": "Bright",
      "lo": 148,
      "hi": 200
     },
     {
      "lv": 48,
      "n": "Vibrant",
      "lo": 205,
      "hi": 260
     },
     {
      "lv": 60,
      "n": "Lustrous",
      "lo": 265,
      "hi": 350
     },
     {
      "lv": 75,
      "n": "Sunburst",
      "lo": 355,
      "hi": 500
     }
    ]
   }
  }
 },
 "summary": [
  "Boots",
  "Life",
  "Res",
  "+Skills",
  "Weapon",
  "Spirit",
  "Life flask",
  "Charm"
 ],
 "craft": "Transmutation and Augmentation on every piece you will wear; Regal only with two good mods.",
 "zoneNotes": {},
 "rules": [
  "Drop ilvl = area level. An affix only rolls if the ilvl is at least the tier's level.",
  "Stay below the zone level: drops follow the zone ilvl, not your level.",
  "No link sockets in PoE 2: the skill scales by gem level (Uncut Skill Gem) and supports. Look at boots (speed), any rare with life + res and the charm slots.",
  "Runes and Soul Cores go into martial weapon/armour sockets: cheap resistance and life in the campaign."
 ]
};
if (window.ITEMS_NOTES) Object.assign(window.ITEMS.zoneNotes, window.ITEMS_NOTES);
