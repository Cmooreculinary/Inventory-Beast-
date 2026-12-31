// What to tell the user after items were added from text, a photo or an invoice.

/** A plain message when something was left out, or null when every item that came back was usable. */
export function addNotice(received: number, kept: number): string | null {
    if (received <= 0) return 'No items were found, so nothing was added.';
    const skipped = received - kept;
    if (skipped <= 0) return null;
    if (kept <= 0) return 'None of the items had a usable name and price, so nothing was added.';
    return skipped === 1
        ? '1 item had no usable name or price and was left out.'
        : `${skipped} items had no usable name or price and were left out.`;
}
