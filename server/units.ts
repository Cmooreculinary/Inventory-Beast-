// Exact conversions, so everyday ones need no AI. Values are in grams, milliliters or single pieces.
import { readNumber } from '../lib/inventoryMath.ts';

const LB = 453.59237, GAL = 3785.411784;
const UNITS: Array<[kind: string, size: number, names: string]> = [
  ['weight', 1, 'g gram grams'], ['weight', 1000, 'kg kgs kilo kilos kilogram kilograms'],
  ['weight', LB, 'lb lbs pound pounds #'], ['weight', LB / 16, 'oz ounce ounces'],
  ['volume', 1, 'ml milliliter milliliters'], ['volume', 1000, 'l lt liter liters litre litres'],
  ['volume', GAL, 'gal gallon gallons'], ['volume', GAL / 4, 'qt qts quart quarts'], ['volume', GAL / 8, 'pt pint pints'],
  ['volume', GAL / 16, 'cup cups'], ['volume', GAL / 128, 'fl oz|floz|fluid ounce|fluid ounces'],
  ['volume', GAL / 256, 'tbsp tablespoon tablespoons'], ['volume', GAL / 768, 'tsp teaspoon teaspoons'],
  ['count', 1, 'each ea piece pieces pc pcs'], ['count', 12, 'dozen doz dz'],
];
const TABLE = new Map(UNITS.flatMap(([kind, size, names]) =>
  names.split(names.includes('|') ? '|' : ' ').map((n) => [n, { kind, size }] as const)));

/** The converted quantity, or null when these two units need to know more about the item. */
export function convertExactly(quantity: string, from: string, to: string): string | null {
  const n = readNumber(quantity);
  const a = TABLE.get(from.trim().toLowerCase().replace(/\.$/, '')), b = TABLE.get(to.trim().toLowerCase().replace(/\.$/, ''));
  if (n === null || !a || !b || a.kind !== b.kind) return null;
  return String(Number(((n * a.size) / b.size).toFixed(4)));
}
