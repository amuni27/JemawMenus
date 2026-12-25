import { expect, test, type Page } from "@playwright/test";
import { settledAxe } from "./support/axe";
import { guestMenuPath, guestPage } from "./support/owner";
import { randomSecret } from "./support/runEnv.mjs";

// AGF-S2-48 J46: login, registration and the password and email pages in the landing page's style, at every width, by keyboard
// and for assistive technology. Nothing is registered here; J11 and J38 register restaurants.

const WIDTHS = [320, 390, 768, 1024, 1440, 1920];
const LINK = "https://maps.app.goo.gl/AbC123xyz";
const h1 = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });

async function step1(page: Page) {
    const password = `${randomSecret(12)}Aa1!`;
    await page.goto("/auth/register");
    await page.getByLabel("Full Name *").fill("J46 Owner");
    await page.getByLabel("Email *").fill("j46@example.test");
    await page.getByLabel("Password *", { exact: true }).fill(password);
    await page.getByLabel("Confirm Password *").fill(password);
}
async function step2(page: Page) {
    await step1(page);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Business Name *").fill("J46 Cafe");
    await page.getByLabel("Business Phone *").fill("+251911223344");
    await page.getByLabel("Google Maps link *").fill(LINK);
}
async function step3(page: Page) {
    await step2(page);
    await page.getByRole("button", { name: "Continue" }).click();
    for (const day of ["Monday", "Saturday"]) {
        await page.getByRole("checkbox", { name: day }).check();
        await page.getByLabel(`${day} opening time`).fill("18:00");
        await page.getByLabel(`${day} closing time`).fill("02:00");
    }
}
const PAGES: [string, string, (page: Page) => Promise<unknown>][] = [
    ["login", "Welcome back.", (p) => p.goto("/auth/login")],
    ["step 1", "First, about you.", step1],
    ["step 2, Ethiopia", "Now, your restaurant.", step2],
    ["step 2, United States", "Now, your restaurant.", async (p) => { await step2(p); await p.getByLabel("Country *").selectOption("US"); await p.getByLabel("ZIP Code *").fill("123"); }],
    ["step 3", "When are you open?", step3],
    ["step 3, refused", "When are you open?", async (p) => { await step3(p); await p.getByLabel("Monday closing time").fill(""); await p.getByRole("button", { name: "Complete signup" }).click(); }],
    ["forgot password", "Reset your password", (p) => p.goto("/auth/forgot-password")],
    ["reset password", "Set a new password", (p) => p.goto("/auth/reset-password#token=j46")],
    ["reset link invalid", "Set a new password", (p) => p.goto("/auth/reset-password")],
    ["email link invalid", "Verify your email", (p) => p.goto("/auth/verify-email")],
];

test.describe("J46 login and registration design", () => {
    for (const [name, title, open] of PAGES) {
        test(`${name}: fits every width and has no accessibility problems`, async ({ browser }) => {
            const page = await guestPage(browser);
            await open(page);
            await expect(h1(page, title)).toBeVisible();
            for (const width of WIDTHS) {
                await page.setViewportSize({ width, height: 850 });
                expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `at ${width}px`).toBeLessThanOrEqual(0);
                const cut = await page.locator("header, main").evaluateAll((roots) => roots.flatMap((r) => Array.from(r.querySelectorAll("h1,p,a,label,button,input,select,li")))
                    .filter((e) => { const b = e.getBoundingClientRect(); return b.width > 1 && !e.closest("[aria-hidden=true]") && (b.left < 0 || b.right > window.innerWidth); }).map((e) => e.outerHTML.slice(0, 80)));
                expect(cut, `cut at ${width}px`).toEqual([]);
                if (width !== 390 && width !== 1440) continue;
                const result = await (await settledAxe(page)).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
                expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `at ${width}px`).toEqual([]);
            }
            await page.context().close();
        });
    }

    test("works by keyboard, and each new step's heading gets the focus", async ({ browser }) => {
        const page = await guestPage(browser);
        await step1(page);
        await page.getByLabel("Confirm Password *").focus();
        await page.keyboard.press("Tab"); // Show
        await page.keyboard.press("Enter");
        await expect(page.getByLabel("Confirm Password *")).toHaveAttribute("type", "text");
        await page.keyboard.press("Tab");
        await expect(page.getByRole("button", { name: "Continue" })).toBeFocused();
        expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle), "visible focus").not.toBe("none");
        await page.keyboard.press("Enter");
        await expect(h1(page, "Now, your restaurant.")).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(page.getByLabel("Country *")).toBeFocused();
        await page.getByRole("button", { name: "Back" }).focus();
        await page.keyboard.press("Enter");
        await expect(h1(page, "First, about you.")).toBeFocused();
        await page.context().close();
    });

    test("belongs to the same website: links both ways, and no request to other sites for flags", async ({ browser }) => {
        const page = await guestPage(browser);
        const hosts = new Set<string>();
        page.on("request", (r) => { if (!r.url().startsWith("data:")) hosts.add(new URL(r.url()).hostname); });
        await page.goto("/auth/register");
        await expect(h1(page, "First, about you.")).toBeVisible();
        await expect(page.locator(".PhoneInputCountryIcon img").first()).toBeVisible();
        expect([...hosts].filter((h) => !["localhost", "127.0.0.1", "fonts.googleapis.com", "fonts.gstatic.com"].includes(h))).toEqual([]);
        await page.getByRole("link", { name: "Log in" }).click();
        await expect(h1(page, "Welcome back.")).toBeVisible();
        await page.getByRole("link", { name: "Create an account" }).click();
        await expect(h1(page, "First, about you.")).toBeVisible();
        for (const name of ["Back to home", "Agafari, home page"]) {
            await page.goto("/auth/login");
            await page.getByRole("link", { name }).click();
            await expect(page).toHaveURL(/\/$/);
            await expect(h1(page, "A warm welcome")).toBeVisible();
        }
        await page.context().close();
    });

    test("guests scanning a QR code download nothing of these pages", async ({ browser }) => {
        const page = await guestPage(browser);
        const requests: string[] = [];
        page.on("request", (r) => requests.push(r.url()));
        const own = (url: string) => /\/assets\/(Auth|Login|landing)/i.test(url) || /Bodoni/.test(url);
        await page.goto("/auth/login");
        await expect(h1(page, "Welcome back.")).toBeVisible();
        expect(requests.filter(own).length, "their own files are recognized").toBeGreaterThanOrEqual(3);
        requests.length = 0;
        await page.goto(guestMenuPath);
        await expect(page.getByRole("link", { name: "Doro Wat" }).first()).toBeVisible();
        expect(requests.filter(own)).toEqual([]);
        await page.context().close();
    });
});
