// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

// AGF-S2-62: the Super Admin turns menu colors on or off for all restaurants, after a confirmation that names what guests see.

const menuColors = vi.fn();
const turnMenuColors = vi.fn();
vi.mock("../../api/adminApi", async (orig) => ({ ...(await orig<typeof import("../../api/adminApi")>()), adminApi: { menuColors, turnMenuColors } }));

const { default: SuperAdminMenuColors } = await import("./SuperAdminMenuColors.tsx");

const never = { released: true, enabled: false, restaurantsWithColors: 0 };
const on = { released: true, enabled: true, rowVersion: 4, changedAt: "2026-12-20T10:00:00Z", changedBy: "r***@admin.test", restaurantsWithColors: 3 };
const off = { ...on, enabled: false, rowVersion: 5 };
const refused = (status: number, message: string) => ({ response: { status, data: { message } } });

beforeEach(() => {
    menuColors.mockReset().mockResolvedValue({ data: never });
    turnMenuColors.mockReset();
});
afterEach(cleanup);

const open = async (state: object, button: "Turn on" | "Turn off") => {
    menuColors.mockResolvedValue({ data: state });
    render(<SuperAdminMenuColors />);
    fireEvent.click(await screen.findByRole("button", { name: button }));
    return screen.getByRole("dialog");
};
const confirm = (name: string) => fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name }));

describe("Super Admin menu colors", () => {
    it("starts off, with nobody's change and no saved colors", async () => {
        render(<SuperAdminMenuColors />);
        const card = await screen.findByRole("region", { name: "For all restaurants" });
        expect(within(card).getByText("Off")).toBeTruthy();
        expect(card.textContent).toContain("Never changed");
        expect(card.textContent).toContain("Restaurants with their own colors0");
        expect(within(card).getByRole("button", { name: "Turn on" })).toBeTruthy();
    });

    it("shows who changed it last and turns it on after a confirmation that names the restaurants", async () => {
        turnMenuColors.mockResolvedValue({ data: { ...on, rowVersion: 6 } });
        const dialog = await open(off, "Turn on");
        expect(screen.getByRole("region", { name: "For all restaurants" }).textContent).toContain("by r***@admin.test");
        expect(dialog.getAttribute("aria-label")).toBe("Turn on menu colors?");
        expect(dialog.textContent).toContain("3 restaurants have their own colors saved. Their guests see them right away.");
        expect(turnMenuColors).not.toHaveBeenCalled();
        confirm("Turn on");
        expect((await screen.findByRole("status")).textContent).toBe("Menu colors are now on.");
        expect(turnMenuColors).toHaveBeenCalledWith(true, 5);
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(screen.getByRole("button", { name: "Turn off" })).toBeTruthy();
    });

    it("sends no version for the first change, and says that no menu changes yet", async () => {
        turnMenuColors.mockResolvedValue({ data: { ...on, restaurantsWithColors: 0 } });
        const dialog = await open(never, "Turn on");
        expect(dialog.textContent).toContain("No restaurant has its own colors yet, so no menu changes now.");
        confirm("Turn on");
        await screen.findByRole("status");
        expect(turnMenuColors).toHaveBeenCalledWith(true, null);
    });

    it("says that turning it off brings back Agafari Classic and keeps the choices", async () => {
        turnMenuColors.mockResolvedValue({ data: off });
        const dialog = await open({ ...on, restaurantsWithColors: 1 }, "Turn off");
        expect(dialog.textContent).toContain("All menus return to Agafari Classic right away, and owners can't choose colors.");
        expect(dialog.textContent).toContain("1 restaurant has its own colors. The choice is kept and returns when you turn this on again.");
        confirm("Turn off");
        expect((await screen.findByRole("status")).textContent).toBe("Menu colors are now off.");
        expect(turnMenuColors).toHaveBeenCalledWith(false, 4);
    });

    it("changes nothing when it is cancelled", async () => {
        await open(on, "Turn off");
        confirm("Cancel");
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(turnMenuColors).not.toHaveBeenCalled();
    });

    it("can't be changed while the feature isn't released on the server", async () => {
        menuColors.mockResolvedValue({ data: { ...on, released: false } });
        render(<SuperAdminMenuColors />);
        const card = await screen.findByRole("region", { name: "For all restaurants" });
        expect(within(card).getByText("Not released")).toBeTruthy();
        expect(card.textContent).toContain("Menu colors aren't released on this server, so every menu uses Agafari Classic.");
        expect(within(card).queryByRole("button")).toBeNull();
    });

    it("after a conflict shows the state another admin left", async () => {
        turnMenuColors.mockRejectedValue(refused(409, "Another admin changed this setting. Reload and try again."));
        await open(off, "Turn on");
        menuColors.mockResolvedValue({ data: { ...off, rowVersion: 7, changedBy: "s***@admin.test" } });
        confirm("Turn on");
        expect((await screen.findByRole("alert")).textContent).toBe("Another admin changed this setting. Menu colors are off. Check below and try again if needed.");
        expect(screen.getByRole("region", { name: "For all restaurants" }).textContent).toContain("s***@admin.test");
        turnMenuColors.mockResolvedValue({ data: on });
        fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
        confirm("Turn on");
        await screen.findByRole("status");
        expect(turnMenuColors).toHaveBeenLastCalledWith(true, 7);
    });

    it("when only the answer was lost, says what is true now", async () => {
        turnMenuColors.mockRejectedValue(new Error("Network Error"));
        await open(off, "Turn on");
        menuColors.mockResolvedValue({ data: on });
        confirm("Turn on");
        expect((await screen.findByRole("status")).textContent).toBe("Menu colors are now on.");
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("when the state can't be read after a failure, it doesn't show an old one", async () => {
        turnMenuColors.mockRejectedValue(new Error("Network Error"));
        await open(off, "Turn on");
        menuColors.mockRejectedValue(new Error("Network Error"));
        confirm("Turn on");
        const retry = await screen.findByRole("button", { name: /^Try again/ });
        expect(screen.queryByRole("region", { name: "For all restaurants" })?.textContent ?? "").not.toContain("Turn on");
        menuColors.mockResolvedValue({ data: off });
        fireEvent.click(retry);
        expect(await screen.findByRole("button", { name: "Turn on" })).toBeTruthy();
    });

    it("offers to try again when loading fails", async () => {
        menuColors.mockRejectedValueOnce(new Error("Network Error"));
        render(<SuperAdminMenuColors />);
        fireEvent.click(await screen.findByRole("button", { name: /^Try again/ }));
        expect(await screen.findByRole("button", { name: "Turn on" })).toBeTruthy();
    });
});
