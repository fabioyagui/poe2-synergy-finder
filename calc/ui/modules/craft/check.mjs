// Prova das regras de craft, das traduções e, com o motor compilado, dos ganhos. Uso: node ui/modules/craft/check.mjs
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import * as c from './craft.js';

const here = (n) => new URL(n, import.meta.url);
const read = (n) => readFileSync(here(n), 'utf8');

// Vagas por raridade.
assert.deepEqual(['Normal', 'Magic', 'Rare', 'Unique'].map((r) => c.limits(r, 'Ring').Prefix), [0, 1, 3, 0]);
assert.deepEqual([c.limits('RARE', 'Jewel'), c.limits('Rare', 'Flask'), c.limits('Magic', 'Charm')], [{ Prefix: 2, Suffix: 2 }, { Prefix: 0, Suffix: 0 }, { Prefix: 1, Suffix: 1 }]);
assert.deepEqual(c.limits('Rare', 'Ring', ['+1 Suffix Modifier allowed', '-1 Prefix Modifier allowed']), { Prefix: 2, Suffix: 4 });
// A primeira tag que a base tem decide.
assert.deepEqual([['ring', 'default'], ['default'], ['x', 'ring']].map((x) => c.weight({ w: [['x', 0], ['ring', 1], ['default', 0]] }, new Set(x))), [1, 0, 0]);
// Números e texto.
assert.deepEqual([c.template('+(10-19) to maximum Life'), c.template('+136(120-139) to maximum Life'), c.template('+136 to maximum Life')], Array(3).fill('# to maximum Life'));
assert.deepEqual([c.ranges('Adds 1 to (13-19) Damage'), c.ranges('-(8-5)% to X')], [[[1, 1], [13, 19]], [[-8, -5]]]);
assert.deepEqual([c.roll({ t: ['+(10-20)% to X'] }, 'mid'), c.roll({ t: ['Adds (1-3) to (10-20) X'] }, 'max')], [['+15% to X'], ['Adds 3 to 20 X']]);
assert.deepEqual(['a\nCorrupted\n', 'a\r\nSanctified\r\n', 'Twice Corrupted', 'a\nCorrupted Blood'].map(c.sealed), ['Corrupted', 'Sanctified', 'Corrupted', null]);
assert.deepEqual(['Lesser Essence of Ice', 'Essence of Ice', 'Greater Essence of Ice', 'Perfect Essence of Ice', 'Essence of Horror'].map(c.essenceNeeds), ['magic', 'magic', 'magic', 'rare', 'rare']);

// Toda chave t('...') tem inglês, e nenhuma sobra.
const dict = JSON.parse(read('en.json'));
const keys = new Set([...read('index.js').matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map((x) => x[1].replace(/\\'/g, "'")));
assert.deepEqual([...keys].filter((k) => dict[k] === undefined), [], 'sem tradução');
assert.deepEqual(Object.keys(dict).filter((k) => !keys.has(k)), [], 'tradução sem uso');

if (!existsSync(here('data/craft.json'))) { console.log('ok (sem data/craft.json: rode build_craft.py para provar os dados)'); process.exit(0); }
const data = JSON.parse(read('data/craft.json'));
const base = (id) => { const [k, tags] = Object.entries(data.bases).find(([x]) => x.endsWith(id)); return { id: k, tags: new Set(tags) }; };

// Sapphire Ring: as fontes não se misturam.
const ring = { tags: new Set(['ring', 'default', 'genesis_tree_caster', 'genesis_tree_minion']) };
const common = c.pool(data, ring.tags, 'Ring');
const genesis = c.pool(data, ring.tags, 'Ring', 'genesis');
assert.deepEqual([common.length, genesis.length], [203, 79]);
assert.ok(genesis.some((m) => m.i.startsWith('ArcaneSurgeEffect')) && !common.some((m) => m.i.startsWith('ArcaneSurgeEffect')));
assert.ok(common.every((m) => m.d === 'Item') && c.pool(data, ring.tags, 'Ring', 'desecrated').every((m) => m.d === 'Desecrated'));
// Item level, grupo e vaga.
const life = c.families(common).find((f) => f.group === 'IncreasedLife');
assert.deepEqual([1, 15, 53, 54, 100].map((l) => c.bestTier(life, l).mod.i), ['IncreasedLife1', 'IncreasedLife2', 'IncreasedLife7', 'IncreasedLife8', 'IncreasedLife8']);
const cold = c.families(common).find((f) => f.group === 'ColdResistance');
assert.deepEqual([c.bestTier(cold, 81).tier, c.bestTier(cold, 82).tier], [2, 1]);
const rules = { itemLevel: 80, limit: { Prefix: 3, Suffix: 3 }, used: { Prefix: 3, Suffix: 2 }, groups: new Set(['ColdResistance']) };
assert.deepEqual([c.blocked(life, rules), c.blocked(cold, rules), c.blocked({ ...cold, group: 'x' }, rules), c.blocked({ ...cold, group: 'x', tiers: cold.tiers.slice(0, 1) }, rules)], ['full', 'group', null, 'level']);
assert.equal(c.blocked({ kind: null, group: 'x', tiers: life.tiers }, rules), null);
// Em toda base, dois tiers da mesma família nunca têm o mesmo nível, e nenhuma família mistura lados.
const seen = new Set();
for (const [id, tags] of Object.entries(data.bases)) {
  const sig = tags.join();
  if (seen.has(sig)) continue;
  seen.add(sig);
  for (const f of c.families(c.pool(data, new Set(tags), 'Ring'))) assert.equal(new Set(f.tiers.map((x) => x.mod.l)).size, f.tiers.length, `${id} ${f.key}`);
}

const engineFile = here('../../pkg/calc_wasm_bg.wasm');
const folder = here(`../../data/${data.version}/`);
if (!existsSync(engineFile) || !existsSync(folder)) { console.log('ok (sem o motor compilado: ganhos não conferidos)'); process.exit(0); }
const { initSync, Engine } = await import('../../pkg/calc_wasm.js');
initSync({ module: readFileSync(engineFile) });
const names = readdirSync(folder).filter((n) => n.endsWith('.json'));
const engine = new Engine(data.version, names, names.map((n) => readFileSync(new URL(n, folder), 'utf8')));
const affixesOf = (text, type = 'Ring', rarity = 'Rare') => {
  const r = JSON.parse(engine.inspect_item('Ring 1', text, 90));
  const tags = new Set(data.bases[r.base.id]);
  const cand = c.SOURCES.flatMap((s) => c.pool(data, tags, type, s)).concat(c.essences(data, type, tags).map((e) => e.family.tiers[0].mod));
  return c.identify(c.explicitLines(text, r.lines), cand, c.limits(rarity, type));
};
const ringText = (body) => `Rarity: RARE\nBeast Spiral\nSapphire Ring\nItem Level: 82\nImplicits: 1\n+25% to Cold Resistance\n${body}\n`;
const show = (list) => list.map((a) => `${a.kind}:${a.mod?.g}${a.exact ? '' : '?'}`).sort();
const six = ringText('21% increased Cold Damage\n+136 to maximum Life\n+170 to maximum Mana\n+30 to Strength\n+29% to Fire Resistance\n+40% to Cold Resistance');
const found = affixesOf(six);
assert.deepEqual([found.filter((a) => a.kind === 'Prefix').length, found.filter((a) => a.kind === 'Suffix').length], [3, 3]);
assert.ok(found.every((a) => a.exact), show(found).join());
// A resistência implícita não é afixo; tirar um mod tira só a linha dele.
const lifeMod = found.find((a) => a.mod.g === 'IncreasedLife');
const less = c.without(six, found, new Set([lifeMod]));
assert.ok(!less.includes('maximum Life') && less.includes('+25% to Cold') && less.split('\n').length === six.split('\n').length - 1);
// Cópia avançada: o lado vem do cabeçalho.
const advanced = `Item Class: Rings\nRarity: Rare\nBeast Spiral\nSapphire Ring\n--------\nItem Level: 82\n--------\n{ Implicit Modifier }\n+25(20-30)% to Cold Resistance (implicit)\n--------\n{ Prefix Modifier "Athlete's" (Tier: 1) }\n+130(120-139) to maximum Life\n{ Fractured Suffix Modifier "of the X" (Tier: 1) }\n+29(26-30)% to Fire Resistance (fractured)\n`;
const adv = affixesOf(advanced);
assert.deepEqual(show(adv), ['Prefix:IncreasedLife', 'Suffix:FireResistance']);
assert.deepEqual(adv.map((a) => [a.mod.l, a.fractured]), [[54, false], [48, true]]);
assert.ok(!c.without(advanced, adv, new Set([adv[0]])).includes('Athlete'));

// Ganho: igual a pôr a mesma linha à mão; linha que o motor não lê nunca vira zero; a build não muda.
const build = { class: 'Monk', level: 80, passives: [], attribute_choices: {}, items: [{ slot: 'Ring 1', text: ringText('+30 to Strength') }], skills: [], companions: [], main: { group: 1, part: 1 }, mods: [], config: {} };
const frozen = JSON.stringify(build);
const base0 = c.numbers(engine, build);
const ctx = { build, place: { actor: 'player', slot: 'Ring 1' }, type: 'Ring', text: build.items[0].text, base: base0, bare: base0, start: c.numbers(engine, build, 'trial').unread };
const byHand = structuredClone(build);
byHand.items[0].text += '+130 to maximum Life\n';
assert.equal(c.gain(engine, ctx, ['+130 to maximum Life']).ehp, c.numbers(engine, byHand).ehp - base0.ehp);
assert.ok(c.gain(engine, ctx, ['+130 to maximum Life']).ehp > 0 && base0.dps === null);
assert.deepEqual(c.gain(engine, ctx, ['Frobnicates 12 purple widgets']), { state: 'unread' });
assert.equal(JSON.stringify(build), frozen);
console.log('ok');
