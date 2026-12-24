// Aba Synergy: o mapa de âncoras do Finder (ui/data/index/synergy.json) cruzado com a build aberta.
// O mapa diz, pelo texto do jogo, quem produz, usa ou amplia cada recurso: é pista, não prova. O número vem do motor:
// "Medir" recalcula a build inteira com a peça nova (Engine.trial) e mostra o que mudou.
import { h, fill, num, pct, signed } from './dom.js';
import { t } from './i18n.js';
import { tell } from './engine-text.js';
import { state, hooks, engineBuild } from './state.js';
import * as engineHost from './engine.js';
import * as skills from './skills.js';
import * as items from './items.js';
import * as gear from './gear.js';
import * as treeView from './tree.js';

const FIELDS = 'CombinedDPS,TotalDPS,AverageDamage,PackTotalDPS,TotalEHP,SpiritUnreserved';
const MAX_SUPPORTS = 5;
const PAGE = 40;
const USES = ['CONSUMES', 'READS', 'REPLICATES'];
const VERB_NAMES = {
  PRODUCES: t('produz'), CONSUMES: t('gasta'), READS: t('escala com'), REPLICATES: t('repete ou espalha'),
  CONVERTS: t('converte'), LIMITS: t('limita'), UNLOCKS: t('libera'), AMPLIFIES: t('amplia'),
};
const KIND_NAMES = {
  SKILL: 'Skill', META: 'Meta gem', SUPPORT: 'Support', PASSIVE: t('Passiva'), NOTABLE: 'Notable', KEYSTONE: 'Keystone',
  ASCENDANCY_NODE: t('Ascendência'), UNIQUE: 'Unique', JEWEL_UNIQUE: t('Joia unique'), MOD: t('Afixo de item'), JEWEL_MOD: t('Afixo de joia'),
  TIME_LOST: 'Time-Lost', TIMELESS: 'Timeless', RUNE: 'Rune', SOUL_CORE: 'Soul Core', IDOL: 'Idol', AUGMENT: 'Augment',
};
const KIND_GROUPS = [
  ['', t('Tudo'), null],
  ['skill', 'Skills', ['SKILL', 'META']],
  ['support', 'Supports', ['SUPPORT']],
  ['tree', t('Árvore'), ['PASSIVE', 'NOTABLE', 'KEYSTONE']],
  ['asc', t('Ascendência'), ['ASCENDANCY_NODE']],
  ['unique', 'Uniques', ['UNIQUE', 'JEWEL_UNIQUE']],
  ['item', t('Afixos e runas'), ['MOD', 'JEWEL_MOD', 'TIME_LOST', 'TIMELESS', 'RUNE', 'SOUL_CORE', 'IDOL', 'AUGMENT']],
];

let root = null;
let map = null;        // { res, rec, edges, byRes, byRec, ... }
let error = null;
let mine = null;       // o que a build aberta tem no mapa
let buildKey = '';
let measured = new Map(); // registro -> resultado da medição nesta build
let base = null;       // a build como está, medida uma vez
let job = 0;           // medição em lote em andamento
let progress = null;
let shown = PAGE;
let hidden = 0;          // peças que não servem à build, fora da lista
let timer = 0;
const ui = { refused: false, res: null, role: 'anchor', kind: '', query: '', all: false, picked: null, sort: 'gain' };

// ---------- o mapa ----------

async function load() {
  const [data, , gearIndex] = await Promise.all([
    engineHost.fetchIndex('synergy'), engineHost.hasIndex('tree') ? treeView.load() : null,
    engineHost.hasIndex('gear') ? engineHost.fetchIndex('gear') : null, skills.loadIndex(),
  ]);
  const res = data.res.map(([name, category, generic], i) => ({ i, name, category, generic: Boolean(generic) }));
  const rec = data.rec.map(([name, kind, ascendancy, owner, lines, note], i) => ({ i, name, kind, ascendancy, owner, lines, note, edges: [] }));
  for (const r of res) r.edges = [];
  for (const [r, v, p, line, score, axis] of data.edges) {
    const edge = { res: res[r], verb: data.verbs[v], rec: rec[p], text: rec[p].lines[line], score, axis: data.axes[axis] };
    res[r].edges.push(edge);
    rec[p].edges.push(edge);
  }
  // A tag da gem também diz o que a skill é: um Warcry produz warcry, o Squire é companion. O texto dela nem sempre repete.
  const named = new Map(res.map((r) => [r.name, r]));
  for (const p of rec) {
    const g = p.kind === 'SKILL' || p.kind === 'META' ? skills.gemOf(p.name) : null;
    if (!g || g.s) continue;
    for (const tag of new Set(`${g.t || ''},${g.g || ''}`.split(',').map((x) => x.trim()))) {
      const r = named.get(tag.toLowerCase());
      if (!r || r.generic || r.edges.some((e) => e.rec === p && e.verb === 'PRODUCES')) continue;
      const edge = { res: r, verb: 'PRODUCES', rec: p, text: t`Tag da gem: ${tag}`, score: 0, axis: '' };
      r.edges.push(edge);
      p.edges.push(edge);
    }
  }
  const byName = new Map();
  for (const p of rec) { if (!byName.has(p.name)) byName.set(p.name, []); byName.get(p.name).push(p); }
  const nodes = new Map(); // nome -> nós da árvore
  const tree = engineHost.hasIndex('tree') ? await treeView.load() : { nodes: [], ascendancies: [], icons: [] };
  for (const n of tree.nodes) if (n.n && n.k !== 'image') { if (!nodes.has(n.n)) nodes.set(n.n, []); nodes.get(n.n).push(n); }
  const uniques = new Map((gearIndex ? gearIndex.uniques : []).map((u) => [u.n, u]));
  return { source: data.source, res, rec, byName, nodes, tree, uniques, nodeOf: new Map(tree.nodes.map((n) => [n.i, n])) };
}

const NODE_KINDS = { small: 'PASSIVE', notable: 'NOTABLE', keystone: 'KEYSTONE' };
const ascendancyOf = (n) => (n.a === undefined ? '' : map.tree.ascendancies[n.a]);

/** Os nós da árvore que são este registro: mesmo nome, mesmo tipo e pelo menos uma linha igual. */
function nodesOf(p) {
  if (p.nodes) return p.nodes;
  const flat = (s) => s.replace(/\s+/g, ' ').trim();
  const lines = new Set(p.lines.map(flat));
  const list = (map.nodes.get(p.name) || []).filter((n) => (p.kind === 'ASCENDANCY_NODE' ? ascendancyOf(n) === p.ascendancy : n.a === undefined && NODE_KINDS[n.k] === p.kind));
  const same = list.filter((n) => (n.s || []).some((s) => s.split('\n').some((x) => lines.has(flat(x))) || lines.has(flat(s))));
  p.nodes = same.length ? same : list.length === 1 ? list : [];
  return p.nodes;
}

/** Peso de onde a peça está: a skill principal conta mais do que uma passiva pequena para escolher o que sugerir. */
const WEIGHT = { main: 4, gem: 2, unique: 2, node: 1 };

/** O que a build aberta tem no mapa: registro -> onde, e por recurso quem produz, usa e amplia. */
function readBuild() {
  const build = engineBuild();
  const has = new Map();
  const add = (p, where) => { if (p && (!has.has(p) || WEIGHT[where] > WEIGHT[has.get(p)])) has.set(p, where); };
  const gem = (name) => (map.byName.get(skills.gemOf(name)?.n || name) || []).find((p) => ['SKILL', 'META', 'SUPPORT'].includes(p.kind));
  const groups = (list, player) => list.forEach((g, i) => {
    if (g.enabled === false) return;
    for (const x of g.gems) if (x.enabled !== false) add(gem(x.name), player && i + 1 === build.main.group ? 'main' : 'gem');
  });
  groups(build.skills, true);
  for (const c of build.companions) { add(gem(c.skill), 'gem'); groups(c.skills || [], false); }
  for (const i of build.items) {
    const head = items.headOf(i.text);
    if (head.rarity === 'unique' || head.rarity === 'relic') add((map.byName.get(head.name) || []).find((p) => p.kind === 'UNIQUE' || p.kind === 'JEWEL_UNIQUE'), 'unique');
  }
  for (const id of build.passives) {
    const n = map.nodeOf.get(id);
    if (n && n.n) add((map.byName.get(n.n) || []).find((p) => nodesOf(p).some((x) => x.i === id)), 'node');
  }
  const byRes = new Map();
  for (const [p, where] of has) {
    for (const e of p.edges) {
      if (!byRes.has(e.res)) byRes.set(e.res, { produces: new Map(), uses: new Map(), amplifies: new Map(), weight: 0 });
      const row = byRes.get(e.res);
      const side = e.verb === 'PRODUCES' ? row.produces : USES.includes(e.verb) ? row.uses : e.verb === 'AMPLIFIES' ? row.amplifies : null;
      if (!side) continue;
      side.set(p, where);
      if (side === row.produces) row.weight = Math.max(row.weight, WEIGHT[where]);
    }
  }
  return { has, byRes };
}

// ---------- o que mostrar ----------

/** O que todo personagem tem, ou o próprio hit causa (ailment do tipo de dano, stun): usar isso não é uma falta da build. */
const GIVEN = new Set(['strength', 'dexterity', 'intelligence', 'presence', 'evasion', 'armour', 'energy shield', 'spirit', 'stun threshold',
  'ailment', 'ignite', 'shock', 'chill', 'freeze', 'stun', 'heavy stun']);
const hasProducer = (r) => !GIVEN.has(r.name) && r.edges.some((e) => e.verb === 'PRODUCES' && reachable(e.rec));

/** Corrupting Cry I, II...: fica só o maior nível do support (ou o que está na build). */
function lastTiers(list) {
  const top = new Map();
  for (const row of list) {
    const g = row.p.kind === 'SUPPORT' ? skills.gemOf(row.p.name) : null;
    row.family = g && g.f;
    row.tier = row.family ? (mine.has.has(row.p) ? 1000 : 0) + (g.r || 0) : 0;
    if (row.family && row.tier > (top.get(row.family) ?? -1)) top.set(row.family, row.tier);
  }
  return list.filter((row) => !row.family || row.tier === top.get(row.family));
}

/** Um recurso de cada vez, para a primeira tela não ser toda do mesmo. */
function mixed(list) {
  const lanes = new Map();
  for (const row of list) {
    const r = row.edges.reduce((a, b) => (b.score > a.score ? b : a)).res;
    if (!lanes.has(r)) lanes.set(r, []);
    lanes.get(r).push(row);
  }
  const out = [];
  for (let i = 0; out.length < list.length; i += 1) for (const lane of lanes.values()) if (lane[i]) out.push(lane[i]);
  return out;
}

/** Nó de outra ascendência não serve a esta build. */
const reachable = (p) => !p.ascendancy || p.ascendancy === state.build.ascendancy;
const isAnchor = (e) => e.score > 0;
/** Skill sem tier de gema: só vem concedida por um item ou nó. */
const granted = (p) => p.kind === 'SKILL' && !skills.gemOf(p.name)?.r;
const ROLES = {
  anchor: { name: t('Âncoras'), test: isAnchor, hint: t('O que fica mais forte com este recurso: lê, gasta, repete ou libera.') },
  produces: { name: t('Quem produz'), test: (e) => e.verb === 'PRODUCES', hint: t('O que cria ou aplica este recurso.') },
  amplifies: { name: t('Quem amplia'), test: (e) => e.verb === 'AMPLIFIES' || e.verb === 'UNLOCKS', hint: t('O que aumenta o efeito, a chance ou o teto deste recurso.') },
};

/** As linhas da lista: [{ p, edges, rank }], uma por peça, na ordem do mapa ou do ganho medido. */
function rows(sort = ui.sort) {
  const kinds = KIND_GROUPS.find(([id]) => id === ui.kind)[2];
  const words = ui.query.toLowerCase().split(/\s+/).filter(Boolean);
  const forBuild = !ui.res && !ui.all;
  const found = new Map();
  const take = (e, rank) => {
    const { rec: p } = e;
    if (forBuild && !words.length && granted(p)) return;
    if (!reachable(p) || (kinds && !kinds.includes(p.kind))) return;
    if (words.length) {
      const hay = `${p.name} ${p.owner} ${p.lines.join(' ')} ${e.res.name}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) return;
    }
    const row = found.get(p) || { p, edges: [], rank: 0 };
    if (!row.edges.some((x) => x.res === e.res && x.text === e.text)) row.edges.push(e);
    row.rank = Math.max(row.rank, rank);
    found.set(p, row);
  };
  if (ui.res) {
    for (const e of ui.res.edges) if (ROLES[ui.role].test(e)) take(e, e.score + (mine.has.has(e.rec) ? 10 : 0));
  } else {
    for (const r of map.res) {
      const own = mine.byRes.get(r);
      if (!ui.all && (r.generic || !own || !own.produces.size)) continue;
      if (ui.all && r.generic && !words.length) continue;
      for (const e of r.edges) if (isAnchor(e) && (ui.all || !mine.has.has(e.rec))) take(e, e.score * (1 + (own ? own.weight : 0) / 4));
    }
  }
  let list = lastTiers([...found.values()]);
  hidden = 0;
  if (forBuild && !ui.refused) {
    const all = list.length;
    list = list.filter((row) => !measured.get(row.p)?.refused);
    hidden = all - list.length;
  }
  // Dano primeiro, EHP como desempate; nó pelo ganho por ponto; sem efeito próprio depois; não medido no fim.
  const gain = (row) => {
    const m = measured.get(row.p);
    if (!m || m.skip) return -1e9;
    if (m.idle) return -1e-6;
    const v = (changed(m.damage) ? Math.min(m.damage.rel, 1e6) : 0) + (changed(m.ehp) ? m.ehp.rel / 1000 : 0);
    return m.points > 1 && !m.removed ? v / m.points : v;
  };
  list.sort((a, b) => (sort === 'gain' ? gain(b) - gain(a) || 0 : 0) || b.rank - a.rank || a.p.name.localeCompare(b.p.name));
  return sort === 'map' && !ui.res && !words.length ? mixed(list) : list;
}

// ---------- medir ----------

const clone = (b) => JSON.parse(JSON.stringify(b));
function run(build) {
  const r = JSON.parse(hooks.engine().trial(JSON.stringify(build), FIELDS));
  const minions = r.minions.reduce((sum, m) => sum + (m.output.PackTotalDPS ?? m.output.TotalDPS ?? 0), 0);
  const own = r.player.CombinedDPS || r.player.TotalDPS || 0;
  const dps = own + minions;
  return { ...r, dps, hit: r.player.AverageDamage || 0, ehp: r.player.TotalEHP };
}

const skip = (why, refused = false) => ({ skip: why, refused });
/** Tirar o support já sobe o dano da tela: ele está ali por algo que o DPS não conta (projéteis a mais, área). */
const utility = (d) => Boolean(d) && d.rel > 0.005;

/** Os testes possíveis de uma peça: { tries: [{ build, how, group }], added } ou { skip }. Vale o que der mais dano. */
function plans(p) {
  const build = engineBuild();
  const at = build.main.group - 1;
  const main = build.skills[at];
  const where = mine.has.get(p);
  if (['SKILL', 'META', 'SUPPORT'].includes(p.kind)) {
    const g = skills.gemOf(p.name);
    if (!g) return skip(t('Esta gem não está nos dados do motor.'));
    if (where) {
      const tries = [];
      build.skills.forEach((group, gi) => group.gems.forEach((x, xi) => {
        if (skills.gemOf(x.name) !== g || x.enabled === false || (g.s && where === 'main' && gi !== at)) return;
        const copy = clone(build);
        copy.skills[gi].gems[xi].enabled = false;
        tries.push({ build: copy, how: t('Sem ela na build.'), group: gi });
      }));
      return tries.length ? { tries: tries.slice(0, 1), removed: true } : skip(t('Está num companion: teste na aba Equipamento.'));
    }
    if (g.s) {
      if (!main || !main.gems.length) return skip(t('A build não tem skill principal para receber o support.'));
      const active = main.gems[0]?.name || '';
      const list = main.gems.map((x, i) => ({ i, g: skills.gemOf(x.name), on: x.enabled !== false })).filter((x) => x.g && x.g.s && x.on);
      const family = g.f && list.find((x) => x.g.f === g.f);
      const swaps = family ? [family] : list.length >= MAX_SUPPORTS ? list : [null];
      return {
        tries: swaps.map((out) => {
          const copy = clone(build);
          const bare = out ? clone(build) : null; // só tirando o que sai: separa o ganho da peça do ganho de tirar a outra
          if (bare) bare.skills[at].gems[out.i].enabled = false;
          const gem = { name: g.n, level: Math.min(g.m || 1, 20), quality: 0, enabled: true };
          if (out) copy.skills[at].gems[out.i] = gem; else copy.skills[at].gems.push(gem);
          return { build: copy, bare, out: out && out.g.n, group: at, gem: g.n, how: out ? t`Em ${active}, no lugar de ${out.g.n}.` : t`Em ${active}, num encaixe livre.` };
        }), usable: true,
      };
    }
    const level = Math.min(g.m || 20, main?.gems[0]?.level || 20);
    const copy = clone(build);
    if (/persistent|aura/i.test(g.g) || /buff/i.test(g.t)) {
      copy.skills.push({ enabled: true, gems: [{ name: g.n, level, quality: 0, enabled: true }] });
      return { tries: [{ build: copy, group: copy.skills.length - 1, how: t`Ligada junto com o resto, nível ${level}, sem supports.` }], usable: true };
    }
    if (p.kind === 'META') return skip(t('Meta gem depende das skills encaixadas nela: monte o grupo em Skills para medir.'));
    const supports = (main?.gems || []).filter((x) => skills.gemOf(x.name)?.s);
    copy.skills.push({ enabled: true, gems: [{ name: g.n, level, quality: 0, enabled: true }, ...clone(supports)] });
    copy.main = { group: copy.skills.length, part: 1 };
    const one = { build: copy, main: true, group: copy.skills.length - 1, how: t`Como skill principal, nível ${level}, com os mesmos supports de hoje.` };
    // Ballista e outros totens: a parte 1 pode ser só a colocação, sem dano. Mede também a 2; vale a que der mais.
    const placed = /totem/i.test(`${g.g} ${g.t} ${g.w || ''}`) ? [{ ...one, build: { ...copy, main: { ...copy.main, part: 2 } } }] : [];
    return { tries: [one, ...placed], usable: true };
  }
  if (['PASSIVE', 'NOTABLE', 'KEYSTONE', 'ASCENDANCY_NODE'].includes(p.kind)) {
    const list = nodesOf(p).map((n) => ({ n, plan: treeView.plan(n.i) })).filter((x) => x.plan && (where ? !x.plan.on : x.plan.on));
    if (!list.length) return skip(t('Não achei este nó na árvore desta build.'));
    list.sort((a, b) => a.plan.points - b.plan.points);
    const { n, plan } = list[0];
    if (plan.choice && plan.on) return skip(t('Este nó pede uma escolha: abra na árvore para escolher e medir.'));
    const how = plan.on ? (plan.points > 1 ? t`Com o caminho até ele: ${plan.points} pontos.` : t('Custa 1 ponto.'))
      : (plan.points > 1 ? t`Sem ele e o que depende dele: ${plan.points} pontos a menos.` : t('Sem ele: 1 ponto a menos.'));
    const bare = plan.on && plan.points > 1 ? { ...clone(plan.build), passives: plan.build.passives.filter((i) => i !== n.i) } : null;
    return { tries: [{ build: plan.build, bare, how }], removed: !plan.on, points: plan.points, node: n.i };
  }
  if (p.kind === 'UNIQUE' || p.kind === 'JEWEL_UNIQUE') {
    if (where) {
      const copy = clone(build);
      copy.items = copy.items.filter((i) => items.headOf(i.text).name !== p.name);
      return { tries: [{ build: copy, how: t('Com o slot vazio.') }], removed: true };
    }
    const u = map.uniques.get(p.name);
    if (!u) return skip(t('Este unique não está no catálogo da página.'));
    const { list, missing } = gear.tryItem(u.x);
    if (!list.length) return skip(t('Nenhum slot livre para ele nesta build.'));
    return { tries: list.map((x) => ({ build: x.build, how: t`No slot ${x.slot}, com rolls médios e as runas da peça atual.` })), missing, item: u.x };
  }
  return skip(t('Afixo, runa ou joia de raio não se mede sozinho: ponha no item em Equipamento e compare.'));
}

/** A diferença entre dois resultados: { from, to, rel } ou null quando não há número dos dois lados. */
function diff(from, to) {
  if (from === undefined || to === undefined || (!from && !to)) return null;
  return { from, to, rel: from ? (to - from) / Math.abs(from) : to > 0 ? Infinity : 0 };
}

function measure(p) {
  if (measured.has(p)) return measured.get(p);
  let out;
  try {
    base ||= run(engineBuild());
    const plan = plans(p);
    if (plan.skip) out = plan;
    else {
      let best = null;
      let refused = null;
      const damageOf = (from, to) => (base.dps > 0 || to.dps > 0 ? diff(from.dps, to.dps) : diff(from.hit, to.hit));
      for (const x of plan.tries) {
        const r = run(x.build);
        const info = x.group === undefined ? null : r.skills.player[x.group];
        const gem = x.gem && info && info.gems.find((y) => skills.gemOf(y.name)?.n === x.gem);
        if (gem && gem.accepted === false) { refused = t`Incompatível com a skill principal: ${tell(gem.reason)}`; break; }
        if (!plan.removed && info && info.disabled) { refused = t`O motor não usa esta skill: ${tell(info.disabled)}`; continue; }
        if (x.main && !(r.dps > 0) && !(r.hit > 0)) { refused = t('O motor não calcula dano para esta skill: ou ela não bate, ou a regra dela ainda não está no motor.'); continue; }
        const bare = x.bare ? run(x.bare) : null;
        const own = bare ? { damage: damageOf(bare, r), ehp: diff(bare.ehp, r.ehp) } : null;
        const rest = bare ? { damage: damageOf(base, bare), ehp: diff(base.ehp, bare.ehp) } : null;
        const one = { ...x, damage: damageOf(base, r), perUse: !(base.dps > 0 || r.dps > 0), ehp: diff(base.ehp, r.ehp), own, rest, r, keeps: !(x.out && utility(rest.damage)) };
        if (!best || (one.keeps && !best.keeps) || (one.keeps === best.keeps && (one.damage?.to ?? 0) > (best.damage?.to ?? 0))) best = one;
      }
      if (!best) out = skip(refused, true);
      else {
        const known = new Set(base.unmodelled.map((u) => `${u.source}|${u.what}`));
        const fresh = best.r.unmodelled.filter((u) => !known.has(`${u.source}|${u.what}`)).map((u) => tell(u.what));
        const spirit = best.r.player.SpiritUnreserved;
        // Sem efeito próprio, o que mudou veio do caminho ou do support que saiu: não é mérito da peça.
        const mineOnly = best.own || best;
        out = {
          how: best.how, damage: best.damage, perUse: best.perUse, ehp: best.ehp, build: best.build, own: best.own, rest: best.rest, out: best.out,
          idle: !changed(mineOnly.damage) && !changed(mineOnly.ehp), main: best.main,
          removed: plan.removed, usable: plan.usable, points: plan.points, node: plan.node, item: plan.item,
          missing: [...new Set([...(plan.missing || []), ...fresh])],
          overSpirit: spirit < 0 && !(base.player.SpiritUnreserved < 0) ? -spirit : 0,
        };
      }
    }
  } catch (e) { out = skip(t`O motor recusou o teste: ${e.message || e}`); }
  measured.set(p, out);
  return out;
}

/** As peças a medir agora: as primeiras da ordem do mapa, até a página encher de peças que servem. */
function todo() {
  const list = rows('map');
  return { list: list.slice(0, shown).filter((x) => !measured.has(x.p)), total: Math.min(shown, list.length) };
}

/** Mede a lista em fatias, para a página não travar, e redesenha no fim. Quem não serve sai e outra peça entra no lugar. */
async function measureList() {
  const id = ++job;
  let pause = performance.now();
  for (let left = todo(); left.list.length; left = todo()) {
    for (let i = 0; i < left.list.length; i += 1) {
      if (id !== job) return;
      measure(left.list[i].p);
      if (performance.now() - pause > 50) {
        progress = { done: left.total - left.list.length + i + 1, total: left.total };
        drawBar();
        await new Promise((r) => setTimeout(r));
        pause = performance.now();
      }
    }
  }
  if (id !== job) return;
  progress = null;
  drawKeepingFocus();
}

/** Depois de qualquer mudança na lista. */
function autoMeasure() {
  clearTimeout(timer);
  job += 1;
  progress = null;
  timer = setTimeout(() => { if (root && !root.hidden && todo().list.length) measureList(); }, 200);
}

// ---------- desenho ----------

const changed = (d) => d && Math.abs(d.to - d.from) > Math.abs(d.from) * 5e-4;
const gainText = (d) => (d.rel === Infinity ? num(Math.round(d.to)) : pct(d.to, d.from));
const tone = (d) => (d.to > d.from ? 'up' : 'down');

function badge(p) {
  const m = measured.get(p);
  if (!m) return h('span', { class: 'sy-gain is-none' }, '…');
  if (m.skip) return h('span', { class: 'sy-gain is-none', title: m.skip }, m.refused ? t('não serve') : t('não medido'));
  if (m.idle) return h('span', { class: 'sy-gain is-none', title: m.how }, m.missing.length ? t('fora do cálculo') : t('sem mudança'));
  const parts = [];
  if (changed(m.damage)) parts.push(h('b', { class: tone(m.damage) }, gainText(m.damage), h('small', {}, ' ', m.perUse ? t('por uso') : t('dano'))));
  if (changed(m.ehp)) parts.push(h('b', { class: tone(m.ehp) }, gainText(m.ehp), h('small', {}, ' EHP')));
  const cost = m.removed ? t('se sair') : m.main ? t('trocando a principal') : m.out ? t`no lugar de ${m.out}` : m.points ? t`${m.points} ponto${m.points > 1 ? 's' : ''}` : null;
  return h('span', { class: 'sy-gain', title: m.how }, parts, cost ? h('small', {}, cost) : null);
}

function picture(p) {
  if (['SKILL', 'META', 'SUPPORT'].includes(p.kind)) return h('span', { class: 'sy-art' }, skills.gemIcon(skills.gemOf(p.name)));
  const u = map.uniques.get(p.name);
  if (u && u.a) return h('span', { class: 'sy-art is-item' }, gear.picture(u.a, ''));
  const n = nodesOf(p)[0];
  const icon = n && n.c !== undefined && map.tree.icons[n.c];
  return h('span', { class: `sy-art is-node k-${p.kind.toLowerCase()}` }, icon ? gear.picture([icon.replace(/^Art\//, '').replace(/\.dds$/i, '')], '') : null);
}

const whereText = (p) => (p.ascendancy || (['UNIQUE', 'JEWEL_UNIQUE'].includes(p.kind) || KIND_GROUPS[6][2].includes(p.kind) ? p.owner : ''));

function chip(p, own) {
  return h('button', { type: 'button', class: `sy-chip ${own ? 'is-mine' : ''}`, title: p.lines.slice(0, 4).join('\n'), onclick: (e) => { e.stopPropagation(); pick(p); } }, p.name);
}

/** Quem alimenta um recurso: primeiro o que já está na build, depois skills e supports. */
function feeders(r, verb, except, limit) {
  const order = { SKILL: 0, META: 1, SUPPORT: 2, ASCENDANCY_NODE: 3, KEYSTONE: 4, NOTABLE: 5, UNIQUE: 6 };
  const list = [...new Set(r.edges.filter((e) => e.verb === verb && e.rec !== except && reachable(e.rec)).map((e) => e.rec))];
  list.sort((a, b) => mine.has.has(b) - mine.has.has(a) || (order[a.kind] ?? 9) - (order[b.kind] ?? 9) || a.name.localeCompare(b.name));
  return { list: list.slice(0, limit), more: Math.max(0, list.length - limit) };
}

function card({ p, edges }) {
  const e = edges.reduce((a, b) => (b.score > a.score ? b : a));
  const own = mine.has.has(p);
  const fed = ui.role === 'anchor' || !ui.res ? feeders(e.res, 'PRODUCES', p, 3) : null;
  return h('li', { class: `sy-card ${ui.picked === p ? 'is-open' : ''}` },
    picture(p),
    h('div', { class: 'sy-body' },
      h('div', { class: 'sy-title' },
        h('button', { type: 'button', class: 'sy-name', 'aria-pressed': String(ui.picked === p), dataset: { rec: p.i }, onclick: () => pick(p) }, p.name),
        h('span', { class: 'sy-kind' }, [KIND_NAMES[p.kind] || p.kind, whereText(p)].filter(Boolean).join(' · ')),
        own ? h('span', { class: 'sy-own' }, t('na build')) : null),
      h('p', { class: 'sy-text' }, e.text),
      h('p', { class: 'sy-link' }, `${VERB_NAMES[e.verb]} `, h('button', { type: 'button', class: 'sy-res', onclick: () => choose(e.res) }, e.res.name),
        fed && fed.list.length ? [h('span', { class: 'sy-by' }, t('alimentado por')), fed.list.map((x) => chip(x, mine.has.has(x)))] : null)),
    h('div', { class: 'sy-side' }, badge(p)));
}

function resourceButton(r, note) {
  return h('li', {}, h('button', { type: 'button', class: 'sy-row', 'aria-pressed': String(ui.res === r), onclick: () => choose(ui.res === r ? null : r) }, h('span', {}, r.name), h('small', {}, note)));
}

function drawResources() {
  const rowsOf = [...mine.byRes].filter(([r]) => !r.generic);
  const count = (m) => m.size;
  const by = (a, b) => b[1].weight - a[1].weight || count(b[1].produces) + count(b[1].uses) - count(a[1].produces) - count(a[1].uses) || a[0].name.localeCompare(b[0].name);
  const spare = rowsOf.filter(([, x]) => count(x.produces) && !count(x.uses)).sort(by);
  const lacking = rowsOf.filter(([r, x]) => !count(x.produces) && count(x.uses) && hasProducer(r)).sort(by);
  const closed = rowsOf.filter(([, x]) => count(x.produces) && count(x.uses)).sort(by);
  const anchors = (r) => new Set(r.edges.filter((e) => isAnchor(e) && reachable(e.rec)).map((e) => e.rec)).size;
  const others = map.res.filter((r) => ![...spare, ...lacking, ...closed].some(([x]) => x === r)).map((r) => [r, anchors(r)]).filter(([, n]) => n).sort((a, b) => b[1] - a[1] || a[0].name.localeCompare(b[0].name));
  const block = (title, hint, list, note) => (list.length ? h('section', { class: 'sy-group' }, h('h3', { class: 'eyebrow' }, title), h('p', { class: 'hint' }, hint), h('ul', {}, list.map(([r, x]) => resourceButton(r, note(r, x))))) : null);
  fill(root.querySelector('.sy-resources'),
    h('h2', { class: 'eyebrow' }, t('Recursos da build')),
    block(t('Sobrando'), t('A build produz, mas nada nela usa.'), spare, (r, x) => t`${count(x.produces)} produz${count(x.produces) > 1 ? 'em' : ''}`),
    block(t('Faltando'), t('Algo na build usa, mas não vi quem produza.'), lacking, (r, x) => t`${count(x.uses)} usa${count(x.uses) > 1 ? 'm' : ''}`),
    block(t('Fechado'), t('A build produz e usa.'), closed, (r, x) => t`${count(x.produces)} produz${count(x.produces) > 1 ? 'em' : ''} · ${count(x.uses)} usa${count(x.uses) > 1 ? 'm' : ''}`),
    h('details', { class: 'sy-group' }, h('summary', {}, t`Outros recursos (${others.length})`), h('ul', {}, others.map(([r, n]) => resourceButton(r, t`${n} âncora${n > 1 ? 's' : ''}`)))),
    h('p', { class: 'hint' }, t('Lido das gems, dos nós e dos uniques. Afixos de itens raros ainda não entram nesta leitura.')));
}

/** A página: as primeiras peças do mapa, na ordem escolhida. */
function page() {
  const all = rows('map');
  const visible = new Set(all.slice(0, shown).map((x) => x.p));
  return { total: all.length, list: ui.sort === 'map' ? all.slice(0, shown) : rows('gain').filter((x) => visible.has(x.p)) };
}

function drawBar() {
  const bar = root.querySelector('.sy-measure-bar');
  if (!bar) return;
  fill(bar,
    h('span', { class: 'hint', role: 'status' }, progress ? t`Medindo ${progress.done} de ${progress.total}…` : t('Medido na build aberta, com a sua Config.')),
    hidden || ui.refused ? h('button', { type: 'button', class: 'ghost', onclick: () => { ui.refused = !ui.refused; draw(); } }, ui.refused ? t('Esconder as que não servem') : t`${hidden} não servem para esta build: mostrar`) : null,
    h('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('Ordenar') }, [['gain', t('Maior ganho')], ['map', t('Ordem do mapa')]].map(([id, name]) => h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(ui.sort === id), onclick: () => { ui.sort = id; draw(); },
    }, name))));
}

function drawList() {
  const title = ui.res ? ui.res.name : ui.all ? t('Todas as âncoras') : t('Para a sua build');
  const hint = ui.res ? ROLES[ui.role].hint : ui.all ? t('Tudo o que multiplica com algum recurso, esteja ou não na build.') : t('Peças que ficam mais fortes com o que a build já produz.');
  const box = root.querySelector('.sy-main');
  fill(box,
    h('header', { class: 'sy-head' },
      h('div', {}, h('h2', {}, title), h('p', { class: 'hint' }, hint)),
      ui.res
        ? [h('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('Papel no recurso') }, Object.entries(ROLES).map(([id, r]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(ui.role === id), onclick: () => { ui.role = id; shown = PAGE; draw(); } }, r.name))),
          h('button', { type: 'button', class: 'ghost', onclick: () => choose(null) }, t('Voltar à build'))]
        : h('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('O que mostrar') }, [[false, t('Para a sua build')], [true, t('Tudo')]].map(([v, name]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(ui.all === v), onclick: () => { ui.all = v; shown = PAGE; draw(); } }, name)))),
    h('div', { class: 'sy-tools' },
      h('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('Tipo de peça') }, KIND_GROUPS.map(([id, name]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(ui.kind === id), onclick: () => { ui.kind = id; shown = PAGE; draw(); } }, name))),
      h('input', { type: 'search', class: 'sy-search', value: ui.query, placeholder: t('Nome ou texto (ex.: poison, frenzy charge)'), 'aria-label': t('Buscar no mapa'), oninput: (e) => { ui.query = e.target.value; shown = PAGE; drawCards(); drawBar(); } })),
    h('div', { class: 'sy-measure-bar' }),
    h('div', { class: 'sy-cards' }));
  drawCards();
  drawBar();
}

function drawCards() {
  const { list, total } = page();
  fill(root.querySelector('.sy-cards'),
    list.length ? h('ul', { class: 'sy-list' }, list.map(card)) : h('p', { class: 'hint' }, ui.res || ui.all || ui.query || ui.kind
      ? t('Nada no mapa com esses filtros.') : t('Ainda não vi a build produzir um recurso que o mapa conheça. Importe uma build ou veja "Tudo".')),
    !list.length && !ui.res && !ui.all ? h('button', { type: 'button', onclick: () => { ui.all = true; draw(); } }, t('Buscar no mapa inteiro')) : null,
    total > shown ? h('button', { type: 'button', onclick: () => { shown += PAGE; drawCards(); drawBar(); } }, t`Mostrar mais (${total - shown})`) : null);
  autoMeasure();
}

function use(m) {
  state.build.skills = clone(m.build.skills);
  state.build.main = { ...m.build.main };
  hooks.changed();
  hooks.redrawEditors();
}

function result(p) {
  const m = measure(p);
  if (m.skip) return h('div', { class: 'sy-result' }, h('p', {}, m.skip));
  const line = (name, d) => (d ? h('li', {}, h('span', {}, name), h('span', { class: 'muted' }, `${num(Math.round(d.from))} → ${num(Math.round(d.to))}`), h('b', { class: changed(d) ? tone(d) : '' }, changed(d) ? gainText(d) : '=')) : null);
  const part = (d) => (d && changed(d) ? `${gainText(d)}` : '0%');
  const split = m.own && [['damage', t('dano')], ['ehp', 'EHP']].filter(([k]) => changed(m.own[k]) || changed(m.rest[k])).map(([k, name]) => t`${name}: ${part(m.own[k])} da peça, ${part(m.rest[k])} ${m.out ? t`por tirar ${m.out}` : t('do caminho')}`).join(' · ');
  return h('div', { class: 'sy-result' },
    h('p', { class: 'hint' }, m.how),
    h('ul', { class: 'g-changes' }, line(m.perUse ? t('Dano por uso') : t('Dano por segundo'), m.damage), line('Total EHP', m.ehp)),
    split ? h('p', { class: 'hint' }, split) : null,
    m.main ? h('p', { class: 'hint' }, t('É outra skill: o número de hits, a área e o ritmo de uso mudam junto. Os supports de hoje podem não ser os melhores para ela.')) : null,
    granted(p) ? h('p', { class: 'warn-text' }, t('Esta skill não é uma gem comum: vem de um item ou nó.')) : null,
    m.points > 1 && !m.removed && !m.idle && changed(m.damage) && m.damage.rel !== Infinity ? h('p', { class: 'hint' }, t`${signed(m.damage.rel * 100 / m.points)}% de dano por ponto.`) : null,
    m.overSpirit ? h('p', { class: 'warn-text' }, t`Falta Spirit para ligar: ${num(m.overSpirit)}.`) : null,
    m.idle ? h('p', { class: 'warn-text' }, m.missing.length ? t('O motor não calcula parte do que ela faz, então o zero não quer dizer que não rende.') : t('Nada mudou no cálculo: a condição dela pode estar desligada em Config, ou ela não vale para esta skill.')) : null,
    m.missing.length ? h('details', {}, h('summary', {}, t`Fora do cálculo (${m.missing.length})`), h('ul', { class: 'plain' }, m.missing.slice(0, 12).map((x) => h('li', {}, x)))) : null,
    h('div', { class: 'actions' },
      m.usable ? h('button', { type: 'button', onclick: () => use(m) }, t('Usar na build')) : null,
      m.node !== undefined ? h('button', { type: 'button', onclick: () => hooks.goNode(m.node) }, t('Ver na árvore')) : null,
      m.item ? h('button', { type: 'button', onclick: () => gear.openTrial(m.item) }, t('Comparar com a peça atual')) : null));
}

function drawDetail() {
  const box = root.querySelector('.sy-detail');
  const p = ui.picked;
  if (!p) {
    fill(box, h('h2', { class: 'eyebrow' }, t('Peça')), h('p', { class: 'hint' }, t('Clique numa peça para ver o texto inteiro, quem a alimenta e quanto ela rende na sua build.')),
      h('p', { class: 'hint' }, t('O mapa lê os textos do jogo por regras: uma ligação é uma pista. O número vem do motor, com a sua Config do jeito que está.')));
    return;
  }
  const res = [...new Set(p.edges.map((e) => e.res))];
  const key = p.edges.filter((e) => !e.res.generic || res.length === 1);
  const section = (title, r, verb) => { const f = feeders(r, verb, p, 8); return f.list.length ? h('div', { class: 'sy-feed' }, h('h4', {}, title), f.list.map((x) => chip(x, mine.has.has(x))), f.more ? h('button', { type: 'button', class: 'ghost', onclick: () => { ui.role = verb === 'PRODUCES' ? 'produces' : 'amplifies'; choose(r, true); } }, t`mais ${f.more}`) : null) : null; };
  const focus = ui.res && res.includes(ui.res) ? [ui.res] : [...new Set(key.filter(isAnchor).map((e) => e.res))].slice(0, 2);
  fill(box,
    h('header', { class: 'sy-detail-head' }, picture(p), h('div', {}, h('h2', {}, p.name), h('p', { class: 'sy-kind' }, [KIND_NAMES[p.kind] || p.kind, whereText(p)].filter(Boolean).join(' · '))),
      h('button', { type: 'button', class: 'ghost icon', 'aria-label': t('Fechar'), onclick: () => pick(null) }, '×')),
    result(p),
    h('ul', { class: 'sy-lines' }, p.lines.map((l) => h('li', { class: key.some((e) => e.text === l && isAnchor(e)) ? 'is-anchor' : '' }, l))),
    p.note ? h('p', { class: 'hint' }, p.note) : null,
    focus.map((r) => h('section', { class: 'sy-focus' }, h('h3', {}, r.name), section(t('Quem produz'), r, 'PRODUCES'), section(t('Quem amplia'), r, 'AMPLIFIES'))),
    h('div', { class: 'sy-feed' }, h('h4', {}, t('Mexe com')), res.map((r) => h('button', { type: 'button', class: 'sy-res', onclick: () => choose(r) }, r.name))));
}

function pick(p) {
  ui.picked = p;
  draw();
  if (p && innerWidth < 1240) root.querySelector('.sy-detail').scrollIntoView({ block: 'start' });
}

function choose(r, keepRole = false) {
  ui.res = r;
  if (!keepRole) ui.role = 'anchor';
  shown = PAGE;
  draw();
}

function drawKeepingFocus() {
  const typing = root.contains(document.activeElement) && document.activeElement.type === 'search';
  if (typing) { drawCards(); drawBar(); } else draw();
}

function draw() {
  if (!root || root.hidden) return;
  if (error) { fill(root, h('div', { class: 'banner banner-error' }, t`Não consegui carregar o mapa: ${error}`)); return; }
  if (!map) { fill(root, h('p', { class: 'hint tree-loading' }, t('Carregando o mapa…'))); return; }
  if (!root.querySelector('.sy-main')) fill(root, h('aside', { class: 'sy-resources pane' }), h('section', { class: 'sy-main pane' }), h('aside', { class: 'sy-detail pane' }));
  const active = root.contains(document.activeElement) ? document.activeElement : null;
  const focus = active?.dataset.rec;
  drawResources();
  drawList();
  drawDetail();
  if (focus) root.querySelector(`[data-rec="${focus}"]`)?.focus({ preventScroll: true });
}

/** A build mudou? Então as medições e a leitura não valem mais. */
function refresh() {
  if (!map) return;
  const key = JSON.stringify(engineBuild());
  if (key === buildKey) return;
  buildKey = key;
  job += 1;
  progress = null;
  base = null;
  measured = new Map();
  mine = readBuild();
  draw();
}

async function show(el) {
  root = el;
  if (!map && !error) {
    draw();
    try { map = await load(); } catch (e) { error = String(e.message || e); }
    if (map) {
      // Medir uma peça que a build ainda não usa precisa dos dados dela no motor.
      engineHost.need('passives', 'items', 'skills', 'minions');
      hooks.changed();
    }
  }
  refresh();
  draw();
}

export const synergyView = {
  id: 'synergy', label: 'Synergy', before: 'gabarito', show, refresh,
  available: () => engineHost.hasIndex('synergy'),
};
