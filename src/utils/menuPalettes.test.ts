import { describe, expect, it } from "vitest";
import { MENU_PALETTES, paletteName, paletteProps, TEXT_SECONDARY } from "./menuPalettes";

// AGF-S2-41: the approved palettes (token specification, 2026-12-24) and their calculated contrast (AC2, AC4).

/** Name: brand, hover, page, card border, picks, picks border, specials, specials border, selected, selected border. */
const APPROVED: Record<string, string[]> = {
    "Coffee House": ["#6F4E37", "#573D2B", "#FAF6F1", "#E6DACD", "#FFF3D0", "#E8CB84", "#FDE8EC", "#F0B7C2", "#F3EAE1", "#D9C3AE"],
    "Berbere": ["#A0410D", "#80340A", "#FFF7F2", "#EEDCD2", "#FFF1C2", "#E6C766", "#FCE4EE", "#EDA9C2", "#FBEBE4", "#E5B9A8"],
    "Blue Nile": ["#1E3A8A", "#172C69", "#F2F5FC", "#D5DDF0", "#FFF6D6", "#E6CC7D", "#FDE9EE", "#F0B8C6", "#E6ECFA", "#B4C3EA"],
    "Honey": ["#8A5A00", "#6E4800", "#F7F1E3", "#E3D7BC", "#FFF4BF", "#DDB84B", "#FDE8EA", "#EFB5BC", "#F6EBCF", "#D9BF82"],
    "Jacaranda": ["#7E2F86", "#642369", "#FAF4FB", "#E8D8EA", "#FFF5D2", "#E7CB7C", "#FEE6E8", "#F2B2B9", "#F6E8F7", "#DDB6E0"],
};

const channel = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: string, b: string) => {
    const [x, y] = [luminance(a), luminance(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const presets = MENU_PALETTES.filter((p) => p.id !== "classic");

describe("approved menu palettes", () => {
    it("are exactly the six approved ones, Agafari Classic first", () => {
        expect(MENU_PALETTES.map((p) => [p.id, p.name])).toEqual([
            ["classic", "Agafari Classic"], ["coffee-house", "Coffee House"], ["berbere", "Berbere"],
            ["blue-nile", "Blue Nile"], ["honey", "Honey"], ["jacaranda", "Jacaranda"],
        ]);
    });

    it.each(presets.map((p) => [p.name, p] as const))("%s has the approved values", (name, p) => {
        const c = p.colors!;
        expect([c.brand, c["brand-hover"], c.page, c["card-border"], c.picks, c["picks-border"], c.specials, c["specials-border"], c.selected, c["selected-border"]])
            .toEqual(APPROVED[name]);
    });

    it("sets nothing at all for Classic, a missing name and an unknown name", () => {
        for (const id of ["classic", undefined, null, "", "midnight", "constructor", "#ff0000"]) expect(paletteProps(id), String(id)).toEqual({});
    });

    it("sets the palette's name and its ten colors for a preset", () => {
        const props = paletteProps("blue-nile");
        expect(props["data-menu-palette"]).toBe("blue-nile");
        expect(Object.keys(props.style!)).toHaveLength(10);
        expect(props.style).toMatchObject({ "--mp-brand": "#1E3A8A", "--mp-page": "#F2F5FC" });
    });

    it("names every palette, and calls an unknown one Agafari Classic", () => {
        expect(paletteName("honey")).toBe("Honey");
        expect(paletteName("midnight")).toBe("Agafari Classic");
    });

    it.each(presets.map((p) => [p.name, p.colors!] as const))("%s is readable: text 4.5:1, controls and focus 3:1", (_, c) => {
        const white = "#FFFFFF", text = "#111827", surfaces = [c.page, c.picks, c.specials, c.selected, white];
        const pairs: [string, string, string, number][] = [
            ["button text", white, c.brand, 4.5], ["button text, hover", white, c["brand-hover"], 4.5],
            ["Get Directions", c.brand, "#F9FAFB", 4.5], ["button on the page", c.brand, c.page, 3], ["check mark", c.brand, c.selected, 3],
            ["allergens on the page", "#B91C1C", c.page, 4.5], ["special price on the page", "#9F1239", c.page, 4.5], ["special price on Specials", "#9F1239", c.specials, 4.5],
            ...surfaces.flatMap((s): [string, string, string, number][] => [["text", text, s, 4.5], ["small text", TEXT_SECONDARY, s, 4.5], ["focus outline", text, s, 3]]),
        ];
        for (const [what, a, b, least] of pairs) expect(contrast(a, b), `${what}: ${a} on ${b}`).toBeGreaterThanOrEqual(least);
    });
});
