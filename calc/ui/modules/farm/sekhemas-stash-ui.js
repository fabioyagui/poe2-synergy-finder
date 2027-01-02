import { h, fill } from '../../js/dom.js';
import { lang as defaultLang } from '../../js/i18n.js';
import { buildIndex } from '../../js/trade.js';
import { tradeUrl } from './breach-trade.js';
import { tradeChoices } from './sekhemas-stash-trade.js';
import { LIMIT, presets, setup, optionsFor, describe, compile, inspectItem } from './sekhemas-stash.js';

const root = document.getElementById('stash');
let lang = defaultLang;
const t = (pt, en) => lang === 'pt' ? pt : en;
const names = () => ({ jewels: t('Joias', 'Jewels'), relics: t('Relíquias', 'Relics'), barya: 'Baryas' });
const icons = { jewels: 'Ruby', relics: 'enchanted-urn', barya: 'barya' };
const getTab = () => Object.hasOwn(presets, location.hash.slice(1)) ? location.hash.slice(1) : 'jewels';
const current = Object.fromEntries(Object.entries(presets).map(([key, list]) => [key, setup(list[0])]));
let tab = getTab(), pasted = '';
const states = new Map();
const button = (label, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, label);
const field = (label, child) => h('label', { class: 'field' }, h('span', {}, label), child);
const select = (list, value, onchange) => h('select', { onchange: e => onchange(e.target.value) },
  list.map(([id, label]) => h('option', { value: id, selected: id === value }, label)));
const number = (value, min, max, step, change) => h('input', {
  type: 'number', min, max, step, value: Number.isFinite(value) ? value : '',
  oninput: e => change(e.target.valueAsNumber),
});
const pressed = (label, active, onClick) => h('button', {
  type: 'button', 'aria-pressed': String(active), onclick: onClick,
}, label);

// Use the local tree atlas. The names and controls still work without the optional art pack.
let atlas;
function icon(name) {
  const frame = h('span', { class: 'gem', 'aria-hidden': 'true' }, name.charAt(0).toUpperCase());
  if (/^[A-Z]/.test(name)) {
    atlas ??= Promise.all([fetch('art/art.json').then(r => r.json()), (async () => {
      const image = new Image();
      image.src = 'art/frames.webp';
      await image.decode();
      return image;
    })()]).catch(() => null);
    atlas.then(data => {
      const rect = data?.[0].frames?.[name];
      if (!rect) return;
      const c = h('canvas', { width: 96, height: 96 });
      c.getContext('2d').drawImage(data[1], ...rect, 0, 0, 96, 96);
      fill(frame, c);
    });
  } else {
    const src = name === 'barya' ? 'art/ui/trial-sekhemas.webp' : 'modules/farm/art/sekhemas/' + name + '.webp';
    const img = h('img', { alt: '', onload: () => fill(frame, img) });
    img.src = src;
  }
  return frame;
}

function choose(preset) {
  tab = preset.category;
  if (!states.has(preset)) states.set(preset, setup(preset));
  current[tab] = states.get(preset);
  if (getTab() !== tab) history.replaceState(null, '', location.pathname + '#' + tab);
  render();
}
function baseName(p) {
  if (p.screen) return p.category === 'jewels' ? 'Ruby · Emerald · Sapphire' : t('Todas as bases', 'All bases');
  if (p.category === 'barya') return t('Qualquer Barya', 'Any Barya');
  if (p.category === 'relics') return p.bases.map(b => b.split(' ')[0]).join(' · ');
  return p.base;
}
function library(preset) {
  const list = presets[tab];
  const rows = list.map(p => h('button', { class: 'recipe', type: 'button', 'aria-pressed': String(p === preset),
    onclick: () => choose(p) }, icon(p.icon), h('span', {}, h('small', {}, baseName(p)), h('strong', {}, p[lang])),
    h('span', { class: 'arrow' }, '›')));
  const panel = h('aside', {}, h('h2', {}, t('Filtros rápidos', 'Quick filters'), h('small', {}, String(list.length))),
    h('div', { class: 'recipes' }, rows),
    h('div', { class: 'mobile' }, select(list.map((p,i) => [String(i), baseName(p) + ' · ' + p[lang]]),
      String(list.indexOf(preset)), i => choose(list[i]))));
  const previous = root.querySelector('.recipes');
  requestAnimationFrame(() => {
    const box = panel.querySelector('.recipes');
    box.scrollTop = previous?.scrollTop || 0;
    const selected = rows[list.indexOf(preset)];
    if (selected.offsetTop < box.scrollTop || selected.offsetTop + selected.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = selected.offsetTop;
  });
  return panel;
}

function levelFields(state, update) {
  const low = number(state.low, 1, 100, 1, v => { state.low = v; update(); });
  const high = number(state.high, 1, 100, 1, v => { state.high = v; update(); });
  return h('div', { class: 'levels' },
    h('div', { class: 'row' },
      field(t('Linha do item', 'Item line'), select(['Item Level','Area Level'].map(s => [s,s]),
        state.field, value => { state.field = value; update(); })),
      field(t('De', 'From'), low), field(t('Até', 'To'), high)),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!state.levelOnly, onchange: e => {
      state.levelOnly = e.target.checked;
      render();
    } }), t('Buscar só pelo nível, sem exigir o nome Barya', 'Search by level alone, without the Barya name')),
    h('p', {}, t('Item Level é o nível da moeda. Area Level é o nível da área da prova. Para um nível exato, repita o mesmo número nos dois campos.',
      'Item Level describes the coin. Area Level describes the trial area. Enter the same number twice for an exact level.')));
}

function slot(state, m, i, update) {
  const choices = optionsFor(state.preset, i);
  const editable = choices.length > 1;
  const title = m.side && !state.preset.screen ? t(i ? 'Sufixo' : 'Prefixo', m.side) : 'Mod ' + (i + 1);
  const toggle = h('input', { type: 'checkbox', checked: m.enabled, onchange: e => {
    m.enabled = e.target.checked;
    render();
  } });
  const picker = editable && select(choices.map(a => [a.id, a[lang] || a.text]), m.id, id => {
    const next = choices.find(a => a.id === id);
    const original = presets[tab].find(p => p.base === state.preset.base && Object.hasOwn(p.values, id));
    state.mods[i] = { ...next, value: original?.values[id] ?? next.min, enabled: true };
    render();
  });
  if (picker) picker.setAttribute('aria-label', title);
  const preview = h('div', { class: 'mod-line' }, describe(m));
  const roll = m.min !== m.max && number(m.value, m.min, m.max, m.step, v => {
    m.value = v;
    preview.textContent = Number.isFinite(v) ? describe(m) : m.text;
    update();
  });
  if (roll) {
    roll.disabled = !m.enabled;
    roll.title = m.min + ' – ' + m.max;
  }
  return h('div', { class: 'slot' + (m.enabled ? '' : ' off') },
    h('label', { class: 'check' }, toggle, title),
    h('div', { class: 'mod' }, picker, preview),
    roll ? field(t('Mínimo', 'Minimum'), roll) : h('small', {}, t('Fixo', 'Fixed')));
}

function tester(results, update) {
  const area = h('textarea', { rows: 2, value: pasted, maxLength: 20000, spellcheck: false,
    'aria-label': t('Item em inglês', 'English item'),
    placeholder: t('No jogo, passe o mouse sobre um item e use Ctrl+C. Cole aqui com Ctrl+V.',
      'Hover an item in game and press Ctrl+C. Paste here with Ctrl+V.'),
    oninput: e => { pasted = e.target.value; update(); } });
  return h('section', { class: 'tester' },
    h('div', { class: 'between' }, h('h2', {}, t('Conferir um item', 'Test an item')),
      button(t('Limpar', 'Clear'), () => { area.value = pasted = ''; update(); area.focus(); }, 'ghost')),
    area, results);
}

function check(results, filter, state) {
  if (!pasted.trim()) return fill(results);
  const { missing, levels } = inspectItem(pasted, filter);
  const hits = Object.values(presets).flat().filter(p => !inspectItem(pasted, compile(setup(p))).missing.length);
  const missed = missing.map(term => {
    const i = filter.terms.indexOf(term);
    if (!i && !state.levelOnly) return state.base || baseName(state.preset);
    if (term.startsWith('!')) return t('Excluir Time-Lost', 'Exclude Time-Lost');
    if (tab === 'barya') return state.field + ' ' + state.low + '–' + state.high;
    const active = state.mods.filter(m => m.enabled);
    return state.any ? active.map(describe).join(t(' ou ', ' or ')) : describe(active[i - filter.terms.length + active.length]);
  });
  fill(results, h('strong', { class: missing.length ? 'warn' : 'ok' },
    missing.length ? t('Fora do filtro', 'No match') : t('Passa no filtro', 'Match')),
    levels.length && h('span', {}, levels.join(' · ')) || null, missed.length > 0 && h('p', {},
      t('Confira ', 'Check '), missed.join(' · ')),
    hits.length > 0 && h('div', { class: 'matches' }, t('Filtros originais que combinam', 'Matching default filters'),
      hits.map(p => button(p[lang], () => { states.delete(p); choose(p); }))));
}

// Use the same local catalog and initial league as Hideout. Changing the dropdown
// here only affects this tab. The official site is contacted only by following the link.
let tradeIndex, tradeLeague, loading = true;
function loadTrade() {
  loading = true;
  fetch(new URL('../../data/index/trade.json', import.meta.url)).then(async response => {
    if (!response.ok) throw new Error();
    const index = buildIndex(await response.json());
    if (!index.leagues?.length) throw new Error();
    let saved;
    try {
      saved = localStorage.getItem('calc-ui:league');
      const custom = JSON.parse(localStorage.getItem('calc-ui:leagues') || '[]');
      if (saved && !index.leagues.includes(saved) && Array.isArray(custom) && custom.includes(saved)) index.leagues.push(saved);
    } catch { /* No saved league. */ }
    tradeLeague = index.leagues.includes(saved) ? saved : index.leagues[0];
    tradeIndex = index;
  }).catch(() => { tradeIndex = null; }).finally(() => {
    loading = false;
    root.querySelector('.trade')?.dispatchEvent(new Event('catalog'));
  });
}

function tradePanel(state) {
  const node = h('section', { class: 'trade', oncatalog: update });
  let revision = 0;
  const info = text => h('p', { class: 'trade-info' }, text);
  function update() {
    const id = ++revision;
    // Drop the previous href synchronously, including during invalid edits.
    if (loading) return fill(node, info(t('Lendo liga…', 'Loading league…')));
    if (!tradeIndex) return fill(node, info(t('Catálogo local do Trade indisponível.', 'Local trade index unavailable.')),
      button(t('Tentar de novo', 'Retry'), () => { loadTrade(); update(); }));
    let choices;
    try {
      choices = tradeChoices(tradeIndex, state);
    } catch (err) {
      return fill(node, info(err.message === 'stat'
        ? t('Mod ausente no catálogo do Trade. Confira a seleção.', 'Mod missing from the trade index. Check the selection.')
        : t('Ajuste o filtro para gerar o link.', 'Adjust the filter to generate a link.')));
    }
    const { preset } = state;
    const { type, query } = choices.find(c => c.type === state.tradeBase) || choices[0];
    const all = state.levelOnly ? t('Qualquer item', 'Any item') : preset.screen && tab === 'jewels'
      ? t('Todas as joias', 'All jewels') : baseName(preset);
    const league = select(tradeIndex.leagues.map(l => [l,l]), tradeLeague, v => { tradeLeague = v; update(); });
    const base = choices.length > 1 ? select(choices.map(c => [c.type, c.type || all]), type,
      v => { state.tradeBase = v; update(); }) : h('strong', {}, type || all);
    const note = info('');
    if (state.levelOnly) note.textContent = t('Apenas nível. A busca inclui itens fora das Baryas.', 'Level only. Other item types are included.');
    else if (!type && preset.screen && tab === 'jewels') note.textContent =
      t('A busca geral pode incluir Time-Lost. Escolha uma base para restringir.', 'All jewels may include Time-Lost. Pick a base to narrow the search.');
    else if (type && !state.base && choices[0].type) note.textContent =
      t('O Trade busca uma base por vez. Escolha a que deseja acima.', 'Trade searches one base at a time. Pick one above.');
    if (state.mods.some(m => m.enabled && m.id === 'rooms' && m.value > 1)) {
      note.textContent += ' ' + t('Confira o número de salas no anúncio.', 'Check the room count on the listing.');
    }
    const open = h('a', { class: 'button primary', target: '_blank', rel: 'noopener noreferrer',
      'aria-disabled': 'true' }, t('Abrir no Trade ↗', 'Open on Trade ↗'));
    const fallback = h('input', { readOnly: true, hidden: true, 'aria-label': 'Trade URL' });
    const copy = button(t('Copiar link', 'Copy link'), async () => {
      try {
        await navigator.clipboard.writeText(open.href);
        copy.textContent = t('Copiado ✓', 'Copied ✓');
      } catch {
        fallback.value = open.href;
        fallback.hidden = false;
        fallback.select();
        copy.textContent = t('Use Ctrl+C', 'Press Ctrl+C');
      }
    }, 'ghost');
    copy.disabled = true;
    fill(node, h('div', { class: 'between' }, h('h2', {}, 'Trade · Instant Buyout'), copy),
      h('div', { class: 'trade-row' }, field(t('Liga', 'League'), league), field(t('Base no Trade', 'Trade base'), base), open),
      note, fallback);
    tradeUrl(tradeLeague, query).then(url => {
      if (id !== revision) return;
      open.href = url;
      open.removeAttribute('aria-disabled');
      copy.disabled = false;
    }).catch(() => {
      if (id === revision) note.textContent = t('Falha ao gerar o link localmente.', 'Could not generate a local link.');
    });
  }
  return { node, update };
}

function editor(state) {
  const { preset, mods } = state;
  const trade = tradePanel(state);
  const title = h('h2');
  const output = h('textarea', { readOnly: true, rows: 2, 'aria-label': 'Regex', spellcheck: false,
    onclick: e => e.target.select() });
  const message = h('span', { 'aria-live': 'polite' });
  const results = h('div', { class: 'results', 'aria-live': 'polite' });
  let filter;
  const testItem = () => filter ? check(results, filter, state) : fill(results);
  const copyLabel = t('Copiar regex', 'Copy regex');
  const copy = button(copyLabel, async () => {
    try {
      await navigator.clipboard.writeText(output.value);
      copy.textContent = t('Copiada ✓', 'Copied ✓');
    } catch {
      output.focus();
      output.select();
      message.textContent = t('Use Ctrl+C', 'Press Ctrl+C');
    }
  }, 'primary');
  function update() {
    copy.textContent = copyLabel;
    trade.update();
    const changed = mods.some(m => !m.enabled || !Object.hasOwn(preset.values, m.id));
    if (tab === 'barya') {
      const { field, low, high } = state;
      title.textContent = field + (Number.isFinite(low + high) ? ' ' + low + (low === high ? '' : '–' + high) : '');
    } else title.textContent = changed && !preset.screen ? t('Filtro personalizado', 'Custom filter') : preset[lang];
    try {
      filter = compile(state);
      output.value = filter.query;
      output.rows = Math.max(2, Math.ceil(filter.query.length / 68));
      copy.disabled = false;
      message.className = '';
      message.textContent = filter.query.length + ' / ' + LIMIT;
    } catch (err) {
      if (!(err instanceof RangeError)) throw err;
      filter = null;
      output.value = '';
      copy.disabled = true;
      message.className = 'warn';
      message.textContent = ({
        empty: t('Marque ao menos um mod', 'Enable at least one mod'),
        level: t('Use níveis de 1 a 100 em ordem crescente', 'Use levels 1–100 in ascending order'),
        length: t('Filtro longo demais', 'Filter too long'),
      })[err.message] || t('Confira os valores mínimos', 'Check the minimum values');
    }
    testItem();
  }
  const bases = preset.bases.map(b => [b,b]);
  if (bases.length > 1) bases.unshift(['', baseName(preset)]);
  const basePicker = select(bases, state.base, v => { state.base = v; render(); });
  basePicker.disabled = !!state.levelOnly;
  const content = h('article', {},
    h('header', { class: 'item ' + tab }, title),
    h('div', { class: 'inside' },
      h('div', { class: 'options' }, icon(state.base && tab === 'jewels' ? state.base : preset.icon),
        preset.screen ? field(baseName(preset), h('strong', {}, t('Qualquer mod marcado', 'Any checked mod'))) :
        field(t('Base do item', 'Item base'), bases.length === 1 ? h('strong', {}, state.base) : basePicker),
        !preset.screen && mods.length > 0 && h('div', { class: 'segment' },
          [false, true].map(any => pressed(any ? t('Qualquer', 'Any mod') : t('Todos', 'All mods'), any === state.any,
            () => { state.any = any; render(); }))),
        button(t('Restaurar', 'Reset'), () => { states.delete(preset); choose(preset); }, 'ghost')),
      mods.length ? mods.map((m, i) => slot(state, m, i, update)) : levelFields(state, update),
      h('section', { class: 'search' },
        h('div', { class: 'between' }, h('h2', {}, t('Busca no baú', 'Stash search')), message),
        output, h('div', { class: 'between' }, h('p', {}, t('No baú em inglês, use ', 'In the English stash, press '),
          h('kbd', {}, 'Ctrl+F'), ' → ', h('kbd', {}, 'Ctrl+V')), copy)),
      trade.node, tester(results, testItem)));
  update();
  return content;
}

function render() {
  const state = current[tab];
  states.set(state.preset, state);
  document.documentElement.lang = lang === 'pt' ? 'pt-BR' : 'en';
  const title = t('Filtros do baú', 'Stash filters');
  document.title = 'Hideout · ' + title + ' · ' + names()[tab];
  fill(root, h('header', { class: 'mast' }, h('span', {}, 'Hideout'), h('h1', {}, title),
    button(lang === 'pt' ? 'EN' : 'PT', () => { lang = lang === 'pt' ? 'en' : 'pt'; render(); }, 'ghost')),
    h('nav', {}, Object.entries(names()).map(([key, label]) =>
      pressed([icon(icons[key]), label], tab === key, () => choose(current[key].preset))),
      button(t('Catalogar', 'Scan stash'), () => {
        const url = new URL('./stash-catalog.html', import.meta.url);
        if (window === window.top) window.open(url, '_blank', 'noopener');
        else location.assign(url);
      })),
    h('div', { class: 'workbench' }, library(state.preset), editor(state)),
    h('footer', {}, t('Prévia local para o jogo em inglês. Os filtros ajudam na triagem. O preço depende dos demais mods e do mercado.',
      'Local preview for the English client. These filters help sort items. Prices depend on other mods and the market.')));
}
window.addEventListener('hashchange', () => { tab = getTab(); render(); });
render();
loadTrade();
