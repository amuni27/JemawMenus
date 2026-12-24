import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNow } from "../../hooks/useNow";
import { paletteProps } from "../../utils/menuPalettes";
import "../../components/menu/menuPalettes.css";
import { activeCategorySpecials, activeSpecials, shownPrice, type SpecialFields } from "../../utils/specials";
import { GuestClockProvider } from "../../components/menu/GuestClock";
import { SpecialsSection } from "../../components/menu/SpecialsSection";
import SponsoredSlot from "../../components/menu/SponsoredSlot";
import { Outlet, useParams } from "react-router-dom";
import { usePublicBusinessMenu } from "../../hooks/usePublicBusinessMenu";

import { MenuHeader } from "../../components/menu/MenuHeader";
import GuestInfoPanel from "../../components/menu/GuestInfoPanel";
import { CategorySection } from "../../components/menu/CategorySection";
import { FeaturedSection, type FeaturedItem } from "../../components/menu/FeaturedSection";
import { DietaryFilters } from "../../components/menu/DietaryFilters";
import NotFound, { StatusCard } from "../../components/NotFound";
import PrivacyNotice from "./PrivacyNotice";
import { statusPrimaryClass } from "../../components/statusStyles";
import { CategoryTab } from "../../components/menu/CategoryTab.tsx";
import {useStorageState} from "../../hooks/useStorageState.ts";
import {GuestMenuOutletContext, MenuItem, WaiterListEntry, WaiterListMap} from "../../types/menu.ts";
import {WaiterListDrawer} from "./WaiterListDrawer.tsx";
import { useToast } from "../../components/ui/ToastContext.tsx";
import { isGuestVisible, isSoldOut } from "../../utils/itemAvailability.ts";
import { itemMatches, normalizeSearch, type Searchable } from "../../utils/menuSearch.ts";
import { featuredItems } from "../../utils/featured.ts";
import { hasAmharic, initialLanguage, localized, readStoredLanguage, storeLanguage, type GuestLang } from "../../utils/guestLanguage";
import { GuestLanguageProvider, Localized } from "../../components/menu/Localized";
import { availableChips, hasActiveFilters, matchesFilters, NO_FILTERS, type DietaryFilters as Filters, type DietKey, type WithDietaryData } from "../../utils/dietary.ts";


/** AGF-S2-17: owner preview data; when given, the public menu isn't loaded and ordering is off */
type PublicMenuData = ReturnType<typeof usePublicBusinessMenu>;
export type GuestMenuPreview = { business?: PublicMenuData["business"]; menus: PublicMenuData["menus"]; addDisabledLabel: string;
    /** AGF-S2-41: the palette to show instead of the published one, while the owner chooses */
    choosingPalette?: string };

export default function CustomerMenu({ preview }: { preview?: GuestMenuPreview } = {}) {
const { tenantSlug, itemId } = useParams<{ tenantSlug: string; itemId?: string }>();
    const isViewingItem = Boolean(itemId);
    const publicMenu = usePublicBusinessMenu(preview ? undefined : tenantSlug);
    const { business, menus, loading, error } = preview ? { ...preview, loading: false, error: "" } : publicMenu;
    const notFound = !preview && publicMenu.notFound;
    const addDisabledLabel = preview?.addDisabledLabel;
    const toast = useToast();
    const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
    const [activeCategoryId, setActiveCategoryId] = useState<string | "ALL">("ALL");
    // AGF-S2-05: item search within the active menu
    const [searchQuery, setSearchQuery] = useState("");
    const searching = normalizeSearch(searchQuery) !== "";
    // AGF-S2-14: dietary and allergen filters; page state only (never in the URL), reset when the menu changes
    const [filters, setFilters] = useState<Filters>(NO_FILTERS);
    const filtering = hasActiveFilters(filters);
    const narrowing = searching || filtering;

    // refs for scroll-sync
    const tabsBarRef = useRef<HTMLDivElement | null>(null);
    const stickyBarRef = useRef<HTMLDivElement | null>(null);
    const topSentinelRef = useRef<HTMLDivElement | null>(null);
    const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});
    // AGF-S2-38: the scroll started by the last tapped tab. While it is set, that tab stays highlighted; the category the
    // page itself would highlight is remembered and takes over as soon as the guest scrolls.
    const tabScroll = useRef<{ top: number; settled: boolean; timer: number; seen: string | "ALL" | null } | null>(null);

    const WAITER_LIST_STORAGE_KEY = `waiter_list:${tenantSlug ?? "unknown"}`;
    const [waiterList, setWaiterList] = useStorageState<WaiterListMap>(
        WAITER_LIST_STORAGE_KEY,
        {},
        "session"
    );

    const [isWaiterListOpen, setIsWaiterListOpen] = useState(false);

    // AGF-S2-23: guest language (D-S2-23-3, -4); the switch only appears when the restaurant has Amharic text
    const [language, setLanguageState] = useState<GuestLang>(() => initialLanguage(readStoredLanguage(), typeof navigator === "undefined" ? "" : navigator.language));
    const amharicAvailable = useMemo(() => hasAmharic(menus as never), [menus]);
    const guestLanguage = useMemo(() => ({
        lang: amharicAvailable ? language : "en" as GuestLang,
        available: amharicAvailable,
        setLang: (next: GuestLang) => { setLanguageState(next); storeLanguage(next); },
    }), [language, amharicAvailable]);

    const waiterListItemCount = useMemo(() => {
        return Object.values(waiterList).reduce((sum, e) => sum + e.quantity, 0);
    }, [waiterList]);

    function openWaiterList() {
        setIsWaiterListOpen(true);
    }

    function closeWaiterList() {
        setIsWaiterListOpen(false);
    }

    // Items currently sold out anywhere on this business's menus (AGF-S1-13)
    const soldOutItemIds = useMemo(() => {
        const ids = new Set<string>();
        type GuestMenu = { categories?: { items?: { id: string | number; status?: string }[] }[] };
        for (const menu of (menus ?? []) as GuestMenu[])
            for (const cat of menu.categories ?? [])
                for (const i of cat.items ?? [])
                    if (isSoldOut(i.status)) ids.add(String(i.id));
        return ids;
    }, [menus]);

    // AGF-S2-17: item detail in the owner preview comes from the loaded preview, not the public endpoint
    function findPreviewItem(id: string): MenuItem | undefined {
        for (const menu of (menus ?? []) as unknown as { categories?: { items?: MenuItem[] }[] }[])
            for (const cat of menu.categories ?? [])
                for (const i of cat.items ?? []) if (String(i.id) === id) return i;
        return undefined;
    }

    function addMenuItemToWaiterList(menuItem: any) {
        if (preview) return; // ordering is off in the owner preview
        if (isSoldOut(menuItem.status)) return; // sold-out items cannot be added
        const itemId = String(menuItem.id);

        // snapshot: keep it small + stable
        const snapshot = {
            name: String(menuItem.name ?? "Unnamed item"),
            nameAm: menuItem.nameAm ? String(menuItem.nameAm) : undefined, // AGF-S2-23
            imageUrl: menuItem.imageUrl ? String(menuItem.imageUrl) : undefined,
            // AGF-S2-25: the price shown when the dish is added (a special stays on the list)
            price:
                typeof menuItem.price === "number" || typeof menuItem.price === "string"
                    ? shownPrice(menuItem, new Date())
                    : undefined,
            currency: menuItem.currency ?? activeMenu?.currency, // item detail carries its own currency (S2-02)
        };

        setWaiterList((prev) => {
            const existing = prev[itemId];

            const next: WaiterListEntry = existing
                ? {
                    ...existing,
                    quantity: existing.quantity + 1,
                    // keep existing snapshot OR update it (choose one).
                    // I recommend keeping existing snapshot for stability:
                    snapshot: existing.snapshot,
                }
                : {
                    itemId,
                    quantity: 1,
                    snapshot,
                };

            return { ...prev, [itemId]: next };
        });
        toast(`Added: ${localized(menuItem.name, menuItem.nameAm, guestLanguage.lang).text || "Item"}`);
    }

    function incrementWaiterListItem(itemId: string) {
        if (soldOutItemIds.has(itemId)) return; // entry stays, but cannot be increased while sold out
        setWaiterList((prev) => {
            const existing = prev[itemId];
            if (!existing) return prev;
            return {
                ...prev,
                [itemId]: { ...existing, quantity: existing.quantity + 1 },
            };
        });
    }

    function decrementWaiterListItem(itemId: string) {
        setWaiterList((prev) => {
            const existing = prev[itemId];
            if (!existing) return prev;

            if (existing.quantity <= 1) {
                const { [itemId]: _, ...rest } = prev;
                return rest;
            }

            return {
                ...prev,
                [itemId]: { ...existing, quantity: existing.quantity - 1 },
            };
        });
    }

    function removeWaiterListItem(itemId: string) {
        setWaiterList((prev) => {
            const { [itemId]: _, ...rest } = prev;
            return rest;
        });
    }

    function clearWaiterList() {
        setWaiterList({});
    }

    // pick first menu by default
    useEffect(() => {
        if (!menus?.length) return;
        setActiveMenuId((prev) => prev ?? menus[0].id);
    }, [menus]);

    const activeMenu = useMemo(
        () => menus?.find((m: any) => m.id === activeMenuId) ?? null,
        [menus, activeMenuId]
    );

    // when menu changes -> reset category
    useEffect(() => {
        setActiveCategoryId("ALL");
    }, [activeMenuId]);

    const sortedCategories = useMemo(() => {
        if (!activeMenu) return [];
        const cats = activeMenu.categories ?? [];
        // The owner's saved order (AGF-S2-07). Equal positions keep the API's order (it breaks ties
        // by creation time, like the owner list) instead of being re-sorted by name.
        return [...cats].sort((a: any, b: any) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    }, [activeMenu]);

    const groups = useMemo(() => {
        if (!activeMenu) return [];
        return sortedCategories.map((cat: any) => {
            // AVAILABLE and OUT_OF_STOCK are shown (sold-out counted, PO-8); anything else stays hidden
            const items = (cat.items ?? []).filter((i: any) => isGuestVisible(i.status));
            return { category: cat, items };
        });
    }, [activeMenu, sortedCategories]);

    // While searching or filtering: only matching items, and only categories that still have some
    // (AGF-S2-05 search; AGF-S2-14 filters, combined with AND)
    const displayedGroups = useMemo(() => {
        if (!narrowing) return groups;
        return groups
            .map((g) => ({
                ...g,
                items: g.items.filter((i: Searchable & WithDietaryData) => itemMatches(i, searchQuery) && matchesFilters(i, filters)),
            }))
            .filter((g) => g.items.length > 0);
    }, [groups, narrowing, searchQuery, filters]);

    // AGF-S2-14: chips only for data the active menu has
    const chips = useMemo(() => availableChips(groups.flatMap((g) => g.items)), [groups]);
    const matchCount = displayedGroups.reduce((n, g) => n + g.items.length, 0);

    function toggleDiet(diet: DietKey) {
        setFilters((f) => ({ ...f, diets: f.diets.includes(diet) ? f.diets.filter((d) => d !== diet) : [...f.diets, diet] }));
        setActiveCategoryId("ALL");
    }

    function toggleAllergen(allergen: string) {
        setFilters((f) => ({
            ...f,
            excluded: f.excluded.includes(allergen) ? f.excluded.filter((a) => a !== allergen) : [...f.excluded, allergen],
        }));
        setActiveCategoryId("ALL");
    }

    // AGF-S2-15: the active menu's featured items, from the same guest-visible groups (not copied)
    const picks = useMemo(() => featuredItems<FeaturedItem>(groups), [groups]);
    // AGF-S2-25: the active menu's specials now; the clock refreshes so a special ends on time without a reload
    const now = useNow(15_000);
    const specials = useMemo(() => activeSpecials(groups as unknown as { items: (FeaturedItem & SpecialFields)[] }[], now), [groups, now]);
    // AGF-S2-36: one Specials line per category special (D-CS-7)
    const categorySpecials = useMemo(
        () => activeCategorySpecials(groups, now).map((g) => ({ id: g.category.id, name: g.category.name, nameAm: g.category.nameAm, special: g.category.special })),
        [groups, now]);

    const tabCategories = narrowing ? displayedGroups.map((g) => g.category) : sortedCategories;

    function handleSearchChange(q: string) {
        setSearchQuery(q);
        setActiveCategoryId("ALL");
    }

    function handleSelectMenu(menuId: string) {
        setActiveMenuId(menuId);
        setFilters(NO_FILTERS);
        if (menuId === activeMenuId) return;
        endTabScroll(false);
        // AGF-S2-37: only the guest choosing another menu scrolls to its list; loading the first menu leaves the page at the top
        requestAnimationFrame(() => {
            const listStart = topSentinelRef.current;
            if (!listStart) return;
            listStart.style.scrollMarginTop = `${stickyBar().top}px`; // AGF-S2-38: below the sticky header
            listStart.scrollIntoView({ behavior: "smooth", block: "start" });
        });
    }

    /** Where the category bar rests while it sticks (below the sticky header on wide screens), from the rendered layout. */
    function stickyBar(): { top: number; bottom: number } {
        const bar = stickyBarRef.current;
        if (!bar) return { top: 0, bottom: 0 };
        const top = parseFloat(window.getComputedStyle(bar).top) || 0;
        return { top, bottom: top + bar.getBoundingClientRect().height };
    }

    function scrollToCategory(catId: string | "ALL") {
        endTabScroll(false);
        setActiveCategoryId(catId);

        requestAnimationFrame(() => {
            const gap = 12; // small breathing room under the tabs

            const target =
                catId === "ALL" ? topSentinelRef.current : sectionRefs.current[catId];

            if (!target) return;

            const top = Math.max(0, window.scrollY + target.getBoundingClientRect().top - stickyBar().bottom - gap);
            tabScroll.current = { top, settled: false, timer: 0, seen: null };
            waitForTabScroll();
            window.scrollTo({ top, behavior: "smooth" });
        });
    }

    /** Hands the highlight back to the page: to the category it saw last (a guest scroll), or without a change. */
    function endTabScroll(follow: boolean) {
        const scroll = tabScroll.current;
        if (!scroll) return;
        window.clearTimeout(scroll.timer);
        tabScroll.current = null;
        if (follow && scroll.seen) setActiveCategoryId(scroll.seen);
    }

    /** True at the tapped category's position, or as close as the end of the page allows. */
    function atTabScrollTarget(top: number) {
        const end = document.documentElement.scrollHeight - window.innerHeight;
        return Math.abs(window.scrollY - Math.min(top, end)) <= 2;
    }

    /** Once the page rests: at the target the tapped tab is kept; anywhere else the guest took over. */
    function waitForTabScroll() {
        const scroll = tabScroll.current;
        if (!scroll) return;
        window.clearTimeout(scroll.timer);
        scroll.timer = window.setTimeout(() => {
            if (atTabScrollTarget(scroll.top)) scroll.settled = true;
            else endTabScroll(true);
        }, 250);
    }

    useEffect(() => {
        const onScroll = () => {
            const scroll = tabScroll.current;
            if (!scroll) return;
            if (!scroll.settled) waitForTabScroll();
            else if (!atTabScrollTarget(scroll.top)) endTabScroll(true);
        };
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => {
            window.removeEventListener("scroll", onScroll);
            endTabScroll(false);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the helpers only read refs and the page
    }, []);

    // keep the active tab scrolled into view (horizontal)
    useEffect(() => {
      if (isViewingItem) return;
        const bar = tabsBarRef.current;
        if (!bar) return;

        const el = bar.querySelector<HTMLElement>(`[data-cat-tab="${activeCategoryId}"]`);
        if (!el) return;

        el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });

    }, [activeCategoryId, isViewingItem]);

    // IntersectionObserver: update active category as user scrolls the menu list
    useEffect(() => {
        if (!displayedGroups.length) return;
        if (isViewingItem) return;

        endTabScroll(false); // the list itself changed (search, filters, another menu, back from a dish)

        const bar = stickyBar();
        const headerShare = (bar.top / window.innerHeight) * 100; // the watched areas start lower by the header's height

        // We consider a section "active" when its top reaches just under the sticky category bar
        const rootMargin = `-${Math.ceil(bar.bottom) + 8}px 0px -${70 - headerShare}% 0px`;

        const observer = new IntersectionObserver(
            (entries) => {
                // find best candidate near top
                const visible = entries
                    .filter((e) => e.isIntersecting)
                    .sort((a, b) => {
                        // closest to the top wins
                        return Math.abs(a.boundingClientRect.top) - Math.abs(b.boundingClientRect.top);
                    });

                if (!visible.length) return;

                const best = visible[0].target as HTMLElement;
                const catId = best.dataset.catId;

                if (!catId) return;
                if (tabScroll.current) tabScroll.current.seen = catId;
                else setActiveCategoryId(catId);
            },
            { root: null, rootMargin, threshold: [0.1, 0.25, 0.5] }
        );

        // observe each category wrapper
        Object.values(sectionRefs.current).forEach((el) => {
            if (el) observer.observe(el);
        });

        // separate observer for top sentinel => activates "ALL"
        const topObs = new IntersectionObserver(
            (entries) => {
                const hit = entries.some((e) => e.isIntersecting);
                if (!hit) return;
                if (tabScroll.current) tabScroll.current.seen = "ALL";
                else setActiveCategoryId("ALL");
            },
            { root: null, rootMargin: `-${Math.ceil(bar.bottom)}px 0px -${85 - headerShare}% 0px`, threshold: [0, 0.01, 0.1] }
        );

        if (topSentinelRef.current) topObs.observe(topSentinelRef.current);

        return () => {
            observer.disconnect();
            topObs.disconnect();
        };
    }, [displayedGroups, isViewingItem]);

    // AGF-S2-33: unknown restaurant → not-found; server or network failure without data → unavailable + Retry
    if (notFound) return <NotFound context="restaurant" />;
    if (error && !business && !preview) {
        return (
            <StatusCard
                title="This menu is temporarily unavailable"
                text="Please try again in a moment."
                actions={<button type="button" onClick={publicMenu.retry} className={statusPrimaryClass}>Retry</button>}
            />
        );
    }

    return (
        <GuestLanguageProvider value={guestLanguage}>
        <GuestClockProvider now={now}>
        <div className="bg-white" {...paletteProps(preview?.choosingPalette ?? business?.menuPalette)} data-choosing-colors={preview?.choosingPalette ? "" : undefined}>
            <MenuHeader
                businessName={business?.name}
                logoUrl={business?.logoUrl ?? undefined}
                activeMenuCurrency={activeMenu?.currency}
                menus={menus}
                activeMenuId={activeMenuId}
                handleSelectMenu={handleSelectMenu}
                loading={loading}
                orderCount={waiterListItemCount}
                onOpenOrder={openWaiterList}
                searchQuery={searchQuery}
                onSearchChange={handleSearchChange}
            />

            {/* AGF-S2-03: open now, today's hours, phone and address */}
            {business && <GuestInfoPanel business={business} />}

            {loading ? (
                <div className="mx-auto max-w-7xl px-6 py-10 text-gray-600">Loading menu...</div>
            ) : error ? (
                <div className="mx-auto max-w-7xl px-6 py-10">
                    <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error}</div>
                </div>
            ) : null}

            <div className="mx-auto px-4 sm:px-6 py-4 sm:py-10 flex justify-center">
                <div className="w-full max-w-4xl">
                    {/* sentinel for "ALL" (top of the list area) */}
                    <div ref={topSentinelRef}/>

                    {/* Sticky category bar (header scrolls normally, this stays visible) */}
                     {!isViewingItem && (
                    <div ref={stickyBarRef} className="mp-bar sticky top-0 z-20 bg-white border-b border-gray-50 lg:top-[100px]">
                        {/* horizontally scrollable tabs (same UI look, just scrollable) */}
                        <div
                            ref={tabsBarRef}
                            className="flex flex-nowrap items-center gap-2 overflow-x-auto py-2 px-1"
                        >
                            <CategoryTab
                                tabId="ALL"
                                active={activeCategoryId === "ALL"}
                                label="All"
                                onClick={() => scrollToCategory("ALL")}
                            />

                            {tabCategories.map((c: any) => (
                                <CategoryTab
                                    key={c.id}
                                    tabId={c.id}
                                    active={activeCategoryId === c.id}
                                    label={<Localized main={c.name} am={c.nameAm} />}
                                    onClick={() => scrollToCategory(c.id)}
                                />
                            ))}
                        </div>
                    </div>
                    )}
                    <main className="pt-4">
                        {!activeMenu ? (
                            // PO-2: a restaurant with no published, public menu yet (AGF-S1-15)
                            loading || error ? null : menus.length === 0 ? (
                                <div className="py-10 text-center text-gray-600">Menu coming soon</div>
                            ) : (
                                <div className="text-gray-600">Select a menu.</div>
                            )
                        ) : isViewingItem ? (
                            // ✅ REPLACE cards with item detail
                            <div className="">
                                <Outlet context={{
                                    addToWaiterList: addMenuItemToWaiterList,
                                    preview: preview ? { findItem: findPreviewItem, addDisabledLabel: preview.addDisabledLabel } : undefined,
                                } satisfies GuestMenuOutletContext} />
                            </div>
                         ) : (
                            <>
                                <DietaryFilters
                                    diets={chips.diets}
                                    allergens={chips.allergens}
                                    value={filters}
                                    onToggleDiet={toggleDiet}
                                    onToggleAllergen={toggleAllergen}
                                />
                                <p role="status" aria-live="polite" className="sr-only">
                                    {filtering ? `${matchCount} item${matchCount === 1 ? "" : "s"} match` : ""}
                                </p>
                                {filtering && displayedGroups.length === 0 && (
                                    <div className="py-12 text-center">
                                        <p className="text-base font-semibold text-gray-900">No items match these filters</p>
                                        <p className="mp-text mt-1 text-sm text-gray-500">Turn off a filter, or check the other menus.</p>
                                        <button
                                            type="button"
                                            onClick={() => setFilters(NO_FILTERS)}
                                            className="mt-4 inline-flex items-center rounded-full border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-800 shadow-sm hover:bg-gray-50"
                                        >
                                            Clear filters
                                        </button>
                                    </div>
                                )}
                                {!filtering && searching && displayedGroups.length === 0 && (
                                    <div className="py-12 text-center">
                                        <p className="text-base font-semibold text-gray-900">No items match "{searchQuery.trim()}"</p>
                                        <p className="mp-text mt-1 text-sm text-gray-500">Try another word, or check the other menus.</p>
                                        <button
                                            type="button"
                                            onClick={() => handleSearchChange("")}
                                            className="mt-4 inline-flex items-center rounded-full border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-800 shadow-sm hover:bg-gray-50"
                                        >
                                            Clear search
                                        </button>
                                    </div>
                                )}
                                {/* AGF-S2-15: hidden while searching or filtering (S2-14), so results aren't listed twice */}
                                {!narrowing && (
                                    <>
                                        <SpecialsSection items={specials} currency={activeMenu?.currency} onAddItem={addMenuItemToWaiterList} addDisabledLabel={addDisabledLabel} categories={categorySpecials} onSelectCategory={scrollToCategory} />
                                        {/* AGF E4-M7 (C2): one sponsored slot after Specials (or first when there are none), before the categories */}
                                        <SponsoredSlot ad={preview ? undefined : publicMenu.sponsored} lang={guestLanguage.lang} />
                                        <FeaturedSection items={picks} currency={activeMenu?.currency} onAddItem={addMenuItemToWaiterList} addDisabledLabel={addDisabledLabel} />
                                    </>
                                )}
                                {displayedGroups.map((g: any) => (
                                    <div
                                        key={g.category.id}
                                        data-cat-id={g.category.id}
                                        ref={(el) => {
                                            sectionRefs.current[g.category.id] = el;
                                        }}
                                    >
                                        <CategorySection
                                            category={g.category}
                                            items={g.items}
                                            currency={activeMenu?.currency}
                                            onAddItem={addMenuItemToWaiterList}
                                            addDisabledLabel={addDisabledLabel}
                                        />
                                    </div>
                                ))}
                            </>
                        )}
                    </main>
                    {/* AGF-S2-24: menu-views privacy notice */}
                    <footer className="mt-10 border-t border-gray-100 py-4 text-center">
                        <PrivacyNotice restaurantAds={!preview && Boolean(publicMenu.restaurantAdsNotice)} />
                    </footer>
                </div>
            </div>
            <WaiterListDrawer
                open={isWaiterListOpen}
                onClose={closeWaiterList}
                waiterList={waiterList}
                soldOutItemIds={soldOutItemIds}
                onIncrement={incrementWaiterListItem}
                onDecrement={decrementWaiterListItem}
                onRemove={removeWaiterListItem}
                onClear={clearWaiterList}
            />
        </div>
        </GuestClockProvider>
        </GuestLanguageProvider>
    );
}
