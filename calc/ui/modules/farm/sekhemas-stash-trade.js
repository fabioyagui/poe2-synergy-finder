// Build Trade searches locally from the editor state, never from pasted text or regex.
import { buildQuery, matchLine } from '../../js/trade.js';
import { RELIC_BASES, RELIC_MODS, sanctumFilter } from './sekhemas-trade.js';
import { compile, describe, presets } from './sekhemas-stash.js';

function jewelQuery(index, mods, any, type) {
  const lines = mods.map(m => {
    const hit = matchLine(index, describe(m));
    // Movement/attack speed also have local versions that do not apply to jewels.
    const entries = hit?.entries.filter(entry => entry.text === m.text);
    if (entries?.length !== 1) throw new RangeError('stat');
    // The compact index also lists crafted radius mods missing in the raw stats.
    const entry = { ...entries[0] };
    if (['medium', 'large', 'notable', 'small'].includes(m.id)) entry.groups = entry.groups.replace('c', '');
    return { match: { ...hit, entries: [entry] }, min: hit.value };
  });
  // One Count per modifier for AND, one Count across all variants for OR.
  return buildQuery(index, { type, category: 'jewel', props: [], wide: true, lines, need: any ? 1 : 0 });
}

function relicFits(base, mod) {
  return RELIC_MODS.some(m => m.id === mod.id && m.bases.includes(base) && m.max >= mod.value);
}

function relicQuery(mods, any, type) {
  const filters = mods.map(m => sanctumFilter(m, m.value));
  const group = any && filters.length > 1 ? { type: 'count', value: { min: 1 }, filters } : { type: 'and', filters };
  return { status: { option: 'securable' }, ...(type && { type }), stats: [group],
    filters: { type_filters: { filters: { rarity: { option: 'magic' } } } } };
}

function levelQuery({ field, low, high }, type) {
  const levels = { min: low, max: high };
  const filters = field === 'Item Level' ? { type_filters: { filters: { ilvl: levels } } }
    : { misc_filters: { filters: { area_level: levels } } };
  return { status: { option: 'securable' }, ...(type && { type }), stats: [{ type: 'and', filters: [] }], filters };
}

// Trade has a single exact type. Only combine relic bases when the selected
// Sanctum stats already rule out all bases outside the stash filter.
export function tradeChoices(index, state) {
  compile(state);
  const { preset, base, any, levelOnly } = state;
  const active = state.mods.filter(m => m.enabled);
  let bases = base ? [base] : preset.bases;
  if (preset.category === 'barya') {
    return (levelOnly ? [''] : bases).map(type => ({ type, query: levelQuery(state, type) }));
  }
  if (preset.category === 'relics') {
    const fits = b => any ? active.some(m => relicFits(b, m)) : active.every(m => relicFits(b, m));
    bases = bases.filter(fits);
    if (!bases.length) throw new RangeError('base');
    if (bases.length > 1 && RELIC_BASES.every(b => bases.includes(b) || !fits(b))) bases.unshift('');
    return bases.map(type => ({ type, query: relicQuery(active, any, type) }));
  }
  if (!base) bases = ['', ...bases];
  return bases.map(type => {
    // Quick scan spans three jewel bases. Don't send unrelated mods when
    // the player narrows that scan to a single base in the Trade panel.
    const mods = preset.screen && type ? active.filter(m =>
      presets.jewels.some(p => p.base === type && Object.hasOwn(p.values, m.id))) : active;
    return mods.length ? { type, query: jewelQuery(index, mods, any, type) } : null;
  }).filter(Boolean);
}
