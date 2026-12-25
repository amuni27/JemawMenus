import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { OWNER_EMAIL, guestMenuPath, ownerPassword, uniqueName } from "./support/owner";

// AGF-S2-38 J37: on a phone, a tablet and a desktop, every category tab shows its category's title below the category bar
// and stays highlighted (also a short last category, which can't reach the top); scrolling by hand moves the highlight
// again; and choosing another menu shows the start of its list. Real backend, no stubs. The owner adds a second published
// menu for the journey and deletes it at the end.

const SEEDED = "All-Day Menu";
const second = uniqueName("Tabs");
let menuId = "";

async function ownerHeaders(request: APIRequestContext) {
    const login = await request.post("/api/auth/login", { data: { email: OWNER_EMAIL, password: ownerPassword() } });
    expect(login.status()).toBe(200);
    return { Authorization: `Bearer ${(await login.json()).token as string}` };
}

/** Where things are on screen, in pixels from the top. */
const layout = (page: Page, categoryId?: string) => page.evaluate((id) => {
    const bar = document.querySelector("[data-cat-tab]")!.parentElement!.parentElement!.getBoundingClientRect();
    const title = document.querySelector(`[data-cat-id="${id}"] h2`)?.getBoundingClientRect();
    return {
        barBottom: bar.bottom,
        titleTop: title?.top ?? NaN,
        titleBottom: title?.bottom ?? NaN,
        listTop: document.querySelector("main")!.getBoundingClientRect().top,
        screen: window.innerHeight,
        atEnd: Math.abs(window.scrollY + window.innerHeight - document.documentElement.scrollHeight) < 3,
    };
}, categoryId);
const highlighted = (page: Page) => page.locator("[data-cat-tab][aria-current=true]").evaluateAll((tabs) => tabs.map((t) => t.getAttribute("data-cat-tab")));
const settle = (page: Page) => page.waitForTimeout(1500); // longer than a smooth scroll takes

/** Scrolls back up in steps, as a guest does. */
async function scrollUpByHand(page: Page) {
    await page.mouse.move(180, 400);
    for (let i = 0; i < 40 && (await page.evaluate(() => window.scrollY)) > 0; i++) {
        await page.mouse.wheel(0, -120);
        await page.waitForTimeout(60);
    }
}

async function choose(page: Page, menu: string) {
    await page.getByRole("button", { name: "Select menu category" }).click();
    await page.getByRole("button", { name: new RegExp(`^${menu}`) }).click();
    await settle(page);
}

test.beforeAll(async ({ request }) => {
    const headers = await ownerHeaders(request);
    const types = (await (await request.get("/api/menus/type/all", { headers })).json()) as { id: string; name: string }[];
    const created = await request.post("/api/menus", { headers, data: { name: second, menuTypeId: types.find((t) => t.name === "Dinner")!.id, isActive: true } });
    expect(created.status()).toBe(201);
    menuId = (await created.json()).id;
    for (const [name, dishes] of [["Starters", 6], ["Grill", 6], ["Tea", 1]] as const) { // a short last category
        const category = await request.post(`/api/menus/${menuId}/categories`, { headers, data: { name } });
        expect(category.status()).toBe(201);
        const categoryId = (await category.json()).id;
        for (let i = 1; i <= dishes; i++) {
            expect((await request.post(`/api/menus/${menuId}/items`, { headers, data: { categoryId, name: `${name} ${i}`, price: 200, ingredients: ["sample"] } })).status()).toBe(201);
        }
    }
    expect((await request.patch(`/api/menus/${menuId}`, { headers, data: { visibility: "PUBLIC" } })).status()).toBe(200);
});

test.afterAll(async ({ request }) => {
    if (menuId) await request.delete(`/api/menus/${menuId}`, { headers: await ownerHeaders(request) });
});

for (const screen of [
    { name: "phone (375 px)", use: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } },
    { name: "tablet (768 px)", use: { viewport: { width: 768, height: 1024 }, hasTouch: true } },
    { name: "desktop (1280 px)", use: { viewport: { width: 1280, height: 800 } } },
]) {
    test.describe(`J37 category tabs on a ${screen.name}`, () => {
        test.use({ ...screen.use, storageState: { cookies: [], origins: [] } });

        test("each tab shows its category and stays highlighted; choosing a menu shows the start of its list", async ({ page }) => {
            await page.goto(guestMenuPath);
            const picker = page.getByRole("button", { name: "Select menu category" });
            await expect(picker).toContainText(new RegExp(`${SEEDED}|${second}`));
            await settle(page);
            expect(await page.evaluate(() => window.scrollY), "the page opens at the top (AGF-S2-37)").toBe(0);

            const order = (await picker.textContent())!.includes(second) ? [SEEDED, second] : [second, SEEDED];
            for (const menu of order) {
                await choose(page, menu);
                const start = await layout(page);
                expect.soft(Math.abs(start.listTop - start.barBottom), `${menu}: the list starts at the category bar`).toBeLessThanOrEqual(2);

                const tabs = page.locator('[data-cat-tab]:not([data-cat-tab="ALL"])');
                const count = await tabs.count();
                async function tapAndCheck(i: number, when = "") {
                    const id = (await tabs.nth(i).getAttribute("data-cat-tab"))!;
                    const label = `${menu} / ${await tabs.nth(i).textContent()}${when}`;
                    await tabs.nth(i).click();
                    await settle(page);
                    const at = await layout(page, id);
                    expect.soft(at.titleTop, `${label}: the title is below the bar`).toBeGreaterThanOrEqual(at.barBottom);
                    expect.soft(at.titleBottom, `${label}: the title is on screen`).toBeLessThanOrEqual(at.screen);
                    if (!at.atEnd) expect.soft(at.titleTop - at.barBottom, `${label}: the title is right below the bar`).toBeLessThanOrEqual(40);
                    expect.soft(await highlighted(page), `${label}: its tab is highlighted`).toEqual([id]);
                    return id;
                }
                for (let i = 0; i < count; i++) await tapAndCheck(i);

                const last = await tabs.nth(count - 1).getAttribute("data-cat-tab");
                await scrollUpByHand(page);
                expect.soft(await highlighted(page), `${menu}: scrolling by hand moves the highlight`).not.toEqual([last]);
                await tapAndCheck(count - 1, " from the start of the list"); // the page ends before a short last category reaches the bar
                await page.locator('[data-cat-tab="ALL"]').click();
                await settle(page);
                expect.soft(await highlighted(page)).toEqual(["ALL"]);
            }
        });
    });
}
