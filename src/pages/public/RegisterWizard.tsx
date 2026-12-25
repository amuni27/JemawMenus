import {useEffect, useRef, useState} from "react";
import { apiFieldNames, useFieldErrors } from "../../utils/fieldErrors";
import { isStrongPassword } from "../../utils/passwordPolicy";
import { GOOGLE_MAPS_FIND_URL, googleMapsUrlProblem } from "../../utils/googleMapsUrl";
import { US_TIME_ZONES, defaultZoneForState, isUsZone } from "../../utils/timeZones";
import { COUNTRIES, type CountryCode, US_STATES, isUsState, isUsZip, phoneMatchesCountry, phoneMessage, usZipProblem } from "../../utils/countryRules";
import AuthLayout from "../../components/auth/AuthLayout";
import { Field, PasswordField, PasswordRules, TextField } from "../../components/auth/AuthFields";
import WeekHoursFields from "../../components/account/WeekHoursFields";
import { type WeekHours, blankWeek, hoursProblems, submittedHours, toApiHours, weekText } from "../../utils/businessHours";
import WizardStepper from "../../components/wizard/WizardStepper";
import {useAuth} from "../../app/context/AuthContext";
import {useToast} from "../../components/ui/ToastContext";
import {Link, useNavigate} from "react-router-dom";
import PhoneInput, {isValidPhoneNumber} from "react-phone-number-input";
import "react-phone-number-input/style.css";
import etFlag from "../../assets/flags/et.svg";
import usFlag from "../../assets/flags/us.svg";

// ----- Types ---------------------------------------------------------------
interface PersonalInfo {
    fullName: string;
    email: string;
    phone: string; // optional -> backend phoneNumber
    password: string;
    confirm: string;
}

interface BusinessInfo {
    businessName: string;
    businessPhone: string;

    // AGF-S2-12 CR1: the country decides the location fields (D-CR1-1)
    country: CountryCode;
    address: string; // streetAddress (United States only)
    city: string; // United States only
    region: string; // backend "state": the US state code (United States only)
    postalCode: string; // backend "zipcode": the US ZIP code (United States only)
    timeZone: string; // AGF-S2-26: IANA zone, United States only (Ethiopia is always Africa/Addis_Ababa)

    // AGF-S2-12: optional Google Maps share link (replaces sub-city, woreda, kebele and house number, D-S2-12-1)
    locationUrl: string; // required for Ethiopia, optional for the United States (CR1)
}

interface BusinessHours {
    open247: boolean;
    days: WeekHours;
}

interface WizardState {
    personal: PersonalInfo;
    business: BusinessInfo;
    hours: BusinessHours;
    subdomain: string;
}

// ----- Phone Validation (AGF-S2-12 CR1: Ethiopian or US numbers, D-CR1-3) ---
const isValidPhoneFor = (country: CountryCode, phone?: string) =>
    !!phone && phoneMatchesCountry(country, phone) && isValidPhoneNumber(phone);

// The owner's own phone is optional and may be Ethiopian or American
const isValidOwnerPhone = (phone: string) => isValidPhoneFor("ET", phone) || isValidPhoneFor("US", phone);

// Copied from the installed country-flag-icons package (MIT), so the browser doesn't fetch them from its website (AGF-S2-48)
const FLAGS = {
    ET: ({title}: { title: string }) => <img src={etFlag} alt={title}/>,
    US: ({title}: { title: string }) => <img src={usFlag} alt={title}/>,
};

// ----- Default State ------------------------------------------------------
const defaultState: WizardState = {
    personal: {
        fullName: "",
        email: "",
        phone: "",
        password: "",
        confirm: "",
    },
    business: {
        businessName: "",
        businessPhone: "",
        address: "",
        country: "ET",
        city: "",
        region: "",
        postalCode: "",
        timeZone: "",
        locationUrl: "",
    },
    hours: {
        open247: false,
        days: blankWeek(), // AGF-S2-39: no suggested hours (D4)
    },
    subdomain: "",
};

const steps = [
    {label: "Personal", title: "First, about you.", lead: "You'll sign in with this email and password."},
    {label: "Business", title: "Now, your restaurant.", lead: "Guests see this name and phone number on your menu."},
    {label: "Hours", title: "When are you open?", lead: "Choose your days and times. You can change them later."},
];

// Wizard step holding each backend registration field (AGF-S2-11)
const FIELD_STEP: Record<string, number> = {
    fullName: 0, email: 0, phoneNumber: 0, password: 0,
    country: 1, businessName: 1, businessPhone: 1, streetAddress: 1, city: 1, state: 1, zipcode: 1, timeZone: 1, locationUrl: 1,
    customSubdomain: 2, businessHours: 2,
};

const SHORT_NAME_MESSAGE = "Use 3 to 30 lowercase letters, numbers or single hyphens.";

export default function RegisterWizard() {
    const [step, setStep] = useState(0);
    const [data, setData] = useState<WizardState>(defaultState);
    const [error, setError] = useState<string>();
    const [submitting, setSubmitting] = useState(false);
    const serverErrors = useFieldErrors(); // AGF-S2-11
    const [attempt, setAttempt] = useState(0); // AGF-S2-39: refused "Complete Signup" clicks on the Hours step
    const shortNameInput = useRef<HTMLInputElement>(null);

    const {register, loading} = useAuth();
    const toast = useToast();
    const nav = useNavigate();

    // ---------- Validation --------------------------------------------------
    const validateStep = () => {
        if (step === 0) {
            const {fullName, email, phone, password, confirm} = data.personal;

            if (!fullName || !email || !password || !confirm) return false;
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;

            // Personal phone is optional; if entered, it must be a valid Ethiopian or US number.
            if (phone && !isValidOwnerPhone(phone)) return false;

            if (!isStrongPassword(password) || password !== confirm) return false;

            return true;
        }

        if (step === 1) {
            const b = data.business;

            if (!b.businessName.trim()) return false;

            // Business phone is required and must belong to the selected country.
            if (!isValidPhoneFor(b.country, b.businessPhone)) return false;

            // AGF-S2-12: a given link must be a Google Maps share link
            if (googleMapsUrlProblem(b.locationUrl)) return false;

            // AGF-S2-12 CR1: Ethiopia needs the link; the United States needs the full address
            if (b.country === "ET") return !!b.locationUrl.trim();
            return !!b.address.trim() && !!b.city.trim() && isUsState(b.region) && isUsZip(b.postalCode) && isUsZone(b.timeZone);
        }

        if (step === 2) return validHours() && validShortName();

        return false;
    };

    const validHours = () => data.hours.open247 || Object.keys(hoursProblems(data.hours.days)).length === 0;

    const validShortName = () => {
        const sub = data.subdomain.trim().toLowerCase();

        // matches backend: /^[a-z0-9]+(?:-[a-z0-9]+)*$/
        return sub.length >= 3 && sub.length <= 30 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(sub);
    };

    // AGF-S2-39: a refused "Complete Signup" shows every problem on the step and moves to the first. The hours come first
    // and focus their own field.
    useEffect(() => {
        if (attempt > 0 && validHours()) shortNameInput.current?.focus();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- only on a new attempt, not on every edit
    }, [attempt]);

    // AGF-S2-48: a new step starts at its heading, so screen readers announce it
    const title = useRef<HTMLHeadingElement>(null);
    const shownStep = useRef(step);
    useEffect(() => {
        if (shownStep.current === step) return;
        shownStep.current = step;
        title.current?.focus();
    }, [step]);

    const next = () => validateStep() && setStep((s) => Math.min(s + 1, 2));
    const back = () => setStep((s) => Math.max(s - 1, 0));

    // ---------- Submit ------------------------------------------------------
    const complete = async () => {
        if (!validateStep()) {
            setAttempt((n) => n + 1);
            return;
        }

        setSubmitting(true);
        setError(undefined);

        try {
            const p = data.personal;
            const b = data.business;
            const h = data.hours;

            const payload = {
                // user
                fullName: p.fullName.trim(),
                email: p.email.trim().toLowerCase(),
                phoneNumber: p.phone.trim() || undefined,
                password: p.password,

                // business
                businessName: b.businessName.trim(),
                businessPhone: b.businessPhone.trim(),

                // AGF-S2-12 CR1: only the selected country's location fields are sent
                country: b.country,
                ...(b.country === "US"
                    ? { streetAddress: b.address.trim(), city: b.city.trim(), state: b.region.trim(), zipcode: b.postalCode.trim(), timeZone: b.timeZone }
                    : {}),
                locationUrl: b.locationUrl.trim() || undefined, // AGF-S2-12

                // subdomain
                customSubdomain: data.subdomain.trim().toLowerCase(),
                currency: b.country === "US" ? "USD" : "ETB", // D-CR1-8 (the backend decides)

                // hours
                open24_7: h.open247,
                businessHours: h.open247 ? [] : toApiHours(h.days),
            };

            await register(payload);
            toast("Registration successful!");
            nav('/auth/login');
        } catch (err) {
            // AGF-S2-11: show field errors under their fields and open the first step that has one;
            // anything else (e.g. "This email is already registered.") keeps the server message
            const p = data.personal;
            const b = data.business;
            const banner = serverErrors.apply(err, {
                fullName: p.fullName.trim(), email: p.email.trim().toLowerCase(), phoneNumber: p.phone.trim(), password: p.password,
                country: b.country, businessName: b.businessName.trim(), businessPhone: b.businessPhone.trim(), streetAddress: b.address.trim(),
                city: b.city.trim(), state: b.region.trim(), zipcode: b.postalCode.trim(), timeZone: b.timeZone, locationUrl: b.locationUrl.trim(),
                customSubdomain: data.subdomain.trim().toLowerCase(), ...submittedHours(data.hours.days),
            }, "Registration failed");
            const steps = apiFieldNames(err).map((f) => FIELD_STEP[f]).filter((s) => s !== undefined);
            if (steps.length > 0) setStep(Math.min(...steps));
            if (banner) toast(banner);
            setError(banner ?? undefined);
        } finally {
            setSubmitting(false);
        }
    };

    // ---------- Helpers -----------------------------------------------------
    const update = (key: keyof WizardState, value: any) =>
        setData((d) => ({...d, [key]: value}));

    // ---------- Render ------------------------------------------------------
    const p = data.personal;
    const b = data.business;
    const h = data.hours;
    const us = b.country === "US";
    const problems = {
        phone: p.phone && !isValidOwnerPhone(p.phone) ? "Enter a valid Ethiopian or US phone number." : undefined,
        confirm: p.confirm && p.password !== p.confirm ? "Passwords do not match." : undefined,
        businessPhone: b.businessPhone && !isValidPhoneFor(b.country, b.businessPhone) ? phoneMessage(b.country) : undefined,
        zip: us ? usZipProblem(b.postalCode) ?? undefined : undefined,
        link: googleMapsUrlProblem(b.locationUrl) ?? undefined,
    };

    const renderPersonal = () => (
        <div className="au-stack">
            <TextField
                label="Full Name *"
                autoComplete="name"
                aria-required
                value={p.fullName}
                error={serverErrors.errorFor("fullName", p.fullName.trim())}
                onChange={(e) => update("personal", {...p, fullName: e.target.value})}
            />

            <TextField
                label="Email *"
                type="email"
                autoComplete="email"
                aria-required
                value={p.email}
                error={serverErrors.errorFor("email", p.email.trim().toLowerCase())}
                onChange={(e) => update("personal", {...p, email: e.target.value})}
            />

            <Field label="Phone" error={problems.phone ?? serverErrors.errorFor("phoneNumber", p.phone.trim())}>
                {(attributes) => (
                    <PhoneInput
                        {...attributes}
                        flags={FLAGS}
                        international
                        defaultCountry="ET"
                        countries={["ET", "US"]}
                        countryCallingCodeEditable={false}
                        value={p.phone}
                        onChange={(value) => update("personal", {...p, phone: value || ""})}
                        placeholder="Enter phone number"
                        className="au-combo"
                    />
                )}
            </Field>

            <PasswordField
                label="Password *"
                autoComplete="new-password"
                aria-required
                value={p.password}
                error={serverErrors.errorFor("password", p.password)}
                help={<PasswordRules password={p.password}/>}
                onChange={(e) => update("personal", {...p, password: e.target.value})}
            />

            <PasswordField
                label="Confirm Password *"
                autoComplete="new-password"
                aria-required
                value={p.confirm}
                error={problems.confirm}
                onChange={(e) => update("personal", {...p, confirm: e.target.value})}
            />
        </div>
    );

    const renderBusiness = () => {
        // AGF-S2-12 CR1: switching country keeps what was typed for the other one (not sent), and clears a
        // business phone that doesn't belong to the new country
        // AGF-S2-26: follow the state's default unless the owner picked another zone
        const zoneAfterStateChange = (state: string) =>
            !b.timeZone || b.timeZone === defaultZoneForState(b.region) ? defaultZoneForState(state) : b.timeZone;
        const chooseCountry = (country: CountryCode) => update("business", {
            ...b, country, businessPhone: phoneMatchesCountry(country, b.businessPhone) ? b.businessPhone : "",
        });

        return (
            <div className="au-stack">
                <Field label="Country *" error={serverErrors.errorFor("country", b.country)}>
                    {(attributes) => (
                        <select {...attributes} className="au-box" value={b.country} onChange={(e) => chooseCountry(e.target.value as CountryCode)}>
                            {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                        </select>
                    )}
                </Field>

                <TextField
                    label="Business Name *"
                    autoComplete="organization"
                    aria-required
                    value={b.businessName}
                    error={serverErrors.errorFor("businessName", b.businessName.trim())}
                    onChange={(e) => update("business", {...b, businessName: e.target.value})}
                />

                <Field label="Business Phone *" error={problems.businessPhone ?? serverErrors.errorFor("businessPhone", b.businessPhone.trim())}>
                    {(attributes) => (
                        <PhoneInput
                            {...attributes}
                            key={b.country}
                            aria-required
                            flags={FLAGS}
                            international
                            defaultCountry={b.country}
                            countries={[b.country]}
                            countryCallingCodeEditable={false}
                            value={b.businessPhone}
                            onChange={(value) => update("business", {...b, businessPhone: value || ""})}
                            placeholder="Enter business phone number"
                            className="au-combo"
                        />
                    )}
                </Field>

                {us && (
                    <>
                        <TextField
                            label="Street Address *"
                            autoComplete="street-address"
                            aria-required
                            error={serverErrors.errorFor("streetAddress", b.address.trim())}
                            value={b.address}
                            onChange={(e) => update("business", {...b, address: e.target.value})}
                        />

                        <TextField
                            label="City *"
                            autoComplete="address-level2"
                            aria-required
                            error={serverErrors.errorFor("city", b.city.trim())}
                            value={b.city}
                            onChange={(e) => update("business", {...b, city: e.target.value})}
                        />

                        <div className="au-two">
                            <Field label="State *" error={serverErrors.errorFor("state", b.region.trim())}>
                                {(attributes) => (
                                    <select
                                        {...attributes}
                                        className="au-box"
                                        aria-required
                                        value={b.region}
                                        onChange={(e) => update("business", {...b, region: e.target.value, timeZone: zoneAfterStateChange(e.target.value)})}
                                    >
                                        <option value="">Select a state</option>
                                        {US_STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
                                    </select>
                                )}
                            </Field>

                            <TextField
                                label="ZIP Code *"
                                inputMode="numeric"
                                autoComplete="postal-code"
                                maxLength={10}
                                aria-required
                                error={problems.zip ?? serverErrors.errorFor("zipcode", b.postalCode.trim())}
                                value={b.postalCode}
                                onChange={(e) => update("business", {...b, postalCode: e.target.value})}
                            />
                        </div>

                        {/* AGF-S2-26: pre-selected from the state; split states can pick another zone */}
                        <Field
                            label="Time zone *"
                            help="Pick another zone if your city uses a different one."
                            error={serverErrors.errorFor("timeZone", b.timeZone)}
                        >
                            {(attributes) => (
                                <select
                                    {...attributes}
                                    className="au-box"
                                    aria-required
                                    value={b.timeZone}
                                    onChange={(e) => update("business", {...b, timeZone: e.target.value})}
                                >
                                    <option value="">Select a time zone</option>
                                    {US_TIME_ZONES.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
                                </select>
                            )}
                        </Field>
                    </>
                )}

                {/* AGF-S2-12: find the restaurant in Google Maps (new tab), then paste its share link */}
                <div className="au-maps">
                    <a href={GOOGLE_MAPS_FIND_URL} target="_blank" rel="noopener noreferrer" className="au-link">
                        Find Location on Google Maps
                    </a>
                    <TextField
                        label={us ? "Google Maps link (optional)" : "Google Maps link *"}
                        placeholder="https://maps.app.goo.gl/…"
                        maxLength={2048}
                        aria-required={!us}
                        value={b.locationUrl}
                        error={problems.link ?? serverErrors.errorFor("locationUrl", b.locationUrl.trim())}
                        help="In Google Maps, open your restaurant, choose Share and paste the link here."
                        onChange={(e) => update("business", {...b, locationUrl: e.target.value})}
                    />
                </div>
            </div>
        );
    };

    const renderHours = () => (
        <div className="au-stack">
            <label className="au-check au-always">
                <input
                    type="checkbox"
                    checked={h.open247}
                    onChange={(e) => update("hours", {...h, open247: e.target.checked})}
                />
                Open 24/7
            </label>

            {!h.open247 && (
                <WeekHoursFields
                    registration
                    week={h.days}
                    onChange={(days) => update("hours", {...h, days})}
                    attempt={attempt}
                    serverError={(field) => serverErrors.errorFor(field, weekText(h.days))}
                />
            )}

            {/* AGF-S2-29: no promise of a working sub-domain until the permanent domain is decided (D2) */}
            <TextField
                ref={shortNameInput}
                label="Restaurant short name *"
                aria-required
                value={data.subdomain}
                error={serverErrors.errorFor("customSubdomain", data.subdomain.trim().toLowerCase())
                    ?? (attempt > 0 && !validShortName() ? SHORT_NAME_MESSAGE : undefined)}
                placeholder="your-restaurant"
                help="Reserved for your future Agafari web address. Guests use your menu link and QR code."
                onChange={(e) => update("subdomain", e.target.value.toLowerCase())}
            />
        </div>
    );

    const busy = loading || submitting;
    const ready = step === 2 || validateStep();
    const marked = step === 0 ? problems.phone || problems.confirm : problems.businessPhone || problems.zip || problems.link;

    return (
        <AuthLayout aside={
            <>
                <h1 ref={title} tabIndex={-1}>{steps[step].title}</h1>
                <p className="au-lead">{steps[step].lead}</p>
                <WizardStepper steps={steps} current={step}/>
            </>
        }>
            <p className="au-help au-required">Fields marked * are required.</p>
            {error && <p role="alert" className="au-note au-bad">{error}</p>}

            {[renderPersonal, renderBusiness, renderHours][step]()}

            <div className="au-actions">
                {step > 0 && <button type="button" className="au-button au-back" onClick={back} disabled={busy}>Back</button>}
                {step < 2 ? (
                    <button type="button" className="au-button" onClick={next} disabled={!ready || busy}>
                        Continue<span className="au-sr"> to the next step</span>
                    </button>
                ) : (
                    <button type="button" className="au-button" onClick={complete} disabled={busy}>
                        {submitting ? "Complete signup…" : "Complete signup"}
                    </button>
                )}
            </div>
            {!ready && (
                <p className="au-help au-why">
                    {marked ? "Correct the marked fields to continue." : "Fill in the required fields to continue."}
                </p>
            )}

            <p className="au-switch">
                Already have an account? <Link className="au-link" to="/auth/login">Log in</Link>
            </p>
        </AuthLayout>
    );
}
