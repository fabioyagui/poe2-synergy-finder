import { h, fill } from '../../js/dom.js';
import { league, leagueField, onLeague } from '../../js/league.js';
import { RELIC_BASES, RELIC_MODS, BARYA_BASES, BARYA_MODS, sekhemasTrade } from './sekhemas-trade.js';

const button = (text, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, text);
const field = (title, control) => h('label', {}, h('span', {}, title), control);
const option = (value, title) => h('option', { value }, title);
const supports = (m, base) => m.supported && m.bases.includes(base);

// Atalho da grade do altar. Só muda o formulário local.
export function openRelic(base, mods = {}) {
  if (RELIC_BASES.includes(base))
    document.querySelector('.sk-market')?.dispatchEvent(new CustomEvent('sekhemas:relic', { detail: { base, mods } }));
}

function relicFilters(t, update) {
  const presets = [
    [t('Meta de 234%', '234% target'), { relics: 20 }],
    [t('234% com Honra', '234% with Honour'), { relics: 20, honour: 25 }],
    [t('Relíquias e velocidade', 'Relics and speed'), { speed: 7, relics: 16 }],
    [t('Chaves e velocidade', 'Keys and speed'), { speed: 7, keys: 21 }],
    [t('Honra e resistência', 'Honour and resistance'), { honour: 36, resistance: 36 }, { honour: 25, resistance: 20 }],
    [t('Mercador', 'Merchant'), { merchant: 1, discount: 8 }],
    [t('Chefe e visão', 'Boss and vision'), { bossTaken: 21, rooms: 2 }],
    [t('Chave extra', 'Extra key'), { extraKey: 13, rooms: 4 }],
    [t('Melhorar chaves', 'Upgrade keys'), { upgrade: 7, avoid: 12 }],
  ];
  const base = h('select', { onchange: () => choose(base.value) }, RELIC_BASES.map(b => option(b, b)));
  const shortcuts = h('div', { class: 'skm-presets' });
  const rows = h('div', { class: 'skm-mods' });
  let slots = [];
  function slot(side, title, list, defaults) {
    const mods = list.filter(m => m.side === side);
    const pick = h('select', {}, option('', t('Qualquer', 'Any')), mods.map(m => option(m.id, t(m.pt, m.en))));
    const min = h('input', { type: 'number', required: true, oninput: update });
    const caption = h('span');
    const selected = () => mods.find(m => m.id === pick.value);
    function sync() {
      const mod = selected();
      min.disabled = !mod || mod.min === mod.max;
      min.min = mod?.min ?? '';
      min.max = mod?.max ?? '';
      min.step = mod?.step ?? 1;
      min.value = mod?.min ?? '';
      caption.textContent = min.disabled ? t('Valor', 'Value') : t('Mín.', 'Min.') + ' ' + mod.min + '–' + mod.max;
      min.setAttribute('aria-label', title + ' · ' + t('Mínimo', 'Minimum'));
    }
    pick.onchange = () => { sync(); update(); };
    pick.value = mods.find(m => m.id in defaults)?.id || '';
    sync();
    if (pick.value) min.value = defaults[pick.value];
    rows.append(h('div', { class: 'skm-pair' }, field(title, pick), h('label', {}, caption, min)));
    return { pick, min, selected };
  }
  function choose(name, defaults = {}) {
    base.value = name;
    const list = RELIC_MODS.filter(m => supports(m, name));
    // Duas faixas de Honra. Priorize a maior que a base pode ter.
    const fits = values => Object.entries(values).every(([id, n]) =>
      list.some(m => m.id === id && n >= m.min && n <= m.max));
    fill(shortcuts, presets.map(([text, ...choices]) => {
      const values = choices.find(fits);
      return values && button(text, () => choose(name, values));
    }), button(t('Limpar', 'Clear'), () => choose(name), 'skm-clear'));
    fill(rows);
    slots = [slot('Prefix', t('Prefixo', 'Prefix'), list, defaults), slot('Suffix', t('Sufixo', 'Suffix'), list, defaults)];
    update();
  }
  return {
    node: h('div', { class: 'skm-fields' }, h('div', {}, field('Base', base), shortcuts), rows),
    choose, focus: () => slots[0].pick.focus(),
    read() {
      const mods = {}, summary = [];
      for (const { min, selected } of slots) {
        const m = selected();
        if (!m) continue;
        if (!min.validity.valid) return null;
        mods[m.id] = min.valueAsNumber;
        const label = t(m.pt, m.en);
        const unit = label.match(/ \((%|m)\)$/)?.[1];
        const value = min.value.replace('.', t(',', '.'));
        const suffix = unit === 'm' ? ' m' : unit || '';
        summary.push(m.min === m.max ? label : label.replace(/ \((%|m)\)$/, '') + ' ≥ ' + value + suffix);
      }
      return { query: { base: base.value, mods }, summary };
    },
  };
}

function baryaFilters(t, update) {
  const ranges = [[1, 100], [1, 44], [45, 59], [60, 74], [75, 100]];
  const base = h('select', {}, BARYA_BASES.map(b => option(b, b)));
  base.value = 'Djinn Barya';
  const trials = h('select', {}, option('', t('Qualquer', 'Any')),
    ranges.slice(1).map(([a, b], i) => option(i + 1, (i + 1) + ' · ' + (b === 100 ? a + '+' : a + '–' + b))));
  trials.value = '4';
  const level = h('input', { type: 'number', step: 1, value: 80, oninput: update });
  const count = field(t('Provas por nível de área', 'Trials by area level'), trials);
  const effects = h('select', {});
  const tags = h('div', { class: 'skm-presets' });
  const filter = h('div', {}, field(t('Efeitos ativos', 'Active effects'), effects), tags);
  const help = h('p', {}, t('Para filtrar bênçãos e aflições, escolha uma Barya com a prova em andamento.',
    'For boons and afflictions, select a Barya with a trial in progress.'));
  const selected = new Set();
  function refresh() {
    for (const opt of effects.options) opt.disabled = selected.has(opt.value);
    effects.value = '';
    fill(tags, [...selected].map(name => button(name + ' ×', () => { selected.delete(name); refresh(); })));
    update();
  }
  effects.onchange = () => { if (effects.value) selected.add(effects.value); refresh(); };
  function bounds() {
    const [a, b] = ranges[count.hidden ? 0 : Number(trials.value)];
    level.min = a;
    level.max = b;
    if (!level.validity.valid) level.value = a;
  }
  trials.onchange = () => { bounds(); update(); };
  base.onchange = () => {
    count.hidden = base.value !== 'Djinn Barya';
    filter.hidden = !count.hidden;
    help.hidden = count.hidden;
    bounds();
    const list = BARYA_MODS.filter(m => supports(m, base.value));
    const groups = { Boon: t('Bênçãos', 'Boons'), Affliction: t('Aflições', 'Afflictions'), Pledge: t('Pactos', 'Pledges') };
    fill(effects, option('', t('+ Adicionar efeito', '+ Add effect')),
      Object.entries(groups).map(([key, label]) => {
        const choices = list.filter(m => m.group === key);
        return choices.length ? h('optgroup', { label }, choices.map(m => option(m.id, t(m.pt, m.en)))) : null;
      }));
    for (const id of selected) if (!list.some(m => m.id === id)) selected.delete(id);
    refresh();
  };
  base.onchange();
  return {
    node: h('div', { class: 'skm-fields' }, field(t('Moeda da prova', 'Trial coin'), base),
      h('div', { class: 'skm-mods' }, h('div', { class: 'skm-level' },
        field(t('Nível de área mínimo', 'Minimum area level'), level), count), filter, help)),
    read() {
      if (!level.validity.valid) return null;
      const query = { base: base.value, mods: Object.fromEntries([...selected].map(id => [id, 1])) };
      const summary = [];
      if (level.value) {
        query.level = level.valueAsNumber;
        summary.push(t('Nível de área', 'Area level') + ' ≥ ' + query.level);
      }
      if (!count.hidden && trials.value) {
        query.trials = Number(trials.value);
        summary.push(trials.value + t(trials.value === '1' ? ' prova' : ' provas', trials.value === '1' ? ' trial' : ' trials'));
      }
      return { query, summary: [...summary, ...selected] };
    },
  };
}

export function market(t) {
  let known, active, revision = 0, link = '';
  const result = h('div', { class: 'skm-summary' });
  const note = h('p', { role: 'status' });
  const fallback = h('input', { type: 'text', readOnly: true, hidden: true, 'aria-label': t('Link do trade', 'Trade link') });
  const copy = button(t('Copiar link', 'Copy link'), async () => {
    if (!link) return;
    const n = revision;
    try {
      await navigator.clipboard.writeText(link);
      if (n === revision) note.textContent = t('Link copiado.', 'Link copied.');
    } catch {
      if (n !== revision) return;
      fallback.value = link;
      fallback.hidden = false;
      fallback.focus();
      fallback.select();
      note.textContent = t('Pressione Ctrl+C para copiar.', 'Press Ctrl+C to copy.');
    }
  });
  const open = button(t('Abrir no trade ↗', 'Open trade ↗'), () => {
    if (link) window.open(link, '_blank', 'noopener,noreferrer');
  }, 'sk-main');

  // Compressão local assíncrona. Uma edição invalida imediatamente o link anterior.
  async function update() {
    const n = ++revision;
    link = '';
    copy.disabled = open.disabled = true;
    fallback.hidden = true;
    note.textContent = '';
    if (!active) return;
    const request = active.read();
    fill(result);
    if (!request) {
      note.textContent = t('Confira os mínimos e os intervalos indicados.', 'Check the minimums and allowed ranges.');
      return;
    }
    const { query, summary } = request;
    fill(result, h('strong', {}, query.base), h('span', {}, t('Compra imediata', 'Instant buyout')),
      h('small', {}, summary.join(' · ') || t('Só a base', 'Base only')));
    if (!known) return;
    try {
      const url = await sekhemasTrade(league(known), query);
      if (n !== revision) return;
      link = url;
      copy.disabled = open.disabled = false;
    } catch {
      if (n === revision) note.textContent = t('Revise os filtros para gerar o link.', 'Check the filters to create a link.');
    }
  }
  const relic = relicFilters(t, update);
  const barya = baryaFilters(t, update);
  const relicTab = button(t('Relíquias', 'Relics'), () => switchTo(relic));
  const baryaTab = button('Barya', () => switchTo(barya));
  function switchTo(editor) {
    active = editor;
    for (const [item, tab] of [[relic, relicTab], [barya, baryaTab]]) {
      item.node.hidden = active !== item;
      tab.setAttribute('aria-pressed', String(active === item));
    }
    update();
  }

  const where = h('div', { class: 'skm-league' }, t('Lendo liga…', 'Loading league…'));
  const box = h('section', { class: 'sk-market' },
    h('div', { class: 'skm-bar' }, h('h3', {}, t('Buscas no trade', 'Trade searches')),
      h('div', { class: 'skm-tabs' }, relicTab, baryaTab), where),
    h('div', { class: 'skm-body' }, relic.node, barya.node,
      h('div', { class: 'skm-result' }, result, h('div', { class: 'sk-actions' }, copy, open), fallback, note)));
  box.addEventListener('sekhemas:relic', e => {
    relic.choose(e.detail.base, e.detail.mods);
    switchTo(relic);
    box.scrollIntoView({ block: 'nearest' });
    relic.focus();
  });
  relic.choose('Seal Relic', { speed: 7, relics: 16 });
  switchTo(relic);
  fetch(new URL('../../data/index/trade.json', import.meta.url)).then(r => r.json()).then(index => {
    if (!index.leagues?.length) throw new Error();
    known = index.leagues;
    fill(where, leagueField(known));
    onLeague(() => box.isConnected ? update() : false);
    update();
  }).catch(() => {
    where.textContent = t('Índice de ligas indisponível.', 'League index unavailable.');
  });
  return box;
}
