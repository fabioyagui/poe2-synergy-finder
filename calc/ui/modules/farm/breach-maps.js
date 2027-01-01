// Farm · Breach → Mapas: de onde vêm os Wombgifts e o Hiveblood de um farm. Junta o Atlas, as Tablets, as Waystones, a regex e o custo, e
// separa o que cai no mapa do que nasce na Genesis Tree.
import { h, fill } from '../../js/dom.js';
import { locale } from '../../js/i18n.js';
import { buildIndex } from '../../js/trade.js';
import { HERE, load, store, translator } from './common.js';
import { number } from './session-math.js';
import { flow, mapCost, mapRate, rate } from './breach-math.js';
import { FIRST, setups, stoneRegex, tabletRegex } from './breach-setups.js';
import { STONE_STATS, stoneQuery, tabletQuery, tradeUrl } from './breach-trade.js';

const t = await translator('breach');
const SETUPS = setups(t), COINS = ['div', 'chaos', 'ex'], MAX = 250;
const short = new Intl.NumberFormat(locale, { maximumSignificantDigits: 3 }), whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
const json = (file) => fetch(new URL(file, HERE)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const plain = (s) => s.replace(/\((\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\)/g, '$1–$2');

const all = () => load('breach-maps', {});
/** O plano de mapa de um farm, com o que o autor mudou por cima do pronto. */
export function planOf(farm) {
  const kept = all()[farm] || {}, setup = SETUPS.find((s) => s.id === (kept.setup ?? FIRST[farm] ?? 'gifts')) ?? SETUPS[0];
  return { avoid: [], uses: '10', tablet: { price: '', coin: 'chaos' }, stone: { price: '', coin: 'chaos' }, other: { price: '', coin: 'chaos' }, ...kept, setup,
    tier: kept.tiers?.[setup.id] ?? kept.tier ?? String(setup.tier ?? 15), both: kept.together?.[setup.id] ?? kept.both ?? true,
    count: kept.city ? 4 : setup.count,
    tablets: kept.tablets?.[setup.id] ?? Object.fromEntries(setup.tablets), stats: kept.stats?.[setup.id] ?? Object.fromEntries(setup.stats) };
}
export const change = (farm, part) => store('breach-maps', { ...all(), [farm]: { ...all()[farm], ...part } });
/** Só troca os filtros do método atual. Preserva custos, exclusões da build e os outros métodos. */
function filters(farm, id, patch) {
  const kept = all()[farm] || {};
  change(farm, Object.fromEntries(Object.entries(patch).map(([key, value]) => [key, { ...kept[key], [id]: value }])));
}
/** O que vai junto de uma árvore salva, e volta com ela. */
export const exported = (farm) => all()[farm] ?? null;

/** `env`: { farms(), farm() -> id, pick(id), league, rates, masters, gift(w), batches() -> linhas, use(setup) } */
export function mapper(el, env, shelf) {
  let mods = null, regex = null, rows = shelf.list(), problem = '', copied = '', asking = '', run = { maps: '', minutes: '', gold: '', gifts: '', blood: '' };
  let index = null;
  Promise.all([json('private/map-mods.json'), import('./shops-regex.js').catch(() => null), json('../../data/index/trade.json')]).then(([m, r, data]) => {
    mods = m; regex = r; index = data?.stats ? buildIndex(data) : null;
    if (el.offsetParent) draw();
  });
  shelf.sync?.().then((got) => { rows = got; if (el.offsetParent) draw(); });

  const money = (div) => { if (div == null) return '—'; const v = Math.abs(div), c = env.rates.chaos, small = v < 1 && c; return `${div < -1e-9 ? '−' : ''}${short.format(small ? v * c : v)} ${small ? 'chaos' : 'div'}`; };
  const textOf = (id) => mods?.Tablet.find((x) => x.i === id)?.t.join('\n'), tabletTexts = () => mods.Tablet.map((x) => x.t.join('\n'));
  /** Agrupa os tiers do mesmo texto, distinguindo Ignited, Chilled e Shocked Ground. */
  const dangers = () => { const by = new Map(); for (const x of mods.Waystone) { const key = x.t[0].replace(/\([\d.]+-[\d.]+\)/g, '#'); if (!by.has(key)) by.set(key, x.t[0]); } return [...by.values()]; };
  async function copy(id, text) { try { await navigator.clipboard.writeText(text); copied = id; } catch { copied = ''; problem = t('O navegador não deixou copiar.'); } draw(); setTimeout(() => { if (copied === id) { copied = ''; draw(); } }, 2500); }
  const box = (id, text) => h('div', { class: 'br-regex' }, h('code', {}, text), h('button', { type: 'button', class: 'primary', onclick: () => copy(id, text) }, copied === id ? t('Copiado') : t('Copiar')), text.length > MAX ? h('small', { class: 'is-down' }, t('{0} caracteres: o jogo aceita {1}. Tire um mod.', text.length, MAX)) : null);

  let buy;
  function updateLinks(p) {
    if (!mods || !index || !env.league) {
      fill(buy, h('small', {}, t('Para comprar, carregue a liga e os filtros locais do Trade.')));
      return;
    }
    const link = (label, summary, { query, error }) => {
      const a = h('a', { target: '_blank', rel: 'noopener noreferrer' }, label);
      if (query) tradeUrl(env.league, query).then((url) => { a.href = url; }).catch(() => { a.replaceWith(t('Não foi possível criar o link.')); });
      return h('div', {}, query ? a : h('span', {}, label), h('small', { class: error ? 'is-down' : '' }, error || summary));
    };
    const n = Object.keys(p.tablets).length;
    const mode = n > 1 ? (p.both ? t('Todos juntos') : t('Qualquer um')) : t('{0} por mapa', p.count);
    const targets = Object.entries(p.tablets).map(([key, v]) => {
      const label = { TowerBreachHivebloodQuantity: 'Hiveblood', TowerBreachWombgiftQuantity: 'Wombgifts', TowerDroppedGoldIncrease1: 'Gold', TowerBreachRareMonsterPotency: 'Rare Effectiveness' }[key];
      return label ? label + ' ≥ ' + v + '%' : key === 'TowerBreachAdditionalRares' ? '+' + v + ' Rares' : '';
    });
    const summary = targets.length && targets.every(Boolean) ? targets.join(p.both ? ' + ' : t(' ou ')) : mode;
    const stone = ['T' + p.tier + (Number(p.tier) < 16 ? '+' : ''), t('6+ mods'), ...Object.entries(p.stats).filter(([, v]) => v > 0).map(([k, v]) => k + ' ≥ ' + v + '%')];
    if (p.avoid.length) stone.push(t('{0} excluídos', p.avoid.length));
    fill(buy, link(t('Comprar Breach Tablets'), t('{0} usos ou mais', p.uses) + ' · ' + summary, tabletQuery(index, mods, p, t)),
      link(t('Comprar Waystones'), stone.join(' · '), stoneQuery(index, p, t)),
      n > 1 && !p.both ? h('small', { class: 'br-caution' }, t('Qualquer um aceita Tablets com apenas um dos mods marcados.')) : null);
  }

  function shopping(farm, p) {
    const s = p.setup;
    const preset = (label, spec) => {
      const same = (list, now) => list.length === Object.values(now).filter(Boolean).length && list.every(([k, v]) => now[k] === v);
      const active = Number(p.tier) === (spec.tier ?? 15) && (p.both || spec.tablets.length === 1) && same(spec.tablets, p.tablets) && same(spec.stats, p.stats);
      return h('button', { type: 'button', 'aria-pressed': String(active), onclick: () => {
        filters(farm, s.id, { tiers: String(spec.tier ?? 15), tablets: Object.fromEntries(spec.tablets), stats: Object.fromEntries(spec.stats), together: true });
        draw();
      } }, label);
    };
    buy = h('div', { class: 'br-links' });
    updateLinks(p);
    return h('section', { class: 'br-shopping' },
      h('header', {}, h('h2', {}, t('Compra imediata')), h('small', {}, env.league)),
      h('div', { class: 'br-options' },
        h('div', { class: 'br-farms' }, preset(s.budget ? t('T16 · 50% de cada') : t('Filtros recomendados'), s),
          s.budget ? preset(t('Econômico · T15+ e 50% Hiveblood'), s.budget) : null),
        h('label', {}, h('input', { type: 'checkbox', checked: p.count === 4, onchange: (e) => { change(farm, { city: e.target.checked }); draw(); } }), t('4ª Tablet em City'))),
      p.count === 4 ? h('small', { class: 'br-caution' }, t('Só em City com History of the Precursors → Cartography. Reduz em 25% o efeito dos mods explícitos das Tablets.')) : null,
      buy);
  }

  // Atualiza a busca e a regex ao digitar, sem recriar o campo em foco nem perder o primeiro clique no link.
  function edit(farm, p, patch, refresh) {
    filters(farm, p.setup.id, patch);
    Object.assign(p, planOf(farm));
    el.querySelector('.br-shopping').replaceWith(shopping(farm, p));
    refresh();
  }
  function tablets(farm, p) {
    if (!mods) return h('p', { class: 'br-soft' }, t('A regex precisa da lista de mods deste PC (private/map-mods.json).'));
    const set = (next) => filters(farm, p.setup.id, { tablets: next });
    const own = mods.Tablet.filter((x) => /Breach|Wombgift|Hiveblood|Gold found|Pack Size in Map|Monster Rarity|Monsters have \(10-15\)% increased Eff|number of Rare/.test(x.t.join(' ')) && !/Delirium|Vaal|Expedition/.test(x.t.join(' ')));
    const chosen = () => Object.entries(p.tablets).map(([id, min]) => [textOf(id), min]).filter(([x]) => x);
    const output = h('div'), refresh = () => { if (regex) fill(output, box('tablet', tabletRegex(chosen(), tabletTexts(), regex.tokenOf, p.both))); };
    refresh();
    return [h('ul', { class: 'br-mods' }, own.map((x) => { const on = x.i in p.tablets, top = Number(/-(\d+)\)/.exec(x.t[0])?.[1]);
      return h('li', { class: on ? 'is-on' : '' }, h('label', {}, h('input', { type: 'checkbox', checked: on, onchange: () => { const next = { ...p.tablets }; if (on) delete next[x.i]; else next[x.i] = Number(/\((\d+)-/.exec(x.t[0])?.[1]) || 0; set(next); draw(); } }), h('span', {}, plain(x.t.join(' · ')), h('small', {}, x.k))),
        on ? h('label', { class: 'br-min' }, t('mínimo'), h('input', { type: 'number', min: 1, max: top || 99, value: p.tablets[x.i], oninput: (e) => edit(farm, p, { tablets: { ...p.tablets, [x.i]: Number(e.target.value) } }, refresh) })) : null); })),
      chosen().length > 1 ? h('div', { class: 'seg', role: 'group', 'aria-label': t('Mods na mesma Tablet') }, [[false, t('Qualquer um')], [true, t('Todos juntos')]].map(([v, label]) => h('button', { type: 'button', 'aria-pressed': String(p.both === v), 'aria-checked': String(p.both === v), onclick: () => { filters(farm, p.setup.id, { together: v }); draw(); } }, label))) : null,
      output];
  }
  function stones(farm, p) {
    if (!mods) return null;
    const output = h('div'), refresh = () => { if (regex) fill(output, box('stone', stoneRegex(Number(p.tier) || 15, Object.entries(p.stats), p.avoid, mods.Waystone.map((x) => x.t.join('\n')), regex.tokenOf))); };
    refresh();
    return [h('div', { class: 'br-stats' }, h('label', {}, t('Tier, no mínimo'), h('input', { type: 'number', min: 1, max: 16, value: p.tier, oninput: (e) => edit(farm, p, { tiers: e.target.value }, refresh) })), STONE_STATS.map((n) => h('label', {}, `${n} %`, h('input', { type: 'number', min: 0, max: 200, value: p.stats[n] || '', placeholder: '—', oninput: (e) => edit(farm, p, { stats: { ...p.stats, [n]: Number(e.target.value) } }, refresh) })))),
      h('details', { open: load('breach-avoid', false), ontoggle: (e) => store('breach-avoid', e.currentTarget.open) }, h('summary', {}, p.avoid.length ? t('Mods que minha build não aguenta ({0})', p.avoid.length) : t('Mods que minha build não aguenta')),
        h('ul', { class: 'br-mods' }, dangers().map((x) => { const on = p.avoid.includes(x); return h('li', { class: on ? 'is-no' : '' }, h('label', {}, h('input', { type: 'checkbox', checked: on, onchange: () => { change(farm, { avoid: on ? p.avoid.filter((y) => y !== x) : [...p.avoid, x] }); draw(); } }), h('span', {}, x.replace(/\+?-?\(\d+-\d+\)%?\s?/g, '')))); }))),
      output];
  }
  const cost = (p) => { const n = (x) => ({ price: number(x.price) ?? 0, coin: x.coin }); return mapCost({ tablet: n(p.tablet), stone: n(p.stone), other: n(p.other), uses: number(p.uses), count: p.count }, env.rates); };
  function costs(farm, p) {
    const out = h('b', {}, money(cost(p))), again = () => { out.textContent = money(cost(planOf(farm))); };
    const pair = (label, key) => h('label', {}, h('span', {}, label), h('span', { class: 'br-pair' }, h('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', value: p[key].price, placeholder: '0', oninput: (e) => { change(farm, { [key]: { ...planOf(farm)[key], price: e.target.value } }); again(); } }), h('select', { 'aria-label': t('Moeda'), onchange: (e) => { change(farm, { [key]: { ...planOf(farm)[key], coin: e.target.value } }); again(); } }, COINS.map((c) => h('option', { value: c, selected: c === p[key].coin }, c)))));
    return h('section', { class: 'br-form' }, h('h2', {}, t('Custo por mapa')), h('div', { class: 'br-two' }, pair(t('Cada Tablet ({0} por mapa)', p.count), 'tablet'), h('label', {}, h('span', {}, t('Usos de cada Tablet')), h('input', { type: 'text', inputMode: 'numeric', value: p.uses, oninput: (e) => { change(farm, { uses: e.target.value }); again(); updateLinks(planOf(farm)); } }))),
      h('div', { class: 'br-two' }, pair('Waystone', 'stone'), pair(t('Outros, por mapa'), 'other')), h('p', { class: 'br-total' }, out, h('span', {}, ` ${t('por mapa')}`)));
  }
  function log(farm, p, womb) {
    const field = (label, key) => h('label', {}, h('span', {}, label), h('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', value: run[key], oninput: (e) => { run[key] = e.target.value; } }));
    return h('form', { class: 'br-form', onsubmit: (e) => {
      e.preventDefault(); const v = Object.fromEntries(Object.entries(run).map(([k, x]) => [k, x.trim() ? number(x) : 0]));
      problem = Object.values(v).some((x) => x == null) ? t('Só números, por favor.') : !(v.maps > 0) || !(v.minutes > 0) ? t('Diga quantos mapas e quantos minutos.') : '';
      if (!problem) { shelf.put({ id: crypto.randomUUID?.() || String(Date.now()), at: Date.now(), farm, setup: p.setup.id, ...v, cost: cost(p) }); rows = shelf.list(); run = { maps: '', minutes: '', gold: '', gifts: '', blood: '' }; }
      draw();
    } }, h('h2', {}, t('Rodei mapas')), h('div', { class: 'br-two' }, field(t('Mapas'), 'maps'), field(t('Minutos'), 'minutes')), h('div', { class: 'br-two' }, field(t('Gold no chão'), 'gold'), field(t('{0} que caíram', env.gift(womb)), 'gifts')), field(t('Hiveblood que juntei'), 'blood'),
      problem ? h('p', { class: 'br-bad', role: 'alert' }, problem) : null, h('button', { type: 'submit', class: 'primary' }, t('Salvar mapas')));
  }
  function result(farm, p) {
    const mine = rows.filter((x) => x.farm === farm && x.setup === p.setup.id), map = mapRate(mine), births = rate(env.batches().filter((b) => b.farm === farm)), next = flow(map, births);
    const line = (label, v) => h('div', {}, h('dt', {}, label), h('dd', {}, v));
    return h('section', {}, h('h2', {}, t('Por hora')), h('div', { class: 'br-sides' },
      h('div', {}, h('h3', {}, t('No mapa')), map ? h('dl', {}, line('Gold', whole.format(map.gold)), line('Wombgifts', short.format(map.gifts)), line('Hiveblood', whole.format(map.blood)), line(t('Custo'), money(map.cost))) : h('p', { class: 'br-soft' }, t('Anote os mapas que você rodou.')), map ? h('small', {}, t('{0} mapas medidos', whole.format(map.maps))) : null),
      h('div', {}, h('h3', {}, t('Na Genesis Tree')), next ? h('dl', {}, line('Gold', whole.format(next.gold)), line(t('Lucro'), money(next.profit)), line(t('Nascimentos'), short.format(next.born))) : h('p', { class: 'br-soft' }, births.gifts ? t('Falta anotar os mapas.') : t('Anote uma leva deste farm em Resultados.')),
        next ? h('small', {}, next.short === 'blood' ? t('Falta Hiveblood antes de faltar Wombgift.') : t('Falta Wombgift antes de faltar Hiveblood.')) : null)),
      mine.length ? h('ul', { class: 'br-runs' }, [...mine].sort((a, b) => b.at - a.at).map((x) => h('li', {}, h('span', {}, t('{0} mapas em {1} min', x.maps, x.minutes)), h('span', {}, `${whole.format(x.gold)} Gold · ${x.gifts} Wombgifts · ${whole.format(x.blood)} Hiveblood`), h('button', { type: 'button', class: 'ghost', 'aria-label': t('Apagar'), onclick: () => { if (asking !== x.id) { asking = x.id; draw(); return; } asking = ''; shelf.remove(x.id); rows = shelf.list(); draw(); } }, asking === x.id ? t('Apagar?') : '×')))) : null);
  }
  function draw() {
    const farm = env.farm(), f = env.farms().find((x) => x.id === farm), p = planOf(farm), s = p.setup, master = env.masters?.find((m) => m.id === s.master[0]);
    const choice = (label, options, now, set) => h('div', { class: 'br-farms', role: 'group', 'aria-label': label }, h('span', {}, label), options.map((x) => h('button', { type: 'button', 'aria-pressed': String(x.id === now), onclick: () => set(x.id) }, x.name)));
    fill(el, choice('Farm', env.farms(), farm, (id) => { env.pick(id); draw(); }), choice(t('Como juntar'), SETUPS, s.id, (id) => { change(farm, { setup: id }); draw(); }),
      h('div', { class: 'br-map' },
        h('div', { class: 'br-out' },
          h('section', { class: 'br-farm' }, h('h2', {}, s.name), h('p', {}, s.goal), h('ul', { class: 'br-facts' }, h('li', {}, h('b', {}, t('Onde')), s.where), h('li', {}, h('b', {}, t('Mestre')), `${s.master[0]}: ${s.master.slice(1).map((id) => master?.passives.find((x) => x.id === id)?.name ?? id).join(', ')}`)),
            h('p', { class: 'br-do' }, h('button', { type: 'button', class: 'primary', onclick: () => env.use('Atlas') }, t('Ver o Atlas de Breach')), h('button', { type: 'button', onclick: () => env.use('Core') }, t('Ver o Atlas principal'))),
            s.id === 'blood' ? h('small', {}, h('a', { href: 'https://exile.codex-wiki.com/guides/30-divines-per-hour-the-best-breach-hiveblood-farm-path-of/', rel: 'noopener noreferrer', target: '_blank' }, t('Teste de Motoheedy na liga 1.0')), ' · ', t('A opção econômica é uma sugestão do Hideout.'))
              : h('small', {}, s.by ? t('Base: {0}, no Exiles Base. A ordem das passivas foi refeita para este farm.', s.by) : t('Montado com os textos do jogo; ainda sem medição.'))),
          shopping(farm, p),
          h('section', {}, h('h2', {}, t('Tablets: {0} por mapa', p.count)), tablets(farm, p)), h('section', {}, h('h2', {}, 'Waystones'), stones(farm, p))),
        h('div', { class: 'br-out' }, result(farm, p), costs(farm, p), log(farm, p, f.w))));
  }
  return { draw };
}
