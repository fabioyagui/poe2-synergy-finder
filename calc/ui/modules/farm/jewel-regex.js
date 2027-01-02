// English stash search. A quoted block is an OR, space between blocks is AND.
// Keep each mod on its own line. No lookaheads or multiline assumptions.
const LIMIT = 250;
const modKey = text => text.replace(/[+-]?\d+(?:\.\d+)?/g, '#');
const clean = text => text.toLowerCase().trim().replace(/\s+/g, ' ');
const quote = text => '"' + text + '"';
const literal = text => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

// Readable terms for the detailed filter. Separate short fragments for the
// paired pass keep the three families together under the game's limit.
const themes = [
  ['Sapphire', [
    ['Minions deal #% increased Damage', 'minions deal #% increased damage', 'nions d'],
    ['Minions have #% increased Attack and Cast Speed', 'minions have #% increased attack and cast speed', 'ck and c'],
    ['#% increased Presence Area of Effect', 'presence area of effect'],
    ['#% increased Strength', 'increased strength'],
  ]],
  ['Ruby', [
    ['# to Maximum Rage', 'to maximum rage', 'm rage'],
    ['#% increased Effect of Prefixes', 'effect of prefixes', 'prefixes'],
    ['#% increased Critical Damage Bonus', 'critical damage bonus'],
  ]],
  ['Emerald', [
    ['#% increased Damage with Quarterstaves', 'damage with quarterstaves', 'erstav'],
    ['#% increased Damage with Hits against Rare and Unique Enemies', 'hits against rare and unique', 'rare and'],
    ['#% increased Strength', 'increased strength'],
    ['#% increased Attack Speed', 'increased attack speed'],
  ]],
];
const vocabulary = new Map(themes.flatMap(([, mods]) => mods.map(([key, full, short]) => [clean(key), {full, short}])));
export const jewelExamples = themes.map(([base, lines]) => ({base, mods:lines.map(([key]) => key)}));

// Prefer a common 3- or 4-mod signature, keep an isolated roll as a separate
// lead. The caller supplies the deduplicated report pool after exclusions.
export function jewelGroups(pool) {
  const groups = new Map(), rows = [];
  for (const {i, account, div} of pool) {
    if (i.kind !== 'Jewel' || ![1, 2].includes(i.frame) || !i.base || !Number.isFinite(div) || div <= 0) continue;
    const mods = [...new Set(i.mods.map(modKey))].sort();
    if (mods.length < 2) continue;
    const row = {i, account, div, mods};
    rows.push(row);
    const add = subset => {
      if (subset.length < 2) return;
      const key = JSON.stringify([i.base, subset]);
      if (!groups.has(key)) groups.set(key, {base:i.base, mods:subset, rows:[]});
      groups.get(key).rows.push(row);
    };
    add(mods);
    // One variable line is common on jewels. Never enumerate a power set.
    if (mods.length >= 3) for (const m of mods) add(mods.filter(x => x !== m));
  }
  const used = new Set(), cards = [];
  const candidates = [...groups.values()].sort((a,b) =>
    b.rows.length - a.rows.length || b.mods.length - a.mods.length || a.base.localeCompare(b.base));
  for (const {base, mods, rows: matching} of candidates) {
    const group = matching.filter(r => !used.has(r));
    if (!group.length || (group.length === 1 && group[0].mods.length !== mods.length)) continue;
    group.forEach(r => used.add(r));
    const values = group.map(r => r.div).sort((a,b) => a-b), n = values.length;
    const shops = new Set(group.map(r => r.account)).size;
    const med = (values[Math.floor(n/2)] + values[Math.floor((n-1)/2)]) / 2;
    const samples = mods.map(m => group.map(r => r.i.mods.find(x => modKey(x) === m)));
    const lines = samples.map((list, index) => {
      if (new Set(list).size === 1) return list[0];
      if ((mods[index].match(/#/g) || []).length !== 1) return mods[index];
      const rolls = list.map(s => +s.match(/[+-]?\d+(?:\.\d+)?/)[0]);
      return mods[index].replace('#', Math.min(...rolls) + '–' + Math.max(...rolls));
    });
    cards.push({base, mods, lines, count:n, shops, med, min:values[0], max:values.at(-1)});
  }
  cards.sort((a,b) => b.shops - a.shops || b.count - a.count || b.med - a.med);
  return {cards, count:rows.length, shops:new Set(rows.map(r => r.account)).size};
}

function term(mod) {
  const known = vocabulary.get(clean(mod));
  if (known) return known.full;
  // A constant fragment must occur literally, even with several variable rolls.
  const parts = clean(mod).split(/[#\n]/).map(s => s.trim()).filter(s => /[a-z]{3}/.test(s));
  return parts.sort((a,b) => b.length - a.length)[0];
}

export function jewelFilter({base, mods}) {
  const terms = mods.map(term);
  if (!terms.length || terms.some(s => !s || s.includes('"') || s.startsWith('!')) ||
      new Set(terms).size !== terms.length || !base || /["!\r\n]/.test(base)) return null;
  const parts = [quote(literal(clean(base))), ...terms.map(s => quote(literal(s).replaceAll('#', '\\d+')))];
  if (!/time-lost/i.test(base)) parts.push('"!time-lost"');
  const text = parts.join(' ');
  return text.length <= LIMIT ? text : null;
}

// Distribute (a AND b) OR (c AND d) into four OR blocks. Combining the
// first terms in one block and the second in another would cross-match.
export function pairScreen(cards) {
  const pairs = [];
  for (const [base, lines] of themes) {
    const pair = lines.slice(0, 2);
    if (cards.some(c => c.base === base && pair.every(([key]) => c.mods.includes(key)))) {
      pairs.push({base, terms:pair.map(([, , short]) => short), labels:pair.map(([, full]) => full)});
    }
  }
  if (!pairs.length) return null;
  let blocks = [[]];
  for (const {terms} of pairs) blocks = blocks.flatMap(block => terms.map(t => [...block,t]));
  const bases = pairs.map(p => clean(p.base)).join('|');
  const text = [quote(bases), ...blocks.map(block => quote(block.join('|'))), '"!time-lost"'].join(' ');
  return text.length <= LIMIT ? {text, pairs} : null;
}
