import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { settledAxe } from "./support/axe";
import { randomSecret } from "./support/runEnv.mjs";
import { AUTH_FILE, BUSINESS_ID, OWNER_EMAIL, guestMenuPath, ownerPassword } from "./support/owner";

// AGF-S2-58 J55: Account & Settings and its five windows in the approved design. Real backend, no stubs; J11, J12 and J38
// cover the location rules, phone emulation, late hours and a changed password. What is changed here is put back after each test.
// Browser zoom of 200% halves the window: 1440 × 900 becomes 720 × 450.

const SIZES = [[320, 640], [390, 844], [767, 900], [768, 1024], [1023, 768], [1024, 768], [1200, 800], [1440, 900], [720, 450], [384, 512]];
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
const WINDOWS = [["Edit restaurant details", "Edit restaurant details"], ["Edit business hours", "Edit business hours"], ["Edit your account", "Edit your account"], ["Change password", "Change password"], ["Add logo", "Add logo"]];
const LONG = "Traditional Ethiopian Coffee Ceremony, Homemade Pastries and Seasonal Holiday Specialties for Large Family Groups at Meskel";

type Before = { user: { fullName: string; phoneNumber: string | null }; business: { name: string; businessPhone: string; open24_7: boolean; businessHours: unknown[] } };
let headers: Record<string, string> = {};
let before: Before;

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const dialog = (page: Page) => page.getByRole("dialog");
const row = (page: Page, name: string) => page.getByRole("row", { name: new RegExp(`^${name}`) });
const axe = async (page: Page) => (await (await settledAxe(page)).withTags(WCAG).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
const outside = (page: Page) => page.evaluate(() => [document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ...Array.from(document.querySelectorAll("[role=dialog] .st-body")).map((e) => e.scrollWidth - e.clientWidth).filter((n) => n > 0),
    ...Array.from(document.querySelectorAll(":is(main, [role=dialog]) :is(a, button, input, select, p, h2, h3, label, dd, td)")).filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 1 && (r.left < 0 || r.right > document.documentElement.clientWidth);
    }).map((e) => e.textContent)]);
const patch = async (request: APIRequestContext, path: string, data: unknown) => {
    const answer = await request.patch(`/api${path}`, { headers, data });
    expect(answer.status(), await answer.text()).toBe(200);
};
const stored = async (request: APIRequestContext) => (await (await request.get("/api/auth/me", { headers })).json()) as Before;
async function open(page: Page) {
    const answered = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/auth/me");
    await page.goto(`/${BUSINESS_ID}/admin/account`);
    await answered;
    await expect(page.getByRole("heading", { name: "Restaurant details" })).toBeVisible();
}

test.describe("J55 Account & Settings", () => {
    test.use({ storageState: AUTH_FILE, viewport: { width: 1440, height: 900 } });

    test.beforeAll(async ({ request }) => {
        const login = await request.post("/api/auth/login", { data: { email: OWNER_EMAIL, password: ownerPassword() } });
        expect(login.status()).toBe(200);
        headers = { Authorization: `Bearer ${(await login.json()).token as string}` };
        before = await stored(request);
    });
    test.afterEach(async ({ request }) => {
        await patch(request, "/user", { fullName: before.user.fullName, phoneNumber: before.user.phoneNumber ?? "" });
        await patch(request, `/business/${BUSINESS_ID}`, { name: before.business.name, businessPhone: before.business.businessPhone });
        await patch(request, `/business/${BUSINESS_ID}/hours`, { open24_7: before.business.open24_7, businessHours: before.business.open24_7 ? [] : before.business.businessHours });
    });

    test("the page and its windows fit every size, also with long texts and errors", async ({ page, request }) => {
        test.slow();
        await patch(request, `/business/${BUSINESS_ID}`, { name: LONG });
        await patch(request, `/business/${BUSINESS_ID}/hours`, { open24_7: false, businessHours: DAYS.map((dayOfWeek) => ({ dayOfWeek, isOpen: true, startTime: "18:00", endTime: "02:00" })) });
        await open(page);
        await expect(page.getByRole("region", { name: "Your restaurant" }).getByRole("heading", { name: LONG })).toBeVisible();
        for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            expect(await outside(page), `page at ${width} × ${height}`).toEqual([0]);
            for (const [name] of WINDOWS) {
                const at = `${name} at ${width} × ${height}`;
                await button(page, name).click();
                if (name === "Edit business hours") await expect(page.getByLabel("Sunday closing time")).toHaveValue("02:00");
                if (name === "Edit restaurant details") await page.getByLabel("Restaurant name").fill("");
                if (name === "Edit your account") await page.getByLabel("Full name").fill("");
                const save = dialog(page).locator("footer button").last();
                if (await save.isEnabled()) if (name !== "Edit business hours") await save.click();
                expect(await outside(page), at).toEqual([0]);
                const box = (await dialog(page).boundingBox())!, foot = (await save.boundingBox())!;
                expect([box.x >= 16, box.y >= 16, box.x + box.width <= width - 16, foot.y + foot.height <= height - 16], `${at}: inside the screen, buttons in view`).toEqual([true, true, true, true]);
                await page.keyboard.press("Escape");
                await expect(dialog(page)).toHaveCount(0);
            }
        }
    });

    test("shows the saved week, and the new one after saving", async ({ page, request }) => {
        await patch(request, `/business/${BUSINESS_ID}/hours`, { open24_7: false, businessHours: DAYS.map((dayOfWeek) => (dayOfWeek === "FRIDAY" ? { dayOfWeek, isOpen: true, startTime: "18:00", endTime: "02:00" } : { dayOfWeek, isOpen: false, startTime: null, endTime: null })) });
        await open(page);
        await expect(row(page, "Friday")).toHaveText("Friday18:00 – 02:00 next day");
        await expect(row(page, "Monday")).toHaveText("MondayClosed");
        await button(page, "Edit business hours").click();
        await page.getByRole("checkbox", { name: "Monday" }).check();
        await page.getByLabel("Monday opening time").fill("07:00");
        await page.getByLabel("Monday closing time").fill("21:00");
        await button(page, "Save hours").click();
        await expect(row(page, "Monday")).toHaveText("Monday07:00 – 21:00");
        await button(page, "Edit business hours").click();
        await page.getByRole("checkbox", { name: "Open 24/7" }).check();
        await button(page, "Save hours").click();
        await expect(page.getByText("Guests see your restaurant as always open.")).toBeVisible();
        await expect(page.getByRole("table")).toHaveCount(0);
    });

    test("the owner's phone can be American and can be removed; the restaurant's can't be removed", async ({ page, request }) => {
        await patch(request, "/user", { phoneNumber: "+12125550100" });
        await open(page);
        const account = page.getByRole("region", { name: "Your account" });
        await expect(account).toContainText("+12125550100");
        await button(page, "Edit your account").click();
        await page.getByLabel("Full name").fill("J55 Owner");
        await button(page, "Save changes").click();
        await expect(account).toContainText("J55 Owner");
        expect((await stored(request)).user).toMatchObject({ fullName: "J55 Owner", phoneNumber: "+12125550100" });

        await button(page, "Edit your account").click();
        await page.getByLabel("Phone (optional)").fill("");
        await button(page, "Save changes").click();
        await expect(account).toContainText("Not added");
        expect((await stored(request)).user.phoneNumber || "").toBe("");

        await button(page, "Edit restaurant details").click();
        await page.getByLabel("Restaurant phone").fill("");
        await button(page, "Save changes").click();
        await expect(dialog(page).getByText("Enter a valid Ethiopian phone number.")).toBeVisible();
        await expect(page.getByLabel("Restaurant phone")).toBeFocused();
        expect((await stored(request)).business.businessPhone).toBe(before.business.businessPhone);
    });

    test("every window works by keyboard and gives the focus back", async ({ page }) => {
        await open(page);
        for (const [name, title] of WINDOWS) {
            const opener = button(page, name);
            await opener.focus();
            expect(await opener.evaluate((e) => parseFloat(getComputedStyle(e).outlineWidth) >= 2), `${name}: visible focus`).toBe(true);
            await page.keyboard.press("Enter");
            await expect(page.getByRole("dialog", { name: title })).toBeVisible();
            if (name === "Edit business hours") await expect(page.getByRole("checkbox", { name: "Open 24/7" })).toBeVisible();
            for (let i = 0; i < 35; i++) {
                await page.keyboard.press(i < 25 ? "Tab" : "Shift+Tab");
                expect(await dialog(page).evaluate((d) => d.contains(document.activeElement)), `${title}: Tab ${i} stays inside`).toBe(true);
            }
            await page.keyboard.press("Escape");
            await expect(dialog(page)).toHaveCount(0);
            await expect(opener).toBeFocused();
        }
    });

    test("a wrong current password is explained at its field and keeps the new one typed", async ({ page }) => {
        const next = `${randomSecret(16)}Aa1!`;
        await open(page);
        await button(page, "Change password").click();
        const current = page.getByLabel("Current password");
        await current.fill("not-the-password");
        await page.getByLabel("New password", { exact: true }).fill(next);
        await page.getByLabel("Confirm new password").fill(next);
        await dialog(page).getByRole("button", { name: "Change password" }).click();
        await expect(current).toBeFocused();
        await expect(current).toHaveAccessibleDescription("Current password is incorrect");
        await expect(page.getByLabel("New password", { exact: true })).toHaveValue(next);
    });

    test("Copy link copies the share address and the shown link opens the guest menu", async ({ page, context }) => {
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        await open(page);
        await button(page, "Copy link").click();
        await expect(page.getByText("Guest menu link copied")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`/venue/${BUSINESS_ID}/share$`));
        const link = page.getByRole("region", { name: "Your restaurant" }).getByRole("link");
        expect(await link.getAttribute("href")).toMatch(new RegExp(`${guestMenuPath}$`));
        expect(await link.textContent()).toBe(await link.getAttribute("href")); // what is shown is what opens
    });

    for (const [width, height] of [[1440, 900], [390, 844]]) {
        test(`the accessibility check finds nothing at ${width} px, in any window; a failed refresh keeps the page and can be repeated`, async ({ page, context }) => {
            test.slow();
            await page.setViewportSize({ width, height });
            await open(page);
            expect(await axe(page), "page").toEqual([]);
            for (const [name] of WINDOWS) {
                await button(page, name).click();
                if (name === "Edit business hours") await expect(page.getByRole("checkbox", { name: "Open 24/7" })).toBeVisible();
                expect(await axe(page), name).toEqual([]);
                if (name === "Change password") {
                    await dialog(page).getByRole("button", { name: "Change password" }).click();
                    await expect(page.getByText("Current password is required")).toBeVisible();
                    expect(await axe(page), `${name} with errors`).toEqual([]);
                }
                await page.keyboard.press("Escape");
            }

            // leave the page and come back without a connection
            const go = async (name: string) => {
                if (width < 768) await page.getByRole("button", { name: "Open menu" }).click();
                await page.getByRole("link", { name, exact: true }).click();
            };
            await go("Dashboard");
            await expect(page.getByRole("heading", { name: "Dashboard", level: 2 })).toBeVisible(); // really left the page
            await context.setOffline(true);
            await go("Settings");
            const alert = page.getByRole("alert").filter({ hasText: "We couldn't load your latest settings." });
            await expect(alert).toBeVisible();
            await expect(page.getByRole("region", { name: "Your restaurant" }).getByRole("heading", { name: before.business.name })).toBeVisible();
            expect(await axe(page), "failed refresh").toEqual([]);
            await context.setOffline(false);
            await alert.getByRole("button", { name: "Try again" }).click();
            await expect(alert).toHaveCount(0);
            await expect(page).toHaveURL(/\/admin\/account$/);
        });
    }
});
