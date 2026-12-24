// Comparar duas builds lado a lado: A é a build que está no formulário, B é a que foi fixada (ou importada).
// A vista mostra os campos principais em colunas com a diferença; o detalhamento mostra as parcelas das duas.
import { t } from './i18n.js';
import { tell } from './engine-text.js';
import { h, fill, num, signed } from './dom.js';
import { label as words } from './groups.js';
import { MAIN_BLOCKS, MINION_ROWS } from './main-fields.js';
import { fmt } from './summary.js';
import { state, hooks, describe, engineBuild } from './state.js';
import { drawBuildParts } from './compare-build.js';

let onlyDiff = false;

function deltaCells(a, b, format) {
  if (a === undefined || b === undefined) return [h('td', { class: 'c-delta muted' }, '—'), h('td', { class: 'c-pct muted' }, '')];
  const d = a - b;
  if (Math.abs(d) < 1e-9) return [h('td', { class: 'c-delta muted' }, '='), h('td', { class: 'c-pct' }, '')];
  const scale = format === 'mult' ? 100 : 1;
  const unit = format === 'pct' || format === 'mult' ? ' p.p.' : format === 'sec' ? ' s' : '';
  const shown = format ? d * scale : Math.abs(d) >= 10 ? Math.round(d) : d;
  const rel = b && format !== 'pct' && format !== 'mult' ? `${signed((d / Math.abs(b)) * 100)}%` : '';
  return [h('td', { class: `c-delta ${d > 0 ? 'up' : 'down'}` }, `${signed(shown)}${unit}`), h('td', { class: `c-pct ${d > 0 ? 'up' : 'down'}` }, rel)];
}

function rowsOf(actorKey, rows, a, b) {
  return rows.map((r) => {
    const va = a ? a[r.field] : undefined;
    const vb = b ? b[r.field] : undefined;
    if (va === undefined && vb === undefined) return null;
    if (onlyDiff && va !== undefined && vb !== undefined && Math.abs(va - vb) < 1e-9) return null;
    const selected = state.selected && state.selected.actor === actorKey && state.selected.stat === r.field;
    const cell = (v, all) => h('td', { class: 'c-val' }, v === undefined ? h('span', { class: 'm-none' }, all ? t('não calculado') : t('não tem')) : fmt(v, r.format));
    return h('tr', { class: r.accent ? `a-${r.accent}` : '' },
      h('th', { scope: 'row' }, h('button', {
        type: 'button', class: 'ghost c-name', title: t`${r.field}: parcelas das duas builds`, 'aria-pressed': String(Boolean(selected)),
        dataset: { actor: actorKey, stat: r.field }, onclick: () => hooks.select(actorKey, r.field),
      }, r.label || words(r.field))),
      cell(va, a), cell(vb, b), deltaCells(va, vb, r.format));
  }).filter(Boolean);
}

function table(title, actorKey, rows, a, b, names) {
  const body = rowsOf(actorKey, rows, a, b);
  if (!body.length) return null;
  return h('section', { class: 'c-block', 'aria-label': title },
    h('table', { class: 'c-table' },
      h('caption', { class: 'eyebrow' }, title),
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, t('Campo'))),
        h('th', { scope: 'col', class: 'c-a' }, names.a), h('th', { scope: 'col', class: 'c-b' }, names.b),
        h('th', { scope: 'col' }, 'A − B'), h('th', { scope: 'col' }, '%'))),
      h('tbody', {}, body)));
}

/**
 * Desenha a vista em `root`. `actions`: { pin, swap, drop, importB, rename(which, texto) }.
 */
export function drawCompareView(root, result, base, names, actions, warnings = []) {
  const redraw = () => drawCompareView(root, result, base, names, actions, warnings);
  const nameInput = (which, placeholder) => h('input', {
    type: 'text', class: 'c-nameinput', value: names[which], placeholder, maxlength: 40, 'aria-label': t`Nome da build ${which.toUpperCase()}`,
    onchange: (e) => { actions.rename(which, e.target.value.trim()); },
  });
  const head = h('div', { class: 'c-head' },
    h('div', { class: 'c-card c-a' },
      h('span', { class: 'c-letter' }, 'A'), nameInput('a', t('Atual')),
      h('small', {}, t`${describe(engineBuild())} · a build do formulário`)),
    h('div', { class: `c-card c-b ${state.baseline ? '' : 'is-empty'}` },
      h('span', { class: 'c-letter' }, 'B'),
      state.baseline
        ? [nameInput('b', t('Fixada')), h('small', {}, t`${describe(state.baseline.build)} · fixada`)]
        : h('small', {}, t('Nenhuma build fixada ainda.'))),
    h('div', { class: 'actions' },
      h('button', { type: 'button', title: t('Copia a build do formulário para B; depois mude A e veja a diferença'), onclick: actions.pin }, state.baseline ? t('Fixar A como B') : t('Fixar a build atual como B')),
      h('button', { type: 'button', class: state.baseline ? '' : 'primary', title: t('Importa outra build do PoB direto para B, sem mexer em A'), onclick: actions.importB }, t('Comparar com outro PoB')),
      state.baseline ? h('button', { type: 'button', class: 'ghost', title: t('A passa a ser B e B passa a ser A (B vai para o formulário)'), onclick: actions.swap }, t('Trocar A e B')) : null,
      state.baseline ? h('button', { type: 'button', class: 'ghost', onclick: actions.drop }, t('Soltar B')) : null));

  if (!state.baseline || !base) {
    fill(root, head, h('p', { class: 'hint c-empty' }, state.baseline
      ? t('Calculando B…')
      : t('Cole o código de outra build do PoB: ela fica ao lado da sua, com os números, o equipamento, as skills e a árvore, sem mexer na sua. Ou fixe a build atual como B e continue mexendo na sua.')));
    return;
  }
  const a = result.player.output || {};
  const b = base.player ? base.player.output || {} : {};
  const tables = MAIN_BLOCKS.map((blk) => table(blk.title, 'player', blk.rows, a, b, names));
  const minions = (result.minions || []).map((m, i) => {
    const other = (base.minions || []).find((x) => x.name === m.name);
    return table(m.name, `minion:${i}`, MINION_ROWS, m.output || {}, other ? other.output || {} : null, names);
  });
  const onlyB = (base.minions || []).filter((m) => !(result.minions || []).some((x) => x.name === m.name)).map((m) => m.name);
  fill(root, head,
    h('label', { class: 'cfg-check c-only' },
      h('input', { type: 'checkbox', checked: onlyDiff, onchange: (e) => { onlyDiff = e.target.checked; redraw(); } }),
      h('span', {}, t('Só o que difere'))),
    h('div', { class: 'c-grid' }, tables, minions),
    tables.every((t) => !t) && minions.every((t) => !t) ? h('p', { class: 'hint' }, t('Nenhum campo principal difere entre A e B.')) : null,
    onlyB.length ? h('p', { class: 'hint' }, t`Só em B: ${onlyB.join(', ')}.`) : null,
    h('p', { class: 'hint' }, t('Clique num campo para ver as parcelas das duas builds no detalhamento.')),
    warnings.length ? h('details', { class: 'warn-box' }, h('summary', {}, t`Avisos da importação de ${names.b} (${warnings.length})`), h('ul', { class: 'plain' }, warnings.map((w) => h('li', {}, tell(w))))) : null,
    h('div', { class: 'cb' }, drawBuildParts(names, redraw)));
}

const KIND_TITLES = { base: t('Base'), inc: 'Increased', more: 'More', override: 'Override', flag: 'Flag' };

function modKey(m) {
  return `${m.kind}|${m.source || ''}|${JSON.stringify(m.when || [])}|${m.per ? `${m.per.stat}/${m.per.div}` : ''}`;
}

function modValue(m) {
  if (!m) return h('span', { class: 'muted' }, '—');
  const unit = m.kind === 'inc' || m.kind === 'more' ? '%' : '';
  if (m.kind === 'flag') return m.applies ? t('ligado') : t('desligado');
  if (!m.applies) return h('span', { class: 'muted', title: t('O modificador existe, mas a condição dele não vale') }, t('não vale'));
  return `${m.kind === 'base' || m.kind === 'override' ? num(m.effective, true) : signed(m.effective, true)}${unit}`;
}

/** As parcelas de um campo nas duas builds: uma tabela por tipo, linhas casadas pela origem; o que difere fica marcado. */
export function bothBreakdown(a, b, names) {
  const formula = (x) => (x.override != null ? `override = ${num(x.override, true)}` : `${num(x.base, true)} × (1 + ${num(x.inc, true)}%) × ${num(x.more, true)} = ${num(x.total, true)}`);
  const totals = [[t('Base'), 'base', (v) => num(v, true)], ['Increased', 'inc', (v) => `${signed(v, true)}%`], ['More', 'more', (v) => `× ${num(v, true)}`]];
  const any = a.mods.length || b.mods.length;
  const out = [
    h('table', { class: 'c-table c-both' },
      h('thead', {}, h('tr', {}, h('th', {}), h('th', { class: 'c-a' }, names.a), h('th', { class: 'c-b' }, names.b))),
      h('tbody', {},
        h('tr', { class: 'c-total' }, h('th', { scope: 'row' }, t('Resultado')),
          h('td', {}, a.output == null ? t('sem resultado') : num(a.output, true)), h('td', {}, b.output == null ? t('sem resultado') : num(b.output, true))),
        any ? totals.map(([title, key, show]) => h('tr', { class: Math.abs((a[key] || 0) - (b[key] || 0)) > 1e-9 ? 'is-diff' : '' },
          h('th', { scope: 'row' }, title), h('td', {}, show(a[key])), h('td', {}, show(b[key])))) : null)),
    any ? h('p', { class: 'formula c-formula' }, h('code', {}, `A: ${formula(a)}`), h('code', {}, `B: ${formula(b)}`)) : h('p', { class: 'hint' }, t('Nenhum modificador com este nome em nenhuma das duas: o módulo calcula o valor a partir de outros campos.')),
  ];
  for (const kind of Object.keys(KIND_TITLES)) {
    const la = a.mods.filter((m) => m.kind === kind);
    const lb = b.mods.filter((m) => m.kind === kind);
    if (!la.length && !lb.length) continue;
    // Casa linha com linha pela origem (e condição); origens repetidas casam na ordem.
    const pool = new Map();
    for (const m of lb) { const k = modKey(m); if (!pool.has(k)) pool.set(k, []); pool.get(k).push(m); }
    const pairs = la.map((m) => { const list = pool.get(modKey(m)); return [m, list && list.length ? list.shift() : null]; });
    for (const list of pool.values()) for (const m of list) pairs.push([null, m]);
    const differs = ([x, y]) => !x || !y || x.applies !== y.applies || Math.abs((x.effective || 0) - (y.effective || 0)) > 1e-9;
    const diff = pairs.filter(differs);
    const same = pairs.filter((p) => !differs(p));
    const line = ([x, y]) => h('tr', { class: differs([x, y]) ? 'is-diff' : '' },
      h('th', { scope: 'row' }, (x || y).source || t('sem origem')), h('td', {}, modValue(x)), h('td', {}, modValue(y)));
    out.push(h('div', { class: 'mods' },
      h('h3', {}, t`${KIND_TITLES[kind]} · ${diff.length} difere${diff.length === 1 ? '' : 'm'}${same.length ? t` · ${same.length} igua${same.length === 1 ? 'l' : 'is'}` : ''}`),
      diff.length ? h('table', { class: 'c-table c-both' }, h('tbody', {}, diff.map(line))) : null,
      same.length ? h('details', { class: 'c-same' }, h('summary', {}, t`Parcelas iguais nas duas (${same.length})`), h('table', { class: 'c-table c-both' }, h('tbody', {}, same.map(line)))) : null));
  }
  return out;
}
