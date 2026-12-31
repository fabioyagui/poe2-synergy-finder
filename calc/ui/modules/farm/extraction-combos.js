// One payment per piece, even if several sockets pay for the extraction.
// Keep the trade signature tied to ONE compatible equipment type for mixed recipes.
export const IRON = 'Perfect Iron Rune', AZCAPA = 'Soul Core of Azcapa';
export const categories = {
  'body armour': 'armour.chest', helmet: 'armour.helmet', gloves: 'armour.gloves',
  boots: 'armour.boots', weapon: 'weapon', staff: 'weapon.staff', wand: 'weapon.wand', sceptre: 'weapon.sceptre',
};
const blocked = ['explicit.stat_2081918629', 'fractured.stat_2081918629', 'crafted.stat_2081918629',
  'explicit.stat_704409219', 'explicit.stat_4065505214', 'rune.stat_704409219'];
const repeatable = name => name === AZCAPA || /^Perfect .+ Rune$/.test(name);
const money = n => Math.round(n * 1e8) / 1e8;
const positive = n => Number.isFinite(n) && n > 0;

export function catalog(list) {
  const parts = new Map();
  for (const a of list) {
    if (a.bound) continue;
    const slots = new Map();
    for (const piece of Object.keys(categories)) {
      const fallback = piece === 'weapon' ? null : categories[piece].startsWith('weapon.') ? 'caster' : 'armour';
      const stat = a.slots.find(e => e.slot === piece) || a.slots.find(e => e.slot === fallback);
      // Trade indexes the first value of a damage range, which is not enough to prove the tier.
      if (stat && !stat.also?.length && !/^Adds /i.test(stat.text)) slots.set(piece, stat);
    }
    // The PoB trade hash export omits the martial weapon version.
    if (a.name === IRON) slots.set('weapon', { id: 'rune.stat_1509134228', value: 20 });
    if (slots.size) parts.set(a.name, slots);
  }
  return parts;
}

export function signatures(parts, names, piece = '') {
  if (![2, 3].includes(names.length)) return [];
  const counts = new Map();
  for (const n of names) counts.set(n, (counts.get(n) || 0) + 1);
  if ([...counts].some(([n, k]) => k > 1 && !repeatable(n))) return [];
  const out = new Map();
  for (const slot of Object.keys(categories)) {
    if (piece && piece !== slot && !(piece === 'weapon' && categories[slot].startsWith('weapon.'))) continue;
    const filters = [];
    for (const [name, k] of counts) {
      const e = parts.get(name)?.get(slot);
      if (!e || (k > 1 && !positive(e.value)) || filters.some(f => f.id === e.id)) break;
      const v = Number.isFinite(e.value) ? money(e.value * k) : NaN;
      filters.push({ id: e.id, ...(Number.isFinite(v) ? { value: { min: v, max: v } } : {}) });
    }
    if (filters.length === counts.size) out.set(JSON.stringify(filters), filters);
  }
  return [...out.values()];
}

// Undefined: no listing entered. Null: invalid amount or missing exchange rate.
export function listingDiv({ amount, unit }, rate, chaosDiv) {
  const text = amount.trim().replace(',', '.');
  if (!text) return undefined;
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const factor = unit === 'div' ? 1 : unit === 'chaos' ? chaosDiv : unit === 'ex' && positive(rate) ? 1 / rate : null;
  if (!positive(factor)) return null;
  const paid = money(Number(text) * factor);
  return Number.isFinite(paid) ? paid : null;
}

export function estimate(names, priceOf, { cost, margin, rate, only }, paid) {
  if (paid !== undefined && (!Number.isFinite(paid) || paid < 0)) return null;
  const units = names.map(n => priceOf(n));
  if (!units.every(positive) || !Number.isFinite(cost) || cost < 0 || !(margin >= 0 && margin < 100)
      || (!only && !positive(rate))) return null;
  const sale = money(units.reduce((a, b) => a + b, 0));
  const ceiling = Math.max(0, money(sale * (1 - margin / 100) - cost));
  // Round down in the actual search currency. Fractions of a divine matter on cheap pairs.
  const max = Math.floor(money(ceiling * (only ? 100 : rate))) / (only ? 100 : 1);
  const cap = only ? max : max / rate;
  const spend = money((paid ?? cap) + cost);
  return { sale, max, cap, spend, profit: money(sale - spend), breakEven: money(sale - cost) };
}

// Old versions persisted the former default even when only the selected recipe changed.
export function restoreChoice(saved = {}) {
  const choice = { size: 2, names: [AZCAPA, AZCAPA, ''], ...saved, filterVersion: 2 };
  if (saved.filterVersion !== 2 && saved.corruption !== 'true') choice.corruption = 'any';
  return choice;
}

export function search(parts, names, settings, max, { market = false } = {}) {
  const { piece, only, corruption = 'any', strict = false } = settings;
  const sets = signatures(parts, names, piece);
  if (!sets.length || (!market && !positive(max))) return null;
  const repeated = new Set(names).size === 1;
  // OR across slots for identical augments. Mixed searches must match every effect.
  const stats = repeated ? [{ type: 'count', value: { min: 1 }, filters: sets.flat() }]
    : [...new Set(names)].map((_, i) => {
      const filters = [...new Map(sets.map(set => [JSON.stringify(set[i]), set[i]])).values()];
      return { type: 'count', value: { min: 1 }, filters };
    });
  stats.push({ type: 'not', filters: blocked.map(id => ({ id })) });
  const type = { ...(strict ? { rarity: { option: 'nonunique' } } : {}), ...(piece ? { category: { option: categories[piece] } } : {}) };
  const price = { ...(only ? { option: 'divine' } : {}), ...(market ? {} : { max }) };
  return { status: { option: 'securable' }, stats, filters: {
    ...(!market || only ? { trade_filters: { filters: { price } } } : {}),
    ...(piece || strict ? { type_filters: { filters: type } } : {}),
    equipment_filters: { filters: { total_augment_sockets: { min: names.length, ...(strict ? { max: names.length } : {}) } } },
    ...(corruption === 'any' ? {} : { misc_filters: { filters: { corrupted: { option: corruption } } } }),
  } };
}

// Trade can express an OR of totals, but not an OR of mixed recipes with separate price caps.
export function combinedSearch(parts, rows, settings, { market = false } = {}) {
  const eligible = rows.filter(({ names, m }) => new Set(names).size === 1 && (market || positive(m?.max))
    && signatures(parts, names, settings.piece).length);
  if (eligible.length < 2 || new Set(eligible.map(r => r.names.length)).size !== 1) return null;
  const max = market ? null : Math.min(...eligible.map(r => r.m.max));
  const query = search(parts, eligible[0].names, settings, max, { market });
  const filters = eligible.flatMap(r => signatures(parts, r.names, settings.piece).flat());
  query.stats[0].filters = [...new Map(filters.map(f => [JSON.stringify(f), f])).values()];
  return { query, max, count: eligible.length };
}

const BODY = 'Perfect Body Rune', STR = 'Perfect Robust Rune', DEX = 'Perfect Adept Rune', INT = 'Perfect Resolve Rune';
export const recipes = [
  [AZCAPA, AZCAPA], [IRON, IRON], [AZCAPA, IRON], [BODY, STR], [DEX, INT], [STR, STR],
  [BODY, BODY], [DEX, DEX], [INT, INT], ['Perfect Glacial Rune', 'Perfect Storm Rune'],
  [IRON, IRON, IRON], [AZCAPA, AZCAPA, AZCAPA], [IRON, AZCAPA, AZCAPA], [IRON, IRON, AZCAPA],
  [BODY, BODY, STR], [STR, DEX, INT], ['Perfect Glacial Rune', 'Perfect Storm Rune', 'Perfect Desert Rune'],
  [BODY, BODY, BODY], [STR, STR, STR], [DEX, DEX, DEX], [INT, INT, INT],
];
