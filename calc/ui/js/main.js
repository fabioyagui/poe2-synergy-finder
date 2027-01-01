// A calculadora: formulário da build -> motor (WASM) -> resultado, comparação com o "antes" e detalhamento.
// A tela é dirigida pelos dados: mostra qualquer campo que o motor devolver (veja groups.js).
import { h, fill, $, num, signed, pct } from './dom.js';
import { GROUPS, OTHER, groupOf, label, accent, byImportance } from './groups.js';
import * as engineHost from './engine.js';
import { showGabarito } from './gabarito.js';
import { state, hooks, blankBuild, normalise, engineBuild, describe } from './state.js';
import { drawSummary, drawMinions } from './summary.js';
import * as skills from './skills.js';
import * as items from './items.js';
import * as squireKit from './squire-kit.js';
import * as gearView from './gear.js';
import { drawConfig } from './config.js';
import * as treeView from './tree.js';
import * as exporter from './export.js';
import * as unmodelledView from './unmodelled.js';
import { drawCompareView, bothBreakdown } from './compare.js';
import * as market from './market.js';
import * as medals from './medals.js';
import * as leveling from './leveling.js';
import { addView, showView, reveal, openFromAddress, refreshOpen } from './views.js';
import { synergyView } from './synergy.js';
import { t, lang, LANGS, setLang, translatePage } from './i18n.js';
import { GAME_ART, OWN_BUILD } from './site.js';
import { tell } from './engine-text.js';

const STORE = 'calc-ui:v2';
const KINDS = [['base', 'base'], ['inc', 'increased'], ['more', 'more'], ['override', 'override'], ['flag', 'flag']];
const KIND_TITLES = { base: t('Base'), inc: 'Increased', more: 'More', override: 'Override', flag: 'Flag' };

let classes = [];
let engine = null;
let token = 0;
/** Avisos da última importação do PoB (ficam à vista até a próxima build). */
let importWarnings = [];
/** Os da build B. */
let baselineWarnings = [];
/** Para onde vai a próxima importação do PoB: 'a' (o formulário) ou 'b' (a build fixada da comparação). */
let firstCalcMs = null;
let importTarget = 'a';
/** Peças do Squire lidas do arquivo do PoB nesta importação, e o campo que as lê. */
let importKit = null;
let importPicker = null;
/** Nomes das duas builds da comparação. */
const names = { a: t('Atual'), b: t('Fixada') };

// ---------- build ----------

function save() {
  squireKit.remember(state.build);
  try {
    localStorage.setItem(STORE, JSON.stringify({
      build: leveling.pack(), baseline: state.baseline && state.baseline.build, view: state.resultView, warnings: importWarnings, baselineWarnings, names,
    }));
  } catch { /* sem armazenamento: a página funciona igual, só não lembra */ }
}

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved && saved.build && typeof saved.build.class === 'string') {
      state.build = normalise(saved.build);
      squireKit.remember(state.build);
      if (saved.baseline) state.baseline = { build: saved.baseline, result: null, label: describe(saved.baseline) };
      if (saved.names) Object.assign(names, { a: String(saved.names.a || t('Atual')), b: String(saved.names.b || t('Fixada')) });
      if (['all', 'compare', 'minions'].includes(saved.view)) state.resultView = saved.view;
      if (Array.isArray(saved.warnings)) importWarnings = saved.warnings;
      if (Array.isArray(saved.baselineWarnings)) baselineWarnings = saved.baselineWarnings;
    }
  } catch { /* estado guardado ilegível: começa do padrão */ }
}

// ---------- formulário ----------

function fillClassSelects() {
  const names = classes.map((c) => c.name);
  const all = names.includes(state.build.class) ? names : [...names, state.build.class];
  $('classSelect').replaceChildren(...all.map((n) => h('option', { value: n, selected: n === state.build.class }, n)));
  fillAscendancies();
}

function fillAscendancies() {
  const cls = classes.find((c) => c.name === state.build.class);
  const list = cls ? cls.ascendancies || [] : [];
  const current = state.build.ascendancy;
  const all = current && !list.includes(current) ? [...list, current] : list;
  $('ascSelect').replaceChildren(
    h('option', { value: '', selected: !current }, t('Nenhuma')),
    ...all.map((n) => h('option', { value: n, selected: n === current }, n)),
  );
}

function modRow(mod, index) {
  const conditional = (mod.when && mod.when.length) || mod.per;
  return h('div', { class: 'mod-row', role: 'group', 'aria-label': t`Modificador ${index + 1}` },
    h('input', {
      type: 'text', class: 'mod-stat', value: mod.stat || '', placeholder: t('Stat (ex.: Life)'), 'aria-label': 'Stat',
      autocomplete: 'off', spellcheck: false, list: 'statNames', dataset: { mod: index },
      oninput: (e) => { mod.stat = e.target.value; changed(); },
    }),
    h('select', { 'aria-label': t('Tipo'), onchange: (e) => { mod.kind = e.target.value; changed(); } },
      KINDS.map(([value, text]) => h('option', { value, selected: (mod.kind || 'base') === value }, text))),
    h('input', {
      type: 'number', class: 'mod-value', step: 'any', value: Number.isFinite(mod.value) ? mod.value : '', placeholder: '0',
      'aria-label': t('Valor'), dataset: { modValue: index },
      oninput: (e) => { mod.value = e.target.value === '' ? NaN : Number(e.target.value); changed(); },
    }),
    h('button', {
      type: 'button', class: 'ghost icon', title: t('Remover modificador'), 'aria-label': t`Remover modificador ${index + 1}`,
      onclick: () => { state.build.mods.splice(index, 1); drawMods(); changed(); $('addMod').focus(); },
    }, '×'),
    conditional ? h('small', { class: 'mod-note' }, t('Tem condição ou "por X" (veio do build.json; mantido).')) : null,
  );
}

function drawMods() {
  const list = $('modList');
  list.replaceChildren(...state.build.mods.map(modRow));
  if (!state.build.mods.length) list.append(h('p', { class: 'hint' }, t('Nenhum. Exemplo: Life, increased, 20.')));
}

function addMod(stat = '') {
  state.build.mods.push({ stat, kind: stat ? 'inc' : 'base', value: NaN, source: 'Custom' });
  drawMods();
  const index = state.build.mods.length - 1;
  const target = document.querySelector(stat ? `[data-mod-value="${index}"]` : `[data-mod="${index}"]`);
  if (target) target.focus();
  changed();
}

function companionBox(c, ci, redraw) {
  const groupsEl = h('div', { class: 'skills' });
  const slotsEl = h('div', {});
  const box = h('div', { class: 'companion', role: 'group', 'aria-label': c.skill },
    h('div', { class: 'companion-head' },
      h('strong', {}, c.skill),
      h('label', { class: 'mini' }, h('span', {}, t('Nível da gem')),
        h('input', { type: 'number', min: 1, max: 40, step: 1, value: c.level, oninput: (e) => { const v = Math.round(Number(e.target.value)); if (v >= 1 && v <= 40) { c.level = v; changed(); } } })),
      h('label', { class: 'mini' }, h('span', {}, t('Qualidade')),
        h('input', { type: 'number', min: 0, max: 40, step: 1, value: c.quality, oninput: (e) => { const v = Math.round(Number(e.target.value)); if (v >= 0 && v <= 40) { c.quality = v; changed(); } } })),
      h('button', { type: 'button', class: 'ghost icon', title: t('Remover o companion'), 'aria-label': t`Remover ${c.skill}`, onclick: () => { state.build.companions.splice(ci, 1); redraw(); changed(); } }, '×')),
    h('h4', { class: 'eyebrow' }, t('Skills dele')), groupsEl,
    h('h4', { class: 'eyebrow' }, t('Equipamento dele')), /squire/i.test(c.skill) ? squireKit.kitBar(c, redraw) : null, slotsEl);
  skills.drawGroups(groupsEl, `c${ci}`, c.skills, false);
  items.drawSlots(slotsEl, c.items, items.COMPANION_SLOTS, state.build.level, c.skill);
  return box;
}

function drawCompanions() {
  const list = state.build.companions;
  $('companionsEditor').replaceChildren(
    ...list.map((c, ci) => companionBox(c, ci, () => { drawCompanions(); drawConfigEditor(); })),
    list.some((c) => c.skill === 'Summon Squire') ? '' : h('button', {
      type: 'button',
      onclick: () => {
        list.push({ skill: 'Summon Squire', level: 20, quality: 0, items: [], skills: [] });
        engineHost.need('skills', 'items', 'minions');
        drawCompanions(); drawConfigEditor(); changed();
      },
    }, t('Adicionar Summon Squire')),
  );
}

function drawItems() {
  // Os sockets de joia vêm do índice da árvore, que só é lido quando a seção Itens está aberta.
  items.drawPlayerItems($('itemsEditor'), state.build, $('secItems').open);
}

function drawConfigEditor() {
  drawConfig($('configEditor'));
}

/** Os resumos ao lado de cada título (para ver a build com as seções fechadas). */
function drawSums() {
  const b = state.build;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  $('sumChar').textContent = `${b.ascendancy || b.class} ${b.level}`;
  const groups = b.skills.filter((g) => g.gems.length).length;
  $('sumSkills').textContent = groups ? plural(groups, t('grupo'), t('grupos')) : t('nenhuma');
  $('sumItems').textContent = b.items.length ? plural(b.items.length, t('item'), t('itens')) : t('nenhum');
  $('sumCompanions').textContent = b.companions.length ? b.companions.map((c) => c.skill).join(', ') : t('nenhum');
  const cfg = Object.keys(b.config).length;
  $('sumConfig').textContent = cfg ? plural(cfg, t('chave'), t('chaves')) : t('padrão');
  const mods = b.mods.length;
  $('sumMods').textContent = mods ? String(mods) : t('nenhum');
  const nodes = b.passives.length;
  $('treeCount').textContent = nodes ? t`Árvore: ${plural(nodes, t('nó alocado'), t('nós alocados'))}` : t('Árvore: nenhum nó alocado');
  markChoices();
}

/** Nós de escolha (Tattoos, Karui Lesson...) sem opção não dão bônus: o aviso fica ao lado da contagem. */
function markChoices() {
  const n = ((state.result && state.result.unmodelled) || []).filter((u) => / sem opção em attribute_choices/.test(u.what)).length;
  let el = $('treeMissing');
  if (!n) { if (el) el.remove(); return; }
  if (!el) { el = h('span', { id: 'treeMissing', class: 'chip chip-warn' }); $('treeCount').after(el); }
  el.textContent = t`${n} sem escolha`;
  el.title = t('Nós de escolha sem opção não dão bônus. Abra a árvore para escolher, ou importe a build de novo.');
}

function drawWarnings() {
  const box = $('importWarnings');
  box.hidden = importWarnings.length === 0;
  if (!importWarnings.length) return;
  box.replaceChildren(
    h('summary', {}, t`${importWarnings.length} aviso${importWarnings.length > 1 ? 's' : ''} da importação do PoB`),
    h('p', { class: 'hint' }, t('O que o PoB tinha e a build do motor não representa:')),
    h('ul', { class: 'plain' }, importWarnings.map((w) => h('li', {}, tell(w)))));
}

function drawForm() {
  fillClassSelects();
  $('levelInput').value = state.build.level;
  $('levelRange').value = state.build.level;
  drawMods();
  skills.drawGroups($('skillsEditor'), 'p', state.build.skills, true);
  drawItems();
  drawCompanions();
  drawConfigEditor();
  drawSums();
  drawWarnings();
}

function setLevel(raw) {
  const v = Math.round(Number(raw));
  if (!Number.isFinite(v) || v < 1) return;
  if (leveling.current()) { leveling.setLevel(Math.min(v, 100)); return; }
  state.build.level = Math.min(v, 100);
  changed();
}

function useBuild(raw, origin, warnings = [], keepStages = false) {
  state.build = normalise(raw);
  leveling.adopt(keepStages);
  state.selected = null;
  importWarnings = warnings;
  for (const id of ['secItems', 'secCompanions']) {
    $(id).open = id === 'secItems' ? state.build.items.length > 0 && state.build.items.length <= 14 : state.build.companions.length > 0;
  }
  drawForm();
  $('buildStatus').textContent = `${origin}: ${describe(state.build)}.`;
  changed();
  treeView.refresh(true);
  gearView.reset();
}

/** Outra etapa do leveling (ou a final) foi para a tela. */
function stageShown() {
  state.selected = null;
  drawForm();
  changed();
  treeView.swapped();
  gearView.reset();
}

// ---------- cálculo ----------

function changed() {
  leveling.capture();
  save();
  drawSums();
  recalc();
}

async function calcBuild(build) {
  const clean = engineBuild(build);
  engine = await engineHost.engineFor(clean);
  return JSON.parse(engine.calculate(JSON.stringify(clean), state.repeat));
}

async function recalc() {
  const mine = ++token;
  try {
    // O "antes" primeiro: o detalhamento do motor fica sempre no cálculo da build atual, que vem por último.
    if (leveling.isOn()) await engineHost.engineFor(leveling.biggest());
    if (state.baseline && !state.baseline.result) state.baseline.result = await calcBuild(state.baseline.build);
    const result = await calcBuild(state.build);
    if (mine !== token) return;
    state.previous = state.result;
    state.result = result;
    try { state.skillsInfo = JSON.parse(engine.skills_info()); } catch { state.skillsInfo = null; }
    // Mira uns 3 ms de medição: o relógio do navegador é grosso (0,1 ms) e um cálculo só não dá para medir.
    state.repeat = Math.max(1, Math.min(2000, Math.round(3000 / Math.max(result.micros, 0.5))));
    $('calcError').hidden = true;
    draw();
  } catch (e) {
    if (mine !== token) return;
    $('calcError').hidden = false;
    $('calcError').textContent = t`O motor recusou esta build: ${e.message || e}. O resultado abaixo é o último válido.`;
    $('actors').classList.add('stale');
    $('summary').classList.add('stale');
  }
}

// ---------- resultado ----------

const actorKey = (kind, index) => (kind === 'minion' ? `minion:${index}` : kind);

function actorOf(result, key) {
  if (!result) return null;
  if (key === 'player' || key === 'enemy') return result[key];
  return result.minions[Number(key.split(':')[1])] || null;
}

function statCell(key, name, now, before, was) {
  const hasBefore = before !== undefined;
  const diff = now !== undefined && hasBefore ? now - before : 0;
  const flash = was !== undefined && now !== undefined && was !== now;
  const selected = state.selected && state.selected.actor === key && state.selected.stat === name;
  return h('button', {
    type: 'button', class: `stat ${accent(name) ? `a-${accent(name)}` : ''}`, title: name,
    'aria-pressed': String(Boolean(selected)), dataset: { actor: key, stat: name },
    onclick: () => select(key, name),
  },
    h('span', { class: 'stat-name' }, label(name)),
    h('span', { class: `stat-value ${flash ? 'flash' : ''}` }, now === undefined ? h('span', { class: 'muted' }, t('sem valor')) : num(now)),
    hasBefore && now === undefined ? h('span', { class: 'stat-delta' }, t`antes ${num(before)}; agora o motor não escreve`) : null,
    hasBefore && now !== undefined && diff !== 0
      ? h('span', { class: `stat-delta ${diff > 0 ? 'up' : 'down'}` }, `${signed(diff)} ${pct(now, before) && `(${pct(now, before)})`}`,
        h('span', { class: 'was' }, t` antes ${num(before)}`))
      : null,
    !hasBefore && state.baseline && now !== undefined ? h('span', { class: 'stat-delta' }, t('não existia antes')) : null,
  );
}

function actorSection(key, title, actor, beforeActor, wasActor, note) {
  const output = actor.output || {};
  const before = beforeActor ? beforeActor.output || {} : null;
  const was = wasActor ? wasActor.output || {} : {};
  const filter = state.filter.trim().toLowerCase();
  const match = (n) => !filter || n.toLowerCase().includes(filter) || label(n).toLowerCase().includes(filter);
  const isSelected = (n) => state.selected && state.selected.actor === key && state.selected.stat === n;
  const zero = (n) => output[n] === 0 && (!before || before[n] === undefined || before[n] === 0) && !isSelected(n);
  const all = [...new Set([...Object.keys(output), ...Object.keys(before || {})])].filter(match);
  const hidden = state.hideZeros && !filter ? all.filter(zero) : [];
  const names = all.filter((n) => !hidden.includes(n));
  const noOutput = (actor.stats || []).filter((n) => !(n in output) && match(n)).sort();

  const groups = [...GROUPS, OTHER]
    .map((g) => ({ g, names: names.filter((n) => groupOf(n).id === g.id).sort(byImportance) }))
    .filter((x) => x.names.length);

  return h('section', { class: 'actor', 'aria-label': title },
    h('header', { class: 'actor-head' },
      h('h3', {}, title),
      actor.count > 1 ? h('span', { class: 'chip' }, t`×${actor.count} no bando`) : null,
      note ? h('span', { class: 'hint' }, note) : null,
    ),
    groups.map(({ g, names: list }) => h('div', { class: 'group' },
      h('h4', { class: 'eyebrow' }, g.title),
      h('div', { class: 'stats' }, list.map((n) => statCell(key, n, output[n], before ? before[n] : undefined, was[n]))),
    )),
    !groups.length && !noOutput.length && !hidden.length
      ? h('p', { class: 'hint' }, filter ? t('Nenhum campo com esse filtro.') : t('O motor ainda não escreve nenhum campo para este ator.'))
      : null,
    hidden.length || (!state.hideZeros && !filter && all.some(zero))
      ? h('p', { class: 'zeros' }, h('button', {
        type: 'button', class: 'ghost', onclick: () => { state.hideZeros = !state.hideZeros; draw(); },
      }, state.hideZeros ? t`Mostrar ${hidden.length} campo${hidden.length > 1 ? 's' : ''} em zero` : t('Recolher os campos em zero')))
      : null,
    noOutput.length
      ? h('div', { class: 'group' },
        h('h4', { class: 'eyebrow' }, t('Com modificadores, sem resultado')),
        h('p', { class: 'hint' }, t('Nenhum módulo calcula estes campos ainda. Não são zero: só não existem na saída. O detalhamento mostra os modificadores.')),
        h('div', { class: 'tags' }, noOutput.map((n) => h('button', {
          type: 'button', class: 'tag', title: n, dataset: { actor: key, stat: n },
          'aria-pressed': String(Boolean(state.selected && state.selected.actor === key && state.selected.stat === n)),
          onclick: () => select(key, n),
        }, label(n)))))
      : null,
  );
}

function drawCompare() {
  const bar = $('compareBar');
  if (!state.baseline) {
    bar.replaceChildren(h('button', {
      type: 'button', title: t('Guarda a build atual como B; continue mexendo e veja a diferença em cada número (aba Comparar: lado a lado)'), onclick: pin,
    }, t('Fixar para comparar')));
    return;
  }
  bar.replaceChildren(
    h('span', { class: 'chip chip-before', title: state.baseline.label }, `B: ${names.b}`),
    h('button', { type: 'button', onclick: pin, title: t('Troca B pela build atual') }, t('Fixar a atual')),
    h('button', { type: 'button', class: 'ghost', onclick: swap, title: t('A build atual vira B e B vai para o formulário') }, t('Trocar')),
    h('button', { type: 'button', class: 'ghost', onclick: dropBaseline }, t('Soltar')),
  );
}

function dropBaseline() {
  state.baseline = null;
  baselineWarnings = [];
  save();
  draw();
}

function pin() {
  const build = JSON.parse(JSON.stringify(engineBuild()));
  state.baseline = { build, result: state.result, label: describe(build) };
  baselineWarnings = [];
  save();
  draw();
}

function swap() {
  const current = JSON.parse(JSON.stringify(leveling.pack(true)));
  const before = state.baseline.build;
  state.baseline = { build: current, result: state.result, label: describe(current) };
  [names.a, names.b] = [names.b, names.a];
  [importWarnings, baselineWarnings] = [baselineWarnings, importWarnings];
  state.build = normalise(before);
  leveling.adopt();
  drawForm();
  changed();
  treeView.refresh(true);
}

function openImport(target) {
  importTarget = target;
  $('importDialogTitle').textContent = target === 'b' ? t('Comparar com outro PoB') : t('Importar do PoB');
  $('importError').textContent = '';
  importKit = null;
  importPicker ||= squireKit.filePicker((kit) => { importKit = kit; });
  importPicker.reset();
  $('importSquire').append(importPicker.el);
  $('importDialog').showModal();
  $('importText').select();
}

const compareActions = {
  pin, swap, drop: dropBaseline,
  importB: () => openImport('b'),
  rename: (which, text) => { names[which] = text || (which === 'a' ? t('Atual') : t('Fixada')); save(); draw(); },
};

// ---------- não modelado: ir à origem ----------

function flash(el) {
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  el.classList.remove('jump-flash');
  void el.offsetWidth;
  el.classList.add('jump-flash');
  (el.matches('button, input, select') ? el : el.querySelector('button, input, select'))?.focus({ preventScroll: true });
}

async function goNode(id) {
  showView('tree');
  await treeView.showTree($('viewTree'));
  treeView.reveal(id);
}

function goItem(slot) {
  $('secItems').open = true;
  drawItems();
  flash(document.querySelector(`#itemsEditor [data-slot="${CSS.escape(slot)}"]`));
  if (state.build.items.some((i) => i.slot === slot)) items.openSlot(slot);
}

function goGem(scope, gi, xi) {
  const sec = scope === 'p' ? $('secSkills') : $('secCompanions');
  sec.open = true;
  flash(document.querySelector(`[data-gem="${scope}:${gi}:${xi}"]`) || sec);
}

function goSection(id) {
  const sec = $(id);
  if (!sec) return;
  sec.open = true;
  flash(sec.querySelector('summary') || sec);
}

function drawUnmodelled() {
  const list = state.result.unmodelled || [];
  const box = $('unmodelled');
  const chip = $('unmodelledChip');
  box.hidden = chip.hidden = list.length === 0;
  if (!list.length) return;
  const real = unmodelledView.missing(list).length;
  chip.hidden = !real;
  chip.textContent = t`${real} não modelado${real > 1 ? 's' : ''}`;
  unmodelledView.drawUnmodelled(box, list);
}

function drawProblems() {
  $('dataProblems').replaceChildren(...engineHost.problems.map((p) => h('div', { class: 'banner banner-warn', role: 'alert' },
    h('strong', {}, t`${p.file} não foi lido pelo motor. `),
    t('O cálculo segue sem esse arquivo, então o que depende dele falta no resultado. '),
    h('code', {}, p.error))));
}

function draw() {
  const r = state.result;
  if (!r) return;
  const base = state.baseline && state.baseline.result;
  const was = state.previous;
  $('actors').classList.remove('stale');
  $('timing').textContent = t`${num(r.micros)} µs por cálculo`;
  $('timing').title = t`Média de ${r.repeat} cálculos seguidos no navegador (WASM); não conta ler nem escrever JSON. Módulos: ${r.modules.join(', ')}.${firstCalcMs == null ? '' : t` Primeiro cálculo desta página: ${num(Math.round(firstCalcMs))} ms depois de abrir.`}`;
  $('dataVersion').textContent = t`Path of Exile 2 · dados ${r.data_version}`;
  drawCompare();
  drawProblems();
  // As marcas "N fora" dos slots vêm do resultado: refaz a lista depois do cálculo (sem roubar o foco de quem está nela).
  if (!$('itemsEditor').contains(document.activeElement)) drawItems();
  gearView.refresh();

  // Sem minion na build a aba some, e quem estava nela vê Principais (a escolha volta quando houver minion).
  const pack = r.minions || [];
  $('tabMinions').hidden = !pack.length;
  $('tabMinions').textContent = pack.length > 1 ? `Companions (${pack.length})` : 'Companions';
  const view = shownView();
  markResultTab(view);
  const comparing = view === 'compare';
  const cards = view === 'main' || view === 'minions';
  $('summary').hidden = !cards;
  medals.refresh(cards);
  $('actors').hidden = view !== 'all';
  $('filterBox').hidden = view !== 'all';
  $('compareView').hidden = !comparing;
  $('compareBar').hidden = comparing; // na aba Comparar os mesmos botões estão no cabeçalho das duas builds
  $('summary').classList.remove('stale');
  if (comparing) {
    drawCompareView($('compareView'), r, base, names, compareActions, baselineWarnings);
  } else if (cards) {
    (view === 'main' ? drawSummary : drawMinions)($('summary'), r, base, was);
  } else {
    const sections = [actorSection('player', t`Jogador · ${describe(engineBuild())}`, r.player, base && base.player, was && was.player)];
    const minions = r.minions || [];
    minions.forEach((m, i) => sections.push(actorSection(actorKey('minion', i), m.name, m,
      base && base.minions && base.minions[i] && base.minions[i].name === m.name ? base.minions[i] : null,
      was && was.minions ? was.minions[i] : null, t`nível ${m.level}`)));
    if (r.enemy && (Object.keys(r.enemy.output || {}).length || (r.enemy.stats || []).length)) {
      sections.push(actorSection('enemy', t('Inimigo'), r.enemy, base && base.enemy, was && was.enemy, t`nível ${r.enemy.level}`));
    }
    $('actors').replaceChildren(...sections);
  }
  skills.mark();
  markChoices();
  leveling.measure();
  treeView.refresh();
  refreshOpen();
  drawUnmodelled();
  $('statNames').replaceChildren(...[...new Set([...(r.player.stats || []), ...Object.keys(r.player.output || {})])].sort()
    .map((n) => h('option', { value: n })));
  drawDetail();
}

// ---------- detalhamento ----------

function select(actor, stat) {
  const same = state.selected && state.selected.actor === actor && state.selected.stat === stat;
  state.selected = same ? null : { actor, stat };
  for (const b of document.querySelectorAll('#results [data-stat]')) {
    b.setAttribute('aria-pressed', String(Boolean(state.selected) && b.dataset.actor === actor && b.dataset.stat === stat && !same));
  }
  drawDetail(true);
}

function condText(c) {
  if (c.flag !== undefined) return c.flag;
  if (c.not !== undefined) return t`não ${condText(c.not)}`;
  if (c.skill_type !== undefined) return `skill ${c.skill_type}`;
  if (c.stat_at_least !== undefined) return `${c.stat_at_least.stat} ≥ ${num(c.stat_at_least.value)}`;
  return JSON.stringify(c);
}

function modLine(m) {
  const unit = m.kind === 'inc' || m.kind === 'more' ? '%' : '';
  const notes = [];
  if (m.per) {
    const cur = m.per.current == null ? t('sem valor') : num(m.per.current);
    notes.push(t`${num(m.value, true)}${unit} por ${m.per.div !== 1 ? `${num(m.per.div)} ` : ''}${m.per.stat} (${cur})`
      + (m.per.limit != null ? t`, até ${num(m.per.limit)} vezes` : ''));
  }
  if (m.when && m.when.length) notes.push(`${m.applies ? t('vale') : t('não vale')}: ${m.when.map(condText).join(t(' e '))}`);
  return h('li', { class: m.applies ? '' : 'off' },
    h('span', { class: 'src' }, m.source || t('sem origem')),
    h('span', { class: 'val' }, m.kind === 'flag' ? (m.applies ? t('ligado') : t('desligado'))
      : m.applies ? `${m.kind === 'base' || m.kind === 'override' ? num(m.effective, true) : signed(m.effective, true)}${unit}` : t('não vale')),
    notes.length ? h('small', {}, notes.join(' · ')) : null,
  );
}

function drawDetail(focus = false) {
  const pane = $('detail');
  pane.classList.toggle('open', Boolean(state.selected));
  if (!state.selected || !engine || !state.result) {
    fill(pane, 
      h('h2', { id: 'detailTitle', class: 'eyebrow' }, t('Detalhamento')),
      h('p', { class: 'hint' }, t('Clique num número do resultado para ver de onde vem cada parcela.')));
    return;
  }
  const { actor, stat } = state.selected;
  const who = actorOf(state.result, actor);
  let b;
  try {
    if (!who) throw new Error(t('este ator não existe mais na build'));
    b = JSON.parse(engine.breakdown(actor, stat));
  } catch (e) {
    fill(pane, h('h2', { id: 'detailTitle', class: 'eyebrow' }, t('Detalhamento')),
      h('p', { class: 'error-text' }, t`Sem detalhamento: ${e.message || e}.`), closeButton());
    return;
  }
  // Com uma build fixada, o detalhamento mostra as parcelas das duas (o minion de B é casado pelo nome).
  let other = null;
  let otherNote = '';
  if (state.baseline && state.baseline.result) {
    let otherActor = actor;
    if (actor.startsWith('minion:')) {
      const at = (state.baseline.result.minions || []).findIndex((m) => m.name === who.name);
      otherActor = at < 0 ? null : `minion:${at}`;
    }
    if (!otherActor) otherNote = t`${names.b} não tem ${who.name}.`;
    else {
      try { other = JSON.parse(engine.breakdown_of(JSON.stringify(engineBuild(state.baseline.build)), otherActor, stat)); } catch (e) { otherNote = t`Sem as parcelas de ${names.b}: ${e.message || e}.`; }
    }
  }
  if (other) {
    fill(pane,
      h('div', { class: 'detail-head' },
        h('div', {},
          h('h2', { id: 'detailTitle', class: 'eyebrow' }, t`Detalhamento · ${actor === 'player' ? 'jogador' : actor === 'enemy' ? 'inimigo' : who.name} · A e B`),
          h('p', { class: 'detail-name' }, label(stat), label(stat) !== stat ? [' ', h('code', {}, stat)] : null)),
        closeButton()),
      b.output != null && other.output != null && b.output !== other.output
        ? h('p', { class: `stat-delta ${b.output > other.output ? 'up' : 'down'}` }, `A − B: ${signed(b.output - other.output, true)}${pct(b.output, other.output) ? ` (${pct(b.output, other.output)})` : ''}`)
        : h('p', { class: 'hint' }, b.output != null && other.output != null ? t('Igual nas duas builds.') : null),
      bothBreakdown(b, other, { a: `A · ${names.a}`, b: `B · ${names.b}` }),
      actor === 'player'
        ? h('button', { type: 'button', onclick: () => addMod(stat), title: t('Cria um modificador direto neste stat, na lista da build A') }, t`Testar um modificador em ${label(stat)}`)
        : null);
    if (focus) {
      pane.scrollTop = 0;
      pane.querySelector('.close')?.focus({ preventScroll: true });
      if (matchMedia('(max-width: 760px)').matches) pane.scrollIntoView({ block: 'start' });
    }
    return;
  }
  const before = state.baseline && state.baseline.result ? actorOf(state.baseline.result, actor) : null;
  const beforeValue = before && before.output ? before.output[stat] : undefined;
  const hasMods = b.mods.length > 0;
  const rounded = b.output != null && hasMods && Math.abs(b.output - b.total) > 1e-9;

  fill(pane, 
    h('div', { class: 'detail-head' },
      h('div', {},
        h('h2', { id: 'detailTitle', class: 'eyebrow' }, t`Detalhamento · ${actor === 'player' ? 'jogador' : actor === 'enemy' ? 'inimigo' : who.name}`),
        h('p', { class: 'detail-name' }, label(stat), label(stat) !== stat ? [' ', h('code', {}, stat)] : null)),
      closeButton()),
    h('p', { class: 'detail-value' }, b.output == null ? h('span', { class: 'muted' }, t('sem resultado')) : num(b.output, true)),
    b.output == null ? h('p', { class: 'hint' }, t('Nenhum módulo grava este campo. Ele não é zero: não existe na saída.')) : null,
    otherNote ? h('p', { class: 'hint' }, otherNote) : null,
    beforeValue !== undefined && b.output != null && beforeValue !== b.output
      ? h('p', { class: `stat-delta ${b.output > beforeValue ? 'up' : 'down'}` },
        t`${signed(b.output - beforeValue, true)} contra o antes (${num(beforeValue, true)})`)
      : null,

    hasMods
      ? h('div', { class: 'formula' },
        b.override != null
          ? h('p', {}, h('code', {}, `override = ${num(b.override, true)}`))
          : h('p', {}, h('code', {}, `${num(b.base, true)} × (1 + ${num(b.inc, true)}%) × ${num(b.more, true)} = ${num(b.total, true)}`)),
        h('dl', { class: 'parts' },
          h('dt', {}, t('Base')), h('dd', {}, num(b.base, true)),
          h('dt', {}, 'Increased'), h('dd', {}, `${signed(b.inc, true)}%`),
          h('dt', {}, 'More'), h('dd', {}, `× ${num(b.more, true)}`),
          h('dt', {}, t('Fórmula')), h('dd', {}, num(b.total, true))),
        rounded ? h('p', { class: 'hint' }, t`O módulo gravou ${num(b.output, true)}; a fórmula dá ${num(b.total, true)}. A diferença é arredondamento ou regra própria do módulo.`) : null)
      : h('p', { class: 'hint' }, t('Nenhum modificador com este nome: o módulo calcula o valor a partir de outros campos.')),

    KINDS.map(([kind]) => {
      const lines = b.mods.filter((m) => m.kind === kind);
      if (!lines.length) return null;
      return h('div', { class: 'mods' }, h('h3', {}, `${KIND_TITLES[kind]} (${lines.length})`), h('ul', {}, lines.map(modLine)));
    }),

    actor === 'player'
      ? h('button', { type: 'button', onclick: () => addMod(stat), title: t('Cria um modificador direto neste stat, na lista da build') },
        t`Testar um modificador em ${label(stat)}`)
      : null,
  );
  if (focus) {
    pane.scrollTop = 0;
    pane.querySelector('.close')?.focus({ preventScroll: true });
    // Em tela estreita o detalhamento fica abaixo do resultado: leva a vista até ele.
    if (matchMedia('(max-width: 760px)').matches) pane.scrollIntoView({ block: 'start' });
  }
}

function closeButton() {
  return h('button', {
    type: 'button', class: 'ghost icon close', title: t('Fechar o detalhamento (Esc)'), 'aria-label': t('Fechar o detalhamento'),
    onclick: () => { const s = state.selected; if (s) { select(s.actor, s.stat); focusStat(s); } },
  }, '×');
}

function focusStat(s) {
  for (const b of document.querySelectorAll('#results [data-stat]')) {
    if (b.dataset.actor === s.actor && b.dataset.stat === s.stat) return b.focus();
  }
}

// ---------- tema, vistas, arquivos ----------

addView({ id: 'calc', show: () => { drawItems(); drawCompanions(); } });
addView({ id: 'gear', available: () => engineHost.hasIndex('gear'), show: (el) => gearView.show(el) });
addView({ id: 'tree', available: () => engineHost.hasIndex('tree'), show: (el) => treeView.showTree(el) });
addView({ id: 'gabarito', show: (el) => showGabarito(el) });
addView(synergyView);

/** Módulos opcionais: cada nome é uma pasta em ui/modules/. Para tirar um, apague a pasta e o nome daqui. */
const MODULES = ['dummy', 'craft', 'farm', 'ai'];
// A oficina lê o jogo pelo servidor local do POE Trade. A versão pública não acessa o PC.
if (['http://127.0.0.1:8790', 'http://localhost:8790'].includes(location.origin)) MODULES.push('trade');
if (['http://127.0.0.1:8790', 'http://localhost:8790'].includes(location.origin)) MODULES.push('radar');
for (const name of MODULES) {
  try { addView((await import(`../modules/${name}/index.js`)).default); } catch (e) { console.warn(`módulo ${name} fora:`, e); }
}
// A faixa de câmbio não é uma aba. Só na página local, que consegue atualizar os preços.
if (['127.0.0.1', 'localhost'].includes(location.hostname)) import('../modules/exchange/index.js').catch((e) => console.warn('faixa de câmbio fora:', e));

/** A aba que aparece de fato: Companions sem nenhum minion cai em Principais. */
const shownView = () => (state.resultView === 'minions' && !(state.result?.minions || []).length ? 'main' : state.resultView);

function markResultTab(view) {
  for (const b of document.querySelectorAll('[data-result]')) b.setAttribute('aria-selected', String(b.dataset.result === view));
}

function setResultView(view) {
  state.resultView = view;
  markResultTab(view);
  save();
  draw();
}

async function importFromPob(text) {
  if (!text.trim()) throw new Error(t('cole o código de importação ou o XML'));
  // O importador confere nomes de gem repetidos contra os dados de skills: garante que estão carregados.
  engineHost.need('skills');
  const host = await engineHost.engineFor(engineBuild());
  const r = JSON.parse(host.import_pob(text));
  const warnings = [...r.warnings];
  if (r.tree_version && r.tree_version !== '1_0') warnings.unshift(t`A build usa a árvore ${r.tree_version}; os dados do motor são da 1_0.`);
  engineHost.need('skills', 'items', 'passives', 'minions');
  // Summon Squire: o poe.ninja exporta as gems dele num grupo de skill do jogador (as do Squire junto com a gem que
  // o invoca), mas não o equipamento. O grupo vira um companion; o equipamento vem do que já estava na página.
  await skills.loadIndex();
  // Em B não se completa nada com o que está em A: seria comparar com um equipamento que B não tem.
  const forB = importTarget === 'b';
  const before = forB ? null : (state.build.companions || []).find((c) => /squire/i.test(c.skill));
  const kept = before && (before.items || []).length ? before.items : null;
  const at = (r.build.skills || []).findIndex((g) => g.gems && g.gems[0] && g.gems[0].name === 'Summon Squire');
  // Um arquivo escolhido vale mais; senão, na versão local, o que o PoB já baixou, se for da mesma classe.
  const local = importKit || forB ? null : await squireKit.fromLocal();
  const fromPob = importKit || (local && local.cls === r.build.class ? local : null);
  // O PoB às vezes salva a build sem a Summon Squire: a resposta da conta tem a gem e o que está encaixado nela.
  const own = at < 0 && r.build.ascendancy === 'Knight' ? fromPob?.summon : null;
  if ((at >= 0 || own) && !(r.build.companions || []).some((c) => /squire/i.test(c.skill))) {
    const [group] = own ? [{ gems: [own, ...own.gems] }] : r.build.skills.splice(at, 1);
    if (!own && typeof r.build.main?.group === 'number' && r.build.main.group > at + 1) r.build.main.group -= 1;
    const [summon, ...rest] = group.gems;
    if (own) warnings.push(t`O código não traz o Summon Squire: a gem e os supports vieram da sua conta, no nível ${own.level}, sem os níveis extras do equipamento e da árvore. O código do poe.ninja traz o nível final.`);
    const groups = [];
    for (const gem of rest) {
      const info = skills.gemOf(gem.name);
      if (!groups.length || (info && !info.s)) groups.push({ gems: [gem] }); else groups[groups.length - 1].gems.push(gem);
    }
    // Sem Squire equipado na página, vale o último que este navegador guardou.
    const sameChar = kept && r.build.class === state.build.class && r.build.ascendancy === state.build.ascendancy;
    const last = fromPob ? fromPob.items : sameChar ? kept : (!forB && !kept && squireKit.recall()) || [];
    r.build.companions = [...(r.build.companions || []), { skill: 'Summon Squire', level: summon.level, quality: summon.quality || 0, skills: groups, items: JSON.parse(JSON.stringify(last)) }];
    if (fromPob?.saved) warnings.push(t`Summon Squire: equipamento da última importação da conta no seu PoB (${squireKit.savedAt(fromPob)}, personagem nível ${fromPob.level}). Trocou alguma peça? Importe o personagem no PoB e importe aqui de novo.`);
    else if (fromPob) warnings.push(t`Summon Squire: equipamento lido do arquivo do PoB (${last.length} peças, personagem nível ${fromPob.level}).`);
    else warnings.push(!sameChar && last.length
      ? t('Summon Squire: skills lidas do código; o código não traz o equipamento dele, então entrou o último usado neste navegador (confira na seção Companions).')
      : sameChar
      ? t('Summon Squire: skills lidas do código; o código não traz o equipamento dele, mantido o que já estava na página (confira na seção Companions).')
      : t('Summon Squire: skills lidas do código, mas o código não traz o equipamento dele. Na seção Companions, use "Ler do arquivo do PoB" ou cole cada peça (no jogo, Ctrl+C sobre o item).'));
  } else if (before && !(r.build.companions || []).length && r.build.class === state.build.class && r.build.ascendancy === state.build.ascendancy) {
    r.build.companions = [JSON.parse(JSON.stringify(before))];
    warnings.push(t('O código não traz o Summon Squire: mantido o que já estava na página (confira na seção Companions).'));
  }
  if (forB) {
    const build = JSON.parse(JSON.stringify(engineBuild(normalise(r.build))));
    state.baseline = { build, result: null, label: describe(build) };
    baselineWarnings = warnings;
    names.b = `${build.ascendancy || build.class} ${build.level}`;
    $('buildStatus').textContent = t`Comparando com ${describe(build)}.`;
    showView('calc');
    setResultView('compare');
    await recalc();
    return;
  }
  useBuild(r.build, t('Importado do PoB'), warnings, true);
}

function wire() {
  $('classSelect').addEventListener('change', (e) => {
    state.build.class = e.target.value;
    state.build.ascendancy = null;
    fillAscendancies();
    changed();
  });
  $('ascSelect').addEventListener('change', (e) => { state.build.ascendancy = e.target.value || null; changed(); });
  $('levelInput').addEventListener('input', (e) => { setLevel(e.target.value); $('levelRange').value = state.build.level; });
  $('levelInput').addEventListener('blur', (e) => { e.target.value = state.build.level; });
  $('levelRange').addEventListener('change', (e) => { e.target.value = state.build.level; });
  $('levelRange').addEventListener('input', (e) => { setLevel(e.target.value); $('levelInput').value = state.build.level; });
  $('addMod').addEventListener('click', () => addMod());
  for (const b of document.querySelectorAll('[data-result]')) b.addEventListener('click', () => setResultView(b.dataset.result));
  $('openTree').addEventListener('click', () => showView('tree'));
  $('newBuild').addEventListener('click', () => {
    const b = blankBuild();
    b.class = state.build.class;
    b.level = state.build.level;
    useBuild(b, t('Build nova'));
  });
  items.wire();
  exporter.wire();
  gearView.wire();
  market.wire();
  medals.wire();
  leveling.wire(stageShown, () => engine);
  $('secItems').addEventListener('toggle', () => { if ($('secItems').open) drawItems(); });

  $('importPob').addEventListener('click', () => openImport('a'));
  $('importCompare').addEventListener('click', () => openImport('b'));
  $('importCancel').addEventListener('click', () => $('importDialog').close());
  $('importFile').addEventListener('click', () => $('importFileInput').click());
  $('importFileInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    $('importText').value = await file.text();
    $('importError').textContent = '';
  });
  $('importApply').addEventListener('click', async () => {
    $('importApply').disabled = true;
    try {
      await importFromPob($('importText').value);
      $('importDialog').close();
      $('importText').value = '';
    } catch (err) {
      $('importError').textContent = t`Não importei: ${err.message || err}`;
    } finally {
      $('importApply').disabled = false;
    }
  });
  $('filterInput').addEventListener('input', (e) => { state.filter = e.target.value; draw(); });

  $('openFile').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      useBuild(JSON.parse(await file.text()), t`Aberto ${file.name}`);
    } catch (err) {
      $('buildStatus').textContent = t`Não abri ${file.name}: ${err.message}`;
    }
  });
  $('downloadJson').addEventListener('click', () => {
    const blob = new Blob([`${JSON.stringify(leveling.pack(true), null, 1)}\n`], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'build.json' });
    a.click();
    URL.revokeObjectURL(a.href);
    $('buildStatus').textContent = t('build.json baixado.');
  });
  $('pasteJson').addEventListener('click', () => {
    $('jsonText').value = JSON.stringify(leveling.pack(true), null, 1);
    $('jsonError').textContent = '';
    $('jsonDialog').showModal();
    $('jsonText').select();
  });
  $('jsonCancel').addEventListener('click', () => $('jsonDialog').close());
  $('jsonApply').addEventListener('click', () => {
    try {
      useBuild(JSON.parse($('jsonText').value), t('Build colada'));
      $('jsonDialog').close();
    } catch (err) {
      $('jsonError').textContent = t`Não é uma build válida: ${err.message}`;
    }
  });

  $('langSelect').replaceChildren(...LANGS.map(([id, name]) => h('option', { value: id, selected: id === lang }, name)));
  $('langSelect').addEventListener('change', (e) => setLang(e.target.value));
  for (const el of document.querySelectorAll('[data-game-art]')) el.hidden = !GAME_ART;
  document.body.classList.toggle('no-art', !GAME_ART);
  $('creditsOpen').addEventListener('click', () => $('creditsDialog').showModal());
  $('creditsClose').addEventListener('click', () => $('creditsDialog').close());
  $('betaOpen').addEventListener('click', () => $('betaDialog').showModal());
  $('betaClose').addEventListener('click', () => $('betaDialog').close());

  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if (!typing && !document.querySelector('dialog[open]') && treeView.shortcut(e)) { e.preventDefault(); return; }
    if (e.key === '/' && !typing && !$('viewTree').hidden) {
      e.preventDefault();
      treeView.focusSearch();
    } else if (e.key === '/' && !typing && !$('viewCalc').hidden) {
      e.preventDefault();
      if (state.resultView !== 'all') setResultView('all');
      $('filterInput').focus();
    } else if (e.key === 'Escape' && state.selected && !document.querySelector('dialog[open]') && !$('viewCalc').hidden) {
      const s = state.selected;
      select(s.actor, s.stat);
      focusStat(s);
    }
  });
}

/** Página sem build abre a da cópia privada, se houver; Squire sem peças recebe as que a página ou o PoB têm. */
async function fillIn() {
  const b = state.build;
  if (OWN_BUILD && !b.skills?.length && !b.items?.length && !b.passives?.length) {
    try { state.build = normalise(await (await fetch(OWN_BUILD)).json()); state.resultView = 'minions'; } catch { /* fica a vazia */ }
  }
  const squire = (state.build.companions || []).find((c) => /squire/i.test(c.skill));
  if (!squire || squire.items?.length) return;
  const kit = await squireKit.fromLocal();
  if (kit && kit.cls === state.build.class) squire.items = kit.items;
}

async function main() {
  translatePage();
  restore();
  await fillIn();
  hooks.changed = changed;
  hooks.engine = () => engine;
  hooks.select = select;
  hooks.redrawItems = drawItems;
  hooks.redrawEditors = drawForm;
  hooks.goNode = goNode;
  unmodelledView.wire({ node: goNode, item: goItem, gem: goGem, section: goSection });
  wire();
  markResultTab(state.resultView);
  drawCompare();
  $('compareBar').hidden = state.resultView === 'compare';
  drawDetail();
  try {
    await engineHost.start();
    classes = await engineHost.classes();
    reveal();
    $('treeRow').hidden = !engineHost.hasIndex('tree');
    leveling.adopt();
    drawForm();
    await recalc();
    // Tempo da navegação até o primeiro resultado na tela (baixar e compilar o .wasm, ler os dados, calcular).
    performance.mark('first-calc');
    firstCalcMs = performance.getEntriesByName('first-calc')[0].startTime;
    draw();
    openFromAddress();
  } catch (e) {
    $('timing').textContent = t('motor não carregou');
    $('calcError').hidden = false;
    $('calcError').textContent = t`Não consegui carregar o motor: ${e.message || e}`;
  }
}

main();
