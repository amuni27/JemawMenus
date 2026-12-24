// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// AGF-S2-41 (D-41-5): two ways to the color choice, both hidden while the feature is off or can't be read.

const palette = { get: vi.fn() };
vi.mock("../../api/menuPaletteApi", () => ({ default: palette }));
const listMenus = vi.fn();
vi.mock("../../api/menuApi", () => ({ default: { listMenus } }));
const { MenuColorsCard, MenuColorsLink } = await import("./MenuColorsEntry");

const setting = (enabled: boolean) => ({ data: { enabled, palette: "honey", rowVersion: 1 } });
beforeEach(() => { palette.get.mockReset(); listMenus.mockReset().mockResolvedValue({ data: [{ id: "m1" }, { id: "m2" }] }); });
afterEach(cleanup);
const show = (what: React.ReactNode) => render(<MemoryRouter>{what}</MemoryRouter>);

describe("ways to the menu colors", () => {
    it("links from a menu to its preview with the colors open", async () => {
        palette.get.mockResolvedValue(setting(true));
        show(<MenuColorsLink businessId="biz-1" menuId="m9" className="x" />);
        expect((await screen.findByRole("link", { name: "Menu colors" })).getAttribute("href")).toBe("/biz-1/admin/menus/m9/preview?colors=1");
    });

    it("shows the published palette in the account and links to the first menu", async () => {
        palette.get.mockResolvedValue(setting(true));
        show(<MenuColorsCard businessId="biz-1" />);
        expect(await screen.findByText("Honey")).toBeTruthy();
        expect((await screen.findByRole("link", { name: "Change menu colors" })).getAttribute("href")).toBe("/biz-1/admin/menus/m1/preview?colors=1");
    });

    it("asks for a menu first when there is none", async () => {
        palette.get.mockResolvedValue(setting(true));
        listMenus.mockResolvedValue({ data: [] });
        show(<MenuColorsCard businessId="biz-1" />);
        expect(await screen.findByText("Create a menu first, then choose its colors.")).toBeTruthy();
        expect(screen.queryByRole("link")).toBeNull();
    });

    it.each([["off", () => palette.get.mockResolvedValue(setting(false))], ["unreadable", () => palette.get.mockRejectedValue(new Error("404"))]])("shows nothing while %s", async (_, arrange) => {
        arrange();
        const { container } = show(<><MenuColorsLink businessId="biz-1" menuId="m1" className="x" /><MenuColorsCard businessId="biz-1" /></>);
        await waitFor(() => expect(palette.get).toHaveBeenCalledTimes(2));
        await Promise.resolve();
        expect(container.innerHTML).toBe("");
        expect(listMenus).not.toHaveBeenCalled();
    });
});
