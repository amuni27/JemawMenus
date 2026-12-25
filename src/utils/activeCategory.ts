export type CategoryPosition = { id: string; top: number };

/** The least scrolling, in pixels, left for each category that can't reach the line. */
const TURN = 100;

/**
 * AGF-S2-42: the category a guest is looking at. A category becomes active when its start reaches `line` (just under the
 * category tabs). The last ones can't get there when the page ends first; they share the last stretch of scrolling
 * in proportion to their positions, so each gets its turn and the last one is active at the end. "ALL" at the top.
 * Positions and `line` are pixels from the top of the screen, in display order.
 */
export function activeCategory(categories: CategoryPosition[], line: number, scrollY: number, maxScroll: number): string {
    if (scrollY <= 0 || !categories.length) return "ALL";
    if (scrollY >= maxScroll - 1) return categories[categories.length - 1].id;

    const starts = categories.map((c) => scrollY + c.top - line); // the page position where each reaches the line
    const lastStart = starts[starts.length - 1];
    const tooLate = starts.filter((s) => s > maxScroll).length;
    const shareFrom = Math.max(0, Math.min(maxScroll - tooLate * TURN, Math.max(0, ...starts.filter((s) => s <= maxScroll))));
    const turn = (s: number) => (tooLate && s > shareFrom ? shareFrom + ((s - shareFrom) * (maxScroll - shareFrom)) / (lastStart - shareFrom) : s);
    const active = starts.filter((s) => turn(s) <= scrollY).length;
    return active ? categories[active - 1].id : "ALL";
}
