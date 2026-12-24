// Confere as regras do leveling com a árvore e as gems reais. Uso, em ui/: node tools/check_leveling.mjs [build.json]
import fs from 'node:fs';
import * as R from '../js/leveling-rules.js';
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const T = read('../data/index/tree.json');
const gems = new Map(read('../data/index/skills.json').gems.map((g) => [g.n, g]));
const bases = read('../data/index/gear.json').bases;
let bad = 0;
const ok = (name, pass, more = '') => { console.log(`${pass ? 'OK ' : 'FALHA'} ${name}${pass ? '' : ` ${more}`}`); if (!pass) bad += 1; };

const byId = new Map(T.nodes.map((n) => [n.i, n]));
const links = new Map();
for (const [a, b] of T.links) for (const [x, y] of [[a, b], [b, a]]) links.set(x, [...(links.get(x) || []), y]);
const treeFor = (cls, asc) => {
  const start = T.starts[cls]; const ascStart = T.asc_starts[asc];
  const ascOf = (n) => (n.a === undefined ? null : T.ascendancies[n.a]);
  const real = (n) => n && n.k !== 'start' && n.k !== 'ascstart' && n.k !== 'image';
  return {
    starts: [start, ascStart],
    next: (id) => (links.get(id) || []).filter((to) => real(byId.get(to)) && Boolean(ascOf(byId.get(id))) === Boolean(ascOf(byId.get(to))) && (!ascOf(byId.get(to)) || ascOf(byId.get(to)) === asc)),
    kind: (id) => { const n = byId.get(id); return !real(n) || n.free ? 'free' : ascOf(n) ? 'asc' : 'main'; },
    goal: (id) => ['notable', 'keystone', 'socket'].includes(byId.get(id).k),
    quest: (id) => Boolean(byId.get(id)?.q),
  };
};
const count = (ids, tree, kind) => ids.filter((i) => tree.kind(i) === kind).length;
const linked = (ids, tree) => { const have = new Set(ids); const seen = new Set(tree.starts); const q = [...seen]; while (q.length) for (const to of tree.next(q.pop())) if (have.has(to) && !seen.has(to)) { seen.add(to); q.push(to); } return ids.every((i) => seen.has(i) || tree.quest(i)); };

// Rotas em ordem de ID, com um nó gratuito no caminho, um solto e um respec.
const graph = {
  starts: [0, 10],
  next: (id) => ({ 0: [5], 5: [3, 4], 3: [1], 4: [2], 10: [11] }[id] || []),
  kind: (id) => id === 3 ? 'free' : id === 11 ? 'asc' : 'main',
};
const steps = [[4, 5, 11], [1, 2, 3, 4, 5, 11, 99], [1, 3, 5, 11]].map((passives) => ({ passives }));
const order = R.pointOrder(steps, 0, graph);
ok('ordem respeita as etapas e só numera pontos alcançáveis', order.get(5).point === '1' && order.get(4).point === '2' && order.get(2).point === '3' && order.get(1).point === '4' && !order.has(99));
ok('ascendência tem ordem própria e nó gratuito não gasta ponto', order.get(11).point === 'A1' && !order.has(3) && order.size === 5);
ok('mudar de etapa mantém a ordem até o respec', R.canon([...order]) === R.canon([...R.pointOrder(steps, 1, graph)]));
const after = R.pointOrder(steps, 2, graph);
ok('depois do respec, numera só a rota nova', after.size === 3 && after.get(1).point === '2' && !after.has(4));
const choices = [
  { passives: [5], attribute_choices: { 5: 'Dex' } },
  { passives: [5, 4], attribute_choices: { 5: 'Int', 4: 'Str' } },
  { passives: [5, 4, 2], attribute_choices: { 5: 'Int', 4: 'Dex', 2: 'Damage' } },
];
const early = R.pointOrder(choices, 0, graph);
ok('atributo atual e escolha na primeira etapa futura', early.get(5).attr === 'Dex' && early.get(4).attr === 'Str');
ok('respeita a troca de atributo sem mudar o número', R.pointOrder(choices, 1, graph).get(5).attr === 'Int' && early.get(5).point === '1');
ok('não inventa atributo para opções diferentes ou ausentes', early.get(2).attr === null && order.get(5).attr === null);
const first = R.pointGuide(steps, 0, graph);
ok('o guia separa a primeira etapa da prévia', first.steps.join() === '5,4,11' && first.next === 2 && !first.refunds.size);
const second = R.pointGuide(steps, 1, graph);
ok('a etapa pula o nó grátis e o solto e para no respec', second.steps.join() === '2,1' && second.next == null);
ok('setas seguem arestas reais, inclusive na ascendência e através de nós grátis',
  second.parents.get(11) === 10 && second.parents.get(5) === 0 && second.parents.get(2) === 4 && second.parents.get(1) === 3 && !second.parents.has(99));
const respec = R.pointGuide(steps, 2, graph);
ok('devoluções preservam os números anteriores e ignoram nós soltos',
  respec.refunds.size === 2 && respec.refunds.get(4) === '2' && respec.refunds.get(2) === '3' && !respec.steps.length);
ok('troca de atributo conta como passo mesmo sem adicionar o nó', R.pointGuide(choices, 1, graph).steps.join() === '5,4');
const empty = R.pointGuide([{ passives: [] }, ...steps], 0, graph);
ok('prévia numa etapa vazia e carregamento sem árvore', empty.next === 5 && !empty.steps.length && !R.pointGuide(steps, 0, null));
const loop = R.pointGuide([{ passives: [5, 3, 4, 1] }], 0,
  { ...graph, next: (id) => id === 4 ? [1, 5] : graph.next(id) });
ok('um ciclo não substitui a ligação que abriu o ponto', loop.parents.get(1) === 3 && loop.parents.get(5) === 0);
const unlocked = { fullAscendancyFrom: 18 };
ok('o desbloqueio vale só para o plano e desde o nível indicado',
  R.ascPoints(17, unlocked) === 0 && R.ascPoints(18, unlocked) === 8 && R.ascPoints(64, unlocked) === 8 &&
  R.ascPoints(18) === 0 && R.ascPoints(64) === 6 && R.ascPoints(18, { fullAscendancyFrom: -1 }) === 0);
const ascTree = { starts: [0], next: id => id < 9 ? [id + 1] : [], kind: () => 'asc', goal: () => true };
const ascData = { tree: () => ascTree, gemOf: () => null };
const ascFinal = { level: 64, passives: [1,2,3,4,5,6,7,8], skills: [], items: [], main: { group: 1 } };
const ascStages = R.resolveAll({ ...unlocked, stages: [17,18,22].map(level => ({ level })) }, ascFinal, ascData);
ok('o corte automático mantém os oito pontos e o aviso confere o mesmo limite',
  ascStages.map(x => x.build.passives.length).join() === '0,8,8' &&
  !R.audit(ascStages[1].build, ascFinal, ascData, unlocked).some(x => x.id === 'ascPoints') &&
  R.audit(ascStages[1].build, ascFinal, ascData).some(x => x.id === 'ascPoints' && x.over === 8) &&
  R.audit({ ...ascFinal, passives: [...ascFinal.passives, 9] }, ascFinal, ascData, unlocked).some(x => x.id === 'ascPoints' && x.over === 1));

const file = process.argv[2];
const cls = 'Monk';
const grow = (tree, n) => { const got = new Set(); let ring = [tree.starts[0]]; while (got.size < n) { const next = []; for (const id of ring) for (const to of tree.next(id)) if (!got.has(to) && got.size < n) { got.add(to); next.push(to); } ring = next; } return [...got]; };
const builds = [{ class: cls, ascendancy: 'Invoker', level: 90, passives: grow(treeFor(cls, 'Invoker'), 110), attribute_choices: {}, main: { group: 1, part: 1 }, mods: [], config: { useFrenzyCharges: true, enemyIsBoss: 'Pinnacle' },
  items: [{ slot: 'Weapon 1', text: 'Rarity: NORMAL\nWooden Club' }], companions: [],
  skills: [{ enabled: true, gems: [{ name: 'Tornado', level: 20, quality: 0, enabled: true }, { name: 'Mobility', level: 1 }, { name: 'Deliberation', level: 1 }, { name: 'Overabundance II', level: 1 }] }, { enabled: true, gems: [{ name: 'Engage', level: 16 }] }] }];
if (file) builds.push(JSON.parse(fs.readFileSync(file, 'utf8')));
for (const final of builds) {
  const tree = treeFor(final.class, final.ascendancy);
  const data = { gemOf: (n) => gems.get(n), reqOf: (i) => bases.find((b) => i.text.includes(b.n))?.r || 1, tree: () => tree };
  const plan = { on: true, at: null, stages: R.DEFAULT_LEVELS.map((level, order) => ({ id: `s${level}`, level, order, own: {} })) };
  const before = R.canon(final);
  const t0 = performance.now();
  const line = R.resolveAll(plan, final, data);
  const ms = performance.now() - t0;
  const who = `${final.class} ${final.level}`;
  const route = [...(final.leveling ? R.resolveAll(final.leveling, final, data) : line).map((x) => x.build), final];
  const ordered = route.every((build, at) => {
    const marks = R.pointOrder(route, at, tree);
    return ['main', 'asc'].every((kind) => {
      const labels = new Set(build.passives.filter((i) => tree.kind(i) === kind).map((i) => marks.get(i)?.point));
      for (let j = 1; j <= labels.size; j += 1) if (!labels.has((kind === 'asc' ? 'A' : '') + j)) return false;
      return labels.size === count(build.passives, tree, kind);
    });
  });
  ok(`${who}: pontos consecutivos nas ${route.length} etapas`, ordered);
  ok(`${who}: o guia só aponta por ligações da árvore e distingue etapas`, route.every((build, at) => {
    const guide = R.pointGuide(route, at, tree);
    return [...guide.parents].every(([to, from]) => tree.next(from).includes(to)) &&
      guide.steps.every((id) => build.passives.includes(id) && guide.order.has(id)) &&
      [...guide.refunds.keys()].every((id) => route[at - 1].passives.includes(id) && !build.passives.includes(id));
  }));
  const main = count(final.passives, tree, 'main');
  const asc = count(final.passives, tree, 'asc');
  ok(`${who}: árvore final conectada`, linked(final.passives, tree));
  ok(`${who}: final com ${main} pontos e ${asc} de ascendência`, main <= R.passivePoints(final.level) && asc <= R.ascPoints(final.level));
  ok(`${who}: resolver não mexe na final`, R.canon(final) === before);
  ok(`${who}: rápido (${ms.toFixed(1)} ms)`, ms < 60);
  let smaller = null;
  for (const { stage, build } of line) {
    const m = count(build.passives, tree, 'main'); const a = count(build.passives, tree, 'asc');
    ok(`${who} L${stage.level}: ${m}/${R.passivePoints(stage.level)} pontos, ${a}/${R.ascPoints(stage.level)} de ascendência`, m <= R.passivePoints(stage.level) && a <= R.ascPoints(stage.level) && m >= Math.min(R.passivePoints(stage.level), count(final.passives, tree, 'main')) - 1, 'fora do orçamento ou pontos sobrando');
    ok(`${who} L${stage.level}: nenhum nó solto`, linked(build.passives, tree));
    ok(`${who} L${stage.level}: cresce sobre a anterior`, !smaller || smaller.every((i) => build.passives.includes(i)));
    ok(`${who} L${stage.level}: gems no nível`, build.skills.every((g) => g.gems.every((x) => gems.get(x.name)?.s || x.level <= R.maxGemLevel(stage.level))));
    ok(`${who} L${stage.level}: sem aviso de erro no automático`, R.audit(build, final, data).filter((x) => x.kind === 'bad' && !['needSkill', 'noSkill', 'supportGems'].includes(x.id)).length === 0, JSON.stringify(R.audit(build, final, data)));
    ok(`${who} L${stage.level}: automático não vira edição`, Object.keys(R.ownOf(R.applyOwn(line.find((x) => x.stage === stage).auto, {}), line.find((x) => x.stage === stage).auto)).length === 0);
    smaller = build.passives;
  }
  // Editar uma etapa: só a parte mexida vira própria, e volta igual.
  if (line.length < 2) continue;
  const x = line[1];
  const edited = JSON.parse(JSON.stringify(x.build));
  edited.items.push({ slot: 'Ring 1', text: 'Rarity: NORMAL\nSapphire Ring' });
  edited.config.enemyIsBoss = 'Boss';
  plan.stages[1].own = R.ownOf(edited, x.auto);
  ok(`${who}: edição guarda só itens e config`, Object.keys(plan.stages[1].own).sort().join() === 'config,items', JSON.stringify(Object.keys(plan.stages[1].own)));
  ok(`${who}: edição volta igual`, R.canon(R.resolveAll(plan, final, data)[1].build) === R.canon(edited));
  // Mudar a final muda o que as etapas herdam.
  // Os cenários a seguir usam as seis etapas até L74 da build de teste.
  if (line.length < R.DEFAULT_LEVELS.length) continue;
  const better = JSON.parse(JSON.stringify(final));
  better.items = [...better.items.filter((i) => i.slot !== 'Ring 2'), { slot: 'Ring 2', text: 'Rarity: NORMAL\nSapphire Ring' }];
  const again = R.resolveAll(plan, better, data);
  ok(`${who}: anel novo da final chega ao L74 e não à campanha`, again[5].build.items.some((i) => i.slot === 'Ring 2') && !again[2].build.items.some((i) => i.slot === 'Ring 2'));
  // Respec: etapa no mesmo nível.
  plan.stages.push({ id: 'r', level: 45, order: 2.5, own: {} });
  const names = R.resolveAll(plan, final, data).map((s) => s.stage.id).join();
  ok(`${who}: respec fica logo depois da etapa do mesmo nível`, names === 's15,s32,s45,r,s59,s64,s74', names);
  ok(`${who}: final abaixo do nível guarda a etapa fora da linha`, R.resolveAll(plan, { ...final, level: 50 }, data).length === 4 && plan.stages.length === 7);
}
ok('tier 11 libera no nível 41', R.unlockLevel(11) === 41);
ok('níveis de gem', R.maxGemLevel(15) === 5 && R.maxGemLevel(90) === 20 && R.maxGemLevel(1) === 1);
ok('gems brutas de support', R.supportsShort([{ name: 'a', tier: 4 }, { name: 'b', tier: 4 }, { name: 'c', tier: 4 }], 50).length === 1 && R.supportsShort([{ name: 'a', tier: 2 }], 20).length === 1);
const w = R.whiteBase('Shrine Sceptre', 33, bases);
ok(`base branca do sceptre no 33: ${w?.n}`, w && w.t === 'Sceptre' && (w.r || 1) <= 33);
ok('salto do 33 na maça', R.jumps('One Hand Mace', 32, 45).some((j) => j.level === 33 && j.value === 40));
for (const [type, table] of Object.entries(R.WEAPON_JUMPS)) for (const [l, v] of Object.entries(table)) if (v < 15 || l < 1 || l > 100) ok(`${type} ${l}`, false);
console.log(bad ? `${bad} falha(s)` : 'tudo certo');
process.exitCode = bad ? 1 : 0;
