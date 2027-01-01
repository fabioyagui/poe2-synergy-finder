import assert from 'node:assert/strict';
import { comparisons, geometry, series, miniHistory, historyHint } from './exchange-history.js';

const data = { chaos: [[100, 95], [110, 94], [140, 96]], div: [[101, 4]] };
assert.deepEqual(series(data, 'chaos'), data.chaos);
assert.deepEqual(series(data, 'div'), data.div);
assert.deepEqual(series({ chaos: data.chaos }, 'div'), []);
assert.deepEqual(series({ div: [[1, null], [2, 0], [3, NaN], [4, 5]] }, 'div'), [[4, 5]]);
assert.equal(geometry([], 100, 50, 0), null);
assert.deepEqual(geometry(data.div, 100, 50, 4).xy, [[50, 25]]);
assert.deepEqual(geometry(data.chaos, 100, 50, 0), { low: 94, high: 96, xy: [[0, 25], [25, 50], [100, 0]] });
assert.deepEqual(geometry([[1, 6], [2, 6]], 100, 50, 4).xy, [[4, 25], [96, 25]]);

const prices = { chaos: [999, 40, 80, 20, 50, 30, 40].map((v, i) => [100 + i, v]), div: [[101, 3], [102, 2]] };
assert.deepEqual(comparisons([]), []);
assert.deepEqual(comparisons(prices.div, 0), []);
assert.deepEqual(comparisons(prices.chaos).map(c => c.point[1]), [80, 20, 50, 30, 40]);
assert.ok(comparisons(prices.chaos).every(c => c.base === prices.chaos[1]));
assert.deepEqual(comparisons(prices.chaos).map(c => c.delta), [1, -.5, .25, -.25, 0]);
assert.deepEqual(comparisons(prices.chaos, 2).map(c => c.delta), [(40 - 999) / 999, (80 - 999) / 999]);
assert.equal(comparisons(prices.chaos, 5).at(-1).base[1], 999);
assert.equal(comparisons(prices.chaos, 6).at(-1).base[1], 40);
assert.deepEqual(comparisons(prices.div).map(c => c.delta), [-1/3]);

// The miniature, item tooltip and expanded chart share the same sign and native unit.
class Node {
  dataset = {};
  children = [];
  events = {};
  setAttribute(key, value) { this[key] = value; }
  addEventListener(key, callback) { this.events[key] = callback; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  showModal() { this.open = true; }
  nodes() { return [this, ...this.children.flatMap(child => child instanceof Node ? child.nodes() : [])]; }
  querySelector() { return this; }
  focus() {}
}
globalThis.document = { createElement: () => new Node(), createElementNS: () => new Node(), body: new Node() };
const signs = el => el.nodes().filter(n => n.className === 'ah-delta').map(n => n.dataset.sign);
const mini = miniHistory('Soul Core of Azcapa', prices);
assert.deepEqual(signs(mini), [0]);
assert.ok(mini.title.includes('Base 40 Chaos'));
assert.ok(!mini.title.includes('999 Chaos'));
assert.equal(mini.dataset.direction, 0);
assert.equal(mini.nodes().find(n => n.points).points.split(' ').length, 6);
const recovering = miniHistory('Recovering', { chaos: [[1, 42], [2, 38], [3, 39]] });
assert.deepEqual(signs(recovering), [-1]);
assert.equal(recovering.dataset.direction, -1);
assert.deepEqual(signs(miniHistory('Rising', { chaos: [[1, 10], [2, 15], [3, 12]] })), [1]);
assert.equal(mini.title.split('\n').length, 6);
assert.deepEqual(signs(historyHint(mini)), [1, -1, 1, -1, 0, -1]);
const single = miniHistory('Only one', { div: [[1, 8]], chaos: [[2, 10]] });
assert.equal(historyHint(single), null);
assert.deepEqual(signs(single), []);
assert.deepEqual(signs(miniHistory('Orb of Extraction', { div: prices.div })), [-1]);
mini.events.click();
const dialog = document.body.children[0];
assert.ok(dialog.open);
assert.deepEqual(signs(dialog), [1, -1, 1, -1, 0]);
const slider = dialog.nodes().find(n => n.events.input);
assert.equal(slider.max, 6);
slider.events.input({ target: { value: '2' } });
assert.deepEqual(signs(dialog), [-1, -1]);
assert.ok(slider['aria-valuetext'].includes('Base 999 Chaos'));
slider.events.input({ target: { value: '0' } });
assert.deepEqual(signs(dialog), []);
dialog.nodes().find(n => n.children[0] === 'Divine').events.click();
assert.deepEqual(signs(dialog), [-1]);
delete globalThis.document;
console.log('Ange reading history OK');
