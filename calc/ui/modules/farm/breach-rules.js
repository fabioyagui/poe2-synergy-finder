// Farm · Breach: as contas da Genesis Tree e da subárvore Breach do Atlas. Sem tela, para breach.check.mjs provar.
// Um plano é { picks, atlas, opts }: os nós na ordem em que foram pegos, e a opção escolhida nos nós de escolha (nó -> opção).

export const blank = () => ({ picks: [], atlas: [], opts: {} });

/** Os dados do jogo (data/breach.json) com vizinhos e nós por número. */
export function index(data) {
  const near = new Map(), link = (edges) => { for (const [a, b] of edges) { near.set(a, [...(near.get(a) || []), b]); near.set(b, [...(near.get(b) || []), a]); } };
  link(data.edges); link(data.atlas.edges);
  const nodes = new Map([...data.nodes.map((n) => [n.i, n]), ...data.atlas.nodes.map((n) => [n.i, { ...n, w: 'Atlas' }])]);
  const starts = Object.fromEntries([...data.wombs.map((w) => [w.id, w.slot]), ['Atlas', data.atlas.start]]);
  const ofOption = new Map([...nodes.values()].flatMap((n) => (n.opt || []).map((o) => [o.i, n.i])));
  return { data, near, nodes, starts, ofOption, wombs: new Map(data.wombs.map((w) => [w.id, w])) };
}
const listOf = (plan, w) => (w === 'Atlas' ? plan.atlas : plan.picks);
const withList = (plan, w, list) => (w === 'Atlas' ? { ...plan, atlas: list } : { ...plan, picks: list });
export const has = (ix, plan, id) => listOf(plan, ix.nodes.get(id).w).includes(id);

/** Ramo -> { base, extra, total, spent, from }: `from` diz que passivas do Atlas deram os pontos a mais. */
export function limits(ix, plan) {
  const out = {};
  for (const w of ix.data.wombs) {
    const from = plan.atlas.map((i) => ix.nodes.get(i)).filter((n) => n.give?.[w.id]).map((n) => ({ i: n.i, n: n.n, give: n.give[w.id] }));
    const extra = from.reduce((a, x) => a + x.give, 0);
    out[w.id] = { base: w.points, extra, total: w.points + extra, spent: 0, from };
  }
  for (const i of plan.picks) out[ix.nodes.get(i).w].spent += 1;
  const n = ix.data.atlas.points;
  out.Atlas = { base: n, extra: 0, total: n, spent: plan.atlas.length, from: [] };
  return out;
}

/** Os nós que faltam para chegar em `id`, do mais perto do que já foi pego até ele. */
export function pathTo(ix, plan, id) {
  const { w } = ix.nodes.get(id), taken = new Set([ix.starts[w], ...listOf(plan, w)]);
  if (taken.has(id)) return [];
  const came = new Map([[id, null]]), queue = [id];
  while (queue.length) {
    const at = queue.shift();
    for (const next of ix.near.get(at) || []) {
      if (taken.has(next)) { const out = []; for (let k = at; k != null; k = came.get(k)) out.push(k); return out; }
      if (!came.has(next)) { came.set(next, at); queue.push(next); }
    }
  }
  return null;
}

/** Pega o nó e o caminho até ele: { plan } ou { plan, short } com quantos pontos faltam. */
export function take(ix, plan, id) {
  const { w } = ix.nodes.get(id), road = pathTo(ix, plan, id), l = limits(ix, plan)[w];
  if (!road?.length) return { plan };
  const short = l.spent + road.length - l.total;
  return short > 0 ? { plan, short, road } : { plan: withList(plan, w, [...listOf(plan, w), ...road]), road };
}

/** Só os nós ligados ao começo do ramo, na mesma ordem. */
function linked(ix, list, w) {
  const mine = new Set(list), seen = new Set([ix.starts[w]]), queue = [ix.starts[w]];
  while (queue.length) for (const next of ix.near.get(queue.pop()) || []) if (mine.has(next) && !seen.has(next)) { seen.add(next); queue.push(next); }
  return list.filter((i) => seen.has(i));
}
function trim(plan) {
  const all = new Set([...plan.picks, ...plan.atlas]);
  return { ...plan, opts: Object.fromEntries(Object.entries(plan.opts).filter(([i]) => all.has(Number(i)))) };
}
/** Devolve o nó e o que só chegava por ele. */
export function drop(ix, plan, id) {
  const { w } = ix.nodes.get(id);
  return trim(withList(plan, w, linkedAll(ix, listOf(plan, w).filter((i) => i !== id), w)));
}
/** A lista da Genesis Tree guarda os quatro ramos juntos: cada um tem o seu começo. */
function linkedAll(ix, list, w) {
  if (w === 'Atlas') return linked(ix, list, w);
  const keep = new Set(ix.data.wombs.flatMap((x) => linked(ix, list, x.id)));
  return list.filter((i) => keep.has(i));
}
/** Os primeiros `n` nós de uma ordem pronta, no lugar do que o ramo tinha; o que a versão do jogo não liga mais fica de fora. */
export function follow(ix, plan, w, order, n, opts = {}) {
  const rest = clear(ix, plan, w), mine = linked(ix, order.filter((i) => ix.nodes.get(i)?.w === w).slice(0, n), w);
  return trim(withList({ ...rest, opts: { ...rest.opts, ...opts } }, w, [...listOf(rest, w), ...mine]));
}
export const clear = (ix, plan, w) => trim(withList(plan, w, listOf(plan, w).filter((i) => ix.nodes.get(i).w !== w)));
export const choose = (plan, id, option) => ({ ...plan, opts: { ...plan.opts, [id]: option } });

/** O efeito somado de um ramo: [{ stat, value, text, from }] e os nós de escolha sem opção. O mesmo stat soma, como no jogo; um nível mínimo
 * de modificador não soma: vale o maior. */
export function effects(ix, plan, w) {
  const rows = new Map(), open = [];
  for (const i of listOf(plan, w)) {
    const n = ix.nodes.get(i);
    if (n.w !== w) continue;
    const pick = n.opt?.find((o) => o.i === plan.opts[i]);
    if (n.opt && !pick) { open.push(i); continue; }
    for (const [stat, value, text] of (pick || n).fx) {
      const key = `${stat}|${text}`, old = rows.get(key);
      rows.set(key, { stat, text, value: !old ? value : /_minimum_.*level/.test(stat) ? Math.max(old.value, value) : old.value + value, from: (old?.from || 0) + 1 });
    }
  }
  // "Sempre dois Minion Modifiers" já diz "sempre um".
  const two = new Set([...rows.values()].filter((r) => / two /.test(r.text)).map((r) => r.stat));
  return { rows: [...rows.values()].filter((r) => !two.has(r.stat) || / two /.test(r.text)), open };
}
export const say = (row) => row.text.replace('{0}', String(Math.abs(row.value)));
/** Surpassing: a cada 100% o evento acontece uma vez, e o resto é a chance de mais uma. */
export const surpass = (value) => ({ sure: Math.floor(value / 100), more: value % 100 });

/** Hiveblood de um Wombgift no nível dado, com os descontos do ramo; null fora de 1 a 100. */
export function hiveblood(ix, plan, w, level) {
  const cost = ix.wombs.get(w)?.blood[level - 1];
  if (cost == null) return null;
  const sum = (stat) => effects(ix, plan, w).rows.filter((r) => r.stat === stat).reduce((a, r) => a + r.value, 0);
  const cut = sum('brequel_reward_resource_cost_+%');
  return { base: cost, cut, cost: Math.round(cost * (1 + cut / 100)), free: sum('brequel_reward_consume_no_resource_chance_%') };
}

// ---------- compartilhar ----------
// "1" + números dos nós e das opções escolhidas em 16 bits, base64url: é o mesmo código do planner do Exiles Base, então um link de lá abre
// aqui. Depois de um ponto vem o Atlas. O terceiro trecho (pares nó, opção) só existe em códigos de 2026-12-30 de manhã, e ainda é lido.
const pack = (list) => btoa(list.map((n) => String.fromCharCode(n >> 8, n & 255)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function unpack(text) {
  const raw = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  if (raw.length % 2) throw new Error('tamanho');
  return Array.from({ length: raw.length / 2 }, (_, k) => raw.charCodeAt(k * 2) * 256 + raw.charCodeAt(k * 2 + 1));
}
export function toCode(plan) {
  const list = (nodes) => pack([...nodes, ...nodes.map((i) => plan.opts[i]).filter(Boolean)]);
  return [`1${list(plan.picks)}`, list(plan.atlas)].join('.').replace(/\.$/, '');
}
/** Um código, ou um endereço que tenha um (?breach= daqui, ?g= do Exiles Base); null quando não é nenhum dos dois. Nó que o jogo não tem mais,
 * ou solto do começo, fica de fora: `lost` diz quantos. */
export function fromCode(ix, text) {
  const code = /[?&](?:breach|g)=([\w.-]+)/.exec(text)?.[1] ?? text.trim();
  if (!/^1[\w-]*(\.[\w-]*){0,2}$/.test(code)) return null;
  try {
    const [tree, atlas, opts] = [...code.slice(1).split('.'), '', ''].map(unpack);
    const good = (list, atlasOnly) => [...new Set(list)].filter((i) => ix.nodes.has(i) && ix.nodes.get(i).k !== 'start' && (ix.nodes.get(i).w === 'Atlas') === atlasOnly);
    const plan = { picks: linkedAll(ix, good(tree, false), ''), atlas: linkedAll(ix, good(atlas, true), 'Atlas'), opts: {} };
    let named = 0;
    for (const i of [...tree, ...atlas]) if (ix.ofOption.has(i)) { plan.opts[ix.ofOption.get(i)] = i; named += 1; }
    for (let k = 0; k + 1 < opts.length; k += 2) if (ix.nodes.get(opts[k])?.opt?.some((o) => o.i === opts[k + 1])) plan.opts[opts[k]] = opts[k + 1];
    return { plan: trim(plan), lost: tree.length + atlas.length - named - plan.picks.length - plan.atlas.length };
  } catch { return null; }
}
