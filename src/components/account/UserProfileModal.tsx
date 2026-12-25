import { useState } from "react";
import { isValidPhoneNumber } from "react-phone-number-input";
import SettingsWindow from "./SettingsWindow";
import { FixedValue, PhoneField, TextField } from "./SettingsFields";
import { profileApi } from "../../api/profileApi";
import { useToast } from "../ui/ToastContext";
import { useFieldErrors } from "../../utils/fieldErrors";
import { phoneMatchesCountry } from "../../utils/countryRules";
import { UserDTO } from "../../services/authService";

interface Props {
  open: boolean;
  onClose: () => void;
  user: UserDTO;
  onSaved: () => void;
}

// Optional, Ethiopian or American: the same rule as registration (AGF-S2-58)
const isValidOwnerPhone = (p: string) =>
  !p || ((phoneMatchesCountry("ET", p) || phoneMatchesCountry("US", p)) && isValidPhoneNumber(p));

export default function UserProfileModal({ open, ...props }: Props) {
  return open ? <UserProfileForm {...props} /> : null;
}

function UserProfileForm({ onClose, user, onSaved }: Omit<Props, "open">) {
  const toast = useToast();
  const [fullName, setFullName] = useState(user.fullName ?? "");
  const [phone, setPhone] = useState(user.phoneNumber ?? "");
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const serverErrors = useFieldErrors();

  const nameProblem = fullName.trim() ? undefined : "Full name is required";
  const phoneProblem = isValidOwnerPhone(phone) ? undefined : "Enter a valid Ethiopian or US phone number.";

  const handleSave = async () => {
    setError("");
    if (nameProblem || phoneProblem) { setAttempt((n) => n + 1); return; }

    setSaving(true);
    try {
      // "" removes a saved phone; without one nothing is sent
      await profileApi.updateUser({ fullName: fullName.trim(), phoneNumber: phone || (user.phoneNumber ? "" : undefined) });
      toast("Profile updated");
      onSaved();
      onClose();
    } catch (err) {
      setError(serverErrors.apply(err, { fullName: fullName.trim(), phoneNumber: phone }, "Failed to update profile") ?? "");
      setAttempt((n) => n + 1);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsWindow title="Edit your account" action="Save changes" busy={saving ? "Saving…" : ""} onSave={handleSave} onClose={onClose} error={error} attempt={attempt}>
      <TextField
        label="Full name"
        autoFocus
        autoComplete="name"
        value={fullName}
        error={(attempt > 0 ? nameProblem : undefined) ?? serverErrors.errorFor("fullName", fullName.trim())}
        onChange={(e) => setFullName(e.target.value)}
      />
      <PhoneField label="Phone (optional)" countries={["ET", "US"]} value={phone} error={phoneProblem ?? serverErrors.errorFor("phoneNumber", phone)} onChange={setPhone} />
      <FixedValue label="Email" value={user.email} />
    </SettingsWindow>
  );
}
