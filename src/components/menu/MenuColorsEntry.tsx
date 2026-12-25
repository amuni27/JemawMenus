import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import menuApi from "../../api/menuApi";
import menuPaletteApi, { type MenuPaletteSetting } from "../../api/menuPaletteApi";
import { paletteName } from "../../utils/menuPalettes";

// AGF-S2-41 (D-41-5): the two ways to the color choice in the menu preview. Both show nothing while the feature is off or
// the setting can't be read; the rest of the page isn't affected.

const colorsPath = (businessId: string, menuId: string) => `/${businessId}/admin/menus/${menuId}/preview?colors=1`;

function useEnabledSetting(businessId: string): MenuPaletteSetting | null {
    const [setting, setSetting] = useState<MenuPaletteSetting | null>(null);
    useEffect(() => {
        let alive = true;
        menuPaletteApi.get(businessId).then((res) => alive && setSetting(res.data.enabled ? res.data : null), () => alive && setSetting(null));
        return () => { alive = false; };
    }, [businessId]);
    return setting;
}

export function MenuColorsLink({ businessId, menuId, className }: { businessId: string; menuId: string; className: string }) {
    if (!useEnabledSetting(businessId)) return null;
    return <Link to={colorsPath(businessId, menuId)} className={className}>Menu colors</Link>;
}

export function MenuColorsCard({ businessId }: { businessId: string }) {
    const setting = useEnabledSetting(businessId);
    const enabled = setting !== null;
    const [firstMenu, setFirstMenu] = useState<string | null | undefined>(undefined); // null: the restaurant has no menu

    useEffect(() => {
        if (!enabled) return;
        let alive = true;
        menuApi.listMenus().then((res) => alive && setFirstMenu(res.data?.[0]?.id ?? null), () => alive && setFirstMenu(undefined));
        return () => { alive = false; };
    }, [enabled]);

    if (!setting) return null;
    return (
        <section aria-labelledby="account-menu-colors" className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            <h3 id="account-menu-colors" className="text-base font-semibold text-gray-900">Menu colors</h3>
            <p className="mt-2 text-sm text-gray-800">All your menus use <span className="font-medium">{paletteName(setting.palette)}</span>.</p>
            {firstMenu && <Link to={colorsPath(businessId, firstMenu)} className="mt-2 inline-block text-sm font-medium text-gray-900 underline">Change menu colors</Link>}
            {firstMenu === null && <p className="mt-2 text-sm text-gray-600">Create a menu first, then choose its colors.</p>}
        </section>
    );
}
