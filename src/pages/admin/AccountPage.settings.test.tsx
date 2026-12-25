// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "../../components/ui/ToastContext";

// AGF-S2-58: Account & Settings in the approved design (concept C): weekly hours on the page, read-only values marked, the
// windows' keyboard behavior and linked errors, the three phone defects, and a visible failed refresh.

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("../../app/context/AuthContext", () => ({ useAuth: () => auth.value }));
const api = vi.hoisted(() => ({ updateUser: vi.fn(), updateBusiness: vi.fn(), changePassword: vi.fn(), getBusinessHours: vi.fn(), updateBusinessHours: vi.fn() }));
vi.mock("../../api/profileApi", () => ({ profileApi: api }));

const { default: AccountPage } = await import("./AccountPage.tsx");

const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
const week = (open: Record<string, [string, string]>) => DAYS.map((d) => ({ dayOfWeek: d, isOpen: !!open[d], startTime: open[d]?.[0] ?? null, endTime: open[d]?.[1] ?? null }));
const refresh = vi.fn();

function show(business: Record<string, unknown> = {}, user: Record<string, unknown> = {}) {
    auth.value = {
        user: { id: "u1", fullName: "Demo Owner", email: "owner@example.com", role: "VENUE", phoneNumber: "+251911000001", ...user },
        business: { id: "biz-1", name: "Abol Cafe", currency: "ETB", country: "ET", businessPhone: "+251111000000", customSubdomain: "abol.example.test", ...business },
        refresh,
    };
    return render(<ToastProvider><MemoryRouter><AccountPage /></MemoryRouter></ToastProvider>);
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const field = (name: string | RegExp) => screen.getByLabelText(name) as HTMLInputElement;
const type = (name: string | RegExp, value: string) => fireEvent.change(field(name), { target: { value } });
const described = (input: HTMLElement) => (input.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent).join(" ");
const hours = () => Array.from(screen.getByRole("table", { name: "Opening hours" }).querySelectorAll("tr")).map((r) => r.textContent);

beforeEach(() => {
    refresh.mockReset().mockResolvedValue(true);
    Object.values(api).forEach((m) => m.mockReset().mockResolvedValue({ data: {} }));
});
afterEach(cleanup);

describe("the page", () => {
    it("shows the week: normal, closed and past midnight", () => {
        show({ businessHours: week({ MONDAY: ["07:00", "21:00"], FRIDAY: ["18:00", "02:00"], SATURDAY: ["18:00", "00:00"] }) });
        expect(hours()).toEqual(["Monday07:00 – 21:00", "TuesdayClosed", "WednesdayClosed", "ThursdayClosed", "Friday18:00 – 02:00 next day", "Saturday18:00 – 00:00", "SundayClosed"]);
    });

    it("says so for 24/7, for no hours, and for hours it doesn't know", () => {
        show({ open24_7: true, businessHours: week({}) });
        expect(screen.getByText("Open 24/7")).toBeTruthy();
        expect(screen.queryByRole("table")).toBeNull();
        cleanup();
        show({ businessHours: [] });
        expect(screen.getByText("No hours added yet")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Add hours" })).toBeTruthy();
        cleanup();
        show(); // a session saved before the hours were read
        expect(screen.queryByText("No hours added yet")).toBeNull();
        expect(screen.getByRole("button", { name: "Edit business hours" })).toBeTruthy();
    });

    it("marks what can't be changed and offers no control for it; no role code and no made-up date", () => {
        show();
        expect(screen.getAllByText("Can't be changed here")).toHaveLength(2); // country with subdomain, email
        for (const label of ["Country", "Subdomain", "Email"]) expect(within(screen.getByText(label).parentElement!).queryByRole("button")).toBeNull();
        expect(document.body.textContent).not.toMatch(/VENUE|Last updated/);
    });

    it("gives every control its own name", () => {
        show({ logoUrl: "https://images.example.test/a.png", businessHours: week({}) });
        const names = screen.getAllByRole("button").map((b) => b.textContent);
        expect(names).toEqual(["Change logo", "Copy link", "Edit restaurant details", "Edit business hours", "Edit your account", "Change password"]);
    });

    it("says when the latest settings couldn't be loaded, keeps the known ones, and tries again", async () => {
        refresh.mockResolvedValue(false);
        show();
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("We couldn't load your latest settings.");
        expect(screen.getAllByText("Abol Cafe").length).toBeGreaterThan(0);
        refresh.mockResolvedValue(true);
        fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
        await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
        expect(refresh).toHaveBeenCalledTimes(2);
    });
});

describe("the windows", () => {
    it.each([
        ["Edit your account", "Edit your account"], ["Edit restaurant details", "Edit restaurant details"], ["Add logo", "Add logo"],
        ["Edit business hours", "Edit business hours"], ["Change password", "Change password"],
    ])("%s: a named dialog that takes the focus and gives it back", async (button, title) => {
        show({ open24_7: true });
        const opener = screen.getByRole("button", { name: button });
        opener.focus();
        fireEvent.click(opener);
        const dialog = screen.getByRole("dialog", { name: title });
        expect(dialog.getAttribute("aria-modal")).toBe("true");
        expect(dialog.contains(document.activeElement)).toBe(true);
        expect(within(dialog).getByRole("button", { name: "Close" })).toBeTruthy();
        fireEvent.keyDown(document, { key: "Escape" });
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(document.activeElement).toBe(opener);
    });

    it("can't be closed or sent twice while saving; a failure keeps what was typed", async () => {
        let fail: (e: unknown) => void = () => {};
        api.updateUser.mockReturnValue(new Promise((_, reject) => { fail = reject; }));
        show();
        press("Edit your account");
        type("Full name", "New Name");
        press("Save changes");
        expect((screen.getByRole("button", { name: "Saving…" }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.keyDown(document, { key: "Escape" });
        expect(screen.getByRole("dialog")).toBeTruthy();
        fail({ code: "ERR_NETWORK" });
        expect((await screen.findByRole("alert")).textContent).toContain("Could not reach the server. Check your connection and try again.");
        expect(field("Full name").value).toBe("New Name");
        expect(api.updateUser).toHaveBeenCalledTimes(1);
    });

    it("starts fresh each time it opens", () => {
        show();
        press("Edit your account");
        type("Full name", "Not saved");
        press("Cancel");
        press("Edit your account");
        expect(field("Full name").value).toBe("Demo Owner");
        expect(api.updateUser).not.toHaveBeenCalled();
    });
});

describe("your account", () => {
    it("sends what it sent before for an ordinary change", async () => {
        show();
        press("Edit your account");
        type("Full name", " New Name ");
        press("Save changes");
        await waitFor(() => expect(api.updateUser).toHaveBeenCalledWith({ fullName: "New Name", phoneNumber: "+251911000001" }));
        expect(await screen.findByText("Profile updated")).toBeTruthy();
    });

    it("removes a cleared phone (defect 1), and sends none when there was none", async () => {
        show();
        press("Edit your account");
        type("Phone (optional)", "");
        press("Save changes");
        await waitFor(() => expect(api.updateUser).toHaveBeenCalledWith({ fullName: "Demo Owner", phoneNumber: "" }));
        cleanup();
        show({}, { phoneNumber: null });
        press("Edit your account");
        press("Save changes");
        await waitFor(() => expect(api.updateUser).toHaveBeenLastCalledWith({ fullName: "Demo Owner", phoneNumber: undefined }));
    });

    it("saves for an owner with a US phone (defect 3)", async () => {
        show({}, { phoneNumber: "+12125550100" });
        press("Edit your account");
        type("Full name", "New Name");
        press("Save changes");
        await waitFor(() => expect(api.updateUser).toHaveBeenCalledWith({ fullName: "New Name", phoneNumber: "+12125550100" }));
    });

    it("shows every problem at its field and moves to the first", async () => {
        show();
        press("Edit your account");
        type("Full name", " ");
        type("Phone (optional)", "+25191");
        press("Save changes");
        expect(described(field("Full name"))).toBe("Full name is required");
        expect(described(field("Phone (optional)"))).toBe("Enter a valid Ethiopian or US phone number.");
        await waitFor(() => expect(document.activeElement).toBe(field("Full name")));
        expect(api.updateUser).not.toHaveBeenCalled();
    });
});

describe("restaurant details", () => {
    it("refuses to clear the phone (defect 2)", async () => {
        show();
        press("Edit restaurant details");
        type("Restaurant phone", "");
        press("Save changes");
        expect(described(field("Restaurant phone"))).toContain("Enter a valid Ethiopian phone number.");
        await waitFor(() => expect(document.activeElement).toBe(field("Restaurant phone")));
        expect(api.updateBusiness).not.toHaveBeenCalled();
    });

    it("sends what it sent before, and says what was updated", async () => {
        show();
        press("Edit restaurant details");
        type("Restaurant name", " New Cafe ");
        press("Save changes");
        await waitFor(() => expect(api.updateBusiness).toHaveBeenCalledWith("biz-1", { name: "New Cafe", businessPhone: "+251111000000", currency: undefined }));
        expect(await screen.findByText("Restaurant details updated")).toBeTruthy();
    });

    it("needs a name", () => {
        show();
        press("Edit restaurant details");
        type("Restaurant name", "");
        press("Save changes");
        expect(described(field("Restaurant name"))).toBe("Restaurant name is required");
        expect(api.updateBusiness).not.toHaveBeenCalled();
    });
});

describe("password", () => {
    const fill = (current: string, next: string, again = next) => { type("Current password", current); type("New password", next); type("Confirm new password", again); };

    it("shows the rules, and each problem at its field", () => {
        show();
        press("Change password");
        expect(described(field("New password"))).toContain("At least 8 characters");
        const dialog = screen.getByRole("dialog");
        fireEvent.click(within(dialog).getByRole("button", { name: "Change password" }));
        expect(described(field("Current password"))).toBe("Current password is required");
        fill("old", "short", "other");
        fireEvent.click(within(dialog).getByRole("button", { name: "Change password" }));
        expect(described(field("New password"))).toContain("Password must be 8-72 characters");
        expect(described(field("Confirm new password"))).toBe("Passwords do not match");
        expect(api.changePassword).not.toHaveBeenCalled();
    });

    it("shows a wrong current password at that field until it changes", async () => {
        api.changePassword.mockRejectedValue({ response: { status: 400, data: { message: "Current password is incorrect" } } });
        show();
        press("Change password");
        fill("wrong", "N3w-Passw0rd");
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Change password" }));
        await waitFor(() => expect(described(field("Current password"))).toBe("Current password is incorrect"));
        await waitFor(() => expect(document.activeElement).toBe(field("Current password")));
        type("Current password", "right");
        expect(described(field("Current password"))).toBe("");
    });
});
