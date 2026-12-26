import { Layers } from "lucide-react";
import { formatPrice } from "../../utils/currency";
import { many } from "../dashboard/dashboardData";
import { scheduleChangePayload, scheduleCreatePayload, scheduleDraftOf } from "../../utils/specialSchedule";
import type { CategoryOption, CategorySpecial, CategorySpecialPayload, DishOption } from "../../types/special";
import Field from "./Field";
import SpecialWindow, { type CommonDraft, type WindowProps } from "./SpecialWindow";
import { byMenu, categoryPrice } from "./specialsData";

// AGF-S2-36 (checkpoint A): create or edit a category special (D-CS-3, -4, -5): a whole-number percentage off every eligible
// dish of one category. AGF-S2-61: in the approved design, with the same fields, rules and messages. Render it only while open.

type Props = WindowProps & {
    categories: CategoryOption[];
    /** To show what the discount means; without them the window works the same */
    dishes?: DishOption[];
    /** Dishes with their own special, which wins while it runs */
    ownSpecials?: string[];
    currency?: string;
    special?: CategorySpecial;
    onSave: (payload: CategorySpecialPayload) => Promise<void>;
};
type Draft = CommonDraft & { categoryId: string; percent: string };

const valid = (percent: string) => /^\d+$/.test(percent.trim()) && Number(percent) >= 1 && Number(percent) <= 90;
const draftOf = (s?: CategorySpecial): Draft => ({
    categoryId: s?.categoryId ?? "", percent: s?.discountPercent != null ? String(s.discountPercent) : "", note: s?.note ?? "", noteAm: s?.noteAm ?? "", schedule: scheduleDraftOf(s),
});

export default function CategorySpecialDialog({ categories, dishes = [], ownSpecials = [], currency, special, onSave, ...frame }: Props) {
    const was = draftOf(special);
    const options = special?.categoryName && !categories.some((c) => c.id === special.categoryId)
        ? [{ id: special.categoryId, name: special.categoryName, menuId: special.menuId, menuName: special.menuName }, ...categories] : categories;

    const check = (draft: Draft) => {
        const e: Record<string, string> = {};
        if (!draft.categoryId) e.categoryId = "Choose a category.";
        if (draft.percent.trim() === "") e.discountPercent = "Enter the discount percentage.";
        else if (!valid(draft.percent)) e.discountPercent = "Use a whole number from 1 to 90.";
        return e;
    };

    const payload = (draft: Draft): CategorySpecialPayload => {
        const note = draft.note.trim(), noteAm = draft.noteAm.trim();
        if (!special) return { categoryId: draft.categoryId, discountPercent: Number(draft.percent), ...(note && { note }), ...(noteAm && { noteAm }), ...scheduleCreatePayload(draft.schedule) };
        const p: CategorySpecialPayload = {};
        if (draft.categoryId !== was.categoryId) p.categoryId = draft.categoryId;
        if (Number(draft.percent) !== Number(was.percent)) p.discountPercent = Number(draft.percent);
        if (note !== was.note) p.note = note;
        if (noteAm !== was.noteAm) p.noteAm = noteAm;
        return { ...p, ...scheduleChangePayload(draft.schedule, was.schedule) };
    };

    /** e.g. "20% off 4 dishes with a price, for example Tiramisu for ETB 120.00 instead of ETB 150.00." */
    const effect = (draft: Draft) => {
        const inside = dishes.filter((d) => d.categoryId === draft.categoryId && d.price > 0 && (d.status === "AVAILABLE" || d.status === "OUT_OF_STOCK"));
        if (!valid(draft.percent) || !inside.length) return null;
        const own = inside.filter((d) => ownSpecials.includes(d.id)).length;
        const example = inside.find((d) => !ownSpecials.includes(d.id)), price = example && categoryPrice(example.price, Number(draft.percent));
        return (
            <div className="sp-sum"><Layers aria-hidden="true" /><p>
                <b>{Number(draft.percent)}% off {many(inside.length, "dish", "dishes")}</b> with a price
                {example && price != null && `, for example ${example.name} for ${formatPrice(price, currency)} instead of ${formatPrice(example.price, currency)}`}.
                {own > 0 && ` ${many(own, "dish", "dishes")} ${own === 1 ? "has its" : "have their"} own special.`}
            </p></div>
        );
    };

    return (
        <SpecialWindow {...frame} idPrefix="category-special" what="category" paused={special && !!special.paused} was={was} check={check}
                       sent={(d) => ({ categoryId: d.categoryId, discountPercent: d.percent })} onSave={(d) => onSave(payload(d))}>
            {(draft, set, errorFor) => (
                <>
                    <h3>Category and discount</h3>
                    <Field id="category-special-category" label="Category" error={errorFor("categoryId", draft.categoryId)}>
                        {(props) => (
                            <select {...props} value={draft.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
                                <option value="">{frame.choices === "loading" ? "Loading categories…" : "Choose a category"}</option>
                                {byMenu(options).map((m) => (
                                    <optgroup key={m.id} label={m.name}>
                                        {m.options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                    </optgroup>
                                ))}
                            </select>
                        )}
                    </Field>
                    <div className="sp-two">
                        <Field id="category-special-percent" label="Discount (%)" error={errorFor("discountPercent", draft.percent)}>
                            {(props) => <input {...props} inputMode="numeric" value={draft.percent} onChange={(e) => set("percent", e.target.value)} />}
                        </Field>
                    </div>
                    {effect(draft)}
                    <p className="mf-help">A percentage off every dish guests can see in the category. Dishes with their own special keep it.</p>
                </>
            )}
        </SpecialWindow>
    );
}
