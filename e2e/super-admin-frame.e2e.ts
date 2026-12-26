import { expect, test, type Locator, type Page } from "@playwright/test";
import { settledAxe } from "./support/axe";

// AGF-S2-50 J48: the Super Admin portal's frame and sign-in page. The sidebar stays in place while the page scrolls and scrolls
// alone only in a short window; below 1024 px it is a menu; nothing in the frame makes the page scroll sideways.

const PAGES = [["Overview", ""], ["Subscriptions", "/subscriptions"], ["Plan requests", "/plan-requests"], ["Monetization", "/monetization"], ["Prices", "/prices"],
    ["Exceptions", "/exceptions"], ["Agafari ads", "/ads"], ["Restaurant ads", "/restaurant-ads"], ["Publishing gate", "/publishing-gate"], ["Menu colors", "/menu-colors"], ["Audit log", "/audit"]];
const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const sidebar = (page: Page) => page.locator("aside");
const menuButton = (page: Page) => page.getByRole("button", { name: "Open menu" });
const place = (page: Page) => sidebar(page).evaluate((a) => {
    const { top, left, width, height } = a.getBoundingClientRect();
    return { top, left, width, height, scrolled: a.scrollTop, scrolls: a.scrollHeight > a.clientHeight, page: Math.round(window.scrollY) };
});
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** Fully inside the window and not covered by anything. */
const reachable = (control: Locator) => control.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
});
async function violations(page: Page, part?: string) {
    const axe = (await settledAxe(page)).withTags(RULES);
    return (await (part ? axe.include(part) : axe).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}
function credentials() {
    const email = process.env.E2E_ADMIN_EMAIL, password = process.env.E2E_ADMIN_PASSWORD;
    if (!email || !password) throw new Error("E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD are not set (playwright.config.ts generates them)");
    return { email, password };
}
/** One sign-in for the whole file (sign-ins are limited); each test starts with a copy of that session. */
let token = "";
async function open(page: Page, path = "") {
    if (!token) {
        const { email, password } = credentials();
        await page.goto("/super-admin/login");
        await page.getByLabel("Email").fill(email);
        await page.getByLabel("Password").fill(password);
        await page.getByRole("button", { name: "Sign in" }).click();
        await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
        token = (await page.evaluate(() => localStorage.getItem("adminToken")))!;
    }
    await page.addInitScript((t) => localStorage.setItem("adminToken", t), token);
    await page.goto(`/super-admin${path}`);
    await expect(sidebar(page)).toBeAttached();
    await page.waitForLoadState("networkidle");
}
const lengthen = (page: Page) => page.locator("main").evaluate((main) => { main.style.paddingBottom = "2000px"; }); // as with a long list

test.describe("J48 Super Admin frame", () => {
    test("every link opens its page and is marked as the current one", async ({ page }) => {
        await open(page);
        for (const [name, path] of PAGES) {
            await sidebar(page).getByRole("link", { name, exact: true }).click();
            await expect(page).toHaveURL(new RegExp(`/super-admin${path}$`));
            await expect(sidebar(page).locator("[aria-current=page]")).toHaveCount(1);
            await expect(sidebar(page).locator("[aria-current=page]")).toHaveText(name);
            await expect(page.getByRole("main").getByRole("heading").first()).toBeVisible();
        }
    });

    test("scrolling the page doesn't move the sidebar", async ({ page }) => {
        await open(page, "/audit");
        await lengthen(page);
        for (const [width, height] of [[1920, 1080], [1440, 900], [1440, 861], [1280, 720], [1024, 768], [1280, 400]]) {
            const at = `at ${width} × ${height}`;
            await page.setViewportSize({ width, height });
            await page.evaluate(() => window.scrollTo(0, 800));
            await expect.poll(async () => (await place(page)).page, at).toBe(800);
            const now = await place(page);
            expect(now, at).toMatchObject({ top: 0, left: 0, width: 256, height, scrolled: 0 });
            expect(now.scrolls, `scrolls only when needed ${at}`).toBe(height < 720);
            if (height >= 720) expect(await reachable(page.getByRole("button", { name: "Sign out" })), `Sign out ${at}`).toBe(true);
            await expect(menuButton(page)).toBeHidden();
        }
    });

    test("a short window: the sidebar and the page scroll separately", async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 400 });
        await open(page, "/audit");
        await lengthen(page);
        await page.mouse.move(100, 200);
        await page.mouse.wheel(0, 60);
        await expect.poll(async () => (await place(page)).scrolled).toBe(60);
        expect((await place(page)).page).toBe(0);
        await page.mouse.move(800, 200);
        await page.mouse.wheel(0, 300);
        await expect.poll(async () => (await place(page)).page).toBe(300);
        expect(await place(page)).toMatchObject({ top: 0, scrolled: 60 });
    });

    test("a page chosen after scrolling down starts at its top", async ({ page }) => {
        await open(page, "/audit");
        await lengthen(page);
        await page.evaluate(() => window.scrollTo(0, 800));
        await sidebar(page).getByRole("link", { name: "Prices" }).click();
        await expect(page).toHaveURL(/\/super-admin\/prices$/);
        expect((await place(page)).page).toBe(0);
    });

    test("by keyboard every sidebar control comes into view, in order, with a visible outline", async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 400 });
        await open(page);
        for (const name of [...PAGES.map(([n]) => n), "Sign out"]) {
            await page.keyboard.press("Tab");
            const focused = page.locator(":focus");
            await expect(focused).toContainText(name);
            await expect.poll(() => reachable(focused), name).toBe(true);
            expect(await focused.evaluate((e) => [getComputedStyle(e).outlineStyle, getComputedStyle(e).outlineWidth]), name).toEqual(["solid", "2px"]);
        }
    });

    for (const [width, height] of [[1023, 700], [768, 1024], [390, 844], [320, 640]]) {
        test(`the menu opens, reaches everything and closes at ${width} × ${height}`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page);
            const closed = async () => {
                await expect(sidebar(page)).toBeHidden();
                await expect(menuButton(page)).toBeFocused();
            };
            await expect(sidebar(page)).toBeHidden();
            await menuButton(page).click();
            await expect(page.getByRole("button", { name: "Close menu" })).toBeFocused();
            await expect.poll(() => sidebar(page).evaluate((a) => a.getBoundingClientRect().left)).toBe(0);
            expect(await violations(page)).toEqual([]);
            const controls = await sidebar(page).locator("a, button").all();
            for (const control of controls) {
                await control.scrollIntoViewIfNeeded();
                expect(await reachable(control), await control.innerText()).toBe(true);
                expect((await control.boundingBox())!.height, await control.innerText()).toBeGreaterThanOrEqual(44);
            }
            await page.keyboard.press("Escape");
            await closed();
            await menuButton(page).click();
            await page.getByRole("button", { name: "Close menu" }).click();
            await closed();
            await menuButton(page).click();
            await page.mouse.click(width - 10, height / 2);
            await closed();
            await menuButton(page).click();
            await sidebar(page).getByRole("link", { name: "Prices" }).click();
            await expect(page).toHaveURL(/\/super-admin\/prices$/);
            await expect(sidebar(page)).toBeHidden();
            await expect(page.getByRole("main")).toBeFocused();
        });
    }

    test("a window made wider with the menu open shows the page and sidebar normally", async ({ page }) => {
        await page.setViewportSize({ width: 800, height: 800 });
        await open(page);
        await menuButton(page).click();
        await page.setViewportSize({ width: 1280, height: 800 });
        await expect(sidebar(page)).toBeVisible();
        await expect(page.locator("[inert]")).toHaveCount(0);
        await page.setViewportSize({ width: 800, height: 800 });
        await expect(sidebar(page)).toBeHidden();
    });

    test("the frame causes no sideways scrolling and passes the accessibility check", async ({ page }) => {
        await open(page);
        for (const width of [1440, 1280, 1024, 1023, 768, 390, 320]) {
            await page.setViewportSize({ width, height: 900 });
            expect(await sideways(page), `at ${width}`).toBeLessThanOrEqual(0);
            expect(await violations(page), `at ${width}`).toEqual([]);
        }
    });

    test("the sign-in page fits every width, works by keyboard and passes the accessibility check", async ({ page }) => {
        await page.goto("/super-admin/login");
        await expect(page.getByRole("heading", { level: 1, name: "Super Admin sign-in" })).toBeVisible();
        for (const width of [1440, 1241, 1100, 1024, 768, 701, 390, 320]) {
            await page.setViewportSize({ width, height: 900 });
            expect(await sideways(page), `at ${width}`).toBeLessThanOrEqual(0);
            expect(await violations(page), `at ${width}`).toEqual([]);
        }
        for (const name of ["Agafari, home page", "Back to home", "Email", "Password", "Show password", "Sign in"]) {
            await page.keyboard.press("Tab");
            await expect(page.locator(":focus")).toHaveAccessibleName(name);
        }
        await expect(page.getByText(/forgot|create an account/i)).toHaveCount(0);
        await page.getByLabel("Email").fill("nobody@admin.agafari.test");
        await page.getByLabel("Password").fill("not-the-password");
        await page.getByRole("button", { name: "Sign in" }).click();
        await expect(page.getByRole("alert")).toBeVisible();
        await expect(page).toHaveURL(/\/super-admin\/login$/);
        expect(await violations(page)).toEqual([]);
    });
});
