import assert from 'node:assert/strict';
import { activity, resaleTarget } from './extraction-activity.js';

const now = 1_800_000_000;
const name = 'Idol of Ralakesh', league = 'Conquerors of Wraeclast';
const opts = { now, name, league, ceiling: 2, rate: 300, chaosDiv: 1 / 20 };
const row = (id, age, extra) => ({
  id, league, augments: [name], first_seen: now - age - 15, last_seen: now - age, gone: null,
  unit: 'div', amount: 2, div: 123, ...extra,
});
const out = (id, age, extra) => row(id, age + 0.3, { gone: now - age, ...extra });
const empty = { count: 0, last: null, recent: 0, low: null, affordable: 0, burst: null };
assert.deepEqual(activity([null, row('', 1), row('a', 0, { league: 'Outra' }),
  row('b', 0, { augments: null, rune: [name] }), row('c', 0, { augments: [name + ' II'] }),
  row('d', -1), row('e', 4, { gone: now + 1 })], opts), empty);

// Últimos 15 minutos inclusivos, câmbio atual, sem estimar compras com preço ausente.
const recent = [
  row('a', 900, { augments: [name, name] }), row('b', 901),
  row('c', 1, { unit: 'ex', amount: 600 }), row('d', 3, { unit: 'chaos', amount: 41, div: 0.1 }),
  row('e', 4, { unit: 'chaos', amount: 39 }), row('f', 3, { amount: null }),
  row('g', 7, { unit: 'unknown', div: 1 }), out('h', 2), row('c', 3000),
];
assert.deepEqual(activity(recent, opts), { count: 8, last: now - 1, recent: 6, low:39 * opts.chaosDiv, affordable: 3, burst: null });
assert.equal(activity(recent, { ...opts, quantity:2 }).recent, 1);
assert.equal(activity(recent, { ...opts, quantity:1 }).recent, 5);
const pair = { seen:{ core:{ sell:{ unit:'chaos', chaos:41, book:[[41,9]] } } }, divine:{ core:{ sell:{ div:3 } } } };
const two = resaleTarget(pair, 'core', 2, 1 / 18);
assert.equal(two.total, 82);
assert.equal(two.stock, 9);
assert.equal(two.div, 82 / 18);
assert.equal(resaleTarget({ divine:pair.divine }, 'core', 2, 1 / 18).total, 6);
assert.equal(resaleTarget({ seen:{ core:{ sell:{none:true} } } }, 'core', 2, 1 / 18), null);
assert.equal(activity(recent, { ...opts, rate: 0, chaosDiv: null }).affordable, 1);
assert.equal(activity(recent, { ...opts, ceiling: null }).affordable, null);
assert.equal(activity(recent, { ...opts, ceiling: 0 }).affordable, 0);
assert.equal(activity([out('a', 80), row('a', 10), out('b', 1), out('c', 5)], opts).burst, null);
assert.equal(activity([out('a', 10), out('a', 5), out('b', 3)], opts).burst, null);

// A rajada mais nova pode ser menor que uma anterior. Um evento isolado posterior não a apaga.
const events = [out('isolado', 1), out('a', 500, { first_seen: now - 501, amount: 3 }),
  out('b', 700, { unit: 'ex', amount: 150 }), out('c', 800, { unit: 'chaos', amount: 40 }),
  out('d', 555, { amount: null, first_seen: now - 555.8 }), out('e', 801),
  ...Array.from({ length: 8 }, (_, k) => out('antigo' + k, 2200 + k))];
const burst = { count: 4, at: now - 500, already: 2, low: 0.5, high: 3, affordable: 2 };
assert.deepEqual(activity(events, opts).burst, burst);
assert.deepEqual(activity([...events].reverse(), opts).burst, burst);
assert.deepEqual(activity(events, { ...opts, ceiling: undefined }).burst, { ...burst, affordable: null });
const stale = [out('a', 86150), out('b', 86200), out('c', 86401)];
assert.equal(activity(stale, opts).burst, null);
assert.equal(activity(stale, opts).count, 3);
assert.deepEqual(activity([86400, 86300, 86100].map(t => out(String(t), t, { amount: null })), opts).burst,
  { count: 3, at: now - 86100, already: 0, low: null, high: null, affordable: 0 });
console.log('OK: atividade de ofertas, preços, retornos e rajadas.');
