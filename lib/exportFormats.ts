// The CSV and List exports, written from the saved values so the numbers are exact.
import type { InventoryItem } from '../types';

const CSV_HEADER = 'Name,Quantity,Unit,Price,Cost,Supplier,Distributor,Par Level,Previous Stock';

// A spreadsheet reads text that starts like this as a formula. A leading apostrophe keeps it as text.
const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^[+-]?\d+(\.\d+)?$/;

function csvCell(value: string | number | undefined): string {
    let text = String(value ?? '');
    if (typeof value === 'string' && FORMULA_START.test(text) && !PLAIN_NUMBER.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(items: InventoryItem[]): string {
    const rows = items.map(item => [
        item.name, item.quantity, item.unit, item.price, item.cost,
        item.supplier, item.distributor, item.parLevel, item.previousStock,
    ].map(csvCell).join(','));
    return [CSV_HEADER, ...rows].join('\n');
}

export function toList(items: InventoryItem[]): string {
    return items.map(item =>
        `- ${item.quantity} ${item.unit} of ${item.name} @ $${item.price.toFixed(2)}/${item.unit} (Cost: $${item.cost.toFixed(2)}, Supplier: ${item.supplier || 'N/A'}, Distributor: ${item.distributor || 'N/A'}, Par: ${item.parLevel || '-'}, Prev: ${item.previousStock || '-'})`
    ).join('\n');
}
