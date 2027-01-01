// Checkpoints do exemplo do XTheFarmerX. Não simulam pesos, remoções ou tentativas médias.
export const phases = [
  { key: 'base', at: 302, coins: ["Blacksmith's Whetstone", "Vaal Blacksmith's Infuser", "Artificer's Orb"] },
  { key: 'flat', at: 412, coins: ['Perfect Orb of Transmutation', 'Divine Orb'] },
  { key: 'fracture', at: 523, coins: ['Perfect Regal Orb', 'Perfect Exalted Orb', "Hinekora's Lock", 'Fracturing Orb'] },
  { key: 'pct', at: 622, coins: ['Greater Chaos Orb'] },
  { key: 'hybrid', at: 1076, coins: ['Omen of Whittling', 'Greater Chaos Orb', 'Perfect Chaos Orb'] },
  { key: 'suffix', at: 1432, coins: ['Perfect Exalted Orb', 'Omen of Whittling', 'Perfect Chaos Orb'] },
  { key: 'magnitude', at: 1563, coins: ["Serle's Triumph", "Thrud's Might", 'Omen of Whittling', 'Perfect Chaos Orb'] },
  { key: 'melee', at: 2337, coins: ['Ancient Jawbone', 'Omen of Light', 'Orb of Annulment'] },
  { key: 'finish', at: 2513, coins: ['Divine Orb'] },
];

export function checkSword(s, text) {
  const done = {
    base: s.level >= 82 && s.quality >= 30 && s.sockets >= 3,
    flat: s.flat === true, fracture: s.fractured === true, pct: s.pct === true,
    hybrid: s.hybrid === true, suffix: s.speed === true && s.rage === true,
    magnitude: s.magnitude === true, melee: s.melee === 5,
  };
  const next = phases.findIndex(x => !done[x.key]);
  let stop = null;
  if (!s.sword || /^Unidentified\s*$/im.test(text)) stop = 'type';
  else if (s.sealed) stop = 'sealed';
  else if (s.level == null || s.level < 82) stop = 'level';
  else if (/fractured/i.test(text) && (!s.fractured || !s.flat)) stop = 'wrongFracture';
  else if (next === 7 && (s.affixes == null || s.affixes >= 7 || s.desecrated)) stop = 'slot';
  else if (next === 3 && (/increased Physical Damage/im.test(text) || s.affixes == null)) stop = 'unknown';
  else if (s.fractured && (s.pct !== true || s.hybrid !== true) && (s.pct || s.hybrid || s.rage || s.speed || s.magnitude || s.melee === 5))
    stop = 'protect';
  else if (s.fractured && s.magnitude && (!s.rage || !s.speed)) stop = 'protect';
  else if (next === 2 && (!/^Rarity:\s*Rare\s*$/im.test(text) || (s.affixes ?? 0) < 4 || s.desecrated)) stop = 'four';
  return { done, next, stop };
}

// O preço registrado é congelado para que a cotação de amanhã não reescreva a sessão.
export function expense(rows, budget) {
  const spent = rows.reduce((sum, r) => sum + r.qty * r.unit, 0);
  return { spent, left: budget > 0 ? budget - spent : null };
}
