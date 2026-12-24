import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { OWNER_EMAIL, guestMenuPath, ownerPassword } from "./support/owner";
import { settledAxe } from "./support/axe";

// AGF J40: with a Chef's Pick on special, the guest menu is never wider than the screen, while the Chef's Picks and
// Specials rows still scroll sideways on a phone. The menu picker and the waiter list open fully on screen, and
// category tabs and offers still work. Real backend, no stubs. The specials are deleted at the end.
//
// Widths are compared with the emulated screen, not window.innerWidth: on a phone, innerWidth grows with a page that is
// too wide, so comparing with it can't fail.

const PICK = "Doro Wat"; // a seeded Chef's Pick, second in its row
const OTHER = "Ful Medames"; // not a Chef's Pick: makes the Specials row scroll too
const OFFER_CATEGORY = "Drinks"; // includes the last Chef's Pick
const created: string[] = [];

type Dish = { id: string; name: string; price: number };
type MenuNode = { id?: string; name?: string; price?: number; items?: unknown };

async function ownerHeaders(request: APIRequestContext) {
    const login = await request.post("/api/auth/login", { data: { email: OWNER_EMAIL, password: ownerPassword() } });
    expect(login.status()).toBe(200);
    return { Authorization: `Bearer ${(await login.json()).token as string}` };
}

/** Every named thing in the public menu that matches, wherever it is nested. */
function findAll(node: unknown, matches: (n: MenuNode) => boolean): MenuNode[] {
    if (node === null || typeof node !== "object") return [];
    const here = !Array.isArray(node) && matches(node) ? [node as MenuNode] : [];
    return [...here, ...Object.values(node).flatMap((child) => findAll(child, matches))];
}

async function publicMenu(request: APIRequestContext): Promise<unknown> {
    const response = await request.get(`/venue${guestMenuPath}`);
    expect(response.status()).toBe(200);
    return response.json();
}

async function create(request: APIRequestContext, path: string, data: object) {
    const response = await request.post(path, { headers: await ownerHeaders(request), data });
    expect(response.status(), `POST ${path}`).toBe(201);
    created.push(`${path}/${(await response.json()).id}`);
}

async function dishSpecial(request: APIRequestContext, name: string) {
    const dish = findAll(await publicMenu(request), (n) => n.name === name && n.price !== undefined)[0] as Dish;
    await create(request, "/api/specials", { menuItemId: dish.id, specialPrice: dish.price - 50 });
}

const pageWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);
const row = (page: Page, section: string) => page.getByRole("region", { name: section }).locator("ul").last();

async function expectOnScreen(target: Locator, screen: { width: number; height: number }, what: string) {
    await expect(async () => { // sheets slide in
        const box = (await target.boundingBox())!;
        expect(box.x, `${what}: left edge`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${what}: right edge`).toBeLessThanOrEqual(screen.width);
        expect(box.y, `${what}: top edge`).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, `${what}: bottom edge`).toBeLessThanOrEqual(screen.height);
    }).toPass({ timeout: 3_000 });
}

async function openMenu(page: Page) {
    await page.goto(guestMenuPath);
    await expect(page.getByRole("region", { name: "Chef's picks" }).getByRole("article").filter({ hasText: PICK }).locator("s")).toBeAttached();
}

const phone = (width: number) => ({ viewport: { width, height: 812 }, isMobile: true, hasTouch: true });

test.afterAll(async ({ request }) => {
    const headers = await ownerHeaders(request);
    for (const path of created.splice(0)) expect((await request.delete(path, { headers })).ok(), `DELETE ${path}`).toBe(true);
});

test.describe("J40 guest menu width, one Chef's Pick on special", () => {
    test.use({ ...phone(320), storageState: { cookies: [], origins: [] } });

    test.beforeAll(async ({ request }) => {
        if (created.length === 0) await dishSpecial(request, PICK);
    });

    test("the page fits a 320 px phone", async ({ page }) => {
        await openMenu(page);
        expect(await pageWidth(page)).toBe(320);
    });
});

test.describe("J40 guest menu width, several offers", () => {
    test.beforeAll(async ({ request }) => {
        if (created.length === 0) await dishSpecial(request, PICK); // still there unless a failed test restarted the worker
        await dishSpecial(request, OTHER);
        const category = findAll(await publicMenu(request), (n) => n.name === OFFER_CATEGORY && Array.isArray(n.items))[0];
        await create(request, "/api/category-specials", { categoryId: category.id, discountPercent: 10 });
    });

    for (const use of [
        phone(320),
        phone(375),
        { viewport: { width: 768, height: 1024 }, hasTouch: true },
        { viewport: { width: 1024, height: 768 } },
        { viewport: { width: 1440, height: 900 } },
    ]) {
        const screen = use.viewport;
        const isPhone = screen.width < 640; // from 640 px the rows are grids

        test.describe(`${screen.width} px`, () => {
            test.use({ ...use, storageState: { cookies: [], origins: [] } });

            test("the page fits the screen and the rows still scroll", async ({ page }) => {
                await openMenu(page);
                expect(await pageWidth(page)).toBe(screen.width);

                for (const section of ["Specials", "Chef's picks"]) {
                    const list = row(page, section);
                    const scrolls = () => list.evaluate((ul) => ul.scrollWidth > ul.clientWidth);
                    expect(await scrolls(), `${section}: the row scrolls`).toBe(isPhone);
                    await list.scrollIntoViewIfNeeded();
                    if (isPhone) {
                        const touch = await page.context().newCDPSession(page);
                        await expect(async () => { // finger-length swipes, one dish at a time
                            const y = (await list.boundingBox())!.y + 150;
                            await touch.send("Input.synthesizeScrollGesture", { x: 250, y, xDistance: -200, yDistance: 0, gestureSourceType: "touch" });
                            await expect(list.locator("li").last()).toBeInViewport({ ratio: 0.9, timeout: 500 });
                        }, `${section}: swiping reaches the last dish`).toPass({ timeout: 15_000 });
                        expect(await page.evaluate(() => window.scrollX + window.visualViewport!.offsetLeft), `${section}: the page itself stays put`).toBe(0);
                    }
                    await expect(list.getByRole("article").filter({ hasText: section === "Specials" ? OTHER : PICK }), section).toContainText("Special price");
                }
                expect(await pageWidth(page)).toBe(screen.width);

                const axe = await (await settledAxe(page)).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
                expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
            });

            test("the menu picker, waiter list, category tabs and offers work on screen", async ({ page }) => {
                await openMenu(page);
                await page.getByRole("button", { name: "Select menu category" }).click();
                const choice = page.locator("div.fixed").getByRole("button", { name: /All-Day Menu/ });
                await expectOnScreen(choice, screen, "menu picker choice");
                await choice.click();
                await expect(choice).toHaveCount(0);

                await page.getByRole("region", { name: "Chef's picks" }).getByRole("button", { name: `Add ${PICK}` }).click();
                await page.getByRole("button", { name: "View order" }).click();
                const list = page.getByRole("dialog", { name: "Waiter List" });
                await expect(list).toContainText(PICK);
                await expectOnScreen(list, screen, "waiter list");
                await list.getByRole("button", { name: "Close waiter list" }).click();
                await expect(list).toHaveCount(0);

                await page.locator("[data-cat-tab]", { hasText: "Mains" }).click();
                await expect(page.getByRole("heading", { level: 2, name: "Mains" })).toBeInViewport();
                await expect(page.locator("[data-cat-tab].bg-emerald-700")).toHaveText("Mains");

                await page.getByRole("region", { name: "Specials" }).getByRole("button", { name: `${OFFER_CATEGORY} · 10% off` }).click();
                await expect(page.getByRole("heading", { level: 2, name: OFFER_CATEGORY })).toBeInViewport();
                expect(await pageWidth(page)).toBe(screen.width);
            });
        });
    }
});
