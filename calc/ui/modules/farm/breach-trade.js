// Só monta o estado da busca. A página da GGG só é aberta pelo próprio jogador.
import { buildQuery, linkOf, matchLine } from '../../js/trade.js';

// O Trade ainda usa os IDs antigos de magic/rare para os dois atributos do topo da Waystone.
const MAP_FIELDS = {
  'Pack Size': 'map_packsize', 'Monster Effectiveness': 'map_magic_monsters',
  'Monster Rarity': 'map_rare_monsters', 'Item Rarity': 'map_iir',
};
export const STONE_STATS = Object.keys(MAP_FIELDS);
const integer = (v, max) => Number.isInteger(v) && v >= 1 && v <= max;
const sample = (line) => line.replace(/\(([\d.]+)-[\d.]+\)/g, '$1');

/** O texto do cliente difere do índice local do Trade em Gold e no número de raros. */
function tabletMatch(index, mod) {
  const line = sample(mod.t[0]);
  return matchLine(index, line) ?? matchLine(index, mod.i === 'TowerDroppedGoldIncrease1'
    ? line + ' (Gold Piles)' : line.replace('1 additional Rare Monsters', 'an additional Rare Monster'));
}

export function tabletQuery(index, mods, p, t) {
  const uses = Number(p.uses), sides = { Prefix: 0, Suffix: 0 }, lines = [];
  if (!integer(uses, 10)) return { error: t('Indique de 1 a 10 usos por Tablet.') };
  for (const [id, min] of Object.entries(p.tablets)) {
    const mod = mods.Tablet.find((x) => x.i === id), match = mod && tabletMatch(index, mod);
    if (!match) return { error: t('Filtro indisponível no Trade para {0}.', id) };
    const top = Number(/-(\d+)\)/.exec(mod.t[0])?.[1]);
    if (!integer(min, top)) return { error: t('O mínimo deve ser um inteiro de 1 a {0}.', top) };
    sides[mod.k] += 1;
    lines.push({ match, min });
  }
  if (p.both && (sides.Prefix > 2 || sides.Suffix > 2)) return { error: t('Escolha até dois prefixos e dois sufixos na mesma Tablet.') };
  const query = buildQuery(index, { type: 'Breach Tablet', props: [], lines, need: p.both ? 0 : 1 });
  query.filters = { type_filters: { filters: { rarity: { option: 'nonunique' } } } };
  // Os usos são obrigatórios mesmo no modo "Qualquer um".
  query.stats[0].filters.push({ id: 'pseudo.pseudo_number_of_uses_remaining', value: { min: uses } });
  return { query };
}

export function stoneQuery(index, p, t) {
  const tier = Number(p.tier);
  if (!integer(tier, 16)) return { error: t('Escolha um Tier de 1 a 16.') };
  const fields = { map_tier: { min: tier } }, excluded = new Set();
  for (const [name, min] of Object.entries(p.stats)) {
    if (!min) continue;
    if (!Object.hasOwn(MAP_FIELDS, name) || !integer(min, 200)) return { error: t('Confira o mínimo de {0}.', name) };
    fields[MAP_FIELDS[name]] = { min };
  }
  for (const text of p.avoid) {
    const entries = matchLine(index, sample(text))?.entries.filter((e) => e.groups.includes('e'));
    if (!entries?.length) return { error: t('Filtro indisponível no Trade para {0}.', text) };
    for (const e of entries) excluded.add('explicit.' + e.id);
  }
  const query = buildQuery(index, { category: 'map.waystone', props: [], lines: [] });
  query.filters.type_filters.filters.rarity = { option: 'rare' };
  query.filters.map_filters = { filters: fields };
  query.stats[0].filters.push({ id: 'pseudo.pseudo_number_of_affix_mods', value: { min: 6 } });
  if (excluded.size) query.stats.push({ type: 'not', filters: Array.from(excluded, (id) => ({ id })) });
  return { query };
}

export async function tradeUrl(league, query) {
  const url = await linkOf(league, query);
  return url.replace('https://www.pathofexile.com/trade2/', 'https://pathofexile2.com/trade/').replace(/=+$/, '');
}
