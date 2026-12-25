import { describe, expect, it } from "vitest";
import { activeCategory } from "./activeCategory";

// AGF-S2-42: which category is active, for a page with these category starts, a line 100 px from the top of the screen.
const LINE = 100;
const at = (starts: number[], scrollY: number, maxScroll: number) =>
    activeCategory(starts.map((s, i) => ({ id: `c${i + 1}`, top: s - scrollY })), LINE, scrollY, maxScroll);
const order = (starts: number[], maxScroll: number) => {
    const seen = Array.from({ length: maxScroll + 1 }, (_, y) => at(starts, y, maxScroll));
    return seen.filter((id, i) => id !== seen[i - 1]);
};

describe("activeCategory", () => {
    it("switches exactly when a category that can reach the line gets there", () => {
        expect([399, 400, 799, 800].map((y) => at([500, 900], y, 2000))).toEqual(["ALL", "c1", "c1", "c2"]);
    });
    it("switches the reachable ones at the line also when later ones can't reach it", () => {
        expect([399, 400, 799, 800].map((y) => at([500, 900, 1300, 1500], y, 1000))).toEqual(["ALL", "c1", "c1", "c2"]);
    });
    it.each([[[500, 900, 1300, 1500], 1000], [[500, 900, 1300], 450], [[300, 400, 500], 100], [[150, 900], 60]])("gives every category one turn, in order (%j, scrolls %i px)", (starts, max) => {
        expect(order(starts, max)).toEqual(["ALL", ...starts.map((_, i) => `c${i + 1}`)]);
    });
    it("leaves the short last ones enough scrolling when the page ends just after another reached the line", () => {
        const seen = Array.from({ length: 806 }, (_, y) => at([500, 900, 1300, 1500], y, 805)); // c2 gets there at 800
        for (const id of ["c2", "c3"]) expect(seen.filter((s) => s === id).length, id).toBeGreaterThanOrEqual(40);
        expect(seen.at(-1)).toBe("c4");
    });
    it("is All at the top and past it, and the last category at the end and past it", () => {
        expect([-40, 0, 599.5, 600, 640].map((y) => at([500, 900], y, 600))).toEqual(["ALL", "ALL", "c2", "c2", "c2"]);
    });
    it("is All when the page doesn't scroll or has no categories", () => {
        expect(at([150], 0, 0)).toBe("ALL");
        expect(at([], 50, 600)).toBe("ALL");
    });
});
