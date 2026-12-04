/* Gerado por tools/items.py em 2026-12-02 do RePoE PoE 2 (mods + base_items).
 * thresholds: a partir de que nível de área cada tier pode rolar (afixo) ou cair (base). Afixos de corrupção e
 * essência ficam fora. Regra do PoE 2: ilvl do drop = nível da área; o afixo só rola se ilvl >= nível do tier.
 * summary: categorias do cartão 'melhor possível aqui'. zoneNotes: notas por id de área (editar à mão em
 * renderer/data/items-notes.js, que este arquivo lê se existir). */
window.ITEMS = {
 "thresholds": [
  {
   "lv": 5,
   "cat": "+Skills",
   "t": "+1: melee (amuleto, luva), minion (amuleto, elmo), projétil (amuleto, aljava), spell (amuleto, foco; nível 10)"
  },
  {
   "lv": 41,
   "cat": "+Skills",
   "t": "+2: melee (amuleto, luva), minion (amuleto, elmo), projétil (amuleto), spell (amuleto, foco)"
  },
  {
   "lv": 75,
   "cat": "+Skills",
   "t": "+3: melee (amuleto), minion (amuleto), projétil (amuleto), spell (amuleto)"
  },
  {
   "lv": 1,
   "cat": "Arma",
   "t": "Heavy: +40-49% dano físico"
  },
  {
   "lv": 8,
   "cat": "Arma",
   "t": "Serrated: +50-64% dano físico"
  },
  {
   "lv": 16,
   "cat": "Arma",
   "t": "Wicked: +65-84% dano físico"
  },
  {
   "lv": 33,
   "cat": "Arma",
   "t": "Vicious: +85-109% dano físico"
  },
  {
   "lv": 46,
   "cat": "Arma",
   "t": "Bloodthirsty: +110-134% dano físico"
  },
  {
   "lv": 60,
   "cat": "Arma",
   "t": "Cruel: +135-154% dano físico"
  },
  {
   "lv": 75,
   "cat": "Arma",
   "t": "Tyrannical: +155-169% dano físico"
  },
  {
   "lv": 82,
   "cat": "Arma",
   "t": "Merciless: +170-179% dano físico"
  },
  {
   "lv": 2,
   "cat": "Arma +skills",
   "t": "cetro +1 minion"
  },
  {
   "lv": 5,
   "cat": "Arma +skills",
   "t": "cajado +2 spell, varinha +1 spell"
  },
  {
   "lv": 18,
   "cat": "Arma +skills",
   "t": "1 mão +1 melee, 2 mãos +2 melee, arco +1 projétil, besta +2 projétil, lança +1 melee, lança +1 projétil"
  },
  {
   "lv": 25,
   "cat": "Arma +skills",
   "t": "cajado +3 spell, cetro +2 minion, varinha +2 spell"
  },
  {
   "lv": 36,
   "cat": "Arma +skills",
   "t": "1 mão +2 melee, 2 mãos +3 melee, arco +2 projétil, besta +3 projétil, lança +2 melee, lança +2 projétil"
  },
  {
   "lv": 55,
   "cat": "Arma +skills",
   "t": "1 mão +3 melee, 2 mãos +4 melee, arco +3 projétil, besta +4 projétil, cajado +4 spell, cetro +3 minion, lança +3 melee, lança +3 projétil, varinha +3 spell"
  },
  {
   "lv": 78,
   "cat": "Arma +skills",
   "t": "cajado +5 spell, cetro +4 minion, varinha +4 spell"
  },
  {
   "lv": 81,
   "cat": "Arma +skills",
   "t": "1 mão +4 melee, 2 mãos +5 melee, arco +4 projétil, besta +5 projétil, lança +4 melee, lança +4 projétil"
  },
  {
   "lv": 1,
   "cat": "Bota",
   "t": "Runner's: +10% velocidade"
  },
  {
   "lv": 16,
   "cat": "Bota",
   "t": "Sprinter's: +15% velocidade"
  },
  {
   "lv": 33,
   "cat": "Bota",
   "t": "Stallion's: +20% velocidade"
  },
  {
   "lv": 46,
   "cat": "Bota",
   "t": "Gazelle's: +25% velocidade"
  },
  {
   "lv": 65,
   "cat": "Bota",
   "t": "Cheetah's: +30% velocidade"
  },
  {
   "lv": 82,
   "cat": "Bota",
   "t": "Hellion's: +35% velocidade"
  },
  {
   "lv": 16,
   "cat": "Caos",
   "t": "+4-7% res de caos"
  },
  {
   "lv": 30,
   "cat": "Caos",
   "t": "+8-11% res de caos"
  },
  {
   "lv": 44,
   "cat": "Caos",
   "t": "+12-15% res de caos"
  },
  {
   "lv": 56,
   "cat": "Caos",
   "t": "+16-19% res de caos"
  },
  {
   "lv": 68,
   "cat": "Caos",
   "t": "+20-23% res de caos"
  },
  {
   "lv": 81,
   "cat": "Caos",
   "t": "+24-27% res de caos"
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
   "cat": "Crítico",
   "t": "+10-14% chance de crítico (elmo, amuleto)"
  },
  {
   "lv": 20,
   "cat": "Crítico",
   "t": "+15-19% chance de crítico (elmo, amuleto)"
  },
  {
   "lv": 30,
   "cat": "Crítico",
   "t": "+20-24% chance de crítico (elmo, amuleto)"
  },
  {
   "lv": 44,
   "cat": "Crítico",
   "t": "+25-29% chance de crítico (elmo, amuleto)"
  },
  {
   "lv": 58,
   "cat": "Crítico",
   "t": "+30-34% chance de crítico (elmo, amuleto)"
  },
  {
   "lv": 1,
   "cat": "Luva",
   "t": "+5-7% velocidade de ataque"
  },
  {
   "lv": 22,
   "cat": "Luva",
   "t": "+8-10% velocidade de ataque"
  },
  {
   "lv": 37,
   "cat": "Luva",
   "t": "+11-13% velocidade de ataque"
  },
  {
   "lv": 60,
   "cat": "Luva",
   "t": "+14-16% velocidade de ataque"
  },
  {
   "lv": 1,
   "cat": "Res",
   "t": "+6-10% res (fogo/gelo/raio)"
  },
  {
   "lv": 12,
   "cat": "Res",
   "t": "+11-15% res (fogo/gelo/raio)"
  },
  {
   "lv": 24,
   "cat": "Res",
   "t": "+16-20% res (fogo/gelo/raio)"
  },
  {
   "lv": 36,
   "cat": "Res",
   "t": "+21-25% res (fogo/gelo/raio)"
  },
  {
   "lv": 48,
   "cat": "Res",
   "t": "+26-30% res (fogo/gelo/raio)"
  },
  {
   "lv": 60,
   "cat": "Res",
   "t": "+31-35% res (fogo/gelo/raio)"
  },
  {
   "lv": 71,
   "cat": "Res",
   "t": "+36-40% res (fogo/gelo/raio)"
  },
  {
   "lv": 82,
   "cat": "Res",
   "t": "+41-45% res (fogo/gelo/raio)"
  },
  {
   "lv": 16,
   "cat": "Spirit",
   "t": "Lady's: +30-33 spirit (amuleto)"
  },
  {
   "lv": 25,
   "cat": "Spirit",
   "t": "Baronness': +34-37 spirit (amuleto)"
  },
  {
   "lv": 33,
   "cat": "Spirit",
   "t": "Viscountess': +38-42 spirit (amuleto)"
  },
  {
   "lv": 46,
   "cat": "Spirit",
   "t": "Marchioness': +43-46 spirit (amuleto)"
  },
  {
   "lv": 54,
   "cat": "Spirit",
   "t": "Countess': +47-50 spirit (amuleto)"
  },
  {
   "lv": 12,
   "cat": "Todas res",
   "t": "+3-5% todas res"
  },
  {
   "lv": 26,
   "cat": "Todas res",
   "t": "+6-8% todas res"
  },
  {
   "lv": 40,
   "cat": "Todas res",
   "t": "+9-11% todas res"
  },
  {
   "lv": 54,
   "cat": "Todas res",
   "t": "+12-14% todas res"
  },
  {
   "lv": 68,
   "cat": "Todas res",
   "t": "+15-16% todas res"
  },
  {
   "lv": 1,
   "cat": "Vida",
   "t": "Hale: +10-19 vida"
  },
  {
   "lv": 6,
   "cat": "Vida",
   "t": "Healthy: +20-29 vida"
  },
  {
   "lv": 16,
   "cat": "Vida",
   "t": "Sanguine: +30-39 vida"
  },
  {
   "lv": 24,
   "cat": "Vida",
   "t": "Stalwart: +40-59 vida"
  },
  {
   "lv": 33,
   "cat": "Vida",
   "t": "Stout: +60-69 vida"
  },
  {
   "lv": 38,
   "cat": "Vida",
   "t": "Robust: +70-84 vida"
  },
  {
   "lv": 46,
   "cat": "Vida",
   "t": "Rotund: +85-99 vida"
  },
  {
   "lv": 54,
   "cat": "Vida",
   "t": "Virile: +100-119 vida"
  },
  {
   "lv": 60,
   "cat": "Vida",
   "t": "Athlete's: +120-149 vida"
  },
  {
   "lv": 65,
   "cat": "Vida",
   "t": "Fecund: +150-174 vida"
  },
  {
   "lv": 70,
   "cat": "Vida",
   "t": "Vigorous: +175-189 vida"
  },
  {
   "lv": 75,
   "cat": "Vida",
   "t": "Rapturous: +190-199 vida"
  },
  {
   "lv": 80,
   "cat": "Vida",
   "t": "Prime: +200-214 vida"
  },
  {
   "lv": 1,
   "cat": "Vida flask",
   "t": "Lesser Life Flask"
  },
  {
   "lv": 4,
   "cat": "Vida flask",
   "t": "Medium Life Flask"
  },
  {
   "lv": 10,
   "cat": "Vida flask",
   "t": "Greater Life Flask"
  },
  {
   "lv": 16,
   "cat": "Vida flask",
   "t": "Grand Life Flask"
  },
  {
   "lv": 23,
   "cat": "Vida flask",
   "t": "Giant Life Flask"
  },
  {
   "lv": 30,
   "cat": "Vida flask",
   "t": "Colossal Life Flask"
  },
  {
   "lv": 40,
   "cat": "Vida flask",
   "t": "Gargantuan Life Flask"
  },
  {
   "lv": 50,
   "cat": "Vida flask",
   "t": "Transcendent Life Flask"
  },
  {
   "lv": 60,
   "cat": "Vida flask",
   "t": "Ultimate Life Flask"
  }
 ],
 "summary": [
  "Bota",
  "Vida",
  "Res",
  "+Skills",
  "Arma",
  "Spirit",
  "Vida flask",
  "Charm"
 ],
 "craft": "Transmutation e Augmentation em toda peça que for usar; Regal só com dois mods bons.",
 "zoneNotes": {},
 "rules": [
  "ilvl do drop = nível da área. Um afixo só rola se o ilvl for maior ou igual ao nível do tier dele.",
  "Fique abaixo do nível da zona: os drops seguem o ilvl da zona, não o seu nível.",
  "Sem sockets de link no PoE 2: a skill escala por nível de gema (Uncut Skill Gem) e supports. Olhe bota (velocidade), qualquer raro com vida + res e os slots de charm.",
  "Runas e Soul Cores entram nos sockets de arma/armadura martial: resistência e vida baratas na campanha."
 ]
};
if (window.ITEMS_NOTES) Object.assign(window.ITEMS.zoneNotes, window.ITEMS_NOTES);
