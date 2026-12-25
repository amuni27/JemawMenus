import { gzipSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { AUTH_FILE, BUSINESS_ID, guestMenuPath, guestPage } from "./support/owner";

// AGF-S2-40 J39: guests download only the guest code, and every other page still opens from its own address and after a
// reload. Real backend, no stubs (slow and failed page files are covered by src/app/__tests__/pageLoading.test.tsx).

const DISH = "Doro Wat"; // seeded, available
const WIDTHS = [320, 375, 768, 1024, 1440];

/** Script files requested by the page from now on. */
function scripts(page: Page): Set<string> {
    const files = new Set<string>();
    page.on("request", (r) => { if (/\/assets\/.*\.js$/.test(new URL(r.url()).pathname)) files.add(new URL(r.url()).pathname); });
    return files;
}

async function expectOpened(page: Page, path: string) {
    await expect(page.locator("main").getByRole("heading").first(), path).toBeVisible();
    await expect(page.getByText("Loading…", { exact: true }), path).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /Something went wrong|We can't find/ }), path).toHaveCount(0);
}

test.describe("J39 page loading", () => {
    test("guests get the menu and dish links from one script file, without sideways scrolling, at every width", async ({ browser }) => {
        for (const width of WIDTHS) {
            const page = await guestPage(browser);
            await page.setViewportSize({ width, height: 800 });
            const loaded = scripts(page);
            await page.goto(guestMenuPath);
            const dish = page.getByRole("link", { name: DISH }).first();
            await expect(dish).toBeVisible();
            const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
            expect(await overflow(), `menu at ${width}px`).toBeLessThanOrEqual(1);

            const link = await dish.getAttribute("href");
            await page.goto(link!); // the dish's own address, as from a shared link
            await expect(page.getByRole("heading", { level: 1, name: DISH })).toBeVisible();
            expect(await overflow(), `dish at ${width}px`).toBeLessThanOrEqual(1);
            await page.reload();
            await expect(page.getByRole("heading", { level: 1, name: DISH })).toBeVisible();
            expect(loaded.size, `scripts at ${width}px: ${[...loaded].join(", ")}`).toBe(1);
            await page.context().close();
        }
    });

    test("the guest menu's code and styles stay within 135 KB compressed", async ({ browser }) => {
        const page = await guestPage(browser);
        const files: Promise<[string, number]>[] = [];
        page.on("response", (r) => {
            const path = new URL(r.url()).pathname;
            if (/\/assets\/.*\.(js|css)$/.test(path)) files.push(r.body().then((body) => [path, gzipSync(body).length]));
        });
        await page.goto(guestMenuPath);
        await expect(page.getByRole("link", { name: DISH }).first()).toBeVisible();
        const sizes = await Promise.all(files);
        expect(sizes.some(([path]) => path.endsWith(".js")) && sizes.some(([path]) => path.endsWith(".css")), "both were measured").toBe(true);
        expect(sizes.reduce((sum, [, size]) => sum + size, 0), JSON.stringify(sizes)).toBeLessThanOrEqual(135_000);
        await page.context().close();
    });

    test("public pages open from their own address", async ({ browser }) => {
        const page = await guestPage(browser);
        for (const path of ["/", "/auth/login", "/auth/register", "/auth/forgot-password", "/super-admin/login"]) {
            await page.goto(path);
            await expect(page.getByRole("heading").first(), path).toBeVisible();
            await expect(page.getByRole("heading", { name: /Something went wrong|We can't find/ }), path).toHaveCount(0);
        }
    });

    test.describe("owner", () => {
        test.use({ storageState: AUTH_FILE });

        test("owner pages open from their own address and after a reload", async ({ page }) => {
            for (const path of ["", "/menus", "/menus/new", "/qrcode", "/specials", "/account", "/plans"]) {
                const url = `/${BUSINESS_ID}/admin${path}`;
                await page.goto(url);
                await expectOpened(page, url);
                await page.reload();
                await expectOpened(page, `${url} after reload`);
                expect(new URL(page.url()).pathname).toBe(url);
            }
        });
    });

    test("Super Admin pages open from their own address after signing in", async ({ page }) => {
        const email = process.env.E2E_ADMIN_EMAIL, password = process.env.E2E_ADMIN_PASSWORD;
        if (!email || !password) throw new Error("E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD are not set (playwright.config.ts generates them)");
        await page.goto("/super-admin/login");
        await page.getByLabel("Email").fill(email);
        await page.getByLabel("Password").fill(password);
        await page.getByRole("button", { name: "Sign in" }).click();
        await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
        for (const path of ["", "/monetization", "/subscriptions", "/plan-requests", "/prices", "/exceptions", "/ads", "/restaurant-ads", "/publishing-gate", "/audit"]) {
            await page.goto(`/super-admin${path}`);
            await expectOpened(page, `/super-admin${path}`);
        }
    });
});
