import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { InventoryItem } from '../types';
import { toCsv, toList } from './exportFormats.ts';

const header = 'Name,Quantity,Unit,Price,Cost,Supplier,Distributor,Par Level,Previous Stock';

const full: InventoryItem = {
    id: 'a1', name: 'Tomatoes, "Roma"', quantity: '10', unit: 'cs', price: 24.5, cost: 0.1,
    supplier: 'Acme', distributor: 'Sysco', parLevel: '20', previousStock: '12',
};
const blank: InventoryItem = {
    id: 'b2', name: 'Two\nlines', quantity: '5', unit: 'ea', price: 3.2, cost: 3,
    parLevel: '', previousStock: '',
};

test('CSV quotes awkward cells and writes numbers as they are', () => {
    assert.equal(toCsv([full, blank]), [
        header,
        '"Tomatoes, ""Roma""",10,cs,24.5,0.1,Acme,Sysco,20,12',
        '"Two\nlines",5,ea,3.2,3,,,,',
    ].join('\n'));
});

test('an empty CSV export is the header alone', () => {
    assert.equal(toCsv([]), header);
});

test('the list export writes one line per item with blanks filled', () => {
    assert.equal(toList([full, { ...blank, name: 'Eggs' }]), [
        '- 10 cs of Tomatoes, "Roma" @ $24.50/cs (Cost: $0.10, Supplier: Acme, Distributor: Sysco, Par: 20, Prev: 12)',
        '- 5 ea of Eggs @ $3.20/ea (Cost: $3.00, Supplier: N/A, Distributor: N/A, Par: -, Prev: -)',
    ].join('\n'));
    assert.equal(toList([]), '');
});
