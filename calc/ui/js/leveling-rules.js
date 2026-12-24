// As regras do leveling, sem tela: como a etapa de um nível sai da etapa seguinte, o que é edição do autor e o que avisar.
// Teste: node tools/check_leveling.mjs.
//
// Um plano é { on, at, stages: [{ id, level, own }] }; a build final é a de sempre. Cada etapa nasce da seguinte (a última,
// da final) cortada para o nível dela, e guarda em `own` só as partes em que o autor mexeu:
//   tree { passives, attribute_choices } · skills { skills, main } · items { slot: item | null } · companions · config · mods
// Assim, mudar a final muda sozinho o que as etapas ainda herdam, e não toca no que já é próprio delas.

/** Fim de cada trecho: logo antes de um salto de arma, ou fim de ato. */
export const DEFAULT_LEVELS = [15, 32, 45, 59, 64, 74];
export const MAPS = 65;
/** Primeiro nível de cada ato: [nível, pontos de missão (PoB 0.27.0), penalidade de resistência, ato]. */
export const ACTS = [[65, 24, -60, 0], [61, 20, -50, 6], [54, 16, -40, 5], [46, 12, -30, 4], [33, 8, -20, 3], [16, 4, -10, 2], [1, 0, 0, 1]];
export const actOf = (level) => ACTS.find(([from]) => level >= from);
/** Pontos de ascendência pelo nível: método do juiz do Finder (as quatro ascensões), não regra do jogo. */
const ASCENSIONS = [[75, 8], [60, 6], [38, 4], [22, 2], [1, 0]];
export function ascPoints(level, plan) {
  const from = plan?.fullAscendancyFrom;
  if (Number.isInteger(from) && from >= 1 && level >= from) return 8;
  return ASCENSIONS.find(([min]) => level >= min)[1];
}
export const passivePoints = (level) => level - 1 + actOf(level)[1];

/** Nível de personagem que cada nível de gem pede (583 das 587 gems com tabela nos dados da 1.0). */
export const GEM_REQ = [0, 3, 6, 10, 14, 18, 22, 26, 31, 36, 41, 46, 52, 58, 64, 66, 72, 78, 84, 90];
export const maxGemLevel = (level) => GEM_REQ.filter((r) => r <= level).length;
/** A skill sai de uma gem bruta do tier dela: libera quando o personagem usa gem desse nível. */
export const unlockLevel = (tier) => Math.max(1, GEM_REQ[Math.min(Math.max(tier || 1, 1), 20) - 1]);

/** Supports por skill e tier que as gems brutas garantidas cortam (Finder: judge.JEWELLERS e SUPPORT_GEMS). */
export const supportCap = (level, isMain) => (level >= MAPS ? 5 : level >= 33 && isMain ? 3 : 2);
export const supportTier = (level) => (level >= MAPS ? 5 : level >= 46 ? 4 : level >= 33 ? 2 : 1);
const SUPPORT_GEMS = [[46, { 1: 12, 2: 1, 4: 2 }], [33, { 1: 12, 2: 1 }], [16, { 1: 12 }], [1, { 1: 7 }]];
/** Supports [{name, tier}] sem gem bruta garantida até o nível; do maior tier para o menor, cada um com a menor que serve. */
export function supportsShort(list, level) {
  if (level >= MAPS) return [];
  const gems = Object.entries(SUPPORT_GEMS.find(([from]) => level >= from)[1]).flatMap(([tier, n]) => Array(n).fill(Number(tier)));
  return [...list].sort((a, b) => b.tier - a.tier).filter(({ tier }) => {
    const at = gems.findIndex((g) => g >= tier);
    if (at < 0) return true;
    gems.splice(at, 1);
    return false;
  });
}

/** Onde a arma muda de verdade: ganho de dano físico de uma arma rara com a melhor base e os melhores mods físicos daquele
    nível contra o nível anterior (dados da 1.0, sem bases Runeforged; só saltos de 15% ou mais). Wand e Sceptre: novo +nível. */
export const WEAPON_JUMPS = {
  'One Hand Mace': { 8: 48, 10: 47, 16: 49, 33: 40, 36: 15, 46: 20, 54: 16, 60: 17, 75: 17 },
  'Two Hand Mace': { 8: 30, 11: 29, 16: 60, 28: 30, 33: 34, 45: 19, 46: 18, 54: 16, 60: 15, 75: 15 },
  Bow: { 5: 34, 8: 41, 11: 21, 16: 55, 22: 16, 33: 23, 39: 35, 46: 20, 60: 17, 75: 16 },
  Crossbow: { 5: 31, 8: 39, 16: 44, 20: 15, 26: 19, 33: 29, 46: 21, 60: 18, 65: 27, 75: 16 },
  Spear: { 5: 35, 8: 41, 16: 57, 33: 37, 40: 17, 46: 20, 60: 18, 75: 19 },
  Quarterstaff: { 8: 39, 11: 34, 16: 27, 20: 30, 28: 20, 33: 34, 46: 20, 49: 23, 60: 17, 75: 22, 78: 27 },
  'One Hand Sword': { 8: 40, 16: 68, 27: 15, 33: 46, 45: 19, 46: 20, 54: 16, 60: 17, 75: 19 },
  'Two Hand Sword': { 5: 30, 8: 33, 16: 58, 23: 18, 27: 19, 33: 32, 45: 18, 46: 18, 60: 16, 75: 20 },
  'One Hand Axe': { 8: 43, 10: 30, 16: 44, 20: 20, 33: 44, 45: 22, 46: 20, 60: 17, 75: 17 },
  'Two Hand Axe': { 8: 34, 10: 25, 16: 58, 33: 45, 46: 18, 54: 21, 60: 16, 75: 16 },
  Dagger: { 8: 60, 10: 40, 16: 46, 33: 36, 46: 23, 54: 22, 60: 20, 75: 20 },
  Claw: { 6: 34, 8: 42, 12: 22, 16: 39, 22: 18, 33: 34, 45: 17, 46: 20, 60: 18, 65: 22, 75: 18 },
  Flail: { 6: 33, 8: 40, 16: 57, 26: 28, 33: 34, 45: 18, 46: 20, 60: 18, 75: 18 },
};
export const LEVEL_MODS = { Wand: ['Spell', { 5: 1, 35: 2, 60: 3 }], Sceptre: ['Minion', { 2: 1, 25: 2, 55: 3, 78: 4 }] };
export const BOOTS = { 16: 15, 33: 20, 46: 25, 65: 30 };

// ---------- comparar ----------

const clone = (v) => JSON.parse(JSON.stringify(v));
/** Texto igual para valores iguais, com as chaves em ordem (a tela mexe na ordem e deixa campos indefinidos). */
export function canon(v) {
  if (Array.isArray(v)) return `[${v.map((x) => canon(x === undefined ? null : x)).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}
const same = (a, b) => canon(a) === canon(b);
const treeOf = (b) => ({ passives: [...new Set(b.passives)].sort((x, y) => x - y), attribute_choices: b.attribute_choices || {} });
const PART = {
  tree: treeOf,
  skills: (b) => ({ skills: b.skills, main: b.main }),
  companions: (b) => b.companions || [],
  config: (b) => b.config || {},
  mods: (b) => b.mods || [],
};
const bySlot = (b) => new Map((b.items || []).map((i) => [i.slot, i]));

// ---------- derivar ----------

/** Quais nós de `have` ficam com `main` pontos de árvore e `asc` de ascendência. Vai pelo notable, keystone ou socket mais
    perto do que já ficou, um de cada vez, e gasta o que sobrar nos nós vizinhos: nunca deixa nó solto.
    `tree`: { starts: [ids], next(id) => [ids], kind(id) => 'main' | 'asc' | 'free', goal(id) => bool } */
export function cutTree(have, main, asc, tree) {
  const all = new Set(have);
  const kept = new Set();
  const left = { main, asc };
  const start = tree.starts.filter((id) => id !== undefined);
  // Cada novo alvo revisita as mesmas ligações. A árvore e o conjunto permitido
  // são fixos durante este corte, inclusive quando já há oito pontos de ascendência.
  const neighbours = new Map();
  const next = (id) => {
    if (!neighbours.has(id)) neighbours.set(id, tree.next(id).filter(to => all.has(to)).sort((a, b) => a - b));
    return neighbours.get(id);
  };
  for (;;) {
    const prev = new Map();
    const cost = new Map();
    const from = [...start, ...kept];
    for (const id of from) cost.set(id, 0);
    let ring = from;
    let pick = null;
    let spare = null;
    for (let d = 1; ring.length && !pick; d += 1) {
      const out = [];
      for (const id of ring) for (const to of next(id)) {
        if (cost.has(to)) continue;
        const kind = tree.kind(to);
        const need = kind === 'free' ? 0 : 1;
        cost.set(to, cost.get(id) + need);
        prev.set(to, id);
        if (kind !== 'free' && cost.get(to) > left[kind]) continue;
        out.push(to);
        if (tree.goal(to)) pick ??= to; else spare ??= to;
      }
      ring = out;
    }
    const target = pick ?? spare;
    if (target == null) break;
    const path = [];
    for (let at = target; at !== undefined && !kept.has(at) && !start.includes(at); at = prev.get(at)) path.push(at);
    for (const id of path) { kept.add(id); const kind = tree.kind(id); if (kind !== 'free') left[kind] -= 1; }
  }
  return [...kept].sort((a, b) => a - b);
}

const isMods = (key) => /^(condition|multiplier|buff)/.test(key) || /Charges$/.test(key);

/** Um grupo de gems no nível da etapa, ou null se a skill ainda não liberou. */
function groupAt(g, level, isMain, gemOf) {
  const [first, ...rest] = g.gems;
  if (!first) return clone(g);
  const info = gemOf(first.name) || {};
  if (info.r && unlockLevel(info.r) > level) return null;
  const at = (x) => ({ ...x, level: Math.min(x.level, Math.max(1, maxGemLevel(level))) });
  let supports = 0;
  const gems = [at(first)];
  for (const x of rest) {
    const i = gemOf(x.name) || {};
    if (!i.s) { if (!(i.r && unlockLevel(i.r) > level)) gems.push(at(x)); continue; }
    if (level < MAPS && (i.l || (i.r || 0) > supportTier(level))) continue;
    if (supports >= supportCap(level, isMain)) continue;
    supports += 1;
    gems.push({ ...x });
  }
  // Sem tier: vem de item, nó ou ascendência. Na campanha fica na lista, desligada, até o autor dizer que já tem.
  return { ...g, enabled: level < MAPS && !info.r ? false : g.enabled, gems };
}

/** A build `next` cortada para o nível `level`. `data`: { gemOf(nome), reqOf(item) => nível, tree(build) ou null }. */
export function derive(next, level, data, plan) {
  const b = clone(next);
  const campaign = level < MAPS;
  b.level = level;
  const tree = data.tree(next);
  if (tree) {
    b.passives = cutTree(next.passives, passivePoints(level), ascPoints(level, plan), tree);
    // Recompensa de missão não tem ligação nem ato nos dados: fica só dos mapas em diante.
    if (!campaign) b.passives = [...b.passives, ...next.passives.filter((id) => tree.quest(id))].sort((x, y) => x - y);
    b.attribute_choices = Object.fromEntries(Object.entries(next.attribute_choices || {}).filter(([id]) => b.passives.includes(Number(id))));
  }
  const kept = next.skills.map((g, i) => groupAt(g, level, i + 1 === next.main.group, data.gemOf));
  b.skills = kept.filter(Boolean);
  const main = kept[next.main.group - 1];
  // A principal ainda não existe neste nível: fica marcada a primeira ligada, e o aviso pede a escolha.
  b.main = main ? { group: b.skills.indexOf(main) + 1, part: next.main.part } : { group: Math.max(1, b.skills.findIndex((g) => g.enabled !== false) + 1), part: 1 };
  const fits = (i) => !campaign && data.reqOf(i) <= level && !(/^Jewel (\d+)$/.test(i.slot) && tree && !b.passives.includes(Number(i.slot.slice(6))));
  b.items = b.items.filter(fits);
  b.companions = (b.companions || []).filter((c) => {
    const tier = (data.gemOf(c.skill) || {}).r;
    return tier ? unlockLevel(tier) <= level : ascPoints(level, plan) > 0;
  }).map((c) => ({
    ...c, level: Math.min(c.level, Math.max(1, maxGemLevel(level))),
    items: campaign ? [] : (c.items || []).filter((i) => data.reqOf(i) <= level),
    skills: (c.skills || []).map((g) => groupAt(g, level, false, data.gemOf)).filter(Boolean),
  }));
  if (campaign) {
    // Monstro comum do nível, com a penalidade do ato e sem carga nem condição que ninguém ligou nesta etapa.
    b.config = Object.fromEntries(Object.entries(b.config || {}).filter(([k]) => !isMods(k)));
    delete b.config.useSecondWeaponSet;
    Object.assign(b.config, { enemyLevel: level, enemyIsBoss: 'None', resistancePenalty: actOf(level)[2] });
    b.mods = [];
  }
  return b;
}

/** Põe por cima da etapa automática o que é próprio dela. */
export function applyOwn(auto, own = {}) {
  const b = clone(auto);
  if (own.tree) Object.assign(b, clone(own.tree));
  if (own.skills) Object.assign(b, clone(own.skills));
  for (const k of ['companions', 'config', 'mods']) if (own[k]) b[k] = clone(own[k]);
  if (own.items) {
    const slots = bySlot(b);
    for (const [slot, item] of Object.entries(own.items)) { if (item) slots.set(slot, clone(item)); else slots.delete(slot); }
    b.items = [...slots.values()];
  }
  return b;
}

/** O que `build` tem de diferente da etapa automática: é o que a etapa guarda. */
export function ownOf(build, auto) {
  const own = {};
  for (const [k, read] of Object.entries(PART)) if (!same(read(build), read(auto))) own[k] = clone(read(build));
  const a = bySlot(auto);
  const b = bySlot(build);
  const items = {};
  for (const [slot, item] of b) if (!same(item, a.get(slot))) items[slot] = clone(item);
  for (const slot of a.keys()) if (!b.has(slot)) items[slot] = null;
  if (Object.keys(items).length) own.items = items;
  return own;
}

/** As etapas que valem com esta build final, em ordem: as acima do nível dela ficam guardadas, fora da linha. */
export const activeStages = (plan, final) => plan.stages.filter((s) => s.level <= final.level).sort((a, b) => a.level - b.level || a.order - b.order);

/** Resolve da final para trás: [{ stage, auto, build }] na ordem da linha do tempo, sem a final. */
export function resolveAll(plan, final, data, tidy = (b) => b) {
  const out = [];
  let next = final;
  for (const stage of activeStages(plan, final).reverse()) {
    const auto = tidy(derive(next, stage.level, data, plan));
    const build = tidy(applyOwn(auto, stage.own));
    out.unshift({ stage, auto, build });
    next = build;
  }
  return out;
}

/** Ordem de compra a partir da classe e da ascendência. As etapas dão a
    prioridade. Dentro de uma etapa, a rota salva desempata os ramos acessíveis. */
export function pointOrder(builds, at, tree, parents = new Map()) {
  const order = new Map();
  if (!tree || !builds[at]) return order;
  const entered = new Map();
  let route = new Set();
  for (const [i, build] of builds.entries()) {
    const next = new Set(build.passives);
    // Não misturar na prévia duas rotas que exigem devolver pontos.
    if (i > at && [...route].some((id) => !next.has(id) && tree.kind(id) !== 'free')) break;
    for (const id of next) if (!route.has(id)) entered.set(id, i);
    route = next;
  }
  const reached = new Set(tree.starts.filter((id) => id != null));
  const available = new Set();
  const expand = (id) => {
    for (const to of tree.next(id)) {
      if (!route.has(to) || reached.has(to) || available.has(to)) continue;
      // Uma seta segue a ligação que abriu o nó, mesmo num desvio ou ciclo.
      parents.set(to, id);
      available.add(to);
    }
  };
  for (const id of reached) expand(id);
  const priority = [...route].sort((a, b) => entered.get(a) - entered.get(b));
  let main = 0;
  let asc = 0;
  while (available.size) {
    const id = priority.find((n) => available.has(n));
    available.delete(id);
    reached.add(id);
    const kind = tree.kind(id);
    if (kind !== 'free') {
      const point = kind === 'asc' ? `A${++asc}` : String(++main);
      // Respeita a edição da etapa atual. Para um ponto futuro, mostra a
      // escolha de quando ele entra, mesmo que a final troque o atributo.
      const choice = builds[Math.max(at, entered.get(id))].attribute_choices?.[id];
      const attr = ['Str', 'Dex', 'Int'].includes(choice) ? choice : null;
      order.set(id, { point, attr });
    }
    expand(id);
  }
  return order;
}

/** Guia de leitura da etapa. Só compara planos salvos, sem inferir o progresso no jogo. */
export function pointGuide(builds, at, tree) {
  if (!tree || !builds[at]) return null;
  const parents = new Map();
  const order = pointOrder(builds, at, tree, parents);
  const before = new Set(builds[at - 1]?.passives);
  const now = new Set(builds[at].passives);
  const steps = [];
  for (const [id, mark] of order) {
    if (!now.has(id)) continue;
    const old = builds[at - 1]?.attribute_choices?.[id];
    if (!before.has(id) || (mark.attr && old !== mark.attr)) steps.push(id);
  }
  // As etiquetas de devolução usam os números antigos, antes de renumerar a rota.
  const refunds = new Map();
  if ([...before].some((id) => !now.has(id) && tree.kind(id) !== 'free')) {
    for (const [id, mark] of pointOrder(builds, at - 1, tree)) {
      if (before.has(id) && !now.has(id)) refunds.set(id, mark.point);
    }
  }
  const next = [...order.keys()].find((id) => !now.has(id) && !refunds.has(id));
  return { order, parents, steps, refunds, next };
}

// ---------- o que mudou ----------

const names = (b) => new Map(b.skills.filter((g) => g.enabled !== false && g.gems[0]).map((g) => [g.gems[0].name, g.gems.slice(1).map((x) => x.name)]));
export const mainSkill = (b) => b.skills[b.main.group - 1]?.gems[0]?.name || '';

/** Diferença entre uma etapa e a anterior (`prev` null na primeira). */
export function changes(prev, b) {
  const before = new Set(prev ? prev.passives : []);
  const now = new Set(b.passives);
  const a = prev ? names(prev) : new Map();
  const c = names(b);
  const old = prev ? bySlot(prev) : new Map();
  return {
    nodesIn: b.passives.filter((i) => !before.has(i)),
    nodesOut: [...before].filter((i) => !now.has(i)),
    skillsIn: [...c.keys()].filter((n) => !a.has(n)),
    skillsOut: [...a.keys()].filter((n) => !c.has(n)),
    supportsIn: [...c].flatMap(([n, s]) => (a.has(n) ? s.filter((x) => !a.get(n).includes(x)).map((x) => `${x} (${n})`) : [])),
    itemsIn: b.items.filter((i) => !same(i, old.get(i.slot))).map((i) => i.slot),
    itemsOut: [...old.keys()].filter((s) => !b.items.some((i) => i.slot === s)),
    mainFrom: prev && mainSkill(prev) !== mainSkill(b) ? mainSkill(prev) : null,
  };
}

/** Trocar a skill principal ou devolver pontos não é subir de nível: é respec. */
export const isRespec = (ch) => ch.nodesOut.length > 0 || Boolean(ch.mainFrom);

// ---------- avisos ----------

/** Avisos da etapa: [{ id, kind: 'bad' | 'info', ... }]; o texto fica com a tela. */
export function audit(build, final, data, plan) {
  const { level } = build;
  const out = [];
  const add = (id, values, kind = 'bad') => out.push({ id, kind, ...values });
  const locked = [];
  const crowded = [];
  const highTier = [];
  const supports = new Map();
  const tooHigh = [];
  build.skills.forEach((g, i) => {
    if (g.enabled === false) return;
    const own = [];
    for (const x of g.gems) {
      const info = data.gemOf(x.name);
      if (!info || x.enabled === false) continue;
      if (info.s) {
        own.push(x.name);
        supports.set(x.name, info.r || 1);
        if (level < MAPS && (info.l || (info.r || 0) > supportTier(level))) highTier.push(x.name);
      } else {
        if (info.r && unlockLevel(info.r) > level) locked.push(`${x.name} (${unlockLevel(info.r)})`);
        if (x.level > maxGemLevel(level)) tooHigh.push(x.name);
      }
    }
    if (own.length > supportCap(level, i + 1 === build.main.group)) crowded.push(g.gems[0].name);
  });
  const wanted = mainSkill(final);
  const tier = (data.gemOf(wanted) || {}).r;
  if (locked.length) add('locked', { list: locked });
  if (wanted && tier && unlockLevel(tier) > level && !names(build).size) add('needSkill', { list: [wanted], level: unlockLevel(tier) });
  else if (wanted && tier && unlockLevel(tier) > level) add('notYet', { list: [wanted], level: unlockLevel(tier) }, 'info');
  else if (!names(build).size) add('noSkill', {});
  if (tooHigh.length) add('gemLevel', { list: tooHigh, level: maxGemLevel(level) });
  if (crowded.length) add('sockets', { list: crowded });
  if (highTier.length) add('supportTier', { list: [...new Set(highTier)] });
  const short = supportsShort([...supports].filter(([n]) => !highTier.includes(n)).map(([name, t]) => ({ name, tier: t })), level);
  if (short.length) add('supportGems', { list: short.map((s) => s.name) });
  const high = build.items.filter((i) => data.reqOf(i) > level).map((i) => `${i.slot} (${data.reqOf(i)})`);
  if (high.length) add('itemLevel', { list: high });
  const tree = data.tree(build);
  if (tree) {
    const count = { main: 0, asc: 0, free: 0 };
    for (const id of build.passives) count[tree.kind(id)] += 1;
    if (count.main > passivePoints(level)) add('points', { over: count.main - passivePoints(level), of: passivePoints(level) });
    const limit = ascPoints(level, plan);
    if (count.asc > limit) add('ascPoints', { over: count.asc - limit, of: limit });
  }
  const off = build.skills.filter((g) => g.enabled === false && g.gems[0] && !(data.gemOf(g.gems[0].name) || {}).r && final.skills.some((f) => f.enabled !== false && f.gems[0]?.name === g.gems[0].name)).map((g) => g.gems[0].name);
  if (off.length && level < MAPS) add('granted', { list: off }, 'info');
  if (!build.items.length) add('noItems', {}, 'info');
  return out;
}

/** Os saltos de gear no trecho (from, to]: [{ level, what: 'weapon' | 'levels' | 'boots', type, value }]. */
export function jumps(type, from, to) {
  const within = (table, what) => Object.entries(table || {}).map(([l, value]) => ({ level: Number(l), what, type, value })).filter((x) => x.level > from && x.level <= to);
  return [...within(WEAPON_JUMPS[type], 'weapon'), ...within(LEVEL_MODS[type]?.[1], 'levels'), ...within(BOOTS, 'boots')].sort((a, b) => a.level - b.level);
}

/** A base branca mais alta que o nível usa, do mesmo tipo da base da final (sem Runeforged nem base escondida). */
export function whiteBase(final, level, bases) {
  const like = bases.find((b) => b.n === final);
  if (!like) return null;
  const pool = bases.filter((b) => b.t === like.t && (b.s || '') === (like.s || '') && !b.h && !/^Rune(forged|mastered) /.test(b.n) && (b.r || 1) <= level);
  // Entre as do mesmo nível, a que pede os mesmos atributos.
  const gap = (b) => b.q.reduce((sum, v, i) => sum + (v > 0 !== like.q[i] > 0 ? 1 : 0), 0);
  return pool.sort((a, b) => gap(a) - gap(b) || (b.r || 1) - (a.r || 1))[0] || null;
}
