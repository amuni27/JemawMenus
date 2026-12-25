// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

// AGF E4-M1 (AC10, AC11), AGF-S2-54: the audit log lists events newest first, in plain words with the exact code, with paging.

const auditEvents = vi.fn();
vi.mock("../../api/adminApi", async (orig) => ({ ...(await orig<typeof import("../../api/adminApi")>()), adminApi: { auditEvents } }));

const { default: SuperAdminAuditLog } = await import("./SuperAdminAuditLog.tsx");

const event = (id: string, action: string, outcome = "SUCCESS", detail: string | null = null) =>
    ({ id, occurredAt: "2026-11-01T10:00:00Z", actorLabel: "r***@admin.test", action, outcome, detail, targetType: null, targetId: null });
const page = (items: unknown[], total = items.length, p = 0) => ({ data: { items, page: p, size: 25, total } });

beforeEach(() => { auditEvents.mockReset(); auditEvents.mockResolvedValue(page([])); });
afterEach(() => cleanup());

const rows = async () => within(await screen.findByRole("table", { name: "Audit log" })).getAllByRole("row").slice(1);
const cells = (row: HTMLElement) => within(row).getAllByRole("cell").map((c) => c.textContent);

describe("Super Admin audit log", () => {
    it("shows each event in plain words with its exact code, actor, outcome and full detail", async () => {
        const detail = "business=c17da6ba-96ad-45fc-a73f-94d2309c1024 status=ACTIVE starts=2026-12-23T06:00:00Z ends=null image=false";
        auditEvents.mockResolvedValue(page([event("e3", "RESTAURANT_AD_CREATED", "SUCCESS", detail), event("e2", "ADMIN_LOGIN_SUCCEEDED"), event("e1", "ADMIN_LOGIN_FAILED", "FAILURE")]));
        render(<SuperAdminAuditLog />);
        const [first, second, third] = await rows();
        expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Time", "Action", "Actor", "Outcome", "Detail"]);
        const time = new Date("2026-11-01T10:00:00Z").toLocaleString("en-US");
        expect(cells(first)).toEqual([time, "Restaurant ad createdRESTAURANT_AD_CREATED", "r***@admin.test", "Success", detail]);
        expect(cells(second)).toEqual([time, "Admin signed inADMIN_LOGIN_SUCCEEDED", "r***@admin.test", "Success", "–"]);
        expect(cells(third)).toEqual([time, "Failed admin sign-inADMIN_LOGIN_FAILED", "r***@admin.test", "Failure", "–"]);
        expect(auditEvents).toHaveBeenCalledWith(0, 25);
    });

    it("pages to older events and back", async () => {
        auditEvents.mockImplementation((p: number) => Promise.resolve(page([event(`e${p}`, p ? "ADMIN_BOOTSTRAP_CREATED" : "AD_PAUSED")], 30, p)));
        render(<SuperAdminAuditLog />);
        await screen.findByText("Agafari ad paused");
        expect(screen.getByText("Page 1 of 2")).toBeTruthy();
        expect((screen.getByRole("button", { name: "Newer" }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Older" }));
        await screen.findByText("First admin created");
        expect(auditEvents).toHaveBeenLastCalledWith(1, 25);
        expect((screen.getByRole("button", { name: "Older" }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Newer" }));
        await screen.findByText("Agafari ad paused");
    });

    it("ignores the answer for a page already left", async () => {
        let late: (v: unknown) => void = () => undefined;
        auditEvents.mockImplementation((p: number) => p === 1 ? new Promise((done) => { late = done; }) : Promise.resolve(page([event("e0", "AD_PAUSED")], 30, 0)));
        render(<SuperAdminAuditLog />);
        await screen.findByText("Agafari ad paused");
        fireEvent.click(screen.getByRole("button", { name: "Older" }));
        fireEvent.click(await screen.findByRole("button", { name: "Newer" }));
        await waitFor(() => expect(auditEvents).toHaveBeenCalledTimes(3));
        late(page([event("e1", "ADMIN_BOOTSTRAP_CREATED")], 30, 1));
        await new Promise((r) => setTimeout(r, 20));
        expect(screen.queryByText("First admin created")).toBeNull();
        expect(screen.getByText("Agafari ad paused")).toBeTruthy();
    });

    it("says when there are no events yet", async () => {
        render(<SuperAdminAuditLog />);
        expect(await screen.findByText("No audit events yet.")).toBeTruthy();
    });

    it("says when the log can't be loaded, and tries again", async () => {
        auditEvents.mockRejectedValueOnce(new Error("x"));
        render(<SuperAdminAuditLog />);
        expect((await screen.findByRole("alert")).textContent).toBe("Couldn't load the audit log.");
        fireEvent.click(screen.getByRole("button", { name: /^Try again/ }));
        expect(await screen.findByText("No audit events yet.")).toBeTruthy();
    });
});
