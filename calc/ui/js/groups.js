import { t } from './i18n.js';
// Como a página arruma os campos que o motor devolve. Nenhum campo é listado aqui pelo nome para existir:
// tudo o que vier aparece; estas regras só escolhem o grupo. O que nenhuma regra reconhece vai para "Outros".
// A primeira regra que casa ganha.

export const GROUPS = [
  { id: 'attributes', title: t('Atributos'), test: /^(Level|Str|Dex|Int|Omni)$|^Req(Str|Dex|Int)|Attribute/ },
  {
    id: 'defence',
    title: t('Defesas'),
    test: /Resist|Armour|Evasion|Evade|Block|Deflect|Suppress|Dodge|EHP|MaximumHitTaken|Taken|Mitigation|DamageReduction|Threshold|Avoid|Immun|Guard/,
  },
  {
    id: 'pools',
    title: t('Reservas e custos'),
    test: /^(Life|Mana|EnergyShield|Spirit|Ward|Rage)|Regen|Recovery|Recharge|Leech|Recoup|Reserv|Cost|Flask/,
  },
  { id: 'utility', title: t('Movimento e utilidade'), test: /Movement|LightRadius|Rarity|Quantity/ },
  {
    id: 'offence',
    title: t('Ataque'),
    test: /DPS|Damage|Crit|Speed|Hit|Accuracy|Dot|Bleed|Poison|Ignite|Shock|Chill|Freeze|Electrocut|Ailment|Stun|Projectile|AreaOfEffect|Duration|Cooldown|Impale|Penetrat|Cull|Exposure|Combo/,
  },
];

export const OTHER = { id: 'other', title: t('Outros') };

export function groupOf(name) {
  return GROUPS.find((g) => g.test.test(name)) || OTHER;
}

/** Nome de campo do PoB em palavras: "EnergyShieldRegen" -> "Energy Shield Regen". Termos do jogo ficam em inglês. */
export function label(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/_/g, ' ');
}

/** Cor de atributo do jogo para o campo, quando há uma óbvia (vermelho Str, verde Dex, azul Int). */
export function accent(name) {
  if (/^Str|^Life|^Armour/.test(name)) return 'str';
  if (/^Dex|^Evasion|^Evade/.test(name)) return 'dex';
  if (/^Int|^Mana|^EnergyShield/.test(name)) return 'int';
  return null;
}

/** Ordem dentro do grupo: os campos mais lidos primeiro, o resto em ordem alfabética. */
const FIRST = ['Level', 'Str', 'Dex', 'Int', 'Life', 'Mana', 'EnergyShield', 'Spirit', 'Armour', 'Evasion', 'TotalDPS', 'CombinedDPS'];

export function byImportance(a, b) {
  const [ia, ib] = [FIRST.indexOf(a), FIRST.indexOf(b)];
  if (ia !== ib) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  return a.localeCompare(b);
}
