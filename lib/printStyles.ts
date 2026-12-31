export const REPORT_PRINT_CSS = `
@media print {
    /* The report sits at body > #root > the app's root div > .print-wrapper > .print-container. Hide its siblings, never its parents. */
    #root > div > *:not(.print-wrapper) { display: none !important; }
    body::after { display: none !important; }
    body { background: white !important; }
    .print-wrapper { position: static !important; display: block !important; width: 100% !important; padding: 0 !important; background: white !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
    .print-container, .print-container > div:not(.no-print) { display: block !important; width: 100%; height: auto; max-height: none !important; overflow: visible !important; color: black; background: white; border: none; box-shadow: none; }
    .print-container .no-print { display: none !important; }
    .print-only-text-black, .print-only-text-black * { color: black !important; background: white !important; }
}
`;
