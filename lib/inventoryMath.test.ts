import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    readNumber, lineCents, totalCents, formatCents, isBelowPar, cleanNumberText,
    moneyFromText, parseConvertedQuantity, perUnitAfterConversion,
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
