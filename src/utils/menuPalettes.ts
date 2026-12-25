import type { CSSProperties } from "react";

// AGF-S2-41: the approved guest menu palettes (token specification, 2026-12-24). The backend stores only the id. Agafari
// Classic has no colors here on purpose: without a palette nothing is set and the page keeps its own colors exactly.
// Allergen, special, sold-out, open/closed, dietary and ad colors are fixed and never part of a palette.
// menuPalettes.css says where each color is used.

type PaletteColors = Record<"brand" | "brand-hover" | "page" | "card-border" | "picks" | "picks-border" | "specials" | "specials-border" | "selected" | "selected-border", string>;
export type MenuPalette = { id: string; name: string; colors?: PaletteColors };

const colors = (brand: string, brandHover: string, page: string, cardBorder: string, picks: string, picksBorder: string,
                specials: string, specialsBorder: string, selected: string, selectedBorder: string): PaletteColors =>
    ({ brand, "brand-hover": brandHover, page, "card-border": cardBorder, picks, "picks-border": picksBorder, specials, "specials-border": specialsBorder, selected, "selected-border": selectedBorder });

export const CLASSIC = "classic";
/** Small text on a colored background; the same in every palette (menuPalettes.css). */
export const TEXT_SECONDARY = "#4B5563";

export const MENU_PALETTES: readonly MenuPalette[] = [
    { id: CLASSIC, name: "Agafari Classic" },
    { id: "coffee-house", name: "Coffee House", colors: colors("#6F4E37", "#573D2B", "#FAF6F1", "#E6DACD", "#FFF3D0", "#E8CB84", "#FDE8EC", "#F0B7C2", "#F3EAE1", "#D9C3AE") },
    { id: "berbere", name: "Berbere", colors: colors("#A0410D", "#80340A", "#FFF7F2", "#EEDCD2", "#FFF1C2", "#E6C766", "#FCE4EE", "#EDA9C2", "#FBEBE4", "#E5B9A8") },
    { id: "blue-nile", name: "Blue Nile", colors: colors("#1E3A8A", "#172C69", "#F2F5FC", "#D5DDF0", "#FFF6D6", "#E6CC7D", "#FDE9EE", "#F0B8C6", "#E6ECFA", "#B4C3EA") },
    { id: "honey", name: "Honey", colors: colors("#8A5A00", "#6E4800", "#F7F1E3", "#E3D7BC", "#FFF4BF", "#DDB84B", "#FDE8EA", "#EFB5BC", "#F6EBCF", "#D9BF82") },
    { id: "jacaranda", name: "Jacaranda", colors: colors("#7E2F86", "#642369", "#FAF4FB", "#E8D8EA", "#FFF5D2", "#E7CB7C", "#FEE6E8", "#F2B2B9", "#F6E8F7", "#DDB6E0") },
];

const find = (id?: string | null) => MENU_PALETTES.find((p) => p.id === id);

/** An unknown name is Agafari Classic, as guests see it. */
export const paletteName = (id?: string | null) => (find(id) ?? MENU_PALETTES[0]).name;

/** The guest page's attributes for a palette; none for Classic or an unknown name. */
export function paletteProps(id?: string | null): { "data-menu-palette"?: string; style?: CSSProperties } {
    const palette = find(id);
    if (!palette?.colors) return {};
    return { "data-menu-palette": palette.id, style: Object.fromEntries(Object.entries(palette.colors).map(([k, v]) => [`--mp-${k}`, v])) as CSSProperties };
}
