import { t } from './i18n.js';
// A vista "Principais": quais campos do motor aparecem, em que bloco e em que ordem.
// É só configuração: para pôr, tirar ou mudar a ordem de um campo, edite as listas abaixo.
//
// Cada linha:
//   field     nome do campo como o motor devolve (os nomes do PoB: TotalDPS, Life, FireResist...)
//   label     texto na tela (termos do jogo em inglês); sem label, o nome do campo vira palavras
//   format    'int' (padrão) | 'dec' (2 casas) | 'pct' (com %) | 'mult' (multiplicador 2 -> 200%) | 'sec' (segundos)
//   optional  true = some quando o motor não devolve o campo. Sem isto, campo que falta aparece como
//             "não calculado" (nunca como 0).
//   extra     campo ao lado do valor: { field, label, format, hideZero, sign }
//   accent    'str' | 'dex' | 'int' | 'fire' | 'cold' | 'lightning' | 'chaos' (cor da marca à esquerda)

export const MAIN_BLOCKS = [
  {
    id: 'offence',
    title: t('Ataque'),
    note: t('A skill principal (grupo e parte escolhidos em Skills).'),
    rows: [
      { field: 'TotalDPS', label: 'Total DPS', format: 'dec', big: true },
      { field: 'CombinedDPS', label: 'Combined DPS', format: 'dec', optional: true },
      { field: 'IgniteDPS', label: 'Ignite DPS', format: 'dec', optional: true, hideZero: true, accent: 'fire' },
      { field: 'IgniteMagnitudeEffect', label: 'Ignite Magnitude', format: 'mult', optional: true, hideZero: true },
      { field: 'IgniteChancePerHit', label: 'Ignite Chance', format: 'pct', optional: true, hideZero: true },
      { field: 'AreaOfEffectRadiusMetres', label: 'Area Radius (m)', format: 'dec', optional: true, hideZero: true },
      { field: 'AverageDamage', label: 'Average Damage', format: 'dec' },
      { field: 'Speed', label: 'Attack/Cast Rate', format: 'dec', extra: { field: 'Time', label: t('tempo'), format: 'sec' } },
      { field: 'CritChance', label: 'Crit Chance', format: 'pct' },
      { field: 'CritMultiplier', label: 'Crit Multiplier', format: 'mult' },
      { field: 'HitChance', label: 'Hit Chance', format: 'pct' },
      { field: 'ManaCost', label: 'Mana Cost', optional: true },
      { field: 'LifeCost', label: 'Life Cost', optional: true, hideZero: true },
      { field: 'Cooldown', label: 'Cooldown', format: 'sec', optional: true, hideZero: true },
    ],
  },
  {
    id: 'pools',
    title: t('Vida e recursos'),
    rows: [
      { field: 'Life', label: 'Life', accent: 'str', big: true, extra: { field: 'LifeUnreserved', label: t('livre') } },
      { field: 'Mana', label: 'Mana', accent: 'int', extra: { field: 'ManaUnreserved', label: t('livre') } },
      { field: 'EnergyShield', label: 'Energy Shield', accent: 'int' },
      { field: 'Spirit', label: 'Spirit', extra: { field: 'SpiritUnreserved', label: t('livre') } },
      { field: 'LifeRegenRecovery', label: 'Life Regen', format: 'dec', optional: true },
      { field: 'ManaRegenRecovery', label: 'Mana Regen', format: 'dec', optional: true },
      { field: 'EnergyShieldRecharge', label: 'ES Recharge', format: 'dec', optional: true, hideZero: true },
    ],
  },
  {
    id: 'defence',
    title: t('Defesa'),
    rows: [
      { field: 'TotalEHP', label: 'Total EHP', big: true },
      { field: 'Armour', label: 'Armour', accent: 'str', extra: { field: 'PhysicalDamageReduction', label: t('redução'), format: 'pct' } },
      { field: 'Evasion', label: 'Evasion', accent: 'dex', extra: { field: 'EvadeChance', label: 'evade', format: 'pct' } },
      { field: 'BlockChance', label: 'Block Chance', format: 'pct' },
      { field: 'FireResist', label: 'Fire Resistance', format: 'pct', accent: 'fire', extra: { field: 'FireResistOverCap', label: t('excedente'), format: 'pct', sign: true, hideZero: true } },
      { field: 'ColdResist', label: 'Cold Resistance', format: 'pct', accent: 'cold', extra: { field: 'ColdResistOverCap', label: t('excedente'), format: 'pct', sign: true, hideZero: true } },
      { field: 'LightningResist', label: 'Lightning Resistance', format: 'pct', accent: 'lightning', extra: { field: 'LightningResistOverCap', label: t('excedente'), format: 'pct', sign: true, hideZero: true } },
      { field: 'ChaosResist', label: 'Chaos Resistance', format: 'pct', accent: 'chaos', extra: { field: 'ChaosResistOverCap', label: t('excedente'), format: 'pct', sign: true, hideZero: true } },
    ],
  },
  {
    id: 'maxhit',
    title: t('Dano máximo por tipo'),
    note: t('O maior hit de cada tipo que o personagem aguenta (Maximum Hit Taken).'),
    rows: [
      { field: 'PhysicalMaximumHitTaken', label: 'Physical' },
      { field: 'FireMaximumHitTaken', label: 'Fire', accent: 'fire' },
      { field: 'ColdMaximumHitTaken', label: 'Cold', accent: 'cold' },
      { field: 'LightningMaximumHitTaken', label: 'Lightning', accent: 'lightning' },
      { field: 'ChaosMaximumHitTaken', label: 'Chaos', accent: 'chaos' },
    ],
  },
  {
    id: 'attributes',
    title: t('Atributos'),
    rows: [
      { field: 'Str', label: 'Strength', accent: 'str' },
      { field: 'Dex', label: 'Dexterity', accent: 'dex' },
      { field: 'Int', label: 'Intelligence', accent: 'int' },
    ],
  },
];

// Cartão de cada minion ou companion na vista Principais (mesmo formato de linha).
export const MINION_ROWS = [
  { field: 'PackTotalDPS', label: t('DPS do bando'), format: 'dec', big: true },
  { field: 'TotalDPS', label: t('DPS de um'), format: 'dec' },
  { field: 'AverageDamage', label: 'Average Damage', format: 'dec' },
  { field: 'Speed', label: 'Attack/Cast Rate', format: 'dec' },
  { field: 'CritChance', label: 'Crit Chance', format: 'pct', optional: true },
  { field: 'HitChance', label: 'Hit Chance', format: 'pct', optional: true },
  { field: 'Life', label: 'Life', accent: 'str', extra: { field: 'PackTotalLife', label: 'bando', hideSame: 'Life' } },
  { field: 'EnergyShield', label: 'Energy Shield', accent: 'int', optional: true, hideZero: true },
  { field: 'Armour', label: 'Armour', accent: 'str', optional: true },
  { field: 'Evasion', label: 'Evasion', accent: 'dex', optional: true },
  { field: 'FireResist', label: 'Fire Resistance', format: 'pct', accent: 'fire', optional: true },
  { field: 'ColdResist', label: 'Cold Resistance', format: 'pct', accent: 'cold', optional: true },
  { field: 'LightningResist', label: 'Lightning Resistance', format: 'pct', accent: 'lightning', optional: true },
  { field: 'ChaosResist', label: 'Chaos Resistance', format: 'pct', accent: 'chaos', optional: true },
  { field: 'Str', label: 'Strength', accent: 'str', optional: true },
  { field: 'Dex', label: 'Dexterity', accent: 'dex', optional: true },
  { field: 'Int', label: 'Intelligence', accent: 'int', optional: true },
];

// Linhas a mais no cartão do Squire: de onde vêm os atributos dele (calc/docs/squire.md).
export const SQUIRE_ROWS = [
  { field: 'AttributesFromGemLevel', label: t('Atributos pelo nível da gem'), optional: true },
  { field: 'StrFromOwner', label: t('Strength do dono'), accent: 'str', optional: true, hideZero: true },
  { field: 'DexFromOwner', label: t('Dexterity do dono'), accent: 'dex', optional: true, hideZero: true },
  { field: 'StrFromItems', label: t('Strength dos itens'), accent: 'str', optional: true },
  { field: 'DexFromItems', label: t('Dexterity dos itens'), accent: 'dex', optional: true },
  { field: 'IntFromItems', label: t('Intelligence dos itens'), accent: 'int', optional: true },
  { field: 'StrFromSocketedGems', label: t('Strength das gems'), accent: 'str', optional: true },
  { field: 'DexFromSocketedGems', label: t('Dexterity das gems'), accent: 'dex', optional: true },
  { field: 'IntFromSocketedGems', label: t('Intelligence das gems'), accent: 'int', optional: true },
  { field: 'Toughness', label: 'Toughness', format: 'pct', optional: true },
];

// O que a árvore mostra ao passar o mouse num nó: a diferença nestes campos (só os que mudam aparecem).
export const TREE_FIELDS = [
  'TotalDPS', 'CombinedDPS', 'AverageDamage', 'Speed', 'CritChance', 'CritMultiplier', 'HitChance',
  'Life', 'Mana', 'EnergyShield', 'Spirit', 'LifeRegenRecovery', 'ManaRegenRecovery',
  'TotalEHP', 'Armour', 'Evasion', 'EvadeChance', 'BlockChance', 'PhysicalDamageReduction',
  'FireResist', 'ColdResist', 'LightningResist', 'ChaosResist',
  'PhysicalMaximumHitTaken', 'FireMaximumHitTaken', 'ColdMaximumHitTaken', 'LightningMaximumHitTaken', 'ChaosMaximumHitTaken',
  'Str', 'Dex', 'Int',
];
// E estes, do minion ou companion (somados à lista acima no cartão do nó, com o nome dele).
export const TREE_MINION_FIELDS = ['PackTotalDPS', 'Life', 'Str', 'Dex', 'Int', 'Toughness'];

export function allRows() {
  return MAIN_BLOCKS.flatMap((b) => b.rows);
}
