import {Suspense, useEffect, useRef, useState} from "react";
import {Link, Outlet, useLocation, useNavigate} from "react-router-dom";
import {Settings, HelpCircle, User, LogOut} from "lucide-react";
import {useAuth} from "../../app/context/AuthContext.tsx";
import NotFound from "../NotFound.tsx";
import PageLoading from "../PageLoading.tsx";
import EmailVerificationBanner from "../auth/EmailVerificationBanner";
import restaurantAdsApi from "../../api/restaurantAdsApi";
import planApi from "../../api/planApi";


// AGF-S2-09: Dashboard added; login still lands on Menus (D4)
const NAV_ITEMS = [
    {label: "Dashboard", path: "admin", exact: true},
    {label: "Menus", path: "admin/menus", exact: false},
    {label: "QR Code", path: "admin/qrcode", exact: false},
    {label: "Specials", path: "admin/specials", exact: false}, // AGF-S2-25 (not "Deals", S2-29)
];
// AGF E4-M8: shown only when the restaurant can manage its own ads (current Model 3, ads on) or still has ads to view or archive
const ADS_ITEM = {label: "Ads", path: "admin/ads", exact: false};
// ONB Phase 1: shown only while the owner plan view is visible (owner-plans-visible)
const PLANS_ITEM = {label: "Subscription & Plans", path: "admin/plans", exact: false};

// AGF FE-2: the plan reminder can be dismissed for the browser session (storage may be unavailable: then it just shows)
const REMINDER_KEY = "agafari.planReminderDismissed";
function readReminderDismissed(businessId?: string): boolean {
    try { return Boolean(businessId) && sessionStorage.getItem(REMINDER_KEY) === businessId; } catch { return false; }
}
function writeReminderDismissed(businessId?: string) {
    try { if (businessId) sessionStorage.setItem(REMINDER_KEY, businessId); } catch { /* not remembered */ }
}

export default function AdminLayout() {
    const auth = useAuth();
    const nav = useNavigate();
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const {pathname} = useLocation();
    const tenantSlug = pathname.split("/")[1]; // crude extract
    const [accountOpen, setAccountOpen] = useState(false);
    const [showAds, setShowAds] = useState(false);
    const [showPlans, setShowPlans] = useState(false);
    const [selectionRequired, setSelectionRequired] = useState(false);
    const [reminderDismissed, setReminderDismissed] = useState(() => readReminderDismissed(auth.business?.id));
    const accountRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        let alive = true;
        restaurantAdsApi.list().then(
            (res) => alive && setShowAds(res.data.canManage || res.data.nonArchivedCount > 0),
            () => alive && setShowAds(false)); // any failure: the navigation stays as before
        return () => { alive = false; };
    }, []);

    // ONB Phase 1 + AGF FE-2: the plan view decides "Subscription & Plans" and the plan reminder. Read once; read again on
    // each page only while a choice is required, so the reminder goes away once the owner has chosen.
    const planChecked = useRef(false);
    const planRequired = useRef(false);
    useEffect(() => {
        if (planChecked.current && !planRequired.current) return;
        let alive = true;
        const settle = (visible: boolean, required: boolean) => {
            if (!alive) return;
            planChecked.current = true;
            planRequired.current = required;
            setShowPlans(visible);
            setSelectionRequired(required);
        };
        planApi.get().then((res) => settle(Boolean(res.data.visible), res.data.visible === true && res.data.selectionRequired === true),
            () => settle(false, false)); // any failure: the navigation stays as before
        return () => { alive = false; };
    }, [pathname]);

    useEffect(() => {
        const onClickOutside = (e: MouseEvent) => {
            if (!accountRef.current) return;
            if (!accountRef.current.contains(e.target as Node)) setAccountOpen(false);
        };
        const onEsc = (e: KeyboardEvent) => {
            if (e.key === "Escape") setAccountOpen(false);
        };
        document.addEventListener("mousedown", onClickOutside);
        document.addEventListener("keydown", onEsc);
        return () => {
            document.removeEventListener("mousedown", onClickOutside);
            document.removeEventListener("keydown", onEsc);
        };
    }, []);

    return (
        <div className="flex min-h-screen bg-gray-50">
            {/* Mobile top bar */}
            <button className="md:hidden absolute top-4 left-4 z-50 text-gray-700"
                    onClick={() => setSidebarOpen(!sidebarOpen)}>
                ☰
            </button>

            {/* Backdrop (closes sidebar when clicking outside) */}
            {sidebarOpen && (
                <button
                    type="button"
                    className="fixed inset-0 z-30 bg-black/30 md:hidden"
                    aria-label="Close sidebar"
                    onClick={() => setSidebarOpen(false)}
                />
            )}

            {/* Sidebar. AGF-S2-49: stays in the window while the page scrolls, and scrolls alone when it's taller than the window */}
            <aside
                className={`flex flex-col fixed inset-y-0 left-0 z-40 w-64 transform bg-gray-50 border-r border-gray-200 px-6 py-8 transition-transform duration-200 overflow-y-auto md:sticky md:left-auto md:h-dvh md:shrink-0 md:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}>
                <h1 className="text-xl font-bold mb-6 mt-6 lg:mt-0">Venue</h1>
                <nav className="space-y-2">
                    {[...NAV_ITEMS, ...(showAds ? [ADS_ITEM] : []), ...(showPlans ? [PLANS_ITEM] : [])].map((item) => {
                        const active = item.exact
                            ? pathname.replace(/\/+$/, "") === `/${tenantSlug}/${item.path}`
                            : pathname.includes(item.path);
                        return (
                            <Link
                                key={item.path}
                                to={`/${tenantSlug}/${item.path}`}
                                onClick={() => setSidebarOpen(false)}
                                aria-current={active ? "page" : undefined}
                                className={`block px-3 py-2 rounded-lg hover:bg-gray-100 ${active ? "bg-gray-100 font-medium" : ""}`}
                            >
                                {item.label}
                            </Link>
                        );
                    })}
                </nav>
                {/* Bottom section */}
                <div className="pt-4 mt-auto">
                    {/* Settings / Help */}
                    <div className="mb-3 space-y-1">
                        <button
                            className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 hover:text-gray-900 transition">
                            <Settings className="h-4 w-4"/>
                            Settings
                        </button>

                        <button
                            className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 hover:text-gray-900 transition">
                            <HelpCircle className="h-4 w-4"/>
                            Help &amp; feedback
                        </button>
                    </div>

                    {/* User card */}
                    <div ref={accountRef} className="relative">
                        <button
                            type="button"
                            onClick={() => setAccountOpen((v) => !v)}
                            className="w-full text-left rounded-2xl border border-gray-200 bg-white p-3 shadow-sm hover:bg-gray-50 transition"
                        >
                            <div className="flex items-center gap-3">
                                <div
                                    className="h-10 w-10 rounded-full bg-pink-600 text-white flex items-center justify-center font-semibold">
                                    A
                                </div>

                                <div className="min-w-0">
                                    <div className="text-sm font-medium text-gray-900 truncate">
                                        {auth.user?.fullName}
                                    </div>
                                    <div className="text-xs text-gray-500 truncate">
                                        {auth.user?.email}
                                    </div>
                                </div>

                                <User className="ml-auto h-4 w-4 text-gray-400"/>
                            </div>
                        </button>

                        {accountOpen && (
                            <div
                                className="absolute bottom-full left-0 mb-2 w-full rounded-2xl border border-gray-200 bg-white shadow-lg overflow-hidden">
                                {/* top identity area */}
                                <div className="px-4 py-3">
                                    <div className="text-sm font-semibold text-gray-900">{auth.user?.fullName}</div>
                                    <div className="text-sm text-gray-500 truncate">{auth.user?.email}</div>
                                </div>

                                <div className="h-px bg-gray-100"/>

                                {/* menu items */}
                                <button
                                    type="button"
                                    className="w-full flex items-center gap-3 px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 transition"
                                    onClick={() => {
                                        setAccountOpen(false);
                                        nav(`/${tenantSlug}/admin/account`);
                                    }}
                                >
                                    <User className="h-4 w-4 text-gray-500"/>
                                    Account
                                </button>

                                <button
                                    type="button"
                                    className="w-full flex items-center gap-3 px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 transition"
                                    onClick={auth.logout}
                                >
                                    <LogOut className="h-4 w-4 text-gray-500"/>
                                    Sign out
                                </button>
                            </div>
                        )}
                    </div>
                </div>

            </aside>

            {/* Main content */}
            <main className="flex-1">
                <header className="border-b border-gray-200 bg-white h-14 flex items-center px-6">
                    {/* breadcrumb placeholder */}
                    <span className="text-sm text-gray-500 pl-4">{auth.business?.name}</span>
                </header>
                <div className="max-w-6xl mx-auto px-4 py-6">
                    <EmailVerificationBanner/>{/* AGF-S2-22 */}
                    {/* AGF-S2-33 (D-NF-3): another business's admin URL shows not-found, not the owner's data under it */}
                    {selectionRequired && !reminderDismissed && !pathname.includes("/admin/plans") && tenantSlug === auth.business?.id && (
                        <div role="status" aria-label="Plan reminder"
                             className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                            <p>
                                Choose how your restaurant starts on Agafari.{" "}
                                <Link to={`/${tenantSlug}/admin/plans`} className="font-semibold underline">Go to Subscription &amp; Plans</Link>
                            </p>
                            <button type="button" aria-label="Dismiss plan reminder" className="text-amber-900 hover:text-amber-950"
                                    onClick={() => { writeReminderDismissed(auth.business?.id); setReminderDismissed(true); }}>
                                ×
                            </button>
                        </div>
                    )}{/* AGF FE-2 */}
                    {auth.business?.id && tenantSlug !== auth.business.id ? <NotFound context="owner"/>
                        : <Suspense fallback={<PageLoading/>}><Outlet/></Suspense>}{/* AGF-S2-40: the side menu stays while a page loads */}
                </div>
            </main>
        </div>
    );
}