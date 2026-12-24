// "Não modelado": o que o motor leu na build e não calcula, agrupado por origem (árvore, item por slot, skill,
// minion ou companion) e por tipo. Clicar numa linha leva ao nó, ao item ou à gem que a causou.
// As linhas "lido e não usado: <stat>" (o motor traduziu o modificador, mas nenhum módulo lê o stat) são um grupo próprio.
import { t } from './i18n.js';
import { tell } from './engine-text.js';
import { h, fill } from './dom.js';
import { state } from './state.js';
import * as engineHost from './engine.js';

const TYPES = [
  { id: 'unused', title: t('Lido e não usado'), note: t('O motor traduziu o modificador para um stat, mas nenhum módulo lê esse stat: o efeito existe no banco e não entra em nenhuma conta.') },
  { id: 'skillstat', title: t('Stat do jogo sem tradução'), note: t('Stat da gem ou do nó (id do jogo) que o motor não sabe transformar em modificador.') },
  { id: 'kind', title: t('Tipo de modificador que não cabe'), note: t('O PoB lê a linha como um tipo de modificador que o motor ainda não representa (LIST, MAX...).') },
  { id: 'choice', title: t('Falta uma escolha na build'), note: t('O motor precisa de uma escolha que a build não tem.') },
  { id: 'text', title: t('Linha de texto não modelada'), note: t('Linha de item, nó ou regra que o motor leu e não calcula.') },
];
const TYPE_BY_ID = Object.fromEntries(TYPES.map((t) => [t.id, t]));

let filter = 'all';
/** Grupos que o autor abriu ou fechou à mão: id -> aberto. */
const opened = new Map();
/** Nomes dos nós (id -> nome), lidos do índice da árvore só quando o grupo Árvore é aberto. */
let nodeNames = null;
let namesAsked = false;

async function loadNames(redraw) {
  if (namesAsked || !engineHost.hasIndex('tree')) return;
  namesAsked = true;
  try {
    const tree = await engineHost.fetchIndex('tree');
    nodeNames = new Map(tree.nodes.filter((n) => n.n).map((n) => [n.i, n.n]));
    redraw();
  } catch { namesAsked = false; }
}
let go = { node: () => {}, item: () => {}, gem: () => {}, section: () => {} };

/** Os ganchos de navegação: node(id), item(slot), gem(scope, grupo, gem), section(id da seção). */
export function wire(handlers) {
  go = { ...go, ...handlers };
}

function typeOf(u) {
  const what = u.what;
  if (/^lido e não usado/.test(what)) return 'unused';
  if (/sem escolha|sem atributo escolhido/.test(what)) return 'choice';
  if (/\((LIST|MAX|CHANCE)\)\s*$/.test(what) || /: \w+ \((LIST|MAX|CHANCE)\)/.test(what)) return 'kind';
  if (/^[a-z0-9_+%]+$/.test(what) && what.includes('_')) return 'skillstat';
  return 'text';
}

/** Onde o gem com este id de efeito está na build: { scope, gi, xi } ou null. */
function findGem(effect) {
  const info = state.skillsInfo;
  if (!info) return null;
  const scan = (groups, scope) => {
    for (let gi = 0; gi < groups.length; gi += 1) {
      const gems = groups[gi].gems || [];
      for (let xi = 0; xi < gems.length; xi += 1) if (gems[xi].id === effect) return { scope, gi, xi };
    }
    return null;
  };
  return scan(info.player || [], 'p') || (info.companions || []).reduce((hit, c, ci) => hit || scan(c.groups || [], `c${ci}`), null);
}

/** Origem de uma linha: o grupo, o subtítulo e para onde o clique leva. */
function originOf(u) {
  const nodeName = (id) => (nodeNames && nodeNames.get(id)) || '';
  const src = u.source || '';
  let m;
  if ((m = /^Tree:(\d+)/.exec(src))) {
    return { group: 'tree', key: src, label: nodeName(Number(m[1])) ? `${nodeName(Number(m[1]))}` : t`nó ${m[1]}`, code: nodeName(Number(m[1])) ? m[1] : undefined, hint: t('Ver o nó na árvore'), go: () => go.node(Number(m[1])) };
  }
  if ((m = /^Item:(.+)$/.exec(src))) {
    return { group: 'items', key: src, label: m[1], hint: t('Abrir o item deste slot'), go: () => go.item(m[1]) };
  }
  if (/^Squire:/.test(src) || /^Minion:/.test(src) || /^Companion/.test(src)) {
    const skill = /Skill:(\w+)/.exec(src);
    const at = skill && findGem(skill[1]);
    const label = src.replace(/^Minion:(\w+): skill (\d+): Skill:(\w+)$/, '$1 · skill $2 · $3').replace(/^Squire:\s*/, 'Squire · ');
    return {
      group: 'minions', key: src, label,
      hint: at ? t('Ver a gem') : /^Squire:/.test(src) ? t('Abrir Companions') : t('Abrir Skills'),
      go: () => (at ? go.gem(at.scope, at.gi, at.xi) : go.section(/^Squire:/.test(src) ? 'secCompanions' : 'secSkills')),
    };
  }
  if ((m = /^Skill:(\w+)/.exec(src))) {
    const at = findGem(m[1]);
    return {
      group: 'skills', key: src, label: at ? gemLabel(at) || m[1] : m[1], code: m[1],
      hint: at ? t('Ver a gem') : t('Skill concedida ou fora dos grupos: abrir Skills'),
      go: () => (at ? go.gem(at.scope, at.gi, at.xi) : go.section('secSkills')),
    };
  }
  if (src === 'Skill') return { group: 'skills', key: src, label: t('Skill principal'), hint: t('Abrir Skills'), go: () => go.section('secSkills') };
  if (/^Config/.test(src)) return { group: 'other', key: src, label: 'Config', hint: t('Abrir Config'), go: () => go.section('secConfig') };
  return { group: 'other', key: src || t('sem origem'), label: src || t('sem origem'), hint: '', go: null };
}

function gemLabel(at) {
  const info = state.skillsInfo;
  const groups = at.scope === 'p' ? info.player : (info.companions[Number(at.scope.slice(1))] || {}).groups;
  const gem = groups && groups[at.gi] && groups[at.gi].gems[at.xi];
  return gem ? gem.name : '';
}

const GROUPS = [
  { id: 'tree', title: t('Árvore') },
  { id: 'items', title: t('Itens') },
  { id: 'skills', title: 'Skills' },
  { id: 'minions', title: t('Minions e companions') },
  { id: 'other', title: t('Config e regras gerais') },
];

/** Desenha a seção em `box`. */
export function drawUnmodelled(box, list) {
  const redraw = () => drawUnmodelled(box, list);
  const rows = list.map((u) => ({ u, type: typeOf(u), origin: originOf(u) }));
  const count = (id) => rows.filter((r) => r.type === id).length;
  if (filter !== 'all' && !count(filter)) filter = 'all';
  const shown = filter === 'all' ? rows : rows.filter((r) => r.type === filter);

  const groupBox = (g) => {
    const mine = shown.filter((r) => r.origin.group === g.id);
    if (!mine.length) return null;
    const byKey = new Map();
    for (const r of mine) {
      if (!byKey.has(r.origin.key)) byKey.set(r.origin.key, { origin: r.origin, rows: [] });
      byKey.get(r.origin.key).rows.push(r);
    }
    const origins = [...byKey.values()].sort((a, b) => b.rows.length - a.rows.length || a.origin.label.localeCompare(b.origin.label));
    const isOpen = opened.has(g.id) ? opened.get(g.id) : mine.length <= 12;
    if (g.id === 'tree' && isOpen) loadNames(redraw);
    return h('details', {
      class: 'un-group', open: isOpen,
      ontoggle: (e) => { opened.set(g.id, e.target.open); if (g.id === 'tree' && e.target.open) loadNames(redraw); },
    },
      h('summary', {}, h('span', { class: 'un-title' }, g.title), h('span', { class: 'chip' }, String(mine.length)),
        h('span', { class: 'un-sub' }, `${origins.length} origem${origins.length > 1 ? 's' : ''}`.replace('origems', 'origens'))),
      origins.map(({ origin, rows: lines }) => h('div', { class: 'un-origin' },
        origin.go
          ? h('button', { type: 'button', class: 'un-go', title: origin.hint, onclick: origin.go },
            h('span', {}, origin.label), origin.code && origin.code !== origin.label ? h('code', {}, origin.code) : null,
            h('span', { class: 'un-count' }, String(lines.length)), h('span', { class: 'un-arrow', 'aria-hidden': 'true' }, '→'))
          : h('p', { class: 'un-go is-static' }, h('span', {}, origin.label), h('span', { class: 'un-count' }, String(lines.length))),
        h('ul', { class: 'un-lines' }, lines.map((r) => h('li', { class: `un-${r.type}` },
          origin.go
            ? h('button', { type: 'button', class: 'ghost un-line', title: origin.hint, onclick: origin.go }, r.type === 'skillstat' ? h('code', {}, r.u.what) : tell(r.u.what))
            : h('span', { class: 'un-line' }, tell(r.u.what)),
          filter === 'all' ? h('small', { class: 'un-type' }, TYPE_BY_ID[r.type].title.toLowerCase()) : null))))));
  };

  fill(box,
    h('h3', { id: 'unmodelledTitle' }, t`Não modelado (${list.length})`),
    h('p', { class: 'hint' }, t('O motor leu isto na build e não soube calcular. Os números acima não contam com estes efeitos. Clique numa linha para ir ao nó, ao item ou à gem.')),
    h('div', { class: 'seg un-filter', role: 'tablist', 'aria-label': t('Tipo') },
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(filter === 'all'), onclick: () => { filter = 'all'; redraw(); } }, t`Tudo ${rows.length}`),
      TYPES.filter((t) => count(t.id)).map((t) => h('button', {
        type: 'button', role: 'tab', 'aria-selected': String(filter === t.id), title: t.note,
        onclick: () => { filter = t.id; redraw(); },
      }, `${t.title} ${count(t.id)}`))),
    filter !== 'all' ? h('p', { class: 'hint' }, TYPE_BY_ID[filter].note) : null,
    GROUPS.map(groupBox),
  );
}
