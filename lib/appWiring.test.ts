// Checks wiring in the page that cannot be unit-tested without a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { REPORT_PRINT_CSS } from './printStyles.ts';

const read = (path: string) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const app = read('../App.tsx');
const modal = read('../components/DistributorReportModal.tsx');

test('the page and the report value lines with the shared maths', () => {
    assert.ok(!app.includes('parseFloat(item.quantity)'));
    assert.ok(!modal.includes('parseFloat(item.quantity)'));
    assert.ok(app.includes('totalCents('));
    assert.ok(app.includes('formatCents('));
    // The big total is the cost lines, the report total is the price lines, both through the shared maths.
    assert.ok(app.includes('const totalValueCents = totalCents(sortedAndFilteredInventory.map(item => ({ perUnit: item.cost, quantity: item.quantity })));'));
    assert.ok(app.includes('${formatCents(totalValueCents)}'));
    assert.ok(app.includes('const totalValue = totalCents(reportItems.map(item => ({ perUnit: item.price, quantity: item.quantity }))) / 100;'));
    assert.ok(modal.includes('${formatCents(lineCents(item.price, item.quantity))}'));
    // No money is worked out with a plain multiply anywhere on the page or the report.
    for (const source of [app, modal]) {
        assert.doesNotMatch(source, /\.(cost|price) \* /);
        assert.doesNotMatch(source, /parseFloat\([a-z]+\.quantity\)/i);
    }
});

test('saving a row writes every field through the shared list', () => {
    assert.ok(app.includes('draftUpdates(editValues).forEach(([key, value]) => onUpdate(item.id, key, value));'));
});

test('printing keeps the report and hides everything around it', () => {
    assert.ok(!REPORT_PRINT_CSS.includes('body > *:not(.print-container)'));
    assert.ok(REPORT_PRINT_CSS.includes('#root > div > *:not(.print-wrapper)'));
    assert.ok(REPORT_PRINT_CSS.includes('.print-container .no-print'));
    // The report takes the full paper width, also on a wide (landscape) page.
    assert.match(REPORT_PRINT_CSS, /\.print-wrapper \{[^}]*width: 100% !important;/);
    // A long report must run on to the next page instead of being cut off.
    assert.match(REPORT_PRINT_CSS, /max-height: none !important; overflow: visible !important;/);
    assert.ok(modal.includes('print-wrapper'));
    assert.ok(modal.includes('REPORT_PRINT_CSS'));
});

test('Clear All asks first and deleted items leave the selection', () => {
    assert.ok(app.includes("window.confirm('Clear the whole inventory? This cannot be undone.')"));
    assert.ok(app.includes('onClick={handleClearAll}'));
    assert.ok(!app.includes('onClick={() => setInventory([])}'));
    const deleteItem = app.slice(app.indexOf('const handleDeleteItem'), app.indexOf('const handleClearAll'));
    assert.ok(deleteItem.includes('removeFromSelection('));
    // Clearing the list also clears the ticks, so no "Edit (n)" button is left pointing at nothing.
    const clearAll = app.slice(app.indexOf('const handleClearAll'), app.indexOf('const handleUpdateItem'));
    assert.match(clearAll, /setInventory\(\[\]\);\s+setSelectedItems\(new Set\(\)\);/);
});

test('phone cards are marked when stock is low', () => {
    const card = app.match(/<div key=\{item\.id\} className=\{`(.*)`\}>/)?.[1] ?? '';
    assert.ok(card.includes('isBelowParLevel(item.quantity, item.parLevel)'));
    assert.ok(card.includes('bg-red-900/40'));
    assert.ok(card.includes('bg-brand-surface/60'));
});

test('an empty list and a filtered-out list say different things', () => {
    for (const text of [
        'Your inventory is empty', 'Add items to get started.',
        'No inventory items match your filters', 'Try adjusting your search or filter criteria.',
    ]) {
        assert.ok(app.includes(text), text);
    }
});

test('the search box may shrink on a narrow screen, and only there', () => {
    const at = app.indexOf("placeholder=\"Search name or '[distributor] all'\"");
    assert.ok(at > 0);
    const wrapper = app.slice(0, at).match(/<div className="([^"]*)">\s*<input\s+type="text"\s+$/)?.[1];
    // "max-sm:" limits both rules to screens under 640 px, so tablets and desktops keep the old layout exactly.
    assert.equal(wrapper, 'relative max-sm:min-w-0');
    const classes = app.slice(at).match(/className=\{`([^`]*)`\}/)?.[1].split(' ') ?? [];
    assert.ok(classes.includes('w-56'));
    assert.ok(classes.includes('max-sm:max-w-full'));
    assert.ok(!classes.includes('max-w-full'));
});

test('the business location is remembered', () => {
    assert.ok(app.includes("localStorage.getItem('inventory_beast_location')"));
    assert.ok(app.includes("localStorage.setItem('inventory_beast_location', location)"));
});

test('exports no longer call the server', () => {
    assert.ok(!read('../services/geminiService.ts').includes('/api/inventory/export'));
});

test('a conversion is applied with the quantity it was asked for', () => {
    assert.ok(app.includes('convertDraft(editValuesRef.current, asked.quantity, answer, toUnit)'));
    assert.ok(app.includes('convertUnit(editValues.name, asked.quantity, asked.unit, toUnit.trim(), location)'));
});

test('a click into a number box stays quiet where the browser has no voice input', () => {
    for (const field of ['quantity', 'cost', 'price']) {
        assert.equal(app.split(`onClick={() => handleToggleListening('${field}', true)}`).length - 1, 1, field);
        assert.equal(app.split(`onClick={() => handleToggleListening('${field}')}`).length - 1, 1, field);
    }
    assert.ok(app.includes('if (!fromBox) alert("Speech recognition is not supported by your browser.");'));
});

test('adding items reports what was left out and keeps the input after a miss', () => {
    const submit = app.slice(app.indexOf('const handleSubmit = async'), app.indexOf('const handleDeleteItem'));
    assert.ok(submit.includes('addNotice(newItems.length, validatedItems.length)'));
    assert.ok(submit.includes('if (notice) setError(notice);'));
    // Clearing happens once, after the items were checked, and only when some were added.
    assert.equal(submit.split("setTextInput('')").length - 1, 1);
    assert.equal(submit.split('clearFile()').length - 1, 1);
    assert.ok(submit.indexOf('if (validatedItems.length > 0)') < submit.indexOf("setTextInput('')"));
    assert.ok(submit.indexOf('setInventory(prev => [...prev, ...validatedItems])') < submit.indexOf('if (validatedItems.length > 0)'));
});
