// Config: as chaves do PoB em `build.config` que o motor lê hoje. Só entra aqui o que algum módulo usa;
// chave que veio numa build importada e o motor não lê aparece à parte, marcada, e pode ser removida.
// Para acrescentar um controle: uma linha em CONFIG (a chave é a do PoB, de Modules/ConfigOptions.lua).
import { t } from './i18n.js';
import { h, fill } from './dom.js';
import { state, hooks } from './state.js';

const TYPES = ['Fire', 'Cold', 'Lightning', 'Chaos'];

/** type: 'select' (options: [valor, texto]), 'number', 'check'. `auto` = o que vale sem a chave. */
export const CONFIG = [
  {
    title: t('Inimigo'),
    fields: [
      { key: 'enemyIsBoss', label: t('Tipo'), type: 'select', auto: 'Pinnacle', options: [['None', 'Normal'], ['Boss', 'Boss'], ['Pinnacle', 'Pinnacle Boss'], ['Uber', 'Uber Pinnacle Boss']] },
      { key: 'enemyLevel', label: t('Nível'), type: 'number', min: 1, max: 100, auto: t('pelo tipo') },
      { key: 'resistancePenalty', label: t('Penalidade de resistência'), type: 'select', auto: -60, number: true, options: [[0, t('0% (Ato 1)')], [-10, '−10%'], [-20, '−20%'], [-30, '−30%'], [-40, '−40%'], [-50, '−50%'], [-60, t('−60% (mapas)')]] },
      { key: 'enemyDamageType', label: t('Dano que ele causa'), type: 'select', auto: 'Average', options: [['Average', t('Média')], ['Melee', 'Melee'], ['Projectile', 'Projectile'], ['Spell', 'Spell'], ['SpellProjectile', 'Spell Projectile']] },
      { key: 'enemyDistance', label: t('Distância (unidades)'), type: 'number', min: 0, auto: 20 },
    ],
  },
  {
    title: t('Inimigo: defesas e dano'),
    closed: true,
    fields: [
      ...TYPES.map((d) => ({ key: `enemy${d}Resist`, label: `${d} Resistance (%)`, type: 'number', auto: t('pelo tipo') })),
      { key: 'enemyArmour', label: 'Armour', type: 'number', min: 0, auto: t('pelo nível') },
      { key: 'enemyEvasion', label: 'Evasion', type: 'number', min: 0, auto: t('pelo nível') },
      { key: 'enemyPhysicalReduction', label: 'Physical Damage Reduction (%)', type: 'number', auto: t('padrão do PoB') },
      { key: 'enemyBlockChance', label: 'Block Chance (%)', type: 'number', min: 0, max: 100, auto: t('padrão do PoB') },
      { key: 'enemyCritChance', label: t('Crit Chance dele (%)'), type: 'number', min: 0, max: 100, auto: t('pelo tipo') },
      { key: 'enemyCritDamage', label: t('Crit Damage dele (%)'), type: 'number', min: 0, auto: t('pelo tipo') },
      { key: 'enemySpeed', label: t('Tempo entre ataques dele (ms)'), type: 'number', min: 1, auto: t('pelo tipo') },
    ],
  },
  {
    title: t('Condições'),
    fields: [
      { key: 'conditionLowLife', label: t('Você está em Low Life'), type: 'check' },
      { key: 'conditionLowEnergyShield', label: t('Você está em Low Energy Shield'), type: 'check' },
    ],
  },
  {
    title: 'Standard',
    when: (b) => (b.skills || []).some((g) => (g.gems || []).some((x) => /^(Karui|Maraketh) Standard$/.test(x.name))),
    note: t('O Warcry perto do que o Standard cria dá "+4 to Total Armour per 10 Item Armour" (Maraketh: Evasion) por 8 segundos. O PoB não calcula este buff. O texto do jogo diz "Buffs Allies": para saber se vale também para você, veja a Armour na ficha antes e depois do Warcry.'),
    fields: [
      { key: 'standardBuffActive', label: t('Buff do Standard ativo em você'), type: 'check' },
    ],
  },
  {
    title: 'Holyflame Link',
    when: (b) => (b.skills || []).some((g) => (g.gems || []).some((x) => x.name === 'Holyflame Link')),
    note: t('O alvo da link ganha Fire Damage em ataques: o da gem mais 2% da sua Life. O PoB não calcula; os números daqui fecham com o painel do Squire. Vale para o primeiro minion.'),
    fields: [
      { key: 'linkedToMinion', label: t('Link ativa no seu minion'), type: 'check' },
    ],
  },
  {
    title: 'Intimidate',
    when: (b) => (b.skills || []).some((g) => (g.gems || []).some((x) => x.name === 'Intimidate')),
    note: t('O Warcry Intimidate deixa os inimigos por perto Intimidated por 8 segundos: 10% increased Damage taken, também do seu minion.'),
    fields: [
      { key: 'conditionEnemyIntimidated', label: t('Inimigo está Intimidated'), type: 'check' },
    ],
  },
  {
    title: 'EHP',
    closed: true,
    fields: [
      { key: 'EHPUnluckyWorstOf', label: t('Azar: pior de'), type: 'select', auto: 1, number: true, options: [[1, t('média')], [2, t('pior de 2')], [4, t('pior de 4')]] },
      { key: 'DisableEHPGainOnBlock', label: t('Não contar recuperação ao bloquear'), type: 'check' },
    ],
  },
  {
    title: t('Minions e companions'),
    when: () => (state.result?.minions || []).length > 0,
    fields: [
      { key: 'minionBuffOnslaught', label: t('Seus minions estão com Onslaught'), type: 'check' },
    ],
  },
  {
    title: 'Squire',
    when: (b) => (b.companions || []).some((c) => /squire/i.test(c.skill)),
    note: t('A base do monstro do Squire não está nos dados do PoB. Sem estes números o motor não escreve Life nem as defesas dele, e conta 0 nos atributos de base. Meça no jogo (calc/docs/squire.md).'),
    fields: [
      { key: 'squireBaseLife', label: t('Life de base'), type: 'number', min: 0, auto: t('não informado') },
      { key: 'squireBaseMana', label: t('Mana de base'), type: 'number', min: 0, auto: t('não informado') },
      { key: 'squireBaseStr', label: t('Strength de base'), type: 'number', min: 0, auto: 0 },
      { key: 'squireBaseDex', label: t('Dexterity de base'), type: 'number', min: 0, auto: 0 },
      { key: 'squireBaseInt', label: t('Intelligence de base'), type: 'number', min: 0, auto: 0 },
      { key: 'squireBaseArmour', label: t('Armour de base'), type: 'number', min: 0, auto: t('não informado') },
      { key: 'squireBaseEvasion', label: t('Evasion de base'), type: 'number', min: 0, auto: t('não informado') },
      { key: 'squireSkillsUsedRecently', label: t('Skills diferentes usadas recentemente'), type: 'number', min: 0, auto: t('todas') },
      { key: 'squireRage', label: t('Rage que ele mantém (0 a 30)'), type: 'number', min: 0, max: 30, auto: 0 },
      { key: 'squireInfernalCryUptime', label: t('Golpes fortalecidos pelo Infernal Cry (%)'), type: 'number', min: 0, max: 100, auto: 0 },
      { key: 'squireSupportGemsGiveAttributes', label: t('Supports também dão atributos'), type: 'select', bool: true, auto: true, options: [[true, t('Sim (fecha com o painel do jogo)')], [false, t('Não')]] },
    ],
  },
];

const KNOWN = new Set(CONFIG.flatMap((g) => g.fields.map((f) => f.key)));

function control(f, redraw) {
  const cfg = state.build.config;
  const set = (v) => {
    if (v === undefined) delete cfg[f.key]; else cfg[f.key] = v;
    hooks.changed();
  };
  if (f.type === 'check') {
    return h('label', { class: 'cfg-check' },
      h('input', { type: 'checkbox', checked: cfg[f.key] === true, onchange: (e) => set(e.target.checked ? true : undefined) }),
      h('span', {}, f.label));
  }
  let input;
  if (f.type === 'select') {
    const current = cfg[f.key] === undefined ? f.auto : cfg[f.key];
    input = h('select', {
      onchange: (e) => { const v = f.bool ? e.target.value === 'true' : f.number ? Number(e.target.value) : e.target.value; set(v === f.auto ? undefined : v); },
    }, f.options.map(([value, text]) => h('option', { value, selected: String(value) === String(current) }, value === f.auto ? t`${text} (padrão)` : text)));
  } else {
    input = h('input', {
      type: 'number', step: 'any', min: f.min, max: f.max, value: cfg[f.key] === undefined ? '' : cfg[f.key],
      placeholder: typeof f.auto === 'number' ? String(f.auto) : f.auto,
      oninput: (e) => { const v = e.target.value === '' ? undefined : Number(e.target.value); if (v === undefined || Number.isFinite(v)) set(v); },
    });
  }
  return h('label', { class: 'cfg-field' }, h('span', {}, f.label), input);
}

export function drawConfig(el) {
  const redraw = () => drawConfig(el);
  const cfg = state.build.config;
  const others = Object.keys(cfg).filter((k) => !KNOWN.has(k)).sort();
  fill(el,
    ...CONFIG.filter((g) => !g.when || g.when(state.build)).map((g) => {
      const used = g.fields.filter((f) => cfg[f.key] !== undefined).length;
      const body = [g.note ? h('p', { class: 'hint' }, g.note) : null, h('div', { class: 'cfg-fields' }, g.fields.map((f) => control(f, redraw)))];
      return h('details', { class: 'cfg-group', open: !g.closed || used > 0 },
        h('summary', {}, g.title, used ? h('span', { class: 'chip' }, t`${used} definido${used > 1 ? 's' : ''}`) : null), body);
    }),
    others.length
      ? h('details', { class: 'cfg-group' },
        h('summary', {}, t('Chaves que o motor ainda não lê'), h('span', { class: 'chip chip-warn' }, String(others.length))),
        h('p', { class: 'hint' }, t('Vieram com a build (config do PoB). Ficam guardadas no build.json, mas nenhum módulo do motor as usa hoje: não mudam nenhum número.')),
        h('ul', { class: 'cfg-others' }, others.map((k) => h('li', {},
          h('code', {}, k), h('span', { class: 'muted' }, String(typeof cfg[k] === 'string' && cfg[k].length > 40 ? `${cfg[k].slice(0, 40)}…` : cfg[k])),
          h('button', { type: 'button', class: 'ghost icon', title: t('Remover a chave'), 'aria-label': t`Remover ${k}`, onclick: () => { delete cfg[k]; redraw(); hooks.changed(); } }, '×')))))
      : null,
  );
}
