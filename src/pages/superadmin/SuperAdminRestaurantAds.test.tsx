// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

// AGF E4-M8 (AC9): the Super Admin's oversight of restaurant ads: every restaurant's ads with status and suspension reason;
// suspend needs a reason; reinstate returns the ad to Paused (the owner decides when it runs); no create, edit or archive.

const restaurantAds = vi.fn();
const suspendRestaurantAd = vi.fn();
const reinstateRestaurantAd = vi.fn();
vi.mock("../../api/adminApi", async (orig) => ({
    ...(await orig<typeof import("../../api/adminApi")>()),
    adminApi: { restaurantAds, suspendRestaurantAd, reinstateRestaurantAd },
}));

const { default: SuperAdminRestaurantAds } = await import("./SuperAdminRestaurantAds.tsx");

const ad = (over: Record<string, unknown> = {}) => ({
    id: "r1", businessId: "biz-1", businessName: "Abol Cafe", title: "Lunch deal", body: "Two courses", linkUrl: "https://example.test/lunch",
    startsAt: "2026-12-01T06:00:00Z", scheduleTimeZone: "Africa/Addis_Ababa", startLocal: "2026-12-01T09:00", startOffset: "+03:00", status: "ACTIVE",
    createdAt: "2026-11-01T10:00:00Z", updatedAt: "2026-11-01T10:00:00Z", rowVersion: 1, ...over,
});

beforeEach(() => {
    for (const fn of [restaurantAds, suspendRestaurantAd, reinstateRestaurantAd]) fn.mockReset();
    restaurantAds.mockResolvedValue({ data: [ad(), ad({ id: "r2", title: "Old promo", status: "SUSPENDED", suspensionReason: "Misleading price", rowVersion: 4 })] });
    suspendRestaurantAd.mockResolvedValue({ data: ad({ status: "SUSPENDED" }) });
    reinstateRestaurantAd.mockResolvedValue({ data: ad({ status: "PAUSED" }) });
});
afterEach(() => cleanup());

describe("Super Admin restaurant ads", () => {
    it("lists every restaurant's ads with status and suspension reason, without create, edit or archive", async () => {
        render(<SuperAdminRestaurantAds />);
        const t = await screen.findByRole("list", { name: "Restaurant ads" });
        expect(t.textContent).toContain("Abol Cafe");
        expect(t.textContent).toContain("Lunch deal");
        expect(t.textContent).toContain("Suspended");
        expect(t.textContent).toContain("Misleading price");
        expect(screen.queryByRole("button", { name: /New ad|^Edit |^Archive / })).toBeNull();
    });

    it("suspends only with a reason", async () => {
        render(<SuperAdminRestaurantAds />);
        await screen.findByRole("list", { name: "Restaurant ads" });
        fireEvent.click(screen.getByRole("button", { name: "Suspend Lunch deal" }));
        const dialog = screen.getByRole("dialog", { name: "Suspend ad" });
        const confirm = within(dialog).getByRole("button", { name: "Suspend" }) as HTMLButtonElement;
        expect(confirm.disabled).toBe(true);
        fireEvent.change(within(dialog).getByLabelText("Reason (shown to the restaurant)"), { target: { value: "Misleading price" } });
        expect(confirm.disabled).toBe(false);
        fireEvent.click(confirm);
        await waitFor(() => expect(suspendRestaurantAd).toHaveBeenCalledWith("r1", "Misleading price", 1));
    });

    it("reinstates a suspended ad to Paused and filters by status", async () => {
        render(<SuperAdminRestaurantAds />);
        await screen.findByRole("list", { name: "Restaurant ads" });
        fireEvent.click(screen.getByRole("button", { name: "Reinstate Old promo" }));
        await waitFor(() => expect(reinstateRestaurantAd).toHaveBeenCalledWith("r2", 4));
        expect(screen.getByText(/Reinstated ads return to Paused; the restaurant decides when they run again\./)).toBeTruthy();
        expect(screen.getAllByRole("button", { name: /\(\d+\)$/ }).map((b) => b.textContent)).toEqual(["All (2)", "Active (1)", "Paused (0)", "Suspended (1)", "Archived (0)"]);
        fireEvent.click(screen.getByRole("button", { name: "Suspended (1)" }));
        expect(within(screen.getByRole("list", { name: "Restaurant ads" })).getAllByRole("listitem").map((l) => l.textContent)).toEqual([expect.stringContaining("Old promo")]);
        fireEvent.click(screen.getByRole("button", { name: "Paused (0)" }));
        expect(screen.getByText("No paused restaurant ads.")).toBeTruthy();
    });

    it("shows the ad's text and schedule, and both offsets when they differ (AGF-S2-53)", async () => {
        restaurantAds.mockResolvedValue({ data: [ad(), ad({ id: "r3", title: "Autumn", scheduleTimeZone: "America/Chicago", startLocal: "2026-10-01T09:00", startOffset: "-05:00", endLocal: "2026-12-01T09:00", endOffset: "-06:00" })] });
        render(<SuperAdminRestaurantAds />);
        const [a, b] = within(await screen.findByRole("list", { name: "Restaurant ads" })).getAllByRole("listitem").map((l) => l.textContent);
        for (const text of ["Two courses", "https://example.test/lunch", "Starts 2026-12-01 09:00", "No end", "Africa/Addis_Ababa, UTC+03:00"]) expect(a).toContain(text);
        expect(b).toContain("America/Chicago, UTC-05:00 at the start, UTC-06:00 at the end");
    });

    it("a failed load can be tried again and shows no counts (AGF-S2-53)", async () => {
        restaurantAds.mockRejectedValueOnce(new Error("down"));
        render(<SuperAdminRestaurantAds />);
        expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load the restaurant ads.");
        expect(screen.getByRole("button", { name: "All" })).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
        expect(await screen.findByRole("button", { name: "All (2)" })).toBeTruthy();
    });
});
