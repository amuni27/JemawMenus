import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { OWNER_EMAIL, guestMenuPath, ownerPassword, uniqueName } from "./support/owner";

// AGF-S2-37 J36: a guest's menu opens at the top of the page, with the restaurant's information in view, on a phone and
// on a desktop; choosing another menu still scrolls to the start of that menu's list. Real backend, no stubs. The owner
// adds a second published menu for the journey and deletes it at the end.

const SEEDED = { menu: "All-Day Menu", dish: "Chechebsa" };
const second = { menu: uniqueName("Evening"), dish: uniqueName("Awaze Tibs") };
let menuId = "";

async function ownerHeaders(request: APIRequestContext) {
    const login = await request.post("/api/auth/login", { data: { email: OWNER_EMAIL, password: ownerPassword() } });
    expect(login.status()).toBe(200);
    return { Authorization: `Bearer ${(await login.json()).token as string}` };
}

/** Remembers the furthest the page has ever scrolled, so a scroll that happens and is undone is still seen. */
async function watchScroll(page: Page) {
    await page.addInitScript(() => {
        const w = window as unknown as { furthestScroll: number };
        w.furthestScroll = 0;
        window.addEventListener("scroll", () => { w.furthestScroll = Math.max(w.furthestScroll, window.scrollY); });
    });
}
const furthestScroll = (page: Page) => page.evaluate(() => (window as unknown as { furthestScroll: number }).furthestScroll);
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
const information = (page: Page) => page.getByRole("region", { name: "Restaurant information" });
const dish = (page: Page, name: string) => page.getByRole("main").getByRole("heading", { level: 3, name }).first();

/** The menu shown first depends on the time of day, so the journey switches to whichever menu isn't shown. */
async function shownMenu(page: Page) {
    const picker = page.getByRole("button", { name: "Select menu category" });
    await expect(picker).toContainText(new RegExp(`${SEEDED.menu}|${second.menu}`));
    return (await picker.textContent())!.includes(second.menu) ? { shown: second, other: SEEDED } : { shown: SEEDED, other: second };
}

test.beforeAll(async ({ request }) => {
    const headers = await ownerHeaders(request);
    const types = (await (await request.get("/api/menus/type/all", { headers })).json()) as { id: string; name: string }[];
    const created = await request.post("/api/menus", { headers, data: { name: second.menu, menuTypeId: types.find((t) => t.name === "Dinner")!.id, isActive: true } });
    expect(created.status()).toBe(201);
    menuId = (await created.json()).id;
    const category = await request.post(`/api/menus/${menuId}/categories`, { headers, data: { name: "Grill" } });
    const categoryId = (await category.json()).id;
    // enough dishes for the page to be longer than either screen
    for (let i = 0; i < 12; i++) {
        const item = await request.post(`/api/menus/${menuId}/items`, { headers, data: { name: i === 0 ? second.dish : `Grill dish ${i}`, price: 300, categoryId, ingredients: ["beef"] } });
        expect(item.status()).toBe(201);
    }
    expect((await request.patch(`/api/menus/${menuId}`, { headers, data: { visibility: "PUBLIC" } })).status()).toBe(200);
});

test.afterAll(async ({ request }) => {
    if (menuId) await request.delete(`/api/menus/${menuId}`, { headers: await ownerHeaders(request) });
});

for (const screen of [
    { name: "phone (375 px)", use: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } },
    { name: "desktop (1280 px)", use: { viewport: { width: 1280, height: 800 } } },
]) {
    test.describe(`J36 guest menu opens at the top on a ${screen.name}`, () => {
        test.use({ ...screen.use, storageState: { cookies: [], origins: [] } });

        test("opening keeps the restaurant information in view; choosing another menu scrolls to its list", async ({ page }) => {
            await watchScroll(page);
            await page.goto(guestMenuPath);
            const { shown, other } = await shownMenu(page);
            await expect(dish(page, shown.dish)).toBeAttached();
            await page.waitForTimeout(1500); // longer than a smooth scroll takes
            expect(await furthestScroll(page), "the page never scrolls by itself").toBe(0);
            await expect(information(page)).toBeInViewport({ ratio: 1 });

            await page.getByRole("button", { name: "Select menu category" }).click();
            await page.getByRole("button", { name: new RegExp(`^${other.menu}`) }).click();
            await expect(dish(page, other.dish)).toBeInViewport();
            await expect.poll(() => scrollY(page), "the list start is scrolled to").toBeGreaterThan(0);
            // Out of the guest's sight: above the category bar (on a desktop, behind the sticky header; AGF-S2-38)
            const bar = page.locator("[data-cat-tab]").first().locator("xpath=../..");
            await expect.poll(async () => {
                const info = (await information(page).boundingBox())!;
                return info.y + info.height - (await bar.boundingBox())!.y;
            }, "the restaurant information is above the list").toBeLessThanOrEqual(0);
        });
    });
}
