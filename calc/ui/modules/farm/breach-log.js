// Farm · Breach → Resultados: o autor anota cada leva de Wombgifts, e a tela compara os farms pelo que ele mediu. Nada aqui é previsto.
import { h, fill } from '../../js/dom.js';
import { locale } from '../../js/i18n.js';
import { load, store, translator } from './common.js';
import { number } from './session-math.js';
import { compare, good, rate, sums } from './breach-math.js';

const t = await translator('breach');
const COINS = ['div', 'chaos', 'ex'], FEW = 30;
const short = new Intl.NumberFormat(locale, { maximumSignificantDigits: 3 }), whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** `env`: { farms() -> [{id, w, name}], names, gift(w), blood(w, level, gifts), points(w), price(nome) em div, items: [nomes], rates, level } */
export function logbook(el, env, shelf) {
  let rows = shelf.list().filter(good), asking = '', problem = '', view = load('breach-log-by', 'gift');
  const blank = (farm = env.farms()[0].id) => ({ farm, level: String(env.level()), gifts: '10', price: load('breach-gift-price', {})[env.farms().find((f) => f.id === farm).w] ?? { price: '', coin: 'chaos' }, blood: '', minutes: '', gold: '', loot: [] });
  let d = load('breach-draft', null) ?? blank();
  if (!env.farms().some((f) => f.id === d.farm)) d = blank();
  shelf.sync?.().then((got) => { rows = got.filter(good); if (el.offsetParent) draw(); });

  const farmOf = (id) => env.farms().find((f) => f.id === id), keep = () => store('breach-draft', d);
  const money = (div, sign = true) => { if (div == null) return '—'; const v = Math.abs(div), c = env.rates.chaos, small = v < 1 && c; return `${div < -1e-9 ? '−' : sign && div > 1e-9 ? '+' : ''}${short.format(small ? v * c : v)} ${small ? 'chaos' : 'div'}`; };
  const gold = (v) => (v == null ? '—' : (v >= 1000 ? whole : short).format(v)), tone = (v) => (v > 1e-9 ? 'is-up' : v < -1e-9 ? 'is-down' : '');
  /** O Hiveblood que a tabela do jogo dá para esta leva; o autor corrige se gastou menos (Rebirth). */
  const table = () => { const level = Number(d.level), gifts = number(d.gifts); return Number.isInteger(level) && gifts ? env.blood(farmOf(d.farm).w, level, gifts) : null; };

  function save(e) {
    e.preventDefault();
    const f = farmOf(d.farm), level = Number(d.level), gifts = number(d.gifts), price = d.price.price.trim() ? number(d.price.price) : undefined, blood = d.blood.trim() ? number(d.blood) : table();
    const free = (v) => (v.trim() ? number(v) : 0), minutes = free(d.minutes), got = free(d.gold);
    const loot = d.loot.filter((x) => x.name.trim()).map((x) => ({ name: x.name.trim(), qty: number(x.qty), price: x.price.trim() ? number(x.price) : null, coin: x.coin, bad: x.price.trim() && number(x.price) == null }));
    problem = !Number.isInteger(level) || level < 1 || level > 100 ? t('O nível vai de 1 a 100.') : !Number.isInteger(gifts) || gifts < 1 ? t('Diga quantos Wombgifts usou.') : price === null ? t('O preço do Wombgift não é um número.') : blood == null || minutes == null || got == null ? t('Hiveblood, minutos e Gold só aceitam números.')
      : loot.some((x) => !x.qty || x.bad) ? t('Confira a quantidade e o preço dos itens.') : !loot.length && !got ? t('Anote o Gold ou pelo menos um item.') : '';
    if (problem) { draw(); return; }
    shelf.put({ id: crypto.randomUUID?.() || String(Date.now()), at: Date.now(), farm: f.id, w: f.w, level, points: env.points(f.w), gifts, gift: { price: price ?? null, coin: d.price.coin }, blood, minutes: minutes || null, gold: got, loot: loot.map(({ bad, ...x }) => x), rates: env.rates });
    rows = shelf.list().filter(good); store('breach-gift-price', { ...load('breach-gift-price', {}), [f.w]: d.price });
    d = { ...blank(d.farm), level: d.level, gifts: d.gifts }; keep(); draw(); el.querySelector('.br-saved-now')?.scrollIntoView({ block: 'nearest' });
  }
  const field = (label, key, attrs = {}) => h('label', {}, h('span', {}, label), h('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', value: d[key], ...attrs, oninput: (e) => { d[key] = e.target.value; keep(); hint(); } }));
  const coins = (now, set) => h('select', { 'aria-label': t('Moeda'), onchange: (e) => set(e.target.value) }, COINS.map((c) => h('option', { value: c, selected: c === now }, c)));
  let bloodBox = null;
  const hint = () => { const v = table(); if (bloodBox) bloodBox.placeholder = v == null ? '' : whole.format(v); };
  function item(x, k) {
    const today = () => { const v = env.price(x.name.trim()); if (v == null || x.price) return; const c = env.rates.chaos; [x.price, x.coin] = v < 1 && c ? [String(Number((v * c).toPrecision(3))), 'chaos'] : [String(Number(v.toPrecision(3))), 'div']; keep(); draw(`#br-loot-${k}-qty`); };
    return h('li', {}, h('input', { type: 'text', id: `br-loot-${k}`, list: 'br-items', value: x.name, placeholder: t('Item'), 'aria-label': t('Item'), oninput: (e) => { x.name = e.target.value; keep(); }, onchange: today }),
      h('input', { type: 'text', inputMode: 'decimal', id: `br-loot-${k}-qty`, value: x.qty, 'aria-label': t('Quantidade'), title: t('Quantidade'), oninput: (e) => { x.qty = e.target.value; keep(); } }),
      h('input', { type: 'text', inputMode: 'decimal', value: x.price, placeholder: t('preço'), 'aria-label': t('Preço de cada um'), title: t('Preço de cada um'), oninput: (e) => { x.price = e.target.value; keep(); } }), coins(x.coin, (c) => { x.coin = c; keep(); }),
      h('button', { type: 'button', class: 'ghost icon', 'aria-label': t('Tirar este item'), onclick: () => { d.loot.splice(k, 1); keep(); draw(); } }, '×'));
  }
  function form() {
    const f = farmOf(d.farm);
    return h('form', { class: 'br-form', onsubmit: save }, h('h2', {}, t('Nova leva')),
      h('label', {}, h('span', {}, 'Farm'), h('select', { onchange: (e) => { const old = d; d = { ...old, farm: e.target.value }; if (farmOf(old.farm).w !== farmOf(d.farm).w) d.price = blank(d.farm).price; keep(); draw(); } }, env.farms().map((x) => h('option', { value: x.id, selected: x.id === d.farm }, x.name)))),
      h('div', { class: 'br-two' }, field(t('{0} usados', env.gift(f.w)), 'gifts'), field(t('Nível'), 'level')),
      h('div', { class: 'br-two' }, h('label', {}, h('span', {}, t('Preço de cada Wombgift')), h('span', { class: 'br-pair' }, h('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', value: d.price.price, placeholder: t('0 se achou'), oninput: (e) => { d.price = { ...d.price, price: e.target.value }; keep(); } }), coins(d.price.coin, (c) => { d.price = { ...d.price, coin: c }; keep(); }))),
        h('label', {}, h('span', {}, t('Hiveblood gasto')), bloodBox = h('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', value: d.blood, oninput: (e) => { d.blood = e.target.value; keep(); } }))),
      h('div', { class: 'br-two' }, field(t('Gold que saiu'), 'gold'), field(t('Minutos, com o farm do Hiveblood'), 'minutes', { placeholder: t('opcional') })),
      h('div', { class: 'br-loot' }, h('span', {}, t('Itens que saíram')), h('ul', {}, d.loot.map(item)), h('button', { type: 'button', onclick: () => { d.loot.push({ name: '', qty: '1', price: '', coin: 'chaos' }); keep(); draw(`#br-loot-${d.loot.length - 1}`); } }, t('+ Item'))),
      problem ? h('p', { class: 'br-bad', role: 'alert' }, problem) : null, h('button', { type: 'submit', class: 'primary' }, t('Salvar leva')));
  }
  function table2() {
    const units = { gift: [t('por Wombgift'), 'profitGift', 'goldGift'], blood: [t('por 1.000 Hiveblood'), 'profitBlood', 'goldBlood'], hour: [t('por hora'), 'profitHour', 'goldHour'] };
    if (!units[view]) view = 'gift';
    const [, profit, golden] = units[view], list = compare(rows).sort((a, b) => (b[profit] ?? -Infinity) - (a[profit] ?? -Infinity) || (b[golden] ?? 0) - (a[golden] ?? 0));
    return h('section', {}, h('header', {}, h('h2', {}, t('O que você mediu')), h('div', { class: 'seg', role: 'group', 'aria-label': t('Medir por') }, Object.entries(units).map(([id, [text]]) => h('button', { type: 'button', 'aria-pressed': String(id === view), 'aria-checked': String(id === view), onclick: () => { view = id; store('breach-log-by', id); draw(); } }, text)))),
      list.length ? h('table', {}, h('thead', {}, h('tr', {}, ['Farm', t('Lucro'), 'Gold', 'Wombgifts', 'Hiveblood'].map((x) => h('th', { scope: 'col' }, x)))),
        h('tbody', {}, list.map((r) => h('tr', {}, h('th', { scope: 'row' }, farmOf(r.farm)?.name ?? r.farm, h('small', {}, t('nível {0}', r.level))), h('td', { class: tone(r[profit]) }, money(r[profit]), r.missing ? h('small', {}, t('{0} sem preço', r.missing)) : null), h('td', {}, r.gold ? gold(r[golden]) : '—'), h('td', {}, whole.format(r.gifts), r.gifts < FEW ? h('small', {}, t('amostra pequena')) : null), h('td', {}, whole.format(r.blood))))))
        : h('p', { class: 'br-soft' }, t('Nenhuma leva ainda. Faça nascer alguns Wombgifts e anote ao lado.')));
  }
  function line(b, k) {
    const s = sums(b), r = rate([b]);
    return h('li', { class: k ? '' : 'br-saved-now' }, h('div', {}, h('b', {}, farmOf(b.farm)?.name ?? b.farm), h('small', {}, `${date.format(b.at)} · ${b.gifts} × ${t('nível {0}', b.level)}`)),
      h('div', { class: tone(s.profit) }, money(s.profit), h('small', {}, `${money(r.profitGift)} ${t('por Wombgift')}`)), h('div', {}, r.profitHour == null ? '—' : money(r.profitHour), h('small', {}, t('por hora'))),
      h('div', {}, b.gold ? gold(b.gold) : '—', h('small', {}, b.gold ? `Gold · ${gold(r.goldGift)} ${t('por Wombgift')}` : 'Gold')),
      h('p', {}, b.loot.map((x) => `${x.qty}× ${x.name}`).join(', ')),
      h('button', { type: 'button', class: 'ghost', 'aria-label': t('Apagar esta leva'), onclick: () => { if (asking !== b.id) { asking = b.id; draw(); return; } asking = ''; shelf.remove(b.id); rows = shelf.list().filter(good); draw(); } }, asking === b.id ? t('Apagar?') : '×'));
  }
  function draw(focus) {
    fill(el, form(), h('div', { class: 'br-out' }, table2(), rows.length ? h('section', {}, h('h2', {}, t('Levas')), h('ul', { class: 'br-batches' }, [...rows].sort((a, b) => b.at - a.at).map(line))) : null), h('datalist', { id: 'br-items' }, env.items.map((n) => h('option', { value: n }))));
    hint(); if (focus) el.querySelector(focus)?.focus();
  }
  return { draw, start(farm) { if (d.farm !== farm) { d = { ...d, farm, price: blank(farm).price }; } d.level = String(env.level()); problem = ''; keep(); draw(); } };
}
