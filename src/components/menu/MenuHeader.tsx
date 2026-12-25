import React, { useEffect, useRef } from "react";
import { MenuPicker } from "./MenuPicker.tsx";
import BusinessLogo from "../ui/BusinessLogo";
import { LanguageSwitch } from "./LanguageSwitch";
import { useGuestLanguage } from "../../utils/guestLanguage";
import { useWide } from "../../hooks/useWide";

type Props = {
  businessName?: string;
  logoUrl?: string;
  activeMenuCurrency?: string;
  menus: any[];
  activeMenuId: string | null;
  handleSelectMenu: (menuId: string) => void;
  loading: boolean;

  // NEW
  orderCount?: number;
  onOpenOrder?: () => void;

  /** AGF-S2-05 */
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
};

export function MenuHeader({
  businessName,
  logoUrl,
  activeMenuCurrency,
  menus,
  activeMenuId,
  handleSelectMenu,
  loading,
  orderCount = 0,
  onOpenOrder,
  searchQuery,
  onSearchChange,
}: Props) {
  const { available: languageSwitch } = useGuestLanguage(); // AGF-S2-23
  const languageInRow = useWide(); // on phones it has its own line under the row
  const row = useRef<HTMLDivElement>(null);

  // The category tabs rest under the row, whose height depends on the name (one line or two); CustomerMenu uses it
  useEffect(() => {
    const el = row.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => el.closest<HTMLElement>("[data-guest-page]")?.style.setProperty("--guest-row", `${el.offsetHeight}px`));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // AGF-S2-43: below lg the header itself has no box, so its first row can stay on screen while the rest scrolls away;
  // from lg the whole header stays, as before
  return (
    <header className="mp-header contents border-b bg-white lg:sticky lg:top-0 lg:z-40 lg:block">
      {/* Top row */}
      <div ref={row} data-guest-row className="mp-header sticky top-0 z-40 bg-white lg:static">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 pt-2">
          {/* Brand: below lg a long name uses the room there is, instead of pushing the button to another line */}
          <div className="inline-flex min-w-0 flex-1 basis-40 items-center px-2 py-1 lg:min-w-[auto] lg:flex-initial">
            {/* AGF-S2-01: the restaurant's own logo, or its initials */}
            <BusinessLogo name={businessName} logoUrl={logoUrl} className="h-10 w-10 text-sm" />
            <p className="ml-2 line-clamp-2 text-xl font-extrabold text-gray-900 [overflow-wrap:anywhere] lg:line-clamp-none">
              {businessName ?? "Menu"}
            </p>
          </div>

          {/* AGF-S2-23: only when the restaurant has Amharic text */}
          {languageSwitch && languageInRow && (
            <div className="ml-auto flex shrink-0 justify-end">
              <LanguageSwitch />
            </div>
          )}

          {/* Right actions */}
          <div className="flex shrink-0 items-center gap-3">
            {activeMenuCurrency ? (
              <div className="hidden text-sm font-semibold text-gray-600 sm:block">
                Currency: <span className="text-gray-900">{activeMenuCurrency}</span>
              </div>
            ) : null}

            {/* Order / Waiter list button */}
            <button
              onClick={onOpenOrder}
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-700 transition hover:bg-gray-50 active:scale-[0.97]"
              aria-label="View order"
            >
              <ReceiptIcon className="h-5 w-5" />

              {orderCount > 0 && (
                <span className="mp-brand absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-700 px-1 text-xs font-bold text-white">
                  {orderCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      <div className="mp-header border-b bg-white lg:border-b-0">
        {languageSwitch && !languageInRow && (
          <div className="flex justify-end px-5 pt-1">
            <LanguageSwitch />
          </div>
        )}

        {/* Menu picker row */}
        <div className="mx-auto max-w-7xl px-6">
          <MenuPicker
            menus={menus ?? []}
            activeMenuId={activeMenuId}
            onSelectMenu={handleSelectMenu}
            loading={loading}
            searchQuery={searchQuery}
            onSearchChange={onSearchChange}
          />
        </div>
      </div>
    </header>
  );
}

/* -------- Icon (receipt / order list) -------- */
function ReceiptIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" {...props}>
      <path
        d="M7 3h10a2 2 0 0 1 2 2v16l-3-2-3 2-3-2-3 2V5a2 2 0 0 1 2-2Z"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M9 7h6M9 11h6M9 15h4" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
