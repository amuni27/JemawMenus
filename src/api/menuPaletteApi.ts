import apiAuth from "../services/apiAuth.ts";

// AGF-S2-41: the signed-in owner's published menu palette, by name only (another restaurant is refused by the backend).
// rowVersion is null until one is published; an outdated version is refused with MENU_PALETTE_VERSION_CONFLICT.
export type MenuPaletteSetting = { enabled: boolean; palette: string; rowVersion: number | null };

const path = (businessId: string) => `/business/${encodeURIComponent(businessId)}/menu-palette`;

const menuPaletteApi = {
    get(businessId: string) {
        return apiAuth.get<MenuPaletteSetting>(path(businessId));
    },
    publish(businessId: string, palette: string, rowVersion: number | null) {
        return apiAuth.put<MenuPaletteSetting>(path(businessId), { palette, rowVersion });
    },
};

export default menuPaletteApi;
