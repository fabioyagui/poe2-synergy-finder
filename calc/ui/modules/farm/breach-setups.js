// Farm · Breach → Mapas: quatro jeitos de juntar Wombgifts e Hiveblood. Os mods, as passivas e as opções são os do jogo, pelo nome; o que
// cada criador usa está em https://exilesbase.com/blog/poe2-breach-farm-1-0 (22 a 27/12/2026), resumido aqui com o nome dele.
import { fromCode, named, route } from './breach-rules.js';

/** Atlas do Path of Evening, só para as opções do Atlas principal que não têm a ver com Breach. */
const EVENING = '1.0..tWtQ7LhCmIPwOoIvqB1ZyQt1B6dsS1PmJgJyfxoBtC6sB4K_RzI_yB8LpEjCvDX3S-U6zBnHmfkI6_BpJ9QkH5HI-U9G1JmOpOuiB6IkDyWzBmX7IrqCoLlcyqBUiMxaqIxxBxVkN0JvPkZxgC0lC4MiBoVzY7B-Q-I_mB6mBhsBpM-FsGlF3G_CzBzG6PmEgD2pB4KuJ7Kua3XnS8X38CiG3XtIBkB3MmNjF.tWCtQBhlBAssCAyQCzlDB81FAunCB21HB37BCpOAymDArqCA_xCB2MAxaBw8CA0JA4uFB4MAiBBxwDBk_CAlzBCmEBgDB2pBEv5BAx-ECnmBAkBA3MCmNAjFA..Bd';
const FRUIT = { Currency: 'Lavish Fruit', Amulets: 'Ornate Fruit', Belts: 'Banded Fruit', Rings: 'Signet Fruit' };
const EXTRA = { Currency: 'Growing Wealth', Amulets: 'Exquisite Design', Belts: 'Diverse Control', Rings: 'Diverse Control' };
const TABLETS = ["Matriarch's Power", 'Divine Power'], HIVES = ['Swelling Hives', 'Provoke the Swarm', 'Sole Purpose', 'Reactive Hiveseeding'];

export const setups = (t) => [
  { id: 'gifts', name: 'Wombgifts', by: 'Ronarray', goal: t('Mais Wombgifts por mapa, com Tablets baratas.'), count: 3,
    tablets: [['TowerBreachWombgiftQuantity', 55]], stats: [['Pack Size', 25]],
    where: t('Breach Strongholds, em volta do Hive. Fora deles, qualquer mapa.'), master: ['Doryani', 'DoryaniKeystone3', 'DoryaniKeystone5', 'DoryaniKeystone4'],
    atlas: ['Breeding Program', 'Moment of Risk', 'Shape the Chains'], opts: { 'Shape the Chains': 'Grow Quantity', 'Tear Open the Rift': 'Major Breach', 'Sole Purpose': 'Destruction' },
    core: ['The Journey Ahead', ...TABLETS], coreOpts: { 'The Journey Ahead': 'Pack Size', 'History of the Precursors': 'Cartography' } },
  // Teste de Motoheedy na 1.0. O nível da área vem antes de Pack Size. O plano econômico é uma alternativa nossa.
  { id: 'blood', name: 'Hiveblood', goal: t('Priorize o nível da área. Se já tiver Wombgifts, economize exigindo só Hiveblood nas Tablets.'), count: 3,
    tier: 16, tablets: [['TowerBreachHivebloodQuantity', 50], ['TowerBreachWombgiftQuantity', 50]], stats: [],
    budget: { tier: 15, tablets: [['TowerBreachHivebloodQuantity', 50]], stats: [['Pack Size', 20]] },
    where: t('Cities para Hiveblood e Breach Strongholds se faltarem Wombgifts.'), master: ['Doryani', 'DoryaniKeystone5'],
    atlas: [...HIVES, 'Breeding Program', 'Shape the Chains'], opts: { 'Shape the Chains': 'Grow Quantity', 'Tear Open the Rift': 'Major Breach', 'Sole Purpose': 'Destruction' },
    core: ['History of the Precursors', ...TABLETS, 'The Journey Ahead'], coreOpts: { 'The Journey Ahead': 'Pack Size', 'History of the Precursors': 'Cartography' } },
  { id: 'rares', name: 'Rare Monsters', by: 'Path of Evening', goal: t('Rares fortes no fim de cada Breach: experiência e Currency no chão.'), count: 3,
    tablets: [['TowerBreachAdditionalRares', 2], ['TowerBreachRareMonsterPotency', 15]], stats: [['Monster Effectiveness', 20]],
    where: t('Qualquer mapa.'), master: ['Doryani', 'DoryaniKeystone3', 'DoryaniKeystone5', 'DoryaniKeystone4', 'DoryaniKeystone1'],
    atlas: ['Moment of Risk', 'Shape the Chains', 'Essence Transference', ...HIVES], opts: { 'Shape the Chains': 'Empower Rares', 'Tear Open the Rift': 'Major Breach', 'Sole Purpose': 'Destruction' },
    core: ['The Journey Ahead', 'Nemesis Rising', ...TABLETS], coreOpts: { 'The Journey Ahead': 'Effectiveness', 'Nemesis Rising': 'Effectiveness', 'History of the Precursors': 'Cartography' } },
  { id: 'gold', name: t('Gold no mapa'), goal: t('Gold no chão junto com Wombgifts. Na Tablet, Gold é Prefix e Wombgift é Suffix: os dois cabem.'), count: 3,
    tablets: [['TowerDroppedGoldIncrease1', 30], ['TowerBreachWombgiftQuantity', 30]], stats: [['Pack Size', 25]],
    where: t('Mapas de água: Water Mastery dá 60% mais Gold neles.'), master: ['Doryani', 'DoryaniKeystone4'],
    atlas: ['Breeding Program', 'Moment of Risk', 'Shape the Chains'], opts: { 'Shape the Chains': 'Grow Quantity', 'Tear Open the Rift': 'Major Breach', 'Sole Purpose': 'Destruction' },
    core: ['Water Mastery', ...TABLETS, 'The Journey Ahead'], coreOpts: { 'Water Mastery': 'Gold', 'The Journey Ahead': 'Pack Size', 'History of the Precursors': 'Cartography' } },
];
/** O jeito de juntar com que cada farm começa. */
export const FIRST = { gold: 'gold' };

const made = new Map();
/** As duas árvores do Atlas para um jeito e um ramo: { Atlas: {w, order, opts}, Core: {...} }. O ramo do farm ganha logo os pontos a mais. */
export function atlasOf(ix, s, womb) {
  const key = `${s.id}|${womb}`;
  if (!made.has(key)) {
    const spare = fromCode(ix, EVENING)?.plan.opts ?? {}, core = Object.fromEntries(Object.entries(spare).filter(([i]) => ix.nodes.get(Number(i)).w === 'Core'));
    made.set(key, {
      Atlas: { w: 'Atlas', order: route(ix, 'Atlas', [EXTRA[womb], ...s.atlas]), opts: named(ix, { ...s.opts, 'Breeding Program': FRUIT[womb] }) },
      Core: { w: 'Core', order: route(ix, 'Core', s.core), opts: { ...core, ...named(ix, s.coreOpts) } },
    });
  }
  return made.get(key);
}

// ---------- regex ----------

/** Número de 1 a 99 ou maior, como regex: 45 -> (4[5-9]|[5-9]\d|\d{3}). */
export function atLeast(n) {
  const a = Math.floor(n / 10), b = n % 10, range = (x) => (x === 9 ? '9' : `[${x}-9]`);
  if (n < 10) return `(${range(n)}|\\d\\d)`;
  return `(${[b ? `${a}${range(b)}` : `${range(a)}\\d`, b && a < 9 ? `${range(a + 1)}\\d` : ''].filter(Boolean).join('|')}|\\d{3})`;
}
const RANGE = /\(\d+(?:\.\d+)?-\d+(?:\.\d+)?\)/;
/** O pedaço de um mod com o valor mínimo na frente. `tokenOf`: de shops-regex.js. */
export function modRegex(text, min, all, tokenOf) {
  const at = RANGE.exec(text), rest = at ? text.slice(at.index + at[0].length) : text;
  const { token } = tokenOf(rest, all.filter((x) => x !== text));
  if (!at || !(min > 0)) return token;
  return at[0] === '(1-2)' ? `${min} .*${token}` : `${atLeast(min)}%.*${token}`;
}
/** Tablets de Breach com qualquer um dos mods (ou todos, com `both`). */
export function tabletRegex(mods, all, tokenOf, both = false) {
  const parts = mods.map(([text, min]) => modRegex(text, min, all, tokenOf));
  return ['"breach tab"', ...(both ? parts.map((p) => `"${p}"`) : parts.length ? [`"${parts.join('|')}"`] : [])].join(' ');
}
/** Waystones a partir de um tier, com os números do topo do item, sem os mods marcados. */
export function stoneRegex(tier, stats, avoid, all, tokenOf) {
  const no = [...new Set(avoid.map((x) => tokenOf(x, all).token).filter(Boolean))];
  return [`"tier (${tier >= 16 ? '1[6-9]' : tier >= 10 ? `1[${tier - 10}-9]` : `[${tier}-9]|1\\d`})"`, ...stats.filter(([, n]) => n > 0).map(([name, n]) => `"${name.toLowerCase()}: \\+${atLeast(n)}%"`), no.length ? `"!${no.join('|')}"` : ''].filter(Boolean).join(' ');
}
