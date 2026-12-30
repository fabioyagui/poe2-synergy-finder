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

// Hiveblood da tabela do jogo, com o desconto e a chance de não gastar.
assert.equal(b.hiveblood(ix, b.blank(), 'Currency', 80).cost, 745);
assert.equal(b.hiveblood(ix, b.blank(), 'Currency', 101), null);
assert.equal(b.hiveblood(ix, go(b.blank(), 'Rebirth'), 'Currency', 80).free, 10);
console.log('ok');
