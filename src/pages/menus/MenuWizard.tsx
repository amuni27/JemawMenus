import {useCallback, useEffect, useRef, useState, type ReactNode} from "react";
import { useFieldErrors } from "../../utils/fieldErrors";
import {MenuDto, MenuType} from "../../types/menu";
import menuApi from "../../api/menuApi";
import { errorMessage } from "../../utils/errorMessage";
import { Link, useParams } from "react-router-dom";
import { CircleAlert, Globe, Lock } from "lucide-react";
import { usePublishPermission } from "../../hooks/usePublishPermission";
import PublishRefusalNotice from "../../components/menu/PublishRefusalNotice";
import { publishRefusal, type PublishRefusal } from "../../utils/publishRefusal";
import MenuStatusBadge from "../../components/menu/MenuStatusBadge";
import { menuStatus } from "../../utils/menuStatus";
import "./menuForm.css";

interface Props {
  initial?: Partial<MenuDto>;
  onSave: (data: MenuDto) => Promise<void>;
}

const DESCRIPTION_LIMIT = 255; // what the database column holds; a longer one can't be saved
const VISIBILITY = [
  { value: "PUBLIC", label: "Public", Icon: Globe, help: "Guests can see it once it's published." },
  { value: "PRIVATE", label: "Private", Icon: Lock, help: "Only you can see it, even when published." },
];

type FieldAria = { id: string; "aria-invalid"?: true; "aria-describedby"?: string };

/** A label, its control, its error and its help. The control gets the ids that tie them together. */
function Field({ id, label, error, help, action, children }: {
  id: string; label: string; error?: string; help?: string; action?: ReactNode; children: (aria: FieldAria) => ReactNode;
}) {
  const describedBy = [error && `${id}-error`, help && `${id}-help`].filter(Boolean).join(" ");
  return (
      <div className="mf-field">
        <label htmlFor={id}>{label}</label>
        {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy || undefined })}
        {error && <p className="mf-error"><CircleAlert aria-hidden="true" /><span id={`${id}-error`}>{error}</span>{action}</p>}
        {help && <p className="mf-help" id={`${id}-help`}>{help}</p>}
      </div>
  );
}

// Single-step menu form (AGF-S1-14); in the approved design since AGF-S2-57: details, and beside them who will see the menu
export default function MenuWizard({ initial, onSave }: Props) {
  const isEdit = Boolean(initial);

  const [data, setData] = useState<MenuDto>(() => ({
    name: initial?.name ?? "",
    menuTypeId: initial?.menuTypeId ?? "",
    description: initial?.description ?? "",
    nameAm: initial?.nameAm ?? "", // AGF-S2-23
    // New menus: Public but Unpublished (PO-2). Edits send the menu's own state (never forced).
    visibility: isEdit ? initial?.visibility : "PUBLIC",
    isActive: isEdit ? initial?.isActive : false,
  }));

  const [errors, setErrors] = useState<Record<string, string>>({});
  // AGF FE-3: a refused publish keeps the form as typed and offers to save it without publishing (F-2)
  const { tenantSlug } = useParams();
  const { publishAllowed, plansVisible } = usePublishPermission();
  const [refusal, setRefusal] = useState<{ kind: PublishRefusal; message?: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const serverErrors = useFieldErrors(); // AGF-S2-11

  const [menuTypes, setMenuTypes] = useState<MenuType[]>([]);
  const [menuTypesLoading, setMenuTypesLoading] = useState(true);
  const [menuTypesError, setMenuTypesError] = useState<string>("");

  const form = useRef<HTMLDivElement>(null);
  const typeSelect = useRef<HTMLSelectElement>(null);

  const loadMenuTypes = useCallback(() => menuApi
      .listMenuTypes()
      .then((items) => setMenuTypes(items.data))
      .catch((err) => setMenuTypesError(errorMessage(err, "Failed to load menu types")))
      .finally(() => setMenuTypesLoading(false)), []);

  useEffect(() => {
    void loadMenuTypes();
  }, [loadMenuTypes]);

  // "Try again" goes away when it is used, so the focus continues on the list it belongs to
  const [typesRetried, setTypesRetried] = useState(false);
  const retryMenuTypes = () => {
    setMenuTypesError("");
    setMenuTypesLoading(true);
    setTypesRetried(true);
    void loadMenuTypes();
  };
  useEffect(() => {
    if (typesRetried && !menuTypesLoading) typeSelect.current?.focus();
  }, [typesRetried, menuTypesLoading]);

  // After a save that didn't work: to the first field with an error, or else to the message above the form
  const [failedSaves, setFailedSaves] = useState(0);
  useEffect(() => {
    if (!failedSaves) return;
    const first = (selector: string) => form.current?.querySelector<HTMLElement>(selector);
    (first("[aria-invalid=true]") ?? first("[data-save-message]"))?.focus();
  }, [failedSaves]);

  // Each field gets its own error; the description is optional
  const validate = () => {
    const e: Record<string, string> = {};
    if (!data.name.trim()) e.name = "Name is required";
    if (!data.menuTypeId) e.menuTypeId = "Menu type is required";
    setErrors(e);
    if (Object.keys(e).length > 0) setFailedSaves((n) => n + 1);
    return Object.keys(e).length === 0;
  };

  // Wait for the save; on failure show the API error and stay on the form
  const saveMenu = async (withoutPublishing = false) => {
    if (!validate()) return;
    setSaving(true);
    setSaveError("");
    setRefusal(null);
    try {
      // AGF-S2-23: the Amharic name is sent when filled (new menu) or changed (edit; "" clears)
      const nameAm = (data.nameAm ?? "").trim();
      const payload: MenuDto = { ...data, nameAm };
      if (nameAm === (initial?.nameAm ?? "").trim()) delete payload.nameAm;
      if (withoutPublishing) {
        // AGF FE-3 (F-2): create saves an unpublished draft; edit keeps the menu's original published state and visibility
        payload.isActive = isEdit ? initial?.isActive : false;
        if (isEdit) payload.visibility = initial?.visibility;
      }
      if (payload.visibility === undefined) delete payload.visibility;
      if (payload.isActive === undefined) delete payload.isActive;
      await onSave(payload);
    } catch (err) {
      const kind = publishRefusal(err);
      if (kind) {
        setRefusal({ kind, message: (err as { response?: { data?: { message?: string } } }).response?.data?.message });
        setSaving(false);
        setFailedSaves((n) => n + 1);
        return;
      }
      // Field errors appear under their fields; otherwise the server message is shown (AGF-S2-11)
      setSaveError(serverErrors.apply(err, {
        name: data.name, menuTypeId: data.menuTypeId, description: data.description ?? "", nameAm: (data.nameAm ?? "").trim(),
        visibility: data.visibility, isActive: data.isActive,
      }, "Failed to save menu") ?? "");
      setSaving(false);
      setFailedSaves((n) => n + 1);
    }
  };

  const handleChange = <K extends keyof MenuDto>(field: K, value: MenuDto[K]) => {
    setData((d) => ({
      ...d,
      [field]: value,
    }));
    if (errors[field] && String(value ?? "").trim()) setErrors((all) => ({ ...all, [field]: "" }));
  };

  // What the menu will be after saving, in the words of the Menus page. The server decides whether it may go live.
  const chosen = { active: Boolean(data.isActive), visibility: data.visibility };
  const status = menuStatus(chosen);
  const now = isEdit ? menuStatus({ active: initial?.isActive, visibility: initial?.visibility }) : undefined;
  const cantPublish = status !== "Live" || now === "Live" ? undefined
      : refusal?.kind === "verification" ? "Verify your email first"
      : refusal || publishAllowed === false ? (plansVisible === false ? "Contact the Agafari team to choose a plan" : "Choose a plan first")
      : undefined;
  const effect = status === "Live" ? "Guests can see this menu with your QR code."
      : status === "Private" ? "It's published, but only you can see it."
      : data.visibility === "PRIVATE" ? "Guests can't see this menu. It would stay hidden after publishing, because it's Private."
      : "Guests can't see this menu until you publish it.";

  return (
      <div ref={form}>
        {saveError && (
            <div className="mf-failed" data-save-message tabIndex={-1}>
              <CircleAlert aria-hidden="true" /><p role="alert">{saveError}</p>
            </div>
        )}
        {refusal && (
            <div className="mf-refused" data-save-message tabIndex={-1}>
              <PublishRefusalNotice kind={refusal.kind} message={refusal.message} businessId={tenantSlug} plansVisible={plansVisible}>
                <button type="button" className="mf-btn" onClick={() => saveMenu(true)} disabled={saving}>
                  {isEdit ? "Save my changes without publishing" : "Save as draft instead"}
                </button>
              </PublishRefusalNotice>
            </div>
        )}

        <div className="mf-work">
          <section className="mf-box" aria-labelledby="mf-details">
            <h3 id="mf-details">Menu details</h3>
            <div className="mf-pair">
              <Field id="mf-name" label="Menu Name" error={errors.name || serverErrors.errorFor("name", data.name)}>
                {(aria) => <input {...aria} type="text" required autoComplete="off" value={data.name} onChange={(e) => handleChange("name", e.target.value)} />}
              </Field>
              {/* AGF-S2-23: shown to guests who choose Amharic */}
              <Field id="mf-name-am" label="Name in Amharic (optional)" help="Guests who choose Amharic see this name."
                     error={serverErrors.errorFor("nameAm", (data.nameAm ?? "").trim())}>
                {(aria) => <input {...aria} type="text" lang="am" maxLength={255} autoComplete="off" value={data.nameAm ?? ""} onChange={(e) => handleChange("nameAm", e.target.value)} />}
              </Field>
            </div>
            <Field id="mf-type" label="Menu Type" help="Guests first see the menu whose type fits the time of day."
                   error={menuTypesError || errors.menuTypeId || serverErrors.errorFor("menuTypeId", data.menuTypeId)}
                   action={menuTypesError && <button type="button" onClick={retryMenuTypes}>Try again</button>}>
              {(aria) => (
                  <select {...aria} ref={typeSelect} required disabled={menuTypesLoading} value={data.menuTypeId} onChange={(e) => handleChange("menuTypeId", e.target.value)}>
                    <option value="">{menuTypesLoading ? "Loading..." : "Choose a type"}</option>
                    {menuTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
              )}
            </Field>
            <Field id="mf-description" label="Description (optional)" error={serverErrors.errorFor("description", data.description ?? "")}
                   help={`Shown on your Menus page. ${DESCRIPTION_LIMIT - (data.description ?? "").length} left.`}>
              {(aria) => <textarea {...aria} rows={2} maxLength={DESCRIPTION_LIMIT} value={data.description ?? ""} onChange={(e) => handleChange("description", e.target.value)} />}
            </Field>
          </section>

          {/* Publishing controls (AGF-S1-15): two independent choices, and below them what they add up to */}
          <section className="mf-box" aria-labelledby="mf-publishing">
            <h3 id="mf-publishing">Publishing settings</h3>
            <fieldset className="mf-field">
              <legend>Visibility</legend>
              {VISIBILITY.map(({ value, label, Icon, help }) => (
                  <label key={value} className="mf-pick">
                    <input type="radio" name="mf-visibility" value={value} checked={(data.visibility ?? "PUBLIC") === value} onChange={() => handleChange("visibility", value)}
                           aria-labelledby={`mf-${value}`} aria-describedby={`mf-${value}-help`} />
                    <span>
                      <b><Icon aria-hidden="true" /><span id={`mf-${value}`}>{label}</span></b>
                      <small id={`mf-${value}-help`}>{help}</small>
                    </span>
                  </label>
              ))}
            </fieldset>
            <div className="mf-field">
              <label className="mf-pick">
                <input type="checkbox" checked={Boolean(data.isActive)} onChange={(e) => handleChange("isActive", e.target.checked)}
                       aria-labelledby="mf-published" aria-describedby="mf-published-help" />
                <span>
                  <b id="mf-published">Published</b>
                  <small id="mf-published-help">Tick this when the menu is ready.</small>
                </span>
              </label>
              {/* AGF FE-3 (F-1): a hint only; the checkbox stays enabled and the server decides */}
              {publishAllowed === false && <p className="mf-plan">Publishing needs a plan; you can save this menu as a draft.</p>}
            </div>
            <div className="mf-after" role="status" data-testid="after-saving">
              {cantPublish ? (
                  <><p><b>Can't be published yet.</b></p><p>{`${cantPublish}, or save it without publishing.`}</p></>
              ) : (
                  <><p><b>After saving:</b> <MenuStatusBadge menu={chosen} icon />{now && now !== status && ` now ${now}`}</p><p>{effect}</p></>
              )}
            </div>
            <div className="mf-actions">
              <Link to={`/${tenantSlug}/admin/menus`} className="mf-btn">Cancel</Link>
              <button type="button" className="mf-btn mf-save" onClick={() => saveMenu()} disabled={saving}>
                {saving ? "Saving…" : isEdit ? "Save changes" : "Save Menu"}
              </button>
            </div>
          </section>
        </div>
      </div>
  );
}
