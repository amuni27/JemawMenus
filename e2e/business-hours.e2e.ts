import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from "@playwright/test";
import { uniqueName } from "./support/owner";
import { randomSecret } from "./support/runEnv.mjs";
import { settledAxe } from "./support/axe";

// AGF-S2-39 J38: business hours that run past midnight, from registration and account settings to the guest menu, against
// the real backend (no stubs). Guests' browsers use a fixed clock. A failed load of the saved hours is a real lost
// connection (the browser goes offline). The seeded restaurant isn't changed. Only two restaurants are registered, because
// the whole suite shares the backend's limit of 10 registrations an hour. New York hours are part of J11.

const PHONE = { width: 375, height: 812 };
const DESKTOP = { width: 1280, height: 900 };
const SIGNED_OUT = { cookies: [], origins: [] };
const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
const LINK = "https://maps.app.goo.gl/AgafariJ38Demo";

type Hours = Record<string, [string, string]>;
type Owner = { email: string; password: string; businessId: string; headers: { Authorization: string } };

const credentials = (label: string) => {
    const id = uniqueName(label).replace(/\W+/g, "").toLowerCase();
    return { id, email: `${id}@j38.test`, password: `${randomSecret(16)}Aa1!` };
};
const apiWeek = (hours: Hours) => DAYS.map((day) => ({
    dayOfWeek: day, isOpen: !!hours[day], startTime: hours[day]?.[0] ?? null, endTime: hours[day]?.[1] ?? null,
}));

async function login(request: APIRequestContext, email: string, password: string): Promise<Owner> {
    const answer = await request.post("/api/auth/login", { data: { email, password } });
    expect(answer.status()).toBe(200);
    const body = await answer.json();
    const businessId = JSON.parse(Buffer.from(body.token.split(".")[1], "base64url").toString()).businessId ?? body.business?.id;
    return { email, password, businessId, headers: { Authorization: `Bearer ${body.token}` } };
}

async function saveHours(request: APIRequestContext, owner: Owner, hours: Hours) {
    const answer = await request.patch(`/api/business/${owner.businessId}/hours`, {
        headers: owner.headers, data: { open24_7: false, businessHours: apiWeek(hours) },
    });
    expect(answer.status(), await answer.text()).toBe(200);
}

async function storedHours(request: APIRequestContext, owner: Owner): Promise<Hours> {
    const answer = await request.get(`/api/business/${owner.businessId}/hours`, { headers: owner.headers });
    expect(answer.status()).toBe(200);
    const rows = (await answer.json()) as { dayOfWeek: string; isOpen: boolean; startTime: string; endTime: string }[];
    expect(rows).toHaveLength(7);
    return Object.fromEntries(rows.filter((r) => r.isOpen).map((r) => [r.dayOfWeek, [r.startTime, r.endTime]]));
}

/** What a guest sees at an instant; the guest's own device is in another time zone. */
async function guestSees(browser: Browser, businessId: string, instant: string, status: string, line: string) {
    const context = await browser.newContext({ storageState: SIGNED_OUT, timezoneId: "Asia/Tokyo", viewport: PHONE });
    const guest = await context.newPage();
    await guest.clock.setFixedTime(new Date(instant));
    await guest.goto(`/${businessId}/menu`);
    const info = guest.getByRole("region", { name: "Restaurant information" });
    await expect(info.getByText(status, { exact: true })).toBeVisible();
    await expect(info.getByText(line, { exact: true })).toBeVisible();
    await context.close();
}

const field = (page: Page, label: string): Locator => page.getByText(label, { exact: true }).locator("..").locator("input");
const day = (page: Page, name: string) => page.getByRole("checkbox", { name, exact: true });
const opens = (page: Page, name: string) => page.getByLabel(`${name} opening time`);
const closes = (page: Page, name: string) => page.getByLabel(`${name} closing time`);
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

/** Registration up to the Hours step; counts the registration requests the page sends from there on. */
async function toHoursStep(page: Page, email: string, password: string) {
    await page.goto("/auth/register");
    await field(page, "Full Name *").fill("J38 Owner");
    await field(page, "Email *").fill(email);
    await page.locator("input[type=password]").nth(0).fill(password);
    await page.locator("input[type=password]").nth(1).fill(password);
    await page.getByRole("button", { name: "Continue" }).click();
    await field(page, "Business Name *").fill("J38 Late Bar");
    await page.getByPlaceholder("Enter business phone number").fill("+251911223344");
    await field(page, "Google Maps link *").fill(LINK);
    await page.getByRole("button", { name: "Continue" }).click();
    const sent = { count: 0 };
    page.on("request", (r) => { if (r.url().endsWith("/api/auth/register")) sent.count++; });
    return sent;
}

async function openSettings(page: Page, owner: Owner) {
    await page.goto("/auth/login");
    await page.getByPlaceholder("you@example.com").fill(owner.email);
    await page.getByPlaceholder("********").fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/admin/);
    await page.goto(`/${owner.businessId}/admin/account`);
    await editHours(page);
}
async function editHours(page: Page) {
    await page.getByRole("button", { name: "Edit business hours" }).click();
}

test.describe.serial("J38 business hours past midnight", () => {
    test.use({ storageState: SIGNED_OUT, viewport: DESKTOP });
    let owner: Owner; // registered by the first test

    test("registration suggests no hours, explains each problem under its day and sends nothing until late hours are valid", async ({ page, request }) => {
        const { id, email, password } = credentials("late");
        const sent = await toHoursStep(page, email, password);
        await field(page, "Restaurant short name *").fill(id);
        for (const name of ["Monday", "Sunday"]) {
            await expect(day(page, name)).not.toBeChecked();
            await expect(opens(page, name)).toHaveValue("");
            await expect(closes(page, name)).toHaveValue("");
        }

        const signup = page.getByRole("button", { name: "Complete signup" });
        await signup.click();
        await expect(page.getByRole("alert")).toHaveText("Choose at least one open day, or select Open 24/7.");
        await expect(day(page, "Monday")).toBeFocused();

        await day(page, "Friday").check();
        await opens(page, "Friday").fill("18:00");
        await signup.click();
        await expect(page.getByText("Enter a closing time for Friday.")).toBeVisible();
        await expect(closes(page, "Friday")).toBeFocused();
        expect(sent.count).toBe(0);

        await closes(page, "Friday").fill("02:00");
        await expect(page.getByText("Closes at 02:00 on Saturday.")).toBeVisible();
        await day(page, "Saturday").check();
        await page.getByRole("button", { name: /^Copy to all open days \(Friday/ }).click();
        await expect(closes(page, "Saturday")).toHaveValue("02:00");
        await signup.click();
        await expect(page.getByText("Registration successful!")).toBeVisible();
        expect(sent.count).toBe(1);

        owner = await login(request, email, password);
        expect(await storedHours(request, owner)).toEqual({ FRIDAY: ["18:00", "02:00"], SATURDAY: ["18:00", "02:00"] });
    });

    test("guests see late-night hours correctly on both sides of midnight", async ({ browser }) => {
        // Addis Ababa is UTC+3; 2026-10-24 is a Saturday
        await guestSees(browser, owner.businessId, "2026-10-23T20:00:00Z", "Open now · until 02:00", "Today 18:00–02:00");      // Fri 23:00
        await guestSees(browser, owner.businessId, "2026-10-23T22:00:00Z", "Open now · until 02:00", "Friday 18:00–02:00");     // Sat 01:00
        await guestSees(browser, owner.businessId, "2026-10-23T23:30:00Z", "Closed · opens 18:00", "Today 18:00–02:00");        // Sat 02:30
        await guestSees(browser, owner.businessId, "2026-10-24T22:00:00Z", "Open now · until 02:00", "Saturday 18:00–02:00");   // Sun 01:00, closed day
        await guestSees(browser, owner.businessId, "2026-10-24T23:00:00Z", "Closed today · opens Friday 18:00", "Today: closed"); // Sun 02:00
    });

    test("an owner changes to late hours in settings, corrects an overlap, and sees the same hours again", async ({ page, request }) => {
        await saveHours(request, owner, { FRIDAY: ["08:00", "22:00"], SATURDAY: ["10:00", "22:00"] });
        await openSettings(page, owner);
        await expect(opens(page, "Friday")).toHaveValue("08:00");
        expect(await storedHours(request, owner)).toEqual({ FRIDAY: ["08:00", "22:00"], SATURDAY: ["10:00", "22:00"] }); // opening changes nothing

        await opens(page, "Friday").fill("18:00");
        await closes(page, "Friday").fill("11:00");
        await page.getByRole("button", { name: "Save hours" }).click();
        await expect(page.getByText("Friday's hours end at 11:00 on Saturday, after Saturday opens at 10:00.")).toBeVisible();
        await expect(closes(page, "Friday")).toBeFocused();
        expect(await storedHours(request, owner)).toEqual({ FRIDAY: ["08:00", "22:00"], SATURDAY: ["10:00", "22:00"] });

        await closes(page, "Friday").fill("02:00");
        await page.getByRole("button", { name: "Save hours" }).click();
        await expect(page.getByText("Business hours updated")).toBeVisible();
        expect(await storedHours(request, owner)).toEqual({ FRIDAY: ["18:00", "02:00"], SATURDAY: ["10:00", "22:00"] });

        await editHours(page);
        await expect(opens(page, "Friday")).toHaveValue("18:00");
        await expect(closes(page, "Friday")).toHaveValue("02:00");
    });

    test("hours that can't be loaded are never overwritten", async ({ page, context, request }) => {
        await saveHours(request, owner, { FRIDAY: ["18:00", "02:00"] });
        await openSettings(page, owner);
        await expect(closes(page, "Friday")).toHaveValue("02:00");
        await page.getByRole("button", { name: "Cancel" }).click();

        await context.setOffline(true);
        await editHours(page);
        await expect(page.getByText("We couldn't load your current hours. Try again.")).toBeVisible();
        await expect(page.getByRole("button", { name: "Save hours" })).toBeDisabled();
        await expect(page.getByRole("checkbox")).toHaveCount(0);

        await context.setOffline(false);
        await page.getByRole("button", { name: "Try again" }).click();
        await expect(closes(page, "Friday")).toHaveValue("02:00");
        await expect(page.getByRole("button", { name: "Save hours" })).toBeEnabled();
        expect(await storedHours(request, owner)).toEqual({ FRIDAY: ["18:00", "02:00"] });
    });

    test("the settings window fits a phone and passes axe", async ({ page, request }) => {
        await page.setViewportSize(PHONE);
        await saveHours(request, owner, { FRIDAY: ["18:00", "02:00"], SATURDAY: ["18:00", "02:00"] });
        await openSettings(page, owner);
        await expect(closes(page, "Friday")).toHaveValue("02:00");
        await opens(page, "Saturday").fill("01:00");
        await closes(page, "Saturday").focus();
        await expect(page.getByText("Friday's hours end at 02:00 on Saturday, after Saturday opens at 01:00.")).toBeVisible();
        const box = (await closes(page, "Friday").boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
        expect(await noHorizontalScroll(page)).toBe(true);
        const dialog = page.getByRole("dialog", { name: "Edit business hours" });
        expect(await dialog.locator(".st-body").evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
        expect((await (await settledAxe(page)).include("fieldset").analyze()).violations.map((v) => v.id)).toEqual([]);
        await page.screenshot({ path: "test-results/j38-settings-375.png" });
    });

    // AGF-S2-58: here because this owner can get a new password without another registration
    test("the owner changes the password in settings and signs in with the new one", async ({ page, request }) => {
        await openSettings(page, owner);
        await page.getByRole("button", { name: "Cancel" }).click();
        await page.getByRole("button", { name: "Change password" }).click();
        const next = `${randomSecret(16)}Bb2!`;
        await page.getByLabel("Current password").fill(owner.password);
        await page.getByLabel("New password", { exact: true }).fill(next);
        await page.getByLabel("Confirm new password").fill(next);
        await page.getByRole("dialog").getByRole("button", { name: "Change password" }).click();
        await expect(page.getByText("Password changed")).toBeVisible();
        expect((await request.post("/api/auth/login", { data: { email: owner.email, password: owner.password } })).ok()).toBe(false);
        owner = await login(request, owner.email, next);
    });
});

test.describe("J38 business hours on a phone", () => {
    test.use({ storageState: SIGNED_OUT, viewport: PHONE });

    test("the Hours step fits, passes axe and works with the keyboard alone", async ({ page }) => {
        const { id, email, password } = credentials("keys");
        await toHoursStep(page, email, password);
        await page.getByLabel("Open 24/7").focus();
        const errors = async () => (await (await settledAxe(page)).include("fieldset").analyze()).violations.map((v) => v.id);

        await page.keyboard.press("Tab"); // Monday
        await expect(day(page, "Monday")).toBeFocused();
        await page.keyboard.press("Space");
        await page.keyboard.press("Tab");
        await expect(opens(page, "Monday")).toBeFocused();
        await page.keyboard.type("0600PM");
        await expect(opens(page, "Monday")).toHaveValue("18:00");
        // leaving the closing time empty explains it; the next save moves back to it
        await closes(page, "Monday").focus();
        await page.keyboard.press("Shift+Tab");
        await expect(page.getByText("Enter a closing time for Monday.")).toBeVisible();
        expect(await errors()).toEqual([]);
        expect(await noHorizontalScroll(page)).toBe(true);

        await field(page, "Restaurant short name *").focus();
        await page.keyboard.type(id);
        await page.getByRole("button", { name: "Complete signup" }).focus();
        await page.keyboard.press("Enter");
        await expect(closes(page, "Monday")).toBeFocused();
        await page.keyboard.type("0200AM");
        await expect(page.getByText("Closes at 02:00 on Tuesday.")).toBeVisible();
        for (const box of [await opens(page, "Monday").boundingBox(), await closes(page, "Monday").boundingBox()]) {
            expect(box!.x + box!.width).toBeLessThanOrEqual(PHONE.width);
        }
        expect(await errors()).toEqual([]);
        await page.screenshot({ path: "test-results/j38-registration-375.png", fullPage: true });
        await page.getByRole("button", { name: "Complete signup" }).focus();
        await page.keyboard.press("Enter");
        await expect(page.getByText("Registration successful!")).toBeVisible();
    });
});
