// Os IDs do grupo Sanctum vêm do cache bruto data/trade/stats-poe2.json.
// O índice compacto de equipamento não inclui esse grupo. Só geramos a URL.
import { tradeUrl } from './breach-trade.js';

const small = ['Seal Relic', 'Urn Relic'];
const medium = ['Amphora Relic', 'Tapestry Relic'];
const large = ['Coffer Relic', 'Vase Relic', 'Incense Relic'];
export const RELIC_BASES = [...small, ...medium, ...large];

const saved = ['Test of Strength Barya', 'Test of Will Barya', 'Test of Cunning Barya', 'Test of Time Barya'];
export const BARYA_BASES = ['Djinn Barya', ...saved];

// Cada linha é uma família de afixos que pode aparecer neste tamanho.
// Uma redução às vezes está indexada no Trade como aumento com sinal negativo.
function affixes(bases, side, rows) {
  return rows.map(([id, stat, min, max, en, pt, invert = false]) => ({
    id, stat: 'sanctum.stat_' + stat, side, bases, min, max, en, pt, invert,
    step: id === 'roll' ? 0.1 : 1, supported: true,
  }));
}

export const RELIC_MODS = [
  ...affixes(small, 'Prefix', [
    ['speed', 1416455556, 3, 10, 'Movement Speed (%)', 'Velocidade de movimento (%)'],
    ['honour', 3970123360, 9, 30, 'Maximum Honour (%)', 'Honra máxima (%)'],
    ['restored', 1583320325, 6, 29, 'Honour restored (%)', 'Honra restaurada (%)'],
    ['life', 1200789871, 5, 25, 'Maximum Life (%)', 'Vida máxima (%)'],
    ['defences', 1016362888, 20, 70, 'Armour, Evasion and Energy Shield (%)', 'Armadura, evasão e escudo de energia (%)'],
    ['traps', 3554921410, 5, 10, 'Reduced trap damage (%)', 'Redução de dano de armadilhas (%)', true],
    ['startWater', 2393318075, 30, 59, 'Starting Sacred Water', 'Água Sagrada inicial'],
  ]),
  ...affixes(small, 'Suffix', [
    ['relics', 1680962389, 6, 20, 'Relics dropped by monsters (%)', 'Relíquias deixadas por monstros (%)'],
    ['keys', 729354668, 6, 25, 'Keys dropped by monsters (%)', 'Chaves deixadas por monstros (%)'],
    ['resistance', 2287831219, 8, 22, 'Honour Resistance (%)', 'Resistência à Honra (%)'],
    ['fountains', 2363402715, 5, 15, 'Double Sacred Water from fountains (%)', 'Água Sagrada em dobro nas fontes (%)'],
    ['waterDrops', 231205265, 5, 15, 'Double Sacred Water from monsters (%)', 'Água Sagrada em dobro de monstros (%)'],
    ['roll', 1040593638, 0.3, 0.7, 'Dodge Roll distance (m)', 'Distância da cambalhota (m)'],
    ['slow', 978111083, 8, 20, 'Reduced slowing effect on you (%)', 'Redução de lentidão sobre você (%)', true],
    ['crit', 2948404493, 12, 25, 'Reduced critical damage bonus against you (%)', 'Redução do bônus de dano crítico contra você (%)'],
  ]),
  ...affixes(medium, 'Prefix', [
    ['merchant', 290775436, 1, 1, 'Additional Merchant choice', 'Opção extra no mercador'],
    ['honour', 3970123360, 17, 45, 'Maximum Honour (%)', 'Honra máxima (%)'],
    ['restored', 1583320325, 16, 45, 'Honour restored (%)', 'Honra restaurada (%)'],
    ['bossTaken', 3226329527, 11, 30, 'Damage taken by bosses (%)', 'Dano recebido por chefes (%)'],
    ['rareTaken', 408585189, 11, 30, 'Damage taken by rare monsters (%)', 'Dano recebido por monstros raros (%)'],
    ['bossDamage', 2207905451, 5, 10, 'Reduced boss damage (%)', 'Redução do dano causado por chefes (%)', true],
    ['rareDamage', 199414195, 5, 10, 'Reduced rare monster damage (%)', 'Redução do dano causado por raros (%)', true],
  ]),
  ...affixes(medium, 'Suffix', [
    ['rooms', 386901949, 1, 2, 'Extra rooms revealed', 'Salas extras reveladas'],
    ['resistance', 2287831219, 15, 40, 'Honour Resistance (%)', 'Resistência à Honra (%)'],
    ['discount', 3096446459, 6, 10, 'Merchant discount (%)', 'Desconto no mercador (%)', true],
    ['bossHeal', 3865020351, 40, 150, 'Honour restored on boss kill', 'Honra ao matar um chefe'],
    ['shrineHeal', 2492340460, 25, 75, 'Honour restored at a Maraketh Shrine', 'Honra ao venerar um altar Maraketh'],
  ]),
  ...affixes(large, 'Prefix', [
    ['extraKey', 3170238729, 7, 16, 'Chance to gain another key (%)', 'Chance de ganhar outra chave (%)'],
    ['upgrade', 2155917449, 3, 9, 'Key upgrade on floor completion (%)', 'Melhoria de cada chave ao concluir o andar (%)'],
    ['monstersTaken', 3114474137, 11, 30, 'Damage taken by monsters (%)', 'Dano recebido por monstros (%)'],
    ['monsterDamage', 1890519597, 6, 12, 'Reduced monster damage (%)', 'Redução do dano causado por monstros (%)', true],
    ['monsterSpeed', 3909654181, 4, 7, 'Reduced monster attack, cast and movement speed (%)', 'Redução de velocidade de ataque, conjuração e movimento dos monstros (%)', true],
    ['lastHonour', 3870327403, 5, 12, 'Chance to keep 1 Honour instead of losing all (%)', 'Chance de ficar com 1 de Honra ao perder tudo (%)'],
  ]),
  ...affixes(large, 'Suffix', [
    ['rooms', 386901949, 2, 4, 'Extra rooms revealed', 'Salas extras reveladas'],
    ['maxResistance', 3096543632, 2, 5, 'Maximum Honour Resistance (%)', 'Resistência máxima à Honra (%)'],
    ['avoid', 1960517795, 6, 15, 'Chance to avoid an Affliction (%)', 'Chance de evitar uma aflição (%)'],
    ['roomWater', 4057192895, 11, 30, 'Sacred Water on room completion', 'Água Sagrada ao concluir a sala'],
    ['roomHeal', 2114314842, 10, 30, 'Honour restored on room completion', 'Honra ao concluir a sala'],
    ['keyHeal', 521869848, 25, 75, 'Honour restored on key pickup', 'Honra ao pegar uma chave'],
  ]),
];

// Só as moedas com progresso guardam efeitos. Os filtros "Has" não recebem valor.
function effects(group, entries) {
  return entries.map(([stat, name]) => ({
    id: name, stat: 'sanctum.sanctum_effect_' + stat, side: 'Effect', group,
    bases: saved, min: 1, max: 1, step: 1, en: name, pt: name, supported: true,
  }));
}

export const BARYA_MODS = [
  ...effects('Boon', [
    [59406, 'Adrenaline Vial'], [47837, 'Ahkeli\'s Guard'], [9121, 'All-Seeing Eye'],
    [6090, 'Assassin\'s Blade'], [52622, 'Balbala\'s Gift'], [41498, 'Black Pearl'],
    [60796, 'Chipped Dice'], [30042, 'Crystal Shard'], [13598, 'Dekhara\'s Necklace'],
    [45401, 'Diverted River'], [24603, 'Earned Honour'], [38167, 'Enchanted Urn'],
    [44476, 'Flooding Rivers'], [40142, 'Fountain of Youth'], [15442, 'Fright Mask'],
    [38171, 'Garukhan\'s Favour'], [3157, 'Glowing Orb'], [13820, 'Hare Foot'],
    [28826, 'Holy Water'], [4682, 'Honoured Challenger'], [44836, 'Imperial Seal'],
    [379, 'Lustrous Lacquer'], [51140, 'Lustrous Pearl'], [45428, 'Mirror of Fortune'],
    [30866, 'Moment\'s Peace'], [54204, 'Orbala Statuette'], [44077, 'Orbala\'s Leathers'],
    [29924, 'Ornate Dagger'], [31580, 'Raincaller'], [46242, 'Reparations'],
    [27130, 'Sacred Mirror'], [41741, 'Sanguine Vial'], [44243, 'Scrying Crystal'],
    [34499, 'Sekhema\'s Cloak'], [51458, 'Silver Chalice'], [24536, 'Silver Tongue'],
    [3716, 'Upward Path'], [57507, 'Viscous Ichor'], [46977, 'Wooden Effigy'],
  ]),
  ...effects('Affliction', [
    [34448, 'Black Smoke'], [40008, 'Blunt Sword'], [19039, 'Branded Balbalakh'],
    [25062, 'Chains of Binding'], [6958, 'Chiselled Stone'], [55502, 'Corrosive Concoction'],
    [32085, 'Costly Aid'], [62584, 'Dark Pit'], [41921, 'Deadly Snare'],
    [59642, 'Death Toll'], [14131, 'Deceptive Mirror'], [5501, 'Dishonoured Tattoo'],
    [35912, 'Exhausted Wells'], [28313, 'Fiendish Wings'], [18125, 'Forgotten Traditions'],
    [35767, 'Gate Toll'], [32300, 'Ghastly Scythe'], [45600, 'Glass Shard'],
    [1198, 'Golden Smoke'], [34171, 'Haemorrhage'], [62326, 'Honed Claws'],
    [359, 'Hungry Fangs'], [35578, 'Iron Manacles'], [61003, 'Leaking Waterskin'],
    [21680, 'Low Rivers'], [56996, 'Myriad Aspersions'], [43834, 'Orb of Negation'],
    [28906, 'Purple Smoke'], [56047, 'Rapid Quicksand'], [17084, 'Red Smoke'],
    [30450, 'Rusted Mallet'], [35605, 'Season of Famine'], [48487, 'Sharpened Arrowhead'],
    [16335, 'Shattered Shield'], [53929, 'Spiked Exit'], [13875, 'Spiked Shell'],
    [9350, 'Suspected Sympathiser'], [48875, 'Tattered Blindfold'], [34561, 'Trade Tariff'],
    [55120, 'Tradition\'s Demand'], [50613, 'Unassuming Brick'], [38381, 'Unquenched Thirst'],
    [9853, 'Untouchable'], [43384, 'Veiled Sight'], [24131, 'Weakened Flesh'],
    [20573, 'Winter Drought'], [30473, 'Worn Sandals'],
  ]),
  ...effects('Pledge', [
    [48548, 'Pledge to the Afflicted'], [60079, 'Pledge to the Deserted'], [62382, 'Pledge to the Guileful'],
    [27532, 'Pledge to the Powerful'],
  ]),
];

const areaMin = [1, 45, 60, 75];

// Padrões ingleses do jogo. Uma leitura parcial não pode selecionar outro mod.
export const relicPatterns = {
  speed: '#% increased Movement Speed',
  honour: '#% increased maximum Honour',
  restored: '#% increased Honour restored',
  life: '#% increased maximum Life',
  defences: '#% increased Armour, Evasion and Energy Shield',
  traps: 'Traps deal #% reduced Damage',
  startWater: 'Gain # Sacred Water at the start of the Trial',
  relics: '#% increased quantity of Relics dropped by Monsters',
  keys: '#% increased quantity of Keys dropped by Monsters',
  resistance: '#% to Honour Resistance',
  fountains: 'Fountains have #% chance to grant double Sacred Water',
  waterDrops: 'Monsters have #% chance to drop double Sacred Water',
  roll: '# metre to Dodge Roll distance',
  slow: '#% reduced Slowing Potency of Debuffs on You',
  crit: 'Hits against you have #% reduced Critical Damage Bonus',
  merchant: 'The Merchant has an additional Choice',
  bossTaken: 'Bosses take #% increased Damage',
  rareTaken: 'Rare Monsters take #% increased Damage',
  bossDamage: 'Bosses deal #% reduced Damage',
  rareDamage: 'Rare Monsters deal #% reduced Damage',
  rooms: 'An additional Room is revealed on the Trial Map',
  discount: '#% reduced Merchant Prices',
  bossHeal: 'Restore # Honour on killing a Boss',
  shrineHeal: 'Restore # Honour on venerating a Maraketh Shrine',
  extraKey: 'When you gain a Key #% chance to gain another',
  upgrade: '#% chance for each of your Keys to upgrade on completing a Floor',
  monstersTaken: 'Monsters take #% increased Damage',
  monsterDamage: 'Monsters deal #% reduced Damage',
  monsterSpeed: 'Monsters have #% reduced Attack, Cast and Movement Speed',
  lastHonour: '#% chance if you were to lose all your Honour to have 1 Honour instead',
  maxResistance: '#% to Maximum Honour Resistance',
  avoid: '#% chance to Avoid gaining an Affliction',
  roomWater: 'Gain # Sacred Water when you complete a Room',
  roomHeal: 'Restore # Honour on room completion',
  keyHeal: 'Restore # Honour on picking up a Key',
};
const normal = s => s.toLowerCase().replace(/[\s,+]/g, '');
export function fromAltar(base, lines = []) {
  const candidates = RELIC_MODS.filter(m => m.bases.includes(base));
  const matches = {};
  for (const line of lines) {
    const key = normal(line.replace(/\d+(?:\.\d+)?/, '#'));
    const mod = candidates.find(m => normal(relicPatterns[m.id]) === key ||
      (m.id === 'rooms' && key === '#additionalroomsarerevealedonthetrialmap'));
    if (!mod) continue;
    const value = Number(line.match(/\d+(?:\.\d+)?/)?.[0] ?? 1);
    if (value < mod.min || value > mod.max || !Number.isInteger(value * (mod.step === 1 ? 1 : 10))) continue;
    if (mod.side in matches) matches[mod.side] = null;
    else matches[mod.side] = [mod.id, value];
  }
  return Object.fromEntries(Object.values(matches).filter(Boolean));
}

function integer(value, min, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new RangeError('Valor fora da faixa permitida.');
  return n;
}

export function sanctumFilter(m, requested) {
  const n = Number(requested);
  if (n < m.min || n > m.max || !Number.isInteger(n * (m.step === 1 ? 1 : 10))) {
    throw new RangeError('Mínimo inválido para este modificador.');
  }
  if (m.min === m.max) return { id: m.stat };
  return { id: m.stat, value: m.invert ? { max: -n } : { min: n } };
}

export function sekhemasQuery({ base, mods = {}, level, trials }) {
  const relic = RELIC_BASES.includes(base);
  if (!relic && !BARYA_BASES.includes(base)) throw new RangeError('Base desconhecida.');
  const choices = (relic ? RELIC_MODS : BARYA_MODS).filter(m => m.bases.includes(base));
  const sides = new Set();
  const filters = Object.entries(mods).map(([id, requested]) => {
    const m = choices.find(item => item.id === id);
    if (!m?.supported) throw new RangeError('Modificador incompatível com a base.');
    if (relic && sides.has(m.side)) throw new RangeError('Escolha até um prefixo e um sufixo.');
    sides.add(m.side);
    return sanctumFilter(m, requested);
  });
  const query = { status: { option: 'securable' }, type: base, stats: [{ type: 'and', filters }] };
  if (relic) {
    if (level != null || trials != null) throw new RangeError('Nível de área e provas requerem uma Barya.');
    query.filters = { type_filters: { filters: { rarity: { option: 'magic' } } } };
  } else if (level != null || trials != null) {
    const range = { min: level == null ? 1 : integer(level, 1, 100) };
    if (trials != null) {
      if (base !== BARYA_BASES[0]) throw new RangeError('A faixa de provas se aplica à Djinn Barya.');
      // O filtro é de nível da área. O Trade não oferece um stat de número de provas.
      const count = integer(trials, 1, 4);
      range.min = Math.max(range.min, areaMin[count - 1]);
      if (count < 4) range.max = areaMin[count] - 1;
      if (range.min > range.max) throw new RangeError('Nível acima da faixa de provas.');
    }
    query.filters = { misc_filters: { filters: { area_level: range } } };
  }
  return query;
}

export async function sekhemasTrade(league, options) {
  if (typeof league !== 'string' || !league.trim()) throw new RangeError('Escolha uma liga.');
  return tradeUrl(league.trim(), sekhemasQuery(options));
}
