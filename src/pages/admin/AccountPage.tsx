import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { CircleAlert, Clock, Copy, ExternalLink, Pencil } from "lucide-react";
import { displayCurrency } from "../../utils/currency";
import { formatSubdomain } from "../../utils/subdomain";
import { publicMenuUrl } from "../../utils/publicMenuUrl";
import { shareUrl } from "../../utils/shareUrl";
import { WEEK_DAYS, fromApiHours } from "../../utils/businessHours";
import { US_STATES, countryName, countryOf } from "../../utils/countryRules";
import { timeZoneLabel } from "../../utils/timeZones";
import CopyLinkButton from "../../components/ui/CopyLinkButton";
import { useAuth } from "../../app/context/AuthContext";
import type { BusinessDTO } from "../../services/authService";
import UserProfileModal from "../../components/account/UserProfileModal";
import ChangePasswordModal from "../../components/account/ChangePasswordModal";
import BusinessProfileModal from "../../components/account/BusinessProfileModal";
import BusinessLogoModal from "../../components/account/BusinessLogoModal";
import BusinessHoursModal from "../../components/account/BusinessHoursModal";
import { FixedNote } from "../../components/account/SettingsFields";
import BusinessLogo from "../../components/ui/BusinessLogo";
import PlanLink from "../../components/plan/PlanLink";
import { MenuColorsCard } from "../../components/menu/MenuColorsEntry";
import "../menus/menuForm.css";
import "../../components/account/settings.css";

// AGF-S2-58: the restaurant first (logo, name, guest link), then what can be changed, one card per window.

function Card({ title, action, what, onEdit, children }: { title: string; action: string; what: string; onEdit: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <section className="st-card" aria-labelledby={id}>
      <header>
        <h3 id={id}>{title}</h3>
        <button type="button" className="mf-btn st-edit" onClick={onEdit}><Pencil aria-hidden="true" /><span>{action}{what && <span className="mf-sr"> {what}</span>}</span></button>
      </header>
      {children}
    </section>
  );
}

function Row({ label, value, none = "Not added", children }: { label: string; value?: string | null; none?: string; children?: ReactNode }) {
  return <div><dt>{label}</dt><dd>{value || <span className="st-none">{none}</span>}{children}</dd></div>;
}

/** An address that opens in a new tab, always shown in full */
const Address = ({ url }: { url: string }) => (
  <a href={url} target="_blank" rel="noopener noreferrer" title="Opens in a new tab" className="st-url">{url}<ExternalLink aria-hidden="true" /></a>
);

function Hours({ business }: { business: BusinessDTO }) {
  const week = fromApiHours(business.businessHours);
  if (business.open24_7 || !week) {
    const [title, text] = business.open24_7 ? ["Open 24/7", "Guests see your restaurant as always open."]
      : business.businessHours === undefined ? ["Not loaded yet", "Your hours appear here once they're loaded."] // a session saved without them
      : ["No hours added yet", "Guests don't see opening hours."];
    return <p className="st-always"><Clock aria-hidden="true" /><span><b>{title}</b>{text}</span></p>;
  }
  return (
    <table className="st-hours">
      <caption className="mf-sr">Opening hours</caption>
      <tbody>
        {WEEK_DAYS.map(({ key, name }) => {
          const { enabled, start, end } = week[key];
          return (
            <tr key={key}>
              <th scope="row">{name}</th>
              <td>{enabled ? <><span>{start} – {end}</span>{end <= start && end !== "00:00" && <span className="st-note"> next day</span>}</> : <span className="st-none">Closed</span>}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const TITLE = "Account & Settings";
type Window = "account" | "restaurant" | "logo" | "hours" | "password";

export default function AccountPage() {
  const { user, business, refresh } = useAuth();
  const [open, setOpen] = useState<Window | null>(null);
  const [outdated, setOutdated] = useState(false);

  /** The known values stay on the page when the latest can't be loaded */
  const load = useCallback(async () => setOutdated((await refresh()) === false), [refresh]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  useEffect(() => { void load(); }, []);

  if (!user || !business) {
    return (
      <div className="st-page">
        <h2>{TITLE}</h2>
        <div role="status" className="st-wait">
          <span className="mf-sr">Loading account...</span>
          {[3, 5, 2].map((lines) => <div key={lines} className="st-card">{Array.from({ length: lines }, (_, i) => <i key={i} />)}</div>)}
        </div>
      </div>
    );
  }

  const country = countryOf(business.country);
  // AGF-S2-20: the configured guest menu address (null when the configuration is invalid)
  const guestMenuUrl = business.id ? publicMenuUrl(business.id) : null;
  const state = US_STATES.find((s) => s.code === business.state?.trim().toUpperCase())?.name ?? business.state;
  const address = [business.streetAddress, business.city, [state, business.zipcode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const noHours = !business.open24_7 && (business.businessHours === null || business.businessHours?.length === 0);
  const close = () => setOpen(null);

  return (
    <div className="st-page">
      <h2>{TITLE}</h2>
      <p className="mf-intro">Your details, your restaurant and what guests see about it.</p>

      {outdated && (
        <div role="alert" className="mf-failed">
          <CircleAlert aria-hidden="true" />
          <div>
            <p>We couldn't load your latest settings. What you see here may be out of date.</p>
            <button type="button" className="mf-btn" onClick={load}>Try again</button>
          </div>
        </div>
      )}

      <section className="st-card st-head" aria-label="Your restaurant">
        <div className="st-who">
          {/* AGF-S2-01: the same logo guests see, or the initials when there is none */}
          <BusinessLogo name={business.name} logoUrl={business.logoUrl} className="st-mark" />
          <div>
            <h3>{business.name}</h3>
            <p>{countryName(country)} · {displayCurrency(business.currency)}</p>
            <button type="button" className="st-link" onClick={() => setOpen("logo")}>{business.logoUrl ? "Change logo" : "Add logo"}</button>
          </div>
        </div>
        <div className="st-guest">
          <div>
            <p className="st-label">Guest menu link</p>
            {guestMenuUrl ? (
              <>
                <Address url={guestMenuUrl} />
                <p className="st-note">Copy link gives you a version that shows your name and logo in chat apps. It opens the same menu.</p>
              </>
            ) : (
              // AGF-S2-20: invalid configured address → no link and nothing to copy (fail closed)
              <p className="st-note">Guest menu link unavailable</p>
            )}
          </div>
          {/* AGF-S2-21: copies the share page (restaurant preview in chat apps); it opens the same guest menu */}
          {guestMenuUrl && <CopyLinkButton url={shareUrl(business.id)} successMessage="Guest menu link copied" className="mf-btn" icon={<Copy aria-hidden="true" />} />}
        </div>
      </section>

      <div className="st-cards">
        <Card title="Restaurant details" action="Edit" what="restaurant details" onEdit={() => setOpen("restaurant")}>
          <dl className="st-list">
            <Row label="Name" value={business.name} />
            <Row label="Phone" value={business.businessPhone} />
            {/* AGF-S2-12 CR1: Ethiopian restaurants have no address rows (location = the Google Maps link) */}
            {country === "US" && <Row label="Address" value={address} />}
            {country === "US" && <Row label="Time zone" value={timeZoneLabel(business.timeZone)} />}
            <Row label="Currency" value={displayCurrency(business.currency)}><p className="st-note">For all prices on your menus</p></Row>
            {/* AGF-S2-12 */}
            <div>
              <dt>Google Maps link</dt>
              <dd>{business.locationUrl ? <Address url={business.locationUrl} /> : <><span className="st-none">Not added</span><p className="st-note">Guests use it for “Get Directions”.</p></>}</dd>
            </div>
          </dl>
          <div className="st-group">
            <FixedNote />
            <dl className="st-list">
              <Row label="Country" value={countryName(country)} />
              {/* AGF-S2-10: the stored host as-is (no second domain) */}
              <Row label="Subdomain" value={formatSubdomain(business.customSubdomain)} none="Not set" />
            </dl>
          </div>
        </Card>

        <Card title="Business hours" action={noHours ? "Add hours" : "Edit"} what={noHours ? "" : "business hours"} onEdit={() => setOpen("hours")}>
          <Hours business={business} />
        </Card>

        <Card title="Your account" action="Edit" what="your account" onEdit={() => setOpen("account")}>
          <dl className="st-list">
            <Row label="Name" value={user.fullName} />
            <Row label="Phone" value={user.phoneNumber} />
            <Row label="Email" value={user.email}><FixedNote /></Row>
          </dl>
        </Card>

        <Card title="Security" action="Change" what="password" onEdit={() => setOpen("password")}>
          <p className="st-label">Password</p>
          <p className="st-note">You need your current password to change it.</p>
        </Card>

        {/* AGF-S2-41: hidden unless menu palettes are on */}
        <MenuColorsCard businessId={business.id} />
        {/* ONB Phase 1: plans are managed in Subscription & Plans (hidden unless plans are visible) */}
        <PlanLink plansHref={`/${business.id}/admin/plans`} />
      </div>

      <UserProfileModal open={open === "account"} onClose={close} user={user} onSaved={load} />
      <ChangePasswordModal open={open === "password"} onClose={close} />
      <BusinessProfileModal open={open === "restaurant"} onClose={close} business={business} onSaved={load} />
      <BusinessLogoModal open={open === "logo"} onClose={close} business={business} onSaved={load} />
      <BusinessHoursModal open={open === "hours"} onClose={close} business={business} onSaved={load} />
    </div>
  );
}
