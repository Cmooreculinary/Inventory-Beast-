import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { InventoryItem } from '../types';
import { toDraft, changeDraft, draftUpdates, convertDraft, type RowDraft } from './rowDraft.ts';
import { lineCents } from './inventoryMath.ts';

const item: InventoryItem = {
    id: 'a1', name: 'Tomatoes', quantity: '10', unit: 'cs', price: 3.2, cost: 3.2,
    parLevel: '', previousStock: '', distributor: 'Sysco', supplier: 'Sysco',
};

function typeInto(draft: RowDraft, field: keyof RowDraft, text: string): RowDraft {
    let d = changeDraft(draft, field, '');
    for (const ch of text) d = changeDraft(d, field, d[field] + ch);
    return d;
}

const saved = (draft: RowDraft) => Object.fromEntries(draftUpdates(draft));

test('a cost typed key by key is saved with its decimals', () => {
    assert.equal(saved(typeInto(toDraft(item), 'cost', '4.99')).cost, 4.99);
});

test('a price typed key by key is saved with its decimals', () => {
    assert.equal(saved(typeInto(toDraft(item), 'price', '0.75')).price, 0.75);
});

test('a typed quantity keeps its decimal point', () => {
    assert.equal(typeInto(toDraft(item), 'quantity', '7.5').quantity, '7.5');
});

test('a name passes through unchanged', () => {
    assert.equal(changeDraft(toDraft(item), 'name', 'Roma (vine) #2').name, 'Roma (vine) #2');
});

test('a draft holds text even when the item does not', () => {
    const odd = { ...item, quantity: 5 as unknown as string, distributor: undefined };
    assert.equal(toDraft(odd).quantity, '5');
    assert.equal(toDraft(odd).distributor, '');
});

test('saving writes the nine editable fields and never the id', () => {
    const keys = draftUpdates(toDraft(item)).map(([key]) => key as string);
    assert.ok(!keys.includes('id'));
    assert.deepEqual(keys.sort(), [
        'name', 'quantity', 'unit', 'parLevel', 'previousStock', 'distributor', 'supplier', 'cost', 'price',
    ].sort());
});

test('an untouched draft saves the same cost and price', () => {
    const values = saved(toDraft(item));
    assert.equal(values.cost, 3.2);
    assert.equal(values.price, 3.2);
});

const stock: RowDraft = { ...toDraft(item), quantity: '40', unit: 'lb', cost: '2.89', price: '3.10' };

test('converting units keeps what the line is worth', () => {
    const next = convertDraft(stock, '18.1437', ' kg ')!;
    assert.equal(next.quantity, '18.1437');
    assert.equal(next.unit, 'kg');
    assert.equal(lineCents(Number(next.cost), next.quantity), lineCents(2.89, '40'));
    assert.equal(lineCents(Number(next.price), next.quantity), lineCents(3.10, '40'));
});

test('an answer with a thousands comma is read in full', () => {
    const next = convertDraft({ ...stock, quantity: '1000', unit: 'kg', cost: '0.5', price: '0.5' }, '2,204.62', 'lb')!;
    assert.equal(next.quantity, '2204.62');
    assert.equal(lineCents(Number(next.cost), next.quantity), 50000);
});

test('an unusable answer, quantity or unit converts nothing', () => {
    for (const answer of ['12 kg', 'N/A', '', '0', '-4']) {
        assert.equal(convertDraft(stock, answer, 'kg'), null, answer);
    }
    for (const quantity of ['0', '', 'abc']) {
        assert.equal(convertDraft({ ...stock, quantity }, '18', 'kg'), null, quantity);
    }
    assert.equal(convertDraft(stock, '18', '  '), null);
});
