// Config: as chaves do PoB em `build.config` que o motor lê hoje. Só entra aqui o que algum módulo usa;
// chave que veio numa build importada e o motor não lê aparece à parte, marcada, e pode ser removida.
// Para acrescentar um controle: uma linha em CONFIG (a chave é a do PoB, de Modules/ConfigOptions.lua).
import { h, fill } from './dom.js';
import { state, hooks } from './state.js';

const TYPES = ['Fire', 'Cold', 'Lightning', 'Chaos'];

/** type: 'select' (options: [valor, texto]), 'number', 'check'. `auto` = o que vale sem a chave. */
export const CONFIG = [
  {
    title: 'Inimigo',
    fields: [
      { key: 'enemyIsBoss', label: 'Tipo', type: 'select', auto: 'Pinnacle', options: [['None', 'Normal'], ['Boss', 'Boss'], ['Pinnacle', 'Pinnacle Boss'], ['Uber', 'Uber Pinnacle Boss']] },
      { key: 'enemyLevel', label: 'Nível', type: 'number', min: 1, max: 100, auto: 'pelo tipo' },
      { key: 'resistancePenalty', label: 'Penalidade de resistência', type: 'select', auto: -60, number: true, options: [[0, '0% (Ato 1)'], [-10, '−10%'], [-20, '−20%'], [-30, '−30%'], [-40, '−40%'], [-50, '−50%'], [-60, '−60% (mapas)']] },
      { key: 'enemyDamageType', label: 'Dano que ele causa', type: 'select', auto: 'Average', options: [['Average', 'Média'], ['Melee', 'Melee'], ['Projectile', 'Projectile'], ['Spell', 'Spell'], ['SpellProjectile', 'Spell Projectile']] },
      { key: 'enemyDistance', label: 'Distância (unidades)', type: 'number', min: 0, auto: 20 },
    ],
  },
  {
    title: 'Inimigo: defesas e dano',
    closed: true,
    fields: [
      ...TYPES.map((t) => ({ key: `enemy${t}Resist`, label: `${t} Resistance (%)`, type: 'number', auto: 'pelo tipo' })),
      { key: 'enemyArmour', label: 'Armour', type: 'number', min: 0, auto: 'pelo nível' },
      { key: 'enemyEvasion', label: 'Evasion', type: 'number', min: 0, auto: 'pelo nível' },
      { key: 'enemyPhysicalReduction', label: 'Physical Damage Reduction (%)', type: 'number', auto: 'padrão do PoB' },
      { key: 'enemyBlockChance', label: 'Block Chance (%)', type: 'number', min: 0, max: 100, auto: 'padrão do PoB' },
      { key: 'enemyCritChance', label: 'Crit Chance dele (%)', type: 'number', min: 0, max: 100, auto: 'pelo tipo' },
      { key: 'enemyCritDamage', label: 'Crit Damage dele (%)', type: 'number', min: 0, auto: 'pelo tipo' },
      { key: 'enemySpeed', label: 'Tempo entre ataques dele (ms)', type: 'number', min: 1, auto: 'pelo tipo' },
    ],
  },
  {
    title: 'Condições',
    fields: [
      { key: 'conditionLowLife', label: 'Você está em Low Life', type: 'check' },
      { key: 'conditionLowEnergyShield', label: 'Você está em Low Energy Shield', type: 'check' },
    ],
  },
  {
    title: 'EHP',
    closed: true,
    fields: [
      { key: 'EHPUnluckyWorstOf', label: 'Azar: pior de', type: 'select', auto: 1, number: true, options: [[1, 'média'], [2, 'pior de 2'], [4, 'pior de 4']] },
      { key: 'DisableEHPGainOnBlock', label: 'Não contar recuperação ao bloquear', type: 'check' },
    ],
  },
  {
    title: 'Squire',
    when: (b) => (b.companions || []).some((c) => /squire/i.test(c.skill)),
    note: 'A base do monstro do Squire não está nos dados do PoB. Sem estes números o motor não escreve Life nem as defesas dele, e conta 0 nos atributos de base. Meça no jogo (calc/docs/squire.md).',
    fields: [
      { key: 'squireBaseLife', label: 'Life de base', type: 'number', min: 0, auto: 'não informado' },
      { key: 'squireBaseMana', label: 'Mana de base', type: 'number', min: 0, auto: 'não informado' },
      { key: 'squireBaseStr', label: 'Strength de base', type: 'number', min: 0, auto: 0 },
      { key: 'squireBaseDex', label: 'Dexterity de base', type: 'number', min: 0, auto: 0 },
      { key: 'squireBaseInt', label: 'Intelligence de base', type: 'number', min: 0, auto: 0 },
      { key: 'squireBaseArmour', label: 'Armour de base', type: 'number', min: 0, auto: 'não informado' },
      { key: 'squireBaseEvasion', label: 'Evasion de base', type: 'number', min: 0, auto: 'não informado' },
      { key: 'squireSkillsUsedRecently', label: 'Skills diferentes usadas recentemente', type: 'number', min: 0, auto: 1 },
      { key: 'squireSupportGemsGiveAttributes', label: 'Supports também dão atributos', type: 'select', bool: true, auto: true, options: [[true, 'Sim (fecha com o painel do jogo)'], [false, 'Não']] },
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
    }, f.options.map(([value, text]) => h('option', { value, selected: String(value) === String(current) }, value === f.auto ? `${text} (padrão)` : text)));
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
        h('summary', {}, g.title, used ? h('span', { class: 'chip' }, `${used} definido${used > 1 ? 's' : ''}`) : null), body);
    }),
    others.length
      ? h('details', { class: 'cfg-group' },
        h('summary', {}, 'Chaves que o motor ainda não lê', h('span', { class: 'chip chip-warn' }, String(others.length))),
        h('p', { class: 'hint' }, 'Vieram com a build (config do PoB). Ficam guardadas no build.json, mas nenhum módulo do motor as usa hoje: não mudam nenhum número.'),
        h('ul', { class: 'cfg-others' }, others.map((k) => h('li', {},
          h('code', {}, k), h('span', { class: 'muted' }, String(typeof cfg[k] === 'string' && cfg[k].length > 40 ? `${cfg[k].slice(0, 40)}…` : cfg[k])),
          h('button', { type: 'button', class: 'ghost icon', title: 'Remover a chave', 'aria-label': `Remover ${k}`, onclick: () => { delete cfg[k]; redraw(); hooks.changed(); } }, '×')))))
      : null,
  );
}
