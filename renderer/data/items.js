/* O que pode cair em cada zona, pelo nível de item (ilvl).
 * Regra do PoE 1: o ilvl de um drop = nível do monstro (zona). Monstro mágico +1, raro +2 (e o mod só rola se ilvl >= nível do tier).
 * Valores de tier da poewiki (aproximados onde indicado). Use para saber o que vale a pena olhar no chão em cada ato.
 */
window.ITEMS = {
  thresholds: [
    // botas: velocidade de movimento
    { lv: 1,  cat: "Bota",   t: "Runner's: +10% velocidade" },
    { lv: 15, cat: "Bota",   t: "Sprinter's: +15% velocidade" },
    { lv: 30, cat: "Bota",   t: "Stallion's: +20% velocidade" },
    { lv: 40, cat: "Bota",   t: "Gazelle's: +25% velocidade" },
    { lv: 55, cat: "Bota",   t: "Cheetah's: +30% velocidade" },
    // sockets máximos por ilvl
    { lv: 2,  cat: "Sockets", t: "até 3 sockets" },
    { lv: 25, cat: "Sockets", t: "até 4 sockets (4-link em peito/2H, elmo, luva, bota)" },
    { lv: 35, cat: "Sockets", t: "até 5 sockets (peito/2H)" },
    { lv: 50, cat: "Sockets", t: "até 6 sockets (peito/2H)" },
    // vida (prefixo)
    { lv: 5,  cat: "Vida", t: "+10-19 vida" },
    { lv: 11, cat: "Vida", t: "+20-29 vida" },
    { lv: 18, cat: "Vida", t: "+30-39 vida" },
    { lv: 24, cat: "Vida", t: "+40-49 vida" },
    { lv: 30, cat: "Vida", t: "+50-59 vida" },
    { lv: 36, cat: "Vida", t: "+60-69 vida" },
    { lv: 44, cat: "Vida", t: "+70-79 vida" },
    { lv: 54, cat: "Vida", t: "+80-89 vida" },
    { lv: 64, cat: "Vida", t: "+90-99 vida" },
    // resistência elemental (sufixo, uma por mod)
    { lv: 1,  cat: "Res", t: "+6-11% res (fogo/gelo/raio)" },
    { lv: 12, cat: "Res", t: "+12-17% res" },
    { lv: 24, cat: "Res", t: "+18-23% res" },
    { lv: 36, cat: "Res", t: "+24-29% res" },
    { lv: 48, cat: "Res", t: "+30-35% res" },
    { lv: 60, cat: "Res", t: "+36-41% res" },
    // todas as resistências
    { lv: 12, cat: "Todas res", t: "+3-5% todas res" },
    { lv: 24, cat: "Todas res", t: "+6-8% todas res" },
    { lv: 36, cat: "Todas res", t: "+9-11% todas res" },
    { lv: 48, cat: "Todas res", t: "+12-14% todas res" },
    { lv: 60, cat: "Todas res", t: "+15-16% todas res" },
    // res de caos
    { lv: 16, cat: "Caos", t: "+5-10% res de caos" },
    { lv: 30, cat: "Caos", t: "+11-15% res de caos" },
    { lv: 44, cat: "Caos", t: "+16-20% res de caos" },
    { lv: 56, cat: "Caos", t: "+21-25% res de caos" },
    // flasks utilitárias (nível de drop)
    { lv: 4,  cat: "Flask", t: "Quicksilver Flask" },
    { lv: 8,  cat: "Flask", t: "Bismuth Flask" },
    { lv: 14, cat: "Flask", t: "Stibnite Flask (blind)" },
    { lv: 18, cat: "Flask", t: "Ruby / Sapphire / Topaz Flask" },
    { lv: 22, cat: "Flask", t: "Silver Flask (onslaught)" },
    { lv: 27, cat: "Flask", t: "Granite, Jade, Quartz, Aquamarine, Diamond Flask" },
    { lv: 35, cat: "Flask", t: "Amethyst, Sulphur Flask" },
    { lv: 40, cat: "Flask", t: "Basalt Flask" },
    // flasks de vida
    { lv: 3,  cat: "Vida flask", t: "Medium Life Flask" },
    { lv: 6,  cat: "Vida flask", t: "Large Life Flask" },
    { lv: 12, cat: "Vida flask", t: "Greater Life Flask" },
    { lv: 18, cat: "Vida flask", t: "Grand Life Flask" },
    { lv: 24, cat: "Vida flask", t: "Giant Life Flask" },
    { lv: 30, cat: "Vida flask", t: "Colossal Life Flask" },
    { lv: 36, cat: "Vida flask", t: "Sacred Life Flask" },
    { lv: 42, cat: "Vida flask", t: "Hallowed Life Flask" },
    { lv: 50, cat: "Vida flask", t: "Sanctified Life Flask" },
    { lv: 60, cat: "Vida flask", t: "Divine Life Flask" },
    { lv: 65, cat: "Vida flask", t: "Eternal Life Flask" }
  ],
  // categorias resumidas no cartão ("melhor possível aqui")
  summary: ["Bota", "Sockets", "Vida", "Res", "Flask"],
  // notas por zona: cartas de adivinhação e drops de campanha que valem farm
  zoneNotes: {
    "2_9_1": ["Carta Humility (9 = Tabula Rasa, peito 6-link): o farm clássico de league start fica aqui, no Blood Aqueduct."],
    "1_1_2a": ["Hailrake dropa itens mágicos extras: olhe as botas."],
    "1_1_7_2": ["Chemist's Strongbox desta zona costuma dar Quicksilver."],
    "1_2_14_2": ["Banco de craft do Ato 2 (Vaal). Movement Speed vem no banco de Sarn (Ato 3)."],
    "1_3_1": ["Banco: Movement Speed. Craft +velocidade em botas que não tenham sufixo de velocidade."],
    "1_4_3_1": ["Banco: cor de sockets (Chromatic). Resolve link de cor errada sem gastar Chromatic na sorte."],
    "1_4_4_3": ["Banco: links (2 a 4). Com 4 sockets no peito, faça o 4-link aqui."],
    "1_4_5_2": ["Banco: número de sockets (2 a 4)."],
    "2_6_7_1": ["Banco: duas resistências numa linha só (Rank 1). Bom para fechar res antes do Ato 7."]
  },
  rules: [
    "ilvl do drop = nível da zona (mágico +1, raro +2). Um mod só rola se o ilvl for maior ou igual ao nível do tier.",
    "Fique 3-4 níveis abaixo da zona: os drops continuam no ilvl da zona, não do seu nível.",
    "Em run normal/league start: olhe bota (velocidade), peito com 4 sockets/links e qualquer raro com vida + res. O resto é chão."
  ]
};
