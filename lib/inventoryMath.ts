// Money and quantity maths used across the page. Pure functions only.

type Quantity = string | number | null | undefined;

const THOUSANDS = /^\d{1,3}(,\d{3})+(\.\d+)?$/;

/** The number a stored quantity stands for, or null when it does not start with one. */
export function readNumber(value: Quantity): number | null {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (value === null || value === undefined) return null;
    const s = value.trim();
    if (THOUSANDS.test(s)) return Number(s.replace(/,/g, ''));
    const m = s.match(/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/);
    if (!m) return null;
    const n = Number(m[0]);
    return Number.isFinite(n) ? n : null;
}

export function quantityNumber(value: Quantity): number {
    return readNumber(value) ?? 0;
}

// A number as whole digits and a count of decimal places, so it can be multiplied exactly.
function toDecimal(n: number): { digits: bigint; places: number } {
    const [mantissa, exponent = '0'] = String(n).split('e');
    const [whole, fraction = ''] = mantissa.split('.');
    let digits = BigInt(whole + fraction);
    let places = fraction.length - Number(exponent);
    if (places < 0) {
        digits *= 10n ** BigInt(-places);
        places = 0;
    }
    return { digits, places };
}

/** One line's value in whole cents, rounded half up (ties away from zero). */
export function lineCents(perUnit: number, quantity: Quantity): number {
    const q = readNumber(quantity);
    if (q === null || !Number.isFinite(perUnit)) return 0;
    const a = toDecimal(perUnit);
    const b = toDecimal(q);
    const product = a.digits * b.digits * 100n;
    const divisor = 10n ** BigInt(a.places + b.places);
    const size = product < 0n ? -product : product;
    let cents = size / divisor;
    if ((size % divisor) * 2n >= divisor) cents += 1n;
    return Number(product < 0n ? -cents : cents);
}

export function totalCents(lines: ReadonlyArray<{ perUnit: number; quantity: Quantity }>): number {
    return lines.reduce((sum, line) => sum + lineCents(line.perUnit, line.quantity), 0);
}

export function formatCents(cents: number): string {
    const size = Math.abs(cents);
    const sign = cents < 0 ? '-' : '';
    return `${sign}${Math.floor(size / 100)}.${String(size % 100).padStart(2, '0')}`;
}

export function isBelowPar(quantity: Quantity, parLevel: Quantity): boolean {
    const a = readNumber(quantity);
    const b = readNumber(parLevel);
    return a !== null && b !== null && b > 0 && a < b;
}

/** Keeps digits and the first dot, so a half-typed "4." survives. */
export function cleanNumberText(text: string): string {
    const cleaned = text.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    return parts.length > 2 ? parts[0] + '.' + parts.slice(1).join('') : cleaned;
}

export function moneyFromText(text: string): number {
    const n = parseFloat(text);
    return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Reads the answer to a unit conversion. Anything but a plain positive number is refused. */
export function parseConvertedQuantity(raw: Quantity): number | null {
    let n: number;
    if (typeof raw === 'number') {
        n = raw;
    } else if (typeof raw === 'string') {
        const s = raw.trim();
        if (/^\d+(\.\d+)?$/.test(s)) n = Number(s);
        else if (THOUSANDS.test(s)) n = Number(s.replace(/,/g, ''));
        else return null;
    } else {
        return null;
    }
    return Number.isFinite(n) && n > 0 ? n : null;
}

/** New cost per unit after a unit conversion, so the line is worth the same cents as before. */
export function perUnitAfterConversion(perUnit: number, oldQuantity: Quantity, newQuantity: number): number | null {
    const old = readNumber(oldQuantity);
    if (old === null || old <= 0) return null;
    if (!Number.isFinite(newQuantity) || newQuantity <= 0) return null;
    if (!Number.isFinite(perUnit) || perUnit < 0) return null;
    if (perUnit === 0) return 0;

    const target = lineCents(perUnit, old);
    const raw = perUnit * old / newQuantity;
    const intDigits = String(Math.floor(newQuantity)).length;
    // Start with enough decimals to stay close to the true ratio; add more only to land on the same cents.
    for (let d = Math.min(15, 4 + intDigits); d <= 15; d++) {
        const c = Number(raw.toFixed(d));
        const step = 10 ** -d;
        for (const candidate of [c, Number((c + step).toFixed(d)), Number((c - step).toFixed(d))]) {
            if (candidate >= 0 && lineCents(candidate, newQuantity) === target) return candidate;
        }
    }
    return raw;
}

/** A number as plain decimal text, never in the "1e-7" form, so it can sit in an edit box. */
export function plainText(n: number): string {
    const text = String(n);
    return /e/i.test(text) ? n.toFixed(15).replace(/\.?0+$/, '') : text;
}

/**
 * A par level or stock count moved into the new unit by the same ratio as the quantity,
 * so an item that was below (or at, or above) its level stays that way.
 * Text that is not a plain positive number is returned as it was.
 */
export function levelAfterConversion(level: Quantity, oldQuantity: Quantity, newQuantity: number): string {
    const unchanged = level === null || level === undefined ? '' : String(level);
    const value = parseConvertedQuantity(typeof level === 'number' ? level : unchanged);
    const old = readNumber(oldQuantity);
    if (value === null || old === null || old <= 0) return unchanged;
    if (!Number.isFinite(newQuantity) || newQuantity <= 0) return unchanged;

    const side = Math.sign(value - old);
    if (side === 0) return plainText(newQuantity);
    const raw = value * newQuantity / old;
    for (let d = 4; d <= 15; d++) {
        const candidate = Number(raw.toFixed(d));
        if (candidate > 0 && Math.sign(candidate - newQuantity) === side) return plainText(candidate);
    }
    return plainText(raw);
}
