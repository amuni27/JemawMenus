import { useState } from "react";
import { isValidPhoneNumber } from "react-phone-number-input";
import SettingsWindow from "./SettingsWindow";
import { FixedValue, PhoneField, SelectField, TextField } from "./SettingsFields";
import { useFieldErrors } from "../../utils/fieldErrors";
import { SUPPORTED_CURRENCIES, displayCurrency } from "../../utils/currency";
import { profileApi } from "../../api/profileApi";
import { GOOGLE_MAPS_FIND_URL, googleMapsUrlProblem } from "../../utils/googleMapsUrl";
import {
  CITY_MESSAGE, LINK_KEEP_MESSAGE, STATE_MESSAGE, STREET_MESSAGE, US_STATES, ZIP_MESSAGE, countryName, countryOf,
  isUsState, isUsZip, phoneMatchesCountry, phoneMessage, usZipProblem,
} from "../../utils/countryRules";
import { US_TIME_ZONES, US_ZONE_MESSAGE, isUsZone } from "../../utils/timeZones";
import { useToast } from "../ui/ToastContext";
import { BusinessDTO } from "../../services/authService";

interface Props {
  open: boolean;
  onClose: () => void;
  business: BusinessDTO;
  onSaved: () => void;
}

// AGF-S2-12 CR1: the phone must belong to the restaurant's country (D-CR1-3)
const isValidPhone = (country: "ET" | "US", p?: string) =>
  !p || (phoneMatchesCountry(country, p) && isValidPhoneNumber(p));

export default function BusinessProfileModal({ open, ...props }: Props) {
  return open ? <BusinessProfileForm {...props} /> : null;
}

function BusinessProfileForm({ onClose, business, onSaved }: Omit<Props, "open">) {
  const toast = useToast();
  const [name, setName] = useState(business.name ?? "");
  const [phone, setPhone] = useState(business.businessPhone ?? "");
  const [address, setAddress] = useState(business.streetAddress ?? "");
  const [city, setCity] = useState(business.city ?? "");
  const [region, setRegion] = useState(business.state ?? "");
  const [zipcode, setZipcode] = useState(business.zipcode ?? "");
  const [timeZone, setTimeZone] = useState(isUsZone(business.timeZone) ? business.timeZone! : ""); // AGF-S2-26 (US only)
  const [currency, setCurrency] = useState<string>(displayCurrency(business.currency));
  const [locationUrl, setLocationUrl] = useState(business.locationUrl ?? ""); // AGF-S2-12
  const [problems, setProblems] = useState<Record<string, string>>({}); // found when saving; each goes away once its field changes
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const serverErrors = useFieldErrors(); // AGF-S2-11

  // AGF-S2-12 CR1: the stored country decides the fields; it can't be changed here (D-CR1-4)
  const country = countryOf(business.country);
  const us = country === "US";
  // D-CR1-5: an Ethiopian restaurant may replace its saved link but not remove it
  const linkMustStay = !us && !!business.locationUrl;

  const change = (field: string, set: (value: string) => void) => (value: string) => {
    set(value);
    setProblems((known) => ({ ...known, [field]: "" }));
  };
  const errorFor = (field: string, value: string) => problems[field] || serverErrors.errorFor(field, value);

  const handleSave = async () => {
    const found: Record<string, string> = {};
    if (!name.trim()) found.name = "Restaurant name is required";
    // AGF-S2-58: a saved phone can be replaced but not removed; restaurants without one can still save other changes
    if (!isValidPhone(country, phone) || (!phone && business.businessPhone)) found.businessPhone = phoneMessage(country);
    if (us) {
      if (!address.trim()) found.streetAddress = STREET_MESSAGE;
      if (!city.trim()) found.city = CITY_MESSAGE;
      if (!isUsState(region)) found.state = STATE_MESSAGE;
      if (!isUsZip(zipcode)) found.zipcode = ZIP_MESSAGE;
      if (!isUsZone(timeZone)) found.timeZone = US_ZONE_MESSAGE;
    }
    const linkProblem = googleMapsUrlProblem(locationUrl) ?? (linkMustStay && !locationUrl.trim() ? LINK_KEEP_MESSAGE : null);
    if (linkProblem) found.locationUrl = linkProblem;
    setProblems(found);
    setError("");
    if (Object.keys(found).length > 0) { setAttempt((n) => n + 1); return; }
    // AGF-S2-12 (D-S2-12-P1): sent only when changed; "" removes the saved link
    const locationChanged = locationUrl.trim() !== (business.locationUrl ?? "");

    setSaving(true);
    try {
      await profileApi.updateBusiness(business.id, {
        name: name.trim(),
        businessPhone: phone || undefined,
        // AGF-S2-12 CR1: address fields only for the United States (Ethiopia doesn't collect them)
        ...(us ? { streetAddress: address.trim(), city: city.trim(), state: region.trim().toUpperCase(), zipcode: zipcode.trim() } : {}),
        // AGF-S2-26: US only, sent only when changed
        ...(us && timeZone !== business.timeZone ? { timeZone } : {}),
        // Only when changed, so a legacy stored value never blocks other profile edits
        currency: currency !== displayCurrency(business.currency) ? currency : undefined,
        // AGF-S2-12: sent only when changed; "" removes the link (D-S2-12-P1)
        ...(locationChanged ? { locationUrl: locationUrl.trim() } : {}),
      });
      toast("Restaurant details updated");
      onSaved();
      onClose();
    } catch (err) {
      // AGF-S2-11: field errors under their fields; otherwise the server message
      setError(serverErrors.apply(err, {
        name: name.trim(), businessPhone: phone, streetAddress: address.trim(), city: city.trim(),
        state: region.trim(), zipcode: zipcode.trim(), currency, locationUrl: locationUrl.trim(), timeZone,
      }, "Failed to update restaurant details") ?? "");
      setAttempt((n) => n + 1);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsWindow title="Edit restaurant details" action="Save changes" busy={saving ? "Saving…" : ""} onSave={handleSave} onClose={onClose} error={error} attempt={attempt}>
      <TextField label="Restaurant name" autoFocus value={name} error={errorFor("name", name.trim())} onChange={(e) => change("name", setName)(e.target.value)} />
      <PhoneField
        label="Restaurant phone"
        countries={[country]}
        value={phone}
        error={errorFor("businessPhone", phone) || (isValidPhone(country, phone) ? undefined : phoneMessage(country))}
        help="Guests can call this number from your menu."
        onChange={change("businessPhone", setPhone)}
      />
      {us && (
        <>
          <TextField label="Street address" autoComplete="street-address" value={address} error={errorFor("streetAddress", address.trim())} onChange={(e) => change("streetAddress", setAddress)(e.target.value)} />
          <TextField label="City" value={city} error={errorFor("city", city.trim())} onChange={(e) => change("city", setCity)(e.target.value)} />
          <div className="st-pair">
            <SelectField label="State" value={region.trim().toUpperCase()} error={errorFor("state", region.trim())} onChange={(e) => change("state", setRegion)(e.target.value)}>
              <option value="">Select a state</option>
              {US_STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
            </SelectField>
            <TextField
              label="ZIP code"
              value={zipcode}
              inputMode="numeric"
              maxLength={10}
              error={errorFor("zipcode", zipcode.trim()) || (usZipProblem(zipcode) ?? undefined)}
              onChange={(e) => change("zipcode", setZipcode)(e.target.value)}
            />
          </div>
          <SelectField label="Time zone" value={timeZone} error={errorFor("timeZone", timeZone)} onChange={(e) => change("timeZone", setTimeZone)(e.target.value)}>
            <option value="">Select a time zone</option>
            {US_TIME_ZONES.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
          </SelectField>
        </>
      )}

      {/* AGF-S2-02: one currency for all prices on this restaurant's menus */}
      <SelectField
        label="Currency"
        value={currency}
        error={errorFor("currency", currency)}
        help="For all prices on your menus. Changing it doesn't convert your prices."
        onChange={(e) => setCurrency(e.target.value)}
      >
        {SUPPORTED_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
        {!(SUPPORTED_CURRENCIES as readonly string[]).includes(displayCurrency(business.currency)) && (
          <option value={displayCurrency(business.currency)}>{displayCurrency(business.currency)} (current)</option>
        )}
      </SelectField>

      {/* AGF-S2-12: the restaurant's Google Maps share link powers "Get Directions" on the guest menu */}
      <TextField
        label={us ? "Google Maps link (optional)" : "Google Maps link"}
        placeholder="https://maps.app.goo.gl/…"
        inputMode="url"
        value={locationUrl}
        maxLength={2048}
        error={errorFor("locationUrl", locationUrl.trim())}
        onChange={(e) => change("locationUrl", setLocationUrl)(e.target.value)}
        help={<>
          {!us && !business.locationUrl && "Required for restaurants in Ethiopia. "}
          Open your restaurant in Google Maps, choose Share and paste the link here.
        </>}
      />
      <p className="st-links">
        <a href={GOOGLE_MAPS_FIND_URL} target="_blank" rel="noopener noreferrer" className="st-link">Find on Google Maps</a>
        {locationUrl && !linkMustStay && (
          <button type="button" className="st-link" onClick={() => change("locationUrl", setLocationUrl)("")}>Remove link</button>
        )}
      </p>
      {/* AGF-S2-12 CR1: read-only; the location fields follow it */}
      <FixedValue label="Country" value={countryName(country)} />
    </SettingsWindow>
  );
}
