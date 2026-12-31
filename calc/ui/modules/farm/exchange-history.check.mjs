import assert from 'node:assert/strict';
import { geometry, series } from './exchange-history.js';

const data = { chaos: [[100, 95], [110, 94], [140, 96]], div: [[101, 4]] };
assert.deepEqual(series(data, 'chaos'), data.chaos);
assert.deepEqual(series(data, 'div'), data.div);
assert.deepEqual(series({ chaos: data.chaos }, 'div'), []);
assert.deepEqual(series({ div: [[1, null], [2, 0], [3, NaN], [4, 5]] }, 'div'), [[4, 5]]);
assert.equal(geometry([], 100, 50, 0), null);
assert.deepEqual(geometry(data.div, 100, 50, 4).xy, [[50, 25]]);
assert.deepEqual(geometry(data.chaos, 100, 50, 0), { low: 94, high: 96, xy: [[0, 25], [25, 50], [100, 0]] });
assert.deepEqual(geometry([[1, 6], [2, 6]], 100, 50, 4).xy, [[4, 25], [96, 25]]);
console.log('Ange reading history OK');
