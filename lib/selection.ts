export function removeFromSelection(selected: ReadonlySet<string>, id: string): Set<string> {
    const next = new Set(selected);
    next.delete(id);
    return next;
}
