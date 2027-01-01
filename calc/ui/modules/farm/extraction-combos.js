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

// The trade index adds socket rolls. A 1.5% match cannot distinguish Tecrod's
// chest effect from three 0.5% Perfect Rebirth Runes. Check BEFORE multiplying.
export const searchableEffect = e => !(e.id === 'rune.stat_836936635' && e.value === 1.5);

// Group by both resale and affordable purchase price. Compare the extremes,
// not adjacent rows: a chain of small differences can otherwise span a huge range.
export function priceGroups(rows, individual = false) {
  const groups = [];
  const sorted = rows.filter(r => positive(r.sale) && positive(r.cap))
    .sort((a, b) => b.cap - a.cap || b.sale - a.sale);
  for (const row of sorted) {
    const group = !individual && groups.find(g => g.list.length < 4 && g.list.every(other =>
      other.source === row.source && row.cap >= other.cap * 0.9 &&
      Math.min(row.sale, other.sale) >= Math.max(row.sale, other.sale) * 0.9));
    if (group) {
      group.list.push(row);
      group.cap = row.cap; // sorted descending, use the lowest ceiling
    } else groups.push({ list: [row], cap: row.cap });
  }
  return groups;
}

export function catalog(list) {
  const parts = new Map();
  for (const a of list) {
    if (a.bound) continue;
    const slots = new Map();
    for (const piece of Object.keys(categories)) {
      const fallback = piece === 'weapon' ? null : categories[piece].startsWith('weapon.') ? 'caster' : 'armour';
      const stat = a.slots.find(e => e.slot === piece) || a.slots.find(e => e.slot === fallback);
      // Trade indexes the first value of a damage range, which is not enough to prove the tier.
      if (stat && searchableEffect(stat) && !stat.also?.length && !/^Adds /i.test(stat.text)) slots.set(piece, stat);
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
function rawDiv({ amount, unit }, rate, chaosDiv) {
  const text = amount.trim().replace(',', '.');
  if (!text) return undefined;
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const factor = unit === 'div' ? 1 : unit === 'chaos' ? chaosDiv : unit === 'ex' && positive(rate) ? 1 / rate : null;
  if (!positive(factor)) return null;
  const paid = Number(text) * factor;
  return Number.isFinite(paid * 1e8) ? paid : null;
}

export function listingDiv(field, rate, chaosDiv) {
  const value = rawDiv(field, rate, chaosDiv);
  return value == null ? value : money(value);
}

// The sale is for the whole lot. Entered prices must never change the forecast or trade links.
export function settlement(offer, forecast, { rate, chaosDiv, cost, tool }) {
  const read = field => listingDiv(field, rate, chaosDiv);
  const paid = read(offer.buy), sold = read(offer.sale);
  const orb = tool === 'room' ? 0 : read(offer.orb);
  const charge = orb === undefined && positive(cost) ? cost : orb;
  if (paid === null || sold === null || !Number.isFinite(charge) || charge < 0) return { error: 'invalid' };
  if (sold !== undefined && paid === undefined) return { error: 'purchase' };
  const atCap = paid === undefined;
  if (atCap && !forecast?.max) return { error: 'empty' };
  const revenue = sold ?? forecast?.sale;
  if (!Number.isFinite(revenue)) return { error: 'missing' };
  const spend = money((paid ?? forecast.cap) + charge);
  const profit = money(revenue - spend);
  return { spend, profit, revenue, charge, atCap, sold: sold !== undefined, auto: orb === undefined,
    chaos: positive(chaosDiv) ? money(profit / chaosDiv) : null };
}

/** The equipment index stores normal lines and Bonded lines separately, sometimes under different slot keys. */
export function augmentLines(slots, count = 1) {
  const grouped = new Map();
  for (const [key, info] of Object.entries(slots)) {
    const slot = key === 'caster' ? 'Wand / Staff' : key.replace(/\b\w/g, x => x.toUpperCase());
    for (const kind of ['l', 'b']) for (const line of info[kind] ?? []) {
      const id = kind + line;
      if (!grouped.has(id)) grouped.set(id, { slots: [], bonded: kind === 'b', line,
        total: count > 1 ? line.replace(/\d+(?:\.\d+)?/g, n => String(money(Number(n) * count))) : line });
      grouped.get(id).slots.push(slot);
    }
  }
  return [...grouped.values()];
}

// A fixed target passes a zero percentage. A missing target or FX rate blocks capped links.
export function purchaseCeiling(sale, margin, cost, minimumDiv = 0) {
  if (!Number.isFinite(minimumDiv) || minimumDiv < 0) return 0;
  return Math.max(0, Math.min(sale * (1 - margin / 100), sale - minimumDiv) - cost);
}

// Round once at the precision of the Trade filter. Re-encoding cap must give
// the same integer even when (max / rate) * rate is just below it.
export function tradeLimit(ceiling, { rate, only }) {
  if (!positive(ceiling) || (!only && !positive(rate))) return { max: 0, cap: 0 };
  const scale = only ? 100 : rate;
  const raw = ceiling * scale;
  const ticks = Math.floor(raw + Math.min(1e-8, Number.EPSILON * raw * 8));
  return { max: only ? ticks / 100 : ticks, cap: ticks / scale };
}

export function estimate(names, priceOf, { cost, margin, rate, only, minimumDiv }, paid) {
  if (paid !== undefined && (!Number.isFinite(paid) || paid < 0)) return null;
  const units = names.map(n => priceOf(n));
  if (!units.every(positive) || !Number.isFinite(cost) || cost < 0 || !(margin >= 0 && margin < 100)
      || (!only && !positive(rate))) return null;
  const total = units.reduce((a, b) => a + b, 0);
  const sale = money(total);
  const { max, cap } = tradeLimit(purchaseCeiling(total, margin, cost, minimumDiv), { rate, only });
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
  const sets = signatures(parts, names, settings.piece);
  if (!sets.length || (!market && !positive(max))) return null;
  const repeated = new Set(names).size === 1;
  // OR across slots for identical augments. Mixed searches must match every effect.
  const stats = repeated ? [{ type: 'count', value: { min: 1 }, filters: sets.flat() }]
    : [...new Set(names)].map((_, i) => {
      const filters = [...new Map(sets.map(set => [JSON.stringify(set[i]), set[i]])).values()];
      return { type: 'count', value: { min: 1 }, filters };
    });
  return tradeQuery(stats, names.length, settings, max, market);
}

function tradeQuery(stats, size, settings, max, market = false) {
  const { piece, only, corruption = 'any', strict = false } = settings;
  stats.push({ type: 'not', filters: blocked.map(id => ({ id })) });
  const type = { ...(strict ? { rarity: { option: 'nonunique' } } : {}), ...(piece ? { category: { option: categories[piece] } } : {}) };
  const price = { ...(only ? { option: 'divine' } : {}), ...(market ? {} : { max }) };
  return { status: { option: 'securable' }, stats, filters: {
    ...(!market || only ? { trade_filters: { filters: { price } } } : {}),
    ...(piece || strict ? { type_filters: { filters: type } } : {}),
    equipment_filters: { filters: { total_augment_sockets: { min: size, ...(strict ? { max: size } : {}) } } },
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

// Include shield-only effects in the unfiltered list. A selected equipment
// category must still match, and a doubled roll must not match a single.
function singleEffects(item, piece) {
  const matches = slot => !piece || slot === piece || (piece === 'weapon'
    ? ['caster', 'staff', 'wand', 'sceptre', 'bow', 'crossbow', 'spear', 'quarterstaff', 'talisman', 'one hand mace', 'two hand mace'].includes(slot)
    : slot === 'armour');
  return item.slots.filter(e => matches(e.slot) && searchableEffect(e) && !e.also?.length && !/^Adds /i.test(e.text))
    .map(e => ({ id: e.id, ...(Number.isFinite(e.value) ? { value: { min: e.value, max: e.value } } : {}) }));
}

export function bulkTargets(list, parts, priceOf, config, scope, singleCap) {
  if ((config.tool === 'orb' && !positive(config.cost)) || config.goal?.needsAmount) return [];
  const rows = [];
  if (['all', 'top', 'singles'].includes(scope)) for (const item of list) {
    if (item.bound) continue;
    const names = [item.name], m = estimate(names, priceOf, config);
    if (!m?.max) continue;
    if (singleCap) {
      const limit = singleCap(priceOf(item.name), config.margin, config.cost);
      if (!positive(limit)) continue;
      Object.assign(m, tradeLimit(Math.min(limit, m.cap), config));
    }
    const filters = singleEffects(item, config.piece);
    if (m.max && filters.length) rows.push({ names, m, clauses: [filters] });
  }
  for (const names of recipes) {
    if (scope !== 'all' && Number(scope) !== names.length) continue;
    const m = estimate(names, priceOf, config);
    if (!m?.max) continue;
    const query = search(parts, names, config, m.max);
    if (query) rows.push({ names, m, clauses: query.stats.filter(g => g.type === 'count').map(g => g.filters) });
  }
  rows.sort((a, b) => b.m.sale - a.m.sale);
  return scope === 'top' ? rows.slice(0, 8) : rows;
}

// A price refresh may reorder every row. Preserve duplicates but ignore socket order.
export const targetKey = names => JSON.stringify([...names].sort());

// Trade ANDs its count groups. To OR two recipes, distribute their clauses:
// X OR (A AND B) = (X OR A) AND (X OR B). Never accept half a pair.
// Limit local expansion of the product, keeping omitted recipes explicit.
export function bulkSearch(targets, config, budget, excluded = new Set()) {
  let ceiling;
  if (budget) {
    // Rounding to eight decimal places here can lose one whole Exalted.
    const total = rawDiv(budget, config.rate, config.chaosDiv);
    if (!positive(total)) return null;
    ceiling = tradeLimit(total - (budget.includeCost ? config.cost : 0), config).max;
    if (!positive(ceiling)) return null;
  }
  // Include only targets that meet the goal even at the full shared bid.
  const eligible = targets.filter(r => positive(r.m?.max) && (!budget || r.m.max >= ceiling));
  if (!eligible.length) return null;
  const rows = eligible.filter(r => !excluded.has(targetKey(r.names)));
  if (!rows.length) return { eligible, query: null, used: [], skipped: [] };
  const sizes = new Set(rows.map(r => r.names.length));
  if (config.strict && sizes.size > 1) return null;
  const used = [], skipped = [];
  let groups = [new Set()];
  for (const row of [...rows].sort((a, b) => a.clauses.length - b.clauses.length)) {
    const next = [];
    for (const clause of row.clauses) for (const group of groups) {
      const union = new Set([...group, ...clause.map(f => JSON.stringify(f))]);
      if (!next.some(other => [...other].every(x => union.has(x)))) next.push(union);
    }
    const reduced = next.filter(g => !next.some(h => h.size < g.size && [...h].every(x => g.has(x))));
    if (reduced.reduce((n, g) => n + g.size, blocked.length) > 100) {
      skipped.push(row);
      continue;
    }
    groups = reduced;
    used.push(row);
  }
  if (!used.length) return null;
  const max = ceiling ?? Math.min(...used.map(r => r.m.max));
  const cap = config.only ? max : max / config.rate;
  const size = Math.min(...used.map(r => r.names.length));
  const stats = groups.map(g => ({ type: 'count', value: { min: 1 }, filters: [...g].map(x => JSON.parse(x)) }));
  return { query: tradeQuery(stats, size, config, max), max, cap, used, skipped, eligible };
}
