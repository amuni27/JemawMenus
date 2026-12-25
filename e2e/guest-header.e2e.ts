import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { BUSINESS_ID, OWNER_EMAIL, guestMenuPath, guestPage, headerColors, ownerPassword } from "./support/owner";
import { settledAxe } from "./support/axe";

// AGF-S2-43 J44: below 1024 px one compact row (logo, name, order-list button) stays on screen with the category tabs
// directly under it, on the menu and on a dish page; everything else in the header scrolls away; the row never covers a
// category title after a tap or a control reached by keyboard. Wide screens keep the whole header, and Agafari Classic its
// white header (J41 checks the palettes'). Real backend, no stubs; the owner saves long names and restores the seeded one.

const DISH = "Doro Wat";
const orderButton = (page: Page) => page.getByRole("button", { name: "View order" });

async function open(browser: Browser, width: number, height: number, amharic = false) {
    const page = await guestPage(browser);
    await page.setViewportSize({ width, height });
    if (amharic) await page.addInitScript(() => localStorage.setItem("agafari:guest-language", JSON.stringify("am")));
    await page.goto(guestMenuPath);
    await expect(page.locator("[data-cat-id]").first()).toBeAttached();
    return page;
}
/** The owner saves the restaurant's name and nothing else. */
async function rename(request: APIRequestContext, name: string) {
    const login = await request.post("/api/auth/login", { data: { email: OWNER_EMAIL, password: ownerPassword() } });
    const headers = { Authorization: `Bearer ${(await login.json()).token as string}` };
    expect((await request.patch(`/api/business/${BUSINESS_ID}`, { headers, data: { name } })).status(), `save ${name}`).toBe(200);
}
const scrollTo = async (page: Page, y: number) => {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(150);
};
const look = (page: Page) => page.evaluate(() => {
    const button = document.querySelector('button[aria-label="View order"]')!.getBoundingClientRect();
    const hit = document.elementFromPoint(button.x + button.width / 2, button.y + button.height / 2);
    const bar = document.querySelector("[data-cat-tab]")?.parentElement?.parentElement?.getBoundingClientRect();
    const shown = (e?: Element | null) => { const r = e?.getBoundingClientRect(); return !!r && r.bottom > 0 && r.top < innerHeight; };
    return {
        buttons: document.querySelectorAll('button[aria-label="View order"]').length,
        reachable: Boolean(hit?.closest('button[aria-label="View order"]')),
        name: shown(document.querySelector("header p")),
        language: shown(document.querySelector('[aria-label="Menu language"]')),
        picker: shown(document.querySelector('[aria-label="Select menu category"]')),
        information: shown(document.querySelector('[aria-label="Restaurant information"]')),
        buttonBottom: button.bottom,
        barTop: bar?.top ?? NaN,
        barBottom: bar?.bottom ?? NaN,
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
});

for (const [width, height] of [[320, 568], [375, 667], [390, 844], [768, 1024]]) {
    test(`J44 at ${width} px the logo, name and order-list button stay on screen, with the tabs under them`, async ({ browser }) => {
        const page = await open(browser, width, height);
        const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
        for (const y of [0, 60, 200, 900, end]) {
            await scrollTo(page, y);
            const now = await look(page);
            expect.soft(now, `scrolled ${y} px`).toMatchObject({ buttons: 1, reachable: true, name: true, sideways: 0 });
            if (y < 900) continue;
            expect.soft(now, "the rest scrolls away").toMatchObject({ picker: false, information: false });
            if (width < 640) expect.soft(now.language, "the language switch too").toBe(false);
            expect.soft(now.barBottom, "row and tabs together").toBeLessThanOrEqual(116);
            expect.soft(now.barTop - now.buttonBottom, "the tabs are directly under the row").toBeGreaterThanOrEqual(0);
            expect.soft(now.barTop - now.buttonBottom, "the tabs are directly under the row").toBeLessThanOrEqual(8);
        }

        // a tapped tab shows its title below the tabs
        for (const tab of await page.locator("[data-cat-tab]").all()) {
            await tab.click();
            await page.waitForTimeout(1200);
            const gap = await tab.evaluate((t) => {
                const title = document.querySelector(`[data-cat-id="${(t as HTMLElement).dataset.catTab}"] h2`)?.getBoundingClientRect();
                return title ? title.top - t.parentElement!.parentElement!.getBoundingClientRect().bottom : 0;
            });
            expect.soft(gap, "the title is not covered").toBeGreaterThanOrEqual(0);
        }

        // the list works from anywhere, and on a dish page
        await page.getByRole("button", { name: /^Add / }).first().click();
        await scrollTo(page, end);
        await expect(orderButton(page)).toContainText("1");
        await orderButton(page).click();
        await expect(page.getByRole("dialog", { name: "Waiter List" })).toBeVisible();
        await page.keyboard.press("Escape");
        await scrollTo(page, 0);
        await page.getByRole("link", { name: DISH }).first().click();
        await expect(page.getByRole("heading", { level: 1, name: DISH })).toBeVisible();
        await page.evaluate(() => { document.body.style.paddingBottom = "1500px"; }); // long enough to scroll on every size
        await scrollTo(page, 700);
        expect.soft(await look(page), "dish page").toMatchObject({ buttons: 1, reachable: true, name: true, sideways: 0 });
        await expect.soft(orderButton(page)).toContainText("1");
        await page.context().close();
    });
}

for (const amharic of [false, true]) {
    test(`J44 a control reached by keyboard is never under the row or the tabs (${amharic ? "Amharic" : "English"})`, async ({ browser }) => {
        const page = await open(browser, 375, 667, amharic);
        const covered = () => page.evaluate(() => {
            const e = document.activeElement as HTMLElement;
            if (!e || e === document.body) return null;
            const r = e.getBoundingClientRect();
            const hit = document.elementFromPoint(Math.min(Math.max(r.x + r.width / 2, 1), innerWidth - 1), Math.max(r.y + 2, 0));
            const over = hit?.closest("header p, .mp-bar, [data-guest-row]");
            return r.top < -1 || (over && !over.contains(e)) ? `${e.getAttribute("aria-label") ?? e.textContent} at ${Math.round(r.top)}` : null;
        });
        for (const key of ["Tab", "Shift+Tab"]) {
            for (let i = 0; i < 45; i++) {
                await page.keyboard.press(key);
                expect.soft(await covered(), `${key} ${i + 1}`).toBeNull();
            }
        }
        await page.context().close();
    });
}

test("J44 a long restaurant name takes two lines at most and never pushes the button away", async ({ browser, request }) => {
    const seeded = (await (await request.get(`/venue${guestMenuPath}`)).json()).business.name as string;
    try {
        for (const [name, amharic] of [["The Grand Addis Ababa Traditional Coffee House and Restaurant", false], ["ታላቁ የአዲስ አበባ ባህላዊ የቡና ቤት እና ምግብ ቤት አዳራሽ", true]] as const) {
            await rename(request, name);
            const page = await open(browser, 320, 568, amharic);
            await expect(page.locator("header p")).toHaveText(name);
            await scrollTo(page, 900);
            const now = await look(page);
            expect.soft(now, name).toMatchObject({ reachable: true, sideways: 0 });
            expect.soft(now.barTop, "two lines at most").toBeLessThanOrEqual(76);
            expect.soft(now.barTop - now.buttonBottom, "the tabs don't cover the row").toBeGreaterThanOrEqual(0);
            await page.context().close();
        }
    } finally {
        await rename(request, seeded);
    }
});

test("J44 on a wide screen the whole header stays on screen, as before", async ({ browser }) => {
    const page = await open(browser, 1440, 900);
    await scrollTo(page, 900);
    expect(await look(page)).toMatchObject({ buttons: 1, reachable: true, name: true, language: true, picker: true, information: false, barTop: 100, sideways: 0 });
    await page.context().close();
});

test("J44 Agafari Classic keeps its white header and stays accessible, also while scrolled", async ({ browser }) => {
    for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1440, 900]]) {
        const page = await open(browser, width, height, width === 390);
        expect.soft(await headerColors(page), `${width} px`).toEqual(["rgb(255, 255, 255)", "rgb(255, 255, 255)", "rgb(249, 250, 251)"]);
        for (const y of [0, 900]) {
            await scrollTo(page, y);
            // sizes only in the header: below it, a button half under the tabs or a dish name ending beside its add button
            // counts as small, with or without this row
            const whole = await (await settledAxe(page)).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).disableRules(["target-size"]).analyze();
            const header = await (await settledAxe(page)).include("header").withRules(["target-size"]).analyze();
            const violations = [...whole.violations, ...header.violations];
            expect.soft(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" ; ")}`), `${width} px, scrolled ${y}`).toEqual([]);
        }
        await page.context().close();
    }
});
