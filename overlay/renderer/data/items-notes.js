/* Notas de itens por zona (id de área do Client.txt), editadas à mão: drops e farms que valem a pena na campanha.
 * Lido por items.js (gerado), que as copia para ITEMS.zoneNotes. Cada nota é texto ou {t, for}: `for` diz para que
 * build ela vale (martial = armas de ataque, caster = varinha/cetro/cajado/foco, ou uma classe de item do RePoE como
 * "Bow"); gear-lib.js esconde a nota quando a build seguida não é desse tipo e destaca quando é. Sem `for` vale
 * para todos. Fontes: rota (route.js, Maxroll/GuyThatDies 2026-11) e poe2db; [VERIFY no jogo] onde marcado. */
window.ITEMS_NOTES = {
  G1_1: [{ t: 'Zombie weapon near the start: the first white weapon of your weapon class (swap if it is the right family).', for: 'any' }],
  G1_5: [
    { t: 'Refined Arms chests: each chest guarantees one martial weapon of each type (open all of them; this is the Act 1 weapon swap for attack builds).', for: 'martial' },
    { t: 'Refined Arms chests only give martial weapons: not worth the detour for a caster; the weapon comes from Una (wand, sceptre, staff).', for: 'caster' }
  ],
  G1_7: [{ t: 'Ancient Ruins (sarcophagus on the far edge): guaranteed Iron Ring or Lazuli Ring.', for: 'any' }],
  G1_town: [{ t: 'Renly sells weapons and armour (attack); Una sells wands, sceptres, foci, rings and flasks (caster). Boots with movement speed first.', for: 'any' }],
  G2_4_2: [{ t: 'Abandoned Shrine: Rare Chest with a guaranteed Magic Amulet (ambush).', for: 'any' }],
  G2_town: [{ t: 'After Act 2 the vendors stock level 30 items: 20% MS boots, Colossal Flasks, Solar Amulets.', for: 'any' }],
  G3_2_1: [{ t: 'Troubled Camp: Sebastian Carroway sells weapons; chest with rare boots (chance of movement speed).', for: 'any' }]
};
