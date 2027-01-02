import { h, fill } from '../../js/dom.js';
import { lang as defaultLang } from '../../js/i18n.js';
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

function editor(state) {
  const { preset, mods } = state;
  const title = h('h2');
  const output = h('textarea', { readOnly: true, rows: 2, 'aria-label': 'Regex', spellcheck: false,
    onclick: e => e.target.select() });
  const message = h('span', { 'aria-live': 'polite' });
  const results = h('div', { class: 'results', 'aria-live': 'polite' });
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
    const changed = mods.some(m => !m.enabled || !Object.hasOwn(preset.values, m.id));
    if (tab === 'barya') {
      const { field, low, high } = state;
      title.textContent = field + (Number.isFinite(low + high) ? ' ' + low + (low === high ? '' : '–' + high) : '');
    } else title.textContent = changed && !preset.screen ? t('Filtro personalizado', 'Custom filter') : preset[lang];
    try {
      const filter = compile(state);
      output.value = filter.query;
      output.rows = Math.max(2, Math.ceil(filter.query.length / 68));
      copy.disabled = false;
      message.className = '';
      message.textContent = filter.query.length + ' / ' + LIMIT;
      check(results, filter, state);
    } catch (err) {
      if (!(err instanceof RangeError)) throw err;
      output.value = '';
      copy.disabled = true;
      fill(results);
      message.className = 'warn';
      message.textContent = ({
        empty: t('Marque ao menos um mod', 'Enable at least one mod'),
        level: t('Use níveis de 1 a 100 em ordem crescente', 'Use levels 1–100 in ascending order'),
        length: t('Filtro longo demais', 'Filter too long'),
      })[err.message] || t('Confira os valores mínimos', 'Check the minimum values');
    }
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
      tester(results, update)));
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
      pressed([icon(icons[key]), label], tab === key, () => choose(current[key].preset)))),
    h('div', { class: 'workbench' }, library(state.preset), editor(state)),
    h('footer', {}, t('Prévia local para o jogo em inglês. Os filtros ajudam na triagem. O preço depende dos demais mods e do mercado.',
      'Local preview for the English client. These filters help sort items. Prices depend on other mods and the market.')));
}
window.addEventListener('hashchange', () => { tab = getTab(); render(); });
render();
