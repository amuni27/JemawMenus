import { expect, test, type Page } from "@playwright/test";
import { AUTH_FILE, BUSINESS_ID } from "./support/owner";

// AGF-S2-35 J12 (Defect F2): the owner's Account & Settings page fits a phone. Before the fix, the cards' grid had no
// mobile column, so the guest menu link's full width (≈470 px) widened the page to ~684 px at 375 px: sideways
// scrolling, Edit buttons off-screen and the profile editor partly out of view. Desktop keeps two columns.
// AGF-S2-58: the approved design shows the whole link on several lines instead of cutting it off.

test.use({ storageState: AUTH_FILE });

const pageWidth = (page: Page) => page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
}));

async function openAccount(page: Page) {
    await page.goto(`/${BUSINESS_ID}/admin/account`);
    await expect(page.getByRole("heading", { name: "Restaurant details" })).toBeVisible();
}

for (const width of [375, 320]) {
    test.describe(`J12 account page at ${width}px`, () => {
        // Phone emulation: like a real phone, a too-wide page widens the layout viewport (and shifts fixed dialogs)
        test.use({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true });

        test("no sideways scroll; Edit buttons, guest link and Copy link fit", async ({ page }) => {
            await openAccount(page);
            const { scroll, viewport } = await pageWidth(page);
            expect(viewport).toBe(width);
            expect(scroll).toBeLessThanOrEqual(viewport);

            const edits = page.getByRole("button", { name: /^(Edit|Add hours|Change|Add logo)/ });
            expect(await edits.count()).toBeGreaterThanOrEqual(5);
            for (const edit of await edits.all()) {
                const box = (await edit.boundingBox())!;
                expect(box.x).toBeGreaterThanOrEqual(0);
                expect(box.x + box.width).toBeLessThanOrEqual(width);
            }

            const guestRow = page.getByRole("region", { name: "Your restaurant" });
            const link = guestRow.getByRole("link");
            for (const line of await link.evaluate((a) => Array.from(a.getClientRects(), (r) => [r.left, r.right]))) {
                expect(line[0]).toBeGreaterThanOrEqual(0);
                expect(line[1]).toBeLessThanOrEqual(width);
            }
            const copy = (await guestRow.getByRole("button", { name: "Copy link" }).boundingBox())!;
            expect(copy.x + copy.width).toBeLessThanOrEqual(width);
        });

        test("the Edit restaurant details dialog opens inside the screen", async ({ page }) => {
            await openAccount(page);
            await page.getByRole("button", { name: "Edit restaurant details" }).click({ timeout: 5_000 }); // fails when the button is off-screen
            const dialog = page.getByRole("dialog", { name: "Edit restaurant details" });
            await expect(dialog).toBeVisible();
            const box = (await dialog.boundingBox())!;
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(width);
        });
    });
}

test.describe("J12 account page on a desktop", () => {
    test.use({ viewport: { width: 1280, height: 900 } });

    test("keeps the two-column layout", async ({ page }) => {
        await openAccount(page);
        const restaurant = (await page.getByRole("heading", { name: "Restaurant details" }).boundingBox())!;
        const hours = (await page.getByRole("heading", { name: "Business hours" }).boundingBox())!;
        expect(Math.abs(restaurant.y - hours.y)).toBeLessThan(2); // side by side
        expect(hours.x).toBeGreaterThan(restaurant.x + 200);
    });
});
