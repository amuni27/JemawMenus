import { useEffect, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import SettingsWindow from "./SettingsWindow";
import { Problem } from "./SettingsFields";
import BusinessLogo from "../ui/BusinessLogo";
import { profileApi } from "../../api/profileApi";
import { useToast } from "../ui/ToastContext";
import { BusinessDTO } from "../../services/authService";
import { ALLOWED_IMAGE_TYPES, imageFileProblem } from "../../utils/imagePolicy";
import { uploadToR2 } from "../../utils/r2Service";
import { errorMessage } from "../../utils/errorMessage";

interface Props {
  open: boolean;
  onClose: () => void;
  business: BusinessDTO;
  onSaved: () => void;
}

/**
 * AGF-S2-01: the owner picks a logo file, which goes through the secure presign → upload → confirm flow
 * (same type, size and HEIC rules as item images, AGF-S1-17), or removes the current logo.
 */
export default function BusinessLogoModal({ open, ...props }: Props) {
  return open ? <BusinessLogoForm {...props} /> : null;
}

function BusinessLogoForm({ onClose, business, onSaved }: Omit<Props, "open">) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState<"" | "uploading" | "removing">("");
  const [fileProblem, setFileProblem] = useState(""); // about the chosen file
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const fail = (message: string) => { setError(message); setAttempt((n) => n + 1); };

  // Release the local preview of the chosen file
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const handleFile = (chosen: File | null) => {
    setError("");
    setFileProblem("");
    if (!chosen) {
      setFile(null);
      setPreview("");
      return;
    }
    const problem = imageFileProblem(chosen);
    if (problem) {
      setFile(null);
      setPreview("");
      setFileProblem(problem);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setFile(chosen);
    setPreview(URL.createObjectURL(chosen));
  };

  const handleSave = async () => {
    if (!file) return;
    setBusy("uploading");
    setError("");
    try {
      const presigned = await profileApi.presignLogo(business.id, { fileName: file.name, contentType: file.type });
      const { uploadUrl, objectKey } = presigned.data;
      try {
        await uploadToR2(uploadUrl, file);
      } catch {
        fail("Couldn't upload the logo. Check your connection and try again.");
        return;
      }
      await profileApi.confirmLogo(business.id, objectKey);
      toast("Logo updated");
      onSaved();
      onClose();
    } catch (err) {
      fail(errorMessage(err, "Failed to update logo"));
    } finally {
      setBusy("");
    }
  };

  const handleRemove = async () => {
    setBusy("removing");
    setError("");
    try {
      await profileApi.removeLogo(business.id);
      toast("Logo removed");
      onSaved();
      onClose();
    } catch (err) {
      fail(errorMessage(err, "Failed to remove logo"));
    } finally {
      setBusy("");
    }
  };

  const currentLogo = business.logoUrl || "";

  return (
    <SettingsWindow
      title={currentLogo ? "Change logo" : "Add logo"}
      action="Save logo"
      busy={busy === "uploading" ? "Saving…" : busy === "removing" ? "Removing…" : ""}
      disabled={!file}
      onSave={handleSave}
      onClose={onClose}
      error={error}
      attempt={attempt}
    >
      <div className="st-logo">
        {/* Preview: the chosen file, else the current logo, else the initials */}
        <div>
          <BusinessLogo name={business.name} logoUrl={preview || currentLogo} className="st-picture" />
          <p className="mf-help">{file ? "New logo" : currentLogo ? "Current logo" : "Guests see your initials until you add a logo."}</p>
        </div>
        <div className="st-file">
          <input
            id="business-logo-file"
            ref={inputRef}
            type="file"
            autoFocus
            className="mf-sr"
            accept={ALLOWED_IMAGE_TYPES.join(",")}
            disabled={!!busy}
            aria-invalid={fileProblem ? true : undefined}
            aria-describedby={fileProblem ? "business-logo-error business-logo-help" : "business-logo-help"}
            onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
          />
          <label htmlFor="business-logo-file" className="mf-btn"><ImagePlus aria-hidden="true" />{file ? "Choose another image" : "Choose image"}</label>
          {file && <p className="st-name">{file.name}</p>}
          <p className="mf-help" id="business-logo-help">JPEG, PNG or WebP, up to 8 MB. A square image works best.</p>
          <div role="alert">{fileProblem && <Problem id="business-logo-error">{fileProblem}</Problem>}</div>
          {currentLogo && !file && <button type="button" className="st-link" onClick={handleRemove} disabled={!!busy}>Remove logo</button>}
        </div>
      </div>
    </SettingsWindow>
  );
}
