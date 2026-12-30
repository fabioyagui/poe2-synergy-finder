// Farm · Breach → Mapas: de onde vêm os Wombgifts e o Hiveblood de um farm. Junta o Atlas, as Tablets, as Waystones, a regex e o custo, e
// separa o que cai no mapa do que nasce na Genesis Tree.
import { h, fill } from '../../js/dom.js';
import { locale } from '../../js/i18n.js';
import { HERE, load, store, translator } from './common.js';
import { number } from './session-math.js';
import { flow, mapCost, mapRate, rate } from './breach-math.js';
import { FIRST, setups, stoneRegex, tabletRegex } from './breach-setups.js';

const t = await translator('breach');
const SETUPS = setups(t), COINS = ['div', 'chaos', 'ex'], MAX = 250;
const short = new Intl.NumberFormat(locale, { maximumSignificantDigits: 3 }), whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
const json = (file) => fetch(new URL(file, HERE)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const plain = (s) => s.replace(/\((\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\)/g, '$1–$2');

const all = () => load('breach-maps', {});
/** O plano de mapa de um farm, com o que o autor mudou por cima do pronto. */
export function planOf(farm) {
  const kept = all()[farm] || {}, setup = SETUPS.find((s) => s.id === (kept.setup ?? FIRST[farm] ?? 'gifts')) ?? SETUPS[0];
  return { tier: '15', both: false, avoid: [], uses: '10', tablet: { price: '', coin: 'chaos' }, stone: { price: '', coin: 'chaos' }, other: { price: '', coin: 'chaos' }, ...kept, setup,
    tablets: kept.tablets?.[setup.id] ?? Object.fromEntries(setup.tablets), stats: kept.stats?.[setup.id] ?? Object.fromEntries(setup.stats) };
}
export const change = (farm, part) => store('breach-maps', { ...all(), [farm]: { ...all()[farm], ...part } });
/** O que vai junto de uma árvore salva, e volta com ela. */
export const exported = (farm) => all()[farm] ?? null;

/** `env`: { farms(), farm() -> id, pick(id), rates, masters, gift(w), batches() -> linhas, use(setup) } */
export function mapper(el, env, shelf) {
  let mods = null, regex = null, rows = shelf.list(), problem = '', copied = '', asking = '', run = { maps: '', minutes: '', gold: '', gifts: '', blood: '' };
  Promise.all([json('private/map-mods.json'), import('./shops-regex.js').catch(() => null)]).then(([m, r]) => { mods = m; regex = r; if (el.offsetParent) draw(); });
  shelf.sync?.().then((got) => { rows = got; if (el.offsetParent) draw(); });

  const money = (div) => { if (div == null) return '—'; const v = Math.abs(div), c = env.rates.chaos, small = v < 1 && c; return `${div < -1e-9 ? '−' : ''}${short.format(small ? v * c : v)} ${small ? 'chaos' : 'div'}`; };
  const textOf = (id) => mods?.Tablet.find((x) => x.i === id)?.t.join('\n'), tabletTexts = () => mods.Tablet.map((x) => x.t.join('\n'));
  /** Um texto por família de mod da Waystone, sem os valores: é o que a busca evita. */
  const dangers = () => { const by = new Map(); for (const x of mods.Waystone) if (!by.has(x.g)) by.set(x.g, x.t[0]); return [...by.values()]; };
  async function copy(id, text) { try { await navigator.clipboard.writeText(text); copied = id; } catch { copied = ''; problem = t('O navegador não deixou copiar.'); } draw(); setTimeout(() => { if (copied === id) { copied = ''; draw(); } }, 2500); }
  const box = (id, text) => h('div', { class: 'br-regex' }, h('code', {}, text), h('button', { type: 'button', class: 'primary', onclick: () => copy(id, text) }, copied === id ? t('Copiado') : t('Copiar')), text.length > MAX ? h('small', { class: 'is-down' }, t('{0} caracteres: o jogo aceita {1}. Tire um mod.', text.length, MAX)) : null);

  function tablets(farm, p) {
    if (!mods || !regex) return h('p', { class: 'br-soft' }, t('A regex precisa da lista de mods deste PC (private/map-mods.json).'));
    const set = (next) => { change(farm, { tablets: { ...all()[farm]?.tablets, [p.setup.id]: next } }); };
    const own = mods.Tablet.filter((x) => /Breach|Wombgift|Hiveblood|Gold found|Pack Size in Map|Monster Rarity|Monsters have \(10-15\)% increased Eff|number of Rare/.test(x.t.join(' ')) && !/Delirium|Vaal|Expedition/.test(x.t.join(' ')));
    const chosen = Object.entries(p.tablets).map(([id, min]) => [textOf(id), min]).filter(([x]) => x);
    return [h('ul', { class: 'br-mods' }, own.map((x) => { const on = x.i in p.tablets, top = Number(/-(\d+)\)/.exec(x.t[0])?.[1]);
      return h('li', { class: on ? 'is-on' : '' }, h('label', {}, h('input', { type: 'checkbox', checked: on, onchange: () => { const next = { ...p.tablets }; if (on) delete next[x.i]; else next[x.i] = Number(/\((\d+)-/.exec(x.t[0])?.[1]) || 0; set(next); draw(); } }), h('span', {}, plain(x.t.join(' · ')), h('small', {}, x.k))),
        on ? h('label', { class: 'br-min' }, t('mínimo'), h('input', { type: 'number', min: 1, max: top || 99, value: p.tablets[x.i], onchange: (e) => { const v = Number(e.target.value); if (v > 0) { set({ ...p.tablets, [x.i]: v }); draw(); } } })) : null); })),
      chosen.length > 1 ? h('div', { class: 'seg', role: 'group', 'aria-label': t('Mods na mesma Tablet') }, [[false, t('Qualquer um')], [true, t('Todos juntos')]].map(([v, label]) => h('button', { type: 'button', 'aria-pressed': String(p.both === v), 'aria-checked': String(p.both === v), onclick: () => { change(farm, { both: v }); draw(); } }, label))) : null,
      box('tablet', tabletRegex(chosen, tabletTexts(), regex.tokenOf, p.both))];
  }
  function stones(farm, p) {
    if (!mods || !regex) return null;
    const names = ['Pack Size', 'Monster Effectiveness', 'Monster Rarity', 'Item Rarity'], set = (name, v) => { change(farm, { stats: { ...all()[farm]?.stats, [p.setup.id]: { ...p.stats, [name]: v } } }); draw(); };
    const text = stoneRegex(Number(p.tier) || 15, Object.entries(p.stats), p.avoid, mods.Waystone.map((x) => x.t.join('\n')), regex.tokenOf);
    return [h('div', { class: 'br-stats' }, h('label', {}, t('Tier, no mínimo'), h('input', { type: 'number', min: 1, max: 16, value: p.tier, onchange: (e) => { change(farm, { tier: e.target.value }); draw(); } })), names.map((n) => h('label', {}, `${n} %`, h('input', { type: 'number', min: 0, max: 200, value: p.stats[n] || '', placeholder: '—', onchange: (e) => set(n, Number(e.target.value) || 0) })))),
      h('details', { open: load('breach-avoid', false), ontoggle: (e) => store('breach-avoid', e.currentTarget.open) }, h('summary', {}, p.avoid.length ? t('Mods que minha build não aguenta ({0})', p.avoid.length) : t('Mods que minha build não aguenta')),
        h('ul', { class: 'br-mods' }, dangers().map((x) => { const on = p.avoid.includes(x); return h('li', { class: on ? 'is-no' : '' }, h('label', {}, h('input', { type: 'checkbox', checked: on, onchange: () => { change(farm, { avoid: on ? p.avoid.filter((y) => y !== x) : [...p.avoid, x] }); draw(); } }), h('span', {}, x.replace(/\+?-?\(\d+-\d+\)%?\s?/g, '')))); }))),
      box('stone', text)];
  }
  const cost = (p) => { const n = (x) => ({ price: number(x.price) ?? 0, coin: x.coin }); return mapCost({ tablet: n(p.tablet), stone: n(p.stone), other: n(p.other), uses: number(p.uses), count: p.setup.count }, env.rates); };
  function costs(farm, p) {
    const out = h('b', {}, money(cost(p))), again = () => { out.textContent = money(cost(planOf(farm))); };
    const pair = (label, key) => h('label', {}, h('span', {}, label), h('span', { class: 'br-pair' }, h('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', value: p[key].price, placeholder: '0', oninput: (e) => { change(farm, { [key]: { ...planOf(farm)[key], price: e.target.value } }); again(); } }), h('select', { 'aria-label': t('Moeda'), onchange: (e) => { change(farm, { [key]: { ...planOf(farm)[key], coin: e.target.value } }); again(); } }, COINS.map((c) => h('option', { value: c, selected: c === p[key].coin }, c)))));
    return h('section', { class: 'br-form' }, h('h2', {}, t('Custo por mapa')), h('div', { class: 'br-two' }, pair(t('Cada Tablet ({0} por mapa)', p.setup.count), 'tablet'), h('label', {}, h('span', {}, t('Usos de cada Tablet')), h('input', { type: 'text', inputMode: 'numeric', value: p.uses, oninput: (e) => { change(farm, { uses: e.target.value }); again(); } }))),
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
            h('small', {}, s.by ? t('Base: {0}, no Exiles Base. A ordem das passivas foi refeita para este farm.', s.by) : t('Montado com os textos do jogo; ainda sem medição.'))),
          h('section', {}, h('h2', {}, t('Tablets: {0} por mapa', s.count)), tablets(farm, p)), h('section', {}, h('h2', {}, 'Waystones'), stones(farm, p))),
        h('div', { class: 'br-out' }, result(farm, p), costs(farm, p), log(farm, p, f.w))));
  }
  return { draw };
}
