import { Suspense, useEffect, useRef, useState, type MouseEvent } from 'react';
import { NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { LogOut, Menu, X } from 'lucide-react';
import { ADMIN_TOKEN_KEY, adminApi, type AdminSummary } from '../../api/adminApi';
import PageLoading from '../../components/PageLoading';
import ExceptionsNavLink from './ExceptionsNavLink'; // AGF EX-F
import './admin.css';

// AGF E4-M1: the Super Admin console shell. The backend decides (ROLE_ADMIN on every request); without a valid admin
// session the console goes to its own sign-in page. Owner sessions are never read or changed here (SC5).
// AGF-S2-50: the owner dashboard's look. The sidebar stays in place while the page scrolls; below 1024 px it is a menu.

const GROUPS = [
  { name: 'Restaurants', links: [['subscriptions', 'Subscriptions'], ['plan-requests', 'Plan requests']] },
  { name: 'Revenue', links: [['monetization', 'Monetization'], ['prices', 'Prices'], ['exceptions', 'Exceptions']] },
  { name: 'Advertising', links: [['ads', 'Agafari ads'], ['restaurant-ads', 'Restaurant ads']] },
  { name: 'Control', links: [['publishing-gate', 'Publishing gate'], ['menu-colors', 'Menu colors'], ['audit', 'Audit log']] },
];

export default function SuperAdminLayout() {
  const navigate = useNavigate();
  const hasToken = !!localStorage.getItem(ADMIN_TOKEN_KEY);
  const [admin, setAdmin] = useState<AdminSummary | null>(null);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    if (!hasToken) return;
    let alive = true;
    adminApi.me().then(
      (res) => alive && setAdmin(res.data),
      () => {
        localStorage.removeItem(ADMIN_TOKEN_KEY);
        if (alive) setEnded(true);
      }
    );
    return () => { alive = false; };
  }, [hasToken]);

  if (!hasToken || ended) return <Navigate to="/super-admin/login" replace />;
  if (!admin) return <p role="status" className="p-6 text-gray-500">Checking your admin session…</p>;

  const signOut = () => {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    navigate('/super-admin/login', { replace: true });
  };
  return <Frame admin={admin} onSignOut={signOut} />;
}

function Frame({ admin, onSignOut }: { admin: AdminSummary; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const page = useRef<HTMLElement>(null);
  const focusNext = useRef<HTMLElement | null>(null); // where the focus goes once the menu has closed

  useEffect(() => {
    if (!open) {
      focusNext.current?.focus();
      focusNext.current = null;
      return;
    }
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeButton.current?.click(); };
    const wide = window.matchMedia?.('(min-width: 1024px)'); // the sidebar is always there: nothing left to close
    const onWide = () => setOpen(false);
    document.addEventListener('keydown', onKey);
    wide?.addEventListener('change', onWide);
    return () => {
      document.removeEventListener('keydown', onKey);
      wide?.removeEventListener('change', onWide);
    };
  }, [open]);

  const close = () => {
    focusNext.current = menuButton.current;
    setOpen(false);
  };
  // The sidebar is in view however far the page is scrolled, so the chosen page starts at its top
  const onNavClick = (e: MouseEvent) => {
    if (!(e.target as Element).closest('a')) return;
    document.documentElement.scrollTop = 0;
    if (!open) return;
    focusNext.current = page.current;
    setOpen(false);
  };
  const name = admin.fullName || 'Super Admin';
  const [mailbox, domain] = admin.email.split('@'); // a long address breaks after the @

  return (
    <div className={`sa ${open ? 'sa-open' : ''}`}>
      <div className="sa-shade" onClick={close} />
      <aside className="sa-side" id="super-admin-menu">
        <button type="button" ref={closeButton} className="sa-close" aria-label="Close menu" onClick={close}><X aria-hidden="true" /></button>
        <p className="sa-brand"><b>Agafari</b>Super Admin</p>
        <nav aria-label="Super Admin" onClick={onNavClick}>
          <ul><li><NavLink to="/super-admin" end>Overview</NavLink></li></ul>
          {GROUPS.map((group) => (
            <div key={group.name}>
              <p id={`sa-${group.name}`}>{group.name}</p>
              <ul aria-labelledby={`sa-${group.name}`}>
                {group.links.map(([path, label]) => (
                  <li key={path}>{path === 'exceptions' ? <ExceptionsNavLink /> : <NavLink to={`/super-admin/${path}`}>{label}</NavLink>}</li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="sa-foot">
          <button type="button" onClick={onSignOut}><LogOut aria-hidden="true" />Sign out</button>
          <div className="sa-who">
            <i aria-hidden="true">{name[0].toUpperCase()}</i>
            <div><b data-testid="admin-name">{name}</b><span>{mailbox}@<wbr />{domain}</span></div>
          </div>
        </div>
      </aside>
      <div className="sa-main" inert={open}>
        <header className="sa-bar">
          <button type="button" ref={menuButton} className="sa-menu" aria-label="Open menu" aria-controls="super-admin-menu" aria-expanded={open} onClick={() => setOpen(true)}>
            <Menu aria-hidden="true" />
          </button>
          Agafari Super Admin
        </header>
        <main ref={page} tabIndex={-1} className="sa-page">
          {/* AGF-S2-40: the side menu stays while a page loads */}
          <Suspense fallback={<PageLoading />}><Outlet context={admin} /></Suspense>
        </main>
      </div>
    </div>
  );
}
