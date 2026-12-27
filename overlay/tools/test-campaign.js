// node overlay/tools/test-campaign.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '../renderer', file + '.js'), 'utf8');
const window = { overlay: { setConfig() {} } };
const ctx = vm.createContext({ window });
for (const file of ['areas', 'route', 'bonus', 'rewards', 'guides', 'nav']) {
  vm.runInContext(read('data/' + file), ctx, { filename: file });
}
const { ROUTE: r, AREAS: areas, BONUS: bonus, GUIDES: guides } = window;
assert.equal(r.acts.map(a => a.act).join(), '1,2,3,4,5,6');
assert.equal(r.actStart.G5_1, 5);
assert.equal(r.actStart.G6_town, 6);
assert.equal(r.actStart.G_Endgame_Town, r.endAct);
assert.ok(r.endAct > 6);
const all = r.acts.flatMap(a => a.steps);
assert.equal(new Set(all.map(s => s.id)).size, all.length);
for (const step of all) {
  assert.ok(areas[step.area], step.area);
  assert.ok(!/^P\d_/.test(step.area));
  for (const q of step.quests || []) assert.ok(window.REWARDS[q], q);
}
for (const [id, area] of Object.entries(areas)) {
  if ([5, 6].includes(area.act)) assert.ok(all.some(s => s.area === id), id);
}
for (const b of bonus) assert.ok(all.some(s => s.id === b.step && s.area === b.area), b.id);
assert.equal(bonus.reduce((n, b) => n + (b.n || 0), 0), 24);
assert.ok(bonus.some(b => b.kind === 'spirit' && b.area === 'G5_8_2'));
assert.ok(bonus.some(b => b.kind === 'vida' && b.area === 'G5_3_1'));
const guide = guides['ritualist-radiance-gloomswarm'];
for (let i = 1; i <= 6; i++) {
  assert.equal(r.guideAct(guide, i), i);
  assert.ok(guide.steps[i].length);
  for (const st of guide.steps[i]) if (st.area) assert.ok(areas[st.area]);
}
assert.equal(r.guideAct({ variants: [{ act: 5 }, { act: 1 }] }, 6), 5);

// Exercita as funções reais do renderer sem iniciar o Electron nem tocar no Client.txt.
vm.runInContext(read('app').replace('  init();', '  window.test = { passivePoints, state, flatten, rebuildVisible, findTarget, locateFromHistory };'), ctx);
const { state, flatten, rebuildVisible, findTarget, locateFromHistory } = window.test;
flatten();
vm.runInContext(read('bonus-lib'), ctx);
const events = [false, true].map(weaponSet => ({ type: 'points', n: 2, weaponSet }));
assert.equal(events.reduce((n, e) => n + window.test.passivePoints(e), 0), 2);
assert.equal(window.BonusLib.progress(state.all, 'a5-05', {}, 18).points, 18);
assert.equal(window.BonusLib.progress(state.all, 'a5-05', {}, 36).points, 24);
for (const mode of ['rush', 'pontos', 'completo']) {
  state.visited.clear();
  state.cfg = { mode, progress: { stepId: 'i-12' } };
  rebuildVisible();
  assert.equal(state.steps[state.idx].area, 'G5_1');
  assert.equal(state.steps.filter(s => s.act === 5 && s.sp).length, mode === 'rush' ? 0 : 2);
  for (const areaId of ['G5_1','G5_town','G5_2','G5_3_1','G5_16','G6_town','G6_1','G6_4','G6_1','G6_2','G6_1','G6_3','G6_1','G6_5','G6_6_1','G6_6_2','G_Endgame_Town']) {
    state.idx = findTarget({ areaId });
    assert.equal(state.steps[state.idx]?.area, areaId);
    state.visited.add(areaId);
  }
  for (const areaId of ['G5_1','G6_town','G6_4','G_Endgame_Town']) {
    assert.equal(state.steps[locateFromHistory([{ areaId }])]?.area, areaId);
  }
}
console.log('Campaign 1.0 OK');
