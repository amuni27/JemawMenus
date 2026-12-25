import { expect, test, type Page } from "@playwright/test";
import { settledAxe } from "./support/axe";

// AGF-S2-53 J51: Prices, Exceptions, Agafari ads and Restaurant ads in the new design, with real data. The existing journeys
// cover the actions (prices J34, exceptions J35, ads and restaurant ads in the ads project). Changes nothing.

const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function fits(page: Page, what: string) {
    for (const width of [1440, 1024, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${what} at ${width}`).toBeLessThanOrEqual(0);
        const dialog = page.locator(".sa-modal");
        if (await dialog.count()) expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth), `${what} at ${width}, inside the dialog`).toBeLessThanOrEqual(0);
        const { violations } = await (await settledAxe(page)).withTags(RULES).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${what} at ${width}`).toEqual([]);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
}

test("J51 prices, exceptions and both ad pages fit every width, and their dialogs keep what was typed", async ({ page, request }) => {
    test.setTimeout(90_000);
    const email = process.env.E2E_ADMIN_EMAIL, password = process.env.E2E_ADMIN_PASSWORD;
    if (!email || !password) throw new Error("E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD are not set (playwright.config.ts generates them)");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/super-admin/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText(/^Updated /)).toBeVisible();
    const headers = { Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem("adminToken"))}` };
    const get = async (path: string) => (await request.get(`/api/admin${path}`, { headers })).json();

    await page.goto("/super-admin/prices");
    await expect(page.getByRole("table", { name: "Prices in effect, Ethiopia (ETB)" })).toBeVisible();
    await fits(page, "Prices");
    const before = (await get("/prices")).length as number;
    const add = page.getByRole("button", { name: "Add a price version" });
    await add.click();
    const dialog = page.getByRole("dialog", { name: "Add a price version" });
    await dialog.getByLabel("Plan").selectOption("MODEL_4");
    await dialog.getByRole("radio", { name: /^ET/ }).check();
    await dialog.getByRole("radio", { name: "Yearly" }).check();
    await dialog.getByLabel("Amount (ETB)").fill("11.111");
    await dialog.getByLabel("Amount (ETB)").press("Enter");
    await expect(dialog.getByRole("alert")).toHaveText("Use at most two decimal places.");
    await expect(dialog.getByLabel("Amount (ETB)")).toHaveValue("11.111");
    await fits(page, "Price dialog");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(add).toBeFocused();
    expect((await get("/prices")).length).toBe(before);

    await page.goto("/super-admin/exceptions");
    const { unresolved } = await get("/billing/exceptions/summary");
    await expect(page.getByRole("heading", { name: `Unresolved: ${unresolved}` })).toBeVisible();
    await fits(page, "Exceptions");

    await page.goto("/super-admin/ads");
    await expect(page.getByRole("table", { name: "Agafari ads" }).or(page.getByText("No ads yet."))).toBeVisible();
    await page.getByRole("button", { name: "New ad" }).click();
    await expect(page.getByRole("dialog", { name: "New ad" })).toBeFocused();
    await fits(page, "Ad dialog");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "New ad" })).toBeFocused();

    await page.goto("/super-admin/restaurant-ads");
    const ads = (await get("/restaurant-ads")) as { status: string }[];
    await expect(page.getByRole("button", { name: `All (${ads.length})` })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: `Suspended (${ads.filter((a) => a.status === "SUSPENDED").length})` })).toBeVisible();
    await fits(page, "Restaurant ads");
});
