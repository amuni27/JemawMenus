import { expect, test, type Page } from "@playwright/test";
import { settledAxe } from "./support/axe";

// AGF-S2-52 J50: Subscriptions, Plan requests and Monetization in the new design, with real data. The existing journeys
// (J19–J23) cover the actions; paging, failures and empty lists are covered by unit tests.

const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const part = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

async function fits(page: Page, what: string) {
    for (const width of [1440, 1024, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${what} at ${width}`).toBeLessThanOrEqual(0);
        const tall = await page.locator(".sa-rows .sa-btn:visible").evaluateAll((all) => all.filter((b) => b.getBoundingClientRect().height > 48).map((b) => b.textContent));
        expect(tall, `${what} at ${width}: buttons on one line`).toEqual([]);
        const { violations } = await (await settledAxe(page)).withTags(RULES).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${what} at ${width}`).toEqual([]);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
}

test("J50 end dates to review, details beside the list, request tabs and the plans at a glance", async ({ page, request }) => {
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

    // A restaurant with a manual subscription that has no end date
    const stamp = Date.now(), name = `Zz End ${stamp}`;
    const owner = await request.post("/api/auth/register", { data: { fullName: "End Owner", email: `end-${stamp}@e2e.agafari.test`, password: `Aa1!${crypto.randomUUID()}`,
        businessName: name, businessPhone: `+2519${String(stamp).slice(-8)}`,
        customSubdomain: `end-${stamp}`, open24_7: true, country: "ET", locationUrl: "https://maps.app.goo.gl/AbC123xyz" } });
    expect(owner.status()).toBe(201);
    const id = (await get(`/businesses?query=${encodeURIComponent(name)}`)).items[0].id as string;
    const config = await get("/monetization-config");
    const saved = await request.put("/api/admin/monetization-config", { headers, data: { setting: "SETTING_2", models: ["MODEL_2", "MODEL_4"], expectedVersion: config.version ?? 0 } });
    expect(saved.ok()).toBe(true);
    const expectedConfigVersion = (await saved.json()).version;
    expect((await request.post(`/api/admin/businesses/${id}/subscription`, { headers, data: { planCode: "MODEL_4", expectedConfigVersion } })).status()).toBe(201);
    const report = await get("/subscriptions/period-end-report");

    // From the Overview to the list
    await page.getByRole("button", { name: "Refresh" }).click();
    await part(page, "Needs attention").getByRole("link", { name: "Review end dates" }).click();
    await expect(page.getByRole("button", { name: `End dates to review (${report.total})` })).toHaveAttribute("aria-pressed", "true");
    const table = page.getByRole("table", { name: "End dates to review" });
    await expect(table).toBeVisible();
    const next = page.getByRole("button", { name: "Next" });
    while (!(await table.getByText(name).isVisible()) && (await next.isVisible()) && (await next.isEnabled())) {
        await next.click();
        await page.waitForLoadState("networkidle");
    }
    await expect(table.getByRole("row").filter({ hasText: name })).toContainText("Missing");
    await fits(page, "End dates");

    // Beside the list on a wide window, in its place on a phone; Back closes it and the focus returns
    await page.getByRole("button", { name: `Open ${name}` }).click();
    const detail = page.getByRole("region", { name: `${name} subscription` });
    await expect(detail).toContainText("Model 4 Active");
    await expect(detail.getByRole("heading", { name })).toBeFocused();
    await expect(table).toBeVisible();
    await fits(page, "Details");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(table).toBeHidden();
    await page.goBack();
    await expect(detail).toHaveCount(0);
    await expect(page.getByRole("button", { name: `Open ${name}` })).toBeFocused();
    await page.getByRole("button", { name: `Open ${name}` }).click();
    await page.getByRole("button", { name: "Back to end dates" }).click();
    await expect(table).toBeVisible();
    await page.getByRole("button", { name: /^All restaurants/ }).click();
    await expect(page.getByRole("table", { name: "Restaurants" })).toBeVisible();
    await fits(page, "Restaurants");

    // A dialog takes the focus, Escape gives it back
    await page.goto(`/super-admin/subscriptions?open=${id}`);
    const end = detail.getByRole("button", { name: "End subscription" });
    await end.click();
    const dialog = page.getByRole("dialog", { name: "End subscription" });
    await expect(dialog).toBeFocused();
    await fits(page, "Dialog");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(end).toBeFocused();

    await page.goto("/super-admin/plan-requests");
    for (const [tab, status] of [["Fulfilled", "FULFILLED"], ["Declined", "DECLINED"], ["Withdrawn", "WITHDRAWN"], ["Waiting", "PENDING"]]) {
        const { total } = await get(`/plan-requests?status=${status}`);
        await page.getByRole("button", { name: `${tab} (${total})` }).click();
        await expect(page.getByRole("button", { name: `${tab} (${total})` })).toHaveAttribute("aria-pressed", "true");
        await expect(total ? page.getByRole("table") : page.getByText(/^No .* plan requests\.$/)).toBeVisible();
    }
    await fits(page, "Plan requests");

    await page.goto("/super-admin/monetization");
    const businesses = (await get("/businesses?size=100")) as { total: number; items: { planCode: string | null }[] };
    expect(businesses.total).toBeLessThanOrEqual(100); // or the count below would be incomplete
    const four = businesses.items.filter((b) => b.planCode === "MODEL_4").length;
    const card = page.getByRole("list", { name: "Plans" }).getByRole("listitem").filter({ hasText: "Model 4" });
    await expect(card).toContainText("Offered");
    await expect(card).toContainText(new RegExp(`${four} restaurants?$`));
    await fits(page, "Monetization");

    // Leave nothing behind for the other journeys
    const { current } = await get(`/businesses/${id}/subscription`);
    expect((await request.patch(`/api/admin/businesses/${id}/subscription`, { headers, data: { status: "EXPIRED", rowVersion: current.rowVersion } })).ok()).toBe(true);
});
