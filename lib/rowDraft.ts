// The text the table's edit row holds while an item is being edited.
import type { InventoryItem } from '../types';
import {
    cleanNumberText, moneyFromText, parseConvertedQuantity, perUnitAfterConversion, levelAfterConversion, plainText,
} from './inventoryMath.ts';

export type RowDraft = Omit<InventoryItem, 'id' | 'price' | 'cost'> & { price: string; cost: string };

const NUMERIC_FIELDS: ReadonlyArray<keyof RowDraft> = ['price', 'cost', 'quantity', 'parLevel', 'previousStock'];

export function toDraft(item: InventoryItem): RowDraft {
    return {
        name: item.name,
        quantity: String(item.quantity ?? ''),
        unit: item.unit,
        parLevel: String(item.parLevel ?? ''),
        previousStock: String(item.previousStock ?? ''),
        distributor: item.distributor ?? '',
        supplier: item.supplier ?? '',
        price: String(item.price),
        cost: String(item.cost),
    };
}

export function changeDraft(draft: RowDraft, field: keyof RowDraft, value: string): RowDraft {
    return { ...draft, [field]: NUMERIC_FIELDS.includes(field) ? cleanNumberText(value) : value };
}

/** The field/value pairs to save. Cost and price turn back into numbers only here. */
export function draftUpdates(draft: RowDraft): Array<[keyof Omit<InventoryItem, 'id'>, string | number]> {
    return [
        ['name', draft.name],
        ['quantity', draft.quantity],
        ['unit', draft.unit],
        ['parLevel', draft.parLevel],
        ['previousStock', draft.previousStock],
        ['distributor', draft.distributor ?? ''],
        ['supplier', draft.supplier ?? ''],
        ['cost', moneyFromText(draft.cost)],
        ['price', moneyFromText(draft.price)],
    ];
}

/**
 * The draft in the new unit, or null when the conversion cannot keep the line's value.
 * fromQuantity is the quantity the conversion was asked for; cost, price, par level and
 * previous stock all move by the same ratio as that quantity did.
 */
export function convertDraft(
    draft: RowDraft,
    fromQuantity: string,
    answer: string | number | null | undefined,
    toUnit: string,
): RowDraft | null {
    const unit = toUnit.trim();
    const newQty = parseConvertedQuantity(answer);
    if (!unit || newQty === null) return null;
    const cost = perUnitAfterConversion(moneyFromText(draft.cost), fromQuantity, newQty);
    const price = perUnitAfterConversion(moneyFromText(draft.price), fromQuantity, newQty);
    if (cost === null || price === null) return null;
    return {
        ...draft,
        quantity: plainText(newQty),
        unit,
        cost: plainText(cost),
        price: plainText(price),
        parLevel: levelAfterConversion(draft.parLevel, fromQuantity, newQty),
        previousStock: levelAfterConversion(draft.previousStock, fromQuantity, newQty),
    };
}
