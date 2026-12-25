import { useEffect, useMemo, useState } from "react";
import { DetailSpecialPrice, SpecialBadge, SpecialNote } from "../../components/menu/SpecialPrice";
import { specialApplies, useGuestNow } from "../../utils/specials";
import { useLocalized } from "../../utils/guestLanguage";
import { formatPrice } from "../../utils/currency";
import { useOutletContext, useParams } from "react-router-dom";
import publicMenueApi from "../../api/publicMenueApi.ts";
import { GuestMenuOutletContext, MenuItem } from "../../types/menu.ts";
import { isSoldOut } from "../../utils/itemAvailability.ts";
import { spiceLabel } from "../../utils/spiceLevel.ts";
import NotFound from "../../components/NotFound.tsx";
import { isNotFound } from "../../utils/errorMessage.ts";

export default function MenuItemDetail() {
    const { tenantSlug, itemId } = useParams();
    // The guest menu's waiter list (session storage), shared with the menu cards (AGF-S2-04)
    const outlet = useOutletContext<GuestMenuOutletContext | undefined>();

    const [fetchedItem, setFetchedItem] = useState<MenuItem | null>(null);
    const [fetching, setFetching] = useState(true);
    // AGF-S2-33: a failed load that isn't a 404 (network/server) gets Retry instead of "not found"
    const [loadFailed, setLoadFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    // AGF-S2-17: in the owner preview the item comes from the loaded preview (the public endpoint would 404)
    const inPreview = Boolean(outlet?.preview);
    const item = inPreview ? (itemId ? outlet?.preview?.findItem(itemId) ?? null : null) : fetchedItem;
    const t = useLocalized(); // AGF-S2-23
    const now = useGuestNow(); // AGF-S2-25
    const loading = inPreview ? false : fetching;

    useEffect(() => {
        if (!tenantSlug || !itemId || inPreview) return;

        setFetching(true);
        publicMenueApi
            .findItem(`/venue/${tenantSlug}/items/${itemId}`) // tenant-scoped (AGF-S1-05)
            .then((res) => {
                setFetchedItem(res.data);
                setLoadFailed(false);
            })
            .catch((err) => {
                setFetchedItem(null);
                setLoadFailed(!isNotFound(err));
                if (isNotFound(err)) outlet?.onDishGone?.(itemId); // AGF-S2-44
            })
            .finally(() => setFetching(false));
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the outlet is new on every render; it must not load the dish again
    }, [tenantSlug, itemId, inPreview, attempt]);

    const priceNumber = useMemo(() => {
        const raw = item?.price;
        if (raw === null || raw === undefined) return null;
        const n = Number(raw);
        return Number.isFinite(n) ? n : null;
    }, [item?.price]);

    // jsonb helpers (handles array OR string OR object)
    const toStringArray = (val: any): string[] => {
        if (!val) return [];
        if (Array.isArray(val)) return val.map(String);
        if (typeof val === "object") {
            const maybe = (val.items ?? val.values ?? val.data) as any;
            return Array.isArray(maybe) ? maybe.map(String) : [];
        }
        if (typeof val === "string")
            return val
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean);
        return [];
    };

    const ingredients = toStringArray(item?.ingredients);
    const allergens = toStringArray(item?.allergens);
    const tags = toStringArray(item?.tags);

    if (loading) {
        return <div className="p-4 text-center text-gray-500">Loading...</div>;
    }

    if (!item && loadFailed) {
        return (
            <div className="p-4 text-center">
                <p className="text-gray-700">Couldn't load this dish. Check your connection and try again.</p>
                <button className="mt-3 rounded-lg border px-4 py-2 text-sm" onClick={() => setAttempt((n) => n + 1)}>
                    Retry
                </button>
            </div>
        );
    }

    // AGF-S2-33: unknown or hidden dish → friendly screen with a way back to this restaurant's menu
    if (!item) return <NotFound context="item" businessId={tenantSlug ?? ""} />;
    const name = t(item.name, item.nameAm);
    const special = specialApplies(item, now); // AGF-S2-25
    const description = t(item.description, item.descriptionAm);

    return (
        <div className="mp-dish mx-auto max-w-5xl p-4">
            {/* Mobile: stacked | Desktop: side-by-side */}
            <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
                {/* LEFT: Image */}
                <div className="lg:sticky lg:top-6">
                    {item.imageUrl ? (
                        <img
                            src={item.imageUrl}
                            alt={name.text || "Menu item"}
                            className="h-64 w-full rounded-2xl object-cover shadow-sm lg:h-[420px]"
                        />
                    ) : (
                        <div className="flex h-64 w-full items-center justify-center rounded-2xl bg-gray-100 text-sm text-gray-600 lg:h-[420px]">
                            No image
                        </div>
                    )}
                </div>

                {/* RIGHT: Details */}
                <div className="rounded-2xl lg:bg-white lg:p-4 lg:shadow-sm">
                    {/* Title + Price logic */}
                    <div className="flex flex-col gap-1">
                        <div className="flex items-start justify-between gap-3 lg:justify-start">
                            <h1 className="text-2xl font-bold text-gray-900 lg:text-3xl">
                                <span lang={name.lang}>{name.text || "Untitled item"}</span>
                            </h1>

                            {/* Mobile price beside title */}
                            <div className="text-right lg:hidden">
                                {special ? (
                                    <div className="text-sm font-semibold text-gray-900"><DetailSpecialPrice item={item} currency={item.currency} /></div>
                                ) : priceNumber !== null ? (
                                    <div className="text-sm font-semibold text-gray-900">
                                        {formatPrice(priceNumber, item.currency)}
                                    </div>
                                ) : (
                                    <div className="text-sm text-gray-500">Price not set</div>
                                )}
                            </div>
                        </div>

                        {isSoldOut(item.status) ? (
                            <span className="w-fit rounded-full bg-gray-900 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-white">
                                Sold Out
                            </span>
                        ) : null}

                        {/* Desktop price under title (slightly softer color) */}
                        <div className="hidden lg:block">
                            {special ? (
                                <div className="text-xl font-semibold text-gray-700"><DetailSpecialPrice item={item} currency={item.currency} /></div>
                            ) : priceNumber !== null ? (
                                <div className="text-xl font-semibold text-gray-700">
                                    {formatPrice(priceNumber, item.currency)}
                                </div>
                            ) : (
                                <div className="text-sm text-gray-500">Price not set</div>
                            )}
                        </div>

                        {/* AGF-S2-25: shown once for both layouts */}
                        {special ? (
                            <div className="space-y-1">
                                <SpecialBadge until={item.specialUntil} />
                                <SpecialNote item={item} />
                            </div>
                        ) : null}

                        {/* Small divider (more “senior” polish) */}
                        <hr className="my-3 border-gray-200" />
                    </div>

                    {description.text ? (
                        <p lang={description.lang} className="mt-2 text-gray-600">{description.text}</p>
                    ) : (
                        <p className="mt-2 text-sm text-gray-500 italic">No description</p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-3 text-sm text-gray-500">
                        {typeof item.calories === "number" && <span>🔥 {item.calories} cal</span>}
                        {typeof item.prepTimeMinutes === "number" && (
                            <span>⏱ {item.prepTimeMinutes} min</span>
                        )}
                        {/* AGF-S2-06: readable level; "None" is not shown */}
                        {spiceLabel(item.spiceLevel) && <span>🌶 {spiceLabel(item.spiceLevel)}</span>}
                    </div>

                    {ingredients.length > 0 && (
                        <section className="mt-5">
                            <h3 className="font-semibold text-gray-900">Ingredients</h3>
                            <div className="mt-3 flex flex-wrap gap-3">
                                {ingredients.map((x, i) => (
                                    <span
                                        key={i}
                                        className="mp-chip rounded-full bg-gray-100 px-3 py-1 text-sm text-gray-700"
                                    >
                    {x}
                  </span>
                                ))}
                            </div>
                        </section>
                    )}

                    {allergens.length > 0 && (
                        <section className="mt-5">
                            <h3 className="font-semibold text-red-700">Allergens</h3>
                            <div className="mt-3 flex flex-wrap gap-3">
                                {allergens.map((x, i) => (
                                    <span
                                        key={i}
                                        className="rounded-full bg-red-100 px-3 py-1 text-sm text-red-700"
                                    >
                    {x}
                  </span>
                                ))}
                            </div>
                        </section>
                    )}

                    {tags.length > 0 && (
                        <section className="mt-5">
                            <div className="flex flex-wrap gap-2">
                                {tags.map((t, i) => (
                                    <span
                                        key={i}
                                        className="rounded bg-emerald-100 px-2 py-1 text-xs text-emerald-700"
                                    >
                    #{t}
                  </span>
                                ))}
                            </div>
                        </section>
                    )}

                    <div className="mt-6">
                        <button
                            className={`${isSoldOut(item.status) ? "" : `mp-add-list ${outlet && !outlet.preview ? "mp-brand" : ""}`} rounded-lg border px-4 py-2 text-sm bg-emerald-700 disabled:cursor-not-allowed disabled:bg-gray-400`}
                            onClick={() => outlet?.addToWaiterList(item)}
                            disabled={isSoldOut(item.status) || !outlet || Boolean(outlet.preview)}
                            aria-label={outlet?.preview?.addDisabledLabel}
                        >
                            <span className="text-white">Add to list</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
