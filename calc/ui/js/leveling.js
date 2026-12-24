// O leveling dentro da build: a linha do tempo embaixo do topo. Ligada, a página inteira (skills, itens, árvore, Dummy, Craft,
// medalhas) passa a ser a etapa escolhida; desligada, tudo fica como antes. As regras ficam em leveling-rules.js.
//
// `state.build` é sempre o que está na tela. A final mora em `final` enquanto se vê uma etapa, e o que se guarda e se baixa é
// sempre ela, com o plano no campo `leveling` (o motor ignora campos que não conhece).
import { t, locale } from './i18n.js';
import { h, fill, $, num } from './dom.js';
import { state, engineBuild, normalise } from './state.js';
import { fetchIndex } from './engine.js';
import * as treeView from './tree.js';
import * as skills from './skills.js';
import { headOf } from './items.js';
import * as rules from './leveling-rules.js';

const FIELDS = 'CombinedDPS,TotalDPS,PackTotalDPS,Life,EnergyShield,SpiritUnreserved,FireResist,ColdResist,LightningResist';
let plan = null;
let final = null;
let line = []; // resolveAll: [{ stage, auto, build }]
let bases = [];
let ready = null;
let switched = () => {};
let engineOf = () => null;
let measured = new Map(); // JSON da build -> { dps, life, spirit, res }
let timer = 0;
let open = true;
let confirming = '';

const baseName = (text) => { const x = headOf(text); return byBase(x.base) || byBase(x.name) || bases.find((b) => x.name.includes(b.n)) || null; };
const byBase = (name) => bases.find((b) => b.n === name);
const reqCache = new Map();
const data = {
  gemOf: (name) => skills.gemOf(name),
  reqOf(item) {
    const text = String(item.text || '');
    if (!reqCache.has(text)) {
      const written = /Requires:?\s*Level:?\s*(\d+)|LevelReq:\s*(\d+)|^Level:\s*(\d+)/im.exec(text);
      reqCache.set(text, Math.max(baseName(text)?.r || 1, Number(written?.[1] || written?.[2] || written?.[3] || 1)));
    }
    return reqCache.get(text);
  },
  tree: () => treeView.cutData(),
};

const load = () => (ready ||= Promise.all([treeView.load(), skills.loadIndex(), fetchIndex('gear').then((g) => { bases = g.bases; })]).catch((e) => { ready = null; throw e; }));
const copy = (v) => JSON.parse(JSON.stringify(v));
const resolve = () => { line = plan?.on ? rules.resolveAll(plan, final, data, normalise) : []; };

export const isOn = () => Boolean(plan?.on);
/** A etapa na tela, ou null na build final. */
export const current = () => (isOn() && plan.at ? line.find((x) => x.stage.id === plan.at) || null : null);

/** O que guardar e baixar: a build final, com o plano junto. */
export function pack(clean = false) {
  const root = isOn() ? final : state.build;
  const out = clean ? engineBuild(root) : { ...root };
  if (plan) out.leveling = copy(plan); else delete out.leveling;
  return out;
}

const valid = (p) => p && Array.isArray(p.stages) && p.stages.every((s) => s && s.id && Number.isFinite(s.level));

/** A build da tela foi trocada inteira: usa o plano que veio com ela; `keep` guarda o de antes se a classe é a mesma. */
export function adopt(keep = false) {
  const came = state.build.leveling;
  delete state.build.leveling;
  const before = plan;
  const sameClass = final ? final.class === state.build.class : false;
  plan = valid(came) ? { ...copy(came), stages: copy(came.stages).map((s, i) => ({ order: i, ...s, own: s.own || {} })) } : keep && before && sameClass ? before : null;
  final = state.build;
  line = [];
  const at = plan?.at;
  if (plan) plan.at = null;
  draw();
  if (plan?.on) load().then(() => { if (plan) go(valid(came) ? at : null); }).catch(failed);
}

function failed(e) { fill($('levelBar'), h('p', { class: 'banner banner-error' }, t`Leveling não carregou: ${e.message || e}`)); $('levelBar').hidden = false; }

/** Chamado a cada edição: na etapa, guarda só o que ficou diferente do automático. */
export function capture() {
  if (!isOn()) { final = state.build; return; }
  const cur = current();
  if (cur) { cur.stage.own = rules.ownOf(state.build, cur.auto); cur.build = state.build; } else final = state.build;
  resolve();
  confirming = '';
}

/** Muda o nível da etapa na tela, sem passar das vizinhas. Devolve se mudou. */
export function setLevel(level) {
  const at = line.indexOf(current());
  const low = at > 0 ? line[at - 1].stage.level : 1;
  const high = Math.min(final.level, line[at + 1]?.stage.level ?? 100);
  if (level < low || level > high) return false;
  line[at].stage.level = level;
  show();
  return true;
}

/** Põe na tela a etapa `plan.at` (ou a final). */
function show() {
  resolve();
  const cur = current();
  if (!cur) plan.at = null;
  state.build = cur ? normalise(cur.build) : final;
  confirming = '';
  switched();
}

export function go(id) { plan.at = id || null; show(); }

let serial = 0;
const fresh = (level, order) => ({ id: `s${Date.now().toString(36)}${(serial += 1)}`, level, order, own: {} });

export async function turnOn() {
  $('levelOn').disabled = true;
  try {
    await load();
    final = state.build;
    plan ||= { on: true, at: null, stages: rules.DEFAULT_LEVELS.filter((l) => l < final.level).map(fresh) };
    plan.on = true;
    go(null);
  } catch (e) { failed(e); }
  $('levelOn').disabled = false;
}

function turnOff() {
  plan.at = null;
  plan.on = false;
  state.build = final;
  line = [];
  switched();
}

/** Uma etapa nova. `after`: depois de qual, no mesmo nível (o respec). */
function add(level, after) {
  const order = after ? after.order + 0.5 : Math.max(0, ...plan.stages.map((s) => s.order)) + 1;
  const stage = fresh(level, order);
  plan.stages.push(stage);
  plan.stages.sort((a, b) => a.level - b.level || a.order - b.order).forEach((s, i) => { s.order = i; });
  go(stage.id);
}

function remove(stage) {
  plan.stages = plan.stages.filter((s) => s !== stage);
  go(null);
}

/** Preenche os slots vazios da etapa com a base branca do nível, do mesmo tipo das peças da final. */
function whiteBases() {
  // Quem joga com o segundo conjunto de armas: na etapa a arma dele entra no primeiro.
  const second = final.config?.useSecondWeaponSet && !state.build.config.useSecondWeaponSet;
  const put = (items, all) => {
    const from = second && all === final.items ? all.filter((i) => !/^Weapon [12]$/.test(i.slot)).map((i) => ({ ...i, slot: i.slot.replace(' Swap', '') })) : all;
    for (const i of from || []) {
      if (/^Jewel|Flask|Charm|Swap|Set 3/.test(i.slot) || items.some((x) => x.slot === i.slot)) continue;
      const base = rules.whiteBase(baseName(i.text)?.n, state.build.level, bases);
      if (base) items.push({ slot: i.slot, text: `Rarity: NORMAL\n${base.n}\n${base.n}` });
    }
  };
  put(state.build.items, final.items);
  for (const c of state.build.companions) put(c.items, final.companions.find((f) => f.skill === c.skill)?.items);
  capture();
  show();
}

// ---------- medir ----------

const key = (b) => JSON.stringify(engineBuild(b));

/** Mede as etapas que mudaram, com folga; o cálculo da tela não é mexido (Engine.preview). */
export function measure() {
  draw();
  if (!isOn()) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    const engine = engineOf();
    if (!engine || !isOn()) return;
    const next = new Map();
    for (const b of [...line.map((x) => x.build), final]) {
      const k = key(b);
      let m = measured.get(k);
      if (!m) {
        try {
          const r = JSON.parse(engine.preview(k, FIELDS));
          const o = r.player;
          m = {
            dps: (o.CombinedDPS || o.TotalDPS || 0) + r.minions.reduce((sum, x) => sum + (x.output.PackTotalDPS ?? x.output.TotalDPS ?? 0), 0),
            life: o.Life, es: o.EnergyShield, spirit: o.SpiritUnreserved, res: [o.FireResist, o.ColdResist, o.LightningResist],
          };
        } catch (e) { m = { error: String(e.message || e) }; }
      }
      next.set(k, m);
    }
    measured = next;
    draw();
  }, 200);
}

/** O motor da tela tem de ter os dados da final também, senão medir as outras etapas falharia. */
export const biggest = () => (isOn() ? engineBuild(final) : null);

// ---------- desenhar ----------

const short = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });
const dpsText = (m) => (m && !m.error && m.dps ? `${short.format(m.dps)} DPS` : m && !m.error ? t('sem dano') : '…');
const lifeText = (m) => (m && !m.error && m.life != null ? `${short.format(m.life)} Life` : '…');

const NOTES = {
  spirit: (a) => t`Faltam ${num(a.short)} de Spirit para o que está ligado. Se você já tem o Spirit das missões, marque os nós de missão na árvore.`,
  locked: (a) => t`Ainda não liberou neste nível: ${a.list.join(', ')}.`,
  needSkill: (a) => t`${a.list[0]} só libera no nível ${a.level}. Escolha em Skills com o que subir até lá.`,
  notYet: (a) => t`${a.list[0]}, a skill da final, só libera no nível ${a.level}.`,
  noSkill: () => t('Nenhuma skill ligada nesta etapa. Escolha uma em Skills.'),
  gemLevel: (a) => t`Neste nível a gem vai até o ${a.level}: ${a.list.join(', ')}.`,
  sockets: (a) => t`Supports demais para os encaixes desta etapa: ${a.list.join(', ')}.`,
  supportTier: (a) => t`Support de tier que ainda não cai: ${a.list.join(', ')}.`,
  supportGems: (a) => t`Sem gem bruta garantida até aqui para: ${a.list.join(', ')}. Só se cair uma a mais.`,
  itemLevel: (a) => t`Item de nível mais alto que o personagem: ${a.list.join(', ')}.`,
  points: (a) => t`${a.over} ponto(s) de passiva a mais (cabem ${a.of}).`,
  ascPoints: (a) => t`${a.over} ponto(s) de ascendência a mais (cabem ${a.of}).`,
  granted: (a) => t`Desligadas até você ter o item ou o nó que dá a skill: ${a.list.join(', ')}.`,
  noItems: () => t('Sem itens: o dano e a vida são só da árvore e das gems.'),
};
const PART_NAMES = { tree: () => t('Árvore'), skills: () => 'Skills', items: () => t('Itens'), companions: () => 'Companions', config: () => 'Config', mods: () => t('Modificadores') };

const many = (list, max = 6) => (list.length > max ? `${list.slice(0, max).join(', ')} ${t`e mais ${list.length - max}`}` : list.join(', '));

function changeList(ch, first) {
  const notable = ch.nodesIn.map((id) => treeView.nodeName(id)).filter(Boolean);
  const rows = [
    ch.nodesIn.length ? ['+', t`${ch.nodesIn.length} nós`, many(notable, 5)] : null,
    ch.nodesOut.length ? ['−', t`${ch.nodesOut.length} nós para devolver`, many(ch.nodesOut.map((id) => treeView.nodeName(id)).filter(Boolean), 5)] : null,
    ch.mainFrom ? ['↔', t('Skill principal'), t`era ${ch.mainFrom}`] : null,
    ch.skillsIn.length ? ['+', 'Skills', many(ch.skillsIn)] : null,
    ch.skillsOut.length ? ['−', 'Skills', many(ch.skillsOut)] : null,
    ch.supportsIn.length ? ['+', 'Supports', many(ch.supportsIn, 4)] : null,
    ch.itemsIn.length ? ['+', t('Itens'), many(ch.itemsIn, 8)] : null,
    ch.itemsOut.length ? ['−', t('Itens'), many(ch.itemsOut, 8)] : null,
  ].filter(Boolean);
  if (!rows.length) return h('p', { class: 'hint' }, first ? t('Etapa vazia.') : t('Nada muda além do nível.'));
  return h('ul', { class: 'lv-changes' }, rows.map(([mark, what, detail]) => h('li', { class: mark === '+' ? 'up' : mark === '−' ? 'down' : '' }, h('b', { 'aria-hidden': 'true' }, mark), h('span', {}, h('strong', {}, what), detail ? ` ${detail}` : ''))));
}

const jumpText = (j) => (j.what === 'weapon' ? t`arma nova: até +${j.value}% de dano físico`
  : j.what === 'boots' ? t`bota: ${j.value}% de Movement Speed`
    : t`${j.type}: +${j.value} to Level of all ${rules.LEVEL_MODS[j.type][0]} Skills`);

function weaponType(build) {
  const weapon = build.items.find((i) => i.slot === (build.config?.useSecondWeaponSet ? 'Weapon 1 Swap' : 'Weapon 1')) || build.items.find((i) => i.slot === 'Weapon 1');
  const base = weapon && baseName(weapon.text);
  return base ? (base.t === 'Staff' && base.s === 'Warstaff' ? 'Quarterstaff' : base.t) : null;
}

const foe = (b) => { const c = b.config || {}; return t`Dano medido contra ${{ None: t('monstro normal'), Boss: 'Boss', Uber: 'Uber Pinnacle Boss' }[c.enemyIsBoss] || 'Pinnacle Boss'}${c.enemyLevel ? t` de nível ${c.enemyLevel}` : ''}.`; };

/** Botão que pede um segundo clique antes de apagar edição. */
const twice = (id, label, sure, act) => h('button', { type: 'button', class: confirming === id ? 'danger' : 'ghost', dataset: { sure: id }, onclick: () => { if (confirming === id) act(); else { confirming = id; draw(); $('levelBar').querySelector(`[data-sure="${id}"]`)?.focus(); } } }, confirming === id ? sure : label);

const notesOf = (build, m) => [...(m?.spirit < 0 ? [{ id: 'spirit', kind: 'bad', short: -m.spirit }] : []), ...rules.audit(build, final, data, plan)];

function detail(cur, prev, build, m) {
  const ch = rules.changes(prev?.build || null, build);
  const notes = notesOf(build, m);
  const from = prev ? prev.build.level : 0;
  const weapon = weaponType(build) || weaponType(final);
  const tips = rules.jumps(weapon, from, build.level);
  const own = cur ? Object.keys(cur.stage.own) : [];
  const respec = prev && rules.isRespec(ch);
  return h('div', { class: 'lv-detail' },
    h('section', {},
      h('h3', {}, prev ? t`Desde o nível ${prev.build.level}${respec ? ' · respec' : ''}` : t`Até o nível ${build.level}`),
      changeList(ch, !prev),
      respec && prev.build.level !== build.level ? h('p', { class: 'hint' }, t('Aqui tem troca, não só subida de nível.'), ' ',
        h('button', { type: 'button', title: t('Cria uma etapa no mesmo nível da anterior, já com o que vem depois: dá para comparar antes e depois do respec.'), onclick: () => add(prev.build.level, prev.stage) }, t('Separar o respec'))) : null),
    h('section', {},
      h('h3', {}, t('Avisos')),
      rules.ascPoints(build.level, plan) > rules.ascPoints(build.level)
        ? h('p', { class: 'hint' }, t`Plano com 8 pontos de ascendência disponíveis desde o nível ${plan.fullAscendancyFrom}.`) : null,
      notes.length ? h('ul', { class: 'lv-notes' }, notes.map((a) => h('li', { class: `is-${a.kind}` }, NOTES[a.id](a)))) : h('p', { class: 'hint' }, t('Nada fora do que este nível permite.')),
      m?.error ? h('p', { class: 'banner banner-error' }, t`O motor não mediu esta etapa: ${m.error}`) : null,
      h('p', { class: 'hint' }, foe(build), m?.res?.[0] != null ? ` ${t`Resistências: ${m.res.map((v) => `${num(Math.round(v))}%`).join(' / ')} (Fire / Cold / Lightning).`}` : '')),
    h('section', {},
      h('h3', {}, from ? t`No caminho, do ${from + 1} ao ${build.level}` : t`No caminho, até o ${build.level}`),
      tips.length ? h('ul', { class: 'lv-tips' }, tips.map((j) => h('li', {}, h('b', {}, j.level), jumpText(j)))) : h('p', { class: 'hint' }, weapon ? t('Nenhum salto de arma ou bota neste trecho.') : t('Ponha a arma na build final para ver os saltos.')),
      cur ? h('div', { class: 'actions' },
        final.items.some((i) => !build.items.some((x) => x.slot === i.slot)) ? h('button', { type: 'button', title: t('Preenche os slots vazios com a base branca mais alta do nível, do mesmo tipo das peças da final.'), onclick: whiteBases }, t('Pôr bases brancas')) : null,
        own.length ? twice('reset', t`Voltar ao automático (${own.map((k) => PART_NAMES[k]()).join(', ')})`, t('Confirmar: apagar as edições desta etapa'), () => { cur.stage.own = {}; show(); }) : null,
        twice('remove', t('Remover etapa'), t('Confirmar: remover'), () => remove(cur.stage))) : null));
}

function addForm() {
  const input = h('input', { type: 'number', min: 1, max: final.level, step: 1, inputmode: 'numeric', 'aria-label': t('Nível da etapa nova'), placeholder: t('nível') });
  return h('form', { class: 'lv-add', onsubmit: (e) => { e.preventDefault(); const v = Math.round(Number(input.value)); if (v >= 1 && v <= final.level) add(v); } }, input, h('button', { type: 'submit' }, t('+ Etapa')));
}

/** A altura da linha do tempo, para a árvore caber embaixo dela. */
const fit = () => document.documentElement.style.setProperty('--lv', `${$('levelBar').offsetHeight}px`);

export function draw() {
  const root = $('levelBar');
  const button = $('levelOn');
  button.hidden = isOn();
  button.textContent = plan ? t('Voltar ao leveling') : t('Ligar o leveling');
  $('levelHint').hidden = isOn();
  const cur = current();
  for (const id of ['classSelect', 'ascSelect']) { $(id).disabled = Boolean(cur); $(id).title = cur ? t('Classe e ascendência são as da build final.') : ''; }
  const at = cur ? line.indexOf(cur) : line.length;
  state.pointGuide = isOn() ? rules.pointGuide([...line.map((x) => x.build), final], at, treeView.cutData()) : null;
  root.hidden = !isOn();
  if (!isOn()) { root.replaceChildren(); return; }
  if (root.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return; // não apaga o número no meio da digitação
  const all = [...line, { stage: null, build: final }];
  const focus = document.activeElement?.closest?.('#levelBar [data-stage]')?.dataset.stage;
  fill(root,
    h('div', { class: 'lv-line' },
      h('strong', { class: 'lv-title' }, 'Leveling'),
      h('ol', {}, all.map((x, i) => {
        const m = measured.get(key(x.build));
        const prev = all[i - 1];
        const respec = prev && prev.build.level === x.build.level && x.stage;
        const bad = notesOf(x.build, m).filter((a) => a.kind === 'bad').length;
        return h('li', {}, h('button', {
          type: 'button', class: 'lv-stage', dataset: { stage: x.stage?.id || 'final' }, 'aria-current': i === at ? 'step' : null, onclick: () => go(x.stage?.id),
        },
        h('b', {}, x.stage ? `L${x.stage.level}${respec ? ' respec' : ''}` : t`Final · L${final.level}`, bad ? h('i', { class: 'lv-bad', title: t`${bad} aviso(s)` }, bad) : null),
        h('small', {}, dpsText(m)), h('small', {}, lifeText(m))));
      })),
      h('div', { class: 'actions' }, addForm(),
        h('button', { type: 'button', class: 'ghost', 'aria-expanded': String(open), onclick: () => { open = !open; draw(); } }, open ? t('Recolher') : t('Detalhes')),
        h('button', { type: 'button', class: 'ghost', title: t('Volta para a build final. As etapas ficam guardadas.'), onclick: turnOff }, t('Desligar')))),
    open ? detail(cur, all[at - 1], all[at].build, measured.get(key(all[at].build))) : null);
  if (focus) root.querySelector(`[data-stage="${focus}"]`)?.focus();
  fit();
}

export function wire(onSwitch, engine) {
  switched = onSwitch;
  engineOf = engine;
  $('levelOn').addEventListener('click', turnOn);
  new ResizeObserver(fit).observe($('levelBar'));
}
