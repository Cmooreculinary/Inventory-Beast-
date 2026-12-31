import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addNotice } from './newItems.ts';

test('nothing is said when every item was usable', () => {
    assert.equal(addNotice(3, 3), null);
    assert.equal(addNotice(1, 1), null);
});

test('an empty answer is reported', () => {
    assert.equal(addNotice(0, 0), 'No items were found, so nothing was added.');
});

test('left-out items are counted in plain words', () => {
    assert.equal(addNotice(3, 2), '1 item had no usable name or price and was left out.');
    assert.equal(addNotice(3, 1), '2 items had no usable name or price and were left out.');
    assert.equal(addNotice(2, 0), 'None of the items had a usable name and price, so nothing was added.');
});
