import { expect, test, type Page } from "@playwright/test";
import { guestMenuPath } from "./support/owner";

// AGF-S2-42 J43: while a guest scrolls, the highlighted category is the one on screen: every category in order, down and
// up, also the short last ones; the last at the end of the page and All at the top, also after a jump. Its tab stays
// visible in the tab row, and the page never scrolls sideways. Real backend, no stubs, seeded menu.

const all = "[data-cat-tab]";
const settle = (page: Page) => page.waitForTimeout(700); // longer than the tab row's own smooth scroll takes

const look = (page: Page) => page.evaluate(async () => {
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))); // the page has drawn its last scroll step
    const row = document.querySelector("[data-cat-tab]")!.parentElement!.getBoundingClientRect();
    const bar = document.querySelector("[data-cat-tab]")!.parentElement!.parentElement!.getBoundingClientRect();
    const tab = document.querySelector<HTMLElement>("[data-cat-tab][aria-current=true]")!;
    const at = tab.getBoundingClientRect();
    const section = document.querySelector(`[data-cat-id="${tab.dataset.catTab}"]`)?.getBoundingClientRect();
    return {
        id: tab.dataset.catTab!,
        onScreen: !section || (section.bottom > bar.bottom && section.top < window.innerHeight),
        tabVisible: at.left >= row.left - 1 && at.right <= row.right + 1,
        end: window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1,
        top: window.scrollY <= 0,
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
});

/** Scrolls by hand to one end of the page and returns each highlighted category once per change. */
async function scrollThrough(page: Page, step: number) {
    const seen: string[] = [];
    for (let i = 0; i < 200; i++) {
        const now = await look(page);
        if (seen.at(-1) !== now.id) seen.push(now.id);
        expect.soft(now.onScreen, `${now.id} is highlighted, so it is on screen`).toBe(true);
        expect.soft(now.sideways, "no sideways page scrolling").toBe(0);
        if (step > 0 ? now.end : now.top) break;
        await page.mouse.wheel(0, step);
        await page.waitForTimeout(35);
    }
    await settle(page);
    expect.soft((await look(page)).tabVisible, "the highlighted tab is visible in its row").toBe(true);
    return seen;
}
const jump = async (page: Page, where: "top" | "end") => {
    await page.evaluate((w) => window.scrollTo(0, w === "end" ? document.documentElement.scrollHeight : 0), where);
    await settle(page);
    return look(page);
};

for (const [width, height] of [[320, 568], [375, 667], [390, 844], [768, 1024], [1440, 900]]) {
    test.describe(`J43 highlighted category at ${width} px`, () => {
        test.use({ viewport: { width, height }, hasTouch: width < 1024, isMobile: width < 768, storageState: { cookies: [], origins: [] } });

        test("follows the page to both ends", async ({ page }) => {
            await page.goto(guestMenuPath);
            await expect(page.locator("[data-cat-id]").first()).toBeAttached();
            const ids = await page.locator(all).evaluateAll((tabs) => tabs.map((t) => (t as HTMLElement).dataset.catTab!));
            expect(ids.length).toBeGreaterThan(3);
            const last = ids.at(-1)!;
            await page.mouse.move(width / 2, height / 2);

            expect.soft(await scrollThrough(page, 40), "down: every category once, in order").toEqual(ids);
            expect.soft(await scrollThrough(page, -40), "up: the same, backwards").toEqual([...ids].reverse());
            expect.soft(await jump(page, "end"), "a jump to the end").toMatchObject({ id: last, tabVisible: true });
            expect.soft(await jump(page, "top"), "a jump to the top").toMatchObject({ id: "ALL", tabVisible: true });

            // a tapped tab stays, then the page takes over again
            const beforeLast = ids.at(-2)!;
            await page.locator(`[data-cat-tab="${beforeLast}"]`).click();
            await page.waitForTimeout(1300);
            expect.soft((await look(page)).id, "the tapped tab stays highlighted").toBe(beforeLast);
            await page.mouse.wheel(0, -200); // on a tall screen the tapped category already rests at the end of the page
            await settle(page);
            expect.soft((await jump(page, "end")).id, "then the end of the page").toBe(last);

            // fewer dishes: with an allergen excluded, and with a search
            await jump(page, "top");
            await page.getByRole("group", { name: "Dietary filters" }).getByRole("button", { name: "gluten" }).click();
            const filtered = await page.locator(all).evaluateAll((tabs) => tabs.map((t) => (t as HTMLElement).dataset.catTab!));
            expect.soft((await jump(page, "end")).id, "filtered: the last category at the end").toBe((await look(page)).top ? "ALL" : filtered.at(-1));
            expect.soft((await jump(page, "top")).id, "filtered: All at the top").toBe("ALL");
        });
    });
}
