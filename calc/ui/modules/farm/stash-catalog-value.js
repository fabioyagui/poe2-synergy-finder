// Local asking prices, never completed sales. Nothing from the clipboard leaves this module.
const day = 86400000;
const byBase = new WeakMap();
const normal = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const rarity = { 1: 'magic', 2: 'rare', 3: 'unique', 13: 'rare', 14: 'unique' };
const baseIn = /\b((?:time-lost )?(?:ruby|sapphire|emerald|diamond)|(?:seal|urn|amphora|tapestry|coffer|vase|incense) relic)\b(?! (?:ring|charm)\b)/i;

function line(text) {
  const s = normal(text).replace(/ \((?:explicit|implicit|fractured|enchant|desecrated)\)$/, '')
    .replace(/(\d)\([\d.]+[-–][\d.]+\)/g, '$1');
  const rolls = [];
  const key = s.replace(/\+?\d+(?:\.\d+)?/g, n => { rolls.push(Number(n)); return '#'; });
  return { key, rolls, text };
}

function signature(base, grade, name, lines) {
  const sorted = lines.slice().sort((a, b) => a.key.localeCompare(b.key));
  return {
    key: JSON.stringify([normal(base), grade, grade === 'unique' ? normal(name) : '', sorted.map(m => m.key)]),
    rolls: sorted.flatMap(m => m.rolls),
  };
}

// shops.view returns a dictionary of current items. Many reads can refer to the
// same ID. Re-listings with the same item name, level and rolls count only once.
export function marketIndex(data, now = Date.now()) {
  const hidden = new Set((data?.shops || []).filter(s => s.hidden).map(s => s.account));
  const seen = new Map(), unique = new Map(), index = new Map();
  for (const r of data?.reads || []) {
    if (hidden.has(r.account) || !(r.at > 0)) continue;
    const at = r.at < 1e11 ? r.at * 1000 : r.at;
    for (const id of r.items || []) seen.set(id, Math.max(seen.get(id) || 0, at));
  }
  for (const [id, at] of seen) {
    const i = data?.items?.[id], price = i?.price, grade = rarity[i?.frame];
    if (!grade || !['divine', 'div'].includes(price?.currency) || !Number.isFinite(price.amount) || price.amount <= 0) continue;
    const base = grade === 'magic' ? baseIn.exec(i.base)?.[1] : i.base;
    const mods = [...(i.mods || []), ...(i.implicit || []), ...(i.enchant || [])];
    if (!base || mods.length < 2 || (grade === 'unique' && !i.name)) continue;
    const { key, rolls } = signature(base, grade, i.name, mods.map(line));
    const fingerprint = JSON.stringify([key, normal(i.name), i.ilvl, rolls]);
    if (at > (unique.get(fingerprint)?.at || 0)) unique.set(fingerprint, { key, rolls, at, price: price.amount });
  }
  for (const { key, rolls, price, at } of unique.values()) {
    if (!index.has(key)) index.set(key, []);
    index.get(key).push({ rolls, price, age: Math.max(0, Math.floor((now - at) / day)) });
  }
  // Partial overlaps can be a reason to inspect an item but never to price it.
  // Group by base and rarity so a popular roll on a Ruby doesn't boost a ring.
  const combinations = new Map();
  for (const [key, listings] of index) {
    const [base, grade, name, mods] = JSON.parse(key);
    const recent = listings.filter(r => r.age <= 30).length;
    if (!recent || name) continue;
    const group = base + '/' + grade;
    if (!combinations.has(group)) combinations.set(group, []);
    combinations.get(group).push({ mods, recent });
  }
  byBase.set(index,combinations);
  return index;
}

export function related(item, index) {
  if (!item.identified || !['jewel','relic'].includes(item.kind)) return null;
  const matches = byBase.get(index)?.get(normal(item.base) + '/' + normal(item.rarity));
  if (!matches) return null;
  const lines = new Map(item.mods.map(s => [line(s).key,s]));
  let best = 1, count = 0, sample;
  for (const {mods,recent} of matches) {
    const shared = [...new Set(mods.filter(m => lines.has(m)))];
    if (shared.length < 2 || shared.length < best) continue;
    if (shared.length > best) { best = shared.length; count = 0; sample = shared.map(k => lines.get(k)); }
    count += recent;
  }
  return count ? { count, best, sample } : null;
}

// Require the whole mod set and similar rolls. Small discrete rolls (+1 vs +2
// Rage, extra rooms, etc.) are never interchangeable, even on the same base.
function compare(item, lines, index) {
  const grade = normal(item.rarity);
  const empty = { count: 0, median: null, min: null, max: null, ageDays: null };
  if (!index || !item.identified || !item.base || item.kind === 'barya' || (grade === 'unique' && !item.name) ||
    (item.kind === 'other' && grade !== 'unique') || new Set(lines.map(m => m.key)).size < 2) return empty;
  const { key, rolls } = signature(item.base, grade, item.name, lines);
  const rows = (index.get(key) || []).filter(r => rolls.every((n, i) =>
    n === r.rolls[i] || (Math.min(n, r.rolls[i]) >= 5 && Math.abs(n - r.rolls[i]) <= 0.2 * Math.max(n, r.rolls[i]))));
  const count = rows.length;
  if (!count) return empty;
  const ageDays = Math.max(...rows.map(r => r.age));
  if (count < 3 || ageDays > 30) return { ...empty, count, ageDays };
  const prices = rows.map(r => r.price).sort((a, b) => a - b);
  const median = (prices[Math.floor((count - 1) / 2)] + prices[Math.floor(count / 2)]) / 2;
  return { count, median, min: prices[0], max: prices[count - 1], ageDays };
}

// Screening criteria. Preserve the English lines as evidence, including enhanced rolls.
const jewelSignals = [
  [/^# to maximum rage$/, 2], [/^gain # rage on melee hit$/],
  [/^#% increased (?:critical damage bonus|effect of (?:prefixes|suffixes)|strength|presence area of effect)$/],
  [/^#% increased (?:totem (?:placement speed|life|damage)|damage with (?:bows|quarterstaves|swords))$/],
  [/^minions (?:deal #% increased damage|have #% increased (?:attack and cast speed|critical damage bonus))$/],
  [/^#% increased (?:melee|projectile|spell|attack|elemental) damage$/, 10],
  [/^#% increased (?:attack|cast) speed$/, 4], [/^#% increased movement speed$/, 2],
  [/^#% increased (?:maximum energy shield|damage with hits against rare and unique enemies)$/, 15],
  [/^#% of damage is taken from mana before life$/, 6],
  [/^upgrades radius to (?:medium|large|very large)$/],
  [/^#% increased effect of (?:notable|small) passive skills in radius$/, 16],
  [/^(?:notable|small) passive skills in radius also grant /],
];
const relicSignals = [
  [/^#% increased movement speed$/, 7], [/^#% increased quantity of relics dropped by monsters$/, 16],
  [/^#% increased quantity of keys dropped by monsters$/, 21], [/^#% to maximum honour resistance$/, 4],
  [/^bosses take #% increased damage$/, 21], [/^the merchant has an additional choice$/],
  [/^#% reduced merchant prices$/, 8], [/^# additional rooms are revealed on the trial map$/, 2],
  [/^when you gain a key,? #% chance to gain another$/, 13], [/^#% chance for each of your keys to upgrade/, 7],
  [/^#% chance to avoid gaining an affliction$/, 12],
];

export function evaluate(item, index) {
  const lines = (item.mods || []).map(line);
  const market = compare(item, lines, index);
  const result = (priority, reasons = []) => ({ priority, reasons, ...market });
  if (normal(item.rarity) === 'unique') return result('check');
  if (item.kind === 'barya') return result(item.ilvl >= 84 || item.area >= 75 ? 'check' : 'low');
  if (!['jewel', 'relic'].includes(item.kind)) return result('low');
  if (!item.identified) return result('check');
  const small = /^(?:seal|urn) relic$/i.test(item.base);
  const rules = item.kind === 'jewel' ? jewelSignals : [
    ...relicSignals,
    [/^#% to honour resistance$/, small ? 20 : 36],
    [/^#% increased maximum honour$/, small ? 25 : 36],
  ];
  const found = new Map();
  for (const m of lines) {
    if (rules.some(([re, min]) => re.test(m.key) && (min == null || m.rolls[0] >= min))) found.set(m.key, m.text);
  }
  const reasons = [...found.values()];
  const lost = /^time-lost /i.test(item.base);
  if (reasons.length >= 2 || market.median >= 10) return result('high', reasons);
  return result(reasons.length || lost || market.count ? 'check' : 'low', reasons);
}
