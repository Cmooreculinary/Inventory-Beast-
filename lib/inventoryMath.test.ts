import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    readNumber, lineCents, totalCents, formatCents, isBelowPar, cleanNumberText,
    moneyFromText, parseConvertedQuantity, perUnitAfterConversion, levelAfterConversion, plainText,
} from './inventoryMath.ts';

const reference = JSON.parse(fs.readFileSync(new URL('./moneyCases.json', import.meta.url), 'utf8'));

test('line values match every exact-decimal reference case', () => {
    assert.ok(reference.cases.length > 0);
    for (const c of reference.cases) {
        assert.equal(lineCents(c.perUnit, c.quantity), c.cents, JSON.stringify(c));
    }
});

test('totals add up whole cents', () => {
    const lines = [
        { perUnit: 24.5, quantity: '10' },
        { perUnit: 3.2, quantity: '5' },
        { perUnit: 4.05, quantity: '8' },
        { perUnit: 2.89, quantity: '40' },
    ];
    assert.equal(totalCents(lines), 40900);
});

test('cents are written with two decimals', () => {
    assert.equal(formatCents(40900), '409.00');
    assert.equal(formatCents(5), '0.05');
    assert.equal(formatCents(0), '0.00');
    assert.equal(formatCents(-150), '-1.50');
    assert.equal(formatCents(123456789), '1234567.89');
});

test('stored quantities are read as numbers', () => {
    const table: Array<[string | number | null | undefined, number | null]> = [
        ['10', 10], ['7.5', 7.5], ['1,200', 1200], ['2,204.62', 2204.62], ['1,5', 1], ['12,34', 12],
        ['1 dozen', 1], ['half', null], ['', null], ['  5 ', 5], ['.5', 0.5], ['5.', 5], [5, 5],
        [NaN, null], [Infinity, null], [null, null], [undefined, null],
    ];
    for (const [input, expected] of table) {
        assert.equal(readNumber(input), expected, `readNumber(${String(input)})`);
    }
});

test('low stock needs a positive par level above the quantity', () => {
    const table: Array<[string, string, boolean]> = [
        ['5', '20', true], ['20', '20', false], ['25', '20', false], ['5', '', false], ['5', '0', false],
        ['', '20', false], ['abc', '20', false], ['1,200', '100', false], ['90', '1,000', true],
        // A par level of 0 means "not tracked": nothing is low against it, not even a negative count.
        ['-1', '0', false], ['-1', '5', true],
    ];
    for (const [quantity, par, expected] of table) {
        assert.equal(isBelowPar(quantity, par), expected, `${quantity} against ${par}`);
    }
});

test('number text keeps digits and the first dot', () => {
    assert.equal(cleanNumberText('4.99'), '4.99');
    assert.equal(cleanNumberText('4.'), '4.');
    assert.equal(cleanNumberText('$1,234.50'), '1234.50');
    assert.equal(cleanNumberText('1.2.3'), '1.23');
    assert.equal(cleanNumberText('abc'), '');
    assert.equal(cleanNumberText('two dozen'), '');
});

test('amounts typed key by key keep their decimals', () => {
    for (const target of ['4.99', '0.75', '12.50', '100', '0.05', '.5']) {
        let text = '';
        for (const ch of target) text = cleanNumberText(text + ch);
        assert.equal(moneyFromText(text), Number(target), target);
    }
});

test('money from text is zero unless it is a positive number', () => {
    assert.equal(moneyFromText(''), 0);
    assert.equal(moneyFromText('.'), 0);
    assert.equal(moneyFromText('abc'), 0);
    assert.equal(moneyFromText('4.'), 4);
    assert.equal(moneyFromText('0'), 0);
});

test('a converted quantity must be a plain positive number', () => {
    assert.equal(parseConvertedQuantity('22.0462'), 22.0462);
    assert.equal(parseConvertedQuantity('2,204.62'), 2204.62);
    assert.equal(parseConvertedQuantity(' 18.1437 '), 18.1437);
    assert.equal(parseConvertedQuantity(22.5), 22.5);
    for (const bad of ['12 kg', 'about 5', 'N/A', '1e3', '-4', '0', '', 0, NaN, null]) {
        assert.equal(parseConvertedQuantity(bad), null, String(bad));
    }
});

test('the per-unit amount after a conversion keeps the line value', () => {
    const kg = perUnitAfterConversion(2.89, '40', 18.1437)!;
    assert.equal(lineCents(kg, 18.1437), 11560);
    assert.ok(Math.abs(kg - 6.3714) < 0.001);
    assert.equal(lineCents(perUnitAfterConversion(0.5, '1000', 2204.62)!, 2204.62), 50000);
    assert.equal(lineCents(perUnitAfterConversion(2.89, '0.5', 3)!, 3), 145);
});

test('a conversion that cannot keep the value is refused', () => {
    for (const old of ['0', '', 'abc']) {
        assert.equal(perUnitAfterConversion(2.89, old, 3), null, old);
    }
    assert.equal(perUnitAfterConversion(2.89, '40', 0), null);
    assert.equal(perUnitAfterConversion(2.89, '40', -1), null);
    assert.equal(perUnitAfterConversion(NaN, '40', 3), null);
    assert.equal(perUnitAfterConversion(0, '40', 3), 0);
});

test('5000 generated conversions keep the line value to the cent', () => {
    let seed = 12345;
    // Small fixed-seed generator so every run checks the same cases.
    const next = (limit: number) => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return Math.floor((seed / 0x100000000) * limit);
    };
    const factors = [2.20462, 0.453592, 12, 1 / 12, 28.3495, 0.035274, 3.78541, 24, 1 / 24, 1000, 0.001];
    let checked = 0;
    while (checked < 5000) {
        const perUnit = (next(500000) + 1) / 100;
        const whole = next(5000) + 1;
        const places = next(3);
        const oldQty = places === 0 ? whole : Number((whole + next(10 ** places) / 10 ** places).toFixed(places));
        const newQty = Number((oldQty * factors[next(factors.length)]).toFixed(4));
        if (newQty === 0) continue;
        const r = perUnitAfterConversion(perUnit, String(oldQty), newQty)!;
        assert.equal(lineCents(r, newQty), lineCents(perUnit, oldQty), JSON.stringify({ perUnit, oldQty, newQty, r }));
        checked++;
    }
});

test('numbers are written as plain digits', () => {
    assert.equal(plainText(18.1437), '18.1437');
    assert.equal(plainText(120), '120');
    assert.equal(plainText(5e-7), '0.0000005');
    assert.equal(plainText(1.5e-9), '0.0000000015');
});

test('a level moves into the new unit by the same ratio as the quantity', () => {
    assert.equal(levelAfterConversion('25', '40', 18.1437), '11.3398'); // 25 x 18.1437 / 40 = 11.3398125
    assert.equal(levelAfterConversion('30', '40', 18.1437), '13.6078'); // 13.607775
    // 20 x 18.1437 / 40 is exactly 9.07185, half way between two 4-decimal numbers: either neighbour is right.
    assert.ok(Math.abs(Number(levelAfterConversion('20', '40', 18.1437)) - 9.07185) <= 0.000051);
    assert.equal(levelAfterConversion('5', '10', 240), '120');          // 10 cases -> 240 each
    assert.equal(levelAfterConversion('1,000', '500', 250), '500');
    assert.equal(levelAfterConversion('40', '40', 18.1437), '18.1437'); // at par stays at par
    assert.equal(levelAfterConversion(25, '40', 18.1437), '11.3398');
});

test('a level that is not a plain positive number is left alone', () => {
    for (const text of ['', '0', '2 cases', 'abc', '-3']) {
        assert.equal(levelAfterConversion(text, '40', 18.1437), text, text);
    }
    assert.equal(levelAfterConversion(null, '40', 18.1437), '');
    assert.equal(levelAfterConversion('20', '0', 18.1437), '20');
    assert.equal(levelAfterConversion('20', 'abc', 18.1437), '20');
    assert.equal(levelAfterConversion('20', '40', 0), '20');
});

test('5000 generated conversions never change whether an item is below its par level', () => {
    let seed = 2468;
    const next = (limit: number) => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return Math.floor((seed / 0x100000000) * limit);
    };
    const amount = () => {
        const places = next(3);
        const whole = next(3000);
        const n = places === 0 ? whole : Number((whole + next(10 ** places) / 10 ** places).toFixed(places));
        return n === 0 ? 1 : n;
    };
    const factors = [2.20462, 0.453592, 12, 1 / 12, 28.3495, 0.035274, 3.78541, 24, 1 / 24, 1000, 0.001];
    let checked = 0, low = 0, level = 0;
    while (checked < 5000) {
        const oldQty = amount();
        // One case in five sits exactly at par, one in five just a hair either side of it.
        const kind = next(5);
        const par = kind === 0 ? oldQty : kind === 1 ? Number((oldQty + (next(2) ? 0.01 : -0.01)).toFixed(2)) : amount();
        if (par <= 0) continue;
        const newQty = Number((oldQty * factors[next(factors.length)]).toFixed(4));
        if (newQty === 0) continue;
        const before = isBelowPar(String(oldQty), String(par));
        const moved = levelAfterConversion(String(par), String(oldQty), newQty);
        assert.equal(isBelowPar(plainText(newQty), moved), before, JSON.stringify({ oldQty, par, newQty, moved }));
        if (before) low++;
        if (par === oldQty) level++;
        checked++;
    }
    // The generator must really cover all three situations.
    assert.ok(low > 1000 && low < 4000, `below par in ${low} cases`);
    assert.ok(level > 500, `exactly at par in ${level} cases`);
});
