import { Utensils } from "lucide-react";
import { formatPrice } from "../../utils/currency";
import { scheduleChangePayload, scheduleCreatePayload, scheduleDraftOf } from "../../utils/specialSchedule";
import type { DishOption, Special, SpecialPayload } from "../../types/special";
import Field from "./Field";
import SpecialWindow, { type CommonDraft, type WindowProps } from "./SpecialWindow";
import { byMenu, percentLess } from "./specialsData";

// AGF-S2-25 (checkpoint A): create or edit a dish special (D-S2-25-1, -4, -8, -9). AGF-S2-61: in the approved design, with the
// same fields, rules and messages. Render it only while it is open.

type Props = WindowProps & { dishes: DishOption[]; special?: Special; currency?: string; onSave: (payload: SpecialPayload) => Promise<void> };
type Draft = CommonDraft & { menuItemId: string; specialPrice: string };

const draftOf = (s?: Special): Draft => ({
    menuItemId: s?.menuItemId ?? "", specialPrice: s?.specialPrice != null ? String(s.specialPrice) : "", note: s?.note ?? "", noteAm: s?.noteAm ?? "", schedule: scheduleDraftOf(s),
});

export default function SpecialDialog({ dishes, special, currency, onSave, ...frame }: Props) {
    const was = draftOf(special);
    // While the dishes load, or if they can't be loaded, the special's own dish is still there to edit
    const options = special?.itemName && !dishes.some((d) => d.id === special.menuItemId)
        ? [{ id: special.menuItemId, name: special.itemName, price: special.regularPrice, menuId: special.menuId, menuName: special.menuName }, ...dishes] : dishes;
    const dishOf = (draft: Draft) => options.find((d) => d.id === draft.menuItemId);

    const check = (draft: Draft) => {
        const e: Record<string, string> = {}, price = Number(draft.specialPrice), dish = dishOf(draft);
        if (!draft.menuItemId) e.menuItemId = "Choose a dish.";
        if (draft.specialPrice.trim() === "" || Number.isNaN(price)) e.specialPrice = "Enter the special price.";
        else if (price < 0) e.specialPrice = "The special price can't be negative.";
        else if (dish && price >= dish.price) e.specialPrice = `The special price must be lower than the regular price (${formatPrice(dish.price, currency)}).`;
        return e;
    };

    const payload = (draft: Draft): SpecialPayload => {
        const note = draft.note.trim(), noteAm = draft.noteAm.trim();
        if (!special) return { menuItemId: draft.menuItemId, specialPrice: Number(draft.specialPrice), ...(note && { note }), ...(noteAm && { noteAm }), ...scheduleCreatePayload(draft.schedule) };
        const p: SpecialPayload = {};
        if (draft.menuItemId !== was.menuItemId) p.menuItemId = draft.menuItemId;
        if (Number(draft.specialPrice) !== Number(was.specialPrice)) p.specialPrice = Number(draft.specialPrice);
        if (note !== was.note) p.note = note;
        if (noteAm !== was.noteAm) p.noteAm = noteAm;
        return { ...p, ...scheduleChangePayload(draft.schedule, was.schedule) };
    };

    return (
        <SpecialWindow {...frame} idPrefix="special" what="dish" paused={special && !!special.paused} was={was} check={check}
                       sent={(d) => ({ menuItemId: d.menuItemId, specialPrice: d.specialPrice })} onSave={(d) => onSave(payload(d))}>
            {(draft, set, errorFor) => {
                const dish = dishOf(draft), price = Number(draft.specialPrice), less = dish && draft.specialPrice.trim() && price >= 0 && price < dish.price;
                const percent = less && percentLess(dish.price, price);
                return (
                    <>
                        <h3>Dish and price</h3>
                        <Field id="special-dish" label="Dish" error={errorFor("menuItemId", draft.menuItemId)}>
                            {(props) => (
                                <select {...props} value={draft.menuItemId} onChange={(e) => set("menuItemId", e.target.value)}>
                                    <option value="">{frame.choices === "loading" ? "Loading dishes…" : "Choose a dish"}</option>
                                    {byMenu(options).map((m) => (
                                        <optgroup key={m.id} label={m.name}>
                                            {m.options.map((d) => <option key={d.id} value={d.id}>{`${d.name} · ${formatPrice(d.price, currency)}`}</option>)}
                                        </optgroup>
                                    ))}
                                </select>
                            )}
                        </Field>
                        <div className="sp-two">
                            <Field id="special-price" label={`Special price (${currency ?? "ETB"})`} error={errorFor("specialPrice", draft.specialPrice)}>
                                {(props) => <input {...props} inputMode="decimal" value={draft.specialPrice} onChange={(e) => set("specialPrice", e.target.value)} />}
                            </Field>
                        </div>
                        {less ? (
                            <div className="sp-sum"><Utensils aria-hidden="true" /><p>Guests pay <b>{formatPrice(price, currency)}</b> instead of {formatPrice(dish.price, currency)}{percent && ` (${percent})`}.</p></div>
                        ) : dish && <p className="mf-help">Regular price: {formatPrice(dish.price, currency)}</p>}
                    </>
                );
            }}
        </SpecialWindow>
    );
}
