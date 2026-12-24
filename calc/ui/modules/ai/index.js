// Aba AI: deixa uma IA à escolha do autor usar esta página. Módulo opcional e só da página local: tools/publish.py não o
// leva. A IA fala com modules/ai/server.py (MCP), que abre uma porta neste PC; esta aba busca lá os pedidos e responde.
// Desligada, a página não procura ninguém. Mudar a build pede uma segunda permissão.
import { h, fill } from '../../js/dom.js';
import { lang } from '../../js/i18n.js';
import { state, hooks, engineBuild, normalise, describe, suggestedPart } from '../../js/state.js';
import { TREE_FIELDS, TREE_MINION_FIELDS } from '../../js/main-fields.js';
import { loadIndex, gemOf } from '../../js/skills.js';
import * as engineHost from '../../js/engine.js';
import * as treeView from '../../js/tree.js';

const HERE = new URL('.', import.meta.url);
document.head.append(h('link', { rel: 'stylesheet', href: new URL('ai.css', HERE).href }));
let dict = {};
if (lang !== 'pt') dict = await fetch(new URL(`${lang}.json`, HERE)).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
const t = (s) => dict[s] || s;

/** As mesmas de server.py: cada IA aberta ocupa uma. */
const PORTS = [8871, 8872, 8873, 8874];
const copy = (v) => JSON.parse(JSON.stringify(v));
const need = (ok, text) => { if (!ok) throw new Error(text); };

// ---------- o que a IA pode pedir (os textos vão para ela, em inglês) ----------

const FIELDS = [...new Set([...TREE_FIELDS, ...TREE_MINION_FIELDS])];
const NOTE = 'A field that is absent was not calculated: it is not zero.';

function pick(output, fields) {
  if (fields?.includes('*')) return output;
  return Object.fromEntries((fields?.length ? fields : FIELDS).filter((f) => output?.[f] !== undefined).map((f) => [f, output[f]]));
}

const actors = (r, fields) => ({
  player: pick(r.player.output, fields),
  minions: r.minions.map((m, i) => ({ actor: `minion:${i}`, name: m.name, output: pick(m.output, fields) })),
});

/** Grupo de gems do jogador, ou do companion `c` (1 = o primeiro). */
function owner(build, c) {
  if (!c) return build;
  need(build.companions[c - 1], `there is no companion ${c}`);
  return build.companions[c - 1];
}

function groupOf(build, x) {
  const who = owner(build, x.companion);
  who.skills ||= [];
  if (x.group === 'new') { who.skills.push({ enabled: true, gems: [] }); return who.skills.at(-1); }
  need(who.skills[x.group - 1], `there is no skill group ${x.group}`);
  return who.skills[x.group - 1];
}

/** `plan` da árvore lê a build da página: ela é trocada só durante a chamada, que é síncrona. */
function planOn(build, id) {
  const page = state.build;
  state.build = build;
  try { return treeView.plan(id); } finally { state.build = page; }
}

/** Uma cópia da build da página com as mudanças pedidas, e o que foi feito em cada uma. */
async function changed(changes) {
  need(Array.isArray(changes) && changes.length, 'changes must be a non-empty list');
  await Promise.all([treeView.load(), loadIndex()]);
  let build = copy(state.build);
  const did = [];
  for (const c of changes) {
    if (c.op === 'add_passive' || c.op === 'remove_passive') {
      const p = planOn(build, Number(c.id));
      need(p, `passive ${c.id} does not exist for this class and ascendancy`);
      need(p.on === (c.op === 'add_passive'), `passive ${c.id} is ${p.on ? 'not' : 'already'} allocated`);
      build = copy(p.build);
      if (c.choice) build.attribute_choices[c.id] = c.choice;
      did.push(`${c.op} ${c.id}: ${p.points} point(s), nodes ${p.ids.join(', ')}`);
    } else if (c.op === 'set_choice') {
      need(build.passives.includes(Number(c.id)), `passive ${c.id} is not allocated`);
      build.attribute_choices[c.id] = c.choice;
      did.push(`choice of ${c.id}: ${c.choice}`);
    } else if (c.op === 'set_item' || c.op === 'remove_item') {
      need(c.slot, 'slot is missing');
      const who = owner(build, c.companion);
      const old = (who.items || []).find((i) => i.slot === c.slot);
      need(c.op === 'set_item' || old, `no item in ${c.slot}`);
      need(c.op === 'remove_item' || c.text?.trim(), 'text is missing');
      who.items = (who.items || []).filter((i) => i !== old);
      if (c.op === 'set_item') who.items.push({ slot: c.slot, text: c.text });
      did.push(`${c.op} ${c.slot}`);
    } else if (c.op === 'set_gem') {
      const g = groupOf(build, c);
      const at = c.gem ? c.gem - 1 : g.gems.length;
      need(at <= g.gems.length && (g.gems[at] || c.name), `there is no gem ${c.gem} in this group`);
      if (c.name) need(gemOf(c.name), `there is no gem called "${c.name}"`);
      const gem = g.gems[at] || { level: 1, quality: 0, enabled: true };
      for (const k of ['name', 'level', 'quality', 'enabled']) if (c[k] !== undefined) gem[k] = c[k];
      g.gems[at] = gem;
      did.push(`gem ${gem.name} level ${gem.level}`);
    } else if (c.op === 'remove_gem') {
      const g = groupOf(build, c);
      need(g.gems[c.gem - 1], `there is no gem ${c.gem} in this group`);
      did.push(`removed ${g.gems.splice(c.gem - 1, 1)[0].name}`);
    } else if (c.op === 'set_main') {
      build.main = { group: c.group, part: c.part || suggestedPart(c.group - 1) };
      did.push(`main skill: group ${c.group}, part ${build.main.part}`);
    } else if (c.op === 'set_level') {
      build.level = c.level;
      did.push(`level ${c.level}`);
    } else if (c.op === 'set_config') {
      need(c.key, 'key is missing');
      if (c.value === null || c.value === undefined) delete build.config[c.key]; else build.config[c.key] = c.value;
      did.push(`config ${c.key} = ${c.value ?? 'default'}`);
    } else throw new Error(`unknown op "${c.op}"`);
  }
  return { build: normalise(build), did };
}

async function calculate(build, fields) {
  const clean = engineBuild(build);
  const engine = await engineHost.engineFor(clean);
  const out = JSON.parse(engine.preview(JSON.stringify(clean), ''));
  // Dados novos trocam o motor da página: ela precisa pegar o novo.
  if (hooks.engine() !== engine) hooks.changed();
  return actors({ ...out, player: { output: out.player } }, fields); // `preview` devolve o jogador sem `output`
}

function deltas(before, after) {
  const of = (a = {}, b = {}) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k])
    .map((k) => [k, { before: a[k] ?? 'not calculated', after: b[k] ?? 'not calculated', ...(a[k] && b[k] !== undefined ? { change_pct: Math.round((b[k] / a[k] - 1) * 1e4) / 100 } : {}) }]));
  return {
    player: of(before.player, after.player),
    minions: after.minions.map((m, i) => ({ actor: m.actor, name: m.name, changes: of(before.minions[i]?.output, m.output) })),
  };
}

const tools = {
  async get_build() {
    await treeView.load().catch(() => {});
    const data = await engineHost.fetchIndex('tree').catch(() => null);
    const byId = new Map((data?.nodes || []).map((n) => [n.i, n]));
    const build = copy(engineBuild());
    build.passives = build.passives.map((id) => { const n = byId.get(id); return !n ? id : n.k === 'small' || n.k === 'attribute' ? `${id} ${n.n}` : `${id} ${n.n} (${n.k}): ${(n.s || []).join('; ')}`; });
    return { summary: describe(state.build), may_change: allowed, build };
  },
  async get_results({ fields }) {
    need(state.result, 'the page has no result yet');
    return { note: NOTE, config: state.build.config, ...actors(state.result, fields) };
  },
  async explain({ actor = 'player', stat }) {
    const clean = JSON.stringify(engineBuild());
    const b = JSON.parse((await engineHost.engineFor(engineBuild())).breakdown_of(clean, actor, stat));
    const applied = b.mods.filter((m) => m.applies);
    return { ...b, mods: applied.slice(0, 80), more_mods: Math.max(0, applied.length - 80), not_applied: b.mods.filter((m) => !m.applies).slice(0, 25) };
  },
  async not_modelled() {
    return { note: 'Lines of this build the engine read but does not calculate. Results leave them out.', lines: state.result?.unmodelled || [] };
  },
  async search({ query, kind = 'passive', limit = 12 }) {
    const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    need(words.length, 'query is empty');
    const max = Math.min(40, limit);
    const hit = (text) => words.every((w) => text.toLowerCase().includes(w));
    if (kind === 'gem') {
      const all = (await loadIndex() || []).filter((g) => hit(`${g.n} ${g.g || ''} ${g.d || ''}`));
      return { total: all.length, gems: all.slice(0, max).map((g) => ({ name: g.n, support: Boolean(g.s), tags: g.g, text: g.d })) };
    }
    const data = await treeView.load();
    const all = [];
    for (const n of data.nodes) {
      if (!hit(`${n.n} ${(n.s || []).join(' ')}`)) continue;
      const p = treeView.plan(n.i);
      if (p) all.push({ id: n.i, name: n.n, kind: n.k, stats: n.s, allocated: !p.on, points: p.points });
    }
    all.sort((a, b) => a.points - b.points);
    return { note: 'points = cost of the shortest path from the current tree (or points freed, if allocated).', total: all.length, passives: all.slice(0, max) };
  },
  async try_change({ changes, fields }) {
    const { build, did } = await changed(changes);
    const [before, after] = [await calculate(state.build, fields), await calculate(build, fields)];
    return { note: `The page was not changed. ${NOTE}`, did, ...deltas(before, after) };
  },
  async apply_change({ changes, reason }) {
    need(allowed, 'The user has not allowed changes. Ask them to tick "The AI may change my build" in the AI tab, or use try_change.');
    const { build, did } = await changed(changes);
    const before = await calculate(state.build);
    const after = await calculate(build);
    need(allowed, 'The user has just withdrawn the permission to change the build.');
    undo.push(copy(state.build));
    put(build);
    return { did, reason, ...deltas(before, after) };
  },
};

function put(build) {
  state.build = build;
  hooks.redrawEditors();
  hooks.changed();
  treeView.refresh(true);
}

// ---------- ligação com o servidor ----------

const KEY = 'hideout-ai';
let on = false;
let allowed = false;
let undo = [];
let log = [];
/** porta -> nome da IA ligada nela */
const linked = new Map();
let run = 0;
// Vale só para esta aba do navegador: outra aba aberta com outra build não responde no lugar dela.
try { on = sessionStorage.getItem(KEY) === '1'; } catch { /* sem armazenamento: começa desligada */ }

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function answer(port, call) {
  let body;
  try {
    need(Object.hasOwn(tools, call.tool), `unknown tool ${call.tool}`);
    body = { id: call.id, result: await tools[call.tool](call.args || {}) };
  } catch (e) { body = { id: call.id, error: String(e.message || e) }; }
  log = [{ at: new Date(), who: linked.get(port), tool: call.tool, args: call.args || {}, did: body.result?.did, error: body.error }, ...log].slice(0, 40);
  draw();
  await fetch(`http://127.0.0.1:${port}/reply`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

async function listen(port, mine) {
  while (on && mine === run) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/next`, { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const m = await r.json();
      if (!on || mine !== run) return;
      if (linked.get(port) !== m.client) { linked.set(port, m.client); draw(); }
      if (m.call) await answer(port, m.call);
    } catch {
      if (linked.delete(port)) draw();
      await wait(4000);
    }
  }
}

function turn(value) {
  on = value;
  run += 1;
  linked.clear();
  if (!on) allowed = false;
  try { sessionStorage.setItem(KEY, on ? '1' : '0'); } catch { /* idem */ }
  if (on) for (const p of PORTS) listen(p, run);
  draw();
}

// ---------- a aba ----------

let el = null;
const WHAT = {
  get_build: 'leu a build', get_results: 'leu os resultados', explain: 'abriu a conta de um número', not_modelled: 'leu o que não é modelado',
  search: 'procurou', try_change: 'testou, sem mexer na build', apply_change: 'mudou a build',
};

function draw() {
  if (!el) return;
  const names = [...linked.values()];
  const check = (text, checked, disabled, onchange) => h('label', { class: 'ai-check' }, h('input', { type: 'checkbox', checked, disabled, onchange: (e) => onchange(e.target.checked) }), h('span', {}, t(text)));
  fill(el, h('div', { class: 'ai-page' },
    h('section', {},
      h('h2', {}, t('Usar com uma IA')),
      h('p', {}, t('Uma IA à sua escolha lê esta build, testa mudanças no motor e compara os números. Funciona com qualquer programa que aceite um servidor MCP local.')),
      check('Ligar esta aba à IA', on, false, turn),
      check('A IA pode mudar a minha build', allowed, !on, (v) => { allowed = v; draw(); }),
      h('p', { class: `ai-state ${names.length ? 'on' : ''}`, role: 'status' }, !on ? t('Desligada.') : names.length ? `${t('Conectada:')} ${names.join(', ')}` : t('Esperando uma IA abrir o conector…')),
      undo.length ? h('button', { type: 'button', onclick: () => { put(undo.pop()); draw(); } }, t('Desfazer a última mudança da IA')) : null,
      h('h2', {}, t('Como ligar a sua')),
      h('p', {}, t('No programa da IA, adicione um servidor MCP local com este comando e abra uma conversa nova:')),
      h('pre', {}, `python "${t('<pasta do Finder>')}/calc/ui/modules/ai/server.py"`),
      h('p', { class: 'hint' }, t('O conector só aceita ligações deste PC e desta página. O que a IA ler aqui vai para o serviço dela, como qualquer texto que você colar numa conversa.'))),
    h('section', {},
      h('h2', {}, t('O que a IA fez')),
      log.length ? h('ol', { class: 'ai-log' }, log.map((x) => h('li', { class: x.error ? 'bad' : '' },
        h('time', {}, x.at.toLocaleTimeString()), h('b', {}, `${x.who || 'IA'} ${t(WHAT[x.tool] || x.tool)}`),
        h('span', {}, x.error || x.did?.join(' · ') || x.args.query || x.args.stat || ''), x.args.reason ? h('em', {}, x.args.reason) : null)))
        : h('p', { class: 'hint' }, t('Nada ainda.')))));
}

if (on) turn(true);

export default { id: 'ai', label: t('IA'), before: 'gabarito', show(host) { el = host; draw(); }, refresh() {} };
