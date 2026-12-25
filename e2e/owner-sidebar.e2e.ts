import { expect, test, type Locator, type Page } from "@playwright/test";
import { settledAxe } from "./support/axe";
import { AUTH_FILE, BUSINESS_ID, OWNER_EMAIL } from "./support/owner";

// AGF-S2-49 J47: the owner's sidebar stays in place while the page scrolls, and scrolls alone only when it is taller than the
// window. AGF-S2-55: the approved design, with Settings opening the Account page. Browser zoom of 200% halves the window: 1920 × 1080 becomes 960 × 540, 1440 × 900 becomes 720 × 450 (phone layout).

const MENU_EDITOR = "/menus/00000000-0000-4000-8000-0000000000e1";
const PAGES = [["Dashboard", ""], ["Menus", "/menus"], ["Menu editor", MENU_EDITOR], ["QR Code", "/qrcode"], ["Specials", "/specials"], ["Account", "/account"]];
const DESKTOP = [[1920, 1080], [1440, 900], [1280, 720], [960, 540], [1280, 400], [1280, 260]];

const sidebar = (page: Page) => page.locator("#owner-menu");
const accountCard = (page: Page) => sidebar(page).getByRole("button", { name: OWNER_EMAIL });
const state = (page: Page) => sidebar(page).evaluate((a) => {
    const { top, left, width, height } = a.getBoundingClientRect();
    // What the content needs, whatever links the owner has ("Subscription & Plans" and "Ads" come and go)
    const parts = Array.from(a.children).reduce((sum, e) => sum + e.getBoundingClientRect().height, 0);
    const needs = parts + parseFloat(getComputedStyle(a).paddingTop) + parseFloat(getComputedStyle(a).paddingBottom);
    return { top, left, width, height, scrolled: a.scrollTop, fits: needs <= height, scrolls: a.scrollHeight > a.clientHeight, page: window.scrollY };
});
/** Fully inside the window and not covered by anything. */
const reachable = (control: Locator) => control.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= window.innerHeight && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
});
async function open(page: Page, path: string) {
    await page.goto(`/${BUSINESS_ID}/admin${path}`);
    await expect(sidebar(page)).toBeAttached();
    await page.waitForLoadState("networkidle");
}

test.describe("J47 owner sidebar", () => {
    test.use({ storageState: AUTH_FILE });

    for (const [name, path] of PAGES) {
        test(`${name}: scrolling the page doesn't move the sidebar`, async ({ page }) => {
            await open(page, path);
            await page.locator("main").first().evaluate((main) => { main.style.paddingBottom = "2000px"; }); // as with a long list
            for (const [width, height] of DESKTOP) {
                const at = `at ${width} × ${height}`;
                await page.setViewportSize({ width, height });
                await page.evaluate(() => window.scrollTo(0, 0));
                expect(await state(page), at).toMatchObject({ top: 0, left: 0, width: 256, height, page: 0 });
                await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
                await expect.poll(async () => (await state(page)).page, at).toBeGreaterThan(1000);
                const end = await state(page);
                expect(end, at).toMatchObject({ top: 0, left: 0, width: 256, height, scrolled: 0 });
                if (height >= 720) expect(end.fits, `everything fits ${at}`).toBe(true);
                expect(end.scrolls, `scrolls only when needed ${at}`).toBe(!end.fits);
                await sidebar(page).evaluate((a) => a.scrollTo(0, a.scrollHeight));
                expect(await reachable(accountCard(page)), `account card ${at}`).toBe(true);
                await sidebar(page).evaluate((a) => a.scrollTo(0, 0));
                expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `sideways ${at}`).toBeLessThanOrEqual(0);
                await expect(sidebar(page).getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", `/${BUSINESS_ID}/admin`);
            }
        });
    }

    test("a short window: the sidebar and the page scroll separately, and everything can be reached", async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 260 });
        await open(page, MENU_EDITOR);
        await page.mouse.move(100, 200);
        await page.mouse.wheel(0, 50);
        await expect.poll(async () => (await state(page)).scrolled).toBe(50);
        expect(await state(page)).toMatchObject({ top: 0, page: 0 });
        await page.mouse.move(800, 200);
        await page.mouse.wheel(0, 300);
        await expect.poll(async () => (await state(page)).page).toBe(300);
        expect(await state(page)).toMatchObject({ top: 0, scrolled: 50 });
        await accountCard(page).click();
        expect(await reachable(page.getByRole("button", { name: "Sign out" }))).toBe(true);
        await page.keyboard.press("Escape");

        const result = await (await settledAxe(page)).include("aside:has(a[aria-current])").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    });

    test("by keyboard every sidebar control comes into view, in the same order, with the current page marked", async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 260 });
        await open(page, "/menus");
        await expect(sidebar(page).locator("[aria-current=page]")).toHaveText("Menus");
        const links = await sidebar(page).getByRole("link").allInnerTexts();
        expect(links.slice(0, 4)).toEqual(["Dashboard", "Menus", "QR Code", "Specials"]);
        expect(links.at(-1)).toBe("Settings");
        const controls = [...links, OWNER_EMAIL];
        for (const name of controls) {
            await page.keyboard.press("Tab");
            const focused = page.locator(":focus");
            await expect(focused).toContainText(name);
            await expect.poll(() => reachable(focused), name).toBe(true);
        }
        await sidebar(page).getByRole("link", { name: "Specials" }).press("Enter");
        await expect(page).toHaveURL(/\/admin\/specials$/);
        await expect(sidebar(page).locator("[aria-current=page]")).toHaveText("Specials");
    });

    test("a sideways scroll never puts the sidebar over the page", async ({ page }) => {
        await page.setViewportSize({ width: 768, height: 1024 });
        await open(page, MENU_EDITOR);
        await page.evaluate(() => window.scrollTo(500, 500));
        const edges = await page.evaluate(() => [document.querySelector("aside")!.getBoundingClientRect().right, document.querySelector("main")!.getBoundingClientRect().left]);
        expect(edges[0]).toBeLessThanOrEqual(edges[1]);
    });

    for (const [width, height] of [[390, 844], [320, 640], [720, 450]]) {
        test(`the phone menu opens, reaches everything and closes at ${width} × ${height}`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page, "/menus");
            const right = () => sidebar(page).evaluate((a) => a.getBoundingClientRect().right);
            const menuButton = page.getByRole("button", { name: "Open menu" });
            await expect(sidebar(page)).toBeHidden(); // closed: out of the keyboard's reach too
            await menuButton.click();
            await expect.poll(right).toBe(Math.min(288, width - 56));
            await expect(page.getByRole("button", { name: "Close menu" })).toBeFocused();
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
            const result = await (await settledAxe(page)).include("aside:has(a[aria-current])").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
            expect(result.violations.map((v) => v.id)).toEqual([]);
            await page.mouse.move(100, 200);
            await page.mouse.wheel(0, 400);
            await expect.poll(() => reachable(accountCard(page))).toBe(true);
            expect(await reachable(sidebar(page).getByRole("link", { name: "Settings" }))).toBe(true);
            await page.mouse.click(width - 20, 200);
            await expect(sidebar(page)).toBeHidden();
            await expect(menuButton).toBeFocused();
            await menuButton.click();
            await page.getByRole("button", { name: "Close menu" }).click();
            await expect(sidebar(page)).toBeHidden();
            await menuButton.click();
            await sidebar(page).getByRole("link", { name: "Specials" }).click();
            await expect(page).toHaveURL(/\/admin\/specials$/);
            await expect(sidebar(page)).toBeHidden();
        });
    }

    test("Settings opens the Account page; the pages show their titles without Venue", async ({ page }) => {
        await open(page, "");
        await sidebar(page).getByRole("link", { name: "Settings" }).click();
        await expect(page).toHaveURL(/\/admin\/account$/);
        await expect(sidebar(page).locator("[aria-current=page]")).toHaveText("Settings");
        for (const [title, path] of [["Account & Settings", "/account"], ["Dashboard", ""], ["Menus", "/menus"], ["QR Code", "/qrcode"], ["Specials", "/specials"]]) {
            await open(page, path);
            await expect(page.getByRole("heading", { level: 2, name: title, exact: true })).toBeVisible();
            await expect(page.locator("main").getByText(/^Venue/)).toHaveCount(0);
        }
        await open(page, MENU_EDITOR);
        await expect(page.locator("main nav").getByRole("link", { name: "Menus" })).toBeVisible(); // leads back to the list: stays
    });
});
