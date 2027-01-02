// English stash filters. Keep each requirement on one line. Only catalog text and
// validated numbers reach the regex, never the player's clipboard.
import { BARYA_BASES, RELIC_BASES, RELIC_MODS, relicPatterns } from './sekhemas-trade.js';

export const LIMIT = 250;

const jewels = {
  rage: ['# to Maximum Rage', 1, 4],
  gain: ['Gain # Rage on Melee Hit', 1, 1],
  crit: ['#% increased Critical Damage Bonus', 1, 40],
  melee: ['#% increased Melee Damage', 1, 30],
  prefix: ['#% increased Effect of Prefixes', 1, 100],
  hits: ['#% increased Damage with Hits against Rare and Unique Enemies', 1, 40],
  attack: ['#% increased Attack Speed', 1, 10],
  projectile: ['#% increased Projectile Damage', 1, 30],
  speed: ['#% increased Movement Speed', 1, 5],
  staff: ['#% increased Damage with Quarterstaves', 1, 30],
  spell: ['#% increased Spell Damage', 1, 30],
  cast: ['#% increased Cast Speed', 1, 10],
  shield: ['#% increased maximum Energy Shield', 1, 40],
  mana: ['#% of Damage is taken from Mana before Life', 1, 15],
  minions: ['Minions deal #% increased Damage', 1, 30],
  minionSpeed: ['Minions have #% increased Attack and Cast Speed', 1, 10],
  large: ['Upgrades Radius to Large', 1, 1],
  medium: ['Upgrades Radius to Medium', 1, 1],
  notable: ['#% increased Effect of Notable Passive Skills in Radius', 1, 24],
  small: ['#% increased Effect of Small Passive Skills in Radius', 1, 24],
};
const timeLost = ['Time-Lost Ruby', 'Time-Lost Emerald', 'Time-Lost Sapphire'];

function jewel(base, pt, en, values) {
  const bases = base === 'Time-Lost' ? timeLost : [base];
  return { pt, en, base, bases, icon: bases[0], values, category: 'jewels' };
}
function relic(base, icon, pt, en, values) {
  const bases = RELIC_MODS.find(m => m.bases.includes(base)).bases;
  return { pt, en, base, bases, icon, values, category: 'relics' };
}
function barya(field, low, high) {
  const label = field + ' ' + (low === high ? low : low + '–' + high);
  return { pt: label, en: label, field, low, high, bases: BARYA_BASES, icon: 'barya', category: 'barya' };
}
function screen(category, icon, values) {
  return { category, icon, values, screen: true, pt: 'Triagem rápida', en: 'Quick scan',
    bases: category === 'jewels' ? ['Ruby', 'Emerald', 'Sapphire'] : RELIC_BASES };
}

export const presets = {
  jewels: [
    screen('jewels', 'Emerald', { rage: 2, hits: 15, minions: 10 }),
    jewel('Ruby', 'Fúria e crítico', 'Rage and critical damage', { rage: 2, crit: 16 }),
    jewel('Ruby', 'Fúria por acerto', 'Rage on hit', { rage: 2, gain: 1 }),
    jewel('Ruby', 'Fúria e prefixos', 'Rage and prefixes', { rage: 2, prefix: 40 }),
    jewel('Ruby', 'Corpo a corpo e crítico', 'Melee and critical damage', { melee: 10, crit: 16 }),
    jewel('Emerald', 'Raros e únicos', 'Rare and unique enemies', { hits: 15, attack: 4 }),
    jewel('Emerald', 'Projéteis e movimento', 'Projectiles and movement', { projectile: 10, speed: 2 }),
    jewel('Emerald', 'Cajado e ataque', 'Quarterstaff and attack speed', { staff: 10, attack: 4 }),
    jewel('Sapphire', 'Magia e conjuração', 'Spell damage and cast speed', { spell: 10, cast: 4 }),
    jewel('Sapphire', 'Escudo e mana', 'Energy shield and mana', { shield: 16, mana: 6 }),
    jewel('Sapphire', 'Dano e velocidade de lacaios', 'Minion damage and speed', { minions: 10, minionSpeed: 4 }),
    jewel('Time-Lost', 'Raio grande e notáveis', 'Large radius and notables', { large: 1, notable: 16 }),
    jewel('Time-Lost', 'Raio médio e passivas pequenas', 'Medium radius and small passives', { medium: 1, small: 16 }),
  ],
  relics: [
    screen('relics', 'all-seeing-eye', { relics: 16, merchant: 1, rooms: 3 }),
    relic('Seal Relic', 'enchanted-urn', 'Drop de relíquias', 'Relic drops', { speed: 7, relics: 16 }),
    relic('Seal Relic', 'gold-key-only', 'Drop de chaves', 'Key drops', { speed: 7, keys: 21 }),
    relic('Seal Relic', 'imperial-seal', 'Honra e resistência', 'Honour and resistance', { honour: 25, resistance: 20 }),
    relic('Amphora Relic', 'merchant', 'Mercador e desconto', 'Merchant and discount', { merchant: 1, discount: 8 }),
    relic('Amphora Relic', 'all-seeing-eye', 'Chefes e visão da rota', 'Bosses and room visibility', { bossTaken: 21, rooms: 2 }),
    relic('Amphora Relic', 'sacred-mirror', 'Reserva de honra', 'Honour reserve', { honour: 36, resistance: 36 }),
    relic('Coffer Relic', 'gold-key', 'Chave extra e mapa', 'Extra key and map', { extraKey: 13, rooms: 4 }),
    relic('Coffer Relic', 'hare-foot', 'Chaves e aflições', 'Key upgrades and afflictions', { upgrade: 7, avoid: 12 }),
  ],
  barya: [barya('Item Level', 84, 89), barya('Item Level', 84, 84), barya('Item Level', 83, 89),
    barya('Area Level', 80, 80), barya('Area Level', 75, 80)],
};

export function optionsFor(preset, index) {
  const key = Object.keys(preset.values)[index];
  if (preset.category === 'relics') {
    if (preset.screen) {
      const m = RELIC_MODS.find(m => m.id === key && m.max >= preset.values[key]);
      return [{ ...m, text: relicPatterns[key] }];
    }
    return RELIC_MODS.filter(m => m.bases.includes(preset.base) && m.side === (index ? 'Suffix' : 'Prefix'))
      .map(m => ({ ...m, text: relicPatterns[m.id] }));
  }
  // Only offer the same slot on the same jewel base. Keep radius pairs intact.
  const group = preset.screen || preset.base === 'Time-Lost' ? [preset] : presets.jewels.filter(p => p.base === preset.base);
  const ids = new Set(group.map(p => Object.keys(p.values)[index]));
  return [...ids].map(id => {
    const [text, min, max] = jewels[id];
    return { id, text, min, max, step: 1 };
  });
}

export function setup(preset) {
  const mods = Object.entries(preset.values || {}).map(([id, value], i) => ({
    ...optionsFor(preset, i).find(m => m.id === id), value, enabled: true,
  }));
  return { preset, mods, base: preset.bases.length === 1 ? preset.bases[0] : '', any: !!preset.screen,
    field: preset.field, low: preset.low, high: preset.high };
}

// Compact closed ranges for levels. Rolls use a lower bound so enhanced
// affixes (e.g. +3 to Maximum Rage) survive even above their natural tier.
const span = (a, b) => a === b ? String(a) : '[' + a + '-' + b + ']';
const either = terms => terms.length === 1 ? terms[0] : '(' + terms.join('|') + ')';
export function range(low, high) {
  if (![low, high].every(Number.isInteger) || low < 1 || high > 100 || high < low) throw new RangeError('level');
  const terms = [];
  for (let n = low; n <= high; ) {
    const end = Math.min(high, n + 9 - n % 10);
    terms.push((n < 10 ? '' : Math.floor(n / 10)) + span(n % 10, end % 10));
    n = end + 1;
  }
  // "Item Level: 8" by itself also matches 80–89.
  return either(terms) + (low <= 10 ? '$' : '');
}
function atLeast(n) {
  const d = String(n);
  const terms = [d.slice(0, -1) + span(n % 10, 9)];
  for (let i = d.length - 2; i >= 0; i--) {
    if (d[i] !== '9') terms.push(d.slice(0, i) + span(Number(d[i]) + 1, 9) + '\\d'.repeat(d.length - i - 1));
  }
  terms.push('[1-9]' + '\\d'.repeat(d.length) + '+');
  return either(terms);
}

export function describe(m) {
  if (m.id === 'rooms' && m.value > 1) return m.value + ' additional Rooms are revealed on the Trial Map';
  const plus = ['resistance', 'maxResistance', 'rage'].includes(m.id) ? '+' : '';
  return plus + m.text.replace('#', Number.isFinite(m.value) ? m.value : '#');
}
function modPattern(m) {
  const v = m.value;
  if (!Number.isFinite(v) || v < m.min || v > m.max || !Number.isInteger(v * (m.step === 1 ? 1 : 10)))
    throw new RangeError('mod');
  if (m.id === 'rooms') return (v === 1 ? '(an|[2-9])' : span(v, 9)) + ' additional room';
  const amount = m.id === 'roll' ? '0[.]' + span(v * 10, 9) : atLeast(v);
  // The leading anchor keeps personal mods separate from "Minions have …".
  const start = m.text.startsWith('#') ? '^[+]?' : '^';
  const pattern = m.text.toLowerCase().replace('#', amount).replaceAll(',', ',?');
  // Don't include the conditional projectile damage roll on Emeralds.
  return start + pattern + (m.id === 'projectile' ? '$' : '');
}

export function compile(state) {
  const { preset, base, mods, field, low, high } = state;
  if (base && !preset.bases.includes(base)) throw new RangeError('base');
  const terms = [];
  if (preset.category === 'barya') {
    if (!['Item Level', 'Area Level'].includes(field)) throw new RangeError('field');
    if (!state.levelOnly) terms.push((base || 'barya').toLowerCase());
    terms.push(field.toLowerCase() + ': ' + range(low, high));
  } else {
    if (base) terms.push(base.toLowerCase());
    else if (preset.category === 'relics') terms.push(either(preset.bases.map(s => s.split(' ')[0].toLowerCase())) + ' relic');
    else if (preset.screen) terms.push(either(preset.bases.map(b => b.toLowerCase())));
    else terms.push('time-lost');
    if (preset.category === 'jewels' && preset.base !== 'Time-Lost') terms.push('!time-lost');
    const active = mods.filter(m => m.enabled);
    if (!active.length) throw new RangeError('empty');
    const patterns = active.map(modPattern);
    terms.push(...(state.any ? [patterns.join('|')] : patterns));
  }
  const query = terms.map(term => '"' + term + '"').join(' ');
  if (query.length > LIMIT) throw new RangeError('length');
  return { query, terms };
}

export function inspectItem(text, { terms }) {
  const lines = text.split(/\r?\n/).map(line => line.trim()
    .replace(/(\d)\([\d.]+[-–][\d.]+\)/g, '$1').replace(/ \((fractured|enchant|implicit|desecrated)\)$/i, '')
    .replace(/\s+/g, ' '));
  const missing = terms.filter(term => {
    const exclude = term.startsWith('!');
    const re = new RegExp(exclude ? term.slice(1) : term, 'i');
    return lines.some(line => re.test(line)) === exclude;
  });
  const level = name => lines.find(line => line.toLowerCase().startsWith(name + ':'));
  return { missing, levels: [level('item level'), level('area level')].filter(Boolean) };
}
