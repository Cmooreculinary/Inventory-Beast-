import { test } from 'node:test';
import assert from 'node:assert/strict';
import { removeFromSelection } from './selection.ts';

test('removing an id leaves the others and the original set alone', () => {
    const selected = new Set(['a', 'b']);
    assert.deepEqual([...removeFromSelection(selected, 'a')], ['b']);
    assert.deepEqual([...selected], ['a', 'b']);
});

test('removing an id that is not selected still returns a copy', () => {
    const selected = new Set(['a']);
    const next = removeFromSelection(selected, 'z');
    assert.notEqual(next, selected);
    assert.deepEqual([...next], ['a']);
});
