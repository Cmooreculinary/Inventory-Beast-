// Checks wiring in the page that cannot be unit-tested without a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path: string) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const app = read('../App.tsx');
const modal = read('../components/DistributorReportModal.tsx');

test('the page and the report value lines with the shared maths', () => {
    assert.ok(!app.includes('parseFloat(item.quantity)'));
    assert.ok(!modal.includes('parseFloat(item.quantity)'));
    assert.ok(app.includes('totalCents('));
    assert.ok(app.includes('formatCents('));
});
