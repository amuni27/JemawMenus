import { expect, test } from "@playwright/test";
import { settledAxe } from "./support/axe";
import { guestMenuPath, guestPage } from "./support/owner";

// AGF-S2-47 J45: the public landing page at every width, by keyboard and for assistive technology, and nothing of it in the
// guest menu's download.

const WIDTHS = [320, 390, 768, 820, 1024, 1440, 1920];
const HEADLINE = /^A warm welcome at\severy\stable\.$/;

test.describe("J45 landing page", () => {
    test("fits every width with undistorted pictures", async ({ browser }) => {
        const page = await guestPage(browser);
        for (const width of WIDTHS) {
            await page.setViewportSize({ width, height: 850 });
            await page.goto("/");
            await expect(page.getByRole("heading", { level: 1, name: HEADLINE })).toBeVisible();
            for (const img of await page.locator("main img").all()) {
                if (!(await img.isVisible())) continue; // the other screen size's picture
                await img.scrollIntoViewIfNeeded();
                await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0), { message: `picture at ${width}px` }).toBe(true);
                const stretch = await img.evaluate((e: HTMLImageElement) => Math.abs(e.naturalWidth / e.naturalHeight - e.clientWidth / e.clientHeight));
                expect(stretch, `picture shape at ${width}px`).toBeLessThan(0.02);
            }
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `at ${width}px`).toBeLessThanOrEqual(0);
            const cut = await page.locator("main, header, footer").evaluateAll((roots) => roots.flatMap((r) => Array.from(r.querySelectorAll("h1,h2,h3,p,a,dt,dd,summary")))
                .filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < -1 || b.right > window.innerWidth + 1); }).map((e) => e.textContent));
            expect(cut, `text cut at ${width}px`).toEqual([]);
        }
        await page.context().close();
    });

    test("has no accessibility problems on a phone and a computer", async ({ browser }) => {
        const page = await guestPage(browser);
        for (const width of [390, 1440]) {
            await page.setViewportSize({ width, height: 850 });
            await page.goto("/");
            await expect(page.getByRole("heading", { level: 1, name: HEADLINE })).toBeVisible();
            const result = await (await settledAxe(page)).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
            expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `at ${width}px`).toEqual([]);
        }
        await page.context().close();
    });

    test("works by keyboard, and its buttons open registration and sign-in", async ({ browser }) => {
        const page = await guestPage(browser);
        await page.goto("/");
        await expect(page.getByRole("heading", { level: 1, name: HEADLINE })).toBeVisible();
        const focused = () => page.evaluate(() => document.activeElement?.textContent?.trim());
        const order: (string | undefined)[] = [];
        for (let i = 0; i < 6; i++) { await page.keyboard.press("Tab"); order.push(await focused()); }
        expect(order).toEqual(["How it works", "Features", "Questions", "Log in", "Get started", "Get started"]);
        expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle), "visible focus").not.toBe("none");

        const question = page.getByText("Which languages can I use?");
        const answer = page.getByText(/A dish without an Amharic version is shown in English/);
        await expect(answer).toBeHidden();
        await question.focus();
        await page.keyboard.press("Enter");
        await expect(answer).toBeVisible();

        await page.getByRole("link", { name: "Get started" }).first().click();
        await expect(page).toHaveURL(/\/auth\/register$/);
        await page.goBack();
        await page.getByRole("link", { name: "Log in" }).first().click();
        await expect(page).toHaveURL(/\/auth\/login$/);
        await page.context().close();
    });

    test("guests scanning a QR code download nothing of this page", async ({ browser }) => {
        const page = await guestPage(browser);
        const requests: string[] = [];
        page.on("request", (r) => requests.push(r.url()));
        await page.goto("/");
        await expect(page.getByRole("heading", { level: 1, name: HEADLINE })).toBeVisible();
        const own = (url: string) => /\/assets\/landing/i.test(url) || /Bodoni/.test(url);
        expect(requests.filter(own).length, "the landing page's own files are recognized").toBeGreaterThanOrEqual(4);
        requests.length = 0;
        await page.goto(guestMenuPath);
        await expect(page.getByRole("link", { name: "Doro Wat" }).first()).toBeVisible();
        expect(requests.filter(own)).toEqual([]);
        await page.context().close();
    });
});
