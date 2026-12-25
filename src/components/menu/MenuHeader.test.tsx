// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GuestLanguageContext } from "../../utils/guestLanguage";
import { MenuHeader } from "./MenuHeader";

// AGF-S2-43: the guest header's compact row (logo, name, order-list button). How it sticks is checked in the browser (J44).
const show = (wide?: boolean) => {
    if (wide !== undefined) vi.stubGlobal("matchMedia", () => ({ matches: wide, addEventListener() {}, removeEventListener() {} }));
    render(
        <GuestLanguageContext.Provider value={{ lang: "en", available: true, setLang: () => {} }}>
            <MenuHeader businessName="Abol Cafe" menus={[]} activeMenuId={null} handleSelectMenu={() => {}} loading={false} orderCount={3} />
        </GuestLanguageContext.Provider>
    );
    return document.querySelector<HTMLElement>("[data-guest-row]")!;
};
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("MenuHeader compact row", () => {
    it.each([undefined, false, true])("holds the name and the only order-list button, with one language switch (wide: %s)", (wide) => {
        const row = show(wide);
        expect(within(row).getByText("Abol Cafe")).toBeTruthy();
        expect(within(row).getByRole("button", { name: "View order" }).textContent).toBe("3");
        expect(screen.getAllByRole("button", { name: "View order" })).toHaveLength(1);
        const languages = screen.getAllByRole("group", { name: "Menu language" });
        expect(languages).toHaveLength(1);
        expect(row.contains(languages[0]), "in the row only where there is room").toBe(wide === true);
        expect(within(row).queryByRole("button", { name: "Select menu category" })).toBeNull();
    });
});

it("palette rules never reach Agafari Classic", () => {
    const rules = readFileSync("src/components/menu/menuPalettes.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("}").map((r) => r.split("{")[0].trim()).filter(Boolean);
    expect(rules.filter((r) => !/^\[data-(menu-palette|choosing-colors)\]/.test(r))).toEqual([]);
});
