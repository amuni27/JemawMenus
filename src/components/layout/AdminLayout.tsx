import {Suspense, useEffect, useRef, useState} from "react";
import {Link, Outlet, useLocation} from "react-router-dom";
import {BadgePercent, BookOpen, ChevronsUpDown, CreditCard, LayoutDashboard, LogOut, Megaphone, Menu, QrCode, Settings, User, X} from "lucide-react";
import {useAuth} from "../../app/context/AuthContext.tsx";
import NotFound from "../NotFound.tsx";
import PageLoading from "../PageLoading.tsx";
import EmailVerificationBanner from "../auth/EmailVerificationBanner";
import restaurantAdsApi from "../../api/restaurantAdsApi";
import planApi from "../../api/planApi";
import "./ownerSidebar.css"; // AGF-S2-55

// AGF-S2-09: Dashboard added; login still lands on Menus (D4)
const NAV_ITEMS = [
    {label: "Dashboard", path: "admin", exact: true, icon: LayoutDashboard},
    {label: "Menus", path: "admin/menus", exact: false, icon: BookOpen},
    {label: "QR Code", path: "admin/qrcode", exact: false, icon: QrCode},
    {label: "Specials", path: "admin/specials", exact: false, icon: BadgePercent}, // AGF-S2-25 (not "Deals", S2-29)
];
// AGF E4-M8: shown only when the restaurant can manage its own ads (current Model 3, ads on) or still has ads to view or archive
const ADS_ITEM = {label: "Ads", path: "admin/ads", exact: false, icon: Megaphone};
// AGF-S2-55: below the others, with the account. "Help & feedback" stays out until it has somewhere to lead
const SETTINGS_ITEM = {label: "Settings", path: "admin/account", exact: false, icon: Settings};
// ONB Phase 1: shown only while the owner plan view is visible (owner-plans-visible)
const PLANS_ITEM = {label: "Subscription & Plans", path: "admin/plans", exact: false, icon: CreditCard};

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
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const {pathname} = useLocation();
    const tenantSlug = pathname.split("/")[1]; // crude extract
    const [accountOpen, setAccountOpen] = useState(false);
    const [showAds, setShowAds] = useState(false);
    const [showPlans, setShowPlans] = useState(false);
    const [selectionRequired, setSelectionRequired] = useState(false);
    const [reminderDismissed, setReminderDismissed] = useState(() => readReminderDismissed(auth.business?.id));
    const accountRef = useRef<HTMLDivElement | null>(null);
    const closeButton = useRef<HTMLButtonElement>(null);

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
        if (!accountOpen) return;
        const onClickOutside = (e: MouseEvent) => {
            if (!accountRef.current?.contains(e.target as Node)) setAccountOpen(false);
        };
        document.addEventListener("mousedown", onClickOutside);
        return () => document.removeEventListener("mousedown", onClickOutside);
    }, [accountOpen]);

    // Escape closes the profile menu first, then the phone menu
    useEffect(() => {
        if (!accountOpen && !sidebarOpen) return;
        const onEsc = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            if (accountOpen) {
                accountRef.current?.querySelector<HTMLElement>("[aria-expanded]")?.focus();
                setAccountOpen(false);
            } else closeButton.current?.click();
        };
        document.addEventListener("keydown", onEsc);
        return () => document.removeEventListener("keydown", onEsc);
    }, [accountOpen, sidebarOpen]);

    // AGF-S2-55: the phone menu, as in the Super Admin portal
    const menuButton = useRef<HTMLButtonElement>(null);
    const page = useRef<HTMLElement>(null);
    const focusNext = useRef<HTMLElement | null>(null); // where the focus goes once the menu has closed
    useEffect(() => {
        if (!sidebarOpen) {
            focusNext.current?.focus();
            focusNext.current = null;
            return;
        }
        closeButton.current?.focus();
        const wide = window.matchMedia?.("(min-width: 768px)"); // the sidebar is always there: nothing left to close
        const onWide = () => setSidebarOpen(false);
        wide?.addEventListener("change", onWide);
        return () => wide?.removeEventListener("change", onWide);
    }, [sidebarOpen]);

    function closeSidebar() {
        focusNext.current = menuButton.current;
        setAccountOpen(false);
        setSidebarOpen(false);
    }
    // The sidebar is in view however far the page is scrolled, so the chosen page starts at its top
    function onPageChosen() {
        document.documentElement.scrollTop = 0;
        setAccountOpen(false);
        if (!sidebarOpen) return;
        focusNext.current = page.current;
        setSidebarOpen(false);
    }

    const item = ({label, path, exact, icon: Icon}: typeof SETTINGS_ITEM) => {
        const active = exact
            ? pathname.replace(/\/+$/, "") === `/${tenantSlug}/${path}`
            : pathname.includes(path);
        return (
            <Link to={`/${tenantSlug}/${path}`} onClick={onPageChosen} aria-current={active ? "page" : undefined} className="os-item">
                <Icon aria-hidden="true"/>{label}
            </Link>
        );
    };
    const {fullName, email} = auth.user ?? {};

    return (
        <div className={`flex min-h-screen bg-gray-50 ${sidebarOpen ? "os-open" : ""}`}>
            <div className="os-shade" onClick={closeSidebar}/>
            <aside className="os-side" id="owner-menu">
                <button type="button" ref={closeButton} className="os-close" aria-label="Close menu" onClick={closeSidebar}><X aria-hidden="true"/></button>
                <div className="os-top">
                    <p className="os-mark">AGAFARI</p>
                    <h1 className="os-name">{auth.business?.name}</h1>
                    <p className="os-role">Restaurant workspace</p>
                </div>
                <nav aria-label="Restaurant">
                    <ul>
                        {[...NAV_ITEMS, ...(showAds ? [ADS_ITEM] : []), ...(showPlans ? [PLANS_ITEM] : [])].map((i) => <li key={i.path}>{item(i)}</li>)}
                    </ul>
                </nav>
                <div className="os-foot">
                    {item(SETTINGS_ITEM)}
                    <div ref={accountRef} className="os-who">
                        {accountOpen && (
                            <div className="os-pop" id="owner-account-menu">
                                <p>Signed in as<br/>{email}</p>
                                <Link to={`/${tenantSlug}/admin/account`} onClick={onPageChosen} className="os-item"><User aria-hidden="true"/>Account</Link>
                                <button type="button" className="os-item" onClick={auth.logout}><LogOut aria-hidden="true"/>Sign out</button>
                            </div>
                        )}
                        <button type="button" className="os-card" aria-expanded={accountOpen} aria-controls={accountOpen ? "owner-account-menu" : undefined}
                                onClick={() => setAccountOpen((v) => !v)}>
                            <i aria-hidden="true">{Array.from(fullName?.trim() || email || "?")[0].toUpperCase()}</i>
                            <div>{fullName && <b>{fullName}</b>}<span>{email}</span></div>
                            <ChevronsUpDown aria-hidden="true"/>
                        </button>
                    </div>
                </div>
            </aside>

            {/* Main content */}
            <main ref={page} tabIndex={-1} inert={sidebarOpen} className="os-page flex-1">
                <header className="os-bar">
                    <button type="button" ref={menuButton} className="os-menu" aria-label="Open menu" aria-controls="owner-menu" aria-expanded={sidebarOpen}
                            onClick={() => setSidebarOpen(true)}><Menu aria-hidden="true"/></button>
                    <span>{auth.business?.name}</span>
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