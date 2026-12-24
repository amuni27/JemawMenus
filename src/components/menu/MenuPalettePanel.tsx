import { useEffect, useRef, useState } from "react";
import { useBlocker } from "react-router-dom";
import menuPaletteApi, { type MenuPaletteSetting } from "../../api/menuPaletteApi";
import { errorMessage } from "../../utils/errorMessage";
import { CLASSIC, MENU_PALETTES, paletteName } from "../../utils/menuPalettes";
import Button from "../ui/Button";

type Props = {
    businessId: string;
    setting: MenuPaletteSetting;
    onSetting: (setting: MenuPaletteSetting) => void;
    /** The palette the preview shows; not published yet when it differs from the setting's */
    choice: string;
    onChoice: (id: string) => void;
    /** Pages under this path keep the choice (the preview's dishes) */
    previewPath: string;
};

const CLASSIC_SWATCH = { brand: "#047857", page: "#FFFFFF" };

/**
 * AGF-S2-41: the owner tries an approved palette on their own menu, then publishes it for all their menus or restores
 * Agafari Classic. Stays at the bottom of the screen, so the menu is visible while choosing.
 */
export default function MenuPalettePanel({ businessId, setting, onSetting, choice, onChoice, previewPath }: Props) {
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [done, setDone] = useState("");
    const headingRef = useRef<HTMLHeadingElement>(null);
    const unpublished = choice !== setting.palette;

    useEffect(() => headingRef.current?.focus({ preventScroll: true }), []);

    const blocker = useBlocker(({ nextLocation }) => unpublished && !nextLocation.pathname.startsWith(previewPath));
    useEffect(() => {
        if (blocker.state !== "blocked") return;
        if (window.confirm(`Leave without publishing? Your menus keep ${paletteName(setting.palette)}.`)) blocker.proceed();
        else blocker.reset();
    }, [blocker, setting.palette]);

    useEffect(() => {
        if (!unpublished) return;
        const warn = (e: BeforeUnloadEvent) => e.preventDefault();
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [unpublished]);

    async function publish(palette: string) {
        setSaving(true);
        setError("");
        setDone("");
        try {
            const { data } = await menuPaletteApi.publish(businessId, palette, setting.rowVersion);
            onSetting(data);
            onChoice(data.palette);
            setDone(`Published. Your menus now use ${paletteName(data.palette)}.`);
        } catch (err) {
            const conflict = (err as { response?: { data?: { code?: string } } }).response?.data?.code === "MENU_PALETTE_VERSION_CONFLICT";
            const latest = conflict ? await menuPaletteApi.get(businessId).then((res) => res.data, () => null) : null;
            if (latest) {
                onSetting(latest);
                setError(`The colors were changed in another tab or device. Your menus now use ${paletteName(latest.palette)}. Publish again to replace it.`);
            } else setError(errorMessage(err, "Couldn't publish the colors. Please try again."));
        } finally {
            setSaving(false);
        }
    }

    return (
        <section aria-labelledby="menu-colors" className="sticky bottom-0 z-40 border-t border-gray-300 bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.08)]">
            <div className="mx-auto max-w-4xl">
                <h2 id="menu-colors" ref={headingRef} tabIndex={-1} className="text-base font-bold text-gray-900 focus:outline-none">Menu colors</h2>
                <p className="text-xs text-gray-600">For all your menus. Guests see a change only after you publish.</p>
                <fieldset disabled={saving} className="min-w-0">
                    <legend className="sr-only">Palette</legend>
                    <div className="relative -mx-1 mt-2 flex gap-2 overflow-x-auto p-1">
                        {MENU_PALETTES.map((p) => {
                            const swatch = p.colors ?? CLASSIC_SWATCH;
                            const published = p.id === setting.palette;
                            return (
                                <label key={p.id} className="relative flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-900 hover:bg-gray-50 has-[:checked]:border-gray-900 has-[:checked]:ring-1 has-[:checked]:ring-gray-900 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-gray-900">
                                    <input type="radio" name="menu-palette" value={p.id} checked={choice === p.id} className="sr-only"
                                           onChange={() => { onChoice(p.id); setError(""); setDone(""); }}
                                           aria-label={published ? `${p.name}, published` : p.name} />
                                    <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-gray-300" style={{ backgroundColor: swatch.page }}>
                                        <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: swatch.brand }} />
                                    </span>
                                    <span aria-hidden="true">
                                        {p.name}
                                        {published && <span className="block text-xs font-normal text-gray-600">Published</span>}
                                    </span>
                                </label>
                            );
                        })}
                    </div>
                </fieldset>
                {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
                <p role="status" className={done ? "mt-2 text-sm font-medium text-gray-900" : "sr-only"}>{done}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                    <Button onClick={() => publish(choice)} disabled={saving || !unpublished}>Publish colors</Button>
                    {setting.palette !== CLASSIC && <Button variant="secondary" onClick={() => publish(CLASSIC)} disabled={saving}>Restore Agafari Classic</Button>}
                </div>
            </div>
        </section>
    );
}
