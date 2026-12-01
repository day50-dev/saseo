/**
 * Whether text between single dollar signs is math rather than, say, prices ("$5 and $10"). A span
 * that's only numbers and math signs ("4", "84", "4 - 84 = -80") is math too: a price is followed
 * by words, not closed by a dollar right after its figure.
 */
export const dollarMath = (t: string) => !/^\d/.test(t) || /\\|[_^]/.test(t) || /^[\d\s.,+\-−=()×·*/<>≤≥%]+$/.test(t);
