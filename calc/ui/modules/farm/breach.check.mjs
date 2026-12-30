// Prova das regras de Breach com os dados do cliente. Uso: node ui/modules/farm/breach.check.mjs
import { existsSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import * as b from './breach-rules.js';

const file = new URL('data/breach.json', import.meta.url);
if (!existsSync(file)) { console.log('sem data/breach.json: rode build_breach.py'); process.exit(0); }
const ix = b.index(JSON.parse(readFileSync(file, 'utf8')));
const id = (name, w) => [...ix.nodes.values()].find((n) => n.n === name && (!w || n.w === w)).i;
const go = (plan, name, w) => b.take(ix, plan, id(name, w)).plan;

// Dados: todo nó se alcança e cada ramo tem o limite do jogo.
for (const n of ix.nodes.values()) if (n.k !== 'start') assert.ok(b.pathTo(ix, b.blank(), n.i)?.length, n.n);
assert.deepEqual(Object.values(b.limits(ix, b.blank())).map((l) => l.total), [15, 10, 15, 10, 32]);
assert.ok([...ix.nodes.values()].every((n) => n.k === 'start' || n.fx.length) && [...ix.nodes.values()].every((n) => [...n.fx, ...(n.opt || []).flatMap((o) => o.fx)].every((f) => f[2] && !/^\w+_\w+$/.test(f[2]))));

// Pontos do Atlas: Diverse Control +2 em cada ramo, Growing Wealth +5 na Currency, Exquisite Design +5 no Amulet.
let p = go(b.blank(), 'Growing Wealth');
assert.ok(b.has(ix, p, id('Diverse Control'))); // fica no caminho
assert.deepEqual(Object.values(b.limits(ix, p)).map((l) => l.total), [22, 12, 17, 12, 32]);
p = go(p, 'Exquisite Design'); assert.equal(b.limits(ix, p).Amulets.total, 22);
assert.equal(b.limits(ix, b.drop(ix, p, id('Diverse Control'))).Currency.total, 15); // sai com tudo o que dependia dele

// Caminho, limite e devolução.
const road = b.take(ix, b.blank(), id('Overgrown Greed'));
assert.equal(road.plan.picks.length, 3);
let full = b.blank();
for (const n of ix.nodes.values()) if (n.w === 'Rings' && n.k !== 'start') full = b.take(ix, full, n.i).plan;
assert.equal(b.limits(ix, full).Rings.spent, 10);
const next = [...ix.nodes.values()].find((n) => n.w === 'Rings' && n.k !== 'start' && !full.picks.includes(n.i));
assert.ok(b.take(ix, full, next.i).short > 0 && b.take(ix, full, next.i).plan === full);
assert.deepEqual(b.drop(ix, road.plan, road.plan.picks[0]).picks, []);

// O link do Exiles Base com 15 pontos de ouro: o mesmo efeito que o site mostra.
const gold = b.fromCode(ix, 'https://exilesbase.com/poe2/genesis-tree?g=1CGUMyRMnGg8hOEDOUghSCWfoh-WkIKdyw4_uWfUA');
assert.equal(gold.lost, 0); assert.equal(gold.plan.picks.length, 15);
const total = b.effects(ix, gold.plan, 'Currency').rows.map(b.say);
assert.deepEqual(total.sort(), ['10% chance to Birth 5 additional Items of the same type', '300% Surpassing chance to Birth an additional Item', 'All Birthed items are converted to Gold']);
assert.deepEqual(b.surpass(300), { sure: 3, more: 0 });

// Escolha: sem opção fica pendente; com opção vale o texto dela. Vai e volta no código.
let c = go(b.blank(), 'Selectively Bred'); const pick = id('Selectively Bred');
assert.deepEqual(b.effects(ix, c, 'Currency').open, [pick]);
c = b.choose(c, pick, ix.nodes.get(pick).opt[0].i);
assert.ok(b.effects(ix, c, 'Currency').rows.some((r) => r.text === 'Cannot Birth Chaos Orbs'));
c = go(c, 'Growing Wealth');
assert.deepEqual(b.fromCode(ix, `http://127.0.0.1:8790/?breach=${b.toCode(c)}#farm`).plan, c);
assert.deepEqual(b.fromCode(ix, b.toCode(b.blank())).plan, b.blank());
for (const bad of ['', 'x', '1!', '1AA', 'https://exilesbase.com/', '2CGUM']) assert.equal(b.fromCode(ix, bad), null, bad);
assert.equal(b.fromCode(ix, '1AAECAw').plan.picks.length, 0);
assert.deepEqual(b.drop(ix, c, pick).opts, {});
assert.equal(b.clear(ix, c, 'Currency').atlas.length, c.atlas.length);

assert.deepEqual(b.fromCode(ix, `${b.toCode({ ...c, opts: {} })}.${b.toCode({ ...b.blank(), picks: [pick, c.opts[pick]] }).slice(1)}`).plan, c); // código antigo, com as escolhas à parte
// Um link do Exiles Base com escolhas: elas vêm no meio dos nós.
const rings = b.fromCode(ix, '1FUInwDGsSIlKl0vwlYTV89uG4xn9ZQ');
assert.deepEqual([rings.lost, rings.plan.picks.length, Object.keys(rings.plan.opts).length], [0, 10, 1]);
assert.ok(b.effects(ix, go(b.blank(), 'Reappropriated Offspring'), 'Currency').rows.some((r) => b.say(r) === '0.3% chance for Birthed Currency to be a Breachlord Sac'));

// Farms prontos: toda ordem é ligada em qualquer ponto, cabe no ramo com o Atlas e cada opção é do nó dela.
const { farms, BOOST } = await import('./breach-presets.js');
const most = { Currency: 22, Rings: 12, Amulets: 22, Belts: 12 };
for (const f of farms((x) => x, () => null)) {
  assert.ok(f.order.length <= most[f.w] && new Set(f.order).size === f.order.length, f.id);
  for (let n = 1; n <= f.order.length; n += 1) assert.equal(b.follow(ix, b.blank(), f.w, f.order, n).picks.length, n, `${f.id} no ponto ${n}`);
  for (const [node, o] of Object.entries(typeof f.opts === 'object' ? f.opts : {})) assert.ok(f.order.includes(Number(node)) && ix.nodes.get(Number(node)).opt.some((x) => x.i === o), f.id);
  assert.equal(b.limits(ix, b.take(ix, b.blank(), BOOST[f.w]).plan)[f.w].total, most[f.w]);
}
const fx = (id, n) => { const f = farms((x) => x, () => null).find((x) => x.id === id); return b.effects(ix, b.follow(ix, b.blank(), f.w, f.order, n), f.w).rows.map(b.say).join('|'); };
assert.match(fx('gold', 3), /converted to Gold/); assert.match(fx('gold', 14), /300% Surpassing/); assert.match(fx('gold', 15), /300% Surpassing.*Birth 5 additional/); assert.match(fx('gold', 17), /not consume/);
assert.match(fx('rares', 6), /2% chance.*Altered Collarbone.*2% chance.*Essence of the Breach/); assert.match(fx('rares', 15), /300%/);
assert.match(fx('divine', 15), /150% increased chance to Birth Divine Orbs/); assert.match(fx('divine', 21), /increased chance to Birth Orbs of Annulment/);
assert.match(fx('catalysts', 6), /only Birth Catalysts/);

// Hiveblood da tabela do jogo, com o desconto e a chance de não gastar.
assert.equal(b.hiveblood(ix, b.blank(), 'Currency', 80).cost, 745);
assert.equal(b.hiveblood(ix, b.blank(), 'Currency', 101), null);
assert.equal(b.hiveblood(ix, go(b.blank(), 'Rebirth'), 'Currency', 80).free, 10);
// Levas: conta em Divine com o câmbio do dia, e a hora só com as que têm tempo.
const m = await import('./breach-math.js');
const day = { chaos: 10, ex: 400 }, leva = (x) => ({ id: 'a', at: 1, farm: 'gold', w: 'Currency', level: 80, gifts: 10, gift: { price: 2, coin: 'chaos' }, blood: 7450, minutes: null, gold: 0, loot: [], rates: day, ...x });
const one = leva({ loot: [{ name: 'X', qty: 2, price: 3, coin: 'div' }, { name: 'Y', qty: 1, price: null, coin: 'div' }] });
assert.deepEqual(m.sums(one), { loot: 6, cost: 2, missing: 1, profit: 4 });
const both = m.rate([one, leva({ gold: 50000, minutes: 30, gift: { price: 0, coin: 'div' }, loot: [{ name: 'X', qty: 1, price: 1, coin: 'div' }] })]);
assert.deepEqual([both.profitGift, both.profitHour, both.goldGift, both.goldHour], [0.25, 2, 2500, 100000]);
assert.ok(Math.abs(both.goldBlood - 50000 / 14.9) < 1e-6);
assert.deepEqual(m.compare([one, leva({ level: 70 }), leva({})]).map((r) => [r.level, r.batches]), [[80, 2], [70, 1]]);
assert.equal(m.sums(leva({ gift: { price: 1, coin: 'chaos' }, rates: { chaos: null } })).cost, null);
assert.ok(m.good(one) && !m.good({}) && !m.good(leva({ gifts: 0 })));
const rows = (id, n) => { const f = farms((x) => x, () => null).find((x) => x.id === id); return b.effects(ix, b.follow(ix, b.blank(), f.w, f.order, n), f.w).rows; };
const est = m.stated(rows('rares', 15), (n) => ({ 'Altered Collarbone': 1, 'Essence of the Breach': 0.5 })[n]);
assert.equal(est.items, 4); assert.ok(Math.abs(est.value - 0.12) < 1e-9);
assert.equal(m.stated(rows('gold', 15), () => 1), null); assert.equal(m.stated(rows('rares', 15), () => null), null);
assert.ok(Math.abs(m.stated(b.effects(ix, go(b.blank(), 'Reappropriated Offspring'), 'Currency').rows, () => 10).parts[0].chance - 0.003) < 1e-12);
console.log('ok');
